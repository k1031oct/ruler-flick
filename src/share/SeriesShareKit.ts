import type { ReplayEngine } from '../core/ReplayEngine';
import type { GifExporter } from '../render/GifExporter';

/**
 * V3.0 共有URL修正:
 * itch.io のゲームページ (https://<user>.itch.io/<game>) はクエリ (?replay= / ?seed=) を
 * 埋め込み iframe へ転送しないため、ストアURLにパラメータを付けてもリプレイが再生されなかった。
 * ゲーム本体が実際に動いているホスト (itch.io の html-classic.itch.zone 等) で起動している場合は
 * そのURLを「直接プレイできるリンク」として使い、デスクトップ版 (WebView2 仮想ホスト) やローカル開発時は
 * 公開ストアURLへフォールバックする。
 */
export interface ShareLocationLike {
  readonly protocol?: string;
  readonly hostname?: string;
  readonly origin?: string;
  readonly pathname?: string;
}

const NON_PUBLIC_HOST_PATTERNS: ReadonlyArray<RegExp> = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
  /^10\./,
  /^192\.168\./,
  /\.local$/i, // WebView2 デスクトップ版仮想ホスト (app.rulerflick.local)
  /\.localhost$/i
];

/**
 * 共有リンクのベースURL（パラメータを付ければそのまま再生できるURL）を解決する。
 * paramsReachGame=false の場合、ストアページURLのためクエリはゲームまで届かない。
 */
export function resolvePlayableBaseUrl(
  publicStoreUrl: string,
  loc?: ShareLocationLike | null
): { baseUrl: string; paramsReachGame: boolean } {
  const fallback = { baseUrl: publicStoreUrl, paramsReachGame: false };
  if (!loc || !loc.hostname || !loc.origin) return fallback;
  if (loc.protocol !== 'https:' && loc.protocol !== 'http:') return fallback;
  const host = loc.hostname;
  if (NON_PUBLIC_HOST_PATTERNS.some((re) => re.test(host))) return fallback;
  // itch.io のストアページ自体（iframe 外）ではクエリが転送されないためストアURL扱い
  if (/(^|\.)itch\.io$/i.test(host)) return fallback;
  const path = loc.pathname && loc.pathname.length > 0 ? loc.pathname : '/';
  return { baseUrl: `${loc.origin}${path}`, paramsReachGame: true };
}

function currentLocation(): ShareLocationLike | null {
  try {
    return typeof window !== 'undefined' && window.location ? window.location : null;
  } catch {
    return null;
  }
}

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
  public buildReplayShareUrl(loc: ShareLocationLike | null = currentLocation()): string {
    return this.resolveReplayShare(loc).url;
  }

  /**
   * 共有URLと、それが「リプレイ付きで直接再生できるリンク」かどうかを返す
   */
  public resolveReplayShare(loc: ShareLocationLike | null = currentLocation()): { url: string; isReplayLink: boolean } {
    const hasShots = this.replayEngine.getShots().length > 0;
    const { baseUrl, paramsReachGame } = resolvePlayableBaseUrl(this.config.publicStoreUrl, loc);
    if (!hasShots || !paramsReachGame) {
      // ストアページURLにクエリを付けても iframe に届かないため、素のストアURLを共有する
      return { url: this.config.publicStoreUrl, isReplayLink: false };
    }
    return { url: this.replayEngine.exportShareUrl(baseUrl), isReplayLink: true };
  }

  /**
   * ワンクリックでリプレイURL（またはストアプレイURL）をクリップボードへコピーし、
   * モバイル環境で Web Share API が利用可能な場合は共有シートもサポートする
   */
  public shareReplayUrl(preferNativeSheet = false): { url: string; toastMessage: string } {
    const { url, isReplayLink } = this.resolveReplayShare();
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
      toastMessage: isReplayLink ? 'REPLAY URL COPIED!' : 'URL COPIED!'
    };
  }

  /**
   * リングバッファから決定的瞬間を黒板スレート枠＋透かし入りの GIF89a (`<game>_<timestamp>.gif`) として即時ダウンロードする
   */
  public downloadBestGif(preEncoded?: Uint8Array | null): { ok: boolean; filename: string; toastMessage: string } {
    const ts = new Date()
      .toISOString()
      .replace(/[-:T]/g, '')
      .slice(0, 14);
    const filename = `${this.config.gameSlug}_${ts}.gif`;
    const ok = preEncoded
      ? (this.gifExporter?.downloadGifBytes(preEncoded, filename) ?? false)
      : (this.gifExporter?.exportBestShotGif(filename) ?? false);
    return {
      ok,
      filename,
      toastMessage: ok ? `GIF SAVED! (${filename})` : 'NO REPLAY FRAMES YET'
    };
  }

  /**
   * プレイURL（リプレイパラメータ付き）＋ハッシュタグ付きの X（旧Twitter）投稿画面を即起動する
   */
  public shareToX(customLeadText?: string): { gifAttached: 'NATIVE_SHARE' | 'DOWNLOADED' | 'NONE' } {
    const url = this.buildReplayShareUrl();
    const lead = customLeadText ?? `${this.config.gameTitle} [SERIES ${this.config.seriesNumber}]`;
    const tagText = this.config.hashtags.map((t) => `#${t}`).join(' ');

    // モバイル等で Web Share API Level 2 (ファイル共有) が使える場合は GIF を直接添付して共有シートへ
    const gifBytes = this.gifExporter?.encodeBestShotBytes() ?? null;
    const gifFile = this.buildGifFile(gifBytes);
    if (gifFile && this.canNativeShareFiles(gifFile)) {
      void navigator
        .share({ files: [gifFile], text: `${lead} ${tagText}`, url })
        .catch(() => {
          // キャンセル時は何もしない
        });
      return { gifAttached: 'NATIVE_SHARE' };
    }

    // PC: GIF を自動ダウンロードしてから X 投稿画面を開く（投稿画面へドラッグ＆ドロップで添付）
    let gifAttached: 'DOWNLOADED' | 'NONE' = 'NONE';
    if (gifBytes) {
      gifAttached = this.downloadBestGif(gifBytes).ok ? 'DOWNLOADED' : 'NONE';
    }
    this.openXIntent(lead, url);
    return { gifAttached };
  }

  private openXIntent(lead: string, url: string): void {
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

  private buildGifFile(bytes: Uint8Array | null): File | null {
    if (!bytes || typeof File === 'undefined') return null;
    try {
      return new File([bytes as unknown as BlobPart], `${this.config.gameSlug}.gif`, { type: 'image/gif' });
    } catch {
      return null;
    }
  }

  private canNativeShareFiles(file: File): boolean {
    try {
      return (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      );
    } catch {
      return false;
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
