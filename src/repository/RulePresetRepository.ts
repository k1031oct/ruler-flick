import {
  RulePresetStore,
  type GameRuleConfig,
  type RuleStoreState
} from '../state/RulePresetStore';

/**
 * ソロ用 / 対戦用 分離ルールおよび「いつものルール」プリセット・共有コード変換を管理する Repository
 */
export class RulePresetRepository {
  private readonly store = new RulePresetStore();

  public getState(): RuleStoreState {
    return this.store.getState();
  }

  public getRulesForMode(mode: 'SOLO' | 'VERSUS'): GameRuleConfig {
    const s = this.store.getState();
    return mode === 'SOLO' ? s.soloRules : s.versusRules;
  }

  public updateRules(mode: 'SOLO' | 'VERSUS', patch: Partial<GameRuleConfig>): RuleStoreState {
    return mode === 'SOLO' ? this.store.updateSoloRules(patch) : this.store.updateVersusRules(patch);
  }

  public applyPreset(mode: 'SOLO' | 'VERSUS', presetId: string): RuleStoreState {
    return this.store.applyPreset(mode, presetId);
  }

  public saveAsPreset(mode: 'SOLO' | 'VERSUS', name: string): RuleStoreState {
    return this.store.saveCurrentAsPreset(mode, name);
  }

  public exportCode(mode: 'SOLO' | 'VERSUS'): string {
    return RulePresetStore.encodeRuleCode(this.getRulesForMode(mode));
  }

  public importCode(mode: 'SOLO' | 'VERSUS', code: string): boolean {
    const decoded = RulePresetStore.decodeRuleCode(code);
    if (!decoded) return false;
    this.updateRules(mode, decoded);
    return true;
  }
}
