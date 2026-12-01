/**
 * Web Audio API リアルタイム波形合成サウンドエンジン
 * 外部音声アセットを一切使用せず、8種類の物理効果音・連続滑走音をプロシージャル生成する
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private slideGain: GainNode | null = null;
  private slideFilter: BiquadFilterNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private isMuted = false;
  private lastCreakTime = 0;

  /**
   * 初回ポインター操作時に AudioContext を初期化・resume する
   */
  public unlockAndResume(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 1.0);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(this.ctx, 2.0);
      this.setupContinuousSlideLoop();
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
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.85, this.ctx.currentTime, 0.015);
    }
    return this.isMuted;
  }

  /**
   * 1. 定規にえんぴつキャップを押し付けた瞬間の低い「コツッ」という接地音
   */
  public playPress(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.045);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /**
   * 2. 定規が曲がる（しなる）際の微かなプラスチック軋み音
   */
  public playCreak(bendRatio: number): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    if (now - this.lastCreakTime < 0.065) return;
    this.lastCreakTime = now;

    const clamped = Math.max(0, Math.min(1, bendRatio));
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    const baseFreq = 320 + clamped * 460 + (Math.random() - 0.5) * 45;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.linearRampToValueAtTime(baseFreq * 1.08, now + 0.032);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100 + clamped * 800, now);
    filter.Q.value = 6.0;

    gain.gain.setValueAtTime(0.035 + clamped * 0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.038);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /**
   * 3. ホワイトノイズ超短パルス＋バンドパスフィルターによる鋭いプラスチック弾き音（「パシッ！」）
   */
  public playFlick(power: number): void {
    if (!this.ensureReady() || !this.whiteNoiseBuffer) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const p = Math.max(0.1, Math.min(1.0, power));

    // 高Qバンドパスノイズによる「パシッ！」スナップ成分
    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1850 + p * 1650, now);
    bp.Q.setValueAtTime(2.8, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.45 + p * 0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain!);
    noise.start(now);
    noise.stop(now + 0.06);

    // プラスチック板の固有しなり反響トーン
    const bodyOsc = ctx.createOscillator();
    const bGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(520 + p * 340, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(195, now + 0.075);

    bGain.gain.setValueAtTime(0.26 * p, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    bodyOsc.connect(bGain);
    bGain.connect(this.masterGain!);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.085);
  }

  /**
   * 4. 非整数倍の2つの減衰サイン波/三角波を組み合わせた硬質アクリル衝突音（「カチッ！」「ガツン！」）
   */
  public playHit(impact: number): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const imp = Math.max(0.08, Math.min(1.0, impact));

    // 非整数倍の2モード発振 (比 1 : 1.618 黄金比付近で硬質アクリル感を再現)
    const f1 = 1140 + imp * 420;
    const f2 = f1 * 1.63;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(f1, now);
    osc1.frequency.exponentialRampToValueAtTime(f1 * 0.72, now + 0.07);
    osc2.frequency.setValueAtTime(f2, now);
    osc2.frequency.exponentialRampToValueAtTime(f2 * 0.68, now + 0.055);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22 + imp * 0.52, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain!);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.09);
    osc2.stop(now + 0.09);

    // 強衝突時は重低音「ガツン！」のアタックを追加
    if (imp > 0.45 && this.whiteNoiseBuffer) {
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(165, now);
      thud.frequency.exponentialRampToValueAtTime(48, now + 0.09);
      thudGain.gain.setValueAtTime(imp * 0.38, now);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      thud.connect(thudGain);
      thudGain.connect(this.masterGain!);
      thud.start(now);
      thud.stop(now + 0.1);
    }
  }

  /**
   * 5. エアクッション滑走中のパケット比率と速度に連動した連続空気摩擦音（「サーッ…」）
   */
  public updateSlide(speed: number, airRatio: number): void {
    if (!this.ctx || !this.slideGain || !this.slideFilter) return;
    const now = this.ctx.currentTime;

    const normSpeed = Math.max(0, Math.min(1, (speed - 3.0) / 75.0));
    const targetVol = normSpeed * (0.08 + airRatio * 0.22);
    const targetCutoff = 380 + normSpeed * 1800 + airRatio * 1400;

    this.slideGain.gain.setTargetAtTime(targetVol, now, 0.025);
    this.slideFilter.frequency.setTargetAtTime(targetCutoff, now, 0.025);
  }

  /**
   * 6. 負圧急停止時は「スッ…ピタッ」、結露水膜吸着時は湿った「ピチャッ（吸着音）」を鳴らす
   */
  public playSnapDown(isWet: boolean): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    if (isWet) {
      // 結露水膜への着地・メニスカス吸着音（「ピチャッ」）
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.028);
      osc.frequency.exponentialRampToValueAtTime(290, now + 0.075);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950, now);
      bp.Q.value = 3.5;

      gain.gain.setValueAtTime(0.26, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

      osc.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.09);
    } else {
      // 負圧急停止の空気抜け吸着音（「スッ…ピタッ」）
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.045);

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.055);
    }
  }

  /**
   * 7. 机から落下する際の周波数スイープダウン音 (600Hz -> 110Hz) ＋ 低い着地音
   */
  public playFall(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const sweep = ctx.createOscillator();
    const sGain = ctx.createGain();
    sweep.type = 'sine';
    sweep.frequency.setValueAtTime(600, now);
    sweep.frequency.exponentialRampToValueAtTime(110, now + 0.36);

    sGain.gain.setValueAtTime(0.28, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    sweep.connect(sGain);
    sGain.connect(this.masterGain!);
    sweep.start(now);
    sweep.stop(now + 0.39);

    // 床への着地音
    const drop = ctx.createOscillator();
    const dGain = ctx.createGain();
    drop.type = 'triangle';
    drop.frequency.setValueAtTime(135, now + 0.34);
    drop.frequency.exponentialRampToValueAtTime(46, now + 0.46);

    dGain.gain.setValueAtTime(0.0001, now);
    dGain.gain.setValueAtTime(0.35, now + 0.34);
    dGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    drop.connect(dGain);
    dGain.connect(this.masterGain!);
    drop.start(now + 0.33);
    drop.stop(now + 0.5);
  }

  /**
   * 8. 勝利時の明るいアルペジオ、敗北時の短い下降音
   */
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

  /**
   * UIボタン・タブ・装備変更時の軽快なクリック音
   */
  public playUiClick(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.035);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  /**
   * ショップでアイテムを購入した際の明るいコイン・チャイム音
   */
  public playPurchase(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const freqs = [880, 1318.5];
    freqs.forEach((f, idx) => {
      const start = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.22, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.20);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.21);
    });
  }

  /**
   * ポイント不足・未解放クリック時の控えめな拒否トーン
   */
  public playUiDeny(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.09);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  private ensureReady(): boolean {
    if (!this.ctx || !this.masterGain) {
      return false;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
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
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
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
