import { CAP_SPECS, PENCIL_SPECS, RULER_SPECS, type Loadout } from '../data/StationeryCatalog';

/**
 * 偏差付きポイント経済（Elo風レート報酬）
 *   ΔL = L_opponent − L_player
 *   α  = clamp(1.0 + 0.25·ΔL, 0.2, 3.0)
 *   勝利 +round(B·α·m) ／ 敗北 −round((B·0.5/α)·m)
 */
export class EconomyCalculator {
  public static readonly BASE_POINTS = 100;

  /** 定規・鉛筆・キャップのランクから装備ランク（1〜）を算出する */
  public static computeEquipmentRank(rulerRank: number, pencilRank: number, capRank: number): number {
    return Math.max(1, Math.round((rulerRank * 1.4 + pencilRank * 0.8 + capRank * 0.8) / 3));
  }

  public static loadoutRank(l: Loadout): number {
    return EconomyCalculator.computeEquipmentRank(
      RULER_SPECS[l.rulerId]?.rank ?? 1,
      PENCIL_SPECS[l.pencilId]?.rank ?? 1,
      CAP_SPECS[l.capId]?.rank ?? 1
    );
  }

  public static calculateMatchDelta(params: {
    readonly opponentLevel: number;
    readonly playerRank: number;
    readonly pointMultiplier: number;
  }): { readonly alpha: number; readonly winRewardPt: number; readonly losePenaltyPt: number } {
    const deltaL = params.opponentLevel - params.playerRank;
    const alpha = Math.max(0.2, Math.min(3.0, 1.0 + 0.25 * deltaL));
    const mult = Math.max(0.1, params.pointMultiplier);
    const B = EconomyCalculator.BASE_POINTS;
    return {
      alpha,
      winRewardPt: Math.round(B * alpha * mult),
      losePenaltyPt: Math.round(((B * 0.5) / alpha) * mult)
    };
  }
}
