/**
 * ソロ用 / 対戦用 分離カスタムルール設定 ＆ 「いつものルール」プリセット保存・共有コード変換ストア
 */

export interface GameRuleConfig {
  readonly draftEnabled: boolean;
  readonly windEnabled: boolean;
  readonly condensationEnabled: boolean;
  readonly thermalEnabled: boolean;
  readonly snapDownEnabled: boolean;
  readonly roundsToWin: 1 | 2 | 3;
  readonly turnTimeLimitSec: 0 | 10 | 20 | 30;
  readonly fallCriterion: 'COM' | 'EDGE_TOUCH';
  readonly pointMultiplier: 0.5 | 1.0 | 2.0;
  /** 【V3.0】無重力タイム: OFF / EVENT（3ターンごと or 衝撃蓄積で発動） / ALWAYS（常時無重力） */
  readonly zeroGMode: ZeroGMode;
  /** 【V3.0】勝利条件: STANDARD（定規を落とす） / KINGS_GUARD（王様消しゴムを落とす） */
  readonly matchRule: MatchRuleKind;
}

export type ZeroGMode = 'OFF' | 'EVENT' | 'ALWAYS';
export type MatchRuleKind = 'STANDARD' | 'KINGS_GUARD';

export interface NamedRulePreset {
  readonly id: string;
  readonly name: string;
  readonly config: GameRuleConfig;
}

export interface RuleStoreState {
  readonly soloRules: GameRuleConfig;
  readonly versusRules: GameRuleConfig;
  readonly presets: ReadonlyArray<NamedRulePreset>;
}

const RULE_STORAGE_KEY = 'ruler_flick_rules_v2';

export const DEFAULT_STANDARD_RULE: GameRuleConfig = {
  draftEnabled: true,
  windEnabled: true,
  condensationEnabled: true,
  thermalEnabled: true,
  snapDownEnabled: true,
  roundsToWin: 1,
  turnTimeLimitSec: 0,
  fallCriterion: 'COM',
  pointMultiplier: 1.0,
  zeroGMode: 'EVENT',
  matchRule: 'STANDARD'
};

export const BUILTIN_PRESETS: ReadonlyArray<NamedRulePreset> = [
  {
    id: 'preset_usual',
    name: 'いつものルール',
    config: DEFAULT_STANDARD_RULE
  },
  {
    id: 'preset_competitive',
    name: 'ガチ競技 (2本先取)',
    config: {
      draftEnabled: true,
      windEnabled: false,
      condensationEnabled: true,
      thermalEnabled: false,
      snapDownEnabled: true,
      roundsToWin: 2,
      turnTimeLimitSec: 20,
      fallCriterion: 'COM',
      pointMultiplier: 1.0,
      zeroGMode: 'OFF',
      matchRule: 'STANDARD'
    }
  },
  {
    id: 'preset_chaos',
    name: 'ハチャメチャ環境 (2倍PT)',
    config: {
      draftEnabled: true,
      windEnabled: true,
      condensationEnabled: true,
      thermalEnabled: true,
      snapDownEnabled: true,
      roundsToWin: 2,
      turnTimeLimitSec: 10,
      fallCriterion: 'EDGE_TOUCH',
      pointMultiplier: 2.0,
      zeroGMode: 'EVENT',
      matchRule: 'STANDARD'
    }
  },
  {
    id: 'preset_kings_guard',
    name: '王様護衛 (KING\'S GUARD)',
    config: {
      ...DEFAULT_STANDARD_RULE,
      draftEnabled: false,
      matchRule: 'KINGS_GUARD'
    }
  }
];

export class RulePresetStore {
  private state: RuleStoreState;

  public constructor() {
    this.state = this.load();
  }

  public getState(): RuleStoreState {
    return this.state;
  }

  public updateSoloRules(patch: Partial<GameRuleConfig>): RuleStoreState {
    this.state = {
      ...this.state,
      soloRules: { ...this.state.soloRules, ...patch }
    };
    this.save();
    return this.state;
  }

  public updateVersusRules(patch: Partial<GameRuleConfig>): RuleStoreState {
    this.state = {
      ...this.state,
      versusRules: { ...this.state.versusRules, ...patch }
    };
    this.save();
    return this.state;
  }

  public applyPreset(target: 'SOLO' | 'VERSUS', presetId: string): RuleStoreState {
    const found = this.state.presets.find((p) => p.id === presetId);
    if (!found) return this.state;
    if (target === 'SOLO') {
      return this.updateSoloRules(found.config);
    }
    return this.updateVersusRules(found.config);
  }

  public saveCurrentAsPreset(target: 'SOLO' | 'VERSUS', name: string): RuleStoreState {
    const cfg = target === 'SOLO' ? this.state.soloRules : this.state.versusRules;
    const id = `custom_${Date.now().toString(36)}`;
    const nextPresets = [...this.state.presets.slice(-5), { id, name, config: cfg }];
    this.state = { ...this.state, presets: nextPresets };
    this.save();
    return this.state;
  }

  /**
   * ルール設定をコンパクトな共有ルールコード文字列 (例: RF3-1F-1-0-0-10-1-0) へエンコードする
   * 末尾2桁: 無重力モード (0=OFF,1=EVENT,2=ALWAYS) / 勝利条件 (0=通常,1=王様護衛)
   */
  public static encodeRuleCode(cfg: GameRuleConfig): string {
    const flags =
      (cfg.draftEnabled ? 1 : 0) |
      (cfg.windEnabled ? 2 : 0) |
      (cfg.condensationEnabled ? 4 : 0) |
      (cfg.thermalEnabled ? 8 : 0) |
      (cfg.snapDownEnabled ? 16 : 0);
    const flagHex = flags.toString(16).toUpperCase().padStart(2, '0');
    const fallBit = cfg.fallCriterion === 'EDGE_TOUCH' ? 1 : 0;
    const multCode = Math.round(cfg.pointMultiplier * 10);
    const zeroG = cfg.zeroGMode === 'ALWAYS' ? 2 : cfg.zeroGMode === 'EVENT' ? 1 : 0;
    const king = cfg.matchRule === 'KINGS_GUARD' ? 1 : 0;
    return `RF3-${flagHex}-${cfg.roundsToWin}-${cfg.turnTimeLimitSec}-${fallBit}-${multCode}-${zeroG}-${king}`;
  }

  /**
   * 共有ルールコード文字列から GameRuleConfig を復元する
   */
  public static decodeRuleCode(code: string): GameRuleConfig | null {
    const trimmed = code.trim().toUpperCase();
    // RF2（V2.x 旧コード）は無重力OFF・通常ルールとして読み込む（旧リプレイの再現性を保つ）
    const m = /^RF([23])-([0-9A-F]{2})-([123])-(0|10|20|30)-([01])-(5|10|20)(?:-([012])-([01]))?$/.exec(trimmed);
    if (!m) return null;
    const isV3 = m[1] === '3';
    if (isV3 && (m[7] === undefined || m[8] === undefined)) return null;
    m.splice(1, 1);
    const flags = parseInt(m[1], 16);
    const rounds = Number(m[2]) as 1 | 2 | 3;
    const timer = Number(m[3]) as 0 | 10 | 20 | 30;
    const fall = m[4] === '1' ? 'EDGE_TOUCH' : 'COM';
    const mult = (Number(m[5]) / 10) as 0.5 | 1.0 | 2.0;

    return {
      draftEnabled: (flags & 1) !== 0,
      windEnabled: (flags & 2) !== 0,
      condensationEnabled: (flags & 4) !== 0,
      thermalEnabled: (flags & 8) !== 0,
      snapDownEnabled: (flags & 16) !== 0,
      roundsToWin: rounds,
      turnTimeLimitSec: timer,
      fallCriterion: fall,
      pointMultiplier: mult,
      zeroGMode: isV3 ? (m[6] === '2' ? 'ALWAYS' : m[6] === '1' ? 'EVENT' : 'OFF') : 'OFF',
      matchRule: isV3 && m[7] === '1' ? 'KINGS_GUARD' : 'STANDARD'
    };
  }

  private load(): RuleStoreState {
    const fallback: RuleStoreState = {
      soloRules: DEFAULT_STANDARD_RULE,
      versusRules: DEFAULT_STANDARD_RULE,
      presets: BUILTIN_PRESETS
    };
    try {
      const storage = (globalThis as { localStorage?: Storage }).localStorage;
      if (!storage) return fallback;
      const raw = storage.getItem(RULE_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<RuleStoreState>;
      return {
        soloRules: { ...DEFAULT_STANDARD_RULE, ...(parsed.soloRules ?? {}) },
        versusRules: { ...DEFAULT_STANDARD_RULE, ...(parsed.versusRules ?? {}) },
        presets: Array.isArray(parsed.presets) && parsed.presets.length > 0 ? parsed.presets : BUILTIN_PRESETS
      };
    } catch {
      return fallback;
    }
  }

  private save(): void {
    try {
      const storage = (globalThis as { localStorage?: Storage }).localStorage;
      if (storage) {
        storage.setItem(RULE_STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // ignore
    }
  }
}
