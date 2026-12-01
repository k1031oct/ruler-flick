import {
  OBSTACLE_SPECS,
  RULER_SPECS,
  resolveRulerPalette,
  type ObstacleKind,
  type ObstacleSpec,
  type RulerSpec,
  type RulerSpecId
} from '../core/RulerModels';

/**
 * 定規および障害物の3D物理・描画スペックを提供する Repository
 */
export class RulerSpecRepository {
  /**
   * 指定IDの定規スペックを取得する
   */
  public getRulerSpec(specId: RulerSpecId): RulerSpec {
    return RULER_SPECS[specId];
  }

  /**
   * 所有者（PLAYER / CPU）に応じた描画カラーパレットを解決して返す
   */
  public getResolvedRulerSpec(specId: RulerSpecId, owner: 'PLAYER' | 'CPU'): RulerSpec {
    const base = RULER_SPECS[specId];
    return {
      ...base,
      palette: resolveRulerPalette(base, owner)
    };
  }

  /**
   * 指定種別の立体障害物スペックを取得する
   */
  public getObstacleSpec(kind: ObstacleKind): ObstacleSpec {
    return OBSTACLE_SPECS[kind];
  }
}
