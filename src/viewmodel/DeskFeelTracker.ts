import type { PhysicsStepEvents, PhysicsWorld, RulerBodyEntity } from '../core/PhysicsWorld';
import { extractEulerAndFlip } from '../core/PhysicsWorld';
import type { DeskWearMark, DeskWearState, TeeterPose } from './GameBattleUiState';

/**
 * 【V3.2 机上リアリティ】物理には一切書き戻さない「見た目と音」だけの机の手触り層。
 *  ① 縁グラつき：重心が机の縁ぎりぎりで止まった定規が、縁を支点にシーソーしてカタカタ鳴る
 *  ② 使用痕：角が天板を擦った跡・強い衝突の凹み・消しカスがラウンドをまたいで机に残る
 * 決定論リプレイに影響しないよう、乱数は座標ハッシュだけを使う。
 */

const MAX_MARKS = 900;
/** 擦り跡を1本足す最小移動距離(cm) */
const SCUFF_STEP_CM = 0.7;
/** シーソー揺れの角周波数（約 3.4Hz） */
const TEETER_OMEGA = Math.PI * 2 * 3.4;

interface TeeterState {
  amp: number;
  phase: number;
  edgeX: number;
  edgeY: number;
  nx: number;
  ny: number;
  /** 0..1：重心が縁にどれだけ近いか（1 = 縁の真上） */
  closeness: number;
  wasMovingSpeed: number;
  lastHalfCycle: number;
}

interface EdgeCandidate {
  edgeX: number;
  edgeY: number;
  nx: number;
  ny: number;
  closeness: number;
}

function hash01(a: number, b: number, c: number): number {
  let h = Math.imul(Math.round(a * 97) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ Math.round(b * 131), 0xc2b2ae35);
  h = Math.imul(h ^ Math.round(c * 17), 0x27d4eb2f);
  h ^= h >>> 15;
  return ((h >>> 0) & 0xffffff) / 0x1000000;
}

export class DeskFeelTracker {
  private marks: DeskWearMark[] = [];
  private epoch = 0;
  private stageKey = '';
  private readonly lastCorner = new Map<string, { x: number; y: number }>();
  private readonly teeters = new Map<string, TeeterState>();
  private pendingTaps: number[] = [];
  private readonly recentSpeed = new Map<string, number>();
  /** 縁で止まった揺れを一度だけ起こすための印（再び動き出すと外れる） */
  private readonly arrived = new Set<string>();

  /** ステージ（机）が変わったら使用痕を消す。同じ机ならラウンドをまたいで残す */
  public bindStage(key: string): void {
    if (key === this.stageKey) return;
    this.stageKey = key;
    this.marks = [];
    this.epoch++;
    this.lastCorner.clear();
    this.teeters.clear();
    this.recentSpeed.clear();
    this.arrived.clear();
  }

  /** ラウンド開始時：定規が置き直されるので擦り跡の連続とシーソーだけを切る */
  public resetBodies(): void {
    this.lastCorner.clear();
    this.teeters.clear();
    this.recentSpeed.clear();
    this.arrived.clear();
  }

  public get wearState(): DeskWearState {
    return { epoch: this.epoch, marks: this.marks };
  }

  public teeterOf(id: string): TeeterPose | null {
    const t = this.teeters.get(id);
    if (!t || t.amp < 0.004) return null;
    return { edgeX: t.edgeX, edgeY: t.edgeY, nx: t.nx, ny: t.ny, angle: t.amp * Math.abs(Math.sin(t.phase)) };
  }

  /** 鳴らすべきシーソーの「カタッ」（強さ 0..1） */
  public takeTaps(): number[] {
    const out = this.pendingTaps;
    this.pendingTaps = [];
    return out;
  }

  private pushMark(m: DeskWearMark): void {
    if (this.marks.length >= MAX_MARKS) return;
    this.marks.push(m);
  }

  /** 物理 1 ステップごとに呼ぶ */
  public onPhysicsStep(world: PhysicsWorld, events: PhysicsStepEvents, deskW: number, deskH: number): void {
    const hw = deskW * 0.5;
    const hh = deskH * 0.5;

    for (const r of world.rulers) {
      if (r.isFallen) {
        this.lastCorner.delete(r.id);
        this.teeters.delete(r.id);
        continue;
      }
      this.trackScuff(r, hw, hh);
      this.trackTeeter(r, hw, hh);
    }

    for (const imp of events.impacts) {
      const x = imp.position.x;
      const y = imp.position.y;
      if (Math.abs(x) > hw - 0.2 || Math.abs(y) > hh - 0.2) continue;
      // 強い衝突は天板に小さな凹み（打痕）を残す
      if (imp.intensity > 0.32) {
        this.pushMark({ kind: 'dent', x, y, x2: x, y2: y, strength: Math.min(1, (imp.intensity - 0.32) / 0.6), seed: hash01(x, y, this.marks.length) });
      }
      // 消しゴム（MONO / 王様）絡みの衝突は消しカスが散って残る
      const nearEraser =
        world.obstacles.some(
          (o) => o.kind === 'mono_eraser' && o.body && Math.hypot(o.body.position.x - x, o.body.position.y - y) < 4.8
        ) || world.rulers.some((r) => r.isKing && !r.isFallen && Math.hypot(r.body.position.x - x, r.body.position.y - y) < 5.5);
      if (nearEraser) {
        const n = 2 + Math.round(imp.intensity * 5);
        for (let k = 0; k < n; k++) {
          const a = hash01(x, y, k * 3 + 1) * Math.PI * 2;
          const d = 0.6 + hash01(y, x, k * 5 + 2) * (1.5 + imp.intensity * 3.5);
          const cx = Math.max(-hw + 0.3, Math.min(hw - 0.3, x + Math.cos(a) * d));
          const cy = Math.max(-hh + 0.3, Math.min(hh - 0.3, y + Math.sin(a) * d));
          this.pushMark({ kind: 'crumb', x: cx, y: cy, x2: cx, y2: cy, strength: 0.4 + hash01(cx, cy, k) * 0.6, seed: hash01(cy, cx, k + 9) });
        }
      }
      // 衝突の振動は、縁で釣り合っている定規をグラつかせる
      for (const [id, t] of this.teeters) {
        const r = world.rulers.find((q) => q.id === id);
        if (!r) continue;
        const dist = Math.hypot(r.body.position.x - x, r.body.position.y - y);
        const reach = Math.max(0.15, 1 - dist / 60);
        t.amp = Math.min(0.2, t.amp + imp.intensity * 0.09 * reach * (0.4 + t.closeness));
      }
    }
  }

  /** 毎フレーム（実時間）：シーソー揺れの位相を進め、天板を叩くたびにカタッ */
  public tick(dt: number): void {
    for (const t of this.teeters.values()) {
      if (t.amp < 0.004) {
        t.amp = 0;
        continue;
      }
      t.phase += dt * TEETER_OMEGA;
      const half = Math.floor(t.phase / Math.PI);
      if (half !== t.lastHalfCycle) {
        t.lastHalfCycle = half;
        this.pendingTaps.push(Math.min(1, t.amp * 6));
      }
      // 縁ぎりぎりほど復元力が弱く、長く揺れる
      t.amp *= Math.exp(-(4.2 - t.closeness * 2.2) * dt);
    }
  }

  private trackScuff(r: RulerBodyEntity, hw: number, hh: number): void {
    const b = r.body;
    const speed = Math.hypot(b.velocity.x, b.velocity.y);
    const s = r.packetSummary;
    const { yaw, pitch, roll } = extractEulerAndFlip(b.quaternion);
    const tilted = Math.abs(pitch) > 0.05 || Math.abs(roll) > 0.05;
    const onDesk = b.position.z < Math.max(0.6, r.spec.thickness * 0.65 + 0.4) || tilted;
    // エアクッションで浮いている間は擦れない。減速して天板に貼りつく区間（止まり際）や角が刺さった時だけ跡が残る
    const grip = Math.max(s.negativeSnapRatio, 1 - s.airRatio - s.wetRatio - s.powderRatio);
    const digging = s.contactCount > 0 && onDesk && speed > 7 && (grip > 0.3 || tilted);
    if (!digging) {
      this.lastCorner.delete(r.id);
      return;
    }
    // 一番低い角（天板に食い込んでいる角）を探す
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    let best = { x: b.position.x, y: b.position.y };
    let lowest = Infinity;
    for (const v of r.spec.localPolygon) {
      const z = -v.x * Math.sin(pitch) + v.y * Math.sin(roll);
      if (z < lowest - 1e-4) {
        lowest = z;
        best = { x: b.position.x + v.x * c - v.y * sn, y: b.position.y + v.x * sn + v.y * c };
      }
    }
    if (!tilted) {
      // 平らに擦っているときは進行方向後ろ側の縁の中点を使う（擦れは後縁に出やすい）
      const ux = -b.velocity.x / speed;
      const uy = -b.velocity.y / speed;
      let far = -Infinity;
      for (const v of r.spec.localPolygon) {
        const wx = v.x * c - v.y * sn;
        const wy = v.x * sn + v.y * c;
        const d = wx * ux + wy * uy;
        if (d > far) {
          far = d;
          best = { x: b.position.x + wx * 0.85, y: b.position.y + wy * 0.85 };
        }
      }
    }
    if (Math.abs(best.x) > hw || Math.abs(best.y) > hh) {
      this.lastCorner.delete(r.id);
      return;
    }
    const prev = this.lastCorner.get(r.id);
    if (!prev) {
      this.lastCorner.set(r.id, best);
      return;
    }
    const d = Math.hypot(best.x - prev.x, best.y - prev.y);
    if (d < SCUFF_STEP_CM) return;
    if (d < 6) {
      const strength = Math.min(1, (speed - 4) / 50) * (tilted ? 1 : 0.4 + grip * 0.4) * (0.5 + r.spec.taperSharpness * 0.5);
      this.pushMark({ kind: 'scuff', x: prev.x, y: prev.y, x2: best.x, y2: best.y, strength: Math.max(0.15, strength), seed: hash01(best.x, best.y, d) });
    }
    this.lastCorner.set(r.id, best);
  }

  private edgeCandidate(r: RulerBodyEntity, hw: number, hh: number): EdgeCandidate | null {
    const b = r.body;
    const { yaw } = extractEulerAndFlip(b.quaternion);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    let maxX = -Infinity;
    let minX = Infinity;
    let maxY = -Infinity;
    let minY = Infinity;
    for (const v of r.spec.localPolygon) {
      const wx = b.position.x + v.x * c - v.y * sn;
      const wy = b.position.y + v.x * sn + v.y * c;
      maxX = Math.max(maxX, wx);
      minX = Math.min(minX, wx);
      maxY = Math.max(maxY, wy);
      minY = Math.min(minY, wy);
    }
    const reach = Math.max(r.spec.length, r.spec.width) * 0.5;
    const zone = Math.max(0.8, Math.min(2.6, reach * 0.2));
    let best: EdgeCandidate | null = null;
    const consider = (overhang: number, margin: number, ex: number, ey: number, nx: number, ny: number): void => {
      if (overhang <= 0.4 || margin < 0 || margin > zone) return;
      const closeness = 1 - margin / zone;
      if (!best || closeness > best.closeness) best = { edgeX: ex, edgeY: ey, nx, ny, closeness };
    };
    const px = b.position.x;
    const py = b.position.y;
    consider(maxX - hw, hw - px, hw, py, 1, 0);
    consider(-hw - minX, px + hw, -hw, py, -1, 0);
    consider(maxY - hh, hh - py, px, hh, 0, 1);
    consider(-hh - minY, py + hh, px, -hh, 0, -1);
    return best;
  }

  private trackTeeter(r: RulerBodyEntity, hw: number, hh: number): void {
    const b = r.body;
    const speed = Math.hypot(b.velocity.x, b.velocity.y);
    // 直前まで動いていたか（止まる直前の速さを減衰つきで覚えておく）
    const recent = Math.max((this.recentSpeed.get(r.id) ?? 0) * 0.9, speed);
    this.recentSpeed.set(r.id, recent);
    let t = this.teeters.get(r.id);
    const resting = speed < 0.8 && Math.abs(b.angularVelocity.z) < 0.6 && b.position.z < 1.2 && !r.isKing;
    if (!resting) {
      if (t) t.amp *= 0.8;
      if (speed > 2) this.arrived.delete(r.id);
      return;
    }
    const cand = this.edgeCandidate(r, hw, hh);
    if (!cand) {
      if (t) t.amp = 0;
      return;
    }
    if (!t) {
      t = { amp: 0, phase: 0, edgeX: 0, edgeY: 0, nx: 1, ny: 0, closeness: 0, wasMovingSpeed: 0, lastHalfCycle: 0 };
      this.teeters.set(r.id, t);
    }
    t.edgeX = cand.edgeX;
    t.edgeY = cand.edgeY;
    t.nx = cand.nx;
    t.ny = cand.ny;
    t.closeness = cand.closeness;
    if (recent > 1.5 && !this.arrived.has(r.id)) {
      // 滑ってきて縁ぎりぎりで止まった瞬間：ぐらっと大きく揺れる
      this.arrived.add(r.id);
      t.amp = Math.min(0.2, 0.05 + cand.closeness * 0.11 + Math.min(0.04, recent * 0.0015));
      t.phase = 0;
      t.lastHalfCycle = 0;
    }
  }
}
