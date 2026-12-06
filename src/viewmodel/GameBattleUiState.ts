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

export type TutorialTab = 'FLOW' | 'CONTROLS' | 'PHENOMENA';

export type TurnPhase =
  | 'SETUP_DRAFT'
  /** 【V3.3】試合開始時の先攻・後攻ルーレット */
  | 'TURN_ROULETTE'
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
    /** 【V3.2】物理の姿勢クォータニオン（物理座標系 z-up）。あれば描画はこれを正とする */
    readonly quat?: Quat4;
  };
  /** 【V3.2.1】物理の速度・角速度（物理座標系）。机から落ちた後の飛び方を物理どおりに描くため */
  readonly velocity3D?: Vec3;
  readonly angularVelocity3D?: Vec3;
  /** 【V3.2】机の縁でのシーソー揺れ（描画のみ） */
  readonly teeter?: TeeterPose | null;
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
  /** 【V3.0】王様消しゴム（VIP）か */
  readonly isKing: boolean;
  /** 【V3.0】王様が机の端に近い危険度 (0..1, 1で落下寸前) */
  readonly kingDanger: number;
  /** 【V3.0】現在操作中の駒か */
  readonly isControlled: boolean;
}

/** 【V3.0】空間歪み場で舞うチョーク粉・消しカス */
export interface DustMoteRenderState {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lifeRatio: number;
  readonly kind: 0 | 1;
}

/** 【V3.0】無重力タイム */
export interface ZeroGRenderState {
  readonly active: boolean;
  /** 突入・復帰演出の経過秒 */
  readonly transitionSec: number;
  /** 重力復帰ショック（ドン！）の衝撃波進行 (0..1, -1 で非表示) */
  readonly shockwaveProgress: number;
  readonly turnsLeft: number;
  /** 机4辺の反発力場（窓サッシ反射壁）が出ているか */
  readonly barrier: boolean;
}

/** 【V3.0】対戦相手のライブ発言（吹き出し） */
export interface LiveSpeechState {
  readonly speaker: 'OPPONENT' | 'PLAYER';
  readonly text: string;
  readonly ageSec: number;
  readonly mood: 'happy' | 'shock' | 'panic' | 'smug' | 'calm';
}

/** 【V3.0】ホーム画面ウィザード（ステップ式モード選択） */
export interface ModeWizardState {
  readonly open: boolean;
  readonly step: 0 | 1;
  readonly players: 'SOLO' | 'VERSUS' | null;
}

export interface ObstacleRenderState {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly spec: ObstacleSpec;
  readonly position3D: Vec3;
  readonly yaw: number;
  /** 【V3.2】物理の姿勢（転がる鉛筆・倒れるボトルを描画に反映） */
  readonly quat?: Quat4;
}

/** 【V3.3】先攻・後攻ルーレット（段ボールの円盤に鉛筆が刺さっている） */
export interface TurnRouletteState {
  /** READY: 回すボタン待ち / SPINNING: 回転中 / RESULT: 止まって結果表示 */
  readonly phase: 'READY' | 'SPINNING' | 'RESULT';
  /** 円盤の回転角(rad)。0 のとき扇形 0 の始まりが鉛筆（真上）の位置 */
  readonly angle: number;
  readonly sectorCount: number;
  /** 偶数番目の扇形 = P1 先攻、奇数番目 = P2 先攻 */
  readonly p1Label: string;
  readonly p2Label: string;
  /** 結果（RESULT のときだけ意味がある） */
  readonly first: 'P1' | 'P2';
  /** RESULT になってからの経過秒 */
  readonly resultSec: number;
}

export interface Quat4 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** 机の縁を支点にしたシーソー揺れ。edge は支点（縁上の点）、n は机の外向き法線、angle は外側が沈む角度(rad) */
export interface TeeterPose {
  readonly edgeX: number;
  readonly edgeY: number;
  readonly nx: number;
  readonly ny: number;
  readonly angle: number;
}

/** 机に残る傷・凹み・消しカス（世界座標 cm）。marks は追記のみ、epoch が変わったら描き直す */
export interface DeskWearMark {
  readonly kind: 'scuff' | 'dent' | 'crumb';
  readonly x: number;
  readonly y: number;
  readonly x2: number;
  readonly y2: number;
  /** 0..1 */
  readonly strength: number;
  readonly seed: number;
}

export interface DeskWearState {
  readonly epoch: number;
  readonly marks: ReadonlyArray<DeskWearMark>;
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
  /** 【V3.4】「1ゲームの流れ」タブの表示ページ（0 始まり） */
  readonly tutorialFlowPage: number;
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
  /** 決着スローモーションの強さ (0..1)。演出用 */
  readonly slowMo: number;
  readonly bannerProgress: number;

  // ---- V3.0 ZERO-G & KING'S GUARD ----
  readonly matchRule: GameRuleConfig['matchRule'];
  readonly zeroG: ZeroGRenderState;
  readonly dustMotes: ReadonlyArray<DustMoteRenderState>;
  /** 【V3.2】机に残る使用痕 */
  readonly deskWear: DeskWearState;
  /** 【V3.3】先攻・後攻ルーレット（TURN_ROULETTE 中のみ） */
  readonly turnRoulette: TurnRouletteState | null;
  readonly liveSpeech: LiveSpeechState | null;
  readonly modeWizard: ModeWizardState;
  readonly showMiniGuide: boolean;
}
