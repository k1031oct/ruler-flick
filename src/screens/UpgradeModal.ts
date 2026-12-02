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
 * ブラウザ用テストプレイ版（WEB_TRIAL）から Windows ダウンロード完全版（FULL）へ誘導する専用モーダル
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
    const mh = Math.min(470, vh - 48);
    const mx = (vw - mw) * 0.5;
    const my = (vh - mh) * 0.5 + 4;

    ctx.save();
    ctx.fillStyle = 'rgba(5, 9, 15, 0.84)';
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    // モーダル外枠（ゴールド＆シアンのプレミアムグラデーション枠）
    ctx.fillStyle = 'rgba(14, 21, 33, 0.98)';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2.4;
    roundRect(ctx, mx, my, mw, mh, 18);
    ctx.fill();
    ctx.stroke();

    // 右上閉じる [✕]
    const cx = mx + mw - 44;
    const cy = my + 12;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(ctx, cx, cy, 32, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#e5eefc';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕', cx + 16, cy + 16.5);
    registerHit(cx, cy, 32, 32, { type: 'CLOSE_MODAL' });

    // 上部バッジ ＆ タイトル
    ctx.fillStyle = 'rgba(255, 209, 102, 0.18)';
    roundRect(ctx, mx + mw * 0.5 - 110, my + 18, 220, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 11.5px system-ui, sans-serif';
    ctx.fillText('🏫 ブラウザ版はテストプレイ（体験版）です', mx + mw * 0.5, my + 31.5);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('RULER FLICK 完全版（ダウンロード版）', mx + mw * 0.5, my + 68);

    // 選択されたロック機能コンテキスト表示
    if (state.upgradePromptContext) {
      ctx.fillStyle = '#7bf0ff';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(`🔒「${state.upgradePromptContext}」はダウンロード完全版で解放されます`, mx + mw * 0.5, my + 98);
    }

    // 完全版の5大収録コンテンツ一覧ボックス
    const boxX = mx + 34;
    const boxY = my + 120;
    const boxW = mw - 68;
    const boxH = 204;
    ctx.fillStyle = 'rgba(22, 32, 48, 0.92)';
    ctx.strokeStyle = 'rgba(92, 208, 255, 0.32)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    const features = [
      '✓ 全25ステージ完全収録（39.8℃の鉄机・水筒結露・西日ゴボ・生徒会長戦）',
      '✓ 👑 4体同時サバイバル乱戦「バトルロイヤル（ROYAL）」モード無制限プレイ',
      '✓ 全32種の闇文具フル解放（プラコーム・バトルロッカーの足・コンパス針・両面アルミ等）',
      '✓ 📡 P2Pオンライン通信対戦 ＆ カスタムルール自由編集・QRコード共有',
      '✓ Windows ネイティブ単一実行ファイル (.exe) によるオフライン快適動作＆GIF保存'
    ];

    ctx.textAlign = 'left';
    ctx.font = '700 13px system-ui, sans-serif';
    features.forEach((ft, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? '#eef7ff' : '#d2e6fc';
      ctx.fillText(ft, boxX + 20, boxY + 28 + idx * 36);
    });

    // メインCTAボタン：itch.io ダウンロードセクションへ移動
    const pulse = 1 + Math.sin(clock * 4.5) * 0.015;
    const btnW = Math.min(420, mw - 80);
    const btnH = 54;
    const btnX = mx + (mw - btnW) * 0.5;
    const btnY = my + mh - 122;

    ctx.save();
    ctx.translate(btnX + btnW * 0.5, btnY + btnH * 0.5);
    ctx.scale(pulse, pulse);
    const ctaGrad = ctx.createLinearGradient(-btnW * 0.5, 0, btnW * 0.5, 0);
    ctaGrad.addColorStop(0, '#f59e0b');
    ctaGrad.addColorStop(0.5, '#fbbf24');
    ctaGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = ctaGrad;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.2;
    roundRect(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#111827';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('📥 完全版をダウンロード入手する (Windows .exe)', 0, 1);
    ctx.restore();
    registerHit(btnX, btnY, btnW, btnH, { type: 'OPEN_DOWNLOAD_URL' });

    // サブボタン：テストプレイを続ける
    const subW = 200;
    const subH = 36;
    const subX = mx + (mw - subW) * 0.5;
    const subY = my + mh - 52;
    ctx.fillStyle = 'rgba(30, 42, 60, 0.9)';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, subX, subY, subW, subH, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cfe2f8';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('テストプレイに戻る', subX + subW * 0.5, subY + subH * 0.5 + 0.5);
    registerHit(subX, subY, subW, subH, { type: 'CLOSE_MODAL' });

    ctx.restore();
  }
}
