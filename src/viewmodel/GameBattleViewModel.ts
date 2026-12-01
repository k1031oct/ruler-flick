import { AIController, type AIShotPlan } from '../core/AIController';
import { FIXED_DT, extractEulerAndFlip, PhysicsWorld, type Owner } from '../core/PhysicsWorld';
import { freshSeed, mixSeed, PRNG } from '../core/PRNG';
import { ReplayEngine, type ReplayPayload, type TurnShotRecord } from '../core/ReplayEngine';
import { SoundEngine } from '../core/SoundEngine';
import { isPointInConvexPolygon, SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { NpcCharacterDef } from '../data/CharacterCatalog';
import {
  OWNER_ACCENT,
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
import { P2PConnector, type P2PWireMessage } from '../network/P2PConnector';
import type { GifExporter } from '../render/GifExporter';
import type { PlayerProgressRepository } from '../repository/PlayerProgressRepository';
import type { RulePresetRepository } from '../repository/RulePresetRepository';
import type { RulerSpecRepository } from '../repository/RulerSpecRepository';
import type { StageEnvironmentRepository } from '../repository/StageEnvironmentRepository';
import { EconomyCalculator } from '../state/EconomyCalculator';
import { RulePresetStore, type GameRuleConfig } from '../state/RulePresetStore';
import type {
  ActiveModal,
  FloatingCalloutItem,
  GameBattleUiState,
  ObstacleRenderState,
  RulerRenderState,
  ScreenRoute,
  TurnPhase,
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
export class GameBattleViewModel {
  private route: ScreenRoute = 'HOME';
  private activeModal: ActiveModal = 'NONE';
  private tutorialTab: TutorialTab = 'CONTROLS';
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
  private readonly setupManager = new SetupPhaseManager();
  private readonly versusManager = new VersusManager();
  private readonly p2pConnector = new P2PConnector();
  private readonly replayEngine = new ReplayEngine();

  private isVersusMode = false;
  private isReplayPlayback = false;
  private replayShotQueue: TurnShotRecord[] = [];
  private replayWaitTimer = 0;

  private turnPhase: TurnPhase = 'AIM';
  private activeActor: Owner = 'P1';
  private nextActorAfterSettle: Owner = 'P2';
  private matchWinner: Owner | null = null;

  private simAccumSec = 0;
  private simFrameCounter = 0;
  private settleTimerSec = 0;
  private simElapsedSec = 0;
  private phaseTimerSec = 0;
  private cpuShotPlan: AIShotPlan | null = null;

  private hitStopRemainingMs = 0;
  private shakeIntensity = 0;
  private shakePhase = 0;

  private pointerWorld: Vec2 = { x: 0, y: -12 };
  private pointerScreen: Vec2 = { x: 640, y: 420 };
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

  public constructor(
    private readonly stageRepo: StageEnvironmentRepository,
    private readonly rulerRepo: RulerSpecRepository,
    private readonly progressRepo: PlayerProgressRepository,
    private readonly ruleRepo: RulePresetRepository,
    private readonly soundEngine: SoundEngine,
    private readonly gifExporter?: GifExporter
  ) {
    this.p2pConnector.onMessage((msg) => this.handleP2PMessage(msg));

    const profile = this.progressRepo.getProfile();
    if (!profile.tutorialSeen) {
      this.activeModal = 'TUTORIAL';
      this.tutorialTab = 'CONTROLS';
    }
    this.enterHomeSandbox();
  }

  /**
   * 起動時の URL パラメータ (?replay=...) があれば決定論的リプレイ再生を開始する
   */
  public tryStartFromReplayParam(searchStr: string): boolean {
    const payload = ReplayEngine.parseFromParam(searchStr);
    if (!payload) return false;
    this.startReplayPlayback(payload);
    return true;
  }

  /**
   * ホーム画面：マイセットの 2.5D ライブプレビュー＆試し弾きデスクを構築する
   */
  public enterHomeSandbox(): void {
    this.route = 'HOME';
    this.isVersusMode = false;
    this.isReplayPlayback = false;
    this.opponentNpc = null;
    this.stageConfig = this.stageRepo.getHomeStage();
    this.activeRules = this.ruleRepo.getRulesForMode('SOLO');
    this.setupManager.skipDraft();
    this.versusManager.startMatch('HOTSEAT_PC', 1, 0);

    this.packetGrid = new SpatialPacketGrid(this.stageConfig);
    this.physicsWorld = new PhysicsWorld(this.stageConfig, this.packetGrid, 'COM');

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
    this.soundEngine.updateSlide(0, 0);
  }

  /**
   * ソロステージバトルを開始する
   */
  public startSoloBattle(stageNumber: number, customSeed?: number): void {
    this.route = 'BATTLE';
    this.isVersusMode = false;
    this.isReplayPlayback = false;
    this.currentStageNumber = Math.max(1, Math.min(this.stageRepo.getTotalStages(), stageNumber));
    this.stageConfig = this.stageRepo.getStageConfig(this.currentStageNumber);
    this.opponentNpc = this.stageRepo.getNpc(this.stageConfig.npcId);
    this.p2Loadout = this.stageRepo.getNpcLoadout(this.stageConfig.npcId);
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
    this.activeRules = this.ruleRepo.getRulesForMode('VERSUS');
    this.matchSeed = customSeed ?? freshSeed();

    this.versusManager.startMatch(subMode, this.activeRules.roundsToWin, this.activeRules.turnTimeLimitSec);
    this.initRoundOrDraft();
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

    this.packetGrid = new SpatialPacketGrid(effectiveStage, {
      condensationEnabled: this.activeRules.condensationEnabled,
      snapDownEnabled: this.activeRules.snapDownEnabled,
      thermalEnabled: this.activeRules.thermalEnabled
    });
    this.physicsWorld = new PhysicsWorld(effectiveStage, this.packetGrid, this.activeRules.fallCriterion);

    const p1Vis = this.rulerRepo.getVisualRuler(p1Loadout.rulerId, p1Loadout.skinId, 'P1');
    const p2Vis = this.rulerRepo.getVisualRuler(p2Loadout.rulerId, p2Loadout.skinId, 'P2');

    this.physicsWorld.addRuler(
      'ruler_p1',
      'P1',
      p1Vis,
      effectiveStage.playerStart.position,
      effectiveStage.playerStart.yawRad
    );
    this.physicsWorld.addRuler(
      'ruler_p2',
      'P2',
      p2Vis,
      effectiveStage.cpuStart.position,
      effectiveStage.cpuStart.yawRad
    );

    for (const obs of effectiveStage.obstacles) {
      this.physicsWorld.addObstacle(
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
      this.physicsWorld.addObstacle(`draft_${d.owner}_${idx}`, d.kind, spec, d.position, d.yawRad, d.owner);
      if (d.kind === 'boost_sheet') {
        this.packetGrid.applyBoostPad(d.position.x, d.position.y, spec.sizeX ?? 11, spec.sizeY ?? 7, d.yawRad);
      } else if (d.kind === 'water_dropper') {
        this.packetGrid.addHumiditySource(d.position.x, d.position.y, 13.0);
      }
    });

    // 空間パケット初期ウォームアップ（水筒・スポイト風下の結露生成）
    this.packetGrid.warmUp(this.physicsWorld.getShadowSources(), 24);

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
    this.settleTimerSec = 0;
    this.simElapsedSec = 0;
    this.phaseTimerSec = 0;
    this.fallProgressMap.clear();
    this.effects = [];

    this.activeActor = 'P1';
    this.turnPhase = 'AIM';
    this.versusManager.onTurnStarted('P1');
    this.recordCurrentResearchFrame();
  }

  // =========================================================================
  // 入力・UI アクション・キーボード補助・P2P ハンドラ
  // =========================================================================

  public onFirstInteraction(): void {
    this.soundEngine.unlockAndResume();
  }

  public onPointerMove(worldPos: Vec2, screenPos: Vec2): void {
    this.pointerWorld = worldPos;
    this.pointerScreen = screenPos;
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
    if (key === 'Tab') {
      this.onUiAction({ type: 'TOGGLE_CALLOUTS' });
      return;
    }
    if (this.route === 'BATTLE' && this.turnPhase === 'AIM' && this.activeModal === 'NONE') {
      this.versusManager.handleKeyDown(key, this.activeActor);
    }
  }

  public handleKeyUp(key: string): void {
    if (this.route !== 'BATTLE' || this.turnPhase !== 'AIM' || this.activeModal !== 'NONE') return;
    const activeRuler = this.physicsWorld.rulers.find((r) => r.owner === this.activeActor);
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
        this.activeModal = action.modal;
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

      case 'P2P_CREATE_ROOM': {
        this.soundEngine.playUiClick();
        void this.p2pConnector.createRoom().then((pin) => {
          this.showToast(`4桁ルーム作成完了: PIN [${pin}]`);
        });
        break;
      }

      case 'P2P_JOIN_PIN_PROMPT': {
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
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        this.ruleRepo.updateRules(this.ruleEditTarget, { [action.key]: !cur[action.key] });
        this.soundEngine.playUiClick();
        break;
      }

      case 'CYCLE_RULE_ROUNDS': {
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        const next = cur.roundsToWin === 1 ? 2 : cur.roundsToWin === 2 ? 3 : 1;
        this.ruleRepo.updateRules(this.ruleEditTarget, { roundsToWin: next });
        this.soundEngine.playUiClick();
        break;
      }

      case 'CYCLE_RULE_TIMER': {
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        const order: Array<0 | 10 | 20 | 30> = [0, 10, 20, 30];
        const next = order[(order.indexOf(cur.turnTimeLimitSec) + 1) % order.length];
        this.ruleRepo.updateRules(this.ruleEditTarget, { turnTimeLimitSec: next });
        this.soundEngine.playUiClick();
        break;
      }

      case 'TOGGLE_RULE_FALL': {
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        this.ruleRepo.updateRules(this.ruleEditTarget, {
          fallCriterion: cur.fallCriterion === 'COM' ? 'EDGE_TOUCH' : 'COM'
        });
        this.soundEngine.playUiClick();
        break;
      }

      case 'CYCLE_RULE_MULT': {
        const cur = this.ruleRepo.getRulesForMode(this.ruleEditTarget);
        const order: Array<0.5 | 1.0 | 2.0> = [0.5, 1.0, 2.0];
        const next = order[(order.indexOf(cur.pointMultiplier) + 1) % order.length];
        this.ruleRepo.updateRules(this.ruleEditTarget, { pointMultiplier: next });
        this.soundEngine.playUiClick();
        break;
      }

      case 'APPLY_RULE_PRESET': {
        this.ruleRepo.applyPreset(this.ruleEditTarget, action.presetId);
        this.soundEngine.playUiClick();
        this.showToast('プリセットを適用しました');
        break;
      }

      case 'SAVE_RULE_PRESET': {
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
        const url = this.replayEngine.exportShareUrl();
        this.copyToClipboard(url);
        this.shareCopiedFlashSec = 2.0;
        this.soundEngine.playPurchase();
        this.showToast('リプレイURLをクリップボードにコピーしました！');
        break;
      }

      case 'EXPORT_BEST_GIF': {
        this.gifExporting = true;
        const ok = this.gifExporter?.exportBestShotGif() ?? false;
        this.gifExporting = false;
        if (ok) {
          this.soundEngine.playPurchase();
          this.showToast('ベストショット GIF を保存しました！');
        } else {
          this.showToast('録画フレームがまだありません');
        }
        break;
      }

      case 'REMATCH_OR_NEXT': {
        this.soundEngine.playUiClick();
        if (this.isVersusMode) {
          this.startVersusBattle(this.versusManager.subMode);
        } else if (action.nextStage) {
          this.startSoloBattle(this.currentStageNumber + 1);
        } else {
          this.startSoloBattle(this.currentStageNumber);
        }
        break;
      }
    }
  }

  private handleShopTransaction(category: StationeryCategory, itemId: string): void {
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

  public queryInteractiveRuler(): {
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
    const ruler = this.physicsWorld.rulers.find((r) => r.owner === targetOwner);
    if (!ruler) return null;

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

  private executeActorShot(
    actor: Owner,
    anchorLocal: Vec2,
    launchDirWorld: Vec2,
    chargePower: number,
    broadcastIfP2P: boolean
  ): void {
    const loadout = actor === 'P1' ? this.progressRepo.getActiveLoadout() : this.p2Loadout ?? this.progressRepo.getActiveLoadout();
    const pencil = this.rulerRepo.getPencilSpec(loadout.pencilId);
    const cap = this.rulerRepo.getCapSpec(loadout.capId);

    const rulerId = actor === 'P1' ? 'ruler_p1' : 'ruler_p2';
    this.physicsWorld.applyEdgeSnapImpulse(rulerId, anchorLocal, launchDirWorld, chargePower, {
      powerScale: pencil.powerScale * cap.powerScale,
      spinTorqueScale: pencil.spinTorqueScale,
      hopZScale: cap.hopZScale
    });

    this.soundEngine.playFlick(Math.min(1, chargePower));
    this.shakeIntensity = Math.max(this.shakeIntensity, chargePower * 0.25);

    if (this.route === 'BATTLE' && !this.isReplayPlayback) {
      const shotRec: TurnShotRecord = { actor, anchorLocal, launchDirWorld, chargePower };
      this.replayEngine.recordShot(shotRec);
      if (broadcastIfP2P && this.isVersusMode && this.versusManager.subMode === 'P2P_ONLINE') {
        this.p2pConnector.send({ type: 'TURN_SHOT', shot: shotRec });
      }
    }

    this.chargeBendRatio = 0;
    this.chargeEdgeProximity = 0;
    this.turnPhase = 'SIMULATING';
    this.nextActorAfterSettle = actor === 'P1' ? 'P2' : 'P1';
    this.settleTimerSec = 0;
    this.simElapsedSec = 0;
    this.turnCounter++;
  }

  // =========================================================================
  // メインフレーム更新 (固定ステップ 1/60s 決定論的進行)
  // =========================================================================

  public update(dtSec: number): GameBattleUiState {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.shakePhase += dt * 48.0;
    this.shakeIntensity *= Math.exp(-10.0 * dt);
    this.lastPointDelta.ageSec += dt;
    this.shareCopiedFlashSec = Math.max(0, this.shareCopiedFlashSec - dt);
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

    // ホーム画面のライブ試し弾き更新
    if (this.route === 'HOME') {
      this.stepDeterministicPhysics(dt, false);
      const r1 = this.physicsWorld.rulers[0];
      if (r1 && r1.isFallen) {
        this.enterHomeSandbox();
      } else if (this.turnPhase === 'SIMULATING' && this.physicsWorld.areAllBodiesSettled()) {
        this.turnPhase = 'AIM';
      }
      return this.buildUiState();
    }

    // バトル画面
    if (this.hitStopRemainingMs > 0) {
      this.hitStopRemainingMs = Math.max(0, this.hitStopRemainingMs - dt * 1000);
      this.updateEffects(dt * 0.25);
      return this.buildUiState();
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
        this.executeActorShot(nextShot.actor, nextShot.anchorLocal, nextShot.launchDirWorld, nextShot.chargePower, false);
      }
    }

    switch (this.turnPhase) {
      case 'SETUP_DRAFT': {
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
        if (this.phaseTimerSec >= 0.38) {
          const cpu = this.physicsWorld.rulers.find((r) => r.owner === 'P2');
          const player = this.physicsWorld.rulers.find((r) => r.owner === 'P1');
          if (cpu && player) {
            const shotRng = new PRNG(mixSeed(this.matchSeed, this.turnCounter + 101));
            this.cpuShotPlan = this.aiController.computeBestShot(
              cpu,
              player,
              this.physicsWorld.obstacles,
              this.packetGrid,
              this.stageConfig,
              this.opponentNpc?.persona ?? 'balanced',
              shotRng
            );
            this.chargeAnchorLocal = this.cpuShotPlan.anchorLocal;
            this.chargeLaunchDirWorld = this.cpuShotPlan.launchDirWorld;
            this.chargeBendRatio = 0;
            this.soundEngine.playPress();
            this.turnPhase = 'CPU_CHARGING';
            this.phaseTimerSec = 0;
          }
        }
        break;
      }

      case 'CPU_CHARGING': {
        this.stepDeterministicPhysics(dt, false);
        this.phaseTimerSec += dt;
        const progress = Math.min(1, this.phaseTimerSec / 0.44);
        const plan = this.cpuShotPlan;
        if (plan) {
          this.chargeBendRatio = progress * plan.chargePower;
          this.chargeEdgeProximity = progress;
          if (progress >= 1) {
            this.executeActorShot('P2', plan.anchorLocal, plan.launchDirWorld, plan.chargePower, false);
          }
        }
        break;
      }

      case 'SIMULATING': {
        this.simElapsedSec += dt;
        this.stepDeterministicPhysics(dt, true);

        const fallenOwner = this.checkFallenOwner();
        if (fallenOwner) {
          this.turnPhase = 'ROUND_FALLING';
          this.phaseTimerSec = 0;
          this.soundEngine.updateSlide(0, 0);
          this.soundEngine.playFall();
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
          break;
        }

        if (this.physicsWorld.areAllBodiesSettled() || this.simElapsedSec > 6.5) {
          this.settleTimerSec += dt;
          if (this.settleTimerSec >= 0.20 || this.simElapsedSec > 6.5) {
            this.soundEngine.updateSlide(0, 0);
            this.activeActor = this.nextActorAfterSettle;
            this.versusManager.onTurnStarted(this.activeActor);
            this.replayWaitTimer = 0.4;
            this.turnPhase =
              !this.isVersusMode && this.activeActor === 'P2' ? 'CPU_THINKING' : 'AIM';
            this.phaseTimerSec = 0;
          }
        } else {
          this.settleTimerSec = 0;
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
        if (this.phaseTimerSec >= 0.60) {
          const p2Fallen = Boolean(this.physicsWorld.rulers.find((r) => r.owner === 'P2')?.isFallen);
          const p1Fallen = Boolean(this.physicsWorld.rulers.find((r) => r.owner === 'P1')?.isFallen);
          const roundWinner: Owner = p2Fallen && !p1Fallen ? 'P1' : 'P2';
          const res = this.versusManager.recordRoundWinner(roundWinner);

          if (!res.matchWinner) {
            // 次のラウンドへ進む（2本/3本先取設定時）
            this.soundEngine.playResult(roundWinner === 'P1');
            this.initRoundOrDraft();
          } else {
            this.matchWinner = res.matchWinner;
            this.soundEngine.playResult(res.matchWinner === 'P1');
            this.settleMatchEconomy(res.matchWinner === 'P1');
            this.turnPhase = 'MATCH_RESULT';
            this.phaseTimerSec = 0;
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
   * レベル差 ΔL に基づく偏差ポイント経済の精算
   */
  private settleMatchEconomy(didP1Win: boolean): void {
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

  private stepDeterministicPhysics(dt: number, recordResearch: boolean): void {
    this.simAccumSec += dt;
    let steps = 0;
    while (this.simAccumSec >= FIXED_DT && steps < 4) {
      this.simAccumSec -= FIXED_DT;
      steps++;
      const events = this.physicsWorld.stepFixed();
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

  private handlePhysicsStepEvents(events: ReturnType<PhysicsWorld['stepFixed']>): void {
    for (const imp of events.impacts) {
      this.soundEngine.playHit(imp.intensity);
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
    }

    if (this.turnPhase === 'SIMULATING') {
      this.soundEngine.updateSlide(maxSlideSpeed, dominantAirRatio);
    } else {
      this.soundEngine.updateSlide(0, 0);
    }
  }

  private checkFallenOwner(): Owner | null {
    if (this.physicsWorld.rulers.find((r) => r.owner === 'P2')?.isFallen) return 'P2';
    if (this.physicsWorld.rulers.find((r) => r.owner === 'P1')?.isFallen) return 'P1';
    return null;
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
        stats5: r.spec.stats5
      }));
      for (const o of obstacles) {
        items.push({
          id: `c_${o.id}`,
          title: o.spec.name,
          iconKind: 'shield',
          accentColor: '#7bf0ff',
          targetWorld: { x: o.position3D.x, y: o.position3D.y },
          stats5: o.spec.stats5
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
            stats5: r.spec.stats5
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
            stats5: o.spec.stats5
          }
        ];
      }
    }

    const sample = this.packetGrid.sampleAt(wx, wy);
    if (sample.inside) {
      if (sample.condensation > 0.24) {
        return [{ id: 'h_wet', title: '結露水膜エリア', iconKind: 'wet', accentColor: '#7bf0ff', targetWorld: { x: wx, y: wy }, stats5: null }];
      }
      if (sample.boost) {
        return [{ id: 'h_boost', title: '超滑走下敷き床', iconKind: 'boost', accentColor: '#58e8ff', targetWorld: { x: wx, y: wy }, stats5: null }];
      }
      if (sample.chem) {
        return [{ id: 'h_chem', title: '粘着薬品スポット', iconKind: 'chem', accentColor: '#98ff65', targetWorld: { x: wx, y: wy }, stats5: null }];
      }
      if (sample.temperature > 0.68) {
        return [{ id: 'h_sun', title: '陽だまり上昇気流', iconKind: 'thermal', accentColor: '#ffd966', targetWorld: { x: wx, y: wy }, stats5: null }];
      }
      if (sample.roughness > 0.58) {
        return [{ id: 'h_sc', title: '傷溝・負圧急停止', iconKind: 'scratch', accentColor: '#ff8a65', targetWorld: { x: wx, y: wy }, stats5: null }];
      }
    }

    return [];
  }

  private showToast(text: string): void {
    this.statusToast = { text, ageSec: 0 };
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

    const rulersSnapshot: RulerRenderState[] = this.physicsWorld.rulers
      .map((r) => {
        const rot = extractEulerAndFlip(r.body.quaternion);
        let bendRatio = 0;
        let anchorLocal: Vec2 = { x: 0, y: 0 };
        let bendDirLocal: Vec2 = r.bendDirectionLocal;

        const isChargingThis =
          (this.turnPhase === 'CHARGING' && r.owner === (this.route === 'HOME' ? 'P1' : this.activeActor)) ||
          (this.turnPhase === 'CPU_CHARGING' && r.owner === 'P2');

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
          rotation3D: rot,
          bendState: { anchorLocal, bendDirLocal, bendRatio },
          packetContactSummary: {
            airRatio: r.packetSummary.airRatio,
            isNegativeSnap: r.packetSummary.negativeSnapRatio > 0.28,
            wetRatio: r.packetSummary.wetRatio,
            thermalLift: r.packetSummary.thermalLiftRatio
          },
          speed: Math.hypot(r.body.velocity.x, r.body.velocity.y),
          fallAnimProgress: this.fallProgressMap.get(r.id) ?? 0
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
          yaw: extractEulerAndFlip(o.body.quaternion).yaw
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

    if (this.turnPhase === 'CHARGING' || this.turnPhase === 'CPU_CHARGING') {
      const targetOwner: Owner =
        this.turnPhase === 'CPU_CHARGING' ? 'P2' : this.route === 'HOME' ? 'P1' : this.activeActor;
      const tr = rulersSnapshot.find((r) => r.owner === targetOwner);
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

    return {
      route: this.route,
      isReplayPlayback: this.isReplayPlayback,
      activeModal: this.activeModal,
      tutorialTab: this.tutorialTab,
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
        isPressed: this.turnPhase === 'CHARGING' || this.turnPhase === 'CPU_CHARGING',
        activeAnchorWorld,
        launchDirWorld:
          this.turnPhase === 'CHARGING' || this.turnPhase === 'CPU_CHARGING' ? this.chargeLaunchDirWorld : null,
        chargeRatio: this.chargeBendRatio,
        edgeProximityRatio: this.chargeEdgeProximity,
        isCpuVirtualCap,
        pencilSpec: equippedPencil,
        capSpec: equippedCap
      },
      effects: this.effects as ReadonlyArray<VisualEffectItem>,
      bannerProgress: this.turnPhase === 'MATCH_RESULT' ? Math.min(1, this.phaseTimerSec / 0.35) : 0
    };
  }
}
