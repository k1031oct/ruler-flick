import { isCatalogItemAvailableInCurrentEdition } from '../data/EditionConfig';
import type { FiveStageStats, StationeryCategory } from '../data/StationeryCatalog';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';
import { TutorialOverlay, type RegisterHitFn } from './TutorialOverlay';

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
 * 購買部＆図鑑画面（定規11種・表面スキン7種・鉛筆7種・キャップ7種 ＋ 5段階スペックバー ＆ ブラックジョーク解説）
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
    ctx.fillStyle = 'rgba(6, 10, 16, 0.80)';
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    ctx.fillStyle = 'rgba(14, 20, 30, 0.98)';
    ctx.strokeStyle = 'rgba(98, 240, 181, 0.48)';
    ctx.lineWidth = 1.8;
    roundRect(ctx, mx, my, mw, mh, 16);
    ctx.fill();
    ctx.stroke();

    // ヘッダー
    ctx.fillStyle = '#eef6ff';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `🏫 校内購買部・闇文具カタログ   |   Rank.${state.playerRank}   ★ ${state.playerProfile.points.toLocaleString()} PT`,
      mx + 22,
      my + 24
    );

    if (state.isWebTrial) {
      const dlBtnW = 196;
      const dlBtnX = mx + mw - dlBtnW - 54;
      ctx.fillStyle = 'rgba(217, 119, 6, 0.92)';
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.4;
      roundRect(ctx, dlBtnX, my + 8, dlBtnW, 32, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 11.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📥 全32種解放の完全版を入手', dlBtnX + dlBtnW * 0.5, my + 24.5);
      registerHit(dlBtnX, my + 8, dlBtnW, 32, {
        type: 'OPEN_UPGRADE_MODAL',
        reason: '購買部の限定カオス闇文具（全32種フル解放）'
      });
    }

    // 閉じる [✕]
    const cx = mx + mw - 44;
    const cy = my + 8;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(ctx, cx, cy, 32, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#e5eefc';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✕', cx + 16, cy + 16.5);
    registerHit(cx, cy, 32, 32, { type: 'CLOSE_MODAL' });

    // 4カテゴリタブ (定規11 / スキン7 / 鉛筆7 / キャップ7)
    const tabs: Array<{ cat: StationeryCategory; label: string; accent: string }> = [
      { cat: 'RULERS', label: `📏 定規・凶器 (${state.catalogRulers.length})`, accent: '#58c4ff' },
      { cat: 'SKINS', label: `🎨 落書き・塗装 (${state.catalogSkins.length})`, accent: '#e879f9' },
      { cat: 'PENCILS', label: `✏ 弾き棒 (${state.catalogPencils.length})`, accent: '#ffd166' },
      { cat: 'CAPS', label: `🧢 先端キャップ (${state.catalogCaps.length})`, accent: '#62f0b5' }
    ];
    const tabW = (mw - 48 - 24) / 4;
    const tabY = my + 44;

    tabs.forEach((t, i) => {
      const tx = mx + 24 + i * (tabW + 8);
      const active = state.shopCategory === t.cat;
      ctx.fillStyle = active ? 'rgba(38, 72, 108, 0.94)' : 'rgba(20, 28, 40, 0.86)';
      ctx.strokeStyle = active ? t.accent : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = active ? 1.8 : 1.1;
      roundRect(ctx, tx, tabY, tabW, 34, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = active ? '#ffffff' : '#cfe2f8';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(t.label, tx + tabW * 0.5, tabY + 17.5);
      registerHit(tx, tabY, tabW, 34, { type: 'SET_SHOP_CATEGORY', category: t.cat });
    });

    // アイテムリスト (3列 × 4行グリッド：最大12アイテムが一望可能)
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
          swatchColor: r.isDualBevel ? '#38e8ff' : r.isCombTeeth ? '#f472b6' : '#58c4ff',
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

      ctx.fillStyle = it.equipped ? 'rgba(24, 54, 84, 0.96)' : 'rgba(19, 26, 39, 0.93)';
      ctx.strokeStyle = it.equipped ? '#58d5ff' : it.owned ? 'rgba(130, 200, 255, 0.35)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = it.equipped ? 2 : 1.1;
      roundRect(ctx, ix, iy, colW, rowH, 10);
      ctx.fill();
      ctx.stroke();

      // 左上カラースウォッチ
      ctx.fillStyle = it.swatchColor;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1;
      roundRect(ctx, ix + 8, iy + 8, 18, 18, 5);
      ctx.fill();
      ctx.stroke();

      // アイテム名
      ctx.fillStyle = '#f2f7ff';
      ctx.font = '800 11.5px system-ui, sans-serif';
      ctx.textAlign = 'left';
      const titleStr = state.shopCategory === 'SKINS' ? it.name : `Lv.${it.rank} ${it.name}`;
      ctx.fillText(titleStr.slice(0, 15), ix + 31, iy + 17.5);

      // 右上 購入/装備ボタン（テストプレイ版ロック対象は 🔒 DL版 ボタン）
      const isTrialLocked = !isCatalogItemAvailableInCurrentEdition(state.shopCategory, it.id);
      const bw = 74;
      const bh = 24;
      const bx = ix + colW - bw - 7;
      const by = iy + 6;
      const canAfford = state.playerProfile.points >= it.pricePt;
      const label = isTrialLocked
        ? '🔒 DL版'
        : it.equipped
          ? '✓装備中'
          : it.owned
            ? '装備'
            : `${it.pricePt}PT`;

      ctx.fillStyle = isTrialLocked
        ? 'rgba(120, 74, 14, 0.92)'
        : it.equipped
          ? 'rgba(42, 138, 198, 0.95)'
          : it.owned
            ? 'rgba(36, 72, 108, 0.92)'
            : canAfford
              ? 'rgba(176, 122, 18, 0.95)'
              : 'rgba(38, 44, 54, 0.82)';
      ctx.strokeStyle = isTrialLocked
        ? '#fbbf24'
        : it.equipped
          ? '#88e2ff'
          : it.owned
            ? '#58c4ff'
            : canAfford
              ? '#ffe066'
              : 'rgba(255,255,255,0.15)';
      roundRect(ctx, bx, by, bw, bh, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isTrialLocked ? '#fef08a' : !it.owned && !canAfford ? 'rgba(180,190,205,0.5)' : '#ffffff';
      ctx.font = '700 10.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, bx + bw * 0.5, by + bh * 0.5 + 0.5);

      // 中段〜下段：左側に5段階スペックミニバー、右側にシュールなブラックジョーク解説(2〜3行)
      if (it.stats5) {
        TutorialOverlay.drawMiniFiveStatsBars(ctx, ix + 8, iy + 33, 98, it.stats5, '#58c4ff');
        const descLines = wrapJapaneseLines(it.jokeDesc, 13, 4);
        ctx.fillStyle = '#bfd4ec';
        ctx.font = '10px system-ui, sans-serif';
        ctx.textAlign = 'left';
        descLines.forEach((ln, li) => {
          ctx.fillText(ln, ix + 114, iy + 40 + li * 13);
        });
      } else {
        const descLines = wrapJapaneseLines(it.jokeDesc, 22, 3);
        ctx.fillStyle = '#c8dcf4';
        ctx.font = '10.5px system-ui, sans-serif';
        ctx.textAlign = 'left';
        descLines.forEach((ln, li) => {
          ctx.fillText(ln, ix + 10, iy + 44 + li * 15);
        });
      }

      if (it.badge) {
        ctx.fillStyle = 'rgba(255, 214, 102, 0.18)';
        roundRect(ctx, ix + colW - 64, iy + rowH - 18, 58, 14, 4);
        ctx.fill();
        ctx.fillStyle = '#ffd666';
        ctx.font = '700 9px system-ui, sans-serif';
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
