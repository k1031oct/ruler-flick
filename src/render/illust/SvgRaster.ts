/**
 * 【シリーズ共通】SVG イラスト素材のラスタライズ・キャッシュ
 *  SVG 文字列を Image で読み込み、指定倍率のオフスクリーン canvas に焼き込んで使い回す。
 *  読み込みは非同期なので、焼き上がるまでは null を返す（呼び出し側はコード描画にフォールバック）。
 *  DOM / Image が無い環境（テスト）では常に null。
 */

interface Entry {
  canvas: HTMLCanvasElement | null;
  failed: boolean;
}

const cache = new Map<string, Entry>();
let generation = 0;
const listeners = new Set<() => void>();

export function svgSupported(): boolean {
  return typeof Image !== 'undefined' && typeof document !== 'undefined' && typeof Blob !== 'undefined';
}

/** 焼き上がりのたびに増える番号（キャッシュの作り直し判定用） */
export function svgGeneration(): number {
  return generation;
}

export function onSvgReady(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * key ごとに 1 回だけ SVG を焼き込む。
 * @param w,h  出力ピクセルサイズ（SVG はこのサイズに引き伸ばして描かれる）
 */
export function rasterizeSvg(key: string, svg: () => string, w: number, h: number): HTMLCanvasElement | null {
  const hit = cache.get(key);
  if (hit) return hit.canvas;
  const entry: Entry = { canvas: null, failed: false };
  cache.set(key, entry);
  if (!svgSupported()) {
    entry.failed = true;
    return null;
  }
  try {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w));
      c.height = Math.max(1, Math.round(h));
      const ctx = c.getContext('2d');
      if (!ctx) {
        entry.failed = true;
        return;
      }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      entry.canvas = c;
      generation++;
      for (const fn of listeners) fn();
    };
    img.onerror = () => {
      entry.failed = true;
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg())}`;
  } catch {
    entry.failed = true;
  }
  return null;
}
