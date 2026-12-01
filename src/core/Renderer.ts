import type { Vec2 } from './RulerModels';
import type { StageConfig } from './StageData';
import type { SpatialPacketGrid } from './SpatialPacketGrid';
import type { ViewportCoordinateMapper } from '../input/SnapController';
import type {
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

/**
 * 真俯瞰 2.5D プロシージャルベクター描画エンジン (HTML5 Canvas 2D)
 * 外部画像アセットを一切使用せず、空間環境パケット・Zソート擬似パース・ベジェしなり・鉛筆キャップカーソルを描画する
 */
export class Renderer implements ViewportCoordinateMapper {
  private readonly ctx: CanvasRenderingContext2D;
  private viewportW = 1280;
  private viewportH = 720;
  private dpr = 1;
  private pxPerCm = 10;
  private centerX = 640;
  private centerY = 360;

  // ステージごとの静的机サーフェスキャッシュ
  private cachedStageNumber = -1;
  private deskSurfaceCanvas: HTMLCanvasElement | null = null;

  // 気流可視化用の微細空気線パーティクル
  private readonly windParticles: WindParticle[] = [];
  private animClock = 0;

  // 右上ミュートボタンの矩形 (論理CSS px)
  private muteBtnRect = { x: 0, y: 18, size: 42 };

  public constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context の取得に失敗しました');
    }
    this.ctx = context;

    for (let i = 0; i < 65; i++) {
      this.windParticles.push({
        x: (Math.random() - 0.5) * 86,
        y: (Math.random() - 0.5) * 54,
        life: Math.random(),
        maxLife: 0.9 + Math.random() * 1.1
      });
    }
  }

  /**
   * ウィンドウリサイズ・高DPI更新
   */
  public resize(width: number, height: number, dpr: number): void {
    this.viewportW = Math.max(320, width);
    this.viewportH = Math.max(240, height);
    this.dpr = Math.min(2.5, Math.max(1, dpr));

    this.canvas.width = Math.floor(this.viewportW * this.dpr);
    this.canvas.height = Math.floor(this.viewportH * this.dpr);
    this.muteBtnRect = {
      x: this.viewportW - 60,
      y: 18,
      size: 42
    };
    // リサイズ時に机サーフェスキャッシュも再生成させる
    this.cachedStageNumber = -1;
  }

  // --- ViewportCoordinateMapper 実装 ---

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

  public isMuteButtonHit(clientX: number, clientY: number): boolean {
    const b = this.muteBtnRect;
    return (
      clientX >= b.x - 6 &&
      clientX <= b.x + b.size + 6 &&
      clientY >= b.y - 6 &&
      clientY <= b.y + b.size + 6
    );
  }

  /**
   * GameBattleUiState を Canvas に描画するメインエントリ
   */
  public render(state: GameBattleUiState, dt: number): void {
    this.animClock += dt;
    const ctx = this.ctx;

    // ステージの机が画面の 82% 以内に美しく収まるスケールを算出
    const marginScaleX = (this.viewportW * 0.84) / state.stageConfig.deskWidth;
    const marginScaleY = (this.viewportH * 0.80) / state.stageConfig.deskHeight;
    this.pxPerCm = Math.max(4, Math.min(marginScaleX, marginScaleY));
    this.centerX = this.viewportW * 0.5 + state.cameraShake.offsetX;
    this.centerY = this.viewportH * 0.52 + state.cameraShake.offsetY;

    if (this.cachedStageNumber !== state.stageIndex || !this.deskSurfaceCanvas) {
      this.bakeDeskSurface(state.stageConfig, state.packetGrid);
      this.cachedStageNumber = state.stageIndex;
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. 教室・オフィス床の深みのある背景描画
    this.drawRoomFloorBackground(ctx, state.stageConfig);

    // 2. 机外へ落下中の定規（Z < -0.25 のものは机の背面に回り込む）
    for (const ruler of state.rulers) {
      if (ruler.position3D.z < -0.25) {
        this.drawRuler25D(ctx, ruler);
      }
    }

    // 3. 机本体（立体側面エッジ＋ベイク済み木目/ステンレス/傷サーフェス）
    this.drawDeskBody(ctx, state.stageConfig);

    // 4. 空間環境パケット動的レイヤー（結露水滴・陽だまりサーマル・気流ストリーム）
    ctx.save();
    this.clipToDeskBounds(ctx, state.stageConfig);
    this.drawDynamicCondensationLayer(ctx, state.packetGrid);
    this.drawSunbeamThermalLayer(ctx, state.stageConfig);
    this.drawWindStreamLayer(ctx, state.stageConfig, state.packetGrid, dt);
    ctx.restore();

    // 5. エフェクト背面（滑走トレイル・負圧急停止波紋リング）
    this.drawEffects(ctx, state, 'under');

    // 6. Zソート済みの机上定規と立体障害物を高さ順に描画
    this.drawSortedEntitiesOnDesk(ctx, state);

    // 7. エフェクト前面（水飛沫・衝突スパーク）
    this.drawEffects(ctx, state, 'over');

    // 8. 押し付けチャージ中のテンションライン（緑 -> 黄 -> 赤）＆えんぴつキャップカーソル
    this.drawTensionGuide(ctx, state.cursorState);
    this.drawPencilCapCursor(ctx, state.cursorState);

    // 9. 言語ゼロ・ミニマルUI（ステージインジケーター・手番アイコン・ミュート・勝敗シンボル）
    this.drawMinimalZeroTextHud(ctx, state);

    ctx.restore();
  }

  /**
   * 静的机テクスチャ（材質・木目・ツヤ・傷溝・外周摩耗）をオフスクリーン Canvas にベイクする
   */
  private bakeDeskSurface(stage: StageConfig, grid: SpatialPacketGrid): void {
    const wPx = Math.max(64, Math.round(stage.deskWidth * this.pxPerCm));
    const hPx = Math.max(64, Math.round(stage.deskHeight * this.pxPerCm));
    const off = document.createElement('canvas');
    off.width = wPx;
    off.height = hPx;
    const octx = off.getContext('2d')!;

    // テーマ別ベースグラデーション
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

    // 木目またはステンレスヘアラインの描画
    if (stage.theme === 'stainless_steel') {
      octx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      octx.lineWidth = 1;
      for (let y = 2; y < hPx; y += 3) {
        octx.beginPath();
        octx.moveTo(0, y);
        octx.lineTo(wPx, y);
        octx.stroke();
      }
      // 斜め金属スペキュラ反射帯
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

    // SpatialPacketGrid の平滑度(gloss)ハイライト＆外周粗さ(roughness)シェーディングを焼き込む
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

    // 深い傷・溝トラップのシャープな彫り込み描画
    for (const sc of stage.scratches) {
      const sx = (sc.start.x + stage.deskWidth * 0.5) * this.pxPerCm;
      const sy = (stage.deskHeight * 0.5 - sc.start.y) * this.pxPerCm;
      const ex = (sc.end.x + stage.deskWidth * 0.5) * this.pxPerCm;
      const ey = (stage.deskHeight * 0.5 - sc.end.y) * this.pxPerCm;

      // 溝の暗い影
      octx.lineCap = 'round';
      octx.strokeStyle = stage.theme === 'stainless_steel' ? 'rgba(52, 62, 76, 0.78)' : 'rgba(64, 36, 14, 0.78)';
      octx.lineWidth = Math.max(2.5, sc.width * this.pxPerCm * 0.65);
      octx.beginPath();
      octx.moveTo(sx, sy);
      octx.lineTo(ex, ey);
      octx.stroke();

      // 傷エッジの下側ハイライト（立体凹み表現）
      octx.strokeStyle = 'rgba(255, 245, 225, 0.38)';
      octx.lineWidth = 1.3;
      octx.beginPath();
      octx.moveTo(sx + 1, sy + 1.8);
      octx.lineTo(ex + 1, ey + 1.8);
      octx.stroke();
    }

    // 内側ベベル枠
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

    // 床タイルの控えめなグリッド（落下時の高度感を強調）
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

    // 机全体の深い床落ち影
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
    ctx.shadowBlur = 38;
    ctx.shadowOffsetY = 20;
    ctx.fillStyle = stage.theme === 'stainless_steel' ? '#6c7684' : '#5e3c1e';
    this.roundRectPath(ctx, left, top, wPx, hPx + 10, r);
    ctx.fill();
    ctx.restore();

    // 机の手前3D厚み側面
    ctx.fillStyle = stage.theme === 'stainless_steel' ? '#7a8594' : '#6e4725';
    this.roundRectPath(ctx, left, top + 8, wPx, hPx, r);
    ctx.fill();

    // 机上面クリップ＆ベイク済みサーフェス転写
    ctx.save();
    this.roundRectPath(ctx, left, top, wPx, hPx, r);
    ctx.clip();
    if (this.deskSurfaceCanvas) {
      ctx.drawImage(this.deskSurfaceCanvas, left, top, wPx, hPx);
    }
    ctx.restore();

    // 机外周のエッジハイライト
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

  /**
   * 空間パケットの結露（水膜吸着ゾーン）を微細な水滴光沢粒として動的に可視化する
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

        // 湿潤な水膜の色味
        ctx.fillStyle = `rgba(120, 208, 245, ${film * 0.22})`;
        ctx.fillRect(scr.x - cellPx, scr.y - cellPx, cellPx * 2.1, cellPx * 2.1);

        // 決定論的位置に微細な結露水滴とキラッとする反射ハイライトを描画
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

  /**
   * 陽だまりサーマル（上昇気流スポット）の光差し込みと浮遊光粒子を描画する
   */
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

      // 上昇気流（サーマル）を直感的に伝える浮かび上がる光の微粒子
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

  /**
   * 空間パケットの気流ベクトル（横風＆水筒背後の風遮蔽）を微細な塵・空気線として描画する
   */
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

      if (wMag < 0.12) continue; // 水筒の風裏では空気線が消え、「無風シェルター」が直感的に分かる！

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

  /**
   * 机上の定規と立体障害物をZ高さ順にソートして描画する
   */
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

  /**
   * 2.5D擬似パース・動的影・二次ベジェしなり・アクリル目盛りを統合した定規描画
   */
  private drawRuler25D(ctx: CanvasRenderingContext2D, ruler: RulerRenderState): void {
    const { spec, position3D, rotation3D, bendState, fallAnimProgress } = ruler;
    const scr = this.worldToScreen(position3D.x, position3D.y);

    // Z高さに応じた擬似パース拡大率（乗り上げ時は大きく、机外落下時は縮小）
    const heightAboveDesk = Math.max(0, position3D.z - spec.thickness * 0.5);
    const perspScale =
      fallAnimProgress > 0
        ? Math.max(0.28, 1 - fallAnimProgress * 0.62)
        : 1 + Math.min(0.26, heightAboveDesk * 0.045);

    const shadowDist = 3 + heightAboveDesk * 5.2;
    const shadowBlur = 4 + heightAboveDesk * 6.5;

    ctx.save();
    ctx.translate(scr.x, scr.y);
    // 右手系ワールドの yaw は反時計回りなので、Canvas(Y下向き)では -yaw 回転
    ctx.rotate(-rotation3D.yaw + fallAnimProgress * 0.85);
    ctx.scale(
      perspScale * Math.max(0.55, Math.cos(rotation3D.pitch * 0.8)),
      perspScale * Math.max(0.55, Math.cos(rotation3D.roll * 0.8))
    );

    // 1. 動的ドロップシャドウ描画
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

    // 2. 定規の3D厚み側面リム（少しずらして描画することで薄板の立体感を出す）
    const thicknessPx = Math.max(2.0, spec.thickness * this.pxPerCm * 0.85);
    ctx.save();
    ctx.translate(0, thicknessPx);
    ctx.fillStyle = 'rgba(20, 35, 52, 0.45)';
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.fill();
    ctx.restore();

    // 3. 半透明クリアアクリル（またはアルミ）本体塗り
    ctx.fillStyle = rotation3D.isFlipped ? spec.palette.fillFlippedRgba : spec.palette.fillRgba;
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.fill();

    // 4. 内部クリップ描画（斜めテーパーエッジのハイライト・滑り止めラバー・目盛り刻み）
    ctx.save();
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.clip();

    // 目盛り側の斜めテーパーベベル光沢帯
    const halfW = spec.length * 0.5 * this.pxPerCm;
    const topEdgeY = -spec.width * 0.5 * this.pxPerCm;
    ctx.fillStyle = spec.palette.bevelHighlight;
    ctx.fillRect(-halfW - 10, topEdgeY - 2, halfW * 2 + 20, Math.max(4, this.pxPerCm * 0.42));

    // アルミ定規ボスの滑り止めラバー帯
    if (spec.palette.hasRubberStrip) {
      ctx.fillStyle = 'rgba(36, 42, 52, 0.78)';
      ctx.fillRect(-halfW * 0.88, -this.pxPerCm * 0.35, halfW * 1.76, this.pxPerCm * 0.7);
    }

    // 三角定規の中央肉抜き窓表現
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

    // プロシージャル目盛り刻み（1mm / 5mm / 1cm 刻み、裏返り時は薄く反転）
    this.drawRulerScaleTicks(ctx, ruler);

    // エアクッション浮上中のハイライトグロウ
    if (ruler.packetContactSummary.airRatio > 0.35) {
      ctx.fillStyle = `rgba(220, 250, 255, ${ruler.packetContactSummary.airRatio * 0.22})`;
      ctx.fillRect(-halfW - 10, -halfW, halfW * 2 + 20, halfW * 2);
    }
    ctx.restore();

    // 5. 外形エッジ輪郭ストローク
    ctx.strokeStyle = spec.palette.strokeColor;
    ctx.lineWidth = 1.8;
    this.traceBentPolygonPath(ctx, spec.localPolygon, bendState.bendDirLocal, bendState.bendRatio, spec.maxBendVisual);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * 定規の辺を二次ベジェ曲線でしならせてパスを構築する
   */
  private traceBentPolygonPath(
    ctx: CanvasRenderingContext2D,
    poly: ReadonlyArray<Vec2>,
    bendDirLocal: Vec2,
    bendRatio: number,
    maxBendVisual: number
  ): void {
    const bendAmpPx = bendRatio * maxBendVisual * 26.0 * (this.pxPerCm / 10);
    // チャージ中は引き方向へ弓なりにしなる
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

      if (i === 0) {
        ctx.moveTo(ax, ay);
      }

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

  /**
   * 定規・分度器の目盛り線を自動描画する（文字なし・刻み長だけで直感表現）
   */
  private drawRulerScaleTicks(ctx: CanvasRenderingContext2D, ruler: RulerRenderState): void {
    const { spec, rotation3D, bendState } = ruler;
    ctx.strokeStyle = spec.palette.markingColor;
    ctx.globalAlpha = rotation3D.isFlipped ? 0.38 : 0.88;
    ctx.lineWidth = 1.1;

    if (spec.shapeKind === 'semicircle') {
      // 分度器の角度目盛り (10度刻み)
      const radPx = 6.6 * this.pxPerCm;
      const centerOffsetY = (6.8 * 0.42) * this.pxPerCm;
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

    // 直定規・三角定規の上辺ミリ/センチ目盛り
    const startCm = spec.shapeKind === 'triangle' ? -4.8 : -7.5;
    const endCm = spec.shapeKind === 'triangle' ? 8.8 : 7.5;
    const edgeYCm = spec.shapeKind === 'triangle' ? -3.0 : 1.55;
    const dirSign = spec.shapeKind === 'triangle' ? -1 : 1;

    const bendAmpPx = bendState.bendRatio * spec.maxBendVisual * 26.0 * (this.pxPerCm / 10);
    const span = endCm - startCm;

    const totalMm = Math.floor(span * 10);
    for (let mm = 0; mm <= totalMm; mm += 2) {
      const xCm = startCm + mm * 0.1;
      const normT = (xCm - startCm) / span;
      // 二次ベジェ曲線のしなり量に追従させる (4 * t * (1 - t))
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

  /**
   * 立体障害物（冷たいステンレス水筒・プラスチックケース付き消しゴム）の2.5D描画
   */
  private drawObstacle25D(ctx: CanvasRenderingContext2D, obs: ObstacleRenderState): void {
    const scr = this.worldToScreen(obs.position3D.x, obs.position3D.y);

    if (obs.kind === 'water_bottle') {
      const rPx = (obs.radius ?? 3.6) * this.pxPerCm;
      ctx.save();
      ctx.translate(scr.x, scr.y);

      // 水筒の長い立体影
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.arc(8, 12, rPx * 1.04, 0, Math.PI * 2);
      ctx.fill();

      // 冷たい結露付きアイスブルー水筒ボディ
      const bGrad = ctx.createRadialGradient(-rPx * 0.3, -rPx * 0.3, rPx * 0.15, 0, 0, rPx);
      bGrad.addColorStop(0, '#a8e4ff');
      bGrad.addColorStop(0.55, '#3b8ec2');
      bGrad.addColorStop(1, '#1d4f73');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rPx, 0, Math.PI * 2);
      ctx.fill();

      // 上部キャップリング
      ctx.strokeStyle = 'rgba(235, 250, 255, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-2, -3, rPx * 0.68, 0, Math.PI * 2);
      ctx.stroke();

      // 水筒表面の結露水滴ドット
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

    // 消しゴム（白ゴム本体＋青い紙スリーブ）
    const wPx = (obs.sizeX ?? 5.4) * this.pxPerCm;
    const hPx = (obs.sizeY ?? 2.5) * this.pxPerCm;
    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate(-obs.yaw);

    // 影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    this.roundRectPath(ctx, -wPx * 0.5 + 4, -hPx * 0.5 + 6, wPx, hPx, 4);
    ctx.fill();

    // 白い消しゴム本体
    ctx.fillStyle = '#f5f6f8';
    this.roundRectPath(ctx, -wPx * 0.5, -hPx * 0.5, wPx, hPx, 4);
    ctx.fill();

    // 青＋黒ストライプの紙スリーブ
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

  /**
   * 滑走トレイル・負圧波紋リング・結露水飛沫・衝突スパークを描画する
   */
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

  /**
   * 押し付けアンカーから発射方向＆縁までのテンションライン（緑 -> 黄 -> 赤）を描画する
   */
  private drawTensionGuide(ctx: CanvasRenderingContext2D, cursor: PencilCursorRenderState): void {
    if (!cursor.isPressed || !cursor.activeAnchorWorld || !cursor.launchDirWorld) return;

    const anchorScr = this.worldToScreen(cursor.activeAnchorWorld.x, cursor.activeAnchorWorld.y);
    const capScr = this.worldToScreen(cursor.worldPos.x, cursor.worldPos.y);

    // テンション色 (緑 -> 黄 -> 赤)
    const tension = Math.max(cursor.chargeRatio, cursor.edgeProximityRatio * 0.85);
    const hue = Math.max(0, Math.round((1 - tension) * 125));
    const color = `hsl(${hue}, 95%, 58%)`;

    // アンカー押し付けリング
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(anchorScr.x, anchorScr.y, 7 + tension * 6, 0, Math.PI * 2);
    ctx.stroke();

    // アンカー ⇄ キャップ間の弾性テンションライン
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(anchorScr.x, anchorScr.y);
    ctx.lineTo(capScr.x, capScr.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // 発射予測方向ベクトル矢印（ドット列）
    const arrowLenPx = (4.0 + cursor.chargeRatio * 14.0) * this.pxPerCm;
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

  /**
   * カスタムカーソル：「六角形の鉛筆 ＋ 先端に装着された半透明プラスチックのえんぴつキャップ」を描画
   */
  private drawPencilCapCursor(ctx: CanvasRenderingContext2D, cursor: PencilCursorRenderState): void {
    const pos = cursor.isCpuVirtualCap
      ? this.worldToScreen(cursor.worldPos.x, cursor.worldPos.y)
      : cursor.screenPos;

    // 押し付け中は定規面にグッと密着、通常時は少し浮いている影オフセット
    const hoverHeight = cursor.isPressed ? 2 : 11;

    ctx.save();
    ctx.translate(pos.x, pos.y);

    // 落ち影
    ctx.save();
    ctx.translate(hoverHeight * 0.7, hoverHeight);
    ctx.rotate(-0.68);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    this.roundRectPath(ctx, -3, -6, 98, 12, 4);
    ctx.fill();
    ctx.restore();

    // 斜め45度付近で構えた六角鉛筆＋半透明キャップ本体
    ctx.rotate(-0.68);
    const pressScale = cursor.isPressed ? 0.96 : 1.0;
    ctx.scale(pressScale, pressScale);

    // 1. 六角形の黄色塗装鉛筆軸 (x = 28 .. 108)
    ctx.fillStyle = '#e5a922';
    ctx.fillRect(28, -6.5, 76, 13);
    ctx.fillStyle = '#f7c844'; // 六角面の中央ハイライト面
    ctx.fillRect(28, -2.5, 76, 5);
    ctx.fillStyle = '#bd8312'; // 六角面の下影面
    ctx.fillRect(28, 2.5, 76, 4);

    // 鉛筆後端の赤い消しゴム＆銀色金具
    ctx.fillStyle = '#cfd6de';
    ctx.fillRect(102, -6.5, 7, 13);
    ctx.fillStyle = '#e06363';
    this.roundRectPath(ctx, 108, -6.2, 8, 12.4, 3);
    ctx.fill();

    // 2. 鉛筆の削り木軸＆黒芯（半透明キャップの中に透けて見える！）
    ctx.fillStyle = '#e8c79e';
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

    // 3. 先端に装着された「半透明プラスチックのえんぴつキャップ」(x = -2 .. 36)
    const capTint = cursor.isCpuVirtualCap
      ? 'rgba(255, 165, 110, 0.56)'
      : 'rgba(175, 228, 255, 0.56)';
    const capStroke = cursor.isCpuVirtualCap
      ? 'rgba(255, 225, 200, 0.92)'
      : 'rgba(225, 248, 255, 0.94)';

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

    // キャップ内部の滑り止めリブ線＆光沢ハイライト
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(3, -2.6);
    ctx.lineTo(34, -5.4);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * 言語テキスト完全排除の直感HUD（ステージ番号 `1 / 5`、手番定規アイコン、右上ミュート、勝敗シンボル）
   */
  private drawMinimalZeroTextHud(ctx: CanvasRenderingContext2D, state: GameBattleUiState): void {
    // 1. 上部中央のステージピル ＆ `1 / 5` 表記 ＋ 手番ミニ定規アイコン
    const hudW = 196;
    const hudH = 38;
    const hudX = this.viewportW * 0.5 - hudW * 0.5;
    const hudY = 16;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 20, 28, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.2;
    this.roundRectPath(ctx, hudX, hudY, hudW, hudH, 19);
    ctx.fill();
    ctx.stroke();

    // 手番を示すミニ定規アイコン（左端）
    const isPlayerTurn = state.activeActor === 'PLAYER';
    ctx.fillStyle = isPlayerTurn ? 'rgba(64, 178, 255, 0.92)' : 'rgba(255, 132, 56, 0.92)';
    this.roundRectPath(ctx, hudX + 14, hudY + 12, 26, 14, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // ステージ番号（仕様書準拠: `1 / 5` 形式のみ）
    ctx.fillStyle = '#eef4ff';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${state.stageIndex} / ${state.totalStages}`, hudX + 86, hudY + hudH * 0.5 + 0.5);

    // 5つのステージドット
    for (let i = 1; i <= state.totalStages; i++) {
      const dx = hudX + 128 + (i - 1) * 12;
      const dy = hudY + hudH * 0.5;
      ctx.beginPath();
      ctx.arc(dx, dy, i === state.stageIndex ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle =
        i < state.stageIndex
          ? '#5ce0a8'
          : i === state.stageIndex
            ? '#52b8ff'
            : 'rgba(255, 255, 255, 0.25)';
      ctx.fill();
    }
    ctx.restore();

    // 2. 右上ミュートアイコンボタン
    const mb = this.muteBtnRect;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 20, 28, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    this.roundRectPath(ctx, mb.x, mb.y, mb.size, mb.size, 12);
    ctx.fill();
    ctx.stroke();

    const cx = mb.x + mb.size * 0.5;
    const cy = mb.y + mb.size * 0.5;
    ctx.fillStyle = state.isMuted ? 'rgba(255, 110, 110, 0.9)' : '#eaf3ff';
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 4);
    ctx.lineTo(cx - 4, cy - 4);
    ctx.lineTo(cx + 2, cy - 9);
    ctx.lineTo(cx + 2, cy + 9);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.lineTo(cx - 9, cy + 4);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = state.isMuted ? 'rgba(255, 110, 110, 0.95)' : '#eaf3ff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    if (state.isMuted) {
      ctx.beginPath();
      ctx.moveTo(cx + 5, cy - 4);
      ctx.lineTo(cx + 12, cy + 4);
      ctx.moveTo(cx + 12, cy - 4);
      ctx.lineTo(cx + 5, cy + 4);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx + 3, cy, 5, -0.7, 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 3, cy, 9, -0.7, 0.7);
      ctx.stroke();
    }
    ctx.restore();

    // 3. ステージ勝敗・全クリア時の言語ゼロ・シンボルバッジ演出
    if (
      state.turnPhase === 'STAGE_CLEAR' ||
      state.turnPhase === 'STAGE_FAIL' ||
      state.turnPhase === 'ALL_CLEAR'
    ) {
      const pop = Math.min(1, state.bannerProgress);
      const radius = 48 * (0.75 + 0.25 * pop);
      const bx = this.viewportW * 0.5;
      const by = this.viewportH * 0.5;

      ctx.save();
      ctx.globalAlpha = pop;
      ctx.fillStyle =
        state.turnPhase === 'STAGE_FAIL'
          ? 'rgba(38, 22, 26, 0.85)'
          : 'rgba(16, 36, 48, 0.86)';
      ctx.strokeStyle =
        state.turnPhase === 'STAGE_FAIL'
          ? '#ff6b6b'
          : state.turnPhase === 'ALL_CLEAR'
            ? '#ffd452'
            : '#52e5a8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(bx, by, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (state.turnPhase === 'STAGE_CLEAR') {
        // 勝利チェックマーク
        ctx.strokeStyle = '#52e5a8';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(bx - 18, by + 2);
        ctx.lineTo(bx - 4, by + 16);
        ctx.lineTo(bx + 20, by - 14);
        ctx.stroke();
      } else if (state.turnPhase === 'ALL_CLEAR') {
        // 全5ステージ制覇の王冠シンボル
        ctx.fillStyle = '#ffd452';
        ctx.beginPath();
        ctx.moveTo(bx - 22, by + 14);
        ctx.lineTo(bx - 24, by - 10);
        ctx.lineTo(bx - 10, by + 2);
        ctx.lineTo(bx, by - 16);
        ctx.lineTo(bx + 10, by + 2);
        ctx.lineTo(bx + 24, by - 10);
        ctx.lineTo(bx + 22, by + 14);
        ctx.closePath();
        ctx.fill();
      } else {
        // リトライ回転矢印シンボル
        ctx.strokeStyle = '#ff7b7b';
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.arc(bx, by, 18, 0.4, Math.PI * 1.85);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(bx + 10, by - 18);
        ctx.lineTo(bx + 19, by - 10);
        ctx.lineTo(bx + 8, by - 7);
        ctx.stroke();
      }
      ctx.restore();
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
