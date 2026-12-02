import type { Owner } from '../core/PhysicsWorld';
import type { ResearchFrameSnapshot } from '../core/ReplayEngine';
import type { NpcCharacterDef } from '../data/CharacterCatalog';
import type {
  CapSpec,
  FiveStageStats,
  Loadout,
  ObstacleKind,
  ObstacleSpec,
  PencilSpec,
  RulerSkinDef,
  RulerSpec,
  StationeryCategory,
  Vec2,
  Vec3,
  VisualRuler
} from '../data/StationeryCatalog';
import type { SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { StageConfig } from '../data/StageData';
import type { DraftSetupSnapshot } from '../modes/SetupPhaseManager';
import type { KeyboardAimState, VersusSubMode } from '../modes/VersusManager';
import type { P2PConnectionStatus, P2PRole } from '../network/P2PConnector';
import type { PlayerProfileState } from '../state/PlayerProfileStore';
import type { GameRuleConfig, NamedRulePreset } from '../state/RulePresetStore';

export type ScreenRoute = 'HOME' | 'SOLO_SELECT' | 'VERSUS_LOBBY' | 'BATTLE';

export type ActiveModal = 'NONE' | 'TUTORIAL' | 'LIBRARY_SHOP' | 'RULE_EDITOR' | 'RESEARCH' | 'UPGRADE_DL';

export type TutorialTab = 'CONTROLS' | 'PHENOMENA';

export type TurnPhase =
  | 'SETUP_DRAFT'
  | 'AIM'
  | 'CHARGING'
  | 'SIMULATING'
  | 'CPU_THINKING'
  | 'CPU_CHARGING'
  | 'ROUND_FALLING'
  | 'MATCH_RESULT';

export interface RulerRenderState {
  readonly id: string;
  readonly owner: Owner;
  readonly spec: VisualRuler;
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
    readonly staticRatio: number;
    readonly powderRatio: number;
  };
  readonly speed: number;
  readonly fallAnimProgress: number;
}

export interface ObstacleRenderState {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly spec: ObstacleSpec;
  readonly position3D: Vec3;
  readonly yaw: number;
}

export type VisualEffectKind =
  | 'air_trail'
  | 'snap_ring'
  | 'wet_splash'
  | 'hit_spark'
  | 'electro_zap'
  | 'powder_puff'
  | 'needle_scratch';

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
  readonly isTouchInput: boolean;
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
 * フローティング解説カード（スペック5段階バー＋特性アイコン＋ブラックジョーク解説）
 */
export interface FloatingCalloutItem {
  readonly id: string;
  readonly title: string;
  readonly iconKind: 'ruler' | 'shield' | 'roll' | 'wet' | 'boost' | 'ramp' | 'thermal' | 'scratch' | 'chem' | 'powder';
  readonly accentColor: string;
  readonly targetWorld: Vec2;
  readonly stats5: FiveStageStats | null;
  readonly jokeDesc?: string;
}

export interface ResearchModeState {
  readonly isPlaying: boolean;
  readonly speedRate: 0.25 | 0.5 | 1.0;
  readonly frameCursor: number;
  readonly totalFrames: number;
  readonly showPressureHeatmap: boolean;
  readonly showWindCondensationMap: boolean;
  readonly showTrajectoryVectors: boolean;
  readonly frames: ReadonlyArray<ResearchFrameSnapshot>;
  readonly shareUrlCopiedFlashSec: number;
  readonly gifExporting: boolean;
}

/**
 * Master V2.0 ルート UI 状態ツリー (DATA_FLOW.md 完全準拠)
 */
export interface GameBattleUiState {
  readonly isWebTrial: boolean;
  readonly trialMaxStage: number;
  readonly upgradePromptContext: string;
  readonly route: ScreenRoute;
  readonly isReplayPlayback: boolean;
  readonly activeModal: ActiveModal;
  readonly tutorialTab: TutorialTab;
  readonly shopCategory: StationeryCategory;
  readonly ruleEditTarget: 'SOLO' | 'VERSUS';
  readonly statusToast: { readonly text: string; readonly ageSec: number } | null;

  readonly stageIndex: number;
  readonly totalStages: number;
  readonly stageConfig: StageConfig;
  readonly opponentNpc: NpcCharacterDef | null;

  readonly playerProfile: PlayerProfileState;
  readonly playerRank: number;
  readonly activeLoadout: Loadout;
  readonly equippedRuler: VisualRuler;
  readonly equippedPencil: PencilSpec;
  readonly equippedCap: CapSpec;

  readonly catalogRulers: ReadonlyArray<RulerSpec>;
  readonly catalogSkins: ReadonlyArray<RulerSkinDef>;
  readonly catalogPencils: ReadonlyArray<PencilSpec>;
  readonly catalogCaps: ReadonlyArray<CapSpec>;
  readonly draftCatalog: ReadonlyArray<ObstacleSpec>;
  readonly allStages: ReadonlyArray<StageConfig>;

  readonly soloRules: GameRuleConfig;
  readonly versusRules: GameRuleConfig;
  readonly rulePresets: ReadonlyArray<NamedRulePreset>;
  readonly currentRuleCode: string;

  readonly draftState: DraftSetupSnapshot;

  readonly isVersusMode: boolean;
  readonly isBattleRoyale: boolean;
  readonly aliveOwners: ReadonlyArray<Owner>;
  readonly royalPlacement: number | null;
  readonly resultQuip: string;
  readonly versusSubMode: VersusSubMode;
  readonly boardRotationRad: number;
  readonly p1RoundWins: number;
  readonly p2RoundWins: number;
  readonly roundsToWin: number;
  readonly remainingTurnSec: number;
  readonly keyboardAim: KeyboardAimState;

  readonly p2pStatus: P2PConnectionStatus;
  readonly p2pRole: P2PRole;
  readonly p2pRoomPin: string;
  readonly p2pSignalToken: string;

  readonly turnPhase: TurnPhase;
  readonly activeActor: Owner;
  readonly matchWinner: Owner | null;
  readonly lastPointDelta: {
    readonly delta: number;
    readonly reason: 'WIN' | 'LOSE' | null;
    readonly ageSec: number;
  };

  readonly showAllCallouts: boolean;
  readonly activeCallouts: ReadonlyArray<FloatingCalloutItem>;
  readonly research: ResearchModeState;

  readonly isMuted: boolean;
  readonly hitStopRemainingMs: number;
  readonly cameraShake: {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly intensity: number;
  };
  readonly packetGrid: SpatialPacketGrid;
  readonly obstacles: ReadonlyArray<ObstacleRenderState>;
  readonly rulers: ReadonlyArray<RulerRenderState>;
  readonly cursorState: PencilCursorRenderState;
  readonly effects: ReadonlyArray<VisualEffectItem>;
  readonly bannerProgress: number;
}
