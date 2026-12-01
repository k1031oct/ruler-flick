import { AIController, type AIShotPlan } from '../core/AIController';
import { extractEulerAndFlip, PhysicsWorld } from '../core/PhysicsWorld';
import type { RulerSpec, Vec2 } from '../core/RulerModels';
import { SoundEngine } from '../core/SoundEngine';
import { SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { StageConfig } from '../core/StageData';
import type { RulerSpecRepository } from '../repository/RulerSpecRepository';
import type { StageEnvironmentRepository } from '../repository/StageEnvironmentRepository';
import type {
  GameBattleUiState,
  ObstacleRenderState,
  RulerRenderState,
  TurnPhase,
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
 * ゲーム全体のターン進行・空間物理統合・エフェクト管理・UI状態発行を担う ViewModel (MVVM)
 */
export class GameBattleViewModel {
  private currentStageNumber = 1;
  private stageConfig!: StageConfig;
  private packetGrid!: SpatialPacketGrid;
  private physicsWorld!: PhysicsWorld;
  private readonly aiController = new AIController();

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

  // 入力・カーソル状態
  private pointerWorld: Vec2 = { x: 0, y: -18 };
  private pointerScreen: Vec2 = { x: 400, y: 400 };
  private chargeAnchorLocal: Vec2 = { x: 0, y: 0 };
  private chargeLaunchDirWorld: Vec2 = { x: 0, y: 1 };
  private chargeBendRatio = 0;
  private chargeEdgeProximity = 0;
  private prevCreakRatio = 0;

  // 落下アニメーション進行度 (rulerId -> 0..1)
  private fallProgressMap = new Map<string, number>();
  private fallenLoserOwner: 'PLAYER' | 'CPU' | null = null;

  // 視覚エフェクトプール
  private effects: MutableEffect[] = [];
  private nextEffectId = 1;
  private trailSpawnAccum = 0;

  public constructor(
    private readonly stageRepo: StageEnvironmentRepository,
    private readonly rulerRepo: RulerSpecRepository,
    private readonly soundEngine: SoundEngine
  ) {
    this.loadStage(1);
  }

  /**
   * 指定ステージを初期化・ロードする
   */
  public loadStage(stageNumber: number): void {
    this.currentStageNumber = Math.max(1, Math.min(this.stageRepo.getTotalStages(), stageNumber));
    this.stageConfig = this.stageRepo.getStageConfig(this.currentStageNumber);
    this.packetGrid = new SpatialPacketGrid(this.stageConfig);
    this.physicsWorld = new PhysicsWorld(this.stageConfig, this.packetGrid);

    // プレイヤー定規生成（クリアブルー）
    const playerSpec = this.rulerRepo.getResolvedRulerSpec(this.stageConfig.playerStart.specId, 'PLAYER');
    this.physicsWorld.addRuler(
      'ruler_player',
      'PLAYER',
      playerSpec,
      this.stageConfig.playerStart.position,
      this.stageConfig.playerStart.yawRad
    );

    // CPU定規生成（ステージ別スペック）
    const cpuSpec = this.rulerRepo.getResolvedRulerSpec(this.stageConfig.cpuStart.specId, 'CPU');
    this.physicsWorld.addRuler(
      'ruler_cpu',
      'CPU',
      cpuSpec,
      this.stageConfig.cpuStart.position,
      this.stageConfig.cpuStart.yawRad
    );

    // 立体障害物（水筒・消しゴム）生成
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
    this.fallenLoserOwner = null;
    this.effects = [];
    this.soundEngine.updateSlide(0, 0);
  }

  // --- Input Event Handlers (SnapController -> ViewModel) ---

  public onFirstInteraction(): void {
    this.soundEngine.unlockAndResume();
  }

  public onPointerMove(worldPos: Vec2, screenPos: Vec2): void {
    this.pointerWorld = worldPos;
    this.pointerScreen = screenPos;
  }

  public onMuteToggle(): void {
    this.soundEngine.toggleMute();
  }

  public queryPlayerRulerTarget(): {
    canInteract: boolean;
    spec: RulerSpec;
    position: Vec2;
    yaw: number;
  } | null {
    // ALL_CLEAR 中のクリックで Stage 1 から再スタート可能にする
    if (this.turnPhase === 'ALL_CLEAR') {
      this.loadStage(1);
      return null;
    }

    const player = this.physicsWorld.rulers.find((r) => r.owner === 'PLAYER');
    if (!player) return null;
    const { yaw } = extractEulerAndFlip(player.body.quaternion);
    return {
      canInteract: this.turnPhase === 'PLAYER_AIM' || this.turnPhase === 'PLAYER_CHARGING',
      spec: player.spec,
      position: { x: player.body.position.x, y: player.body.position.y },
      yaw
    };
  }

  public onAnchorDown(anchorLocal: Vec2): void {
    if (this.turnPhase !== 'PLAYER_AIM') return;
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

    this.physicsWorld.applyEdgeSnapImpulse(
      'ruler_player',
      params.anchorLocal,
      params.launchDirWorld,
      params.chargePower
    );
    this.soundEngine.playFlick(params.chargePower);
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

  // --- Main Frame Update (UDF Step) ---

  /**
   * 1フレーム分のゲーム進行・物理演算・音響同期を実行し、最新の GameBattleUiState を返す
   */
  public update(dtSec: number): GameBattleUiState {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.shakePhase += dt * 48.0;
    this.shakeIntensity *= Math.exp(-10.0 * dt);

    // ヒットストップ消化（40ms 基準）
    if (this.hitStopRemainingMs > 0) {
      this.hitStopRemainingMs = Math.max(0, this.hitStopRemainingMs - dt * 1000);
      this.updateEffects(dt * 0.25);
      return this.buildUiState();
    }

    switch (this.turnPhase) {
      case 'PLAYER_AIM':
      case 'PLAYER_CHARGING': {
        // 待機中も気流・結露環境と微細物理を維持更新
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
        const chargeDuration = 0.48;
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

        // 落下検知
        const fallen = this.checkFallenRuler();
        if (fallen) {
          this.fallenLoserOwner = fallen;
          this.turnPhase = 'ROUND_FALLING';
          this.phaseTimerSec = 0;
          this.soundEngine.updateSlide(0, 0);
          this.soundEngine.playFall();
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
          break;
        }

        // 静止検知 -> 次ターン遷移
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
          // 同時落下の引き分け時はプレイヤー再挑戦（STAGE_FAIL扱い）、CPUが先に落ちれば勝利
          const cpuRuler = this.physicsWorld.rulers.find((r) => r.owner === 'CPU');
          const playerRuler = this.physicsWorld.rulers.find((r) => r.owner === 'PLAYER');
          const isWin = Boolean(cpuRuler?.isFallen && !playerRuler?.isFallen);

          this.soundEngine.playResult(isWin);
          this.phaseTimerSec = 0;
          if (isWin) {
            if (this.currentStageNumber >= this.stageRepo.getTotalStages()) {
              this.turnPhase = 'ALL_CLEAR';
            } else {
              this.turnPhase = 'STAGE_CLEAR';
            }
          } else {
            this.turnPhase = 'STAGE_FAIL';
          }
        }
        break;
      }

      case 'STAGE_CLEAR': {
        this.phaseTimerSec += dt;
        if (this.phaseTimerSec >= 1.25) {
          this.loadStage(this.currentStageNumber + 1);
        }
        break;
      }

      case 'STAGE_FAIL': {
        this.phaseTimerSec += dt;
        if (this.phaseTimerSec >= 1.15) {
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

    // 衝突イベント -> 硬質アクリル衝突音 ＋ ヒットストップ(40ms) ＋ カメラシェイク ＋ スパーク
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

    // 負圧急停止 / 結露着地イベント -> 吸着音 ＋ 波紋リング / 水飛沫パーティクル
    for (const snap of events.snapDowns) {
      this.soundEngine.playSnapDown(snap.isWet);
      if (snap.isWet) {
        for (let i = 0; i < 9; i++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = 5 + Math.random() * 14;
          this.spawnEffect(
            'wet_splash',
            snap.position.x,
            snap.position.y,
            Math.cos(ang) * sp,
            Math.sin(ang) * sp,
            0.28 + Math.random() * 0.22,
            0.38,
            'rgba(155, 228, 255, 0.88)'
          );
        }
      } else {
        this.spawnEffect(
          'snap_ring',
          snap.position.x,
          snap.position.y,
          0,
          0,
          3.5,
          0.34,
          'rgba(215, 242, 255, 0.65)'
        );
      }
    }

    // 連続滑走摩擦音の更新 ＆ 正圧エアクッション滑走トレイル生成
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

      if (canSpawnTrail && sp > 18.0 && r.packetSummary.airRatio > 0.32) {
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
    // どちらかの重心が机外へ落下したか検査（CPU落下を優先チェック）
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

  private buildUiState(): GameBattleUiState {
    const rulersSnapshot: RulerRenderState[] = this.physicsWorld.rulers
      .map((r) => {
        const rot = extractEulerAndFlip(r.body.quaternion);
        const speed = Math.hypot(r.body.velocity.x, r.body.velocity.y);

        // チャージ中または発射直後の減衰しなり量を合成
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
      // Z座標が高い定規ほど手前に描画（Zソート）
      .sort((a, b) => a.position3D.z - b.position3D.z);

    const obstaclesSnapshot: ObstacleRenderState[] = this.physicsWorld.obstacles.map((o) => {
      const { yaw } = extractEulerAndFlip(o.body.quaternion);
      return {
        id: o.id,
        kind: o.kind,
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

    // カーソルおよびアンカー状態の算出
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

    // 未使用警告防止のため fallenLoserOwner も参照可能に保持
    const bannerProgress =
      this.turnPhase === 'STAGE_CLEAR' || this.turnPhase === 'STAGE_FAIL' || this.turnPhase === 'ALL_CLEAR'
        ? Math.min(1, this.phaseTimerSec / 0.35) + (this.fallenLoserOwner ? 0 : 0)
        : 0;

    return {
      stageIndex: this.currentStageNumber,
      totalStages: this.stageRepo.getTotalStages(),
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
        isCpuVirtualCap
      },
      effects: this.effects as ReadonlyArray<VisualEffectItem>,
      bannerProgress
    };
  }
}
