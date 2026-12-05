import { decodeBase64Url, encodeBase64Url } from './Base64Url';
import type { Owner } from './PhysicsWorld';
import type { Loadout, Vec2, Vec3 } from '../data/StationeryCatalog';
import type { DraftPlacement } from '../modes/SetupPhaseManager';
import { RulePresetStore, type GameRuleConfig } from '../state/RulePresetStore';

/**
 * 1ターン分の決定論的ショット入力レコード
 */
export interface TurnShotRecord {
  readonly actor: Owner;
  readonly anchorLocal: Vec2;
  readonly launchDirWorld: Vec2;
  readonly chargePower: number;
  /** 【V3.0 王様護衛】弾いた駒のID（省略時はその手番の定規 = V2.x 互換） */
  readonly pieceId?: string;
}

/**
 * Base64 URL (?replay=...) にシリアライズされる完全リプレイペイロード
 */
export interface ReplayPayload {
  readonly v: 2;
  readonly seed: number;
  readonly stageNumber: number;
  readonly ruleCode: string;
  readonly p1Loadout: Loadout;
  readonly p2Loadout: Loadout;
  readonly drafts: ReadonlyArray<DraftPlacement>;
  readonly shots: ReadonlyArray<TurnShotRecord>;
}

/**
 * 研究モード（ResearchOverlay）のシーク・0.25xスロー・ベクトル可視化用 1フレーム履歴
 */
export interface ResearchFrameSnapshot {
  readonly frameIndex: number;
  readonly rulers: ReadonlyArray<{
    readonly id: string;
    readonly owner: Owner;
    readonly pos: Vec3;
    readonly vel: Vec3;
    readonly yaw: number;
    readonly pitch: number;
    readonly roll: number;
    readonly isFlipped: boolean;
    readonly bendRatio: number;
    readonly airRatio: number;
    readonly negSnapRatio: number;
    readonly wetRatio: number;
    readonly thermalRatio: number;
    readonly angVelZ: number;
  }>;
  readonly obstacles: ReadonlyArray<{
    readonly id: string;
    readonly pos: Vec3;
    readonly yaw: number;
  }>;
}

const MAX_RESEARCH_FRAMES = 900; // 直近15秒間 (60fps * 15s) をフル解像度保持

/**
 * 入力ログ記録・Base64 URL共有変換・研究モード用フレーム履歴管理エンジン
 */
export class ReplayEngine {
  private seed = 1;
  private stageNumber = 1;
  private ruleCode = '';
  private p1Loadout!: Loadout;
  private p2Loadout!: Loadout;
  private drafts: DraftPlacement[] = [];
  private shots: TurnShotRecord[] = [];
  private frames: ResearchFrameSnapshot[] = [];

  public beginRecording(params: {
    seed: number;
    stageNumber: number;
    rules: GameRuleConfig;
    p1Loadout: Loadout;
    p2Loadout: Loadout;
    drafts: ReadonlyArray<DraftPlacement>;
  }): void {
    this.seed = params.seed >>> 0;
    this.stageNumber = params.stageNumber;
    this.ruleCode = RulePresetStore.encodeRuleCode(params.rules);
    this.p1Loadout = params.p1Loadout;
    this.p2Loadout = params.p2Loadout;
    this.drafts = [...params.drafts];
    this.shots = [];
    this.frames = [];
  }

  public recordShot(shot: TurnShotRecord): void {
    this.shots.push({
      actor: shot.actor,
      anchorLocal: {
        x: Math.round(shot.anchorLocal.x * 1000) / 1000,
        y: Math.round(shot.anchorLocal.y * 1000) / 1000
      },
      launchDirWorld: {
        x: Math.round(shot.launchDirWorld.x * 10000) / 10000,
        y: Math.round(shot.launchDirWorld.y * 10000) / 10000
      },
      chargePower: Math.round(shot.chargePower * 1000) / 1000,
      ...(shot.pieceId ? { pieceId: shot.pieceId } : {})
    });
  }

  public pushResearchFrame(snapshot: ResearchFrameSnapshot): void {
    if (this.frames.length >= MAX_RESEARCH_FRAMES) {
      this.frames.shift();
    }
    this.frames.push(snapshot);
  }

  public getFrames(): ReadonlyArray<ResearchFrameSnapshot> {
    return this.frames;
  }

  public getShots(): ReadonlyArray<TurnShotRecord> {
    return this.shots;
  }

  public exportPayload(): ReplayPayload {
    return {
      v: 2,
      seed: this.seed,
      stageNumber: this.stageNumber,
      ruleCode: this.ruleCode,
      p1Loadout: this.p1Loadout,
      p2Loadout: this.p2Loadout,
      drafts: this.drafts,
      shots: this.shots
    };
  }

  /**
   * 現在のリプレイを共有用 URL 文字列 (?replay=...) にエンコードする
   */
  public exportShareUrl(baseHref?: string): string {
    const compactJson = JSON.stringify(this.exportPayload());
    const encoded = encodeBase64Url(compactJson);
    const origin =
      baseHref ??
      (typeof window !== 'undefined' && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://k1031oct.itch.io/ruler-flick');
    return `${origin}?replay=${encoded}`;
  }

  /**
   * ?replay=... パラメータまたはコード文字列から ReplayPayload を復元する
   */
  public static parseFromParam(rawParam: string): ReplayPayload | null {
    const cleaned = rawParam.includes('replay=')
      ? (new URLSearchParams(rawParam.slice(rawParam.indexOf('?'))).get('replay') ?? '')
      : rawParam.trim();
    if (!cleaned) return null;

    const jsonStr = decodeBase64Url(cleaned);
    if (!jsonStr) return null;

    try {
      const parsed = JSON.parse(jsonStr) as ReplayPayload;
      if (parsed.v !== 2 || typeof parsed.seed !== 'number' || !Array.isArray(parsed.shots)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }
}
