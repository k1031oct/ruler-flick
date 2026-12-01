import * as CANNON from 'cannon-es';
import type { ObstacleKind, ObstacleSpec, RulerSpec, Vec2, Vec3 } from './RulerModels';
import type { StageConfig } from './StageData';
import { SpatialPacketGrid, type ObstacleShadowSource, type RulerPacketIntegrationResult } from './SpatialPacketGrid';

/**
 * 物理ワールド内の定規インスタンス状態
 */
export interface RulerBodyEntity {
  readonly id: string;
  readonly owner: 'PLAYER' | 'CPU';
  readonly spec: RulerSpec;
  readonly body: CANNON.Body;
  /** 最新の空間パケット積分サマリ */
  packetSummary: RulerPacketIntegrationResult;
  /** 前フレームの正圧エアクッション比率（急停止相転移トリガー検出用） */
  prevAirRatio: number;
  /** 前フレームの結露接触比率 */
  prevWetRatio: number;
  /** 発射後の減衰しなり振動位相・振幅 */
  bendOscillationAmp: number;
  bendOscillationPhase: number;
  bendDirectionLocal: Vec2;
  /** 机外落下確定フラグ */
  isFallen: boolean;
}

/**
 * 物理ワールド内の立体障害物インスタンス
 */
export interface ObstacleBodyEntity {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly spec: ObstacleSpec;
  readonly body: CANNON.Body;
}

/**
 * 物理ステップで発生した離散イベント
 */
export interface PhysicsStepEvents {
  /** 定規同士または障害物との衝突イベント一覧 */
  readonly impacts: Array<{
    readonly position: Vec3;
    readonly intensity: number;
    readonly triggerHitStop: boolean;
  }>;
  /** 負圧急停止または結露着地が発生したイベント一覧 */
  readonly snapDowns: Array<{
    readonly rulerId: string;
    readonly position: Vec3;
    readonly isWet: boolean;
  }>;
}

/**
 * 2D反時計回り凸ポリゴンから厚みのある3D ConvexPolyhedron を生成する
 */
function createPrismPolyhedron(localPoly: ReadonlyArray<Vec2>, halfZ: number): CANNON.ConvexPolyhedron {
  const n = localPoly.length;
  const vertices: CANNON.Vec3[] = [];
  // 底面頂点 (0 .. n-1)
  for (let i = 0; i < n; i++) {
    vertices.push(new CANNON.Vec3(localPoly[i].x, localPoly[i].y, -halfZ));
  }
  // 上面頂点 (n .. 2n-1)
  for (let i = 0; i < n; i++) {
    vertices.push(new CANNON.Vec3(localPoly[i].x, localPoly[i].y, halfZ));
  }

  const faces: number[][] = [];
  // 底面（外向き法線 -Z のため時計回り＝逆順）
  const bottomFace: number[] = [];
  for (let i = n - 1; i >= 0; i--) {
    bottomFace.push(i);
  }
  faces.push(bottomFace);

  // 上面（外向き法線 +Z のため反時計回り）
  const topFace: number[] = [];
  for (let i = 0; i < n; i++) {
    topFace.push(n + i);
  }
  faces.push(topFace);

  // 側面（外向き法線になる順序）
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    faces.push([i, next, n + next, n + i]);
  }

  return new CANNON.ConvexPolyhedron({ vertices, faces });
}

/**
 * クォータニオンからZ軸ヨー角・ピッチ・ロール・裏返り状態を抽出する
 */
export function extractEulerAndFlip(q: CANNON.Quaternion): {
  yaw: number;
  pitch: number;
  roll: number;
  isFlipped: boolean;
} {
  // ローカルX軸のワールド投影から平面ヨー角を算出
  const localX = q.vmult(new CANNON.Vec3(1, 0, 0));
  const localY = q.vmult(new CANNON.Vec3(0, 1, 0));
  const localZ = q.vmult(new CANNON.Vec3(0, 0, 1));

  const yaw = Math.atan2(localX.y, localX.x);
  const pitch = Math.asin(Math.max(-1, Math.min(1, -localX.z)));
  const roll = Math.asin(Math.max(-1, Math.min(1, localY.z)));
  const isFlipped = localZ.z < 0;

  return { yaw, pitch, roll, isFlipped };
}

/**
 * cannon-es 3D薄板物理エンジン ＋ テーパーエッジ潜り込み/乗り上げ ＋ 空間パケット統合クラス
 */
export class PhysicsWorld {
  public readonly world: CANNON.World;
  public readonly rulers: RulerBodyEntity[] = [];
  public readonly obstacles: ObstacleBodyEntity[] = [];

  private readonly deskBody: CANNON.Body;
  private readonly rulerMat: CANNON.Material;
  private readonly deskMat: CANNON.Material;
  private readonly obstacleMat: CANNON.Material;
  private impactCooldownMs = 0;

  public constructor(
    private readonly stage: StageConfig,
    private readonly packetGrid: SpatialPacketGrid
  ) {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, 0, -98.0) // 1 unit = 1 cm 相当の重力 (9.8 m/s^2 -> 980 だがミニチュア操作感に最適化した 98.0)
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    (this.world.solver as CANNON.GSSolver).iterations = 14;

    this.rulerMat = new CANNON.Material('ruler');
    this.deskMat = new CANNON.Material('desk');
    this.obstacleMat = new CANNON.Material('obstacle');

    // 机面との摩擦は SpatialPacketGrid が高精度に制御するため、cannon-es 側の基本摩擦は極小にする
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.rulerMat, this.deskMat, {
        friction: 0.002,
        restitution: 0.14
      })
    );
    // 定規同士のアクリル硬質反発と微小摩擦（乗り上げ・滑り込み維持）
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.rulerMat, this.rulerMat, {
        friction: 0.08,
        restitution: 0.56
      })
    );
    // 障害物との接触
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.rulerMat, this.obstacleMat, {
        friction: 0.25,
        restitution: 0.62
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.deskMat, this.obstacleMat, {
        friction: 0.65,
        restitution: 0.15
      })
    );

    // 机本体（上面が Z = 0 になる有限サイズBox。机外へ出ると自然にエッジで傾き落下する）
    const deskThickness = 6.0;
    this.deskBody = new CANNON.Body({
      mass: 0,
      material: this.deskMat,
      position: new CANNON.Vec3(0, 0, -deskThickness * 0.5)
    });
    this.deskBody.addShape(
      new CANNON.Box(new CANNON.Vec3(stage.deskWidth * 0.5, stage.deskHeight * 0.5, deskThickness * 0.5))
    );
    this.world.addBody(this.deskBody);
  }

  /**
   * 定規剛体を生成してワールドに登録する
   */
  public addRuler(
    id: string,
    owner: 'PLAYER' | 'CPU',
    spec: RulerSpec,
    startPos: Vec2,
    yawRad: number
  ): RulerBodyEntity {
    // トンネル抜け防止のため最小衝突厚みを確保しつつ見た目の薄板挙動を維持
    const halfZ = Math.max(0.16, spec.thickness * 0.65);
    const body = new CANNON.Body({
      mass: spec.mass,
      material: this.rulerMat,
      position: new CANNON.Vec3(startPos.x, startPos.y, halfZ + 0.02),
      linearDamping: 0.03,
      angularDamping: 0.16,
      allowSleep: false
    });

    if (spec.shapeKind === 'rect') {
      body.addShape(new CANNON.Box(new CANNON.Vec3(spec.length * 0.5, spec.width * 0.5, halfZ)));
    } else {
      const polyShape = createPrismPolyhedron(spec.localPolygon, halfZ);
      body.addShape(polyShape);
    }

    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), yawRad);
    this.world.addBody(body);

    const entity: RulerBodyEntity = {
      id,
      owner,
      spec,
      body,
      packetSummary: {
        force: { x: 0, y: 0, z: 0 },
        torque: { x: 0, y: 0, z: 0 },
        contactCount: 0,
        airRatio: 0,
        negativeSnapRatio: 0,
        wetRatio: 0,
        thermalLiftRatio: 0
      },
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

  /**
   * 立体障害物（水筒・消しゴム）を生成してワールドに登録する
   */
  public addObstacle(
    id: string,
    kind: ObstacleKind,
    spec: ObstacleSpec,
    pos: Vec2,
    yawRad: number
  ): ObstacleBodyEntity {
    const halfZ = spec.heightZ * 0.5;
    const body = new CANNON.Body({
      mass: spec.mass,
      material: this.obstacleMat,
      position: new CANNON.Vec3(pos.x, pos.y, halfZ + 0.02),
      linearDamping: 0.65,
      angularDamping: 0.75
    });

    if (kind === 'water_bottle' && spec.radius) {
      // cannon-es の Cylinder はデフォルトで Z軸向き
      body.addShape(new CANNON.Cylinder(spec.radius, spec.radius, spec.heightZ, 18));
    } else if (spec.sizeX && spec.sizeY) {
      body.addShape(new CANNON.Box(new CANNON.Vec3(spec.sizeX * 0.5, spec.sizeY * 0.5, halfZ)));
    }

    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), yawRad);
    this.world.addBody(body);

    const obs: ObstacleBodyEntity = { id, kind, spec, body };
    this.obstacles.push(obs);
    return obs;
  }

  /**
   * えんぴつキャップの縁越えスナップ（Edge-Snap）弾性解放インパルスを印加する
   * @param rulerId 対象定規ID
   * @param anchorLocal 定規ローカル座標での押し付け点
   * @param launchDirWorld ワールド平面での発射単位方向ベクトル
   * @param chargePower 正規化チャージ強度 (0..1.2)
   * @param modifiers 装備中の鉛筆・キャップによる物理補正倍率
   */
  public applyEdgeSnapImpulse(
    rulerId: string,
    anchorLocal: Vec2,
    launchDirWorld: Vec2,
    chargePower: number,
    modifiers: {
      readonly powerScale?: number;
      readonly spinTorqueScale?: number;
      readonly hopZScale?: number;
    } = {}
  ): void {
    const entity = this.rulers.find((r) => r.id === rulerId);
    if (!entity) return;

    const { body, spec } = entity;
    const clampedPower = Math.max(0.06, Math.min(1.30, chargePower));
    const powerScale = modifiers.powerScale ?? 1.0;
    const spinScale = modifiers.spinTorqueScale ?? 1.0;
    const hopScale = modifiers.hopZScale ?? 1.0;

    // 薄型PET定規(低stiffness・軽量)はムチのように高初速で飛び、重戦車アルミは重厚に加速する
    const whipBonus = 1.0 + (1.15 - Math.min(1.15, spec.stiffness)) * 0.42;
    const baseSpeed = (28.0 + clampedPower * 92.0) * whipBonus * powerScale;
    const impulseMag = baseSpeed * spec.mass;

    // ワールド空間でのアンカー位置オフセット
    const anchorOffsetWorld = body.quaternion.vmult(new CANNON.Vec3(anchorLocal.x, anchorLocal.y, 0));

    // 水平推進インパルス + 曲がり復元による垂直ミニホップ成分 (+Z)
    const verticalHop = (2.8 + clampedPower * 8.5 * spec.maxBendVisual * 3.2) * spec.mass * hopScale;
    const impulse = new CANNON.Vec3(
      launchDirWorld.x * impulseMag,
      launchDirWorld.y * impulseMag,
      verticalHop
    );

    // 偏心距離による回転トルク（鉛筆のスピン倍率補正も反映）
    const relPoint = new CANNON.Vec3(
      anchorOffsetWorld.x * 0.68 * spinScale,
      anchorOffsetWorld.y * 0.68 * spinScale,
      0.06
    );
    body.applyImpulse(impulse, relPoint);

    // しなり減衰振動の開始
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
   * 空間パケット環境更新 ＋ サブステップ3D物理演算 ＋ テーパー潜り込み/乗り上げ補正を実行する
   */
  public step(dt: number): PhysicsStepEvents {
    const events: PhysicsStepEvents = {
      impacts: [],
      snapDowns: []
    };

    const clampedDt = Math.min(1 / 30, Math.max(1 / 240, dt));
    this.impactCooldownMs = Math.max(0, this.impactCooldownMs - clampedDt * 1000);

    // 1. 立体障害物の現在位置から空間パケット場の風遮蔽・結露を更新
    const shadowSources: ObstacleShadowSource[] = this.obstacles.map((o) => ({
      x: o.body.position.x,
      y: o.body.position.y,
      radius: o.kind === 'water_bottle' ? (o.spec.radius ?? 3.6) : 2.8
    }));
    this.packetGrid.updateEnvironment(clampedDt, shadowSources);

    // 2. サブステップ分割（4分割 = 約240Hz相当）で薄板衝突と空間パケット積分を安定実行
    const substeps = 4;
    const subDt = clampedDt / substeps;

    // 衝突前速度の記録（衝突インパルス強度検出用）
    const prevSpeeds = this.rulers.map((r) => r.body.velocity.length());

    for (let s = 0; s < substeps; s++) {
      for (const entity of this.rulers) {
        const { body, spec } = entity;
        const { yaw, pitch, roll } = extractEulerAndFlip(body.quaternion);

        // 机領域内にある場合のみ空間パケット力を積分して印加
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

        if (s === substeps - 1) {
          entity.packetSummary = result;
        }
      }

      // テーパーエッジによる「滑り込み（潜り込み）」＆「乗り上げ」3Dくさび相互作用
      this.applyTaperWedgeInteraction(subDt, events);

      this.world.step(subDt);
    }

    // 3. サブステップ完了後のイベント判定（急停止波紋・結露吸着音・衝突音・しなり減衰）
    for (let i = 0; i < this.rulers.length; i++) {
      const entity = this.rulers[i];
      const speed = Math.hypot(entity.body.velocity.x, entity.body.velocity.y);
      const summary = entity.packetSummary;

      // 負圧急停止スナップ判定（高エアクッション滑走から急激に負圧相転移した瞬間）
      if (entity.prevAirRatio > 0.42 && summary.airRatio < 0.15 && summary.negativeSnapRatio > 0.25 && speed > 4.0) {
        events.snapDowns.push({
          rulerId: entity.id,
          position: { x: entity.body.position.x, y: entity.body.position.y, z: entity.body.position.z },
          isWet: false
        });
      }

      // 結露水膜への新規吸着判定
      if (entity.prevWetRatio < 0.18 && summary.wetRatio >= 0.32 && speed < 38.0) {
        events.snapDowns.push({
          rulerId: entity.id,
          position: { x: entity.body.position.x, y: entity.body.position.y, z: entity.body.position.z },
          isWet: true
        });
      }

      entity.prevAirRatio = summary.airRatio;
      entity.prevWetRatio = summary.wetRatio;

      // 障害物等との急激な速度変化による衝突検知
      const nowSpeed = entity.body.velocity.length();
      const deltaV = Math.abs(nowSpeed - prevSpeeds[i]);
      if (deltaV > 18.0 && this.impactCooldownMs <= 0 && events.impacts.length === 0) {
        const intensity = Math.min(1.0, deltaV / 75.0);
        events.impacts.push({
          position: { x: entity.body.position.x, y: entity.body.position.y, z: entity.body.position.z },
          intensity,
          triggerHitStop: intensity > 0.48
        });
        this.impactCooldownMs = 75;
      }

      // しなり振動の減衰更新
      if (entity.bendOscillationAmp > 0.005) {
        entity.bendOscillationPhase += clampedDt * 46.0;
        entity.bendOscillationAmp *= Math.exp(-8.5 * clampedDt);
      } else {
        entity.bendOscillationAmp = 0;
      }

      // 机外落下判定（重心が机の矩形外に出て一定高度以下へ落下）
      const outOfBounds =
        Math.abs(entity.body.position.x) > this.stage.deskWidth * 0.5 + 0.35 ||
        Math.abs(entity.body.position.y) > this.stage.deskHeight * 0.5 + 0.35;
      if (outOfBounds && entity.body.position.z < -0.55) {
        entity.isFallen = true;
      }
    }

    return events;
  }

  /**
   * 2本の定規が高速接近・接触した際、テーパー（斜めエッジ）による潜り込み・乗り上げ・裏返りを促進する
   */
  private applyTaperWedgeInteraction(subDt: number, events: PhysicsStepEvents): void {
    if (this.rulers.length < 2) return;
    const a = this.rulers[0];
    const b = this.rulers[1];

    // cannon-es の接触リストに定規ペアが含まれるか検査
    let hasContact = false;
    let contactPoint: Vec3 | null = null;
    for (const eq of this.world.contacts) {
      if (
        (eq.bi === a.body && eq.bj === b.body) ||
        (eq.bi === b.body && eq.bj === a.body)
      ) {
        hasContact = true;
        contactPoint = {
          x: eq.bi.position.x + eq.ri.x,
          y: eq.bi.position.y + eq.ri.y,
          z: eq.bi.position.z + eq.ri.z
        };
        break;
      }
    }

    if (!hasContact || !contactPoint) return;

    const relVx = a.body.velocity.x - b.body.velocity.x;
    const relVy = a.body.velocity.y - b.body.velocity.y;
    const relSpeed = Math.hypot(relVx, relVy);
    if (relSpeed < 12.0) return;

    // 高速で突っ込んだ側をアタッカー、受けた側をディフェンダーとする
    const speedA = Math.hypot(a.body.velocity.x, a.body.velocity.y);
    const speedB = Math.hypot(b.body.velocity.x, b.body.velocity.y);
    const attacker = speedA >= speedB ? a : b;
    const defender = speedA >= speedB ? b : a;

    // アタッカーの方がわずかに高い（陽だまり浮上やホップ中）場合は「乗り上げ」、
    // アタッカーが薄く机面に密着している場合はテーパーくさびで「滑り込み（相手を持ち上げる）」
    const zDiff = attacker.body.position.z - defender.body.position.z;
    const wedgePower = Math.min(48.0, relSpeed * 0.52) * attacker.spec.taperSharpness;

    if (zDiff > 0.08 || attacker.packetSummary.thermalLiftRatio > 0.3) {
      // 乗り上げ：アタッカーが相手の背中へ +Z リフト
      attacker.body.velocity.z = Math.max(attacker.body.velocity.z, wedgePower * 0.42);
      defender.body.velocity.z -= wedgePower * 0.12 * subDt * 60;
    } else {
      // 潜り込み（滑り込み）：薄いテーパーエッジが相手の下に入り、ディフェンダーを +Z へ掬い上げる
      defender.body.velocity.z = Math.max(defender.body.velocity.z, wedgePower * 0.48);
      attacker.body.position.z = Math.max(0.14, attacker.body.position.z - 0.02);

      // 激しい正面〜斜め衝突時はロール回転を与えて裏返り（180度反転）も創発させる
      if (relSpeed > 52.0) {
        const dirX = attacker.body.velocity.x / Math.max(1, speedA >= speedB ? speedA : speedB);
        const dirY = attacker.body.velocity.y / Math.max(1, speedA >= speedB ? speedA : speedB);
        defender.body.angularVelocity.x += -dirY * (relSpeed * 0.11);
        defender.body.angularVelocity.y += dirX * (relSpeed * 0.11);
      }
    }

    if (this.impactCooldownMs <= 0 && relSpeed > 15.0) {
      const intensity = Math.min(1.0, relSpeed / 82.0);
      events.impacts.push({
        position: contactPoint,
        intensity,
        triggerHitStop: intensity > 0.42
      });
      this.impactCooldownMs = 80;
    }
  }

  /**
   * すべての動的ボディが静止したかどうかを判定する
   */
  public areAllBodiesSettled(): boolean {
    for (const r of this.rulers) {
      if (r.isFallen) continue;
      const linSq = r.body.velocity.lengthSquared();
      const angSq = r.body.angularVelocity.lengthSquared();
      if (linSq > 0.55 || angSq > 0.25 || r.body.position.z > r.spec.thickness * 1.8) {
        return false;
      }
    }
    for (const o of this.obstacles) {
      if (o.spec.mass > 0 && o.body.velocity.lengthSquared() > 0.5) {
        return false;
      }
    }
    return true;
  }
}
