import type { ReplayEngine } from '../core/ReplayEngine';
import type { GifExporter } from '../render/GifExporter';

export interface SeriesShareConfig {
  readonly gameSlug: string;
  readonly gameTitle: string;
  readonly seriesNumber: string; // e.g. '01/06'
  readonly publicStoreUrl: string;
  readonly hashtags: ReadonlyArray<string>;
}

export const RULER_FLICK_SHARE_CONFIG: SeriesShareConfig = {
  gameSlug: 'ruler-flick',
  gameTitle: 'RULER FLICK',
  seriesNumber: '01/06',
  publicStoreUrl: 'https://k1031oct.itch.io/ruler-flick',
  hashtags: ['RulerFlick', 'SurrealSchoolLab', 'indiegame']
};

/**
 * 全6作共通 URL共有（?replay= Base64圧縮 / Web Share API）＆ ベストショットGIF89a保存 ＆ X投稿連携モジュール
 * (`00_共通開発ルール_デプロイ・リリース運用ガイド` Sec 2.4 完全準拠)
 */
export class SeriesShareKit {
  public constructor(
    private readonly config: SeriesShareConfig,
    private readonly replayEngine: ReplayEngine,
    private readonly gifExporter?: GifExporter
  ) {}

  /**
   * 決定論的シード＆入力ログ付きのリプレイ共有URLを発行する
   */
  public buildReplayShareUrl(): string {
    const hasShots = this.replayEngine.getShots().length > 0;
    if (!hasShots) {
      return this.config.publicStoreUrl;
    }
    return this.replayEngine.exportShareUrl(this.config.publicStoreUrl);
  }

  /**
   * ワンクリックでリプレイURL（またはストアプレイURL）をクリップボードへコピーし、
   * モバイル環境で Web Share API が利用可能な場合は共有シートもサポートする
   */
  public shareReplayUrl(preferNativeSheet = false): { url: string; toastMessage: string } {
    const url = this.buildReplayShareUrl();
    this.copyTextToClipboard(url);

    if (preferNativeSheet && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator
        .share({
          title: `${this.config.gameTitle} [${this.config.seriesNumber}]`,
          url
        })
        .catch(() => {
          // ユーザーキャンセル時はクリップボードコピー済みのため無視
        });
    }

    return {
      url,
      toastMessage: 'URL COPIED!'
    };
  }

  /**
   * リングバッファから決定的瞬間を黒板スレート枠＋透かし入りの GIF89a (`<game>_<timestamp>.gif`) として即時ダウンロードする
   */
  public downloadBestGif(): { ok: boolean; filename: string; toastMessage: string } {
    const ts = new Date()
      .toISOString()
      .replace(/[-:T]/g, '')
      .slice(0, 14);
    const filename = `${this.config.gameSlug}_${ts}.gif`;
    const ok = this.gifExporter?.exportBestShotGif(filename) ?? false;
    return {
      ok,
      filename,
      toastMessage: ok ? `GIF SAVED! (${filename})` : 'NO REPLAY FRAMES YET'
    };
  }

  /**
   * プレイURL（リプレイパラメータ付き）＋ハッシュタグ付きの X（旧Twitter）投稿画面を即起動する
   */
  public shareToX(customLeadText?: string): void {
    const url = this.buildReplayShareUrl();
    const lead = customLeadText ?? `${this.config.gameTitle} [SERIES ${this.config.seriesNumber}]`;
    const tags = this.config.hashtags.join(',');
    const intentUrl =
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(lead)}` +
      `&url=${encodeURIComponent(url)}` +
      `&hashtags=${encodeURIComponent(tags)}`;

    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      const opened = window.open(intentUrl, '_blank', 'noopener,noreferrer');
      if (!opened) {
        this.copyTextToClipboard(`${lead} ${url}`);
      }
    }
  }

  private copyTextToClipboard(text: string): void {
    try {
      void navigator?.clipboard?.writeText(text);
    } catch {
      // 制限環境下では無視
    }
  }
}
