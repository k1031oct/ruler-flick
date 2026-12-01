/**
 * 定規および机上障害物の3D形状・物理スペック定義モジュール
 * ワールド単位系: 1 unit = 1 cm (描画論理基準 10 px 相当), Z軸上向き右手系
 */

export type RulerSpecId =
  | 'plastic_15cm'
  | 'thin_pet_15cm'
  | 'set_square_30_60'
  | 'protractor_180'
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
 * 定規の物理・形状・描画特性スペック
 */
export interface RulerSpec {
  readonly id: RulerSpecId;
  readonly shapeKind: RulerShapeKind;
  /** 外形バウンディング幅 (X方向ローカル長, cm) */
  readonly length: number;
  /** 外形バウンディング奥行 (Y方向ローカル幅, cm) */
  readonly width: number;
  /** 実効物理厚み (Z方向, cm) */
  readonly thickness: number;
  /** 質量 (相対kgスケール) */
  readonly mass: number;
  /** 弾性曲げ剛性係数 k (チャージ時のしなりにくさ・反発エネルギー係数) */
  readonly stiffness: number;
  /** 最大しなり許容比 (0..1) */
  readonly maxBendVisual: number;
  /** テーパー（斜めエッジ）の潜り込み鋭さ係数 (0..1) */
  readonly taperSharpness: number;
  /** 底面ラバー等の固有摩擦加算値 (アルミ定規の滑り止め等) */
  readonly baseGripBonus: number;
  /** ローカル重心オフセット (幾何中心からのズレ, cm) */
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
  };
}

/**
 * 机上の立体障害物タイプ
 */
export type ObstacleKind = 'water_bottle' | 'eraser';

export interface ObstacleSpec {
  readonly kind: ObstacleKind;
  /** 円柱または矩形の寸法 (cm) */
  readonly radius?: number;
  readonly sizeX?: number;
  readonly sizeY?: number;
  readonly heightZ: number;
  readonly mass: number;
  readonly restitution: number;
  readonly friction: number;
}

/**
 * 半円分度器のローカル頂点列を生成する（重心オフセット考慮済み）
 */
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
 * 全5種類の定規スペックマスターデータ
 */
export const RULER_SPECS: Record<RulerSpecId, RulerSpec> = {
  plastic_15cm: {
    id: 'plastic_15cm',
    shapeKind: 'rect',
    length: 16.0,
    width: 3.1,
    thickness: 0.28,
    mass: 1.0,
    stiffness: 1.0,
    maxBendVisual: 0.24,
    taperSharpness: 0.72,
    baseGripBonus: 0.0,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.0, y: -1.55 },
      { x: 8.0, y: -1.55 },
      { x: 8.0, y: 1.55 },
      { x: -8.0, y: 1.55 }
    ],
    palette: {
      fillRgba: 'rgba(56, 168, 255, 0.56)',
      fillFlippedRgba: 'rgba(42, 132, 218, 0.62)',
      strokeColor: 'rgba(195, 236, 255, 0.92)',
      markingColor: 'rgba(240, 250, 255, 0.88)',
      bevelHighlight: 'rgba(255, 255, 255, 0.35)'
    }
  },

  thin_pet_15cm: {
    id: 'thin_pet_15cm',
    shapeKind: 'rect',
    length: 16.2,
    width: 2.8,
    thickness: 0.20,
    mass: 0.72,
    stiffness: 0.68,
    maxBendVisual: 0.38,
    taperSharpness: 0.94,
    baseGripBonus: -0.005,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.1, y: -1.4 },
      { x: 8.1, y: -1.4 },
      { x: 8.1, y: 1.4 },
      { x: -8.1, y: 1.4 }
    ],
    palette: {
      fillRgba: 'rgba(255, 132, 48, 0.52)',
      fillFlippedRgba: 'rgba(220, 98, 28, 0.58)',
      strokeColor: 'rgba(255, 218, 175, 0.92)',
      markingColor: 'rgba(255, 245, 232, 0.88)',
      bevelHighlight: 'rgba(255, 255, 255, 0.40)'
    }
  },

  set_square_30_60: {
    id: 'set_square_30_60',
    shapeKind: 'triangle',
    length: 15.6,
    width: 9.0,
    thickness: 0.30,
    mass: 1.12,
    stiffness: 1.15,
    maxBendVisual: 0.18,
    taperSharpness: 0.80,
    baseGripBonus: 0.01,
    // 直角頂点 (-5.2, -3.0) 寄りに重心が位置する三角形（重心原点の頂点座標）
    comOffset: { x: -1.2, y: -0.8 },
    localPolygon: [
      { x: -5.2, y: -3.0 },
      { x: 10.4, y: -3.0 },
      { x: -5.2, y: 6.0 }
    ],
    palette: {
      fillRgba: 'rgba(38, 210, 165, 0.54)',
      fillFlippedRgba: 'rgba(24, 168, 132, 0.60)',
      strokeColor: 'rgba(195, 255, 238, 0.92)',
      markingColor: 'rgba(236, 255, 248, 0.88)',
      bevelHighlight: 'rgba(255, 255, 255, 0.32)'
    }
  },

  protractor_180: {
    id: 'protractor_180',
    shapeKind: 'semicircle',
    length: 13.6,
    width: 6.8,
    thickness: 0.26,
    mass: 0.95,
    stiffness: 1.05,
    maxBendVisual: 0.20,
    taperSharpness: 0.78,
    baseGripBonus: 0.0,
    comOffset: { x: 0, y: -0.55 },
    localPolygon: buildProtractorPolygon(6.8, 0),
    palette: {
      fillRgba: 'rgba(255, 185, 42, 0.55)',
      fillFlippedRgba: 'rgba(218, 148, 22, 0.60)',
      strokeColor: 'rgba(255, 238, 185, 0.92)',
      markingColor: 'rgba(255, 250, 230, 0.88)',
      bevelHighlight: 'rgba(255, 255, 255, 0.35)'
    }
  },

  heavy_aluminum: {
    id: 'heavy_aluminum',
    shapeKind: 'rect',
    length: 16.8,
    width: 3.4,
    thickness: 0.40,
    mass: 2.15,
    stiffness: 1.85,
    maxBendVisual: 0.09,
    taperSharpness: 0.58,
    baseGripBonus: 0.065,
    comOffset: { x: 0, y: 0 },
    localPolygon: [
      { x: -8.4, y: -1.7 },
      { x: 8.4, y: -1.7 },
      { x: 8.4, y: 1.7 },
      { x: -8.4, y: 1.7 }
    ],
    palette: {
      fillRgba: 'rgba(196, 206, 220, 0.92)',
      fillFlippedRgba: 'rgba(148, 158, 172, 0.94)',
      strokeColor: 'rgba(242, 248, 255, 0.96)',
      markingColor: 'rgba(32, 38, 48, 0.90)',
      bevelHighlight: 'rgba(255, 255, 255, 0.58)',
      hasRubberStrip: true
    }
  }
};

/**
 * プレイヤー・CPUの標準カラーオーバーライドを適用したパレットを返す
 */
export function resolveRulerPalette(
  spec: RulerSpec,
  owner: 'PLAYER' | 'CPU'
): RulerSpec['palette'] {
  if (owner === 'PLAYER') {
    return RULER_SPECS.plastic_15cm.palette;
  }
  if (spec.id === 'plastic_15cm') {
    // Stage 1 CPU用クリアオレンジ定規
    return {
      fillRgba: 'rgba(255, 118, 52, 0.58)',
      fillFlippedRgba: 'rgba(214, 88, 32, 0.64)',
      strokeColor: 'rgba(255, 212, 185, 0.92)',
      markingColor: 'rgba(255, 245, 236, 0.88)',
      bevelHighlight: 'rgba(255, 255, 255, 0.36)'
    };
  }
  return spec.palette;
}

/**
 * 障害物スペックマスターデータ
 */
export const OBSTACLE_SPECS: Record<ObstacleKind, ObstacleSpec> = {
  water_bottle: {
    kind: 'water_bottle',
    radius: 3.6,
    heightZ: 6.5,
    mass: 0, // 固定または超重量の冷たい水筒
    restitution: 0.35,
    friction: 0.45
  },
  eraser: {
    kind: 'eraser',
    sizeX: 5.4,
    sizeY: 2.5,
    heightZ: 1.3,
    mass: 1.85, // 強い衝突でわずかに動く弾性消しゴム
    restitution: 0.72,
    friction: 0.68
  }
};
