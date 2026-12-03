import { SeriesAudioKit } from '../audio/SeriesAudioKit';
import type { DeskTheme } from '../data/StageData';

/**
 * Web Audio API リアルタイム波形合成サウンドエンジン V2.5
 * ・物理効果音 8種 + UI効果音 + 静電気バチッと放電音
 * ・シュールな放課後の教室プロシージャル環境音 (蛍光灯ハム・秒針・窓風・遠い校庭残響)
 */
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

  public playFlick(power: number): void {
    if (!this.ensureReady() || !this.whiteNoiseBuffer) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const p = Math.max(0.1, Math.min(1.0, power));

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

  public playHit(impact: number): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const imp = Math.max(0.08, Math.min(1.0, impact));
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
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    if (isWet) {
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

  public playPurchase(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    [880, 1318.5].forEach((f, idx) => {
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
