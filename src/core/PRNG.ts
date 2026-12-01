/**
 * 決定論的疑似乱数生成器 (Mulberry32) および QR風2Dマトリクス生成ユーティリティ
 * 同一シードからは同一の乱数列を返し、ドラフト抽選・CPU思考・リプレイ再生の完全再現を保証する
 */
export class PRNG {
  private state: number;

  public constructor(seed: number) {
    this.state = seed >>> 0 || 0x6d2b79f5;
  }

  /** [0, 1) の乱数を返す */
  public next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  public int(minInclusive: number, maxInclusive: number): number {
    return Math.min(maxInclusive, Math.floor(this.range(minInclusive, maxInclusive + 1)));
  }

  public shuffle<T>(items: ReadonlyArray<T>): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }
}

/** 文字列から決定論的32bitシードを生成する (FNV-1a) */
export function hashStringToSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 2つのシード値を混合して新しい32bitシードを得る */
export function mixSeed(a: number, b: number): number {
  let h = (a ^ Math.imul((b + 0x9e3779b9) >>> 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 非決定論的な新規マッチシードを生成する */
export function freshSeed(): number {
  return (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0;
}

/**
 * 共有コード文字列からファインダーパターン付き 21x21 ビジュアル2Dマトリクス（QRスタイル）を生成する
 */
export function buildVisualQrMatrix(payload: string): ReadonlyArray<ReadonlyArray<boolean>> {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const placeFinder = (ox: number, oy: number): void => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const x = ox + dx;
        const y = oy + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        reserved[y][x] = true;
        const inOuter = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const onBorder = dx === 0 || dx === 6 || dy === 0 || dy === 6;
        const inCenter = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        grid[y][x] = inOuter && (onBorder || inCenter);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(size - 7, 0);
  placeFinder(0, size - 7);

  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  const rng = new PRNG(hashStringToSeed(payload));
  let charIdx = 0;
  let bitIdx = 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (reserved[y][x]) continue;
      const code = payload.charCodeAt(charIdx % Math.max(1, payload.length)) || 0x5a;
      const bit = ((code >> bitIdx) & 1) === 1;
      grid[y][x] = bit !== (rng.next() > 0.5);
      bitIdx++;
      if (bitIdx >= 8) {
        bitIdx = 0;
        charIdx++;
      }
    }
  }

  return grid;
}
