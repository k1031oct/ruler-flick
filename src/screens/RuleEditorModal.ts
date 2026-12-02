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
 * ソロ用 / 対戦用 分離カスタムルール設定 ＆ 「いつものルール」プリセット保存・QR/コード共有モーダル
 */
export class RuleEditorModal {
  public drawModal(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    const mw = Math.min(880, vw - 36);
    const mh = Math.min(540, vh - 68);
    const mx = (vw - mw) * 0.5;
    const my = (vh - mh) * 0.5 + 8;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 16, 0.78)';
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    ctx.fillStyle = 'rgba(14, 20, 30, 0.98)';
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.48)';
    ctx.lineWidth = 1.8;
    roundRect(ctx, mx, my, mw, mh, 16);
    ctx.fill();
    ctx.stroke();

    // タイトル ＆ 閉じる
    ctx.fillStyle = '#eef6ff';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      state.isWebTrial ? 'CUSTOM RULES & QR SHARE  (🔒 編集はDL完全版限定)' : 'CUSTOM RULES & QR SHARE',
      mx + 22,
      my + 26
    );

    const cx = mx + mw - 46;
    const cy = my + 10;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(ctx, cx, cy, 32, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#e5eefc';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✕', cx + 16, cy + 16.5);
    registerHit(cx, cy, 32, 32, { type: 'CLOSE_MODAL' });

    // ソロ用 / 対戦用 分離切替タブ
    const tabY = my + 48;
    this.drawPillBtn(
      ctx,
      mx + 24,
      tabY,
      190,
      34,
      '⚔ ソロ用ルール編集',
      state.ruleEditTarget === 'SOLO',
      '#58c4ff',
      registerHit,
      { type: 'SET_RULE_TARGET', target: 'SOLO' }
    );
    this.drawPillBtn(
      ctx,
      mx + 224,
      tabY,
      190,
      34,
      '⚡ 2P対戦用ルール編集',
      state.ruleEditTarget === 'VERSUS',
      '#ff9248',
      registerHit,
      { type: 'SET_RULE_TARGET', target: 'VERSUS' }
    );

    const cfg = state.ruleEditTarget === 'SOLO' ? state.soloRules : state.versusRules;

    // 左ペイン：9つの詳細設定トグル群 (2列)
    const leftX = mx + 24;
    const leftY = tabY + 46;
    const leftW = mw - 270;
    const btnW = (leftW - 12) * 0.5;
    const btnH = 42;

    const toggles: Array<{ label: string; on: boolean; action: Parameters<RegisterHitFn>[4] }> = [
      { label: `ドラフト1個配置: ${cfg.draftEnabled ? 'ON' : 'OFF'}`, on: cfg.draftEnabled, action: { type: 'TOGGLE_RULE_BOOL', key: 'draftEnabled' } },
      { label: `横風気流: ${cfg.windEnabled ? 'ON' : 'OFF'}`, on: cfg.windEnabled, action: { type: 'TOGGLE_RULE_BOOL', key: 'windEnabled' } },
      { label: `結露水膜吸着: ${cfg.condensationEnabled ? 'ON' : 'OFF'}`, on: cfg.condensationEnabled, action: { type: 'TOGGLE_RULE_BOOL', key: 'condensationEnabled' } },
      { label: `陽だまり上昇気流: ${cfg.thermalEnabled ? 'ON' : 'OFF'}`, on: cfg.thermalEnabled, action: { type: 'TOGGLE_RULE_BOOL', key: 'thermalEnabled' } },
      { label: `凹凸急ブレーキ: ${cfg.snapDownEnabled ? 'ON' : 'OFF'}`, on: cfg.snapDownEnabled, action: { type: 'TOGGLE_RULE_BOOL', key: 'snapDownEnabled' } },
      { label: `勝利条件: ${cfg.roundsToWin}本先取`, on: true, action: { type: 'CYCLE_RULE_ROUNDS' } },
      { label: `制限時間: ${cfg.turnTimeLimitSec === 0 ? 'なし' : `${cfg.turnTimeLimitSec}秒`}`, on: cfg.turnTimeLimitSec > 0, action: { type: 'CYCLE_RULE_TIMER' } },
      { label: `落下判定: ${cfg.fallCriterion === 'COM' ? '重心落下' : '一部接触アウト'}`, on: true, action: { type: 'TOGGLE_RULE_FALL' } },
      { label: `PT移動倍率: ${cfg.pointMultiplier.toFixed(1)}x`, on: true, action: { type: 'CYCLE_RULE_MULT' } }
    ];

    toggles.forEach((tg, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = leftX + col * (btnW + 12);
      const by = leftY + row * (btnH + 9);
      this.drawPillBtn(ctx, bx, by, btnW, btnH, tg.label, tg.on, tg.on ? '#62f0b5' : '#94a3b8', registerHit, tg.action);
    });

    // 下部プリセット一覧（「いつものルール」「ガチ競技」「ハチャメチャ環境」＋保存）
    const preY = my + mh - 66;
    ctx.fillStyle = '#9db8d8';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('プリセット:', leftX, preY - 12);

    const presets = state.rulePresets.slice(0, 4);
    const pw = (leftW - 10 * presets.length) / (presets.length + 1);
    presets.forEach((p, idx) => {
      this.drawPillBtn(
        ctx,
        leftX + idx * (pw + 8),
        preY,
        pw,
        36,
        p.name,
        false,
        '#ffd166',
        registerHit,
        { type: 'APPLY_RULE_PRESET', presetId: p.id }
      );
    });
    this.drawPillBtn(
      ctx,
      leftX + presets.length * (pw + 8),
      preY,
      pw,
      36,
      '＋ 現在値を保存',
      true,
      '#58c4ff',
      registerHit,
      { type: 'SAVE_RULE_PRESET' }
    );

    // 右ペイン：ルールコード ＆ QRコード共有ボックス
    const rx = mx + mw - 230;
    const ry = tabY + 10;
    const rw = 206;
    const rh = mh - 84;
    ctx.fillStyle = 'rgba(20, 28, 42, 0.94)';
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, rx, ry, rw, rh, 13);
    ctx.fill();
    ctx.stroke();

    const qrMatrix = buildVisualQrMatrix(state.currentRuleCode);
    const qrPx = 136;
    const qx = rx + (rw - qrPx) * 0.5;
    const qy = ry + 20;
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, qx - 6, qy - 6, qrPx + 12, qrPx + 12, 6);
    ctx.fill();
    const cell = qrPx / qrMatrix.length;
    ctx.fillStyle = '#111622';
    qrMatrix.forEach((row, rIdx) => {
      row.forEach((bit, cIdx) => {
        if (bit) ctx.fillRect(qx + cIdx * cell, qy + rIdx * cell, cell + 0.4, cell + 0.4);
      });
    });

    ctx.fillStyle = '#ffe074';
    ctx.font = '700 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.currentRuleCode, rx + rw * 0.5, qy + qrPx + 24);

    this.drawPillBtn(ctx, rx + 16, qy + qrPx + 44, rw - 32, 36, '📋 コードをコピー', true, '#ffd166', registerHit, {
      type: 'COPY_RULE_CODE'
    });
    this.drawPillBtn(ctx, rx + 16, qy + qrPx + 88, rw - 32, 36, '📥 コード読込', false, '#58c4ff', registerHit, {
      type: 'IMPORT_RULE_CODE_PROMPT'
    });

    ctx.restore();
  }

  private drawPillBtn(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    active: boolean,
    accent: string,
    registerHit: RegisterHitFn,
    action: Parameters<RegisterHitFn>[4]
  ): void {
    ctx.fillStyle = active ? 'rgba(34, 68, 102, 0.92)' : 'rgba(20, 27, 38, 0.86)';
    ctx.strokeStyle = active ? accent : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = active ? 1.7 : 1.1;
    roundRect(ctx, x, y, w, h, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = active ? '#ffffff' : '#cbdcf2';
    ctx.font = '700 11.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
    registerHit(x, y, w, h, action);
  }
}
