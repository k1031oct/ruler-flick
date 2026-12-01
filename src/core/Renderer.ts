import type { CapSpec, PencilSpec } from './EquipmentCatalog';
import type { RulerSpec, Vec2 } from './RulerModels';
import type { SpatialPacketGrid } from './SpatialPacketGrid';
import type { StageConfig } from './StageData';
import type { UiActionPayload, ViewportCoordinateMapper } from '../input/SnapController';
import type {
  FloatingCalloutItem,
  GameBattleUiState,
  ObstacleRenderState,
  PencilCursorRenderState,
  RulerRenderState
} from '../viewmodel/GameBattleUiState';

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
 * 真俯瞰 2.5D プロシージャルベクター描画エンジン v2.0 (HTML5 Canvas 2D)
 * 外部アセットゼロで空間環境・定規・装備別鉛筆＆キャップ・フローティング説明・図解チュートリアル・ショップを描画する
 */
export class Renderer implements ViewportCoordinateMapper {
  private readonly ctx: CanvasRenderingContext2D;
  private viewportW = 1280;
  private viewportH = 760;
  private dpr = 1;
  private pxPerCm = 10;
  private centerX = 640;
  private centerY = 390;

  private cachedStageNumber = -1;
  private deskSurfaceCanvas: HTMLCanvasElement | null = null;

  private readonly windParticles: WindParticle[] = [];
  private animClock = 0;

  // 毎フレーム再構築されるUIクリック判定領域リスト（後ろの要素ほど手前レイヤー）
  private uiHitRegions: UiHitRegion[] = [];
  private hasActiveModal = false;

  public constructor(private readonly canvas: HTMLCanvasElement) {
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

  public resize(width: number, height: number, dpr: number): void {
    this.viewportW = Math.max(360, width);
    this.viewportH = Math.max(280, height);
    this.dpr = Math.min(2.5, Math.max(1, dpr));

    this.canvas.width = Math.floor(this.viewportW * this.dpr);
    this.canvas.height = Math.floor(this.viewportH * this.dpr);
    this.cachedStageNumber = -1;
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    return {
      x: (clientX - this.centerX) / this.pxPerCm,
      y: -(clientY - this.centerY) / this.pxPerCm
    };
  }

  public worldToScreen(wx: number, wy: number): Vec2 {
    return {
      x: this.centerX + wx * this.pxPerCm,
      y: this.centerY - wy * this.pxPerCm
    };
  }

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

  private registerUiRegion(x: number, y: number, w: number, h: number, action: UiActionPayload | 'BLOCKED'): void {
    this.uiHitRegions.push({ x, y, w, h, action });
  }

  /**
   * メイン描画エントリ
   */
  public render(state: GameBattleUiState, dt: number): void {
    this.animClock += dt;
    this.uiHitRegions = [];
    this.hasActiveModal = state.activeModal !== 'NONE';

    const ctx = this.ctx;
    const marginScaleX = (this.viewportW * 0.84) / state.stageConfig.deskWidth;
    const marginScaleY = ((this.viewportH - 68) * 0.82) / state.stageConfig.deskHeight;
    this.pxPerCm = Math.max(4, Math.min(marginScaleX, marginScaleY));
    this.centerX = this.viewportW * 0.5 + state.cameraShake.offsetX;
    this.centerY = this.viewportH * 0.54 + state.cameraShake.offsetY;

    if (this.cachedStageNumber !== state.stageIndex || !this.deskSurfaceCanvas) {
      this.bakeDeskSurface(state.stageConfig, state.packetGrid);
      this.cachedStageNumber = state.stageIndex;
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. 背景フロア
    this.drawRoomFloorBackground(ctx, state.stageConfig);

    // 2. 机外へ落下中の定規
    for (const ruler of state.rulers) {
      if (ruler.position3D.z < -0.25) {
        this.drawRuler25D(ctx, ruler);
      }
    }

    // 3. 机サーフェス
    this.drawDeskBody(ctx, state.stageConfig);

    // 4. 空間パケット動的環境レイヤー（結露水膜・陽だまりサーマル・横風空気線）
    ctx.save();
    this.clipToDeskBounds(ctx, state.stageConfig);
    this.drawDynamicCondensationLayer(ctx, state.packetGrid);
    this.drawSunbeamThermalLayer(ctx, state.stageConfig);
    this.drawWindStreamLayer(ctx, state.stageConfig, state.packetGrid, dt);
    ctx.restore();

    // 5. エフェクト背面
    this.drawEffects(ctx, state, 'under');

    // 6. Zソート済みの定規＆立体障害物
    this.drawSortedEntitiesOnDesk(ctx, state);

    // 7. エフェクト前面
    this.drawEffects(ctx, state, 'over');

    // 8. 押し付けテンションガイド
    if (state.activeModal === 'NONE') {
      this.drawTensionGuide(ctx, state.cursorState);
    }

    // 9. フローティング特徴説明カード（オブジェクト＆空間環境ホバー/ピン表示）
    if (state.activeCallouts.length > 0 && state.activeModal === 'NONE') {
      this.drawFloatingCallouts(ctx, state.activeCallouts, state.showAllCallouts);
    }

    // 10. 上部HUDバー・勝敗リザルト＆ポイント増減バッジ
    this.drawTopHudAndResultBanner(ctx, state);

    // 11. アクティブモーダル（図解チュートリアル＆創発現象 / ショップ＆装備 / ステージ選択）
    if (state.activeModal === 'TUTORIAL') {
      this.drawTutorialModal(ctx, state);
    } else if (state.activeModal === 'SHOP') {
      this.drawShopModal(ctx, state);
    } else if (state.activeModal === 'STAGE_SELECT') {
      this.drawStageSelectModal(ctx, state);
    }

    // 12. 最前面：装備中の「鉛筆 × 鉛筆キャップ」カスタムカーソル
    this.drawPencilCapCursor(ctx, state.cursorState, state.activeModal !== 'NONE');

    ctx.restore();
  }

  // =========================================================================
  // 机・空間パケット環境・定規・障害物の 2.5D 描画
  // =========================================================================

  private bakeDeskSurface(stage: StageConfig, grid: SpatialPacketGrid): void {
    const wPx = Math.max(64, Math.round(stage.deskWidth * this.pxPerCm));
    const hPx = Math.max(64, Math.round(stage.deskHeight * this.pxPerCm));
    const off = document.createElement('canvas');
    off.width = wPx;
    off.height = hPx;
    const octx = off.getContext('2d')!;

    const grad = octx.createLinearGradient(0, 0, wPx, hPx);
    if (stage.theme === 'stainless_steel') {
      grad.addColorStop(0, '#cfd6df');
      grad.addColorStop(0.48, '#e5ebf2');
      grad.addColorStop(1, '#b4becb');
    } else if (stage.theme === 'sunset_arena') {
      grad.addColorStop(0, '#c78146');
      grad.addColorStop(0.55, '#b36b34');
      grad.addColorStop(1, '#8d4f24');
    } else if (stage.theme === 'window_breeze') {
      grad.addColorStop(0, '#c89b68');
      grad.addColorStop(1, '#aa7d4c');
    } else {
      grad.addColorStop(0, '#cfa069');
      grad.addColorStop(0.5, '#c29158');
      grad.addColorStop(1, '#ab7b45');
    }
    octx.fillStyle = grad;
    octx.fillRect(0, 0, wPx, hPx);

    if (stage.theme === 'stainless_steel') {
      octx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      octx.lineWidth = 1;
      for (let y = 2; y < hPx; y += 3) {
        octx.beginPath();
        octx.moveTo(0, y);
        octx.lineTo(wPx, y);
        octx.stroke();
      }
      const specGrad = octx.createLinearGradient(0, 0, wPx * 0.8, hPx);
      specGrad.addColorStop(0.25, 'rgba(255,255,255,0)');
      specGrad.addColorStop(0.45, 'rgba(255,255,255,0.34)');
      specGrad.addColorStop(0.62, 'rgba(255,255,255,0)');
      octx.fillStyle = specGrad;
      octx.fillRect(0, 0, wPx, hPx);
    } else {
      for (let i = 0; i < 68; i++) {
        const yBase = (i / 68) * hPx;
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
        const g = grid.gloss[idx];
        const rough = grid.roughness[idx];
        const px = c * cellW;
        const py = (grid.rows - 1 - r) * cellH;

        if (g > 0.76) {
          octx.fillStyle = `rgba(255, 255, 255, ${(g - 0.72) * 0.24})`;
          octx.fillRect(px, py, cellW * 2.1, cellH * 2.1);
        }
        if (rough > 0.34) {
          octx.fillStyle = `rgba(48, 30, 14, ${(rough - 0.3) * 0.26})`;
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
      octx.strokeStyle = stage.theme === 'stainless_steel' ? 'rgba(52, 62, 76, 0.78)' : 'rgba(64, 36, 14, 0.78)';
      octx.lineWidth = Math.max(2.5, sc.width * this.pxPerCm * 0.65);
      octx.beginPath();
      octx.moveTo(sx, sy);
      octx.lineTo(ex, ey);
      octx.stroke();

      octx.strokeStyle = 'rgba(255, 245, 225, 0.38)';
      octx.lineWidth = 1.3;
      octx.beginPath();
      octx.moveTo(sx + 1, sy + 1.8);
      octx.lineTo(ex + 1, ey + 1.8);
      octx.stroke();
    }

    octx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    octx.lineWidth = 3;
    octx.strokeRect(1.5, 1.5, wPx - 3, hPx - 3);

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
    if (stage.theme === 'sunset_arena') {
      bgGrad.addColorStop(0, '#2d211d');
      bgGrad.addColorStop(1, '#140f10');
    } else if (stage.theme === 'stainless_steel') {
      bgGrad.addColorStop(0, '#222832');
      bgGrad.addColorStop(1, '#10141a');
    } else {
      bgGrad.addColorStop(0, '#262930');
      bgGrad.addColorStop(1, '#12151a');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.viewportW, this.viewportH);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    const gridStep = 48;
    for (let x = 0; x < this.viewportW; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.viewportH);
      ctx.stroke();
    }
    for (let y = 0; y < this.viewportH; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.viewportW, y);
      ctx.stroke();
    }
  }

  private drawDeskBody(ctx: CanvasRenderingContext2D, stage: StageConfig): void {
    const wPx = stage.deskWidth * this.pxPerCm;
    const hPx = stage.deskHeight * this.pxPerCm;
    const left = this.centerX - wPx * 0.5;
    const top = this.centerY - hPx * 0.5;
    const r = 10;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
    ctx.shadowBlur = 38;
    ctx.shadowOffsetY = 20;
    ctx.fillStyle = stage.theme === 'stainless_steel' ? '#6c7684' : '#5e3c1e';
    this.roundRectPath(ctx, left, top, wPx, hPx + 10, r);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = stage.theme === 'stainless_steel' ? '#7a8594' : '#6e4725';
    this.roundRectPath(ctx, left, top + 8, wPx, hPx, r);
    ctx.fill();

    ctx.save();
    this.roundRectPath(ctx, left, top, wPx, hPx, r);
    ctx.clip();
    if (this.deskSurfaceCanvas) {
      ctx.drawImage(this.deskSurfaceCanvas, left, top, wPx, hPx);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    this.roundRectPath(ctx, left, top, wPx, hPx, r);
    ctx.stroke();
  }

  private clipToDeskBounds(ctx: CanvasRenderingContext2D, stage: StageConfig): void {
    const wPx = stage.deskWidth * this.pxPerCm;
    const hPx = stage.deskHeight * this.pxPerCm;
    this.roundRectPath(ctx, this.centerX - wPx * 0.5, this.centerY - hPx * 0.5, wPx, hPx, 10);
    ctx.clip();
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

          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(scr.x - dropR * 0.3, scr.y - dropR * 0.3, dropR * 0.32, 0, Math.PI * 2);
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
      ctx.rotate(-sun.angleRad);
      ctx.scale(1, ry / Math.max(1, rx));

      const pulse = 1 + Math.sin(this.animClock * 2.2) * 0.03;
      const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx * 1.15 * pulse);
      g.addColorStop(0, `rgba(255, 244, 185, ${0.34 * sun.intensity})`);
      g.addColorStop(0.65, `rgba(255, 224, 130, ${0.18 * sun.intensity})`);
      g.addColorStop(1, 'rgba(255, 210, 100, 0)');

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx * 1.15 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      for (let i = 0; i < 10; i++) {
        const phase = (this.animClock * 0.55 + i * 0.37) % 1;
        const angle = i * 2.399;
        const dist = (0.2 + (i % 4) * 0.2) * rx * 0.7;
        const px = scr.x + Math.cos(angle) * dist;
        const py = scr.y + Math.sin(angle) * (dist * 0.6) - phase * 22;
        const alpha = Math.sin(phase * Math.PI) * 0.65;

        ctx.fillStyle = `rgba(255, 250, 210, ${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.5 + (1 - phase) * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawWindStreamLayer(
    ctx: CanvasRenderingContext2D,
    stage: StageConfig,
    grid: SpatialPacketGrid,
    dt: number
  ): void {
    const baseMag = Math.hypot(stage.baseWind.x, stage.baseWind.y);
    if (baseMag < 0.08) return;

    ctx.lineCap = 'round';
    for (const wp of this.windParticles) {
      wp.life += dt;
      if (
        wp.life >= wp.maxLife ||
        Math.abs(wp.x) > stage.deskWidth * 0.52 ||
        Math.abs(wp.y) > stage.deskHeight * 0.52
      ) {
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

  private drawSortedEntitiesOnDesk(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    type SortableItem =
      | { kind: 'ruler'; z: number; data: RulerRenderState }
      | { kind: 'obstacle'; z: number; data: ObstacleRenderState };

    const items: SortableItem[] = [];
    for (const r of state.rulers) {
      if (r.position3D.z >= -0.25) {
        items.push({ kind: 'ruler', z: r.position3D.z, data: r });
      }
    }
    for (const o of state.obstacles) {
      items.push({ kind: 'obstacle', z: o.position3D.z, data: o });
    }

    items.sort((a, b) => a.z - b.z);

    for (const item of items) {
      if (item.kind === 'ruler') {
        this.drawRuler25D(ctx, item.data);
      } else {
        this.drawObstacle25D(ctx, item.data);
      }
    }
  }

  private drawRuler25D(ctx: CanvasRenderingContext2D, ruler: RulerRenderState): void {
    const { spec, position3D, rotation3D, bendState, fallAnimProgress } = ruler;
    const scr = this.worldToScreen(position3D.x, position3D.y);

    const heightAboveDesk = Math.max(0, position3D.z - spec.thickness * 0.5);
    const perspScale =
      fallAnimProgress > 0
        ? Math.max(0.28, 1 - fallAnimProgress * 0.62)
        : 1 + Math.min(0.26, heightAboveDesk * 0.045);

    const shadowDist = 3 + heightAboveDesk * 5.2;
    const shadowBlur = 4 + heightAboveDesk * 6.5;

    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate(-rotation3D.yaw + fallAnimProgress * 0.85);
    ctx.scale(
      perspScale * Math.max(0.55, Math.cos(rotation3D.pitch * 0.8)),
      perspScale * Math.max(0.55, Math.cos(rotation3D.roll * 0.8))
    );

    if (fallAnimProgress < 0.85) {
      ctx.save();
      ctx.translate(shadowDist * 0.65, shadowDist);
      ctx.shadowColor = `rgba(0, 0, 0, ${Math.max(0.12, 0.42 - heightAboveDesk * 0.05)})`;
      ctx.shadowBlur = shadowBlur;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
      ctx.fill();
      ctx.restore();
    }

    const thicknessPx = Math.max(2.0, spec.thickness * this.pxPerCm * 0.85);
    ctx.save();
    ctx.translate(0, thicknessPx);
    ctx.fillStyle = 'rgba(20, 35, 52, 0.45)';
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = rotation3D.isFlipped ? spec.palette.fillFlippedRgba : spec.palette.fillRgba;
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.fill();

    ctx.save();
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.clip();

    const halfW = spec.length * 0.5 * this.pxPerCm;
    const topEdgeY = -spec.width * 0.5 * this.pxPerCm;

    // 竹製木目テクスチャ / カーボン綾織りテクスチャ
    if (spec.palette.isWoodGrain) {
      ctx.strokeStyle = 'rgba(135, 92, 42, 0.25)';
      ctx.lineWidth = 1.2;
      for (let y = -16; y <= 16; y += 4) {
        ctx.beginPath();
        ctx.moveTo(-halfW, y);
        ctx.lineTo(halfW, y);
        ctx.stroke();
      }
    } else if (spec.palette.isCarbonWeave) {
      ctx.fillStyle = 'rgba(72, 92, 118, 0.34)';
      const step = 6;
      for (let x = -halfW; x < halfW; x += step) {
        for (let y = -20; y < 20; y += step) {
          if ((Math.floor(x / step) + Math.floor(y / step)) % 2 === 0) {
            ctx.fillRect(x, y, step * 0.8, step * 0.8);
          }
        }
      }
    }

    ctx.fillStyle = spec.palette.bevelHighlight;
    ctx.fillRect(-halfW - 10, topEdgeY - 2, halfW * 2 + 20, Math.max(4, this.pxPerCm * 0.42));

    if (spec.palette.hasRubberStrip) {
      ctx.fillStyle = 'rgba(36, 42, 52, 0.78)';
      ctx.fillRect(-halfW * 0.88, -this.pxPerCm * 0.35, halfW * 1.76, this.pxPerCm * 0.7);
    }

    if (spec.shapeKind === 'triangle') {
      ctx.strokeStyle = spec.palette.strokeColor;
      ctx.lineWidth = 1.5;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.moveTo(-2.6 * this.pxPerCm, 0.2 * this.pxPerCm);
      ctx.lineTo(3.2 * this.pxPerCm, 0.2 * this.pxPerCm);
      ctx.lineTo(-2.6 * this.pxPerCm, -2.8 * this.pxPerCm);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    this.drawRulerScaleTicks(ctx, ruler);

    if (ruler.packetContactSummary.airRatio > 0.35) {
      ctx.fillStyle = `rgba(220, 250, 255, ${ruler.packetContactSummary.airRatio * 0.22})`;
      ctx.fillRect(-halfW - 10, -halfW, halfW * 2 + 20, halfW * 2);
    }
    ctx.restore();

    ctx.strokeStyle = spec.palette.strokeColor;
    ctx.lineWidth = 1.9;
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
        const midX = (ax + nx) * 0.5 + bx;
        const midY = (ay + ny) * 0.5 + by;
        ctx.quadraticCurveTo(midX, midY, nx, ny);
      } else {
        ctx.lineTo(nx, ny);
      }
    }
    ctx.closePath();
  }

  private drawRulerScaleTicks(ctx: CanvasRenderingContext2D, ruler: RulerRenderState): void {
    const { spec, rotation3D, bendState } = ruler;
    ctx.strokeStyle = spec.palette.markingColor;
    ctx.globalAlpha = rotation3D.isFlipped ? 0.38 : 0.88;
    ctx.lineWidth = 1.1;

    if (spec.shapeKind === 'semicircle') {
      const radPx = 6.6 * this.pxPerCm;
      const centerOffsetY = 6.8 * 0.42 * this.pxPerCm;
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

    const startCm = spec.shapeKind === 'triangle' ? -4.8 : -7.5;
    const endCm = spec.shapeKind === 'triangle' ? 8.8 : 7.5;
    const edgeYCm = spec.shapeKind === 'triangle' ? -3.0 : spec.width * 0.5;
    const dirSign = spec.shapeKind === 'triangle' ? -1 : 1;

    const bendAmpPx = bendState.bendRatio * spec.maxBendVisual * 26.0 * (this.pxPerCm / 10);
    const span = endCm - startCm;

    const totalMm = Math.floor(span * 10);
    for (let mm = 0; mm <= totalMm; mm += 2) {
      const xCm = startCm + mm * 0.1;
      const normT = (xCm - startCm) / span;
      const archOffset = 4 * normT * (1 - normT) * bendAmpPx * bendState.bendDirLocal.y;

      const xPx = xCm * this.pxPerCm;
      const baseYPx = -edgeYCm * this.pxPerCm + archOffset;
      const tickLen =
        mm % 10 === 0
          ? this.pxPerCm * 0.62
          : mm % 5 === 0
            ? this.pxPerCm * 0.42
            : this.pxPerCm * 0.24;

      ctx.beginPath();
      ctx.moveTo(xPx, baseYPx);
      ctx.lineTo(xPx, baseYPx + dirSign * tickLen);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
  }

  private drawObstacle25D(ctx: CanvasRenderingContext2D, obs: ObstacleRenderState): void {
    const scr = this.worldToScreen(obs.position3D.x, obs.position3D.y);

    if (obs.kind === 'water_bottle') {
      const rPx = (obs.radius ?? 3.6) * this.pxPerCm;
      ctx.save();
      ctx.translate(scr.x, scr.y);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.arc(8, 12, rPx * 1.04, 0, Math.PI * 2);
      ctx.fill();

      const bGrad = ctx.createRadialGradient(-rPx * 0.3, -rPx * 0.3, rPx * 0.15, 0, 0, rPx);
      bGrad.addColorStop(0, '#a8e4ff');
      bGrad.addColorStop(0.55, '#3b8ec2');
      bGrad.addColorStop(1, '#1d4f73');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rPx, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(235, 250, 255, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-2, -3, rPx * 0.68, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(230, 252, 255, 0.9)';
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * rPx * 0.82, Math.sin(a) * rPx * 0.82, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const wPx = (obs.sizeX ?? 5.4) * this.pxPerCm;
    const hPx = (obs.sizeY ?? 2.5) * this.pxPerCm;
    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate(-obs.yaw);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    this.roundRectPath(ctx, -wPx * 0.5 + 4, -hPx * 0.5 + 6, wPx, hPx, 4);
    ctx.fill();

    ctx.fillStyle = '#f5f6f8';
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 4);
    ctx.fill();

    ctx.fillStyle = '#2568c9';
    ctx.fillRect(-wPx * 0.28, -hPx * 0.5, wPx * 0.68, hPx);
    ctx.fillStyle = '#1d222b';
    ctx.fillRect(-wPx * 0.28, -hPx * 0.14, wPx * 0.68, hPx * 0.28);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.2;
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 4);
    ctx.stroke();
    ctx.restore();
  }

  private drawEffects(ctx: CanvasRenderingContext2D, state: GameBattleUiState, layer: 'under' | 'over'): void {
    for (const ef of state.effects) {
      const isUnder = ef.kind === 'air_trail' || ef.kind === 'snap_ring';
      if ((layer === 'under') !== isUnder) continue;

      const t = ef.age / ef.maxAge;
      const alpha = Math.max(0, 1 - t);
      const scr = this.worldToScreen(ef.x, ef.y);

      ctx.save();
      ctx.globalAlpha = alpha;
      if (ef.kind === 'snap_ring') {
        const ringR = (1.2 + t * ef.radius * 2.2) * this.pxPerCm;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 2.4 * (1 - t * 0.6);
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const rPx = Math.max(1.5, ef.radius * this.pxPerCm * (ef.kind === 'air_trail' ? 1 - t * 0.5 : 1));
        ctx.fillStyle = ef.color;
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, rPx, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // テンションライン ＆ 装備反映カスタム鉛筆・キャップカーソル描画
  // =========================================================================

  private drawTensionGuide(ctx: CanvasRenderingContext2D, cursor: PencilCursorRenderState): void {
    if (!cursor.isPressed || !cursor.activeAnchorWorld || !cursor.launchDirWorld) return;

    const anchorScr = this.worldToScreen(cursor.activeAnchorWorld.x, cursor.activeAnchorWorld.y);
    const capScr = this.worldToScreen(cursor.worldPos.x, cursor.worldPos.y);

    const tension = Math.min(1, Math.max(cursor.chargeRatio, cursor.edgeProximityRatio * 0.85));
    const hue = cursor.capSpec.style.isRainbowTension
      ? Math.round((this.animClock * 220) % 360)
      : Math.max(0, Math.round((1 - tension) * 125));
    const color = `hsl(${hue}, 95%, 60%)`;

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
    const arrowLenPx = (4.2 + cursor.chargeRatio * 14.5) * guideScale * this.pxPerCm;
    const endX = anchorScr.x + cursor.launchDirWorld.x * arrowLenPx;
    const endY = anchorScr.y - cursor.launchDirWorld.y * arrowLenPx;

    const grad = ctx.createLinearGradient(anchorScr.x, anchorScr.y, endX, endY);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(anchorScr.x, anchorScr.y);
    ctx.lineTo(endX, endY);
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

    const hoverHeight = cursor.isPressed ? 2 : isOverModal ? 6 : 11;
    const pStyle = cursor.pencilSpec.style;
    const cStyle = cursor.capSpec.style;

    ctx.save();
    ctx.translate(pos.x, pos.y);

    // 影
    ctx.save();
    ctx.translate(hoverHeight * 0.7, hoverHeight);
    ctx.rotate(-0.68);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    this.roundRectPath(ctx, -3, -6, 98, 12, 4);
    ctx.fill();
    ctx.restore();

    ctx.rotate(-0.68);
    const pressScale = cursor.isPressed ? 0.96 : 1.0;
    ctx.scale(pressScale, pressScale);

    // 1. 鉛筆軸描画（装備中の鉛筆カラー・赤青ツートン・製図シャーペン対応）
    if (pStyle.bodySecondary) {
      ctx.fillStyle = pStyle.bodyMain;
      ctx.fillRect(28, -6.5, 38, 13);
      ctx.fillStyle = pStyle.bodySecondary;
      ctx.fillRect(66, -6.5, 38, 13);
    } else {
      ctx.fillStyle = pStyle.bodyMain;
      ctx.fillRect(28, -6.5, 76, 13);
      ctx.fillStyle = pStyle.bodyHighlight;
      ctx.fillRect(28, -2.5, 76, 5);
      ctx.fillStyle = pStyle.bodyShadow;
      ctx.fillRect(28, 2.5, 76, 4);
    }

    if (pStyle.isMechanical) {
      // 製図シャーペンの金属ローレットグリップ模様
      ctx.fillStyle = '#8d99ae';
      ctx.fillRect(28, -6.5, 22, 13);
      ctx.strokeStyle = 'rgba(20,25,32,0.45)';
      ctx.lineWidth = 1;
      for (let gx = 30; gx <= 48; gx += 3) {
        ctx.beginPath();
        ctx.moveTo(gx, -6.5);
        ctx.lineTo(gx, 6.5);
        ctx.stroke();
      }
    }

    ctx.fillStyle = pStyle.ferruleColor;
    ctx.fillRect(102, -6.5, 7, 13);
    ctx.fillStyle = pStyle.eraserColor;
    this.roundRectPath(ctx, 108, -6.2, 8, 12.4, 3);
    ctx.fill();

    // 2. 削り木軸（または金属口金）＆芯
    ctx.fillStyle = pStyle.isMechanical ? '#b8c4d4' : '#e8c79e';
    ctx.beginPath();
    ctx.moveTo(28, -6.2);
    ctx.lineTo(8, -1.5);
    ctx.lineTo(8, 1.5);
    ctx.lineTo(28, 6.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#2a2d34';
    ctx.beginPath();
    ctx.moveTo(13, -2.5);
    ctx.lineTo(5, 0);
    ctx.lineTo(13, 2.5);
    ctx.closePath();
    ctx.fill();

    // 3. 装備中の鉛筆キャップ描画
    const capTint = cursor.isCpuVirtualCap ? 'rgba(255, 165, 110, 0.58)' : cStyle.fillRgba;
    const capStroke = cursor.isCpuVirtualCap ? 'rgba(255, 225, 200, 0.92)' : cStyle.strokeColor;

    ctx.fillStyle = capTint;
    ctx.strokeStyle = capStroke;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -4.2);
    ctx.lineTo(36, -8.2);
    ctx.lineTo(36, 8.2);
    ctx.lineTo(0, 4.2);
    ctx.arc(0, 0, 4.2, Math.PI * 0.5, -Math.PI * 0.5, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = cStyle.ribColor;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(3, -2.6);
    ctx.lineTo(34, -5.4);
    ctx.stroke();

    ctx.restore();
  }

  // =========================================================================
  // フローティング特徴説明カード（オブジェクト＆空間環境ホバー/ピン表示）
  // =========================================================================

  private drawFloatingCallouts(
    ctx: CanvasRenderingContext2D,
    callouts: ReadonlyArray<FloatingCalloutItem>,
    isPinnedMode: boolean
  ): void {
    callouts.forEach((item, idx) => {
      const target = this.worldToScreen(item.targetWorld.x, item.targetWorld.y);
      const cardW = isPinnedMode ? 236 : 272;
      const lines = this.wrapText(ctx, item.summary, cardW - 22, '12px system-ui, sans-serif');
      const cardH = 36 + lines.length * 16;

      // 画面外にはみ出さないカード配置オフセットを自動決定
      const sideX = target.x > this.viewportW * 0.55 ? -cardW - 26 : 26;
      const sideY = target.y < 160 ? 22 : isPinnedMode ? ((idx % 2 === 0 ? -1 : 1) * 34 - cardH * 0.5) : -cardH - 20;

      const cardX = Math.max(12, Math.min(this.viewportW - cardW - 12, target.x + sideX));
      const cardY = Math.max(66, Math.min(this.viewportH - cardH - 12, target.y + sideY));

      ctx.save();

      // 対象地点のパルスリング＆引き出し線
      ctx.strokeStyle = item.accentColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(target.x, target.y, 6 + Math.sin(this.animClock * 5) * 1.5, 0, Math.PI * 2);
      ctx.stroke();

      const anchorCornerX = cardX + (target.x > cardX + cardW * 0.5 ? cardW : 0);
      const anchorCornerY = cardY + cardH * 0.5;
      ctx.beginPath();
      ctx.moveTo(target.x, target.y);
      ctx.lineTo(anchorCornerX, anchorCornerY);
      ctx.stroke();

      // 半透明フローティングカード本体
      ctx.fillStyle = 'rgba(13, 18, 27, 0.90)';
      ctx.strokeStyle = item.accentColor;
      ctx.lineWidth = 1.4;
      this.roundRectPath(ctx, cardX, cardY, cardW, cardH, 10);
      ctx.fill();
      ctx.stroke();

      // タイトル
      ctx.fillStyle = '#f2f7ff';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.title, cardX + 11, cardY + 17);

      // バッジピル
      ctx.font = '600 10.5px system-ui, sans-serif';
      const badgeW = ctx.measureText(item.badge).width + 12;
      const badgeX = cardX + cardW - badgeW - 9;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      this.roundRectPath(ctx, badgeX, cardY + 8, badgeW, 18, 9);
      ctx.fill();
      ctx.fillStyle = item.accentColor;
      ctx.textAlign = 'center';
      ctx.fillText(item.badge, badgeX + badgeW * 0.5, cardY + 17.5);

      // 特徴説明文
      ctx.fillStyle = 'rgba(218, 232, 248, 0.92)';
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      lines.forEach((ln, li) => {
        ctx.fillText(ln, cardX + 11, cardY + 38 + li * 16);
      });

      ctx.restore();
    });
  }

  // =========================================================================
  // 上部 HUD バー・ポイント表示・リザルト演出
  // =========================================================================

  private drawTopHudAndResultBanner(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    const topY = 12;
    const h = 40;

    // 1. 左上：所持ポイント表示 ＋ [SHOP / 装備] ＋ [STAGES]
    const ptText = `★ ${state.playerProfile.points.toLocaleString()} PT`;
    ctx.font = '700 14px system-ui, sans-serif';
    const ptW = Math.max(108, ctx.measureText(ptText).width + 28);
    this.drawHudPill(ctx, 14, topY, ptW, h, 'rgba(18, 26, 38, 0.86)', '#ffd55e');
    ctx.fillStyle = '#ffe074';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ptText, 14 + ptW * 0.5, topY + h * 0.5 + 0.5);

    // ポイント増減フローティング演出
    if (state.lastPointDelta.reason && state.lastPointDelta.ageSec < 2.6) {
      const a = Math.max(0, 1 - state.lastPointDelta.ageSec / 2.6);
      const isGain = state.lastPointDelta.delta >= 0 && state.lastPointDelta.reason === 'WIN';
      const sign = state.lastPointDelta.delta > 0 ? '+' : '';
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = isGain ? '#5ce8a8' : '#ff7676';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        `${sign}${state.lastPointDelta.delta} PT`,
        20,
        topY + h + 16 - state.lastPointDelta.ageSec * 6
      );
      ctx.restore();
    }

    const shopX = 14 + ptW + 8;
    const shopW = 122;
    this.drawHudButton(
      ctx,
      shopX,
      topY,
      shopW,
      h,
      '🛒 SHOP・装備',
      state.activeModal === 'SHOP',
      '#58c4ff',
      { type: 'OPEN_MODAL', modal: 'SHOP' }
    );

    const stgBtnX = shopX + shopW + 8;
    const stgBtnW = 108;
    this.drawHudButton(
      ctx,
      stgBtnX,
      topY,
      stgBtnW,
      h,
      '🗺 ステージ',
      state.activeModal === 'STAGE_SELECT',
      '#7be0b8',
      { type: 'OPEN_MODAL', modal: 'STAGE_SELECT' }
    );

    // 2. 中央：ステージ情報 ＆ 難易度 ＆ 勝敗ポイントレート
    const centerW = Math.min(360, Math.max(250, this.viewportW - 690));
    const centerX = this.viewportW * 0.5 - centerW * 0.5;
    if (centerX > stgBtnX + stgBtnW + 10) {
      this.drawHudPill(ctx, centerX, topY, centerW, h, 'rgba(15, 21, 30, 0.84)', 'rgba(255,255,255,0.18)');

      const isPlayerTurn = state.activeActor === 'PLAYER';
      ctx.fillStyle = isPlayerTurn ? '#48b8ff' : '#ff8c42';
      this.roundRectPath(ctx, centerX + 12, topY + 12, 22, 16, 4);
      ctx.fill();

      const stars = '★'.repeat(state.stageConfig.difficultyStars) + '☆'.repeat(5 - state.stageConfig.difficultyStars);
      ctx.fillStyle = '#f0f6ff';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        `Stage ${state.stageIndex}/${state.totalStages}  ${state.stageConfig.title}`,
        centerX + 42,
        topY + 14
      );

      ctx.fillStyle = '#ffd666';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(
        `${stars}   勝 +${state.stageConfig.rewardPoints}PT / 敗 -${state.stageConfig.penaltyPoints}PT`,
        centerX + 42,
        topY + 29
      );
    }

    // 3. 右上：[i 特徴] ＋ [? 遊び方・現象] ＋ [ミュート]
    const muteX = this.viewportW - 54;
    this.drawMuteButton(ctx, muteX, topY, 40, state.isMuted);
    this.registerUiRegion(muteX, topY, 40, 40, { type: 'TOGGLE_MUTE' });

    const helpW = 114;
    const helpX = muteX - helpW - 8;
    this.drawHudButton(
      ctx,
      helpX,
      topY,
      helpW,
      h,
      '？ 図解ガイド',
      state.activeModal === 'TUTORIAL',
      '#ffd166',
      { type: 'OPEN_MODAL', modal: 'TUTORIAL' }
    );

    const infoW = 92;
    const infoX = helpX - infoW - 8;
    this.drawHudButton(
      ctx,
      infoX,
      topY,
      infoW,
      h,
      'ℹ 特徴表示',
      state.showAllCallouts,
      '#80e5ff',
      { type: 'TOGGLE_CALLOUTS' }
    );

    // 4. ステージ勝敗オーバーレイバッジ（獲得・喪失ポイント表示付き）
    if (
      state.activeModal === 'NONE' &&
      (state.turnPhase === 'STAGE_CLEAR' || state.turnPhase === 'STAGE_FAIL' || state.turnPhase === 'ALL_CLEAR')
    ) {
      const pop = Math.min(1, state.bannerProgress);
      const bx = this.viewportW * 0.5;
      const by = this.viewportH * 0.5;
      const bw = 300;
      const bh = 128;

      ctx.save();
      ctx.globalAlpha = pop;
      ctx.fillStyle = state.turnPhase === 'STAGE_FAIL' ? 'rgba(34, 18, 22, 0.92)' : 'rgba(14, 28, 40, 0.92)';
      ctx.strokeStyle =
        state.turnPhase === 'STAGE_FAIL'
          ? '#ff6b6b'
          : state.turnPhase === 'ALL_CLEAR'
            ? '#ffd452'
            : '#52e5a8';
      ctx.lineWidth = 3;
      this.roundRectPath(ctx, bx - bw * 0.5, by - bh * 0.5, bw, bh, 18);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 24px system-ui, sans-serif';
      ctx.fillStyle =
        state.turnPhase === 'STAGE_FAIL'
          ? '#ff8585'
          : state.turnPhase === 'ALL_CLEAR'
            ? '#ffe066'
            : '#62f0b5';

      const headline =
        state.turnPhase === 'ALL_CLEAR'
          ? '👑 ALL 15 STAGES CLEAR!'
          : state.turnPhase === 'STAGE_CLEAR'
            ? '✓ STAGE CLEAR!'
            : '↺ FALL OUT...';
      ctx.fillText(headline, bx, by - 22);

      const delta = state.lastPointDelta.delta;
      const ptLine =
        state.turnPhase === 'STAGE_FAIL'
          ? `敗北ペナルティ: ${delta} PT (現在 ${state.playerProfile.points} PT)`
          : `勝利ボーナス: +${delta} PT! (現在 ${state.playerProfile.points} PT)`;

      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = '#eef6ff';
      ctx.fillText(ptLine, bx, by + 16);

      if (state.turnPhase === 'ALL_CLEAR') {
        ctx.font = '12.5px system-ui, sans-serif';
        ctx.fillStyle = '#b8d4f0';
        ctx.fillText('クリックでステージ選択を開きます', bx, by + 44);
      }
      ctx.restore();
    }
  }

  private drawHudPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    stroke: string
  ): void {
    ctx.save();
    ctx.fillStyle = bg;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.3;
    this.roundRectPath(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawHudButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    isActive: boolean,
    accent: string,
    action: UiActionPayload
  ): void {
    ctx.save();
    ctx.fillStyle = isActive ? 'rgba(42, 88, 128, 0.92)' : 'rgba(16, 22, 32, 0.84)';
    ctx.strokeStyle = isActive ? accent : 'rgba(255, 255, 255, 0.20)';
    ctx.lineWidth = isActive ? 1.8 : 1.2;
    this.roundRectPath(ctx, x, y, w, h, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isActive ? '#ffffff' : '#dceaff';
    ctx.font = '700 12.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
    ctx.restore();

    this.registerUiRegion(x, y, w, h, action);
  }

  private drawMuteButton(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, isMuted: boolean): void {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 22, 32, 0.84)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.lineWidth = 1.2;
    this.roundRectPath(ctx, x, y, size, size, 11);
    ctx.fill();
    ctx.stroke();

    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    ctx.fillStyle = isMuted ? '#ff7070' : '#eaf3ff';
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 4);
    ctx.lineTo(cx - 3, cy - 4);
    ctx.lineTo(cx + 2, cy - 8);
    ctx.lineTo(cx + 2, cy + 8);
    ctx.lineTo(cx - 3, cy + 4);
    ctx.lineTo(cx - 8, cy + 4);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = isMuted ? '#ff7070' : '#eaf3ff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    if (isMuted) {
      ctx.beginPath();
      ctx.moveTo(cx + 5, cy - 4);
      ctx.lineTo(cx + 11, cy + 4);
      ctx.moveTo(cx + 11, cy - 4);
      ctx.lineTo(cx + 5, cy + 4);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx + 2, cy, 5, -0.7, 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 2, cy, 8.5, -0.7, 0.7);
      ctx.stroke();
    }
    ctx.restore();
  }

  // =========================================================================
  // 図解チュートリアル ＆ 創発する4つの空間物理現象ガイドモーダル
  // =========================================================================

  private drawTutorialModal(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    const mw = Math.min(880, this.viewportW - 36);
    const mh = Math.min(540, this.viewportH - 80);
    const mx = (this.viewportW - mw) * 0.5;
    const my = (this.viewportH - mh) * 0.5 + 14;

    this.drawModalBackdropAndFrame(ctx, mx, my, mw, mh, 'RULER FLICK 図解ガイド');

    // タブ切替ボタン
    const tabW = 240;
    const tabH = 36;
    const tabY = my + 52;
    this.drawHudButton(
      ctx,
      mx + mw * 0.5 - tabW - 8,
      tabY,
      tabW,
      tabH,
      '① 操作方法（3ステップ図解）',
      state.tutorialTab === 'CONTROLS',
      '#58c4ff',
      { type: 'SET_TUTORIAL_TAB', tab: 'CONTROLS' }
    );
    this.drawHudButton(
      ctx,
      mx + mw * 0.5 + 8,
      tabY,
      tabW,
      tabH,
      '② 創発する4つの空間物理現象',
      state.tutorialTab === 'PHENOMENA',
      '#ffd166',
      { type: 'SET_TUTORIAL_TAB', tab: 'PHENOMENA' }
    );

    if (state.tutorialTab === 'CONTROLS') {
      this.drawControlsDiagramTab(ctx, mx, tabY + 50, mw, mh - 156);
    } else {
      this.drawPhenomenaDiagramTab(ctx, mx, tabY + 50, mw, mh - 156);
    }

    // 下部アクションボタン
    const btnW = 220;
    const btnH = 40;
    const btnX = mx + (mw - btnW) * 0.5;
    const btnY = my + mh - 52;
    if (state.tutorialTab === 'CONTROLS') {
      this.drawHudButton(ctx, btnX - 120, btnY, 220, btnH, '次へ：創発物理現象を見る ➔', true, '#ffd166', {
        type: 'SET_TUTORIAL_TAB',
        tab: 'PHENOMENA'
      });
      this.drawHudButton(ctx, btnX + 120, btnY, 180, btnH, 'プレイ開始！', true, '#52e5a8', {
        type: 'CLOSE_MODAL'
      });
    } else {
      this.drawHudButton(ctx, btnX, btnY, btnW, btnH, '✓ 閉じてバトル開始！', true, '#52e5a8', {
        type: 'CLOSE_MODAL'
      });
    }
  }

  /**
   * Tab 1: 3ステップ操作図解イラスト描画
   */
  private drawControlsDiagramTab(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const pad = 20;
    const cardGap = 14;
    const cardW = (w - pad * 2 - cardGap * 2) / 3;
    const cardH = Math.max(210, h - 52);

    const steps = [
      {
        num: 'STEP 1',
        title: '定規を押さえる (PRESS)',
        desc: '自分の定規の上をえんぴつキャップでクリック！端を押さえるほど強いスピン回転がかかります。',
        accent: '#58c4ff'
      },
      {
        num: 'STEP 2',
        title: '引いてしならせる (BEND)',
        desc: '押したままドラッグすると定規が弓なりにしなり、弾性エネルギーと発射方向が決まります。',
        accent: '#ffd166'
      },
      {
        num: 'STEP 3',
        title: '縁越え発射 (EDGE-SNAP!)',
        desc: 'キャップが定規のエッジ（縁）を外へ越えた瞬間に「パシッ！」と弾き出し、敵を机から落とせば勝利！',
        accent: '#ff7575'
      }
    ];

    steps.forEach((st, idx) => {
      const cx = x + pad + idx * (cardW + cardGap);
      const cy = y;

      ctx.save();
      ctx.fillStyle = 'rgba(22, 30, 44, 0.92)';
      ctx.strokeStyle = st.accent;
      ctx.lineWidth = 1.4;
      this.roundRectPath(ctx, cx, cy, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      // 図解イラストキャンバス枠
      const figX = cx + 12;
      const figY = cy + 38;
      const figW = cardW - 24;
      const figH = 108;
      ctx.fillStyle = '#3b2c20';
      this.roundRectPath(ctx, figX, figY, figW, figH, 8);
      ctx.fill();

      const midX = figX + figW * 0.5;
      const midY = figY + figH * 0.55;

      if (idx === 0) {
        // STEP 1 図解：定規＋アンカー点＋端スピン矢印
        ctx.fillStyle = 'rgba(56, 168, 255, 0.65)';
        ctx.strokeStyle = '#bfe8ff';
        ctx.lineWidth = 1.5;
        this.roundRectPath(ctx, midX - 66, midY - 13, 132, 26, 3);
        ctx.fill();
        ctx.stroke();

        // 押し付けキャップ丸＋波紋
        ctx.strokeStyle = '#58c4ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(midX + 34, midY, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f5b82e';
        ctx.fillRect(midX + 38, midY - 22, 36, 7);

        // 回転矢印
        ctx.strokeStyle = '#80f5c4';
        ctx.beginPath();
        ctx.arc(midX + 34, midY - 2, 22, -2.5, -0.4);
        ctx.stroke();
      } else if (idx === 1) {
        // STEP 2 図解：弓なりベジェしなり＋緑→黄→赤テンション矢印
        ctx.fillStyle = 'rgba(56, 168, 255, 0.65)';
        ctx.strokeStyle = '#bfe8ff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(midX - 66, midY - 10);
        ctx.quadraticCurveTo(midX, midY + 12, midX + 66, midY - 10);
        ctx.lineTo(midX + 66, midY + 12);
        ctx.quadraticCurveTo(midX, midY + 32, midX - 66, midY + 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 引き点線と上向き発射矢印
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(midX, midY + 4);
        ctx.lineTo(midX, figY + 12);
        ctx.moveTo(midX - 7, figY + 20);
        ctx.lineTo(midX, figY + 12);
        ctx.lineTo(midX + 7, figY + 20);
        ctx.stroke();

        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(midX, midY + 4);
        ctx.lineTo(midX, midY + 36);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // STEP 3 図解：縁越えパシッ！発射＆敵落下
        ctx.fillStyle = 'rgba(255, 112, 48, 0.7)';
        this.roundRectPath(ctx, midX - 20, figY + 10, 74, 16, 3);
        ctx.fill();

        ctx.fillStyle = 'rgba(56, 168, 255, 0.75)';
        ctx.strokeStyle = '#d6f2ff';
        this.roundRectPath(ctx, midX - 52, midY - 18, 96, 22, 3);
        ctx.fill();
        ctx.stroke();

        // スナップ閃光スター
        ctx.strokeStyle = '#ff7575';
        ctx.lineWidth = 2;
        for (let a = 0; a < 6; a++) {
          const rad = (a * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(midX - 10 + Math.cos(rad) * 5, midY + 18 + Math.sin(rad) * 5);
          ctx.lineTo(midX - 10 + Math.cos(rad) * 13, midY + 18 + Math.sin(rad) * 13);
          ctx.stroke();
        }
      }

      // ステップ見出し
      ctx.fillStyle = st.accent;
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${st.num}  ${st.title}`, cx + 12, cy + 22);

      // 説明文
      ctx.fillStyle = '#dce8f8';
      const lines = this.wrapText(ctx, st.desc, cardW - 24, '12.5px system-ui, sans-serif');
      ctx.font = '12.5px system-ui, sans-serif';
      lines.forEach((ln, li) => {
        ctx.fillText(ln, cx + 12, figY + figH + 20 + li * 17);
      });
      ctx.restore();
    });

    // 下部ポイントシステム案内バー
    const barY = y + cardH + 10;
    ctx.fillStyle = 'rgba(255, 214, 102, 0.12)';
    ctx.strokeStyle = 'rgba(255, 214, 102, 0.45)';
    this.roundRectPath(ctx, x + pad, barY, w - pad * 2, 34, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe58f';
    ctx.font = '700 12.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      '💡 勝利でポイント獲得・敗北でポイント減少！ 貯めたPTで「SHOP・装備」から新しい定規・鉛筆・キャップを購入できます',
      x + w * 0.5,
      barY + 17.5
    );
  }

  /**
   * Tab 2: 創発する4つの空間物理現象の図解カード (2x2 グリッド)
   */
  private drawPhenomenaDiagramTab(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const pad = 20;
    const gapX = 14;
    const gapY = 12;
    const cw = (w - pad * 2 - gapX) * 0.5;
    const ch = (h - gapY - 6) * 0.5;

    const cards = [
      {
        title: '① 正圧エアクッション滑走 (Air-Cushion)',
        badge: '超低摩擦グライド',
        desc: 'ツヤのある机面へ水平・高速で飛び出すと、底面に圧縮空気の層が生まれエアホッケーのように「スーッ」と滑走します。',
        accent: '#58d5ff'
      },
      {
        title: '② 負圧ダウンフォース急停止 (Venturi Snap)',
        badge: '吸い付き急ブレーキ',
        desc: '彫刻刀の深い傷溝を跨いだ瞬間や臨界速度以下になると、空気が抜けて負圧に反転し「ピタッ！」と机に吸着停止します。',
        accent: '#ff8a65'
      },
      {
        title: '③ 風裏の結露・水膜吸着 (Condensation)',
        badge: '表面張力ロック',
        desc: '冷たい水筒が横風を遮る「風下」に微細な結露が発生。水の表面張力で定規が不動の要塞のように貼り付きます（超高速通過で乾燥）。',
        accent: '#7bf0ff'
      },
      {
        title: '④ 陽だまりサーマル (Sunbeam Lift)',
        badge: '上昇気流＆3D乗り上げ',
        desc: '窓から差し込む暖かい日光スポットでは微弱な上昇気流が発生。滑走距離が伸び、敵の定規の上へ立体的に乗り上げやすくなります。',
        accent: '#ffd966'
      }
    ];

    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = x + pad + col * (cw + gapX);
      const by = y + row * (ch + gapY);

      ctx.save();
      ctx.fillStyle = 'rgba(20, 28, 42, 0.94)';
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 1.4;
      this.roundRectPath(ctx, bx, by, cw, ch, 12);
      ctx.fill();
      ctx.stroke();

      // 左側ミニ図解ボックス
      const iconX = bx + 12;
      const iconY = by + 34;
      const iconW = 92;
      const iconH = ch - 46;
      ctx.fillStyle = '#2d2520';
      this.roundRectPath(ctx, iconX, iconY, iconW, iconH, 8);
      ctx.fill();

      const icx = iconX + iconW * 0.5;
      const icy = iconY + iconH * 0.5;

      if (idx === 0) {
        // エアクッション断面図解
        ctx.fillStyle = 'rgba(110, 225, 255, 0.35)';
        ctx.fillRect(iconX + 10, icy + 4, iconW - 20, 10);
        ctx.fillStyle = '#48b8ff';
        this.roundRectPath(ctx, iconX + 14, icy - 10, iconW - 28, 12, 3);
        ctx.fill();
        ctx.strokeStyle = '#bdf2ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(iconX + 8, icy + 9);
        ctx.lineTo(iconX + iconW - 8, icy + 9);
        ctx.stroke();
      } else if (idx === 1) {
        // 傷溝＋下向き負圧吸着矢印図解
        ctx.strokeStyle = '#5c3317';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(icx - 24, icy + 14);
        ctx.lineTo(icx + 24, icy + 10);
        ctx.stroke();

        ctx.strokeStyle = '#ff8a65';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(icx, icy, 20, 0, Math.PI * 2);
        ctx.moveTo(icx, icy - 14);
        ctx.lineTo(icx, icy + 8);
        ctx.stroke();
      } else if (idx === 2) {
        // 水筒＋風裏の水滴群図解
        ctx.fillStyle = '#3b8ec2';
        ctx.beginPath();
        ctx.arc(iconX + 24, icy, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#9ee8ff';
        for (let d = 0; d < 7; d++) {
          ctx.beginPath();
          ctx.arc(iconX + 48 + (d % 3) * 11, icy - 12 + Math.floor(d / 3) * 11, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // 陽だまり光＋上向きサーマル矢印図解
        const g = ctx.createRadialGradient(icx, icy + 6, 2, icx, icy + 6, 30);
        g.addColorStop(0, 'rgba(255, 238, 150, 0.75)');
        g.addColorStop(1, 'rgba(255, 210, 80, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(icx, icy + 6, 30, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ffe57f';
        ctx.lineWidth = 2;
        for (const ox of [-14, 0, 14]) {
          ctx.beginPath();
          ctx.moveTo(icx + ox, icy + 14);
          ctx.lineTo(icx + ox, icy - 14);
          ctx.lineTo(icx + ox - 4, icy - 8);
          ctx.stroke();
        }
      }

      // タイトル＆説明文
      ctx.fillStyle = c.accent;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(c.title, bx + 12, by + 20);

      ctx.fillStyle = '#dce8f8';
      const textX = iconX + iconW + 12;
      const lines = this.wrapText(ctx, c.desc, cw - iconW - 36, '12px system-ui, sans-serif');
      ctx.font = '12px system-ui, sans-serif';
      lines.forEach((ln, li) => {
        ctx.fillText(ln, textX, iconY + 14 + li * 16.5);
      });

      ctx.restore();
    });
  }

  // =========================================================================
  // ショップ ＆ 装備カスタマイズモーダル（定規7種・鉛筆5種・キャップ5種）
  // =========================================================================

  private drawShopModal(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    const mw = Math.min(900, this.viewportW - 36);
    const mh = Math.min(560, this.viewportH - 76);
    const mx = (this.viewportW - mw) * 0.5;
    const my = (this.viewportH - mh) * 0.5 + 14;

    this.drawModalBackdropAndFrame(
      ctx,
      mx,
      my,
      mw,
      mh,
      `SHOP ＆ 装備カスタマイズ   (所持: ★ ${state.playerProfile.points.toLocaleString()} PT)`
    );

    // 3カテゴリタブ
    const tabW = 190;
    const tabH = 36;
    const tabY = my + 50;
    const startTabX = mx + (mw - (tabW * 3 + 16)) * 0.5;

    this.drawHudButton(ctx, startTabX, tabY, tabW, tabH, '📏 定規 (7種)', state.shopTab === 'RULERS', '#58c4ff', {
      type: 'SET_SHOP_TAB',
      tab: 'RULERS'
    });
    this.drawHudButton(
      ctx,
      startTabX + tabW + 8,
      tabY,
      tabW,
      tabH,
      '✏ 鉛筆 (5種)',
      state.shopTab === 'PENCILS',
      '#ffd166',
      { type: 'SET_SHOP_TAB', tab: 'PENCILS' }
    );
    this.drawHudButton(
      ctx,
      startTabX + (tabW + 8) * 2,
      tabY,
      tabW,
      tabH,
      '🧢 鉛筆キャップ (5種)',
      state.shopTab === 'CAPS',
      '#80f5c4',
      { type: 'SET_SHOP_TAB', tab: 'CAPS' }
    );

    // アイテムグリッド (2列)
    const pad = 20;
    const listTop = tabY + 48;
    const gapX = 14;
    const gapY = 10;
    const colW = (mw - pad * 2 - gapX) * 0.5;
    const rowH = 88;

    const items: Array<{
      id: string;
      name: string;
      badge: string;
      summary: string;
      pricePt: number;
      owned: boolean;
      equipped: boolean;
      preview: (pctx: CanvasRenderingContext2D, px: number, py: number) => void;
    }> = [];

    if (state.shopTab === 'RULERS') {
      for (const r of state.catalogRulers) {
        items.push({
          id: r.id,
          name: r.name,
          badge: r.badge,
          summary: r.summary,
          pricePt: r.pricePt,
          owned: state.playerProfile.ownedRulers.includes(r.id),
          equipped: state.playerProfile.equippedRulerId === r.id,
          preview: (pctx, px, py) => this.drawMiniRulerPreview(pctx, px, py, r)
        });
      }
    } else if (state.shopTab === 'PENCILS') {
      for (const p of state.catalogPencils) {
        items.push({
          id: p.id,
          name: p.name,
          badge: p.badge,
          summary: p.summary,
          pricePt: p.pricePt,
          owned: state.playerProfile.ownedPencils.includes(p.id),
          equipped: state.playerProfile.equippedPencilId === p.id,
          preview: (pctx, px, py) => this.drawMiniPencilPreview(pctx, px, py, p)
        });
      }
    } else {
      for (const c of state.catalogCaps) {
        items.push({
          id: c.id,
          name: c.name,
          badge: c.badge,
          summary: c.summary,
          pricePt: c.pricePt,
          owned: state.playerProfile.ownedCaps.includes(c.id),
          equipped: state.playerProfile.equippedCapId === c.id,
          preview: (pctx, px, py) => this.drawMiniCapPreview(pctx, px, py, c)
        });
      }
    }

    items.forEach((it, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const ix = mx + pad + col * (colW + gapX);
      const iy = listTop + row * (rowH + gapY);

      ctx.save();
      ctx.fillStyle = it.equipped ? 'rgba(26, 56, 84, 0.94)' : 'rgba(20, 27, 40, 0.92)';
      ctx.strokeStyle = it.equipped ? '#58d5ff' : it.owned ? 'rgba(130, 200, 255, 0.38)' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = it.equipped ? 2.0 : 1.2;
      this.roundRectPath(ctx, ix, iy, colW, rowH, 11);
      ctx.fill();
      ctx.stroke();

      // ミニプレビュー枠
      it.preview(ctx, ix + 36, iy + rowH * 0.5);

      // 名称＆バッジ
      ctx.fillStyle = '#f2f7ff';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${it.name}  [${it.badge}]`, ix + 72, iy + 20);

      // 説明文
      const descW = colW - 186;
      const lines = this.wrapText(ctx, it.summary, descW, '11.5px system-ui, sans-serif').slice(0, 3);
      ctx.fillStyle = 'rgba(210, 226, 245, 0.88)';
      ctx.font = '11.5px system-ui, sans-serif';
      lines.forEach((ln, li) => {
        ctx.fillText(ln, ix + 72, iy + 40 + li * 15);
      });

      // 購入 / 装備ボタン
      const btnW = 102;
      const btnH = 34;
      const bx = ix + colW - btnW - 10;
      const by = iy + (rowH - btnH) * 0.5;
      const canAfford = state.playerProfile.points >= it.pricePt;

      let btnLabel = '';
      let btnBg = '';
      let btnStroke = '';
      if (it.equipped) {
        btnLabel = '✓ 装備中';
        btnBg = 'rgba(42, 138, 198, 0.95)';
        btnStroke = '#88e2ff';
      } else if (it.owned) {
        btnLabel = '装備する';
        btnBg = 'rgba(36, 72, 108, 0.92)';
        btnStroke = '#58c4ff';
      } else if (canAfford) {
        btnLabel = `購入 ${it.pricePt}PT`;
        btnBg = 'rgba(168, 118, 18, 0.94)';
        btnStroke = '#ffe066';
      } else {
        btnLabel = `${it.pricePt} PT`;
        btnBg = 'rgba(38, 44, 54, 0.85)';
        btnStroke = 'rgba(255,255,255,0.18)';
      }

      ctx.fillStyle = btnBg;
      ctx.strokeStyle = btnStroke;
      ctx.lineWidth = 1.4;
      this.roundRectPath(ctx, bx, by, btnW, btnH, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = !it.owned && !canAfford ? 'rgba(180,190,205,0.55)' : '#ffffff';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(btnLabel, bx + btnW * 0.5, by + btnH * 0.5 + 0.5);
      ctx.restore();

      this.registerUiRegion(ix, iy, colW, rowH, {
        type: 'BUY_OR_EQUIP',
        category: state.shopTab,
        itemId: it.id
      });
    });
  }

  private drawMiniRulerPreview(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: RulerSpec): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = r.palette.fillRgba;
    ctx.strokeStyle = r.palette.strokeColor;
    ctx.lineWidth = 1.4;
    if (r.shapeKind === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(-20, 14);
      ctx.lineTo(22, 14);
      ctx.lineTo(-20, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (r.shapeKind === 'semicircle') {
      ctx.beginPath();
      ctx.arc(0, 10, 20, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      this.roundRectPath(ctx, -24, -8, 48, 16, 3);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawMiniPencilPreview(ctx: CanvasRenderingContext2D, cx: number, cy: number, p: PencilSpec): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.55);
    ctx.fillStyle = p.style.bodyMain;
    ctx.fillRect(-20, -5, 34, 10);
    if (p.style.bodySecondary) {
      ctx.fillStyle = p.style.bodySecondary;
      ctx.fillRect(-3, -5, 17, 10);
    }
    ctx.fillStyle = '#e8c79e';
    ctx.beginPath();
    ctx.moveTo(-20, -5);
    ctx.lineTo(-28, 0);
    ctx.lineTo(-20, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = p.style.eraserColor;
    ctx.fillRect(14, -5, 6, 10);
    ctx.restore();
  }

  private drawMiniCapPreview(ctx: CanvasRenderingContext2D, cx: number, cy: number, c: CapSpec): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.45);
    ctx.fillStyle = c.style.fillRgba;
    ctx.strokeStyle = c.style.strokeColor;
    ctx.lineWidth = 1.6;
    this.roundRectPath(ctx, -20, -7, 40, 14, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // 全15ステージ選択モーダル（難易度★・勝利獲得PT・敗北喪失PT表示）
  // =========================================================================

  private drawStageSelectModal(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    const mw = Math.min(900, this.viewportW - 36);
    const mh = Math.min(540, this.viewportH - 76);
    const mx = (this.viewportW - mw) * 0.5;
    const my = (this.viewportH - mh) * 0.5 + 14;

    this.drawModalBackdropAndFrame(
      ctx,
      mx,
      my,
      mw,
      mh,
      `ステージ選択（全15ステージ  |  解放済み: ${state.playerProfile.unlockedStage} / 15）`
    );

    const pad = 20;
    const cols = 5;
    const rows = 3;
    const gapX = 10;
    const gapY = 12;
    const topY = my + 58;
    const cw = (mw - pad * 2 - gapX * (cols - 1)) / cols;
    const ch = (mh - 82 - gapY * (rows - 1)) / rows;

    state.allStages.forEach((st, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const sx = mx + pad + col * (cw + gapX);
      const sy = topY + row * (ch + gapY);

      const unlocked = st.stageNumber <= state.playerProfile.unlockedStage;
      const cleared = state.playerProfile.clearedStages.includes(st.stageNumber);
      const isCurrent = st.stageNumber === state.stageIndex;

      ctx.save();
      ctx.fillStyle = !unlocked
        ? 'rgba(18, 22, 30, 0.78)'
        : isCurrent
          ? 'rgba(30, 68, 102, 0.95)'
          : 'rgba(22, 30, 44, 0.92)';
      ctx.strokeStyle = !unlocked
        ? 'rgba(255,255,255,0.08)'
        : isCurrent
          ? '#58d5ff'
          : cleared
            ? '#52e5a8'
            : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = isCurrent ? 2.2 : 1.3;
      this.roundRectPath(ctx, sx, sy, cw, ch, 11);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = unlocked ? '#80d4ff' : 'rgba(160,175,195,0.45)';
      ctx.font = '800 12px system-ui, sans-serif';
      const statusIcon = cleared ? ' ✓' : !unlocked ? ' 🔒' : '';
      ctx.fillText(`STAGE ${st.stageNumber}${statusIcon}`, sx + 10, sy + 18);

      // 難易度スター
      ctx.fillStyle = unlocked ? '#ffd666' : 'rgba(160,175,195,0.35)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText('★'.repeat(st.difficultyStars) + '☆'.repeat(5 - st.difficultyStars), sx + 10, sy + 35);

      // ステージ名
      ctx.fillStyle = unlocked ? '#f0f6ff' : 'rgba(160,175,195,0.45)';
      const titleLines = this.wrapText(ctx, st.title, cw - 20, '700 12px system-ui, sans-serif').slice(0, 2);
      ctx.font = '700 12px system-ui, sans-serif';
      titleLines.forEach((ln, li) => {
        ctx.fillText(ln, sx + 10, sy + 55 + li * 15);
      });

      // 報酬 / 敗北ポイント表示
      ctx.fillStyle = unlocked ? '#68e8b0' : 'rgba(160,175,195,0.35)';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(`勝 +${st.rewardPoints} / 敗 -${st.penaltyPoints} PT`, sx + 10, sy + ch - 14);
      ctx.restore();

      this.registerUiRegion(sx, sy, cw, ch, {
        type: 'SELECT_STAGE',
        stageNumber: st.stageNumber
      });
    });
  }

  private drawModalBackdropAndFrame(
    ctx: CanvasRenderingContext2D,
    mx: number,
    my: number,
    mw: number,
    mh: number,
    title: string
  ): void {
    // 暗転オーバーレイ
    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 16, 0.72)';
    ctx.fillRect(0, 0, this.viewportW, this.viewportH);

    // モーダルパネル（内部クリックが閉じ動作にならないよう BLOCKED 登録）
    this.registerUiRegion(mx, my, mw, mh, 'BLOCKED');

    ctx.fillStyle = 'rgba(14, 20, 30, 0.97)';
    ctx.strokeStyle = 'rgba(110, 205, 255, 0.42)';
    ctx.lineWidth = 1.8;
    this.roundRectPath(ctx, mx, my, mw, mh, 16);
    ctx.fill();
    ctx.stroke();

    // タイトル
    ctx.fillStyle = '#eef6ff';
    ctx.font = '800 17px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, mx + 22, my + 26);

    // 右上 [✕] 閉じるボタン
    const closeSize = 32;
    const cx = mx + mw - closeSize - 14;
    const cy = my + 10;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    this.roundRectPath(ctx, cx, cy, closeSize, closeSize, 8);
    ctx.fill();
    ctx.fillStyle = '#e2ecfa';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✕', cx + closeSize * 0.5, cy + closeSize * 0.5 + 1);
    ctx.restore();

    this.registerUiRegion(cx, cy, closeSize, closeSize, { type: 'CLOSE_MODAL' });
  }

  /**
   * 日本語・英語混在テキストを指定ピクセル幅で自動折り返しする
   */
  private wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, font: string): string[] {
    ctx.save();
    ctx.font = font;
    const lines: string[] = [];
    let current = '';
    for (const ch of text) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = ch;
      } else {
        current = test;
      }
    }
    if (current.length > 0) {
      lines.push(current);
    }
    ctx.restore();
    return lines;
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
