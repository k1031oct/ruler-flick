import type { RulerSpec, Vec2 } from '../core/RulerModels';
import { isPointInConvexPolygon } from '../core/SpatialPacketGrid';

/**
 * スクリーン座標とワールド机面座標の相互変換インターフェース
 */
export interface ViewportCoordinateMapper {
  screenToWorld(clientX: number, clientY: number): Vec2;
  isMuteButtonHit(clientX: number, clientY: number): boolean;
}

/**
 * SnapController から ViewModel へ送出される入力コールバック群
 */
export interface SnapInputCallbacks {
  onFirstInteraction(): void;
  onPointerMove(worldPos: Vec2, screenPos: Vec2): void;
  onMuteToggle(): void;
  /** プレイヤーターン中に操作可能かどうかと、現在のプレイヤー定規姿勢を取得する */
  queryPlayerRulerTarget(): {
    canInteract: boolean;
    spec: RulerSpec;
    position: Vec2;
    yaw: number;
  } | null;
  /** 定規上での押し付けアンカー固定開始 */
  onAnchorDown(anchorLocal: Vec2, anchorWorld: Vec2): void;
  /** ドラッグ中のしなり（曲がり）更新 */
  onBendDrag(params: {
    anchorLocal: Vec2;
    cursorWorld: Vec2;
    launchDirWorld: Vec2;
    bendRatio: number;
    distanceToEdgeRatio: number;
  }): void;
  /** 縁越え発射（Edge-Snap）またはドラッグ解放発射 */
  onEdgeSnapFire(params: {
    anchorLocal: Vec2;
    launchDirWorld: Vec2;
    chargePower: number;
  }): void;
  /** 押し付けキャンセル */
  onCancelCharge(): void;
}

/**
 * 「えんぴつキャップ押し付け ＆ 縁越えスナップ（Edge-Snap）」入力制御クラス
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

    // 右上ミュートアイコンのクリック判定
    if (this.mapper.isMuteButtonHit(e.clientX, e.clientY)) {
      this.callbacks.onMuteToggle();
      return;
    }

    if (this.activePointerId !== null) return;

    const target = this.callbacks.queryPlayerRulerTarget();
    if (!target || !target.canInteract) return;

    // クリック点がプレイヤー定規のローカルポリゴン内部にあるか判定（操作しやすいよう微小マージン許容）
    const localPt = this.worldToLocal(worldPos, target.position, target.yaw);
    if (!this.isInsideRulerWithMargin(localPt, target.spec.localPolygon, 0.35)) {
      return;
    }

    // ポリゴン内部へクランプしてアンカーを固定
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

    // 押し付けドラッグについていく反動／弾き方向：
    // えんぴつキャップで定規を押して縁から外す遊びでは、
    // キャップを定規の縁側へグッと押し滑らせてエッジを越えた瞬間、押し込んだ反作用＆しなり解放で
    // 「アンカーからドラッグした向きと逆向き（押し出した側）」または「押し滑らせた向き」のどちらが直感的か？
    // 実際の定規戦争では：定規の端をキャップで上から押さえつけ、外側（手前・横の縁）へキャップを滑らせて
    // パシッ！と縁から外れると、定規はキャップが抜けた反対側（前方＝相手側）へ猛烈に飛び出す！
    // 同時に、相手側へ直接フリックしたいプレイヤーもいるため：
    // 「アンカーからカーソルへのドラッグベクトル」に対し、カーソルが定規の縁へ向かって引き絞られている（スリングショット式：引いた逆＝相手方向へ発射）を基本としつつ、テンションラインで発射方向を100%明示する！
    let launchDirX = 0;
    let launchDirY = 1;
    if (dragDist > 0.05) {
      launchDirX = -dragX / dragDist;
      launchDirY = -dragY / dragDist;
    }
    this.lastLaunchDirWorld = { x: launchDirX, y: launchDirY };

    // 剛性に応じたチャージ率計算（最大引き幅 約 6.5cm でフルチャージ）
    const maxPullDist = 5.8 / Math.sqrt(target.spec.stiffness);
    const bendRatio = Math.min(1.0, dragDist / maxPullDist);
    this.lastChargePower = bendRatio;

    // 現在のカーソルローカル位置とポリゴン境界（エッジ）判定
    const cursorLocal = this.worldToLocal(worldPos, target.position, target.yaw);
    const insideStrict = isPointInConvexPolygon(cursorLocal.x, cursorLocal.y, target.spec.localPolygon);
    const edgeDistRatio = this.estimateEdgeProximityRatio(cursorLocal, target.spec.localPolygon);

    // 縁越えスナップ発射（Edge-Snap Trigger）！
    // 一定以上（0.45cm以上）引き絞った状態でカーソルが定規のエッジを跨いで外に出た瞬間、パシッ！と即座に解放される
    if (!insideStrict && dragDist >= 0.45) {
      const firePower = Math.max(0.18, Math.min(1.0, dragDist / (maxPullDist * 0.82)));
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

    // 定規内で指を離した場合も、十分にしならせていれば発射、微小クリックならキャンセル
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
      const signedDist = ((ex * (pt.y - a.y) - ey * (pt.x - a.x)) / len);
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
    // 縁に近いほど 1.0 に近づく (緑 -> 黄 -> 赤 のテンションライン用)
    return Math.max(0, Math.min(1, 1 - minSignedDist / 1.8));
  }
}
