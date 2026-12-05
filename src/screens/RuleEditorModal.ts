import { buildVisualQrMatrix } from '../core/PRNG';
import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS, SeriesShell } from '../ui/SeriesShell';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';
import type { RegisterHitFn } from './TutorialOverlay';

/**
 * ソロ用 / 対戦用 分離カスタムルール設定 ＆ QR/コード共有モーダル（黒板スレート統一）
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
    ctx.fillStyle = SERIES_COLORS.bgBackdrop;
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    SeriesShell.drawChalkPanel(ctx, mx, my, mw, mh, 16, SERIES_COLORS.accentPrimary, SERIES_COLORS.bgSurfaceAlpha);

    ctx.fillStyle = SERIES_COLORS.textPrimary;
    ctx.font = `800 16.5px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      state.isWebTrial ? 'CUSTOM RULES & QR SHARE  [🔒 編集は無料DL本編で解放]' : 'CUSTOM RULES & QR SHARE',
      mx + 22,
      my + 26
    );

    SeriesShell.drawChalkButton(
      ctx,
      mx + mw - 46,
      my + 10,
      32,
      32,
      '✕',
      { active: false, accent: SERIES_COLORS.accentDanger, fontSize: 14 },
      { type: 'CLOSE_MODAL' },
      registerHit
    );

    const tabY = my + 48;
    SeriesShell.drawChalkButton(
      ctx,
      mx + 24,
      tabY,
      190,
      34,
      '⚔ ソロ用ルール編集',
      { active: state.ruleEditTarget === 'SOLO', accent: SERIES_COLORS.accentPrimary, fontSize: 12 },
      { type: 'SET_RULE_TARGET', target: 'SOLO' },
      registerHit
    );
    SeriesShell.drawChalkButton(
      ctx,
      mx + 224,
      tabY,
      190,
      34,
      '⚡ 2P対戦用ルール編集',
      { active: state.ruleEditTarget === 'VERSUS', accent: SERIES_COLORS.accentPhysics, fontSize: 12 },
      { type: 'SET_RULE_TARGET', target: 'VERSUS' },
      registerHit
    );

    const cfg = state.ruleEditTarget === 'SOLO' ? state.soloRules : state.versusRules;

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
      { label: `PT移動倍率: ${cfg.pointMultiplier.toFixed(1)}x`, on: true, action: { type: 'CYCLE_RULE_MULT' } },
      {
        label: `無重力タイム: ${cfg.zeroGMode === 'ALWAYS' ? '常時無重力' : cfg.zeroGMode === 'EVENT' ? 'ときどき' : 'OFF'}`,
        on: cfg.zeroGMode !== 'OFF',
        action: { type: 'CYCLE_RULE_ZERO_G' }
      },
      {
        label: `👑 王様護衛: ${cfg.matchRule === 'KINGS_GUARD' ? 'ON' : 'OFF'}`,
        on: cfg.matchRule === 'KINGS_GUARD',
        action: { type: 'TOGGLE_RULE_KINGS_GUARD' }
      }
    ];

    toggles.forEach((tg, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = leftX + col * (btnW + 12);
      const by = leftY + row * (btnH + 9);
      SeriesShell.drawChalkButton(
        ctx,
        bx,
        by,
        btnW,
        btnH,
        tg.label,
        { active: tg.on, accent: tg.on ? SERIES_COLORS.accentSuccess : SERIES_COLORS.textSecondary, fontSize: 11.5 },
        tg.action === 'BLOCKED' ? undefined : tg.action,
        registerHit
      );
    });

    const preY = my + mh - 66;
    ctx.fillStyle = SERIES_COLORS.textSecondary;
    ctx.font = `700 12px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'left';
    ctx.fillText('プリセット:', leftX, preY - 12);

    const presets = state.rulePresets.slice(0, 4);
    const pw = (leftW - 10 * presets.length) / (presets.length + 1);
    presets.forEach((p, idx) => {
      SeriesShell.drawChalkButton(
        ctx,
        leftX + idx * (pw + 8),
        preY,
        pw,
        36,
        p.name,
        { active: false, accent: SERIES_COLORS.accentPrimary, fontSize: 11 },
        { type: 'APPLY_RULE_PRESET', presetId: p.id },
        registerHit
      );
    });
    SeriesShell.drawChalkButton(
      ctx,
      leftX + presets.length * (pw + 8),
      preY,
      pw,
      36,
      '＋ 現在値を保存',
      { active: true, accent: SERIES_COLORS.accentPhysics, fontSize: 11 },
      { type: 'SAVE_RULE_PRESET' },
      registerHit
    );

    // 右ペイン：ルールコード ＆ QR
    const rx = mx + mw - 230;
    const ry = tabY + 10;
    const rw = 206;
    const rh = mh - 84;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.strokeStyle = SERIES_COLORS.borderChalk;
    chalkRoundRect(ctx, rx, ry, rw, rh, 13);
    ctx.fill();
    ctx.stroke();

    const qrMatrix = buildVisualQrMatrix(state.currentRuleCode);
    const qrPx = 136;
    const qx = rx + (rw - qrPx) * 0.5;
    const qy = ry + 20;
    ctx.fillStyle = SERIES_COLORS.textPrimary;
    chalkRoundRect(ctx, qx - 6, qy - 6, qrPx + 12, qrPx + 12, 6);
    ctx.fill();
    const cell = qrPx / qrMatrix.length;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    qrMatrix.forEach((row, rIdx) => {
      row.forEach((bit, cIdx) => {
        if (bit) ctx.fillRect(qx + cIdx * cell, qy + rIdx * cell, cell + 0.4, cell + 0.4);
      });
    });

    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.font = `700 12px ${SERIES_FONTS.mono}`;
    ctx.textAlign = 'center';
    ctx.fillText(state.currentRuleCode, rx + rw * 0.5, qy + qrPx + 24);

    SeriesShell.drawChalkButton(
      ctx,
      rx + 16,
      qy + qrPx + 44,
      rw - 32,
      36,
      '📋 コードをコピー',
      { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: 11.5 },
      { type: 'COPY_RULE_CODE' },
      registerHit
    );
    SeriesShell.drawChalkButton(
      ctx,
      rx + 16,
      qy + qrPx + 88,
      rw - 32,
      36,
      '📥 コード読込',
      { active: false, accent: SERIES_COLORS.accentPhysics, fontSize: 11.5 },
      { type: 'IMPORT_RULE_CODE_PROMPT' },
      registerHit
    );

    ctx.restore();
  }
}
