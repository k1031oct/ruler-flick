import {
  CAP_ORDER,
  CAP_SPECS,
  DRAFTABLE_OBSTACLES,
  OBSTACLE_SPECS,
  PENCIL_ORDER,
  PENCIL_SPECS,
  RULER_ORDER,
  RULER_SKIN_ORDER,
  RULER_SKINS,
  RULER_SPECS,
  resolveVisualRuler,
  type CapSpec,
  type CapSpecId,
  type ObstacleKind,
  type ObstacleSpec,
  type Owner,
  type PencilSpec,
  type PencilSpecId,
  type RulerSkinDef,
  type RulerSkinId,
  type RulerSpec,
  type RulerSpecId,
  type VisualRuler
} from '../data/StationeryCatalog';

/**
 * 文房具カタログ（定規11種・スキン7種・鉛筆7種・キャップ7種・配置オブジェクト）を供給する Repository
 */
export class RulerSpecRepository {
  public getRulerSpec(id: RulerSpecId): RulerSpec {
    return RULER_SPECS[id] ?? RULER_SPECS.acrylic_15cm;
  }

  public getVisualRuler(rulerId: RulerSpecId, skinId: RulerSkinId, owner: Owner): VisualRuler {
    return resolveVisualRuler(rulerId, skinId, owner);
  }

  public getAllRulers(): ReadonlyArray<RulerSpec> {
    return RULER_ORDER.map((id) => RULER_SPECS[id]);
  }

  public getSkin(id: RulerSkinId): RulerSkinDef {
    return RULER_SKINS[id] ?? RULER_SKINS.skin_clear_blue;
  }

  public getAllSkins(): ReadonlyArray<RulerSkinDef> {
    return RULER_SKIN_ORDER.map((id) => RULER_SKINS[id]);
  }

  public getPencilSpec(id: PencilSpecId): PencilSpec {
    return PENCIL_SPECS[id] ?? PENCIL_SPECS.pencil_hb;
  }

  public getAllPencils(): ReadonlyArray<PencilSpec> {
    return PENCIL_ORDER.map((id) => PENCIL_SPECS[id]);
  }

  public getCapSpec(id: CapSpecId): CapSpec {
    return CAP_SPECS[id] ?? CAP_SPECS.cap_clear;
  }

  public getAllCaps(): ReadonlyArray<CapSpec> {
    return CAP_ORDER.map((id) => CAP_SPECS[id]);
  }

  public getObstacleSpec(kind: ObstacleKind): ObstacleSpec {
    return OBSTACLE_SPECS[kind];
  }

  public getDraftableObstacles(): ReadonlyArray<ObstacleSpec> {
    return DRAFTABLE_OBSTACLES.map((k) => OBSTACLE_SPECS[k]);
  }
}
