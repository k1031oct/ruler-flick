import * as CANNON from 'cannon-es';
import type { ObstacleKind, ObstacleSpec, RulerSpec, Vec2, Vec3 } from '../data/StationeryCatalog';
import type { StageConfig } from '../data/StageData';
import {
  EMPTY_PACKET_RESULT,
  type ObstacleShadowSource,
  type RulerPacketIntegrationResult,
  type SpatialPacketGrid
} from './SpatialPacketGrid';

export type Owner = 'P1' | 'P2';

/** 決定論的シミュレーション用の固定タイムステップ */
export const FIXED_DT = 1 / 60;
const SUBSTEPS = 4;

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
  isFallen: boolean;
}

export interface ObstacleBodyEntity {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly spec: ObstacleSpec;
  readonly owner: Owner | null;
  /** 下敷きピース等の床パッドは剛体を持たない */
  readonly body: CANNON.Body | null;
  readonly padPose: { readonly x: number; readonly y: number; readonly yaw: number } | null;
}

export interface PhysicsStepEvents {
  readonly impacts: Array<{ readonly position: Vec3; readonly intensity: number; readonly triggerHitStop: boolean }>;
  readonly snapDowns: Array<{ readonly rulerId: string; readonly position: Vec3; readonly isWet: boolean }>;
}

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

/** 三角クリップ（乗り上げ跳躍ランプ）: ローカル +X 方向へ高さが増すくさび形 */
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
 * cannon-es 3D薄板物理 + テーパー潜り込み/乗り上げ + 空間パケット力統合（固定ステップ決定論）
 */
export class PhysicsWorld {
  public readonly world: CANNON.World;
  public readonly rulers: RulerBodyEntity[] = [];
  public readonly obstacles: ObstacleBodyEntity[] = [];

  private readonly rulerMat = new CANNON.Material('ruler');
  private readonly deskMat = new CANNON.Material('desk');
  private readonly obstacleMat = new CANNON.Material('obstacle');
  private readonly rampMat = new CANNON.Material('ramp');
  private impactCooldownMs = 0;

  public constructor(
    private readonly stage: StageConfig,
    private readonly packetGrid: SpatialPacketGrid,
    private readonly fallCriterion: 'COM' | 'EDGE_TOUCH' = 'COM'
  ) {
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, -98.0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    (this.world.solver as CANNON.GSSolver).iterations = 14;

    // 机面の摩擦は空間パケットが制御するため cannon-es 側は極小
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.rulerMat, this.deskMat, { friction: 0.002, restitution: 0.14 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.rulerMat, this.rulerMat, { friction: 0.08, restitution: 0.56 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.rulerMat, this.obstacleMat, { friction: 0.25, restitution: 0.62 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.rulerMat, this.rampMat, { friction: 0.02, restitution: 0.05 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.deskMat, this.obstacleMat, { friction: 0.65, restitution: 0.15 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.obstacleMat, this.obstacleMat, { friction: 0.4, restitution: 0.4 }));

    const deskThickness = 6.0;
    const deskBody = new CANNON.Body({ mass: 0, material: this.deskMat, position: new CANNON.Vec3(0, 0, -deskThickness * 0.5) });
    deskBody.addShape(new CANNON.Box(new CANNON.Vec3(stage.deskWidth * 0.5, stage.deskHeight * 0.5, deskThickness * 0.5)));
    this.world.addBody(deskBody);
  }

  public addRuler(id: string, owner: Owner, spec: RulerSpec, startPos: Vec2, yawRad: number): RulerBodyEntity {
    const halfZ = Math.max(0.16, spec.thickness * 0.65);
    const body = new CANNON.Body({
      mass: spec.mass,
      material: this.rulerMat,
      position: new CANNON.Vec3(startPos.x, startPos.y, halfZ + 0.02),
      linearDamping: 0.03,
      angularDamping: 0.16 * (1 - 0.6 * spec.warpedSpinBonus),
      allowSleep: false
    });
    if (spec.shapeKind === 'rect') {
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
      isFallen: false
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
      linearDamping: isRolling ? 0.12 : 0.6,
      angularDamping: isRolling ? 0.08 : 0.7
    });

    const h = spec.heightZ;
    if (spec.colliderType === 'cylinder_z') {
      // cannon-es の Cylinder は Y 軸方向のため X 軸 +90° 回転で Z 軸へ立てる
      const r = spec.radius ?? 1.5;
      const q = new CANNON.Quaternion();
      q.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
      body.addShape(new CANNON.Cylinder(r, r, h, 16), new CANNON.Vec3(0, 0, 0), q);
      body.position.set(pos.x, pos.y, h * 0.5 + 0.02);
    } else if (spec.colliderType === 'cylinder_x') {
      // 転がる丸鉛筆: Z 軸 −90° 回転で軸をローカル X へ寝かせる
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

  /** 風を遮る立体障害物（結露ゾーンの発生源）の一覧 */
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

  /**
   * 縁越えスナップの弾性解放インパルスを印加する
   */
  public applyEdgeSnapImpulse(
    rulerId: string,
    anchorLocal: Vec2,
    launchDirWorld: Vec2,
    chargePower: number,
    modifiers: { readonly powerScale?: number; readonly spinTorqueScale?: number; readonly hopZScale?: number } = {}
  ): void {
    const entity = this.rulers.find((r) => r.id === rulerId);
    if (!entity) return;

    const { body, spec } = entity;
    const clampedPower = Math.max(0.06, Math.min(1.3, chargePower));
    const powerScale = modifiers.powerScale ?? 1.0;
    const spinScale = (modifiers.spinTorqueScale ?? 1.0) * (1 + spec.warpedSpinBonus * 0.5);
    const hopScale = modifiers.hopZScale ?? 1.0;

    const whipBonus = 1.0 + (1.15 - Math.min(1.15, spec.stiffness)) * 0.42;
    const baseSpeed = (28.0 + clampedPower * 92.0) * whipBonus * powerScale;
    const impulseMag = baseSpeed * spec.mass;
    const anchorOffsetWorld = body.quaternion.vmult(new CANNON.Vec3(anchorLocal.x, anchorLocal.y, 0));
    const verticalHop = (2.8 + clampedPower * 8.5 * spec.maxBendVisual * 3.2) * spec.mass * hopScale;

    body.applyImpulse(
      new CANNON.Vec3(launchDirWorld.x * impulseMag, launchDirWorld.y * impulseMag, verticalHop),
      new CANNON.Vec3(anchorOffsetWorld.x * 0.68 * spinScale, anchorOffsetWorld.y * 0.68 * spinScale, 0.06)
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

  /**
   * 固定 1/60 秒ステップ（4サブステップ）で空間環境と3D剛体を進める
   */
  public stepFixed(): PhysicsStepEvents {
    const events: PhysicsStepEvents = { impacts: [], snapDowns: [] };
    const dt = FIXED_DT;
    this.impactCooldownMs = Math.max(0, this.impactCooldownMs - dt * 1000);

    this.packetGrid.updateEnvironment(dt, this.getShadowSources());

    const subDt = dt / SUBSTEPS;
    const prevSpeeds = this.rulers.map((r) => r.body.velocity.length());

    for (let s = 0; s < SUBSTEPS; s++) {
      for (const entity of this.rulers) {
        const { body, spec } = entity;
        const { yaw, pitch, roll } = extractEulerAndFlip(body.quaternion);
        const result = this.packetGrid.integrateRulerForces(
          spec,
          { x: body.position.x, y: body.position.y, z: body.position.z },
          yaw,
          pitch,
          roll,
          { x: body.velocity.x, y: body.velocity.y, z: body.velocity.z },
          body.angularVelocity.z,
          subDt
        );
        body.force.x += result.force.x;
        body.force.y += result.force.y;
        body.force.z += result.force.z;
        body.torque.x += result.torque.x * 0.35;
        body.torque.y += result.torque.y * 0.35;
        body.torque.z += result.torque.z;
        if (s === SUBSTEPS - 1) entity.packetSummary = result;
      }
      this.applyTaperWedgeInteraction(subDt, events);
      this.world.step(subDt);
    }

    const hw = this.stage.deskWidth * 0.5;
    const hh = this.stage.deskHeight * 0.5;

    for (let i = 0; i < this.rulers.length; i++) {
      const entity = this.rulers[i];
      const body = entity.body;
      const speed = Math.hypot(body.velocity.x, body.velocity.y);
      const summary = entity.packetSummary;
      const pos = { x: body.position.x, y: body.position.y, z: body.position.z };

      if (entity.prevAirRatio > 0.42 && summary.airRatio < 0.15 && summary.negativeSnapRatio > 0.25 && speed > 4.0) {
        events.snapDowns.push({ rulerId: entity.id, position: pos, isWet: false });
      }
      if (entity.prevWetRatio < 0.18 && summary.wetRatio >= 0.32 && speed < 38.0) {
        events.snapDowns.push({ rulerId: entity.id, position: pos, isWet: true });
      }
      entity.prevAirRatio = summary.airRatio;
      entity.prevWetRatio = summary.wetRatio;

      const deltaV = Math.abs(body.velocity.length() - prevSpeeds[i]);
      if (deltaV > 18.0 && this.impactCooldownMs <= 0 && events.impacts.length === 0) {
        const intensity = Math.min(1.0, deltaV / 75.0);
        events.impacts.push({ position: pos, intensity, triggerHitStop: intensity > 0.48 });
        this.impactCooldownMs = 75;
      }

      if (entity.bendOscillationAmp > 0.005) {
        entity.bendOscillationPhase += dt * 46.0;
        entity.bendOscillationAmp *= Math.exp(-8.5 * dt);
      } else {
        entity.bendOscillationAmp = 0;
      }

      if (entity.isFallen) continue;

      // 落下判定：重心落下（COM）または一部接触アウト（EDGE_TOUCH）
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

    return events;
  }

  private applyTaperWedgeInteraction(subDt: number, events: PhysicsStepEvents): void {
    if (this.rulers.length < 2) return;
    const a = this.rulers[0];
    const b = this.rulers[1];

    let contactPoint: Vec3 | null = null;
    for (const eq of this.world.contacts) {
      if ((eq.bi === a.body && eq.bj === b.body) || (eq.bi === b.body && eq.bj === a.body)) {
        contactPoint = { x: eq.bi.position.x + eq.ri.x, y: eq.bi.position.y + eq.ri.y, z: eq.bi.position.z + eq.ri.z };
        break;
      }
    }
    if (!contactPoint) return;

    const relSpeed = Math.hypot(a.body.velocity.x - b.body.velocity.x, a.body.velocity.y - b.body.velocity.y);
    if (relSpeed < 12.0) return;

    const speedA = Math.hypot(a.body.velocity.x, a.body.velocity.y);
    const speedB = Math.hypot(b.body.velocity.x, b.body.velocity.y);
    const attacker = speedA >= speedB ? a : b;
    const defender = speedA >= speedB ? b : a;
    const attackerSpeed = Math.max(1, Math.max(speedA, speedB));

    const zDiff = attacker.body.position.z - defender.body.position.z;
    const wedgePower = Math.min(48.0, relSpeed * 0.52) * attacker.spec.taperSharpness;

    if (zDiff > 0.08 || attacker.packetSummary.thermalLiftRatio > 0.3) {
      attacker.body.velocity.z = Math.max(attacker.body.velocity.z, wedgePower * 0.42);
      defender.body.velocity.z -= wedgePower * 0.12 * subDt * 60;
    } else {
      defender.body.velocity.z = Math.max(defender.body.velocity.z, wedgePower * 0.48);
      attacker.body.position.z = Math.max(0.14, attacker.body.position.z - 0.02);
      if (relSpeed > 52.0) {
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

  public areAllBodiesSettled(): boolean {
    for (const r of this.rulers) {
      if (r.isFallen) continue;
      if (
        r.body.velocity.lengthSquared() > 0.55 ||
        r.body.angularVelocity.lengthSquared() > 0.25 ||
        r.body.position.z > r.spec.thickness * 1.8
      ) {
        return false;
      }
    }
    for (const o of this.obstacles) {
      if (o.body && o.spec.mass > 0 && o.body.position.z > -1 && o.body.velocity.lengthSquared() > 0.5) return false;
    }
    return true;
  }
}
