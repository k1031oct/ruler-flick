import type { StationeryCategory } from './StationeryCatalog';

declare const __APP_EDITION__: string | undefined;

export type AppEdition = 'WEB_TRIAL' | 'FULL';

/**
 * ストアのダウンロード製品版 URL（itch.io ダウンロードセクション直結）
 */
export const DOWNLOAD_EDITION_URL = 'https://k1031oct.itch.io/ruler-flick#download';

/**
 * テストプレイ版（ブラウザ版）でプレイ可能な最大ソロステージ番号
 */
export const TRIAL_MAX_SOLO_STAGE = 5;

const TRIAL_UNLOCKED_CATALOG_IDS: Record<StationeryCategory, ReadonlySet<string>> = {
  RULERS: new Set(['acrylic_15cm', 'bamboo_30cm', 'set_square_60']),
  SKINS: new Set(['skin_clear_blue', 'skin_neon_yellow', 'skin_retro_wood']),
  PENCILS: new Set(['std_hb_yellow', 'rocket_pencil', 'stubby_red_blue']),
  CAPS: new Set(['clear_std_cap', 'eraser_top_cap', 'kneaded_eraser'])
};

let runtimeOverrideEdition: AppEdition | null = null;

/**
 * 現在の実行エディションを返す
 * - Windows `.exe` パッケージビルド時は `'FULL'`
 * - Web ブラウザビルド時は `'WEB_TRIAL'`（テストプレイ体験版）
 */
export function getAppEdition(): AppEdition {
  if (runtimeOverrideEdition) return runtimeOverrideEdition;
  if (typeof __APP_EDITION__ !== 'undefined' && __APP_EDITION__ === 'FULL') {
    return 'FULL';
  }
  return 'WEB_TRIAL';
}

export function isWebTrialEdition(): boolean {
  return getAppEdition() === 'WEB_TRIAL';
}

/**
 * 自動テスト用のエディション切替フック
 */
export function setEditionOverrideForTest(edition: AppEdition | null): void {
  runtimeOverrideEdition = edition;
}

/**
 * 指定されたショップアイテムが現在のエディションで購入・装備可能か判定する
 * （※テストプレイ版でも図鑑としてのスペック・ブラックジョーク閲覧は全32種すべて可能）
 */
export function isCatalogItemAvailableInCurrentEdition(category: StationeryCategory, itemId: string): boolean {
  if (!isWebTrialEdition()) return true;
  return TRIAL_UNLOCKED_CATALOG_IDS[category].has(itemId);
}

/**
 * 指定されたソロステージ番号が現在のエディションでプレイ可能か判定する
 */
export function isSoloStageAvailableInCurrentEdition(stageNumber: number): boolean {
  if (!isWebTrialEdition()) return true;
  return stageNumber <= TRIAL_MAX_SOLO_STAGE;
}
