import type { ObstacleKind, RulerSpec, Vec2, Vec3 } from '../core/RulerModels';
import type { SpatialPacketGrid } from '../core/SpatialPacketGrid';
import type { StageConfig } from '../core/StageData';

/**
 * ターン進行フェーズ定義
 */
export type TurnPhase =
  | 'PLAYER_AIM'
  | 'PLAYER_CHARGING'
  | 'SIMULATING'
  | 'CPU_THINKING'
  | 'CPU_CHARGING'
  | 'ROUND_FALLING'
  | 'STAGE_CLEAR'
  | 'STAGE_FAIL'
  | 'ALL_CLEAR';

/**
 * 1本の定規の描画スナップショット状態
 */
export interface RulerRenderState {
  readonly id: string;
  readonly owner: 'PLAYER' | 'CPU';
  readonly spec: RulerSpec;
  readonly position3D: Vec3;
  readonly rotation3D: {
    readonly yaw: number;
    readonly pitch: number;
    readonly roll: number;
    readonly isFlipped: boolean;
  };
  readonly bendState: {
    readonly anchorLocal: Vec2;
    readonly bendDirLocal: Vec2;
    readonly bendRatio: number;
  };
  readonly packetContactSummary: {
    readonly airRatio: number;
    readonly isNegativeSnap: boolean;
    readonly wetRatio: number;
    readonly thermalLift: number;
  };
  readonly speed: number;
  readonly fallAnimProgress: number;
}

/**
 * 立体障害物の描画スナップショット状態
 */
export interface ObstacleRenderState {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly position3D: Vec3;
  readonly yaw: number;
  readonly radius?: number;
  readonly sizeX?: number;
  readonly sizeY?: number;
  readonly heightZ: number;
}

/**
 * 視覚エフェクト要素（滑走トレイル・負圧波紋リング・水飛沫・衝突スパーク）
 */
export type VisualEffectKind = 'air_trail' | 'snap_ring' | 'wet_splash' | 'hit_spark';

export interface VisualEffectItem {
  readonly id: number;
  readonly kind: VisualEffectKind;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly radius: number;
  readonly age: number;
  readonly maxAge: number;
  readonly color: string;
}

/**
 * えんぴつ＋キャップのカスタムカーソルおよびチャージガイド描画状態
 */
export interface PencilCursorRenderState {
  readonly worldPos: Vec2;
  readonly screenPos: Vec2;
  readonly isPressed: boolean;
  readonly activeAnchorWorld: Vec2 | null;
  readonly launchDirWorld: Vec2 | null;
  readonly chargeRatio: number;
  readonly edgeProximityRatio: number;
  readonly isCpuVirtualCap: boolean;
}

/**
 * View Layer (Renderer) に渡されるイミュータブルなルート UI 状態 (DATA_FLOW.md 準拠)
 */
export interface GameBattleUiState {
  readonly stageIndex: number;
  readonly totalStages: number;
  readonly turnPhase: TurnPhase;
  readonly activeActor: 'PLAYER' | 'CPU';
  readonly isMuted: boolean;
  readonly hitStopRemainingMs: number;
  readonly cameraShake: {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly intensity: number;
  };
  readonly stageConfig: StageConfig;
  readonly packetGrid: SpatialPacketGrid;
  readonly obstacles: ReadonlyArray<ObstacleRenderState>;
  /** Z座標昇順（高いものほど手前）にソートされた定規リスト */
  readonly rulers: ReadonlyArray<RulerRenderState>;
  readonly cursorState: PencilCursorRenderState;
  readonly effects: ReadonlyArray<VisualEffectItem>;
  /** ステージ勝敗オーバーレイアニメーション進行度 (0..1) */
  readonly bannerProgress: number;
}
