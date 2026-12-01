import type { SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { Vec2 } from '../data/StationeryCatalog';
import type { StageConfig } from '../data/StageData';
import type { UiActionPayload, ViewportCoordinateMapper } from '../input/SnapController';
import { HomeScreen } from '../screens/HomeScreen';
import { LibraryShopScreen } from '../screens/LibraryShopScreen';
import { RuleEditorModal } from '../screens/RuleEditorModal';
import { TutorialOverlay } from '../screens/TutorialOverlay';
import type {
  GameBattleUiState,
  ObstacleRenderState,
  PencilCursorRenderState,
  RulerRenderState
} from '../viewmodel/GameBattleUiState';
import { ResearchOverlay } from './ResearchOverlay';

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
 * 真俯瞰 2.5D プロシージャルベクター描画エンジン Master V2.0 (HTML5 Canvas 2D)
 */
export class Renderer implements ViewportCoordinateMapper {
  private readonly ctx: CanvasRenderingContext2D;
  private viewportW = 1280;
  private viewportH = 760;
  private dpr = 1;
  private pxPerCm = 10;
  private centerX = 640;
  private centerY = 390;
  private boardRotRad = 0;

  private cachedGridUid = -1;
  private deskSurfaceCanvas: HTMLCanvasElement | null = null;

  private readonly windParticles: WindParticle[] = [];
  private animClock = 0;

  private uiHitRegions: UiHitRegion[] = [];
  private hasActiveModal = false;

  private readonly homeScreen = new HomeScreen();
  private readonly libraryShopScreen = new LibraryShopScreen();
  private readonly ruleEditorModal = new RuleEditorModal();
  private readonly tutorialOverlay = new TutorialOverlay();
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

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  public resize(width: number, height: number, dpr: number): void {
    this.viewportW = Math.max(360, width);
    this.viewportH = Math.max(280, height);
    this.dpr = Math.min(2.5, Math.max(1, dpr));
    this.canvas.width = Math.floor(this.viewportW * this.dpr);
    this.canvas.height = Math.floor(this.viewportH * this.dpr);
    this.cachedGridUid = -1;
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    const rx = (clientX - this.centerX) / this.pxPerCm;
    const ry = -(clientY - this.centerY) / this.pxPerCm;
    const c = Math.cos(-this.boardRotRad);
    const s = Math.sin(-this.boardRotRad);
    return {
      x: rx * c - ry * s,
      y: rx * s + ry * c
    };
  }

  public worldToScreen = (wx: number, wy: number): Vec2 => {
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
    for (let i = this.uiHitRegions.length - 1; i >= 0; i--) {
      const r = this.uiHitRegions[i];
      if (clientX >= r.x && clientX <= r.x + r.w && clientY >= r.y && clientY <= r.y + r.h) {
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
    this.animClock += dt;
    this.uiHitRegions = [];
    this.hasActiveModal = state.activeModal !== 'NONE' && state.activeModal !== 'RESEARCH';
    this.boardRotRad = state.boardRotationRad;

    const ctx = this.ctx;
    const marginScaleX = (this.viewportW * 0.84) / state.stageConfig.deskWidth;
    const marginScaleY = ((this.viewportH - 108) * 0.80) / state.stageConfig.deskHeight;
    this.pxPerCm = Math.max(4, Math.min(marginScaleX, marginScaleY));
    this.centerX = this.viewportW * 0.5 + state.cameraShake.offsetX;
    this.centerY =
      (state.route === 'HOME' ? this.viewportH * 0.49 : this.viewportH * 0.52) + state.cameraShake.offsetY;

    if (this.cachedGridUid !== state.packetGrid.uid || !this.deskSurfaceCanvas) {
      this.bakeDeskSurface(state.stageConfig, state.packetGrid);
      this.cachedGridUid = state.packetGrid.uid;
    }

    // 研究モード開通中はシークカーソル位置の定規スナップショットへ差し替えて投影
    const projectedRulers = this.resolveDisplayedRulers(state);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. フロア背景
    this.drawRoomFloorBackground(ctx, state.stageConfig);

    // 2. 机外落下中の定規
    for (const ruler of projectedRulers) {
      if (ruler.position3D.z < -0.25) {
        this.drawRuler25D(ctx, ruler);
      }
    }

    // 3. 机本体（180度対面回転に追従）
    this.drawDeskBody(ctx, state.stageConfig);

    // 4. 机上面の環境パケット動的描画（結露・陽だまり・横風・下敷きブースト・薬品スポット・ドラフトゾーン）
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

    // 5. エフェクト背面
    this.drawEffects(ctx, state, 'under');

    // 6. Zソート済みの定規＆立体障害物
    this.drawSortedEntitiesOnDesk(ctx, projectedRulers, state.obstacles);

    // 7. エフェクト前面
    this.drawEffects(ctx, state, 'over');

    // 8. 押し付けテンションライン / キーボード補助照準ガイド
    if (state.activeModal === 'NONE' && (state.route === 'HOME' || state.route === 'BATTLE')) {
      this.drawTensionGuide(ctx, state.cursorState);
      this.drawKeyboardAimGuide(ctx, state, projectedRulers);
    }

    // 9. フローティングスペックカード（定規・障害物・空間ギミック長押し/ホバー）
    if (state.activeCallouts.length > 0 && state.activeModal === 'NONE' && (state.route === 'HOME' || state.route === 'BATTLE')) {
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

    // 11. モーダルオーバーレイ（文字ゼロモーション図解 / ライブラリ＆ショップ / ルール設定 / 研究モード）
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
    } else if (state.activeModal === 'RESEARCH') {
      this.researchOverlay.drawControlsHud(ctx, state, this.viewportW, this.viewportH, this.registerUiRegion);
    }

    // 12. トースト通知
    if (state.statusToast && state.statusToast.ageSec < 2.4) {
      this.drawStatusToast(ctx, state.statusToast.text, state.statusToast.ageSec);
    }

    // 13. 最前面：マイセット装備反映「鉛筆 ＋ えんぴつキャップ」カスタムカーソル
    this.drawPencilCapCursor(ctx, state.cursorState, state.activeModal !== 'NONE');

    ctx.restore();
  }

  private resolveDisplayedRulers(state: GameBattleUiState): ReadonlyArray<RulerRenderState> {
    if (state.activeModal !== 'RESEARCH' || state.research.frames.length === 0) {
      return state.rulers;
    }
    const idx = Math.max(0, Math.min(state.research.frames.length - 1, Math.floor(state.research.frameCursor)));
    const snap = state.research.frames[idx];
    return state.rulers
      .map((base) => {
        const rs = snap.rulers.find((x) => x.owner === base.owner);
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
  // 机・環境レイヤー・ドラフト配置・バトル HUD 描画
  // =========================================================================

  private bakeDeskSurface(stage: StageConfig, grid: SpatialPacketGrid): void {
    const wPx = Math.max(64, Math.round(stage.deskWidth * this.pxPerCm));
    const hPx = Math.max(64, Math.round(stage.deskHeight * this.pxPerCm));
    const off = document.createElement('canvas');
    off.width = wPx;
    off.height = hPx;
    const octx = off.getContext('2d')!;

    const grad = octx.createLinearGradient(0, 0, wPx, hPx);
    if (stage.theme === 'steel') {
      grad.addColorStop(0, '#cfd6df');
      grad.addColorStop(0.5, '#e6ecf3');
      grad.addColorStop(1, '#b4becb');
    } else if (stage.theme === 'lab') {
      grad.addColorStop(0, '#2c3a42');
      grad.addColorStop(0.5, '#243138');
      grad.addColorStop(1, '#1a242a');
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
      // 理科室実験台・製図板の方眼目盛りライン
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
      for (let i = 0; i < 64; i++) {
        const yBase = (i / 64) * hPx;
        octx.strokeStyle = i % 2 === 0 ? 'rgba(92, 54, 22, 0.12)' : 'rgba(255, 232, 195, 0.08)';
        octx.lineWidth = 1 + (i % 3);
        octx.beginPath();
        for (let x = 0; x <= wPx; x += 18) {
          const wave = Math.sin(x * 0.012 + i * 0.9) * 4.5;
          if (x === 0) octx.moveTo(x, yBase + wave);
          else octx.lineTo(x, yBase + wave);
        }
        octx.stroke();
      }
    }

    const cellW = wPx / grid.cols;
    const cellH = hPx / grid.rows;
    for (let r = 0; r < grid.rows; r += 2) {
      for (let c = 0; c < grid.cols; c += 2) {
        const idx = r * grid.cols + c;
        const px = c * cellW;
        const py = (grid.rows - 1 - r) * cellH;
        if (grid.chemMask[idx] === 1) {
          octx.fillStyle = 'rgba(148, 255, 96, 0.26)';
          octx.fillRect(px, py, cellW * 2.1, cellH * 2.1);
        } else if (grid.gloss[idx] > 0.78) {
          octx.fillStyle = `rgba(255, 255, 255, ${(grid.gloss[idx] - 0.74) * 0.22})`;
          octx.fillRect(px, py, cellW * 2.1, cellH * 2.1);
        }
      }
    }

    for (const sc of stage.scratches) {
      const sx = (sc.start.x + stage.deskWidth * 0.5) * this.pxPerCm;
      const sy = (stage.deskHeight * 0.5 - sc.start.y) * this.pxPerCm;
      const ex = (sc.end.x + stage.deskWidth * 0.5) * this.pxPerCm;
      const ey = (stage.deskHeight * 0.5 - sc.end.y) * this.pxPerCm;

      octx.lineCap = 'round';
      octx.strokeStyle = stage.theme === 'steel' ? 'rgba(52, 62, 76, 0.8)' : 'rgba(64, 36, 14, 0.82)';
      octx.lineWidth = Math.max(2.5, sc.width * this.pxPerCm * 0.65);
      octx.beginPath();
      octx.moveTo(sx, sy);
      octx.lineTo(ex, ey);
      octx.stroke();
    }

    this.deskSurfaceCanvas = off;
  }

  private drawRoomFloorBackground(ctx: CanvasRenderingContext2D, stage: StageConfig): void {
    const bgGrad = ctx.createRadialGradient(
      this.viewportW * 0.5,
      this.viewportH * 0.5,
      60,
      this.viewportW * 0.5,
      this.viewportH * 0.5,
      Math.max(this.viewportW, this.viewportH) * 0.75
    );
    if (stage.theme === 'sunbeam') {
      bgGrad.addColorStop(0, '#2d211d');
      bgGrad.addColorStop(1, '#140f10');
    } else if (stage.theme === 'steel' || stage.theme === 'lab') {
      bgGrad.addColorStop(0, '#1e2630');
      bgGrad.addColorStop(1, '#0e1318');
    } else {
      bgGrad.addColorStop(0, '#252932');
      bgGrad.addColorStop(1, '#12151b');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.viewportW, this.viewportH);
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

    ctx.save();
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 10);
    ctx.clip();
    if (this.deskSurfaceCanvas) {
      ctx.drawImage(this.deskSurfaceCanvas, -wPx * 0.5, -hPx * 0.5, wPx, hPx);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.6;
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 10);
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
    // ドラフト配置フェーズ中の自陣 Deploy Zone ハイライト表示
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

    // 下敷きピース（超滑走ブースト床）の描画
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

        ctx.fillStyle = `rgba(120, 208, 245, ${film * 0.22})`;
        ctx.fillRect(scr.x - cellPx, scr.y - cellPx, cellPx * 2.1, cellPx * 2.1);

        if ((r * 17 + c * 31) % 5 === 0 && film > 0.26) {
          const dropR = Math.max(1.4, film * cellPx * 0.62);
          ctx.fillStyle = `rgba(175, 235, 255, ${0.35 + film * 0.42})`;
          ctx.beginPath();
          ctx.arc(scr.x, scr.y, dropR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  private drawSunbeamThermalLayer(ctx: CanvasRenderingContext2D, stage: StageConfig): void {
    for (const sun of stage.sunbeams) {
      const scr = this.worldToScreen(sun.center.x, sun.center.y);
      const rx = sun.radiusX * this.pxPerCm;
      const ry = sun.radiusY * this.pxPerCm;

      ctx.save();
      ctx.translate(scr.x, scr.y);
      ctx.rotate(-sun.angleRad - this.boardRotRad);
      ctx.scale(1, ry / Math.max(1, rx));

      const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx * 1.15);
      g.addColorStop(0, `rgba(255, 244, 185, ${0.34 * sun.intensity})`);
      g.addColorStop(1, 'rgba(255, 210, 100, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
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

  /**
   * 7種の表面デザインスキン（クリア・ネオン・木目・方眼・ホログラム・シール貼りまくり・金箔）対応 2.5D 定規描画
   */
  private drawRuler25D(ctx: CanvasRenderingContext2D, ruler: RulerRenderState): void {
    const { spec, position3D, rotation3D, bendState, fallAnimProgress } = ruler;
    const scr = this.worldToScreen(position3D.x, position3D.y);
    const heightAboveDesk = Math.max(0, position3D.z - spec.thickness * 0.5);
    const perspScale =
      fallAnimProgress > 0 ? Math.max(0.28, 1 - fallAnimProgress * 0.62) : 1 + Math.min(0.28, heightAboveDesk * 0.045);
    const shadowDist = 3 + heightAboveDesk * 5.2;

    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate(-rotation3D.yaw - this.boardRotRad + fallAnimProgress * 0.85);
    ctx.scale(
      perspScale * Math.max(0.55, Math.cos(rotation3D.pitch * 0.8)),
      perspScale * Math.max(0.55, Math.cos(rotation3D.roll * 0.8))
    );

    if (fallAnimProgress < 0.85) {
      ctx.save();
      ctx.translate(shadowDist * 0.65, shadowDist);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
      this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
      ctx.fill();
      ctx.restore();
    }

    // ベース塗り（宇宙ホログラムスキンは時間変化虹色グラデーション）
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

    // スキンディテール＆目盛りクリップ描画
    ctx.save();
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.clip();

    const halfW = spec.length * 0.5 * this.pxPerCm;
    const pat = spec.palette.pattern;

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

    this.drawRulerScaleTicks(ctx, ruler);
    ctx.restore();

    ctx.strokeStyle = spec.palette.strokeColor;
    ctx.lineWidth = pat === 'neon' ? 2.6 : 1.9;
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.stroke();

    ctx.restore();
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
      const tickLen = s % 5 === 0 ? this.pxPerCm * 0.6 : this.pxPerCm * 0.3;
      ctx.beginPath();
      ctx.moveTo(xPx, baseYPx);
      ctx.lineTo(xPx, baseYPx + dirSign * tickLen);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * 全種類の立体障害物（水筒・MONO消しゴム・転がる丸鉛筆・水滴スポイト・三角クリップ）描画
   */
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
      // 跳躍方向シェブロン (>>>)
      ctx.strokeStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(-4, -6);
      ctx.lineTo(5, 0);
      ctx.lineTo(-4, 6);
      ctx.stroke();
    } else {
      // MONO 消しゴム（青・白・黒スリーブ）
      const wPx = (obs.spec.sizeX ?? 5.4) * this.pxPerCm;
      const hPx = (obs.spec.sizeY ?? 2.5) * this.pxPerCm;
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
      const isUnder = ef.kind === 'air_trail' || ef.kind === 'snap_ring';
      if ((layer === 'under') !== isUnder) continue;
      const t = ef.age / ef.maxAge;
      const scr = this.worldToScreen(ef.x, ef.y);

      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      if (ef.kind === 'snap_ring') {
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 2.4 * (1 - t * 0.6);
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, (1.2 + t * ef.radius * 2.2) * this.pxPerCm, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = ef.color;
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, Math.max(1.5, ef.radius * this.pxPerCm), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawTensionGuide(ctx: CanvasRenderingContext2D, cursor: PencilCursorRenderState): void {
    if (!cursor.isPressed || !cursor.activeAnchorWorld || !cursor.launchDirWorld) return;
    const anchorScr = this.worldToScreen(cursor.activeAnchorWorld.x, cursor.activeAnchorWorld.y);
    const capScr = this.worldToScreen(cursor.worldPos.x, cursor.worldPos.y);

    const tension = Math.min(1, Math.max(cursor.chargeRatio, cursor.edgeProximityRatio * 0.85));
    const color = `hsl(${Math.max(0, Math.round((1 - tension) * 125))}, 95%, 60%)`;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(anchorScr.x, anchorScr.y, 7 + tension * 6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(anchorScr.x, anchorScr.y);
    ctx.lineTo(capScr.x, capScr.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const guideScale = cursor.isCpuVirtualCap ? 1.0 : cursor.pencilSpec.aimGuideScale;
    const endWorldX = cursor.activeAnchorWorld.x + cursor.launchDirWorld.x * (4.2 + cursor.chargeRatio * 14.5) * guideScale;
    const endWorldY = cursor.activeAnchorWorld.y + cursor.launchDirWorld.y * (4.2 + cursor.chargeRatio * 14.5) * guideScale;
    const endScr = this.worldToScreen(endWorldX, endWorldY);

    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(anchorScr.x, anchorScr.y);
    ctx.lineTo(endScr.x, endScr.y);
    ctx.stroke();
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

  private drawPencilCapCursor(
    ctx: CanvasRenderingContext2D,
    cursor: PencilCursorRenderState,
    isOverModal: boolean
  ): void {
    const pos = cursor.isCpuVirtualCap
      ? this.worldToScreen(cursor.worldPos.x, cursor.worldPos.y)
      : cursor.screenPos;
    const pStyle = cursor.pencilSpec.style;
    const cStyle = cursor.capSpec.style;

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(-0.68);
    if (cursor.isPressed && !isOverModal) ctx.scale(0.95, 0.95);

    ctx.fillStyle = pStyle.bodyMain;
    ctx.fillRect(28, -6.5, 74, 13);
    ctx.fillStyle = pStyle.bodyHighlight;
    ctx.fillRect(28, -2.5, 74, 5);
    ctx.fillStyle = pStyle.ferruleColor;
    ctx.fillRect(100, -6.5, 7, 13);
    ctx.fillStyle = pStyle.eraserColor;
    this.roundRectPath(ctx, 106, -6.2, 8, 12.4, 3);
    ctx.fill();

    ctx.fillStyle = pStyle.isMechanical ? '#b8c4d4' : '#e8c79e';
    ctx.beginPath();
    ctx.moveTo(28, -6);
    ctx.lineTo(8, 0);
    ctx.lineTo(28, 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = cursor.isCpuVirtualCap ? 'rgba(255, 165, 110, 0.6)' : cStyle.fillRgba;
    ctx.strokeStyle = cStyle.strokeColor;
    ctx.lineWidth = 1.6;
    this.roundRectPath(ctx, -2, -8, 36, 16, 6);
    ctx.fill();
    ctx.stroke();

    if (cStyle.hasTopEraser) {
      ctx.fillStyle = '#fb7185';
      this.roundRectPath(ctx, -7, -6, 7, 12, 3);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * バトル画面の上部HUD・ドラフト配置トレイ・決着リザルト＆研究/共有導線
   */
  private drawBattleHudAndOverlays(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    const topY = 12;
    const h = 40;

    this.drawActionBtn(ctx, 14, topY, 92, h, '← HOME', false, '#58c4ff', {
      type: 'NAVIGATE',
      route: 'HOME'
    });

    // 中央ステータスバー
    const cw = 320;
    const cx = this.viewportW * 0.5 - cw * 0.5;
    ctx.fillStyle = 'rgba(14, 20, 30, 0.88)';
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.3;
    this.roundRectPath(ctx, cx, topY, cw, h, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eef6ff';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titleStr = state.isReplayPlayback
      ? '🎬 REPLAY PLAYBACK'
      : state.isVersusMode
        ? `P1 [${state.p1RoundWins}] vs [${state.p2RoundWins}] P2  (${state.activeActor})`
        : `Stage ${state.stageIndex}/25  vs ${state.opponentNpc?.name ?? 'CPU'}`;
    ctx.fillText(titleStr, cx + cw * 0.5, topY + (state.remainingTurnSec > 0 ? 14 : 20.5));

    if (state.remainingTurnSec > 0 && state.turnPhase === 'AIM') {
      ctx.fillStyle = state.remainingTurnSec < 5 ? '#ff7070' : '#ffd166';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(`⏱ ${Math.ceil(state.remainingTurnSec)}s`, cx + cw * 0.5, topY + 30);
    }

    // 右上ボタン群: [🔬 研究] [ℹ] [?] [♪]
    const mx = this.viewportW - 52;
    this.drawActionBtn(ctx, mx, topY, 38, h, state.isMuted ? '✕' : '♪', false, '#9ee0ff', {
      type: 'TOGGLE_MUTE'
    });
    this.drawActionBtn(ctx, mx - 46, topY, 40, h, '?', false, '#ffd166', {
      type: 'OPEN_MODAL',
      modal: 'TUTORIAL'
    });
    this.drawActionBtn(ctx, mx - 92, topY, 40, h, 'ℹ', state.showAllCallouts, '#7bf0ff', {
      type: 'TOGGLE_CALLOUTS'
    });
    this.drawActionBtn(ctx, mx - 184, topY, 86, h, '🔬 研究', state.activeModal === 'RESEARCH', '#62f0b5', {
      type: 'OPEN_MODAL',
      modal: 'RESEARCH'
    });

    // ドラフト1個配置フェーズトレイ
    if (state.turnPhase === 'SETUP_DRAFT' && state.draftState.active && state.activeModal === 'NONE') {
      const trayW = Math.min(760, this.viewportW - 28);
      const trayH = 74;
      const tx = (this.viewportW - trayW) * 0.5;
      const ty = this.viewportH - trayH - 12;

      ctx.fillStyle = 'rgba(13, 19, 29, 0.94)';
      ctx.strokeStyle = '#58c4ff';
      ctx.lineWidth = 1.8;
      this.roundRectPath(ctx, tx, ty, trayW, trayH, 15);
      ctx.fill();
      ctx.stroke();
      this.registerUiRegion(tx, ty, trayW, trayH, 'BLOCKED');

      const cands = state.draftState.candidates;
      let bx = tx + 14;
      cands.forEach((kind) => {
        const spec = state.draftCatalog.find((d) => d.kind === kind);
        const sel = state.draftState.selectedKind === kind;
        this.drawActionBtn(ctx, bx, ty + 15, 112, 44, spec?.name ?? kind, sel, '#58c4ff', {
          type: 'DRAFT_SELECT_KIND',
          kind
        });
        bx += 118;
      });

      this.drawActionBtn(ctx, bx + 4, ty + 15, 44, 44, '↺', false, '#ffd166', {
        type: 'DRAFT_ROTATE',
        deltaRad: 0.35
      });
      this.drawActionBtn(ctx, bx + 54, ty + 15, 44, 44, '↻', false, '#ffd166', {
        type: 'DRAFT_ROTATE',
        deltaRad: -0.35
      });
      this.drawActionBtn(ctx, tx + trayW - 124, ty + 15, 110, 44, '✓ READY', true, '#62f0b5', {
        type: 'DRAFT_READY'
      });
    }

    // 決着リザルトパネル（偏差ポイント・研究モード・URL共有・GIF出力・次ステージ/再戦）
    if (state.turnPhase === 'MATCH_RESULT' && state.activeModal === 'NONE') {
      const rw = 420;
      const rh = 198;
      const rx = (this.viewportW - rw) * 0.5;
      const ry = (this.viewportH - rh) * 0.5;

      ctx.fillStyle = 'rgba(12, 18, 28, 0.95)';
      ctx.strokeStyle = state.matchWinner === 'P1' ? '#62f0b5' : '#ff7575';
      ctx.lineWidth = 2.6;
      this.roundRectPath(ctx, rx, ry, rw, rh, 18);
      ctx.fill();
      ctx.stroke();
      this.registerUiRegion(rx, ry, rw, rh, 'BLOCKED');

      ctx.textAlign = 'center';
      ctx.fillStyle = state.matchWinner === 'P1' ? '#62f0b5' : '#ff8585';
      ctx.font = '900 24px system-ui, sans-serif';
      const head = state.isVersusMode
        ? `${state.matchWinner ?? 'P1'} WINS!`
        : state.matchWinner === 'P1'
          ? '✓ VICTORY!'
          : '↺ DEFEAT...';
      ctx.fillText(head, rx + rw * 0.5, ry + 36);

      if (!state.isReplayPlayback) {
        const d = state.lastPointDelta.delta;
        const sign = d >= 0 ? '+' : '';
        ctx.fillStyle = '#ffe074';
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.fillText(`PT 変動: ${sign}${d} PT   (所持 ${state.playerProfile.points} PT)`, rx + rw * 0.5, ry + 70);
      }

      // 下部アクションボタン
      const row1Y = ry + 98;
      this.drawActionBtn(ctx, rx + 20, row1Y, 120, 38, '🔬 研究モード', true, '#58c4ff', {
        type: 'OPEN_MODAL',
        modal: 'RESEARCH'
      });
      this.drawActionBtn(ctx, rx + 150, row1Y, 120, 38, '🔗 URL共有', false, '#ffd166', {
        type: 'SHARE_REPLAY_URL'
      });
      this.drawActionBtn(ctx, rx + 280, row1Y, 120, 38, '🎬 GIF保存', false, '#ff9248', {
        type: 'EXPORT_BEST_GIF'
      });

      const canNext = !state.isVersusMode && state.matchWinner === 'P1' && state.stageIndex < 25;
      this.drawActionBtn(
        ctx,
        rx + 90,
        ry + 146,
        240,
        40,
        canNext ? '▶ NEXT STAGE' : '↻ REMATCH',
        true,
        '#62f0b5',
        { type: 'REMATCH_OR_NEXT', nextStage: canNext }
      );
    }
  }

  private drawActionBtn(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    active: boolean,
    accent: string,
    action: UiActionPayload
  ): void {
    ctx.save();
    ctx.fillStyle = active ? 'rgba(36, 76, 114, 0.94)' : 'rgba(18, 25, 38, 0.88)';
    ctx.strokeStyle = active ? accent : 'rgba(255,255,255,0.20)';
    ctx.lineWidth = active ? 1.8 : 1.2;
    this.roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f0f7ff';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
    ctx.restore();

    this.registerUiRegion(x, y, w, h, action);
  }

  private drawStatusToast(ctx: CanvasRenderingContext2D, text: string, ageSec: number): void {
    const alpha = Math.min(1, (2.4 - ageSec) * 2);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = '700 13px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 36;
    const x = (this.viewportW - w) * 0.5;
    const y = 62;
    ctx.fillStyle = 'rgba(14, 24, 36, 0.94)';
    ctx.strokeStyle = '#62f0b5';
    ctx.lineWidth = 1.5;
    this.roundRectPath(ctx, x, y, w, 34, 17);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eef8ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w * 0.5, y + 17.5);
    ctx.restore();
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
