import * as THREE from 'three';
import { sceneryImage } from '../scenery/SceneryAssets';
import type { TimeOfDay } from './LightingPresets';

/**
 * 【写実背景】教室の全周画像から映り込み用の環境マップを作る。
 *  画像の中央が黒板の向き（three の -Z）。明るい窓は LDR で頭打ちになっているので持ち上げて光源らしくする。
 */
export class RoomEnvironment {
  private readonly cache = new Map<TimeOfDay, THREE.WebGLRenderTarget>();

  public constructor(private readonly renderer: THREE.WebGLRenderer) {}

  public get(time: TimeOfDay): THREE.Texture | null {
    const hit = this.cache.get(time);
    if (hit) return hit.texture;
    const img = sceneryImage(`env_${time}`);
    if (!img) return null;
    const w = 256;
    const h = 128;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0, w, h);
    const src = x.getImageData(0, 0, w, h).data;
    const out = new Uint16Array(w * h * 4);
    const one = THREE.DataUtils.toHalfFloat(1);
    const col = new THREE.Color();
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const s = (j * w + ((i + w / 4) % w)) * 4;
        col.setRGB(src[s] / 255, src[s + 1] / 255, src[s + 2] / 255, THREE.SRGBColorSpace);
        const lum = Math.max(col.r, col.g, col.b);
        const boost = 1 + 2.5 * THREE.MathUtils.smoothstep(lum, 0.7, 1);
        const o = ((h - 1 - j) * w + i) * 4;
        out[o] = THREE.DataUtils.toHalfFloat(col.r * boost);
        out[o + 1] = THREE.DataUtils.toHalfFloat(col.g * boost);
        out[o + 2] = THREE.DataUtils.toHalfFloat(col.b * boost);
        out[o + 3] = one;
      }
    }
    const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const target = pmrem.fromEquirectangular(tex);
    pmrem.dispose();
    tex.dispose();
    this.cache.set(time, target);
    return target.texture;
  }

  public dispose(): void {
    for (const t of this.cache.values()) t.dispose();
    this.cache.clear();
  }
}
