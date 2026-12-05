/**
 * V3.0 描画ループ停止（IndexSizeError）対策
 *
 * CanvasRenderingContext2D の arc / arcTo / ellipse は負の半径を受け取ると例外を投げ、
 * requestAnimationFrame ループ全体が止まって画面が暗転する。
 * どの描画コードから負値・NaN が渡っても描画が継続するよう、プロトタイプ側で半径をクランプする。
 */

export function clampRadius(r: number): number {
  return Number.isFinite(r) ? Math.max(0, r) : 0;
}

let installed = false;

export function installCanvasSafetyGuards(): void {
  if (installed || typeof CanvasRenderingContext2D === 'undefined') return;
  installed = true;
  const proto = CanvasRenderingContext2D.prototype;

  const origArc = proto.arc;
  proto.arc = function (x: number, y: number, r: number, sa: number, ea: number, ccw?: boolean): void {
    origArc.call(this, x, y, clampRadius(r), sa, ea, ccw);
  };

  const origArcTo = proto.arcTo;
  proto.arcTo = function (x1: number, y1: number, x2: number, y2: number, r: number): void {
    origArcTo.call(this, x1, y1, x2, y2, clampRadius(r));
  };

  const origEllipse = proto.ellipse;
  proto.ellipse = function (
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    sa: number,
    ea: number,
    ccw?: boolean
  ): void {
    origEllipse.call(this, x, y, clampRadius(rx), clampRadius(ry), rot, sa, ea, ccw);
  };
}

/**
 * rAF タイムスタンプ差分から安全なフレーム時間（秒）を求める。
 * 初回フレームで now < prevTime となるブラウザ挙動（負の dt）やタブ復帰時の巨大 dt を吸収する。
 */
export function safeFrameDelta(nowMs: number, prevMs: number): number {
  const dt = (nowMs - prevMs) / 1000;
  if (!Number.isFinite(dt)) return 0;
  return Math.min(0.1, Math.max(0, dt));
}
