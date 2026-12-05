/**
 * 【シリーズ共通 FX】スクリーン空間パーティクル（固定プール・GC レス）
 *  ・dust     : 衝突で舞うチョーク粉／木粉の柔らかい煙
 *  ・chip     : 弾け飛ぶ細かい破片（放物線で落ちる）
 *  ・spark    : 加算合成の光る火花ストリーク
 *  ・confetti : 勝利時の紙吹雪（ひらひら回転しながら落ちる）
 *  ・ring     : 衝撃の白い輪
 * 上限数を超えたら古いものから再利用するので、連続衝突でも重くならない。
 */

export type ParticleKind = 'dust' | 'chip' | 'spark' | 'confetti' | 'ring';

interface Particle {
  alive: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  rot: number;
  vrot: number;
  color: string;
  /** 紙吹雪のひらひら位相 */
  flutter: number;
}

export const CONFETTI_COLORS = ['#F2B705', '#E05A47', '#4CC9F0', '#52B788', '#F4F1EA', '#f472b6'];

const SHADED_CACHE = new Map<string, string>();
/** 紙吹雪の裏面（少し暗い色） */
function shadeConfetti(hex: string): string {
  let v = SHADED_CACHE.get(hex);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = `rgb(${Math.round(((n >> 16) & 255) * 0.72)}, ${Math.round(((n >> 8) & 255) * 0.72)}, ${Math.round((n & 255) * 0.72)})`;
    SHADED_CACHE.set(hex, v);
  }
  return v;
}

export class ParticleField {
  private readonly pool: Particle[] = [];
  private cursor = 0;
  private rnd: () => number;

  public constructor(private readonly capacity = 420, seed = 1234) {
    let s = seed >>> 0;
    this.rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < capacity; i++) {
      this.pool.push({
        alive: false,
        kind: 'dust',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        age: 0,
        life: 1,
        size: 1,
        rot: 0,
        vrot: 0,
        color: '#fff',
        flutter: 0
      });
    }
  }

  public get activeCount(): number {
    let n = 0;
    for (const p of this.pool) if (p.alive) n++;
    return n;
  }

  public clear(): void {
    for (const p of this.pool) p.alive = false;
  }

  private spawn(kind: ParticleKind, x: number, y: number, vx: number, vy: number, life: number, size: number, color: string): Particle {
    // 空きスロットを探し、無ければリング状に一番古いものを上書き
    let p = this.pool[this.cursor];
    for (let i = 0; i < this.capacity; i++) {
      const idx = (this.cursor + i) % this.capacity;
      if (!this.pool[idx].alive) {
        p = this.pool[idx];
        this.cursor = (idx + 1) % this.capacity;
        break;
      }
      if (i === this.capacity - 1) {
        this.cursor = (this.cursor + 1) % this.capacity;
      }
    }
    p.alive = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.age = 0;
    p.life = life;
    p.size = size;
    p.rot = this.rnd() * Math.PI * 2;
    p.vrot = (this.rnd() - 0.5) * 12;
    p.color = color;
    p.flutter = this.rnd() * Math.PI * 2;
    return p;
  }

  /**
   * 衝突インパクト：粉煙＋破片＋火花＋衝撃リング
   * @param intensity 0..1
   * @param dustColor 天板の素材色に合わせた粉の色（rgb 文字列 "r, g, b"）
   */
  public burstImpact(x: number, y: number, intensity: number, scale: number, dustColor = '244, 241, 234'): void {
    const k = Math.max(0.15, Math.min(1, intensity));
    const r = this.rnd;
    const dustN = Math.round(4 + k * 6);
    for (let i = 0; i < dustN; i++) {
      const a = r() * Math.PI * 2;
      const sp = (12 + r() * 46 * k) * scale;
      this.spawn('dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp * 0.7, 0.55 + r() * 0.6, (4 + r() * 6 * k) * scale, `rgba(${dustColor}, 1)`);
    }
    const chipN = Math.round(3 + k * 8);
    for (let i = 0; i < chipN; i++) {
      const a = r() * Math.PI * 2;
      const sp = (60 + r() * 160 * k) * scale;
      this.spawn('chip', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 40 * scale, 0.35 + r() * 0.35, (1.2 + r() * 2.2) * scale, r() < 0.5 ? '#fff6dc' : '#d9c39a');
    }
    const sparkN = Math.round(2 + k * 6);
    for (let i = 0; i < sparkN; i++) {
      const a = r() * Math.PI * 2;
      const sp = (150 + r() * 260 * k) * scale;
      this.spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.14 + r() * 0.16, (1.4 + k * 1.4) * scale, 'rgba(255, 236, 170, 1)');
    }
    if (k > 0.3) {
      this.spawn('ring', x, y, 0, 0, 0.32, (16 + 36 * k) * scale, 'rgba(255, 252, 240, 1)');
    }
  }

  /** 段ボールが破れた紙片（茶色の芯と白い表紙の切れ端が飛び散って落ちる） */
  public burstPaper(x: number, y: number, intensity: number, scale: number): void {
    const k = Math.max(0.2, Math.min(1, intensity));
    const r = this.rnd;
    const n = Math.round(8 + k * 14);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const sp = (40 + r() * 150 * k) * scale;
      const c = r() < 0.6 ? (r() < 0.5 ? '#b0824f' : '#8a6239') : '#f6f0e1';
      this.spawn('chip', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 70 * scale, 0.5 + r() * 0.5, (2 + r() * 3.2) * scale, c);
    }
    const dustN = Math.round(3 + k * 4);
    for (let i = 0; i < dustN; i++) {
      const a = r() * Math.PI * 2;
      const sp = (10 + r() * 30) * scale;
      this.spawn('dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp * 0.6, 0.5 + r() * 0.4, (5 + r() * 5) * scale, 'rgba(176, 130, 82, 1)');
    }
  }

  /** 机から落ちた瞬間の大きな粉けむり */
  public burstFall(x: number, y: number, scale: number): void {
    for (let i = 0; i < 18; i++) {
      const a = this.rnd() * Math.PI * 2;
      const sp = (20 + this.rnd() * 70) * scale;
      this.spawn('dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp * 0.6, 0.8 + this.rnd() * 0.7, (8 + this.rnd() * 14) * scale, 'rgba(244, 241, 234, 1)');
    }
    this.spawn('ring', x, y, 0, 0, 0.45, 70 * scale, 'rgba(244, 241, 234, 1)');
  }

  /** 勝利の紙吹雪を画面上端から降らせる */
  public rainConfetti(vw: number, count: number, scale = 1): void {
    for (let i = 0; i < count; i++) {
      const x = this.rnd() * vw;
      const y = -20 - this.rnd() * 160;
      this.spawn(
        'confetti',
        x,
        y,
        (this.rnd() - 0.5) * 60,
        60 + this.rnd() * 90,
        3.2 + this.rnd() * 2.2,
        (5 + this.rnd() * 5) * scale,
        CONFETTI_COLORS[Math.floor(this.rnd() * CONFETTI_COLORS.length)]
      );
    }
  }

  /** 紙吹雪を中心から打ち上げる（クラッカー） */
  public popConfetti(x: number, y: number, count: number, scale = 1): void {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * 0.5 + (this.rnd() - 0.5) * 1.9;
      const sp = 260 + this.rnd() * 320;
      this.spawn(
        'confetti',
        x,
        y,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        2.6 + this.rnd() * 1.8,
        (5 + this.rnd() * 5) * scale,
        CONFETTI_COLORS[Math.floor(this.rnd() * CONFETTI_COLORS.length)]
      );
    }
  }

  public update(dt: number): void {
    if (dt <= 0) return;
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        continue;
      }
      switch (p.kind) {
        case 'dust': {
          const drag = Math.exp(-3.2 * dt);
          p.vx *= drag;
          p.vy *= drag;
          p.vy -= 6 * dt; // 粉はふわっと上へ
          break;
        }
        case 'chip':
          p.vy += 520 * dt;
          p.vx *= Math.exp(-1.5 * dt);
          break;
        case 'spark': {
          const drag = Math.exp(-6 * dt);
          p.vx *= drag;
          p.vy *= drag;
          break;
        }
        case 'confetti': {
          // 空気抵抗で終端速度に近づき、左右にひらひら
          p.vy += 260 * dt;
          p.vx *= Math.exp(-2.2 * dt);
          p.vy = Math.min(p.vy, 120 + Math.sin(p.flutter) * 30);
          p.flutter += dt * (4 + (p.size % 3));
          p.x += Math.sin(p.flutter) * 32 * dt;
          break;
        }
        default:
          break;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }
  }

  /**
   * @param layer 'under' は粉・リング（物体の下）、'over' は破片・火花、'confetti' は紙吹雪（UI の上）
   */
  public draw(ctx: CanvasRenderingContext2D, layer: 'under' | 'over' | 'confetti'): void {
    ctx.save();
    // 'over' レイヤーは火花の加算合成のみ（破片も少し光って見えるが、合成モード切替を1回に抑えて軽くする）
    if (layer === 'over') ctx.globalCompositeOperation = 'lighter';
    for (const p of this.pool) {
      if (!p.alive) continue;
      const t = p.age / p.life;
      const pl = p.kind === 'dust' || p.kind === 'ring' ? 'under' : p.kind === 'confetti' ? 'confetti' : 'over';
      if (pl !== layer) continue;
      if (p.kind === 'dust') {
        const grow = 1 + t * 1.3;
        ctx.globalAlpha = 0.4 * (1 - t) * (t < 0.1 ? t / 0.1 : 1);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * grow, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'ring') {
        ctx.globalAlpha = 0.7 * (1 - t);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * (1 - t) + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.3 + t * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'chip') {
        ctx.globalAlpha = 1 - t * t;
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
        ctx.restore();
      } else if (p.kind === 'spark') {
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else {
        // 紙吹雪：裏表で明暗が変わる長方形（回転で幅が伸び縮み）
        const fade = t > 0.8 ? (1 - t) / 0.2 : 1;
        ctx.globalAlpha = fade;
        // 回転した長方形を4頂点のパスで直接描く（save/restore を使わず軽量化）
        const flip = Math.cos(p.flutter * 1.7);
        const hw = p.size * 0.5;
        const hh = p.size * 0.3 * Math.max(0.12, Math.abs(flip));
        const c = Math.cos(p.rot);
        const sn = Math.sin(p.rot);
        ctx.fillStyle = flip < 0 ? shadeConfetti(p.color) : p.color;
        ctx.beginPath();
        ctx.moveTo(p.x - hw * c + hh * sn, p.y - hw * sn - hh * c);
        ctx.lineTo(p.x + hw * c + hh * sn, p.y + hw * sn - hh * c);
        ctx.lineTo(p.x + hw * c - hh * sn, p.y + hw * sn + hh * c);
        ctx.lineTo(p.x - hw * c - hh * sn, p.y - hw * sn + hh * c);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
