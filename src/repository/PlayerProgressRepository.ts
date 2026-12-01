import {
  sanitizeLoadout,
  type CapSpecId,
  type Loadout,
  type PencilSpecId,
  type RulerSkinId,
  type RulerSpecId,
  type StationeryCategory
} from '../data/StationeryCatalog';
import { PlayerProfileStore, type PlayerProfileState } from '../state/PlayerProfileStore';

/**
 * プレイヤー所持PT・文房具＆表面デザインスキン購入/着せ替え・ステージ進行を管理する Repository
 */
export class PlayerProgressRepository {
  private readonly store: PlayerProfileStore;

  public constructor(private readonly maxStages = 25) {
    this.store = new PlayerProfileStore(maxStages);
  }

  public getProfile(): PlayerProfileState {
    return this.store.getState();
  }

  public getActiveLoadout(): Loadout {
    const s = this.store.getState();
    return sanitizeLoadout({
      rulerId: s.equippedRulerId,
      skinId: s.equippedSkinId,
      pencilId: s.equippedPencilId,
      capId: s.equippedCapId
    });
  }

  public markTutorialSeen(): PlayerProfileState {
    return this.store.update((prev) => ({ ...prev, tutorialSeen: true }));
  }

  public recordWin(stageNumber: number, earnedPt: number): { profile: PlayerProfileState; actualDelta: number } {
    const gain = Math.max(0, Math.round(earnedPt));
    const profile = this.store.update((prev) => {
      const cleared = new Set(prev.clearedStages);
      if (stageNumber >= 1) cleared.add(stageNumber);
      const nextUnlocked =
        stageNumber >= 1 ? Math.min(this.maxStages, Math.max(prev.unlockedStage, stageNumber + 1)) : prev.unlockedStage;
      return {
        ...prev,
        points: prev.points + gain,
        unlockedStage: nextUnlocked,
        clearedStages: [...cleared].sort((a, b) => a - b)
      };
    });
    return { profile, actualDelta: gain };
  }

  public recordLoss(penaltyPt: number): { profile: PlayerProfileState; actualDelta: number } {
    const prevPts = this.store.getState().points;
    const nextPts = Math.max(0, prevPts - Math.max(0, Math.round(penaltyPt)));
    const actualDelta = nextPts - prevPts;
    const profile = this.store.update((prev) => ({ ...prev, points: nextPts }));
    return { profile, actualDelta };
  }

  public buyOrEquipItem(
    category: StationeryCategory,
    itemId: string,
    pricePt: number
  ): { success: boolean; purchased: boolean; profile: PlayerProfileState } {
    const cur = this.store.getState();

    if (category === 'RULERS') {
      const id = itemId as RulerSpecId;
      if (cur.ownedRulers.includes(id)) {
        return { success: true, purchased: false, profile: this.store.update((p) => ({ ...p, equippedRulerId: id })) };
      }
      if (cur.points < pricePt) return { success: false, purchased: false, profile: cur };
      return {
        success: true,
        purchased: true,
        profile: this.store.update((p) => ({
          ...p,
          points: p.points - pricePt,
          ownedRulers: [...p.ownedRulers, id],
          equippedRulerId: id
        }))
      };
    }

    if (category === 'SKINS') {
      const id = itemId as RulerSkinId;
      if (cur.ownedSkins.includes(id)) {
        return { success: true, purchased: false, profile: this.store.update((p) => ({ ...p, equippedSkinId: id })) };
      }
      if (cur.points < pricePt) return { success: false, purchased: false, profile: cur };
      return {
        success: true,
        purchased: true,
        profile: this.store.update((p) => ({
          ...p,
          points: p.points - pricePt,
          ownedSkins: [...p.ownedSkins, id],
          equippedSkinId: id
        }))
      };
    }

    if (category === 'PENCILS') {
      const id = itemId as PencilSpecId;
      if (cur.ownedPencils.includes(id)) {
        return { success: true, purchased: false, profile: this.store.update((p) => ({ ...p, equippedPencilId: id })) };
      }
      if (cur.points < pricePt) return { success: false, purchased: false, profile: cur };
      return {
        success: true,
        purchased: true,
        profile: this.store.update((p) => ({
          ...p,
          points: p.points - pricePt,
          ownedPencils: [...p.ownedPencils, id],
          equippedPencilId: id
        }))
      };
    }

    const id = itemId as CapSpecId;
    if (cur.ownedCaps.includes(id)) {
      return { success: true, purchased: false, profile: this.store.update((p) => ({ ...p, equippedCapId: id })) };
    }
    if (cur.points < pricePt) return { success: false, purchased: false, profile: cur };
    return {
      success: true,
      purchased: true,
      profile: this.store.update((p) => ({
        ...p,
        points: p.points - pricePt,
        ownedCaps: [...p.ownedCaps, id],
        equippedCapId: id
      }))
    };
  }
}
