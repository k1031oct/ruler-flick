import { AIController, type AIShotPlan } from '../core/AIController';
import type { CapSpecId, PencilSpecId } from '../core/EquipmentCatalog';
import { extractEulerAndFlip, PhysicsWorld } from '../core/PhysicsWorld';
import type { RulerSpec, RulerSpecId, Vec2 } from '../core/RulerModels';
import { SoundEngine } from '../core/SoundEngine';
import { isPointInConvexPolygon, SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { StageConfig } from '../core/StageData';
import type { UiActionPayload } from '../input/SnapController';
import type { PlayerProgressRepository } from '../repository/PlayerProgressRepository';
import type { RulerSpecRepository } from '../repository/RulerSpecRepository';
import type { StageEnvironmentRepository } from '../repository/StageEnvironmentRepository';
import type {
  ActiveModal,
  FloatingCalloutItem,
  GameBattleUiState,
  ObstacleRenderState,
  RulerRenderState,
  ShopTab,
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
 * ゲーム全体のバトル・ポイント経済・装備ショップ・図解ガイド・フローティング説明を統括する ViewModel (MVVM v2.0)
 */
export class GameBattleViewModel {
  private currentStageNumber = 1;
  private stageConfig!: StageConfig;
  private packetGrid!: SpatialPacketGrid;
  private physicsWorld!: PhysicsWorld;
  private readonly aiController = new AIController();

  private activeModal: ActiveModal = 'NONE';
  private tutorialTab: TutorialTab = 'CONTROLS';
  private shopTab: ShopTab = 'RULERS';
  private showAllCallouts = false;

  private lastPointDelta: { delta: number; reason: 'WIN' | 'LOSE' | null; ageSec: number } = {
    delta: 0,
    reason: null,
    ageSec: 99
  };

  private turnPhase: TurnPhase = 'PLAYER_AIM';
  private activeActor: 'PLAYER' | 'CPU' = 'PLAYER';
  private nextActorAfterSettle: 'PLAYER' | 'CPU' = 'CPU';

  private hitStopRemainingMs = 0;
  private shakeIntensity = 0;
  private shakePhase = 0;

  private settleTimerSec = 0;
  private simElapsedSec = 0;
  private phaseTimerSec = 0;
  private cpuShotPlan: AIShotPlan | null = null;

  private pointerWorld: Vec2 = { x: 0, y: -18 };
  private pointerScreen: Vec2 = { x: 400, y: 400 };
  private chargeAnchorLocal: Vec2 = { x: 0, y: 0 };
  private chargeLaunchDirWorld: Vec2 = { x: 0, y: 1 };
  private chargeBendRatio = 0;
  private chargeEdgeProximity = 0;
  private prevCreakRatio = 0;

  private fallProgressMap = new Map<string, number>();
  private effects: MutableEffect[] = [];
  private nextEffectId = 1;
  private trailSpawnAccum = 0;

  public constructor(
    private readonly stageRepo: StageEnvironmentRepository,
    private readonly rulerRepo: RulerSpecRepository,
    private readonly progressRepo: PlayerProgressRepository,
    private readonly soundEngine: SoundEngine
  ) {
    const profile = this.progressRepo.getProfile();
    if (!profile.tutorialSeen) {
      this.activeModal = 'TUTORIAL';
      this.tutorialTab = 'CONTROLS';
    }
    this.loadStage(profile.unlockedStage);
  }

  /**
   * 指定ステージを初期化し、現在装備中のプレイヤー定規で盤面を構築する
   */
  public loadStage(stageNumber: number): void {
    this.currentStageNumber = Math.max(1, Math.min(this.stageRepo.getTotalStages(), stageNumber));
    this.stageConfig = this.stageRepo.getStageConfig(this.currentStageNumber);
    this.packetGrid = new SpatialPacketGrid(this.stageConfig);
    this.physicsWorld = new PhysicsWorld(this.stageConfig, this.packetGrid);

    const profile = this.progressRepo.getProfile();
    const playerSpec = this.rulerRepo.getResolvedRulerSpec(profile.equippedRulerId, 'PLAYER');
    this.physicsWorld.addRuler(
      'ruler_player',
      'PLAYER',
      playerSpec,
      this.stageConfig.playerStart.position,
      this.stageConfig.playerStart.yawRad
    );

    const cpuSpec = this.rulerRepo.getResolvedRulerSpec(this.stageConfig.cpuStart.specId, 'CPU');
    this.physicsWorld.addRuler(
      'ruler_cpu',
      'CPU',
      cpuSpec,
      this.stageConfig.cpuStart.position,
      this.stageConfig.cpuStart.yawRad
    );

    for (const obs of this.stageConfig.obstacles) {
      const obsSpec = this.rulerRepo.getObstacleSpec(obs.kind);
      this.physicsWorld.addObstacle(obs.id, obs.kind, obsSpec, obs.position, obs.yawRad);
    }

    this.turnPhase = 'PLAYER_AIM';
    this.activeActor = 'PLAYER';
    this.nextActorAfterSettle = 'CPU';
    this.hitStopRemainingMs = 0;
    this.shakeIntensity = 0;
    this.settleTimerSec = 0;
    this.simElapsedSec = 0;
    this.phaseTimerSec = 0;
    this.cpuShotPlan = null;
    this.chargeBendRatio = 0;
    this.chargeEdgeProximity = 0;
    this.fallProgressMap.clear();
    this.effects = [];
    this.soundEngine.updateSlide(0, 0);
  }

  // --- UI / Input Handlers ---

  public onFirstInteraction(): void {
    this.soundEngine.unlockAndResume();
  }

  public onPointerMove(worldPos: Vec2, screenPos: Vec2): void {
    this.pointerWorld = worldPos;
    this.pointerScreen = screenPos;
  }

  public toggleCallouts(): void {
    this.showAllCallouts = !this.showAllCallouts;
    this.soundEngine.playUiClick();
  }

  public openOrCloseModal(modal: ActiveModal): void {
    if (this.activeModal === modal) {
      this.closeModal();
    } else {
      this.activeModal = modal;
      this.soundEngine.playUiClick();
    }
  }

  public closeModal(): void {
    if (this.activeModal === 'TUTORIAL') {
      this.progressRepo.markTutorialSeen();
    }
    if (this.activeModal !== 'NONE') {
      this.activeModal = 'NONE';
      this.soundEngine.playUiClick();
    }
  }

  public onUiAction(action: UiActionPayload): void {
    switch (action.type) {
      case 'TOGGLE_MUTE': {
        this.soundEngine.toggleMute();
        break;
      }
      case 'OPEN_MODAL': {
        this.openOrCloseModal(action.modal);
        break;
      }
      case 'CLOSE_MODAL': {
        this.closeModal();
        break;
      }
      case 'TOGGLE_CALLOUTS': {
        this.toggleCallouts();
        break;
      }
      case 'SET_TUTORIAL_TAB': {
        this.tutorialTab = action.tab;
        this.soundEngine.playUiClick();
        break;
      }
      case 'SET_SHOP_TAB': {
        this.shopTab = action.tab;
        this.soundEngine.playUiClick();
        break;
      }
      case 'BUY_OR_EQUIP': {
        this.handleBuyOrEquip(action.category, action.itemId);
        break;
      }
      case 'SELECT_STAGE': {
        const unlocked = this.progressRepo.getProfile().unlockedStage;
        if (action.stageNumber <= unlocked) {
          this.soundEngine.playUiClick();
          this.activeModal = 'NONE';
          this.loadStage(action.stageNumber);
        } else {
          this.soundEngine.playUiDeny();
        }
        break;
      }
    }
  }

  private handleBuyOrEquip(category: 'RULERS' | 'PENCILS' | 'CAPS', itemId: string): void {
    if (category === 'RULERS') {
      const spec = this.rulerRepo.getRulerSpec(itemId as RulerSpecId);
      const res = this.progressRepo.buyOrEquipRuler(spec.id, spec.pricePt);
      if (!res.success) {
        this.soundEngine.playUiDeny();
        return;
      }
      if (res.purchased) this.soundEngine.playPurchase();
      else this.soundEngine.playUiClick();
      // 装備定規が変わったら現在ステージを再構築して新定規を即座に盤面へ反映
      this.loadStage(this.currentStageNumber);
      return;
    }

    if (category === 'PENCILS') {
      const spec = this.rulerRepo.getPencilSpec(itemId as PencilSpecId);
      const res = this.progressRepo.buyOrEquipPencil(spec.id, spec.pricePt);
      if (!res.success) {
        this.soundEngine.playUiDeny();
        return;
      }
      if (res.purchased) this.soundEngine.playPurchase();
      else this.soundEngine.playUiClick();
      return;
    }

    const spec = this.rulerRepo.getCapSpec(itemId as CapSpecId);
    const res = this.progressRepo.buyOrEquipCap(spec.id, spec.pricePt);
    if (!res.success) {
      this.soundEngine.playUiDeny();
      return;
    }
    if (res.purchased) this.soundEngine.playPurchase();
    else this.soundEngine.playUiClick();
  }

  public queryPlayerRulerTarget(): {
    canInteract: boolean;
    spec: RulerSpec;
    position: Vec2;
    yaw: number;
    maxChargeScale: number;
  } | null {
    if (this.activeModal !== 'NONE') {
      return null;
    }
    if (this.turnPhase === 'ALL_CLEAR') {
      this.activeModal = 'STAGE_SELECT';
      return null;
    }

    const player = this.physicsWorld.rulers.find((r) => r.owner === 'PLAYER');
    if (!player) return null;
    const { yaw } = extractEulerAndFlip(player.body.quaternion);
    const capSpec = this.rulerRepo.getCapSpec(this.progressRepo.getProfile().equippedCapId);

    return {
      canInteract: this.turnPhase === 'PLAYER_AIM' || this.turnPhase === 'PLAYER_CHARGING',
      spec: player.spec,
      position: { x: player.body.position.x, y: player.body.position.y },
      yaw,
      maxChargeScale: capSpec.maxChargeScale
    };
  }

  public onAnchorDown(anchorLocal: Vec2): void {
    if (this.activeModal !== 'NONE' || this.turnPhase !== 'PLAYER_AIM') return;
    this.turnPhase = 'PLAYER_CHARGING';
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
    if (this.turnPhase !== 'PLAYER_CHARGING') return;
    this.chargeAnchorLocal = params.anchorLocal;
    this.chargeLaunchDirWorld = params.launchDirWorld;
    this.chargeBendRatio = params.bendRatio;
    this.chargeEdgeProximity = params.distanceToEdgeRatio;

    if (Math.abs(params.bendRatio - this.prevCreakRatio) > 0.11) {
      this.prevCreakRatio = params.bendRatio;
      this.soundEngine.playCreak(params.bendRatio);
    }
  }

  public onEdgeSnapFire(params: {
    anchorLocal: Vec2;
    launchDirWorld: Vec2;
    chargePower: number;
  }): void {
    if (this.turnPhase !== 'PLAYER_CHARGING') return;

    const profile = this.progressRepo.getProfile();
    const pencil = this.rulerRepo.getPencilSpec(profile.equippedPencilId);
    const cap = this.rulerRepo.getCapSpec(profile.equippedCapId);

    this.physicsWorld.applyEdgeSnapImpulse(
      'ruler_player',
      params.anchorLocal,
      params.launchDirWorld,
      params.chargePower,
      {
        powerScale: pencil.powerScale * cap.powerScale,
        spinTorqueScale: pencil.spinTorqueScale,
        hopZScale: cap.hopZScale
      }
    );
    this.soundEngine.playFlick(Math.min(1, params.chargePower));
    this.shakeIntensity = Math.max(this.shakeIntensity, params.chargePower * 0.25);

    this.chargeBendRatio = 0;
    this.chargeEdgeProximity = 0;
    this.turnPhase = 'SIMULATING';
    this.nextActorAfterSettle = 'CPU';
    this.settleTimerSec = 0;
    this.simElapsedSec = 0;
  }

  public onCancelCharge(): void {
    if (this.turnPhase === 'PLAYER_CHARGING') {
      this.turnPhase = 'PLAYER_AIM';
      this.chargeBendRatio = 0;
      this.chargeEdgeProximity = 0;
    }
  }

  // --- Main Frame Update ---

  public update(dtSec: number): GameBattleUiState {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.shakePhase += dt * 48.0;
    this.shakeIntensity *= Math.exp(-10.0 * dt);
    this.lastPointDelta.ageSec += dt;

    // モーダルオープン中は物理を一時停止し環境アニメーションのみ緩やかに維持
    if (this.activeModal !== 'NONE') {
      this.soundEngine.updateSlide(0, 0);
      return this.buildUiState();
    }

    if (this.hitStopRemainingMs > 0) {
      this.hitStopRemainingMs = Math.max(0, this.hitStopRemainingMs - dt * 1000);
      this.updateEffects(dt * 0.25);
      return this.buildUiState();
    }

    switch (this.turnPhase) {
      case 'PLAYER_AIM':
      case 'PLAYER_CHARGING': {
        this.stepPhysicsAndSyncAudio(dt);
        break;
      }

      case 'CPU_THINKING': {
        this.stepPhysicsAndSyncAudio(dt);
        this.phaseTimerSec += dt;
        if (this.phaseTimerSec >= 0.42) {
          const cpu = this.physicsWorld.rulers.find((r) => r.owner === 'CPU');
          const player = this.physicsWorld.rulers.find((r) => r.owner === 'PLAYER');
          if (cpu && player) {
            this.cpuShotPlan = this.aiController.computeBestShot(
              cpu,
              player,
              this.physicsWorld.obstacles,
              this.packetGrid,
              this.stageConfig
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
        this.stepPhysicsAndSyncAudio(dt);
        this.phaseTimerSec += dt;
        const chargeDuration = 0.46;
        const progress = Math.min(1.0, this.phaseTimerSec / chargeDuration);
        const plan = this.cpuShotPlan;
        if (plan) {
          this.chargeBendRatio = progress * plan.chargePower;
          this.chargeEdgeProximity = progress;
          if (progress > 0.35 && progress < 0.75) {
            this.soundEngine.playCreak(this.chargeBendRatio);
          }
          if (progress >= 1.0) {
            this.physicsWorld.applyEdgeSnapImpulse(
              'ruler_cpu',
              plan.anchorLocal,
              plan.launchDirWorld,
              plan.chargePower
            );
            this.soundEngine.playFlick(plan.chargePower);
            this.shakeIntensity = Math.max(this.shakeIntensity, plan.chargePower * 0.25);
            this.chargeBendRatio = 0;
            this.chargeEdgeProximity = 0;
            this.turnPhase = 'SIMULATING';
            this.nextActorAfterSettle = 'PLAYER';
            this.settleTimerSec = 0;
            this.simElapsedSec = 0;
          }
        }
        break;
      }

      case 'SIMULATING': {
        this.simElapsedSec += dt;
        this.stepPhysicsAndSyncAudio(dt);

        const fallen = this.checkFallenRuler();
        if (fallen) {
          this.turnPhase = 'ROUND_FALLING';
          this.phaseTimerSec = 0;
          this.soundEngine.updateSlide(0, 0);
          this.soundEngine.playFall();
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
          break;
        }

        if (this.physicsWorld.areAllBodiesSettled() || this.simElapsedSec > 6.5) {
          this.settleTimerSec += dt;
          if (this.settleTimerSec >= 0.22 || this.simElapsedSec > 6.5) {
            this.soundEngine.updateSlide(0, 0);
            this.activeActor = this.nextActorAfterSettle;
            this.turnPhase = this.activeActor === 'PLAYER' ? 'PLAYER_AIM' : 'CPU_THINKING';
            this.phaseTimerSec = 0;
          }
        } else {
          this.settleTimerSec = 0;
        }
        break;
      }

      case 'ROUND_FALLING': {
        this.stepPhysicsAndSyncAudio(dt);
        this.phaseTimerSec += dt;
        for (const r of this.physicsWorld.rulers) {
          if (r.isFallen) {
            const prev = this.fallProgressMap.get(r.id) ?? 0;
            this.fallProgressMap.set(r.id, Math.min(1, prev + dt * 2.1));
          }
        }
        if (this.phaseTimerSec >= 0.62) {
          const cpuRuler = this.physicsWorld.rulers.find((r) => r.owner === 'CPU');
          const playerRuler = this.physicsWorld.rulers.find((r) => r.owner === 'PLAYER');
          const isWin = Boolean(cpuRuler?.isFallen && !playerRuler?.isFallen);

          this.soundEngine.playResult(isWin);
          this.phaseTimerSec = 0;

          if (isWin) {
            const pencil = this.rulerRepo.getPencilSpec(this.progressRepo.getProfile().equippedPencilId);
            const rawReward = this.stageConfig.rewardPoints * pencil.winPointBonusScale;
            const { actualDelta } = this.progressRepo.recordWin(this.currentStageNumber, rawReward);
            this.lastPointDelta = { delta: actualDelta, reason: 'WIN', ageSec: 0 };

            if (this.currentStageNumber >= this.stageRepo.getTotalStages()) {
              this.turnPhase = 'ALL_CLEAR';
            } else {
              this.turnPhase = 'STAGE_CLEAR';
            }
          } else {
            const { actualDelta } = this.progressRepo.recordLoss(this.stageConfig.penaltyPoints);
            this.lastPointDelta = { delta: actualDelta, reason: 'LOSE', ageSec: 0 };
            this.turnPhase = 'STAGE_FAIL';
          }
        }
        break;
      }

      case 'STAGE_CLEAR': {
        this.phaseTimerSec += dt;
        if (this.phaseTimerSec >= 1.45) {
          this.loadStage(this.currentStageNumber + 1);
        }
        break;
      }

      case 'STAGE_FAIL': {
        this.phaseTimerSec += dt;
        if (this.phaseTimerSec >= 1.35) {
          this.loadStage(this.currentStageNumber);
        }
        break;
      }

      case 'ALL_CLEAR': {
        this.phaseTimerSec += dt;
        break;
      }
    }

    this.updateEffects(dt);
    return this.buildUiState();
  }

  private stepPhysicsAndSyncAudio(dt: number): void {
    const events = this.physicsWorld.step(dt);

    for (const imp of events.impacts) {
      this.soundEngine.playHit(imp.intensity);
      this.shakeIntensity = Math.max(this.shakeIntensity, imp.intensity * 0.85);
      if (imp.triggerHitStop) {
        this.hitStopRemainingMs = 40;
      }
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI * 2 * i) / 6 + Math.random() * 0.5;
        const sp = 8 + Math.random() * 18 * imp.intensity;
        this.spawnEffect('hit_spark', imp.position.x, imp.position.y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.35, 0.24, 'rgba(255, 248, 210, 0.92)');
      }
    }

    for (const snap of events.snapDowns) {
      this.soundEngine.playSnapDown(snap.isWet);
      if (snap.isWet) {
        for (let i = 0; i < 9; i++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = 5 + Math.random() * 14;
          this.spawnEffect('wet_splash', snap.position.x, snap.position.y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.28 + Math.random() * 0.22, 0.38, 'rgba(155, 228, 255, 0.88)');
        }
      } else {
        this.spawnEffect('snap_ring', snap.position.x, snap.position.y, 0, 0, 3.5, 0.34, 'rgba(215, 242, 255, 0.65)');
      }
    }

    let maxSlideSpeed = 0;
    let dominantAirRatio = 0;
    this.trailSpawnAccum += dt;
    const canSpawnTrail = this.trailSpawnAccum >= 0.022;
    if (canSpawnTrail) {
      this.trailSpawnAccum = 0;
    }

    for (const r of this.physicsWorld.rulers) {
      if (r.isFallen) continue;
      const sp = Math.hypot(r.body.velocity.x, r.body.velocity.y);
      if (sp > maxSlideSpeed) {
        maxSlideSpeed = sp;
        dominantAirRatio = r.packetSummary.airRatio;
      }

      if (canSpawnTrail && sp > 16.0 && r.packetSummary.airRatio > 0.32) {
        this.spawnEffect(
          'air_trail',
          r.body.position.x + (Math.random() - 0.5) * 1.6,
          r.body.position.y + (Math.random() - 0.5) * 1.6,
          -r.body.velocity.x * 0.08,
          -r.body.velocity.y * 0.08,
          1.4 + r.packetSummary.airRatio * 1.4,
          0.28,
          r.owner === 'PLAYER' ? 'rgba(130, 215, 255, 0.34)' : 'rgba(255, 190, 130, 0.34)'
        );
      }
    }

    if (this.turnPhase === 'SIMULATING') {
      this.soundEngine.updateSlide(maxSlideSpeed, dominantAirRatio);
    } else {
      this.soundEngine.updateSlide(0, 0);
    }
  }

  private checkFallenRuler(): 'PLAYER' | 'CPU' | null {
    const cpu = this.physicsWorld.rulers.find((r) => r.owner === 'CPU');
    const player = this.physicsWorld.rulers.find((r) => r.owner === 'PLAYER');
    if (cpu?.isFallen) return 'CPU';
    if (player?.isFallen) return 'PLAYER';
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
    if (this.effects.length > 140) {
      this.effects.shift();
    }
    this.effects.push({
      id: this.nextEffectId++,
      kind,
      x,
      y,
      vx,
      vy,
      radius,
      age: 0,
      maxAge,
      color
    });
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
   * 盤面上の定規・障害物・空間環境スポットに対するフローティング特徴説明を抽出する
   */
  private computeActiveCallouts(
    rulers: ReadonlyArray<RulerRenderState>,
    obstacles: ReadonlyArray<ObstacleRenderState>
  ): ReadonlyArray<FloatingCalloutItem> {
    if (
      this.activeModal !== 'NONE' ||
      this.turnPhase === 'PLAYER_CHARGING' ||
      this.turnPhase === 'SIMULATING' ||
      this.turnPhase === 'ROUND_FALLING'
    ) {
      return [];
    }

    // [i] 一括表示モード：ステージ上の主要オブジェクトすべての説明ピンを返す
    if (this.showAllCallouts) {
      const all: FloatingCalloutItem[] = [];
      for (const r of rulers) {
        all.push({
          id: `callout_${r.id}`,
          title: `${r.owner === 'PLAYER' ? '自機' : '敵機'}: ${r.spec.name}`,
          badge: r.spec.badge,
          summary: r.spec.summary,
          accentColor: r.owner === 'PLAYER' ? '#58c4ff' : '#ff9248',
          targetWorld: { x: r.position3D.x, y: r.position3D.y }
        });
      }
      for (const o of obstacles) {
        all.push({
          id: `callout_${o.id}`,
          title: o.name,
          badge: o.badge,
          summary: o.summary,
          accentColor: o.kind === 'water_bottle' ? '#68d4ff' : '#a8c0ff',
          targetWorld: { x: o.position3D.x, y: o.position3D.y }
        });
      }
      if (this.stageConfig.sunbeams.length > 0) {
        const s = this.stageConfig.sunbeams[0];
        all.push({
          id: 'callout_sunbeam',
          title: '陽だまりサーマル',
          badge: '上昇気流',
          summary: '微弱な上昇気流で滑走が伸び、相手への3D乗り上げが起きやすい。',
          accentColor: '#ffd966',
          targetWorld: s.center
        });
      }
      if (this.stageConfig.coldSources.length > 0) {
        const c = this.stageConfig.coldSources[0];
        all.push({
          id: 'callout_condensation',
          title: '結露（水膜吸着）ゾーン',
          badge: '表面張力ロック',
          summary: '水筒の風下に発生。水の表面張力で定規がピタッと吸着（超高速通過で乾燥）。',
          accentColor: '#7be0ff',
          targetWorld: { x: c.center.x + 5.5, y: c.center.y }
        });
      }
      return all;
    }

    // 通常ホバーモード：マウスカーソル直下のオブジェクトまたは空間現象を1件表示
    const wx = this.pointerWorld.x;
    const wy = this.pointerWorld.y;

    // 1. 定規のホバー判定
    for (const r of rulers) {
      const dx = wx - r.position3D.x;
      const dy = wy - r.position3D.y;
      const c = Math.cos(r.rotation3D.yaw);
      const s = Math.sin(r.rotation3D.yaw);
      const lx = dx * c + dy * s;
      const ly = -dx * s + dy * c;
      if (isPointInConvexPolygon(lx * 0.92, ly * 0.92, r.spec.localPolygon)) {
        return [
          {
            id: `hover_${r.id}`,
            title: `${r.owner === 'PLAYER' ? '【自機】' : '【敵機】'}${r.spec.name}`,
            badge: r.spec.badge,
            summary: r.spec.summary,
            accentColor: r.owner === 'PLAYER' ? '#58c4ff' : '#ff9248',
            targetWorld: { x: r.position3D.x, y: r.position3D.y }
          }
        ];
      }
    }

    // 2. 立体障害物のホバー判定
    for (const o of obstacles) {
      const dist = Math.hypot(wx - o.position3D.x, wy - o.position3D.y);
      const hitR = o.kind === 'water_bottle' ? (o.radius ?? 3.6) + 0.8 : 3.4;
      if (dist <= hitR) {
        return [
          {
            id: `hover_${o.id}`,
            title: o.name,
            badge: o.badge,
            summary: o.summary,
            accentColor: o.kind === 'water_bottle' ? '#68d4ff' : '#a8c0ff',
            targetWorld: { x: o.position3D.x, y: o.position3D.y }
          }
        ];
      }
    }

    // 3. 机上の空間パケット創発スポット判定
    if (
      Math.abs(wx) <= this.stageConfig.deskWidth * 0.5 &&
      Math.abs(wy) <= this.stageConfig.deskHeight * 0.5
    ) {
      const sample = this.packetGrid.sampleAt(wx, wy);
      if (sample.condensation > 0.24) {
        return [
          {
            id: 'hover_wet',
            title: '結露（水膜吸着）エリア',
            badge: '創発：メニスカス吸着',
            summary: '水筒の風下に生じた微細水膜。表面張力で定規が強力に貼り付く（超高速通過で吹き飛び乾燥）。',
            accentColor: '#7be0ff',
            targetWorld: { x: wx, y: wy }
          }
        ];
      }
      if (sample.temperature > 0.68) {
        return [
          {
            id: 'hover_sun',
            title: '陽だまりサーマル',
            badge: '創発：上昇気流',
            summary: '日光で温められた空気膨張スポット。滑走距離が伸び、相手定規の上へ乗り上げやすくなる。',
            accentColor: '#ffd966',
            targetWorld: { x: wx, y: wy }
          }
        ];
      }
      if (sample.roughness > 0.58) {
        return [
          {
            id: 'hover_scratch',
            title: '深い傷・木目溝トラップ',
            badge: '創発：負圧急停止',
            summary: 'ここを跨ぐとエアクッションの空気が抜け、ベンチュリ負圧で机に吸い付く急ブレーキが発生！',
            accentColor: '#ff8a65',
            targetWorld: { x: wx, y: wy }
          }
        ];
      }
    }

    return [];
  }

  private buildUiState(): GameBattleUiState {
    const profile = this.progressRepo.getProfile();
    const equippedRulerSpec = this.rulerRepo.getRulerSpec(profile.equippedRulerId);
    const equippedPencilSpec = this.rulerRepo.getPencilSpec(profile.equippedPencilId);
    const equippedCapSpec = this.rulerRepo.getCapSpec(profile.equippedCapId);

    const rulersSnapshot: RulerRenderState[] = this.physicsWorld.rulers
      .map((r) => {
        const rot = extractEulerAndFlip(r.body.quaternion);
        const speed = Math.hypot(r.body.velocity.x, r.body.velocity.y);

        let bendRatio = 0;
        let anchorLocal: Vec2 = { x: 0, y: 0 };
        let bendDirLocal: Vec2 = r.bendDirectionLocal;

        if (
          (r.owner === 'PLAYER' && this.turnPhase === 'PLAYER_CHARGING') ||
          (r.owner === 'CPU' && this.turnPhase === 'CPU_CHARGING')
        ) {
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
          spec: r.spec,
          position3D: {
            x: r.body.position.x,
            y: r.body.position.y,
            z: r.body.position.z
          },
          rotation3D: rot,
          bendState: {
            anchorLocal,
            bendDirLocal,
            bendRatio
          },
          packetContactSummary: {
            airRatio: r.packetSummary.airRatio,
            isNegativeSnap: r.packetSummary.negativeSnapRatio > 0.28,
            wetRatio: r.packetSummary.wetRatio,
            thermalLift: r.packetSummary.thermalLiftRatio
          },
          speed,
          fallAnimProgress: this.fallProgressMap.get(r.id) ?? 0
        };
      })
      .sort((a, b) => a.position3D.z - b.position3D.z);

    const obstaclesSnapshot: ObstacleRenderState[] = this.physicsWorld.obstacles.map((o) => {
      const { yaw } = extractEulerAndFlip(o.body.quaternion);
      return {
        id: o.id,
        kind: o.kind,
        name: o.spec.name,
        badge: o.spec.badge,
        summary: o.spec.summary,
        position3D: {
          x: o.body.position.x,
          y: o.body.position.y,
          z: o.body.position.z
        },
        yaw,
        radius: o.spec.radius,
        sizeX: o.spec.sizeX,
        sizeY: o.spec.sizeY,
        heightZ: o.spec.heightZ
      };
    });

    let activeAnchorWorld: Vec2 | null = null;
    let isCpuVirtualCap = false;
    let cursorWorldPos = this.pointerWorld;

    if (this.turnPhase === 'PLAYER_CHARGING' || this.turnPhase === 'CPU_CHARGING') {
      const targetOwner = this.turnPhase === 'PLAYER_CHARGING' ? 'PLAYER' : 'CPU';
      const targetRuler = rulersSnapshot.find((r) => r.owner === targetOwner);
      if (targetRuler) {
        const c = Math.cos(targetRuler.rotation3D.yaw);
        const s = Math.sin(targetRuler.rotation3D.yaw);
        activeAnchorWorld = {
          x: targetRuler.position3D.x + this.chargeAnchorLocal.x * c - this.chargeAnchorLocal.y * s,
          y: targetRuler.position3D.y + this.chargeAnchorLocal.x * s + this.chargeAnchorLocal.y * c
        };
        if (this.turnPhase === 'CPU_CHARGING') {
          isCpuVirtualCap = true;
          const pullDist = this.chargeBendRatio * 4.5;
          cursorWorldPos = {
            x: activeAnchorWorld.x - this.chargeLaunchDirWorld.x * pullDist,
            y: activeAnchorWorld.y - this.chargeLaunchDirWorld.y * pullDist
          };
        }
      }
    }

    const bannerProgress =
      this.turnPhase === 'STAGE_CLEAR' || this.turnPhase === 'STAGE_FAIL' || this.turnPhase === 'ALL_CLEAR'
        ? Math.min(1, this.phaseTimerSec / 0.35)
        : 0;

    return {
      stageIndex: this.currentStageNumber,
      totalStages: this.stageRepo.getTotalStages(),
      activeModal: this.activeModal,
      tutorialTab: this.tutorialTab,
      shopTab: this.shopTab,
      playerProfile: profile,
      equippedRulerSpec,
      equippedPencilSpec,
      equippedCapSpec,
      catalogRulers: this.rulerRepo.getAllRulerSpecs(),
      catalogPencils: this.rulerRepo.getAllPencilSpecs(),
      catalogCaps: this.rulerRepo.getAllCapSpecs(),
      allStages: this.stageRepo.getAllStageConfigs(),
      lastPointDelta: { ...this.lastPointDelta },
      showAllCallouts: this.showAllCallouts,
      activeCallouts: this.computeActiveCallouts(rulersSnapshot, obstaclesSnapshot),
      turnPhase: this.turnPhase,
      activeActor: this.activeActor,
      isMuted: this.soundEngine.getMuted(),
      hitStopRemainingMs: this.hitStopRemainingMs,
      cameraShake: {
        offsetX: Math.sin(this.shakePhase * 1.3) * this.shakeIntensity * 7.5,
        offsetY: Math.cos(this.shakePhase * 1.7) * this.shakeIntensity * 7.5,
        intensity: this.shakeIntensity
      },
      stageConfig: this.stageConfig,
      packetGrid: this.packetGrid,
      obstacles: obstaclesSnapshot,
      rulers: rulersSnapshot,
      cursorState: {
        worldPos: cursorWorldPos,
        screenPos: this.pointerScreen,
        isPressed: this.turnPhase === 'PLAYER_CHARGING' || this.turnPhase === 'CPU_CHARGING',
        activeAnchorWorld,
        launchDirWorld:
          this.turnPhase === 'PLAYER_CHARGING' || this.turnPhase === 'CPU_CHARGING'
            ? this.chargeLaunchDirWorld
            : null,
        chargeRatio: this.chargeBendRatio,
        edgeProximityRatio: this.chargeEdgeProximity,
        isCpuVirtualCap,
        pencilSpec: equippedPencilSpec,
        capSpec: equippedCapSpec
      },
      effects: this.effects as ReadonlyArray<VisualEffectItem>,
      bannerProgress
    };
  }
}
