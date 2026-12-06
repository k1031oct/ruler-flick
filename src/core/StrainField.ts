import type { Vec2 } from '../data/StationeryCatalog';

/**
 * 【V3.0 コアエンジン刷新】マルチスケール空間歪み場（Strain Field）
 *
 * 仕様書 06「完全空間歪み物理モデル」の4大物理プロセスを担う純粋TSモジュール（DOM/Canvas非依存・決定論的）。
 *
 *  1. 操作入力：鉛筆キャップで空間の布をつまむ → 弾性歪みポテンシャル U = ½ k |Δx|² を蓄積し、
 *     リリースの瞬間に接触点へ指向性の圧縮波（運動量フロー P）を放出する。
 *     圧縮波は接触点（端 or 中心）で物体へ受け渡されるため、端をつまめば回転（渦度）、中心なら直進が自然に創発する。
 *  2. 密度結合スケーリング：各物体は α = ρ_space / ρ_object で場の流れに引きずられる。
 *     重い定規・消しゴムは α が極小で他者の風圧ではほぼ動かず、軽いチョーク粉・消しカスだけが航跡とカルマン渦に舞う。
 *  3. 非圧縮ハードコア壁：物体同士の接触反発は剛体ソルバー（cannon-es）が担当し、場はその衝撃を波として受け取る。
 *  4. 散逸：机面の粗さ・傷・水滴を散逸係数 γ として場の減衰に反映する（溝方向の異方性は SpatialPacketGrid 側の摩擦で実装）。
 *
 * 剛体の接触解決（めり込み防止）は数値安定性のため cannon-es に残し、
 * 「入力 → 運動量の受け渡し」「物体の航跡 → 気流 → 軽い粒子」の経路を本フィールドに一本化している。
 */

export interface StrainBodyProbe {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  /** 占有半径（cm、航跡・渦の放出幅） */
  readonly radius: number;
  /** 密度結合定数 α = ρ_space / ρ_object */
  readonly alpha: number;
}

export interface StrainPulse {
  readonly bodyId: string;
  readonly anchorLocal: Vec2;
  readonly dir: Vec2;
  /** まだ物体へ受け渡されていない運動量（質量×速度） */
  remaining: number;
  /** 鉛直ホップ成分の残量 */
  remainingHop: number;
}

export interface PulseTransfer {
  readonly bodyId: string;
  readonly anchorLocal: Vec2;
  readonly impulse: { readonly x: number; readonly y: number; readonly z: number };
}

export interface DustMote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  readonly maxLife: number;
  /** 0: チョーク粉, 1: 消しカス */
  readonly kind: 0 | 1;
  readonly alpha: number;
}

export interface StrainChargeState {
  readonly anchorWorld: Vec2;
  readonly cursorWorld: Vec2;
  readonly potential: number;
}

/** 空間の弾性係数 k_space（U = ½ k |Δx|²） */
export const SPACE_STIFFNESS = 1.0;
/** 圧縮波が1サブステップで物体へ受け渡される割合 */
const PULSE_TRANSFER_RATE = 0.5;
/** 受け渡し時に周囲の空間へ漏れて気流になる割合 */
const PULSE_LEAK_RATE = 0.03;
/** 物体の航跡として空間に引きずられる運動量係数 */
const WAKE_DRAG_COEFF = 0.22;
/** 側方カルマン渦の放出係数 */
const VORTEX_SHED_COEFF = 0.035;
const MAX_DUST = 220;

export class StrainField {
  public readonly cellSize = 1.0;
  public readonly cols: number;
  public readonly rows: number;
  public readonly halfW: number;
  public readonly halfH: number;

  /** 運動量フロー密度（空気の流れ, cm/s 相当） */
  public readonly flowX: Float32Array;
  public readonly flowY: Float32Array;
  /** 渦度 ω（反時計回り正） */
  public readonly vorticity: Float32Array;
  /** 散逸係数 γ（1/s） */
  public readonly gamma: Float32Array;

  private readonly scratchX: Float32Array;
  private readonly scratchY: Float32Array;

  private pulses: StrainPulse[] = [];
  private charge: StrainChargeState | null = null;
  public readonly dust: DustMote[] = [];

  /** 無重力時は空気の粘性散逸が下がり、渦が長く残留する */
  private dissipationScale = 1.0;
  private vortexScale = 1.0;
  private dustSeed = 0x9e3779b9;

  public constructor(deskWidth: number, deskHeight: number, roughnessAt: (x: number, y: number) => number) {
    this.halfW = deskWidth * 0.5;
    this.halfH = deskHeight * 0.5;
    this.cols = Math.max(4, Math.ceil(deskWidth / this.cellSize));
    this.rows = Math.max(4, Math.ceil(deskHeight / this.cellSize));
    const n = this.cols * this.rows;
    this.flowX = new Float32Array(n);
    this.flowY = new Float32Array(n);
    this.vorticity = new Float32Array(n);
    this.gamma = new Float32Array(n);
    this.scratchX = new Float32Array(n);
    this.scratchY = new Float32Array(n);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const wx = -this.halfW + (c + 0.5) * this.cellSize;
        const wy = -this.halfH + (r + 0.5) * this.cellSize;
        // 粗い面ほど歪みの波が微細振動（熱）へ散逸しやすい
        this.gamma[r * this.cols + c] = 1.6 + roughnessAt(wx, wy) * 4.5;
      }
    }
  }

  // ---------------------------------------------------------------------
  // 1. 操作入力：弾性歪みポテンシャルの蓄積と解放
  // ---------------------------------------------------------------------

  public static strainPotential(anchorWorld: Vec2, cursorWorld: Vec2, k = SPACE_STIFFNESS): number {
    const dx = cursorWorld.x - anchorWorld.x;
    const dy = cursorWorld.y - anchorWorld.y;
    return 0.5 * k * (dx * dx + dy * dy);
  }

  public setCharge(anchorWorld: Vec2, cursorWorld: Vec2): number {
    const potential = StrainField.strainPotential(anchorWorld, cursorWorld);
    this.charge = { anchorWorld, cursorWorld, potential };
    return potential;
  }

  public clearCharge(): void {
    this.charge = null;
  }

  public getCharge(): StrainChargeState | null {
    return this.charge;
  }

  /**
   * リリース：拘束が解けた空間が弾性復元し、接触点に指向性の圧縮波（運動量 P）を放出する
   */
  public releasePulse(bodyId: string, anchorLocal: Vec2, dir: Vec2, momentum: number, hopMomentum: number): void {
    this.charge = null;
    const len = Math.hypot(dir.x, dir.y) || 1;
    // 受け渡し時の漏れ分を見込んで、物体に届く総運動量が入力と一致するよう補正
    const compensated = momentum / (1 - PULSE_LEAK_RATE);
    this.pulses.push({
      bodyId,
      anchorLocal: { ...anchorLocal },
      dir: { x: dir.x / len, y: dir.y / len },
      remaining: compensated,
      remainingHop: hopMomentum
    });
  }

  public hasActivePulses(): boolean {
    return this.pulses.length > 0;
  }

  /**
   * 圧縮波を接触点の物体へ受け渡す（1サブステップ分）。漏れた分は接触点周りの気流になる。
   */
  public transferPulses(resolveAnchorWorld: (bodyId: string, anchorLocal: Vec2) => Vec2 | null): PulseTransfer[] {
    const out: PulseTransfer[] = [];
    for (const p of this.pulses) {
      const anchorWorld = resolveAnchorWorld(p.bodyId, p.anchorLocal);
      if (!anchorWorld) {
        p.remaining = 0;
        continue;
      }
      // 残量がわずかになったら残り全部を受け渡して終了（総運動量を保存）
      const finishing = p.remaining < 0.02 && p.remainingHop < 0.02;
      const chunk = finishing ? p.remaining : p.remaining * PULSE_TRANSFER_RATE;
      const hopChunk = finishing ? p.remainingHop : p.remainingHop * PULSE_TRANSFER_RATE;
      p.remaining -= chunk;
      p.remainingHop -= hopChunk;
      const toBody = chunk * (1 - PULSE_LEAK_RATE);
      const leak = chunk * PULSE_LEAK_RATE;
      out.push({
        bodyId: p.bodyId,
        anchorLocal: p.anchorLocal,
        impulse: { x: p.dir.x * toBody, y: p.dir.y * toBody, z: hopChunk }
      });
      this.depositGaussian(anchorWorld.x, anchorWorld.y, p.dir.x * leak * 40, p.dir.y * leak * 40, 1.6);
    }
    this.pulses = this.pulses.filter((p) => p.remaining > 0 || p.remainingHop > 0);
    return out;
  }

  // ---------------------------------------------------------------------
  // 2. 密度結合：物体の航跡・カルマン渦 → 気流 → 軽い粒子 / 重い物体へのフィードバック
  // ---------------------------------------------------------------------

  public setZeroGravity(on: boolean): void {
    this.dissipationScale = on ? 0.25 : 1.0;
    this.vortexScale = on ? 3.2 : 1.0;
  }

  public getVortexScale(): number {
    return this.vortexScale;
  }

  /**
   * 物体の航跡を場へ書き込み、場から物体が受ける力（密度結合 α でスケール）を返す
   */
  public coupleBodies(bodies: ReadonlyArray<StrainBodyProbe>): Map<string, { fx: number; fy: number; torqueZ: number }> {
    const forces = new Map<string, { fx: number; fy: number; torqueZ: number }>();
    for (const b of bodies) {
      const speed = Math.hypot(b.vx, b.vy);
      // 物体周辺の流れと渦度を読む（自分の航跡を書き込む前に読む）
      const s = this.sampleFlow(b.x, b.y);
      forces.set(b.id, {
        fx: b.alpha * (s.flowX - b.vx) * 0.6,
        fy: b.alpha * (s.flowY - b.vy) * 0.6,
        torqueZ: b.alpha * s.vorticity * 4.0 * this.vortexScale
      });

      if (speed < 2.0) continue;
      const ux = b.vx / speed;
      const uy = b.vy / speed;
      // 航跡：物体の後方の空気が引きずられる
      const backX = b.x - ux * b.radius * 0.8;
      const backY = b.y - uy * b.radius * 0.8;
      this.depositGaussian(backX, backY, b.vx * WAKE_DRAG_COEFF, b.vy * WAKE_DRAG_COEFF, b.radius * 0.6);
      // 側方カルマン渦：進行方向の左右に逆回転の渦を交互に放出
      const nx = -uy;
      const ny = ux;
      const shed = speed * VORTEX_SHED_COEFF * this.vortexScale;
      this.depositVorticity(backX + nx * b.radius * 0.7, backY + ny * b.radius * 0.7, shed);
      this.depositVorticity(backX - nx * b.radius * 0.7, backY - ny * b.radius * 0.7, -shed);
    }
    return forces;
  }

  /**
   * 場の時間発展：拡散（波の伝播）＋ 渦度による流れの回転 ＋ 散逸 γ による減衰
   */
  /** 【V3.4】CPU の先読み用：流れ・渦・未解放の波を消して静かな場に戻す */
  public resetForLookahead(): void {
    this.pulses = [];
    this.charge = null;
    this.flowX.fill(0);
    this.flowY.fill(0);
    this.vorticity.fill(0);
  }

  public step(dt: number): void {
    const { cols, rows } = this;
    const diff = Math.min(0.24, 6.0 * dt);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const l = c > 0 ? i - 1 : i;
        const rr = c < cols - 1 ? i + 1 : i;
        const u = r > 0 ? i - cols : i;
        const d = r < rows - 1 ? i + cols : i;
        const lapX = this.flowX[l] + this.flowX[rr] + this.flowX[u] + this.flowX[d] - 4 * this.flowX[i];
        const lapY = this.flowY[l] + this.flowY[rr] + this.flowY[u] + this.flowY[d] - 4 * this.flowY[i];
        let fx = this.flowX[i] + lapX * diff;
        let fy = this.flowY[i] + lapY * diff;
        // 渦度による回転（ω × flow の簡易近似）
        const w = this.vorticity[i] * dt;
        const rx = fx - fy * w;
        const ry = fy + fx * w;
        fx = rx;
        fy = ry;
        const decay = Math.exp(-this.gamma[i] * this.dissipationScale * dt);
        this.scratchX[i] = fx * decay;
        this.scratchY[i] = fy * decay;
        this.vorticity[i] *= Math.exp(-this.gamma[i] * 0.55 * this.dissipationScale * dt);
      }
    }
    this.flowX.set(this.scratchX);
    this.flowY.set(this.scratchY);
    this.stepDust(dt);
  }

  public sampleFlow(x: number, y: number): { flowX: number; flowY: number; vorticity: number } {
    const c = Math.floor((x + this.halfW) / this.cellSize);
    const r = Math.floor((y + this.halfH) / this.cellSize);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return { flowX: 0, flowY: 0, vorticity: 0 };
    const i = r * this.cols + c;
    return { flowX: this.flowX[i], flowY: this.flowY[i], vorticity: this.vorticity[i] };
  }

  public totalFlowEnergy(): number {
    let e = 0;
    for (let i = 0; i < this.flowX.length; i++) e += this.flowX[i] * this.flowX[i] + this.flowY[i] * this.flowY[i];
    return e;
  }

  // ---------------------------------------------------------------------
  // 軽い粒子（チョーク粉・消しカス）：α 大で気流・渦に巻き込まれて舞う
  // ---------------------------------------------------------------------

  public spawnDust(x: number, y: number, count: number, kind: 0 | 1, spread = 1.2): void {
    for (let k = 0; k < count; k++) {
      if (this.dust.length >= MAX_DUST) this.dust.shift();
      const a = this.rand() * Math.PI * 2;
      const rr = this.rand() * spread;
      this.dust.push({
        x: x + Math.cos(a) * rr,
        y: y + Math.sin(a) * rr,
        z: 0.05,
        vx: Math.cos(a) * 2,
        vy: Math.sin(a) * 2,
        vz: 0,
        life: 0,
        maxLife: 2.2 + this.rand() * 2.4,
        kind,
        alpha: kind === 0 ? 0.92 : 0.55
      });
    }
  }

  /** 無重力突入：机上の粉がフワッと浮き上がる */
  public liftAllDust(strength: number): void {
    for (const d of this.dust) d.vz += strength * (0.5 + this.rand() * 0.8);
  }

  private stepDust(dt: number): void {
    const zeroG = this.vortexScale > 1.5;
    for (let k = this.dust.length - 1; k >= 0; k--) {
      const d = this.dust[k];
      d.life += dt;
      if (d.life > d.maxLife) {
        this.dust.splice(k, 1);
        continue;
      }
      const s = this.sampleFlow(d.x, d.y);
      // 密度結合：粉は α が大きく、気流にほぼ追従する
      d.vx += (s.flowX - d.vx) * Math.min(1, d.alpha * 6 * dt);
      d.vy += (s.flowY - d.vy) * Math.min(1, d.alpha * 6 * dt);
      // 渦に巻き込まれて旋回
      const swirl = s.vorticity * 2.2;
      const svx = -d.vy * swirl * dt;
      const svy = d.vx * swirl * dt;
      d.vx += svx;
      d.vy += svy;
      // 渦の強いところでは舞い上がる
      d.vz += (Math.abs(s.vorticity) * 0.8 - (zeroG ? 0.05 : 3.5)) * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z = Math.max(0, d.z + d.vz * dt);
      if (d.z <= 0 && d.vz < 0) d.vz = 0;
      if (zeroG) d.vz *= Math.exp(-0.6 * dt);
    }
  }

  // ---------------------------------------------------------------------

  private depositGaussian(x: number, y: number, px: number, py: number, sigma: number): void {
    const rad = Math.ceil((sigma * 2) / this.cellSize);
    const c0 = Math.floor((x + this.halfW) / this.cellSize);
    const r0 = Math.floor((y + this.halfH) / this.cellSize);
    let wsum = 0;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        const d2 = (dc * dc + dr * dr) * this.cellSize * this.cellSize;
        wsum += Math.exp(-d2 / (2 * sigma * sigma));
      }
    }
    if (wsum <= 0) return;
    for (let dr = -rad; dr <= rad; dr++) {
      const r = r0 + dr;
      if (r < 0 || r >= this.rows) continue;
      for (let dc = -rad; dc <= rad; dc++) {
        const c = c0 + dc;
        if (c < 0 || c >= this.cols) continue;
        const d2 = (dc * dc + dr * dr) * this.cellSize * this.cellSize;
        const w = Math.exp(-d2 / (2 * sigma * sigma)) / wsum;
        const i = r * this.cols + c;
        this.flowX[i] += px * w * 9;
        this.flowY[i] += py * w * 9;
      }
    }
  }

  private depositVorticity(x: number, y: number, amount: number): void {
    const c = Math.floor((x + this.halfW) / this.cellSize);
    const r = Math.floor((y + this.halfH) / this.cellSize);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return;
    const i = r * this.cols + c;
    this.vorticity[i] = Math.max(-40, Math.min(40, this.vorticity[i] + amount));
  }

  /** 決定論的な粒子用乱数（xorshift32） */
  private rand(): number {
    let x = this.dustSeed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.dustSeed = x >>> 0;
    return (this.dustSeed & 0xffffff) / 0x1000000;
  }
}
