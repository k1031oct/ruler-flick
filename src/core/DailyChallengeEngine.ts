import { PRNG } from './PRNG';

export interface DailyChallengeSpec {
  readonly dateKey: string; // 'YYYY-MM-DD'
  readonly gameId: string;
  readonly seed: number;
  readonly stageNumber: number;
  readonly targetTurns: number;
}

export interface ParsedChallengeQuery {
  readonly seed: number;
  readonly stageNumber: number;
  readonly targetTurns: number | null;
  readonly dailyDateKey: string | null;
}

/**
 * FNV-1a 32-bit 文字列ハッシュ（純粋TS・DOM非依存）
 */
export function hashStringFNV1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0 || 1;
}

/**
 * 全6作品共通 デイリーシード ＆ 挑戦状URL（`?seed=...&target=...`）生成エンジン
 * サーバー不要で日付文字列 (`YYYY-MM-DD + gameId`) と Mulberry32 PRNG から全プレイヤー共通課題を決定する
 * (`00_共通開発ルール_デプロイ・リリース運用ガイド` Sec 2 準拠・DOM/Canvas完全非依存)
 */
export class DailyChallengeEngine {
  public static formatLocalDateKey(date = new Date()): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /**
   * 本日の共通課題シード・ステージ番号・目標ターン(PAR)を算出する
   */
  public static getDailyChallenge(params: {
    readonly gameId: string;
    readonly maxSelectableStage: number;
    readonly dateKey?: string;
  }): DailyChallengeSpec {
    const dateKey = params.dateKey ?? DailyChallengeEngine.formatLocalDateKey();
    const seed = hashStringFNV1a(`${dateKey}::${params.gameId}::4d_series_daily`);
    const rng = new PRNG(seed);
    const stageCap = Math.max(1, params.maxSelectableStage);
    const stageNumber = rng.int(1, stageCap);
    const targetTurns = rng.int(2, 4);

    return {
      dateKey,
      gameId: params.gameId,
      seed,
      stageNumber,
      targetTurns
    };
  }

  /**
   * 目標スコア（ターン数）付きの挑戦状URLを発行する
   */
  public static buildChallengeUrl(params: {
    readonly baseStoreUrl: string;
    readonly seed: number;
    readonly stageNumber: number;
    readonly targetTurns?: number;
    readonly dailyDateKey?: string;
  }): string {
    const q = new URLSearchParams();
    q.set('seed', String(params.seed >>> 0));
    q.set('stage', String(params.stageNumber));
    if (params.targetTurns !== undefined) {
      q.set('target', String(params.targetTurns));
    }
    if (params.dailyDateKey) {
      q.set('daily', params.dailyDateKey);
    }
    return `${params.baseStoreUrl}?${q.toString()}`;
  }

  /**
   * 起動時の URL クエリ文字列 (`?seed=...&stage=...&target=...`) から挑戦状パラメータを解析する
   */
  public static parseChallengeQuery(searchStr: string): ParsedChallengeQuery | null {
    if (!searchStr || !searchStr.includes('seed=')) return null;
    const raw = searchStr.startsWith('?') ? searchStr.slice(1) : searchStr;
    const params = new URLSearchParams(raw);
    const seedStr = params.get('seed');
    if (!seedStr) return null;

    const seedNum = Number(seedStr);
    if (!Number.isFinite(seedNum)) return null;

    const stageNum = Number(params.get('stage') ?? '1');
    const targetStr = params.get('target');
    const targetNum = targetStr !== null && Number.isFinite(Number(targetStr)) ? Math.max(1, Math.floor(Number(targetStr))) : null;

    return {
      seed: seedNum >>> 0 || 1,
      stageNumber: Number.isFinite(stageNum) ? Math.max(1, Math.floor(stageNum)) : 1,
      targetTurns: targetNum,
      dailyDateKey: params.get('daily')
    };
  }
}
