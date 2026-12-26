import type { TimeOfDay } from '../three/LightingPresets';
import { sceneryImage } from './SceneryAssets';

/**
 * 写実的な教室の背景を画面サイズ（cover）で焼いた canvas を返す。まだ読み込めていなければ null。
 * HUD の文字と机の上が見やすいよう、全体を少し沈め、上端と四隅を落としてある。
 */
export function bakeRealisticBackdrop(w: number, h: number, scale: number, time: TimeOfDay): HTMLCanvasElement | null {
  const src = sceneryImage(`cam_${time}`);
  if (!src) return null;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  const k = Math.max(c.width / src.naturalWidth, c.height / src.naturalHeight);
  const dw = src.naturalWidth * k;
  const dh = src.naturalHeight * k;
  // 横長画面では上下を少し切る（黒板のある上側を残す）
  ctx.drawImage(src, (c.width - dw) / 2, Math.min(0, (c.height - dh) * 0.2), dw, dh);

  ctx.fillStyle = 'rgba(10, 14, 14, 0.12)';
  ctx.fillRect(0, 0, c.width, c.height);
  const top = ctx.createLinearGradient(0, 0, 0, c.height * 0.2);
  top.addColorStop(0, 'rgba(8, 14, 12, 0.5)');
  top.addColorStop(1, 'rgba(8, 14, 12, 0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, c.width, c.height * 0.2);
  return c;
}
