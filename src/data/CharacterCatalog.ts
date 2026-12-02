import type { Loadout, ObstacleKind, RulerSkinId, RulerSpecId } from './StationeryCatalog';

export type AiPersonaStyle = 'balanced' | 'fortress' | 'blitz_spin' | 'sniper' | 'tank_boss';

export interface NpcCharacterDef {
  readonly id: string;
  readonly name: string;
  readonly tauntQuote: string;
  readonly level: number;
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
    name: '宿題忘れたケンタ',
    tauntQuote: '「ノート見せてくれたら手加減してやるよ」',
    level: 1,
    persona: 'balanced',
    rulerId: 'acrylic_15cm',
    skinId: 'skin_neon_yellow',
    preferredDraft: 'mono_eraser',
    avatar: { bgHex: '#3b82f6', hairHex: '#4b3621', expression: 'grin' }
  },
  npc_class_rep: {
    id: 'npc_class_rep',
    name: '内申点ガチ勢の委員長',
    tauntQuote: '「先生に言いつける前に机から落としてあげる」',
    level: 2,
    persona: 'fortress',
    rulerId: 'bamboo_30cm',
    skinId: 'skin_grid_graph',
    preferredDraft: 'water_dropper',
    avatar: { bgHex: '#10b981', hairHex: '#1e293b', hasGlasses: true, expression: 'calm' }
  },
  npc_comb_weirdo: {
    id: 'npc_comb_weirdo',
    name: '前髪命のクシ男',
    tauntQuote: '「俺のコームに絡まったら一緒に道連れだぜ」',
    level: 3,
    persona: 'blitz_spin',
    rulerId: 'plastic_comb',
    skinId: 'skin_sticker_bomb',
    preferredDraft: 'rolling_pencil',
    avatar: { bgHex: '#ec4899', hairHex: '#312e81', expression: 'grin' }
  },
  npc_triangle_ace: {
    id: 'npc_triangle_ace',
    name: '彫刻刀で机を掘る男',
    tauntQuote: '「鋭角60度の痛み、思い知らせてやる」',
    level: 4,
    persona: 'blitz_spin',
    rulerId: 'set_square_60',
    skinId: 'skin_sticker_bomb',
    preferredDraft: 'triangle_clip',
    avatar: { bgHex: '#ef4444', hairHex: '#b91c1c', hasBandana: true, expression: 'grin' }
  },
  npc_speed_queen: {
    id: 'npc_speed_queen',
    name: '静電気のサユリ',
    tauntQuote: '「下敷きで擦った髪の毛、見たい？」',
    level: 5,
    persona: 'sniper',
    rulerId: 'pet_shitajiki',
    skinId: 'skin_cosmic_holo',
    preferredDraft: 'boost_sheet',
    avatar: { bgHex: '#8b5cf6', hairHex: '#6d28d9', expression: 'focus' }
  },
  npc_spin_senpai: {
    id: 'npc_spin_senpai',
    name: '留年疑惑の竜巻先輩',
    tauntQuote: '「ストーブで反らせた黄金の回転を見ろ」',
    level: 6,
    persona: 'blitz_spin',
    rulerId: 'warped_vintage',
    skinId: 'skin_retro_wood',
    preferredDraft: 'triangle_clip',
    avatar: { bgHex: '#06b6d4', hairHex: '#0f172a', hasBandana: true, expression: 'focus' }
  },
  npc_science_doc: {
    id: 'npc_science_doc',
    name: '白衣を洗わない理科係',
    tauntQuote: '「その薬品スポット、実は昨日の給食の汁だ」',
    level: 7,
    persona: 'fortress',
    rulerId: 'dual_alumi_draft',
    skinId: 'skin_grid_graph',
    preferredDraft: 'water_dropper',
    avatar: { bgHex: '#14b8a6', hairHex: '#cbd5e1', hasGlasses: true, expression: 'stern' }
  },
  npc_iron_king: {
    id: 'npc_iron_king',
    name: '生徒会・重戦車アルミ番長',
    tauntQuote: '「放課後の教室に、定規は一本あればいい」',
    level: 8,
    persona: 'tank_boss',
    rulerId: 'heavy_aluminum',
    skinId: 'skin_gold_foil',
    preferredDraft: 'mono_eraser',
    avatar: { bgHex: '#eab308', hairHex: '#18181b', hasCrown: true, expression: 'stern' }
  }
};

export function npcLoadout(npc: NpcCharacterDef): Loadout {
  const l = npc.level;
  return {
    rulerId: npc.rulerId,
    skinId: npc.skinId,
    pencilId: l >= 7 ? 'spork_school' : l >= 5 ? 'pencil_rocket' : l >= 3 ? 'pencil_mech' : 'pencil_6b',
    capId: l >= 8 ? 'compass_needle' : l >= 6 ? 'cap_eraser_top' : l >= 4 ? 'cap_metal_bullet' : 'cap_rubber'
  };
}
