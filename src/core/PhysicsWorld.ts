import * as CANNON from 'cannon-es';
import type { ObstacleKind, ObstacleSpec, Owner, RulerSpec, Vec2, Vec3 } from '../data/StationeryCatalog';
import type { StageConfig } from '../data/StageData';
import {
  EMPTY_PACKET_RESULT,
  type ObstacleShadowSource,
  type RulerPacketIntegrationResult,
  type SpatialPacketGrid
} from './SpatialPacketGrid';
import { StrainField, type StrainBodyProbe } from './StrainField';

export type { Owner };

export const FIXED_DT = 1 / 60;
const SUBSTEPS = 4;
/** CPU の先読み用ワールドの細分ステップ数（精度より速さ優先） */
const LOOKAHEAD_SUBSTEPS = 2;

export interface RulerBodyEntity {
  readonly id: string;
  readonly owner: Owner;
  readonly spec: RulerSpec;
  readonly body: CANNON.Body;
  packetSummary: RulerPacketIntegrationResult;
  prevAirRatio: number;
  prevWetRatio: number;
  bendOscillationAmp: number;
  bendOscillationPhase: number;
  bendDirectionLocal: Vec2;
  /** 静電気帯電量 (0..1, 1に達するとバチッと放電スパーク！) */
  electrostaticCharge: number;
  /** 陽だまり滞在による熱膨張反り量 (0..0.6) */
  dynamicThermalWarp: number;
  isFallen: boolean;
  /** 【V3.0 王様護衛】王冠つき巨大MONO消しゴム（VIP）か */
  readonly isKing: boolean;
  /** 無重力浮遊のホバー高さ位相（決定論的） */
  readonly hoverPhase: number;
}

export interface ObstacleBodyEntity {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly spec: ObstacleSpec;
  readonly owner: Owner | null;
  readonly body: CANNON.Body | null;
  readonly padPose: { readonly x: number; readonly y: number; readonly yaw: number } | null;
}

export interface PhysicsStepEvents {
  readonly impacts: Array<{ readonly position: Vec3; readonly intensity: number; readonly triggerHitStop: boolean }>;
  readonly snapDowns: Array<{ readonly rulerId: string; readonly position: Vec3; readonly isWet: boolean }>;
  readonly electroZaps: Array<{ readonly position: Vec3 }>;
  /** 【V3.0】無重力中の外周バリア反射 */
  readonly barrierBounces: Array<{ readonly position: Vec3; readonly intensity: number }>;
}

/** 空間の密度 ρ_space（密度結合定数 α = ρ_space / ρ_object の分子） */
const RHO_SPACE = 0.0009;
/** 無重力中は机面の支えを失い、物体が空間歪み場に強く結合する */
const ZERO_G_COUPLING_MULT = 60;
/** 無重力中の外周バリアの内側マージン(cm) */
const ZERO_G_BARRIER_MARGIN = 2.2;

export function extractEulerAndFlip(q: CANNON.Quaternion): { yaw: number; pitch: number; roll: number; isFlipped: boolean } {
  const localX = q.vmult(new CANNON.Vec3(1, 0, 0));
  const localY = q.vmult(new CANNON.Vec3(0, 1, 0));
  const localZ = q.vmult(new CANNON.Vec3(0, 0, 1));
  return {
    yaw: Math.atan2(localX.y, localX.x),
    pitch: Math.asin(Math.max(-1, Math.min(1, -localX.z))),
    roll: Math.asin(Math.max(-1, Math.min(1, localY.z))),
    isFlipped: localZ.z < 0
  };
}

function createPrismPolyhedron(localPoly: ReadonlyArray<Vec2>, halfZ: number): CANNON.ConvexPolyhedron {
  const n = localPoly.length;
  const vertices: CANNON.Vec3[] = [];
  for (let i = 0; i < n; i++) vertices.push(new CANNON.Vec3(localPoly[i].x, localPoly[i].y, -halfZ));
  for (let i = 0; i < n; i++) vertices.push(new CANNON.Vec3(localPoly[i].x, localPoly[i].y, halfZ));
  const faces: number[][] = [];
  const bottom: number[] = [];
  for (let i = n - 1; i >= 0; i--) bottom.push(i);
  faces.push(bottom);
  const top: number[] = [];
  for (let i = 0; i < n; i++) top.push(n + i);
  faces.push(top);
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    faces.push([i, next, n + next, n + i]);
  }
  return new CANNON.ConvexPolyhedron({ vertices, faces });
}

function createRampPolyhedron(a: number, b: number, h: number): CANNON.ConvexPolyhedron {
  const vertices = [
    new CANNON.Vec3(-a, -b, 0),
    new CANNON.Vec3(a, -b, 0),
    new CANNON.Vec3(a, b, 0),
    new CANNON.Vec3(-a, b, 0),
    new CANNON.Vec3(a, -b, h),
    new CANNON.Vec3(a, b, h)
  ];
  const faces = [
    [0, 3, 2, 1],
    [1, 2, 5, 4],
    [0, 4, 5, 3],
    [0, 1, 4],
    [3, 5, 2]
  ];
  return new CANNON.ConvexPolyhedron({ vertices, faces });
}

/**
 * cannon-es 3D薄板物理 V2.5
 * ・乗り上げ時の操作ロック遅延解消（10フレーム連続低速判定 ＋ 重なりZ振動減衰 ＋ 1.5sハードタイムアウト）
 * ・両面計測ダブルテーパー潜り込み / 櫛の噛み合い道連れ回転 / 静電気吸着＆バチッと放電 / 最大4体乱戦対応
 */
export class PhysicsWorld {
  public readonly world: CANNON.World;
  public readonly rulers: RulerBodyEntity[] = [];
  public readonly obstacles: ObstacleBodyEntity[] = [];
  /** 【V3.0】マルチスケール空間歪み場（入力・航跡・渦・軽い粒子） */
  public readonly strainField: StrainField;
  private zeroGravity = false;
  /** 机4辺の反発力場（無重力タイム中のみ。常時無重力モードでは無効＝場外へ漂流可能） */
  private zeroGBarrier = true;
  private zeroGClock = 0;
  /** このフレームに圧縮波の受け渡し・バリア反射を受けた物体（速度急変を衝突と誤検出しないため） */
  private readonly impulsedThisFrame = new Set<string>();

  private readonly rulerMat = new CANNON.Material('ruler');
  private readonly deskMat = new CANNON.Material('desk');
  private readonly obstacleMat = new CANNON.Material('obstacle');
  private readonly rampMat = new CANNON.Material('ramp');
  private impactCooldownMs = 0;
  /** 環境（風・結露）を何ステップに 1 回更新するか（本番は 1 = 毎ステップ） */
  public envUpdateStride = 1;
  /** CPU の先読み用の軽量モード（本番では false） */
  public lookaheadLite = false;
  private envTick = 0;

  /** 連続低速フレーム数（10フレーム = 約0.16秒で即座に静止確定） */
  private lowVelocityFrames = 0;
  /** 重なり微振動等が残っている場合の経過時間（1.5秒ハードタイムアウト用） */
  private nearRestAccumSec = 0;

  public constructor(
    private readonly stage: StageConfig,
    private readonly packetGrid: SpatialPacketGrid,
    private readonly fallCriterion: 'COM' | 'EDGE_TOUCH' = 'COM'
  ) {
    this.strainField = new StrainField(stage.deskWidth, stage.deskHeight, (x, y) => packetGrid.sampleAt(x, y).roughness);
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, -98.0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    (this.world.solver as CANNON.GSSolver).iterations = 14;

    this.world.addContactMaterial(new CANNON.ContactMaterial(this.rulerMat, this.deskMat, { friction: 0.002, restitution: 0.12 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.rulerMat, this.rulerMat, { friction: 0.14, restitution: 0.42 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.rulerMat, this.obstacleMat, { friction: 0.22, restitution: 0.68 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.rulerMat, this.rampMat, { friction: 0.02, restitution: 0.05 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.deskMat, this.obstacleMat, { friction: 0.42, restitution: 0.18 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.obstacleMat, this.obstacleMat, { friction: 0.35, restitution: 0.45 }));

    const deskThickness = 6.0;
    const deskBody = new CANNON.Body({ mass: 0, material: this.deskMat, position: new CANNON.Vec3(0, 0, -deskThickness * 0.5) });
    deskBody.addShape(new CANNON.Box(new CANNON.Vec3(stage.deskWidth * 0.5, stage.deskHeight * 0.5, deskThickness * 0.5)));
    this.world.addBody(deskBody);
  }

  public addRuler(id: string, owner: Owner, spec: RulerSpec, startPos: Vec2, yawRad: number): RulerBodyEntity {
    const halfZ = Math.max(0.15, spec.thickness * 0.65);
    const isKing = Boolean(spec.isKingEraser);
    const body = new CANNON.Body({
      mass: spec.mass,
      material: this.rulerMat,
      position: new CANNON.Vec3(startPos.x, startPos.y, halfZ + 0.02),
      linearDamping: isKing ? 0.08 : 0.03,
      angularDamping: isKing ? 0.4 : 0.16 * Math.max(0.25, 1 - 0.6 * spec.warpedSpinBonus),
      allowSleep: false
    });
    if (spec.shapeKind === 'rect' || spec.shapeKind === 'comb') {
      body.addShape(new CANNON.Box(new CANNON.Vec3(spec.length * 0.5, spec.width * 0.5, halfZ)));
    } else {
      body.addShape(createPrismPolyhedron(spec.localPolygon, halfZ));
    }
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), yawRad);
    this.world.addBody(body);

    const entity: RulerBodyEntity = {
      id,
      owner,
      spec,
      body,
      packetSummary: EMPTY_PACKET_RESULT,
      prevAirRatio: 0,
      prevWetRatio: 0,
      bendOscillationAmp: 0,
      bendOscillationPhase: 0,
      bendDirectionLocal: { x: 0, y: 1 },
      electrostaticCharge: 0,
      dynamicThermalWarp: 0,
      isFallen: false,
      isKing,
      hoverPhase: (this.rulers.length * 2.399) % (Math.PI * 2)
    };
    this.rulers.push(entity);
    return entity;
  }

  public addObstacle(id: string, kind: ObstacleKind, spec: ObstacleSpec, pos: Vec2, yawRad: number, owner: Owner | null): ObstacleBodyEntity {
    if (spec.colliderType === 'zone_pad') {
      const pad: ObstacleBodyEntity = { id, kind, spec, owner, body: null, padPose: { x: pos.x, y: pos.y, yaw: yawRad } };
      this.obstacles.push(pad);
      return pad;
    }

    const isRolling = kind === 'rolling_pencil';
    const body = new CANNON.Body({
      mass: Math.max(0, spec.mass),
      material: spec.colliderType === 'ramp' ? this.rampMat : this.obstacleMat,
      linearDamping: isRolling ? 0.12 : 0.48,
      angularDamping: isRolling ? 0.08 : 0.62
    });

    const h = spec.heightZ;
    if (spec.colliderType === 'cylinder_z') {
      const r = spec.radius ?? 1.5;
      const q = new CANNON.Quaternion();
      q.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
      body.addShape(new CANNON.Cylinder(r, r, h, 16), new CANNON.Vec3(0, 0, 0), q);
      body.position.set(pos.x, pos.y, h * 0.5 + 0.02);
    } else if (spec.colliderType === 'cylinder_x') {
      const r = spec.radius ?? 0.55;
      const len = spec.sizeX ?? 10;
      const q = new CANNON.Quaternion();
      q.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), -Math.PI / 2);
      body.addShape(new CANNON.Cylinder(r, r, len, 12), new CANNON.Vec3(0, 0, 0), q);
      body.position.set(pos.x, pos.y, r + 0.01);
    } else if (spec.colliderType === 'ramp') {
      body.addShape(createRampPolyhedron((spec.sizeX ?? 4) * 0.5, (spec.sizeY ?? 3) * 0.5, h));
      body.position.set(pos.x, pos.y, 0.001);
    } else {
      body.addShape(new CANNON.Box(new CANNON.Vec3((spec.sizeX ?? 4) * 0.5, (spec.sizeY ?? 2) * 0.5, h * 0.5)));
      body.position.set(pos.x, pos.y, h * 0.5 + 0.02);
    }
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), yawRad);
    this.world.addBody(body);

    const ent: ObstacleBodyEntity = { id, kind, spec, owner, body, padPose: null };
    this.obstacles.push(ent);
    return ent;
  }

  public getShadowSources(): ObstacleShadowSource[] {
    const out: ObstacleShadowSource[] = [];
    for (const o of this.obstacles) {
      if (!o.body || o.body.position.z < -1) continue;
      if (o.kind === 'water_bottle') out.push({ x: o.body.position.x, y: o.body.position.y, radius: o.spec.radius ?? 3.6 });
      else if (o.kind === 'mono_eraser') out.push({ x: o.body.position.x, y: o.body.position.y, radius: 2.8 });
      else if (o.kind === 'water_dropper') out.push({ x: o.body.position.x, y: o.body.position.y, radius: 1.9 });
    }
    return out;
  }

  public resetSettlementTrackers(): void {
    this.lowVelocityFrames = 0;
    this.nearRestAccumSec = 0;
  }

  public applyEdgeSnapImpulse(
    rulerId: string,
    anchorLocal: Vec2,
    launchDirWorld: Vec2,
    chargePower: number,
    modifiers: { readonly powerScale?: number; readonly spinTorqueScale?: number; readonly hopZScale?: number } = {}
  ): void {
    const entity = this.rulers.find((r) => r.id === rulerId);
    if (!entity) return;

    this.resetSettlementTrackers();

    const { spec } = entity;
    const body = entity.body;
    const clampedPower = Math.max(0.06, Math.min(1.4, chargePower));
    const powerScale = modifiers.powerScale ?? 1.0;
    const totalWarp = Math.min(1.0, spec.warpedSpinBonus + entity.dynamicThermalWarp);
    const spinScale = (modifiers.spinTorqueScale ?? 1.0) * (1 + totalWarp * 0.65);
    const hopScale = modifiers.hopZScale ?? 1.0;

    const whipBonus = 1.0 + (1.15 - Math.min(1.15, spec.stiffness)) * 0.42;
    // 【V3.2.1】弾く力を少し弱めに（最弱で約 -7%、最強で約 -15%）
    const baseSpeed = (26.0 + clampedPower * 78.0) * whipBonus * powerScale;
    const impulseMag = baseSpeed * spec.mass;
    const verticalHop = (2.8 + clampedPower * 8.5 * spec.maxBendVisual * 3.2) * spec.mass * hopScale;

    // 【V3.0】速度ベクトルを直接与えず、つまんだ点に蓄えた弾性歪みを圧縮波として空間歪み場へ解放する。
    // 圧縮波は接触点（てこの位置）で定規へ受け渡されるため、端なら回転・中心なら直進が自然に創発する。
    this.strainField.releasePulse(
      rulerId,
      { x: anchorLocal.x * 0.68 * spinScale, y: anchorLocal.y * 0.68 * spinScale },
      launchDirWorld,
      impulseMag,
      verticalHop
    );

    const { yaw } = extractEulerAndFlip(body.quaternion);
    const cosY = Math.cos(-yaw);
    const sinY = Math.sin(-yaw);
    entity.bendDirectionLocal = {
      x: launchDirWorld.x * cosY - launchDirWorld.y * sinY,
      y: launchDirWorld.x * sinY + launchDirWorld.y * cosY
    };
    entity.bendOscillationAmp = Math.min(1.0, clampedPower * (1.25 / Math.sqrt(spec.stiffness)));
    entity.bendOscillationPhase = 0;
  }

  public stepFixed(): PhysicsStepEvents {
    const events: PhysicsStepEvents = { impacts: [], snapDowns: [], electroZaps: [], barrierBounces: [] };
    this.impulsedThisFrame.clear();
    const dt = FIXED_DT;
    this.impactCooldownMs = Math.max(0, this.impactCooldownMs - dt * 1000);

    // 【V3.4】CPU の先読み用ワールドでは、ゆっくり変わる環境（風・結露）の更新を間引いて軽くする
    this.envTick++;
    if (this.envTick % this.envUpdateStride === 0) {
      this.packetGrid.updateEnvironment(dt * this.envUpdateStride, this.getShadowSources());
    }

    const substeps = this.lookaheadLite ? LOOKAHEAD_SUBSTEPS : SUBSTEPS;
    const subDt = dt / substeps;
    const prevSpeeds = this.rulers.map((r) => r.body.velocity.length());

    for (let s = 0; s < substeps; s++) {
      for (const entity of this.rulers) {
        if (entity.isFallen) continue;
        const { body, spec } = entity;
        // 【V3.4】先読み用ワールドでは、止まっている駒の机面計算を省いて軽くする
        if (this.lookaheadLite && body.velocity.lengthSquared() < 0.09 && Math.abs(body.angularVelocity.z) < 0.2) continue;
        const { yaw, pitch, roll } = extractEulerAndFlip(body.quaternion);
        const result = this.packetGrid.integrateRulerForces(
          spec,
          { x: body.position.x, y: body.position.y, z: body.position.z },
          yaw,
          pitch,
          roll,
          { x: body.velocity.x, y: body.velocity.y, z: body.velocity.z },
          body.angularVelocity.z,
          entity.dynamicThermalWarp,
          subDt
        );
        body.force.x += result.force.x;
        body.force.y += result.force.y;
        body.force.z += result.force.z;
        body.torque.x += result.torque.x * 0.35;
        body.torque.y += result.torque.y * 0.35;
        body.torque.z += result.torque.z;

        // 静電気蓄積＆熱膨張反りの時間発展
        entity.electrostaticCharge = Math.min(1.05, entity.electrostaticCharge + result.staticGain);
        if (result.thermalLiftRatio > 0.25 && spec.staticSensitivity > 0.2) {
          entity.dynamicThermalWarp = Math.min(0.55, entity.dynamicThermalWarp + 0.08 * subDt);
        } else {
          entity.dynamicThermalWarp = Math.max(0, entity.dynamicThermalWarp - 0.015 * subDt);
        }

        if (s === substeps - 1) entity.packetSummary = result;
      }

      this.applyStrainFieldCoupling();
      this.applyPairwiseInteractionsAndStackDamping(subDt, events);
      this.world.step(subDt);
      if (this.zeroGravity) this.applyZeroGravityConstraints(subDt, events);
    }

    if (!this.lookaheadLite) {
      this.strainField.step(dt);
    } else if (this.envTick % 2 === 0) {
      this.strainField.step(dt * 2);
    }
    this.zeroGClock += dt;
    this.replenishAmbientDust(dt);
    for (const imp of events.impacts) {
      // 衝突の瞬間、接触点からチョーク粉が舞う（王様消しゴム絡みなら消しカス）
      const nearKing =
        this.rulers.some((r) => r.isKing && Math.hypot(r.body.position.x - imp.position.x, r.body.position.y - imp.position.y) < 5) ||
        this.obstacles.some(
          (o) =>
            o.kind === 'mono_eraser' &&
            o.body !== null &&
            Math.hypot(o.body.position.x - imp.position.x, o.body.position.y - imp.position.y) < 4.8
        );
      this.strainField.spawnDust(imp.position.x, imp.position.y, 3 + Math.round(imp.intensity * 6), nearKing ? 1 : 0, 1.0);
    }

    const hw = this.stage.deskWidth * 0.5;
    const hh = this.stage.deskHeight * 0.5;

    for (let i = 0; i < this.rulers.length; i++) {
      const entity = this.rulers[i];
      const body = entity.body;
      const speed = Math.hypot(body.velocity.x, body.velocity.y);
      const summary = entity.packetSummary;
      const pos = { x: body.position.x, y: body.position.y, z: body.position.z };

      // 静電気バチッと放電トリガー！
      if (entity.electrostaticCharge >= 1.0 && !entity.isFallen) {
        entity.electrostaticCharge = 0;
        this.packetGrid.clearStaticAt(pos.x, pos.y, 10.0);
        events.electroZaps.push({ position: pos });
        // 周囲の他定規に静電気反発ショックを与える
        for (const other of this.rulers) {
          if (other === entity || other.isFallen) continue;
          const dx = other.body.position.x - pos.x;
          const dy = other.body.position.y - pos.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.1 && dist < 18.0) {
            const shock = ((18.0 - dist) / 18.0) * 16.0;
            other.body.applyImpulse(new CANNON.Vec3((dx / dist) * shock, (dy / dist) * shock, 2.0));
          }
        }
      }

      if (entity.prevAirRatio > 0.42 && summary.airRatio < 0.15 && summary.negativeSnapRatio > 0.25 && speed > 4.0) {
        events.snapDowns.push({ rulerId: entity.id, position: pos, isWet: false });
      }
      if (entity.prevWetRatio < 0.18 && summary.wetRatio >= 0.32 && speed < 38.0) {
        events.snapDowns.push({ rulerId: entity.id, position: pos, isWet: true });
      }
      entity.prevAirRatio = summary.airRatio;
      entity.prevWetRatio = summary.wetRatio;

      const deltaV = Math.abs(body.velocity.length() - prevSpeeds[i]);
      if (deltaV > 18.0 && this.impactCooldownMs <= 0 && events.impacts.length === 0 && !this.impulsedThisFrame.has(entity.id)) {
        const intensity = Math.min(1.0, deltaV / 75.0);
        // 【V3.2】机以外との接触点がわかればそこを衝突位置にする（打痕・材質音・消しカスの位置合わせ）
        events.impacts.push({ position: this.contactPointOf(body) ?? pos, intensity, triggerHitStop: intensity > 0.48 });
        this.impactCooldownMs = 75;
      }

      if (entity.bendOscillationAmp > 0.005) {
        entity.bendOscillationPhase += dt * 46.0;
        entity.bendOscillationAmp *= Math.exp(-8.5 * dt);
      } else {
        entity.bendOscillationAmp = 0;
      }

      if (entity.isFallen) continue;

      const comOut = Math.abs(pos.x) > hw + 0.35 || Math.abs(pos.y) > hh + 0.35;
      if (comOut && pos.z < -0.55) {
        entity.isFallen = true;
      } else if (this.fallCriterion === 'EDGE_TOUCH') {
        const { yaw } = extractEulerAndFlip(body.quaternion);
        const c = Math.cos(yaw);
        const sn = Math.sin(yaw);
        for (const v of entity.spec.localPolygon) {
          const wx = pos.x + v.x * c - v.y * sn;
          const wy = pos.y + v.x * sn + v.y * c;
          if (Math.abs(wx) > hw || Math.abs(wy) > hh) {
            entity.isFallen = true;
            break;
          }
        }
      }
    }

    // --- 【最優先バグ修正 1.1】静止判定カウンタ更新 ---
    this.updateSettlementState(dt);

    return events;
  }

  /**
   * 【V3.0】空間歪み場との結合：
   *  ① 解放された圧縮波を接触点の物体へ受け渡す（入力の唯一の経路）
   *  ② 物体の航跡・カルマン渦を場へ書き込み、場の流れ・渦度から密度結合 α に応じた力を受ける
   */
  private applyStrainFieldCoupling(): void {
    const transfers = this.strainField.transferPulses((bodyId, anchorLocal) => {
      const ent = this.rulers.find((r) => r.id === bodyId);
      if (!ent || ent.isFallen) return null;
      const off = ent.body.quaternion.vmult(new CANNON.Vec3(anchorLocal.x, anchorLocal.y, 0));
      return { x: ent.body.position.x + off.x, y: ent.body.position.y + off.y };
    });
    for (const t of transfers) {
      const ent = this.rulers.find((r) => r.id === t.bodyId);
      if (!ent) continue;
      this.impulsedThisFrame.add(ent.id);
      const off = ent.body.quaternion.vmult(new CANNON.Vec3(t.anchorLocal.x, t.anchorLocal.y, 0));
      ent.body.applyImpulse(new CANNON.Vec3(t.impulse.x, t.impulse.y, t.impulse.z), new CANNON.Vec3(off.x, off.y, 0.06));
    }

    const probes: StrainBodyProbe[] = [];
    for (const r of this.rulers) {
      if (r.isFallen) continue;
      probes.push({
        id: r.id,
        x: r.body.position.x,
        y: r.body.position.y,
        vx: r.body.velocity.x,
        vy: r.body.velocity.y,
        radius: Math.max(1.5, Math.max(r.spec.length, r.spec.width) * 0.5),
        alpha: this.densityCouplingAlpha(r.spec) * (this.zeroGravity ? ZERO_G_COUPLING_MULT : 1)
      });
    }
    const forces = this.strainField.coupleBodies(probes);
    for (const r of this.rulers) {
      const f = forces.get(r.id);
      if (!f) continue;
      r.body.force.x += f.fx * r.body.mass;
      r.body.force.y += f.fy * r.body.mass;
      r.body.torque.z += f.torqueZ * r.body.mass;
    }
  }

  /** 机の天板以外（定規・障害物）との現在の接触点。なければ null */
  private contactPointOf(body: CANNON.Body): Vec3 | null {
    for (const eq of this.world.contacts) {
      const other = eq.bi === body ? eq.bj : eq.bj === body ? eq.bi : null;
      if (!other || other.material === this.deskMat) continue;
      return { x: eq.bi.position.x + eq.ri.x, y: eq.bi.position.y + eq.ri.y, z: eq.bi.position.z + eq.ri.z };
    }
    return null;
  }

  /** 密度結合定数 α = ρ_space / ρ_object */
  public densityCouplingAlpha(spec: RulerSpec): number {
    const volume = Math.max(0.5, spec.length * spec.width * spec.thickness);
    const rho = spec.mass / volume;
    return RHO_SPACE / Math.max(1e-4, rho);
  }

  // =========================================================================
  // 【V3.0】無重力タイム（ZERO-G TIME）
  // =========================================================================

  /** 【V3.4】無重力中に机の外周バリアが効いているか（CPU の先読みで本番と同じ条件にするため） */
  public hasZeroGBarrier(): boolean {
    return this.zeroGBarrier;
  }

  public isZeroGravity(): boolean {
    return this.zeroGravity;
  }

  /**
   * 無重力突入：重力・机面摩擦がほぼゼロになり、すべての物体がフワッと浮き上がる
   */
  public enterZeroGravity(withBarrier = true): void {
    if (this.zeroGravity) return;
    this.zeroGravity = true;
    this.zeroGBarrier = withBarrier;
    this.zeroGClock = 0;
    this.world.gravity.set(0, 0, 0);
    this.packetGrid.setSurfaceCoupling(0);
    this.strainField.setZeroGravity(true);
    this.strainField.liftAllDust(3.0);
    for (const r of this.rulers) {
      if (r.isFallen) continue;
      r.body.velocity.z += 2.4;
      // ゆっくり回転・漂流を開始（決定論的位相）
      r.body.angularVelocity.z += Math.sin(r.hoverPhase) * 0.35;
    }
    this.resetSettlementTrackers();
  }

  /**
   * 重力復帰ショック：重低音とともに全物体が机へ叩きつけられ、端に浮いていた物体はバウンドで場外へ滑り落ちる
   */
  public exitZeroGravity(): void {
    if (!this.zeroGravity) return;
    this.zeroGravity = false;
    this.world.gravity.set(0, 0, -98.0);
    this.packetGrid.setSurfaceCoupling(1);
    this.strainField.setZeroGravity(false);
    const hw = this.stage.deskWidth * 0.5;
    const hh = this.stage.deskHeight * 0.5;
    for (const r of this.rulers) {
      if (r.isFallen) continue;
      const b = r.body;
      b.velocity.z = -55;
      // 着地バウンド：机の端に近いほど外向きに滑り出す（端ギリギリの物体が場外へ落ちるドラマ）
      const edgeGapX = hw - Math.abs(b.position.x);
      const edgeGapY = hh - Math.abs(b.position.y);
      const SLIP_ZONE = 5.0;
      if (edgeGapX < SLIP_ZONE) {
        b.velocity.x += Math.sign(b.position.x) * (SLIP_ZONE - edgeGapX) * 4.5;
      }
      if (edgeGapY < SLIP_ZONE) {
        b.velocity.y += Math.sign(b.position.y) * (SLIP_ZONE - edgeGapY) * 4.5;
      }
    }
    this.resetSettlementTrackers();
  }

  private dustClock = 0;

  /** 机上に常にうっすら残るチョーク粉（粉スポット優先）を決定論的に補充する */
  private replenishAmbientDust(dt: number): void {
    this.dustClock += dt;
    if (this.dustClock < 0.4) return;
    this.dustClock = 0;
    if (this.strainField.dust.length >= 70) return;
    const spots = this.stage.powderSpots ?? [];
    const k = Math.floor(this.zeroGClock * 7.13 + this.strainField.dust.length * 3.7);
    if (spots.length > 0) {
      const sp = spots[k % spots.length];
      this.strainField.spawnDust(sp.center.x, sp.center.y, 3, 0, sp.radius);
    } else {
      const hw = this.stage.deskWidth * 0.5;
      const hh = this.stage.deskHeight * 0.5;
      const fx = ((k * 0.618034) % 1) * 2 - 1;
      const fy = ((k * 0.414214) % 1) * 2 - 1;
      this.strainField.spawnDust(fx * hw * 0.85, fy * hh * 0.85, 2, 0, 2.5);
    }
  }

  /**
   * 無重力ターンの終了時：漂流を止めてその場に浮かせたまま次の手番へ渡す
   */
  public freezeDrift(): void {
    for (const r of this.rulers) {
      if (r.isFallen) continue;
      r.body.velocity.set(0, 0, 0);
      r.body.angularVelocity.set(0, 0, 0);
    }
    this.resetSettlementTrackers();
  }

  /**
   * 無重力中の拘束：ホバー高さへのばね・水平方向の滑空減衰・机4辺の反発力場（バリア）
   */
  private applyZeroGravityConstraints(subDt: number, events: PhysicsStepEvents): void {
    const hw = this.stage.deskWidth * 0.5 - ZERO_G_BARRIER_MARGIN;
    const hh = this.stage.deskHeight * 0.5 - ZERO_G_BARRIER_MARGIN;
    const glideDecay = Math.exp(-0.55 * subDt);
    for (const r of this.rulers) {
      if (r.isFallen) continue;
      const b = r.body;
      const outsideDesk =
        Math.abs(b.position.x) > this.stage.deskWidth * 0.5 + 0.35 || Math.abs(b.position.y) > this.stage.deskHeight * 0.5 + 0.35;
      if (outsideDesk) {
        // 机の外へ漂い出た物体は空間の支えを失い、床へ落ちていく
        b.velocity.z -= 98.0 * subDt;
        continue;
      }
      const halfZ = Math.max(0.15, r.spec.thickness * 0.65);
      const hoverZ = halfZ + (r.isKing ? 0.9 : 1.4);
      // 臨界減衰ばねで所定の浮遊高さに保つ（揺らぎは描画側で表現し、物理は静止判定可能に保つ）
      b.velocity.z += ((hoverZ - b.position.z) * 40 - b.velocity.z * 12) * subDt;
      b.velocity.x *= glideDecay;
      b.velocity.y *= glideDecay;
      b.angularVelocity.x *= 0.96;
      b.angularVelocity.y *= 0.96;

      if (!this.zeroGBarrier) continue;
      let bounced = 0;
      if (b.position.x > hw && b.velocity.x > 0) {
        bounced = Math.abs(b.velocity.x);
        b.velocity.x = -b.velocity.x * 0.88;
        b.position.x = hw;
      } else if (b.position.x < -hw && b.velocity.x < 0) {
        bounced = Math.abs(b.velocity.x);
        b.velocity.x = -b.velocity.x * 0.88;
        b.position.x = -hw;
      }
      if (b.position.y > hh && b.velocity.y > 0) {
        bounced = Math.max(bounced, Math.abs(b.velocity.y));
        b.velocity.y = -b.velocity.y * 0.88;
        b.position.y = hh;
      } else if (b.position.y < -hh && b.velocity.y < 0) {
        bounced = Math.max(bounced, Math.abs(b.velocity.y));
        b.velocity.y = -b.velocity.y * 0.88;
        b.position.y = -hh;
      }
      if (bounced > 6) {
        this.impulsedThisFrame.add(r.id);
        events.barrierBounces.push({
          position: { x: b.position.x, y: b.position.y, z: b.position.z },
          intensity: Math.min(1, bounced / 80)
        });
      }
    }
  }

  /**
   * 全定規ペア（最大4体混戦対応）のダブルテーパー潜り込み・櫛の噛み合いスピン・静電気引力・乗り上げ微振動減衰
   */
  private applyPairwiseInteractionsAndStackDamping(subDt: number, events: PhysicsStepEvents): void {
    const n = this.rulers.length;
    if (n < 2) return;

    for (let i = 0; i < n; i++) {
      const a = this.rulers[i];
      if (a.isFallen) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.rulers[j];
        if (b.isFallen) continue;

        // 静電気引力（帯電している定規が近くの軽い定規を引き寄せる）
        const chargeSum = a.electrostaticCharge + b.electrostaticCharge;
        if (chargeSum > 0.45) {
          const dx = b.body.position.x - a.body.position.x;
          const dy = b.body.position.y - a.body.position.y;
          const d = Math.hypot(dx, dy);
          if (d > 2.5 && d < 16.0) {
            const pull = chargeSum * 9.5 * (1 - d / 16.0);
            a.body.force.x += (dx / d) * pull;
            a.body.force.y += (dy / d) * pull;
            b.body.force.x -= (dx / d) * pull;
            b.body.force.y -= (dy / d) * pull;
          }
        }

        // 接触検査
        let contactPoint: Vec3 | null = null;
        for (const eq of this.world.contacts) {
          if ((eq.bi === a.body && eq.bj === b.body) || (eq.bi === b.body && eq.bj === a.body)) {
            contactPoint = {
              x: eq.bi.position.x + eq.ri.x,
              y: eq.bi.position.y + eq.ri.y,
              z: eq.bi.position.z + eq.ri.z
            };
            break;
          }
        }
        if (!contactPoint) continue;

        const relSpeed = Math.hypot(a.body.velocity.x - b.body.velocity.x, a.body.velocity.y - b.body.velocity.y);

        // 【バグ修正 1.1】上下重なり接触（Stacking Contact）時のZバウンス微振動を強力にダンピング減衰！
        if (relSpeed < 6.0 && Math.abs(a.body.position.z - b.body.position.z) > 0.12) {
          a.body.velocity.z *= 0.62;
          b.body.velocity.z *= 0.62;
          a.body.angularVelocity.x *= 0.72;
          a.body.angularVelocity.y *= 0.72;
          b.body.angularVelocity.x *= 0.72;
          b.body.angularVelocity.y *= 0.72;
        }

        if (relSpeed < 10.0) continue;

        const speedA = Math.hypot(a.body.velocity.x, a.body.velocity.y);
        const speedB = Math.hypot(b.body.velocity.x, b.body.velocity.y);
        const attacker = speedA >= speedB ? a : b;
        const defender = speedA >= speedB ? b : a;
        const attackerSpeed = Math.max(1, Math.max(speedA, speedB));

        // プラスチックの薄い櫛（isCombTeeth）：歯が相手のエッジに噛み合って双方に異常な道連れスピンを誘発！
        if (a.spec.isCombTeeth || b.spec.isCombTeeth) {
          const spinKick = Math.min(22.0, relSpeed * 0.34);
          a.body.angularVelocity.z += spinKick;
          b.body.angularVelocity.z -= spinKick * 1.15;
        }

        // 両側計測面（ダブルテーパー isDualBevel）は向きを問わずウェッジ潜り込み効率が 1.35倍！
        const dualBonus = attacker.spec.isDualBevel ? 1.35 : 1.0;
        const zDiff = attacker.body.position.z - defender.body.position.z;
        const wedgePower = Math.min(54.0, relSpeed * 0.54) * attacker.spec.taperSharpness * dualBonus;

        if (zDiff > 0.09 || attacker.packetSummary.thermalLiftRatio > 0.3) {
          attacker.body.velocity.z = Math.max(attacker.body.velocity.z, wedgePower * 0.42);
          defender.body.velocity.z -= wedgePower * 0.12 * subDt * 60;
        } else {
          defender.body.velocity.z = Math.max(defender.body.velocity.z, wedgePower * 0.50);
          attacker.body.position.z = Math.max(0.14, attacker.body.position.z - 0.02);
          if (relSpeed > 48.0) {
            const dirX = attacker.body.velocity.x / attackerSpeed;
            const dirY = attacker.body.velocity.y / attackerSpeed;
            defender.body.angularVelocity.x += -dirY * (relSpeed * 0.11);
            defender.body.angularVelocity.y += dirX * (relSpeed * 0.11);
          }
        }

        if (this.impactCooldownMs <= 0 && relSpeed > 15.0) {
          const intensity = Math.min(1.0, relSpeed / 82.0);
          events.impacts.push({ position: contactPoint, intensity, triggerHitStop: intensity > 0.42 });
          this.impactCooldownMs = 80;
        }
      }
    }
  }

  /**
   * 【最優先バグ修正 1.1】
   * 1) 並進速度 < ε_v かつ 角速度 < ε_ω が連続 10フレーム（約0.16秒）続いたら即座に静止確定（Z座標条件は廃止！）
   * 2) 準静止（重なり微振動など、並進速度 < 5.0 cm/s）が 1.5秒続いた場合はハードタイムアウトで微小速度を完全ゼロ化して即移行
   */
  private updateSettlementState(dt: number): void {
    let maxLinSpeed = 0;
    let maxAngSpeed = 0;

    for (const r of this.rulers) {
      if (r.isFallen) continue;
      // 机外へ落下途中のボディはまだ確定させない
      const hw = this.stage.deskWidth * 0.5 + 0.35;
      const hh = this.stage.deskHeight * 0.5 + 0.35;
      if ((Math.abs(r.body.position.x) > hw || Math.abs(r.body.position.y) > hh) && r.body.position.z > -0.55) {
        maxLinSpeed = Math.max(maxLinSpeed, 10.0);
        continue;
      }
      maxLinSpeed = Math.max(maxLinSpeed, r.body.velocity.length());
      maxAngSpeed = Math.max(maxAngSpeed, r.body.angularVelocity.length());
    }

    for (const o of this.obstacles) {
      if (o.body && o.spec.mass > 0 && o.body.position.z > -1) {
        maxLinSpeed = Math.max(maxLinSpeed, o.body.velocity.length());
      }
    }

    if (maxLinSpeed < 1.35 && maxAngSpeed < 0.85) {
      this.lowVelocityFrames++;
    } else {
      this.lowVelocityFrames = 0;
    }

    if (maxLinSpeed < 5.5) {
      this.nearRestAccumSec += dt;
      if (this.nearRestAccumSec >= 1.5) {
        // 1.5秒ハードタイムアウト：重なり微振動を強制ゼロクリアして即時静止確定！
        for (const r of this.rulers) {
          if (r.isFallen) continue;
          r.body.velocity.set(0, 0, 0);
          r.body.angularVelocity.set(0, 0, 0);
        }
        this.lowVelocityFrames = 10;
      }
    } else {
      this.nearRestAccumSec = 0;
    }
  }

  public areAllBodiesSettled(): boolean {
    if (this.strainField.hasActivePulses()) return false;
    return this.lowVelocityFrames >= 10;
  }
}
