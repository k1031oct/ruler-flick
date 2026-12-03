import type { FiveStageStats } from '../data/StationeryCatalog';
import type { UiActionPayload } from '../input/SnapController';
import { TutorialOverlay, type RegisterHitFn } from '../screens/TutorialOverlay';
import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS, SeriesShell } from './SeriesShell';

export interface CatalogTabDef<TCat extends string = string> {
  readonly category: TCat;
  readonly label: string;
  readonly accent: string;
}

export interface CatalogCardItem {
  readonly id: string;
  readonly title: string;
  readonly pricePt: number;
  readonly owned: boolean;
  readonly equipped: boolean;
  readonly isDemoLocked: boolean;
  readonly swatchColor: string;
  readonly description: string;
  readonly stats5?: FiveStageStats | null;
  readonly badge?: string;
}

function wrapTextLines(text: string, maxChars: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cursor = 0;
  while (cursor < text.length && lines.length < maxLines) {
    lines.push(text.slice(cursor, cursor + maxChars));
    cursor += maxChars;
  }
  if (cursor < text.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = `${last.slice(0, Math.max(1, last.length - 1))}…`;
  }
  return lines;
}

/**
 * 全6作品共通 黒板スレートデザイン汎用カタログショップモーダル
 * (`00_共通開発ルール_デプロイ・リリース運用ガイド` Sec 2 `SeriesProfileStore` 連携UI)
 */
export class CatalogShopModal {
  public static draw<TCat extends string>(
    ctx: CanvasRenderingContext2D,
    params: {
      readonly vw: number;
      readonly vh: number;
      readonly headerTitle: string;
      readonly rankLabel: string;
      readonly points: number;
      readonly isWebDemo: boolean;
      readonly demoUpgradeReason: string;
      readonly activeCategory: TCat;
      readonly tabs: ReadonlyArray<CatalogTabDef<TCat>>;
      readonly items: ReadonlyArray<CatalogCardItem>;
      readonly makeTabAction: (cat: TCat) => UiActionPayload;
      readonly makeItemAction: (cat: TCat, itemId: string) => UiActionPayload;
      readonly registerHit: RegisterHitFn;
    }
  ): void {
    const mw = Math.min(980, params.vw - 24);
    const mh = Math.min(600, params.vh - 36);
    const mx = (params.vw - mw) * 0.5;
    const my = (params.vh - mh) * 0.5 + 4;

    ctx.save();
    ctx.fillStyle = SERIES_COLORS.bgBackdrop;
    ctx.fillRect(0, 0, params.vw, params.vh);
    params.registerHit(mx, my, mw, mh, 'BLOCKED');

    SeriesShell.drawChalkPanel(ctx, mx, my, mw, mh, 16, SERIES_COLORS.borderChalkStrong, SERIES_COLORS.bgSurfaceAlpha);

    // ヘッダー
    ctx.fillStyle = SERIES_COLORS.textPrimary;
    ctx.font = `800 16px ${SERIES_FONTS.sans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(params.headerTitle, mx + 22, my + 24);

    ctx.fillStyle = SERIES_COLORS.accentPrimary;
    ctx.font = `700 13px ${SERIES_FONTS.mono}`;
    ctx.fillText(
      `[${params.rankLabel} | ★ ${params.points.toLocaleString()} PT]`,
      mx + 268,
      my + 24.5
    );

    if (params.isWebDemo) {
      SeriesShell.drawChalkButton(
        ctx,
        mx + mw - 248,
        my + 8,
        192,
        32,
        '📥 全種解放の無料本編DL',
        { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: 11 },
        { type: 'OPEN_UPGRADE_MODAL', reason: params.demoUpgradeReason },
        params.registerHit
      );
    }

    SeriesShell.drawChalkButton(
      ctx,
      mx + mw - 44,
      my + 8,
      32,
      32,
      '✕',
      { active: false, accent: SERIES_COLORS.accentDanger, fontSize: 14 },
      { type: 'CLOSE_MODAL' },
      params.registerHit
    );

    // タブ列
    const tabCount = Math.max(1, params.tabs.length);
    const tabGap = 8;
    const tabW = (mw - 48 - tabGap * (tabCount - 1)) / tabCount;
    const tabY = my + 44;

    params.tabs.forEach((t, i) => {
      const tx = mx + 24 + i * (tabW + tabGap);
      SeriesShell.drawChalkButton(
        ctx,
        tx,
        tabY,
        tabW,
        34,
        t.label,
        { active: params.activeCategory === t.category, accent: t.accent, fontSize: 12 },
        params.makeTabAction(t.category),
        params.registerHit
      );
    });

    // 3列 × 4行 カタロググリッド
    const listY = tabY + 44;
    const padX = 20;
    const gapX = 10;
    const gapY = 8;
    const cols = 3;
    const rows = 4;
    const colW = (mw - padX * 2 - gapX * (cols - 1)) / cols;
    const availH = mh - (listY - my) - 14;
    const rowH = Math.floor((availH - gapY * (rows - 1)) / rows);

    params.items.slice(0, cols * rows).forEach((it, idx) => {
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

      ctx.fillStyle = it.swatchColor;
      ctx.strokeStyle = SERIES_COLORS.textPrimary;
      ctx.lineWidth = 1;
      chalkRoundRect(ctx, ix + 8, iy + 8, 18, 18, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = SERIES_COLORS.textPrimary;
      ctx.font = `800 11.5px ${SERIES_FONTS.sans}`;
      ctx.textAlign = 'left';
      ctx.fillText(it.title.slice(0, 15), ix + 31, iy + 17.5);

      const bw = 74;
      const bh = 24;
      const bx = ix + colW - bw - 7;
      const by = iy + 6;
      const canAfford = params.points >= it.pricePt;
      const label = it.isDemoLocked
        ? '🔒 本編DL'
        : it.equipped
          ? '◎ 装備中'
          : it.owned
            ? '装備'
            : `${it.pricePt}PT`;

      ctx.fillStyle = it.isDemoLocked
        ? 'rgba(47, 69, 60, 0.9)'
        : it.equipped
          ? 'rgba(224, 90, 71, 0.24)'
          : it.owned
            ? SERIES_COLORS.bgSurface
            : canAfford
              ? 'rgba(242, 183, 5, 0.22)'
              : 'rgba(27, 42, 36, 0.6)';
      ctx.strokeStyle = it.isDemoLocked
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

      ctx.fillStyle = it.isDemoLocked
        ? SERIES_COLORS.accentPrimary
        : it.equipped
          ? '#ffb4a9'
          : !it.owned && !canAfford
            ? 'rgba(184, 196, 190, 0.45)'
            : SERIES_COLORS.textPrimary;
      ctx.font = `700 10.5px ${SERIES_FONTS.mono}`;
      ctx.textAlign = 'center';
      ctx.fillText(label, bx + bw * 0.5, by + bh * 0.5 + 0.5);

      if (it.stats5) {
        TutorialOverlay.drawMiniFiveStatsBars(ctx, ix + 8, iy + 33, 98, it.stats5, SERIES_COLORS.accentPrimary);
        const descLines = wrapTextLines(it.description, 13, 4);
        ctx.fillStyle = SERIES_COLORS.textSecondary;
        ctx.font = `10px ${SERIES_FONTS.sans}`;
        ctx.textAlign = 'left';
        descLines.forEach((ln, li) => {
          ctx.fillText(ln, ix + 114, iy + 40 + li * 13);
        });
      } else {
        const descLines = wrapTextLines(it.description, 22, 3);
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

      params.registerHit(ix, iy, colW, rowH, params.makeItemAction(params.activeCategory, it.id));
    });

    ctx.restore();
  }
}
