/**
 * 定規7種および机上障害物の3D形状・物理スペック・特徴説明定義モジュール
 * ワールド単位系: 1 unit = 1 cm (描画論理基準 10 px 相当), Z軸上向き右手系
 */

export type RulerSpecId =
  | 'plastic_15cm'
  | 'thin_pet_15cm'
  | 'set_square_30_60'
  | 'protractor_180'
  | 'wooden_classic'
  | 'carbon_aero'
  | 'heavy_aluminum';

export type RulerShapeKind = 'rect' | 'triangle' | 'semicircle';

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
 * 定規の物理・形状・ショップ価格・フローティング説明スペック
 */
export interface RulerSpec {
  readonly id: RulerSpecId;
  readonly name: string;
  readonly badge: string;
  readonly summary: string;
  readonly pricePt: number;
  readonly shapeKind: RulerShapeKind;
  /** 外形バウンディング幅 (X方向ローカル長, cm) */
  readonly length: number;
  /** 外形バウンディング奥行 (Y方向ローカル幅, cm) */
  readonly width: number;
  /** 実効物理厚み (Z方向, cm) */
  readonly thickness: number;
  /** 質量 (相対kgスケール) */
  readonly mass: number;
  /** 弾性曲げ剛性係数 k */
  readonly stiffness: number;
  /** 最大しなり許容比 (0..1) */
  readonly maxBendVisual: number;
  /** テーパー（斜めエッジ）の潜り込み鋭さ係数 (0..1) */
  readonly taperSharpness: number;
  /** 底面ラバー等の固有摩擦加算値 */
  readonly baseGripBonus: number;
  /** エアクッション維持ボーナス (臨界速度引き下げ量 cm/s) */
  readonly airGlideBonus: number;
  /** ローカル重心オフセット (cm) */
  readonly comOffset: Vec2;
  /** 2D底面ローカルポリゴン頂点列 (反時計回り, 重心基準) */
  readonly localPolygon: ReadonlyArray<Vec2>;
  /** 描画カラー設定 */
  readonly palette: {
    readonly fillRgba: string;
    readonly fillFlippedRgba: string;
    readonly strokeColor: string;
    readonly markingColor: string;
    readonly bevelHighlight: string;
    readonly hasRubberStrip?: boolean;
    readonly isWoodGrain?: boolean;
    readonly isCarbonWeave?: boolean;
  };
}

/**
 * 机上の立体障害物タイプ
 */
export type ObstacleKind = 'water_bottle' | 'eraser';

export interface ObstacleSpec {
  readonly kind: ObstacleKind;
  readonly name: string;
  readonly badge: string;
  readonly summary: string;
  readonly radius?: number;
  readonly sizeX?: number;
  readonly sizeY?: number;
  readonly heightZ: number;
  readonly mass: number;
  readonly restitution: number;
  readonly friction: number;
}

function buildProtractorPolygon(radius: number, comYOffset: number, segments = 18): ReadonlyArray<Vec2> {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (Math.PI * i) / segments;
    const x = Math.cos(theta) * radius;
    const y = Math.sin(theta) * radius - radius * 0.42 - comYOffset;
    pts.push({ x, y });
  }
  return pts;
}

/**
 * 全7種類の定規マスターデータ
 */
export const RULER_SPECS: Record<RulerSpecId, RulerSpec> = {
  plastic_15cm: {
    id: 'plastic_15cm',
    name: '15cm クリア直定規',
    badge: 'バランス型',
    summary: '標準の透明アクリル定規。素直なしなりと安定したエアクッション滑走を持つ基本の一本。',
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
    airGlideBonus: 0.0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.0, y: -1.55 },
      { x: 8.0, y: -1.55 },
      { x: 8.0, y: 1.55 },
      { x: -8.0, y: 1.55 }
    ],
    palette: {
      fillRgba: 'rgba(56, 168, 255, 0.58)',
      fillFlippedRgba: 'rgba(42, 132, 218, 0.64)',
      strokeColor: 'rgba(195, 236, 255, 0.94)',
      markingColor: 'rgba(240, 250, 255, 0.90)',
      bevelHighlight: 'rgba(255, 255, 255, 0.36)'
    }
  },

  thin_pet_15cm: {
    id: 'thin_pet_15cm',
    name: '薄型PETウィップ定規',
    badge: '超しなり・潜り込み',
    summary: '極薄で大きくしなりムチのように高初速で飛び出す。鋭いエッジで相手の下に潜り込みやすい（風に注意）。',
    pricePt: 250,
    shapeKind: 'rect',
    length: 16.2,
    width: 2.8,
    thickness: 0.20,
    mass: 0.75,
    stiffness: 0.66,
    maxBendVisual: 0.38,
    taperSharpness: 0.95,
    baseGripBonus: -0.005,
    airGlideBonus: 1.2,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.1, y: -1.4 },
      { x: 8.1, y: -1.4 },
      { x: 8.1, y: 1.4 },
      { x: -8.1, y: 1.4 }
    ],
    palette: {
      fillRgba: 'rgba(92, 224, 255, 0.50)',
      fillFlippedRgba: 'rgba(64, 185, 224, 0.56)',
      strokeColor: 'rgba(215, 250, 255, 0.94)',
      markingColor: 'rgba(245, 255, 255, 0.90)',
      bevelHighlight: 'rgba(255, 255, 255, 0.44)'
    }
  },

  set_square_30_60: {
    id: 'set_square_30_60',
    name: '30°/60° 三角定規',
    badge: '偏心スピン・鋭角',
    summary: '直角寄りに重心が偏った三角形。鋭角の頂点で相手を引っ掛け、猛烈な回転アタックを繰り出す。',
    pricePt: 400,
    shapeKind: 'triangle',
    length: 15.6,
    width: 9.0,
    thickness: 0.30,
    mass: 1.14,
    stiffness: 1.12,
    maxBendVisual: 0.18,
    taperSharpness: 0.82,
    baseGripBonus: 0.01,
    airGlideBonus: 0.0,
    comOffset: { x: -1.2, y: -0.8 },
    localPolygon: [
      { x: -5.2, y: -3.0 },
      { x: 10.4, y: -3.0 },
      { x: -5.2, y: 6.0 }
    ],
    palette: {
      fillRgba: 'rgba(38, 210, 165, 0.56)',
      fillFlippedRgba: 'rgba(24, 168, 132, 0.62)',
      strokeColor: 'rgba(195, 255, 238, 0.94)',
      markingColor: 'rgba(236, 255, 248, 0.90)',
      bevelHighlight: 'rgba(255, 255, 255, 0.34)'
    }
  },

  protractor_180: {
    id: 'protractor_180',
    name: '半円クリア分度器',
    badge: '受け流し・カーブ',
    summary: '滑らかな円弧エッジが相手の直撃を受け流す。偏心重心により独特のカーブ軌道を描いて側面を突く。',
    pricePt: 550,
    shapeKind: 'semicircle',
    length: 13.6,
    width: 6.8,
    thickness: 0.26,
    mass: 0.98,
    stiffness: 1.04,
    maxBendVisual: 0.20,
    taperSharpness: 0.78,
    baseGripBonus: 0.0,
    airGlideBonus: 0.6,
    comOffset: { x: 0, y: -0.55 },
    localPolygon: buildProtractorPolygon(6.8, 0),
    palette: {
      fillRgba: 'rgba(162, 118, 255, 0.56)',
      fillFlippedRgba: 'rgba(128, 86, 218, 0.62)',
      strokeColor: 'rgba(228, 210, 255, 0.94)',
      markingColor: 'rgba(248, 242, 255, 0.90)',
      bevelHighlight: 'rgba(255, 255, 255, 0.36)'
    }
  },

  wooden_classic: {
    id: 'wooden_classic',
    name: '竹製クラシック定規',
    badge: '耐風・高安定',
    summary: '程よい重量とコシを持つ天然竹定規。横風に流されにくく、正面衝突でも押し負けにくい堅実モデル。',
    pricePt: 750,
    shapeKind: 'rect',
    length: 16.5,
    width: 3.2,
    thickness: 0.34,
    mass: 1.48,
    stiffness: 1.32,
    maxBendVisual: 0.16,
    taperSharpness: 0.65,
    baseGripBonus: 0.025,
    airGlideBonus: 0.0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.25, y: -1.6 },
      { x: 8.25, y: -1.6 },
      { x: 8.25, y: 1.6 },
      { x: -8.25, y: 1.6 }
    ],
    palette: {
      fillRgba: 'rgba(222, 178, 106, 0.94)',
      fillFlippedRgba: 'rgba(188, 145, 78, 0.95)',
      strokeColor: 'rgba(255, 232, 182, 0.96)',
      markingColor: 'rgba(58, 34, 14, 0.92)',
      bevelHighlight: 'rgba(255, 245, 215, 0.42)',
      isWoodGrain: true
    }
  },

  carbon_aero: {
    id: 'carbon_aero',
    name: 'カーボンエアロ定規',
    badge: '超滑走・高反発',
    summary: '鏡面底面と高弾性カーボンを組み合わせた競技用定規。エアクッションが低速まで持続し鋭く突き刺さる。',
    pricePt: 1200,
    shapeKind: 'rect',
    length: 16.6,
    width: 3.0,
    thickness: 0.24,
    mass: 1.28,
    stiffness: 1.18,
    maxBendVisual: 0.22,
    taperSharpness: 0.92,
    baseGripBonus: -0.008,
    airGlideBonus: 3.4,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.3, y: -1.5 },
      { x: 8.3, y: -1.5 },
      { x: 8.3, y: 1.5 },
      { x: -8.3, y: 1.5 }
    ],
    palette: {
      fillRgba: 'rgba(34, 42, 56, 0.92)',
      fillFlippedRgba: 'rgba(24, 30, 42, 0.94)',
      strokeColor: 'rgba(82, 225, 255, 0.96)',
      markingColor: 'rgba(130, 238, 255, 0.92)',
      bevelHighlight: 'rgba(120, 230, 255, 0.35)',
      isCarbonWeave: true
    }
  },

  heavy_aluminum: {
    id: 'heavy_aluminum',
    name: 'アルミ重戦車定規',
    badge: '超重量・防滑ラバー',
    summary: '圧倒的質量と底面ラバー帯を備える最強の重戦車。敵の体当たりを微動だにせず受け止め、一撃で粉砕する。',
    pricePt: 1800,
    shapeKind: 'rect',
    length: 16.8,
    width: 3.4,
    thickness: 0.40,
    mass: 2.15,
    stiffness: 1.80,
    maxBendVisual: 0.10,
    taperSharpness: 0.60,
    baseGripBonus: 0.062,
    airGlideBonus: 0.0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.4, y: -1.7 },
      { x: 8.4, y: -1.7 },
      { x: 8.4, y: 1.7 },
      { x: -8.4, y: 1.7 }
    ],
    palette: {
      fillRgba: 'rgba(196, 208, 224, 0.94)',
      fillFlippedRgba: 'rgba(148, 160, 176, 0.95)',
      strokeColor: 'rgba(242, 248, 255, 0.98)',
      markingColor: 'rgba(28, 34, 46, 0.92)',
      bevelHighlight: 'rgba(255, 255, 255, 0.60)',
      hasRubberStrip: true
    }
  }
};

export const RULER_CATALOG_ORDER: ReadonlyArray<RulerSpecId> = [
  'plastic_15cm',
  'thin_pet_15cm',
  'set_square_30_60',
  'protractor_180',
  'wooden_classic',
  'carbon_aero',
  'heavy_aluminum'
];

/**
 * 所有者（PLAYER / CPU）に応じて視認しやすいエッジ・カラーオーバーライドを解決する
 */
export function resolveRulerPalette(
  spec: RulerSpec,
  owner: 'PLAYER' | 'CPU'
): RulerSpec['palette'] {
  if (owner === 'PLAYER') {
    // プレイヤー側は各定規の固有素材感を活かしつつシアンブルー系の爽やかなリムで自機と一目で分かるようにする
    if (spec.id === 'wooden_classic' || spec.id === 'carbon_aero' || spec.id === 'heavy_aluminum') {
      return {
        ...spec.palette,
        strokeColor: 'rgba(110, 225, 255, 0.98)'
      };
    }
    return spec.palette;
  }

  // CPU側は暖色・ライバルカラーを基調にして敵味方の識別性を高める
  if (spec.id === 'plastic_15cm') {
    return {
      fillRgba: 'rgba(255, 112, 48, 0.58)',
      fillFlippedRgba: 'rgba(214, 82, 28, 0.64)',
      strokeColor: 'rgba(255, 212, 185, 0.94)',
      markingColor: 'rgba(255, 245, 236, 0.90)',
      bevelHighlight: 'rgba(255, 255, 255, 0.36)'
    };
  }
  if (spec.id === 'thin_pet_15cm') {
    return {
      fillRgba: 'rgba(255, 88, 132, 0.54)',
      fillFlippedRgba: 'rgba(215, 62, 102, 0.60)',
      strokeColor: 'rgba(255, 205, 220, 0.94)',
      markingColor: 'rgba(255, 242, 246, 0.90)',
      bevelHighlight: 'rgba(255, 255, 255, 0.42)'
    };
  }
  if (spec.id === 'protractor_180') {
    return {
      fillRgba: 'rgba(255, 182, 38, 0.56)',
      fillFlippedRgba: 'rgba(218, 146, 20, 0.62)',
      strokeColor: 'rgba(255, 238, 185, 0.94)',
      markingColor: 'rgba(255, 250, 230, 0.90)',
      bevelHighlight: 'rgba(255, 255, 255, 0.36)'
    };
  }
  return {
    ...spec.palette,
    strokeColor: 'rgba(255, 168, 112, 0.96)'
  };
}

/**
 * 障害物スペックマスターデータ（フローティング説明文付き）
 */
export const OBSTACLE_SPECS: Record<ObstacleKind, ObstacleSpec> = {
  water_bottle: {
    kind: 'water_bottle',
    name: '冷たいステンレス水筒',
    badge: '不動・結露発生源',
    summary: 'ぶつかっても動かない重障害物。風を遮り、風下の机面に強力な『結露（水膜吸着）ゾーン』を作り出す。',
    radius: 3.6,
    heightZ: 6.5,
    mass: 0,
    restitution: 0.35,
    friction: 0.45
  },
  eraser: {
    kind: 'eraser',
    name: 'プラスチック消しゴム',
    badge: '高反発バンパー',
    summary: '定規が当たるとボヨンと大きく跳ね返す弾性障害物。強い衝撃を受けると少しずつ位置がズレる。',
    sizeX: 5.4,
    sizeY: 2.5,
    heightZ: 1.3,
    mass: 1.85,
    restitution: 0.74,
    friction: 0.68
  }
};
