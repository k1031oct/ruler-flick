import type { CapSpecId, PencilSpecId } from '../core/EquipmentCatalog';
import type { RulerSpecId } from '../core/RulerModels';

/**
 * プレイヤーの所持ポイント・解放ステージ・所持装備・現在装備のイミュータブル状態
 */
export interface PlayerProfileState {
  readonly points: number;
  readonly unlockedStage: number;
  readonly clearedStages: ReadonlyArray<number>;
  readonly ownedRulers: ReadonlyArray<RulerSpecId>;
  readonly ownedPencils: ReadonlyArray<PencilSpecId>;
  readonly ownedCaps: ReadonlyArray<CapSpecId>;
  readonly equippedRulerId: RulerSpecId;
  readonly equippedPencilId: PencilSpecId;
  readonly equippedCapId: CapSpecId;
  readonly tutorialSeen: boolean;
}

const STORAGE_KEY = 'ruler_flick_save_v2';

/**
 * プレイヤー進行データ・ポイント経済・装備状態を永続化管理する Repository
 */
export class PlayerProgressRepository {
  private state: PlayerProfileState;

  public constructor(private readonly maxStages = 15) {
    this.state = this.loadFromStorage();
  }

  public getProfile(): PlayerProfileState {
    return this.state;
  }

  /**
   * チュートリアル既読フラグを更新する
   */
  public markTutorialSeen(): PlayerProfileState {
    if (this.state.tutorialSeen) return this.state;
    this.state = { ...this.state, tutorialSeen: true };
    this.saveToStorage();
    return this.state;
  }

  /**
   * 勝利時のポイント加算および次ステージ解放を記録する
   */
  public recordWin(stageNumber: number, earnedPoints: number): {
    profile: PlayerProfileState;
    actualDelta: number;
  } {
    const gain = Math.max(0, Math.round(earnedPoints));
    const nextUnlocked = Math.min(this.maxStages, Math.max(this.state.unlockedStage, stageNumber + 1));
    const clearedSet = new Set(this.state.clearedStages);
    clearedSet.add(stageNumber);

    this.state = {
      ...this.state,
      points: this.state.points + gain,
      unlockedStage: nextUnlocked,
      clearedStages: [...clearedSet].sort((a, b) => a - b)
    };
    this.saveToStorage();
    return { profile: this.state, actualDelta: gain };
  }

  /**
   * 敗北時のポイント喪失（下限 0 PT 保証）を記録する
   */
  public recordLoss(penaltyPoints: number): {
    profile: PlayerProfileState;
    actualDelta: number;
  } {
    const loss = Math.max(0, Math.round(penaltyPoints));
    const nextPoints = Math.max(0, this.state.points - loss);
    const actualDelta = nextPoints - this.state.points; // 0 以下の負数

    this.state = {
      ...this.state,
      points: nextPoints
    };
    this.saveToStorage();
    return { profile: this.state, actualDelta };
  }

  /**
   * 定規の購入または装備切り替えを行う
   */
  public buyOrEquipRuler(id: RulerSpecId, pricePt: number): {
    success: boolean;
    purchased: boolean;
    profile: PlayerProfileState;
  } {
    if (this.state.ownedRulers.includes(id)) {
      this.state = { ...this.state, equippedRulerId: id };
      this.saveToStorage();
      return { success: true, purchased: false, profile: this.state };
    }
    if (this.state.points < pricePt) {
      return { success: false, purchased: false, profile: this.state };
    }
    this.state = {
      ...this.state,
      points: this.state.points - pricePt,
      ownedRulers: [...this.state.ownedRulers, id],
      equippedRulerId: id
    };
    this.saveToStorage();
    return { success: true, purchased: true, profile: this.state };
  }

  /**
   * 鉛筆の購入または装備切り替えを行う
   */
  public buyOrEquipPencil(id: PencilSpecId, pricePt: number): {
    success: boolean;
    purchased: boolean;
    profile: PlayerProfileState;
  } {
    if (this.state.ownedPencils.includes(id)) {
      this.state = { ...this.state, equippedPencilId: id };
      this.saveToStorage();
      return { success: true, purchased: false, profile: this.state };
    }
    if (this.state.points < pricePt) {
      return { success: false, purchased: false, profile: this.state };
    }
    this.state = {
      ...this.state,
      points: this.state.points - pricePt,
      ownedPencils: [...this.state.ownedPencils, id],
      equippedPencilId: id
    };
    this.saveToStorage();
    return { success: true, purchased: true, profile: this.state };
  }

  /**
   * 鉛筆キャップの購入または装備切り替えを行う
   */
  public buyOrEquipCap(id: CapSpecId, pricePt: number): {
    success: boolean;
    purchased: boolean;
    profile: PlayerProfileState;
  } {
    if (this.state.ownedCaps.includes(id)) {
      this.state = { ...this.state, equippedCapId: id };
      this.saveToStorage();
      return { success: true, purchased: false, profile: this.state };
    }
    if (this.state.points < pricePt) {
      return { success: false, purchased: false, profile: this.state };
    }
    this.state = {
      ...this.state,
      points: this.state.points - pricePt,
      ownedCaps: [...this.state.ownedCaps, id],
      equippedCapId: id
    };
    this.saveToStorage();
    return { success: true, purchased: true, profile: this.state };
  }

  private createDefaultState(): PlayerProfileState {
    return {
      points: 0,
      unlockedStage: 1,
      clearedStages: [],
      ownedRulers: ['plastic_15cm'],
      ownedPencils: ['pencil_hb_yellow'],
      ownedCaps: ['cap_clear_std'],
      equippedRulerId: 'plastic_15cm',
      equippedPencilId: 'pencil_hb_yellow',
      equippedCapId: 'cap_clear_std',
      tutorialSeen: false
    };
  }

  private loadFromStorage(): PlayerProfileState {
    const fallback = this.createDefaultState();
    try {
      const storage = (globalThis as { localStorage?: Storage }).localStorage;
      if (!storage) return fallback;
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<PlayerProfileState>;
      return {
        points: typeof parsed.points === 'number' && parsed.points >= 0 ? Math.floor(parsed.points) : 0,
        unlockedStage:
          typeof parsed.unlockedStage === 'number'
            ? Math.max(1, Math.min(this.maxStages, Math.floor(parsed.unlockedStage)))
            : 1,
        clearedStages: Array.isArray(parsed.clearedStages) ? parsed.clearedStages : [],
        ownedRulers: Array.isArray(parsed.ownedRulers) && parsed.ownedRulers.length > 0 ? parsed.ownedRulers : fallback.ownedRulers,
        ownedPencils: Array.isArray(parsed.ownedPencils) && parsed.ownedPencils.length > 0 ? parsed.ownedPencils : fallback.ownedPencils,
        ownedCaps: Array.isArray(parsed.ownedCaps) && parsed.ownedCaps.length > 0 ? parsed.ownedCaps : fallback.ownedCaps,
        equippedRulerId: parsed.equippedRulerId ?? fallback.equippedRulerId,
        equippedPencilId: parsed.equippedPencilId ?? fallback.equippedPencilId,
        equippedCapId: parsed.equippedCapId ?? fallback.equippedCapId,
        tutorialSeen: Boolean(parsed.tutorialSeen)
      };
    } catch {
      return fallback;
    }
  }

  private saveToStorage(): void {
    try {
      const storage = (globalThis as { localStorage?: Storage }).localStorage;
      if (storage) {
        storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // ストレージ制限時もインメモリ状態を維持して安全に続行
    }
  }
}
