import { SeriesAudioKit } from '../audio/SeriesAudioKit';
import type { DeskTheme } from '../data/StageData';

/**
 * Web Audio API リアルタイム波形合成サウンドエンジン V3.0
 * ・V3.0: 物理SEをモーダル合成（打撃ノイズ＋材質共鳴）の泥臭いリアリズム音響へ刷新
 * ・物理効果音 8種 + UI効果音 + 静電気バチッと放電音
 * ・シュールな放課後の教室プロシージャル環境音 (蛍光灯ハム・秒針・窓風・遠い校庭残響)
 */
type ModalMaterial = 'plastic' | 'wood' | 'rubber' | 'floor' | 'bottle' | 'pencil';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  public readonly audioKit = new SeriesAudioKit();
  private slideGain: GainNode | null = null;
  private slideFilter: BiquadFilterNode | null = null;
  private ambientBus: GainNode | null = null;
  private windAmbGain: GainNode | null = null;
  private windAmbFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private isMuted = false;
  private isPageHidden = false;
  private lastCreakTime = 0;

  // 教室アンビエント用タイマー
  private clockTickAccum = 0;
  private clockTickToggle = false;
  private distantEventCountdown = 2.8;
  private ambientPhase = 0;

  public unlockAndResume(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 1.0);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(this.ctx, 2.5);
      this.audioKit.attachContext(this.ctx, this.masterGain, this.whiteNoiseBuffer);
      this.setupContinuousSlideLoop();
      this.setupSchoolAmbientBed();
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.85, this.ctx.currentTime, 0.02);
    }
    return this.isMuted;
  }

  /**
   * ブラウザのタブ非表示・バックグラウンド移行時に Web Audio を一時停止し、復帰時に再開する
   */
  public setPageHidden(hidden: boolean): void {
    this.isPageHidden = hidden;
    if (!this.ctx) return;
    if (hidden && this.ctx.state === 'running') {
      void this.ctx.suspend();
    } else if (!hidden && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /**
   * 毎フレーム呼び出され、ステージテーマに応じた放課後の教室アンビエント（秒針・窓風うねり・遠い校庭残響）を紡ぐ
   */
  public updateSchoolAmbient(dt: number, theme: DeskTheme): void {
    if (!this.ctx || !this.ambientBus || this.isMuted || this.isPageHidden || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.ambientPhase += dt;

    // 1. テーマ別の風量と蛍光灯ハム音の緩やかなトーン変化
    if (this.windAmbGain && this.windAmbFilter) {
      const windBase = theme === 'window' ? 0.085 : theme === 'sunbeam' ? 0.045 : 0.022;
      const swell = windBase * (0.75 + 0.25 * Math.sin(this.ambientPhase * 0.65));
      this.windAmbGain.gain.setTargetAtTime(swell, now, 0.15);
      this.windAmbFilter.frequency.setTargetAtTime(260 + Math.sin(this.ambientPhase * 0.42) * 110, now, 0.15);
    }

    if (this.humGain) {
      const humLevel = theme === 'steel' || theme === 'lab' ? 0.018 : 0.008;
      this.humGain.gain.setTargetAtTime(humLevel, now, 0.2);
    }

    // 2. 壁掛け時計の静かな秒針「チッ…コッ…」 (1秒周期)
    this.clockTickAccum += dt;
    if (this.clockTickAccum >= 1.0) {
      this.clockTickAccum -= 1.0;
      this.clockTickToggle = !this.clockTickToggle;
      this.playClockTick(this.clockTickToggle);
    }

    // 3. 遠くの校庭から聞こえる部活の打球音・掛け声・黒板消しクリーナーの遠音
    this.distantEventCountdown -= dt;
    if (this.distantEventCountdown <= 0) {
      this.distantEventCountdown = 3.6 + Math.random() * 4.8;
      this.playDistantSchoolyardEcho(theme);
    }
  }

  private setupSchoolAmbientBed(): void {
    if (!this.ctx || !this.masterGain || !this.pinkNoiseBuffer) return;
    const ctx = this.ctx;

    this.ambientBus = ctx.createGain();
    this.ambientBus.gain.value = 0.78;
    this.ambientBus.connect(this.masterGain);

    // 窓から吹き込む微かな風ノイズ
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.pinkNoiseBuffer;
    windSrc.loop = true;
    this.windAmbFilter = ctx.createBiquadFilter();
    this.windAmbFilter.type = 'bandpass';
    this.windAmbFilter.frequency.value = 310;
    this.windAmbFilter.Q.value = 1.4;
    this.windAmbGain = ctx.createGain();
    this.windAmbGain.gain.value = 0.025;
    windSrc.connect(this.windAmbFilter);
    this.windAmbFilter.connect(this.windAmbGain);
    this.windAmbGain.connect(this.ambientBus);
    windSrc.start();

    // 教室の古い蛍光灯の微かなハムノイズ (100Hz + 300Hz)
    const hum1 = ctx.createOscillator();
    const hum2 = ctx.createOscillator();
    hum1.type = 'sine';
    hum2.type = 'triangle';
    hum1.frequency.value = 100;
    hum2.frequency.value = 300;
    const humSubGain = ctx.createGain();
    humSubGain.gain.value = 0.25;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.008;

    hum1.connect(this.humGain);
    hum2.connect(humSubGain);
    humSubGain.connect(this.humGain);
    this.humGain.connect(this.ambientBus);
    hum1.start();
    hum2.start();
  }

  private playClockTick(highTick: boolean): void {
    if (!this.ctx || !this.ambientBus || !this.whiteNoiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = highTick ? 2650 : 2100;
    hp.Q.value = 8.0;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.028, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.016);

    src.connect(hp);
    hp.connect(g);
    g.connect(this.ambientBus);
    src.start(now);
    src.stop(now + 0.02);
  }

  private playDistantSchoolyardEcho(theme: DeskTheme): void {
    if (!this.ctx || !this.ambientBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const roll = Math.random();

    if (roll < 0.45) {
      // 遠い校庭のテニス・野球ボールの打球残響音「ポーン…」
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sine';
      const f = 360 + Math.random() * 140;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.62, now + 0.22);
      lp.type = 'lowpass';
      lp.frequency.value = 480;
      g.gain.setValueAtTime(0.036, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.28);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.ambientBus);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (roll < 0.8 && theme !== 'steel') {
      // 遠くの運動部の掛け声フォルマント残響「オーイ…」
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      const pitch = 215 + Math.random() * 55;
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.linearRampToValueAtTime(pitch * 0.92, now + 0.48);
      bp.type = 'bandpass';
      bp.frequency.value = 540;
      bp.Q.value = 4.8;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.022, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.52);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.ambientBus);
      osc.start(now);
      osc.stop(now + 0.55);
    } else if (this.pinkNoiseBuffer) {
      // 隣のクラスで誰かが回している黒板消しクリーナーの遠音「ブォー…」
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 240;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.032, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 1.1);
      src.connect(lp);
      lp.connect(g);
      g.connect(this.ambientBus);
      src.start(now);
      src.stop(now + 1.15);
    }
  }

  /**
   * 静電気バチッと放電スパーク音
   */
  public playStaticZap(): void {
    if (!this.ensureReady() || !this.whiteNoiseBuffer) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    noise.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain!);
    noise.start(now);
    noise.stop(now + 0.05);

    const zapOsc = ctx.createOscillator();
    const zg = ctx.createGain();
    zapOsc.type = 'sawtooth';
    zapOsc.frequency.setValueAtTime(2400, now);
    zapOsc.frequency.exponentialRampToValueAtTime(380, now + 0.04);
    zg.gain.setValueAtTime(0.18, now);
    zg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    zapOsc.connect(zg);
    zg.connect(this.masterGain!);
    zapOsc.start(now);
    zapOsc.stop(now + 0.05);
  }

  // ───────────────────────────────────────────────────────────────
  // 【V3.0】泥臭いリアリズム音響：ピッチスイープのポップSEを廃止し、
  // 「短いノイズ打撃トランジェント ＋ 材質ごとの非整数倍モード共鳴（減衰正弦）」のモーダル合成で
  // プラスチック定規・ゴム消しゴム・木の天板の質量と硬さを表現する
  // ───────────────────────────────────────────────────────────────

  /** 材質ごとの共鳴モード [周波数Hz, 減衰秒, 相対ゲイン] */
  private static readonly MATERIAL_MODES: Record<ModalMaterial, ReadonlyArray<readonly [number, number, number]>> = {
    // アクリル/プラ定規：硬く短い中高域の鳴り
    plastic: [
      [1480, 0.045, 1.0],
      [2630, 0.03, 0.55],
      [3910, 0.02, 0.3]
    ],
    // 木の天板：低中域のボディ鳴り（机の共鳴）
    wood: [
      [148, 0.16, 1.0],
      [262, 0.11, 0.7],
      [431, 0.07, 0.45],
      [687, 0.045, 0.25]
    ],
    // ゴム消しゴム：鈍く、すぐ減衰する
    rubber: [
      [210, 0.05, 1.0],
      [380, 0.03, 0.4]
    ],
    // PETボトル（水入り）：薄い樹脂の胴鳴り＋水の重さで低めの「コン」
    bottle: [
      [520, 0.09, 1.0],
      [890, 0.06, 0.5],
      [1630, 0.035, 0.28]
    ],
    // 鉛筆（六角の木軸）：軽く乾いた「コッ」
    pencil: [
      [1150, 0.03, 1.0],
      [2050, 0.02, 0.45]
    ],
    // 教室の床（リノリウム）：重く鈍い
    floor: [
      [92, 0.2, 1.0],
      [173, 0.12, 0.55],
      [318, 0.06, 0.3]
    ]
  };

  private playModalImpact(
    material: ModalMaterial,
    gain: number,
    startOffsetSec = 0,
    detuneSpread = 0.06
  ): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + startOffsetSec;
    const g = Math.max(0, Math.min(1.2, gain));
    for (const [freq, decay, rel] of SoundEngine.MATERIAL_MODES[material]) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      // 衝突ごとに微妙に鳴りが変わるよう個体差デチューン（ピッチスイープはしない）
      osc.frequency.setValueAtTime(freq * (1 + (Math.random() - 0.5) * detuneSpread), t0);
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(g * rel * 0.32, t0 + 0.0015);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
      osc.connect(env);
      env.connect(this.masterGain!);
      osc.start(t0);
      osc.stop(t0 + decay + 0.01);
    }
  }

  /** 硬質な打撃トランジェント（短いフィルタードノイズ） */
  private playNoiseTransient(
    centerHz: number,
    q: number,
    gain: number,
    durSec: number,
    startOffsetSec = 0,
    filterType: BiquadFilterType = 'bandpass'
  ): void {
    if (!this.ensureReady() || !this.whiteNoiseBuffer) return;
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + startOffsetSec;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(centerHz, t0);
    f.Q.setValueAtTime(q, t0);
    const env = ctx.createGain();
    env.gain.setValueAtTime(Math.max(0.0001, gain), t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);
    src.connect(f);
    f.connect(env);
    env.connect(this.masterGain!);
    // 毎回ノイズの別区間を使って「同じ音」の機械感を消す
    const offset = Math.random() * 0.8;
    src.start(t0, offset);
    src.stop(t0 + durSec + 0.01);
  }

  /** 鉛筆キャップを定規に押し当てる：鈍いプラスチックのコツッ */
  public playPress(): void {
    this.playNoiseTransient(2400, 1.2, 0.12, 0.012);
    this.playModalImpact('plastic', 0.18, 0, 0.1);
    this.playModalImpact('wood', 0.12);
  }

  /** 定規が反る：プラ板のミシッという軋み（狭帯域ノイズのざらつき） */
  public playCreak(bendRatio: number): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    if (now - this.lastCreakTime < 0.07) return;
    this.lastCreakTime = now;
    const clamped = Math.max(0, Math.min(1, bendRatio));
    this.playNoiseTransient(900 + clamped * 1300 + (Math.random() - 0.5) * 200, 9, 0.025 + clamped * 0.05, 0.03);
  }

  /** 弾き出し：定規の縁から外れたキャップの「パチッ」＋机を叩く低いボディ鳴り */
  public playFlick(power: number): void {
    const p = Math.max(0.1, Math.min(1.0, power));
    this.playNoiseTransient(4200, 0.9, 0.22 + p * 0.38, 0.018, 0, 'highpass');
    this.playModalImpact('plastic', 0.35 + p * 0.5);
    this.playModalImpact('wood', 0.25 + p * 0.55, 0.004);
  }

  /** 定規同士の衝突：乾いたプラの「カチッ」＋強い衝突ほど机が共鳴 */
  public playHit(impact: number): void {
    const imp = Math.max(0.08, Math.min(1.0, impact));
    this.playNoiseTransient(3000 + imp * 1500, 1.4, 0.12 + imp * 0.4, 0.014 + imp * 0.01);
    this.playModalImpact('plastic', 0.3 + imp * 0.75);
    if (imp > 0.25) {
      this.playModalImpact('wood', (imp - 0.25) * 0.9, 0.003);
    }
  }

  /** 王様消しゴム等のゴム衝突：鈍く重いボフッ */
  public playRubberThud(impact: number): void {
    const imp = Math.max(0.08, Math.min(1.0, impact));
    this.playNoiseTransient(700, 0.8, 0.1 + imp * 0.25, 0.03, 0, 'lowpass');
    this.playModalImpact('rubber', 0.45 + imp * 0.6);
    this.playModalImpact('wood', imp * 0.7, 0.006);
  }

  /** 水入りPETボトルに当たった：ポコッ/コンと胴が鳴る */
  public playBottleKnock(impact: number): void {
    const imp = Math.max(0.08, Math.min(1.0, impact));
    this.playNoiseTransient(1400, 1.6, 0.06 + imp * 0.18, 0.02);
    this.playModalImpact('bottle', 0.4 + imp * 0.7, 0, 0.03);
    this.playModalImpact('wood', imp * 0.45, 0.004);
  }

  /** 鉛筆に当たった：木軸の乾いたコッ */
  public playPencilTock(impact: number): void {
    const imp = Math.max(0.08, Math.min(1.0, impact));
    this.playNoiseTransient(4200, 2.2, 0.05 + imp * 0.2, 0.01);
    this.playModalImpact('pencil', 0.35 + imp * 0.6);
  }

  /** 机の縁で定規がシーソーして天板を叩く：小さなカタッ */
  public playTeeterTap(amp: number): void {
    const a = Math.max(0, Math.min(1, amp));
    if (a < 0.03) return;
    this.playNoiseTransient(2600, 1.8, 0.02 + a * 0.1, 0.008);
    this.playModalImpact('plastic', 0.08 + a * 0.35, 0, 0.04);
    this.playModalImpact('wood', a * 0.25, 0.002);
  }

  public updateSlide(speed: number, airRatio: number): void {
    if (!this.ctx || !this.slideGain || !this.slideFilter) return;
    const now = this.ctx.currentTime;
    const normSpeed = Math.max(0, Math.min(1, (speed - 3.0) / 75.0));
    const targetVol = normSpeed * (0.08 + airRatio * 0.22);
    const targetCutoff = 380 + normSpeed * 1800 + airRatio * 1400;
    this.slideGain.gain.setTargetAtTime(targetVol, now, 0.025);
    this.slideFilter.frequency.setTargetAtTime(targetCutoff, now, 0.025);
  }

  public playSnapDown(isWet: boolean): void {
    if (!this.ensureReady()) return;
    if (isWet) {
      // 水滴に着地：ペチャッ（低域ノイズ＋鈍いボディ）
      this.playNoiseTransient(650, 0.7, 0.22, 0.06, 0, 'lowpass');
      this.playNoiseTransient(2800, 3, 0.05, 0.04, 0.008);
      this.playModalImpact('wood', 0.25);
    } else {
      // 乾いた天板に着地：コトッ
      this.playNoiseTransient(1800, 1.1, 0.12, 0.012);
      this.playModalImpact('wood', 0.45);
      this.playModalImpact('plastic', 0.15, 0.002);
    }
  }

  /** 机から落下：一拍置いて床に落ちる「カタン…カタッ」（ピッチ下降ヒューは廃止） */
  public playFall(): void {
    if (!this.ensureReady()) return;
    // 机の縁をこする短い擦過音
    this.playNoiseTransient(1600, 2.0, 0.08, 0.06);
    // 床へ着地 → 小さく2回バウンド
    const land = 0.34;
    this.playNoiseTransient(1200, 1.0, 0.25, 0.03, land);
    this.playModalImpact('floor', 0.9, land);
    this.playModalImpact('plastic', 0.5, land);
    this.playModalImpact('plastic', 0.22, land + 0.13);
    this.playModalImpact('floor', 0.3, land + 0.13);
    this.playModalImpact('plastic', 0.08, land + 0.21);
  }

  public playResult(isWin: boolean): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const notes = isWin ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 311.13, 246.94];
    const stepSec = isWin ? 0.075 : 0.11;
    notes.forEach((freq, idx) => {
      const start = now + idx * stepSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isWin ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = isWin ? 3200 : 950;
      gain.gain.setValueAtTime(0.22, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  // ───────────────────────────────────────────────────────────────
  // 【V3.0】無重力タイム ＆ 王様護衛の音響
  // ───────────────────────────────────────────────────────────────
  private zeroGBus: GainNode | null = null;
  private zeroGNodes: AudioScheduledSourceNode[] = [];

  /** 無重力突入：低いうなりのアンビエントへ切り替え（教室アンビエントを絞る） */
  public startZeroGAmbient(): void {
    if (!this.ensureReady() || this.zeroGBus) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    this.zeroGBus = ctx.createGain();
    this.zeroGBus.gain.setValueAtTime(0.0001, now);
    this.zeroGBus.gain.exponentialRampToValueAtTime(0.16, now + 0.8);
    this.zeroGBus.connect(this.masterGain!);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    lp.connect(this.zeroGBus);
    [55, 82.4, 110.7].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 1 ? 'triangle' : 'sine';
      o.frequency.value = f;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.13 + i * 0.07;
      lfoGain.gain.value = f * 0.012;
      lfo.connect(lfoGain);
      lfoGain.connect(o.frequency);
      o.connect(lp);
      o.start(now);
      lfo.start(now);
      this.zeroGNodes.push(o, lfo);
    });
    if (this.ambientBus) this.ambientBus.gain.setTargetAtTime(0.25, now, 0.3);
  }

  public stopZeroGAmbient(): void {
    if (!this.ctx || !this.zeroGBus) return;
    const now = this.ctx.currentTime;
    this.zeroGBus.gain.setTargetAtTime(0.0001, now, 0.08);
    const nodes = this.zeroGNodes;
    for (const n of nodes) {
      try {
        n.stop(now + 0.5);
      } catch {
        // already stopped
      }
    }
    this.zeroGNodes = [];
    this.zeroGBus = null;
    if (this.ambientBus) this.ambientBus.gain.setTargetAtTime(0.78, now, 0.4);
  }

  /** 重力復帰ショック：「ドン！」という重低音と机全体の共鳴 */
  public playGravityReturnBoom(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(62, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.7, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    o.connect(g);
    g.connect(this.masterGain!);
    o.start(now);
    o.stop(now + 0.62);
    this.playNoiseTransient(260, 0.7, 0.5, 0.18, 0, 'lowpass');
    this.playModalImpact('wood', 1.1);
    this.playModalImpact('plastic', 0.4, 0.02);
  }

  /** 無重力中の外周バリア反射：窓サッシに当たる硬質な反射音 */
  public playBarrierBounce(intensity: number): void {
    const i = Math.max(0.1, Math.min(1, intensity));
    this.playNoiseTransient(3600, 2.2, 0.08 + i * 0.2, 0.02);
    this.playModalImpact('plastic', 0.25 + i * 0.4);
  }

  /** 王様消しゴム撃墜：短い王冠ファンファーレ（チョークで黒板を叩くリズム＋ベル） */
  public playCrownFanfare(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, idx) => {
      const t = now + idx * (idx < 4 ? 0.09 : 0.14);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(t);
      o.stop(t + 0.37);
      this.playNoiseTransient(2300, 1.6, 0.05, 0.015, t - now);
    });
  }

  /** UIタップ：黒板をチョークで軽く叩く乾いた音 */
  public playUiClick(): void {
    this.playNoiseTransient(2300, 1.6, 0.11, 0.018);
    this.playModalImpact('wood', 0.08);
  }

  /** 購入・決定：赤ペン先生の判子押印音（シリーズ共通） */
  public playPurchase(): void {
    if (!this.ensureReady()) return;
    this.audioKit.playHanamaruStamp();
  }

  /** 拒否：机を指で2回コンコン */
  public playUiDeny(): void {
    this.playModalImpact('wood', 0.35);
    this.playNoiseTransient(1400, 1.2, 0.08, 0.015);
    this.playModalImpact('wood', 0.28, 0.11);
    this.playNoiseTransient(1400, 1.2, 0.06, 0.015, 0.11);
  }

  private ensureReady(): boolean {
    if (!this.ctx || !this.masterGain) return false;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return true;
  }

  private setupContinuousSlideLoop(): void {
    if (!this.ctx || !this.masterGain || !this.pinkNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    src.loop = true;
    this.slideFilter = this.ctx.createBiquadFilter();
    this.slideFilter.type = 'lowpass';
    this.slideFilter.frequency.value = 600;
    this.slideFilter.Q.value = 1.2;
    this.slideGain = this.ctx.createGain();
    this.slideGain.gain.value = 0.0;
    src.connect(this.slideFilter);
    this.slideFilter.connect(this.slideGain);
    this.slideGain.connect(this.masterGain);
    src.start();
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }
}
