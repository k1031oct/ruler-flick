import { STAGE_CONFIGS, type StageConfig } from '../core/StageData';

/**
 * 全5ステージの空間環境構成データを供給する Repository
 */
export class StageEnvironmentRepository {
  /**
   * 全ステージ数を返す
   */
  public getTotalStages(): number {
    return STAGE_CONFIGS.length;
  }

  /**
   * 1始まりのステージ番号に対応するステージ構成を返す
   */
  public getStageConfig(stageNumber: number): StageConfig {
    const clamped = Math.max(1, Math.min(STAGE_CONFIGS.length, Math.floor(stageNumber)));
    return STAGE_CONFIGS[clamped - 1];
  }

  /**
   * 全ステージ構成の一覧を返す
   */
  public getAllStageConfigs(): ReadonlyArray<StageConfig> {
    return STAGE_CONFIGS;
  }
}
