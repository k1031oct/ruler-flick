export type SeriesMaterialKind = 'paper' | 'rubber' | 'water' | 'ice' | 'metal' | 'wood' | 'acrylic';

/**
 * 全6作品共通 プロシージャル物理合成音エンジン（外部音声アセット完全ゼロ）
 * 紙・ゴム・水滴・氷雪・金属・木・アクリルのマテリアル別ヒット音、
 * コンボ上昇スケール音、赤ペン花丸スタンプ押印音、限界ゲージ警告音を共通提供する
 * (`00_共通開発ルール_デプロイ・リリース運用ガイド` Sec 2 準拠)
 */
export class SeriesAudioKit {
  private ctx: AudioContext | null = null;
  private outBus: AudioNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastLimitWarnTime = 0;

  /**
   * 既存の AudioContext / マスターゲインへ接続するか、単独で初期化する
   */
  public attachContext(ctx: AudioContext, destination: AudioNode, sharedNoise?: AudioBuffer | null): void {
    this.ctx = ctx;
    this.outBus = destination;
    this.noiseBuf = sharedNoise ?? this.buildNoiseBuffer(ctx, 0.6);
  }

  /**
   * マテリアル（材質）別のリアルタイム物理衝突合成音を再生する
   */
  public playMaterialHit(material: SeriesMaterialKind, intensity = 0.7): void {
    if (!this.ctx || !this.outBus) return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.08, Math.min(1.0, intensity));

    switch (material) {
      case 'paper': {
        // 乾いた紙の摩擦・パサッ音（高域バンドパスノイズ）
        this.triggerFilteredNoise(now, 0.065, 2200, 1.8, amp * 0.28);
        break;
      }
      case 'rubber': {
        // 消しゴム・ゴム弾性体の低域ボフッ音（急峻ピッチドロップ正弦波）
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(195 + amp * 60, now);
        osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
        g.gain.setValueAtTime(amp * 0.38, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        osc.connect(g);
        g.connect(this.outBus);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      }
      case 'water': {
        // 水滴・結露ピチョン共鳴（上向き指数チャープサイン波）
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(1280 + amp * 320, now + 0.075);
        g.gain.setValueAtTime(amp * 0.26, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
        osc.connect(g);
        g.connect(this.outBus);
        osc.start(now);
        osc.stop(now + 0.09);
        break;
      }
      case 'ice': {
        // 氷雪・ガラスの高域クリスタルきらめき倍音
        [2480, 3720, 5120].forEach((freq, i) => {
          const osc = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq * (1 + (i % 2) * 0.01), now);
          g.gain.setValueAtTime(amp * (0.16 / (i + 1)), now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.14 + i * 0.03);
          osc.connect(g);
          g.connect(this.outBus!);
          osc.start(now);
          osc.stop(now + 0.18 + i * 0.03);
        });
        break;
      }
      case 'metal': {
        // アルミ定規・スプーン・針の非整数倍音金属ベル音「キィン！」
        [1040, 1710, 2890].forEach((freq, i) => {
          const osc = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          g.gain.setValueAtTime(amp * (0.22 / (i + 1)), now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.22 - i * 0.03);
          osc.connect(g);
          g.connect(this.outBus!);
          osc.start(now);
          osc.stop(now + 0.24);
        });
        break;
      }
      case 'wood':
      case 'acrylic':
      default: {
        // 木机・アクリル板の鋭いクラック音
        this.triggerFilteredNoise(now, 0.035, material === 'wood' ? 950 : 1850, 3.2, amp * 0.32);
        break;
      }
    }
  }

  /**
   * コンボ数に応じてペンタトニック音階で気持ちよく上昇するスケール音
   */
  public playComboScale(comboStep: number): void {
    if (!this.ctx || !this.outBus) return;
    const pentatonicSemitones = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const idx = Math.max(0, Math.min(pentatonicSemitones.length - 1, comboStep));
    const freq = 523.25 * Math.pow(2, pentatonicSemitones[idx] / 12); // C5 基準
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.outBus);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  /**
   * 採点リザルトの「赤ペン先生の花丸スタンプ（◎）」押印音（紙へのポンッ！＋きらめき和音）
   */
  public playHanamaruStamp(): void {
    if (!this.ctx || !this.outBus) return;
    const now = this.ctx.currentTime;

    // 1. 朱肉スタンプ押印の「ポンッ」低中域打音
    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(210, now);
    thump.frequency.exponentialRampToValueAtTime(68, now + 0.08);
    tg.gain.setValueAtTime(0.35, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    thump.connect(tg);
    tg.connect(this.outBus);
    thump.start(now);
    thump.stop(now + 0.095);

    // 2. 花丸のきらめき上昇チャイム
    [659.25, 880, 1318.5].forEach((f, idx) => {
      const start = now + 0.05 + idx * 0.055;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.18, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(g);
      g.connect(this.outBus!);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  /**
   * 限界ゲージ（発射臨界リミットリング）接近時のパルス警告ビープ
   */
  public playLimitGaugeWarning(dangerRatio: number): void {
    if (!this.ctx || !this.outBus || dangerRatio < 0.78) return;
    const now = this.ctx.currentTime;
    if (now - this.lastLimitWarnTime < 0.16) return;
    this.lastLimitWarnTime = now;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980 + dangerRatio * 340, now);
    g.gain.setValueAtTime(0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(this.outBus);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  private triggerFilteredNoise(
    startTime: number,
    duration: number,
    centerFreq: number,
    q: number,
    gainVal: number
  ): void {
    if (!this.ctx || !this.outBus || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(centerFreq, startTime);
    flt.Q.setValueAtTime(q, startTime);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.outBus);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  private buildNoiseBuffer(ctx: AudioContext, sec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
}
