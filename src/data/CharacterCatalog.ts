import type { Loadout, ObstacleKind, RulerSkinId, RulerSpecId } from './StationeryCatalog';

/**
 * NPC のレベルに応じた鉛筆・キャップを含むマイセットを返す
 */
export function npcLoadout(npc: NpcCharacterDef): Loadout {
  const l = npc.level;
  return {
    rulerId: npc.rulerId,
    skinId: npc.skinId,
    pencilId: l >= 6 ? 'pencil_rocket' : l >= 4 ? 'pencil_mech' : l >= 2 ? 'pencil_6b' : 'pencil_hb',
    capId: l >= 7 ? 'cap_eraser_top' : l >= 5 ? 'cap_metal_bullet' : l >= 3 ? 'cap_rubber' : 'cap_clear'
  };
}

export type AiPersonaStyle = 'balanced' | 'fortress' | 'blitz_spin' | 'sniper' | 'tank_boss';

/**
 * 個性派NPCライバルキャラクター定義（プロシージャル顔アイコン属性＆思考クセ）
 */
export interface NpcCharacterDef {
  readonly id: string;
  readonly name: string;
  readonly level: number; // 1..8 (偏差ポイント計算の L_opponent に使用)
  readonly persona: AiPersonaStyle;
  readonly rulerId: RulerSpecId;
  readonly skinId: RulerSkinId;
  readonly preferredDraft: ObstacleKind;
  readonly avatar: {
    readonly bgHex: string;
    readonly hairHex: string;
    readonly hasGlasses?: boolean;
    readonly hasBandana?: boolean;
    readonly hasCrown?: boolean;
    readonly expression: 'calm' | 'grin' | 'focus' | 'stern';
  };
}

export const NPC_CHARACTERS: Record<string, NpcCharacterDef> = {
  npc_rookie: {
    id: 'npc_rookie',
    name: '隣の席のケンタ',
    level: 1,
    persona: 'balanced',
    rulerId: 'acrylic_15cm',
    skinId: 'skin_neon_yellow',
    preferredDraft: 'mono_eraser',
    avatar: { bgHex: '#3b82f6', hairHex: '#4b3621', expression: 'grin' }
  },
  npc_class_rep: {
    id: 'npc_class_rep',
    name: 'メガネ委員長',
    level: 2,
    persona: 'fortress',
    rulerId: 'bamboo_30cm',
    skinId: 'skin_grid_graph',
    preferredDraft: 'water_dropper',
    avatar: { bgHex: '#10b981', hairHex: '#1e293b', hasGlasses: true, expression: 'calm' }
  },
  npc_triangle_ace: {
    id: 'npc_triangle_ace',
    name: '特攻の三角使い',
    level: 3,
    persona: 'blitz_spin',
    rulerId: 'set_square_60',
    skinId: 'skin_sticker_bomb',
    preferredDraft: 'triangle_clip',
    avatar: { bgHex: '#ef4444', hairHex: '#b91c1c', hasBandana: true, expression: 'grin' }
  },
  npc_speed_queen: {
    id: 'npc_speed_queen',
    name: '下敷きスピードスター',
    level: 4,
    persona: 'sniper',
    rulerId: 'pet_shitajiki',
    skinId: 'skin_cosmic_holo',
    preferredDraft: 'boost_sheet',
    avatar: { bgHex: '#8b5cf6', hairHex: '#6d28d9', expression: 'focus' }
  },
  npc_curve_artist: {
    id: 'npc_curve_artist',
    name: '魔球の分度器師',
    level: 5,
    persona: 'sniper',
    rulerId: 'protractor_180',
    skinId: 'skin_neon_yellow',
    preferredDraft: 'rolling_pencil',
    avatar: { bgHex: '#f59e0b', hairHex: '#78350f', hasGlasses: true, expression: 'calm' }
  },
  npc_spin_senpai: {
    id: 'npc_spin_senpai',
    name: '古定規の竜巻先輩',
    level: 6,
    persona: 'blitz_spin',
    rulerId: 'warped_vintage',
    skinId: 'skin_retro_wood',
    preferredDraft: 'triangle_clip',
    avatar: { bgHex: '#06b6d4', hairHex: '#0f172a', hasBandana: true, expression: 'focus' }
  },
  npc_science_doc: {
    id: 'npc_science_doc',
    name: '理科室のマッド博士',
    level: 7,
    persona: 'fortress',
    rulerId: 'bamboo_30cm',
    skinId: 'skin_cosmic_holo',
    preferredDraft: 'water_dropper',
    avatar: { bgHex: '#14b8a6', hairHex: '#cbd5e1', hasGlasses: true, expression: 'stern' }
  },
  npc_iron_king: {
    id: 'npc_iron_king',
    name: '重戦車アルミ大将',
    level: 8,
    persona: 'tank_boss',
    rulerId: 'heavy_aluminum',
    skinId: 'skin_gold_foil',
    preferredDraft: 'mono_eraser',
    avatar: { bgHex: '#eab308', hairHex: '#18181b', hasCrown: true, expression: 'stern' }
  }
};
