import type { CapSpec, PencilSpec } from '../core/EquipmentCatalog';
import type { ObstacleKind, RulerSpec, Vec2, Vec3 } from '../core/RulerModels';
import type { SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { StageConfig } from '../core/StageData';
import type { PlayerProfileState } from '../repository/PlayerProgressRepository';

export type TurnPhase =
  | 'PLAYER_AIM'
  | 'PLAYER_CHARGING'
  | 'SIMULATING'
  | 'CPU_THINKING'
  | 'CPU_CHARGING'
  | 'ROUND_FALLING'
  | 'STAGE_CLEAR'
  | 'STAGE_FAIL'
  | 'ALL_CLEAR';

export type ActiveModal = 'NONE' | 'TUTORIAL' | 'SHOP' | 'STAGE_SELECT';
export type TutorialTab = 'CONTROLS' | 'PHENOMENA';
export type ShopTab = 'RULERS' | 'PENCILS' | 'CAPS';

export interface RulerRenderState {
  readonly id: string;
  readonly owner: 'PLAYER' | 'CPU';
  readonly spec: RulerSpec;
  readonly position3D: Vec3;
  readonly rotation3D: {
    readonly yaw: number;
    readonly pitch: number;
    readonly roll: number;
    readonly isFlipped: boolean;
  };
  readonly bendState: {
    readonly anchorLocal: Vec2;
    readonly bendDirLocal: Vec2;
    readonly bendRatio: number;
  };
  readonly packetContactSummary: {
    readonly airRatio: number;
    readonly isNegativeSnap: boolean;
    readonly wetRatio: number;
    readonly thermalLift: number;
  };
  readonly speed: number;
  readonly fallAnimProgress: number;
}

export interface ObstacleRenderState {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly name: string;
  readonly badge: string;
  readonly summary: string;
  readonly position3D: Vec3;
  readonly yaw: number;
  readonly radius?: number;
  readonly sizeX?: number;
  readonly sizeY?: number;
  readonly heightZ: number;
}

export type VisualEffectKind = 'air_trail' | 'snap_ring' | 'wet_splash' | 'hit_spark';

export interface VisualEffectItem {
  readonly id: number;
  readonly kind: VisualEffectKind;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly radius: number;
  readonly age: number;
  readonly maxAge: number;
  readonly color: string;
}

export interface PencilCursorRenderState {
  readonly worldPos: Vec2;
  readonly screenPos: Vec2;
  readonly isPressed: boolean;
  readonly activeAnchorWorld: Vec2 | null;
  readonly launchDirWorld: Vec2 | null;
  readonly chargeRatio: number;
  readonly edgeProximityRatio: number;
  readonly isCpuVirtualCap: boolean;
  readonly pencilSpec: PencilSpec;
  readonly capSpec: CapSpec;
}

/**
 * オブジェクト・空間環境ゾーンのフローティング特徴説明アイテム
 */
export interface FloatingCalloutItem {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly summary: string;
  readonly accentColor: string;
  readonly targetWorld: Vec2;
}

/**
 * View Layer (Renderer) に渡されるイミュータブルなルート UI 状態 (DATA_FLOW.md v2.0 準拠)
 */
export interface GameBattleUiState {
  readonly stageIndex: number;
  readonly totalStages: number;
  readonly activeModal: ActiveModal;
  readonly tutorialTab: TutorialTab;
  readonly shopTab: ShopTab;
  readonly playerProfile: PlayerProfileState;
  readonly equippedRulerSpec: RulerSpec;
  readonly equippedPencilSpec: PencilSpec;
  readonly equippedCapSpec: CapSpec;
  readonly catalogRulers: ReadonlyArray<RulerSpec>;
  readonly catalogPencils: ReadonlyArray<PencilSpec>;
  readonly catalogCaps: ReadonlyArray<CapSpec>;
  readonly allStages: ReadonlyArray<StageConfig>;
  readonly lastPointDelta: {
    readonly delta: number;
    readonly reason: 'WIN' | 'LOSE' | null;
    readonly ageSec: number;
  };
  readonly showAllCallouts: boolean;
  readonly activeCallouts: ReadonlyArray<FloatingCalloutItem>;
  readonly turnPhase: TurnPhase;
  readonly activeActor: 'PLAYER' | 'CPU';
  readonly isMuted: boolean;
  readonly hitStopRemainingMs: number;
  readonly cameraShake: {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly intensity: number;
  };
  readonly stageConfig: StageConfig;
  readonly packetGrid: SpatialPacketGrid;
  readonly obstacles: ReadonlyArray<ObstacleRenderState>;
  readonly rulers: ReadonlyArray<RulerRenderState>;
  readonly cursorState: PencilCursorRenderState;
  readonly effects: ReadonlyArray<VisualEffectItem>;
  readonly bannerProgress: number;
}
