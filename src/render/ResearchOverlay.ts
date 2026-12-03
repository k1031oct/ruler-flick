import type { ResearchFrameSnapshot } from '../core/ReplayEngine';
import type { SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { RegisterHitFn } from '../screens/TutorialOverlay';
import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS, SeriesShell } from '../ui/SeriesShell';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';

/**
 * シリーズ共通「物理観測計器モード（ResearchOverlay）」
 * (`00_共通デザインガイドライン_SERIES_DESIGN_SYSTEM` Sec 1.3 完全準拠)
 * ・気圧偏差：青(#4CC9F0)〜赤(#E05A47)のヒートマップ表示
 * ・運動量フロー：水色チョーク(--accent-physics)の流線矢印ベクトル
 * ・下部黒板計器ドック：シークバー・スロー・URL共有・GIF保存・Xポスト統合
 */
export class ResearchOverlay {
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

    // 1. 気圧偏差ヒートマップ（正圧エアクッション＝水色チョーク #4CC9F0 / 負圧急ブレーキ・傷＝赤ペン朱色 #E05A47）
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
            ctx.fillStyle = `rgba(224, 90, 71, ${Math.min(0.48, rough * 0.48)})`;
            ctx.fillRect(scr.x - boxPx * 0.5, scr.y - boxPx * 0.5, boxPx, boxPx);
          } else if (gloss > 0.78) {
            ctx.fillStyle = `rgba(76, 201, 240, ${(gloss - 0.72) * 0.55})`;
            ctx.fillRect(scr.x - boxPx * 0.5, scr.y - boxPx * 0.5, boxPx, boxPx);
          }
        }
      }

      if (curFrame) {
        for (const rl of curFrame.rulers) {
          const scr = worldToScreen(rl.pos.x, rl.pos.y);
          if (rl.airRatio > 0.2) {
            ctx.strokeStyle = `rgba(76, 201, 240, ${0.45 + rl.airRatio * 0.5})`;
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(scr.x, scr.y, (3.5 + rl.airRatio * 4.5) * pxPerCm, 0, Math.PI * 2);
            ctx.stroke();
          }
          if (rl.negSnapRatio > 0.2) {
            ctx.strokeStyle = `rgba(224, 90, 71, ${0.5 + rl.negSnapRatio * 0.5})`;
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(scr.x, scr.y, (3.0 + rl.negSnapRatio * 3.5) * pxPerCm, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }

    // 2. 気流流線ベクトル（水色チョーク #4CC9F0）＆ 表面張力・熱分布マップ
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
            ctx.fillStyle = `rgba(76, 201, 240, ${film * 0.55})`;
            ctx.beginPath();
            ctx.arc(scr.x, scr.y, 5, 0, Math.PI * 2);
            ctx.fill();
          } else if (temp > 0.62) {
            ctx.fillStyle = `rgba(242, 183, 5, ${(temp - 0.55) * 0.72})`;
            ctx.beginPath();
            ctx.arc(scr.x, scr.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }

          const wvx = grid.windX[idx];
          const wvy = grid.windY[idx];
          const mag = Math.hypot(wvx, wvy);
          if (mag > 0.12) {
            const end = worldToScreen(wx + wvx * 1.5, wy + wvy * 1.5);
            ctx.strokeStyle = 'rgba(76, 201, 240, 0.78)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(scr.x, scr.y);
            ctx.lineTo(end.x, end.y);
            ctx.stroke();
          }
        }
      }
    }

    // 3. 運動量フロー流線ベクトル（水色チョーク #4CC9F0）＆ 重心軌跡 (P1..P4)
    if (res.showTrajectoryVectors && frames.length > 1) {
      const ownerColors: Record<string, string> = {
        P1: SERIES_COLORS.accentPhysics,
        P2: SERIES_COLORS.accentDanger,
        P3: SERIES_COLORS.accentSuccess,
        P4: SERIES_COLORS.accentPrimary
      };
      for (const owner of ['P1', 'P2', 'P3', 'P4'] as const) {
        ctx.strokeStyle = ownerColors[owner];
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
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
      ctx.setLineDash([]);

      if (curFrame) {
        for (const rl of curFrame.rulers) {
          const start = worldToScreen(rl.pos.x, rl.pos.y);
          const end = worldToScreen(rl.pos.x + rl.vel.x * 0.15, rl.pos.y + rl.vel.y * 0.15);
          const ang = Math.atan2(end.y - start.y, end.x - start.x);
          ctx.strokeStyle = SERIES_COLORS.accentPhysics;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
          if (Math.hypot(end.x - start.x, end.y - start.y) > 6) {
            ctx.lineTo(end.x - Math.cos(ang - 0.45) * 7, end.y - Math.sin(ang - 0.45) * 7);
            ctx.moveTo(end.x, end.y);
            ctx.lineTo(end.x - Math.cos(ang + 0.45) * 7, end.y - Math.sin(ang + 0.45) * 7);
          }
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  /**
   * 物理観測計器モード操作パネル（黒板スレート統一 ＋ 全作共通 URL/GIF/X ドック搭載）
   */
  public drawControlsHud(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    const res = state.research;
    const panelW = Math.min(910, vw - 24);
    const panelH = 104;
    const px = (vw - panelW) * 0.5;
    const py = vh - panelH - 10;

    ctx.save();
    registerHit(px, py, panelW, panelH, 'BLOCKED');

    SeriesShell.drawChalkPanel(ctx, px, py, panelW, panelH, 14, SERIES_COLORS.accentPhysics, SERIES_COLORS.bgSurfaceAlpha);

    // 上段：シークバー ＋ 等幅フレームカウンタ
    const barX = px + 18;
    const barY = py + 15;
    const barW = panelW - 148;
    const barH = 13;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.strokeStyle = SERIES_COLORS.borderChalk;
    chalkRoundRect(ctx, barX, barY, barW, barH, 6);
    ctx.fill();
    ctx.stroke();

    const ratio = res.totalFrames > 1 ? res.frameCursor / (res.totalFrames - 1) : 0;
    ctx.fillStyle = SERIES_COLORS.accentPhysics;
    chalkRoundRect(ctx, barX, barY, Math.max(10, barW * ratio), barH, 6);
    ctx.fill();

    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.font = `700 10.5px ${SERIES_FONTS.mono}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `F:${String(Math.floor(res.frameCursor)).padStart(3, '0')}/${String(res.totalFrames).padStart(3, '0')}`,
      px + panelW - 18,
      barY + 6.5
    );

    const segs = 24;
    for (let s = 0; s < segs; s++) {
      const sx = barX + (barW * s) / segs;
      registerHit(sx, barY - 4, barW / segs + 1, barH + 8, {
        type: 'RESEARCH_SEEK_RATIO',
        ratio: s / (segs - 1)
      });
    }

    // 下段：計器ボタン列
    const by = py + 42;
    const bh = 44;
    let cursorX = px + 14;

    const addBtn = (
      w: number,
      label: string,
      active: boolean,
      accent: string,
      action: Parameters<RegisterHitFn>[4],
      mono = false
    ): void => {
      if (action !== 'BLOCKED') {
        SeriesShell.drawChalkButton(ctx, cursorX, by, w, bh, label, { active, accent, fontSize: 11.5, mono }, action, registerHit);
      }
      cursorX += w + 6;
    };

    addBtn(42, '◀|', false, SERIES_COLORS.accentPhysics, { type: 'RESEARCH_STEP_FRAME', delta: -1 }, true);
    addBtn(54, res.isPlaying ? '❚❚' : '▶', res.isPlaying, SERIES_COLORS.accentSuccess, { type: 'RESEARCH_TOGGLE_PLAY' }, true);
    addBtn(42, '|▶', false, SERIES_COLORS.accentPhysics, { type: 'RESEARCH_STEP_FRAME', delta: 1 }, true);
    addBtn(58, `${res.speedRate}x`, res.speedRate < 1, SERIES_COLORS.accentPrimary, { type: 'RESEARCH_CYCLE_SPEED' }, true);

    addBtn(88, '気圧偏差', res.showPressureHeatmap, SERIES_COLORS.accentDanger, {
      type: 'RESEARCH_TOGGLE_LAYER',
      layer: 'PRESSURE'
    });
    addBtn(88, '気流・熱', res.showWindCondensationMap, SERIES_COLORS.accentPhysics, {
      type: 'RESEARCH_TOGGLE_LAYER',
      layer: 'WIND_WET'
    });
    addBtn(84, '運動流線', res.showTrajectoryVectors, SERIES_COLORS.accentSuccess, {
      type: 'RESEARCH_TOGGLE_LAYER',
      layer: 'TRAJECTORY'
    });

    addBtn(94, res.shareUrlCopiedFlashSec > 0 ? '✓ COPIED' : '🔗 URL共有', res.shareUrlCopiedFlashSec > 0, SERIES_COLORS.accentPrimary, {
      type: 'SHARE_REPLAY_URL'
    });
    addBtn(90, res.gifExporting ? '生成中...' : '🎬 GIF保存', true, SERIES_COLORS.accentSuccess, {
      type: 'EXPORT_BEST_GIF'
    });
    addBtn(72, '𝕏 ポスト', false, SERIES_COLORS.textPrimary, {
      type: 'SHARE_TO_X'
    });
    addBtn(64, '✕ 戻る', false, SERIES_COLORS.accentDanger, { type: 'CLOSE_MODAL' });

    ctx.restore();
  }
}
