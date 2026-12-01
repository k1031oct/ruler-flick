import { PRNG } from '../core/PRNG';
import type { ObstacleKind, Vec2 } from './StationeryCatalog';

/**
 * 5つの環境フィールド
 * wood: 木目の学習机 / steel: ステンレス製オフィスデスク / window: 窓際の強風＆水筒の影
 * sunbeam: 放課後の陽だまりデスク / lab: 理科室の実験台・斜め製図板
 */
export type DeskTheme = 'wood' | 'steel' | 'window' | 'sunbeam' | 'lab';
export const ENV_THEMES: ReadonlyArray<DeskTheme> = ['wood', 'steel', 'window', 'sunbeam', 'lab'];

export interface ScratchLineDef {
  readonly start: Vec2;
  readonly end: Vec2;
  readonly width: number;
  readonly roughness: number;
}

export interface SunbeamSpotDef {
  readonly center: Vec2;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly angleRad: number;
  readonly intensity: number;
}

export interface ColdHumiditySourceDef {
  readonly center: Vec2;
  readonly radius: number;
  readonly chillIntensity: number;
  readonly humidityBoost: number;
}

/** 理科室の薬品スポット（粘着性の高摩擦エリア） */
export interface ChemSpotDef {
  readonly center: Vec2;
  readonly radius: number;
}

export interface StagePlacement {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly position: Vec2;
  readonly yawRad: number;
}

export interface StageConfig {
  readonly stageNumber: number;
  readonly envIndex: number;
  readonly theme: DeskTheme;
  readonly npcId: string;
  readonly aiSkill: number;
  readonly deskWidth: number;
  readonly deskHeight: number;
  readonly baseGloss: number;
  readonly baseRoughness: number;
  readonly edgeWearRoughness: number;
  readonly globalTilt: Vec2;
  readonly baseWind: Vec2;
  readonly ambientHumidity: number;
  readonly ambientTemperature: number;
  readonly playerStart: { readonly position: Vec2; readonly yawRad: number };
  readonly cpuStart: { readonly position: Vec2; readonly yawRad: number };
  readonly scratches: ReadonlyArray<ScratchLineDef>;
  readonly sunbeams: ReadonlyArray<SunbeamSpotDef>;
  readonly coldSources: ReadonlyArray<ColdHumiditySourceDef>;
  readonly chemSpots: ReadonlyArray<ChemSpotDef>;
  readonly obstacles: ReadonlyArray<StagePlacement>;
}

/** ステージ番号 → 対戦 NPC（レベル 1〜8 へ段階的に上昇） */
const NPC_BY_STAGE: ReadonlyArray<string> = [
  'npc_rookie', 'npc_rookie', 'npc_class_rep', 'npc_class_rep', 'npc_triangle_ace',
  'npc_class_rep', 'npc_triangle_ace', 'npc_speed_queen', 'npc_speed_queen', 'npc_curve_artist',
  'npc_triangle_ace', 'npc_speed_queen', 'npc_curve_artist', 'npc_curve_artist', 'npc_spin_senpai',
  'npc_curve_artist', 'npc_spin_senpai', 'npc_spin_senpai', 'npc_science_doc', 'npc_science_doc',
  'npc_spin_senpai', 'npc_science_doc', 'npc_science_doc', 'npc_iron_king', 'npc_iron_king'
];

const r1 = (v: number): number => Math.round(v * 10) / 10;

/**
 * ステージ番号からシード固定で環境構成を生成する（毎回同一の机が生成される）
 */
function buildStage(n: number): StageConfig {
  const env = Math.floor((n - 1) / 5);
  const k = (n - 1) % 5;
  const rng = new PRNG(0x5eed0000 + n * 7919);

  const deskWidth = r1(82 + env * 1.6 + k * 0.4);
  const deskHeight = r1(52 + Math.min(6, env * 1.2 + k * 0.3));
  const hw = deskWidth / 2;
  const hh = deskHeight / 2;

  let baseGloss = 0.8;
  let baseRoughness = 0.13;
  let edgeWear = 0.3;
  let tilt: Vec2 = { x: 0, y: 0 };
  let wind: Vec2 = { x: 0, y: 0 };
  let humidity = 0.35;
  let temperature = 0.45;

  const scratches: ScratchLineDef[] = [];
  const sunbeams: SunbeamSpotDef[] = [];
  const coldSources: ColdHumiditySourceDef[] = [];
  const chemSpots: ChemSpotDef[] = [];
  const obstacles: StagePlacement[] = [];

  const addScratches = (count: number, rough: number): void => {
    for (let i = 0; i < count; i++) {
      const cx = rng.range(-hw + 12, hw - 12);
      const cy = rng.range(-hh * 0.42, hh * 0.42);
      const ang = rng.range(-0.55, 0.55);
      const len = rng.range(11, 20);
      const dx = (Math.cos(ang) * len) / 2;
      const dy = (Math.sin(ang) * len) / 2;
      scratches.push({
        start: { x: r1(cx - dx), y: r1(cy - dy) },
        end: { x: r1(cx + dx), y: r1(cy + dy) },
        width: r1(rng.range(1.0, 1.4)),
        roughness: rough
      });
    }
  };

  const addSunbeam = (intensity: number): void => {
    sunbeams.push({
      center: { x: r1(rng.range(-hw * 0.4, hw * 0.4)), y: r1(rng.range(-5, 5)) },
      radiusX: r1(rng.range(12, 16.5)),
      radiusY: r1(rng.range(7.5, 10)),
      angleRad: -0.32,
      intensity
    });
  };

  // 風上側に冷たい水筒を置き、その風下に結露発生源を設ける
  const addBottle = (): void => {
    const windSign = wind.x >= 0 ? 1 : -1;
    const bx = r1(-windSign * rng.range(12, 18));
    const by = r1(rng.range(-3, 3));
    obstacles.push({ id: `fix_bottle_${obstacles.length}`, kind: 'water_bottle', position: { x: bx, y: by }, yawRad: 0 });
    coldSources.push({ center: { x: r1(bx + windSign * 4.5), y: by }, radius: 14.5, chillIntensity: 0.88, humidityBoost: 0.95 });
  };

  switch (env) {
    case 0: {
      baseGloss = 0.78 + k * 0.025;
      baseRoughness = 0.14;
      edgeWear = 0.34;
      addScratches(1 + Math.floor(k / 2), 0.82);
      break;
    }
    case 1: {
      baseGloss = 0.95;
      baseRoughness = 0.04;
      edgeWear = 0.1;
      tilt = { x: r1(rng.range(-0.03, 0.03) * 10) / 10, y: 0 };
      addScratches(2 + Math.floor(k / 2), 0.95);
      break;
    }
    case 2: {
      const sign = rng.next() < 0.5 ? -1 : 1;
      wind = { x: r1(sign * (0.85 + k * 0.28)), y: r1(rng.range(-0.15, 0.15)) };
      humidity = 0.72;
      temperature = 0.36;
      addBottle();
      if (k >= 2) addScratches(1, 0.84);
      break;
    }
    case 3: {
      wind = { x: r1(rng.range(-0.3, 0.3)), y: r1(rng.range(-0.1, 0.1)) };
      humidity = 0.3;
      temperature = 0.52;
      addSunbeam(0.92);
      if (k >= 2) addSunbeam(0.8);
      addScratches(1 + (k >= 3 ? 1 : 0), 0.84);
      break;
    }
    default: {
      baseGloss = 0.88;
      baseRoughness = 0.1;
      edgeWear = 0.24;
      const ts = rng.next() < 0.5 ? -1 : 1;
      tilt = { x: Math.round(ts * (0.05 + k * 0.015) * 1000) / 1000, y: Math.round(rng.range(-0.03, 0.03) * 1000) / 1000 };
      humidity = 0.4;
      const chemCount = 2 + Math.floor(k / 2);
      for (let i = 0; i < chemCount; i++) {
        chemSpots.push({ center: { x: r1(rng.range(-hw + 10, hw - 10)), y: r1(rng.range(-9, 9)) }, radius: r1(rng.range(3, 4.5)) });
      }
      if (k >= 1) {
        const sign = rng.next() < 0.5 ? -1 : 1;
        wind = { x: r1(sign * (0.6 + k * 0.25)), y: 0 };
        humidity = 0.62;
        temperature = 0.4;
        addBottle();
      }
      if (k >= 2) addSunbeam(0.88);
      if (k >= 3) addScratches(2, 0.9);
      break;
    }
  }

  return {
    stageNumber: n,
    envIndex: env,
    theme: ENV_THEMES[env],
    npcId: NPC_BY_STAGE[n - 1],
    aiSkill: Math.min(0.96, 0.42 + (n - 1) * 0.022),
    deskWidth,
    deskHeight,
    baseGloss,
    baseRoughness,
    edgeWearRoughness: edgeWear,
    globalTilt: tilt,
    baseWind: wind,
    ambientHumidity: humidity,
    ambientTemperature: temperature,
    playerStart: { position: { x: r1(rng.range(-6, 6)), y: r1(-hh + 8.5) }, yawRad: Math.round(rng.range(-0.08, 0.08) * 1000) / 1000 },
    cpuStart: { position: { x: r1(rng.range(-6, 6)), y: r1(hh - 8.5) }, yawRad: Math.round(rng.range(-0.08, 0.08) * 1000) / 1000 },
    scratches,
    sunbeams,
    coldSources,
    chemSpots,
    obstacles
  };
}

export const TOTAL_STAGES = 25;
export const STAGE_CONFIGS: ReadonlyArray<StageConfig> = Array.from({ length: TOTAL_STAGES }, (_v, i) => buildStage(i + 1));

/** ホーム画面の試し弾き用デスク（陽だまりと木目溝を1つずつ配置） */
export const HOME_STAGE: StageConfig = {
  stageNumber: 0,
  envIndex: 0,
  theme: 'wood',
  npcId: 'npc_rookie',
  aiSkill: 0.4,
  deskWidth: 74,
  deskHeight: 46,
  baseGloss: 0.84,
  baseRoughness: 0.12,
  edgeWearRoughness: 0.3,
  globalTilt: { x: 0, y: 0 },
  baseWind: { x: 0, y: 0 },
  ambientHumidity: 0.35,
  ambientTemperature: 0.45,
  playerStart: { position: { x: -6, y: -9 }, yawRad: 0.1 },
  cpuStart: { position: { x: 100, y: 100 }, yawRad: 0 },
  scratches: [{ start: { x: -26, y: 4 }, end: { x: -12, y: 9 }, width: 1.2, roughness: 0.88 }],
  sunbeams: [{ center: { x: 18, y: 5 }, radiusX: 12, radiusY: 8, angleRad: -0.3, intensity: 0.9 }],
  coldSources: [],
  chemSpots: [],
  obstacles: []
};
