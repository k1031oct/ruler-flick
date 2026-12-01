import { NPC_CHARACTERS, npcLoadout, type NpcCharacterDef } from '../data/CharacterCatalog';
import type { Loadout } from '../data/StationeryCatalog';
import { HOME_STAGE, STAGE_CONFIGS, TOTAL_STAGES, type StageConfig } from '../data/StageData';

/**
 * 全25ステージ構成・ホーム試し弾きデスク・個性派NPCライバル情報を供給する Repository
 */
export class StageEnvironmentRepository {
  public getTotalStages(): number {
    return TOTAL_STAGES;
  }

  public getHomeStage(): StageConfig {
    return HOME_STAGE;
  }

  public getStageConfig(stageNumber: number): StageConfig {
    const clamped = Math.max(1, Math.min(STAGE_CONFIGS.length, Math.floor(stageNumber)));
    return STAGE_CONFIGS[clamped - 1];
  }

  public getAllStageConfigs(): ReadonlyArray<StageConfig> {
    return STAGE_CONFIGS;
  }

  public getNpc(npcId: string): NpcCharacterDef {
    return NPC_CHARACTERS[npcId] ?? NPC_CHARACTERS.npc_rookie;
  }

  public getNpcLoadout(npcId: string): Loadout {
    return npcLoadout(this.getNpc(npcId));
  }
}
