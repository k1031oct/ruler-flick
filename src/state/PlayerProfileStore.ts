import type { CapSpecId, PencilSpecId, RulerSkinId, RulerSpecId } from '../data/StationeryCatalog';
import { SeriesProfileStore } from '../store/SeriesProfileStore';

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
  readonly seenGimmicks: ReadonlyArray<string>;
}

interface RulerFlickCustomSave {
  readonly ownedRulers: ReadonlyArray<RulerSpecId>;
  readonly ownedSkins: ReadonlyArray<RulerSkinId>;
  readonly ownedPencils: ReadonlyArray<PencilSpecId>;
  readonly ownedCaps: ReadonlyArray<CapSpecId>;
  readonly seenGimmicks: ReadonlyArray<string>;
}

const LEGACY_PROFILE_KEY = 'ruler_flick_master_profile_v2';

/**
 * RULER FLICK 用プロファイル永続化アダプタ
 * 裏側でシリーズ共通基盤 `SeriesProfileStore` (`4d_series_ruler-flick_save`) を駆動し、旧セーブも自動引き継ぎする
 */
export class PlayerProfileStore {
  private readonly seriesStore: SeriesProfileStore<RulerFlickCustomSave>;

  public constructor(maxStages = 25) {
    this.seriesStore = new SeriesProfileStore<RulerFlickCustomSave>({
      gameId: 'ruler-flick',
      initialPoints: 120,
      maxStages,
      defaultUnlockedIds: ['acrylic_15cm', 'skin_clear_blue', 'pencil_hb', 'cap_clear'],
      defaultEquippedMap: {
        RULERS: 'acrylic_15cm',
        SKINS: 'skin_clear_blue',
        PENCILS: 'pencil_hb',
        CAPS: 'cap_clear'
      },
      defaultCustom: {
        ownedRulers: ['acrylic_15cm'],
        ownedSkins: ['skin_clear_blue'],
        ownedPencils: ['pencil_hb'],
        ownedCaps: ['cap_clear'],
        seenGimmicks: []
      },
      legacyStorageKey: LEGACY_PROFILE_KEY,
      migrateLegacy: (raw) => {
        if (!raw || typeof raw !== 'object') return null;
        const p = raw as Partial<PlayerProfileState>;
        return {
          points: p.points ?? 120,
          unlockedStage: p.unlockedStage ?? 1,
          clearedStages: p.clearedStages ?? [],
          equippedMap: {
            RULERS: p.equippedRulerId ?? 'acrylic_15cm',
            SKINS: p.equippedSkinId ?? 'skin_clear_blue',
            PENCILS: p.equippedPencilId ?? 'pencil_hb',
            CAPS: p.equippedCapId ?? 'cap_clear'
          },
          settings: {
            muted: false,
            tutorialSeen: Boolean(p.tutorialSeen)
          },
          custom: {
            ownedRulers: p.ownedRulers?.length ? p.ownedRulers : ['acrylic_15cm'],
            ownedSkins: p.ownedSkins?.length ? p.ownedSkins : ['skin_clear_blue'],
            ownedPencils: p.ownedPencils?.length ? p.ownedPencils : ['pencil_hb'],
            ownedCaps: p.ownedCaps?.length ? p.ownedCaps : ['cap_clear'],
            seenGimmicks: p.seenGimmicks ?? []
          }
        };
      }
    });
  }

  public getSeriesStore(): SeriesProfileStore<RulerFlickCustomSave> {
    return this.seriesStore;
  }

  public getState(): PlayerProfileState {
    const rec = this.seriesStore.getState();
    return {
      points: rec.points,
      unlockedStage: rec.unlockedStage,
      clearedStages: rec.clearedStages,
      ownedRulers: rec.custom.ownedRulers,
      ownedSkins: rec.custom.ownedSkins,
      ownedPencils: rec.custom.ownedPencils,
      ownedCaps: rec.custom.ownedCaps,
      equippedRulerId: (rec.equippedMap.RULERS as RulerSpecId) ?? 'acrylic_15cm',
      equippedSkinId: (rec.equippedMap.SKINS as RulerSkinId) ?? 'skin_clear_blue',
      equippedPencilId: (rec.equippedMap.PENCILS as PencilSpecId) ?? 'pencil_hb',
      equippedCapId: (rec.equippedMap.CAPS as CapSpecId) ?? 'cap_clear',
      tutorialSeen: rec.settings.tutorialSeen,
      seenGimmicks: rec.custom.seenGimmicks
    };
  }

  public update(updater: (prev: PlayerProfileState) => PlayerProfileState): PlayerProfileState {
    const next = updater(this.getState());
    this.seriesStore.update((prevRec) => ({
      ...prevRec,
      points: next.points,
      unlockedStage: next.unlockedStage,
      clearedStages: next.clearedStages,
      unlockedIds: [
        ...next.ownedRulers,
        ...next.ownedSkins,
        ...next.ownedPencils,
        ...next.ownedCaps
      ],
      equippedMap: {
        RULERS: next.equippedRulerId,
        SKINS: next.equippedSkinId,
        PENCILS: next.equippedPencilId,
        CAPS: next.equippedCapId
      },
      settings: {
        ...prevRec.settings,
        tutorialSeen: next.tutorialSeen
      },
      custom: {
        ownedRulers: next.ownedRulers,
        ownedSkins: next.ownedSkins,
        ownedPencils: next.ownedPencils,
        ownedCaps: next.ownedCaps,
        seenGimmicks: next.seenGimmicks
      }
    }));
    return this.getState();
  }
}
