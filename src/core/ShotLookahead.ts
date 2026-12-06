import type { PhysicsWorld } from './PhysicsWorld';
import type { Owner, Vec2 } from '../data/StationeryCatalog';
import type { AiPersonaStyle } from '../data/CharacterCatalog';

/**
 * 【V3.4】CPU の「先読み」：候補ショットを実際の物理エンジンの影武者ワールドで試し打ちし、
 * 結果（誰が落ちたか・誰が机の端に追い込まれたか）で採点する。
 *
 * ・本番ワールドには一切触れない（リプレイ・決定論はそのまま）
 * ・影武者ワールドは本番と同じ机・障害物・ドラフト配置で作り、各試行の前に本番の姿勢・速度を写す
 * ・同じ盤面・同じ候補なら必ず同じ結論（端末の速さで結果が変わらない）
 */

export interface BodySnapshot {
  readonly id: string;
  readonly px: number;
  readonly py: number;
  readonly pz: number;
  readonly qx: number;
  readonly qy: number;
  readonly qz: number;
  readonly qw: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly wx: number;
  readonly wy: number;
  readonly wz: number;
  readonly isFallen: boolean;
  readonly warp: number;
}

export interface WorldSnapshot {
  readonly rulers: ReadonlyArray<BodySnapshot>;
  readonly obstacles: ReadonlyArray<BodySnapshot>;
  readonly zeroGravity: boolean;
  readonly zeroGBarrier: boolean;
}

export interface LookaheadShot {
  readonly pieceId: string;
  readonly anchorLocal: Vec2;
  readonly launchDirWorld: Vec2;
  readonly chargePower: number;
  readonly modifiers: { readonly powerScale?: number; readonly spinTorqueScale?: number; readonly hopZScale?: number };
}

export interface LookaheadScoring {
  readonly actor: Owner;
  readonly kingsGuard: boolean;
  readonly persona: AiPersonaStyle;
  readonly deskWidth: number;
  readonly deskHeight: number;
}

/** 試し打ちの最大シミュレーション時間（本番の 3.5 秒上限より少し短く） */
const MAX_ROLLOUT_STEPS = 130;

function snapBody(
  id: string,
  b: {
    position: { x: number; y: number; z: number };
    quaternion: { x: number; y: number; z: number; w: number };
    velocity: { x: number; y: number; z: number };
    angularVelocity: { x: number; y: number; z: number };
  },
  isFallen: boolean,
  warp: number
): BodySnapshot {
  return {
    id,
    px: b.position.x,
    py: b.position.y,
    pz: b.position.z,
    qx: b.quaternion.x,
    qy: b.quaternion.y,
    qz: b.quaternion.z,
    qw: b.quaternion.w,
    vx: b.velocity.x,
    vy: b.velocity.y,
    vz: b.velocity.z,
    wx: b.angularVelocity.x,
    wy: b.angularVelocity.y,
    wz: b.angularVelocity.z,
    isFallen,
    warp
  };
}

export function captureWorld(world: PhysicsWorld): WorldSnapshot {
  return {
    rulers: world.rulers.map((r) => snapBody(r.id, r.body, r.isFallen, r.dynamicThermalWarp)),
    obstacles: world.obstacles.filter((o) => o.body).map((o) => snapBody(o.id, o.body!, false, 0)),
    zeroGravity: world.isZeroGravity(),
    zeroGBarrier: world.hasZeroGBarrier()
  };
}

function applyBody(
  s: BodySnapshot,
  b: {
    position: { set(x: number, y: number, z: number): void };
    quaternion: { set(x: number, y: number, z: number, w: number): void };
    velocity: { set(x: number, y: number, z: number): void };
    angularVelocity: { set(x: number, y: number, z: number): void };
    force?: { set(x: number, y: number, z: number): void };
    torque?: { set(x: number, y: number, z: number): void };
  }
): void {
  b.position.set(s.px, s.py, s.pz);
  b.quaternion.set(s.qx, s.qy, s.qz, s.qw);
  b.velocity.set(s.vx, s.vy, s.vz);
  b.angularVelocity.set(s.wx, s.wy, s.wz);
  b.force?.set(0, 0, 0);
  b.torque?.set(0, 0, 0);
}

/** 影武者ワールドを本番のスナップショットの状態に戻す */
export function restoreWorld(world: PhysicsWorld, snap: WorldSnapshot): void {
  if (snap.zeroGravity && !world.isZeroGravity()) world.enterZeroGravity(snap.zeroGBarrier);
  if (!snap.zeroGravity && world.isZeroGravity()) world.exitZeroGravity();
  for (const s of snap.rulers) {
    const r = world.rulers.find((x) => x.id === s.id);
    if (!r) continue;
    applyBody(s, r.body);
    r.isFallen = s.isFallen;
    r.dynamicThermalWarp = s.warp;
    r.bendOscillationAmp = 0;
    r.bendOscillationPhase = 0;
  }
  for (const s of snap.obstacles) {
    const o = world.obstacles.find((x) => x.id === s.id);
    if (o?.body) applyBody(s, o.body);
  }
  world.strainField.resetForLookahead();
  world.resetSettlementTrackers();
}

/**
 * 1 本の候補を影武者ワールドで試し打ちする。数ステップずつ進められるので、
 * 遅い端末でも 1 フレームを長く止めずに済む（advance が true を返したら打ち終わり）。
 */
export class RolloutRunner {
  private steps = 0;
  private running = false;

  public constructor(private readonly world: PhysicsWorld) {}

  public get isRunning(): boolean {
    return this.running;
  }

  public begin(snap: WorldSnapshot, shot: LookaheadShot): void {
    restoreWorld(this.world, snap);
    this.world.applyEdgeSnapImpulse(shot.pieceId, shot.anchorLocal, shot.launchDirWorld, shot.chargePower, shot.modifiers);
    this.steps = 0;
    this.running = true;
  }

  /** 最大 maxSteps ステップ進める。静止したか上限に達したら true */
  public advance(maxSteps: number): boolean {
    if (!this.running) return true;
    for (let i = 0; i < maxSteps; i++) {
      this.world.stepFixed();
      this.steps++;
      if ((this.steps > 12 && this.world.areAllBodiesSettled()) || this.steps >= MAX_ROLLOUT_STEPS) {
        this.running = false;
        return true;
      }
    }
    return false;
  }
}

/** 1 本の候補を一気に最後まで試し打ちする（テスト・ツール用） */
export function rolloutShot(world: PhysicsWorld, snap: WorldSnapshot, shot: LookaheadShot): void {
  const runner = new RolloutRunner(world);
  runner.begin(snap, shot);
  while (!runner.advance(32)) {
    // 打ち終わるまで進める
  }
}

/**
 * 試し打ち後の盤面を採点する。高いほど手番側に有利。
 *  ・相手の駒が落ちた（王様護衛なら王様）＝大きな加点、自分の駒が落ちた＝大きな減点
 *  ・落ちなくても、相手を机の端へ追い込めたら加点、自分が端に残ったら減点（次の手番で落とされやすい）
 */
export function scoreOutcome(world: PhysicsWorld, sc: LookaheadScoring): number {
  const hw = sc.deskWidth * 0.5;
  const hh = sc.deskHeight * 0.5;
  const caution = sc.persona === 'fortress' || sc.persona === 'tank_boss' ? 1.45 : sc.persona === 'blitz_spin' ? 0.8 : 1.0;
  let score = 0;
  for (const r of world.rulers) {
    const mine = r.owner === sc.actor;
    const decisive = !sc.kingsGuard || r.isKing;
    const weight = decisive ? 1000 : 140;
    if (r.isFallen) {
      score += mine ? -weight * caution : weight;
      continue;
    }
    const p = r.body.position;
    const gap = Math.min(hw - Math.abs(p.x), hh - Math.abs(p.y));
    // 端から 9cm 以内に入るほど危険（2 乗で急に効く）
    const danger = Math.max(0, Math.min(1, 1 - gap / 9));
    const edgeTerm = danger * danger * (decisive ? 120 : 30);
    score += mine ? -edgeTerm * caution : edgeTerm;
  }
  return score;
}
