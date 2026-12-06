import { AIController, type AIShotPlan } from '../core/AIController';
import { DailyChallengeEngine } from '../core/DailyChallengeEngine';
import { FIXED_DT, extractEulerAndFlip, PhysicsWorld, type Owner, type RulerBodyEntity } from '../core/PhysicsWorld';
import { pickLiveReaction, type LiveReactionEvent } from '../data/LiveReactionLines';
import { freshSeed, mixSeed, PRNG } from '../core/PRNG';
import { ReplayEngine, type ReplayPayload, type TurnShotRecord } from '../core/ReplayEngine';
import { SoundEngine } from '../core/SoundEngine';
import { isPointInConvexPolygon, SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { AiPersonaStyle, NpcCharacterDef } from '../data/CharacterCatalog';
import { captureWorld, RolloutRunner, scoreOutcome, type WorldSnapshot } from '../core/ShotLookahead';
import {
  DOWNLOAD_EDITION_URL,
  isCatalogItemAvailableInCurrentEdition,
  isSoloStageAvailableInCurrentEdition,
  isWebTrialEdition,
  RULER_FLICK_STORE_BRIDGE,
  TRIAL_MAX_SOLO_STAGE
} from '../data/EditionConfig';
import {
  OWNER_ACCENT,
  resolveKingEraserVisual,
  type Loadout,
  type RulerSpec,
  type StationeryCategory,
  type Vec2,
  type VisualRuler
} from '../data/StationeryCatalog';
import type { StageConfig } from '../data/StageData';
import type { UiActionPayload } from '../input/SnapController';
import { SetupPhaseManager, type DraftPlacement } from '../modes/SetupPhaseManager';
import { VersusManager, type VersusSubMode } from '../modes/VersusManager';
import { DeskFeelTracker } from './DeskFeelTracker';
import { GAME_FLOW_PAGE_COUNT } from '../screens/GameFlowTutorial';
import { P2PConnector, type P2PWireMessage } from '../network/P2PConnector';
import type { GifExporter } from '../render/GifExporter';
import type { PlayerProgressRepository } from '../repository/PlayerProgressRepository';
import type { RulePresetRepository } from '../repository/RulePresetRepository';
import type { RulerSpecRepository } from '../repository/RulerSpecRepository';
import type { StageEnvironmentRepository } from '../repository/StageEnvironmentRepository';
import { EconomyCalculator } from '../state/EconomyCalculator';
import { RulePresetStore, type GameRuleConfig } from '../state/RulePresetStore';
import { RULER_FLICK_SHARE_CONFIG, SeriesShareKit } from '../share/SeriesShareKit';
import type {
  ActiveModal,
  FloatingCalloutItem,
  GameBattleUiState,
  LiveSpeechState,
  ModeWizardState,
  ObstacleRenderState,
  RulerRenderState,
  ScreenRoute,
  TurnPhase,
  TurnRouletteState,
  TutorialTab,
  VisualEffectItem,
  VisualEffectKind
} from './GameBattleUiState';

interface MutableEffect {
  id: number;
  kind: VisualEffectKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  maxAge: number;
  color: string;
}

/**
 * Master V2.0 ルート ViewModel (MVVM + Repository / 完全決定論的物理統合)
 */
/** 決着スローモーションの長さ（実時間秒）と減速の深さ（0.68 → 0.32倍速） */
const SLOW_MO_DURATION_SEC = 0.9;
const SLOW_MO_DEPTH = 0.68;

export class GameBattleViewModel {
  private route: ScreenRoute = 'HOME';
  private activeModal: ActiveModal = 'NONE';
  private upgradePromptContext = '';
  private tutorialTab: TutorialTab = 'FLOW';
  private tutorialFlowPage = 0;
  private shopCategory: StationeryCategory = 'RULERS';
  private ruleEditTarget: 'SOLO' | 'VERSUS' = 'SOLO';
  private statusToast: { text: string; ageSec: number } | null = null;

  private matchSeed = 12345;
  private turnCounter = 0;
  private currentStageNumber = 1;
  private stageConfig!: StageConfig;
  private activeRules!: GameRuleConfig;
  private opponentNpc: NpcCharacterDef | null = null;
  private p2Loadout!: Loadout;

  private packetGrid!: SpatialPacketGrid;
  private physicsWorld!: PhysicsWorld;
  private readonly aiController = new AIController();
  /** 【V3.4】影武者ワールドを作り直すための材料（本番ワールドを組んだときの条件） */
  private worldRecipe: {
    effectiveStage: StageConfig;
    p1Loadout: Loadout;
    p2Loadout: Loadout;
    drafts: ReadonlyArray<DraftPlacement>;
  } | null = null;
  /** 【V3.4】CPU の先読み（候補を数フレームに分けて試し打ちする） */
  private cpuThink: {
    snapshot: WorldSnapshot;
    shadow: PhysicsWorld | null;
    runner: RolloutRunner | null;
    currentIdx: number;
    startedAtMs: number;
    stage: 'NOMINAL' | 'WOBBLE';
    queue: number[];
    nominal: number[];
    candidates: AIShotPlan[];
    idx: number;
    best: AIShotPlan | null;
    bestScore: number;
    rng: PRNG;
    skill: number;
    persona: AiPersonaStyle;
  } | null = null;
  private readonly setupManager = new SetupPhaseManager();
  private readonly versusManager = new VersusManager();
  private readonly p2pConnector = new P2PConnector();
  private readonly replayEngine = new ReplayEngine();
  private readonly shareKit: SeriesShareKit;

  private isVersusMode = false;
  private isBattleRoyale = false;
  private royalPlacement: number | null = null;
  private resultQuip = '';
  private extraLoadouts: Partial<Record<Owner, Loadout>> = {};
  private notifiedFallenIds = new Set<string>();
  private isReplayPlayback = false;
  private replayShotQueue: TurnShotRecord[] = [];
  private replayWaitTimer = 0;

  private turnPhase: TurnPhase = 'AIM';
  /** 【V3.3】先攻・後攻ルーレットの状態（試合の1ラウンド目の開始時だけ） */
  private roulette: {
    phase: 'READY' | 'SPINNING' | 'RESULT';
    t: number;
    dur: number;
    from: number;
    to: number;
    first: Owner;
    resultSec: number;
    lastSector: number;
  } | null = null;
  /** ルーレットで決まった1ラウンド目の先攻（以降のラウンドは交互） */
  private matchFirstActor: Owner | null = null;
  private activeActor: Owner = 'P1';
  private matchWinner: Owner | null = null;

  private simAccumSec = 0;
  private simFrameCounter = 0;
  private simElapsedSec = 0;
  private phaseTimerSec = 0;
  private cpuShotPlan: AIShotPlan | null = null;

  private hitStopRemainingMs = 0;
  private shakeIntensity = 0;
  /** 決着の瞬間のスローモーション残り秒（実時間） */
  private slowMoSec = 0;
  private slowMoAmount = 0;
  private shakePhase = 0;

  private pointerWorld: Vec2 = { x: 0, y: -12 };
  private pointerScreen: Vec2 = { x: 640, y: 420 };
  private isTouchInput = false;
  private chargeAnchorLocal: Vec2 = { x: 0, y: 0 };
  private chargeLaunchDirWorld: Vec2 = { x: 0, y: 1 };
  private chargeBendRatio = 0;
  private chargeEdgeProximity = 0;
  private prevCreakRatio = 0;

  private lastPointDelta: { delta: number; reason: 'WIN' | 'LOSE' | null; ageSec: number } = {
    delta: 0,
    reason: null,
    ageSec: 99
  };

  private showAllCallouts = false;
  private fallProgressMap = new Map<string, number>();
  /** 【V3.2】縁グラつき・机の使用痕（描画と音だけ。物理へは書き戻さない） */
  private readonly deskFeel = new DeskFeelTracker();
  private effects: MutableEffect[] = [];
  private nextEffectId = 1;
  private trailSpawnAccum = 0;

  // 研究モード制御状態
  private researchPlaying = false;
  private researchSpeed: 0.25 | 0.5 | 1.0 = 0.25;
  private researchCursor = 0;
  private showPressureHeatmap = true;
  private showWindCondensationMap = false;
  private showTrajectoryVectors = true;
  private shareCopiedFlashSec = 0;
  private gifExporting = false;

  // ---- V3.0 ZERO-G & KING'S GUARD ----
  /** 現在操作中の駒ID（王様護衛では定規 or 王様消しゴムを選べる） */
  private controlledPieceId: string | null = null;
  private zeroGActive = false;
  private zeroGTurnsLeft = 0;
  private zeroGTransitionSec = 99;
  private shockwaveSec = -1;
  private turnsSinceZeroG = 0;
  private impactEnergyAccum = 0;
  /** 重力復帰ショック後の着地・場外落下を見届けてから手番を進めるためのフラグ */
  private settlingAfterGravityShock = false;
  private kingWarnCooldown = 0;
  private kingPinchSpokenTurn = -1;
  private liveSpeech: { speaker: 'OPPONENT' | 'PLAYER'; text: string; ageSec: number; mood: LiveSpeechState['mood'] } | null = null;
  private speechFallenIds = new Set<string>();
  private modeWizard: ModeWizardState = { open: false, step: 0, players: null };
  private miniGuideDismissed = false;

  public constructor(
    private readonly stageRepo: StageEnvironmentRepository,
    private readonly rulerRepo: RulerSpecRepository,
    private readonly progressRepo: PlayerProgressRepository,
    private readonly ruleRepo: RulePresetRepository,
    private readonly soundEngine: SoundEngine,
    private readonly gifExporter?: GifExporter
  ) {
    this.shareKit = new SeriesShareKit(RULER_FLICK_SHARE_CONFIG, this.replayEngine, this.gifExporter);
    this.p2pConnector.onMessage((msg) => this.handleP2PMessage(msg));

    const profile = this.progressRepo.getProfile();
    if (!profile.tutorialSeen) {
      this.activeModal = 'TUTORIAL';
      this.tutorialTab = 'FLOW';
      this.tutorialFlowPage = 0;
    }
    this.enterHomeSandbox();
  }

  /**
   * 起動時の URL パラメータ (?replay=... または ?seed=...&target=... 挑戦状) があれば自動開始する
   */
  public tryStartFromReplayParam(searchStr: string): boolean {
    const payload = ReplayEngine.parseFromParam(searchStr);
    if (payload) {
      this.startReplayPlayback(payload);
      return true;
    }
    const challenge = DailyChallengeEngine.parseChallengeQuery(searchStr);
    if (challenge) {
      this.activeModal = 'NONE';
      const safeStage = isSoloStageAvailableInCurrentEdition(challenge.stageNumber) ? challenge.stageNumber : 1;
      this.startSoloBattle(safeStage, challenge.seed);
      const tag = challenge.dailyDateKey ? `DAILY ${challenge.dailyDateKey}` : `SEED #${challenge.seed}`;
      const par = challenge.targetTurns ? ` (目標 ${challenge.targetTurns}手以内)` : '';
      this.showToast(`🎯 挑戦状起動 [${tag}]${par}`);
      return true;
    }
    return false;
  }

  /**
   * ホーム画面：マイセットの 2.5D ライブプレビュー＆試し弾きデスクを構築する
   */
  public enterHomeSandbox(): void {
    this.slowMoSec = 0;
    this.slowMoAmount = 0;
    this.route = 'HOME';
    this.isVersusMode = false;
    this.isBattleRoyale = false;
    this.royalPlacement = null;
    this.resultQuip = '';
    this.isReplayPlayback = false;
    this.opponentNpc = null;
    this.stageConfig = this.stageRepo.getHomeStage();
    this.activeRules = this.ruleRepo.getRulesForMode('SOLO');
    this.setupManager.skipDraft();
    this.versusManager.startMatch('HOTSEAT_PC', 1, 0);

    this.packetGrid = new SpatialPacketGrid(this.stageConfig);
    this.physicsWorld = new PhysicsWorld(this.stageConfig, this.packetGrid, 'COM');
    this.deskFeel.bindStage(`home|${this.stageConfig.stageNumber}|${this.stageConfig.deskWidth}x${this.stageConfig.deskHeight}`);
    this.deskFeel.resetBodies();

    const p1Loadout = this.progressRepo.getActiveLoadout();
    const p1Visual = this.rulerRepo.getVisualRuler(p1Loadout.rulerId, p1Loadout.skinId, 'P1');
    this.physicsWorld.addRuler(
      'ruler_p1',
      'P1',
      p1Visual,
      this.stageConfig.playerStart.position,
      this.stageConfig.playerStart.yawRad
    );

    this.turnPhase = 'AIM';
    this.activeActor = 'P1';
    this.matchWinner = null;
    this.effects = [];
    this.fallProgressMap.clear();
    this.notifiedFallenIds.clear();
    this.soundEngine.updateSlide(0, 0);
    this.controlledPieceId = null;
    this.resetZeroGState();
    this.liveSpeech = null;
  }

  /**
   * ソロステージバトルを開始する
   */
  public startSoloBattle(stageNumber: number, customSeed?: number): void {
    this.route = 'BATTLE';
    this.isVersusMode = false;
    this.isBattleRoyale = false;
    this.royalPlacement = null;
    this.resultQuip = '';
    this.isReplayPlayback = false;
    this.currentStageNumber = Math.max(1, Math.min(this.stageRepo.getTotalStages(), stageNumber));
    this.stageConfig = this.stageRepo.getStageConfig(this.currentStageNumber);
    this.opponentNpc = this.stageRepo.getNpc(this.stageConfig.npcId);
    this.p2Loadout = this.stageRepo.getNpcLoadout(this.stageConfig.npcId);
    this.extraLoadouts = { P2: this.p2Loadout };
    this.activeRules = this.ruleRepo.getRulesForMode('SOLO');
    this.matchSeed = customSeed ?? freshSeed();

    this.versusManager.startMatch('HOTSEAT_PC', this.activeRules.roundsToWin, this.activeRules.turnTimeLimitSec);
    this.initRoundOrDraft();
  }

  /**
   * 2P対戦を開始する
   */
  public startVersusBattle(subMode: VersusSubMode, customSeed?: number, stageNumber = 6): void {
    this.route = 'BATTLE';
    this.isVersusMode = true;
    this.isBattleRoyale = false;
    this.royalPlacement = null;
    this.resultQuip = '';
    this.isReplayPlayback = false;
    this.currentStageNumber = stageNumber;
    this.stageConfig = this.stageRepo.getStageConfig(stageNumber);
    this.opponentNpc = null;
    // 2Pの装備はプレイヤーと同ランクの色違いスキンを適用
    const p1 = this.progressRepo.getActiveLoadout();
    this.p2Loadout = {
      ...p1,
      skinId: p1.skinId === 'skin_neon_yellow' ? 'skin_cosmic_holo' : 'skin_neon_yellow'
    };
    this.extraLoadouts = { P2: this.p2Loadout };
    this.activeRules = this.ruleRepo.getRulesForMode('VERSUS');
    this.matchSeed = customSeed ?? freshSeed();

    this.versusManager.startMatch(subMode, this.activeRules.roundsToWin, this.activeRules.turnTimeLimitSec);
    this.initRoundOrDraft();
  }

  /**
   * 4体同時サバイバル乱戦「バトルロイヤル（ROYAL）」を開始する
   */
  public startRoyalBattle(customSeed?: number): void {
    this.route = 'BATTLE';
    this.isVersusMode = false;
    this.isBattleRoyale = true;
    this.royalPlacement = null;
    this.resultQuip = '';
    this.isReplayPlayback = false;
    this.matchSeed = customSeed ?? freshSeed();

    const royalStages = [5, 10, 15, 19, 22, 25];
    const pickedStage = royalStages[Math.abs(this.matchSeed) % royalStages.length];
    this.currentStageNumber = pickedStage;
    this.stageConfig = this.stageRepo.getStageConfig(pickedStage);
    this.opponentNpc = this.stageRepo.getNpc('npc_comb_weirdo');

    const l2 = this.stageRepo.getNpcLoadout('npc_comb_weirdo');
    const l3 = this.stageRepo.getNpcLoadout('npc_lunch_rush');
    const l4 = this.stageRepo.getNpcLoadout('npc_president');
    this.p2Loadout = l2;
    this.extraLoadouts = { P2: l2, P3: l3, P4: l4 };

    this.activeRules = { ...this.ruleRepo.getRulesForMode('SOLO'), draftEnabled: false, roundsToWin: 1 };
    this.setupManager.skipDraft();
    this.versusManager.startMatch('HOTSEAT_PC', 1, 0);
    this.spawnBattleWorld(this.progressRepo.getActiveLoadout(), this.p2Loadout, []);
    this.showToast('👑 4体サバイバル乱戦開幕！生き残れ！');
  }

  private startReplayPlayback(payload: ReplayPayload): void {
    this.route = 'BATTLE';
    this.activeModal = 'NONE';
    this.isReplayPlayback = true;
    this.isVersusMode = false;
    this.matchSeed = payload.seed;
    this.currentStageNumber = Math.max(1, Math.min(25, payload.stageNumber));
    this.stageConfig = this.stageRepo.getStageConfig(this.currentStageNumber);
    this.opponentNpc = this.stageRepo.getNpc(this.stageConfig.npcId);
    this.p2Loadout = payload.p2Loadout;
    this.activeRules = RulePresetStore.decodeRuleCode(payload.ruleCode) ?? this.ruleRepo.getRulesForMode('SOLO');
    this.replayShotQueue = [...payload.shots];
    this.replayWaitTimer = 0.45;

    this.setupManager.skipDraft();
    this.versusManager.startMatch('HOTSEAT_PC', this.activeRules.roundsToWin, 0);
    this.spawnBattleWorld(payload.p1Loadout, payload.p2Loadout, payload.drafts);
  }

  private initRoundOrDraft(): void {
    this.slowMoSec = 0;
    this.slowMoAmount = 0;
    const p1Loadout = this.progressRepo.getActiveLoadout();
    this.matchWinner = null;
    this.turnCounter = 0;

    if (this.activeRules.draftEnabled) {
      this.setupManager.startDraft(
        mixSeed(this.matchSeed, this.versusManager.p1Score + this.versusManager.p2Score),
        this.stageConfig,
        this.isVersusMode,
        this.opponentNpc ?? undefined
      );
      this.spawnBattleWorld(p1Loadout, this.p2Loadout, []);
      this.turnPhase = 'SETUP_DRAFT';
    } else {
      this.setupManager.skipDraft();
      this.spawnBattleWorld(p1Loadout, this.p2Loadout, []);
    }
  }

  /**
   * ルール・ドラフト配置から物理ワールドを組み立てる（本番用と、CPU の先読み用の影武者ワールドで共用）
   */
  private buildBattlePhysics(
    effectiveStage: StageConfig,
    p1Loadout: Loadout,
    p2Loadout: Loadout,
    drafts: ReadonlyArray<DraftPlacement>
  ): { grid: SpatialPacketGrid; world: PhysicsWorld } {
    const grid = new SpatialPacketGrid(effectiveStage, {
      condensationEnabled: this.activeRules.condensationEnabled,
      snapDownEnabled: this.activeRules.snapDownEnabled,
      thermalEnabled: this.activeRules.thermalEnabled
    });
    const world = new PhysicsWorld(effectiveStage, grid, this.activeRules.fallCriterion);

    const p1Vis = this.rulerRepo.getVisualRuler(p1Loadout.rulerId, p1Loadout.skinId, 'P1');
    const p2Vis = this.rulerRepo.getVisualRuler(p2Loadout.rulerId, p2Loadout.skinId, 'P2');

    if (this.isBattleRoyale) {
      const hw = effectiveStage.deskWidth * 0.5;
      const hh = effectiveStage.deskHeight * 0.5;
      const l3 = this.extraLoadouts.P3 ?? p2Loadout;
      const l4 = this.extraLoadouts.P4 ?? p2Loadout;
      const p3Vis = this.rulerRepo.getVisualRuler(l3.rulerId, l3.skinId, 'P3');
      const p4Vis = this.rulerRepo.getVisualRuler(l4.rulerId, l4.skinId, 'P4');

      world.addRuler('ruler_p1', 'P1', p1Vis, { x: 0, y: -hh + 8.5 }, 0);
      world.addRuler('ruler_p2', 'P2', p2Vis, { x: 0, y: hh - 8.5 }, Math.PI);
      world.addRuler('ruler_p3', 'P3', p3Vis, { x: -hw + 10.5, y: 0 }, -Math.PI * 0.5);
      world.addRuler('ruler_p4', 'P4', p4Vis, { x: hw - 10.5, y: 0 }, Math.PI * 0.5);
    } else {
      world.addRuler(
        'ruler_p1',
        'P1',
        p1Vis,
        effectiveStage.playerStart.position,
        effectiveStage.playerStart.yawRad
      );
      world.addRuler(
        'ruler_p2',
        'P2',
        p2Vis,
        effectiveStage.cpuStart.position,
        effectiveStage.cpuStart.yawRad
      );
    }

    // 【V3.0 王様護衛】双方の陣地中央に王冠つき巨大MONO消しゴム（VIP）を配置
    if (!this.isBattleRoyale && this.activeRules.matchRule === 'KINGS_GUARD') {
      const hh = effectiveStage.deskHeight * 0.5;
      const kx1 = Math.max(-12, Math.min(12, -effectiveStage.playerStart.position.x * 1.5));
      const kx2 = Math.max(-12, Math.min(12, -effectiveStage.cpuStart.position.x * 1.5));
      world.addRuler('king_p1', 'P1', resolveKingEraserVisual('P1'), { x: kx1, y: -hh * 0.4 }, 0);
      world.addRuler('king_p2', 'P2', resolveKingEraserVisual('P2'), { x: kx2, y: hh * 0.4 }, Math.PI);
    }

    for (const obs of effectiveStage.obstacles) {
      world.addObstacle(
        obs.id,
        obs.kind,
        this.rulerRepo.getObstacleSpec(obs.kind),
        obs.position,
        obs.yawRad,
        null
      );
    }

    // ドラフト配置オブジェクトの反映（下敷きブースト床・水滴スポイト結露源含む）
    drafts.forEach((d, idx) => {
      const spec = this.rulerRepo.getObstacleSpec(d.kind);
      world.addObstacle(`draft_${d.owner}_${idx}`, d.kind, spec, d.position, d.yawRad, d.owner);
      if (d.kind === 'boost_sheet') {
        grid.applyBoostPad(d.position.x, d.position.y, spec.sizeX ?? 11, spec.sizeY ?? 7, d.yawRad);
      } else if (d.kind === 'water_dropper') {
        grid.addHumiditySource(d.position.x, d.position.y, 13.0);
      }
    });

    // 空間パケット初期ウォームアップ（水筒・スポイト風下の結露生成）
    grid.warmUp(world.getShadowSources(), 24);
    return { grid, world };
  }

  /**
   * ルール設定とドラフト配置結果を反映して決定論的物理ワールドを構築する
   */
  private spawnBattleWorld(
    p1Loadout: Loadout,
    p2Loadout: Loadout,
    drafts: ReadonlyArray<DraftPlacement>
  ): void {
    const effectiveStage: StageConfig = this.activeRules.windEnabled
      ? this.stageConfig
      : { ...this.stageConfig, baseWind: { x: 0, y: 0 } };

    const built = this.buildBattlePhysics(effectiveStage, p1Loadout, p2Loadout, drafts);
    this.packetGrid = built.grid;
    this.physicsWorld = built.world;
    this.worldRecipe = { effectiveStage, p1Loadout, p2Loadout, drafts };
    this.cpuThink = null;
    this.deskFeel.bindStage(`battle|${this.matchSeed}|${effectiveStage.stageNumber}|${effectiveStage.deskWidth}x${effectiveStage.deskHeight}`);
    this.deskFeel.resetBodies();

    this.replayEngine.beginRecording({
      seed: this.matchSeed,
      stageNumber: this.currentStageNumber,
      rules: this.activeRules,
      p1Loadout,
      p2Loadout,
      drafts
    });

    this.gifExporter?.clearBuffer();
    this.simAccumSec = 0;
    this.simFrameCounter = 0;
    this.simElapsedSec = 0;
    this.phaseTimerSec = 0;
    this.fallProgressMap.clear();
    this.notifiedFallenIds.clear();
    this.effects = [];

    this.activeActor = 'P1';
    this.turnPhase = 'AIM';
    this.versusManager.onTurnStarted('P1');
    this.controlledPieceId = null;
    this.resetZeroGState();
    this.setupTurnOrderForRound();
    this.speechFallenIds.clear();
    this.liveSpeech = null;
    this.kingPinchSpokenTurn = -1;
    if (this.activeRules.zeroGMode === 'ALWAYS') {
      this.enterZeroG();
      this.zeroGTransitionSec = 99;
    }
    this.say('MATCH_START');
    this.recordCurrentResearchFrame();
  }

  // =========================================================================
  // 入力・UI アクション・キーボード補助・P2P ハンドラ
  // =========================================================================

  public onFirstInteraction(): void {
    this.soundEngine.unlockAndResume();
  }

  public onPointerMove(worldPos: Vec2, screenPos: Vec2, isTouch = false): void {
    this.pointerWorld = worldPos;
    this.pointerScreen = screenPos;
    this.isTouchInput = isTouch;
  }

  public onDraftBoardTap(worldPos: Vec2): boolean {
    if (this.route !== 'BATTLE' || this.turnPhase !== 'SETUP_DRAFT' || this.activeModal !== 'NONE') {
      return false;
    }
    const ok = this.setupManager.placeOrMoveAt(worldPos, this.stageConfig);
    if (ok) {
      this.soundEngine.playPress();
    }
    return ok;
  }

  public handleKeyDown(key: string): void {
    if (key === 'Escape') {
      if (this.activeModal !== 'NONE') {
        this.onUiAction({ type: 'CLOSE_MODAL' });
      }
      return;
    }
    if (this.activeModal === 'TUTORIAL' && this.tutorialTab === 'FLOW' && (key === 'ArrowRight' || key === 'ArrowLeft')) {
      this.onUiAction({ type: 'TUTORIAL_FLOW_PAGE', delta: key === 'ArrowRight' ? 1 : -1 });
      return;
    }
    if (key === 'f' || key === 'F') {
      this.toggleBrowserFullscreen();
      return;
    }
    if (key === 'Tab') {
      this.onUiAction({ type: 'TOGGLE_CALLOUTS' });
      return;
    }
    if (this.route === 'BATTLE' && this.turnPhase === 'TURN_ROULETTE' && this.activeModal === 'NONE') {
      if (key === ' ' || key === 'Enter') this.spinTurnRoulette();
      return;
    }
    if (this.route === 'BATTLE' && this.turnPhase === 'AIM' && this.activeModal === 'NONE') {
      this.versusManager.handleKeyDown(key, this.activeActor);
    }
  }

  public handleKeyUp(key: string): void {
    if (this.route !== 'BATTLE' || this.turnPhase !== 'AIM' || this.activeModal !== 'NONE') return;
    const activeRuler = this.resolveControlledPiece(this.activeActor);
    if (!activeRuler) return;
    const shot = this.versusManager.handleKeyUp(key, this.activeActor, activeRuler.spec.length);
    if (shot) {
      this.executeActorShot(this.activeActor, shot.anchorLocal, shot.launchDirWorld, shot.chargePower, true);
    }
  }

  public onUiAction(action: UiActionPayload): void {
    switch (action.type) {
      case 'NAVIGATE': {
        this.soundEngine.playUiClick();
        this.activeModal = 'NONE';
        if (action.route === 'HOME') {
          this.p2pConnector.disconnect();
          this.enterHomeSandbox();
        } else {
          this.route = action.route;
        }
        break;
      }

      case 'OPEN_MODAL': {
        this.soundEngine.playUiClick();
        if (action.modal === 'RESEARCH') {
          const total = this.replayEngine.getFrames().length;
          this.researchCursor = Math.max(0, total - 1);
          this.researchPlaying = false;
        }
        if (action.modal === 'TUTORIAL') {
          // 「?」から開いたときは、まず 1 ゲームの流れの最初のページから
          this.tutorialTab = 'FLOW';
          this.tutorialFlowPage = 0;
        }
        this.activeModal = action.modal;
        break;
      }

      case 'OPEN_UPGRADE_MODAL': {
        this.soundEngine.playUiClick();
        this.openUpgradeModal(action.reason);
        break;
      }

      case 'OPEN_DOWNLOAD_URL': {
        this.soundEngine.playPurchase();
        this.openExternalDownloadPage();
        break;
      }

      case 'OPEN_DONATE_URL': {
        this.soundEngine.playPurchase();
        const ok = RULER_FLICK_STORE_BRIDGE.openDonatePage();
        this.showToast(ok ? '☕ 応援ドネーション画面を開きました！感謝！' : 'ストアURLをコピーしました！');
        break;
      }

      case 'START_DAILY_CHALLENGE': {
        this.soundEngine.playUiClick();
        const maxSt = isWebTrialEdition() ? TRIAL_MAX_SOLO_STAGE : this.stageRepo.getTotalStages();
        const daily = DailyChallengeEngine.getDailyChallenge({
          gameId: 'ruler-flick',
          maxSelectableStage: maxSt
        });
        this.activeModal = 'NONE';
        this.startSoloBattle(daily.stageNumber, daily.seed);
        this.showToast(`📅 本日の課題 [${daily.dateKey}] 第${daily.stageNumber}話 / PAR:${daily.targetTurns}手`);
        break;
      }

      case 'CLOSE_MODAL': {
        if (this.activeModal === 'TUTORIAL') {
          this.progressRepo.markTutorialSeen();
        }
        this.activeModal = 'NONE';
        this.soundEngine.playUiClick();
        break;
      }

      case 'TOGGLE_MUTE': {
        this.soundEngine.toggleMute();
        break;
      }

      case 'TOGGLE_FULLSCREEN': {
        this.soundEngine.playUiClick();
        this.toggleBrowserFullscreen();
        break;
      }

      case 'TOGGLE_CALLOUTS': {
        this.showAllCallouts = !this.showAllCallouts;
        this.soundEngine.playUiClick();
        break;
      }

      case 'SET_TUTORIAL_TAB': {
        this.tutorialTab = action.tab;
        this.soundEngine.playUiClick();
        break;
      }

      case 'TUTORIAL_FLOW_PAGE': {
        this.tutorialFlowPage = Math.max(0, Math.min(GAME_FLOW_PAGE_COUNT - 1, this.tutorialFlowPage + action.delta));
        this.soundEngine.playUiClick();
        break;
      }

      case 'SET_SHOP_CATEGORY': {
        this.shopCategory = action.category;
        this.soundEngine.playUiClick();
        break;
      }

      case 'BUY_OR_EQUIP': {
        this.handleShopTransaction(action.category, action.itemId);
        break;
      }

      case 'SELECT_SOLO_STAGE': {
        if (!isSoloStageAvailableInCurrentEdition(action.stageNumber)) {
          this.soundEngine.playUiClick();
          const stTitle = this.stageRepo.getStageConfig(action.stageNumber).title;
          this.openUpgradeModal(`第${action.stageNumber}話「${stTitle}」（全25ステージ）`);
          break;
        }
        if (action.stageNumber <= this.progressRepo.getProfile().unlockedStage) {
          this.soundEngine.playUiClick();
          this.startSoloBattle(action.stageNumber);
        } else {
          this.soundEngine.playUiDeny();
        }
        break;
      }

      case 'START_VERSUS': {
        this.soundEngine.playUiClick();
        this.startVersusBattle(action.subMode);
        break;
      }

      case 'START_ROYAL': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('👑 4体同時サバイバル乱戦（バトルロイヤル）');
          break;
        }
        this.soundEngine.playUiClick();
        this.startRoyalBattle();
        break;
      }

      case 'P2P_CREATE_ROOM': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('📡 P2P オンライン通信対戦');
          break;
        }
        this.soundEngine.playUiClick();
        void this.p2pConnector.createRoom().then((pin) => {
          this.showToast(`4桁ルーム作成完了: PIN [${pin}]`);
        });
        break;
      }

      case 'P2P_JOIN_PIN_PROMPT': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('📡 P2P オンライン通信対戦');
          break;
        }
        const pin = typeof window !== 'undefined' && window.prompt ? window.prompt('4桁の合言葉PINを入力:', '') : null;
        if (pin && pin.trim()) {
          this.p2pConnector.joinByPin(pin.trim());
          this.showToast(`PIN [${pin.trim()}] へ接続中...`);
        }
        break;
      }

      case 'P2P_COPY_OFFER': {
        const token = this.p2pConnector.getLocalSignalToken() || this.p2pConnector.getRoomPin();
        this.copyToClipboard(token);
        this.showToast('招待コードをコピーしました');
        break;
      }

      case 'P2P_PASTE_TOKEN_PROMPT': {
        const token =
          typeof window !== 'undefined' && window.prompt ? window.prompt('相手の接続コードを貼り付け:', '') : null;
        if (token && token.trim()) {
          if (this.p2pConnector.getRole() === 'HOST') {
            void this.p2pConnector.applyAnswerToken(token.trim()).then((ok) => {
              this.showToast(ok ? 'P2P接続が開通しました！' : '無効なコードです');
            });
          } else {
            void this.p2pConnector.acceptOfferAndCreateAnswer(token.trim()).then((ans) => {
              if (ans) {
                this.copyToClipboard(ans);
                this.showToast('応答コードをコピーしました！ホストに渡してください');
              }
            });
          }
        }
        break;
      }

      case 'DRAFT_SELECT_KIND': {
        this.setupManager.selectCandidate(action.kind);
        this.soundEngine.playUiClick();
        break;
      }

      case 'DRAFT_ROTATE': {
        this.setupManager.rotateCurrent(action.deltaRad);
        this.soundEngine.playUiClick();
        break;
      }

      case 'SPIN_TURN_ROULETTE': {
        this.spinTurnRoulette();
        break;
      }

      case 'DRAFT_READY': {
        this.soundEngine.playUiClick();
        const isLocal2P = this.isVersusMode && this.versusManager.subMode !== 'P2P_ONLINE';
        const snapBefore = this.setupManager.getSnapshot();
        const allReady = this.setupManager.confirmReady(isLocal2P);

        if (this.isVersusMode && this.versusManager.subMode === 'P2P_ONLINE') {
          this.p2pConnector.send({ type: 'DRAFT_COMMIT', placement: snapBefore.p1Placement });
        }

        if (allReady) {
          this.spawnBattleWorld(
            this.progressRepo.getActiveLoadout(),
            this.p2Loadout,
            this.setupManager.getFinalPlacements()
          );
        }
        break;
      }

      case 'SET_RULE_TARGET': {
        this.ruleEditTarget = action.target;
        this.soundEngine.playUiClick();
        break;
      }

      case 'TOGGLE_RULE_BOOL': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('⚙ カスタムルール自由編集＆QR共有');
          break;
        }
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        this.ruleRepo.updateRules(this.ruleEditTarget, { [action.key]: !cur[action.key] });
        this.soundEngine.playUiClick();
        break;
      }

      case 'CYCLE_RULE_ROUNDS': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('⚙ カスタムルール自由編集＆QR共有');
          break;
        }
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        const next = cur.roundsToWin === 1 ? 2 : cur.roundsToWin === 2 ? 3 : 1;
        this.ruleRepo.updateRules(this.ruleEditTarget, { roundsToWin: next });
        this.soundEngine.playUiClick();
        break;
      }

      case 'CYCLE_RULE_TIMER': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('⚙ カスタムルール自由編集＆QR共有');
          break;
        }
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        const order: Array<0 | 10 | 20 | 30> = [0, 10, 20, 30];
        const next = order[(order.indexOf(cur.turnTimeLimitSec) + 1) % order.length];
        this.ruleRepo.updateRules(this.ruleEditTarget, { turnTimeLimitSec: next });
        this.soundEngine.playUiClick();
        break;
      }

      case 'TOGGLE_RULE_FALL': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('⚙ カスタムルール自由編集＆QR共有');
          break;
        }
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        this.ruleRepo.updateRules(this.ruleEditTarget, {
          fallCriterion: cur.fallCriterion === 'COM' ? 'EDGE_TOUCH' : 'COM'
        });
        this.soundEngine.playUiClick();
        break;
      }

      case 'CYCLE_RULE_MULT': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('⚙ カスタムルール自由編集＆QR共有');
          break;
        }
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        const order: Array<0.5 | 1.0 | 2.0> = [0.5, 1.0, 2.0];
        const next = order[(order.indexOf(cur.pointMultiplier) + 1) % order.length];
        this.ruleRepo.updateRules(this.ruleEditTarget, { pointMultiplier: next });
        this.soundEngine.playUiClick();
        break;
      }

      case 'APPLY_RULE_PRESET': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('⚙ カスタムルール自由編集＆QR共有');
          break;
        }
        this.ruleRepo.applyPreset(this.ruleEditTarget, action.presetId);
        this.soundEngine.playUiClick();
        this.showToast('プリセットを適用しました');
        break;
      }

      case 'SAVE_RULE_PRESET': {
        if (isWebTrialEdition()) {
          this.soundEngine.playUiClick();
          this.openUpgradeModal('⚙ カスタムルール自由編集＆QR共有');
          break;
        }
        const n = this.ruleRepo.getState().presets.length + 1;
        this.ruleRepo.saveAsPreset(this.ruleEditTarget, `マイルール#${n}`);
        this.soundEngine.playPurchase();
        this.showToast('現在の設定をプリセット保存しました');
        break;
      }

      case 'COPY_RULE_CODE': {
        const code = this.ruleRepo.exportCode(this.ruleEditTarget);
        this.copyToClipboard(code);
        this.soundEngine.playUiClick();
        this.showToast(`ルールコード [${code}] をコピーしました`);
        break;
      }

      case 'IMPORT_RULE_CODE_PROMPT': {
        const raw = typeof window !== 'undefined' && window.prompt ? window.prompt('ルールコードを入力 (例: RF2-1F-1-0-0-10):', '') : null;
        if (raw) {
          const ok = this.ruleRepo.importCode(this.ruleEditTarget, raw);
          if (ok) {
            this.soundEngine.playPurchase();
            this.showToast('ルールコードを読み込みました！');
          } else {
            this.soundEngine.playUiDeny();
            this.showToast('無効なルールコードです');
          }
        }
        break;
      }

      case 'RESEARCH_TOGGLE_PLAY': {
        this.researchPlaying = !this.researchPlaying;
        if (this.researchPlaying && this.researchCursor >= this.replayEngine.getFrames().length - 1) {
          this.researchCursor = 0;
        }
        this.soundEngine.playUiClick();
        break;
      }

      case 'RESEARCH_STEP_FRAME': {
        this.researchPlaying = false;
        const maxIdx = Math.max(0, this.replayEngine.getFrames().length - 1);
        this.researchCursor = Math.max(0, Math.min(maxIdx, Math.floor(this.researchCursor) + action.delta));
        this.soundEngine.playUiClick();
        break;
      }

      case 'RESEARCH_CYCLE_SPEED': {
        this.researchSpeed = this.researchSpeed === 0.25 ? 0.5 : this.researchSpeed === 0.5 ? 1.0 : 0.25;
        this.soundEngine.playUiClick();
        break;
      }

      case 'RESEARCH_SEEK_RATIO': {
        this.researchPlaying = false;
        const maxIdx = Math.max(0, this.replayEngine.getFrames().length - 1);
        this.researchCursor = Math.round(action.ratio * maxIdx);
        break;
      }

      case 'RESEARCH_TOGGLE_LAYER': {
        if (action.layer === 'PRESSURE') this.showPressureHeatmap = !this.showPressureHeatmap;
        else if (action.layer === 'WIND_WET') this.showWindCondensationMap = !this.showWindCondensationMap;
        else this.showTrajectoryVectors = !this.showTrajectoryVectors;
        this.soundEngine.playUiClick();
        break;
      }

      case 'SHARE_REPLAY_URL': {
        const res = this.shareKit.shareReplayUrl(this.isTouchInput);
        this.shareCopiedFlashSec = 2.0;
        this.soundEngine.playPurchase();
        this.showToast(res.toastMessage);
        break;
      }

      case 'EXPORT_BEST_GIF': {
        this.gifExporting = true;
        const res = this.shareKit.downloadBestGif();
        this.gifExporting = false;
        if (res.ok) {
          this.soundEngine.playPurchase();
        } else {
          this.soundEngine.playUiDeny();
        }
        this.showToast(res.toastMessage);
        break;
      }

      case 'SHARE_TO_X': {
        this.soundEngine.playUiClick();
        const lead =
          this.route === 'BATTLE' && this.turnPhase === 'MATCH_RESULT'
            ? `『RULER FLICK』第${this.currentStageNumber}話「${this.stageConfig.title}」で定規バトル！`
            : '放課後の机上物理バトル『RULER FLICK』[SERIES 01/06]';
        const xRes = this.shareKit.shareToX(lead);
        if (xRes.gifAttached === 'DOWNLOADED') {
          this.showToast('GIF SAVED! → X投稿画面へドラッグで添付');
        }
        break;
      }

      // ---- V3.0 ルール拡張 ----
      case 'CYCLE_RULE_ZERO_G': {
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget).zeroGMode;
        const next = cur === 'OFF' ? 'EVENT' : cur === 'EVENT' ? 'ALWAYS' : 'OFF';
        this.ruleRepo.updateRules(this.ruleEditTarget, { zeroGMode: next });
        this.soundEngine.playUiClick();
        break;
      }

      case 'TOGGLE_RULE_KINGS_GUARD': {
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget).matchRule;
        this.ruleRepo.updateRules(this.ruleEditTarget, { matchRule: cur === 'KINGS_GUARD' ? 'STANDARD' : 'KINGS_GUARD' });
        this.soundEngine.playUiClick();
        break;
      }

      // ---- V3.0 ホーム画面ウィザード（ステップ式モード選択） ----
      case 'OPEN_MODE_WIZARD': {
        this.soundEngine.playUiClick();
        this.miniGuideDismissed = true;
        this.modeWizard = { open: true, step: 0, players: null };
        break;
      }

      case 'WIZARD_PICK_PLAYERS': {
        this.soundEngine.playUiClick();
        this.modeWizard = { open: true, step: 1, players: action.players };
        break;
      }

      case 'WIZARD_BACK': {
        this.soundEngine.playUiClick();
        this.modeWizard =
          this.modeWizard.step === 1 ? { open: true, step: 0, players: null } : { open: false, step: 0, players: null };
        break;
      }

      case 'WIZARD_PICK_RULE': {
        const target: 'SOLO' | 'VERSUS' = this.modeWizard.players === 'VERSUS' ? 'VERSUS' : 'SOLO';
        if (action.rule === 'KINGS_GUARD') {
          this.ruleRepo.updateRules(target, { matchRule: 'KINGS_GUARD', zeroGMode: 'EVENT' });
        } else if (action.rule === 'CHAOS') {
          this.ruleRepo.updateRules(target, { matchRule: 'STANDARD', zeroGMode: 'ALWAYS' });
        } else {
          this.ruleRepo.updateRules(target, { matchRule: 'STANDARD', zeroGMode: 'EVENT' });
        }
        this.soundEngine.playPurchase();
        this.modeWizard = { open: false, step: 0, players: null };
        this.route = target === 'VERSUS' ? 'VERSUS_LOBBY' : 'SOLO_SELECT';
        break;
      }

      case 'DISMISS_MINI_GUIDE': {
        this.miniGuideDismissed = true;
        this.soundEngine.playUiClick();
        break;
      }

      case 'REMATCH_OR_NEXT': {
        this.soundEngine.playUiClick();
        if (this.isBattleRoyale) {
          this.startRoyalBattle();
        } else if (this.isVersusMode) {
          this.startVersusBattle(this.versusManager.subMode);
        } else if (action.nextStage) {
          const nextNum = this.currentStageNumber + 1;
          if (!isSoloStageAvailableInCurrentEdition(nextNum)) {
            this.openUpgradeModal('第6話以降の全25ステージ＆全32種カオス文具');
            break;
          }
          this.startSoloBattle(nextNum);
        } else {
          this.startSoloBattle(this.currentStageNumber);
        }
        break;
      }
    }
  }

  private handleShopTransaction(category: StationeryCategory, itemId: string): void {
    if (!isCatalogItemAvailableInCurrentEdition(category, itemId)) {
      this.soundEngine.playUiClick();
      let itemName = itemId;
      if (category === 'RULERS') itemName = this.rulerRepo.getRulerSpec(itemId as never).name;
      else if (category === 'SKINS') itemName = this.rulerRepo.getSkin(itemId as never).name;
      else if (category === 'PENCILS') itemName = this.rulerRepo.getPencilSpec(itemId as never).name;
      else itemName = this.rulerRepo.getCapSpec(itemId as never).name;
      this.openUpgradeModal(`限定文具「${itemName}」の購入・装備`);
      return;
    }

    let price = 0;
    if (category === 'RULERS') price = this.rulerRepo.getRulerSpec(itemId as never).pricePt;
    else if (category === 'SKINS') price = this.rulerRepo.getSkin(itemId as never).pricePt;
    else if (category === 'PENCILS') price = this.rulerRepo.getPencilSpec(itemId as never).pricePt;
    else price = this.rulerRepo.getCapSpec(itemId as never).pricePt;

    const res = this.progressRepo.buyOrEquipItem(category, itemId, price);
    if (!res.success) {
      this.soundEngine.playUiDeny();
      return;
    }
    if (res.purchased) this.soundEngine.playPurchase();
    else this.soundEngine.playUiClick();

    if (this.route === 'HOME') {
      this.enterHomeSandbox();
    }
  }

  private handleP2PMessage(msg: P2PWireMessage): void {
    if (msg.type === 'HELLO_INIT') {
      this.p2Loadout = msg.loadout;
      this.activeRules = RulePresetStore.decodeRuleCode(msg.ruleCode) ?? this.ruleRepo.getRulesForMode('VERSUS');
      this.startVersusBattle('P2P_ONLINE', msg.seed, msg.stageNumber);
      return;
    }
    if (msg.type === 'DRAFT_COMMIT') {
      const allReady = this.setupManager.applyRemotePlacement(msg.placement);
      if (allReady) {
        this.spawnBattleWorld(
          this.progressRepo.getActiveLoadout(),
          this.p2Loadout,
          this.setupManager.getFinalPlacements()
        );
      }
      return;
    }
    if (msg.type === 'TURN_SHOT') {
      this.executeActorShot('P2', msg.shot.anchorLocal, msg.shot.launchDirWorld, msg.shot.chargePower, false);
    }
  }

  public queryInteractiveRuler(worldPos?: Vec2): {
    canInteract: boolean;
    spec: RulerSpec;
    position: Vec2;
    yaw: number;
    maxChargeScale: number;
  } | null {
    if (this.activeModal !== 'NONE' || this.isReplayPlayback) return null;
    if (this.route !== 'HOME' && this.route !== 'BATTLE') return null;

    if (this.route === 'BATTLE') {
      if (this.turnPhase !== 'AIM' && this.turnPhase !== 'CHARGING') return null;
      if (!this.isVersusMode && this.activeActor !== 'P1') return null;
      if (this.isVersusMode && this.versusManager.subMode === 'P2P_ONLINE' && this.activeActor !== 'P1') return null;
    }

    const targetOwner: Owner = this.route === 'HOME' ? 'P1' : this.activeActor;
    // 【V3.0 王様護衛】押した位置にある自駒（定規 or 王様消しゴム）を操作対象に選ぶ
    if (worldPos && this.turnPhase !== 'CHARGING') {
      const own = this.physicsWorld.rulers.filter((r) => r.owner === targetOwner && !r.isFallen);
      let picked: RulerBodyEntity | null = null;
      let bestD = Infinity;
      for (const r of own) {
        const { yaw: py } = extractEulerAndFlip(r.body.quaternion);
        const dx = worldPos.x - r.body.position.x;
        const dy = worldPos.y - r.body.position.y;
        const lx = dx * Math.cos(-py) - dy * Math.sin(-py);
        const ly = dx * Math.sin(-py) + dy * Math.cos(-py);
        const inside = isPointInConvexPolygon(lx, ly, r.spec.localPolygon);
        const d = inside ? -1 : Math.hypot(dx, dy);
        if (d < bestD) {
          bestD = d;
          picked = r;
        }
      }
      if (picked) this.controlledPieceId = picked.id;
    }
    const ruler = this.resolveControlledPiece(targetOwner);
    if (!ruler || ruler.isFallen) return null;

    const { yaw } = extractEulerAndFlip(ruler.body.quaternion);
    const capSpec = this.rulerRepo.getCapSpec(this.progressRepo.getActiveLoadout().capId);

    return {
      canInteract: true,
      spec: ruler.spec,
      position: { x: ruler.body.position.x, y: ruler.body.position.y },
      yaw,
      maxChargeScale: capSpec.maxChargeScale
    };
  }

  public onAnchorDown(anchorLocal: Vec2): void {
    this.turnPhase = 'CHARGING';
    this.chargeAnchorLocal = anchorLocal;
    this.chargeBendRatio = 0;
    this.chargeEdgeProximity = 0;
    this.prevCreakRatio = 0;
    this.soundEngine.playPress();
  }

  public onBendDrag(params: {
    anchorLocal: Vec2;
    cursorWorld: Vec2;
    launchDirWorld: Vec2;
    bendRatio: number;
    distanceToEdgeRatio: number;
  }): void {
    if (this.turnPhase !== 'CHARGING') return;
    this.chargeAnchorLocal = params.anchorLocal;
    this.chargeLaunchDirWorld = params.launchDirWorld;
    this.chargeBendRatio = params.bendRatio;
    this.chargeEdgeProximity = params.distanceToEdgeRatio;

    if (Math.abs(params.bendRatio - this.prevCreakRatio) > 0.11) {
      this.prevCreakRatio = params.bendRatio;
      this.soundEngine.playCreak(params.bendRatio);
    }
    this.soundEngine.audioKit.playLimitGaugeWarning(params.distanceToEdgeRatio);
  }

  public onEdgeSnapFire(params: { anchorLocal: Vec2; launchDirWorld: Vec2; chargePower: number }): void {
    if (this.turnPhase !== 'CHARGING') return;
    const actor: Owner = this.route === 'HOME' ? 'P1' : this.activeActor;
    this.executeActorShot(actor, params.anchorLocal, params.launchDirWorld, params.chargePower, true);
  }

  public onCancelCharge(): void {
    if (this.turnPhase === 'CHARGING') {
      this.turnPhase = 'AIM';
      this.chargeBendRatio = 0;
      this.chargeEdgeProximity = 0;
    }
  }

  private getLoadoutForOwner(actor: Owner): Loadout {
    if (actor === 'P1') return this.progressRepo.getActiveLoadout();
    return this.extraLoadouts[actor] ?? this.p2Loadout ?? this.progressRepo.getActiveLoadout();
  }

  private findNextAliveActor(afterActor: Owner): Owner {
    const order: ReadonlyArray<Owner> = this.isBattleRoyale ? ['P1', 'P2', 'P3', 'P4'] : ['P1', 'P2'];
    const startIdx = Math.max(0, order.indexOf(afterActor));
    for (let step = 1; step <= order.length; step++) {
      const cand = order[(startIdx + step) % order.length];
      if (this.physicsWorld.rulers.some((x) => x.owner === cand && !x.isFallen)) return cand;
    }
    return 'P1';
  }

  // =========================================================================
  // 【V3.0】王様護衛（KING'S GUARD）・駒選択・無重力タイム・ライブ発言
  // =========================================================================

  private isKingsGuard(): boolean {
    return this.route === 'BATTLE' && !this.isBattleRoyale && this.activeRules?.matchRule === 'KINGS_GUARD';
  }

  private findPiece(owner: Owner, kind: 'RULER' | 'KING'): RulerBodyEntity | null {
    return this.physicsWorld.rulers.find((r) => r.owner === owner && r.isKing === (kind === 'KING')) ?? null;
  }

  /**
   * 手番の操作対象駒：選択中の駒 → 生きている定規 → 生きている王様の順
   */
  private resolveControlledPiece(actor: Owner): RulerBodyEntity | null {
    if (this.controlledPieceId) {
      const sel = this.physicsWorld.rulers.find((r) => r.id === this.controlledPieceId);
      if (sel && sel.owner === actor && !sel.isFallen) return sel;
    }
    const ruler = this.findPiece(actor, 'RULER');
    if (ruler && !ruler.isFallen) return ruler;
    const king = this.findPiece(actor, 'KING');
    if (king && !king.isFallen) return king;
    return ruler ?? null;
  }

  /** その陣営が敗北条件を満たしたか（通常: 定規落下 / 王様護衛: 王様落下） */
  private isOwnerDefeated(owner: Owner): boolean {
    if (this.isKingsGuard()) {
      return Boolean(this.findPiece(owner, 'KING')?.isFallen);
    }
    return Boolean(this.findPiece(owner, 'RULER')?.isFallen);
  }

  private kingDangerOf(r: RulerBodyEntity): number {
    if (!r.isKing || r.isFallen) return 0;
    const hw = this.stageConfig.deskWidth * 0.5;
    const hh = this.stageConfig.deskHeight * 0.5;
    const gap = Math.min(hw - Math.abs(r.body.position.x), hh - Math.abs(r.body.position.y)) - r.spec.length * 0.35;
    return Math.max(0, Math.min(1, 1 - gap / 6.0));
  }

  private say(event: LiveReactionEvent): void {
    if (this.isVersusMode || this.isReplayPlayback || !this.opponentNpc || this.route !== 'BATTLE') return;
    if (this.liveSpeech && this.liveSpeech.ageSec < 1.2 && event !== 'OPP_FELL' && event !== 'PLAYER_FELL') return;
    const r = pickLiveReaction(this.opponentNpc.persona, event, this.turnCounter * 7 + this.matchSeed);
    this.liveSpeech = { speaker: 'OPPONENT', text: r.text, ageSec: 0, mood: r.mood };
  }

  private enterZeroG(): void {
    this.zeroGActive = true;
    this.zeroGTurnsLeft = 2;
    this.zeroGTransitionSec = 0;
    this.turnsSinceZeroG = 0;
    this.impactEnergyAccum = 0;
    this.physicsWorld.enterZeroGravity(this.activeRules.zeroGMode !== 'ALWAYS');
    this.soundEngine.startZeroGAmbient();
    this.say('ZERO_G');
  }

  private triggerGravityReturn(): void {
    this.zeroGActive = false;
    this.zeroGTurnsLeft = 0;
    this.zeroGTransitionSec = 0;
    this.shockwaveSec = 0;
    this.physicsWorld.exitZeroGravity();
    this.soundEngine.stopZeroGAmbient();
    this.soundEngine.playGravityReturnBoom();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.9);
    this.hitStopRemainingMs = 60;
    this.settlingAfterGravityShock = true;
    this.simElapsedSec = 0;
    this.say('GRAVITY_BACK');
  }

  private resetZeroGState(): void {
    if (this.zeroGActive) this.soundEngine.stopZeroGAmbient();
    this.zeroGActive = false;
    this.zeroGTurnsLeft = 0;
    this.zeroGTransitionSec = 99;
    this.shockwaveSec = -1;
    this.turnsSinceZeroG = 0;
    this.impactEnergyAccum = 0;
    this.settlingAfterGravityShock = false;
  }

  /**
   * 1ターンのシミュレーション静止時に呼ぶ。手番を進めてよければ true。
   * 無重力の発動・継続・重力復帰（ショックの着地待ち）を決定論的に管理する。
   */
  private advanceZeroGScheduleOnSettle(): boolean {
    if (this.settlingAfterGravityShock) {
      this.settlingAfterGravityShock = false;
      return true;
    }
    const mode = this.activeRules.zeroGMode;
    if (this.zeroGActive) {
      if (mode === 'ALWAYS') {
        this.physicsWorld.freezeDrift();
        return true;
      }
      this.zeroGTurnsLeft--;
      if (this.zeroGTurnsLeft <= 0) {
        this.triggerGravityReturn();
        return false; // 叩きつけ・場外落下を見届ける
      }
      this.physicsWorld.freezeDrift();
      return true;
    }
    if (mode === 'EVENT') {
      this.turnsSinceZeroG++;
      if (this.turnsSinceZeroG >= 3 || this.impactEnergyAccum >= 3.2) {
        this.enterZeroG();
      }
    }
    return true;
  }

  private executeActorShot(
    actor: Owner,
    anchorLocal: Vec2,
    launchDirWorld: Vec2,
    chargePower: number,
    broadcastIfP2P: boolean,
    pieceId?: string
  ): void {
    const loadout = this.getLoadoutForOwner(actor);
    const pencil = this.rulerRepo.getPencilSpec(loadout.pencilId);
    const cap = this.rulerRepo.getCapSpec(loadout.capId);

    // 決定論的カオス文房具補正（バトルロッカー暴発・ペットボトル蓋支点ブレ・コンパス針傷痕）
    const gearRng = new PRNG(mixSeed(this.matchSeed, this.turnCounter * 31 + 777));
    let finalAnchor = anchorLocal;
    if (cap.anchorJitterCm && cap.anchorJitterCm > 0) {
      finalAnchor = {
        x: anchorLocal.x + gearRng.range(-cap.anchorJitterCm, cap.anchorJitterCm),
        y: anchorLocal.y + gearRng.range(-cap.anchorJitterCm * 0.5, cap.anchorJitterCm * 0.5)
      };
    }

    let finalDir = launchDirWorld;
    if (pencil.angleJitterRad && pencil.angleJitterRad > 0) {
      const baseAng = Math.atan2(launchDirWorld.y, launchDirWorld.x);
      const jittered = baseAng + gearRng.range(-pencil.angleJitterRad, pencil.angleJitterRad);
      finalDir = { x: Math.cos(jittered), y: Math.sin(jittered) };
    }

    let homerunMul = 1.0;
    if (pencil.randomHomerunChance && gearRng.next() < pencil.randomHomerunChance) {
      homerunMul = 1.48;
      if (actor === 'P1') {
        this.showToast('🦵 バネ暴発ホームラン！！威力1.48倍！');
      }
    }

    const piece = pieceId
      ? this.physicsWorld.rulers.find((r) => r.id === pieceId && !r.isFallen)
      : this.resolveControlledPiece(actor);
    const rulerId = piece?.id ?? `ruler_${actor.toLowerCase()}`;
    const targetRuler = this.physicsWorld.rulers.find((r) => r.id === rulerId);

    if (cap.leavesNeedleScratch && targetRuler) {
      const rot = extractEulerAndFlip(targetRuler.body.quaternion);
      const wx = targetRuler.body.position.x + finalAnchor.x * Math.cos(rot.yaw) - finalAnchor.y * Math.sin(rot.yaw);
      const wy = targetRuler.body.position.y + finalAnchor.x * Math.sin(rot.yaw) + finalAnchor.y * Math.cos(rot.yaw);
      this.spawnEffect('needle_scratch', wx, wy, finalDir.x * 0.4, finalDir.y * 0.4, 1.35, 14.0, 'rgba(255, 245, 220, 0.78)');
    }

    this.physicsWorld.applyEdgeSnapImpulse(rulerId, finalAnchor, finalDir, chargePower, {
      powerScale: pencil.powerScale * cap.powerScale * homerunMul,
      spinTorqueScale: pencil.spinTorqueScale,
      hopZScale: cap.hopZScale + (pencil.scoopHopBonus ?? 0)
    });

    if (targetRuler?.isKing) {
      this.soundEngine.playRubberThud(Math.min(1, chargePower * homerunMul));
    } else {
      this.soundEngine.playFlick(Math.min(1, chargePower * homerunMul));
    }
    if (actor === 'P1' && chargePower * homerunMul > 0.92 && this.route === 'BATTLE') {
      this.say('SUPER_SHOT');
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, chargePower * homerunMul * 0.25);

    if (this.route === 'BATTLE' && !this.isReplayPlayback) {
      const isDefaultPiece = rulerId === `ruler_${actor.toLowerCase()}`;
      const shotRec: TurnShotRecord = isDefaultPiece
        ? { actor, anchorLocal, launchDirWorld, chargePower }
        : { actor, anchorLocal, launchDirWorld, chargePower, pieceId: rulerId };
      this.replayEngine.recordShot(shotRec);
      if (broadcastIfP2P && this.isVersusMode && this.versusManager.subMode === 'P2P_ONLINE') {
        this.p2pConnector.send({ type: 'TURN_SHOT', shot: shotRec });
      }
    }

    this.chargeBendRatio = 0;
    this.chargeEdgeProximity = 0;
    this.turnPhase = 'SIMULATING';
    this.simElapsedSec = 0;
    this.turnCounter++;
    this.controlledPieceId = null;
  }

  // =========================================================================
  // メインフレーム更新 (固定ステップ 1/60s 決定論的進行)
  // =========================================================================

  public update(dtSec: number): GameBattleUiState {
    let dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.deskFeel.tick(dt);
    for (const tap of this.deskFeel.takeTaps()) this.soundEngine.playTeeterTap(tap);
    this.shakePhase += dt * 48.0;
    this.shakeIntensity *= Math.exp(-10.0 * dt);
    this.lastPointDelta.ageSec += dt;
    this.shareCopiedFlashSec = Math.max(0, this.shareCopiedFlashSec - dt);
    this.zeroGTransitionSec += dt;
    if (this.shockwaveSec >= 0) {
      this.shockwaveSec += dt;
      if (this.shockwaveSec > 0.9) this.shockwaveSec = -1;
    }
    if (this.liveSpeech) {
      this.liveSpeech.ageSec += dt;
      if (this.liveSpeech.ageSec > 3.0) this.liveSpeech = null;
    }
    this.kingWarnCooldown = Math.max(0, this.kingWarnCooldown - dt);
    if (this.statusToast) {
      this.statusToast.ageSec += dt;
      if (this.statusToast.ageSec > 2.5) this.statusToast = null;
    }

    // P2Pロビーで HOST が接続成立した瞬間、バトル初期化パケットを送出して開始
    if (
      this.route === 'VERSUS_LOBBY' &&
      this.p2pConnector.getStatus() === 'CONNECTED' &&
      this.p2pConnector.getRole() === 'HOST'
    ) {
      const seed = freshSeed();
      const ruleCode = this.ruleRepo.exportCode('VERSUS');
      this.p2pConnector.send({
        type: 'HELLO_INIT',
        seed,
        stageNumber: 6,
        ruleCode,
        loadout: this.progressRepo.getActiveLoadout()
      });
      this.startVersusBattle('P2P_ONLINE', seed, 6);
    }

    // 研究モード再生中のカーソル進行
    if (this.activeModal === 'RESEARCH') {
      if (this.researchPlaying) {
        const frames = this.replayEngine.getFrames();
        this.researchCursor += dt * 60 * this.researchSpeed;
        if (this.researchCursor >= frames.length - 1) {
          this.researchCursor = Math.max(0, frames.length - 1);
          this.researchPlaying = false;
        }
      }
      this.soundEngine.updateSlide(0, 0);
      return this.buildUiState();
    }

    if (this.activeModal !== 'NONE' || this.route === 'SOLO_SELECT' || this.route === 'VERSUS_LOBBY') {
      this.soundEngine.updateSlide(0, 0);
      return this.buildUiState();
    }

    // 学校環境アンビエント音響（蛍光灯ハム・秒針・窓風・遠くの校庭反響）の駆動
    this.soundEngine.updateSchoolAmbient(dt, this.stageConfig.theme);

    // ホーム画面のライブ試し弾き更新
    if (this.route === 'HOME') {
      this.stepDeterministicPhysics(dt, false);
      const r1 = this.physicsWorld.rulers[0];
      if (r1 && r1.isFallen) {
        this.enterHomeSandbox();
      } else if (this.turnPhase === 'SIMULATING' && (this.physicsWorld.areAllBodiesSettled() || this.simElapsedSec > 3.5)) {
        this.turnPhase = 'AIM';
      }
      this.updateEffects(dt);
      return this.buildUiState();
    }

    // バトル画面
    if (this.hitStopRemainingMs > 0) {
      this.hitStopRemainingMs = Math.max(0, this.hitStopRemainingMs - dt * 1000);
      this.updateEffects(dt * 0.25);
      return this.buildUiState();
    }

    // 決着の瞬間のスローモーション（物理は固定ステップなので、進める時間を縮めるだけで決定論は保たれる）
    if (this.slowMoSec > 0) {
      this.slowMoSec = Math.max(0, this.slowMoSec - dt);
      this.slowMoAmount = Math.min(1, this.slowMoSec / 0.25);
      dt *= 1 - SLOW_MO_DEPTH * this.slowMoAmount;
    } else {
      this.slowMoAmount = 0;
    }

    const isHumanAim = this.turnPhase === 'AIM' || this.turnPhase === 'CHARGING';
    const vsTick = this.versusManager.update(dt, isHumanAim && !this.isReplayPlayback);
    if (vsTick.timedOut && isHumanAim) {
      // 制限時間切れ時は微弱ショットでターン交代
      this.executeActorShot(this.activeActor, { x: 0, y: 0 }, { x: 0, y: this.activeActor === 'P1' ? 1 : -1 }, 0.12, true);
    }

    // リプレイ再生時の自動ショット発火
    if (this.isReplayPlayback && (this.turnPhase === 'AIM' || this.turnPhase === 'CPU_THINKING')) {
      this.replayWaitTimer -= dt;
      if (this.replayWaitTimer <= 0 && this.replayShotQueue.length > 0) {
        const nextShot = this.replayShotQueue.shift()!;
        this.activeActor = nextShot.actor;
        this.executeActorShot(
          nextShot.actor,
          nextShot.anchorLocal,
          nextShot.launchDirWorld,
          nextShot.chargePower,
          false,
          nextShot.pieceId
        );
      }
    }

    // 【V3.0 王様護衛】王様が危険ラインに近づくと王冠が赤く点滅し、警告ビープが鳴る
    if (this.isKingsGuard() && this.turnPhase !== 'MATCH_RESULT' && this.turnPhase !== 'SETUP_DRAFT') {
      for (const k of this.physicsWorld.rulers) {
        if (!k.isKing || k.isFallen) continue;
        const danger = this.kingDangerOf(k);
        if (danger > 0.55 && this.kingWarnCooldown <= 0) {
          this.kingWarnCooldown = 0.65 - danger * 0.3;
          this.soundEngine.audioKit.playLimitGaugeWarning(0.8 + danger * 0.2);
        }
        if (danger > 0.7 && k.owner === 'P2' && this.kingPinchSpokenTurn !== this.turnCounter) {
          this.kingPinchSpokenTurn = this.turnCounter;
          this.say('KING_PINCH');
        }
      }
    }

    switch (this.turnPhase) {
      case 'SETUP_DRAFT': {
        break;
      }

      case 'TURN_ROULETTE': {
        this.updateTurnRoulette(dt);
        break;
      }

      case 'AIM':
      case 'CHARGING': {
        this.stepDeterministicPhysics(dt, false);
        break;
      }

      case 'CPU_THINKING': {
        this.stepDeterministicPhysics(dt, false);
        if (this.isReplayPlayback) break;
        this.phaseTimerSec += dt;
        if (this.phaseTimerSec < 0.32) break;
        if (!this.cpuThink) {
          if (!this.beginCpuThink()) {
            this.activeActor = this.findNextAliveActor(this.activeActor);
            this.turnPhase = this.activeActor === 'P1' ? 'AIM' : 'CPU_THINKING';
            this.phaseTimerSec = 0;
            break;
          }
        }
        const plan = this.continueCpuThink();
        if (plan) {
          this.cpuThink = null;
          this.cpuShotPlan = plan;
          this.controlledPieceId = plan.pieceId ?? null;
          this.chargeAnchorLocal = plan.anchorLocal;
          this.chargeLaunchDirWorld = plan.launchDirWorld;
          this.chargeBendRatio = 0;
          this.soundEngine.playPress();
          this.turnPhase = 'CPU_CHARGING';
          this.phaseTimerSec = 0;
        }
        break;
      }

      case 'CPU_CHARGING': {
        this.stepDeterministicPhysics(dt, false);
        this.phaseTimerSec += dt;
        const progress = Math.min(1, this.phaseTimerSec / 0.38);
        const plan = this.cpuShotPlan;
        if (plan) {
          this.chargeBendRatio = progress * plan.chargePower;
          this.chargeEdgeProximity = progress;
          if (progress >= 1) {
            this.executeActorShot(this.activeActor, plan.anchorLocal, plan.launchDirWorld, plan.chargePower, false, plan.pieceId);
          }
        }
        break;
      }

      case 'SIMULATING': {
        this.simElapsedSec += dt;
        this.stepDeterministicPhysics(dt, true);

        // 4体乱戦中の途中脱落通知
        if (this.isBattleRoyale) {
          for (const r of this.physicsWorld.rulers) {
            if (r.isFallen && !this.notifiedFallenIds.has(r.id)) {
              this.notifiedFallenIds.add(r.id);
              this.soundEngine.playFall();
              this.shakeIntensity = Math.max(this.shakeIntensity, 0.48);
              if (r.owner !== 'P1') {
                this.showToast(`💥 ${r.owner} 机外へ転落！残り ${this.physicsWorld.rulers.filter((x) => !x.isFallen).length} 体`);
              }
            }
          }
        }

        // 【V3.0】落下・自爆に応じたライブ発言
        for (const r of this.physicsWorld.rulers) {
          if (!r.isFallen || this.speechFallenIds.has(r.id)) continue;
          this.speechFallenIds.add(r.id);
          if (r.isKing) this.soundEngine.playCrownFanfare();
          if (r.owner === this.activeActor && r.owner !== 'P1') this.say('OWN_GOAL');
          else if (r.owner === 'P1') this.say('PLAYER_FELL');
          else this.say('OPP_FELL');
          if (this.isKingsGuard() && !r.isKing) {
            this.soundEngine.playFall();
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.4);
          }
        }

        const shouldEndMatch = this.checkBattleShouldEnd();
        if (shouldEndMatch) {
          this.turnPhase = 'ROUND_FALLING';
          this.phaseTimerSec = 0;
          this.slowMoSec = SLOW_MO_DURATION_SEC;
          this.soundEngine.updateSlide(0, 0);
          if (!this.isBattleRoyale) {
            this.soundEngine.playFall();
          }
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
          break;
        }

        // 【V2.5 重大修正】全ボディ静止（または3.5s安全上限）と同時に追加遅延 0ms で即座に次ターンへ移行！
        if (this.physicsWorld.areAllBodiesSettled() || this.simElapsedSec > 3.5) {
          this.soundEngine.updateSlide(0, 0);
          // 【V3.0】ギリギリ回避の反応
          const hwN = this.stageConfig.deskWidth * 0.5;
          const hhN = this.stageConfig.deskHeight * 0.5;
          const oppNearEdge = this.physicsWorld.rulers.some(
            (r) =>
              r.owner !== 'P1' &&
              !r.isFallen &&
              Math.min(hwN - Math.abs(r.body.position.x), hhN - Math.abs(r.body.position.y)) < 2.0
          );
          if (oppNearEdge) this.say('NEAR_MISS');
          // 【V3.0】無重力タイムの発動・継続・重力復帰
          if (!this.advanceZeroGScheduleOnSettle()) {
            break;
          }
          this.activeActor = this.findNextAliveActor(this.activeActor);
          this.versusManager.onTurnStarted(this.activeActor);
          this.replayWaitTimer = 0.35;
          this.turnPhase = !this.isVersusMode && this.activeActor !== 'P1' ? 'CPU_THINKING' : 'AIM';
          this.phaseTimerSec = 0;
        }
        break;
      }

      case 'ROUND_FALLING': {
        this.stepDeterministicPhysics(dt, true);
        this.phaseTimerSec += dt;
        for (const r of this.physicsWorld.rulers) {
          if (r.isFallen) {
            this.fallProgressMap.set(r.id, Math.min(1, (this.fallProgressMap.get(r.id) ?? 0) + dt * 2.2));
          }
        }
        if (this.phaseTimerSec >= 0.58) {
          if (this.isBattleRoyale) {
            const p1Fallen = Boolean(this.physicsWorld.rulers.find((r) => r.owner === 'P1')?.isFallen);
            const aliveRulers = this.physicsWorld.rulers.filter((r) => !r.isFallen);
            const placement = !p1Fallen ? 1 : Math.min(4, aliveRulers.length + 1);
            this.royalPlacement = placement;
            const winnerOwner: Owner = !p1Fallen ? 'P1' : (aliveRulers[0]?.owner ?? 'P2');
            this.matchWinner = winnerOwner;
            if (placement === 1) this.soundEngine.audioKit.playHanamaruStamp();
            else this.soundEngine.playResult(false);
            this.settleRoyalEconomy(placement);
            this.turnPhase = 'MATCH_RESULT';
            this.phaseTimerSec = 0;
          } else {
            const p2Fallen = this.isOwnerDefeated('P2');
            const p1Fallen = this.isOwnerDefeated('P1');
            const roundWinner: Owner = p2Fallen && !p1Fallen ? 'P1' : 'P2';
            const res = this.versusManager.recordRoundWinner(roundWinner);

            if (!res.matchWinner) {
              this.soundEngine.playResult(roundWinner === 'P1');
              this.initRoundOrDraft();
            } else {
              this.matchWinner = res.matchWinner;
              if (res.matchWinner === 'P1') this.soundEngine.audioKit.playHanamaruStamp();
              else this.soundEngine.playResult(false);
              this.settleMatchEconomy(res.matchWinner === 'P1');
              this.turnPhase = 'MATCH_RESULT';
              this.phaseTimerSec = 0;
            }
          }
        }
        break;
      }

      case 'MATCH_RESULT': {
        this.phaseTimerSec += dt;
        break;
      }
    }

    this.updateEffects(dt);
    return this.buildUiState();
  }

  /**
   * レベル差 ΔL に基づく偏差ポイント経済の精算 ＆ シュール学園講評テキスト決定
   */
  private settleMatchEconomy(didP1Win: boolean): void {
    const winQuips = [
      '「チャイムが鳴る前に相手の文房具を床のホコリまみれにしてやった。」',
      '「落ちた定規の角が欠けた音がした。気まずい沈黙が教室を包む。」',
      '「勝利の味は、なぜか給食の脱脂粉乳と削りカスの匂いがした。」',
      '「先生が見ていない隙の完全勝利。内申点には1ミリも反映されない。」'
    ];
    const loseQuips = [
      '「自分の定規が埃っぽい床の隅へ滑り込み、上履きの裏に踏まれた。」',
      '「負けた言い訳に『机の傷のせい』と言ったが、誰も聞いていなかった。」',
      '「拾い上げた定規に謎のガムと黒板消しの粉が付着していた…。」',
      this.opponentNpc?.tauntQuote ? `相手「${this.opponentNpc.tauntQuote}」` : '「放課後の教室に、乾いた落下音だけが虚しく響いた。」'
    ];
    const qIdx = Math.abs(this.matchSeed + this.turnCounter) % 4;
    this.resultQuip = didP1Win ? winQuips[qIdx] : loseQuips[qIdx];

    if (this.isReplayPlayback) return;

    const playerRank = EconomyCalculator.loadoutRank(this.progressRepo.getActiveLoadout());
    const opponentLevel = this.isVersusMode
      ? EconomyCalculator.loadoutRank(this.p2Loadout)
      : (this.opponentNpc?.level ?? 1);

    const calc = EconomyCalculator.calculateMatchDelta({
      opponentLevel,
      playerRank,
      pointMultiplier: this.activeRules.pointMultiplier
    });

    if (didP1Win) {
      const stageToCredit = this.isVersusMode ? 0 : this.currentStageNumber;
      const { actualDelta } = this.progressRepo.recordWin(stageToCredit, calc.winRewardPt);
      this.lastPointDelta = { delta: actualDelta, reason: 'WIN', ageSec: 0 };
    } else {
      const { actualDelta } = this.progressRepo.recordLoss(calc.losePenaltyPt);
      this.lastPointDelta = { delta: actualDelta, reason: 'LOSE', ageSec: 0 };
    }
  }

  /**
   * 4体バトルロイヤルの順位精算
   */
  private settleRoyalEconomy(placement: number): void {
    const quipsByRank: Record<number, string> = {
      1: '「3本の屍を越えて机上の覇者に君臨。なお次の授業は小テストである。」',
      2: '「準優勝。銀メダルという名の『最後まで漁夫の利を狙った人』の称号を得た。」',
      3: '「3位脱落。乱戦のど真ん中で誰かのクシの歯に巻き込まれて消えた。」',
      4: '「開幕即落ち4位。休み時間開始8秒であなたの昼休みは終了した。」'
    };
    this.resultQuip = quipsByRank[placement] ?? quipsByRank[4];

    if (this.isReplayPlayback) return;

    if (placement === 1) {
      const { actualDelta } = this.progressRepo.recordWin(0, 180);
      this.lastPointDelta = { delta: actualDelta, reason: 'WIN', ageSec: 0 };
    } else if (placement === 2) {
      const { actualDelta } = this.progressRepo.recordWin(0, 55);
      this.lastPointDelta = { delta: actualDelta, reason: 'WIN', ageSec: 0 };
    } else {
      const pen = placement === 3 ? 25 : 45;
      const { actualDelta } = this.progressRepo.recordLoss(pen);
      this.lastPointDelta = { delta: actualDelta, reason: 'LOSE', ageSec: 0 };
    }
  }

  private stepDeterministicPhysics(dt: number, recordResearch: boolean): void {
    this.simAccumSec += dt;
    let steps = 0;
    while (this.simAccumSec >= FIXED_DT && steps < 4) {
      this.simAccumSec -= FIXED_DT;
      steps++;
      const events = this.physicsWorld.stepFixed();
      this.deskFeel.onPhysicsStep(this.physicsWorld, events, this.stageConfig.deskWidth, this.stageConfig.deskHeight);
      this.handlePhysicsStepEvents(events);
      if (recordResearch) {
        this.recordCurrentResearchFrame();
      }
    }
  }

  private recordCurrentResearchFrame(): void {
    this.replayEngine.pushResearchFrame({
      frameIndex: this.simFrameCounter++,
      rulers: this.physicsWorld.rulers.map((r) => {
        const rot = extractEulerAndFlip(r.body.quaternion);
        return {
          id: r.id,
          owner: r.owner,
          pos: { x: r.body.position.x, y: r.body.position.y, z: r.body.position.z },
          vel: { x: r.body.velocity.x, y: r.body.velocity.y, z: r.body.velocity.z },
          yaw: rot.yaw,
          pitch: rot.pitch,
          roll: rot.roll,
          isFlipped: rot.isFlipped,
          bendRatio: Math.sin(r.bendOscillationPhase) * r.bendOscillationAmp * 0.75,
          airRatio: r.packetSummary.airRatio,
          negSnapRatio: r.packetSummary.negativeSnapRatio,
          wetRatio: r.packetSummary.wetRatio,
          thermalRatio: r.packetSummary.thermalLiftRatio,
          angVelZ: r.body.angularVelocity.z
        };
      }),
      obstacles: this.physicsWorld.obstacles
        .filter((o) => o.body !== null)
        .map((o) => ({
          id: o.id,
          pos: { x: o.body!.position.x, y: o.body!.position.y, z: o.body!.position.z },
          yaw: extractEulerAndFlip(o.body!.quaternion).yaw
        }))
    });
  }

  // =========================================================================
  // 【V3.4】CPU の先読み（候補ショットを影武者ワールドで試し打ちして選ぶ）
  // =========================================================================

  /** 候補ショットを集めて先読みを始める。打てる駒・狙う相手がいなければ false */
  private beginCpuThink(): boolean {
    const actor = this.activeActor;
    const rng = new PRNG(mixSeed(this.matchSeed, this.turnCounter + 101));
    const persona: AiPersonaStyle =
      actor === 'P3' ? 'blitz_spin' : actor === 'P4' ? 'tank_boss' : (this.opponentNpc?.persona ?? 'balanced');
    const skill = Math.max(0.3, Math.min(1, this.stageConfig.aiSkill));
    // 強いステージほど多くの手を読む（第1話 ≈ 8 手、終盤 ≈ 12 手。上位 4 手はブレも試す）
    const budget = Math.round(5 + 7 * skill);
    const obstacles = this.physicsWorld.obstacles;
    const alive = (r: RulerBodyEntity | null): RulerBodyEntity | null => (r && !r.isFallen ? r : null);
    const candidates: AIShotPlan[] = [];

    if (this.isKingsGuard()) {
      const rivalOwner: Owner = actor === 'P1' ? 'P2' : 'P1';
      const ownRuler = alive(this.findPiece(actor, 'RULER'));
      const ownKing = alive(this.findPiece(actor, 'KING'));
      const rivalRuler = alive(this.findPiece(rivalOwner, 'RULER'));
      const rivalKing = alive(this.findPiece(rivalOwner, 'KING'));
      const kg = this.aiController.computeKingsGuardShot(
        { ruler: ownRuler, king: ownKing },
        { ruler: rivalRuler, king: rivalKing },
        obstacles,
        this.packetGrid,
        this.stageConfig,
        persona,
        new PRNG(mixSeed(this.matchSeed, this.turnCounter + 211))
      );
      if (kg?.pieceId) candidates.push(kg);
      const shooter = ownRuler ?? ownKing;
      if (shooter && rivalKing) {
        candidates.push(
          ...this.aiController.proposeCandidates(shooter, rivalKing, obstacles, this.packetGrid, this.stageConfig, persona, rng, Math.ceil(budget * 0.6))
        );
      }
      if (ownRuler && rivalRuler) {
        candidates.push(
          ...this.aiController.proposeCandidates(ownRuler, rivalRuler, obstacles, this.packetGrid, this.stageConfig, persona, rng, Math.ceil(budget * 0.25))
        );
      }
      if (ownKing) {
        // 王様を机の中央へ逃がす手も必ず比べる
        const toCenter = Math.atan2(-ownKing.body.position.y, -ownKing.body.position.x);
        for (const power of [0.45, 0.65]) {
          candidates.push({
            pieceId: ownKing.id,
            intent: 'EVADE',
            anchorLocal: { x: 0, y: 0 },
            launchDirWorld: { x: Math.cos(toCenter), y: Math.sin(toCenter) },
            chargePower: power
          });
        }
      }
    } else {
      const cpu = this.physicsWorld.rulers.find((r) => r.owner === actor && !r.isFallen && !r.isKing);
      if (!cpu) return false;
      const rivals = this.physicsWorld.rulers
        .filter((r) => r.owner !== actor && !r.isFallen && !r.isKing)
        .sort(
          (a, b) =>
            Math.hypot(a.body.position.x - cpu.body.position.x, a.body.position.y - cpu.body.position.y) -
            Math.hypot(b.body.position.x - cpu.body.position.x, b.body.position.y - cpu.body.position.y)
        );
      if (rivals.length === 0) return false;
      const classic = this.aiController.computeBestShot(cpu, rivals[0], obstacles, this.packetGrid, this.stageConfig, persona, rng);
      candidates.push({ ...classic, pieceId: cpu.id });
      // 攻めが危ないときのために、机の中央へ下がる手も必ず比べる（時間切れでも読めるよう先頭側に）
      const toCenter = Math.atan2(-cpu.body.position.y, -cpu.body.position.x);
      for (const power of [0.3, 0.45]) {
        candidates.push({
          pieceId: cpu.id,
          anchorLocal: { x: 0, y: 0 },
          launchDirWorld: { x: Math.cos(toCenter), y: Math.sin(toCenter) },
          chargePower: power
        });
      }
      const split = rivals.length > 1 ? [Math.ceil(budget * 0.65), Math.floor(budget * 0.35)] : [budget];
      rivals.slice(0, split.length).forEach((rv, i) => {
        candidates.push(
          ...this.aiController.proposeCandidates(cpu, rv, obstacles, this.packetGrid, this.stageConfig, persona, rng, split[i])
        );
      });
    }

    if (candidates.length === 0) return false;
    this.cpuThink = {
      snapshot: captureWorld(this.physicsWorld),
      shadow: null,
      runner: null,
      currentIdx: -1,
      startedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      stage: 'NOMINAL',
      queue: candidates.map((_, i) => i),
      nominal: candidates.map(() => -Infinity),
      candidates,
      idx: 0,
      best: null,
      bestScore: -Infinity,
      rng,
      skill,
      persona
    };
    return true;
  }

  /**
   * 先読みを 1 フレーム分進める。全候補を読み終えたら打つ手を返す（それまでは null）。
   * 1 フレームあたり数ミリ秒で区切るので、遅い端末でも画面は止まらない（結論は端末の速さに依らない）。
   */
  private continueCpuThink(): AIShotPlan | null {
    const t = this.cpuThink;
    if (!t) return null;
    const recipe = this.worldRecipe;
    if (!recipe) return t.candidates[0];
    if (!t.shadow || !t.runner) {
      t.shadow = this.buildBattlePhysics(recipe.effectiveStage, recipe.p1Loadout, recipe.p2Loadout, recipe.drafts).world;
      t.shadow.envUpdateStride = 8;
      t.shadow.lookaheadLite = true;
      t.runner = new RolloutRunner(t.shadow);
      return null;
    }
    const loadout = this.getLoadoutForOwner(this.activeActor);
    const pencil = this.rulerRepo.getPencilSpec(loadout.pencilId);
    const cap = this.rulerRepo.getCapSpec(loadout.capId);
    const modifiers = {
      powerScale: pencil.powerScale * cap.powerScale,
      spinTorqueScale: pencil.spinTorqueScale,
      hopZScale: cap.hopZScale + (pencil.scoopHopBonus ?? 0)
    };
    const scoring = {
      actor: this.activeActor,
      kingsGuard: this.isKingsGuard(),
      persona: t.persona,
      deskWidth: recipe.effectiveStage.deskWidth,
      deskHeight: recipe.effectiveStage.deskHeight
    };
    const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const t0 = clock();
    // 遅い端末で考えすぎないよう、約 2.2 秒たったらそこまでに読んだ中から選ぶ（速い端末では約 1 秒で読み切る）
    const outOfTime = clock() - t.startedAtMs > 2200;
    // 1 フレームあたり約 8ms まで。数ステップずつ進めるので重い候補でも画面は止まらない
    while (!outOfTime && clock() - t0 < 8) {
      if (!t.runner.isRunning) {
        if (t.idx >= t.queue.length) {
          if (t.stage === 'NOMINAL') {
            // 上位 4 手だけ、狙いと強さを少しずらしてもう一度試す（手元のブレに強い手を選ぶため）
            const top = t.nominal
              .map((score, ci) => ({ score, ci }))
              .sort((a, b) => b.score - a.score || a.ci - b.ci)
              .slice(0, 4);
            t.queue = top.map((x) => x.ci);
            t.idx = 0;
            t.stage = 'WOBBLE';
            continue;
          }
          break;
        }
        const ci = t.queue[t.idx++];
        const plan = t.candidates[ci];
        if (!plan.pieceId) continue;
        const wobble = t.stage === 'WOBBLE';
        const ang = Math.atan2(plan.launchDirWorld.y, plan.launchDirWorld.x) + (wobble ? 0.045 * (plan.anchorLocal.x >= 0 ? 1 : -1) : 0);
        t.currentIdx = ci;
        t.runner.begin(t.snapshot, {
          pieceId: plan.pieceId,
          anchorLocal: plan.anchorLocal,
          launchDirWorld: { x: Math.cos(ang), y: Math.sin(ang) },
          chargePower: Math.max(0.2, plan.chargePower - (wobble ? 0.06 : 0)),
          modifiers
        });
      }
      if (t.runner.advance(6) && t.currentIdx >= 0) {
        const outcome = scoreOutcome(t.shadow, scoring);
        const ci = t.currentIdx;
        t.currentIdx = -1;
        if (t.stage === 'NOMINAL') {
          t.nominal[ci] = outcome;
        } else {
          const first = t.nominal[ci];
          // ブレても結果が悪くならない手を高く評価（2 回の悪いほう 7 割＋平均 3 割）
          const robust = Math.min(first, outcome) * 0.7 + ((first + outcome) / 2) * 0.3;
          // 弱いキャラほど読みの評価がぶれる（いつも最善手とは限らない）
          const score = robust + (t.rng.next() - 0.5) * (1 - t.skill) * 140;
          if (score > t.bestScore) {
            t.bestScore = score;
            t.best = t.candidates[ci];
          }
        }
      }
    }
    if (!outOfTime && (t.runner.isRunning || t.stage === 'NOMINAL' || t.idx < t.queue.length)) return null;
    if (!t.best) {
      // 時間切れでブレの確認まで届かなかったときは、読めた中で一番よい手
      let bi = -1;
      t.nominal.forEach((sc, i) => {
        if (sc > -Infinity && (bi < 0 || sc > t.nominal[bi])) bi = i;
      });
      if (bi >= 0) t.best = t.candidates[bi];
    }

    const best = t.best ?? t.candidates[0];
    // 手元のわずかなブレ（強いキャラほど正確）
    const ang = Math.atan2(best.launchDirWorld.y, best.launchDirWorld.x) + (t.rng.next() - 0.5) * (1 - t.skill) * 0.1;
    return {
      ...best,
      launchDirWorld: { x: Math.cos(ang), y: Math.sin(ang) },
      chargePower: Math.max(0.3, Math.min(1.0, best.chargePower + (t.rng.next() - 0.5) * 0.06 * (1 - t.skill)))
    };
  }

  // =========================================================================
  // 【V3.3】先攻・後攻ルーレット
  // =========================================================================

  private static readonly ROULETTE_SECTORS = 8;
  /** 鉛筆が刺さっている位置（画面の真上）。円盤の角度は時計回りを正とする */
  private static readonly ROULETTE_POINTER = -Math.PI / 2;

  /**
   * ラウンド開始時の手番を決める。1ラウンド目はルーレット（回すボタン待ち）、
   * 2ラウンド目以降はルーレットで決まった先攻から交互。リプレイ・乱戦・オンライン対戦は従来どおり P1 から。
   */
  private setupTurnOrderForRound(): void {
    this.roulette = null;
    const online = this.isVersusMode && this.versusManager.subMode === 'P2P_ONLINE';
    if (this.route !== 'BATTLE' || this.isReplayPlayback || this.isBattleRoyale || online) return;
    const roundIdx = this.versusManager.p1Score + this.versusManager.p2Score;
    if (roundIdx === 0 || !this.matchFirstActor) {
      this.matchFirstActor = null;
      this.roulette = { phase: 'READY', t: 0, dur: 0, from: 0, to: 0, first: 'P1', resultSec: 0, lastSector: -1 };
      this.turnPhase = 'TURN_ROULETTE';
      return;
    }
    const first: Owner = roundIdx % 2 === 0 ? this.matchFirstActor : this.matchFirstActor === 'P1' ? 'P2' : 'P1';
    this.beginFirstTurn(first);
  }

  private beginFirstTurn(first: Owner): void {
    this.activeActor = first;
    this.versusManager.onTurnStarted(first);
    this.phaseTimerSec = 0;
    this.turnPhase = first === 'P1' || this.isVersusMode ? 'AIM' : 'CPU_THINKING';
  }

  private spinTurnRoulette(): void {
    const r = this.roulette;
    if (this.turnPhase !== 'TURN_ROULETTE' || !r || r.phase !== 'READY') return;
    // 結果は試合シードから決定論的に決める（同じシードなら同じ先攻）
    const rng = new PRNG(mixSeed(this.matchSeed, 0x5eed + 31));
    const first: Owner = rng.next() < 0.5 ? 'P1' : 'P2';
    const n = GameBattleViewModel.ROULETTE_SECTORS;
    const sa = (Math.PI * 2) / n;
    const k = rng.int(0, n / 2 - 1) * 2 + (first === 'P1' ? 0 : 1);
    const off = rng.range(0.18, 0.82);
    // 鉛筆の下に来る円盤上の角度 = POINTER − angle  →  angle = POINTER − (k+off)·sa
    let to = GameBattleViewModel.ROULETTE_POINTER - (k + off) * sa;
    const turns = 5 + rng.int(0, 2);
    while (to < r.from + turns * Math.PI * 2) to += Math.PI * 2;
    r.phase = 'SPINNING';
    r.t = 0;
    r.dur = 3.1 + rng.range(0, 0.6);
    r.to = to;
    r.first = first;
    this.soundEngine.playUiClick();
  }

  private rouletteAngle(): number {
    const r = this.roulette;
    if (!r) return 0;
    if (r.phase === 'READY') return r.from;
    if (r.phase === 'RESULT') return r.to;
    const u = Math.min(1, r.t / Math.max(0.01, r.dur));
    // 最初は勢いよく、最後はじわっと止まる
    const e = 1 - Math.pow(1 - u, 3.2);
    return r.from + (r.to - r.from) * e;
  }

  private updateTurnRoulette(dt: number): void {
    const r = this.roulette;
    if (!r) {
      this.beginFirstTurn('P1');
      return;
    }
    if (r.phase === 'READY') {
      // 待っている間もゆっくり揺らして「回せる」ことを見せる
      r.from += dt * 0.25;
      return;
    }
    if (r.phase === 'SPINNING') {
      r.t += dt;
      const sa = (Math.PI * 2) / GameBattleViewModel.ROULETTE_SECTORS;
      const sector = Math.floor((GameBattleViewModel.ROULETTE_POINTER - this.rouletteAngle()) / sa);
      if (sector !== r.lastSector) {
        r.lastSector = sector;
        // 鉛筆が仕切りを越えるたびにカチッ
        this.soundEngine.playTeeterTap(0.5);
      }
      if (r.t >= r.dur) {
        r.phase = 'RESULT';
        r.resultSec = 0;
        this.matchFirstActor = r.first;
        this.soundEngine.audioKit.playHanamaruStamp();
      }
      return;
    }
    r.resultSec += dt;
    if (r.resultSec >= 1.6) {
      const first = r.first;
      this.roulette = null;
      this.beginFirstTurn(first);
    }
  }

  private buildTurnRouletteState(): TurnRouletteState | null {
    const r = this.roulette;
    if (!r || this.turnPhase !== 'TURN_ROULETTE') return null;
    const p2Name = this.isVersusMode ? 'P2' : (this.opponentNpc?.name ?? '相手');
    return {
      phase: r.phase,
      angle: this.rouletteAngle(),
      sectorCount: GameBattleViewModel.ROULETTE_SECTORS,
      p1Label: this.isVersusMode ? 'P1' : 'あなた',
      p2Label: p2Name,
      first: r.first === 'P2' ? 'P2' : 'P1',
      resultSec: r.resultSec
    };
  }

  /** 【V3.2】衝突点のすぐそばにある障害物の種類（材質別の衝突音用） */
  private obstacleKindNear(x: number, y: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    for (const o of this.physicsWorld.obstacles) {
      if (!o.body || o.body.position.z < -1) continue;
      const s = o.spec;
      const reach = (s.radius ?? Math.max(s.sizeX ?? 4, s.sizeY ?? 2) * 0.5) + 2.2;
      const d = Math.hypot(o.body.position.x - x, o.body.position.y - y);
      if (d < reach && d < bestD) {
        bestD = d;
        best = o.kind;
      }
    }
    return best;
  }

  private handlePhysicsStepEvents(events: ReturnType<PhysicsWorld['stepFixed']>): void {
    for (const bb of events.barrierBounces) {
      this.soundEngine.playBarrierBounce(bb.intensity);
      this.spawnEffect('snap_ring', bb.position.x, bb.position.y, 0, 0, 2.5 + bb.intensity * 3, 0.4, 'rgba(76, 201, 240, 0.85)');
    }

    for (const imp of events.impacts) {
      // 【V3.0】盤面全体の衝突衝撃エネルギーを蓄積（閾値到達で無重力タイム発動）
      if (this.route === 'BATTLE' && !this.zeroGActive) this.impactEnergyAccum += imp.intensity;
      const nearKing = this.physicsWorld.rulers.some(
        (r) => r.isKing && !r.isFallen && Math.hypot(r.body.position.x - imp.position.x, r.body.position.y - imp.position.y) < 5.5
      );
      const hitKind = nearKing ? 'mono_eraser' : this.obstacleKindNear(imp.position.x, imp.position.y);
      if (hitKind === 'mono_eraser') this.soundEngine.playRubberThud(imp.intensity);
      else if (hitKind === 'water_bottle' || hitKind === 'water_dropper') this.soundEngine.playBottleKnock(imp.intensity);
      else if (hitKind === 'rolling_pencil') this.soundEngine.playPencilTock(imp.intensity);
      else this.soundEngine.playHit(imp.intensity);
      this.shakeIntensity = Math.max(this.shakeIntensity, imp.intensity * 0.85);
      if (imp.triggerHitStop) this.hitStopRemainingMs = 40;
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI * 2 * i) / 6 + 0.2;
        const sp = 10 + 16 * imp.intensity;
        this.spawnEffect('hit_spark', imp.position.x, imp.position.y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.35, 0.24, 'rgba(255, 248, 210, 0.92)');
      }
    }

    for (const snap of events.snapDowns) {
      this.soundEngine.playSnapDown(snap.isWet);
      if (snap.isWet) {
        for (let i = 0; i < 8; i++) {
          const ang = (Math.PI * 2 * i) / 8;
          this.spawnEffect('wet_splash', snap.position.x, snap.position.y, Math.cos(ang) * 11, Math.sin(ang) * 11, 0.34, 0.36, 'rgba(155, 228, 255, 0.88)');
        }
      } else {
        this.spawnEffect('snap_ring', snap.position.x, snap.position.y, 0, 0, 3.5, 0.34, 'rgba(215, 242, 255, 0.65)');
      }
    }

    for (const zap of events.electroZaps) {
      this.soundEngine.playStaticZap();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
      for (let i = 0; i < 7; i++) {
        const ang = (Math.PI * 2 * i) / 7 + 0.15;
        const sp = 22;
        this.spawnEffect(
          'electro_zap',
          zap.position.x,
          zap.position.y,
          Math.cos(ang) * sp,
          Math.sin(ang) * sp,
          0.7,
          0.32,
          'rgba(168, 240, 255, 0.96)'
        );
      }
    }

    let maxSlideSpeed = 0;
    let dominantAirRatio = 0;
    this.trailSpawnAccum += FIXED_DT;
    const canTrail = this.trailSpawnAccum >= 0.024;
    if (canTrail) this.trailSpawnAccum = 0;

    for (const r of this.physicsWorld.rulers) {
      if (r.isFallen) continue;
      const sp = Math.hypot(r.body.velocity.x, r.body.velocity.y);
      if (sp > maxSlideSpeed) {
        maxSlideSpeed = sp;
        dominantAirRatio = r.packetSummary.airRatio;
      }
      if (canTrail && sp > 16 && r.packetSummary.airRatio > 0.32) {
        this.spawnEffect(
          'air_trail',
          r.body.position.x,
          r.body.position.y,
          -r.body.velocity.x * 0.08,
          -r.body.velocity.y * 0.08,
          1.4 + r.packetSummary.airRatio * 1.3,
          0.26,
          r.owner === 'P1' ? 'rgba(130, 215, 255, 0.34)' : 'rgba(255, 190, 130, 0.34)'
        );
      }
      if (canTrail && sp > 7 && r.packetSummary.powderRatio > 0.2) {
        const sAt = this.packetGrid.sampleAt(r.body.position.x, r.body.position.y);
        const isChalk = sAt.powder === 2;
        this.spawnEffect(
          'powder_puff',
          r.body.position.x,
          r.body.position.y,
          -r.body.velocity.x * 0.05,
          -r.body.velocity.y * 0.05,
          1.2 + r.packetSummary.powderRatio * 1.1,
          0.42,
          isChalk ? 'rgba(250, 232, 240, 0.55)' : 'rgba(232, 196, 108, 0.58)'
        );
      }
    }

    if (this.turnPhase === 'SIMULATING') {
      this.soundEngine.updateSlide(maxSlideSpeed, dominantAirRatio);
    } else {
      this.soundEngine.updateSlide(0, 0);
    }
  }

  private checkBattleShouldEnd(): boolean {
    if (this.isBattleRoyale) {
      const p1Fallen = Boolean(this.physicsWorld.rulers.find((r) => r.owner === 'P1')?.isFallen);
      if (p1Fallen) return true;
      const aliveCount = this.physicsWorld.rulers.filter((r) => !r.isFallen).length;
      return aliveCount <= 1;
    }
    if (this.isOwnerDefeated('P2')) return true;
    if (this.isOwnerDefeated('P1')) return true;
    return false;
  }

  private spawnEffect(
    kind: VisualEffectKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    maxAge: number,
    color: string
  ): void {
    if (this.effects.length > 140) this.effects.shift();
    this.effects.push({ id: this.nextEffectId++, kind, x, y, vx, vy, radius, age: 0, maxAge, color });
  }

  private updateEffects(dt: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const ef = this.effects[i];
      ef.age += dt;
      if (ef.age >= ef.maxAge) {
        this.effects.splice(i, 1);
        continue;
      }
      ef.x += ef.vx * dt;
      ef.y += ef.vy * dt;
      ef.vx *= Math.exp(-5.0 * dt);
      ef.vy *= Math.exp(-5.0 * dt);
    }
  }

  /**
   * 5段階スペックバー付きフローティング解説対象を抽出する
   */
  private computeCallouts(
    rulers: ReadonlyArray<RulerRenderState>,
    obstacles: ReadonlyArray<ObstacleRenderState>
  ): ReadonlyArray<FloatingCalloutItem> {
    if (
      this.activeModal !== 'NONE' ||
      this.turnPhase === 'CHARGING' ||
      this.turnPhase === 'SIMULATING' ||
      this.turnPhase === 'ROUND_FALLING' ||
      this.turnPhase === 'MATCH_RESULT'
    ) {
      return [];
    }

    if (this.showAllCallouts) {
      const items: FloatingCalloutItem[] = rulers.map((r) => ({
        id: `c_${r.id}`,
        title: r.spec.name,
        iconKind: 'ruler',
        accentColor: OWNER_ACCENT[r.owner],
        targetWorld: { x: r.position3D.x, y: r.position3D.y },
        stats5: r.spec.stats5,
        jokeDesc: r.spec.jokeDesc
      }));
      for (const o of obstacles) {
        items.push({
          id: `c_${o.id}`,
          title: o.spec.name,
          iconKind: 'shield',
          accentColor: '#7bf0ff',
          targetWorld: { x: o.position3D.x, y: o.position3D.y },
          stats5: o.spec.stats5,
          jokeDesc: o.spec.jokeDesc
        });
      }
      return items;
    }

    const wx = this.pointerWorld.x;
    const wy = this.pointerWorld.y;

    for (const r of rulers) {
      const dx = wx - r.position3D.x;
      const dy = wy - r.position3D.y;
      const c = Math.cos(r.rotation3D.yaw);
      const s = Math.sin(r.rotation3D.yaw);
      if (isPointInConvexPolygon((dx * c + dy * s) * 0.9, (-dx * s + dy * c) * 0.9, r.spec.localPolygon)) {
        return [
          {
            id: `h_${r.id}`,
            title: r.spec.name,
            iconKind: 'ruler',
            accentColor: OWNER_ACCENT[r.owner],
            targetWorld: { x: r.position3D.x, y: r.position3D.y },
            stats5: r.spec.stats5,
            jokeDesc: r.spec.jokeDesc
          }
        ];
      }
    }

    for (const o of obstacles) {
      if (Math.hypot(wx - o.position3D.x, wy - o.position3D.y) <= (o.spec.radius ?? 3.4) + 0.8) {
        return [
          {
            id: `h_${o.id}`,
            title: o.spec.name,
            iconKind: 'shield',
            accentColor: '#7bf0ff',
            targetWorld: { x: o.position3D.x, y: o.position3D.y },
            stats5: o.spec.stats5,
            jokeDesc: o.spec.jokeDesc
          }
        ];
      }
    }

    const sample = this.packetGrid.sampleAt(wx, wy);
    if (sample.inside) {
      if (sample.powder > 0) {
        const isChalk = sample.powder === 2;
        return [
          {
            id: 'h_powder',
            title: isChalk ? '黒板消しの粉だまり' : 'こぼれたきな粉ゾーン',
            iconKind: 'powder',
            accentColor: isChalk ? '#f8bbd0' : '#f6c85f',
            targetWorld: { x: wx, y: wy },
            stats5: null,
            jokeDesc: isChalk
              ? '窓際でパンパン叩いた残骸。摩擦が消滅し定規がドリフトする。'
              : '揚げパンの惨劇跡。ベアリング並みに滑るが制服に付くと終わる。'
          }
        ];
      }
      if (sample.condensation > 0.24) {
        return [
          {
            id: 'h_wet',
            title: '謎の結露水膜エリア',
            iconKind: 'wet',
            accentColor: '#7bf0ff',
            targetWorld: { x: wx, y: wy },
            stats5: null,
            jokeDesc: '麦茶の水筒から染み出した水滴群。表面張力で定規を底面ロックする。'
          }
        ];
      }
      if (sample.boost) {
        return [
          {
            id: 'h_boost',
            title: '静電気帯電・超滑走床',
            iconKind: 'boost',
            accentColor: '#58e8ff',
            targetWorld: { x: wx, y: wy },
            stats5: null,
            jokeDesc: '頭で擦りまくった下敷きゾーン。滑るほど静電気が溜まり放電する。'
          }
        ];
      }
      if (sample.chem) {
        return [
          {
            id: 'h_chem',
            title: '粘着デンプン糊跡',
            iconKind: 'chem',
            accentColor: '#98ff65',
            targetWorld: { x: wx, y: wy },
            stats5: null,
            jokeDesc: '3年前の工作授業からベタつき続ける呪いの領域。'
          }
        ];
      }
      if (sample.temperature > 0.68) {
        return [
          {
            id: 'h_sun',
            title: '西日ゴボ・熱膨張エリア',
            iconKind: 'thermal',
            accentColor: '#ffd966',
            targetWorld: { x: wx, y: wy },
            stats5: null,
            jokeDesc: '5時間目の眠気を誘う直射日光。上昇気流とプラ定規の熱反りを誘発。'
          }
        ];
      }
      if (sample.roughness > 0.58) {
        return [
          {
            id: 'h_sc',
            title: '彫刻刀の彫り跡（負圧罠）',
            iconKind: 'scratch',
            accentColor: '#ff8a65',
            targetWorld: { x: wx, y: wy },
            stats5: null,
            jokeDesc: '卒業生が彫り残した黒歴史。空気層が抜けて定規が急停止する。'
          }
        ];
      }
    }

    return [];
  }

  private openUpgradeModal(reason: string): void {
    this.upgradePromptContext = reason;
    this.activeModal = 'UPGRADE_DL';
  }

  private openExternalDownloadPage(): void {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      const opened = window.open(DOWNLOAD_EDITION_URL, '_blank', 'noopener,noreferrer');
      if (!opened) {
        this.copyToClipboard(DOWNLOAD_EDITION_URL);
        this.showToast('ストアURLをコピーしました！ページ下部のDownload欄をご覧ください');
      } else {
        this.showToast('itch.io ダウンロードページを開きました！');
      }
    }
  }

  private showToast(text: string): void {
    this.statusToast = { text, ageSec: 0 };
  }

  private toggleBrowserFullscreen(): void {
    if (typeof document === 'undefined') return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const elem = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) void doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
      } else {
        if (elem.requestFullscreen) void elem.requestFullscreen();
        else if (elem.webkitRequestFullscreen) void elem.webkitRequestFullscreen();
      }
    } catch {
      this.showToast('お使いのブラウザ枠では全画面が制限されています');
    }
  }

  private copyToClipboard(text: string): void {
    try {
      void navigator?.clipboard?.writeText(text);
    } catch {
      // ignore in restricted environments
    }
  }

  private buildUiState(): GameBattleUiState {
    const profile = this.progressRepo.getProfile();
    const loadout = this.progressRepo.getActiveLoadout();
    const equippedRuler = this.rulerRepo.getVisualRuler(loadout.rulerId, loadout.skinId, 'P1');
    const equippedPencil = this.rulerRepo.getPencilSpec(loadout.pencilId);
    const equippedCap = this.rulerRepo.getCapSpec(loadout.capId);
    const playerRank = EconomyCalculator.loadoutRank(loadout);
    const chargeOwner: Owner = this.route === 'HOME' ? 'P1' : this.activeActor;
    const controlledId =
      this.turnPhase === 'AIM' || this.turnPhase === 'CHARGING' || this.turnPhase === 'CPU_CHARGING'
        ? (this.resolveControlledPiece(chargeOwner)?.id ?? null)
        : null;

    const rulersSnapshot: RulerRenderState[] = this.physicsWorld.rulers
      .map((r) => {
        const rot = extractEulerAndFlip(r.body.quaternion);
        let bendRatio = 0;
        let anchorLocal: Vec2 = { x: 0, y: 0 };
        let bendDirLocal: Vec2 = r.bendDirectionLocal;

        const isChargingThis = (this.turnPhase === 'CHARGING' || this.turnPhase === 'CPU_CHARGING') && r.id === controlledId;

        if (isChargingThis) {
          bendRatio = this.chargeBendRatio;
          anchorLocal = this.chargeAnchorLocal;
          const cosY = Math.cos(-rot.yaw);
          const sinY = Math.sin(-rot.yaw);
          bendDirLocal = {
            x: this.chargeLaunchDirWorld.x * cosY - this.chargeLaunchDirWorld.y * sinY,
            y: this.chargeLaunchDirWorld.x * sinY + this.chargeLaunchDirWorld.y * cosY
          };
        } else if (r.bendOscillationAmp > 0.005) {
          bendRatio = Math.sin(r.bendOscillationPhase) * r.bendOscillationAmp * 0.75;
        }

        return {
          id: r.id,
          owner: r.owner,
          spec: r.spec as VisualRuler,
          position3D: { x: r.body.position.x, y: r.body.position.y, z: r.body.position.z },
          rotation3D: {
            ...rot,
            quat: { x: r.body.quaternion.x, y: r.body.quaternion.y, z: r.body.quaternion.z, w: r.body.quaternion.w }
          },
          teeter: this.deskFeel.teeterOf(r.id),
          velocity3D: { x: r.body.velocity.x, y: r.body.velocity.y, z: r.body.velocity.z },
          angularVelocity3D: { x: r.body.angularVelocity.x, y: r.body.angularVelocity.y, z: r.body.angularVelocity.z },
          bendState: { anchorLocal, bendDirLocal, bendRatio },
          packetContactSummary: {
            airRatio: r.packetSummary.airRatio,
            isNegativeSnap: r.packetSummary.negativeSnapRatio > 0.28,
            wetRatio: r.packetSummary.wetRatio,
            thermalLift: r.packetSummary.thermalLiftRatio,
            staticRatio: r.electrostaticCharge,
            powderRatio: r.packetSummary.powderRatio
          },
          speed: Math.hypot(r.body.velocity.x, r.body.velocity.y),
          fallAnimProgress: this.fallProgressMap.get(r.id) ?? 0,
          isKing: r.isKing,
          kingDanger: r.isKing ? this.kingDangerOf(r) : 0,
          isControlled: r.id === controlledId && this.isKingsGuard()
        };
      })
      .sort((a, b) => a.position3D.z - b.position3D.z);

    // 固定障害物 ＋ ドラフトフェーズ中の仮置きプレビューも統合表示
    const obstaclesSnapshot: ObstacleRenderState[] = this.physicsWorld.obstacles.map((o) => {
      if (o.body) {
        return {
          id: o.id,
          kind: o.kind,
          spec: o.spec,
          position3D: { x: o.body.position.x, y: o.body.position.y, z: o.body.position.z },
          yaw: extractEulerAndFlip(o.body.quaternion).yaw,
          quat: { x: o.body.quaternion.x, y: o.body.quaternion.y, z: o.body.quaternion.z, w: o.body.quaternion.w }
        };
      }
      return {
        id: o.id,
        kind: o.kind,
        spec: o.spec,
        position3D: { x: o.padPose?.x ?? 0, y: o.padPose?.y ?? 0, z: 0.04 },
        yaw: o.padPose?.yaw ?? 0
      };
    });

    const draftSnap = this.setupManager.getSnapshot();
    if (this.turnPhase === 'SETUP_DRAFT' && draftSnap.active) {
      for (const dp of [draftSnap.p1Placement, draftSnap.p2Placement]) {
        if (!dp) continue;
        // ソロ時のNPC配置はバトル開始まで伏せるか表示するか：自分の配置は常に表示
        if (!this.isVersusMode && dp.owner === 'P2') continue;
        obstaclesSnapshot.push({
          id: `preview_${dp.owner}`,
          kind: dp.kind,
          spec: this.rulerRepo.getObstacleSpec(dp.kind),
          position3D: { x: dp.position.x, y: dp.position.y, z: 0.5 },
          yaw: dp.yawRad
        });
      }
    }

    let activeAnchorWorld: Vec2 | null = null;
    let isCpuVirtualCap = false;
    let cursorWorldPos = this.pointerWorld;
    let cursorPencilSpec = equippedPencil;
    let cursorCapSpec = equippedCap;

    if (this.turnPhase === 'CHARGING' || this.turnPhase === 'CPU_CHARGING') {
      const targetOwner: Owner =
        this.turnPhase === 'CPU_CHARGING' ? this.activeActor : this.route === 'HOME' ? 'P1' : this.activeActor;
      const actorLoadout = this.getLoadoutForOwner(targetOwner);
      cursorPencilSpec = this.rulerRepo.getPencilSpec(actorLoadout.pencilId);
      cursorCapSpec = this.rulerRepo.getCapSpec(actorLoadout.capId);

      const tr = rulersSnapshot.find((r) => r.id === controlledId) ?? rulersSnapshot.find((r) => r.owner === targetOwner);
      if (tr) {
        const c = Math.cos(tr.rotation3D.yaw);
        const s = Math.sin(tr.rotation3D.yaw);
        activeAnchorWorld = {
          x: tr.position3D.x + this.chargeAnchorLocal.x * c - this.chargeAnchorLocal.y * s,
          y: tr.position3D.y + this.chargeAnchorLocal.x * s + this.chargeAnchorLocal.y * c
        };
        if (this.turnPhase === 'CPU_CHARGING') {
          isCpuVirtualCap = true;
          const pull = this.chargeBendRatio * 4.5;
          cursorWorldPos = {
            x: activeAnchorWorld.x - this.chargeLaunchDirWorld.x * pull,
            y: activeAnchorWorld.y - this.chargeLaunchDirWorld.y * pull
          };
        }
      }
    }

    const ruleState = this.ruleRepo.getState();
    const frames = this.replayEngine.getFrames();
    const aliveOwners = [...new Set(this.physicsWorld.rulers.filter((r) => !r.isFallen).map((r) => r.owner))];
    const field = this.physicsWorld.strainField;

    return {
      isWebTrial: isWebTrialEdition(),
      trialMaxStage: TRIAL_MAX_SOLO_STAGE,
      upgradePromptContext: this.upgradePromptContext,
      route: this.route,
      isReplayPlayback: this.isReplayPlayback,
      activeModal: this.activeModal,
      tutorialTab: this.tutorialTab,
      tutorialFlowPage: this.tutorialFlowPage,
      shopCategory: this.shopCategory,
      ruleEditTarget: this.ruleEditTarget,
      statusToast: this.statusToast ? { ...this.statusToast } : null,

      stageIndex: this.currentStageNumber,
      totalStages: this.stageRepo.getTotalStages(),
      stageConfig: this.stageConfig,
      opponentNpc: this.opponentNpc,

      playerProfile: profile,
      playerRank,
      activeLoadout: loadout,
      equippedRuler,
      equippedPencil,
      equippedCap,

      catalogRulers: this.rulerRepo.getAllRulers(),
      catalogSkins: this.rulerRepo.getAllSkins(),
      catalogPencils: this.rulerRepo.getAllPencils(),
      catalogCaps: this.rulerRepo.getAllCaps(),
      draftCatalog: this.rulerRepo.getDraftableObstacles(),
      allStages: this.stageRepo.getAllStageConfigs(),

      soloRules: ruleState.soloRules,
      versusRules: ruleState.versusRules,
      rulePresets: ruleState.presets,
      currentRuleCode: this.ruleRepo.exportCode(this.ruleEditTarget),

      draftState: draftSnap,

      isVersusMode: this.isVersusMode,
      isBattleRoyale: this.isBattleRoyale,
      aliveOwners,
      royalPlacement: this.royalPlacement,
      resultQuip: this.resultQuip,
      versusSubMode: this.versusManager.subMode,
      boardRotationRad: this.route === 'BATTLE' ? this.versusManager.getBoardRotationRad() : 0,
      p1RoundWins: this.versusManager.p1Score,
      p2RoundWins: this.versusManager.p2Score,
      roundsToWin: this.versusManager.roundsToWin,
      remainingTurnSec: this.versusManager.remainingTurnSec,
      keyboardAim: this.versusManager.getKeyboardAimState(),

      p2pStatus: this.p2pConnector.getStatus(),
      p2pRole: this.p2pConnector.getRole(),
      p2pRoomPin: this.p2pConnector.getRoomPin(),
      p2pSignalToken: this.p2pConnector.getLocalSignalToken(),

      turnPhase: this.turnPhase,
      activeActor: this.activeActor,
      matchWinner: this.matchWinner,
      lastPointDelta: { ...this.lastPointDelta },

      showAllCallouts: this.showAllCallouts,
      activeCallouts: this.computeCallouts(rulersSnapshot, obstaclesSnapshot),
      research: {
        isPlaying: this.researchPlaying,
        speedRate: this.researchSpeed,
        frameCursor: this.researchCursor,
        totalFrames: frames.length,
        showPressureHeatmap: this.showPressureHeatmap,
        showWindCondensationMap: this.showWindCondensationMap,
        showTrajectoryVectors: this.showTrajectoryVectors,
        frames,
        shareUrlCopiedFlashSec: this.shareCopiedFlashSec,
        gifExporting: this.gifExporting
      },

      isMuted: this.soundEngine.getMuted(),
      hitStopRemainingMs: this.hitStopRemainingMs,
      cameraShake: {
        offsetX: Math.sin(this.shakePhase * 1.3) * this.shakeIntensity * 7.5,
        offsetY: Math.cos(this.shakePhase * 1.7) * this.shakeIntensity * 7.5,
        intensity: this.shakeIntensity
      },
      packetGrid: this.packetGrid,
      obstacles: obstaclesSnapshot,
      rulers: rulersSnapshot,
      cursorState: {
        worldPos: cursorWorldPos,
        screenPos: this.pointerScreen,
        isTouchInput: this.isTouchInput,
        isPressed: this.turnPhase === 'CHARGING' || this.turnPhase === 'CPU_CHARGING',
        activeAnchorWorld,
        launchDirWorld:
          this.turnPhase === 'CHARGING' || this.turnPhase === 'CPU_CHARGING' ? this.chargeLaunchDirWorld : null,
        chargeRatio: this.chargeBendRatio,
        edgeProximityRatio: this.chargeEdgeProximity,
        isCpuVirtualCap,
        pencilSpec: cursorPencilSpec,
        capSpec: cursorCapSpec
      },
      effects: this.effects as ReadonlyArray<VisualEffectItem>,
      slowMo: this.slowMoAmount,
      bannerProgress: this.turnPhase === 'MATCH_RESULT' ? Math.min(1, this.phaseTimerSec / 0.35) : 0,

      matchRule: this.route === 'BATTLE' && this.isKingsGuard() ? 'KINGS_GUARD' : 'STANDARD',
      zeroG: {
        active: this.zeroGActive,
        transitionSec: this.zeroGTransitionSec,
        shockwaveProgress: this.shockwaveSec >= 0 ? Math.min(1, this.shockwaveSec / 0.9) : -1,
        turnsLeft: this.zeroGTurnsLeft,
        barrier: this.zeroGActive && this.activeRules?.zeroGMode !== 'ALWAYS'
      },
      dustMotes: field.dust.map((d) => ({
        x: d.x,
        y: d.y,
        z: d.z,
        lifeRatio: d.life / d.maxLife,
        kind: d.kind
      })),
      deskWear: this.deskFeel.wearState,
      turnRoulette: this.buildTurnRouletteState(),
      liveSpeech: this.liveSpeech ? { ...this.liveSpeech } : null,
      modeWizard: { ...this.modeWizard },
      showMiniGuide: this.route === 'HOME' && !this.miniGuideDismissed && profile.clearedStages.length === 0
    };
  }
}
