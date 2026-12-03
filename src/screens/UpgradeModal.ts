import { RULER_FLICK_STORE_BRIDGE } from '../data/EditionConfig';
import type { GameBattleUiState } from '../viewmodel/GameBattleUiState';
import type { RegisterHitFn } from './TutorialOverlay';

/**
 * RULER FLICK 本編ダウンロード＆応援寄付モーダル（実体はシリーズ共通 `StoreBridge` へ委譲）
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
    RULER_FLICK_STORE_BRIDGE.drawUpgradeAndDonateModal(
      ctx,
      vw,
      vh,
      clock,
      state.upgradePromptContext,
      registerHit
    );
  }
}
