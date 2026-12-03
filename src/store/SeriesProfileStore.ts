/**
 * 全6作品共通 セーブ・PT経済・ハイスコア・設定永続化ストア
 * ゲームIDごとの名前空間 (`4d_series_<game_id>_save`) で安全に分離保存する
 * (`00_共通開発ルール_デプロイ・リリース運用ガイド` Sec 2 準拠)
 */
export interface SeriesSaveRecord<TCustom = Record<string, unknown>> {
  readonly schemaVersion: 1;
  readonly gameId: string;
  readonly points: number;
  readonly highScore: number;
  readonly unlockedStage: number;
  readonly clearedStages: ReadonlyArray<number>;
  readonly unlockedIds: ReadonlyArray<string>;
  readonly equippedMap: Readonly<Record<string, string>>;
  readonly dailyBestByDate: Readonly<Record<string, number>>;
  readonly settings: {
    readonly muted: boolean;
    readonly tutorialSeen: boolean;
  };
  readonly custom: TCustom;
}

export interface SeriesProfileStoreOptions<TCustom> {
  readonly gameId: string;
  readonly initialPoints?: number;
  readonly maxStages?: number;
  readonly defaultUnlockedIds?: ReadonlyArray<string>;
  readonly defaultEquippedMap?: Readonly<Record<string, string>>;
  readonly defaultCustom: TCustom;
  readonly legacyStorageKey?: string;
  readonly migrateLegacy?: (rawLegacyJson: unknown) => Partial<SeriesSaveRecord<TCustom>> | null;
}

export function buildSeriesStorageKey(gameId: string): string {
  const safeId = gameId.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return `4d_series_${safeId}_save`;
}

export class SeriesProfileStore<TCustom = Record<string, unknown>> {
  public readonly storageKey: string;
  private state: SeriesSaveRecord<TCustom>;

  public constructor(private readonly opts: SeriesProfileStoreOptions<TCustom>) {
    this.storageKey = buildSeriesStorageKey(opts.gameId);
    this.state = this.loadOrMigrate();
  }

  public getState(): SeriesSaveRecord<TCustom> {
    return this.state;
  }

  public update(
    updater: (prev: SeriesSaveRecord<TCustom>) => SeriesSaveRecord<TCustom>
  ): SeriesSaveRecord<TCustom> {
    const next = updater(this.state);
    this.state = {
      ...next,
      points: Math.max(0, Math.floor(next.points)),
      unlockedStage: Math.max(1, Math.min(this.opts.maxStages ?? 99, Math.floor(next.unlockedStage)))
    };
    this.persist();
    return this.state;
  }

  public addPoints(delta: number): { actualDelta: number; points: number } {
    const before = this.state.points;
    const after = Math.max(0, Math.floor(before + delta));
    this.update((prev) => ({ ...prev, points: after }));
    return { actualDelta: after - before, points: after };
  }

  public recordDailyScore(dateKey: string, scoreOrTurns: number, lowerIsBetter = true): boolean {
    const prevBest = this.state.dailyBestByDate[dateKey];
    const isNewBest =
      prevBest === undefined || (lowerIsBetter ? scoreOrTurns < prevBest : scoreOrTurns > prevBest);
    if (isNewBest) {
      this.update((prev) => ({
        ...prev,
        dailyBestByDate: { ...prev.dailyBestByDate, [dateKey]: scoreOrTurns }
      }));
    }
    return isNewBest;
  }

  private createDefaultRecord(): SeriesSaveRecord<TCustom> {
    return {
      schemaVersion: 1,
      gameId: this.opts.gameId,
      points: this.opts.initialPoints ?? 120,
      highScore: 0,
      unlockedStage: 1,
      clearedStages: [],
      unlockedIds: [...(this.opts.defaultUnlockedIds ?? [])],
      equippedMap: { ...(this.opts.defaultEquippedMap ?? {}) },
      dailyBestByDate: {},
      settings: {
        muted: false,
        tutorialSeen: false
      },
      custom: this.opts.defaultCustom
    };
  }

  private loadOrMigrate(): SeriesSaveRecord<TCustom> {
    const def = this.createDefaultRecord();
    try {
      const storage = (globalThis as { localStorage?: Storage }).localStorage;
      if (!storage) return def;

      const raw = storage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SeriesSaveRecord<TCustom>>;
        return this.sanitizeRecord(parsed, def);
      }

      // 旧セーブキーからのシームレス自動マイグレーション
      if (this.opts.legacyStorageKey && this.opts.migrateLegacy) {
        const legacyRaw = storage.getItem(this.opts.legacyStorageKey);
        if (legacyRaw) {
          const migrated = this.opts.migrateLegacy(JSON.parse(legacyRaw));
          if (migrated) {
            const merged = this.sanitizeRecord(migrated, def);
            storage.setItem(this.storageKey, JSON.stringify(merged));
            return merged;
          }
        }
      }

      return def;
    } catch {
      return def;
    }
  }

  private sanitizeRecord(
    p: Partial<SeriesSaveRecord<TCustom>>,
    def: SeriesSaveRecord<TCustom>
  ): SeriesSaveRecord<TCustom> {
    return {
      schemaVersion: 1,
      gameId: this.opts.gameId,
      points: typeof p.points === 'number' && p.points >= 0 ? Math.floor(p.points) : def.points,
      highScore: typeof p.highScore === 'number' ? p.highScore : def.highScore,
      unlockedStage:
        typeof p.unlockedStage === 'number'
          ? Math.max(1, Math.min(this.opts.maxStages ?? 99, Math.floor(p.unlockedStage)))
          : def.unlockedStage,
      clearedStages: Array.isArray(p.clearedStages) ? p.clearedStages : def.clearedStages,
      unlockedIds:
        Array.isArray(p.unlockedIds) && p.unlockedIds.length > 0 ? p.unlockedIds : def.unlockedIds,
      equippedMap: p.equippedMap ? { ...def.equippedMap, ...p.equippedMap } : def.equippedMap,
      dailyBestByDate: p.dailyBestByDate ?? def.dailyBestByDate,
      settings: {
        muted: Boolean(p.settings?.muted),
        tutorialSeen: Boolean(p.settings?.tutorialSeen)
      },
      custom: p.custom ? { ...def.custom, ...p.custom } : def.custom
    };
  }

  private persist(): void {
    try {
      const storage = (globalThis as { localStorage?: Storage }).localStorage;
      storage?.setItem(this.storageKey, JSON.stringify(this.state));
    } catch {
      // 容量制限時はインメモリ保持
    }
  }
}
