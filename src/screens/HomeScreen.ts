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

    // 【V3.0】迷わず遊べる大きな「▶ あそぶ」ボタン（ウィザード形式モード選択の入口）
    const playW = Math.min(300, vw - 40);
    const playH = 58;
    const playX = (vw - playW) * 0.5;
    const playY = btnY - playH - 16;
    const pulse = 1 + Math.sin(this.clock * 3.2) * 0.025;
    ctx.save();
    ctx.translate(playX + playW * 0.5, playY + playH * 0.5);
    ctx.scale(pulse, pulse);
    ctx.translate(-(playX + playW * 0.5), -(playY + playH * 0.5));
    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.strokeStyle = SERIES_COLORS.textPrimary;
    ctx.lineWidth = 2.2;
    chalkRoundRect(ctx, playX, playY, playW, playH, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.beginPath();
    ctx.moveTo(playX + 34, playY + 17);
    ctx.lineTo(playX + 56, playY + playH * 0.5);
    ctx.lineTo(playX + 34, playY + playH - 17);
    ctx.closePath();
    ctx.fill();
    ctx.font = `900 22px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('あそぶ', playX + playW * 0.5 + 14, playY + playH * 0.5 + 1);
    ctx.restore();
    registerHit(playX, playY, playW, playH, { type: 'OPEN_MODE_WIZARD' });

    // 【V3.0】初回ミニガイド（文字ゼロ 3ステップ図解：つまむ → 引く → はなす）
    if (state.showMiniGuide && !state.modeWizard.open) {
      this.drawMiniGuide(ctx, vw, playY - 12, registerHit);
    }

    // 【V3.0】ウィザード形式モード選択（1人 / 2人 → 通常 / 王様護衛 / カオス）
    if (state.modeWizard.open) {
      this.drawModeWizard(ctx, state, vw, vh, registerHit);
    }

    ctx.restore();
  }

  private clock = 0;

  /** 毎フレームの時計（Renderer から更新） */
  public tick(dt: number): void {
    this.clock += Math.max(0, Math.min(0.1, dt));
  }

  /**
   * 文字ゼロ・3コマのミニガイド（定規の端をつまむ → 引っ張る（波紋が広がる）→ はなすと相手が机から落ちる）
   */
  private drawMiniGuide(ctx: CanvasRenderingContext2D, vw: number, bottomY: number, registerHit: RegisterHitFn): void {
    const cardW = 150;
    const cardH = 92;
    const gap = 26;
    const totalW = cardW * 3 + gap * 2;
    const x0 = (vw - totalW) * 0.5;
    const y0 = bottomY - cardH;
    const t = (this.clock % 3.6) / 3.6;
    const activeStep = Math.floor(t * 3);

    ctx.save();
    registerHit(x0 - 8, y0 - 8, totalW + 16, cardH + 16, 'BLOCKED');
    for (let i = 0; i < 3; i++) {
      const cx = x0 + i * (cardW + gap);
      const on = i === activeStep;
      ctx.globalAlpha = on ? 1 : 0.55;
      ctx.fillStyle = SERIES_COLORS.bgSurfaceAlpha;
      ctx.strokeStyle = on ? SERIES_COLORS.accentPrimary : SERIES_COLORS.borderChalk;
      ctx.lineWidth = on ? 2 : 1.2;
      chalkRoundRect(ctx, cx, y0, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();
      // 番号ドット（①②③ をドット数で表現）
      ctx.fillStyle = SERIES_COLORS.accentPrimary;
      for (let d = 0; d <= i; d++) {
        ctx.beginPath();
        ctx.arc(cx + 14 + d * 9, y0 + 13, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      const midX = cx + cardW * 0.5;
      const midY = y0 + cardH * 0.58;
      const local = on ? (t * 3) % 1 : 0.5;
      // 自分の定規（青）
      const flyY = i === 2 ? -local * 26 : 0;
      ctx.fillStyle = 'rgba(76, 201, 240, 0.85)';
      ctx.fillRect(midX - 42, midY + 6 + flyY, 84, 12);
      if (i === 2) {
        // 相手の定規（橙）が机の外へ
        ctx.save();
        ctx.translate(midX + 6 + local * 20, y0 + 26 - local * 10);
        ctx.rotate(local * 1.6);
        ctx.globalAlpha *= 1 - local * 0.6;
        ctx.fillStyle = 'rgba(255, 154, 82, 0.9)';
        ctx.fillRect(-30, -5, 60, 10);
        ctx.restore();
      }
      const capX = midX + 30;
      const capY = midY + 12 + (i === 1 ? local * 16 : i === 2 ? 16 : 0);
      if (i >= 1) {
        // 波紋（強さ）
        ctx.strokeStyle = SERIES_COLORS.accentDanger;
        ctx.lineWidth = 1.6;
        const rings = i === 1 ? 1 + Math.floor(local * 3) : 3;
        for (let k = 1; k <= rings; k++) {
          ctx.globalAlpha = (on ? 1 : 0.55) * (1 - k * 0.22);
          ctx.beginPath();
          ctx.arc(midX + 30, midY + 12, 4 + k * 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = on ? 1 : 0.55;
      }
      if (i < 2) {
        // 鉛筆キャップ
        ctx.save();
        ctx.translate(capX, capY);
        ctx.rotate(-0.7);
        ctx.fillStyle = '#f2b82e';
        ctx.fillRect(10, -4, 34, 8);
        ctx.fillStyle = 'rgba(180, 232, 255, 0.85)';
        ctx.fillRect(-2, -5, 14, 10);
        ctx.restore();
      }
      // 次へ矢印
      if (i < 2) {
        ctx.globalAlpha = 0.7;
        ctx.strokeStyle = SERIES_COLORS.textPrimary;
        ctx.lineWidth = 2;
        const ax = cx + cardW + 6;
        const ay = y0 + cardH * 0.5;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax + 14, ay);
        ctx.moveTo(ax + 9, ay - 5);
        ctx.lineTo(ax + 14, ay);
        ctx.lineTo(ax + 9, ay + 5);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    // 閉じる ✕
    const clx = x0 + totalW - 4;
    const cly = y0 - 10;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.strokeStyle = SERIES_COLORS.borderChalkStrong;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(clx, cly, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = SERIES_COLORS.textPrimary;
    ctx.beginPath();
    ctx.moveTo(clx - 4, cly - 4);
    ctx.lineTo(clx + 4, cly + 4);
    ctx.moveTo(clx + 4, cly - 4);
    ctx.lineTo(clx - 4, cly + 4);
    ctx.stroke();
    registerHit(clx - 12, cly - 12, 24, 24, { type: 'DISMISS_MINI_GUIDE' });
    ctx.restore();
  }

  /**
   * ステップ式モード選択：① 1人で / 2人で → ② ふつう / 王様護衛 / カオス（無重力）
   */
  private drawModeWizard(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    const wz = state.modeWizard;
    ctx.save();
    ctx.fillStyle = SERIES_COLORS.bgBackdrop;
    ctx.fillRect(0, 0, vw, vh);
    registerHit(0, 0, vw, vh, 'BLOCKED');

    const pw = Math.min(760, vw - 40);
    const ph = Math.min(380, vh - 120);
    const px = (vw - pw) * 0.5;
    const py = (vh - ph) * 0.5 + 12;
    SeriesShell.drawChalkPanel(ctx, px, py, pw, ph, 18, SERIES_COLORS.accentPrimary, SERIES_COLORS.bgSurfaceAlpha);

    // ステップドット
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i <= wz.step ? SERIES_COLORS.accentPrimary : SERIES_COLORS.borderChalk;
      ctx.beginPath();
      ctx.arc(vw * 0.5 - 10 + i * 20, py + 26, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // 戻る
    SeriesShell.drawChalkButton(
      ctx,
      px + 16,
      py + 12,
      76,
      34,
      '← もどる',
      { active: false, accent: SERIES_COLORS.textPrimary, fontSize: 12 },
      { type: 'WIZARD_BACK' },
      registerHit
    );

    type Card = { label: string; accent: string; icon: (cx: number, cy: number, s: number) => void; action: Parameters<RegisterHitFn>[4] };
    const cards: Card[] =
      wz.step === 0
        ? [
            {
              label: 'ひとりで',
              accent: SERIES_COLORS.accentPrimary,
              icon: (cx, cy, sz) => this.drawPeopleIcon(ctx, cx, cy, sz, 1),
              action: { type: 'WIZARD_PICK_PLAYERS', players: 'SOLO' }
            },
            {
              label: 'ふたりで',
              accent: SERIES_COLORS.accentPhysics,
              icon: (cx, cy, sz) => this.drawPeopleIcon(ctx, cx, cy, sz, 2),
              action: { type: 'WIZARD_PICK_PLAYERS', players: 'VERSUS' }
            }
          ]
        : [
            {
              label: 'ふつう',
              accent: SERIES_COLORS.accentSuccess,
              icon: (cx, cy, sz) => this.drawRuleIcon(ctx, cx, cy, sz, 'STANDARD'),
              action: { type: 'WIZARD_PICK_RULE', rule: 'STANDARD' }
            },
            {
              label: '王様護衛',
              accent: SERIES_COLORS.accentPrimary,
              icon: (cx, cy, sz) => this.drawRuleIcon(ctx, cx, cy, sz, 'KINGS_GUARD'),
              action: { type: 'WIZARD_PICK_RULE', rule: 'KINGS_GUARD' }
            },
            {
              label: 'カオス',
              accent: SERIES_COLORS.accentPhysics,
              icon: (cx, cy, sz) => this.drawRuleIcon(ctx, cx, cy, sz, 'CHAOS'),
              action: { type: 'WIZARD_PICK_RULE', rule: 'CHAOS' }
            }
          ];

    const gap = 18;
    const cw = (pw - 48 - gap * (cards.length - 1)) / cards.length;
    const chh = ph - 96;
    cards.forEach((c, i) => {
      const cx = px + 24 + i * (cw + gap);
      const cy = py + 64;
      ctx.fillStyle = SERIES_COLORS.bgPrimary;
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 2.2;
      chalkRoundRect(ctx, cx, cy, cw, chh, 16);
      ctx.fill();
      ctx.stroke();
      c.icon(cx + cw * 0.5, cy + chh * 0.44, Math.min(cw, chh) * 0.34);
      ctx.fillStyle = SERIES_COLORS.textPrimary;
      ctx.font = `900 19px ${SERIES_FONTS.sans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.label, cx + cw * 0.5, cy + chh - 30);
      registerHit(cx, cy, cw, chh, c.action);
    });
    ctx.restore();
  }

  private drawPeopleIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, count: 1 | 2): void {
    const offsets = count === 1 ? [0] : [-size * 0.45, size * 0.45];
    const colors = count === 1 ? [SERIES_COLORS.accentPrimary] : [SERIES_COLORS.accentPhysics, '#ff9a52'];
    offsets.forEach((ox, i) => {
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.arc(cx + ox, cy - size * 0.35, size * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + size * 0.38, size * 0.42, size * 0.4, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    });
  }

  private drawRuleIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, kind: 'STANDARD' | 'KINGS_GUARD' | 'CHAOS'): void {
    ctx.save();
    // 机
    ctx.fillStyle = '#ab7b45';
    chalkRoundRect(ctx, cx - size, cy - size * 0.55, size * 2, size * 1.1, 8);
    ctx.fill();
    const t = this.clock;
    if (kind === 'STANDARD') {
      ctx.fillStyle = 'rgba(76, 201, 240, 0.95)';
      ctx.fillRect(cx - size * 0.7, cy + size * 0.15, size * 0.9, size * 0.18);
      ctx.save();
      const p = (t % 2) / 2;
      ctx.translate(cx + size * 0.55 + p * size * 0.6, cy - size * 0.25 - p * size * 0.4);
      ctx.rotate(p * 2);
      ctx.globalAlpha = 1 - p * 0.7;
      ctx.fillStyle = 'rgba(255, 154, 82, 0.95)';
      ctx.fillRect(-size * 0.4, -size * 0.08, size * 0.8, size * 0.16);
      ctx.restore();
    } else if (kind === 'KINGS_GUARD') {
      ctx.fillStyle = '#ffffff';
      chalkRoundRect(ctx, cx - size * 0.32, cy - size * 0.12, size * 0.64, size * 0.36, 4);
      ctx.fill();
      ctx.fillStyle = '#F2B705';
      const w = size * 0.5;
      const h = size * 0.34;
      const by = cy - size * 0.16 + Math.sin(t * 3) * 2;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.5, by);
      ctx.lineTo(cx - w * 0.5, by - h * 0.75);
      ctx.lineTo(cx - w * 0.25, by - h * 0.35);
      ctx.lineTo(cx, by - h);
      ctx.lineTo(cx + w * 0.25, by - h * 0.35);
      ctx.lineTo(cx + w * 0.5, by - h * 0.75);
      ctx.lineTo(cx + w * 0.5, by);
      ctx.closePath();
      ctx.fill();
    } else {
      // 浮かぶ定規と宇宙グリッド
      ctx.strokeStyle = 'rgba(76, 201, 240, 0.7)';
      ctx.lineWidth = 1;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(cx + k * size * 0.4, cy - size * 0.55);
        ctx.lineTo(cx + k * size * 0.4, cy + size * 0.55);
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.translate(cx + (i - 1) * size * 0.55, cy + Math.sin(t * 2 + i) * size * 0.18);
        ctx.rotate(Math.sin(t + i) * 0.6);
        ctx.fillStyle = ['rgba(76, 201, 240, 0.95)', 'rgba(255, 154, 82, 0.95)', '#ffffff'][i];
        ctx.fillRect(-size * 0.3, -size * 0.07, size * 0.6, size * 0.14);
        ctx.restore();
      }
    }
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
