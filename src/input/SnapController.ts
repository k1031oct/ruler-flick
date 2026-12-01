import type { RulerSpec, Vec2 } from '../core/RulerModels';
import { isPointInConvexPolygon } from '../core/SpatialPacketGrid';

/**
 * UIボタン・モーダル内のインタラクティブ要素アクション種別
 */
export type UiActionPayload =
  | { readonly type: 'TOGGLE_MUTE' }
  | { readonly type: 'OPEN_MODAL'; readonly modal: 'TUTORIAL' | 'SHOP' | 'STAGE_SELECT' }
  | { readonly type: 'CLOSE_MODAL' }
  | { readonly type: 'TOGGLE_CALLOUTS' }
  | { readonly type: 'SET_TUTORIAL_TAB'; readonly tab: 'CONTROLS' | 'PHENOMENA' }
  | { readonly type: 'SET_SHOP_TAB'; readonly tab: 'RULERS' | 'PENCILS' | 'CAPS' }
  | { readonly type: 'BUY_OR_EQUIP'; readonly category: 'RULERS' | 'PENCILS' | 'CAPS'; readonly itemId: string }
  | { readonly type: 'SELECT_STAGE'; readonly stageNumber: number };

/**
 * スクリーン座標とワールド机面座標の相互変換 ＆ UIヒットテストインターフェース
 */
export interface ViewportCoordinateMapper {
  screenToWorld(clientX: number, clientY: number): Vec2;
  /** クリック位置にあるUIアクションを返す（モーダル表示中の背景クリック吸収時は 'BLOCKED'） */
  hitTestUi(clientX: number, clientY: number): UiActionPayload | 'BLOCKED' | null;
}

/**
 * SnapController から ViewModel へ送出される入力コールバック群
 */
export interface SnapInputCallbacks {
  onFirstInteraction(): void;
  onPointerMove(worldPos: Vec2, screenPos: Vec2): void;
  onUiAction(action: UiActionPayload): void;
  /** プレイヤーターン中に操作可能かどうかと、現在のプレイヤー定規姿勢＆キャップ補正を取得する */
  queryPlayerRulerTarget(): {
    canInteract: boolean;
    spec: RulerSpec;
    position: Vec2;
    yaw: number;
    maxChargeScale: number;
  } | null;
  onAnchorDown(anchorLocal: Vec2, anchorWorld: Vec2): void;
  onBendDrag(params: {
    anchorLocal: Vec2;
    cursorWorld: Vec2;
    launchDirWorld: Vec2;
    bendRatio: number;
    distanceToEdgeRatio: number;
  }): void;
  onEdgeSnapFire(params: {
    anchorLocal: Vec2;
    launchDirWorld: Vec2;
    chargePower: number;
  }): void;
  onCancelCharge(): void;
}

/**
 * 「えんぴつキャップ押し付け ＆ 縁越えスナップ（Edge-Snap）」＋ UIクリック振り分け入力制御クラス
 */
export class SnapController {
  private activePointerId: number | null = null;
  private isCharging = false;
  private anchorLocal: Vec2 = { x: 0, y: 0 };
  private anchorWorldStart: Vec2 = { x: 0, y: 0 };
  private lastLaunchDirWorld: Vec2 = { x: 0, y: 1 };
  private lastChargePower = 0;
  private hasInteractedOnce = false;

  public constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly mapper: ViewportCoordinateMapper,
    private readonly callbacks: SnapInputCallbacks
  ) {
    this.bindEvents();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.hasInteractedOnce) {
      this.hasInteractedOnce = true;
      this.callbacks.onFirstInteraction();
    }

    const screenPos = { x: e.clientX, y: e.clientY };
    const worldPos = this.mapper.screenToWorld(e.clientX, e.clientY);
    this.callbacks.onPointerMove(worldPos, screenPos);

    // 1. HUD ボタン・モーダルUIのヒットテスト優先処理
    const uiHit = this.mapper.hitTestUi(e.clientX, e.clientY);
    if (uiHit === 'BLOCKED') {
      return;
    }
    if (uiHit !== null) {
      this.callbacks.onUiAction(uiHit);
      return;
    }

    if (this.activePointerId !== null) return;

    const target = this.callbacks.queryPlayerRulerTarget();
    if (!target || !target.canInteract) return;

    const localPt = this.worldToLocal(worldPos, target.position, target.yaw);
    if (!this.isInsideRulerWithMargin(localPt, target.spec.localPolygon, 0.40)) {
      return;
    }

    const clampedLocal = this.clampInsidePolygon(localPt, target.spec.localPolygon);
    this.activePointerId = e.pointerId;
    this.isCharging = true;
    this.anchorLocal = clampedLocal;
    this.anchorWorldStart = this.localToWorld(clampedLocal, target.position, target.yaw);
    this.lastChargePower = 0;

    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // 合成イベント等で pointerCapture が無効な環境でも安全に続行
    }

    this.callbacks.onAnchorDown(this.anchorLocal, this.anchorWorldStart);
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const screenPos = { x: e.clientX, y: e.clientY };
    const worldPos = this.mapper.screenToWorld(e.clientX, e.clientY);
    this.callbacks.onPointerMove(worldPos, screenPos);

    if (!this.isCharging || e.pointerId !== this.activePointerId) return;

    const target = this.callbacks.queryPlayerRulerTarget();
    if (!target || !target.canInteract) {
      this.resetChargeState();
      this.callbacks.onCancelCharge();
      return;
    }

    const anchorWorld = this.localToWorld(this.anchorLocal, target.position, target.yaw);
    const dragX = worldPos.x - anchorWorld.x;
    const dragY = worldPos.y - anchorWorld.y;
    const dragDist = Math.hypot(dragX, dragY);

    let launchDirX = 0;
    let launchDirY = 1;
    if (dragDist > 0.05) {
      launchDirX = -dragX / dragDist;
      launchDirY = -dragY / dragDist;
    }
    this.lastLaunchDirWorld = { x: launchDirX, y: launchDirY };

    const maxCapCharge = target.maxChargeScale;
    const maxPullDist = 5.8 / Math.sqrt(target.spec.stiffness);
    const bendRatio = Math.min(maxCapCharge, (dragDist / maxPullDist) * maxCapCharge);
    this.lastChargePower = bendRatio;

    const cursorLocal = this.worldToLocal(worldPos, target.position, target.yaw);
    const insideStrict = isPointInConvexPolygon(cursorLocal.x, cursorLocal.y, target.spec.localPolygon);
    const edgeDistRatio = this.estimateEdgeProximityRatio(cursorLocal, target.spec.localPolygon);

    // 縁越えスナップ発射（Edge-Snap Trigger）
    if (!insideStrict && dragDist >= 0.45) {
      const firePower = Math.max(0.18, Math.min(maxCapCharge, (dragDist / (maxPullDist * 0.82)) * maxCapCharge));
      const anchor = this.anchorLocal;
      const dir = this.lastLaunchDirWorld;
      this.resetChargeState();
      this.callbacks.onEdgeSnapFire({
        anchorLocal: anchor,
        launchDirWorld: dir,
        chargePower: firePower
      });
      return;
    }

    this.callbacks.onBendDrag({
      anchorLocal: this.anchorLocal,
      cursorWorld: worldPos,
      launchDirWorld: this.lastLaunchDirWorld,
      bendRatio,
      distanceToEdgeRatio: edgeDistRatio
    });
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.isCharging || e.pointerId !== this.activePointerId) return;

    const power = this.lastChargePower;
    const anchor = this.anchorLocal;
    const dir = this.lastLaunchDirWorld;
    this.resetChargeState();

    if (power >= 0.14) {
      this.callbacks.onEdgeSnapFire({
        anchorLocal: anchor,
        launchDirWorld: dir,
        chargePower: power
      });
    } else {
      this.callbacks.onCancelCharge();
    }
  };

  private readonly handlePointerCancel = (e: PointerEvent): void => {
    if (!this.isCharging || e.pointerId !== this.activePointerId) return;
    this.resetChargeState();
    this.callbacks.onCancelCharge();
  };

  private resetChargeState(): void {
    this.activePointerId = null;
    this.isCharging = false;
    this.lastChargePower = 0;
  }

  private worldToLocal(world: Vec2, origin: Vec2, yaw: number): Vec2 {
    const dx = world.x - origin.x;
    const dy = world.y - origin.y;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return {
      x: dx * c + dy * s,
      y: -dx * s + dy * c
    };
  }

  private localToWorld(local: Vec2, origin: Vec2, yaw: number): Vec2 {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return {
      x: origin.x + local.x * c - local.y * s,
      y: origin.y + local.x * s + local.y * c
    };
  }

  private isInsideRulerWithMargin(pt: Vec2, poly: ReadonlyArray<Vec2>, margin: number): boolean {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey) || 1;
      const signedDist = (ex * (pt.y - a.y) - ey * (pt.x - a.x)) / len;
      if (signedDist < -margin) {
        return false;
      }
    }
    return true;
  }

  private clampInsidePolygon(pt: Vec2, poly: ReadonlyArray<Vec2>): Vec2 {
    if (isPointInConvexPolygon(pt.x, pt.y, poly)) {
      return pt;
    }
    return { x: pt.x * 0.75, y: pt.y * 0.75 };
  }

  private estimateEdgeProximityRatio(pt: Vec2, poly: ReadonlyArray<Vec2>): number {
    let minSignedDist = Infinity;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey) || 1;
      const signedDist = (ex * (pt.y - a.y) - ey * (pt.x - a.x)) / len;
      if (signedDist < minSignedDist) {
        minSignedDist = signedDist;
      }
    }
    return Math.max(0, Math.min(1, 1 - minSignedDist / 1.8));
  }
}
