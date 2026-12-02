import { buildVisualQrMatrix } from '../core/PRNG';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';
import type { RegisterHitFn } from './TutorialOverlay';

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
 * ホーム画面・ソロ全25ステージ選択・2P対戦ロビー画面のオーバーレイUI描画クラス
 * ホーム画面では中央の机上でマイセットのライブ試し弾き（テストフリック）がそのまま動作する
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

    // 左上：タイトルロゴバッジ
    const logoW = state.isWebTrial ? 236 : 210;
    ctx.fillStyle = 'rgba(14, 20, 30, 0.88)';
    ctx.strokeStyle = 'rgba(92, 200, 255, 0.48)';
    ctx.lineWidth = 1.6;
    roundRect(ctx, 18, 14, logoW, 44, 13);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eaf6ff';
    ctx.font = '900 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('RULER FLICK', 32, 36);
    ctx.fillStyle = state.isWebTrial ? '#fbbf24' : '#ff9248';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText(state.isWebTrial ? 'TRIAL V2.5' : 'V2.5', 166, 36);

    // テストプレイ版専用：上部常設「📥 完全版を入手」ゴールド導線ボタン
    if (state.isWebTrial) {
      const dlX = 264;
      const dlW = 166;
      const g = ctx.createLinearGradient(dlX, 14, dlX + dlW, 58);
      g.addColorStop(0, 'rgba(217, 119, 6, 0.95)');
      g.addColorStop(1, 'rgba(245, 158, 11, 0.95)');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.8;
      roundRect(ctx, dlX, 14, dlW, 44, 13);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 12.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📥 完全版を入手 (DL)', dlX + dlW * 0.5, 36.5);
      registerHit(dlX, 14, dlW, 44, {
        type: 'OPEN_UPGRADE_MODAL',
        reason: '全25ステージ・4体乱戦・全32種闇文具フル解放'
      });
    }

    // 右上：所持 PT ＆ 装備ランクバッジ ＋ [⛶] 全画面 ＋ [?] 図解 ＋ [♪] ミュート
    const rankText = `Rank.${state.playerRank}  ★ ${state.playerProfile.points.toLocaleString()} PT`;
    ctx.font = '700 14px system-ui, sans-serif';
    const ptW = Math.max(164, ctx.measureText(rankText).width + 28);
    const ptX = vw - ptW - 158;
    ctx.fillStyle = 'rgba(18, 25, 38, 0.90)';
    ctx.strokeStyle = '#ffd55e';
    roundRect(ctx, ptX, 14, ptW, 44, 13);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe27a';
    ctx.textAlign = 'center';
    ctx.fillText(rankText, ptX + ptW * 0.5, 36.5);

    // [⛶] ブラウザ全画面切替ボタン
    const fsX = vw - 150;
    this.drawCircleIconBtn(ctx, fsX, 14, 42, '#62f0b5', '⛶');
    registerHit(fsX, 14, 42, 42, { type: 'TOGGLE_FULLSCREEN' });

    // [?] モーション図解ボタン
    const helpX = vw - 102;
    this.drawCircleIconBtn(ctx, helpX, 14, 42, '#ffd166', '?');
    registerHit(helpX, 14, 42, 42, { type: 'OPEN_MODAL', modal: 'TUTORIAL' });

    // [♪] ミュートボタン
    const muteX = vw - 54;
    this.drawCircleIconBtn(ctx, muteX, 14, 42, state.isMuted ? '#ff7070' : '#9ee0ff', state.isMuted ? '✕' : '♪');
    registerHit(muteX, 14, 42, 42, { type: 'TOGGLE_MUTE' });

    // 下部：5大メイン導線アイコンボタン (SOLO / 4P ROYAL / 2P VERSUS / SHOP & SKIN / RULES)
    const btnCount = 5;
    const gap = 12;
    const totalW = Math.min(860, vw - 32);
    const btnW = (totalW - gap * (btnCount - 1)) / btnCount;
    const btnH = 64;
    const startX = (vw - totalW) * 0.5;
    const btnY = vh - btnH - 16;

    const navItems: Array<{
      icon: string;
      label: string;
      accent: string;
      action: Parameters<RegisterHitFn>[4];
    }> = [
      { icon: '⚔', label: state.isWebTrial ? 'SOLO (体験5話)' : 'SOLO 25', accent: '#58c4ff', action: { type: 'NAVIGATE', route: 'SOLO_SELECT' } },
      { icon: '👑', label: state.isWebTrial ? '4体乱戦 🔒' : '4体乱戦', accent: '#e879f9', action: { type: 'START_ROYAL' } },
      { icon: '⚡', label: '2P VERSUS', accent: '#ff9248', action: { type: 'NAVIGATE', route: 'VERSUS_LOBBY' } },
      { icon: '📐', label: '文具購買部', accent: '#62f0b5', action: { type: 'OPEN_MODAL', modal: 'LIBRARY_SHOP' } },
      { icon: '⚙', label: state.isWebTrial ? 'RULES 🔒' : 'RULES', accent: '#ffd166', action: { type: 'OPEN_MODAL', modal: 'RULE_EDITOR' } }
    ];

    navItems.forEach((nav, idx) => {
      const bx = startX + idx * (btnW + gap);
      ctx.fillStyle = 'rgba(15, 22, 34, 0.92)';
      ctx.strokeStyle = nav.accent;
      ctx.lineWidth = 1.8;
      roundRect(ctx, bx, btnY, btnW, btnH, 15);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = nav.accent;
      ctx.font = '22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(nav.icon, bx + btnW * 0.5, btnY + 24);

      ctx.fillStyle = '#f2f8ff';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText(nav.label, bx + btnW * 0.5, btnY + 48);

      registerHit(bx, btnY, btnW, btnH, nav.action);
    });

    ctx.restore();
  }

  /**
   * ソロ全25ステージ（5環境×5ステージ）＋ 個性派NPCキャラクター選択画面
   */
  public drawSoloSelectScreen(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    getNpc: (id: string) => { name: string; level: number; avatar: { bgHex: string; hairHex: string; hasGlasses?: boolean; hasCrown?: boolean } },
    registerHit: RegisterHitFn
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 15, 23, 0.88)';
    ctx.fillRect(0, 0, vw, vh);
    registerHit(0, 0, vw, vh, 'BLOCKED');

    // 上部バー
    this.drawSubScreenHeader(
      ctx,
      vw,
      state.isWebTrial ? 'SOLO STAGES  (体験版: 1〜5話まで / 6〜25話はDL完全版)' : 'SOLO 25 STAGES',
      registerHit,
      state.isWebTrial
    );

    const padX = Math.max(20, (vw - 960) * 0.5);
    const gridW = vw - padX * 2;
    const topY = 74;
    const gridH = vh - topY - 24;
    const cols = 5;
    const rows = 5;
    const gapX = 10;
    const gapY = 9;
    const cw = (gridW - gapX * (cols - 1)) / cols;
    const ch = (gridH - gapY * (rows - 1)) / rows;

    const envColors = ['#cfa069', '#94a3b8', '#38bdf8', '#fbbf24', '#a78bfa'];

    state.allStages.forEach((st, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const sx = padX + col * (cw + gapX);
      const sy = topY + row * (ch + gapY);

      const isTrialLocked = state.isWebTrial && st.stageNumber > state.trialMaxStage;
      const unlocked = !isTrialLocked && st.stageNumber <= state.playerProfile.unlockedStage;
      const cleared = state.playerProfile.clearedStages.includes(st.stageNumber);
      const npc = getNpc(st.npcId);
      const accent = envColors[st.envIndex] ?? '#58c4ff';

      ctx.fillStyle = isTrialLocked
        ? 'rgba(26, 22, 18, 0.84)'
        : unlocked
          ? 'rgba(20, 29, 44, 0.95)'
          : 'rgba(14, 18, 26, 0.72)';
      ctx.strokeStyle = isTrialLocked
        ? 'rgba(251, 191, 36, 0.38)'
        : !unlocked
          ? 'rgba(255,255,255,0.08)'
          : cleared
            ? '#52e5a8'
            : accent;
      ctx.lineWidth = cleared ? 2 : 1.3;
      roundRect(ctx, sx, sy, cw, ch, 11);
      ctx.fill();
      ctx.stroke();

      // プロシージャルNPC顔ミニアイコン
      this.drawNpcMiniAvatar(ctx, sx + 22, sy + ch * 0.5, 13, npc.avatar, unlocked);

      ctx.textAlign = 'left';
      ctx.fillStyle = isTrialLocked ? '#fcd34d' : unlocked ? '#eef6ff' : 'rgba(160,175,195,0.4)';
      ctx.font = '800 12px system-ui, sans-serif';
      const shortTitle = st.title.length > 8 ? `${st.title.slice(0, 8)}…` : st.title;
      const suffix = isTrialLocked ? '' : cleared ? '✓' : !unlocked ? '🔒' : '';
      ctx.fillText(`${st.stageNumber}.${shortTitle}${suffix}`, sx + 40, sy + ch * 0.34);

      ctx.fillStyle = isTrialLocked ? 'rgba(251, 191, 36, 0.85)' : unlocked ? accent : 'rgba(160,175,195,0.3)';
      ctx.font = '600 10.5px system-ui, sans-serif';
      ctx.fillText(
        isTrialLocked ? '🔒 DL完全版で解放' : `Lv.${npc.level} ${npc.name.slice(0, 8)}`,
        sx + 40,
        sy + ch * 0.70
      );

      registerHit(sx, sy, cw, ch, { type: 'SELECT_SOLO_STAGE', stageNumber: st.stageNumber });
    });

    ctx.restore();
  }

  /**
   * 2P対戦ロビー画面（対面180度反転 / PCホットシート / WebRTC P2P 4桁合言葉＆QR接続）
   */
  public drawVersusLobbyScreen(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 15, 23, 0.90)';
    ctx.fillRect(0, 0, vw, vh);
    registerHit(0, 0, vw, vh, 'BLOCKED');

    this.drawSubScreenHeader(ctx, vw, '2P VERSUS MODE', registerHit, state.isWebTrial);

    const boxW = Math.min(860, vw - 40);
    const startX = (vw - boxW) * 0.5;
    const cardW = (boxW - 24) / 3;
    const cardH = Math.min(380, vh - 120);
    const cardY = 92;

    // 1. 対面 180度自動反転モード (Android / Tablet / PC 平置き対応)
    this.drawLobbyModeCard(
      ctx,
      startX,
      cardY,
      cardW,
      cardH,
      '#58c4ff',
      '🔄 180° 対面 2P',
      '1台平置き・ターン毎に自動反転',
      'START',
      registerHit,
      { type: 'START_VERSUS', subMode: 'PASS_FACE_TO_FACE' }
    );

    // 2. PC ホットシート＆キーボード補助 (WASD+Space / 矢印+Enter)
    this.drawLobbyModeCard(
      ctx,
      startX + cardW + 12,
      cardY,
      cardW,
      cardH,
      '#62f0b5',
      '⌨ ホットシート 2P',
      'マウス交互 + WASD / 矢印キー対応',
      'START',
      registerHit,
      { type: 'START_VERSUS', subMode: 'HOTSEAT_PC' }
    );

    // 3. P2P ダイレクト通信対戦 (WebRTC + 4桁合言葉 / QR)
    const p3X = startX + (cardW + 12) * 2;
    ctx.fillStyle = 'rgba(20, 28, 42, 0.95)';
    ctx.strokeStyle = '#ff9248';
    ctx.lineWidth = 1.8;
    roundRect(ctx, p3X, cardY, cardW, cardH, 15);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ff9248';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.isWebTrial ? '📡 P2P 通信対戦 🔒' : '📡 P2P 通信対戦', p3X + cardW * 0.5, cardY + 30);

    ctx.fillStyle = state.isWebTrial ? '#fcd34d' : '#c8daef';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(
      state.isWebTrial ? 'ダウンロード完全版でオンライン対戦解放' : `状態: ${state.p2pStatus} (PIN: ${state.p2pRoomPin})`,
      p3X + cardW * 0.5,
      cardY + 54
    );

    // QRコード描画（ルームPINまたはシグナリングコード）
    const qrMatrix = buildVisualQrMatrix(state.p2pSignalToken || `PIN:${state.p2pRoomPin}`);
    const qrPx = 112;
    const qrX = p3X + (cardW - qrPx) * 0.5;
    const qrY = cardY + 72;
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, qrX - 6, qrY - 6, qrPx + 12, qrPx + 12, 6);
    ctx.fill();
    const cell = qrPx / qrMatrix.length;
    ctx.fillStyle = '#111622';
    qrMatrix.forEach((row, ry) => {
      row.forEach((bit, rx) => {
        if (bit) ctx.fillRect(qrX + rx * cell, qrY + ry * cell, cell + 0.4, cell + 0.4);
      });
    });

    // P2P 操作ボタン群
    const bw = cardW - 28;
    const bx = p3X + 14;
    this.drawSmallBtn(ctx, bx, qrY + qrPx + 18, bw, 34, '① 4桁ルーム作成 (HOST)', '#ff9248', registerHit, {
      type: 'P2P_CREATE_ROOM'
    });
    this.drawSmallBtn(ctx, bx, qrY + qrPx + 58, bw, 34, '② 4桁PINで参加 (GUEST)', '#58c4ff', registerHit, {
      type: 'P2P_JOIN_PIN_PROMPT'
    });
    this.drawSmallBtn(ctx, bx, qrY + qrPx + 98, bw * 0.48, 32, '招待コピー', '#ffd166', registerHit, {
      type: 'P2P_COPY_OFFER'
    });
    this.drawSmallBtn(ctx, bx + bw * 0.52, qrY + qrPx + 98, bw * 0.48, 32, 'コード応答', '#62f0b5', registerHit, {
      type: 'P2P_PASTE_TOKEN_PROMPT'
    });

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
    ctx.fillStyle = 'rgba(20, 28, 42, 0.95)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    roundRect(ctx, x, y, w, h, 15);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, x + w * 0.5, y + 48);

    ctx.fillStyle = '#d0e2f8';
    ctx.font = '12.5px system-ui, sans-serif';
    ctx.fillText(sub, x + w * 0.5, y + 84);

    this.drawSmallBtn(ctx, x + 22, y + h - 62, w - 44, 42, btnText, accent, registerHit, action);
  }

  private drawSmallBtn(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    accent: string,
    registerHit: RegisterHitFn,
    action: Parameters<RegisterHitFn>[4]
  ): void {
    ctx.fillStyle = 'rgba(34, 56, 84, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, h, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
    registerHit(x, y, w, h, action);
  }

  private drawSubScreenHeader(
    ctx: CanvasRenderingContext2D,
    vw: number,
    title: string,
    registerHit: RegisterHitFn,
    isWebTrial = false
  ): void {
    this.drawSmallBtn(ctx, 20, 16, 98, 40, '← HOME', '#58c4ff', registerHit, {
      type: 'NAVIGATE',
      route: 'HOME'
    });
    if (isWebTrial) {
      this.drawSmallBtn(ctx, vw - 284, 16, 142, 40, '📥 完全版を入手', '#fbbf24', registerHit, {
        type: 'OPEN_UPGRADE_MODAL',
        reason: '全25ステージ・4体乱戦・全32種闇文具フル解放'
      });
    }
    this.drawSmallBtn(ctx, vw - 134, 16, 114, 40, '⚙ RULES', '#ffd166', registerHit, {
      type: 'OPEN_MODAL',
      modal: 'RULE_EDITOR'
    });

    ctx.fillStyle = '#f0f6ff';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, vw * 0.5 - (isWebTrial ? 30 : 0), 36);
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

    // 顔肌＆髪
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
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy - r + 2);
      ctx.lineTo(cx, cy - r - 4);
      ctx.lineTo(cx + 6, cy - r + 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCircleIconBtn(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    accent: string,
    symbol: string
  ): void {
    ctx.fillStyle = 'rgba(16, 23, 35, 0.90)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, size, size, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, x + size * 0.5, y + size * 0.5 + 1);
  }
}
