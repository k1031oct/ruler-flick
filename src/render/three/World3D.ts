import * as THREE from 'three';
import type { Vec2 } from '../../data/StationeryCatalog';
import type { StageConfig } from '../../data/StageData';
import type { ObstacleRenderState, RulerRenderState } from '../../viewmodel/GameBattleUiState';
import { LIGHTING_PRESETS, timeOfDayForStage, type LightingPreset } from './LightingPresets';
import { PostFx } from './PostFx';
import { DeskSurface } from './DeskSurface';
import { RoomEnvironment } from './RoomEnvironment';
import { sceneryImage } from '../scenery/SceneryAssets';
import { CardboardStandee } from './CardboardStandee';

/**
 * 【シリーズ共通 3D】机の上の 2.5D ワールド描画（Three.js / WebGL）
 *
 * 座標系：ゲーム世界 (x 右, y 奥, z 上, 単位 cm) → Three.js (X = x, Y = z, Z = -y)
 *  ・斜め上 32° から見下ろすカメラ（盤面の回転・画面揺れに追従）
 *  ・机（木の天板＋スチール脚＋机の中）、定規（実際の厚みの押し出し形状＋しなり）、障害物
 *  ・窓からの日差しと影（時間帯でライティングが変わる）
 *  ・机の上の動的な 2D レイヤー（風・結露・ガイド・相手の腕）は「デカール」テクスチャとして天板に貼る
 *  ・対戦相手のイラストは机の奥に立てた板（カメラに正対）に貼る
 *  ・後処理：ブルーム／カラーグレード／周辺減光／粒子／衝撃時の色収差
 * HUD やボタンは従来どおり 2D キャンバスを上に重ねて描く。
 */

export type GfxQuality = 'high' | 'low';

export interface RulerTexture {
  readonly canvas: HTMLCanvasElement;
  /** テクスチャがカバーするローカル座標（cm）の範囲 */
  readonly minX: number;
  readonly minY: number;
  readonly w: number;
  readonly h: number;
}

export type RulerTexturePainter = (ruler: RulerRenderState, flipped: boolean, pxPerCm: number) => RulerTexture;

export interface CameraFrameParams {
  readonly vw: number;
  readonly vh: number;
  readonly boardRotRad: number;
  readonly shakeX: number;
  readonly shakeY: number;
  /** 机の中心を置きたい画面 y（論理 px） */
  readonly centerY: number;
  /** 机が収まってほしい幅・高さ（論理 px） */
  readonly fitW: number;
  readonly fitH: number;
}

export interface WorldFx {
  readonly impact: number;
  readonly slowMo: number;
  readonly dt: number;
  readonly floating: boolean;
}

/** 机の奥へすっ飛んだ定規が段ボールの相手に当たる演出の状態 */
interface RulerFlight {
  mode: 'pierce' | 'stick';
  t: number;
  dur: number;
  from: THREE.Vector3;
  ctrl: THREE.Vector3;
  to: THREE.Vector3;
  dir: THREE.Vector3;
  spin: number;
  hitDone: boolean;
  /** 【V3.2.1】放物線で飛ぶ：机を離れた時の速度（three 座標）と姿勢・角速度 */
  vel: THREE.Vector3;
  q0: THREE.Quaternion;
  angVel: THREE.Vector3;
  /** 貫通後に飛び去る時間 */
  after: number;
}

interface RulerEntry {
  key: string;
  flight?: RulerFlight;
  /** fallAnimProgress を見て一度だけ判定するためのフラグ */
  flightChecked?: boolean;
  baseOpacity: number;
  baseTransparent: boolean;
  sideOpacity: number;
  group: THREE.Group;
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  base: Float32Array;
  capMat: THREE.MeshStandardMaterial;
  sideMat: THREE.MeshStandardMaterial;
  tex: THREE.CanvasTexture;
  lastBend: number;
  length: number;
  seen: boolean;
}

/** 物理座標系（z-up, y=奥）→ three（y-up, z=手前）の基底変換：X軸まわり -90° */
const Q_PHYS_TO_THREE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const Q_THREE_TO_PHYS = Q_PHYS_TO_THREE.clone().invert();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpAxis = new THREE.Vector3();
const tmpPivot = new THREE.Vector3();

/** 物理の姿勢クォータニオンを three のワールド姿勢へ（M·q·M⁻¹） */
function physQuatToThree(q: { x: number; y: number; z: number; w: number }, out: THREE.Quaternion): THREE.Quaternion {
  tmpQ2.set(q.x, q.y, q.z, q.w);
  return out.copy(Q_PHYS_TO_THREE).multiply(tmpQ2).multiply(Q_THREE_TO_PHYS);
}

/** quat を持たない描画状態（リプレイ等）用：yaw/pitch/roll/裏返りから物理姿勢を組み立てる */
function eulerToPhysQuat(yaw: number, pitch: number, roll: number, flipped: boolean): { x: number; y: number; z: number; w: number } {
  const qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), yaw);
  const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pitch);
  const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), roll + (flipped ? Math.PI : 0));
  const q = qz.multiply(qy).multiply(qx);
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

interface ObstacleEntry {
  key: string;
  group: THREE.Group;
  seen: boolean;
}

const ELEVATION = THREE.MathUtils.degToRad(58);
const FOV = 26;
/** キャラ板のテクスチャ解像度と実寸 */
export const CHAR_TEX_W = 640;
export const CHAR_TEX_H = 320;
export const CHAR_CM_PER_PX = 0.15;
/** デカールの解像度（px / cm） */
export const DECAL_PPC = 10;

function parseRgba(s: string): { color: THREE.Color; alpha: number } {
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(',').map((v) => parseFloat(v));
    return {
      color: new THREE.Color(parts[0] / 255, parts[1] / 255, parts[2] / 255),
      alpha: parts.length > 3 ? parts[3] : 1
    };
  }
  return { color: new THREE.Color(s), alpha: 1 };
}

function subdivide(poly: ReadonlyArray<Vec2>, maxSeg: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(len / maxSeg));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

/** 背景画像は後処理のトーンマップで沈むぶんを先に持ち上げておく */
const BACKDROP_GAIN = 1.15;

export class World3D {
  public readonly canvas: HTMLCanvasElement;
  public readonly decalCanvas: HTMLCanvasElement;
  public readonly decalCtx: CanvasRenderingContext2D;
  public get characterCanvas(): HTMLCanvasElement {
    return this.standee.art;
  }
  public get characterCtx(): CanvasRenderingContext2D {
    return this.standee.artCtx;
  }

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 5, 2000);
  private readonly post: PostFx | null;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly fill: THREE.DirectionalLight;

  private readonly deskGroup = new THREE.Group();
  private deskSurface: DeskSurface | null = null;
  private edgeMat: THREE.MeshStandardMaterial | null = null;
  private readonly roomEnv: RoomEnvironment;
  private envTime: LightingPreset['time'] | null = null;
  private film: { cols: number; rows: number; values: Float32Array } | null = null;
  private deskTex: THREE.CanvasTexture | null = null;
  private readonly decalTex: THREE.CanvasTexture;
  private decalMesh: THREE.Mesh | null = null;
  private readonly standee: CardboardStandee;
  /** 段ボールへの当たり（画面座標）。Renderer が粉・破片の演出に使う */
  private readonly cardboardHits: Array<{ x: number; y: number; kind: 'pierce' | 'stick' }> = [];
  private backdropTex: THREE.CanvasTexture | null = null;

  private readonly rulers = new Map<string, RulerEntry>();
  private readonly obstacles = new Map<string, ObstacleEntry>();
  private stageKey = '';
  private deskW = 60;
  private deskH = 40;
  private preset: LightingPreset = LIGHTING_PRESETS.noon;

  private cssW = 1280;
  private cssH = 760;
  private vw = 1280;
  private vh = 760;
  private pixelRatio = 1;
  private clock = 0;
  private impactPulse = 0;
  private readonly tmpV = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private camDist = 160;
  private lastFitKey = '';

  public static isSupported(): boolean {
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }

  public constructor(canvas: HTMLCanvasElement, public readonly quality: GfxQuality) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

    this.scene.background = new THREE.Color(0x1b2a24);
    this.scene.backgroundIntensity = BACKDROP_GAIN;
    this.roomEnv = new RoomEnvironment(this.renderer);

    // 天井の蛍光灯（空と床の照り返し）
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 1.5);
    this.scene.add(this.hemi);
    // 窓からの日差し（影を落とす）
    this.sun = new THREE.DirectionalLight(0xffffff, 1.4);
    this.sun.castShadow = true;
    const sm = quality === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    // 反対側からの弱い補助光（影が真っ黒にならないように）
    this.fill = new THREE.DirectionalLight(0xbfd8ff, 0.35);
    this.fill.position.set(60, 80, 120);
    this.scene.add(this.fill);

    this.scene.add(this.deskGroup);

    // 机上デカール
    this.decalCanvas = document.createElement('canvas');
    this.decalCanvas.width = 64;
    this.decalCanvas.height = 64;
    this.decalCtx = this.decalCanvas.getContext('2d')!;
    this.decalTex = new THREE.CanvasTexture(this.decalCanvas);
    this.decalTex.colorSpace = THREE.SRGBColorSpace;

    // 対戦相手：段ボールの立て看板
    this.standee = new CardboardStandee(CHAR_TEX_W, CHAR_TEX_H, CHAR_CM_PER_PX, -ELEVATION * 0.72);
    this.scene.add(this.standee.group);

    this.post = quality === 'high' ? new PostFx(this.renderer, this.scene, this.camera, true) : new PostFx(this.renderer, this.scene, this.camera, false);
  }

  public resize(cssW: number, cssH: number, dpr: number, vw: number, vh: number): void {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.vw = vw;
    this.vh = vh;
    this.lastDpr = dpr;
    this.pixelRatio = Math.min(this.quality === 'high' && !this.degraded ? 2 : 1, Math.max(1, dpr));
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.cssW, this.cssH, false);
    this.post?.setSize(this.cssW, this.cssH, this.pixelRatio);
    this.camera.aspect = this.cssW / this.cssH;
    this.camera.updateProjectionMatrix();
    this.lastFitKey = '';
  }

  public setBackdrop(canvas: HTMLCanvasElement): void {
    if (this.backdropTex && this.backdropTex.image === canvas) return;
    this.backdropTex?.dispose();
    this.backdropTex = new THREE.CanvasTexture(canvas);
    this.backdropTex.colorSpace = THREE.SRGBColorSpace;
    if (!this.spaceMode) this.scene.background = this.backdropTex;
  }

  private spaceTex: THREE.Texture | null = null;
  private spaceMode = false;

  /** 無重力タイム：背景を宇宙（水色チョークの方眼と星）に切り替える */
  public setSpaceMode(on: boolean): void {
    if (on === this.spaceMode) return;
    this.spaceMode = on;
    if (on) {
      const photo = sceneryImage('space');
      if (!this.spaceTex && photo) {
        this.spaceTex = new THREE.Texture(photo);
        this.spaceTex.colorSpace = THREE.SRGBColorSpace;
        this.spaceTex.needsUpdate = true;
      }
      if (!this.spaceTex) {
        const c = document.createElement('canvas');
        c.width = 1024;
        c.height = 640;
        const x = c.getContext('2d')!;
        const g = x.createRadialGradient(512, 320, 40, 512, 320, 640);
        g.addColorStop(0, '#16304a');
        g.addColorStop(1, '#060d16');
        x.fillStyle = g;
        x.fillRect(0, 0, 1024, 640);
        x.strokeStyle = 'rgba(76, 201, 240, 0.16)';
        x.lineWidth = 1;
        for (let i = 0; i <= 1024; i += 48) {
          x.beginPath();
          x.moveTo(i, 0);
          x.quadraticCurveTo(512 + (i - 512) * 0.8, 320, i, 640);
          x.stroke();
        }
        for (let j = 0; j <= 640; j += 48) {
          x.beginPath();
          x.moveTo(0, j);
          x.quadraticCurveTo(512, 320 + (j - 320) * 0.8, 1024, j);
          x.stroke();
        }
        for (let i = 0; i < 160; i++) {
          x.fillStyle = `rgba(244, 241, 234, ${0.2 + ((i * 37) % 70) / 100})`;
          const sz = (i % 5) * 0.4 + 0.8;
          x.fillRect((i * 263.7) % 1024, (i * 151.3) % 640, sz, sz);
        }
        this.spaceTex = new THREE.CanvasTexture(c);
        this.spaceTex.colorSpace = THREE.SRGBColorSpace;
      }
      this.scene.background = this.spaceTex;
    } else {
      this.scene.background = this.backdropTex ?? new THREE.Color(0x1b2a24);
    }
  }

  // -------------------------------------------------------------------------
  // 机
  // -------------------------------------------------------------------------

  public setStage(stage: StageConfig, stageIndex: number, deskSurface: HTMLCanvasElement, surfaceKey: string): void {
    const key = `${stage.deskWidth}x${stage.deskHeight}|${stage.theme}|${stageIndex}`;
    if (key !== this.stageKey) {
      this.stageKey = key;
      this.deskW = stage.deskWidth;
      this.deskH = stage.deskHeight;
      this.buildDesk(stage);
      this.applyLighting(LIGHTING_PRESETS[timeOfDayForStage(stageIndex, stage.theme)]);
      this.lastFitKey = '';
    }
    if (!this.deskTex || this.deskTex.image !== deskSurface || this.deskTex.userData.key !== surfaceKey) {
      this.deskTex?.dispose();
      this.deskTex = new THREE.CanvasTexture(deskSurface);
      this.deskTex.colorSpace = THREE.SRGBColorSpace;
      this.deskTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.deskTex.userData.key = surfaceKey;
      this.deskSurface?.setMap(this.deskTex);
    }
  }

  /** 結露の分布（空間パケット場）。天板のシェーダーが水滴として描く */
  public setCondensation(grid: { cols: number; rows: number; condensation: Float32Array }): void {
    if (!this.film || this.film.values !== grid.condensation) this.film = { cols: grid.cols, rows: grid.rows, values: grid.condensation };
  }

  public get drawsCondensation(): boolean {
    return this.film !== null && sceneryImage('droplets') !== null;
  }

  private buildDesk(stage: StageConfig): void {
    const theme = stage.theme;
    for (const c of [...this.deskGroup.children]) {
      this.deskGroup.remove(c);
      (c as THREE.Mesh).geometry?.dispose();
    }
    const W = this.deskW;
    const H = this.deskH;
    const metal = theme === 'steel' || theme === 'lab';
    const topThick = 2.4;

    this.deskSurface?.dispose();
    this.deskSurface = new DeskSurface(stage, this.quality === 'high' && !this.degraded, this.renderer.capabilities.getMaxAnisotropy());
    if (this.deskTex) this.deskSurface.setMap(this.deskTex);
    const deskTopMat = this.deskSurface.material;
    const edgeMat = new THREE.MeshStandardMaterial({ color: metal ? 0x8d97a6 : 0xb98450, roughness: metal ? 0.35 : 0.5, metalness: metal ? 0.7 : 0 });
    this.edgeMat = metal ? null : edgeMat;
    // BoxGeometry の面順：+x, -x, +y(上), -y, +z(手前), -z
    const top = new THREE.Mesh(new THREE.BoxGeometry(W, topThick, H), [edgeMat, edgeMat, deskTopMat, edgeMat, edgeMat, edgeMat]);
    top.position.y = -topThick / 2;
    top.receiveShadow = true;
    top.castShadow = true;
    this.deskGroup.add(top);

    // 机の中（物入れ）：手前が開いた暗い箱
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.7, metalness: 0.3 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 9, H * 0.7), boxMat);
    box.position.set(0, -topThick - 4.5, -H * 0.1);
    box.castShadow = true;
    box.receiveShadow = true;
    this.deskGroup.add(box);
    const cavity = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 0.82, 7),
      new THREE.MeshBasicMaterial({ color: 0x111417 })
    );
    cavity.position.set(0, -topThick - 4.5, -H * 0.1 + H * 0.35 + 0.05);
    this.deskGroup.add(cavity);

    // スチールの脚
    const legMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.3, metalness: 0.75 });
    const legH = 64;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, legH, 12), legMat);
        leg.position.set(sx * (W / 2 - 3), -topThick - legH / 2, sz * (H / 2 - 3));
        leg.castShadow = true;
        this.deskGroup.add(leg);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, H - 6, 8), legMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(sx * (W / 2 - 3), -topThick - legH * 0.75, 0);
      this.deskGroup.add(bar);
    }

    // 机上デカール板
    this.resizeDecal();
    this.decalMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshBasicMaterial({ map: this.decalTex, transparent: true, depthWrite: false, toneMapped: false })
    );
    this.decalMesh.rotation.x = -Math.PI / 2;
    this.decalMesh.position.y = 0.03;
    // 半透明の定規・ボトルより必ず先に描く（後に描くと粉や傷が定規の上に乗り、定規が透けて見える）
    this.decalMesh.renderOrder = 1;
    this.deskGroup.add(this.decalMesh);

    // 床の影受け
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ opacity: 0.32 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -topThick - legH;
    ground.receiveShadow = true;
    this.deskGroup.add(ground);

    this.placeCharacter();
    this.standee.clearDamage();
  }

  private placeCharacter(): void {
    // 段ボールの立て看板：机の奥の縁から少し離して床側に足元を置き、やや後ろへ傾ける。
    // 足元は机の天板の陰に隠れる高さ（視線が机の縁をかすめる線より下）にする。
    this.standee.placeAt(0, -10, -this.deskH / 2 - 4.5);
    this.standee.update(1 / 60);
  }

  /** 机の奥の縁をかすめる視線が段ボール板と交わる行（テクスチャ px）。これより下は机に隠れる */
  public characterEdgeRow(): number {
    this.camera.updateMatrixWorld();
    const edge = new THREE.Vector3(0, 0.05, -this.deskH / 2);
    const origin = new THREE.Vector3().setFromMatrixPosition(this.camera.matrixWorld);
    const ray = new THREE.Ray(origin, edge.sub(origin).normalize());
    const hit = this.standee.rayToPx(ray);
    return hit ? Math.max(120, Math.min(CHAR_TEX_H - 2, hit.y)) : CHAR_TEX_H - 40;
  }

  /** 段ボールに当たった演出（画面座標）を取り出す */
  public consumeCardboardHits(): Array<{ x: number; y: number; kind: 'pierce' | 'stick' }> {
    return this.cardboardHits.splice(0, this.cardboardHits.length);
  }

  private resizeDecal(): void {
    const w = Math.max(64, Math.round(this.deskW * DECAL_PPC));
    const h = Math.max(64, Math.round(this.deskH * DECAL_PPC));
    if (this.decalCanvas.width !== w || this.decalCanvas.height !== h) {
      this.decalCanvas.width = w;
      this.decalCanvas.height = h;
      this.decalTex.dispose();
    }
  }

  private applyLighting(p: LightingPreset): void {
    this.preset = p;
    this.hemi.color.setHex(p.skyColor);
    this.hemi.groundColor.setHex(p.groundColor);
    this.hemi.intensity = p.hemiIntensity * (this.scene.environment ? 0.55 : 1);
    this.sun.color.setHex(p.sunColor);
    this.sun.intensity = p.sunIntensity;
    const r = 160;
    // 太陽の方位はゲーム座標（x 右, y 奥）基準 → Three.js へ
    const gx = Math.cos(p.sunAzimuth) * Math.cos(p.sunElevation) * r;
    const gy = Math.sin(p.sunAzimuth) * Math.cos(p.sunElevation) * r;
    const gz = Math.sin(p.sunElevation) * r;
    this.sun.position.set(gx, gz, -gy);
    this.sun.target.position.set(0, 0, 0);
    const ext = Math.max(this.deskW, this.deskH) * 0.9 + 20;
    const cam = this.sun.shadow.camera;
    cam.left = -ext;
    cam.right = ext;
    cam.top = ext;
    cam.bottom = -ext;
    cam.near = 10;
    cam.far = 500;
    cam.updateProjectionMatrix();
  }

  public get timeOfDay(): LightingPreset['time'] {
    return this.preset.time;
  }

  // -------------------------------------------------------------------------
  // カメラ
  // -------------------------------------------------------------------------

  private placeCamera(rot: number, dist: number): void {
    // プレイヤー（手前 = -y 側 = Three +Z）から見下ろす。盤面回転はカメラを机の周りに回して表現
    const horiz = Math.cos(ELEVATION) * dist;
    const x = Math.sin(-rot) * horiz;
    const z = Math.cos(-rot) * horiz;
    this.camera.position.set(x, Math.sin(ELEVATION) * dist, z);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
  }

  private projectedDeskBox(): { minX: number; maxX: number; minY: number; maxY: number } {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const hw = this.deskW / 2;
    const hh = this.deskH / 2;
    for (const [x, y] of [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh]
    ]) {
      const p = this.project(x, y, 0);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    return { minX, maxX, minY, maxY };
  }

  /** 机が指定の枠に収まるようにカメラ距離と画面内の位置を合わせる */
  public frame(p: CameraFrameParams): void {
    const fitKey = `${p.vw}|${p.vh}|${p.boardRotRad.toFixed(3)}|${p.fitW}|${p.fitH}|${p.centerY}|${this.stageKey}`;
    if (fitKey !== this.lastFitKey) {
      this.lastFitKey = fitKey;
      this.camera.clearViewOffset();
      let d = this.camDist;
      for (let i = 0; i < 6; i++) {
        this.placeCamera(p.boardRotRad, d);
        this.camera.updateProjectionMatrix();
        const b = this.projectedDeskBox();
        const s = Math.max((b.maxX - b.minX) / p.fitW, (b.maxY - b.minY) / p.fitH);
        d *= s;
      }
      this.camDist = d;
      this.placeCamera(p.boardRotRad, d);
    }
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    const b = this.projectedDeskBox();
    const dx = p.vw * 0.5 - (b.minX + b.maxX) * 0.5 + p.shakeX;
    const dy = p.centerY - (b.minY + b.maxY) * 0.5 + p.shakeY;
    this.camera.setViewOffset(p.vw, p.vh, -dx, -dy, p.vw, p.vh);
    this.camera.updateProjectionMatrix();
  }

  /** ゲーム座標 (cm) → 論理ビューポート px */
  public project(x: number, y: number, z = 0): Vec2 {
    this.tmpV.set(x, z, -y).project(this.camera);
    return { x: (this.tmpV.x + 1) * 0.5 * this.vw, y: (1 - this.tmpV.y) * 0.5 * this.vh };
  }

  /** 論理ビューポート px → 机の天板面 (z = 0) 上のゲーム座標 */
  public unproject(lx: number, ly: number): Vec2 {
    const ndc = new THREE.Vector2((lx / this.vw) * 2 - 1, -(ly / this.vh) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.deskPlane, hit)) {
      return { x: 0, y: 0 };
    }
    return { x: hit.x, y: -hit.z };
  }

  /** 机の中心付近での 1cm あたりの画面 px（2D エフェクトの大きさ合わせ用） */
  public pxPerCmAtCenter(): number {
    const a = this.project(-5, 0, 0);
    const b = this.project(5, 0, 0);
    return Math.hypot(b.x - a.x, b.y - a.y) / 10;
  }

  /** 相手キャラ板の px 座標 → 画面座標 */
  public characterToScreen(px: number, py: number): Vec2 {
    this.standee.pxToWorld(px, py, this.tmpV).project(this.camera);
    return { x: (this.tmpV.x + 1) * 0.5 * this.vw, y: (1 - this.tmpV.y) * 0.5 * this.vh };
  }

  private worldToScreen3(v: THREE.Vector3): Vec2 {
    this.tmpV.copy(v).project(this.camera);
    return { x: (this.tmpV.x + 1) * 0.5 * this.vw, y: (1 - this.tmpV.y) * 0.5 * this.vh };
  }

  public setCharacterVisible(v: boolean): void {
    this.standee.setVisible(v);
  }

  public markDecalDirty(): void {
    this.decalTex.needsUpdate = true;
  }

  public markCharacterDirty(): void {
    this.standee.commit();
  }

  public pulseImpact(k: number): void {
    this.impactPulse = Math.max(this.impactPulse, Math.min(1, k));
  }

  // -------------------------------------------------------------------------
  // 定規・障害物
  // -------------------------------------------------------------------------

  public syncRulers(rulers: ReadonlyArray<RulerRenderState>, painter: RulerTexturePainter, fx: WorldFx): void {
    for (const e of this.rulers.values()) e.seen = false;
    for (const r of rulers) {
      const flipped = r.rotation3D.isFlipped;
      const key = `${r.spec.id}|${r.spec.palette.fillRgba}|${r.spec.palette.pattern}|${flipped}|${r.isControlled}`;
      let e = this.rulers.get(r.id);
      if (!e || e.key !== key) {
        const old = e;
        e = this.buildRuler(r, painter, key);
        if (old) {
          // 飛行中・刺さり中に見た目のキーが変わった（裏返り等）場合も状態と位置を引き継ぐ
          e.flight = old.flight;
          e.flightChecked = old.flightChecked;
          if (old.flight) {
            const parent = old.group.parent ?? this.scene;
            parent.add(e.group);
            e.group.position.copy(old.group.position);
            e.group.quaternion.copy(old.group.quaternion);
            e.group.visible = old.group.visible;
          }
          this.disposeRuler(old);
        }
        this.rulers.set(r.id, e);
      }
      e.seen = true;
      this.updateRuler(e, r, fx);
    }
    for (const [id, e] of this.rulers) {
      if (!e.seen) {
        this.disposeRuler(e);
        this.rulers.delete(id);
      }
    }
  }

  private buildRuler(r: RulerRenderState, painter: RulerTexturePainter, key: string): RulerEntry {
    const spec = r.spec;
    const ppc = 24;
    const tex = painter(r, r.rotation3D.isFlipped, ppc);
    const map = new THREE.CanvasTexture(tex.canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    map.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.repeat.set(1 / tex.w, 1 / tex.h);
    map.offset.set(-tex.minX / tex.w, -tex.minY / tex.h);

    const fill = parseRgba(r.rotation3D.isFlipped ? spec.palette.fillFlippedRgba : spec.palette.fillRgba);
    const isGold = spec.palette.pattern === 'gold';
    const isComb = spec.shapeKind === 'comb';
    const opaque = fill.alpha > 0.92 || spec.isKingEraser || isComb;
    const capMat = new THREE.MeshStandardMaterial({
      map,
      transparent: !opaque,
      alphaTest: isComb ? 0.35 : 0.01,
      roughness: spec.isKingEraser ? 0.85 : isGold ? 0.28 : 0.22,
      metalness: isGold || spec.id.includes('alumi') ? 0.65 : 0.0,
      depthWrite: opaque
    });
    const side = new THREE.Color(spec.palette.strokeColor);
    const sideMat = new THREE.MeshStandardMaterial({
      color: spec.isKingEraser ? new THREE.Color(0xe6e6dc) : side.multiplyScalar(0.85),
      transparent: !opaque,
      opacity: opaque ? 1 : Math.min(1, fill.alpha + 0.15),
      roughness: 0.4,
      metalness: isGold ? 0.5 : 0
    });

    const poly = subdivide(spec.localPolygon, 0.8);
    const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x, p.y)));
    const depth = Math.max(0.12, spec.thickness);
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -depth / 2, 0);
    geo.computeVertexNormals();
    const base = Float32Array.from((geo.getAttribute('position') as THREE.BufferAttribute).array as Float32Array);
    const mesh = new THREE.Mesh(geo, [capMat, sideMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    const group = new THREE.Group();
    group.add(mesh);
    group.rotation.order = 'YXZ';
    this.scene.add(group);
    let minX = Infinity;
    let maxX = -Infinity;
    for (const p of spec.localPolygon) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
    }
    return {
      key,
      group,
      mesh,
      geo,
      base,
      capMat,
      sideMat,
      tex: map,
      lastBend: 0,
      length: maxX - minX,
      seen: true,
      baseOpacity: capMat.opacity,
      baseTransparent: capMat.transparent,
      sideOpacity: sideMat.opacity
    };
  }

  private updateRuler(e: RulerEntry, r: RulerRenderState, fx: WorldFx): void {
    // 新しいラウンドで定規が机に戻ったら、刺さり・貫通の状態と段ボールの穴を元に戻す
    if (r.fallAnimProgress <= 0 && (e.flight || e.flightChecked)) {
      if (e.flight) {
        this.scene.attach(e.group);
        this.standee.clearDamage();
      }
      e.flight = undefined;
      e.flightChecked = false;
      e.capMat.opacity = e.baseOpacity;
      e.capMat.transparent = e.baseTransparent;
      e.sideMat.opacity = e.sideOpacity;
      e.sideMat.transparent = e.baseTransparent;
    }
    if (!e.flightChecked && r.fallAnimProgress > 0) {
      e.flightChecked = true;
      this.maybeLaunchAtStandee(e, r);
    }
    if (e.flight) {
      this.updateFlight(e, r, fx.dt);
      return;
    }
    const bob =
      fx.floating && r.fallAnimProgress <= 0
        ? Math.sin(this.clock * 1.7 + (r.id.length * 7.3) % 6.28) * 0.6 + 0.4
        : 0;
    e.group.position.set(r.position3D.x, r.position3D.z + bob, -r.position3D.y);
    // 【V3.2】物理の姿勢をそのまま描く（以前は pitch/roll の軸が入れ替わって 0.6 倍に潰れていた）
    const rq = r.rotation3D.quat ?? eulerToPhysQuat(r.rotation3D.yaw, r.rotation3D.pitch, r.rotation3D.roll, r.rotation3D.isFlipped);
    physQuatToThree(rq, e.group.quaternion);
    // 【V3.2】机の縁でのシーソー：縁の線を支点に、外側が沈む向きへ回す
    const tt = r.teeter;
    if (tt && tt.angle > 0.0005 && r.fallAnimProgress <= 0) {
      // 物理の回転軸 a = (−ny, nx, 0) → three では (−ny, 0, −nx)
      tmpAxis.set(-tt.ny, 0, -tt.nx).normalize();
      tmpQ.setFromAxisAngle(tmpAxis, tt.angle);
      tmpPivot.set(tt.edgeX, 0, -tt.edgeY);
      e.group.position.sub(tmpPivot).applyQuaternion(tmpQ).add(tmpPivot);
      e.group.quaternion.premultiply(tmpQ);
    }
    e.group.visible = r.fallAnimProgress < 0.995;
    if (r.fallAnimProgress > 0) {
      // 縁から傾いて落ちていく姿を見せてから消す
      const a = Math.max(0, Math.min(1, (1 - r.fallAnimProgress) / 0.45));
      e.capMat.transparent = true;
      e.sideMat.transparent = true;
      e.capMat.opacity = a;
      e.sideMat.opacity = a;
    }

    // しなり：押し出し形状の頂点を弓なりに変形
    const bend = r.bendState.bendRatio;
    if (Math.abs(bend - e.lastBend) > 0.004) {
      e.lastBend = bend;
      const pos = e.geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const amp = bend * r.spec.maxBendVisual * 2.6;
      const dx = -r.bendState.bendDirLocal.x * amp;
      const dy = -r.bendState.bendDirLocal.y * amp;
      const half = Math.max(0.1, e.length / 2);
      for (let i = 0; i < arr.length; i += 3) {
        const x = e.base[i];
        const t = x / half;
        const prof = Math.max(0, 1 - t * t);
        arr[i] = e.base[i] + dx * prof;
        arr[i + 2] = e.base[i + 2] - dy * prof;
        arr[i + 1] = e.base[i + 1];
      }
      pos.needsUpdate = true;
      e.geo.computeBoundingSphere();
    }
  }

  // -------------------------------------------------------------------------
  // 段ボールの相手へすっ飛ぶ定規（演出のみ。物理・勝敗には影響しない）
  // -------------------------------------------------------------------------

  private maybeLaunchAtStandee(e: RulerEntry, r: RulerRenderState): void {
    if (!this.standee.visible || !r.velocity3D) return;
    // 机の奥側の縁から落ちた定規だけ
    if (r.position3D.y < this.deskH / 2 - 1.5 || Math.abs(r.position3D.x) > this.deskW / 2 + 2) return;
    const v = r.velocity3D;
    if (v.y < 3) return;
    // 【V3.2.1】机を離れた時の速度のまま放物線で飛ばし、実際に板と交わる点に絵があるときだけ当てる。
    // （以前は必ず相手の胴〜顔へ曲がって飛んでいき、どんな落ち方でも当たっていた）
    const G = 98;
    const vel = new THREE.Vector3(v.x, v.z, -v.y);
    const from = e.group.position.clone();
    // 定規の先端（奥側）から当たる：中心から奥方向へのはみ出し量
    const yaw = r.rotation3D.yaw;
    const lead = Math.abs(Math.sin(yaw)) * r.spec.length * 0.5 + Math.abs(Math.cos(yaw)) * r.spec.width * 0.5;
    const nrm = this.standee.normal(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(nrm, this.standee.pxToWorld(CHAR_TEX_W / 2, 0, new THREE.Vector3()));
    const p = from.clone();
    const prev = new THREE.Vector3();
    const tip = new THREE.Vector3();
    const fwd = new THREE.Vector3(0, 0, -1);
    let tHit = -1;
    let hitPx: { x: number; y: number } | null = null;
    const STEP = 1 / 240;
    for (let t = STEP; t <= 0.7; t += STEP) {
      prev.copy(p);
      p.set(from.x + vel.x * t, from.y + vel.y * t - 0.5 * G * t * t, from.z + vel.z * t);
      tip.copy(p).addScaledVector(fwd, lead);
      if (plane.distanceToPoint(tip) * plane.distanceToPoint(prev.clone().addScaledVector(fwd, lead)) <= 0) {
        const dir = tip.clone().sub(prev.clone().addScaledVector(fwd, lead)).normalize();
        hitPx = this.standee.rayToPx(new THREE.Ray(prev.clone().addScaledVector(fwd, lead), dir));
        tHit = t;
        break;
      }
      if (p.y < -60) break;
    }
    if (tHit < 0 || !hitPx || !this.standee.isSolid(hitPx.x, hitPx.y)) return;
    const impactVel = new THREE.Vector3(vel.x, vel.y - G * tHit, vel.z);
    const impactSpeed = impactVel.length();
    if (impactSpeed < 12) return;
    const mode: RulerFlight['mode'] = impactSpeed >= 40 ? 'pierce' : 'stick';
    const to = this.standee.pxToWorld(hitPx.x, hitPx.y, new THREE.Vector3());
    const av = r.angularVelocity3D ?? { x: 0, y: 0, z: 0 };
    e.flight = {
      mode,
      t: 0,
      dur: tHit,
      from,
      ctrl: from.clone(),
      to,
      dir: impactVel.clone().normalize(),
      spin: 0,
      hitDone: false,
      after: 0,
      vel,
      q0: e.group.quaternion.clone(),
      angVel: new THREE.Vector3(av.x, av.z, -av.y)
    };
    (e.flight as RulerFlight & { px: number; py: number }).px = hitPx.x;
    (e.flight as RulerFlight & { px: number; py: number }).py = hitPx.y;
    e.group.visible = true;
    e.capMat.opacity = e.baseOpacity;
    e.sideMat.opacity = e.sideOpacity;
  }

  /** 角速度ベクトルで姿勢を回す */
  private static spinQuat(q0: THREE.Quaternion, w: THREE.Vector3, t: number, out: THREE.Quaternion): THREE.Quaternion {
    const mag = w.length();
    if (mag < 1e-4) return out.copy(q0);
    const dq = new THREE.Quaternion().setFromAxisAngle(w.clone().divideScalar(mag), mag * t);
    return out.copy(dq).multiply(q0);
  }

  private updateFlight(e: RulerEntry, r: RulerRenderState, dt: number): void {
    const f = e.flight as RulerFlight & { px: number; py: number };
    if (!f.hitDone) {
      f.t = Math.min(f.dur, f.t + dt);
      const t = f.t;
      // 机を離れた時の速度・角速度のまま放物線を描く（狙いの補正はしない）
      e.group.position.set(f.from.x + f.vel.x * t, f.from.y + f.vel.y * t - 0.5 * 98 * t * t, f.from.z + f.vel.z * t);
      World3D.spinQuat(f.q0, f.angVel, t, e.group.quaternion);
      e.group.visible = true;
      if (t >= f.dur) {
        f.hitDone = true;
        const tan = new THREE.Vector3(f.vel.x, f.vel.y - 98 * f.dur, f.vel.z).normalize();
        f.dir = tan;
        // 穴の大きさは定規の幅から（大きな三角定規でも顔が全部消えないよう上限あり）
        const w = Math.min(2.6, Math.max(0.8, r.spec.width ?? 3));
        const holeR = (w / CHAR_CM_PER_PX) * (f.mode === 'pierce' ? 0.95 : 0.42);
        const ang = Math.atan2(-tan.y, tan.x) * 0.3;
        this.standee.addHole({ x: f.px, y: f.py, r: holeR, kind: f.mode, angle: ang, seed: Math.floor(f.px * 13 + f.py) });
        this.standee.knock(f.mode === 'pierce' ? 1 : 0.7, Math.sign(f.vel.x) || 1);
        this.standee.commit();
        this.pulseImpact(f.mode === 'pierce' ? 0.9 : 0.6);
        const s = this.worldToScreen3(f.to);
        this.cardboardHits.push({ x: s.x, y: s.y, kind: f.mode });
        if (f.mode === 'stick') {
          // 当たった向きのまま少し食い込ませて板にくっつける（板と一緒に揺れる）
          e.group.position.addScaledVector(tan, e.length * 0.08);
          this.standee.group.attach(e.group);
        }
      }
      return;
    }
    if (f.mode === 'pierce') {
      // 板を抜けて向こう側へ飛び去り、消える
      f.after += dt;
      e.group.position.addScaledVector(f.dir, dt * f.vel.length() * 0.6);
      e.group.position.y -= f.after * f.after * 30 * dt;
      f.t += dt;
      World3D.spinQuat(f.q0, f.angVel, f.t, e.group.quaternion);
      const alpha = Math.max(0, 1 - f.after / 0.45);
      e.capMat.transparent = true;
      e.sideMat.transparent = true;
      e.capMat.opacity = e.baseOpacity * alpha;
      e.sideMat.opacity = e.sideOpacity * alpha;
      e.group.visible = alpha > 0.01;
    }
  }

  private disposeRuler(e: RulerEntry): void {
    e.group.removeFromParent();
    e.geo.dispose();
    e.capMat.dispose();
    e.sideMat.dispose();
    e.tex.dispose();
  }

  public syncObstacles(obstacles: ReadonlyArray<ObstacleRenderState>): void {
    for (const e of this.obstacles.values()) e.seen = false;
    for (const o of obstacles) {
      if (o.kind === 'boost_sheet') continue;
      const key = `${o.kind}`;
      let e = this.obstacles.get(o.id);
      if (!e || e.key !== key) {
        if (e) this.scene.remove(e.group);
        e = { key, group: this.buildObstacle(o), seen: true };
        e.group.traverse((c) => {
          c.renderOrder = 2;
        });
        this.obstacles.set(o.id, e);
        this.scene.add(e.group);
      }
      e.seen = true;
      e.group.position.set(o.position3D.x, o.position3D.z, -o.position3D.y);
      // 【V3.2】転がる鉛筆・倒れたボトルの姿勢も反映（yaw だけだと鉛筆が回らず、ボトルが立ったまま滑っていた）
      if (o.quat) physQuatToThree(o.quat, e.group.quaternion);
      else e.group.rotation.set(0, o.yaw, 0);
    }
    for (const [id, e] of this.obstacles) {
      if (!e.seen) {
        this.scene.remove(e.group);
        this.obstacles.delete(id);
      }
    }
  }

  private buildObstacle(o: ObstacleRenderState): THREE.Group {
    const g = new THREE.Group();
    const s = o.spec;
    const add = (m: THREE.Mesh): void => {
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    };
    if (o.kind === 'water_bottle' || o.kind === 'water_dropper') {
      const r = s.radius ?? 2;
      const h = s.heightZ;
      if (o.kind === 'water_bottle') this.buildThermos(add, r, h);
      else this.buildDropper(add, r, h);
    } else if (o.kind === 'rolling_pencil') {
      const len = s.sizeX ?? 11;
      const r = s.radius ?? 0.55;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len * 0.86, 6), new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45 }));
      body.rotation.z = Math.PI / 2;
      add(body);
      const wood = new THREE.Mesh(new THREE.ConeGeometry(r, len * 0.1, 6), new THREE.MeshStandardMaterial({ color: 0xf2c98f, roughness: 0.8 }));
      wood.rotation.z = -Math.PI / 2;
      wood.position.x = len * 0.48;
      add(wood);
      const lead = new THREE.Mesh(new THREE.ConeGeometry(r * 0.3, len * 0.035, 6), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.3, metalness: 0.4 }));
      lead.rotation.z = -Math.PI / 2;
      lead.position.x = len * 0.545;
      add(lead);
      const eraser = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len * 0.06, 12), new THREE.MeshStandardMaterial({ color: 0xf08aa0, roughness: 0.9 }));
      eraser.rotation.z = Math.PI / 2;
      eraser.position.x = -len * 0.46;
      add(eraser);
    } else if (o.kind === 'triangle_clip') {
      // 斜面（ランプ）：三角柱
      const w = s.sizeX ?? 4.8;
      const d = s.sizeY ?? 3.2;
      const h = s.heightZ;
      const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, h)]);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      geo.translate(0, -h / 2, -d / 2);
      add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.7 })));
    } else {
      // MONO 消しゴム：白いゴム＋青白黒の紙スリーブ
      const w = s.sizeX ?? 5.4;
      const d = s.sizeY ?? 2.5;
      const h = s.heightZ;
      const rubber = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
      add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rubber));
      const sleeveTex = this.makeSleeveTexture();
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, h * 1.04, d * 1.04), new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.7 }));
      sleeve.position.x = w * 0.06;
      add(sleeve);
    }
    return g;
  }

  /** 水筒：塗装したステンレスの胴、磨いた口金、ひねるフタ */
  private buildThermos(add: (m: THREE.Mesh) => void, r: number, h: number): void {
    const y = -h / 2;
    const lathe = (pts: ReadonlyArray<readonly [number, number]>, mat: THREE.Material): void =>
      add(new THREE.Mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 48), mat));
    const paint = new THREE.MeshPhysicalMaterial({ color: 0x1f5f8f, roughness: 0.42, metalness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.18 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced3, roughness: 0.22, metalness: 0.95 });
    const plastic = new THREE.MeshStandardMaterial({ color: 0xd8dde0, roughness: 0.42 });
    lathe([[0, y], [r * 0.94, y], [r * 0.985, y + 0.12], [r * 0.985, y + 0.6]], steel);
    lathe([[r * 0.985, y + 0.6], [r, y + 0.7], [r, y + h * 0.74], [r * 0.97, y + h * 0.82], [r * 0.86, y + h * 0.89], [r * 0.76, y + h * 0.92]], paint);
    lathe([[r * 0.76, y + h * 0.92], [r * 0.77, y + h * 0.93], [r * 0.77, y + h * 0.98], [r * 0.72, y + h]], steel);
    const top = h / 2 + 1.1;
    lathe([[r * 0.7, h / 2 - 0.1], [r * 0.7, top - 0.25], [r * 0.66, top - 0.06], [r * 0.58, top], [r * 0.5, top - 0.05], [r * 0.47, top - 0.16], [0, top - 0.18]], plastic);
    // フタの滑り止めの溝
    const rib = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.8, 6), plastic, 40);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      rib.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * r * 0.7, h / 2 + 0.36, Math.sin(a) * r * 0.7));
    }
    add(rib);
  }

  /** スポイト：液の入ったガラス瓶とゴムのつまみ */
  private buildDropper(add: (m: THREE.Mesh) => void, r: number, h: number): void {
    const y = -h / 2;
    const lathe = (pts: ReadonlyArray<readonly [number, number]>, mat: THREE.Material): void =>
      add(new THREE.Mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 40), mat));
    lathe([[0, y + 0.12], [r * 0.9, y + 0.12], [r * 0.9, y + h * 0.5], [0, y + h * 0.5]], new THREE.MeshStandardMaterial({ color: 0x1f9bd0, roughness: 0.08, transparent: true, opacity: 0.85 }));
    lathe(
      [[0, y], [r * 0.95, y], [r, y + 0.1], [r, y + h * 0.7], [r * 0.9, y + h * 0.84], [r * 0.5, y + h * 0.93], [r * 0.5, y + h]],
      new THREE.MeshPhysicalMaterial({ color: 0xbfe6f5, roughness: 0.05, transparent: true, opacity: 0.34, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, depthWrite: false })
    );
    lathe(
      [[r * 0.55, h / 2 - 0.15], [r * 0.55, h / 2 + 0.3], [r * 0.34, h / 2 + 0.42], [r * 0.4, h / 2 + 0.9], [r * 0.3, h / 2 + 1.25], [0, h / 2 + 1.35]],
      new THREE.MeshStandardMaterial({ color: 0x7a2f22, roughness: 0.6 })
    );
  }

  private sleeveTexCache: THREE.CanvasTexture | null = null;
  private makeSleeveTexture(): THREE.CanvasTexture {
    if (this.sleeveTexCache) return this.sleeveTexCache;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#1d68c4';
    x.fillRect(0, 0, 64, 22);
    x.fillStyle = '#f8fafc';
    x.fillRect(0, 22, 64, 20);
    x.fillStyle = '#18181b';
    x.fillRect(0, 42, 64, 22);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.sleeveTexCache = t;
    return t;
  }

  // -------------------------------------------------------------------------
  // 描画
  // -------------------------------------------------------------------------

  private lastDpr = 1;
  private degraded = false;
  private perfLast = 0;
  private perfAvg = 16;
  private perfFrames = 0;

  /**
   * 実測フレーム間隔の移動平均が 30fps を下回り続けたら、解像度を 1 倍・ブルーム無しに 1 回だけ落とす。
   * （タブ非表示などで間隔が極端に開いたフレームは計測しない）
   */
  private watchPerformance(): void {
    if (this.degraded || typeof performance === 'undefined') return;
    const now = performance.now();
    const gap = this.perfLast > 0 ? now - this.perfLast : 0;
    this.perfLast = now;
    if (gap <= 0 || gap > 250) return;
    this.perfAvg += (gap - this.perfAvg) * 0.05;
    this.perfFrames++;
    if (this.perfFrames > 90 && this.perfAvg > 34) {
      this.degraded = true;
      if (this.post) this.post.bloomOff = true;
      this.resize(this.cssW, this.cssH, this.lastDpr, this.vw, this.vh);
    }
  }

  /** 遅れて届く質感画像（映り込み・木口・天板の凹凸）を届いた時に差し込む */
  private updateScenery(): void {
    // 映り込みは画素あたりの計算が重いので、スマホの軽量モードと、処理落ちで画質を下げた後は使わない
    if (this.quality === 'low' || this.degraded) {
      if (this.scene.environment) {
        this.scene.environment = null;
        this.hemi.intensity = this.preset.hemiIntensity;
        this.deskSurface?.simplify();
      }
    } else if (this.envTime !== this.preset.time) {
      const env = this.roomEnv.get(this.preset.time);
      if (env) {
        this.scene.environment = env;
        this.scene.environmentIntensity = this.preset.envIntensity;
        this.hemi.intensity = this.preset.hemiIntensity * 0.55;
        this.envTime = this.preset.time;
      }
    }
    if (this.edgeMat && !this.edgeMat.map) {
      const img = sceneryImage('desk_wood');
      if (img) {
        const t = new THREE.Texture(img);
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1, 0.05);
        t.offset.set(0.2, 0.42);
        t.needsUpdate = true;
        this.edgeMat.map = t;
        this.edgeMat.color.setHex(0xc9a27c);
        this.edgeMat.needsUpdate = true;
      }
    }
    this.deskSurface?.update(this.film);
    sceneryImage('space'); // 無重力タイムに備えて先に読み込んでおく
  }

  public render(fx: WorldFx): void {
    this.watchPerformance();
    this.updateScenery();
    this.clock += fx.dt;
    this.standee.update(fx.dt);
    if (fx.impact > 0) this.pulseImpact(fx.impact);
    this.impactPulse = Math.max(0, this.impactPulse - fx.dt * 4);
    this.camera.updateMatrixWorld();
    if (this.post) {
      this.post.render({
        time: this.clock,
        grade: this.preset.grade,
        vignette: this.preset.vignette + fx.slowMo * 0.25,
        aberration: this.impactPulse,
        desat: fx.slowMo
      });
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    for (const e of this.rulers.values()) this.disposeRuler(e);
    this.rulers.clear();
    this.deskSurface?.dispose();
    this.roomEnv.dispose();
    this.post?.dispose();
    this.renderer.dispose();
  }
}
