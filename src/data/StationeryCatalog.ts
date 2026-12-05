/**
 * V2.5 文房具＆奇天烈アイテムカタログ
 * 定規11種（両面テーパー・薄い櫛・割れた下敷き・広辞苑のしおり含む）
 * 表面スキン7種 / 押し付け棒7種（ロボ足・2cm赤青・先割れスプーン含む） / 先端7種（むき出しコンパス・練り消し・ペット蓋含む）
 */

export type Owner = 'P1' | 'P2' | 'P3' | 'P4';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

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
  | 'heavy_aluminum'
  | 'plastic_comb'
  | 'broken_shitajiki'
  | 'kojien_bookmark'
  | 'dual_alumi_draft';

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
  | 'pencil_rocket'
  | 'robot_leg'
  | 'stubby_red_blue'
  | 'spork_school';

export type CapSpecId =
  | 'cap_clear'
  | 'cap_rubber'
  | 'cap_metal_bullet'
  | 'cap_eraser_top'
  | 'compass_needle'
  | 'kneaded_eraser'
  | 'pet_bottle_cap';

export type ObstacleKind =
  | 'water_bottle'
  | 'mono_eraser'
  | 'rolling_pencil'
  | 'water_dropper'
  | 'boost_sheet'
  | 'triangle_clip';

export type RulerShapeKind = 'rect' | 'triangle' | 'semicircle' | 'shard' | 'comb';
export type StationeryCategory = 'RULERS' | 'SKINS' | 'PENCILS' | 'CAPS';

export interface RulerSkinDef {
  readonly id: RulerSkinId;
  readonly name: string;
  readonly jokeDesc: string;
  readonly pricePt: number;
  readonly fillRgba: string;
  readonly fillFlippedRgba: string;
  readonly strokeColor: string;
  readonly markingColor: string;
  readonly bevelHighlight: string;
  readonly pattern: 'clear' | 'neon' | 'wood' | 'grid' | 'holo' | 'stickers' | 'gold';
}

export interface RulerSpec {
  /** 'king_eraser' は王様護衛モード専用の盤上駒（購買部・装備には登場しない） */
  readonly id: RulerSpecId | 'king_eraser';
  readonly name: string;
  readonly jokeDesc: string;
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
  readonly warpedSpinBonus: number;
  /** 両側計測面（上下ダブルテーパー＆両面目盛り） */
  readonly isDualBevel?: boolean;
  /** 櫛の歯：隙間から空気が抜けてエアクッション0%だが衝突時に異常噛み合い回転を起こす */
  readonly isCombTeeth?: boolean;
  /** プラスチック・下敷き系の静電気＆熱反り感受性 (0..1) */
  readonly staticSensitivity: number;
  readonly comOffset: Vec2;
  readonly localPolygon: ReadonlyArray<Vec2>;
  readonly stats5: FiveStageStats;
  readonly defaultSkinId: RulerSkinId;
  readonly hasRubberStrip?: boolean;
  /** 【V3.0 王様護衛】王冠つき巨大MONO消しゴム（VIP） */
  readonly isKingEraser?: boolean;
}

export interface PencilSpec {
  readonly id: PencilSpecId;
  readonly name: string;
  readonly jokeDesc: string;
  readonly rank: number;
  readonly pricePt: number;
  readonly aimGuideScale: number;
  readonly spinTorqueScale: number;
  readonly powerScale: number;
  /** ロボ足などの打点角度ブレ幅 (rad) */
  readonly angleJitterRad?: number;
  /** 謎バネ暴発ホームラン確率 (0..1) */
  readonly randomHomerunChance?: number;
  /** 先割れスプーン等の掬い上げZホップ加算 */
  readonly scoopHopBonus?: number;
  readonly stats5: FiveStageStats;
  readonly style: {
    readonly variant: 'hex_wood' | 'mechanical' | 'rocket' | 'robot_leg' | 'stubby_red_blue' | 'spork';
    readonly bodyMain: string;
    readonly bodyHighlight: string;
    readonly bodyShadow: string;
    readonly ferruleColor: string;
    readonly eraserColor: string;
  };
}

export interface CapSpec {
  readonly id: CapSpecId;
  readonly name: string;
  readonly jokeDesc: string;
  readonly rank: number;
  readonly pricePt: number;
  readonly maxChargeScale: number;
  readonly powerScale: number;
  readonly hopZScale: number;
  /** ペットボトルキャップ等の打点拡散幅 */
  readonly anchorJitterCm?: number;
  /** コンパス針の突き刺さり傷エフェクト */
  readonly leavesNeedleScratch?: boolean;
  readonly stats5: FiveStageStats;
  readonly style: {
    readonly variant: 'std_cap' | 'bullet' | 'eraser_cap' | 'compass_needle' | 'kneaded_eraser' | 'bottle_cap';
    readonly fillRgba: string;
    readonly strokeColor: string;
    readonly ribColor: string;
  };
}

export interface ObstacleSpec {
  readonly kind: ObstacleKind;
  readonly name: string;
  readonly jokeDesc: string;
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

export interface Loadout {
  readonly rulerId: RulerSpecId;
  readonly skinId: RulerSkinId;
  readonly pencilId: PencilSpecId;
  readonly capId: CapSpecId;
}

export const OWNER_ACCENT: Record<Owner, string> = {
  P1: '#5cc8ff',
  P2: '#ff9a52',
  P3: '#62f0b5',
  P4: '#f472b6'
};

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
    name: '購買部のクリアブルー',
    jokeDesc: '80円で買える無難さの極み。クラスに同じやつが12本ある。',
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
    name: '目に刺さる蛍光イエロー',
    jokeDesc: '授業中にこっそり遊ぶには自己主張が激しすぎる問題児カラー。',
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
    name: '昭和の職員室ウッド',
    jokeDesc: 'なぜか黒板消しの匂いとチョークの粉が染み込んでいる渋すぎる木目。',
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
    name: '几帳面すぎる方眼',
    jokeDesc: 'ノートの余白を1ミリ単位で揃えないと気が済まない人の愛用デザイン。',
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
    name: 'お土産屋の宇宙ホログラム',
    jokeDesc: '修学旅行のプラネタリウム売店でテンションが上がって買っちゃったやつ。',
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
    name: 'お菓子のシール貼りまくり',
    jokeDesc: '剥がそうとすると白い紙だけ残ってベタベタになる黒歴史コレクション。',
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
    name: '成金・金箔プレミアム',
    jokeDesc: 'お年玉を全額つぎ込んだ謎の威圧感。テストの点数は1点も上がらない。',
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
  kojien_bookmark: {
    id: 'kojien_bookmark',
    name: '広辞苑のしおり（紙ペラ）',
    jokeDesc: '【産廃】『愛』のページに挟まっていた紙切れ。質量ほぼゼロで一撃で宇宙へ吹っ飛ぶが、風に乗ると蝶のように舞う。',
    rank: 1,
    pricePt: 50,
    shapeKind: 'rect',
    length: 12.8,
    width: 2.2,
    thickness: 0.12,
    mass: 0.18,
    stiffness: 0.42,
    maxBendVisual: 0.48,
    taperSharpness: 0.92,
    baseGripBonus: -0.015,
    airGlideBonus: 4.5,
    warpedSpinBonus: 0.25,
    staticSensitivity: 0.95,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -6.4, y: -1.1 },
      { x: 6.4, y: -1.1 },
      { x: 6.4, y: 1.1 },
      { x: -6.4, y: 1.1 }
    ],
    stats5: { weight: 1, glide: 5, flex: 5, spin: 4, gripResist: 1 },
    defaultSkinId: 'skin_retro_wood'
  },

  broken_shitajiki: {
    id: 'broken_shitajiki',
    name: '下敷きの切れ端（割れた角）',
    jokeDesc: '【ネタ】掃除の時間に踏まれて割れた残骸。ペラペラで静電気を帯びやすく、横風で勝手に場外へ家出する。',
    rank: 1,
    pricePt: 90,
    shapeKind: 'shard',
    length: 13.6,
    width: 6.4,
    thickness: 0.17,
    mass: 0.52,
    stiffness: 0.55,
    maxBendVisual: 0.44,
    taperSharpness: 0.95,
    baseGripBonus: -0.01,
    airGlideBonus: 3.6,
    warpedSpinBonus: 0.35,
    staticSensitivity: 1.0,
    comOffset: { x: -0.6, y: -0.3 },
    localPolygon: [
      { x: -6.8, y: -2.8 },
      { x: 5.4, y: -3.2 },
      { x: 6.8, y: 0.8 },
      { x: 0.6, y: 3.2 },
      { x: -5.8, y: 2.0 }
    ],
    stats5: { weight: 1, glide: 5, flex: 5, spin: 5, gripResist: 1 },
    defaultSkinId: 'skin_neon_yellow'
  },

  plastic_comb: {
    id: 'plastic_comb',
    name: '保健室前の薄い櫛（コーム）',
    jokeDesc: '【変態】誰のか不明なクシ。歯の隙間から空気が全部抜けるためエアクッション0%！ただし衝突時は歯が噛み合い異常な道連れ回転を起こす。',
    rank: 2,
    pricePt: 140,
    shapeKind: 'comb',
    length: 15.6,
    width: 3.2,
    thickness: 0.24,
    mass: 0.68,
    stiffness: 0.78,
    maxBendVisual: 0.32,
    taperSharpness: 0.82,
    baseGripBonus: 0.03,
    airGlideBonus: -12.0,
    warpedSpinBonus: 0.45,
    isCombTeeth: true,
    staticSensitivity: 0.92,
    comOffset: { x: 0, y: -0.4 },
    localPolygon: [
      { x: -7.8, y: -1.6 },
      { x: 7.8, y: -1.6 },
      { x: 7.8, y: 1.6 },
      { x: -7.8, y: 1.6 }
    ],
    stats5: { weight: 2, glide: 1, flex: 4, spin: 5, gripResist: 3 },
    defaultSkinId: 'skin_sticker_bomb'
  },

  acrylic_15cm: {
    id: 'acrylic_15cm',
    name: '15cm アクリル定規',
    jokeDesc: '入学祝いに貰ったが3日で角が欠けた平凡な一本。クセがなさすぎて逆に言い訳ができない。',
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
    staticSensitivity: 0.65,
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
    name: '30cm 竹ものさし',
    jokeDesc: '筆箱に絶対入らないためランドセルから常にはみ出ている古豪。長いリーチで相手を薙ぎ払う。',
    rank: 2,
    pricePt: 320,
    shapeKind: 'rect',
    length: 21.6,
    width: 3.0,
    thickness: 0.34,
    mass: 1.52,
    stiffness: 1.35,
    maxBendVisual: 0.16,
    taperSharpness: 0.66,
    baseGripBonus: 0.02,
    airGlideBonus: 0.0,
    warpedSpinBonus: 0,
    staticSensitivity: 0.05,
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
    name: '三角定規 60°（凶器）',
    jokeDesc: '鋭利すぎる頂点で数々の消しゴムを真っ二つに葬ってきた暗殺者。引っ掛けスピンは一級品。',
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
    staticSensitivity: 0.6,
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
    jokeDesc: '算数の授業以外で初めて輝いた曲線美。マグナス効果と円弧エッジでヌルッと攻撃を受け流す。',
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
    staticSensitivity: 0.65,
    comOffset: { x: 0, y: -0.55 },
    localPolygon: buildProtractorPolygon(6.9),
    stats5: { weight: 2, glide: 4, flex: 3, spin: 4, gripResist: 4 },
    defaultSkinId: 'skin_clear_blue'
  },

  pet_shitajiki: {
    id: 'pet_shitajiki',
    name: '極薄PET下敷き定規',
    jokeDesc: 'ムチのようにしなり、擦れると静電気でホコリもライバルも吸い寄せるハイテンション薄板。',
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
    staticSensitivity: 0.98,
    isDualBevel: true,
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
    name: 'ストーブ脇で反った古定規',
    jokeDesc: '熱で絶妙に湾曲した結果、中央1点接地でベイブレードのように回り続ける奇跡の突然変異体。',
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
    warpedSpinBonus: 0.88,
    staticSensitivity: 0.75,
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
    jokeDesc: '落とした時の金属音で授業が3秒止まる重装甲。裏面の滑り止めラバーがすべてを拒絶する。',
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
    staticSensitivity: 0.0,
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
  },

  dual_alumi_draft: {
    id: 'dual_alumi_draft',
    name: '両面計測アルミ製図定規',
    jokeDesc: '【ガチ最強】上下両側に鋭いテーパー傾斜を持つ禁断のプロ仕様。前後どちらから当てても相手の下に潜り込み宙へ舞わせる。',
    rank: 6,
    pricePt: 1850,
    shapeKind: 'rect',
    length: 17.4,
    width: 3.4,
    thickness: 0.32,
    mass: 1.92,
    stiffness: 1.65,
    maxBendVisual: 0.14,
    taperSharpness: 0.99,
    baseGripBonus: 0.015,
    airGlideBonus: 1.8,
    warpedSpinBonus: 0.1,
    isDualBevel: true,
    staticSensitivity: 0.0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.7, y: -1.7 },
      { x: 8.7, y: -1.7 },
      { x: 8.7, y: 1.7 },
      { x: -8.7, y: 1.7 }
    ],
    stats5: { weight: 5, glide: 4, flex: 2, spin: 4, gripResist: 5 },
    defaultSkinId: 'skin_grid_graph'
  }
};

export const RULER_ORDER: ReadonlyArray<RulerSpecId> = [
  'acrylic_15cm',
  'kojien_bookmark',
  'broken_shitajiki',
  'plastic_comb',
  'bamboo_30cm',
  'set_square_60',
  'protractor_180',
  'pet_shitajiki',
  'warped_vintage',
  'heavy_aluminum',
  'dual_alumi_draft'
];

export const PENCIL_SPECS: Record<PencilSpecId, PencilSpec> = {
  pencil_hb: {
    id: 'pencil_hb',
    name: 'HB 木軸鉛筆',
    jokeDesc: '転がして選択肢を決める用途でしか使われていない標準の黄色鉛筆。',
    rank: 1,
    pricePt: 0,
    aimGuideScale: 1.0,
    spinTorqueScale: 1.0,
    powerScale: 1.0,
    stats5: { weight: 3, glide: 3, flex: 3, spin: 3, gripResist: 3 },
    style: {
      variant: 'hex_wood',
      bodyMain: '#e5a922',
      bodyHighlight: '#fbe074',
      bodyShadow: '#a66d09',
      ferruleColor: '#cfd6de',
      eraserColor: '#e06363'
    }
  },
  stubby_red_blue: {
    id: 'stubby_red_blue',
    name: 'ちびた赤青鉛筆 (残り2cm)',
    jokeDesc: '【哀愁】青ばっかり減って赤だけ残った極短2cm。持ちにくくてパワーは激弱だが、小回りと回転だけは異常に利く。',
    rank: 1,
    pricePt: 80,
    aimGuideScale: 1.42,
    spinTorqueScale: 1.25,
    powerScale: 0.72,
    stats5: { weight: 1, glide: 4, flex: 2, spin: 5, gripResist: 2 },
    style: {
      variant: 'stubby_red_blue',
      bodyMain: '#dc2626',
      bodyHighlight: '#f87171',
      bodyShadow: '#2563eb',
      ferruleColor: '#cbd5e1',
      eraserColor: '#dc2626'
    }
  },
  robot_leg: {
    id: 'robot_leg',
    name: '弟のロボのおもちゃの足',
    jokeDesc: '【ロマン産廃】なぜ筆箱に入っているのか不明な右脚パーツ。関節グラグラで毎回角度が狂うが、謎バネでたまに超ホームランが出る！',
    rank: 2,
    pricePt: 160,
    aimGuideScale: 0.75,
    spinTorqueScale: 1.15,
    powerScale: 0.94,
    angleJitterRad: 0.22,
    randomHomerunChance: 0.28,
    stats5: { weight: 4, glide: 2, flex: 5, spin: 4, gripResist: 2 },
    style: {
      variant: 'robot_leg',
      bodyMain: '#2563eb',
      bodyHighlight: '#60a5fa',
      bodyShadow: '#1e3a8a',
      ferruleColor: '#ef4444',
      eraserColor: '#facc15'
    }
  },
  pencil_6b: {
    id: 'pencil_6b',
    name: '6B デッサン太軸鉛筆',
    jokeDesc: '小指の側面が真っ黒になる極太鉛筆。ずっしりした重みで強引に押し切るパワー型。',
    rank: 2,
    pricePt: 280,
    aimGuideScale: 1.15,
    spinTorqueScale: 1.08,
    powerScale: 1.14,
    stats5: { weight: 5, glide: 2, flex: 4, spin: 3, gripResist: 4 },
    style: {
      variant: 'hex_wood',
      bodyMain: '#1d6b42',
      bodyHighlight: '#34b371',
      bodyShadow: '#0f3d24',
      ferruleColor: '#d4af37',
      eraserColor: '#f2ece1'
    }
  },
  pencil_mech: {
    id: 'pencil_mech',
    name: '製図用メタルシャーペン',
    jokeDesc: '分解して元に戻せなくなった犠牲者多数。高精度な一点打点で予測ガイドが大幅延長。',
    rank: 3,
    pricePt: 580,
    aimGuideScale: 1.55,
    spinTorqueScale: 1.12,
    powerScale: 1.08,
    stats5: { weight: 3, glide: 4, flex: 3, spin: 4, gripResist: 4 },
    style: {
      variant: 'mechanical',
      bodyMain: '#363e4a',
      bodyHighlight: '#69778c',
      bodyShadow: '#1a1f26',
      ferruleColor: '#9aa6b8',
      eraserColor: '#66ccff'
    }
  },
  spork_school: {
    id: 'spork_school',
    name: '給食の先割れスプーン',
    jokeDesc: '【変態強武器】返却カゴに戻しそびれたステンレス食器。湾曲した先端で定規を引っ掛け、えげつないスピンと跳躍を与える。',
    rank: 4,
    pricePt: 680,
    aimGuideScale: 1.25,
    spinTorqueScale: 1.32,
    powerScale: 1.15,
    scoopHopBonus: 0.30,
    stats5: { weight: 4, glide: 4, flex: 2, spin: 5, gripResist: 5 },
    style: {
      variant: 'spork',
      bodyMain: '#cbd5e1',
      bodyHighlight: '#f8fafc',
      bodyShadow: '#64748b',
      ferruleColor: '#94a3b8',
      eraserColor: '#e2e8f0'
    }
  },
  pencil_rocket: {
    id: 'pencil_rocket',
    name: 'ロケット鉛筆',
    jokeDesc: '1個でも芯パーツを無くすと全てが終わる儚きハイテク兵器。軽快な高速スナップを誇る。',
    rank: 4,
    pricePt: 920,
    aimGuideScale: 1.35,
    spinTorqueScale: 1.24,
    powerScale: 1.12,
    stats5: { weight: 2, glide: 5, flex: 5, spin: 5, gripResist: 3 },
    style: {
      variant: 'rocket',
      bodyMain: '#3b82f6',
      bodyHighlight: '#93c5fd',
      bodyShadow: '#1d4ed8',
      ferruleColor: '#fde047',
      eraserColor: '#f43f5e'
    }
  }
};

export const PENCIL_ORDER: ReadonlyArray<PencilSpecId> = [
  'pencil_hb',
  'stubby_red_blue',
  'robot_leg',
  'pencil_6b',
  'pencil_mech',
  'spork_school',
  'pencil_rocket'
];

export const CAP_SPECS: Record<CapSpecId, CapSpec> = {
  cap_clear: {
    id: 'cap_clear',
    name: 'クリアプラキャップ',
    jokeDesc: '先端を噛んで白く潰れている率が異常に高い定番プラスチックキャップ。',
    rank: 1,
    pricePt: 0,
    maxChargeScale: 1.0,
    powerScale: 1.0,
    hopZScale: 1.0,
    stats5: { weight: 2, glide: 3, flex: 3, spin: 3, gripResist: 3 },
    style: {
      variant: 'std_cap',
      fillRgba: 'rgba(175, 228, 255, 0.56)',
      strokeColor: 'rgba(225, 248, 255, 0.94)',
      ribColor: 'rgba(255, 255, 255, 0.55)'
    }
  },
  kneaded_eraser: {
    id: 'kneaded_eraser',
    name: '練り消し（丸めたやつ）',
    jokeDesc: '【完全産廃】45分かけて育てた灰色の粘土。押すとグニャ〜ッと潰れてパワーを半分吸収してしまう愛すべきゴミ。',
    rank: 1,
    pricePt: 40,
    maxChargeScale: 0.85,
    powerScale: 0.48,
    hopZScale: 0.65,
    stats5: { weight: 3, glide: 1, flex: 5, spin: 1, gripResist: 5 },
    style: {
      variant: 'kneaded_eraser',
      fillRgba: 'rgba(148, 156, 168, 0.92)',
      strokeColor: 'rgba(203, 213, 225, 0.90)',
      ribColor: 'rgba(100, 116, 139, 0.80)'
    }
  },
  pet_bottle_cap: {
    id: 'pet_bottle_cap',
    name: 'ペットボトルのキャップ',
    jokeDesc: '【面押し】部活帰りの炭酸のフタ。デカすぎて精密な狙いはズレるが、面でドカンと押し出す安定感は妙に高い。',
    rank: 2,
    pricePt: 210,
    maxChargeScale: 1.05,
    powerScale: 1.09,
    hopZScale: 1.02,
    anchorJitterCm: 0.55,
    stats5: { weight: 3, glide: 4, flex: 2, spin: 2, gripResist: 4 },
    style: {
      variant: 'bottle_cap',
      fillRgba: 'rgba(241, 245, 249, 0.95)',
      strokeColor: 'rgba(56, 189, 248, 0.95)',
      ribColor: 'rgba(148, 163, 184, 0.85)'
    }
  },
  cap_rubber: {
    id: 'cap_rubber',
    name: 'ラバーグリップキャップ',
    jokeDesc: '指サックの親戚。定規にねっとり吸い付き、限界ギリギリまで大きなしなりを溜め込める。',
    rank: 2,
    pricePt: 260,
    maxChargeScale: 1.18,
    powerScale: 1.05,
    hopZScale: 1.05,
    stats5: { weight: 3, glide: 2, flex: 5, spin: 4, gripResist: 5 },
    style: {
      variant: 'std_cap',
      fillRgba: 'rgba(82, 235, 148, 0.68)',
      strokeColor: 'rgba(205, 255, 225, 0.95)',
      ribColor: 'rgba(255, 255, 255, 0.60)'
    }
  },
  cap_metal_bullet: {
    id: 'cap_metal_bullet',
    name: '金属弾丸キャップ',
    jokeDesc: '重厚なアルミ削り出し。縁から外れた瞬間の「パァン！」という炸裂初速は圧巻。',
    rank: 3,
    pricePt: 600,
    maxChargeScale: 1.06,
    powerScale: 1.18,
    hopZScale: 0.92,
    stats5: { weight: 5, glide: 4, flex: 2, spin: 3, gripResist: 4 },
    style: {
      variant: 'bullet',
      fillRgba: 'rgba(198, 212, 232, 0.88)',
      strokeColor: 'rgba(245, 250, 255, 0.98)',
      ribColor: 'rgba(110, 130, 155, 0.75)'
    }
  },
  compass_needle: {
    id: 'compass_needle',
    name: 'コンパス（針むき出し）',
    jokeDesc: '【最凶破壊力】安全ゴムを紛失した危険物。定規に突き刺さるが、外れた瞬間の弾き威力は全アイテム中ぶっちぎり最大！',
    rank: 4,
    pricePt: 820,
    maxChargeScale: 1.24,
    powerScale: 1.36,
    hopZScale: 1.12,
    leavesNeedleScratch: true,
    stats5: { weight: 4, glide: 1, flex: 5, spin: 5, gripResist: 5 },
    style: {
      variant: 'compass_needle',
      fillRgba: 'rgba(226, 232, 240, 0.96)',
      strokeColor: 'rgba(248, 113, 113, 0.98)',
      ribColor: 'rgba(71, 85, 105, 0.90)'
    }
  },
  cap_eraser_top: {
    id: 'cap_eraser_top',
    name: '消しゴム付きキャップ',
    jokeDesc: '文字を消すと黒い汚れが伸びるタイプのピンク消しゴム。高反発クッションで大ジャンプを生む。',
    rank: 4,
    pricePt: 950,
    maxChargeScale: 1.12,
    powerScale: 1.10,
    hopZScale: 1.38,
    stats5: { weight: 4, glide: 3, flex: 4, spin: 5, gripResist: 5 },
    style: {
      variant: 'eraser_cap',
      fillRgba: 'rgba(255, 136, 168, 0.72)',
      strokeColor: 'rgba(255, 225, 236, 0.96)',
      ribColor: 'rgba(255, 250, 252, 0.70)'
    }
  }
};

export const CAP_ORDER: ReadonlyArray<CapSpecId> = [
  'cap_clear',
  'kneaded_eraser',
  'pet_bottle_cap',
  'cap_rubber',
  'cap_metal_bullet',
  'compass_needle',
  'cap_eraser_top'
];

export const OBSTACLE_SPECS: Record<ObstacleKind, ObstacleSpec> = {
  water_bottle: {
    kind: 'water_bottle',
    name: '冷えすぎた水筒',
    jokeDesc: '朝に入れた麦茶が氷ごと残っている不動の重鎮。風下にビショビショの結露地帯を作る。',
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
    name: '角が丸い消しゴム',
    jokeDesc: '絶妙な軽さに調整された弾性バンパー。強ショットを当てればズズッと気持ちよく吹き飛ぶ。',
    isDraftable: true,
    colliderType: 'box',
    sizeX: 5.4,
    sizeY: 2.5,
    heightZ: 1.3,
    mass: 1.0, // V2.5仕様: 約48%に軽量化し気持ちよく動くバランスへ調整！
    restitution: 0.76,
    friction: 0.45,
    stats5: { weight: 3, glide: 2, flex: 4, spin: 2, gripResist: 4 }
  },
  rolling_pencil: {
    kind: 'rolling_pencil',
    name: '転がる丸鉛筆',
    jokeDesc: 'ちょっと触れただけでゴロゴロ転がり、敵も味方も道連れに場外へ運ぶ迷惑トラップ。',
    isDraftable: true,
    colliderType: 'cylinder_x',
    sizeX: 11.0,
    sizeY: 1.1,
    radius: 0.55,
    heightZ: 1.1,
    mass: 0.58,
    restitution: 0.60,
    friction: 0.10,
    stats5: { weight: 2, glide: 5, flex: 2, spin: 5, gripResist: 2 }
  },
  water_dropper: {
    kind: 'water_dropper',
    name: '理科室のスポイト',
    jokeDesc: '何の液体を吸ったか誰も知らない。周囲の湿度を爆上げし、風裏に結露水膜を生成する。',
    isDraftable: true,
    colliderType: 'cylinder_z',
    radius: 1.7,
    heightZ: 3.2,
    mass: 0.75,
    restitution: 0.42,
    friction: 0.48,
    stats5: { weight: 2, glide: 1, flex: 3, spin: 2, gripResist: 5 }
  },
  boost_sheet: {
    kind: 'boost_sheet',
    name: 'ツルツル下敷きピース',
    jokeDesc: '摩擦ほぼゼロ＆静電気チャージ床。乗った定規を猛スピードで加速させる。',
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
    name: '書類の三角クリップ',
    jokeDesc: 'プリントの束から外された銀色のスロープ。突っ込むと空へ大ジャンプする。',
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

export function resolveVisualRuler(rulerId: RulerSpecId, skinId: RulerSkinId, owner: Owner): VisualRuler {
  const spec = RULER_SPECS[rulerId] ?? RULER_SPECS.acrylic_15cm;
  const skin = RULER_SKINS[skinId] ?? RULER_SKINS.skin_clear_blue;
  const strokeMap: Record<Owner, string> = {
    P1: 'rgba(120, 222, 255, 0.98)',
    P2: 'rgba(255, 172, 112, 0.98)',
    P3: 'rgba(110, 245, 190, 0.98)',
    P4: 'rgba(248, 148, 210, 0.98)'
  };
  return {
    ...spec,
    skinId: skin.id,
    palette: {
      fillRgba: skin.fillRgba,
      fillFlippedRgba: skin.fillFlippedRgba,
      strokeColor: strokeMap[owner],
      markingColor: skin.markingColor,
      bevelHighlight: skin.bevelHighlight,
      pattern: skin.pattern,
      hasRubberStrip: Boolean(spec.hasRubberStrip)
    }
  };
}

/**
 * 【V3.0 王様護衛（KING'S GUARD）】黄金の王冠をかぶった巨大MONO消しゴム（VIP）
 * 通常定規の約3.5倍の質量・高摩擦。単発の軽い接触では少ししか動かない重厚な駒。
 */
export const KING_ERASER_SPEC: RulerSpec = {
  id: 'king_eraser',
  name: '王様消しゴム',
  jokeDesc: '学級委員長の筆箱から出てきた、王冠つきの巨大MONO消しゴム。落とされたら学級崩壊。',
  rank: 0,
  pricePt: 0,
  shapeKind: 'rect',
  length: 7.2,
  width: 3.6,
  thickness: 1.5,
  mass: 3.5,
  stiffness: 3.0,
  maxBendVisual: 0.02,
  taperSharpness: 0.2,
  baseGripBonus: 0.32,
  airGlideBonus: -4.0,
  warpedSpinBonus: 0,
  staticSensitivity: 0,
  comOffset: { x: 0, y: 0 },
  localPolygon: [
    { x: -3.6, y: -1.8 },
    { x: 3.6, y: -1.8 },
    { x: 3.6, y: 1.8 },
    { x: -3.6, y: 1.8 }
  ],
  stats5: { weight: 5, glide: 1, flex: 1, spin: 1, gripResist: 5 },
  defaultSkinId: 'skin_clear_blue',
  isKingEraser: true
};

export function resolveKingEraserVisual(owner: Owner): VisualRuler {
  const sleeve: Record<Owner, string> = {
    P1: 'rgba(52, 120, 230, 0.96)',
    P2: 'rgba(230, 110, 52, 0.96)',
    P3: 'rgba(40, 190, 130, 0.96)',
    P4: 'rgba(220, 90, 170, 0.96)'
  };
  return {
    ...KING_ERASER_SPEC,
    skinId: 'skin_clear_blue',
    palette: {
      fillRgba: 'rgba(246, 246, 240, 0.98)',
      fillFlippedRgba: 'rgba(230, 230, 222, 0.98)',
      strokeColor: sleeve[owner],
      markingColor: '#1B2A24',
      bevelHighlight: 'rgba(255,255,255,0.7)',
      pattern: 'clear',
      hasRubberStrip: false
    }
  };
}

export function sanitizeLoadout(raw: Partial<Loadout> | null | undefined): Loadout {
  return {
    rulerId: raw?.rulerId && RULER_SPECS[raw.rulerId] ? raw.rulerId : 'acrylic_15cm',
    skinId: raw?.skinId && RULER_SKINS[raw.skinId] ? raw.skinId : 'skin_clear_blue',
    pencilId: raw?.pencilId && PENCIL_SPECS[raw.pencilId] ? raw.pencilId : 'pencil_hb',
    capId: raw?.capId && CAP_SPECS[raw.capId] ? raw.capId : 'cap_clear'
  };
}
