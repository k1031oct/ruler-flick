import * as THREE from 'three';
import { CardboardCompositor, KRAFT, type CardboardHole } from '../fx/CardboardCutout';

/**
 * 【シリーズ共通 3D】段ボールの立て看板（イラストを貼ったペラペラの人物）
 *  ・表：イラスト＋白フチ＋切り口（CardboardCompositor で毎フレーム合成）
 *  ・厚み：クラフト色の層を裏に数枚重ねる（上から見下ろすと縁の茶色が見える）
 *  ・足元を支点にバネで揺れる（定規が当たるとグラッと倒れかけて戻る）
 *  ・穴（貫通）と切れ目（刺さり）を開けられる。穴からは向こう側が見える。
 */

const LAYERS = 4;
const LAYER_GAP = 0.13;

export class CardboardStandee {
  /** 呼び出し側がイラストを描くキャンバス（透明背景） */
  public readonly art: HTMLCanvasElement;
  public readonly artCtx: CanvasRenderingContext2D;
  public readonly group = new THREE.Group();
  public readonly mesh: THREE.Mesh;

  private readonly print: HTMLCanvasElement;
  private readonly printCtx: CanvasRenderingContext2D;
  private readonly printTex: THREE.CanvasTexture;
  private readonly back: HTMLCanvasElement;
  private readonly backCtx: CanvasRenderingContext2D;
  private readonly backTex: THREE.CanvasTexture;
  private readonly layers: THREE.Mesh[] = [];
  private readonly compositor = new CardboardCompositor();
  private holes: CardboardHole[] = [];
  private wobble = 0;
  private wobbleVel = 0;
  private sway = 0;
  private swayVel = 0;
  private readonly tmp = new THREE.Vector3();

  public constructor(
    public readonly texW: number,
    public readonly texH: number,
    public readonly cmPerPx: number,
    public readonly tilt: number
  ) {
    this.art = document.createElement('canvas');
    this.art.width = texW;
    this.art.height = texH;
    this.artCtx = this.art.getContext('2d', { willReadFrequently: true })!;
    this.print = document.createElement('canvas');
    this.print.width = texW;
    this.print.height = texH;
    this.printCtx = this.print.getContext('2d')!;
    this.back = document.createElement('canvas');
    this.back.width = texW;
    this.back.height = texH;
    this.backCtx = this.back.getContext('2d')!;

    this.printTex = new THREE.CanvasTexture(this.print);
    this.printTex.colorSpace = THREE.SRGBColorSpace;
    this.backTex = new THREE.CanvasTexture(this.back);
    this.backTex.colorSpace = THREE.SRGBColorSpace;

    const w = texW * cmPerPx;
    const h = texH * cmPerPx;
    const geo = new THREE.PlaneGeometry(w, h);
    // 足元（下辺）を支点にする
    geo.translate(0, h / 2, 0);
    const front = new THREE.MeshStandardMaterial({ map: this.printTex, alphaTest: 0.5, roughness: 0.92, metalness: 0, side: THREE.FrontSide });
    this.mesh = new THREE.Mesh(geo, front);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
    const backMat = new THREE.MeshStandardMaterial({ map: this.backTex, alphaTest: 0.5, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    for (let i = 1; i <= LAYERS; i++) {
      const m = new THREE.Mesh(geo, backMat);
      m.position.z = -i * LAYER_GAP;
      m.castShadow = i === LAYERS;
      this.layers.push(m);
      this.group.add(m);
    }
    this.group.rotation.order = 'XZY';
    this.group.visible = false;
  }

  public setVisible(v: boolean): void {
    this.group.visible = v;
  }

  public get visible(): boolean {
    return this.group.visible;
  }

  /** 足元の位置（Three 座標）を決める */
  public placeAt(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
  }

  /** イラストを描き終えたら呼ぶ：段ボールとして合成し直す */
  public commit(): void {
    this.printCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.printCtx.clearRect(0, 0, this.texW, this.texH);
    this.compositor.compose(this.printCtx, this.art, { margin: 5, rim: 3, thickness: 0 }, this.holes);
    CardboardCompositor.tintAsKraft(this.backCtx, this.print, KRAFT.edge);
    this.printTex.needsUpdate = true;
    this.backTex.needsUpdate = true;
  }

  public clearDamage(): void {
    this.holes = [];
  }

  public get damageCount(): number {
    return this.holes.length;
  }

  public addHole(h: CardboardHole): void {
    this.holes.push(h);
    if (this.holes.length > 12) this.holes.shift();
  }

  /** 絵が塗られている点か（貫通・刺さりの判定用） */
  public isSolid(px: number, py: number): boolean {
    const x = Math.round(px);
    const y = Math.round(py);
    if (x < 0 || y < 0 || x >= this.texW || y >= this.texH) return false;
    const a = this.artCtx.getImageData(x, y, 1, 1).data[3];
    if (a < 128) return false;
    for (const h of this.holes) {
      if (h.kind === 'pierce' && Math.hypot(h.x - px, h.y - py) < h.r) return false;
    }
    return true;
  }

  /** テクスチャ px → ワールド座標 */
  public pxToWorld(px: number, py: number, out: THREE.Vector3): THREE.Vector3 {
    out.set((px - this.texW / 2) * this.cmPerPx, (this.texH - py) * this.cmPerPx, 0);
    this.mesh.updateMatrixWorld();
    return out.applyMatrix4(this.mesh.matrixWorld);
  }

  /** ワールドの直線（視線など）が板と交わる点のテクスチャ px（交わらなければ null） */
  public rayToPx(ray: THREE.Ray): { x: number; y: number } | null {
    this.mesh.updateMatrixWorld();
    const n = new THREE.Vector3(0, 0, 1).transformDirection(this.mesh.matrixWorld);
    const p = new THREE.Vector3().setFromMatrixPosition(this.mesh.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, p);
    const hit = ray.intersectPlane(plane, this.tmp);
    if (!hit) return null;
    const local = this.mesh.worldToLocal(hit.clone());
    return { x: local.x / this.cmPerPx + this.texW / 2, y: this.texH - local.y / this.cmPerPx };
  }

  /** 板の法線（表向き） */
  public normal(out: THREE.Vector3): THREE.Vector3 {
    this.mesh.updateMatrixWorld();
    return out.set(0, 0, 1).transformDirection(this.mesh.matrixWorld);
  }

  /** 当たった衝撃でグラッと揺らす（k: 0..1） */
  public knock(k: number, side: number): void {
    this.wobbleVel -= 3.2 * k;
    this.swayVel += 1.6 * k * side;
  }

  public update(dt: number): void {
    if (dt <= 0) return;
    const step = Math.min(dt, 1 / 30);
    // 減衰バネ（支点まわりの倒れ込み・左右の揺れ）
    this.wobbleVel += (-this.wobble * 60 - this.wobbleVel * 5.5) * step;
    this.wobble += this.wobbleVel * step;
    this.swayVel += (-this.sway * 50 - this.swayVel * 5) * step;
    this.sway += this.swayVel * step;
    this.group.rotation.set(this.tilt + this.wobble * 0.35, 0, this.sway * 0.12);
  }

  public dispose(): void {
    this.printTex.dispose();
    this.backTex.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    if (this.layers[0]) (this.layers[0].material as THREE.Material).dispose();
  }
}
