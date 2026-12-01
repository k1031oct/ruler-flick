import type { RulerSpec, Vec2, Vec3 } from './RulerModels';
import type { StageConfig } from './StageData';

/**
 * 定規1本に対する空間パケット積分結果
 */
export interface RulerPacketIntegrationResult {
  /** 積分されたワールド水平・垂直力ベクトル */
  readonly force: Vec3;
  /** 重心まわりの偏心トルクベクトル (主にZ軸スピン + ピッチ/ロール補正) */
  readonly torque: Vec3;
  /** 接触パケット総数 */
  readonly contactCount: number;
  /** 正圧エアクッション状態にあるパケット比率 (0..1) */
  readonly airRatio: number;
  /** 負圧急停止（ベンチュリ吸着）状態にあるパケット比率 (0..1) */
  readonly negativeSnapRatio: number;
  /** 結露水膜と接触しているパケット比率 (0..1) */
  readonly wetRatio: number;
  /** 陽だまりサーマル上昇気流を受けている比率 (0..1) */
  readonly thermalLiftRatio: number;
}

/**
 * 障害物の簡易2D投影情報（風遮蔽・カルマン渦計算用）
 */
export interface ObstacleShadowSource {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/**
 * 決定論的擬似乱数ノイズ（木目・微細凹凸・マイクロ渦ゆらぎ用）
 */
function hashNoise2D(x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * 点と線分の最短距離を求める
 */
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * 凸ポリゴン内包判定（反時計回りローカル頂点列）
 */
export function isPointInConvexPolygon(lx: number, ly: number, poly: ReadonlyArray<Vec2>): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const cross = (b.x - a.x) * (ly - a.y) - (b.y - a.y) * (lx - a.x);
    if (cross < -1e-4) {
      return false;
    }
  }
  return true;
}

/**
 * 高解像度「空間パケット場（Spatial Packet Grid）」環境・流体シミュレーションエンジン
 * 机平面を 0.4cm (4px相当) 単位の微細パケットへ分割し、4つの創発物理現象と偏心トルクを積分する
 */
export class SpatialPacketGrid {
  public readonly cellSize = 0.4;
  public readonly cols: number;
  public readonly rows: number;
  public readonly deskWidth: number;
  public readonly deskHeight: number;
  public readonly halfW: number;
  public readonly halfH: number;

  // Structure of Arrays (SoA) によるキャッシュ効率の高い状態配列
  public readonly gloss: Float32Array;
  public readonly roughness: Float32Array;
  public readonly tack: Float32Array;
  public readonly tiltX: Float32Array;
  public readonly tiltY: Float32Array;
  public readonly baseWindX: Float32Array;
  public readonly baseWindY: Float32Array;
  public readonly windX: Float32Array;
  public readonly windY: Float32Array;
  public readonly humidity: Float32Array;
  public readonly temperature: Float32Array;
  public readonly condensation: Float32Array;

  private elapsedTime = 0;

  public constructor(private readonly stage: StageConfig) {
    this.deskWidth = stage.deskWidth;
    this.deskHeight = stage.deskHeight;
    this.halfW = stage.deskWidth * 0.5;
    this.halfH = stage.deskHeight * 0.5;
    this.cols = Math.ceil(stage.deskWidth / this.cellSize);
    this.rows = Math.ceil(stage.deskHeight / this.cellSize);

    const total = this.cols * this.rows;
    this.gloss = new Float32Array(total);
    this.roughness = new Float32Array(total);
    this.tack = new Float32Array(total);
    this.tiltX = new Float32Array(total);
    this.tiltY = new Float32Array(total);
    this.baseWindX = new Float32Array(total);
    this.baseWindY = new Float32Array(total);
    this.windX = new Float32Array(total);
    this.windY = new Float32Array(total);
    this.humidity = new Float32Array(total);
    this.temperature = new Float32Array(total);
    this.condensation = new Float32Array(total);

    this.initializeStaticField();
  }

  /**
   * ステージ定義から各空間パケットの初期表面特性・温度・湿度・傷を構築する
   */
  private initializeStaticField(): void {
    const { stage } = this;

    for (let r = 0; r < this.rows; r++) {
      const wy = -this.halfH + (r + 0.5) * this.cellSize;
      // 木目の横筋周期ノイズ
      const woodGrain =
        stage.theme === 'stainless_steel'
          ? Math.sin(wy * 9.0) * 0.015
          : (Math.sin(wy * 3.4 + Math.sin(wy * 0.7) * 1.5) * 0.5 + 0.5) * 0.08;

      for (let c = 0; c < this.cols; c++) {
        const wx = -this.halfW + (c + 0.5) * this.cellSize;
        const idx = r * this.cols + c;

        // 外周摩耗度（机の縁に近いほどニスが剥がれて粗くなる）
        const edgeDistX = Math.max(0, 1 - (this.halfW - Math.abs(wx)) / 6.5);
        const edgeDistY = Math.max(0, 1 - (this.halfH - Math.abs(wy)) / 6.5);
        const edgeFactor = Math.max(edgeDistX, edgeDistY);

        const microNoise = (hashNoise2D(c * 0.37, r * 0.37) - 0.5) * 0.05;
        let rough = stage.baseRoughness + woodGrain + edgeFactor * stage.edgeWearRoughness + microNoise;
        let gls = stage.baseGloss - woodGrain * 0.6 - edgeFactor * 0.22;

        // 深い傷・溝トラップの焼き込み
        for (const sc of stage.scratches) {
          const d = distToSegment(wx, wy, sc.start.x, sc.start.y, sc.end.x, sc.end.y);
          if (d < sc.width) {
            const t = 1 - d / sc.width;
            rough = Math.max(rough, sc.roughness * (0.65 + 0.35 * t));
            gls *= 1 - 0.78 * t;
          }
        }

        this.roughness[idx] = Math.max(0.01, Math.min(1.0, rough));
        this.gloss[idx] = Math.max(0.05, Math.min(1.0, gls));
        this.tack[idx] = hashNoise2D(c * 1.13, r * 1.71) > 0.992 ? 0.35 : 0.0;
        this.tiltX[idx] = stage.globalTilt.x;
        this.tiltY[idx] = stage.globalTilt.y;
        this.baseWindX[idx] = stage.baseWind.x;
        this.baseWindY[idx] = stage.baseWind.y;
        this.windX[idx] = stage.baseWind.x;
        this.windY[idx] = stage.baseWind.y;

        // 温度と湿度（陽だまりサーマル＆冷たい水筒周囲）
        let temp = stage.ambientTemperature;
        let hum = stage.ambientHumidity;

        for (const sun of stage.sunbeams) {
          const cosA = Math.cos(-sun.angleRad);
          const sinA = Math.sin(-sun.angleRad);
          const dx = wx - sun.center.x;
          const dy = wy - sun.center.y;
          const rx = (dx * cosA - dy * sinA) / sun.radiusX;
          const ry = (dx * sinA + dy * cosA) / sun.radiusY;
          const distSq = rx * rx + ry * ry;
          if (distSq < 1.35) {
            const falloff = Math.max(0, 1 - distSq / 1.35);
            temp = Math.min(1.0, temp + sun.intensity * 0.55 * falloff);
            hum = Math.max(0.05, hum - sun.intensity * 0.28 * falloff);
          }
        }

        for (const cold of stage.coldSources) {
          const d = Math.hypot(wx - cold.center.x, wy - cold.center.y);
          if (d < cold.radius) {
            const falloff = 1 - d / cold.radius;
            temp = Math.max(0.05, temp - cold.chillIntensity * 0.45 * falloff);
            hum = Math.min(1.0, hum + cold.humidityBoost * 0.45 * falloff);
          }
        }

        this.temperature[idx] = temp;
        this.humidity[idx] = hum;
        this.condensation[idx] = 0;
      }
    }

    // 初期結露膜がステージ開始直後から視認・機能するようウォームアップステップを実行
    const initShadows: ObstacleShadowSource[] = stage.obstacles.map((o) => ({
      x: o.position.x,
      y: o.position.y,
      radius: o.kind === 'water_bottle' ? 3.8 : 2.6
    }));
    for (let i = 0; i < 24; i++) {
      this.updateEnvironment(0.25, initShadows);
    }
  }

  /**
   * 気流遮蔽・カルマン渦ゆらぎ・風裏の結露生成を時間発展させる
   */
  public updateEnvironment(dt: number, obstacles: ReadonlyArray<ObstacleShadowSource>): void {
    this.elapsedTime += dt;
    const baseWx = this.stage.baseWind.x;
    const baseWy = this.stage.baseWind.y;
    const windSpeed = Math.hypot(baseWx, baseWy);
    const windDirX = windSpeed > 1e-4 ? baseWx / windSpeed : 1;
    const windDirY = windSpeed > 1e-4 ? baseWy / windSpeed : 0;

    // 突風・呼吸ゆらぎ
    const gust = 1.0 + 0.14 * Math.sin(this.elapsedTime * 1.7);

    for (let r = 0; r < this.rows; r++) {
      const wy = -this.halfH + (r + 0.5) * this.cellSize;
      for (let c = 0; c < this.cols; c++) {
        const wx = -this.halfW + (c + 0.5) * this.cellSize;
        const idx = r * this.cols + c;

        let localWx = this.baseWindX[idx] * gust;
        let localWy = this.baseWindY[idx] * gust;

        // 障害物による風遮蔽（Wind Shadow）と境界カルマン渦
        if (windSpeed > 0.05 && obstacles.length > 0) {
          for (const obs of obstacles) {
            const relX = wx - obs.x;
            const relY = wy - obs.y;
            const downstream = relX * windDirX + relY * windDirY;
            const cross = Math.abs(relX * -windDirY + relY * windDirX);

            if (downstream > -obs.radius * 0.4 && downstream < obs.radius * 5.2) {
              const wakeHalfWidth = obs.radius * (1.05 + (downstream / (obs.radius * 5.2)) * 0.65);
              if (cross < wakeHalfWidth) {
                const shelter = (1 - cross / wakeHalfWidth) * (1 - Math.max(0, downstream) / (obs.radius * 5.5));
                const shieldFactor = Math.max(0.04, 1 - shelter * 0.96);
                // 境界付近に微弱なカルマン渦ゆらぎを付与
                const karman =
                  Math.sin(this.elapsedTime * 5.5 - downstream * 0.9) *
                  0.18 *
                  windSpeed *
                  (cross / wakeHalfWidth);
                localWx = localWx * shieldFactor - windDirY * karman * shelter;
                localWy = localWy * shieldFactor + windDirX * karman * shelter;
              }
            }
          }
        }

        this.windX[idx] = localWx;
        this.windY[idx] = localWy;

        // 結露の動的生成・自然蒸発
        const localWindMag = Math.hypot(localWx, localWy);
        const hum = this.humidity[idx];
        const temp = this.temperature[idx];

        // 高湿度・低温かつ風が弱い（風裏）パケットほど露点を超えて水膜が成長する
        const dewPotential = hum * 0.85 - temp * 0.62 - localWindMag * 0.22;
        let film = this.condensation[idx];
        if (dewPotential > 0.16) {
          film = Math.min(1.0, film + dewPotential * 0.42 * dt);
        } else {
          // 陽だまりや強風域では緩やかに自然乾燥
          film = Math.max(0.0, film - (0.06 + localWindMag * 0.05 + temp * 0.04) * dt);
        }
        this.condensation[idx] = film;
      }
    }
  }

  /**
   * 定規の底面ポリゴンが覆う全空間パケットの局所力と偏心トルクを積分する
   */
  public integrateRulerForces(
    spec: RulerSpec,
    pos: Vec3,
    yaw: number,
    pitch: number,
    roll: number,
    linVel: Vec3,
    angVelZ: number,
    dt: number
  ): RulerPacketIntegrationResult {
    const halfThickness = spec.thickness * 0.5;
    // 定規が高く浮いている（他の定規の上や大ジャンプ中）場合は気流とサーマルのみ作用
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const tiltSlope = Math.hypot(Math.sin(pitch), Math.sin(roll));

    // バウンディング半径から走査セル範囲を限定
    const maxRadius = Math.hypot(spec.length * 0.65, spec.width * 0.65) + 1.0;
    const minCol = Math.max(0, Math.floor((pos.x - maxRadius + this.halfW) / this.cellSize));
    const maxCol = Math.min(this.cols - 1, Math.ceil((pos.x + maxRadius + this.halfW) / this.cellSize));
    const minRow = Math.max(0, Math.floor((pos.y - maxRadius + this.halfH) / this.cellSize));
    const maxRow = Math.min(this.rows - 1, Math.ceil((pos.y + maxRadius + this.halfH) / this.cellSize));

    let sumFx = 0;
    let sumFy = 0;
    let sumFz = 0;
    let sumTorqueZ = 0;
    let sumTorqueX = 0;
    let sumTorqueY = 0;

    let totalCovered = 0;
    let groundContactCount = 0;
    let airCount = 0;
    let negSnapCount = 0;
    let wetCount = 0;
    let thermalCount = 0;

    // 1パケットあたりの面積重み（基準定規で約300パケットなので正規化用に事前調整）
    const cellArea = this.cellSize * this.cellSize;
    const approxTotalArea = Math.max(12.0, spec.length * spec.width * (spec.shapeKind === 'triangle' ? 0.5 : spec.shapeKind === 'semicircle' ? 0.78 : 1.0));
    const packetWeight = cellArea / approxTotalArea;
    const normalForceBase = spec.mass * 98.0; // 重力加速度 98 cm/s^2 基準

    for (let r = minRow; r <= maxRow; r++) {
      const wy = -this.halfH + (r + 0.5) * this.cellSize;
      const dy = wy - pos.y;

      for (let c = minCol; c <= maxCol; c++) {
        const wx = -this.halfW + (c + 0.5) * this.cellSize;
        const dx = wx - pos.x;

        // ワールド相対座標 -> 定規ローカル2D座標
        const lx = dx * cosYaw + dy * sinYaw;
        const ly = -dx * sinYaw + dy * cosYaw;

        if (!isPointInConvexPolygon(lx, ly, spec.localPolygon)) {
          continue;
        }

        totalCovered++;
        const idx = r * this.cols + c;

        // 当該セルにおける定規底面の概算Zクリアランス
        const bottomZ = pos.z - halfThickness - lx * Math.sin(pitch) + ly * Math.sin(roll);

        // 局所速度ベクトル v_i = v_com + omega x r_i
        const vx = linVel.x - angVelZ * dy;
        const vy = linVel.y + angVelZ * dx;
        const speed = Math.hypot(vx, vy);

        const pWindX = this.windX[idx];
        const pWindY = this.windY[idx];
        const pTemp = this.temperature[idx];

        // ④ 陽だまりサーマル（上昇気流＋空気膨張）
        let cellFx = pWindX * 2.6 * packetWeight;
        let cellFy = pWindY * 2.6 * packetWeight;
        let cellFz = 0;

        const thermalStrength = Math.max(0, (pTemp - 0.58) / 0.42);
        if (thermalStrength > 0.05 && bottomZ < 2.2) {
          thermalCount++;
          cellFz += thermalStrength * 16.5 * packetWeight;
        }

        // 机面近傍（接地・薄膜空気層領域）での創発摩擦・吸着演算
        if (bottomZ < 0.42 && bottomZ > -0.8) {
          groundContactCount++;

          const pGloss = this.gloss[idx];
          const pRough = this.roughness[idx];
          const pTack = this.tack[idx];
          const pFilm = this.condensation[idx];

          // 机の微小傾斜ドリフト
          cellFx += this.tiltX[idx] * normalForceBase * packetWeight;
          cellFy += this.tiltY[idx] * normalForceBase * packetWeight;

          // マイクロ・タービュランス（空気抜け臨界速度の微細ゆらぎ）
          const microTurb =
            (hashNoise2D(c * 0.81 + this.elapsedTime * 3.1, r * 0.81 - this.elapsedTime * 2.7) - 0.5) * 3.2;
          // 陽だまりおよびカーボンエアロ等の airGlideBonus により低速までエアクッションが持続しやすい
          const vCrit =
            (11.5 - pGloss * 3.8 + pRough * 12.5 - thermalStrength * 2.8 - (spec.airGlideBonus ?? 0)) +
            microTurb;

          let mu = 0.20 + pRough * 0.28 + pTack * 0.35 + spec.baseGripBonus;

          // ③ 結露（コンデンセーション水膜吸着）と通過乾燥の相互作用
          if (pFilm > 0.16) {
            wetCount++;
            if (speed > 42.0) {
              // 超高速で突っ込んだ定規は水膜を吹き飛ばして乾燥させる（ハイドロプレーニング突破）
              this.condensation[idx] = Math.max(0, pFilm - 2.6 * dt);
              mu = 0.14 + pFilm * 0.16 + spec.baseGripBonus;
            } else {
              // 中低速・着地時は表面張力メニスカス吸着で強力にグリップ＆下向き吸着
              mu = 0.58 + pFilm * 0.36 + spec.baseGripBonus;
              cellFz -= (22.0 * pFilm) * packetWeight;
            }
          } else if (
            speed > vCrit &&
            pRough < 0.46 &&
            tiltSlope < 0.42
          ) {
            // ① 正圧エアクッション（揚力 ΔP > 0）：エアホッケーのように滑走
            airCount++;
            mu = Math.max(0.011, 0.015 + (1 - pGloss) * 0.018 + spec.baseGripBonus * 0.75);
            cellFz += (5.2 * pGloss + Math.min(6.5, speed * 0.045)) * packetWeight;
            // エアクッション浮上中は横風の影響をより強く受ける
            cellFx += pWindX * 4.2 * packetWeight;
            cellFy += pWindY * 4.2 * packetWeight;
          } else if (speed > 2.0 && (pRough >= 0.46 || (speed <= vCrit && speed > vCrit * 0.35))) {
            // ② 負圧ダウンフォース相転移（急停止吸着 ΔP < 0）
            negSnapCount++;
            mu = 0.45 + pRough * 0.22 + spec.baseGripBonus;
            cellFz -= (18.0 + pRough * 12.0) * packetWeight;
          }

          // 局所速度と逆向きの動摩擦抗力を滑らかに印加（ゼロ速度付近の振動防止に tanh 的減衰を使用）
          if (speed > 0.08) {
            const smoothStop = Math.min(1.0, speed / 3.2);
            const dragMag = mu * normalForceBase * packetWeight * smoothStop;
            cellFx -= (vx / speed) * dragMag;
            cellFy -= (vy / speed) * dragMag;
          }
        }

        sumFx += cellFx;
        sumFy += cellFy;
        sumFz += cellFz;

        // 偏心トルク積分: tau = r_i x f_i
        sumTorqueZ += dx * cellFy - dy * cellFx;
        sumTorqueX += dy * cellFz;
        sumTorqueY += -dx * cellFz;
      }
    }

    const denom = Math.max(1, groundContactCount);
    return {
      force: { x: sumFx, y: sumFy, z: sumFz },
      torque: { x: sumTorqueX, y: sumTorqueY, z: sumTorqueZ },
      contactCount: groundContactCount,
      airRatio: groundContactCount > 0 ? airCount / denom : 0,
      negativeSnapRatio: groundContactCount > 0 ? negSnapCount / denom : 0,
      wetRatio: groundContactCount > 0 ? wetCount / denom : 0,
      thermalLiftRatio: totalCovered > 0 ? thermalCount / totalCovered : 0
    };
  }

  /**
   * 指定ワールド座標のパケット環境値をサンプリングする（AI評価およびエフェクト用）
   */
  public sampleAt(wx: number, wy: number): {
    gloss: number;
    roughness: number;
    condensation: number;
    temperature: number;
    windX: number;
    windY: number;
  } {
    const c = Math.floor((wx + this.halfW) / this.cellSize);
    const r = Math.floor((wy + this.halfH) / this.cellSize);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) {
      return { gloss: 0, roughness: 0, condensation: 0, temperature: 0.4, windX: 0, windY: 0 };
    }
    const idx = r * this.cols + c;
    return {
      gloss: this.gloss[idx],
      roughness: this.roughness[idx],
      condensation: this.condensation[idx],
      temperature: this.temperature[idx],
      windX: this.windX[idx],
      windY: this.windY[idx]
    };
  }
}
