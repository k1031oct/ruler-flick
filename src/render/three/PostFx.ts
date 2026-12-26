import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * 【シリーズ共通 3D】後処理シェーダー
 *  ・ブルーム（光のにじみ）
 *  ・黒板チョーク調グレード：時間帯の色味／周辺減光／チョーク粉の粒子ノイズ
 *  ・衝撃の瞬間だけ色ずれ（色収差）／スローモーション中の彩度落とし
 */
const ChalkGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrade: { value: new THREE.Vector3(1, 1, 1) },
    uVignette: { value: 0.3 },
    uGrain: { value: 0.05 },
    uAberration: { value: 0 },
    uDesat: { value: 0 },
    uResolution: { value: new THREE.Vector2(1280, 760) }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec3 uGrade;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uAberration;
    uniform float uDesat;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 uv = vUv;
      vec2 fromCenter = uv - 0.5;
      // 色収差：中心から外側へ RGB をずらす（衝撃の瞬間だけ）
      vec2 shift = fromCenter * uAberration * 0.012;
      vec4 base = texture2D(tDiffuse, uv);
      float r = texture2D(tDiffuse, uv + shift).r;
      float b = texture2D(tDiffuse, uv - shift).b;
      vec3 col = vec3(r, base.g, b);

      // 時間帯のカラーグレード
      col *= uGrade;

      // スローモーション中は少し彩度を落として白黒寄りに
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(lum) * vec3(1.02, 1.0, 0.96), uDesat * 0.55);

      // 周辺減光
      float d = length(fromCenter * vec2(uResolution.x / uResolution.y, 1.0));
      col *= 1.0 - smoothstep(0.45, 1.05, d) * uVignette;

      // チョーク粉の粒子（暗部ほど目立つフィルムグレイン）
      float g = hash(uv * uResolution + fract(uTime * 7.0) * 100.0) - 0.5;
      col += g * uGrain * (1.0 - lum * 0.6);

      gl_FragColor = vec4(col, base.a);
    }
  `
};

export interface PostFxParams {
  readonly time: number;
  readonly grade: readonly [number, number, number];
  readonly vignette: number;
  readonly aberration: number;
  readonly desat: number;
}

export class PostFx {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass | null;
  private readonly grade: ShaderPass;

  public constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    private readonly enableBloom: boolean
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    if (enableBloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1280, 760), 0.32, 0.5, 0.94);
      this.composer.addPass(this.bloom);
    } else {
      this.bloom = null;
    }
    this.grade = new ShaderPass(ChalkGradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  public setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.grade.uniforms.uResolution.value.set(w * pixelRatio, h * pixelRatio);
    this.bloom?.setSize(w * pixelRatio, h * pixelRatio);
  }

  public render(p: PostFxParams): void {
    const u = this.grade.uniforms;
    u.uTime.value = p.time;
    u.uGrade.value.set(p.grade[0], p.grade[1], p.grade[2]);
    u.uVignette.value = p.vignette;
    u.uAberration.value = p.aberration;
    u.uDesat.value = p.desat;
    u.uGrain.value = 0.012;
    if (this.bloom) {
      this.bloom.enabled = !this.bloomOff;
      this.bloom.strength = 0.3 + p.aberration * 0.25;
    }
    this.composer.render();
  }

  public dispose(): void {
    this.composer.dispose();
  }

  /** 描画が重い端末向けにブルームだけ止める */
  public bloomOff = false;

  public get bloomEnabled(): boolean {
    return this.enableBloom;
  }
}
