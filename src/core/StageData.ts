import type { ObstacleKind, RulerSpecId, Vec2 } from './RulerModels';

/**
 * 机の表面材質テーマ
 */
export type DeskTheme =
  | 'wood_standard'
  | 'stainless_steel'
  | 'window_breeze'
  | 'sunbeam_wood'
  | 'sunset_arena';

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

export interface StageObstaclePlacement {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly position: Vec2;
  readonly yawRad: number;
}

/**
 * ステージ構成データ（v2.0 全15ステージ・難易度★・ポイント報酬/喪失設定付き）
 */
export interface StageConfig {
  readonly stageNumber: number;
  readonly title: string;
  readonly subtitle: string;
  readonly difficultyStars: 1 | 2 | 3 | 4 | 5;
  readonly rewardPoints: number;
  readonly penaltyPoints: number;
  readonly theme: DeskTheme;
  readonly deskWidth: number;
  readonly deskHeight: number;
  readonly baseGloss: number;
  readonly baseRoughness: number;
  readonly edgeWearRoughness: number;
  readonly globalTilt: Vec2;
  readonly baseWind: Vec2;
  readonly ambientHumidity: number;
  readonly ambientTemperature: number;
  readonly playerStart: {
    readonly position: Vec2;
    readonly yawRad: number;
  };
  readonly cpuStart: {
    readonly specId: RulerSpecId;
    readonly position: Vec2;
    readonly yawRad: number;
    readonly aiSkill: number;
  };
  readonly scratches: ReadonlyArray<ScratchLineDef>;
  readonly sunbeams: ReadonlyArray<SunbeamSpotDef>;
  readonly coldSources: ReadonlyArray<ColdHumiditySourceDef>;
  readonly obstacles: ReadonlyArray<StageObstaclePlacement>;
}

/**
 * 全15ステージの環境・難易度・報酬構成マスターデータ
 */
export const STAGE_CONFIGS: ReadonlyArray<StageConfig> = [
  // ================= WORLD 1: 基礎の教室 (Stage 1 - 3) =================
  {
    stageNumber: 1,
    title: '1時間目：基本の学習机',
    subtitle: 'ツヤ滑走と木目摩擦の基本を掴もう',
    difficultyStars: 1,
    rewardPoints: 100,
    penaltyPoints: 20,
    theme: 'wood_standard',
    deskWidth: 82.0,
    deskHeight: 52.0,
    baseGloss: 0.78,
    baseRoughness: 0.14,
    edgeWearRoughness: 0.34,
    globalTilt: { x: 0, y: 0 },
    baseWind: { x: 0, y: 0 },
    ambientHumidity: 0.35,
    ambientTemperature: 0.45,
    playerStart: { position: { x: 0, y: -17.5 }, yawRad: 0.03 },
    cpuStart: { specId: 'plastic_15cm', position: { x: 0, y: 17.5 }, yawRad: -0.04, aiSkill: 0.48 },
    scratches: [{ start: { x: -28, y: -5 }, end: { x: -12, y: -3 }, width: 1.0, roughness: 0.80 }],
    sunbeams: [],
    coldSources: [],
    obstacles: []
  },

  {
    stageNumber: 2,
    title: 'ワックス掛け直後の机',
    subtitle: '高ツヤ面でのエアクッション滑走バトル',
    difficultyStars: 1,
    rewardPoints: 120,
    penaltyPoints: 25,
    theme: 'wood_standard',
    deskWidth: 84.0,
    deskHeight: 52.0,
    baseGloss: 0.90,
    baseRoughness: 0.08,
    edgeWearRoughness: 0.28,
    globalTilt: { x: 0, y: 0 },
    baseWind: { x: 0, y: 0 },
    ambientHumidity: 0.30,
    ambientTemperature: 0.48,
    playerStart: { position: { x: -6, y: -18.0 }, yawRad: -0.05 },
    cpuStart: { specId: 'thin_pet_15cm', position: { x: 6, y: 18.0 }, yawRad: 0.05, aiSkill: 0.54 },
    scratches: [
      { start: { x: 14, y: 7 }, end: { x: 30, y: 4 }, width: 1.1, roughness: 0.82 }
    ],
    sunbeams: [],
    coldSources: [],
    obstacles: []
  },

  {
    stageNumber: 3,
    title: '彫刻刀の傷跡デスク',
    subtitle: '深い傷を跨ぐと負圧急ブレーキが発生！',
    difficultyStars: 2,
    rewardPoints: 150,
    penaltyPoints: 35,
    theme: 'wood_standard',
    deskWidth: 84.0,
    deskHeight: 54.0,
    baseGloss: 0.82,
    baseRoughness: 0.13,
    edgeWearRoughness: 0.32,
    globalTilt: { x: 0, y: 0 },
    baseWind: { x: 0, y: 0 },
    ambientHumidity: 0.35,
    ambientTemperature: 0.45,
    playerStart: { position: { x: 0, y: -18.5 }, yawRad: 0 },
    cpuStart: { specId: 'wooden_classic', position: { x: 0, y: 18.5 }, yawRad: 0, aiSkill: 0.60 },
    scratches: [
      { start: { x: -24, y: 2 }, end: { x: 8, y: -4 }, width: 1.4, roughness: 0.92 },
      { start: { x: -6, y: 9 }, end: { x: 26, y: 4 }, width: 1.4, roughness: 0.92 }
    ],
    sunbeams: [],
    coldSources: [],
    obstacles: []
  },

  // ================= WORLD 2: 材質と風 (Stage 4 - 6) =================
  {
    stageNumber: 4,
    title: '理科室のステンレス実験台',
    subtitle: '超高速滑走！飛び出し自滅に要注意',
    difficultyStars: 2,
    rewardPoints: 180,
    penaltyPoints: 45,
    theme: 'stainless_steel',
    deskWidth: 84.0,
    deskHeight: 52.0,
    baseGloss: 0.96,
    baseRoughness: 0.04,
    edgeWearRoughness: 0.10,
    globalTilt: { x: 0.02, y: 0 },
    baseWind: { x: 0, y: 0 },
    ambientHumidity: 0.28,
    ambientTemperature: 0.40,
    playerStart: { position: { x: -8, y: -18.0 }, yawRad: -0.06 },
    cpuStart: { specId: 'thin_pet_15cm', position: { x: 8, y: 18.0 }, yawRad: 0.06, aiSkill: 0.65 },
    scratches: [
      { start: { x: -28, y: -12 }, end: { x: -12, y: -14 }, width: 1.2, roughness: 0.94 },
      { start: { x: 12, y: 14 }, end: { x: 28, y: 12 }, width: 1.2, roughness: 0.94 }
    ],
    sunbeams: [],
    coldSources: [],
    obstacles: []
  },

  {
    stageNumber: 5,
    title: '窓際のそよ風と消しゴム壁',
    subtitle: '左からの横風と反発バンパーを読め',
    difficultyStars: 2,
    rewardPoints: 220,
    penaltyPoints: 55,
    theme: 'window_breeze',
    deskWidth: 84.0,
    deskHeight: 54.0,
    baseGloss: 0.82,
    baseRoughness: 0.12,
    edgeWearRoughness: 0.26,
    globalTilt: { x: 0, y: 0 },
    baseWind: { x: 0.95, y: 0.05 },
    ambientHumidity: 0.42,
    ambientTemperature: 0.46,
    playerStart: { position: { x: -5, y: -18.5 }, yawRad: 0 },
    cpuStart: { specId: 'set_square_30_60', position: { x: 5, y: 18.0 }, yawRad: Math.PI, aiSkill: 0.68 },
    scratches: [],
    sunbeams: [],
    coldSources: [],
    obstacles: [
      { id: 'obs_s5_e1', kind: 'eraser', position: { x: 0, y: 0 }, yawRad: 0.18 }
    ]
  },

  {
    stageNumber: 6,
    title: '冷えた水筒と結露トラップ',
    subtitle: '水筒の風下に生じる『水膜吸着ゾーン』を活用せよ',
    difficultyStars: 3,
    rewardPoints: 260,
    penaltyPoints: 70,
    theme: 'window_breeze',
    deskWidth: 86.0,
    deskHeight: 54.0,
    baseGloss: 0.83,
    baseRoughness: 0.12,
    edgeWearRoughness: 0.25,
    globalTilt: { x: 0.03, y: 0 },
    baseWind: { x: 1.35, y: -0.10 },
    ambientHumidity: 0.74,
    ambientTemperature: 0.35,
    playerStart: { position: { x: -6, y: -19.0 }, yawRad: 0 },
    cpuStart: { specId: 'protractor_180', position: { x: 6, y: 18.5 }, yawRad: 0, aiSkill: 0.72 },
    scratches: [{ start: { x: 16, y: -8 }, end: { x: 30, y: -3 }, width: 1.1, roughness: 0.82 }],
    sunbeams: [],
    coldSources: [{ center: { x: -11.5, y: 0 }, radius: 15.5, chillIntensity: 0.88, humidityBoost: 0.96 }],
    obstacles: [{ id: 'obs_s6_b1', kind: 'water_bottle', position: { x: -15.5, y: 0.5 }, yawRad: 0 }]
  },

  // ================= WORLD 3: 光と立体戦 (Stage 7 - 9) =================
  {
    stageNumber: 7,
    title: '陽だまりサーマルジャンプ',
    subtitle: '日光スポットの上昇気流で乗り上げアタック！',
    difficultyStars: 3,
    rewardPoints: 300,
    penaltyPoints: 85,
    theme: 'sunbeam_wood',
    deskWidth: 86.0,
    deskHeight: 54.0,
    baseGloss: 0.80,
    baseRoughness: 0.14,
    edgeWearRoughness: 0.28,
    globalTilt: { x: 0, y: 0 },
    baseWind: { x: 0.25, y: 0.08 },
    ambientHumidity: 0.28,
    ambientTemperature: 0.54,
    playerStart: { position: { x: -8, y: -19.0 }, yawRad: -0.05 },
    cpuStart: { specId: 'wooden_classic', position: { x: 8, y: 18.5 }, yawRad: 0.04, aiSkill: 0.75 },
    scratches: [{ start: { x: -28, y: 6 }, end: { x: -14, y: 10 }, width: 1.2, roughness: 0.84 }],
    sunbeams: [
      { center: { x: 0, y: 0 }, radiusX: 17.0, radiusY: 10.0, angleRad: -0.30, intensity: 0.96 }
    ],
    coldSources: [],
    obstacles: [
      { id: 'obs_s7_e1', kind: 'eraser', position: { x: -16.5, y: -2.0 }, yawRad: 0.3 },
      { id: 'obs_s7_e2', kind: 'eraser', position: { x: 16.5, y: 2.0 }, yawRad: -0.3 }
    ]
  },

  {
    stageNumber: 8,
    title: 'ツイン水筒・結露要塞',
    subtitle: '左右2つの結露エリアに居座る敵を弾き出せ',
    difficultyStars: 3,
    rewardPoints: 350,
    penaltyPoints: 100,
    theme: 'window_breeze',
    deskWidth: 88.0,
    deskHeight: 56.0,
    baseGloss: 0.84,
    baseRoughness: 0.12,
    edgeWearRoughness: 0.26,
    globalTilt: { x: 0, y: 0 },
    baseWind: { x: 1.25, y: 0.15 },
    ambientHumidity: 0.76,
    ambientTemperature: 0.34,
    playerStart: { position: { x: 0, y: -20.0 }, yawRad: 0 },
    cpuStart: { specId: 'set_square_30_60', position: { x: 14, y: 16.0 }, yawRad: Math.PI * 0.9, aiSkill: 0.78 },
    scratches: [],
    sunbeams: [],
    coldSources: [
      { center: { x: -16, y: -4 }, radius: 13.5, chillIntensity: 0.86, humidityBoost: 0.94 },
      { center: { x: 14, y: 8 }, radius: 13.5, chillIntensity: 0.86, humidityBoost: 0.94 }
    ],
    obstacles: [
      { id: 'obs_s8_b1', kind: 'water_bottle', position: { x: -20, y: -4.5 }, yawRad: 0 },
      { id: 'obs_s8_b2', kind: 'water_bottle', position: { x: 10, y: 7.5 }, yawRad: 0 }
    ]
  },

  {
    stageNumber: 9,
    title: '傾いた窓辺の古い机',
    subtitle: '右奥へ流れる微小傾斜と傷溝を計算に入れろ',
    difficultyStars: 3,
    rewardPoints: 400,
    penaltyPoints: 120,
    theme: 'sunbeam_wood',
    deskWidth: 84.0,
    deskHeight: 54.0,
    baseGloss: 0.79,
    baseRoughness: 0.16,
    edgeWearRoughness: 0.36,
    globalTilt: { x: 0.11, y: 0.06 },
    baseWind: { x: 0.45, y: 0 },
    ambientHumidity: 0.32,
    ambientTemperature: 0.50,
    playerStart: { position: { x: -10, y: -18.5 }, yawRad: 0.05 },
    cpuStart: { specId: 'carbon_aero', position: { x: 4, y: 18.5 }, yawRad: -0.05, aiSkill: 0.80 },
    scratches: [
      { start: { x: -20, y: -6 }, end: { x: 20, y: 6 }, width: 1.3, roughness: 0.90 }
    ],
    sunbeams: [
      { center: { x: -12, y: 6 }, radiusX: 12.0, radiusY: 7.5, angleRad: -0.25, intensity: 0.85 }
    ],
    coldSources: [],
    obstacles: []
  },

  // ================= WORLD 4: 応用ギミック (Stage 10 - 12) =================
  {
    stageNumber: 10,
    title: '強風廊下側の乱気流デスク',
    subtitle: '強い横風！重い定規か風上狙いで攻略せよ',
    difficultyStars: 4,
    rewardPoints: 460,
    penaltyPoints: 145,
    theme: 'window_breeze',
    deskWidth: 86.0,
    deskHeight: 54.0,
    baseGloss: 0.88,
    baseRoughness: 0.10,
    edgeWearRoughness: 0.22,
    globalTilt: { x: 0.04, y: -0.03 },
    baseWind: { x: 1.95, y: -0.22 },
    ambientHumidity: 0.45,
    ambientTemperature: 0.42,
    playerStart: { position: { x: -14, y: -19.0 }, yawRad: 0 },
    cpuStart: { specId: 'wooden_classic', position: { x: -6, y: 18.5 }, yawRad: 0, aiSkill: 0.83 },
    scratches: [
      { start: { x: 10, y: -12 }, end: { x: 28, y: 10 }, width: 1.3, roughness: 0.88 }
    ],
    sunbeams: [],
    coldSources: [],
    obstacles: [
      { id: 'obs_s10_e1', kind: 'eraser', position: { x: -4, y: 0 }, yawRad: 0.45 }
    ]
  },

  {
    stageNumber: 11,
    title: '消しゴム迷宮バンパー',
    subtitle: '3つの消しゴムが軌道を跳ね返すピンボール戦場',
    difficultyStars: 4,
    rewardPoints: 520,
    penaltyPoints: 170,
    theme: 'wood_standard',
    deskWidth: 88.0,
    deskHeight: 56.0,
    baseGloss: 0.85,
    baseRoughness: 0.12,
    edgeWearRoughness: 0.28,
    globalTilt: { x: 0, y: 0 },
    baseWind: { x: 0, y: 0 },
    ambientHumidity: 0.35,
    ambientTemperature: 0.46,
    playerStart: { position: { x: 0, y: -20.5 }, yawRad: 0 },
    cpuStart: { specId: 'protractor_180', position: { x: 0, y: 20.0 }, yawRad: 0, aiSkill: 0.85 },
    scratches: [
      { start: { x: -32, y: 0 }, end: { x: -20, y: 0 }, width: 1.2, roughness: 0.86 },
      { start: { x: 20, y: 0 }, end: { x: 32, y: 0 }, width: 1.2, roughness: 0.86 }
    ],
    sunbeams: [
      { center: { x: 0, y: 0 }, radiusX: 11.0, radiusY: 8.0, angleRad: 0, intensity: 0.82 }
    ],
    coldSources: [],
    obstacles: [
      { id: 'obs_s11_e1', kind: 'eraser', position: { x: -12, y: -3.5 }, yawRad: 0.35 },
      { id: 'obs_s11_e2', kind: 'eraser', position: { x: 12, y: -3.5 }, yawRad: -0.35 },
      { id: 'obs_s11_e3', kind: 'eraser', position: { x: 0, y: 6.5 }, yawRad: 0 }
    ]
  },

  {
    stageNumber: 12,
    title: '氷結ステンレス＆クロス傷',
    subtitle: '超高速ステンレス面×十字傷×結露の高難度リンク',
    difficultyStars: 4,
    rewardPoints: 600,
    penaltyPoints: 200,
    theme: 'stainless_steel',
    deskWidth: 88.0,
    deskHeight: 54.0,
    baseGloss: 0.97,
    baseRoughness: 0.04,
    edgeWearRoughness: 0.10,
    globalTilt: { x: -0.05, y: 0.02 },
    baseWind: { x: -1.25, y: 0.12 },
    ambientHumidity: 0.68,
    ambientTemperature: 0.32,
    playerStart: { position: { x: 8, y: -19.0 }, yawRad: 0.05 },
    cpuStart: { specId: 'carbon_aero', position: { x: -8, y: 19.0 }, yawRad: -0.05, aiSkill: 0.88 },
    scratches: [
      { start: { x: -18, y: -9 }, end: { x: 18, y: 9 }, width: 1.4, roughness: 0.96 },
      { start: { x: -18, y: 9 }, end: { x: 18, y: -9 }, width: 1.4, roughness: 0.96 }
    ],
    sunbeams: [],
    coldSources: [
      { center: { x: 16, y: 2 }, radius: 13.0, chillIntensity: 0.88, humidityBoost: 0.92 }
    ],
    obstacles: [
      { id: 'obs_s12_b1', kind: 'water_bottle', position: { x: 20.5, y: 2.0 }, yawRad: 0 }
    ]
  },

  // ================= WORLD 5: 放課後マスター (Stage 13 - 15) =================
  {
    stageNumber: 13,
    title: '西日のダブルサーマル戦線',
    subtitle: '2つの上昇気流スポットで立体空中戦を制せ',
    difficultyStars: 5,
    rewardPoints: 700,
    penaltyPoints: 240,
    theme: 'sunset_arena',
    deskWidth: 88.0,
    deskHeight: 56.0,
    baseGloss: 0.86,
    baseRoughness: 0.12,
    edgeWearRoughness: 0.28,
    globalTilt: { x: 0.05, y: -0.04 },
    baseWind: { x: 0.85, y: 0.20 },
    ambientHumidity: 0.34,
    ambientTemperature: 0.56,
    playerStart: { position: { x: -10, y: -20.0 }, yawRad: -0.04 },
    cpuStart: { specId: 'set_square_30_60', position: { x: 10, y: 19.5 }, yawRad: Math.PI, aiSkill: 0.90 },
    scratches: [
      { start: { x: -6, y: -8 }, end: { x: 6, y: 8 }, width: 1.3, roughness: 0.90 }
    ],
    sunbeams: [
      { center: { x: -16, y: 2 }, radiusX: 14.5, radiusY: 9.0, angleRad: -0.36, intensity: 0.96 },
      { center: { x: 16, y: -2 }, radiusX: 14.5, radiusY: 9.0, angleRad: -0.36, intensity: 0.96 }
    ],
    coldSources: [],
    obstacles: [
      { id: 'obs_s13_e1', kind: 'eraser', position: { x: 0, y: 11 }, yawRad: 0.22 }
    ]
  },

  {
    stageNumber: 14,
    title: '嵐の窓際・結露と突風の境界',
    subtitle: '猛烈な横風と水筒シェルターの駆け引き！',
    difficultyStars: 5,
    rewardPoints: 820,
    penaltyPoints: 290,
    theme: 'sunset_arena',
    deskWidth: 90.0,
    deskHeight: 56.0,
    baseGloss: 0.88,
    baseRoughness: 0.11,
    edgeWearRoughness: 0.26,
    globalTilt: { x: 0.07, y: 0 },
    baseWind: { x: 2.15, y: -0.18 },
    ambientHumidity: 0.72,
    ambientTemperature: 0.42,
    playerStart: { position: { x: -12, y: -20.5 }, yawRad: 0 },
    cpuStart: { specId: 'carbon_aero', position: { x: -4, y: 20.0 }, yawRad: 0, aiSkill: 0.93 },
    scratches: [
      { start: { x: 8, y: -12 }, end: { x: 32, y: -6 }, width: 1.4, roughness: 0.92 },
      { start: { x: 8, y: 12 }, end: { x: 32, y: 6 }, width: 1.4, roughness: 0.92 }
    ],
    sunbeams: [
      { center: { x: 18, y: 0 }, radiusX: 12.5, radiusY: 8.5, angleRad: -0.35, intensity: 0.90 }
    ],
    coldSources: [
      { center: { x: -16, y: 0 }, radius: 15.0, chillIntensity: 0.90, humidityBoost: 0.96 }
    ],
    obstacles: [
      { id: 'obs_s14_b1', kind: 'water_bottle', position: { x: -20.5, y: 0 }, yawRad: 0 },
      { id: 'obs_s14_e1', kind: 'eraser', position: { x: 6, y: 0 }, yawRad: 1.57 }
    ]
  },

  {
    stageNumber: 15,
    title: '最終決戦：放課後の重戦車大将',
    subtitle: '全環境ギミック複合！アルミ重戦車定規を撃破せよ',
    difficultyStars: 5,
    rewardPoints: 1000,
    penaltyPoints: 350,
    theme: 'sunset_arena',
    deskWidth: 90.0,
    deskHeight: 58.0,
    baseGloss: 0.87,
    baseRoughness: 0.13,
    edgeWearRoughness: 0.30,
    globalTilt: { x: 0.06, y: -0.03 },
    baseWind: { x: 1.35, y: 0.18 },
    ambientHumidity: 0.66,
    ambientTemperature: 0.48,
    playerStart: { position: { x: 0, y: -21.0 }, yawRad: 0 },
    cpuStart: { specId: 'heavy_aluminum', position: { x: 2, y: 20.5 }, yawRad: 0, aiSkill: 0.96 },
    scratches: [
      { start: { x: -32, y: -11 }, end: { x: -8, y: -13 }, width: 1.4, roughness: 0.92 },
      { start: { x: 10, y: 12 }, end: { x: 34, y: 9 }, width: 1.4, roughness: 0.92 }
    ],
    sunbeams: [
      { center: { x: 13.0, y: -2.0 }, radiusX: 15.5, radiusY: 9.5, angleRad: -0.38, intensity: 0.95 }
    ],
    coldSources: [
      { center: { x: -18.0, y: 3.5 }, radius: 14.0, chillIntensity: 0.90, humidityBoost: 0.94 }
    ],
    obstacles: [
      { id: 'obs_s15_b1', kind: 'water_bottle', position: { x: -22.0, y: 3.5 }, yawRad: 0 },
      { id: 'obs_s15_e1', kind: 'eraser', position: { x: 23.5, y: 6.0 }, yawRad: -0.35 },
      { id: 'obs_s15_e2', kind: 'eraser', position: { x: -4.0, y: -3.0 }, yawRad: 0.25 }
    ]
  }
];
