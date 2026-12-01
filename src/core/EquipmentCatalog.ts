/**
 * 鉛筆（5種）および鉛筆キャップ（5種）のショップカタログ・物理補正・外観定義
 */

export type PencilSpecId =
  | 'pencil_hb_yellow'
  | 'pencil_2b_green'
  | 'pencil_red_blue'
  | 'pencil_mechanical'
  | 'pencil_gold_master';

export type CapSpecId =
  | 'cap_clear_std'
  | 'cap_rubber_grip'
  | 'cap_metal_bullet'
  | 'cap_spring_hopper'
  | 'cap_prism_crown';

export interface PencilSpec {
  readonly id: PencilSpecId;
  readonly name: string;
  readonly badge: string;
  readonly summary: string;
  readonly pricePt: number;
  /** 発射方向ガイドラインの長さ倍率 */
  readonly aimGuideScale: number;
  /** 偏心押し付け時の回転スピントルク倍率 */
  readonly spinTorqueScale: number;
  /** 発射初速パワー倍率 */
  readonly powerScale: number;
  /** 勝利時の獲得ポイント倍率ボーナス */
  readonly winPointBonusScale: number;
  /** 描画スタイル */
  readonly style: {
    readonly bodyMain: string;
    readonly bodyHighlight: string;
    readonly bodyShadow: string;
    readonly bodySecondary?: string; // 赤青鉛筆用
    readonly ferruleColor: string;
    readonly eraserColor: string;
    readonly isMechanical?: boolean;
  };
}

export interface CapSpec {
  readonly id: CapSpecId;
  readonly name: string;
  readonly badge: string;
  readonly summary: string;
  readonly pricePt: number;
  /** 最大しなりチャージ上限倍率 */
  readonly maxChargeScale: number;
  /** 水平弾き初速倍率 */
  readonly powerScale: number;
  /** 垂直Zホップ（乗り上げ力）倍率 */
  readonly hopZScale: number;
  /** 描画スタイル */
  readonly style: {
    readonly fillRgba: string;
    readonly strokeColor: string;
    readonly ribColor: string;
    readonly isRainbowTension?: boolean;
  };
}

export const PENCIL_SPECS: Record<PencilSpecId, PencilSpec> = {
  pencil_hb_yellow: {
    id: 'pencil_hb_yellow',
    name: '標準六角HB鉛筆',
    badge: '初期装備',
    summary: '教室でおなじみの黄色い六角鉛筆。クセがなく素直に力を伝える基本軸。',
    pricePt: 0,
    aimGuideScale: 1.0,
    spinTorqueScale: 1.0,
    powerScale: 1.0,
    winPointBonusScale: 1.0,
    style: {
      bodyMain: '#e5a922',
      bodyHighlight: '#f7c844',
      bodyShadow: '#bd8312',
      ferruleColor: '#cfd6de',
      eraserColor: '#e06363'
    }
  },

  pencil_2b_green: {
    id: 'pencil_2b_green',
    name: '濃緑2Bかきかた鉛筆',
    badge: '予測線 +35%',
    summary: 'しっとり安定した押し心地の濃緑2B鉛筆。発射予測ガイドラインが 35% 長く表示され狙いやすい。',
    pricePt: 200,
    aimGuideScale: 1.35,
    spinTorqueScale: 1.02,
    powerScale: 1.03,
    winPointBonusScale: 1.0,
    style: {
      bodyMain: '#1f7a4c',
      bodyHighlight: '#2ea368',
      bodyShadow: '#135232',
      ferruleColor: '#d4af37',
      eraserColor: '#f2ece1'
    }
  },

  pencil_red_blue: {
    id: 'pencil_red_blue',
    name: '赤青丸軸鉛筆',
    badge: 'スピン +18%',
    summary: '半分が赤・半分が青の伝統丸軸鉛筆。定規の端を押さえた際のスピン回転トルクが 18% 強化される。',
    pricePt: 450,
    aimGuideScale: 1.15,
    spinTorqueScale: 1.18,
    powerScale: 1.05,
    winPointBonusScale: 1.0,
    style: {
      bodyMain: '#d9383a',
      bodyHighlight: '#f25c5e',
      bodyShadow: '#9e2224',
      bodySecondary: '#2864c4',
      ferruleColor: '#c0c8d0',
      eraserColor: '#d9383a'
    }
  },

  pencil_mechanical: {
    id: 'pencil_mechanical',
    name: '製図用メタルシャーペン',
    badge: '初速+10%・精密',
    summary: 'ローレット金属グリップを備えた製図用シャープ。剛性が高く初速 +10% ＆予測ガイド +50% 延長。',
    pricePt: 900,
    aimGuideScale: 1.50,
    spinTorqueScale: 1.08,
    powerScale: 1.10,
    winPointBonusScale: 1.05,
    style: {
      bodyMain: '#363e4a',
      bodyHighlight: '#566275',
      bodyShadow: '#1f242d',
      ferruleColor: '#9aa6b8',
      eraserColor: '#70c8ff',
      isMechanical: true
    }
  },

  pencil_gold_master: {
    id: 'pencil_gold_master',
    name: '黄金の覇者鉛筆',
    badge: '獲得PT +20%',
    summary: '伝説の定規王が愛用した純金調モデル。初速 +12%・スピン +12% に加え、勝利獲得ポイントが 20% 増加！',
    pricePt: 1600,
    aimGuideScale: 1.55,
    spinTorqueScale: 1.12,
    powerScale: 1.12,
    winPointBonusScale: 1.20,
    style: {
      bodyMain: '#d4a017',
      bodyHighlight: '#ffe066',
      bodyShadow: '#996f08',
      ferruleColor: '#fff2b2',
      eraserColor: '#ff4d6d'
    }
  }
};

export const PENCIL_CATALOG_ORDER: ReadonlyArray<PencilSpecId> = [
  'pencil_hb_yellow',
  'pencil_2b_green',
  'pencil_red_blue',
  'pencil_mechanical',
  'pencil_gold_master'
];

export const CAP_SPECS: Record<CapSpecId, CapSpec> = {
  cap_clear_std: {
    id: 'cap_clear_std',
    name: '標準クリアキャップ',
    badge: '初期装備',
    summary: '半透明プラスチックの定番えんぴつキャップ。軽快な「パシッ！」という弾き感を生む。',
    pricePt: 0,
    maxChargeScale: 1.0,
    powerScale: 1.0,
    hopZScale: 1.0,
    style: {
      fillRgba: 'rgba(175, 228, 255, 0.56)',
      strokeColor: 'rgba(225, 248, 255, 0.94)',
      ribColor: 'rgba(255, 255, 255, 0.55)'
    }
  },

  cap_rubber_grip: {
    id: 'cap_rubber_grip',
    name: 'ラバーグリップキャップ',
    badge: 'しなり上限 +14%',
    summary: '弾力のある蛍光グリーンラバー製。定規表面で滑りにくく、最大しなりチャージ上限が 14% アップ。',
    pricePt: 220,
    maxChargeScale: 1.14,
    powerScale: 1.04,
    hopZScale: 1.05,
    style: {
      fillRgba: 'rgba(82, 235, 148, 0.65)',
      strokeColor: 'rgba(205, 255, 225, 0.95)',
      ribColor: 'rgba(255, 255, 255, 0.60)'
    }
  },

  cap_metal_bullet: {
    id: 'cap_metal_bullet',
    name: 'アルミバレットキャップ',
    badge: '弾き初速 +16%',
    summary: '削り出し軽合金の弾丸型キャップ。縁を越えた瞬間の解放が鋭く、水平発射初速が 16% アップ！',
    pricePt: 520,
    maxChargeScale: 1.05,
    powerScale: 1.16,
    hopZScale: 0.95,
    style: {
      fillRgba: 'rgba(198, 212, 232, 0.86)',
      strokeColor: 'rgba(245, 250, 255, 0.98)',
      ribColor: 'rgba(110, 130, 155, 0.75)'
    }
  },

  cap_spring_hopper: {
    id: 'cap_spring_hopper',
    name: '肉厚バウンドキャップ',
    badge: 'Zホップ +35%',
    summary: '先端が肉厚クッション構造のオレンジキャップ。解放時の垂直跳ね上がりが強く、相手や障害物へ乗り上げやすい。',
    pricePt: 880,
    maxChargeScale: 1.10,
    powerScale: 1.08,
    hopZScale: 1.35,
    style: {
      fillRgba: 'rgba(255, 142, 68, 0.68)',
      strokeColor: 'rgba(255, 225, 195, 0.96)',
      ribColor: 'rgba(255, 245, 230, 0.65)'
    }
  },

  cap_prism_crown: {
    id: 'cap_prism_crown',
    name: 'プリズムクリスタルキャップ',
    badge: '全強化・虹色',
    summary: '多面カットの特製クリスタルキャップ。初速 +15%・しなり +12%・ホップ +20% を誇る最高峰モデル。',
    pricePt: 1500,
    maxChargeScale: 1.12,
    powerScale: 1.15,
    hopZScale: 1.20,
    style: {
      fillRgba: 'rgba(225, 165, 255, 0.64)',
      strokeColor: 'rgba(255, 240, 255, 0.98)',
      ribColor: 'rgba(140, 245, 255, 0.85)',
      isRainbowTension: true
    }
  }
};

export const CAP_CATALOG_ORDER: ReadonlyArray<CapSpecId> = [
  'cap_clear_std',
  'cap_rubber_grip',
  'cap_metal_bullet',
  'cap_spring_hopper',
  'cap_prism_crown'
];
