import {
  CAP_CATALOG_ORDER,
  CAP_SPECS,
  PENCIL_CATALOG_ORDER,
  PENCIL_SPECS,
  type CapSpec,
  type CapSpecId,
  type PencilSpec,
  type PencilSpecId
} from '../core/EquipmentCatalog';
import {
  OBSTACLE_SPECS,
  RULER_CATALOG_ORDER,
  RULER_SPECS,
  resolveRulerPalette,
  type ObstacleKind,
  type ObstacleSpec,
  type RulerSpec,
  type RulerSpecId
} from '../core/RulerModels';

/**
 * 定規(7種)・鉛筆(5種)・キャップ(5種)・障害物の物理＆カタログスペックを提供する Repository
 */
export class RulerSpecRepository {
  public getRulerSpec(specId: RulerSpecId): RulerSpec {
    return RULER_SPECS[specId];
  }

  public getResolvedRulerSpec(specId: RulerSpecId, owner: 'PLAYER' | 'CPU'): RulerSpec {
    const base = RULER_SPECS[specId];
    return {
      ...base,
      palette: resolveRulerPalette(base, owner)
    };
  }

  public getAllRulerSpecs(): ReadonlyArray<RulerSpec> {
    return RULER_CATALOG_ORDER.map((id) => RULER_SPECS[id]);
  }

  public getPencilSpec(id: PencilSpecId): PencilSpec {
    return PENCIL_SPECS[id];
  }

  public getAllPencilSpecs(): ReadonlyArray<PencilSpec> {
    return PENCIL_CATALOG_ORDER.map((id) => PENCIL_SPECS[id]);
  }

  public getCapSpec(id: CapSpecId): CapSpec {
    return CAP_SPECS[id];
  }

  public getAllCapSpecs(): ReadonlyArray<CapSpec> {
    return CAP_CATALOG_ORDER.map((id) => CAP_SPECS[id]);
  }

  public getObstacleSpec(kind: ObstacleKind): ObstacleSpec {
    return OBSTACLE_SPECS[kind];
  }
}
