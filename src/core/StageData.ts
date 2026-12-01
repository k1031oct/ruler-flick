import type { ObstacleKind, RulerSpecId, Vec2 } from './RulerModels';

/**
 * 机の表面材質テーマ
 */
export type DeskTheme = 'wood_standard' | 'stainless_steel' | 'window_breeze' | 'sunbeam_wood' | 'sunset_arena';

/**
 * 机上の傷・溝ライン定義
 */
export interface ScratchLineDef {
  readonly start: Vec2;
  readonly end: Vec2;
  readonly width: number;
  readonly roughness: number;
}

/**
 * 陽だまり（直射日光サーマルスポット）定義
 */
export interface SunbeamSpotDef {
  readonly center: Vec2;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly angleRad: number;
  readonly intensity: number;
}

/**
 * 冷たい結露発生源（水筒周囲および風裏）定義
 */
export interface ColdHumiditySourceDef {
  readonly center: Vec2;
  readonly radius: number;
  readonly chillIntensity: number;
  readonly humidityBoost: number;
}

/**
 * ステージ内の障害物配置データ
 */
export interface StageObstaclePlacement {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly position: Vec2;
  readonly yawRad: number;
}

/**
 * ステージ構成データ
 */
export interface StageConfig {
  readonly stageNumber: number;
  readonly theme: DeskTheme;
  /** 机の横幅 (cm, 例: 84.0) */
  readonly deskWidth: number;
  /** 机の奥行 (cm, 例: 54.0) */
  readonly deskHeight: number;
  /** 机全体の基本平滑度 (0..1) */
  readonly baseGloss: number;
  /** 机全体の基本微細凹凸 (0..1) */
  readonly baseRoughness: number;
  /** 外周付近の木目摩耗・粗さ増加量 */
  readonly edgeWearRoughness: number;
  /** 微小傾斜ベクトル (cm/s^2 相当のドリフト係数) */
  readonly globalTilt: Vec2;
  /** 窓からの基本気流ベクトル */
  readonly baseWind: Vec2;
  /** 基本湿度 (0..1) */
  readonly ambientHumidity: number;
  /** 基本表面温度 (0..1) */
  readonly ambientTemperature: number;
  /** プレイヤー初期定規スペックと配置 */
  readonly playerStart: {
    readonly specId: RulerSpecId;
    readonly position: Vec2;
    readonly yawRad: number;
  };
  /** CPU初期定規スペックと配置 */
  readonly cpuStart: {
    readonly specId: RulerSpecId;
    readonly position: Vec2;
    readonly yawRad: number;
    readonly aiSkill: number;
  };
  /** 深い傷・溝リスト */
  readonly scratches: ReadonlyArray<ScratchLineDef>;
  /** 陽だまりサーマルスポットリスト */
  readonly sunbeams: ReadonlyArray<SunbeamSpotDef>;
  /** 結露発生源リスト */
  readonly coldSources: ReadonlyArray<ColdHumiditySourceDef>;
  /** 立体障害物リスト */
  readonly obstacles: ReadonlyArray<StageObstaclePlacement>;
}

/**
 * 全5ステージの環境・配置構成マスターデータ
 */
export const STAGE_CONFIGS: ReadonlyArray<StageConfig> = [
  // Stage 1: 標準の木目学習机（基本のツヤ滑走と木目溝の急停止）
  {
    stageNumber: 1,
    theme: 'wood_standard',
    deskWidth: 82.0,
    deskHeight: 52.0,
    baseGloss: 0.78,
    baseRoughness: 0.14,
    edgeWearRoughness: 0.34,
    globalTilt: { x: 0.0, y: 0.0 },
    baseWind: { x: 0.0, y: 0.0 },
    ambientHumidity: 0.35,
    ambientTemperature: 0.45,
    playerStart: {
      specId: 'plastic_15cm',
      position: { x: 0, y: -17.5 },
      yawRad: 0.04
    },
    cpuStart: {
      specId: 'plastic_15cm',
      position: { x: 0, y: 17.5 },
      yawRad: -0.05,
      aiSkill: 0.55
    },
    scratches: [
      { start: { x: -28, y: -6 }, end: { x: -10, y: -4 }, width: 1.1, roughness: 0.82 },
      { start: { x: 12, y: 6 }, end: { x: 30, y: 4 }, width: 1.1, roughness: 0.82 }
    ],
    sunbeams: [],
    coldSources: [],
    obstacles: []
  },

  // Stage 2: ステンレス・オフィスデスク（超高速エアクッション＋対角線の深い傷トラップ）
  {
    stageNumber: 2,
    theme: 'stainless_steel',
    deskWidth: 84.0,
    deskHeight: 52.0,
    baseGloss: 0.95,
    baseRoughness: 0.05,
    edgeWearRoughness: 0.12,
    globalTilt: { x: 0.04, y: -0.02 },
    baseWind: { x: 0.12, y: 0.0 },
    ambientHumidity: 0.30,
    ambientTemperature: 0.40,
    playerStart: {
      specId: 'plastic_15cm',
      position: { x: -8, y: -18.0 },
      yawRad: -0.08
    },
    cpuStart: {
      specId: 'thin_pet_15cm',
      position: { x: 8, y: 18.0 },
      yawRad: 0.08,
      aiSkill: 0.68
    },
    scratches: [
      { start: { x: -24, y: 11 }, end: { x: 6, y: -2 }, width: 1.4, roughness: 0.95 },
      { start: { x: -4, y: 3 }, end: { x: 25, y: -11 }, width: 1.4, roughness: 0.95 },
      { start: { x: -34, y: -14 }, end: { x: -18, y: -16 }, width: 1.0, roughness: 0.88 }
    ],
    sunbeams: [],
    coldSources: [],
    obstacles: []
  },

  // Stage 3: 窓際の風と水筒の影（強い横風気流＋水筒の風裏に広がる結露吸着ゾーン）
  {
    stageNumber: 3,
    theme: 'window_breeze',
    deskWidth: 84.0,
    deskHeight: 54.0,
    baseGloss: 0.82,
    baseRoughness: 0.12,
    edgeWearRoughness: 0.25,
    globalTilt: { x: 0.05, y: 0.0 },
    baseWind: { x: 1.35, y: -0.12 },
    ambientHumidity: 0.72,
    ambientTemperature: 0.36,
    playerStart: {
      specId: 'plastic_15cm',
      position: { x: -6, y: -18.5 },
      yawRad: 0.0
    },
    cpuStart: {
      specId: 'set_square_30_60',
      position: { x: 6, y: 18.0 },
      yawRad: Math.PI,
      aiSkill: 0.76
    },
    scratches: [
      { start: { x: -30, y: 8 }, end: { x: -16, y: 12 }, width: 1.1, roughness: 0.78 }
    ],
    sunbeams: [],
    coldSources: [
      {
        center: { x: -12.0, y: 0.0 },
        radius: 15.0,
        chillIntensity: 0.85,
        humidityBoost: 0.95
      }
    ],
    obstacles: [
      {
        id: 'obs_bottle_1',
        kind: 'water_bottle',
        position: { x: -15.5, y: 0.5 },
        yawRad: 0
      }
    ]
  },

  // Stage 4: 陽だまりと消しゴム障害物（直射日光スポットの上昇気流サーマル＋弾性消しゴム）
  {
    stageNumber: 4,
    theme: 'sunbeam_wood',
    deskWidth: 86.0,
    deskHeight: 54.0,
    baseGloss: 0.80,
    baseRoughness: 0.15,
    edgeWearRoughness: 0.28,
    globalTilt: { x: 0.0, y: 0.03 },
    baseWind: { x: 0.28, y: 0.10 },
    ambientHumidity: 0.28,
    ambientTemperature: 0.52,
    playerStart: {
      specId: 'plastic_15cm',
      position: { x: -10, y: -19.0 },
      yawRad: -0.06
    },
    cpuStart: {
      specId: 'protractor_180',
      position: { x: 10, y: 18.5 },
      yawRad: 0.0,
      aiSkill: 0.84
    },
    scratches: [
      { start: { x: -26, y: -8 }, end: { x: -12, y: -2 }, width: 1.2, roughness: 0.84 },
      { start: { x: 14, y: 8 }, end: { x: 28, y: 3 }, width: 1.2, roughness: 0.84 }
    ],
    sunbeams: [
      {
        center: { x: 0.0, y: 0.0 },
        radiusX: 16.5,
        radiusY: 9.5,
        angleRad: -0.32,
        intensity: 0.95
      },
      {
        center: { x: 22.0, y: -9.0 },
        radiusX: 9.0,
        radiusY: 6.0,
        angleRad: -0.32,
        intensity: 0.72
      }
    ],
    coldSources: [],
    obstacles: [
      {
        id: 'obs_eraser_left',
        kind: 'eraser',
        position: { x: -15.5, y: 2.5 },
        yawRad: 0.28
      },
      {
        id: 'obs_eraser_right',
        kind: 'eraser',
        position: { x: 15.5, y: -2.5 },
        yawRad: -0.24
      }
    ]
  },

  // Stage 5: 放課後の総力戦デスク（傷・横風・水筒裏の結露・西日サーマル・重戦車アルミ定規ボス）
  {
    stageNumber: 5,
    theme: 'sunset_arena',
    deskWidth: 88.0,
    deskHeight: 56.0,
    baseGloss: 0.86,
    baseRoughness: 0.13,
    edgeWearRoughness: 0.30,
    globalTilt: { x: 0.06, y: -0.03 },
    baseWind: { x: 1.15, y: 0.18 },
    ambientHumidity: 0.64,
    ambientTemperature: 0.48,
    playerStart: {
      specId: 'plastic_15cm',
      position: { x: 0, y: -20.0 },
      yawRad: 0.0
    },
    cpuStart: {
      specId: 'heavy_aluminum',
      position: { x: 2, y: 19.5 },
      yawRad: 0.0,
      aiSkill: 0.92
    },
    scratches: [
      { start: { x: -30, y: -10 }, end: { x: -8, y: -12 }, width: 1.3, roughness: 0.90 },
      { start: { x: 10, y: 11 }, end: { x: 32, y: 8 }, width: 1.3, roughness: 0.90 }
    ],
    sunbeams: [
      {
        center: { x: 12.0, y: -2.0 },
        radiusX: 15.0,
        radiusY: 9.0,
        angleRad: -0.38,
        intensity: 0.92
      }
    ],
    coldSources: [
      {
        center: { x: -17.0, y: 3.5 },
        radius: 13.5,
        chillIntensity: 0.88,
        humidityBoost: 0.92
      }
    ],
    obstacles: [
      {
        id: 'obs_bottle_boss',
        kind: 'water_bottle',
        position: { x: -21.0, y: 3.5 },
        yawRad: 0
      },
      {
        id: 'obs_eraser_boss',
        kind: 'eraser',
        position: { x: 22.5, y: 5.5 },
        yawRad: -0.35
      }
    ]
  }
];
