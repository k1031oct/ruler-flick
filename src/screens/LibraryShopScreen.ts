import { isCatalogItemAvailableInCurrentEdition } from '../data/EditionConfig';
import type { FiveStageStats, StationeryCategory } from '../data/StationeryCatalog';
import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS, SeriesShell } from '../ui/SeriesShell';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';
import { TutorialOverlay, type RegisterHitFn } from './TutorialOverlay';

function wrapJapaneseLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cursor = 0;
  while (cursor < text.length && lines.length < maxLines) {
    const slice = text.slice(cursor, cursor + maxCharsPerLine);
    lines.push(slice);
    cursor += maxCharsPerLine;
  }
  if (cursor < text.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = `${last.slice(0, Math.max(1, last.length - 1))}…`;
  }
  return lines;
}

/**
 * 購買部＆闇文具カタログ画面
 * シリーズ共通デザイン（黒板スレート #24362F × 生成りチョーク線画 × 黄チョークゲージ × 赤ペン検印バッジ）準拠
 */
export class LibraryShopScreen {
  public drawModal(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    const mw = Math.min(980, vw - 24);
    const mh = Math.min(600, vh - 36);
    const mx = (vw - mw) * 0.5;
    const my = (vh - mh) * 0.5 + 4;

    ctx.save();
    ctx.fillStyle = SERIES_COLORS.bgBackdrop;
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    SeriesShell.drawChalkPanel(ctx, mx, my, mw, mh, 16, SERIES_COLORS.borderChalkStrong, SERIES_COLORS.bgSurfaceAlpha);

    // ヘッダー
    ctx.fillStyle = SERIES_COLORS.textPrimary;
    ctx.font = `800 16px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('🏫 校内購買部・闇文具カタログ', mx + 22, my + 24);

    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.font = `700 13px ${SERIES_FONTS.mono}`;
    ctx.fillText(
      `[RANK.${state.playerRank} | ★ ${state.playerProfile.points.toLocaleString()} PT]`,
      mx + 264,
      my + 24.5
    );

    if (state.isWebTrial) {
      SeriesShell.drawChalkButton(
        ctx,
        mx + mw - 248,
        my + 8,
        192,
        32,
        '📥 全32種解放の無料本編DL',
        { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: 11 },
        {
          type: 'OPEN_UPGRADE_MODAL',
          reason: '購買部の全32種カオス闇文具フル解放（本編無料 $0）'
        },
        registerHit
      );
    }

    // 閉じる [✕]
    SeriesShell.drawChalkButton(
      ctx,
      mx + mw - 44,
      my + 8,
      32,
      32,
      '✕',
      { active: false, accent: SERIES_COLORS.accentDanger, fontSize: 14 },
      { type: 'CLOSE_MODAL' },
      registerHit
    );

    // 4カテゴリタブ
    const tabs: Array<{ cat: StationeryCategory; label: string; accent: string }> = [
      { cat: 'RULERS', label: `📏 定規・凶器 (${state.catalogRulers.length})`, accent: SERIES_COLORS.accentPhysics },
      { cat: 'SKINS', label: `🎨 落書き・塗装 (${state.catalogSkins.length})`, accent: SERIES_COLORS.accentDanger },
      { cat: 'PENCILS', label: `✏ 弾き棒 (${state.catalogPencils.length})`, accent: SERIES_COLORS.accentPrimary },
      { cat: 'CAPS', label: `🧢 先端キャップ (${state.catalogCaps.length})`, accent: SERIES_COLORS.accentSuccess }
    ];
    const tabW = (mw - 48 - 24) / 4;
    const tabY = my + 44;

    tabs.forEach((t, i) => {
      const tx = mx + 24 + i * (tabW + 8);
      SeriesShell.drawChalkButton(
        ctx,
        tx,
        tabY,
        tabW,
        34,
        t.label,
        { active: state.shopCategory === t.cat, accent: t.accent, fontSize: 12 },
        { type: 'SET_SHOP_CATEGORY', category: t.cat },
        registerHit
      );
    });

    // アイテムリスト (3列 × 4行グリッド)
    const listY = tabY + 44;
    const padX = 20;
    const gapX = 10;
    const gapY = 8;
    const cols = 3;
    const rows = 4;
    const colW = (mw - padX * 2 - gapX * (cols - 1)) / cols;
    const availH = mh - (listY - my) - 14;
    const rowH = Math.floor((availH - gapY * (rows - 1)) / rows);

    interface CardEntry {
      id: string;
      name: string;
      rank: number;
      pricePt: number;
      owned: boolean;
      equipped: boolean;
      stats5: FiveStageStats | null;
      swatchColor: string;
      jokeDesc: string;
      badge?: string;
    }

    const entries: CardEntry[] = [];
    if (state.shopCategory === 'RULERS') {
      for (const r of state.catalogRulers) {
        entries.push({
          id: r.id,
          name: r.name,
          rank: r.rank,
          pricePt: r.pricePt,
          owned: state.playerProfile.ownedRulers.includes(r.id),
          equipped: state.playerProfile.equippedRulerId === r.id,
          stats5: r.stats5,
          swatchColor: r.isDualBevel ? SERIES_COLORS.accentPhysics : r.isCombTeeth ? SERIES_COLORS.accentDanger : SERIES_COLORS.accentPrimary,
          jokeDesc: r.jokeDesc,
          badge: r.isDualBevel ? '両面斜め' : r.isCombTeeth ? '空気層0%' : undefined
        });
      }
    } else if (state.shopCategory === 'SKINS') {
      for (const sk of state.catalogSkins) {
        entries.push({
          id: sk.id,
          name: sk.name,
          rank: 1,
          pricePt: sk.pricePt,
          owned: state.playerProfile.ownedSkins.includes(sk.id),
          equipped: state.playerProfile.equippedSkinId === sk.id,
          stats5: null,
          swatchColor: sk.fillRgba,
          jokeDesc: sk.jokeDesc,
          badge: sk.pattern.toUpperCase()
        });
      }
    } else if (state.shopCategory === 'PENCILS') {
      for (const p of state.catalogPencils) {
        entries.push({
          id: p.id,
          name: p.name,
          rank: p.rank,
          pricePt: p.pricePt,
          owned: state.playerProfile.ownedPencils.includes(p.id),
          equipped: state.playerProfile.equippedPencilId === p.id,
          stats5: p.stats5,
          swatchColor: p.style.bodyMain,
          jokeDesc: p.jokeDesc
        });
      }
    } else {
      for (const c of state.catalogCaps) {
        entries.push({
          id: c.id,
          name: c.name,
          rank: c.rank,
          pricePt: c.pricePt,
          owned: state.playerProfile.ownedCaps.includes(c.id),
          equipped: state.playerProfile.equippedCapId === c.id,
          stats5: c.stats5,
          swatchColor: c.style.fillRgba,
          jokeDesc: c.jokeDesc
        });
      }
    }

    entries.slice(0, cols * rows).forEach((it, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ix = mx + padX + col * (colW + gapX);
      const iy = listY + row * (rowH + gapY);

      ctx.fillStyle = it.equipped ? SERIES_COLORS.bgElevated : SERIES_COLORS.bgPrimary;
      ctx.strokeStyle = it.equipped
        ? SERIES_COLORS.accentDanger
        : it.owned
          ? SERIES_COLORS.borderChalkStrong
          : SERIES_COLORS.borderChalk;
      ctx.lineWidth = it.equipped ? 2.0 : 1.1;
      chalkRoundRect(ctx, ix, iy, colW, rowH, 10);
      ctx.fill();
      ctx.stroke();

      // 左上スウォッチ
      ctx.fillStyle = it.swatchColor;
      ctx.strokeStyle = SERIES_COLORS.textPrimary;
      ctx.lineWidth = 1;
      chalkRoundRect(ctx, ix + 8, iy + 8, 18, 18, 5);
      ctx.fill();
      ctx.stroke();

      // アイテム名
      ctx.fillStyle = SERIES_COLORS.textPrimary;
      ctx.font = `800 11.5px ${SERIES_FONTS.sans}`;
      ctx.textAlign = 'left';
      const titleStr = state.shopCategory === 'SKINS' ? it.name : `Lv.${it.rank} ${it.name}`;
      ctx.fillText(titleStr.slice(0, 15), ix + 31, iy + 17.5);

      // 右上 採点赤ペン検印バッジ（装備中）/ 購入ボタン
      const isTrialLocked = !isCatalogItemAvailableInCurrentEdition(state.shopCategory, it.id);
      const bw = 74;
      const bh = 24;
      const bx = ix + colW - bw - 7;
      const by = iy + 6;
      const canAfford = state.playerProfile.points >= it.pricePt;
      const label = isTrialLocked
        ? '🔒 本編DL'
        : it.equipped
          ? '◎ 装備中'
          : it.owned
            ? '装備'
            : `${it.pricePt}PT`;

      ctx.fillStyle = isTrialLocked
        ? 'rgba(47, 69, 60, 0.9)'
        : it.equipped
          ? 'rgba(224, 90, 71, 0.24)'
          : it.owned
            ? SERIES_COLORS.bgSurface
            : canAfford
              ? 'rgba(242, 183, 5, 0.22)'
              : 'rgba(27, 42, 36, 0.6)';
      ctx.strokeStyle = isTrialLocked
        ? SERIES_COLORS.accentPrimary
        : it.equipped
          ? SERIES_COLORS.accentDanger
          : it.owned
            ? SERIES_COLORS.accentSuccess
            : canAfford
              ? SERIES_COLORS.accentPrimary
              : SERIES_COLORS.borderChalk;
      ctx.lineWidth = 1.3;
      chalkRoundRect(ctx, bx, by, bw, bh, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isTrialLocked
        ? SERIES_COLORS.accentPrimary
        : it.equipped
          ? '#ffb4a9'
          : !it.owned && !canAfford
            ? 'rgba(184, 196, 190, 0.45)'
            : SERIES_COLORS.textPrimary;
      ctx.font = `700 10.5px ${SERIES_FONTS.mono}`;
      ctx.textAlign = 'center';
      ctx.fillText(label, bx + bw * 0.5, by + bh * 0.5 + 0.5);

      // 5段階チョークスペックバー ＋ ブラックジョーク解説
      if (it.stats5) {
        TutorialOverlay.drawMiniFiveStatsBars(ctx, ix + 8, iy + 33, 98, it.stats5, SERIES_COLORS.accentPrimary);
        const descLines = wrapJapaneseLines(it.jokeDesc, 13, 4);
        ctx.fillStyle = SERIES_COLORS.textSecondary;
        ctx.font = `10px ${SERIES_FONTS.sans}`;
        ctx.textAlign = 'left';
        descLines.forEach((ln, li) => {
          ctx.fillText(ln, ix + 114, iy + 40 + li * 13);
        });
      } else {
        const descLines = wrapJapaneseLines(it.jokeDesc, 22, 3);
        ctx.fillStyle = SERIES_COLORS.textSecondary;
        ctx.font = `10.5px ${SERIES_FONTS.sans}`;
        ctx.textAlign = 'left';
        descLines.forEach((ln, li) => {
          ctx.fillText(ln, ix + 10, iy + 44 + li * 15);
        });
      }

      if (it.badge) {
        ctx.strokeStyle = SERIES_COLORS.accentDanger;
        ctx.lineWidth = 1;
        chalkRoundRect(ctx, ix + colW - 64, iy + rowH - 18, 58, 14, 4);
        ctx.stroke();
        ctx.fillStyle = SERIES_COLORS.accentDanger;
        ctx.font = `700 9px ${SERIES_FONTS.mono}`;
        ctx.textAlign = 'center';
        ctx.fillText(it.badge, ix + colW - 35, iy + rowH - 10.5);
      }

      registerHit(ix, iy, colW, rowH, {
        type: 'BUY_OR_EQUIP',
        category: state.shopCategory,
        itemId: it.id
      });
    });

    ctx.restore();
  }
}
