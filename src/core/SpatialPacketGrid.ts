import type { RulerSpec, Vec3 } from '../data/StationeryCatalog';
import type { StageConfig } from '../data/StageData';

export interface PacketRuleFlags {
  readonly condensationEnabled: boolean;
  readonly snapDownEnabled: boolean;
  readonly thermalEnabled: boolean;
}

export const ALL_PACKET_RULES: PacketRuleFlags = {
  condensationEnabled: true,
  snapDownEnabled: true,
  thermalEnabled: true
};

export interface RulerPacketIntegrationResult {
  readonly force: Vec3;
  readonly torque: Vec3;
  readonly contactCount: number;
  readonly airRatio: number;
  readonly negativeSnapRatio: number;
  readonly wetRatio: number;
  readonly thermalLiftRatio: number;
  readonly powderRatio: number;
  readonly staticGain: number;
}

export const EMPTY_PACKET_RESULT: RulerPacketIntegrationResult = {
  force: { x: 0, y: 0, z: 0 },
  torque: { x: 0, y: 0, z: 0 },
  contactCount: 0,
  airRatio: 0,
  negativeSnapRatio: 0,
  wetRatio: 0,
  thermalLiftRatio: 0,
  powderRatio: 0,
  staticGain: 0
};

export interface ObstacleShadowSource {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface PacketSample {
  readonly inside: boolean;
  readonly gloss: number;
  readonly roughness: number;
  readonly condensation: number;
  readonly temperature: number;
  readonly windX: number;
  readonly windY: number;
  readonly boost: boolean;
  readonly chem: boolean;
  readonly powder: 0 | 1 | 2; // 0: none, 1: kinako, 2: chalk
  readonly staticField: number;
}

let gridUidCounter = 0;

function hashNoise2D(x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function isPointInConvexPolygon(lx: number, ly: number, poly: ReadonlyArray<{ x: number; y: number }>): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    if ((b.x - a.x) * (ly - a.y) - (b.y - a.y) * (lx - a.x) < -1e-4) return false;
  }
  return true;
}

/**
 * 高解像度「空間パケット場」環境・流体シミュレーション V2.5
 * 8つの創発現象: ①正圧エアクッション ②負圧急停止 ③結露吸着 ④陽だまりサーマル
 *               ⑤静電気ホコリ帯電＆放電 ⑥マグナス効果カーブ ⑦きな粉/チョーク粉スリップ ⑧日向熱膨張反り
 */
export class SpatialPacketGrid {
  public readonly uid: number;
  public readonly cellSize = 0.4;
  public readonly cols: number;
  public readonly rows: number;
  public readonly deskWidth: number;
  public readonly deskHeight: number;
  public readonly halfW: number;
  public readonly halfH: number;

  public readonly gloss: Float32Array;
  public readonly roughness: Float32Array;
  public readonly tack: Float32Array;
  public readonly baseWindX: Float32Array;
  public readonly baseWindY: Float32Array;
  public readonly windX: Float32Array;
  public readonly windY: Float32Array;
  public readonly humidity: Float32Array;
  public readonly temperature: Float32Array;
  public readonly condensation: Float32Array;
  public readonly staticField: Float32Array;
  public readonly boostMask: Uint8Array;
  public readonly chemMask: Uint8Array;
  /** 0: なし, 1: 給食のきな粉, 2: チョークの粉 */
  public readonly powderMask: Uint8Array;
  /** 【V3.0 散逸係数γの異方性】彫刻刀の傷の溝方向（単位ベクトル）。0,0 は溝なし */
  public readonly grooveDirX: Float32Array;
  public readonly grooveDirY: Float32Array;
  /** 【V3.0 無重力タイム】机面との摩擦・吸着の効き具合 (1=通常, 0=無重力で完全浮遊) */
  private surfaceCoupling = 1.0;

  private elapsedTime = 0;

  public constructor(
    private readonly stage: StageConfig,
    private readonly flags: PacketRuleFlags = ALL_PACKET_RULES
  ) {
    this.uid = ++gridUidCounter;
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
    this.baseWindX = new Float32Array(total);
    this.baseWindY = new Float32Array(total);
    this.windX = new Float32Array(total);
    this.windY = new Float32Array(total);
    this.humidity = new Float32Array(total);
    this.temperature = new Float32Array(total);
    this.condensation = new Float32Array(total);
    this.staticField = new Float32Array(total);
    this.boostMask = new Uint8Array(total);
    this.chemMask = new Uint8Array(total);
    this.powderMask = new Uint8Array(total);
    this.grooveDirX = new Float32Array(total);
    this.grooveDirY = new Float32Array(total);

    this.initializeStaticField();
  }

  private cellCenterX(c: number): number {
    return -this.halfW + (c + 0.5) * this.cellSize;
  }

  private cellCenterY(r: number): number {
    return -this.halfH + (r + 0.5) * this.cellSize;
  }

  private forEachCellInRadius(cx: number, cy: number, radius: number, fn: (idx: number, wx: number, wy: number) => void): void {
    const c0 = Math.max(0, Math.floor((cx - radius + this.halfW) / this.cellSize));
    const c1 = Math.min(this.cols - 1, Math.ceil((cx + radius + this.halfW) / this.cellSize));
    const r0 = Math.max(0, Math.floor((cy - radius + this.halfH) / this.cellSize));
    const r1 = Math.min(this.rows - 1, Math.ceil((cy + radius + this.halfH) / this.cellSize));
    for (let r = r0; r <= r1; r++) {
      const wy = this.cellCenterY(r);
      for (let c = c0; c <= c1; c++) {
        fn(r * this.cols + c, this.cellCenterX(c), wy);
      }
    }
  }

  private initializeStaticField(): void {
    const { stage } = this;

    for (let r = 0; r < this.rows; r++) {
      const wy = this.cellCenterY(r);
      const woodGrain =
        stage.theme === 'steel'
          ? Math.sin(wy * 9.0) * 0.015
          : stage.theme === 'lab'
            ? (Math.sin(wy * 1.6) * 0.5 + 0.5) * 0.03
            : (Math.sin(wy * 3.4 + Math.sin(wy * 0.7) * 1.5) * 0.5 + 0.5) * 0.08;

      for (let c = 0; c < this.cols; c++) {
        const wx = this.cellCenterX(c);
        const idx = r * this.cols + c;

        const edgeDistX = Math.max(0, 1 - (this.halfW - Math.abs(wx)) / 6.5);
        const edgeDistY = Math.max(0, 1 - (this.halfH - Math.abs(wy)) / 6.5);
        const edgeFactor = Math.max(edgeDistX, edgeDistY);
        const microNoise = (hashNoise2D(c * 0.37, r * 0.37) - 0.5) * 0.05;

        let rough = stage.baseRoughness + woodGrain + edgeFactor * stage.edgeWearRoughness + microNoise;
        let gls = stage.baseGloss - woodGrain * 0.6 - edgeFactor * 0.22;
        let tack = hashNoise2D(c * 1.13, r * 1.71) > 0.992 ? 0.35 : 0.0;

        for (const sc of stage.scratches) {
          const d = distToSegment(wx, wy, sc.start.x, sc.start.y, sc.end.x, sc.end.y);
          if (d < sc.width) {
            const t = 1 - d / sc.width;
            rough = Math.max(rough, sc.roughness * (0.65 + 0.35 * t));
            gls *= 1 - 0.78 * t;
            const sl = Math.hypot(sc.end.x - sc.start.x, sc.end.y - sc.start.y);
            if (sl > 1e-3) {
              this.grooveDirX[idx] = (sc.end.x - sc.start.x) / sl;
              this.grooveDirY[idx] = (sc.end.y - sc.start.y) / sl;
            }
          }
        }

        for (const chem of stage.chemSpots) {
          if (Math.hypot(wx - chem.center.x, wy - chem.center.y) < chem.radius) {
            tack = 0.95;
            gls *= 0.55;
            this.chemMask[idx] = 1;
          }
        }

        for (const pw of stage.powderSpots ?? []) {
          const pd = Math.hypot(wx - pw.center.x, wy - pw.center.y);
          if (pd < pw.radius * (0.82 + hashNoise2D(c * 0.2, r * 0.2) * 0.3)) {
            this.powderMask[idx] = pw.flavor === 'kinako' ? 1 : 2;
          }
        }

        this.roughness[idx] = Math.max(0.01, Math.min(1.0, rough));
        this.gloss[idx] = Math.max(0.05, Math.min(1.0, gls));
        this.tack[idx] = tack;
        this.baseWindX[idx] = stage.baseWind.x;
        this.baseWindY[idx] = stage.baseWind.y;
        this.windX[idx] = stage.baseWind.x;
        this.windY[idx] = stage.baseWind.y;

        let temp = stage.ambientTemperature;
        let hum = stage.ambientHumidity;

        if (this.flags.thermalEnabled) {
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
      }
    }
  }

  /**
   * 無重力タイム中は机面との結合（摩擦・負圧吸着・正圧クッション）をほぼゼロにする
   */
  public setSurfaceCoupling(coupling: number): void {
    this.surfaceCoupling = Math.max(0, Math.min(1, coupling));
  }

  public getSurfaceCoupling(): number {
    return this.surfaceCoupling;
  }

  public applyBoostPad(cx: number, cy: number, sizeX: number, sizeY: number, yaw: number): void {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const radius = Math.hypot(sizeX, sizeY) * 0.5 + 0.5;
    this.forEachCellInRadius(cx, cy, radius, (idx, wx, wy) => {
      const dx = wx - cx;
      const dy = wy - cy;
      const lx = dx * c + dy * s;
      const ly = -dx * s + dy * c;
      if (Math.abs(lx) <= sizeX * 0.5 && Math.abs(ly) <= sizeY * 0.5) {
        this.gloss[idx] = 1.0;
        this.roughness[idx] = 0.01;
        this.tack[idx] = 0;
        this.boostMask[idx] = 1;
        this.staticField[idx] = 0.45;
      }
    });
  }

  public addHumiditySource(cx: number, cy: number, radius: number): void {
    this.forEachCellInRadius(cx, cy, radius, (idx, wx, wy) => {
      const d = Math.hypot(wx - cx, wy - cy);
      if (d < radius) {
        const f = 1 - d / radius;
        this.humidity[idx] = Math.min(1, this.humidity[idx] + 0.55 * f);
        this.temperature[idx] = Math.max(0.05, this.temperature[idx] - 0.32 * f);
      }
    });
  }

  public clearStaticAt(cx: number, cy: number, radius: number): void {
    this.forEachCellInRadius(cx, cy, radius, (idx) => {
      this.staticField[idx] *= 0.15;
    });
  }

  public warmUp(obstacles: ReadonlyArray<ObstacleShadowSource>, iterations = 24): void {
    for (let i = 0; i < iterations; i++) {
      this.updateEnvironment(0.25, obstacles);
    }
  }

  public updateEnvironment(dt: number, obstacles: ReadonlyArray<ObstacleShadowSource>): void {
    this.elapsedTime += dt;
    const baseWx = this.stage.baseWind.x;
    const baseWy = this.stage.baseWind.y;
    const windSpeed = Math.hypot(baseWx, baseWy);
    const windDirX = windSpeed > 1e-4 ? baseWx / windSpeed : 1;
    const windDirY = windSpeed > 1e-4 ? baseWy / windSpeed : 0;
    const gust = 1.0 + 0.14 * Math.sin(this.elapsedTime * 1.7);

    for (let r = 0; r < this.rows; r++) {
      const wy = this.cellCenterY(r);
      for (let c = 0; c < this.cols; c++) {
        const wx = this.cellCenterX(c);
        const idx = r * this.cols + c;

        let localWx = this.baseWindX[idx] * gust;
        let localWy = this.baseWindY[idx] * gust;

        if (windSpeed > 0.05) {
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
                const karman =
                  Math.sin(this.elapsedTime * 5.5 - downstream * 0.9) * 0.18 * windSpeed * (cross / wakeHalfWidth);
                localWx = localWx * shieldFactor - windDirY * karman * shelter;
                localWy = localWy * shieldFactor + windDirX * karman * shelter;
              }
            }
          }
        }

        this.windX[idx] = localWx;
        this.windY[idx] = localWy;

        // 静電気の自然減衰
        if (this.staticField[idx] > 0) {
          this.staticField[idx] = Math.max(0, this.staticField[idx] - 0.04 * dt);
        }

        if (!this.flags.condensationEnabled) continue;

        const localWindMag = Math.hypot(localWx, localWy);
        const dewPotential = this.humidity[idx] * 0.85 - this.temperature[idx] * 0.62 - localWindMag * 0.22;
        let film = this.condensation[idx];
        if (dewPotential > 0.16) {
          film = Math.min(1.0, film + dewPotential * 0.42 * dt);
        } else {
          film = Math.max(0.0, film - (0.06 + localWindMag * 0.05 + this.temperature[idx] * 0.04) * dt);
        }
        this.condensation[idx] = film;
      }
    }
  }

  /**
   * 定規底面の空間パケット力・マグナス揚力・粉体潤滑・静電気帯電・熱反りを統合積分する
   */
  public integrateRulerForces(
    spec: RulerSpec,
    pos: Vec3,
    yaw: number,
    pitch: number,
    roll: number,
    linVel: Vec3,
    angVelZ: number,
    dynamicThermalWarp: number,
    dt: number
  ): RulerPacketIntegrationResult {
    const halfThickness = spec.thickness * 0.5;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const tiltSlope = Math.hypot(Math.sin(pitch), Math.sin(roll));
    const halfLen = spec.length * 0.5;

    const maxRadius = Math.hypot(spec.length * 0.65, spec.width * 0.65) + 1.0;
    const minCol = Math.max(0, Math.floor((pos.x - maxRadius + this.halfW) / this.cellSize));
    const maxCol = Math.min(this.cols - 1, Math.ceil((pos.x + maxRadius + this.halfW) / this.cellSize));
    const minRow = Math.max(0, Math.floor((pos.y - maxRadius + this.halfH) / this.cellSize));
    const maxRow = Math.min(this.rows - 1, Math.ceil((pos.y + maxRadius + this.halfH) / this.cellSize));

    // 【V3.2 机の縁】机からはみ出した部分のセル数を数える。はみ出した分の荷重は机に残った部分へ
    // 集中するので、机上セルの摩擦をその分だけ割り増しして全体の摩擦力 μN を保つ（縁でツルッと抜けない）。
    let offDeskCells = 0;
    const rawMinCol = Math.floor((pos.x - maxRadius + this.halfW) / this.cellSize);
    const rawMaxCol = Math.ceil((pos.x + maxRadius + this.halfW) / this.cellSize);
    const rawMinRow = Math.floor((pos.y - maxRadius + this.halfH) / this.cellSize);
    const rawMaxRow = Math.ceil((pos.y + maxRadius + this.halfH) / this.cellSize);
    if (rawMinCol < 0 || rawMaxCol > this.cols - 1 || rawMinRow < 0 || rawMaxRow > this.rows - 1) {
      for (let r = rawMinRow; r <= rawMaxRow; r++) {
        const rowOut = r < 0 || r >= this.rows;
        const dyo = this.cellCenterY(r) - pos.y;
        for (let c = rawMinCol; c <= rawMaxCol; c++) {
          if (!rowOut && c >= 0 && c < this.cols) continue;
          const dxo = this.cellCenterX(c) - pos.x;
          if (isPointInConvexPolygon(dxo * cosYaw + dyo * sinYaw, -dxo * sinYaw + dyo * cosYaw, spec.localPolygon)) offDeskCells++;
        }
      }
    }

    let sumFx = 0;
    let sumFy = 0;
    let sumFz = 0;
    let sumTx = 0;
    let sumTy = 0;
    let sumTz = 0;
    let totalCovered = 0;
    let groundContact = 0;
    let airCount = 0;
    let negCount = 0;
    let wetCount = 0;
    let thermalCount = 0;
    let powderCount = 0;
    let staticGain = 0;

    const cellArea = this.cellSize * this.cellSize;
    const shapeFactor = spec.shapeKind === 'triangle' ? 0.5 : spec.shapeKind === 'semicircle' ? 0.78 : 1.0;
    const packetWeight = cellArea / Math.max(10.0, spec.length * spec.width * shapeFactor);
    const normalForceBase = spec.mass * 98.0;
    const effectiveWarp = Math.min(0.95, spec.warpedSpinBonus + dynamicThermalWarp);
    // 机上に残ったセルの割合 → 荷重集中の割り増し（重心が縁を越えたら素直に倒れるよう上限つき）
    const onDeskFrac = offDeskCells > 0 ? Math.max(0.05, 1 - offDeskCells * packetWeight) : 1;
    const overhangLoadBoost = offDeskCells > 0 ? Math.min(1.9, 1 / Math.max(0.5, onDeskFrac)) : 1;

    for (let r = minRow; r <= maxRow; r++) {
      const wy = this.cellCenterY(r);
      const dy = wy - pos.y;
      for (let c = minCol; c <= maxCol; c++) {
        const wx = this.cellCenterX(c);
        const dx = wx - pos.x;
        const lx = dx * cosYaw + dy * sinYaw;
        const ly = -dx * sinYaw + dy * cosYaw;
        if (!isPointInConvexPolygon(lx, ly, spec.localPolygon)) continue;

        totalCovered++;
        const idx = r * this.cols + c;
        const bottomZ = pos.z - halfThickness - lx * Math.sin(pitch) + ly * Math.sin(roll);

        const vx = linVel.x - angVelZ * dy;
        const vy = linVel.y + angVelZ * dx;
        const speed = Math.hypot(vx, vy);

        const pWindX = this.windX[idx];
        const pWindY = this.windY[idx];
        const pTemp = this.temperature[idx];

        let cellFx = pWindX * 2.8 * packetWeight;
        let cellFy = pWindY * 2.8 * packetWeight;
        let cellFz = 0;

        // ⑥ マグナス効果カーブ（空気渦スピン偏向）：高回転滑走時に進行方向と直交する揚力でカーブする
        const relAirVx = linVel.x - pWindX * 8.0;
        const relAirVy = linVel.y - pWindY * 8.0;
        if (Math.abs(angVelZ) > 1.2 && Math.hypot(relAirVx, relAirVy) > 8.0) {
          const magnusCoeff = 0.036 * spec.mass * packetWeight;
          cellFx += -relAirVy * angVelZ * magnusCoeff;
          cellFy += relAirVx * angVelZ * magnusCoeff;
        }

        // ④ 陽だまりサーマル
        const thermalStrength = this.flags.thermalEnabled ? Math.max(0, (pTemp - 0.58) / 0.42) : 0;
        if (thermalStrength > 0.05 && bottomZ < 2.2) {
          thermalCount++;
          cellFz += thermalStrength * 16.5 * packetWeight;
        }

        if (bottomZ < 0.42 && bottomZ > -0.8 && this.surfaceCoupling > 0.02) {
          groundContact++;
          const pGloss = this.gloss[idx];
          const pRough = this.roughness[idx];
          const pTack = this.tack[idx];
          const pFilm = this.condensation[idx];
          const isBoost = this.boostMask[idx] === 1;
          const isPowder = this.powderMask[idx] > 0;

          cellFx += this.stage.globalTilt.x * normalForceBase * packetWeight;
          cellFy += this.stage.globalTilt.y * normalForceBase * packetWeight;

          // ⑤ 摩擦静電気チャージ蓄積（乾燥 × 高速滑走 × プラスチック感受性）
          const dryness = Math.max(0, 1 - this.humidity[idx] - pFilm);
          if (speed > 14.0 && spec.staticSensitivity > 0.1 && dryness > 0.25) {
            const chargeDelta = speed * 0.0045 * dryness * spec.staticSensitivity * dt * packetWeight;
            staticGain += chargeDelta;
            this.staticField[idx] = Math.min(1.0, this.staticField[idx] + speed * 0.008 * dt);
          }

          const microTurb =
            (hashNoise2D(c * 0.81 + this.elapsedTime * 3.1, r * 0.81 - this.elapsedTime * 2.7) - 0.5) * 3.2;
          const vCrit =
            11.5 - pGloss * 3.8 + pRough * 12.5 - thermalStrength * 2.8 - spec.airGlideBonus - (isBoost ? 7 : 0) + microTurb;

          let mu = 0.2 + pRough * 0.28 + pTack * 0.35 + spec.baseGripBonus;

          if (pFilm > 0.16) {
            wetCount++;
            if (speed > 42.0) {
              this.condensation[idx] = Math.max(0, pFilm - 2.6 * dt);
              mu = 0.14 + pFilm * 0.16 + spec.baseGripBonus;
            } else {
              mu = 0.58 + pFilm * 0.36 + spec.baseGripBonus;
              cellFz -= 22.0 * pFilm * packetWeight;
            }
          } else if (isPowder) {
            // ⑦ チョークの粉・きな粉スリップ層：ザラザラと横滑りドリフトし回転が止まらない
            powderCount++;
            mu = 0.055;
          } else if (!spec.isCombTeeth && speed > vCrit && pRough < 0.46 && tiltSlope < 0.42) {
            // ① 正圧エアクッション（薄い櫛 isCombTeeth は隙間から空気が抜けるためエアクッション0%！）
            airCount++;
            mu = Math.max(isBoost ? 0.008 : 0.011, 0.015 + (1 - pGloss) * 0.018 + spec.baseGripBonus * 0.75);
            cellFz += (5.2 * pGloss + Math.min(6.5, speed * 0.045)) * packetWeight;
            cellFx += pWindX * 4.2 * packetWeight;
            cellFy += pWindY * 4.2 * packetWeight;
          } else if (
            this.flags.snapDownEnabled &&
            speed > 2.0 &&
            (pRough >= 0.46 || (speed <= vCrit && speed > vCrit * 0.35))
          ) {
            negCount++;
            mu = 0.45 + pRough * 0.22 + spec.baseGripBonus;
            cellFz -= (18.0 + pRough * 12.0) * packetWeight;
          }

          if (speed > 0.08) {
            const smoothStop = Math.min(1.0, speed / 3.2);
            // ⑧ 熱膨張反り・元からの反り・粉上では外周の回転抵抗が激減してコマのように回り続ける
            const outerSpinRelief =
              (effectiveWarp > 0 || isPowder) && Math.abs(lx) > halfLen * 0.32
                ? isPowder
                  ? 0.18
                  : Math.max(0.15, 1 - effectiveWarp * 0.82)
                : 1.0;
            const dragMag = mu * normalForceBase * packetWeight * smoothStop * outerSpinRelief * this.surfaceCoupling * overhangLoadBoost;
            const gdx = this.grooveDirX[idx];
            const gdy = this.grooveDirY[idx];
            if (gdx !== 0 || gdy !== 0) {
              // 【V3.0】散逸係数γの異方性：溝方向は散逸小（レール誘導）、直交方向は散逸大（引っかかり）
              const ux = vx / speed;
              const uy = vy / speed;
              const along = ux * gdx + uy * gdy;
              const perpX = ux - along * gdx;
              const perpY = uy - along * gdy;
              cellFx -= (along * gdx * 0.55 + perpX * 1.6) * dragMag;
              cellFy -= (along * gdy * 0.55 + perpY * 1.6) * dragMag;
            } else {
              cellFx -= (vx / speed) * dragMag;
              cellFy -= (vy / speed) * dragMag;
            }
          }
        }

        sumFx += cellFx;
        sumFy += cellFy;
        sumFz += cellFz;
        sumTz += dx * cellFy - dy * cellFx;
        sumTx += dy * cellFz;
        sumTy += -dx * cellFz;
      }
    }

    const denom = Math.max(1, groundContact);
    return {
      force: { x: sumFx, y: sumFy, z: sumFz },
      torque: { x: sumTx, y: sumTy, z: sumTz },
      contactCount: groundContact,
      airRatio: groundContact > 0 ? airCount / denom : 0,
      negativeSnapRatio: groundContact > 0 ? negCount / denom : 0,
      wetRatio: groundContact > 0 ? wetCount / denom : 0,
      thermalLiftRatio: totalCovered > 0 ? thermalCount / totalCovered : 0,
      powderRatio: groundContact > 0 ? powderCount / denom : 0,
      staticGain
    };
  }

  public sampleAt(wx: number, wy: number): PacketSample {
    const c = Math.floor((wx + this.halfW) / this.cellSize);
    const r = Math.floor((wy + this.halfH) / this.cellSize);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) {
      return {
        inside: false,
        gloss: 0,
        roughness: 0,
        condensation: 0,
        temperature: 0.4,
        windX: 0,
        windY: 0,
        boost: false,
        chem: false,
        powder: 0,
        staticField: 0
      };
    }
    const idx = r * this.cols + c;
    return {
      inside: true,
      gloss: this.gloss[idx],
      roughness: this.roughness[idx],
      condensation: this.condensation[idx],
      temperature: this.temperature[idx],
      windX: this.windX[idx],
      windY: this.windY[idx],
      boost: this.boostMask[idx] === 1,
      chem: this.chemMask[idx] === 1,
      powder: this.powderMask[idx] as 0 | 1 | 2,
      staticField: this.staticField[idx]
    };
  }
}
