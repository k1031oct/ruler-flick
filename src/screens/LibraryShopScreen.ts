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

/**
 * ライブラリ＆ショップ画面（定規7種・表面デザインスキン7種・鉛筆4種・キャップ4種 ＋ 5段階スペックバー表示）
 */
export class LibraryShopScreen {
  public drawModal(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    const mw = Math.min(920, vw - 32);
    const mh = Math.min(560, vh - 64);
    const mx = (vw - mw) * 0.5;
    const my = (vh - mh) * 0.5 + 8;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 16, 0.76)';
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    ctx.fillStyle = 'rgba(14, 20, 30, 0.98)';
    ctx.strokeStyle = 'rgba(98, 240, 181, 0.45)';
    ctx.lineWidth = 1.8;
    roundRect(ctx, mx, my, mw, mh, 16);
    ctx.fill();
    ctx.stroke();

    // ヘッダー
    ctx.fillStyle = '#eef6ff';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `LIBRARY & SHOP   |   Rank.${state.playerRank}   ★ ${state.playerProfile.points.toLocaleString()} PT`,
      mx + 22,
      my + 26
    );

    // 閉じる [✕]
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

    // 4カテゴリタブ (定規 / 表面スキン / 鉛筆 / キャップ)
    const tabs: Array<{ cat: StationeryCategory; label: string; accent: string }> = [
      { cat: 'RULERS', label: '📏 定規 (7)', accent: '#58c4ff' },
      { cat: 'SKINS', label: '🎨 表面スキン (7)', accent: '#e879f9' },
      { cat: 'PENCILS', label: '✏ 鉛筆 (4)', accent: '#ffd166' },
      { cat: 'CAPS', label: '🧢 キャップ (4)', accent: '#62f0b5' }
    ];
    const tabW = (mw - 56 - 24) / 4;
    const tabY = my + 48;

    tabs.forEach((t, i) => {
      const tx = mx + 28 + i * (tabW + 8);
      const active = state.shopCategory === t.cat;
      ctx.fillStyle = active ? 'rgba(38, 72, 108, 0.94)' : 'rgba(20, 28, 40, 0.86)';
      ctx.strokeStyle = active ? t.accent : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = active ? 1.8 : 1.1;
      roundRect(ctx, tx, tabY, tabW, 36, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = active ? '#ffffff' : '#cfe2f8';
      ctx.font = '700 12.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(t.label, tx + tabW * 0.5, tabY + 18.5);
      registerHit(tx, tabY, tabW, 36, { type: 'SET_SHOP_CATEGORY', category: t.cat });
    });

    // アイテムリスト (2列グリッド)
    const listY = tabY + 48;
    const padX = 24;
    const gapX = 14;
    const gapY = 10;
    const colW = (mw - padX * 2 - gapX) * 0.5;
    const rowH = 96;

    interface CardEntry {
      id: string;
      name: string;
      rank: number;
      pricePt: number;
      owned: boolean;
      equipped: boolean;
      stats5: FiveStageStats | null;
      swatchColor: string;
      patternTag?: string;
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
          swatchColor: '#58c4ff'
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
          patternTag: sk.pattern.toUpperCase()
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
          swatchColor: p.style.bodyMain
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
          swatchColor: c.style.fillRgba
        });
      }
    }

    entries.forEach((it, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const ix = mx + padX + col * (colW + gapX);
      const iy = listY + row * (rowH + gapY);

      ctx.fillStyle = it.equipped ? 'rgba(26, 56, 86, 0.95)' : 'rgba(20, 27, 40, 0.92)';
      ctx.strokeStyle = it.equipped ? '#58d5ff' : it.owned ? 'rgba(130, 200, 255, 0.35)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = it.equipped ? 2 : 1.2;
      roundRect(ctx, ix, iy, colW, rowH, 11);
      ctx.fill();
      ctx.stroke();

      // 左カラープレビューチップ
      ctx.fillStyle = it.swatchColor;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.2;
      roundRect(ctx, ix + 12, iy + 26, 44, 44, 8);
      ctx.fill();
      ctx.stroke();

      // タイトル
      ctx.fillStyle = '#f2f7ff';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        state.shopCategory === 'SKINS' ? `${it.name} [${it.patternTag}]` : `Lv.${it.rank}  ${it.name}`,
        ix + 66,
        iy + 17
      );

      // 5段階スペックバー
      if (it.stats5) {
        TutorialOverlay.drawMiniFiveStatsBars(ctx, ix + 66, iy + 28, colW - 184, it.stats5, '#58c4ff');
      } else {
        ctx.fillStyle = '#c4d8f2';
        ctx.font = '12px system-ui, sans-serif';
        ctx.fillText('定規の表面デザイン着せ替えスキン', ix + 66, iy + 52);
      }

      // 購入 / 装備ボタン
      const bw = 98;
      const bh = 36;
      const bx = ix + colW - bw - 10;
      const by = iy + (rowH - bh) * 0.5;
      const canAfford = state.playerProfile.points >= it.pricePt;

      const label = it.equipped
        ? '✓ 装備中'
        : it.owned
          ? '装備する'
          : `${it.pricePt} PT`;

      ctx.fillStyle = it.equipped
        ? 'rgba(42, 138, 198, 0.95)'
        : it.owned
          ? 'rgba(36, 72, 108, 0.92)'
          : canAfford
            ? 'rgba(176, 122, 18, 0.95)'
            : 'rgba(38, 44, 54, 0.82)';
      ctx.strokeStyle = it.equipped ? '#88e2ff' : it.owned ? '#58c4ff' : canAfford ? '#ffe066' : 'rgba(255,255,255,0.15)';
      roundRect(ctx, bx, by, bw, bh, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = !it.owned && !canAfford ? 'rgba(180,190,205,0.5)' : '#ffffff';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, bx + bw * 0.5, by + bh * 0.5 + 0.5);

      registerHit(ix, iy, colW, rowH, {
        type: 'BUY_OR_EQUIP',
        category: state.shopCategory,
        itemId: it.id
      });
    });

    ctx.restore();
  }
}
