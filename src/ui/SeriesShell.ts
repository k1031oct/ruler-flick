import type { RegisterHitFn } from '../screens/TutorialOverlay';
import type { UiActionPayload } from '../input/SnapController';

/**
 * SURREAL SCHOOL LAB / 4D SPACE MICRO-GAMES 全6作共通カラーパレット
 * (`00_共通デザインガイドライン_SERIES_DESIGN_SYSTEM` Sec 1.1 厳守)
 */
export const SERIES_COLORS = {
  bgPrimary: '#1B2A24', // 深緑の黒板スレート（全体ベース背景）
  bgSurface: '#24362F', // パネル・ダイアログ・モーダル背景
  bgSurfaceAlpha: 'rgba(36, 54, 47, 0.96)',
  bgElevated: '#2F453C', // ホバー・選択中カード・強調エレメント
  bgBackdrop: 'rgba(12, 20, 17, 0.80)',
  textPrimary: '#F4F1EA', // 生成りチョークホワイト
  textSecondary: '#B8C4BE', // 薄れチョークグレー
  borderChalk: 'rgba(244, 241, 234, 0.28)', // チョーク掠れ境界線
  borderChalkStrong: 'rgba(244, 241, 234, 0.62)',
  accentPrimary: '#F2B705', // 黄チョーク（注目・決定ボタン・スコアハイライト）
  accentDanger: '#E05A47', // 赤ペン・採点朱色（警告・リミット超過・花丸スタンプ）
  accentPhysics: '#4CC9F0', // 水色チョーク（空間パケット気流・圧力・研究モード可視化）
  accentSuccess: '#52B788' // 緑黒板消し（クリア状態・PAR達成・成功通知）
} as const;

export const SERIES_FONTS = {
  mono: "'JetBrains Mono', 'SFMono-Regular', Consolas, ui-monospace, monospace",
  sans: "'Hiragino Maru Gothic ProN', 'BIZ UDGothic', 'Yu Gothic UI', system-ui, -apple-system, sans-serif"
} as const;

export function chalkRoundRect(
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

export interface TopHudRenderParams {
  readonly vw: number;
  readonly gameTitle: string;
  readonly seriesIndexLabel: string; // e.g. '01/06'
  readonly centerPrimaryMetric: string;
  readonly centerSubMetric?: string;
  readonly centerAccent?: string;
  readonly isMuted: boolean;
  readonly isResearchActive: boolean;
  readonly showResearchToggle: boolean;
  readonly showBackHomeButton: boolean;
  readonly showInfoToggle?: boolean;
  readonly isInfoActive?: boolean;
  readonly isWebDemo?: boolean;
  /** 【V3.0】左セクションに点滅表示する状態ピクトグラム（文字なし） */
  readonly statusPictogram?: 'ZERO_G' | null;
  /** 点滅アニメーション用の時計 */
  readonly clock?: number;
  readonly registerHit: RegisterHitFn;
}

export interface GradingResultParams {
  readonly vw: number;
  readonly vh: number;
  readonly animProgress: number; // 0..1
  readonly isVictory: boolean;
  readonly seriesIndexLabel: string; // e.g. '01/06'
  readonly headline: string;
  readonly scoreLine: string;
  readonly quipLine: string;
  readonly shareUrlCopied: boolean;
  readonly gifExporting: boolean;
  readonly primaryNextLabel: string;
  readonly primaryNextAction: UiActionPayload;
  readonly secondaryLabel?: string;
  readonly secondaryAction?: UiActionPayload;
  readonly registerHit: RegisterHitFn;
}

/**
 * 全6作品共通 黒板スレート × チョーク × 赤ペン採点 UIシェルコンポーネント
 * (`00_共通デザインガイドライン_SERIES_DESIGN_SYSTEM` Sec 1.2 & Sec 2.2 準拠)
 */
export class SeriesShell {
  /**
   * 黒板スレートパネル＋チョーク二重掠れ枠を描画する
   */
  public static drawChalkPanel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    radius = 14,
    borderColor: string = SERIES_COLORS.borderChalkStrong,
    fillColor: string = SERIES_COLORS.bgSurfaceAlpha
  ): void {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = fillColor;
    chalkRoundRect(ctx, x, y, w, h, radius);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.8;
    chalkRoundRect(ctx, x, y, w, h, radius);
    ctx.stroke();

    // 内側の微かなチョーク粉二重線
    ctx.strokeStyle = SERIES_COLORS.borderChalk;
    ctx.lineWidth = 0.8;
    chalkRoundRect(ctx, x + 3, y + 3, w - 6, h - 6, Math.max(4, radius - 3));
    ctx.stroke();
    ctx.restore();
  }

  /**
   * チョーク枠の共通ボタンを描画し、ヒット領域を登録する
   */
  public static drawChalkButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    opts: {
      active?: boolean;
      accent?: string;
      fontSize?: number;
      mono?: boolean;
      radius?: number;
    },
    action?: UiActionPayload,
    registerHit?: RegisterHitFn
  ): void {
    const accent = opts.accent ?? SERIES_COLORS.accentPrimary;
    const active = opts.active ?? false;
    const rad = opts.radius ?? 10;

    ctx.save();
    ctx.fillStyle = active ? SERIES_COLORS.bgElevated : SERIES_COLORS.bgSurface;
    ctx.strokeStyle = active ? accent : SERIES_COLORS.borderChalk;
    ctx.lineWidth = active ? 2.0 : 1.3;
    chalkRoundRect(ctx, x, y, w, h, rad);
    ctx.fill();
    ctx.stroke();

    // チョーク文字ドロップシャドウ
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowOffsetY = 1.5;
    ctx.fillStyle = active ? accent : SERIES_COLORS.textPrimary;
    ctx.font = `800 ${opts.fontSize ?? 12.5}px ${opts.mono ? SERIES_FONTS.mono : SERIES_FONTS.sans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
    ctx.restore();

    if (action && registerHit) {
      registerHit(x, y, w, h, action);
    }
  }

  /**
   * 高さ 48px 固定のシリーズ共通ミニマル上部計器 HUD
   */
  public static drawTopHud(ctx: CanvasRenderingContext2D, p: TopHudRenderParams): void {
    const hudH = 48;
    const topY = 8;
    const innerH = 38;

    ctx.save();
    // 上部黒板計器スリムバー背景
    ctx.fillStyle = 'rgba(22, 35, 30, 0.92)';
    ctx.fillRect(0, 0, p.vw, hudH + 4);
    ctx.strokeStyle = SERIES_COLORS.borderChalk;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, hudH + 4);
    ctx.lineTo(p.vw, hudH + 4);
    ctx.stroke();

    // 1. 左セクション：戻るボタン または タイトルロゴ ＋ [SERIES: 01/06] バッジ
    let leftCursor = 12;
    if (p.showBackHomeButton) {
      SeriesShell.drawChalkButton(
        ctx,
        leftCursor,
        topY,
        88,
        innerH,
        '← HOME',
        { active: false, accent: SERIES_COLORS.accentPrimary, fontSize: 12 },
        { type: 'NAVIGATE', route: 'HOME' },
        p.registerHit
      );
      leftCursor += 96;
    } else {
      const badgeW = 228;
      ctx.fillStyle = SERIES_COLORS.bgSurface;
      ctx.strokeStyle = SERIES_COLORS.borderChalkStrong;
      ctx.lineWidth = 1.4;
      chalkRoundRect(ctx, leftCursor, topY, badgeW, innerH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = SERIES_COLORS.textPrimary;
      ctx.font = `900 15.5px ${SERIES_FONTS.sans}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.gameTitle, leftCursor + 12, topY + innerH * 0.5);

      // 赤ペン刻印風シリーズバッジ
      ctx.fillStyle = SERIES_COLORS.accentPrimary;
      ctx.font = `700 10px ${SERIES_FONTS.mono}`;
      ctx.fillText(`[${p.seriesIndexLabel}]`, leftCursor + 132, topY + innerH * 0.5);
      if (p.isWebDemo) {
        ctx.fillStyle = SERIES_COLORS.accentDanger;
        ctx.fillText('DEMO', leftCursor + 184, topY + innerH * 0.5);
      }
      leftCursor += badgeW + 8;

      if (p.isWebDemo) {
        SeriesShell.drawChalkButton(
          ctx,
          leftCursor,
          topY,
          136,
          innerH,
          '📥 無料本編DL',
          { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: 11.5 },
          {
            type: 'OPEN_UPGRADE_MODAL',
            reason: '全25ステージ・4体乱戦・全32種闇文具収録の本編（$0 無料）'
          },
          p.registerHit
        );
      }
    }

    // 1.5 【V3.0】状態ピクトグラム（無重力：浮かぶ定規＋上向き波線、点滅）
    if (p.statusPictogram === 'ZERO_G') {
      const blink = 0.55 + 0.45 * Math.abs(Math.sin((p.clock ?? 0) * 4.2));
      const ix = leftCursor + 4;
      ctx.save();
      ctx.globalAlpha = blink;
      ctx.fillStyle = SERIES_COLORS.bgPrimary;
      ctx.strokeStyle = SERIES_COLORS.accentPhysics;
      ctx.lineWidth = 1.6;
      chalkRoundRect(ctx, ix, topY, innerH, innerH, 9);
      ctx.fill();
      ctx.stroke();
      const bob = Math.sin((p.clock ?? 0) * 2.6) * 2;
      ctx.translate(ix + innerH * 0.5, topY + innerH * 0.5 + bob);
      ctx.rotate(-0.25);
      ctx.fillStyle = SERIES_COLORS.accentPhysics;
      ctx.fillRect(-11, -3.5, 22, 7);
      ctx.rotate(0.25);
      ctx.strokeStyle = SERIES_COLORS.accentPhysics;
      ctx.lineWidth = 1.4;
      for (const dx of [-7, 0, 7]) {
        ctx.beginPath();
        ctx.moveTo(dx, 14);
        ctx.quadraticCurveTo(dx + 2.5, 10, dx, 7);
        ctx.stroke();
      }
      ctx.restore();
      leftCursor += innerH + 8;
    }

    // 2. 中央セクション：等幅フォント計器ディスプレイ
    const centerW = Math.min(390, p.vw - 440);
    if (centerW >= 160) {
      const cx = p.vw * 0.5 - centerW * 0.5 + (p.isWebDemo && !p.showBackHomeButton ? 44 : 0);
      ctx.fillStyle = SERIES_COLORS.bgPrimary;
      ctx.strokeStyle = p.centerAccent ?? SERIES_COLORS.borderChalk;
      ctx.lineWidth = 1.4;
      chalkRoundRect(ctx, cx, topY, centerW, innerH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (p.centerSubMetric) {
        ctx.fillStyle = SERIES_COLORS.textPrimary;
        ctx.font = `800 11.5px ${SERIES_FONTS.sans}`;
        ctx.fillText(p.centerPrimaryMetric, cx + centerW * 0.5, topY + 12.5);
        ctx.fillStyle = p.centerAccent ?? SERIES_COLORS.accentPrimary;
        ctx.font = `700 10.5px ${SERIES_FONTS.mono}`;
        ctx.fillText(p.centerSubMetric, cx + centerW * 0.5, topY + 28);
      } else {
        ctx.fillStyle = SERIES_COLORS.accentPrimary;
        ctx.font = `700 13px ${SERIES_FONTS.mono}`;
        ctx.fillText(p.centerPrimaryMetric, cx + centerW * 0.5, topY + innerH * 0.5 + 0.5);
      }
    }

    // 3. 右セクション：研究モード `🔬` / 情報 `ℹ` / 図解 `?` / 全画面 `⛶` / サウンド `♪`
    let rightX = p.vw - 48;
    SeriesShell.drawChalkButton(
      ctx,
      rightX,
      topY,
      38,
      innerH,
      p.isMuted ? '✕' : '♪',
      { active: !p.isMuted, accent: p.isMuted ? SERIES_COLORS.accentDanger : SERIES_COLORS.accentSuccess, fontSize: 14 },
      { type: 'TOGGLE_MUTE' },
      p.registerHit
    );
    rightX -= 44;

    SeriesShell.drawChalkButton(
      ctx,
      rightX,
      topY,
      38,
      innerH,
      '⛶',
      { active: false, accent: SERIES_COLORS.textPrimary, fontSize: 14 },
      { type: 'TOGGLE_FULLSCREEN' },
      p.registerHit
    );
    rightX -= 44;

    SeriesShell.drawChalkButton(
      ctx,
      rightX,
      topY,
      38,
      innerH,
      '?',
      { active: false, accent: SERIES_COLORS.accentPrimary, fontSize: 14, mono: true },
      { type: 'OPEN_MODAL', modal: 'TUTORIAL' },
      p.registerHit
    );
    rightX -= 44;

    if (p.showInfoToggle) {
      SeriesShell.drawChalkButton(
        ctx,
        rightX,
        topY,
        38,
        innerH,
        'ℹ',
        { active: Boolean(p.isInfoActive), accent: SERIES_COLORS.accentPhysics, fontSize: 14 },
        { type: 'TOGGLE_CALLOUTS' },
        p.registerHit
      );
      rightX -= 44;
    }

    if (p.showResearchToggle) {
      SeriesShell.drawChalkButton(
        ctx,
        rightX - 38,
        topY,
        76,
        innerH,
        '🔬 観測',
        { active: p.isResearchActive, accent: SERIES_COLORS.accentPhysics, fontSize: 12 },
        { type: 'OPEN_MODAL', modal: 'RESEARCH' },
        p.registerHit
      );
    }

    ctx.restore();
  }

  /**
   * 学校のテスト採点・赤ペン先生の花丸スタンプ付き共通リザルトモーダル
   * ＆ 全作共通バイラル共有ドック（URLコピー / GIF保存 / Xシェア）
   */
  public static drawGradingResultModal(ctx: CanvasRenderingContext2D, p: GradingResultParams): void {
    const rw = Math.min(496, p.vw - 28);
    const rh = 248;
    const rx = (p.vw - rw) * 0.5;
    const ry = (p.vh - rh) * 0.5 + 8;

    ctx.save();
    p.registerHit(rx, ry, rw, rh, 'BLOCKED');

    SeriesShell.drawChalkPanel(
      ctx,
      rx,
      ry,
      rw,
      rh,
      16,
      p.isVictory ? SERIES_COLORS.accentSuccess : SERIES_COLORS.accentDanger,
      SERIES_COLORS.bgSurfaceAlpha
    );

    // 左上：シリーズ共通刻印 [SERIES: 01/06]
    ctx.fillStyle = SERIES_COLORS.textSecondary;
    ctx.font = `700 10.5px ${SERIES_FONTS.mono}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`[SERIES: ${p.seriesIndexLabel} — SURREAL SCHOOL LAB]`, rx + 18, ry + 20);

    // 右上：赤ペン先生の手描き花丸スタンプ（勝利時） / 赤ペン再提出チェック（敗北時）
    const stampX = rx + rw - 54;
    const stampY = ry + 54;
    if (p.isVictory) {
      SeriesShell.drawHanamaruStamp(ctx, stampX, stampY, 34, p.animProgress);
    } else {
      SeriesShell.drawRedPenCheckMark(ctx, stampX, stampY, 26, p.animProgress);
    }

    // 見出し ＆ 計器スコア
    ctx.textAlign = 'center';
    ctx.fillStyle = p.isVictory ? SERIES_COLORS.accentPrimary : SERIES_COLORS.accentDanger;
    ctx.font = `900 22px ${SERIES_FONTS.sans}`;
    ctx.fillText(p.headline, rx + rw * 0.5 - 12, ry + 50);

    ctx.fillStyle = SERIES_COLORS.textPrimary;
    ctx.font = `700 13.5px ${SERIES_FONTS.mono}`;
    ctx.fillText(p.scoreLine, rx + rw * 0.5 - 12, ry + 80);

    // ブラックジョーク採点講評
    if (p.quipLine) {
      ctx.fillStyle = SERIES_COLORS.textSecondary;
      ctx.font = `11.5px ${SERIES_FONTS.sans}`;
      if (p.quipLine.length <= 30) {
        ctx.fillText(p.quipLine, rx + rw * 0.5, ry + 112);
      } else {
        ctx.fillText(p.quipLine.slice(0, 30), rx + rw * 0.5, ry + 105);
        ctx.fillText(p.quipLine.slice(30, 60), rx + rw * 0.5, ry + 121);
      }
    }

    // 中段：全作共通 4連シェア＆観測ドック（🔬観測 / 🔗URLコピー / 🎬GIF保存 / 𝕏シェア）
    const dockY = ry + 142;
    const gap = 8;
    const padX = 18;
    const btnW = (rw - padX * 2 - gap * 3) / 4;
    const btnH = 38;

    SeriesShell.drawChalkButton(
      ctx,
      rx + padX,
      dockY,
      btnW,
      btnH,
      '🔬 観測',
      { active: true, accent: SERIES_COLORS.accentPhysics, fontSize: 11.5 },
      { type: 'OPEN_MODAL', modal: 'RESEARCH' },
      p.registerHit
    );
    SeriesShell.drawChalkButton(
      ctx,
      rx + padX + (btnW + gap),
      dockY,
      btnW,
      btnH,
      p.shareUrlCopied ? '✓ COPIED' : '🔗 URL共有',
      { active: p.shareUrlCopied, accent: SERIES_COLORS.accentPrimary, fontSize: 11.5 },
      { type: 'SHARE_REPLAY_URL' },
      p.registerHit
    );
    SeriesShell.drawChalkButton(
      ctx,
      rx + padX + (btnW + gap) * 2,
      dockY,
      btnW,
      btnH,
      p.gifExporting ? '生成中...' : '🎬 GIF保存',
      { active: true, accent: SERIES_COLORS.accentSuccess, fontSize: 11.5 },
      { type: 'EXPORT_BEST_GIF' },
      p.registerHit
    );
    SeriesShell.drawChalkButton(
      ctx,
      rx + padX + (btnW + gap) * 3,
      dockY,
      btnW,
      btnH,
      '𝕏 ポスト',
      { active: false, accent: SERIES_COLORS.textPrimary, fontSize: 11.5 },
      { type: 'SHARE_TO_X' },
      p.registerHit
    );

    // 下段：次へ / 再挑戦 / 無料本編DL ボタン
    const botY = ry + 192;
    if (p.secondaryLabel && p.secondaryAction) {
      const mainW = rw - padX * 2 - 118;
      SeriesShell.drawChalkButton(
        ctx,
        rx + padX,
        botY,
        mainW,
        42,
        p.primaryNextLabel,
        { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: 13 },
        p.primaryNextAction,
        p.registerHit
      );
      SeriesShell.drawChalkButton(
        ctx,
        rx + padX + mainW + 10,
        botY,
        108,
        42,
        p.secondaryLabel,
        { active: false, accent: SERIES_COLORS.accentSuccess, fontSize: 12.5 },
        p.secondaryAction,
        p.registerHit
      );
    } else {
      SeriesShell.drawChalkButton(
        ctx,
        rx + (rw - 248) * 0.5,
        botY,
        248,
        42,
        p.primaryNextLabel,
        { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: 13.5 },
        p.primaryNextAction,
        p.registerHit
      );
    }

    ctx.restore();
  }

  /**
   * 赤ペン先生の手描き二重渦巻き「花丸スタンプ◎」ベクター描画
   */
  public static drawHanamaruStamp(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    progress = 1
  ): void {
    const p = Math.max(0.05, Math.min(1, progress));
    const scale = p < 0.7 ? 1.45 - (p / 0.7) * 0.45 : 1.0 + Math.sin(((p - 0.7) / 0.3) * Math.PI) * 0.08;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.18);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(0.94, p * 1.3);
    ctx.strokeStyle = SERIES_COLORS.accentDanger;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. 外周の5弁モコモコ花びら輪郭
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    const petals = 5;
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const th = (i / steps) * Math.PI * 2;
      const wave = Math.abs(Math.sin((th * petals) / 2));
      const r = radius * (0.72 + 0.28 * wave);
      const px = Math.cos(th) * r;
      const py = Math.sin(th) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 2. 内側の勢いある赤ペン二重渦巻き
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    const turns = 2.25;
    const spiralSteps = 44;
    for (let i = 0; i <= spiralSteps; i++) {
      const t = i / spiralSteps;
      const ang = t * Math.PI * 2 * turns;
      const r = radius * (0.62 - t * 0.50);
      const px = Math.cos(ang) * r;
      const py = Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.restore();
  }

  /**
   * 敗北時の赤ペン採点チェック斜線マーク
   */
  public static drawRedPenCheckMark(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    progress = 1
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.14);
    ctx.globalAlpha = Math.min(0.9, progress * 1.2);
    ctx.strokeStyle = SERIES_COLORS.accentDanger;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.65, 2);
    ctx.lineTo(-radius * 0.15, radius * 0.55);
    ctx.lineTo(radius * 0.85, -radius * 0.65);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 黒板チョーク風トースト通知（「URL COPIED!」等）
   */
  public static drawChalkToast(ctx: CanvasRenderingContext2D, vw: number, text: string, ageSec: number): void {
    const alpha = Math.min(1, (2.4 - ageSec) * 2);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = `800 13px ${SERIES_FONTS.sans}`;
    const w = Math.max(168, ctx.measureText(text).width + 40);
    const x = (vw - w) * 0.5;
    const y = 60;

    ctx.fillStyle = SERIES_COLORS.bgSurfaceAlpha;
    ctx.strokeStyle = SERIES_COLORS.accentPrimary;
    ctx.lineWidth = 1.8;
    chalkRoundRect(ctx, x, y, w, 36, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = SERIES_COLORS.textPrimary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w * 0.5, y + 18.5);
    ctx.restore();
  }
}
