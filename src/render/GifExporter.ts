/**
 * ベストショット自動リングバッファ録画 ＆ ピュア TypeScript GIF89a アニメーションエクスポーター
 * 外部ライブラリ不要で本物のアニメーション .gif ファイルを生成してワンクリック保存する
 */
export class GifExporter {
  private readonly captureW = 320;
  private readonly captureH = 192;
  private readonly maxFrames = 32; // 約3.2秒間 (10fps)
  private readonly frameRing: Uint8ClampedArray[] = [];
  private sampleAccumSec = 0;
  private scratchCanvas: HTMLCanvasElement | null = null;
  private scratchCtx: CanvasRenderingContext2D | null = null;

  /**
   * プレイ中のフレームを 0.1秒周期でリングバッファへ自動サンプリングする
   * シリーズ共通の黒板スレート枠（#1B2A24）とタイトル透かしを焼き込む
   */
  public captureFrameIfDue(
    sourceCanvas: HTMLCanvasElement,
    dtSec: number,
    watermarkText = 'RULER FLICK [01/06]',
    underlayCanvas: HTMLCanvasElement | null = null
  ): void {
    this.sampleAccumSec += dtSec;
    if (this.sampleAccumSec < 0.10) return;
    this.sampleAccumSec = 0;

    if (typeof document === 'undefined') return;
    if (!this.scratchCanvas) {
      const c = document.createElement('canvas');
      c.width = this.captureW;
      c.height = this.captureH;
      this.scratchCanvas = c;
      this.scratchCtx = c.getContext('2d', { willReadFrequently: true });
    }
    if (!this.scratchCtx || typeof this.scratchCtx.getImageData !== 'function') return;

    try {
      const sctx = this.scratchCtx;
      // 2.5D 表示時は 3D ワールド（下）→ HUD（上）の順に重ねて記録
      if (underlayCanvas) sctx.drawImage(underlayCanvas, 0, 0, this.captureW, this.captureH);
      sctx.drawImage(sourceCanvas, 0, 0, this.captureW, this.captureH);

      // シリーズ統一 黒板スレート外枠 ＆ チョーク透かし刻印
      sctx.strokeStyle = '#1B2A24';
      sctx.lineWidth = 6;
      sctx.strokeRect(0, 0, this.captureW, this.captureH);
      sctx.strokeStyle = 'rgba(244, 241, 234, 0.45)';
      sctx.lineWidth = 1;
      sctx.strokeRect(3.5, 3.5, this.captureW - 7, this.captureH - 7);

      if (watermarkText) {
        sctx.fillStyle = 'rgba(27, 42, 36, 0.82)';
        sctx.fillRect(this.captureW - 118, this.captureH - 18, 112, 13);
        sctx.fillStyle = '#F2B705';
        sctx.font = '700 8.5px monospace';
        sctx.textAlign = 'right';
        sctx.textBaseline = 'middle';
        sctx.fillText(watermarkText, this.captureW - 9, this.captureH - 11);
      }

      const img = sctx.getImageData(0, 0, this.captureW, this.captureH);
      if (this.frameRing.length >= this.maxFrames) {
        this.frameRing.shift();
      }
      this.frameRing.push(new Uint8ClampedArray(img.data));
    } catch {
      // ignore headless mock canvas without pixel readback
    }
  }

  public clearBuffer(): void {
    this.frameRing.length = 0;
    this.sampleAccumSec = 0;
  }

  /**
   * ベストショットのリングバッファにフレームが記録済みかどうか
   */
  public hasFrames(): boolean {
    return this.frameRing.length > 0;
  }

  /**
   * ベストショットを GIF89a バイト列として取得する（Web Share API でのファイル直接添付用）
   */
  public encodeBestShotBytes(): Uint8Array | null {
    if (this.frameRing.length === 0) return null;
    return this.encodeAnimatedGif89a(this.captureW, this.captureH, this.frameRing, 10);
  }

  /**
   * 記録済みのベストショットリングバッファをアニメーション GIF としてダウンロード保存する
   */
  public exportBestShotGif(filename = 'ruler-flick-highlight.gif'): boolean {
    const bytes = this.encodeBestShotBytes();
    if (!bytes) return false;
    return this.downloadGifBytes(bytes, filename);
  }

  /**
   * エンコード済み GIF バイト列をファイルとしてダウンロード保存する
   */
  public downloadGifBytes(bytes: Uint8Array, filename: string): boolean {
    if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
      const blob = new Blob([bytes as unknown as BlobPart], { type: 'image/gif' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body?.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    }
    return true;
  }

  /**
   * 3-3-2 固定256色パレット + LZW 圧縮による標準準拠 GIF89a バイナリエンコーダ
   */
  private encodeAnimatedGif89a(
    w: number,
    h: number,
    frames: ReadonlyArray<Uint8ClampedArray>,
    delayCs: number
  ): Uint8Array {
    const out: number[] = [];
    const writeStr = (s: string): void => {
      for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    };
    const writeU16 = (v: number): void => {
      out.push(v & 0xff, (v >> 8) & 0xff);
    };

    // Header + Logical Screen Descriptor (Global Color Table 256 colors)
    writeStr('GIF89a');
    writeU16(w);
    writeU16(h);
    out.push(0xf7, 0x00, 0x00);

    // 3-3-2 RGB 256色グローバルパレット出力
    for (let i = 0; i < 256; i++) {
      const r = Math.round(((i >> 5) & 0x07) * (255 / 7));
      const g = Math.round(((i >> 2) & 0x07) * (255 / 7));
      const b = Math.round((i & 0x03) * (255 / 3));
      out.push(r, g, b);
    }

    // Netscape 2.0 無限ループ拡張ブロック
    out.push(0x21, 0xff, 0x0b);
    writeStr('NETSCAPE2.0');
    out.push(0x03, 0x01, 0x00, 0x00, 0x00);

    const indexed = new Uint8Array(w * h);
    for (const rgba of frames) {
      // Graphic Control Extension
      out.push(0x21, 0xf9, 0x04, 0x00);
      writeU16(delayCs);
      out.push(0x00, 0x00);

      // Image Descriptor
      out.push(0x2c);
      writeU16(0);
      writeU16(0);
      writeU16(w);
      writeU16(h);
      out.push(0x00);

      for (let p = 0; p < w * h; p++) {
        const r = rgba[p * 4] >> 5;
        const g = rgba[p * 4 + 1] >> 5;
        const b = rgba[p * 4 + 2] >> 6;
        indexed[p] = (r << 5) | (g << 2) | b;
      }

      this.writeLzwBlocks(out, indexed);
    }

    out.push(0x3b); // Trailer
    return new Uint8Array(out);
  }

  private writeLzwBlocks(out: number[], pixels: Uint8Array): void {
    const minCodeSize = 8;
    out.push(minCodeSize);

    const clearCode = 256;
    const eoiCode = 257;
    let nextCode = 258;
    let codeSize = 9;

    const dict = new Map<number, number>();
    const subBlock: number[] = [];
    let bitBuf = 0;
    let bitCount = 0;

    const flushSubBlock = (): void => {
      if (subBlock.length === 0) return;
      out.push(subBlock.length);
      for (let i = 0; i < subBlock.length; i++) out.push(subBlock[i]);
      subBlock.length = 0;
    };

    const emitCode = (code: number): void => {
      bitBuf |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        subBlock.push(bitBuf & 0xff);
        if (subBlock.length === 255) flushSubBlock();
        bitBuf >>= 8;
        bitCount -= 8;
      }
    };

    emitCode(clearCode);
    let prefix = pixels[0];

    for (let i = 1; i < pixels.length; i++) {
      const k = pixels[i];
      const key = (prefix << 8) | k;
      const hit = dict.get(key);
      if (hit !== undefined) {
        prefix = hit;
      } else {
        emitCode(prefix);
        if (nextCode < 4096) {
          dict.set(key, nextCode++);
          if (nextCode > (1 << codeSize) && codeSize < 12) {
            codeSize++;
          }
        } else {
          emitCode(clearCode);
          dict.clear();
          nextCode = 258;
          codeSize = 9;
        }
        prefix = k;
      }
    }

    emitCode(prefix);
    emitCode(eoiCode);
    if (bitCount > 0) {
      subBlock.push(bitBuf & 0xff);
    }
    flushSubBlock();
    out.push(0x00);
  }
}
