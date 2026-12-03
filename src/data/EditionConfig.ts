import {
  getSeriesBuildEdition,
  isWebDemoBuild,
  setSeriesEditionOverrideForTest,
  StoreBridge,
  type SeriesBuildEdition
} from '../store/StoreBridge';
import type { StationeryCategory } from './StationeryCatalog';

export type AppEdition = SeriesBuildEdition;

export const TRIAL_MAX_SOLO_STAGE = 5;

export const RULER_FLICK_STORE_BRIDGE = new StoreBridge({
  gameId: 'ruler-flick',
  gameTitle: 'RULER FLICK',
  seriesNumber: '01/06',
  storeBaseUrl: 'https://k1031oct.itch.io/ruler-flick',
  demoMaxStage: TRIAL_MAX_SOLO_STAGE,
  demoUnlockedByCategory: {
    RULERS: new Set(['acrylic_15cm', 'bamboo_30cm', 'set_square_60']),
    SKINS: new Set(['skin_clear_blue', 'skin_neon_yellow', 'skin_retro_wood']),
    PENCILS: new Set(['pencil_hb', 'pencil_rocket', 'stubby_red_blue']),
    CAPS: new Set(['cap_clear', 'cap_eraser_top', 'kneaded_eraser'])
  },
  fullFeaturesList: [
    '✓ 全25ステージ完全収録（39.8℃の鉄机・水筒結露・西日ゴボ・生徒会長戦）',
    '✓ 👑 4体同時サバイバル乱戦「バトルロイヤル（ROYAL）」モード無制限解放',
    '✓ 全32種の闇文具フル解放（プラコーム・バトルロッカーの足・コンパス針・両面アルミ等）',
    '✓ 📡 P2Pオンライン通信対戦 ＆ カスタムルール自由編集・QRコード共有',
    '✓ 基本無料（$0 / 任意の投げ銭 Donate のみ受付）・Windows 64bit 単一実行ファイル'
  ]
});

export const DOWNLOAD_EDITION_URL = RULER_FLICK_STORE_BRIDGE.getDownloadUrl();

export function getAppEdition(): AppEdition {
  return getSeriesBuildEdition();
}

export function isWebTrialEdition(): boolean {
  return isWebDemoBuild();
}

export function setEditionOverrideForTest(edition: AppEdition | null): void {
  setSeriesEditionOverrideForTest(edition);
}

export function isCatalogItemAvailableInCurrentEdition(category: StationeryCategory, itemId: string): boolean {
  return RULER_FLICK_STORE_BRIDGE.isShopItemAvailable(category, itemId);
}

export function isSoloStageAvailableInCurrentEdition(stageNumber: number): boolean {
  return RULER_FLICK_STORE_BRIDGE.isStageAvailable(stageNumber);
}
