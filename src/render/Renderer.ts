import type { SpatialPacketGrid } from '../core/SpatialPacketGrid';
import { OWNER_ACCENT, type Vec2 } from '../data/StationeryCatalog';
import type { StageConfig } from '../data/StageData';
import type { UiActionPayload, ViewportCoordinateMapper } from '../input/SnapController';
import { HomeScreen } from '../screens/HomeScreen';
import { LibraryShopScreen } from '../screens/LibraryShopScreen';
import { RuleEditorModal } from '../screens/RuleEditorModal';
import { TutorialOverlay } from '../screens/TutorialOverlay';
import { UpgradeModal } from '../screens/UpgradeModal';
import { SERIES_COLORS, SeriesShell } from '../ui/SeriesShell';
import type {
  GameBattleUiState,
  ObstacleRenderState,
  PencilCursorRenderState,
  RulerRenderState
} from '../viewmodel/GameBattleUiState';
import { ResearchOverlay } from './ResearchOverlay';
import { CharacterDirector } from './CharacterDirector';
import type { RulerTexture, World3D } from './three/World3D';
import { ParticleField } from './fx/ParticleFx';
import { DeskWearLayer } from './fx/DeskWearLayer';
import { drawTurnRoulette } from './fx/TurnRouletteDrawer';
import { ChalkWipeTransition, drawGlow, drawSlowMoOverlay } from './fx/ScreenFx';
import { bakeChalkboardBackdrop, bakeMetalHairline, bakeWoodSurface, sprinkleGrain, WOOD_TONES } from './fx/TextureKit';
import { bakeClassroomBackdrop } from './illust/ClassroomBackdrop';
import { CardboardCompositor, ensureAtLeast, type CardboardStyle } from './fx/CardboardCutout';
import { svgGeneration } from './illust/SvgRaster';
import {
  drawDustMotes,
  drawGravityShockwave,
  drawKingCrown,
  drawKingEraserBody,
  drawSpeechBubble,
  drawZeroGBarrier,
  drawZeroGSpaceGrid,
  type DeskScreenFrame
} from './V3Layers';

interface WindParticle {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

interface UiHitRegion {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly action: UiActionPayload | 'BLOCKED';
}

/**
 * 真俯瞰 2.5D プロシージャルベクター描画エンジン V2.5
 * 立体シェーディング六角鉛筆・カオス文具・彫刻刀リアル傷・窓枠ゴボ斜光・屈折結露水滴・同心円パワーサークル対応
 */
export class Renderer implements ViewportCoordinateMapper {
  private readonly ctx: CanvasRenderingContext2D;
  private viewportW = 1280;
  private viewportH = 760;
  private dpr = 1;
  private uiScale = 1;
  private pxPerCm = 10;
  private centerX = 640;
  private centerY = 390;
  private boardRotRad = 0;

  private cachedGridUid = -1;
  private deskSurfaceCanvas: HTMLCanvasElement | null = null;

  private readonly windParticles: WindParticle[] = [];
  private animClock = 0;
  /** 【V3.0】無重力中の浮遊ボブ描画用 */
  private zeroGFloating = false;

  // ---- グラフィック強化（シリーズ共通 FX） ----
  private backdropCanvas: HTMLCanvasElement | null = null;
  private backdropKey = '';
  private readonly particles = new ParticleField(420, 20261205);
  private readonly wipe = new ChalkWipeTransition();
  private readonly characters = new CharacterDirector();
  private lastSeenEffectId = -1;
  private readonly fallBurstIds = new Set<string>();
  private prevPhase: GameBattleUiState['turnPhase'] | null = null;
  private prevStageKey = '';
  // ---- 2.5D（Three.js）ワールド ----
  private world3d: World3D | null = null;
  private projector3D = false;
  private paintingTexture = false;
  private rawW = 1280;
  private rawH = 760;
  private decalPpc = 10;
  private charTexW = 640;
  private charTexH = 240;
  private lastOpponentHead3D: { headCenter: Vec2; headRadius: number } | null = null;
  private lastImpactSeen = -1;
  private readonly deskWear = new DeskWearLayer();

  private uiHitRegions: UiHitRegion[] = [];
  private hasActiveModal = false;

  private readonly homeScreen = new HomeScreen();
  private readonly libraryShopScreen = new LibraryShopScreen();
  private readonly ruleEditorModal = new RuleEditorModal();
  private readonly tutorialOverlay = new TutorialOverlay();
  private readonly upgradeModal = new UpgradeModal();
  private readonly researchOverlay = new ResearchOverlay();

  public constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly getNpcMeta: (id: string) => {
      name: string;
      level: number;
      avatar: { bgHex: string; hairHex: string; hasGlasses?: boolean; hasCrown?: boolean };
    }
  ) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context の取得に失敗しました');
    }
    this.ctx = context;

    for (let i = 0; i < 68; i++) {
      this.windParticles.push({
        x: (Math.random() - 0.5) * 88,
        y: (Math.random() - 0.5) * 56,
        life: Math.random(),
        maxLife: 0.9 + Math.random() * 1.1
      });
    }
  }

  /** 【2.5D】Three.js ワールドを接続する（WebGL が使えない環境では呼ばれず、従来の 2D 描画のまま） */
  public attachWorld3D(world: World3D, decalPpc: number, charTexW: number, charTexH: number): void {
    this.world3d = world;
    this.decalPpc = decalPpc;
    this.charTexW = charTexW;
    this.charTexH = charTexH;
    this.cachedGridUid = -1;
    world.resize(this.rawW, this.rawH, this.dpr, this.viewportW, this.viewportH);
  }

  public get world(): World3D | null {
    return this.world3d;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  public resize(width: number, height: number, dpr: number): void {
    const rawW = Math.max(280, width);
    const rawH = Math.max(220, height);
    this.dpr = Math.min(2.5, Math.max(1, dpr));
    // itch.io 埋め込み小窓 (960x540 / 640x360) やモバイルブラウザでも全UI・モーダルが見切れないよう論理ビューポートを自動スケール
    const minLogicalW = 920;
    const minLogicalH = 620;
    this.uiScale = Math.min(1, rawW / minLogicalW, rawH / minLogicalH);
    this.viewportW = rawW / this.uiScale;
    this.viewportH = rawH / this.uiScale;
    this.canvas.width = Math.floor(rawW * this.dpr);
    this.canvas.height = Math.floor(rawH * this.dpr);
    this.cachedGridUid = -1;
    this.backdropKey = '';
    this.rawW = rawW;
    this.rawH = rawH;
    this.world3d?.resize(rawW, rawH, this.dpr, this.viewportW, this.viewportH);
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    const lx = clientX / this.uiScale;
    const ly = clientY / this.uiScale;
    if (this.world3d) return this.world3d.unproject(lx, ly);
    const rx = (lx - this.centerX) / this.pxPerCm;
    const ry = -(ly - this.centerY) / this.pxPerCm;
    const c = Math.cos(-this.boardRotRad);
    const s = Math.sin(-this.boardRotRad);
    return {
      x: rx * c - ry * s,
      y: rx * s + ry * c
    };
  }

  public worldToScreen = (wx: number, wy: number): Vec2 => {
    if (this.projector3D && this.world3d) return this.world3d.project(wx, wy, 0);
    const c = Math.cos(this.boardRotRad);
    const s = Math.sin(this.boardRotRad);
    const rx = wx * c - wy * s;
    const ry = wx * s + wy * c;
    return {
      x: this.centerX + rx * this.pxPerCm,
      y: this.centerY - ry * this.pxPerCm
    };
  };

  public hitTestUi(clientX: number, clientY: number): UiActionPayload | 'BLOCKED' | null {
    const lx = clientX / this.uiScale;
    const ly = clientY / this.uiScale;
    for (let i = this.uiHitRegions.length - 1; i >= 0; i--) {
      const r = this.uiHitRegions[i];
      if (lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h) {
        return r.action;
      }
    }
    if (this.hasActiveModal) {
      return { type: 'CLOSE_MODAL' };
    }
    return null;
  }

  private readonly registerUiRegion = (
    x: number,
    y: number,
    w: number,
    h: number,
    action: UiActionPayload | 'BLOCKED'
  ): void => {
    this.uiHitRegions.push({ x, y, w, h, action });
  };

  /**
   * ルート描画エントリ
   */
  public render(state: GameBattleUiState, dt: number): void {
    // V3.0: 初回 rAF のタイムスタンプが performance.now() より過去になると dt が負になり、
    // animClock が負→図解プログレスバー幅が負→arcTo 負半径 IndexSizeError で描画ループが停止していた
    const safeDt = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0;
    this.animClock += safeDt;
    this.homeScreen.tick(safeDt);
    this.uiHitRegions = [];
    this.hasActiveModal = state.activeModal !== 'NONE' && state.activeModal !== 'RESEARCH';
    this.boardRotRad = state.boardRotationRad;

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = true;
    (ctx as CanvasRenderingContext2D & { imageSmoothingQuality?: string }).imageSmoothingQuality = 'high';
    const marginScaleX = (this.viewportW * 0.84) / state.stageConfig.deskWidth;
    const marginScaleY = ((this.viewportH - 108) * 0.80) / state.stageConfig.deskHeight;
    this.pxPerCm = Math.max(4, Math.min(marginScaleX, marginScaleY));
    this.centerX = this.viewportW * 0.5 + state.cameraShake.offsetX;
    this.centerY =
      (state.route === 'HOME' ? this.viewportH * 0.49 : this.viewportH * 0.52) + state.cameraShake.offsetY;

    const w3 = this.world3d;
    if (w3) {
      // 【2.5D】カメラを机に合わせ、以降の worldToScreen は 3D 投影で行う
      this.projector3D = false;
      w3.frame({
        vw: this.viewportW,
        vh: this.viewportH,
        boardRotRad: this.boardRotRad,
        shakeX: state.cameraShake.offsetX,
        shakeY: state.cameraShake.offsetY,
        centerY: state.route === 'HOME' ? this.viewportH * 0.52 : this.viewportH * 0.6,
        fitW: this.viewportW * 0.8,
        fitH: (this.viewportH - 108) * 0.7
      });
      this.projector3D = true;
      this.pxPerCm = w3.pxPerCmAtCenter();
    }

    this.trackTransitions(state, safeDt);

    if (this.cachedGridUid !== state.packetGrid.uid || !this.deskSurfaceCanvas) {
      if (w3) {
        // 3D の天板テクスチャは画面の大きさに関係なく高解像度で焼く
        const saved = this.pxPerCm;
        this.pxPerCm = 16;
        this.bakeDeskSurface(state.stageConfig, state.packetGrid);
        this.pxPerCm = saved;
      } else {
        this.bakeDeskSurface(state.stageConfig, state.packetGrid);
      }
      this.cachedGridUid = state.packetGrid.uid;
    }

    const projectedRulers = this.resolveDisplayedRulers(state);

    if (w3) {
      this.render3DWorld(w3, state, projectedRulers, safeDt, dt);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.restore();
    }

    ctx.save();
    ctx.scale(this.dpr * this.uiScale, this.dpr * this.uiScale);

    this.zeroGFloating = state.zeroG.active && state.route === 'BATTLE';
    const deskFrame = this.computeDeskScreenFrame(state.stageConfig);
    const showPeople = state.route === 'BATTLE' && !state.isVersusMode && !state.isBattleRoyale && state.opponentNpc !== null;
    let opponentHead: { headCenter: Vec2; headRadius: number } | null = null;
    const cursorScreen = state.cursorState.isCpuVirtualCap
      ? this.worldToScreen(state.cursorState.worldPos.x, state.cursorState.worldPos.y)
      : { x: state.cursorState.screenPos.x / this.uiScale, y: state.cursorState.screenPos.y / this.uiScale };
    if (w3) {
      opponentHead = this.lastOpponentHead3D;
    } else {
    // 1. フロア背景
    this.drawRoomFloorBackground(ctx, state.stageConfig);
    // 1.5 【V3.0】無重力：黒板に浮かぶ宇宙グリッド
    drawZeroGSpaceGrid(ctx, this.viewportW, this.viewportH, state.zeroG, this.animClock);

    // 2. 机外落下中の定規
    for (const ruler of projectedRulers) {
      if (ruler.position3D.z < -0.25) {
        this.drawRuler25D(ctx, ruler);
      }
    }

    // 3. 机本体
    this.drawDeskBody(ctx, state.stageConfig);

    // 4. 机上面の環境パケット動的描画（結露クラスター・窓枠ゴボ陽だまり・横風・下敷きブースト・ドラフトゾーン）
    ctx.save();
    this.clipToDeskBounds(ctx, state.stageConfig);
    this.drawSpecialPadsAndZones(ctx, state);
    this.drawDynamicCondensationLayer(ctx, state.packetGrid);
    this.drawSunbeamThermalLayer(ctx, state.stageConfig);
    this.drawWindStreamLayer(ctx, state.stageConfig, state.packetGrid, dt);
    if (state.activeModal === 'RESEARCH') {
      this.researchOverlay.drawWorldAnalysisLayers(
        ctx,
        state,
        state.packetGrid,
        this.worldToScreen,
        this.pxPerCm
      );
    }
    ctx.restore();

    // 4.5 【V3.0】ソロ対戦相手の見下ろし映り込み
    if (showPeople && state.opponentNpc) {
      this.characters.tick(state, safeDt);
      const rect = Renderer.clipRect(this.characters.opponentBounds('all'), this.viewportW, this.viewportH);
      if (rect) {
        this.withCardboard(ctx, rect, this.cardboardScale, { margin: 4, rim: 2.5, thickness: 4 }, (l) => {
          opponentHead = this.characters.drawOpponent(l, state, deskFrame, this.worldToScreen, cursorScreen, this.animClock, safeDt);
        });
      }
    }

    // 5. エフェクト背面（エアトレイル・負圧リング・コンパス引っ掻き傷・粉煙）
    this.drawEffects(ctx, state, 'under');
    this.particles.draw(ctx, 'under');
    if (!state.zeroG.active) drawDustMotes(ctx, state.dustMotes, this.worldToScreen, this.pxPerCm);

    // 6. Zソート済みの定規＆立体障害物
    this.drawSortedEntitiesOnDesk(ctx, projectedRulers, state.obstacles);
    if (state.zeroG.active) drawDustMotes(ctx, state.dustMotes, this.worldToScreen, this.pxPerCm);
    }
    // 【V3.0】外周バリア（窓サッシ反射壁）
    drawZeroGBarrier(ctx, deskFrame, state.zeroG, this.animClock, 2.2);
    if (w3) this.particles.draw(ctx, 'under');

    // 6.5 【V3.0 王様護衛】王冠（常に画面上向き）＆ 操作中の駒マーカー
    for (const r of projectedRulers) {
      if (r.position3D.z < -0.25) continue;
      if (r.isKing) {
        const cp = this.rulerScreenPos(r);
        drawGlow(ctx, cp.x, cp.y - r.spec.width * this.pxPerCm * 0.6, r.spec.width * this.pxPerCm * 1.4, r.kingDanger > 0.45 ? '224, 90, 71' : '242, 183, 5', 0.12 + r.kingDanger * 0.25);
        drawKingCrown(ctx, this.rulerScreenPos(r), r, this.pxPerCm, this.animClock);
      } else if (r.isControlled && state.matchRule === 'KINGS_GUARD') {
        const p = this.rulerScreenPos(r);
        ctx.save();
        ctx.strokeStyle = SERIES_COLORS.accentPrimary;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -this.animClock * 20;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r.spec.length * 0.5 * this.pxPerCm + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. エフェクト前面（衝突火花・水飛沫・静電気放電稲妻）＋ 粉パーティクルの破片・火花
    this.drawEffects(ctx, state, 'over');
    this.particles.draw(ctx, 'over');
    drawGravityShockwave(
      ctx,
      deskFrame.center,
      state.zeroG.shockwaveProgress,
      Math.max(this.viewportW, this.viewportH) * 0.7
    );

    // 7.5 【V3.0】手前のプレイヤーの手元・袖 ＆ 対戦相手のライブ発言
    if (showPeople) {
      // 手の位置を更新してから、左右の腕をそれぞれ小さな範囲で段ボール化する
      this.characters.drawPlayer(null, state, deskFrame, this.viewportH, this.worldToScreen, cursorScreen, this.animClock, safeDt);
      for (const i of [0, 1] as const) {
        const rect = Renderer.clipRect(this.characters.playerArmBounds(i), this.viewportW, this.viewportH);
        if (rect) {
          this.withCardboard(ctx, rect, this.cardboardScale, { margin: 4, rim: 2.5, thickness: 5 }, (l) => {
            this.characters.drawPlayerArm(l, i, this.animClock);
          });
        }
      }
    }
    // 7.8 決着スローモーション（周辺減光＋集中線＋映画帯）
    if (state.slowMo > 0.01) {
      drawSlowMoOverlay(ctx, this.viewportW, this.viewportH, state.slowMo, this.slowMoFocus(state), this.animClock);
    }
    if (opponentHead && state.liveSpeech && state.activeModal === 'NONE' && state.turnPhase !== 'TURN_ROULETTE') {
      drawSpeechBubble(ctx, opponentHead.headCenter, opponentHead.headRadius, state.liveSpeech, this.viewportW);
    }

    // 8. 同心円パワーサークル・臨界リミットリング・テンションガイド
    if (!w3 && state.activeModal === 'NONE' && (state.route === 'HOME' || state.route === 'BATTLE')) {
      this.drawTensionGuide(ctx, state.cursorState);
      this.drawKeyboardAimGuide(ctx, state, projectedRulers);
    }

    // 9. フローティングスペック＆ブラックジョーク解説カード
    if (
      state.activeCallouts.length > 0 &&
      state.activeModal === 'NONE' &&
      (state.route === 'HOME' || state.route === 'BATTLE')
    ) {
      this.tutorialOverlay.drawFloatingCallouts(
        ctx,
        state.activeCallouts,
        this.worldToScreen,
        this.viewportW,
        this.viewportH,
        this.animClock
      );
    }

    // 10. ルート画面別 HUD / サブスクリーン描画
    if (state.route === 'HOME') {
      this.homeScreen.drawHomeHud(ctx, state, this.viewportW, this.viewportH, this.registerUiRegion);
    } else if (state.route === 'SOLO_SELECT') {
      this.homeScreen.drawSoloSelectScreen(
        ctx,
        state,
        this.viewportW,
        this.viewportH,
        this.getNpcMeta,
        this.registerUiRegion
      );
    } else if (state.route === 'VERSUS_LOBBY') {
      this.homeScreen.drawVersusLobbyScreen(ctx, state, this.viewportW, this.viewportH, this.registerUiRegion);
    } else {
      this.drawBattleHudAndOverlays(ctx, state);
    }

    // 11. モーダルオーバーレイ（文字ゼロモーション図解 / 購買部 / ルール設定 / 研究モード）
    if (state.activeModal === 'TUTORIAL') {
      this.tutorialOverlay.drawModal(
        ctx,
        state,
        this.viewportW,
        this.viewportH,
        this.animClock,
        this.registerUiRegion
      );
    } else if (state.activeModal === 'LIBRARY_SHOP') {
      this.libraryShopScreen.drawModal(ctx, state, this.viewportW, this.viewportH, this.registerUiRegion);
    } else if (state.activeModal === 'RULE_EDITOR') {
      this.ruleEditorModal.drawModal(ctx, state, this.viewportW, this.viewportH, this.registerUiRegion);
    } else if (state.activeModal === 'UPGRADE_DL') {
      this.upgradeModal.drawModal(
        ctx,
        state,
        this.viewportW,
        this.viewportH,
        this.animClock,
        this.registerUiRegion
      );
    } else if (state.activeModal === 'RESEARCH') {
      this.researchOverlay.drawControlsHud(ctx, state, this.viewportW, this.viewportH, this.registerUiRegion);
    }

    // 12. シリーズ共通 黒板チョーク風トースト通知
    if (state.statusToast && state.statusToast.ageSec < 2.4) {
      SeriesShell.drawChalkToast(ctx, this.viewportW, state.statusToast.text, state.statusToast.ageSec);
    }

    // 12.5 勝利の紙吹雪（リザルトの上に舞う）＆ 画面切替の黒板消しワイプ
    this.particles.draw(ctx, 'confetti');
    this.wipe.draw(ctx, this.viewportW, this.viewportH, SERIES_COLORS.bgPrimary);

    // 13. 最前面：立体シェーディング六角鉛筆 / カオス弾き棒 ＋ キャップカーソル
    this.drawPencilCapCursor(ctx, state.cursorState, state.activeModal !== 'NONE');

    ctx.restore();
  }

  // =========================================================================
  // 【グラフィック強化】演出トリガー（衝突粉・落下煙・紙吹雪・画面切替ワイプ）
  // =========================================================================

  private trackTransitions(state: GameBattleUiState, dt: number): void {
    // スローモーション中は粉も一緒にゆっくり
    this.particles.update(dt * (1 - 0.68 * state.slowMo));
    this.wipe.update(dt);

    const stageKey = `${state.route}|${state.stageIndex}|${state.stageConfig.title}|${state.isVersusMode}|${state.isBattleRoyale}`;
    if (this.prevStageKey && stageKey !== this.prevStageKey) {
      this.wipe.start();
      this.particles.clear();
      this.characters.reset();
      this.fallBurstIds.clear();
    }
    this.prevStageKey = stageKey;

    const scale = Math.max(0.6, Math.min(1.6, this.pxPerCm / 10));
    const dustRgb =
      state.stageConfig.theme === 'steel' || state.stageConfig.theme === 'lab' ? '226, 236, 244' : '250, 236, 210';

    // 新しく発生した衝突火花 → 位置ごとにまとめて粉煙バースト
    let maxId = this.lastSeenEffectId;
    const impacts = new Map<string, { x: number; y: number; k: number }>();
    for (const ef of state.effects) {
      if (ef.id <= this.lastSeenEffectId) continue;
      maxId = Math.max(maxId, ef.id);
      if (ef.kind !== 'hit_spark') continue;
      const key = `${ef.x.toFixed(1)},${ef.y.toFixed(1)}`;
      const k = Math.max(0, Math.min(1, (Math.hypot(ef.vx, ef.vy) - 10) / 16));
      const prev = impacts.get(key);
      if (!prev || prev.k < k) impacts.set(key, { x: ef.x, y: ef.y, k });
    }
    this.lastSeenEffectId = maxId;
    if (state.route === 'BATTLE' || state.route === 'HOME') {
      for (const imp of impacts.values()) {
        const p = this.worldToScreen(imp.x, imp.y);
        this.particles.burstImpact(p.x, p.y, imp.k, scale, dustRgb);
      }
    }

    // 机から落ちた駒 → 大きな粉けむり
    for (const r of state.rulers) {
      if (r.fallAnimProgress > 0 && !this.fallBurstIds.has(r.id)) {
        this.fallBurstIds.add(r.id);
        if (state.route === 'BATTLE') {
          const p = this.worldToScreen(r.position3D.x, r.position3D.y);
          this.particles.burstFall(p.x, p.y, scale);
        }
      } else if (r.fallAnimProgress === 0 && this.fallBurstIds.has(r.id)) {
        this.fallBurstIds.delete(r.id);
      }
    }

    // 決着 → 勝者がいれば紙吹雪（クラッカー2発＋上から降る）
    if (state.turnPhase !== this.prevPhase) {
      if (state.turnPhase === 'MATCH_RESULT' && state.route === 'BATTLE') {
        const humanWon = state.isBattleRoyale
          ? state.royalPlacement === 1
          : state.isVersusMode
            ? state.matchWinner !== null
            : state.matchWinner === 'P1';
        if (humanWon) {
          this.particles.popConfetti(this.viewportW * 0.12, this.viewportH + 10, 55);
          this.particles.popConfetti(this.viewportW * 0.88, this.viewportH + 10, 55);
          this.particles.rainConfetti(this.viewportW, 70);
        }
      }
      this.prevPhase = state.turnPhase;
    }
  }

  /** スローモーションの集中線の中心（落ちていく駒） */
  private slowMoFocus(state: GameBattleUiState): Vec2 | null {
    let best: RulerRenderState | null = null;
    for (const r of state.rulers) {
      if (r.fallAnimProgress > 0 && (!best || r.fallAnimProgress > best.fallAnimProgress)) best = r;
    }
    return best ? this.worldToScreen(best.position3D.x, best.position3D.y) : null;
  }

  // =========================================================================
  // 【2.5D】Three.js ワールドの描画準備（デカール・キャラ板・定規メッシュ）
  // =========================================================================

  private render3DWorld(
    w3: World3D,
    state: GameBattleUiState,
    rulers: ReadonlyArray<RulerRenderState>,
    safeDt: number,
    rawDt: number
  ): void {
    // 背景・机
    this.ensureBackdrop();
    if (this.backdropCanvas) w3.setBackdrop(this.backdropCanvas);
    w3.setSpaceMode(state.zeroG.active && state.route === 'BATTLE');
    if (this.deskSurfaceCanvas) {
      w3.setStage(state.stageConfig, state.stageIndex, this.deskSurfaceCanvas, String(this.cachedGridUid));
    }

    const showPeople = state.route === 'BATTLE' && !state.isVersusMode && !state.isBattleRoyale && state.opponentNpc !== null;
    if (showPeople) this.characters.tick(state, safeDt);

    // ---- 机上デカール（上から見た 2D 座標系へ一時的に切り替える）----
    const saved = { cx: this.centerX, cy: this.centerY, ppc: this.pxPerCm, rot: this.boardRotRad };
    const cursorWorld = state.cursorState.isCpuVirtualCap
      ? state.cursorState.worldPos
      : this.screenToWorld(state.cursorState.screenPos.x, state.cursorState.screenPos.y);
    const dctx = w3.decalCtx;
    const W = w3.decalCanvas.width;
    const H = w3.decalCanvas.height;
    this.projector3D = false;
    this.centerX = W / 2;
    this.centerY = H / 2;
    this.pxPerCm = this.decalPpc;
    this.boardRotRad = 0;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.clearRect(0, 0, W, H);
    dctx.save();
    this.clipToDeskBounds(dctx, state.stageConfig);
    if (state.deskWear) this.deskWear.draw(dctx, W, H, state.deskWear, state.stageConfig.theme, this.worldToScreen, this.pxPerCm);
    this.drawSpecialPadsAndZones(dctx, state);
    this.drawDynamicCondensationLayer(dctx, state.packetGrid);
    this.drawSunbeamThermalLayer(dctx, state.stageConfig);
    this.drawWindStreamLayer(dctx, state.stageConfig, state.packetGrid, rawDt);
    if (state.activeModal === 'RESEARCH') {
      this.researchOverlay.drawWorldAnalysisLayers(dctx, state, state.packetGrid, this.worldToScreen, this.pxPerCm);
    }
    this.drawEffects(dctx, state, 'under');
    drawDustMotes(dctx, state.dustMotes, this.worldToScreen, this.pxPerCm);
    if (state.activeModal === 'NONE' && (state.route === 'HOME' || state.route === 'BATTLE')) {
      this.drawTensionGuide(dctx, state.cursorState);
      this.drawKeyboardAimGuide(dctx, state, rulers);
    }
    // 相手の腕（机の上に乗せた前腕と、鉛筆へ伸ばす手）
    let oppReady = false;
    if (showPeople) {
      const decalDesk = this.computeDeskScreenFrame(state.stageConfig);
      const cursorDecal = this.worldToScreen(cursorWorld.x, cursorWorld.y);
      const headRDecal = 58 * 0.15 * this.decalPpc;
      oppReady = this.characters.updateOpponent(state, decalDesk, this.worldToScreen, cursorDecal, this.animClock, safeDt, headRDecal, 9 * this.decalPpc);
      if (oppReady) {
        const rect = Renderer.clipRect(this.characters.opponentBounds('arms'), W, H);
        if (rect) {
          this.withCardboard(dctx, rect, 1, { margin: 3.5, rim: 2.5, thickness: 4 }, (l) => {
            this.characters.drawOpponentParts(l, 'arms', this.animClock);
          });
        }
      }
    }
    dctx.restore();
    w3.markDecalDirty();
    this.centerX = saved.cx;
    this.centerY = saved.cy;
    this.pxPerCm = saved.ppc;
    this.boardRotRad = saved.rot;
    this.projector3D = true;

    // ---- 相手キャラ板（上半身・顔）----
    this.lastOpponentHead3D = null;
    w3.setCharacterVisible(showPeople && oppReady);
    if (showPeople && oppReady) {
      const cctx = w3.characterCtx;
      cctx.setTransform(1, 0, 0, 1, 0, 0);
      cctx.clearRect(0, 0, this.charTexW, this.charTexH);
      // 机の奥の縁をかすめる視線より下は机に隠れるので、そこを胴体の切れ目にする
      const edgeY = Math.round(w3.characterEdgeRow()) + 6;
      const fake = {
        corners: [
          { x: -2000, y: edgeY + 400 },
          { x: this.charTexW + 2000, y: edgeY + 400 },
          { x: this.charTexW + 2000, y: edgeY },
          { x: -2000, y: edgeY }
        ],
        pxPerCm: 1,
        center: { x: this.charTexW / 2, y: edgeY + 200 }
      };
      const head = this.characters.drawOpponentParts(cctx, 'body', this.animClock, { desk: fake, headR: 58 });
      w3.markCharacterDirty();
      if (head) {
        const c = w3.characterToScreen(head.headCenter.x, head.headCenter.y);
        const e = w3.characterToScreen(head.headCenter.x + head.headRadius, head.headCenter.y);
        this.lastOpponentHead3D = { headCenter: c, headRadius: Math.hypot(e.x - c.x, e.y - c.y) };
      }
    }

    // ---- 定規・障害物 ----
    w3.syncRulers(rulers, this.paintRulerTexture, {
      impact: 0,
      slowMo: state.slowMo,
      dt: safeDt,
      floating: this.zeroGFloating
    });
    w3.syncObstacles(state.obstacles);

    // 衝突の強さで色収差を一瞬だけ
    let impact = 0;
    for (const ef of state.effects) {
      if (ef.kind === 'hit_spark' && ef.id > this.lastImpactSeen) {
        impact = Math.max(impact, Math.min(1, (Math.hypot(ef.vx, ef.vy) - 10) / 16));
        this.lastImpactSeen = ef.id;
      }
    }
    // 段ボールの相手に定規が当たった：茶色い紙片を散らす
    for (const hit of w3.consumeCardboardHits()) {
      this.particles.burstPaper(hit.x, hit.y, hit.kind === 'pierce' ? 1 : 0.5, 1.1);
    }
    w3.render({ impact: impact * 0.8 + (state.zeroG.shockwaveProgress >= 0 && state.zeroG.shockwaveProgress < 0.1 ? 1 : 0), slowMo: state.slowMo, dt: safeDt, floating: this.zeroGFloating });
  }

  /** 【2.5D】定規の上面テクスチャを既存の 2D 描画で焼く（影・厚み・ツヤは 3D 側で表現） */
  private readonly paintRulerTexture = (ruler: RulerRenderState, flipped: boolean, ppc: number): RulerTexture => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of ruler.spec.localPolygon) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const m = 0.15;
    minX -= m;
    minY -= m;
    maxX += m;
    maxY += m;
    const w = maxX - minX;
    const h = maxY - minY;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(4, Math.ceil(w * ppc));
    canvas.height = Math.max(4, Math.ceil(h * ppc));
    const ctx = canvas.getContext('2d')!;
    const saved = { cx: this.centerX, cy: this.centerY, ppc: this.pxPerCm, rot: this.boardRotRad, proj: this.projector3D, fl: this.zeroGFloating };
    this.projector3D = false;
    this.pxPerCm = ppc;
    this.boardRotRad = 0;
    this.zeroGFloating = false;
    this.centerX = -minX * ppc;
    this.centerY = maxY * ppc;
    this.paintingTexture = true;
    try {
      this.drawRuler25D(ctx, {
        ...ruler,
        position3D: { x: 0, y: 0, z: ruler.spec.thickness * 0.5 },
        rotation3D: { yaw: 0, pitch: 0, roll: 0, isFlipped: flipped },
        bendState: { ...ruler.bendState, bendRatio: 0 },
        fallAnimProgress: 0,
        speed: 0,
        isControlled: false,
        packetContactSummary: { ...ruler.packetContactSummary, staticRatio: 0 }
      });
    } finally {
      this.paintingTexture = false;
      this.centerX = saved.cx;
      this.centerY = saved.cy;
      this.pxPerCm = saved.ppc;
      this.boardRotRad = saved.rot;
      this.projector3D = saved.proj;
      this.zeroGFloating = saved.fl;
    }
    return { canvas, minX, minY, w, h };
  };

  private computeDeskScreenFrame(stage: StageConfig): DeskScreenFrame {
    const hw = stage.deskWidth * 0.5;
    const hh = stage.deskHeight * 0.5;
    return {
      corners: [
        this.worldToScreen(-hw, -hh),
        this.worldToScreen(hw, -hh),
        this.worldToScreen(hw, hh),
        this.worldToScreen(-hw, hh)
      ],
      pxPerCm: this.pxPerCm,
      center: this.worldToScreen(0, 0)
    };
  }

  private rulerScreenPos(r: RulerRenderState): Vec2 {
    if (this.projector3D && this.world3d) {
      return this.world3d.project(r.position3D.x, r.position3D.y, r.position3D.z + r.spec.thickness * 0.5);
    }
    const scr = this.worldToScreen(r.position3D.x, r.position3D.y);
    return { x: scr.x, y: scr.y + this.floatBob(r) };
  }

  /** 無重力中の浮遊ボブ（物理は静止可能に保ち、揺らぎは描画のみで表現） */
  private floatBob(r: RulerRenderState): number {
    if (!this.zeroGFloating || r.fallAnimProgress > 0) return 0;
    let h = 0;
    for (let i = 0; i < r.id.length; i++) h = (h * 31 + r.id.charCodeAt(i)) % 997;
    return Math.sin(this.animClock * 1.7 + h) * 3.2 - 2;
  }

  private resolveDisplayedRulers(state: GameBattleUiState): ReadonlyArray<RulerRenderState> {
    if (state.activeModal !== 'RESEARCH' || state.research.frames.length === 0) {
      return state.rulers;
    }
    const idx = Math.max(0, Math.min(state.research.frames.length - 1, Math.floor(state.research.frameCursor)));
    const snap = state.research.frames[idx];
    return state.rulers
      .map((base) => {
        const rs = snap.rulers.find((x) => x.id === base.id);
        if (!rs) return base;
        return {
          ...base,
          position3D: rs.pos,
          rotation3D: { yaw: rs.yaw, pitch: rs.pitch, roll: rs.roll, isFlipped: rs.isFlipped },
          bendState: { ...base.bendState, bendRatio: rs.bendRatio },
          speed: Math.hypot(rs.vel.x, rs.vel.y),
          fallAnimProgress: rs.pos.z < -0.5 ? Math.min(1, Math.abs(rs.pos.z) * 0.2) : 0
        };
      })
      .sort((a, b) => a.position3D.z - b.position3D.z);
  }

  // =========================================================================
  // 机・彫刻刀のリアル彫り跡・きな粉/チョーク粉・環境レイヤー描画
  // =========================================================================

  private bakeDeskSurface(stage: StageConfig, grid: SpatialPacketGrid): void {
    const wPx = Math.max(64, Math.round(stage.deskWidth * this.pxPerCm));
    const hPx = Math.max(64, Math.round(stage.deskHeight * this.pxPerCm));
    // 【高精細化】Retina / 高DPI 画面ではデバイス解像度で焼き込み、拡大ボケを防ぐ
    const bakeScale = Math.max(1, Math.min(2.5, this.dpr * this.uiScale));
    const off = document.createElement('canvas');
    off.width = Math.round(wPx * bakeScale);
    off.height = Math.round(hPx * bakeScale);
    const octx = off.getContext('2d')!;
    octx.scale(bakeScale, bakeScale);
    const seed = Math.round(stage.deskWidth * 131 + stage.deskHeight * 17 + stage.title.length * 7);

    const grad = octx.createLinearGradient(0, 0, wPx, hPx);
    if (stage.theme === 'steel') {
      grad.addColorStop(0, '#cfd6df');
      grad.addColorStop(0.5, '#e6ecf3');
      grad.addColorStop(1, '#b4becb');
    } else if (stage.theme === 'lab') {
      grad.addColorStop(0, '#2c3a42');
      grad.addColorStop(0.5, '#243138');
      grad.addColorStop(1, '#1a242a');
    } else if (stage.theme === 'window') {
      grad.addColorStop(0, '#c89b68');
      grad.addColorStop(0.5, '#b88954');
      grad.addColorStop(1, '#9d6f3c');
    } else if (stage.theme === 'sunbeam') {
      grad.addColorStop(0, '#ca864c');
      grad.addColorStop(1, '#98592a');
    } else {
      grad.addColorStop(0, '#cfa069');
      grad.addColorStop(0.5, '#c29158');
      grad.addColorStop(1, '#ab7b45');
    }
    octx.fillStyle = grad;
    octx.fillRect(0, 0, wPx, hPx);

    if (stage.theme === 'steel') {
      octx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      octx.lineWidth = 1;
      for (let y = 2; y < hPx; y += 3) {
        octx.beginPath();
        octx.moveTo(0, y);
        octx.lineTo(wPx, y);
        octx.stroke();
      }
    } else if (stage.theme === 'lab') {
      octx.strokeStyle = 'rgba(130, 210, 230, 0.08)';
      octx.lineWidth = 1;
      const step = Math.max(12, Math.round(4 * this.pxPerCm));
      for (let x = 0; x < wPx; x += step) {
        octx.beginPath();
        octx.moveTo(x, 0);
        octx.lineTo(x, hPx);
        octx.stroke();
      }
      for (let y = 0; y < hPx; y += step) {
        octx.beginPath();
        octx.moveTo(0, y);
        octx.lineTo(wPx, y);
        octx.stroke();
      }
    } else {
      // 木目天板（板目・節・導管・継ぎ目・ツヤ）
      const tones = stage.theme === 'window' ? WOOD_TONES.honey : stage.theme === 'sunbeam' ? WOOD_TONES.sunbeam : WOOD_TONES.classic;
      bakeWoodSurface(octx, wPx, hPx, this.pxPerCm, seed, tones);
    }
    if (stage.theme === 'steel') {
      bakeMetalHairline(octx, wPx, hPx, seed);
    } else if (stage.theme === 'lab') {
      sprinkleGrain(octx, wPx, hPx, seed, 0.002, 'rgba(180, 230, 240, 0.12)', 'rgba(0, 0, 0, 0.25)', 1.2);
    }

    // 薬品粘着・ワックスツヤ・きな粉(1)/チョーク粉(2)だまりの焼き込み
    const cellW = wPx / grid.cols;
    const cellH = hPx / grid.rows;
    for (let r = 0; r < grid.rows; r += 2) {
      for (let c = 0; c < grid.cols; c += 2) {
        const idx = r * grid.cols + c;
        const px = c * cellW;
        const py = (grid.rows - 1 - r) * cellH;
        if (grid.chemMask[idx] === 1) {
          octx.fillStyle = 'rgba(185, 248, 135, 0.24)';
          octx.fillRect(px, py, cellW * 2.1, cellH * 2.1);
        } else if (grid.gloss[idx] > 0.78) {
          octx.fillStyle = `rgba(255, 255, 255, ${(grid.gloss[idx] - 0.74) * 0.22})`;
          octx.fillRect(px, py, cellW * 2.1, cellH * 2.1);
        }

        const powKind = grid.powderMask[idx];
        if (powKind > 0) {
          const isChalk = powKind === 2;
          // 粉だまり：低いアルファの大きな円を重ねて、縁がふわっと消える粉の山にする
          const jx = Math.sin(r * 12.9898 + c * 78.233) * cellW * 0.6;
          const jy = Math.cos(r * 39.346 + c * 11.135) * cellH * 0.6;
          octx.fillStyle = isChalk ? 'rgba(252, 240, 244, 0.13)' : 'rgba(226, 186, 92, 0.15)';
          octx.beginPath();
          octx.arc(px + cellW + jx, py + cellH + jy, cellW * 2.7, 0, Math.PI * 2);
          octx.fill();
          octx.beginPath();
          octx.arc(px + cellW - jy * 0.5, py + cellH + jx * 0.5, cellW * 1.5, 0, Math.PI * 2);
          octx.fill();

          if ((r * 13 + c * 29) % 7 === 0) {
            octx.fillStyle = isChalk ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 230, 150, 0.72)';
            octx.fillRect(px + (c % 3), py + (r % 3), 2.2, 2.2);
          }
        }
      }
    }

    // 【V2.5 刷新】彫刻刀（三角刀・丸刀）のリアルな木彫りV字溝・露出木肌エッジ・削り節・落書き刻印
    stage.scratches.forEach((sc, sIdx) => {
      const sx = (sc.start.x + stage.deskWidth * 0.5) * this.pxPerCm;
      const sy = (stage.deskHeight * 0.5 - sc.start.y) * this.pxPerCm;
      const ex = (sc.end.x + stage.deskWidth * 0.5) * this.pxPerCm;
      const ey = (stage.deskHeight * 0.5 - sc.end.y) * this.pxPerCm;

      const dx = ex - sx;
      const dy = ey - sy;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const grooveW = Math.max(2.6, sc.width * this.pxPerCm * 0.62);
      const isMetal = stage.theme === 'steel' || stage.theme === 'lab';

      octx.save();
      octx.lineCap = 'butt';

      // 1) 彫り起こされた下側エッジの明るい生木（または金属バリ）ハイライト
      octx.strokeStyle = isMetal ? 'rgba(235, 246, 255, 0.68)' : 'rgba(246, 214, 162, 0.78)';
      octx.lineWidth = grooveW * 0.85;
      octx.beginPath();
      const midX = (sx + ex) * 0.5 + nx * 1.8;
      const midY = (sy + ey) * 0.5 + ny * 1.8;
      octx.moveTo(sx + nx * 1.1, sy + ny * 1.1);
      octx.quadraticCurveTo(midX, midY, ex + nx * 1.1, ey + ny * 1.1);
      octx.stroke();

      // 2) 三角刀・丸刀のテーパーV字深溝（両端が細く中央が深い手彫りストローク）
      const segs = 12;
      for (let i = 0; i < segs; i++) {
        const t0 = i / segs;
        const t1 = (i + 1) / segs;
        const taper = Math.sin(((t0 + t1) * 0.5) * Math.PI);
        const p0x = sx + dx * t0 + Math.sin(t0 * 19 + sIdx) * 0.6;
        const p0y = sy + dy * t0 + Math.cos(t0 * 17 + sIdx) * 0.6;
        const p1x = sx + dx * t1 + Math.sin(t1 * 19 + sIdx) * 0.6;
        const p1y = sy + dy * t1 + Math.cos(t1 * 17 + sIdx) * 0.6;

        octx.strokeStyle = isMetal ? 'rgba(34, 42, 54, 0.88)' : 'rgba(58, 30, 10, 0.88)';
        octx.lineWidth = Math.max(1.2, grooveW * (0.35 + 0.72 * taper));
        octx.beginPath();
        octx.moveTo(p0x, p0y);
        octx.lineTo(p1x, p1y);
        octx.stroke();
      }

      // 3) 彫り終端の木屑ささくれチップ
      if (!isMetal) {
        octx.fillStyle = 'rgba(248, 224, 178, 0.85)';
        for (let k = 0; k < 3; k++) {
          const ang = sIdx * 1.7 + k * 2.1;
          octx.fillRect(ex + Math.cos(ang) * 3.5, ey + Math.sin(ang) * 3.5, 2.0, 1.5);
        }
      }

      // 4) 卒業生の黒歴史イニシャル・相合傘のミニ彫刻ディテール
      if (sc.carvingStyle === 'initials' && !isMetal) {
        const ux = sx + dx * 0.5 + nx * (grooveW + 9);
        const uy = sy + dy * 0.5 + ny * (grooveW + 9);
        octx.strokeStyle = 'rgba(72, 38, 14, 0.65)';
        octx.lineWidth = 1.3;
        octx.beginPath();
        octx.moveTo(ux - 7, uy + 2);
        octx.lineTo(ux, uy - 6);
        octx.lineTo(ux + 7, uy + 2);
        octx.closePath();
        octx.moveTo(ux, uy - 6);
        octx.lineTo(ux, uy + 9);
        octx.stroke();
      }

      octx.restore();
    });

    this.deskSurfaceCanvas = off;
  }

  /**
   * シリーズ統一「深緑の黒板スレート (#1B2A24)」バックドロップ（黒板消し跡＆微細方眼チョークライン）
   */
  private drawRoomFloorBackground(ctx: CanvasRenderingContext2D, _stage: StageConfig): void {
    this.ensureBackdrop();
    if (this.backdropCanvas) ctx.drawImage(this.backdropCanvas, 0, 0, this.viewportW, this.viewportH);
  }

  private readonly cardboard = new CardboardCompositor();

  /** 矩形を [0,0,w,h] に収めて整数化する（空なら null） */
  private static clipRect(
    r: { x: number; y: number; w: number; h: number } | null,
    w: number,
    h: number
  ): { x: number; y: number; w: number; h: number } | null {
    if (!r) return { x: 0, y: 0, w, h };
    const x0 = Math.max(0, Math.floor(r.x));
    const y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(w, Math.ceil(r.x + r.w));
    const y1 = Math.min(h, Math.ceil(r.y + r.h));
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  private cbLayer: HTMLCanvasElement | null = null;
  /** 画面上の人物（手・2D の相手）を焼く解像度倍率。端末の画素密度に合わせ、上限 2 */
  private get cardboardScale(): number {
    return Math.max(1, Math.min(this.maxCardboardDpr, this.dpr * this.uiScale));
  }
  /** スマホでは 1 に下げる（main.ts から設定） */
  public maxCardboardDpr = 2;
  private cbOut: HTMLCanvasElement | null = null;

  /**
   * draw で描いた人物（腕・手・上半身）を「段ボールの切り抜き」にしてから ctx に重ねる。
   * rect は ctx の現在の座標系での描画範囲、scale はその範囲を焼く解像度倍率。
   */
  private withCardboard(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    scale: number,
    style: CardboardStyle,
    draw: (layer: CanvasRenderingContext2D) => void
  ): void {
    const w = Math.max(1, Math.round(rect.w * scale));
    const h = Math.max(1, Math.round(rect.h * scale));
    const layer = (this.cbLayer = ensureAtLeast(this.cbLayer, w, h));
    const out = (this.cbOut = ensureAtLeast(this.cbOut, w, h));
    const lctx = layer.getContext('2d');
    const octx = out.getContext('2d');
    // テスト用のモック canvas など、合成に必要な API が無い環境ではそのまま描く
    if (!lctx || !octx || typeof lctx.setTransform !== 'function' || typeof octx.drawImage !== 'function') {
      draw(ctx);
      return;
    }
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, w + 2, h + 2);
    lctx.save();
    lctx.beginPath();
    lctx.rect(0, 0, w, h);
    lctx.clip();
    lctx.setTransform(scale, 0, 0, scale, -rect.x * scale, -rect.y * scale);
    draw(lctx);
    lctx.restore();
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, w + 2, h + 2);
    this.cardboard.compose(
      octx,
      layer,
      { margin: style.margin * scale, rim: style.rim * scale, thickness: style.thickness * scale },
      [],
      w,
      h
    );
    ctx.drawImage(out, 0, 0, w, h, rect.x, rect.y, rect.w, rect.h);
  }

  private ensureBackdrop(): void {
    // 黒板スレートは解像度ごとに1回だけ焼き込み、毎フレームは drawImage のみ
    const bakeScale = Math.min(2, this.dpr * this.uiScale);
    const illust = bakeScale > 0 && svgGeneration() > 0 ? 'i' : 'c';
    const key = `${Math.round(this.viewportW)}x${Math.round(this.viewportH)}@${bakeScale.toFixed(2)}${illust}${svgGeneration()}`;
    if (!this.backdropCanvas || this.backdropKey !== key) {
      // 教室イラスト（SVG）が焼けていればそれを、まだならチョーク黒板を使う
      this.backdropCanvas = bakeClassroomBackdrop(this.viewportW, this.viewportH, bakeScale) ?? bakeChalkboardBackdrop(this.viewportW, this.viewportH, bakeScale, 7, {
        center: '#22352D',
        base: SERIES_COLORS.bgPrimary,
        edge: '#111B17'
      });
      this.backdropKey = key;
    }
  }

  private drawDeskBody(ctx: CanvasRenderingContext2D, stage: StageConfig): void {
    const wPx = stage.deskWidth * this.pxPerCm;
    const hPx = stage.deskHeight * this.pxPerCm;

    ctx.save();
    ctx.translate(this.centerX, this.centerY);
    ctx.rotate(-this.boardRotRad);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = stage.theme === 'steel' ? '#6c7684' : '#5e3c1e';
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx + 8, 10);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // 天板の木口（手前側の厚み）
    const isMetalDesk = stage.theme === 'steel' || stage.theme === 'lab';
    const edgeG = ctx.createLinearGradient(0, hPx * 0.5 - 4, 0, hPx * 0.5 + 9);
    edgeG.addColorStop(0, isMetalDesk ? '#8d97a6' : '#8a5a2e');
    edgeG.addColorStop(1, isMetalDesk ? '#4a525e' : '#4a2c12');
    ctx.fillStyle = edgeG;
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5 + 4, wPx, hPx + 5, 10);
    ctx.fill();

    ctx.save();
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 10);
    ctx.clip();
    if (this.deskSurfaceCanvas) {
      ctx.drawImage(this.deskSurfaceCanvas, -wPx * 0.5, -hPx * 0.5, wPx, hPx);
    }
    // 縁の陰り（アンビエントオクルージョン）と教室の窓からの斜光
    ctx.strokeStyle = 'rgba(30, 14, 2, 0.16)';
    ctx.lineWidth = 22;
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 10);
    ctx.stroke();
    const lightG = ctx.createLinearGradient(-wPx * 0.5, -hPx * 0.5, wPx * 0.2, hPx * 0.5);
    lightG.addColorStop(0, 'rgba(255, 250, 235, 0.10)');
    lightG.addColorStop(0.5, 'rgba(255, 250, 235, 0)');
    lightG.addColorStop(1, 'rgba(0, 0, 0, 0.06)');
    ctx.fillStyle = lightG;
    ctx.fillRect(-wPx * 0.5, -hPx * 0.5, wPx, hPx);
    ctx.restore();

    // 面取りのハイライト（上辺は明るく、下辺は暗く）
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
    ctx.lineWidth = 1.6;
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 10);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 244, 220, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-wPx * 0.5 + 12, -hPx * 0.5 + 2);
    ctx.lineTo(wPx * 0.5 - 12, -hPx * 0.5 + 2);
    ctx.stroke();
    ctx.restore();
  }

  private clipToDeskBounds(ctx: CanvasRenderingContext2D, stage: StageConfig): void {
    const wPx = stage.deskWidth * this.pxPerCm;
    const hPx = stage.deskHeight * this.pxPerCm;
    ctx.translate(this.centerX, this.centerY);
    ctx.rotate(-this.boardRotRad);
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 10);
    ctx.rotate(this.boardRotRad);
    ctx.translate(-this.centerX, -this.centerY);
    ctx.clip();
  }

  private drawSpecialPadsAndZones(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    if (state.turnPhase === 'SETUP_DRAFT' && state.draftState.active) {
      const drawer = state.draftState.currentDrawer;
      const hw = state.stageConfig.deskWidth * 0.5 - 4.5;
      const hh = state.stageConfig.deskHeight * 0.5 - 5.5;
      const yMin = drawer === 'P1' ? -hh : 3.2;
      const yMax = drawer === 'P1' ? -3.2 : hh;
      const pA = this.worldToScreen(-hw, yMax);
      const pB = this.worldToScreen(hw, yMin);
      const left = Math.min(pA.x, pB.x);
      const top = Math.min(pA.y, pB.y);
      const w = Math.abs(pB.x - pA.x);
      const h = Math.abs(pB.y - pA.y);

      ctx.save();
      ctx.fillStyle = drawer === 'P1' ? 'rgba(72, 192, 255, 0.16)' : 'rgba(255, 148, 72, 0.16)';
      ctx.strokeStyle = drawer === 'P1' ? 'rgba(92, 212, 255, 0.72)' : 'rgba(255, 168, 96, 0.72)';
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 2;
      this.roundRectPath(ctx, left, top, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const obs of state.obstacles) {
      if (obs.kind !== 'boost_sheet') continue;
      const scr = this.worldToScreen(obs.position3D.x, obs.position3D.y);
      const wPx = (obs.spec.sizeX ?? 11) * this.pxPerCm;
      const hPx = (obs.spec.sizeY ?? 7) * this.pxPerCm;
      ctx.save();
      ctx.translate(scr.x, scr.y);
      ctx.rotate(-obs.yaw - this.boardRotRad);
      ctx.fillStyle = 'rgba(72, 238, 255, 0.34)';
      ctx.strokeStyle = 'rgba(190, 252, 255, 0.88)';
      ctx.lineWidth = 1.6;
      this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * 【V2.5 刷新】リアルな屈折水滴クラスター＆水膜にじみ結露描画
   */
  private drawDynamicCondensationLayer(ctx: CanvasRenderingContext2D, grid: SpatialPacketGrid): void {
    const cellPx = grid.cellSize * this.pxPerCm;
    for (let r = 0; r < grid.rows; r += 2) {
      const wy = -grid.halfH + (r + 0.5) * grid.cellSize;
      for (let c = 0; c < grid.cols; c += 2) {
        const idx = r * grid.cols + c;
        const film = grid.condensation[idx];
        if (film < 0.18) continue;
        const wx = -grid.halfW + (c + 0.5) * grid.cellSize;
        const scr = this.worldToScreen(wx, wy);

        // 薄い濡れ色ベースフィルム
        ctx.fillStyle = `rgba(88, 178, 224, ${film * 0.16})`;
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, cellPx * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // 大小不揃いの有機的屈折水滴粒（外縁暗リム＋下部コースティクス集光＋左上スペキュラ）
        const hash = (r * 37 + c * 73) % 11;
        if (hash < 4 && film > 0.25) {
          const jx = ((r * 19 + c * 11) % 7 - 3) * 0.22 * cellPx;
          const jy = ((r * 23 + c * 17) % 7 - 3) * 0.22 * cellPx;
          const dx = scr.x + jx;
          const dy = scr.y + jy;
          const dropR = Math.max(1.8, (0.35 + (hash % 3) * 0.26) * film * cellPx * 0.95);

          // 屈折暗リム
          ctx.fillStyle = `rgba(18, 62, 96, ${0.26 + film * 0.25})`;
          ctx.beginPath();
          ctx.arc(dx + 0.6, dy + 0.9, dropR * 1.06, 0, Math.PI * 2);
          ctx.fill();

          // 水滴本体＋右下集光コースティクス
          ctx.fillStyle = `rgba(175, 238, 255, ${0.38 + film * 0.36})`;
          ctx.beginPath();
          ctx.arc(dx, dy, dropR, 0, Math.PI * 2);
          ctx.fill();

          // 左上の鋭い白反射ハイライト
          if (dropR >= 2.2) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
            ctx.beginPath();
            ctx.arc(dx - dropR * 0.34, dy - dropR * 0.34, Math.max(0.9, dropR * 0.28), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }

  /**
   * 【V2.5 刷新】教室窓サッシ枠の斜光ゴボ（台形投影）＋ 光の中を舞う埃粒子（ダストモート）
   */
  private drawSunbeamThermalLayer(ctx: CanvasRenderingContext2D, stage: StageConfig): void {
    stage.sunbeams.forEach((sun, sIdx) => {
      const scr = this.worldToScreen(sun.center.x, sun.center.y);
      const rx = sun.radiusX * this.pxPerCm;
      const ry = sun.radiusY * this.pxPerCm;

      ctx.save();
      ctx.translate(scr.x, scr.y);
      ctx.rotate(-sun.angleRad - this.boardRotRad);

      // 窓ガラス4分割（2x2ペイン）の斜め平行四辺形ゴボ投影
      const skew = rx * 0.28;
      const sashGap = Math.max(4, rx * 0.09);
      const paneW = rx - sashGap * 0.5;
      const paneH = ry - sashGap * 0.5;

      const beamGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
      beamGrad.addColorStop(0, `rgba(255, 246, 196, ${0.28 * sun.intensity})`);
      beamGrad.addColorStop(0.6, `rgba(255, 232, 152, ${0.21 * sun.intensity})`);
      beamGrad.addColorStop(1, `rgba(255, 210, 110, ${0.06 * sun.intensity})`);
      ctx.fillStyle = beamGrad;

      for (const pxSign of [-1, 1]) {
        for (const pySign of [-1, 1]) {
          const x0 = pxSign < 0 ? -rx : sashGap * 0.5;
          const y0 = pySign < 0 ? -ry : sashGap * 0.5;
          const skTop = (y0 / ry) * skew;
          const skBot = ((y0 + paneH) / ry) * skew;

          ctx.beginPath();
          ctx.moveTo(x0 + skTop, y0);
          ctx.lineTo(x0 + paneW + skTop, y0);
          ctx.lineTo(x0 + paneW + skBot, y0 + paneH);
          ctx.lineTo(x0 + skBot, y0 + paneH);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 外周の柔らかい空気散乱グロウ
      const glow = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, Math.max(rx, ry) * 1.18);
      glow.addColorStop(0, `rgba(255, 248, 200, ${0.14 * sun.intensity})`);
      glow.addColorStop(1, 'rgba(255, 220, 120, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 1.2, ry * 1.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // 日差しの中だけをキラキラ漂うホコリ粒子
      for (let m = 0; m < 9; m++) {
        const phase = this.animClock * 0.55 + m * 1.37 + sIdx * 2.1;
        const mx = Math.sin(phase * 0.9 + m) * rx * 0.72;
        const my = (((phase * 0.35) % 1) - 0.5) * -ry * 1.5;
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(phase * 2.4));
        ctx.fillStyle = `rgba(255, 253, 228, ${twinkle * 0.75 * sun.intensity})`;
        ctx.beginPath();
        ctx.arc(mx, my, 1.3 + (m % 2) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    });
  }

  private drawWindStreamLayer(
    ctx: CanvasRenderingContext2D,
    stage: StageConfig,
    grid: SpatialPacketGrid,
    dt: number
  ): void {
    if (Math.hypot(stage.baseWind.x, stage.baseWind.y) < 0.08) return;
    ctx.lineCap = 'round';
    for (const wp of this.windParticles) {
      wp.life += dt;
      if (wp.life >= wp.maxLife || Math.abs(wp.x) > stage.deskWidth * 0.52 || Math.abs(wp.y) > stage.deskHeight * 0.52) {
        wp.x = (Math.random() - 0.5) * stage.deskWidth;
        wp.y = (Math.random() - 0.5) * stage.deskHeight;
        wp.life = 0;
      }
      const sample = grid.sampleAt(wp.x, wp.y);
      const wMag = Math.hypot(sample.windX, sample.windY);
      wp.x += sample.windX * 16.0 * dt;
      wp.y += sample.windY * 16.0 * dt;
      if (wMag < 0.12) continue;

      const alpha = Math.sin((wp.life / wp.maxLife) * Math.PI) * Math.min(0.42, wMag * 0.26);
      const p1 = this.worldToScreen(wp.x, wp.y);
      const p2 = this.worldToScreen(wp.x - sample.windX * 1.9, wp.y - sample.windY * 1.9);
      ctx.strokeStyle = `rgba(235, 248, 255, ${alpha})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }

  private drawSortedEntitiesOnDesk(
    ctx: CanvasRenderingContext2D,
    rulers: ReadonlyArray<RulerRenderState>,
    obstacles: ReadonlyArray<ObstacleRenderState>
  ): void {
    type Item =
      | { kind: 'ruler'; z: number; data: RulerRenderState }
      | { kind: 'obstacle'; z: number; data: ObstacleRenderState };
    const items: Item[] = [];
    for (const r of rulers) {
      if (r.position3D.z >= -0.25) items.push({ kind: 'ruler', z: r.position3D.z, data: r });
    }
    for (const o of obstacles) {
      if (o.kind !== 'boost_sheet') items.push({ kind: 'obstacle', z: o.position3D.z, data: o });
    }
    items.sort((a, b) => a.z - b.z);

    for (const it of items) {
      if (it.kind === 'ruler') this.drawRuler25D(ctx, it.data);
      else this.drawObstacle25D(ctx, it.data);
    }
  }

  // =========================================================================
  // 定規（コーム櫛歯・割れ下敷き・しおり・両面斜めエッジ対応）2.5D 描画
  // =========================================================================

  private drawRuler25D(ctx: CanvasRenderingContext2D, ruler: RulerRenderState): void {
    const { spec, position3D, rotation3D, bendState, fallAnimProgress, packetContactSummary } = ruler;
    const scr = this.worldToScreen(position3D.x, position3D.y);
    const heightAboveDesk = Math.max(0, position3D.z - spec.thickness * 0.5);
    const perspScale =
      fallAnimProgress > 0 ? Math.max(0.28, 1 - fallAnimProgress * 0.62) : 1 + Math.min(0.28, heightAboveDesk * 0.045);
    const shadowDist = 3 + heightAboveDesk * 5.2;

    ctx.save();
    ctx.translate(scr.x, scr.y + this.floatBob(ruler));
    ctx.rotate(-rotation3D.yaw - this.boardRotRad + fallAnimProgress * 0.85);
    ctx.scale(
      perspScale * Math.max(0.55, Math.cos(rotation3D.pitch * 0.8)),
      perspScale * Math.max(0.55, Math.cos(rotation3D.roll * 0.8))
    );

    // 【V3.0】王冠つき巨大MONO消しゴム（VIP）
    if (spec.isKingEraser) {
      drawKingEraserBody(ctx, ruler, this.pxPerCm, this.animClock, this.paintingTexture ? 0 : shadowDist);
      ctx.restore();
      return;
    }

    // プラスチックコーム（櫛歯の隙間が透ける専用ベクター描画）
    if (spec.shapeKind === 'comb') {
      this.drawCombRulerShape(ctx, ruler, shadowDist, fallAnimProgress);
      ctx.restore();
      return;
    }

    if (fallAnimProgress < 0.85 && !this.paintingTexture) {
      ctx.save();
      ctx.translate(shadowDist * 0.65, shadowDist);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
      this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
      ctx.fill();
      ctx.restore();
    }

    // 【質感】画面下方向に見える定規の側面（厚み）
    if (fallAnimProgress < 0.6 && !this.paintingTexture) {
      const rot = -rotation3D.yaw - this.boardRotRad + fallAnimProgress * 0.85;
      const sx = perspScale * Math.max(0.55, Math.cos(rotation3D.pitch * 0.8));
      const sy = perspScale * Math.max(0.55, Math.cos(rotation3D.roll * 0.8));
      const t = Math.min(6, Math.max(1.6, spec.thickness * this.pxPerCm * 0.9));
      ctx.save();
      ctx.translate((t * Math.sin(rot)) / sx, (t * Math.cos(rot)) / sy);
      this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
      ctx.fillStyle = spec.palette.strokeColor;
      ctx.fill();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fill();
      ctx.restore();
    }

    if (spec.palette.pattern === 'holo') {
      const halfW = spec.length * 0.5 * this.pxPerCm;
      const hGrad = ctx.createLinearGradient(-halfW, -16, halfW, 16);
      const shift = (this.animClock * 55) % 360;
      hGrad.addColorStop(0, `hsla(${shift}, 88%, 62%, 0.72)`);
      hGrad.addColorStop(0.5, `hsla(${(shift + 90) % 360}, 92%, 66%, 0.72)`);
      hGrad.addColorStop(1, `hsla(${(shift + 180) % 360}, 88%, 62%, 0.72)`);
      ctx.fillStyle = hGrad;
    } else {
      ctx.fillStyle = rotation3D.isFlipped ? spec.palette.fillFlippedRgba : spec.palette.fillRgba;
    }
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.fill();

    ctx.save();
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.clip();

    const halfW = spec.length * 0.5 * this.pxPerCm;
    const halfH = spec.width * 0.5 * this.pxPerCm;
    const pat = spec.palette.pattern;

    // 両面斜めエッジ（Dual Bevel）の鏡面テーパー帯ハイライト
    if (spec.isDualBevel) {
      const bevH = Math.max(3, this.pxPerCm * 0.42);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.fillRect(-halfW, -halfH, halfW * 2, bevH);
      ctx.fillRect(-halfW, halfH - bevH, halfW * 2, bevH);
    }

    // 広辞苑のしおり紐リボン描画
    if (spec.id === 'kojien_bookmark') {
      ctx.fillStyle = '#be123c';
      ctx.fillRect(-halfW, -halfH * 0.25, halfW * 0.35, halfH * 0.5);
    }

    if (pat === 'wood') {
      ctx.strokeStyle = 'rgba(120, 74, 28, 0.28)';
      ctx.lineWidth = 1.2;
      for (let y = -16; y <= 16; y += 4) {
        ctx.beginPath();
        ctx.moveTo(-halfW, y);
        ctx.lineTo(halfW, y);
        ctx.stroke();
      }
    } else if (pat === 'grid') {
      ctx.strokeStyle = 'rgba(210, 255, 250, 0.28)';
      ctx.lineWidth = 0.8;
      const gStep = Math.max(4, this.pxPerCm * 0.5);
      for (let x = -halfW; x <= halfW; x += gStep) {
        ctx.beginPath();
        ctx.moveTo(x, -40);
        ctx.lineTo(x, 40);
        ctx.stroke();
      }
      for (let y = -40; y <= 40; y += gStep) {
        ctx.beginPath();
        ctx.moveTo(-halfW, y);
        ctx.lineTo(halfW, y);
        ctx.stroke();
      }
    } else if (pat === 'stickers') {
      const colors = ['#fde047', '#38bdf8', '#4ade80', '#fb923c', '#ffffff'];
      for (let i = 0; i < 6; i++) {
        const sx = -halfW * 0.7 + (i / 5) * halfW * 1.4;
        const sy = (i % 2 === 0 ? -1 : 1) * 4;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (pat === 'gold') {
      const shimmerX = (((this.animClock * 0.7) % 1) * 2.4 - 1.2) * halfW;
      ctx.fillStyle = 'rgba(255, 255, 240, 0.42)';
      ctx.beginPath();
      ctx.moveTo(shimmerX - 18, -30);
      ctx.lineTo(shimmerX + 4, -30);
      ctx.lineTo(shimmerX - 12, 30);
      ctx.lineTo(shimmerX - 34, 30);
      ctx.closePath();
      ctx.fill();
    }

    if (spec.palette.hasRubberStrip) {
      ctx.fillStyle = 'rgba(30, 36, 46, 0.80)';
      ctx.fillRect(-halfW * 0.88, -this.pxPerCm * 0.35, halfW * 1.76, this.pxPerCm * 0.7);
    }

    if (spec.shapeKind !== 'shard' && spec.id !== 'kojien_bookmark') {
      this.drawRulerScaleTicks(ctx, ruler);
    }

    // 【質感】ツヤ：斜めの鏡面ハイライト帯（駒の向きで位置がずれてキラッと光る）
    if (!this.paintingTexture) {
      const glint = Math.sin(rotation3D.yaw * 1.7 + this.boardRotRad) * 0.22;
      const boost = Math.min(0.18, ruler.speed * 0.01);
      const gg = ctx.createLinearGradient(-halfW, -halfH * 3, halfW, halfH * 3);
      const c = 0.5 + glint;
      gg.addColorStop(0, 'rgba(255,255,255,0)');
      gg.addColorStop(Math.max(0, c - 0.09), 'rgba(255,255,255,0)');
      gg.addColorStop(c, `rgba(255,255,255,${0.26 + boost})`);
      gg.addColorStop(Math.min(1, c + 0.03), `rgba(255,255,255,${0.12 + boost})`);
      gg.addColorStop(Math.min(1, c + 0.1), 'rgba(255,255,255,0)');
      gg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gg;
      ctx.fillRect(-halfW - 4, -halfH - 4, halfW * 2 + 8, halfH * 2 + 8);
      // 上辺の細いエッジハイライト／下辺の陰り
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(-halfW, -halfH, halfW * 2, Math.max(1, halfH * 0.12));
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      ctx.fillRect(-halfW, halfH - Math.max(1, halfH * 0.14), halfW * 2, Math.max(1, halfH * 0.14));
    }
    ctx.restore();

    ctx.strokeStyle = spec.palette.strokeColor;
    ctx.lineWidth = pat === 'neon' ? 2.6 : 1.9;
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.stroke();

    // 静電気帯電ジリジリアーク可視化
    if (packetContactSummary.staticRatio > 0.35) {
      ctx.strokeStyle = `rgba(165, 243, 252, ${Math.min(0.95, packetContactSummary.staticRatio)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const zOff = Math.sin(this.animClock * 42) * 5;
      ctx.moveTo(-halfW * 0.5, -halfH - 2);
      ctx.lineTo(-halfW * 0.15, -halfH - 6 + zOff);
      ctx.lineTo(halfW * 0.2, -halfH - 1 - zOff);
      ctx.lineTo(halfW * 0.55, -halfH - 5);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * プラスチックコーム（櫛歯18本のスリット空きベクター形状）
   */
  private drawCombRulerShape(
    ctx: CanvasRenderingContext2D,
    ruler: RulerRenderState,
    shadowDist: number,
    fallAnimProgress: number
  ): void {
    const { spec } = ruler;
    const halfW = spec.length * 0.5 * this.pxPerCm;
    const halfH = spec.width * 0.5 * this.pxPerCm;
    const spineH = halfH * 0.65;
    const teethCount = 22;
    const toothStep = (halfW * 1.88) / teethCount;
    const toothW = Math.max(1.6, toothStep * 0.52);

    const drawCombGeometry = (): void => {
      // 背骨バー＋持ち手グリップ
      this.roundRectPath(ctx, -halfW, -halfH, halfW * 2, spineH, 3);
      ctx.fill();
      // 櫛の歯
      for (let i = 0; i < teethCount; i++) {
        const tx = -halfW * 0.94 + i * toothStep;
        ctx.fillRect(tx, -halfH + spineH - 1, toothW, halfH * 2 - spineH + 1);
      }
    };

    if (fallAnimProgress < 0.85 && !this.paintingTexture) {
      ctx.save();
      ctx.translate(shadowDist * 0.6, shadowDist);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      drawCombGeometry();
      ctx.restore();
    }

    ctx.fillStyle = spec.palette.fillRgba;
    drawCombGeometry();
    ctx.strokeStyle = spec.palette.strokeColor;
    ctx.lineWidth = 1.3;
    this.roundRectPath(ctx, -halfW, -halfH, halfW * 2, spineH, 3);
    ctx.stroke();
  }

  private traceBentPolygonPath(
    ctx: CanvasRenderingContext2D,
    poly: ReadonlyArray<Vec2>,
    bendDirLocal: Vec2,
    bendRatio: number,
    maxBendVisual: number
  ): void {
    const bendAmpPx = bendRatio * maxBendVisual * 26.0 * (this.pxPerCm / 10);
    const bx = -bendDirLocal.x * bendAmpPx;
    const by = bendDirLocal.y * bendAmpPx;

    ctx.beginPath();
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const ax = a.x * this.pxPerCm;
      const ay = -a.y * this.pxPerCm;
      const nx = b.x * this.pxPerCm;
      const ny = -b.y * this.pxPerCm;
      if (i === 0) ctx.moveTo(ax, ay);
      const segLen = Math.hypot(nx - ax, ny - ay);
      if (Math.abs(bendAmpPx) > 0.4 && segLen > this.pxPerCm * 4.0) {
        ctx.quadraticCurveTo((ax + nx) * 0.5 + bx, (ay + ny) * 0.5 + by, nx, ny);
      } else {
        ctx.lineTo(nx, ny);
      }
    }
    ctx.closePath();
  }

  private drawRulerScaleTicks(ctx: CanvasRenderingContext2D, ruler: RulerRenderState): void {
    const { spec, rotation3D } = ruler;
    ctx.strokeStyle = spec.palette.markingColor;
    ctx.globalAlpha = rotation3D.isFlipped ? 0.38 : 0.88;
    ctx.lineWidth = 1.1;

    if (spec.shapeKind === 'semicircle') {
      const radPx = 6.7 * this.pxPerCm;
      const centerOffsetY = 6.9 * 0.42 * this.pxPerCm;
      for (let deg = 10; deg <= 170; deg += 10) {
        const th = (deg * Math.PI) / 180;
        const inner = deg % 30 === 0 ? radPx - this.pxPerCm * 0.75 : radPx - this.pxPerCm * 0.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(th) * radPx, centerOffsetY - Math.sin(th) * radPx);
        ctx.lineTo(Math.cos(th) * inner, centerOffsetY - Math.sin(th) * inner);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      return;
    }

    const startCm = spec.shapeKind === 'triangle' ? -4.8 : -spec.length * 0.46;
    const endCm = spec.shapeKind === 'triangle' ? 8.8 : spec.length * 0.46;
    const edgeYCm = spec.shapeKind === 'triangle' ? -3.0 : spec.width * 0.5;
    const dirSign = spec.shapeKind === 'triangle' ? -1 : 1;

    const totalSteps = Math.floor((endCm - startCm) * 5);
    for (let s = 0; s <= totalSteps; s++) {
      const xPx = (startCm + s * 0.2) * this.pxPerCm;
      const baseYPx = -edgeYCm * this.pxPerCm;
      const tickLen = s % 5 === 0 ? this.pxPerCm * 0.58 : this.pxPerCm * 0.28;
      ctx.beginPath();
      ctx.moveTo(xPx, baseYPx);
      ctx.lineTo(xPx, baseYPx + dirSign * tickLen);
      // 両面斜めエッジ定規は反対側の辺にも目盛りを刻む
      if (spec.isDualBevel) {
        const botYPx = edgeYCm * this.pxPerCm;
        ctx.moveTo(xPx, botYPx);
        ctx.lineTo(xPx, botYPx - dirSign * tickLen);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawObstacle25D(ctx: CanvasRenderingContext2D, obs: ObstacleRenderState): void {
    const scr = this.worldToScreen(obs.position3D.x, obs.position3D.y);

    if (obs.kind === 'water_bottle' || obs.kind === 'water_dropper') {
      const rPx = (obs.spec.radius ?? 2.0) * this.pxPerCm;
      ctx.save();
      ctx.translate(scr.x, scr.y);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.arc(5, 8, rPx, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = obs.kind === 'water_bottle' ? '#3b8ec2' : '#38bdf8';
      ctx.strokeStyle = '#e0f6ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 水筒キャップの光沢リング
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, rPx * 0.58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate(-obs.yaw - this.boardRotRad);

    if (obs.kind === 'rolling_pencil') {
      const lenPx = (obs.spec.sizeX ?? 11) * this.pxPerCm;
      const rPx = (obs.spec.radius ?? 0.55) * this.pxPerCm;
      ctx.fillStyle = '#eab308';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      this.roundRectPath(ctx, -lenPx * 0.5, -rPx, lenPx, rPx * 2, rPx);
      ctx.fill();
      ctx.stroke();
    } else if (obs.kind === 'triangle_clip') {
      const wPx = (obs.spec.sizeX ?? 4.8) * this.pxPerCm;
      const hPx = (obs.spec.sizeY ?? 3.2) * this.pxPerCm;
      ctx.fillStyle = 'rgba(203, 213, 225, 0.90)';
      ctx.strokeStyle = '#62f5b8';
      ctx.lineWidth = 1.8;
      this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(-4, -6);
      ctx.lineTo(5, 0);
      ctx.lineTo(-4, 6);
      ctx.stroke();
    } else {
      // 軽量化対応 MONO 消しゴム（影＋青白黒スリーブ）
      const wPx = (obs.spec.sizeX ?? 5.4) * this.pxPerCm;
      const hPx = (obs.spec.sizeY ?? 2.5) * this.pxPerCm;
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      this.roundRectPath(ctx, -wPx * 0.5 + 3, -hPx * 0.5 + 4, wPx, hPx, 4);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 4);
      ctx.fill();
      ctx.fillStyle = '#1d68c4';
      ctx.fillRect(-wPx * 0.28, -hPx * 0.5, wPx * 0.68, hPx * 0.34);
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-wPx * 0.28, hPx * 0.16, wPx * 0.68, hPx * 0.34);
    }

    ctx.restore();
  }

  private drawEffects(ctx: CanvasRenderingContext2D, state: GameBattleUiState, layer: 'under' | 'over'): void {
    for (const ef of state.effects) {
      const isUnder =
        ef.kind === 'air_trail' || ef.kind === 'snap_ring' || ef.kind === 'needle_scratch' || ef.kind === 'powder_puff';
      if ((layer === 'under') !== isUnder) continue;
      const t = ef.age / ef.maxAge;
      const scr = this.worldToScreen(ef.x, ef.y);

      if (layer === 'over' && (ef.kind === 'hit_spark' || ef.kind === 'electro_zap') && t < 0.6) {
        drawGlow(
          ctx,
          scr.x,
          scr.y,
          (ef.kind === 'hit_spark' ? 2.2 : 3) * this.pxPerCm,
          ef.kind === 'hit_spark' ? '255, 226, 150' : '120, 220, 255',
          0.07 * (1 - t / 0.6)
        );
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      if (ef.kind === 'snap_ring') {
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 2.4 * (1 - t * 0.6);
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, (1.2 + t * ef.radius * 2.2) * this.pxPerCm, 0, Math.PI * 2);
        ctx.stroke();
      } else if (ef.kind === 'electro_zap') {
        // 静電気放電のギザギザ稲妻スパーク
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(scr.x - 9, scr.y - 6);
        ctx.lineTo(scr.x - 1, scr.y + 3);
        ctx.lineTo(scr.x + 3, scr.y - 4);
        ctx.lineTo(scr.x + 11, scr.y + 6);
        ctx.stroke();
      } else if (ef.kind === 'needle_scratch') {
        // コンパス針の鋭利な引っ掻き白傷
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(scr.x - 7, scr.y - 5);
        ctx.lineTo(scr.x + 8, scr.y + 6);
        ctx.stroke();
      } else {
        ctx.fillStyle = ef.color;
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, Math.max(1.5, ef.radius * this.pxPerCm * (ef.kind === 'powder_puff' ? 1 + t * 0.8 : 1)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /**
   * 【V3.0 刷新】アンカー周囲の「同心円パワーサークル ＆ 発射臨界リミットリング ＆ 歪み波紋」
   * 飛ぶ方向を示す矢印は廃止し、プレイヤーが定規の重心とつまんだ位置から軌道を目測する体験にする
   */
  private drawTensionGuide(ctx: CanvasRenderingContext2D, cursor: PencilCursorRenderState): void {
    if (!cursor.isPressed || !cursor.activeAnchorWorld || !cursor.launchDirWorld) return;
    const anchorScr = this.worldToScreen(cursor.activeAnchorWorld.x, cursor.activeAnchorWorld.y);

    const maxCapScale = cursor.capSpec.maxChargeScale || 1.0;
    const normPower = Math.min(1, cursor.chargeRatio / maxCapScale);
    const edgeCrit = Math.min(1, cursor.edgeProximityRatio);
    const tension = Math.min(1, Math.max(normPower, edgeCrit * 0.9));
    const hue = Math.max(0, Math.round((1 - tension) * 130));
    const mainColor = `hsl(${hue}, 96%, 60%)`;

    ctx.save();

    // 1. 外周「発射臨界リミットリング」（定規エッジ越え間近になると赤金にパルス明滅）
    const limitRadiusPx = Math.max(32, 4.8 * this.pxPerCm);
    const isCritical = edgeCrit > 0.72 || normPower > 0.88;
    const pulse = isCritical ? 1 + Math.sin(this.animClock * 28) * 0.05 : 1;
    ctx.strokeStyle = isCritical ? 'rgba(255, 92, 92, 0.85)' : 'rgba(180, 224, 255, 0.36)';
    ctx.lineWidth = isCritical ? 2.4 : 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(anchorScr.x, anchorScr.y, limitRadiusPx * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. 蓄積エネルギーを表す同心円パワーサークル（チャージ率に応じて1〜4重のリングが展開）
    const currentPowerRad = Math.max(8, normPower * limitRadiusPx);
    ctx.fillStyle = `hsla(${hue}, 95%, 56%, 0.13)`;
    ctx.beginPath();
    ctx.arc(anchorScr.x, anchorScr.y, currentPowerRad, 0, Math.PI * 2);
    ctx.fill();

    const ringCount = 3;
    for (let r = 1; r <= ringCount; r++) {
      const frac = r / ringCount;
      const rr = currentPowerRad * frac;
      ctx.strokeStyle = `hsla(${hue}, 96%, 64%, ${0.32 + frac * 0.55})`;
      ctx.lineWidth = r === ringCount ? 2.6 : 1.3;
      ctx.beginPath();
      ctx.arc(anchorScr.x, anchorScr.y, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. 【V3.0】方向矢印・引きゴム線は廃止。つまんだ点から広がる波紋（蓄積歪みエネルギー）だけで強さを伝える
    const rippleCount = 1 + Math.round(normPower * 3);
    const ripplePeriod = 0.9 - normPower * 0.45; // 強いほど速く脈動
    for (let k = 0; k < rippleCount; k++) {
      const phase = ((this.animClock / ripplePeriod + k / rippleCount) % 1 + 1) % 1;
      const rr = currentPowerRad * (0.35 + phase * 0.9);
      ctx.strokeStyle = `hsla(${hue}, 96%, 66%, ${(1 - phase) * (0.35 + normPower * 0.5)})`;
      ctx.lineWidth = 1 + normPower * 2.2;
      ctx.beginPath();
      ctx.arc(anchorScr.x, anchorScr.y, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. つまみ点（鉛筆キャップ先端）の芯
    ctx.fillStyle = mainColor;
    ctx.beginPath();
    ctx.arc(anchorScr.x, anchorScr.y, 3 + normPower * 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawKeyboardAimGuide(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    rulers: ReadonlyArray<RulerRenderState>
  ): void {
    if (!state.keyboardAim.active || state.turnPhase !== 'AIM') return;
    const activeRuler = rulers.find((r) => r.owner === state.activeActor);
    if (!activeRuler) return;

    const c = Math.cos(activeRuler.rotation3D.yaw);
    const s = Math.sin(activeRuler.rotation3D.yaw);
    const localX = state.keyboardAim.anchorOffsetRatio * activeRuler.spec.length * 0.42;
    const ax = activeRuler.position3D.x + localX * c;
    const ay = activeRuler.position3D.y + localX * s;
    const len = 6 + state.keyboardAim.chargeRatio * 14;
    const bx = ax + Math.cos(state.keyboardAim.angleRad) * len;
    const by = ay + Math.sin(state.keyboardAim.angleRad) * len;

    const p1 = this.worldToScreen(ax, ay);
    const p2 = this.worldToScreen(bx, by);
    ctx.save();
    ctx.strokeStyle = '#62f5b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 7, 0, Math.PI * 2);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 【V2.5 刷新】立体3面シェーディング六角鉛筆 ＆ カオス弾き棒（バトルロッカーの足・2cm赤青ちび・先割れスプーン）
   * ＆ カオス先端キャップ（コンパス針・練り消し・ペットボトル蓋）の精密ベクター描画
   */
  private drawPencilCapCursor(
    ctx: CanvasRenderingContext2D,
    cursor: PencilCursorRenderState,
    isOverModal: boolean
  ): void {
    // タッチ端末では指を離している間に鉛筆カーソルが残留して視界を遮らないようドラッグ中のみ描画
    if (cursor.isTouchInput && !cursor.isPressed && !cursor.isCpuVirtualCap) {
      return;
    }
    const pos = cursor.isCpuVirtualCap
      ? this.worldToScreen(cursor.worldPos.x, cursor.worldPos.y)
      : { x: cursor.screenPos.x / this.uiScale, y: cursor.screenPos.y / this.uiScale };
    const pId = cursor.pencilSpec.id;
    const cId = cursor.capSpec.id;
    const pStyle = cursor.pencilSpec.style;
    const cStyle = cursor.capSpec.style;
    const pressed = cursor.isPressed && !isOverModal;

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pressed ? -0.62 : -0.70);
    if (pressed) ctx.scale(0.96, 0.96);

    // 1. 立体パースペクティブ・ドロップシャドウ（押下時は接地して影が近づき、ホバー時は浮き上がる）
    const shX = pressed ? 4 : 11;
    const shY = pressed ? 6 : 16;
    ctx.fillStyle = pressed ? 'rgba(0, 0, 0, 0.34)' : 'rgba(0, 0, 0, 0.22)';
    this.roundRectPath(ctx, -2 + shX, -7 + shY, pId === 'stubby_red_blue' ? 54 : 112, 14, 6);
    ctx.fill();

    // 2. 弾き棒（鉛筆 / カオス棒）本体の立体描画
    if (pId === 'robot_leg') {
      // 【バトルロッカーの取れた足】メカ青装甲＋膝関節シリンダー＋飛び出した暴発コイルバネ
      ctx.fillStyle = '#1d4ed8';
      this.roundRectPath(ctx, 26, -8.5, 42, 17, 3);
      ctx.fill();
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(28, -6.5, 38, 4.5);
      // 膝関節リベット円盤
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(69, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(69, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      // 太ももフレーム＋飛び出たバネワイヤー
      ctx.fillStyle = '#2563eb';
      this.roundRectPath(ctx, 75, -7.5, 28, 15, 3);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let s = 0; s < 5; s++) {
        ctx.moveTo(103 + s * 4, -5);
        ctx.lineTo(105 + s * 4, 5);
      }
      ctx.stroke();
    } else if (pId === 'stubby_red_blue') {
      // 【2cmの赤青ちび鉛筆】限界まで削られた半分赤・半分青の極短六角軸＋両端削り木
      const bodyStart = 20;
      const halfLen = 14;
      // 赤パート (3面シェーディング)
      ctx.fillStyle = '#f87171';
      ctx.fillRect(bodyStart, -6.6, halfLen, 4.2);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(bodyStart, -2.4, halfLen, 4.8);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(bodyStart, 2.4, halfLen, 4.2);
      // 青パート (3面シェーディング)
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(bodyStart + halfLen, -6.6, halfLen, 4.2);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(bodyStart + halfLen, -2.4, halfLen, 4.8);
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(bodyStart + halfLen, 2.4, halfLen, 4.2);
      // 後端の青芯削りコーン
      ctx.fillStyle = '#e8c79e';
      ctx.beginPath();
      ctx.moveTo(bodyStart + halfLen * 2, -6.4);
      ctx.lineTo(bodyStart + halfLen * 2 + 12, 0);
      ctx.lineTo(bodyStart + halfLen * 2, 6.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(bodyStart + halfLen * 2 + 7, -2.5);
      ctx.lineTo(bodyStart + halfLen * 2 + 12, 0);
      ctx.lineTo(bodyStart + halfLen * 2 + 7, 2.5);
      ctx.closePath();
      ctx.fill();
    } else if (pId === 'spork_school') {
      // 【給食の先割れスプーン】鏡面ステンレス柄＋先端の3つ割れツボ形状
      const metalGrad = ctx.createLinearGradient(0, -8, 0, 8);
      metalGrad.addColorStop(0, '#f8fafc');
      metalGrad.addColorStop(0.45, '#cbd5e1');
      metalGrad.addColorStop(1, '#64748b');
      ctx.fillStyle = metalGrad;
      this.roundRectPath(ctx, 30, -4.2, 78, 8.4, 4);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // 先割れスプーンボウル
      ctx.beginPath();
      ctx.moveTo(32, -8.5);
      ctx.quadraticCurveTo(10, -11, 2, -5.5);
      ctx.lineTo(11, -2.6);
      ctx.lineTo(1, 0);
      ctx.lineTo(11, 2.6);
      ctx.lineTo(2, 5.5);
      ctx.quadraticCurveTo(10, 11, 32, 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // 【立体3面シェーディング六角鉛筆 / 製図シャーペン】
      const bx = 26;
      const bw = 76;
      // 上ファセット（明面）
      ctx.fillStyle = pStyle.bodyHighlight;
      ctx.fillRect(bx, -7.0, bw, 4.4);
      // 中ファセット（基準面）
      ctx.fillStyle = pStyle.bodyMain;
      ctx.fillRect(bx, -2.6, bw, 5.2);
      // 下ファセット（暗影面）
      ctx.fillStyle = pStyle.bodyShadow;
      ctx.fillRect(bx, 2.6, bw, 4.4);

      // シャーペンのローレット金属グリップ刻み
      if (pStyle.variant === 'mechanical') {
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1;
        for (let gx = bx + 4; gx < bx + 26; gx += 4) {
          ctx.beginPath();
          ctx.moveTo(gx, -6.8);
          ctx.lineTo(gx + 3, 6.8);
          ctx.stroke();
        }
      }

      // 後端の金属フェルール金具（3連リング光沢）＋消しゴム
      ctx.fillStyle = pStyle.ferruleColor;
      ctx.fillRect(bx + bw, -7.0, 8, 14.0);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx + bw + 3, -7);
      ctx.lineTo(bx + bw + 3, 7);
      ctx.moveTo(bx + bw + 6, -7);
      ctx.lineTo(bx + bw + 6, 7);
      ctx.stroke();

      ctx.fillStyle = pStyle.eraserColor;
      this.roundRectPath(ctx, bx + bw + 7.5, -6.5, 9, 13, 3.5);
      ctx.fill();

      // 先端の削り木コーン（六角波型カッティング境界）＋黒鉛芯スペキュラ
      ctx.fillStyle = pStyle.variant === 'mechanical' ? '#cbd5e1' : '#eab676';
      ctx.beginPath();
      ctx.moveTo(bx, -6.8);
      ctx.lineTo(6, 0);
      ctx.lineTo(bx, 6.8);
      ctx.quadraticCurveTo(bx - 3, 3.4, bx, 0);
      ctx.quadraticCurveTo(bx - 3, -3.4, bx, -6.8);
      ctx.closePath();
      ctx.fill();

      // 黒鉛芯
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(13, -2.5);
      ctx.lineTo(5, 0);
      ctx.lineTo(13, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(6, -0.3);
      ctx.lineTo(12, -1.2);
      ctx.stroke();
    }

    // 3. 先端キャップ（通常キャップ / コンパス針 / 練り消し / ペットボトル蓋）描画
    if (cId === 'compass_needle') {
      // 【むき出しのコンパス針】クローム留め具＋危険な鋭利鋼鉄ニードル
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.4;
      this.roundRectPath(ctx, 8, -7.5, 22, 15, 3);
      ctx.fill();
      ctx.stroke();
      // 固定ネジ頭
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(19, -8.5, 3.5, 0, Math.PI * 2);
      ctx.fill();
      // 鋭利な鋼鉄針
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(9, -2.6);
      ctx.lineTo(-9, 0);
      ctx.lineTo(9, 2.6);
      ctx.closePath();
      ctx.fill();
    } else if (cId === 'kneaded_eraser') {
      // 【丸めた練り消し】押下時にムニュッと潰れて歪む灰色の粘土塊
      const sqX = pressed ? 0.78 : 1.0;
      const sqY = pressed ? 1.32 : 1.0;
      ctx.save();
      ctx.scale(sqX, sqY);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.96)';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.quadraticCurveTo(4, -12, 18, -9);
      ctx.quadraticCurveTo(28, -5, 26, 5);
      ctx.quadraticCurveTo(15, 12, 0, 9);
      ctx.quadraticCurveTo(-10, 5, -6, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (cId === 'pet_bottle_cap') {
      // 【ペットボトルのフタ】縦ギザギザリブ付きの巨大な白いプラ蓋
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.8;
      this.roundRectPath(ctx, -6, -13.5, 28, 27, 5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.1;
      for (let ry = -10; ry <= 10; ry += 3.5) {
        ctx.beginPath();
        ctx.moveTo(-4, ry);
        ctx.lineTo(20, ry);
        ctx.stroke();
      }
    } else {
      // 立体円筒シェーディングえんぴつキャップ
      ctx.fillStyle = cursor.isCpuVirtualCap ? 'rgba(255, 165, 110, 0.65)' : cStyle.fillRgba;
      ctx.strokeStyle = cStyle.strokeColor;
      ctx.lineWidth = 1.6;
      this.roundRectPath(ctx, -3, -8.5, 37, 17, 6);
      ctx.fill();
      ctx.stroke();

      // 円筒上部スペキュラハイライト筋
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      this.roundRectPath(ctx, 1, -5.8, 29, 3.5, 2);
      ctx.fill();

      if (cStyle.variant === 'eraser_cap') {
        ctx.fillStyle = '#fb7185';
        this.roundRectPath(ctx, -8, -6.2, 7.5, 12.4, 3);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // =========================================================================
  // バトル画面 共通48px計器HUD・黒板ドラフトトレイ・赤ペン花丸採点リザルト
  // =========================================================================

  private drawBattleHudAndOverlays(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    const actorAccent = OWNER_ACCENT[state.activeActor] ?? SERIES_COLORS.accentPhysics;

    const titleStr = state.isReplayPlayback
      ? '🎬 REPLAY PLAYBACK'
      : state.isBattleRoyale
        ? `👑 4体乱戦 [残 ${state.aliveOwners.length}/4] — ${state.stageConfig.title}`
        : state.isVersusMode
          ? `P1 [${state.p1RoundWins}] vs [${state.p2RoundWins}] P2  (${state.activeActor})`
          : `第${state.stageIndex}話「${state.stageConfig.title}」`;

    const subTurnStr =
      state.remainingTurnSec > 0 && state.turnPhase === 'AIM'
        ? `⏱ ${Math.ceil(state.remainingTurnSec)}s  |  ▶ ${state.activeActor} READY`
        : state.turnPhase === 'AIM' && state.activeActor === 'P1'
          ? '▶ YOUR TURN [EDGE-SNAP READY]'
          : state.turnPhase === 'SIMULATING'
            ? '・・・GLIDING & COLLIDING・・・'
            : state.turnPhase === 'TURN_ROULETTE'
              ? '🎯 先攻・後攻を決めよう'
            : `${state.opponentNpc?.name ?? state.activeActor} THINKING...`;

    SeriesShell.drawTopHud(ctx, {
      vw: this.viewportW,
      gameTitle: 'RULER FLICK',
      seriesIndexLabel: '01/06',
      centerPrimaryMetric: titleStr,
      centerSubMetric: subTurnStr,
      centerAccent: state.turnPhase === 'AIM' && state.activeActor === 'P1' ? SERIES_COLORS.accentSuccess : actorAccent,
      isMuted: state.isMuted,
      isResearchActive: state.activeModal === 'RESEARCH',
      showResearchToggle: true,
      showBackHomeButton: true,
      showInfoToggle: true,
      isInfoActive: state.showAllCallouts,
      isWebDemo: state.isWebTrial,
      statusPictogram: state.zeroG.active ? 'ZERO_G' : null,
      clock: this.animClock,
      registerHit: this.registerUiRegion
    });

    // 【V3.3】先攻・後攻ルーレット
    if (state.turnPhase === 'TURN_ROULETTE' && state.turnRoulette && state.activeModal === 'NONE') {
      drawTurnRoulette(ctx, this.viewportW, this.viewportH, state.turnRoulette, this.animClock, this.registerUiRegion);
    }

    // ドラフト1個配置フェーズトレイ（黒板チョーク仕様）
    if (state.turnPhase === 'SETUP_DRAFT' && state.draftState.active && state.activeModal === 'NONE') {
      const trayW = Math.min(760, this.viewportW - 28);
      const trayH = 74;
      const tx = (this.viewportW - trayW) * 0.5;
      const ty = this.viewportH - trayH - 12;

      SeriesShell.drawChalkPanel(
        ctx,
        tx,
        ty,
        trayW,
        trayH,
        15,
        SERIES_COLORS.accentPrimary,
        SERIES_COLORS.bgSurfaceAlpha
      );
      this.registerUiRegion(tx, ty, trayW, trayH, 'BLOCKED');

      const cands = state.draftState.candidates;
      let bx = tx + 14;
      cands.forEach((kind) => {
        const spec = state.draftCatalog.find((d) => d.kind === kind);
        const sel = state.draftState.selectedKind === kind;
        SeriesShell.drawChalkButton(
          ctx,
          bx,
          ty + 15,
          112,
          44,
          spec?.name ?? kind,
          { active: sel, accent: SERIES_COLORS.accentPhysics, fontSize: 11.5 },
          { type: 'DRAFT_SELECT_KIND', kind },
          this.registerUiRegion
        );
        bx += 118;
      });

      SeriesShell.drawChalkButton(
        ctx,
        bx + 4,
        ty + 15,
        44,
        44,
        '↺',
        { active: false, accent: SERIES_COLORS.accentPrimary, fontSize: 15 },
        { type: 'DRAFT_ROTATE', deltaRad: 0.35 },
        this.registerUiRegion
      );
      SeriesShell.drawChalkButton(
        ctx,
        bx + 54,
        ty + 15,
        44,
        44,
        '↻',
        { active: false, accent: SERIES_COLORS.accentPrimary, fontSize: 15 },
        { type: 'DRAFT_ROTATE', deltaRad: -0.35 },
        this.registerUiRegion
      );
      SeriesShell.drawChalkButton(
        ctx,
        tx + trayW - 124,
        ty + 15,
        110,
        44,
        '✓ READY',
        { active: true, accent: SERIES_COLORS.accentSuccess, fontSize: 12.5, mono: true },
        { type: 'DRAFT_READY' },
        this.registerUiRegion
      );
    }

    // 決着リザルトモーダル（赤ペン花丸スタンプ ＋ [SERIES: 01/06] ＋ 共通 URL/GIF/X シェアドック）
    if (state.turnPhase === 'MATCH_RESULT' && state.activeModal === 'NONE') {
      const isWin = state.isBattleRoyale ? state.royalPlacement === 1 : state.matchWinner === 'P1';
      const head = state.isBattleRoyale
        ? state.royalPlacement === 1
          ? '👑 乱戦覇者 (1位 / 4体)!'
          : `💀 第 ${state.royalPlacement ?? 4} 位で散る...`
        : state.isVersusMode
          ? `${state.matchWinner ?? 'P1'} WINS!`
          : isWin
            ? '大変よくできました！'
            : '再提出（床へ転落）...';

      const d = state.lastPointDelta.delta;
      const sign = d >= 0 ? '+' : '';
      const scoreLine = state.isReplayPlayback
        ? 'REPLAY FINISHED'
        : `SCORE DELTA: ${sign}${d} PT   |   TOTAL: ${state.playerProfile.points} PT`;

      const isTrialFinalClear =
        state.isWebTrial &&
        !state.isVersusMode &&
        !state.isBattleRoyale &&
        isWin &&
        state.stageIndex >= state.trialMaxStage;

      if (isTrialFinalClear) {
        SeriesShell.drawGradingResultModal(ctx, {
          vw: this.viewportW,
          vh: this.viewportH,
          animProgress: state.bannerProgress,
          isVictory: isWin,
          seriesIndexLabel: '01/06',
          headline: head,
          scoreLine,
          quipLine: state.resultQuip,
          shareUrlCopied: state.research.shareUrlCopiedFlashSec > 0,
          gifExporting: state.research.gifExporting,
          primaryNextLabel: '📥 試遊クリア！無料本編(全25話)を入手',
          primaryNextAction: {
            type: 'OPEN_UPGRADE_MODAL',
            reason: '第6話以降の全25ステージ＆全32種カオス文具（無料 $0）'
          },
          secondaryLabel: '↻ 再戦',
          secondaryAction: { type: 'REMATCH_OR_NEXT', nextStage: false },
          registerHit: this.registerUiRegion
        });
      } else {
        const canNext = !state.isVersusMode && !state.isBattleRoyale && isWin && state.stageIndex < 25;
        SeriesShell.drawGradingResultModal(ctx, {
          vw: this.viewportW,
          vh: this.viewportH,
          animProgress: state.bannerProgress,
          isVictory: isWin,
          seriesIndexLabel: '01/06',
          headline: head,
          scoreLine,
          quipLine: state.resultQuip,
          shareUrlCopied: state.research.shareUrlCopiedFlashSec > 0,
          gifExporting: state.research.gifExporting,
          primaryNextLabel: canNext
            ? '▶ 次の休み時間へ'
            : state.isBattleRoyale
              ? '👑 もう一度乱戦'
              : '↻ 泣きのもう一回',
          primaryNextAction: { type: 'REMATCH_OR_NEXT', nextStage: canNext },
          registerHit: this.registerUiRegion
        });
      }
    }
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.max(0, Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
