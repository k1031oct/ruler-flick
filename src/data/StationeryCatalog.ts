/**
 * 文房具カタログ（定規7種 × 表面デザインスキン7種・鉛筆4種・キャップ4種・ドラフト配置オブジェクト5種）
 * 各アイテムは空間演算パラメータに基づく5段階スペックチャート値を持つ
 */

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * 5段階スペックチャート（1..5）
 * 重量・滑りやすさ・しなり・回転力・吸着耐性
 */
export interface FiveStageStats {
  readonly weight: number;
  readonly glide: number;
  readonly flex: number;
  readonly spin: number;
  readonly gripResist: number;
}

export type RulerSpecId =
  | 'acrylic_15cm'
  | 'bamboo_30cm'
  | 'set_square_60'
  | 'protractor_180'
  | 'pet_shitajiki'
  | 'warped_vintage'
  | 'heavy_aluminum';

export type RulerSkinId =
  | 'skin_clear_blue'
  | 'skin_neon_yellow'
  | 'skin_retro_wood'
  | 'skin_grid_graph'
  | 'skin_cosmic_holo'
  | 'skin_sticker_bomb'
  | 'skin_gold_foil';

export type PencilSpecId =
  | 'pencil_hb'
  | 'pencil_6b'
  | 'pencil_mech'
  | 'pencil_rocket';

export type CapSpecId =
  | 'cap_clear'
  | 'cap_rubber'
  | 'cap_metal_bullet'
  | 'cap_eraser_top';

export type ObstacleKind =
  | 'water_bottle'
  | 'mono_eraser'
  | 'rolling_pencil'
  | 'water_dropper'
  | 'boost_sheet'
  | 'triangle_clip';

export type RulerShapeKind = 'rect' | 'triangle' | 'semicircle';

export interface RulerSkinDef {
  readonly id: RulerSkinId;
  readonly name: string;
  readonly pricePt: number;
  readonly fillRgba: string;
  readonly fillFlippedRgba: string;
  readonly strokeColor: string;
  readonly markingColor: string;
  readonly bevelHighlight: string;
  readonly pattern: 'clear' | 'neon' | 'wood' | 'grid' | 'holo' | 'stickers' | 'gold';
}

export interface RulerSpec {
  readonly id: RulerSpecId;
  readonly name: string;
  readonly rank: number;
  readonly pricePt: number;
  readonly shapeKind: RulerShapeKind;
  readonly length: number;
  readonly width: number;
  readonly thickness: number;
  readonly mass: number;
  readonly stiffness: number;
  readonly maxBendVisual: number;
  readonly taperSharpness: number;
  readonly baseGripBonus: number;
  readonly airGlideBonus: number;
  /** 反った古定規のピボット回転持続ボーナス */
  readonly warpedSpinBonus: number;
  readonly comOffset: Vec2;
  readonly localPolygon: ReadonlyArray<Vec2>;
  readonly stats5: FiveStageStats;
  readonly defaultSkinId: RulerSkinId;
  readonly hasRubberStrip?: boolean;
}

export interface PencilSpec {
  readonly id: PencilSpecId;
  readonly name: string;
  readonly rank: number;
  readonly pricePt: number;
  readonly aimGuideScale: number;
  readonly spinTorqueScale: number;
  readonly powerScale: number;
  readonly stats5: FiveStageStats;
  readonly style: {
    readonly bodyMain: string;
    readonly bodyHighlight: string;
    readonly bodyShadow: string;
    readonly ferruleColor: string;
    readonly eraserColor: string;
    readonly isMechanical?: boolean;
    readonly isRocket?: boolean;
  };
}

export interface CapSpec {
  readonly id: CapSpecId;
  readonly name: string;
  readonly rank: number;
  readonly pricePt: number;
  readonly maxChargeScale: number;
  readonly powerScale: number;
  readonly hopZScale: number;
  readonly stats5: FiveStageStats;
  readonly style: {
    readonly fillRgba: string;
    readonly strokeColor: string;
    readonly ribColor: string;
    readonly hasTopEraser?: boolean;
  };
}

export interface ObstacleSpec {
  readonly kind: ObstacleKind;
  readonly name: string;
  readonly isDraftable: boolean;
  readonly colliderType: 'cylinder_z' | 'cylinder_x' | 'box' | 'zone_pad' | 'ramp';
  readonly radius?: number;
  readonly sizeX?: number;
  readonly sizeY?: number;
  readonly heightZ: number;
  readonly mass: number;
  readonly restitution: number;
  readonly friction: number;
  readonly stats5: FiveStageStats;
}

function buildProtractorPolygon(radius: number, segments = 18): ReadonlyArray<Vec2> {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (Math.PI * i) / segments;
    pts.push({
      x: Math.cos(theta) * radius,
      y: Math.sin(theta) * radius - radius * 0.42
    });
  }
  return pts;
}

export const RULER_SKINS: Record<RulerSkinId, RulerSkinDef> = {
  skin_clear_blue: {
    id: 'skin_clear_blue',
    name: 'クリアブルー',
    pricePt: 0,
    fillRgba: 'rgba(52, 168, 255, 0.58)',
    fillFlippedRgba: 'rgba(38, 128, 212, 0.64)',
    strokeColor: 'rgba(195, 238, 255, 0.95)',
    markingColor: 'rgba(242, 252, 255, 0.90)',
    bevelHighlight: 'rgba(255, 255, 255, 0.36)',
    pattern: 'clear'
  },
  skin_neon_yellow: {
    id: 'skin_neon_yellow',
    name: 'ネオンイエロー',
    pricePt: 180,
    fillRgba: 'rgba(218, 255, 42, 0.60)',
    fillFlippedRgba: 'rgba(178, 214, 24, 0.66)',
    strokeColor: 'rgba(248, 255, 168, 0.98)',
    markingColor: 'rgba(28, 38, 12, 0.92)',
    bevelHighlight: 'rgba(255, 255, 220, 0.48)',
    pattern: 'neon'
  },
  skin_retro_wood: {
    id: 'skin_retro_wood',
    name: 'レトロ木目',
    pricePt: 260,
    fillRgba: 'rgba(214, 166, 94, 0.94)',
    fillFlippedRgba: 'rgba(182, 136, 70, 0.95)',
    strokeColor: 'rgba(255, 232, 182, 0.96)',
    markingColor: 'rgba(58, 34, 14, 0.92)',
    bevelHighlight: 'rgba(255, 245, 215, 0.40)',
    pattern: 'wood'
  },
  skin_grid_graph: {
    id: 'skin_grid_graph',
    name: '方眼グリッド',
    pricePt: 380,
    fillRgba: 'rgba(32, 198, 178, 0.56)',
    fillFlippedRgba: 'rgba(22, 156, 142, 0.62)',
    strokeColor: 'rgba(190, 255, 246, 0.96)',
    markingColor: 'rgba(238, 255, 252, 0.92)',
    bevelHighlight: 'rgba(255, 255, 255, 0.38)',
    pattern: 'grid'
  },
  skin_cosmic_holo: {
    id: 'skin_cosmic_holo',
    name: '宇宙ホログラム',
    pricePt: 650,
    fillRgba: 'rgba(116, 78, 235, 0.66)',
    fillFlippedRgba: 'rgba(86, 54, 192, 0.72)',
    strokeColor: 'rgba(215, 188, 255, 0.98)',
    markingColor: 'rgba(245, 238, 255, 0.92)',
    bevelHighlight: 'rgba(165, 242, 255, 0.52)',
    pattern: 'holo'
  },
  skin_sticker_bomb: {
    id: 'skin_sticker_bomb',
    name: 'シール貼りまくり',
    pricePt: 850,
    fillRgba: 'rgba(255, 96, 158, 0.64)',
    fillFlippedRgba: 'rgba(218, 72, 128, 0.70)',
    strokeColor: 'rgba(255, 224, 238, 0.96)',
    markingColor: 'rgba(255, 252, 255, 0.92)',
    bevelHighlight: 'rgba(255, 255, 255, 0.42)',
    pattern: 'stickers'
  },
  skin_gold_foil: {
    id: 'skin_gold_foil',
    name: '金箔プレミアム',
    pricePt: 1400,
    fillRgba: 'rgba(238, 192, 52, 0.92)',
    fillFlippedRgba: 'rgba(198, 154, 32, 0.94)',
    strokeColor: 'rgba(255, 246, 190, 0.98)',
    markingColor: 'rgba(52, 36, 8, 0.92)',
    bevelHighlight: 'rgba(255, 255, 235, 0.68)',
    pattern: 'gold'
  }
};

export const RULER_SKIN_ORDER: ReadonlyArray<RulerSkinId> = [
  'skin_clear_blue',
  'skin_neon_yellow',
  'skin_retro_wood',
  'skin_grid_graph',
  'skin_cosmic_holo',
  'skin_sticker_bomb',
  'skin_gold_foil'
];

export const RULER_SPECS: Record<RulerSpecId, RulerSpec> = {
  acrylic_15cm: {
    id: 'acrylic_15cm',
    name: '15cm アクリル定規',
    rank: 1,
    pricePt: 0,
    shapeKind: 'rect',
    length: 16.0,
    width: 3.1,
    thickness: 0.28,
    mass: 1.0,
    stiffness: 1.0,
    maxBendVisual: 0.24,
    taperSharpness: 0.72,
    baseGripBonus: 0.0,
    airGlideBonus: 0.5,
    warpedSpinBonus: 0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.0, y: -1.55 },
      { x: 8.0, y: -1.55 },
      { x: 8.0, y: 1.55 },
      { x: -8.0, y: 1.55 }
    ],
    stats5: { weight: 3, glide: 3, flex: 3, spin: 3, gripResist: 3 },
    defaultSkinId: 'skin_clear_blue'
  },

  bamboo_30cm: {
    id: 'bamboo_30cm',
    name: '30cm 竹定規',
    rank: 2,
    pricePt: 320,
    shapeKind: 'rect',
    length: 21.6, // 机スケールに合わせたロングリーチ仕様
    width: 3.0,
    thickness: 0.34,
    mass: 1.52,
    stiffness: 1.35,
    maxBendVisual: 0.16,
    taperSharpness: 0.66,
    baseGripBonus: 0.02,
    airGlideBonus: 0.0,
    warpedSpinBonus: 0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -10.8, y: -1.5 },
      { x: 10.8, y: -1.5 },
      { x: 10.8, y: 1.5 },
      { x: -10.8, y: 1.5 }
    ],
    stats5: { weight: 4, glide: 3, flex: 2, spin: 4, gripResist: 4 },
    defaultSkinId: 'skin_retro_wood'
  },

  set_square_60: {
    id: 'set_square_60',
    name: '三角定規 60°',
    rank: 2,
    pricePt: 380,
    shapeKind: 'triangle',
    length: 15.8,
    width: 9.0,
    thickness: 0.30,
    mass: 1.15,
    stiffness: 1.12,
    maxBendVisual: 0.18,
    taperSharpness: 0.88,
    baseGripBonus: 0.01,
    airGlideBonus: 0.4,
    warpedSpinBonus: 0.15,
    comOffset: { x: -1.2, y: -0.8 },
    localPolygon: [
      { x: -5.2, y: -3.0 },
      { x: 10.6, y: -3.0 },
      { x: -5.2, y: 6.0 }
    ],
    stats5: { weight: 3, glide: 3, flex: 2, spin: 5, gripResist: 3 },
    defaultSkinId: 'skin_grid_graph'
  },

  protractor_180: {
    id: 'protractor_180',
    name: '半円分度器',
    rank: 3,
    pricePt: 520,
    shapeKind: 'semicircle',
    length: 13.8,
    width: 6.9,
    thickness: 0.26,
    mass: 0.98,
    stiffness: 1.04,
    maxBendVisual: 0.20,
    taperSharpness: 0.80,
    baseGripBonus: 0.0,
    airGlideBonus: 1.0,
    warpedSpinBonus: 0.2,
    comOffset: { x: 0, y: -0.55 },
    localPolygon: buildProtractorPolygon(6.9),
    stats5: { weight: 2, glide: 4, flex: 3, spin: 4, gripResist: 4 },
    defaultSkinId: 'skin_clear_blue'
  },

  pet_shitajiki: {
    id: 'pet_shitajiki',
    name: '極薄PET下敷き定規',
    rank: 3,
    pricePt: 680,
    shapeKind: 'rect',
    length: 16.4,
    width: 3.2,
    thickness: 0.19,
    mass: 0.74,
    stiffness: 0.64,
    maxBendVisual: 0.40,
    taperSharpness: 0.96,
    baseGripBonus: -0.008,
    airGlideBonus: 3.2,
    warpedSpinBonus: 0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.2, y: -1.6 },
      { x: 8.2, y: -1.6 },
      { x: 8.2, y: 1.6 },
      { x: -8.2, y: 1.6 }
    ],
    stats5: { weight: 1, glide: 5, flex: 5, spin: 3, gripResist: 2 },
    defaultSkinId: 'skin_neon_yellow'
  },

  warped_vintage: {
    id: 'warped_vintage',
    name: '反った古定規',
    rank: 4,
    pricePt: 980,
    shapeKind: 'rect',
    length: 16.0,
    width: 3.0,
    thickness: 0.27,
    mass: 1.08,
    stiffness: 0.92,
    maxBendVisual: 0.28,
    taperSharpness: 0.84,
    baseGripBonus: -0.012,
    airGlideBonus: 2.0,
    warpedSpinBonus: 0.85, // 中央一点接地でコマのように回転持続
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.0, y: -1.5 },
      { x: 8.0, y: -1.5 },
      { x: 8.0, y: 1.5 },
      { x: -8.0, y: 1.5 }
    ],
    stats5: { weight: 3, glide: 4, flex: 4, spin: 5, gripResist: 5 },
    defaultSkinId: 'skin_cosmic_holo'
  },

  heavy_aluminum: {
    id: 'heavy_aluminum',
    name: 'アルミ重戦車定規',
    rank: 5,
    pricePt: 1500,
    shapeKind: 'rect',
    length: 17.0,
    width: 3.5,
    thickness: 0.42,
    mass: 2.20,
    stiffness: 1.82,
    maxBendVisual: 0.10,
    taperSharpness: 0.60,
    baseGripBonus: 0.062,
    airGlideBonus: 0.0,
    warpedSpinBonus: 0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.5, y: -1.75 },
      { x: 8.5, y: -1.75 },
      { x: 8.5, y: 1.75 },
      { x: -8.5, y: 1.75 }
    ],
    stats5: { weight: 5, glide: 2, flex: 1, spin: 2, gripResist: 5 },
    defaultSkinId: 'skin_gold_foil',
    hasRubberStrip: true
  }
};

export const RULER_ORDER: ReadonlyArray<RulerSpecId> = [
  'acrylic_15cm',
  'bamboo_30cm',
  'set_square_60',
  'protractor_180',
  'pet_shitajiki',
  'warped_vintage',
  'heavy_aluminum'
];

export const PENCIL_SPECS: Record<PencilSpecId, PencilSpec> = {
  pencil_hb: {
    id: 'pencil_hb',
    name: 'HB 木軸鉛筆',
    rank: 1,
    pricePt: 0,
    aimGuideScale: 1.0,
    spinTorqueScale: 1.0,
    powerScale: 1.0,
    stats5: { weight: 3, glide: 3, flex: 3, spin: 3, gripResist: 3 },
    style: {
      bodyMain: '#e5a922',
      bodyHighlight: '#f7c844',
      bodyShadow: '#bd8312',
      ferruleColor: '#cfd6de',
      eraserColor: '#e06363'
    }
  },
  pencil_6b: {
    id: 'pencil_6b',
    name: '6B 太軸鉛筆',
    rank: 2,
    pricePt: 280,
    aimGuideScale: 1.15,
    spinTorqueScale: 1.08,
    powerScale: 1.14,
    stats5: { weight: 5, glide: 2, flex: 4, spin: 3, gripResist: 4 },
    style: {
      bodyMain: '#1d6b42',
      bodyHighlight: '#2d945e',
      bodyShadow: '#11452a',
      ferruleColor: '#d4af37',
      eraserColor: '#f2ece1'
    }
  },
  pencil_mech: {
    id: 'pencil_mech',
    name: '製図シャープペン',
    rank: 3,
    pricePt: 580,
    aimGuideScale: 1.55,
    spinTorqueScale: 1.12,
    powerScale: 1.08,
    stats5: { weight: 3, glide: 4, flex: 3, spin: 4, gripResist: 4 },
    style: {
      bodyMain: '#363e4a',
      bodyHighlight: '#5c6a7d',
      bodyShadow: '#1e232b',
      ferruleColor: '#9aa6b8',
      eraserColor: '#66ccff',
      isMechanical: true
    }
  },
  pencil_rocket: {
    id: 'pencil_rocket',
    name: 'ロケット鉛筆',
    rank: 4,
    pricePt: 920,
    aimGuideScale: 1.35,
    spinTorqueScale: 1.24,
    powerScale: 1.12,
    stats5: { weight: 2, glide: 5, flex: 5, spin: 5, gripResist: 3 },
    style: {
      bodyMain: '#3b82f6',
      bodyHighlight: '#60a5fa',
      bodyShadow: '#1d4ed8',
      ferruleColor: '#fde047',
      eraserColor: '#f43f5e',
      isRocket: true
    }
  }
};

export const PENCIL_ORDER: ReadonlyArray<PencilSpecId> = [
  'pencil_hb',
  'pencil_6b',
  'pencil_mech',
  'pencil_rocket'
];

export const CAP_SPECS: Record<CapSpecId, CapSpec> = {
  cap_clear: {
    id: 'cap_clear',
    name: 'クリアプラキャップ',
    rank: 1,
    pricePt: 0,
    maxChargeScale: 1.0,
    powerScale: 1.0,
    hopZScale: 1.0,
    stats5: { weight: 2, glide: 3, flex: 3, spin: 3, gripResist: 3 },
    style: {
      fillRgba: 'rgba(175, 228, 255, 0.56)',
      strokeColor: 'rgba(225, 248, 255, 0.94)',
      ribColor: 'rgba(255, 255, 255, 0.55)'
    }
  },
  cap_rubber: {
    id: 'cap_rubber',
    name: 'ラバーグリップキャップ',
    rank: 2,
    pricePt: 260,
    maxChargeScale: 1.18,
    powerScale: 1.05,
    hopZScale: 1.05,
    stats5: { weight: 3, glide: 2, flex: 5, spin: 4, gripResist: 5 },
    style: {
      fillRgba: 'rgba(82, 235, 148, 0.68)',
      strokeColor: 'rgba(205, 255, 225, 0.95)',
      ribColor: 'rgba(255, 255, 255, 0.60)'
    }
  },
  cap_metal_bullet: {
    id: 'cap_metal_bullet',
    name: '金属弾丸キャップ',
    rank: 3,
    pricePt: 600,
    maxChargeScale: 1.06,
    powerScale: 1.18,
    hopZScale: 0.92,
    stats5: { weight: 5, glide: 4, flex: 2, spin: 3, gripResist: 4 },
    style: {
      fillRgba: 'rgba(198, 212, 232, 0.88)',
      strokeColor: 'rgba(245, 250, 255, 0.98)',
      ribColor: 'rgba(110, 130, 155, 0.75)'
    }
  },
  cap_eraser_top: {
    id: 'cap_eraser_top',
    name: '消しゴム付きキャップ',
    rank: 4,
    pricePt: 950,
    maxChargeScale: 1.12,
    powerScale: 1.10,
    hopZScale: 1.38,
    stats5: { weight: 4, glide: 3, flex: 4, spin: 5, gripResist: 5 },
    style: {
      fillRgba: 'rgba(255, 136, 168, 0.72)',
      strokeColor: 'rgba(255, 225, 236, 0.96)',
      ribColor: 'rgba(255, 250, 252, 0.70)',
      hasTopEraser: true
    }
  }
};

export const CAP_ORDER: ReadonlyArray<CapSpecId> = [
  'cap_clear',
  'cap_rubber',
  'cap_metal_bullet',
  'cap_eraser_top'
];

export const OBSTACLE_SPECS: Record<ObstacleKind, ObstacleSpec> = {
  water_bottle: {
    kind: 'water_bottle',
    name: '水筒',
    isDraftable: false,
    colliderType: 'cylinder_z',
    radius: 3.6,
    heightZ: 6.5,
    mass: 0,
    restitution: 0.35,
    friction: 0.45,
    stats5: { weight: 5, glide: 1, flex: 1, spin: 1, gripResist: 5 }
  },
  mono_eraser: {
    kind: 'mono_eraser',
    name: 'MONO消しゴム',
    isDraftable: true,
    colliderType: 'box',
    sizeX: 5.4,
    sizeY: 2.5,
    heightZ: 1.3,
    mass: 2.1,
    restitution: 0.72,
    friction: 0.75,
    stats5: { weight: 4, glide: 1, flex: 4, spin: 2, gripResist: 5 }
  },
  rolling_pencil: {
    kind: 'rolling_pencil',
    name: '転がる丸鉛筆',
    isDraftable: true,
    colliderType: 'cylinder_x',
    sizeX: 11.0,
    sizeY: 1.1,
    radius: 0.55,
    heightZ: 1.1,
    mass: 0.65,
    restitution: 0.58,
    friction: 0.12,
    stats5: { weight: 2, glide: 5, flex: 2, spin: 5, gripResist: 2 }
  },
  water_dropper: {
    kind: 'water_dropper',
    name: '水滴スポイト',
    isDraftable: true,
    colliderType: 'cylinder_z',
    radius: 1.7,
    heightZ: 3.2,
    mass: 0.85,
    restitution: 0.40,
    friction: 0.55,
    stats5: { weight: 2, glide: 1, flex: 3, spin: 2, gripResist: 5 }
  },
  boost_sheet: {
    kind: 'boost_sheet',
    name: '下敷きピース',
    isDraftable: true,
    colliderType: 'zone_pad',
    sizeX: 11.0,
    sizeY: 7.0,
    heightZ: 0.08,
    mass: 0,
    restitution: 0.1,
    friction: 0.01,
    stats5: { weight: 1, glide: 5, flex: 4, spin: 3, gripResist: 4 }
  },
  triangle_clip: {
    kind: 'triangle_clip',
    name: '三角クリップ',
    isDraftable: true,
    colliderType: 'ramp',
    sizeX: 4.8,
    sizeY: 3.2,
    heightZ: 0.85,
    mass: 0,
    restitution: 0.35,
    friction: 0.18,
    stats5: { weight: 3, glide: 4, flex: 2, spin: 4, gripResist: 3 }
  }
};

export const DRAFTABLE_OBSTACLES: ReadonlyArray<ObstacleKind> = [
  'mono_eraser',
  'rolling_pencil',
  'water_dropper',
  'boost_sheet',
  'triangle_clip'
];

/** ショップ／ライブラリのカテゴリ */
export type StationeryCategory = 'RULERS' | 'SKINS' | 'PENCILS' | 'CAPS';

/** 描画用に解決済みの定規カラーパレット（形状 × 表面スキン × 所有者リム） */
export interface RulerPalette {
  readonly fillRgba: string;
  readonly fillFlippedRgba: string;
  readonly strokeColor: string;
  readonly markingColor: string;
  readonly bevelHighlight: string;
  readonly pattern: RulerSkinDef['pattern'];
  readonly hasRubberStrip: boolean;
}

export type VisualRuler = RulerSpec & { readonly skinId: RulerSkinId; readonly palette: RulerPalette };

/** マイセット（装備一式） */
export interface Loadout {
  readonly rulerId: RulerSpecId;
  readonly skinId: RulerSkinId;
  readonly pencilId: PencilSpecId;
  readonly capId: CapSpecId;
}

export const OWNER_ACCENT = { P1: '#5cc8ff', P2: '#ff9a52' } as const;

/**
 * 定規形状と表面スキンを合成し、所有者を識別するリム色を付与した描画用定規を返す
 */
export function resolveVisualRuler(rulerId: RulerSpecId, skinId: RulerSkinId, owner: 'P1' | 'P2'): VisualRuler {
  const spec = RULER_SPECS[rulerId] ?? RULER_SPECS.acrylic_15cm;
  const skin = RULER_SKINS[skinId] ?? RULER_SKINS.skin_clear_blue;
  return {
    ...spec,
    skinId: skin.id,
    palette: {
      fillRgba: skin.fillRgba,
      fillFlippedRgba: skin.fillFlippedRgba,
      strokeColor: owner === 'P1' ? 'rgba(120, 222, 255, 0.98)' : 'rgba(255, 172, 112, 0.98)',
      markingColor: skin.markingColor,
      bevelHighlight: skin.bevelHighlight,
      pattern: skin.pattern,
      hasRubberStrip: Boolean(spec.hasRubberStrip)
    }
  };
}

/** ID が実在するかを検証し、不正値なら初期装備へフォールバックしたマイセットを返す */
export function sanitizeLoadout(raw: Partial<Loadout> | null | undefined): Loadout {
  return {
    rulerId: raw?.rulerId && RULER_SPECS[raw.rulerId] ? raw.rulerId : 'acrylic_15cm',
    skinId: raw?.skinId && RULER_SKINS[raw.skinId] ? raw.skinId : 'skin_clear_blue',
    pencilId: raw?.pencilId && PENCIL_SPECS[raw.pencilId] ? raw.pencilId : 'pencil_hb',
    capId: raw?.capId && CAP_SPECS[raw.capId] ? raw.capId : 'cap_clear'
  };
}
