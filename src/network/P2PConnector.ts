import { decodeBase64Url, encodeBase64Url } from '../core/Base64Url';
import type { TurnShotRecord } from '../core/ReplayEngine';
import type { Loadout } from '../data/StationeryCatalog';
import type { DraftPlacement } from '../modes/SetupPhaseManager';

export type P2PRole = 'HOST' | 'GUEST';
export type P2PConnectionStatus = 'IDLE' | 'WAITING_PEER' | 'CONNECTED' | 'DISCONNECTED';

export type P2PWireMessage =
  | {
      readonly type: 'HELLO_INIT';
      readonly seed: number;
      readonly stageNumber: number;
      readonly ruleCode: string;
      readonly loadout: Loadout;
    }
  | { readonly type: 'DRAFT_COMMIT'; readonly placement: DraftPlacement | null }
  | { readonly type: 'TURN_SHOT'; readonly shot: TurnShotRecord };

/**
 * サーバー維持費ゼロの P2P 対戦コネクタ
 * 1) WebRTC DataChannel (招待トークン / QR による異端末ダイレクト接続)
 * 2) BroadcastChannel 4桁合言葉フォールバック (同一端末・ブラウザ2画面でのワンタッチ即時接続)
 */
export class P2PConnector {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private bc: BroadcastChannel | null = null;
  private status: P2PConnectionStatus = 'IDLE';
  private role: P2PRole = 'HOST';
  private roomPin = '0000';
  private localSignalToken = '';
  private messageHandler: ((msg: P2PWireMessage) => void) | null = null;

  public onMessage(handler: (msg: P2PWireMessage) => void): void {
    this.messageHandler = handler;
  }

  public getStatus(): P2PConnectionStatus {
    return this.status;
  }

  public getRole(): P2PRole {
    return this.role;
  }

  public getRoomPin(): string {
    return this.roomPin;
  }

  public getLocalSignalToken(): string {
    return this.localSignalToken;
  }

  /**
   * 4桁合言葉ルームをホスト開始する（BroadcastChannel即時待機 ＋ WebRTC Offer生成）
   */
  public async createRoom(pin4?: string): Promise<string> {
    this.disconnect();
    this.role = 'HOST';
    this.roomPin = pin4 && /^\d{4}$/.test(pin4) ? pin4 : String(Math.floor(1000 + Math.random() * 9000));
    this.status = 'WAITING_PEER';

    this.setupBroadcastFallback(this.roomPin);

    if (typeof RTCPeerConnection !== 'undefined') {
      try {
        this.pc = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
        });
        const channel = this.pc.createDataChannel('ruler-flick-p2p');
        this.bindDataChannel(channel);

        const offer = await this.pc.createOffer();
        await this.pc.setLocalDescription(offer);
        await this.waitIceGathering(this.pc);

        if (this.pc.localDescription) {
          this.localSignalToken = encodeBase64Url(
            JSON.stringify({ pin: this.roomPin, sdp: this.pc.localDescription })
          );
        }
      } catch {
        // WebRTC 非対応環境でも BroadcastChannel で動作可能
      }
    }

    return this.roomPin;
  }

  /**
   * 4桁合言葉で同一端末・ローカルチャンネルへ即時参加する
   */
  public joinByPin(pin4: string): void {
    this.disconnect();
    this.role = 'GUEST';
    this.roomPin = pin4.trim();
    this.status = 'WAITING_PEER';
    this.setupBroadcastFallback(this.roomPin);
    if (this.bc) {
      this.bc.postMessage({ __handshake: 'GUEST_JOIN', pin: this.roomPin });
    }
  }

  /**
   * ホストの WebRTC Offer トークンを受け取り、Answer トークンを生成して返す
   */
  public async acceptOfferAndCreateAnswer(offerToken: string): Promise<string | null> {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const raw = decodeBase64Url(offerToken);
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw) as { pin: string; sdp: RTCSessionDescriptionInit };
      this.disconnect();
      this.role = 'GUEST';
      this.roomPin = parsed.pin || '0000';
      this.status = 'WAITING_PEER';

      this.pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
      });
      this.pc.ondatachannel = (ev) => this.bindDataChannel(ev.channel);

      await this.pc.setRemoteDescription(parsed.sdp);
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      await this.waitIceGathering(this.pc);

      if (this.pc.localDescription) {
        this.localSignalToken = encodeBase64Url(
          JSON.stringify({ pin: this.roomPin, sdp: this.pc.localDescription })
        );
        return this.localSignalToken;
      }
    } catch {
      return null;
    }
    return null;
  }

  /**
   * ホスト側がゲストの Answer トークンを適用して WebRTC 開通を完了する
   */
  public async applyAnswerToken(answerToken: string): Promise<boolean> {
    if (!this.pc) return false;
    const raw = decodeBase64Url(answerToken);
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw) as { sdp: RTCSessionDescriptionInit };
      await this.pc.setRemoteDescription(parsed.sdp);
      return true;
    } catch {
      return false;
    }
  }

  public send(msg: P2PWireMessage): void {
    const payload = JSON.stringify(msg);
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(payload);
      return;
    }
    if (this.bc && this.status === 'CONNECTED') {
      this.bc.postMessage({ __wire: payload, sender: this.role });
    }
  }

  public disconnect(): void {
    try {
      this.dc?.close();
      this.pc?.close();
      this.bc?.close();
    } catch {
      // ignore
    }
    this.dc = null;
    this.pc = null;
    this.bc = null;
    this.status = 'IDLE';
    this.localSignalToken = '';
  }

  private bindDataChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.onopen = () => {
      this.status = 'CONNECTED';
    };
    channel.onclose = () => {
      this.status = 'DISCONNECTED';
    };
    channel.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as P2PWireMessage;
        this.messageHandler?.(msg);
      } catch {
        // ignore malformed packet
      }
    };
  }

  private setupBroadcastFallback(pin: string): void {
    if (typeof BroadcastChannel === 'undefined') return;
    this.bc = new BroadcastChannel(`ruler_flick_room_${pin}`);
    this.bc.onmessage = (ev) => {
      const data = ev.data as { __handshake?: string; __wire?: string; sender?: P2PRole };
      if (data.__handshake === 'GUEST_JOIN' && this.role === 'HOST') {
        this.status = 'CONNECTED';
        this.bc?.postMessage({ __handshake: 'HOST_ACK' });
      } else if (data.__handshake === 'HOST_ACK' && this.role === 'GUEST') {
        this.status = 'CONNECTED';
      } else if (data.__wire && data.sender !== this.role) {
        try {
          this.messageHandler?.(JSON.parse(data.__wire) as P2PWireMessage);
        } catch {
          // ignore
        }
      }
    };
  }

  private waitIceGathering(pc: RTCPeerConnection): Promise<void> {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, 1400);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(timer);
          resolve();
        }
      };
    });
  }
}
