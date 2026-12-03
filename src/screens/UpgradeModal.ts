import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS, SeriesShell } from '../ui/SeriesShell';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';
import type { RegisterHitFn } from './TutorialOverlay';

/**
 * WEB試遊版（IS_WEB_DEMO）から無料ダウンロード本編（Windows .exe / $0 or Donate）へ案内する黒板スタイルモーダル
 */
export class UpgradeModal {
  public drawModal(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    clock: number,
    registerHit: RegisterHitFn
  ): void {
    const mw = Math.min(680, vw - 32);
    const mh = Math.min(476, vh - 44);
    const mx = (vw - mw) * 0.5;
    const my = (vh - mh) * 0.5 + 4;

    ctx.save();
    ctx.fillStyle = SERIES_COLORS.bgBackdrop;
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    SeriesShell.drawChalkPanel(ctx, mx, my, mw, mh, 18, SERIES_COLORS.accentPrimary, SERIES_COLORS.bgSurfaceAlpha);

    // 右上閉じる [✕]
    SeriesShell.drawChalkButton(
      ctx,
      mx + mw - 44,
      my + 12,
      32,
      32,
      '✕',
      { active: false, accent: SERIES_COLORS.accentDanger, fontSize: 14 },
      { type: 'CLOSE_MODAL' },
      registerHit
    );

    // 右上 赤ペン花丸スタンプ装飾
    SeriesShell.drawHanamaruStamp(ctx, mx + mw - 88, my + 56, 26, 1);

    // 上部バッジ ＆ タイトル
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.font = `700 11.5px ${SERIES_FONTS.mono}`;
    ctx.fillText('[SERIES: 01/06 — WEB TEST-PLAY EDITION]', mx + mw * 0.5, my + 28);

    ctx.fillStyle = SERIES_COLORS.textPrimary;
    ctx.font = `900 21px ${SERIES_FONTS.sans}`;
    ctx.fillText('RULER FLICK ダウンロード本編（無料 $0）', mx + mw * 0.5, my + 62);

    if (state.upgradePromptContext) {
      ctx.fillStyle = SERIES_COLORS.accentPhysics;
      ctx.font = `700 12.5px ${SERIES_FONTS.sans}`;
      ctx.fillText(`🔒「${state.upgradePromptContext}」はダウンロード本編で遊べます`, mx + mw * 0.5, my + 92);
    }

    // 本編の収録コンテンツ一覧黒板ボックス
    const boxX = mx + 34;
    const boxY = my + 114;
    const boxW = mw - 68;
    const boxH = 204;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.strokeStyle = SERIES_COLORS.borderChalk;
    ctx.lineWidth = 1.4;
    chalkRoundRect(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    const features = [
      '✓ 全25ステージ完全収録（39.8℃の鉄机・水筒結露・西日ゴボ・生徒会長戦）',
      '✓ 👑 4体同時サバイバル乱戦「バトルロイヤル（ROYAL）」モード無制限解放',
      '✓ 全32種の闇文具フル解放（プラコーム・バトルロッカーの足・コンパス針・両面アルミ等）',
      '✓ 📡 P2Pオンライン通信対戦 ＆ カスタムルール自由編集・QRコード共有',
      '✓ 基本無料（$0 / 任意の投げ銭応援のみ受付）・Windows 64bit 高速単一実行ファイル'
    ];

    ctx.textAlign = 'left';
    ctx.font = `700 12.5px ${SERIES_FONTS.sans}`;
    features.forEach((ft, idx) => {
      ctx.fillStyle = idx === 4 ? SERIES_COLORS.accentPrimary : SERIES_COLORS.textPrimary;
      ctx.fillText(ft, boxX + 20, boxY + 28 + idx * 36);
    });

    // メインCTAボタン：itch.io ダウンロードセクションへ移動
    const pulse = 1 + Math.sin(clock * 4.5) * 0.014;
    const btnW = Math.min(436, mw - 72);
    const btnH = 52;
    const btnX = mx + (mw - btnW) * 0.5;
    const btnY = my + mh - 120;

    ctx.save();
    ctx.translate(btnX + btnW * 0.5, btnY + btnH * 0.5);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.strokeStyle = SERIES_COLORS.textPrimary;
    ctx.lineWidth = 2.0;
    chalkRoundRect(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, 13);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.font = `900 15.5px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'center';
    ctx.fillText('📥 無料の本編（Windows .exe）をダウンロードする', 0, 1);
    ctx.restore();
    registerHit(btnX, btnY, btnW, btnH, { type: 'OPEN_DOWNLOAD_URL' });

    // サブボタン：WEB試遊に戻る
    SeriesShell.drawChalkButton(
      ctx,
      mx + (mw - 208) * 0.5,
      my + mh - 52,
      208,
      36,
      'WEBテストプレイに戻る',
      { active: false, accent: SERIES_COLORS.textSecondary, fontSize: 12 },
      { type: 'CLOSE_MODAL' },
      registerHit
    );

    ctx.restore();
  }
}
