import type { CapSpecId, PencilSpecId, RulerSkinId, RulerSpecId } from '../data/StationeryCatalog';

export interface PlayerProfileState {
  readonly points: number;
  readonly unlockedStage: number;
  readonly clearedStages: ReadonlyArray<number>;
  readonly ownedRulers: ReadonlyArray<RulerSpecId>;
  readonly ownedSkins: ReadonlyArray<RulerSkinId>;
  readonly ownedPencils: ReadonlyArray<PencilSpecId>;
  readonly ownedCaps: ReadonlyArray<CapSpecId>;
  readonly equippedRulerId: RulerSpecId;
  readonly equippedSkinId: RulerSkinId;
  readonly equippedPencilId: PencilSpecId;
  readonly equippedCapId: CapSpecId;
  readonly tutorialSeen: boolean;
  /** 図解オーバーレイで紹介済みの空間ギミック */
  readonly seenGimmicks: ReadonlyArray<string>;
}

const PROFILE_STORAGE_KEY = 'ruler_flick_master_profile_v2';

/**
 * 所持PT・所持品・表面デザインスキン・装備マイセットの永続化ストア
 */
export class PlayerProfileStore {
  private state: PlayerProfileState;

  public constructor(private readonly maxStages = 25) {
    this.state = this.load();
  }

  public getState(): PlayerProfileState {
    return this.state;
  }

  public update(updater: (prev: PlayerProfileState) => PlayerProfileState): PlayerProfileState {
    this.state = updater(this.state);
    this.save();
    return this.state;
  }

  private defaultState(): PlayerProfileState {
    return {
      points: 120,
      unlockedStage: 1,
      clearedStages: [],
      ownedRulers: ['acrylic_15cm'],
      ownedSkins: ['skin_clear_blue'],
      ownedPencils: ['pencil_hb'],
      ownedCaps: ['cap_clear'],
      equippedRulerId: 'acrylic_15cm',
      equippedSkinId: 'skin_clear_blue',
      equippedPencilId: 'pencil_hb',
      equippedCapId: 'cap_clear',
      tutorialSeen: false,
      seenGimmicks: []
    };
  }

  private load(): PlayerProfileState {
    const def = this.defaultState();
    try {
      const storage = (globalThis as { localStorage?: Storage }).localStorage;
      if (!storage) return def;
      const raw = storage.getItem(PROFILE_STORAGE_KEY);
      if (!raw) return def;
      const p = JSON.parse(raw) as Partial<PlayerProfileState>;
      return {
        points: typeof p.points === 'number' && p.points >= 0 ? Math.floor(p.points) : def.points,
        unlockedStage:
          typeof p.unlockedStage === 'number' ? Math.max(1, Math.min(this.maxStages, Math.floor(p.unlockedStage))) : 1,
        clearedStages: Array.isArray(p.clearedStages) ? p.clearedStages : [],
        ownedRulers: Array.isArray(p.ownedRulers) && p.ownedRulers.length > 0 ? p.ownedRulers : def.ownedRulers,
        ownedSkins: Array.isArray(p.ownedSkins) && p.ownedSkins.length > 0 ? p.ownedSkins : def.ownedSkins,
        ownedPencils: Array.isArray(p.ownedPencils) && p.ownedPencils.length > 0 ? p.ownedPencils : def.ownedPencils,
        ownedCaps: Array.isArray(p.ownedCaps) && p.ownedCaps.length > 0 ? p.ownedCaps : def.ownedCaps,
        equippedRulerId: p.equippedRulerId ?? def.equippedRulerId,
        equippedSkinId: p.equippedSkinId ?? def.equippedSkinId,
        equippedPencilId: p.equippedPencilId ?? def.equippedPencilId,
        equippedCapId: p.equippedCapId ?? def.equippedCapId,
        tutorialSeen: Boolean(p.tutorialSeen),
        seenGimmicks: Array.isArray(p.seenGimmicks) ? p.seenGimmicks : []
      };
    } catch {
      return def;
    }
  }

  private save(): void {
    try {
      const storage = (globalThis as { localStorage?: Storage }).localStorage;
      storage?.setItem(PROFILE_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ストレージ容量制限時もインメモリ状態で続行
    }
  }
}
