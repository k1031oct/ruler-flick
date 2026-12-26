import * as THREE from 'three';
import type { SunbeamSpotDef, StageConfig } from '../../data/StageData';
import { deskFlip, deskMaterialKind, sceneryImage } from '../scenery/SceneryAssets';

/** 水滴画像 1 枚が覆う机の幅（cm） */
const DROP_TILE_CM = 24;

/**
 * 【写実背景】机の天板のマテリアル
 *  ・凹凸と粗さの画像で、木の導管・ヘアライン・拭き跡に光が引っかかる
 *  ・陽だまりは「光」として天板の色に掛ける（lightMap）
 *  ・結露は天板のシェーダー内で水滴の形に法線を曲げ、下の木目を屈折させる
 *    （結露の分布は空間パケット場の値をそのまま使うので、定規が拭った跡も出る）
 */
export class DeskSurface {
  public readonly material: THREE.MeshStandardMaterial;
  private readonly uniforms = {
    uDrops: { value: null as THREE.Texture | null },
    uFilm: { value: null as THREE.DataTexture | null },
    uDropRepeat: { value: new THREE.Vector2(1, 1) },
    uWet: { value: 0 },
    uDropShift: { value: new THREE.Vector2(0, 0) }
  };
  private film: THREE.DataTexture | null = null;
  private dropTex: THREE.Texture | null = null;
  private detailTex: THREE.Texture | null = null;
  private lightTex: THREE.CanvasTexture | null = null;

  public constructor(
    private readonly stage: StageConfig,
    private highQuality: boolean,
    private readonly anisotropy: number
  ) {
    const kind = deskMaterialKind(stage.theme);
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: kind === 'steel' ? 0.5 : 0.62,
      metalness: kind === 'steel' ? 0.45 : 0
    });
    this.uniforms.uDropRepeat.value.set(stage.deskWidth / DROP_TILE_CM, stage.deskHeight / DROP_TILE_CM);
    this.uniforms.uDropShift.value.set((stage.stageNumber * 0.37) % 1, (stage.stageNumber * 0.61) % 1);
    this.material.onBeforeCompile = (shader) => this.patch(shader);
    this.material.customProgramCacheKey = () => 'desk-surface-wet';
    this.lightTex = this.bakeSunbeams(stage.sunbeams);
    if (this.lightTex) {
      this.material.lightMap = this.lightTex;
      this.material.lightMapIntensity = 7;
    }
  }

  /** 処理落ちした端末向け：凹凸の計算を省く */
  public simplify(): void {
    this.highQuality = false;
    this.material.bumpMap = null;
    this.material.needsUpdate = true;
  }

  public setMap(tex: THREE.Texture): void {
    this.material.map = tex;
    this.material.needsUpdate = true;
  }

  /** 画像が届いたら凹凸・粗さを付ける（毎フレーム呼んでよい） */
  public update(film: { cols: number; rows: number; values: Float32Array } | null): void {
    if (!this.detailTex) this.attachDetail();
    if (film) this.updateFilm(film);
  }

  private attachDetail(): void {
    const kind = deskMaterialKind(this.stage.theme);
    const img = sceneryImage(`desk_${kind}_s`);
    if (!img) return;
    const t = new THREE.Texture(img);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const f = deskFlip(this.stage.stageNumber);
    t.repeat.set(f.x ? -1 : 1, f.y ? -1 : 1);
    t.needsUpdate = true;
    this.detailTex = t;
    this.material.roughnessMap = t;
    this.material.roughness = kind === 'steel' ? 1.25 : kind === 'lab' ? 1.1 : 1.15;
    if (this.highQuality) {
      this.material.bumpMap = t;
      this.material.bumpScale = kind === 'wood' ? 1.6 : 0.6;
    }
    this.material.needsUpdate = true;
  }

  private updateFilm(f: { cols: number; rows: number; values: Float32Array }): void {
    if (!this.film || this.film.image.width !== f.cols || this.film.image.height !== f.rows) {
      this.film?.dispose();
      this.film = new THREE.DataTexture(new Uint8Array(f.cols * f.rows), f.cols, f.rows, THREE.RedFormat, THREE.UnsignedByteType);
      this.film.minFilter = this.film.magFilter = THREE.LinearFilter;
      this.film.unpackAlignment = 1;
      this.film.needsUpdate = true;
      this.uniforms.uFilm.value = this.film;
    }
    const data = this.film.image.data as Uint8Array;
    let changed = false;
    let max = 0;
    for (let i = 0; i < data.length; i++) {
      const v = Math.max(0, Math.min(255, Math.round(f.values[i] * 255)));
      if (v > max) max = v;
      if (data[i] !== v) {
        data[i] = v;
        changed = true;
      }
    }
    if (changed) this.film.needsUpdate = true;
    // 濡れている机でだけ水滴の画像を読み込む
    if (max > 40 && !this.dropTex) {
      const img = sceneryImage('droplets');
      if (img) {
        const t = new THREE.Texture(img);
        t.colorSpace = THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = Math.min(4, this.anisotropy);
        t.needsUpdate = true;
        this.dropTex = t;
        this.uniforms.uDrops.value = t;
      }
    }
    this.uniforms.uWet.value = this.dropTex && max > 40 ? 1 : 0;
  }

  private patch(shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }): void {
    Object.assign(shader.uniforms, this.uniforms);
    const rep = (chunk: string, code: string): void => {
      shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, code);
    };
    rep(
      'common',
      /* glsl */ `#include <common>
      uniform sampler2D uDrops;
      uniform sampler2D uFilm;
      uniform vec2 uDropRepeat;
      uniform vec2 uDropShift;
      uniform float uWet;
      vec2 gDropSlope = vec2(0.0);
      float gDrop = 0.0;
      float gFilm = 0.0;`
    );
    rep(
      'map_fragment',
      /* glsl */ `
      #ifdef USE_MAP
        vec2 deskUv = vMapUv;
        if (uWet > 0.5) {
          float film = texture2D(uFilm, vMapUv).r;
          vec3 d = texture2D(uDrops, vMapUv * uDropRepeat + uDropShift).rgb;
          gDrop = smoothstep(0.03, 0.12, d.b) * smoothstep(d.b - 0.05, d.b + 0.05, film);
          gDropSlope = (d.rg - 0.498) * 2.3 * gDrop;
          gFilm = smoothstep(0.2, 0.9, film);
          // 水滴のレンズ：下の模様が粒の中で寄って見える
          deskUv += vec2(gDropSlope.x, -gDropSlope.y) * 0.006;
        }
        diffuseColor *= texture2D(map, deskUv);
        // 濡れた面は少し濃く、粒の縁は暗く、光の反対側に集まった光が落ちる
        diffuseColor.rgb *= 1.0 - 0.16 * gFilm;
        diffuseColor.rgb *= 1.0 - 0.42 * dot(gDropSlope, gDropSlope);
        diffuseColor.rgb *= 1.0 + 0.55 * max(0.0, -gDropSlope.x * 0.8 - gDropSlope.y * 0.5) + 0.12 * gDrop;
        // 黒い実験台でも水だと分かるよう、暗い面ほど空の白さを水に足す
        float darkBase = 1.0 - smoothstep(0.04, 0.3, dot(diffuseColor.rgb, vec3(0.333)));
        diffuseColor.rgb += darkBase * vec3(0.17, 0.26, 0.33) * (0.22 * gFilm + gDrop * (0.35 + 1.3 * max(0.0, -gDropSlope.x * 0.7 - gDropSlope.y * 0.6)));
      #endif`
    );
    rep(
      'roughnessmap_fragment',
      /* glsl */ `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.6, gFilm);
      roughnessFactor = mix(roughnessFactor, 0.2, gDrop);`
    );
    rep(
      'metalnessmap_fragment',
      /* glsl */ `#include <metalnessmap_fragment>
      metalnessFactor *= 1.0 - gDrop;`
    );
    rep(
      'normal_fragment_maps',
      /* glsl */ `#include <normal_fragment_maps>
      if (gDrop > 0.01) {
        vec3 wn = normalize(vec3(-gDropSlope.x, 1.0, -gDropSlope.y));
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(wn, 0.0)).xyz), gDrop));
      }`
    );
  }

  /** 窓の形をした日差しを、にじんだ縁つきで焼く（白黒の光の量 × 夕方寄りの色） */
  private bakeSunbeams(beams: ReadonlyArray<SunbeamSpotDef>): THREE.CanvasTexture | null {
    if (beams.length === 0) return null;
    const ppc = 8;
    const W = Math.round(this.stage.deskWidth * ppc);
    const H = Math.round(this.stage.deskHeight * ppc);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d')!;
    x.fillStyle = '#000';
    x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    for (const b of beams) {
      const rx = b.radiusX * ppc;
      const ry = b.radiusY * ppc;
      const skew = rx * 0.28;
      const gap = Math.max(4, rx * 0.09);
      const panes = (blur: number, alpha: number): void => {
        x.save();
        x.translate(W / 2 + b.center.x * ppc, H / 2 - b.center.y * ppc);
        x.rotate(-b.angleRad);
        x.filter = `blur(${blur}px)`;
        x.fillStyle = `rgba(255, 214, 150, ${alpha * b.intensity})`;
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            const x0 = sx < 0 ? -rx : gap / 2;
            const y0 = sy < 0 ? -ry : gap / 2;
            const pw = rx - gap / 2;
            const ph = ry - gap / 2;
            const s0 = (y0 / ry) * skew;
            const s1 = ((y0 + ph) / ry) * skew;
            x.beginPath();
            x.moveTo(x0 + s0, y0);
            x.lineTo(x0 + pw + s0, y0);
            x.lineTo(x0 + pw + s1, y0 + ph);
            x.lineTo(x0 + s1, y0 + ph);
            x.closePath();
            x.fill();
          }
        }
        x.restore();
      };
      panes(3.5, 0.72);
      panes(26, 0.2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.channel = 0;
    return t;
  }

  public dispose(): void {
    this.material.dispose();
    this.film?.dispose();
    this.dropTex?.dispose();
    this.detailTex?.dispose();
    this.lightTex?.dispose();
  }
}
