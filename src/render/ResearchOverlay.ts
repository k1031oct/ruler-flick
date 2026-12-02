import type { ResearchFrameSnapshot } from '../core/ReplayEngine';
import type { SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { RegisterHitFn } from '../screens/TutorialOverlay';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * 空間演算「研究モード（Research & Replay Analyzer）」
 * 0.25xスロー・コマ送り・シークバー操作、および空気圧ヒートマップ・気流結露ベクトル・運動軌跡レイヤーを描画する
 */
export class ResearchOverlay {
  /**
   * 机面上に研究モードの科学可視化レイヤーをオーバーレイ描画する
   */
  public drawWorldAnalysisLayers(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    grid: SpatialPacketGrid,
    worldToScreen: (wx: number, wy: number) => { x: number; y: number },
    pxPerCm: number
  ): void {
    const res = state.research;
    const frames = res.frames;
    const curIdx = Math.max(0, Math.min(frames.length - 1, Math.floor(res.frameCursor)));
    const curFrame: ResearchFrameSnapshot | undefined = frames[curIdx];

    ctx.save();

    // 1. 空気圧・表面流体ヒートマップ (正圧エアクッション=シアン / 負圧急停止・傷=マゼンタ)
    if (res.showPressureHeatmap) {
      const step = 3;
      const boxPx = grid.cellSize * step * pxPerCm;
      for (let r = 0; r < grid.rows; r += step) {
        const wy = -grid.halfH + (r + 0.5) * grid.cellSize;
        for (let c = 0; c < grid.cols; c += step) {
          const idx = r * grid.cols + c;
          const rough = grid.roughness[idx];
          const gloss = grid.gloss[idx];
          const wx = -grid.halfW + (c + 0.5) * grid.cellSize;
          const scr = worldToScreen(wx, wy);

          if (rough >= 0.46) {
            ctx.fillStyle = `rgba(255, 56, 168, ${Math.min(0.45, rough * 0.45)})`;
            ctx.fillRect(scr.x - boxPx * 0.5, scr.y - boxPx * 0.5, boxPx, boxPx);
          } else if (gloss > 0.8) {
            ctx.fillStyle = `rgba(56, 224, 255, ${(gloss - 0.75) * 0.55})`;
            ctx.fillRect(scr.x - boxPx * 0.5, scr.y - boxPx * 0.5, boxPx, boxPx);
          }
        }
      }

      if (curFrame) {
        for (const rl of curFrame.rulers) {
          const scr = worldToScreen(rl.pos.x, rl.pos.y);
          if (rl.airRatio > 0.2) {
            ctx.strokeStyle = `rgba(64, 240, 255, ${0.4 + rl.airRatio * 0.55})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(scr.x, scr.y, (3.5 + rl.airRatio * 4.5) * pxPerCm, 0, Math.PI * 2);
            ctx.stroke();
          }
          if (rl.negSnapRatio > 0.2) {
            ctx.strokeStyle = `rgba(255, 64, 180, ${0.45 + rl.negSnapRatio * 0.5})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(scr.x, scr.y, (3.0 + rl.negSnapRatio * 3.5) * pxPerCm, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }

    // 2. 気流ベクトル矢印 ＆ 結露張力・サーマル温度マップ
    if (res.showWindCondensationMap) {
      const step = 8;
      for (let r = 4; r < grid.rows; r += step) {
        const wy = -grid.halfH + (r + 0.5) * grid.cellSize;
        for (let c = 4; c < grid.cols; c += step) {
          const idx = r * grid.cols + c;
          const wx = -grid.halfW + (c + 0.5) * grid.cellSize;
          const scr = worldToScreen(wx, wy);

          const film = grid.condensation[idx];
          const temp = grid.temperature[idx];
          if (film > 0.2) {
            ctx.fillStyle = `rgba(80, 220, 255, ${film * 0.5})`;
            ctx.beginPath();
            ctx.arc(scr.x, scr.y, 5, 0, Math.PI * 2);
            ctx.fill();
          } else if (temp > 0.62) {
            ctx.fillStyle = `rgba(255, 200, 64, ${(temp - 0.55) * 0.7})`;
            ctx.beginPath();
            ctx.arc(scr.x, scr.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }

          const wvx = grid.windX[idx];
          const wvy = grid.windY[idx];
          const mag = Math.hypot(wvx, wvy);
          if (mag > 0.12) {
            const end = worldToScreen(wx + wvx * 1.4, wy + wvy * 1.4);
            ctx.strokeStyle = 'rgba(225, 245, 255, 0.65)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(scr.x, scr.y);
            ctx.lineTo(end.x, end.y);
            ctx.stroke();
          }
        }
      }
    }

    // 3. 重心軌跡 ＆ 運動速度ベクトル ＆ 回転角速度表示 (4体乱戦 P1..P4 対応)
    if (res.showTrajectoryVectors && frames.length > 1) {
      const ownerColors: Record<string, string> = {
        P1: 'rgba(92, 208, 255, 0.85)',
        P2: 'rgba(255, 148, 76, 0.85)',
        P3: 'rgba(168, 255, 120, 0.85)',
        P4: 'rgba(236, 130, 255, 0.85)'
      };
      for (const owner of ['P1', 'P2', 'P3', 'P4'] as const) {
        ctx.strokeStyle = ownerColors[owner];
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= curIdx; i++) {
          const rSnap = frames[i].rulers.find((x) => x.owner === owner);
          if (!rSnap) continue;
          const pt = worldToScreen(rSnap.pos.x, rSnap.pos.y);
          if (!started) {
            ctx.moveTo(pt.x, pt.y);
            started = true;
          } else {
            ctx.lineTo(pt.x, pt.y);
          }
        }
        ctx.stroke();
      }

      if (curFrame) {
        for (const rl of curFrame.rulers) {
          const start = worldToScreen(rl.pos.x, rl.pos.y);
          const end = worldToScreen(rl.pos.x + rl.vel.x * 0.14, rl.pos.y + rl.vel.y * 0.14);
          ctx.strokeStyle = '#62f5b8';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  /**
   * 研究モード操作パネル（シークバー・0.25xスロー・コマ送り・可視化レイヤートグル・URL/GIF出力）
   */
  public drawControlsHud(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    const res = state.research;
    const panelW = Math.min(880, vw - 28);
    const panelH = 106;
    const px = (vw - panelW) * 0.5;
    const py = vh - panelH - 12;

    ctx.save();
    registerHit(px, py, panelW, panelH, 'BLOCKED');

    ctx.fillStyle = 'rgba(11, 17, 26, 0.94)';
    ctx.strokeStyle = 'rgba(92, 212, 255, 0.52)';
    ctx.lineWidth = 1.8;
    roundRect(ctx, px, py, panelW, panelH, 15);
    ctx.fill();
    ctx.stroke();

    // シークバー
    const barX = px + 20;
    const barY = py + 16;
    const barW = panelW - 40;
    const barH = 14;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(ctx, barX, barY, barW, barH, 7);
    ctx.fill();

    const ratio = res.totalFrames > 1 ? res.frameCursor / (res.totalFrames - 1) : 0;
    ctx.fillStyle = '#58c4ff';
    roundRect(ctx, barX, barY, Math.max(10, barW * ratio), barH, 7);
    ctx.fill();

    // シークバーを20分割クリック領域として登録し直感シークを可能にする
    const segs = 24;
    for (let s = 0; s < segs; s++) {
      const sx = barX + (barW * s) / segs;
      registerHit(sx, barY - 4, barW / segs + 1, barH + 8, {
        type: 'RESEARCH_SEEK_RATIO',
        ratio: s / (segs - 1)
      });
    }

    // 下段ボタン列
    const by = py + 44;
    const bh = 44;
    let cursorX = px + 18;

    const addBtn = (w: number, label: string, active: boolean, accent: string, action: Parameters<RegisterHitFn>[4]): void => {
      ctx.fillStyle = active ? 'rgba(36, 78, 116, 0.94)' : 'rgba(22, 30, 44, 0.88)';
      ctx.strokeStyle = active ? accent : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.4;
      roundRect(ctx, cursorX, by, w, bh, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0f7ff';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cursorX + w * 0.5, by + bh * 0.5 + 0.5);
      registerHit(cursorX, by, w, bh, action);
      cursorX += w + 8;
    };

    addBtn(46, '◀|', false, '#58c4ff', { type: 'RESEARCH_STEP_FRAME', delta: -1 });
    addBtn(62, res.isPlaying ? '❚❚' : '▶', res.isPlaying, '#62f0b5', { type: 'RESEARCH_TOGGLE_PLAY' });
    addBtn(46, '|▶', false, '#58c4ff', { type: 'RESEARCH_STEP_FRAME', delta: 1 });
    addBtn(68, `${res.speedRate}x`, res.speedRate < 1, '#ffd166', { type: 'RESEARCH_CYCLE_SPEED' });

    addBtn(98, '気圧マップ', res.showPressureHeatmap, '#38e8ff', {
      type: 'RESEARCH_TOGGLE_LAYER',
      layer: 'PRESSURE'
    });
    addBtn(98, '風・結露', res.showWindCondensationMap, '#7bf0ff', {
      type: 'RESEARCH_TOGGLE_LAYER',
      layer: 'WIND_WET'
    });
    addBtn(92, '運動軌跡', res.showTrajectoryVectors, '#62f0b5', {
      type: 'RESEARCH_TOGGLE_LAYER',
      layer: 'TRAJECTORY'
    });

    addBtn(104, res.shareUrlCopiedFlashSec > 0 ? '✓ URLコピー済' : '🔗 URL共有', true, '#ffd166', {
      type: 'SHARE_REPLAY_URL'
    });
    addBtn(
      98,
      res.gifExporting ? '生成中...' : state.isWebTrial ? '🔒 GIF保存' : '🎬 GIF保存',
      true,
      '#ff9248',
      {
        type: 'EXPORT_BEST_GIF'
      }
    );
    addBtn(68, '✕ 戻る', false, '#ff7575', { type: 'CLOSE_MODAL' });

    ctx.restore();
  }
}
