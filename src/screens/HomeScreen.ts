import { buildVisualQrMatrix } from '../core/PRNG';
import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS, SeriesShell } from '../ui/SeriesShell';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';
import type { RegisterHitFn } from './TutorialOverlay';

/**
 * ホーム画面・ソロ全25ステージ選択・2P対戦ロビー画面
 * シリーズ共通デザイン（深緑の黒板スレート #1B2A24 × 生成りチョーク #F4F1EA × 黄チョーク #F2B705 × 赤ペン採点 #E05A47）準拠
 */
export class HomeScreen {
  public drawHomeHud(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    ctx.save();

    // 上部ミニマル計器 HUD（高さ 48px 固定共通シェル）
    SeriesShell.drawTopHud(ctx, {
      vw,
      gameTitle: 'RULER FLICK',
      seriesIndexLabel: '01/06',
      centerPrimaryMetric: `RANK.${state.playerRank}   |   ★ ${state.playerProfile.points.toLocaleString()} PT`,
      centerAccent: SERIES_COLORS.accentPrimary,
      isMuted: state.isMuted,
      isResearchActive: state.activeModal === 'RESEARCH',
      showResearchToggle: true,
      showBackHomeButton: false,
      showInfoToggle: true,
      isInfoActive: state.showAllCallouts,
      isWebDemo: state.isWebTrial,
      registerHit
    });

    // 下部アクションドック（角丸チョーク枠のコンパクトな5モード選択）
    const btnCount = 5;
    const gap = 12;
    const totalW = Math.min(860, vw - 32);
    const btnW = (totalW - gap * (btnCount - 1)) / btnCount;
    const btnH = 62;
    const startX = (vw - totalW) * 0.5;
    const btnY = vh - btnH - 14;

    const navItems: Array<{
      icon: string;
      label: string;
      accent: string;
      action: Parameters<RegisterHitFn>[4];
    }> = [
      {
        icon: '⚔',
        label: state.isWebTrial ? 'SOLO [1-5]' : 'SOLO [25]',
        accent: SERIES_COLORS.accentPrimary,
        action: { type: 'NAVIGATE', route: 'SOLO_SELECT' }
      },
      {
        icon: '👑',
        label: state.isWebTrial ? '4P ROYAL 🔒' : '4P ROYAL',
        accent: SERIES_COLORS.accentDanger,
        action: { type: 'START_ROYAL' }
      },
      {
        icon: '⚡',
        label: '2P VERSUS',
        accent: SERIES_COLORS.accentPhysics,
        action: { type: 'NAVIGATE', route: 'VERSUS_LOBBY' }
      },
      {
        icon: '📐',
        label: '購買・図鑑',
        accent: SERIES_COLORS.accentSuccess,
        action: { type: 'OPEN_MODAL', modal: 'LIBRARY_SHOP' }
      },
      {
        icon: '⚙',
        label: state.isWebTrial ? 'RULES 🔒' : 'RULES',
        accent: SERIES_COLORS.textPrimary,
        action: { type: 'OPEN_MODAL', modal: 'RULE_EDITOR' }
      }
    ];

    navItems.forEach((nav, idx) => {
      const bx = startX + idx * (btnW + gap);
      ctx.fillStyle = SERIES_COLORS.bgSurfaceAlpha;
      ctx.strokeStyle = nav.accent;
      ctx.lineWidth = 1.8;
      chalkRoundRect(ctx, bx, btnY, btnW, btnH, 13);
      ctx.fill();
      ctx.stroke();

      // 内側チョーク細線
      ctx.strokeStyle = SERIES_COLORS.borderChalk;
      ctx.lineWidth = 0.8;
      chalkRoundRect(ctx, bx + 3, btnY + 3, btnW - 6, btnH - 6, 10);
      ctx.stroke();

      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = nav.accent;
      ctx.font = `20px ${SERIES_FONTS.sans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(nav.icon, bx + btnW * 0.5, btnY + 22);

      ctx.fillStyle = SERIES_COLORS.textPrimary;
      ctx.font = `800 12.5px ${SERIES_FONTS.sans}`;
      ctx.fillText(nav.label, bx + btnW * 0.5, btnY + 46);
      ctx.shadowColor = 'transparent';

      registerHit(bx, btnY, btnW, btnH, nav.action);
    });

    ctx.restore();
  }

  /**
   * ソロ全25ステージ選択画面（黒板スレート × 赤ペン花丸クリア印）
   */
  public drawSoloSelectScreen(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    getNpc: (id: string) => {
      name: string;
      level: number;
      avatar: { bgHex: string; hairHex: string; hasGlasses?: boolean; hasCrown?: boolean };
    },
    registerHit: RegisterHitFn
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(22, 34, 29, 0.94)';
    ctx.fillRect(0, 0, vw, vh);
    registerHit(0, 0, vw, vh, 'BLOCKED');

    this.drawSubScreenHeader(
      ctx,
      vw,
      state.isWebTrial ? 'SOLO STAGES [WEB試遊: 1-5 / 全25話は無料DL本編]' : 'SOLO 25 STAGES [SERIES: 01/06]',
      registerHit,
      state.isWebTrial
    );

    const padX = Math.max(20, (vw - 960) * 0.5);
    const gridW = vw - padX * 2;
    const topY = 68;
    const gridH = vh - topY - 20;
    const cols = 5;
    const rows = 5;
    const gapX = 10;
    const gapY = 9;
    const cw = (gridW - gapX * (cols - 1)) / cols;
    const ch = (gridH - gapY * (rows - 1)) / rows;

    const envAccents = [
      SERIES_COLORS.accentPrimary,
      SERIES_COLORS.textPrimary,
      SERIES_COLORS.accentPhysics,
      '#F59E0B',
      SERIES_COLORS.accentDanger
    ];

    state.allStages.forEach((st, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const sx = padX + col * (cw + gapX);
      const sy = topY + row * (ch + gapY);

      const isTrialLocked = state.isWebTrial && st.stageNumber > state.trialMaxStage;
      const unlocked = !isTrialLocked && st.stageNumber <= state.playerProfile.unlockedStage;
      const cleared = state.playerProfile.clearedStages.includes(st.stageNumber);
      const npc = getNpc(st.npcId);
      const accent = envAccents[st.envIndex] ?? SERIES_COLORS.accentPrimary;

      ctx.fillStyle = isTrialLocked
        ? 'rgba(27, 42, 36, 0.72)'
        : unlocked
          ? SERIES_COLORS.bgSurface
          : 'rgba(20, 31, 26, 0.65)';
      ctx.strokeStyle = isTrialLocked
        ? 'rgba(242, 183, 5, 0.42)'
        : !unlocked
          ? 'rgba(244, 241, 234, 0.10)'
          : cleared
            ? SERIES_COLORS.accentSuccess
            : SERIES_COLORS.borderChalkStrong;
      ctx.lineWidth = cleared ? 2.0 : 1.3;
      chalkRoundRect(ctx, sx, sy, cw, ch, 10);
      ctx.fill();
      ctx.stroke();

      // NPCミニアバター
      this.drawNpcMiniAvatar(ctx, sx + 22, sy + ch * 0.5, 13, npc.avatar, unlocked);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isTrialLocked
        ? SERIES_COLORS.accentPrimary
        : unlocked
          ? SERIES_COLORS.textPrimary
          : 'rgba(184, 196, 190, 0.4)';
      ctx.font = `800 11.5px ${SERIES_FONTS.sans}`;
      const shortTitle = st.title.length > 8 ? `${st.title.slice(0, 8)}…` : st.title;
      ctx.fillText(`${st.stageNumber}.${shortTitle}${!unlocked && !isTrialLocked ? ' 🔒' : ''}`, sx + 40, sy + ch * 0.34);

      ctx.fillStyle = isTrialLocked
        ? SERIES_COLORS.textSecondary
        : unlocked
          ? accent
          : 'rgba(184, 196, 190, 0.32)';
      ctx.font = `700 10.5px ${SERIES_FONTS.mono}`;
      ctx.fillText(
        isTrialLocked ? '🔒 無料DL本編で解放' : `Lv.${npc.level} ${npc.name.slice(0, 7)}`,
        sx + 40,
        sy + ch * 0.70
      );

      // クリア済みステージには右上に赤ペン先生のミニ花丸スタンプを押印！
      if (cleared && !isTrialLocked) {
        SeriesShell.drawHanamaruStamp(ctx, sx + cw - 18, sy + 18, 12, 1);
      }

      registerHit(sx, sy, cw, ch, { type: 'SELECT_SOLO_STAGE', stageNumber: st.stageNumber });
    });

    ctx.restore();
  }

  /**
   * 2P対戦ロビー画面（黒板スレート統一）
   */
  public drawVersusLobbyScreen(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(22, 34, 29, 0.94)';
    ctx.fillRect(0, 0, vw, vh);
    registerHit(0, 0, vw, vh, 'BLOCKED');

    this.drawSubScreenHeader(ctx, vw, '2P VERSUS MODE [SERIES: 01/06]', registerHit, state.isWebTrial);

    const boxW = Math.min(860, vw - 40);
    const startX = (vw - boxW) * 0.5;
    const cardW = (boxW - 24) / 3;
    const cardH = Math.min(380, vh - 110);
    const cardY = 84;

    this.drawLobbyModeCard(
      ctx,
      startX,
      cardY,
      cardW,
      cardH,
      SERIES_COLORS.accentPhysics,
      '🔄 180° 対面 2P',
      '1台平置き・ターン毎に自動反転',
      'START',
      registerHit,
      { type: 'START_VERSUS', subMode: 'PASS_FACE_TO_FACE' }
    );

    this.drawLobbyModeCard(
      ctx,
      startX + cardW + 12,
      cardY,
      cardW,
      cardH,
      SERIES_COLORS.accentSuccess,
      '⌨ ホットシート 2P',
      'マウス交互 + WASD / 矢印キー対応',
      'START',
      registerHit,
      { type: 'START_VERSUS', subMode: 'HOTSEAT_PC' }
    );

    const p3X = startX + (cardW + 12) * 2;
    SeriesShell.drawChalkPanel(ctx, p3X, cardY, cardW, cardH, 14, SERIES_COLORS.accentPrimary, SERIES_COLORS.bgSurface);

    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.font = `800 16px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.isWebTrial ? '📡 P2P 通信対戦 🔒' : '📡 P2P 通信対戦', p3X + cardW * 0.5, cardY + 30);

    ctx.fillStyle = state.isWebTrial ? SERIES_COLORS.accentDanger : SERIES_COLORS.textSecondary;
    ctx.font = `700 11px ${SERIES_FONTS.mono}`;
    ctx.fillText(
      state.isWebTrial ? '無料DL本編でオンライン対戦解放' : `STATUS: ${state.p2pStatus} [PIN:${state.p2pRoomPin}]`,
      p3X + cardW * 0.5,
      cardY + 54
    );

    const qrMatrix = buildVisualQrMatrix(state.p2pSignalToken || `PIN:${state.p2pRoomPin}`);
    const qrPx = 112;
    const qrX = p3X + (cardW - qrPx) * 0.5;
    const qrY = cardY + 72;
    ctx.fillStyle = SERIES_COLORS.textPrimary;
    chalkRoundRect(ctx, qrX - 6, qrY - 6, qrPx + 12, qrPx + 12, 6);
    ctx.fill();
    const cell = qrPx / qrMatrix.length;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    qrMatrix.forEach((row, ry) => {
      row.forEach((bit, rx) => {
        if (bit) ctx.fillRect(qrX + rx * cell, qrY + ry * cell, cell + 0.4, cell + 0.4);
      });
    });

    const bw = cardW - 28;
    const bx = p3X + 14;
    SeriesShell.drawChalkButton(
      ctx,
      bx,
      qrY + qrPx + 18,
      bw,
      34,
      '① 4桁ルーム作成 (HOST)',
      { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: 11.5 },
      { type: 'P2P_CREATE_ROOM' },
      registerHit
    );
    SeriesShell.drawChalkButton(
      ctx,
      bx,
      qrY + qrPx + 58,
      bw,
      34,
      '② 4桁PINで参加 (GUEST)',
      { active: false, accent: SERIES_COLORS.accentPhysics, fontSize: 11.5 },
      { type: 'P2P_JOIN_PIN_PROMPT' },
      registerHit
    );
    SeriesShell.drawChalkButton(
      ctx,
      bx,
      qrY + qrPx + 98,
      bw * 0.48,
      32,
      '招待コピー',
      { active: false, accent: SERIES_COLORS.accentPrimary, fontSize: 11 },
      { type: 'P2P_COPY_OFFER' },
      registerHit
    );
    SeriesShell.drawChalkButton(
      ctx,
      bx + bw * 0.52,
      qrY + qrPx + 98,
      bw * 0.48,
      32,
      'コード応答',
      { active: false, accent: SERIES_COLORS.accentSuccess, fontSize: 11 },
      { type: 'P2P_PASTE_TOKEN_PROMPT' },
      registerHit
    );

    ctx.restore();
  }

  private drawLobbyModeCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    accent: string,
    title: string,
    sub: string,
    btnText: string,
    registerHit: RegisterHitFn,
    action: Parameters<RegisterHitFn>[4]
  ): void {
    SeriesShell.drawChalkPanel(ctx, x, y, w, h, 14, accent, SERIES_COLORS.bgSurface);

    ctx.fillStyle = accent;
    ctx.font = `800 17px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, x + w * 0.5, y + 48);

    ctx.fillStyle = SERIES_COLORS.textSecondary;
    ctx.font = `12.5px ${SERIES_FONTS.sans}`;
    ctx.fillText(sub, x + w * 0.5, y + 84);

    SeriesShell.drawChalkButton(
      ctx,
      x + 22,
      y + h - 62,
      w - 44,
      42,
      btnText,
      { active: true, accent, fontSize: 13.5, mono: true },
      action === 'BLOCKED' ? undefined : action,
      registerHit
    );
  }

  private drawSubScreenHeader(
    ctx: CanvasRenderingContext2D,
    vw: number,
    title: string,
    registerHit: RegisterHitFn,
    isWebTrial = false
  ): void {
    ctx.fillStyle = 'rgba(22, 35, 30, 0.96)';
    ctx.fillRect(0, 0, vw, 54);
    ctx.strokeStyle = SERIES_COLORS.borderChalk;
    ctx.beginPath();
    ctx.moveTo(0, 54);
    ctx.lineTo(vw, 54);
    ctx.stroke();

    SeriesShell.drawChalkButton(
      ctx,
      16,
      8,
      94,
      38,
      '← HOME',
      { active: false, accent: SERIES_COLORS.accentPrimary, fontSize: 12 },
      { type: 'NAVIGATE', route: 'HOME' },
      registerHit
    );

    SeriesShell.drawChalkButton(
      ctx,
      118,
      8,
      128,
      38,
      '📅 本日の課題',
      { active: true, accent: SERIES_COLORS.accentSuccess, fontSize: 11.5 },
      { type: 'START_DAILY_CHALLENGE' },
      registerHit
    );

    if (isWebTrial) {
      SeriesShell.drawChalkButton(
        ctx,
        vw - 278,
        8,
        142,
        38,
        '📥 無料本編DL',
        { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: 11.5 },
        {
          type: 'OPEN_UPGRADE_MODAL',
          reason: '全25ステージ・4体乱戦・全32種闇文具収録の本編（$0 無料）'
        },
        registerHit
      );
    }

    SeriesShell.drawChalkButton(
      ctx,
      vw - 128,
      8,
      112,
      38,
      '⚙ RULES',
      { active: false, accent: SERIES_COLORS.textPrimary, fontSize: 12 },
      { type: 'OPEN_MODAL', modal: 'RULE_EDITOR' },
      registerHit
    );

    ctx.fillStyle = SERIES_COLORS.textPrimary;
    ctx.font = `800 15.5px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, vw * 0.5 - (isWebTrial ? 34 : 0), 27);
  }

  public drawNpcMiniAvatar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    avatar: { bgHex: string; hairHex: string; hasGlasses?: boolean; hasCrown?: boolean },
    unlocked: boolean
  ): void {
    ctx.save();
    ctx.globalAlpha = unlocked ? 1 : 0.35;
    ctx.fillStyle = avatar.bgHex;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fde2c4';
    ctx.beginPath();
    ctx.arc(cx, cy + 1, r * 0.68, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = avatar.hairHex;
    ctx.beginPath();
    ctx.arc(cx, cy - 1, r * 0.7, Math.PI, 0);
    ctx.fill();

    if (avatar.hasGlasses) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(cx - 6, cy - 2, 5, 4);
      ctx.strokeRect(cx + 1, cy - 2, 5, 4);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(cx - 4, cy - 1, 2, 2);
      ctx.fillRect(cx + 2, cy - 1, 2, 2);
    }

    if (avatar.hasCrown) {
      ctx.fillStyle = SERIES_COLORS.accentPrimary;
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy - r + 2);
      ctx.lineTo(cx, cy - r - 4);
      ctx.lineTo(cx + 6, cy - r + 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
