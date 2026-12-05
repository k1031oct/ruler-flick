import { isCatalogItemAvailableInCurrentEdition } from '../data/EditionConfig';
import type { RulerSpecId, StationeryCategory } from '../data/StationeryCatalog';
import { CatalogShopModal, type CatalogCardItem, type CatalogTabDef } from '../ui/CatalogShopModal';
import { SERIES_COLORS } from '../ui/SeriesShell';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';
import type { RegisterHitFn } from './TutorialOverlay';

/**
 * RULER FLICK 購買部・闇文具ショップ画面（シリーズ共通汎用 `CatalogShopModal` アダプタ）
 */
export class LibraryShopScreen {
  public drawModal(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    registerHit: RegisterHitFn
  ): void {
    const tabs: ReadonlyArray<CatalogTabDef<StationeryCategory>> = [
      { category: 'RULERS', label: `📏 定規・凶器 (${state.catalogRulers.length})`, accent: SERIES_COLORS.accentPhysics },
      { category: 'SKINS', label: `🎨 落書き・塗装 (${state.catalogSkins.length})`, accent: SERIES_COLORS.accentDanger },
      { category: 'PENCILS', label: `✏ 弾き棒 (${state.catalogPencils.length})`, accent: SERIES_COLORS.accentPrimary },
      { category: 'CAPS', label: `🧢 先端キャップ (${state.catalogCaps.length})`, accent: SERIES_COLORS.accentSuccess }
    ];

    const items: CatalogCardItem[] = [];
    if (state.shopCategory === 'RULERS') {
      for (const r of state.catalogRulers) {
        items.push({
          id: r.id,
          title: `Lv.${r.rank} ${r.name}`,
          pricePt: r.pricePt,
          owned: state.playerProfile.ownedRulers.includes(r.id as RulerSpecId),
          equipped: state.playerProfile.equippedRulerId === r.id,
          isDemoLocked: !isCatalogItemAvailableInCurrentEdition('RULERS', r.id),
          swatchColor: r.isDualBevel ? SERIES_COLORS.accentPhysics : r.isCombTeeth ? SERIES_COLORS.accentDanger : SERIES_COLORS.accentPrimary,
          description: r.jokeDesc,
          stats5: r.stats5,
          badge: r.isDualBevel ? '両面斜め' : r.isCombTeeth ? '空気層0%' : undefined
        });
      }
    } else if (state.shopCategory === 'SKINS') {
      for (const sk of state.catalogSkins) {
        items.push({
          id: sk.id,
          title: sk.name,
          pricePt: sk.pricePt,
          owned: state.playerProfile.ownedSkins.includes(sk.id),
          equipped: state.playerProfile.equippedSkinId === sk.id,
          isDemoLocked: !isCatalogItemAvailableInCurrentEdition('SKINS', sk.id),
          swatchColor: sk.fillRgba,
          description: sk.jokeDesc,
          stats5: null,
          badge: sk.pattern.toUpperCase()
        });
      }
    } else if (state.shopCategory === 'PENCILS') {
      for (const p of state.catalogPencils) {
        items.push({
          id: p.id,
          title: `Lv.${p.rank} ${p.name}`,
          pricePt: p.pricePt,
          owned: state.playerProfile.ownedPencils.includes(p.id),
          equipped: state.playerProfile.equippedPencilId === p.id,
          isDemoLocked: !isCatalogItemAvailableInCurrentEdition('PENCILS', p.id),
          swatchColor: p.style.bodyMain,
          description: p.jokeDesc,
          stats5: p.stats5
        });
      }
    } else {
      for (const c of state.catalogCaps) {
        items.push({
          id: c.id,
          title: `Lv.${c.rank} ${c.name}`,
          pricePt: c.pricePt,
          owned: state.playerProfile.ownedCaps.includes(c.id),
          equipped: state.playerProfile.equippedCapId === c.id,
          isDemoLocked: !isCatalogItemAvailableInCurrentEdition('CAPS', c.id),
          swatchColor: c.style.fillRgba,
          description: c.jokeDesc,
          stats5: c.stats5
        });
      }
    }

    CatalogShopModal.draw(ctx, {
      vw,
      vh,
      headerTitle: '🏫 校内購買部・闇文具カタログ',
      rankLabel: `RANK.${state.playerRank}`,
      points: state.playerProfile.points,
      isWebDemo: state.isWebTrial,
      demoUpgradeReason: '購買部の全32種カオス闇文具フル解放（本編無料 $0）',
      activeCategory: state.shopCategory,
      tabs,
      items,
      makeTabAction: (category) => ({ type: 'SET_SHOP_CATEGORY', category }),
      makeItemAction: (category, itemId) => ({ type: 'BUY_OR_EQUIP', category, itemId }),
      registerHit
    });
  }
}
