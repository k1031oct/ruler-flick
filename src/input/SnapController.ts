import type { ObstacleKind, RulerSpec, StationeryCategory, Vec2 } from '../data/StationeryCatalog';
import { isPointInConvexPolygon } from '../core/SpatialPacketGrid';
import type { VersusSubMode } from '../modes/VersusManager';
import type { ActiveModal, ScreenRoute, TutorialTab } from '../viewmodel/GameBattleUiState';

/**
 * 全画面・モーダル共通の宣言的 UI アクション型
 */
export type UiActionPayload =
  | { readonly type: 'NAVIGATE'; readonly route: ScreenRoute }
  | { readonly type: 'OPEN_MODAL'; readonly modal: ActiveModal }
  | { readonly type: 'OPEN_UPGRADE_MODAL'; readonly reason: string }
  | { readonly type: 'OPEN_DOWNLOAD_URL' }
  | { readonly type: 'OPEN_DONATE_URL' }
  | { readonly type: 'START_DAILY_CHALLENGE' }
  | { readonly type: 'CLOSE_MODAL' }
  | { readonly type: 'TOGGLE_MUTE' }
  | { readonly type: 'TOGGLE_FULLSCREEN' }
  | { readonly type: 'TOGGLE_CALLOUTS' }
  | { readonly type: 'SET_TUTORIAL_TAB'; readonly tab: TutorialTab }
  | { readonly type: 'TUTORIAL_FLOW_PAGE'; readonly delta: number }
  | { readonly type: 'SET_SHOP_CATEGORY'; readonly category: StationeryCategory }
  | { readonly type: 'BUY_OR_EQUIP'; readonly category: StationeryCategory; readonly itemId: string }
  | { readonly type: 'SELECT_SOLO_STAGE'; readonly stageNumber: number }
  | { readonly type: 'START_VERSUS'; readonly subMode: VersusSubMode }
  | { readonly type: 'START_ROYAL' }
  | { readonly type: 'P2P_CREATE_ROOM' }
  | { readonly type: 'P2P_JOIN_PIN_PROMPT' }
  | { readonly type: 'P2P_COPY_OFFER' }
  | { readonly type: 'P2P_PASTE_TOKEN_PROMPT' }
  | { readonly type: 'DRAFT_SELECT_KIND'; readonly kind: ObstacleKind }
  | { readonly type: 'DRAFT_ROTATE'; readonly deltaRad: number }
  | { readonly type: 'DRAFT_READY' }
  | { readonly type: 'SPIN_TURN_ROULETTE' }
  | { readonly type: 'SET_RULE_TARGET'; readonly target: 'SOLO' | 'VERSUS' }
  | { readonly type: 'TOGGLE_RULE_BOOL'; readonly key: 'draftEnabled' | 'windEnabled' | 'condensationEnabled' | 'thermalEnabled' | 'snapDownEnabled' }
  | { readonly type: 'CYCLE_RULE_ROUNDS' }
  | { readonly type: 'CYCLE_RULE_TIMER' }
  | { readonly type: 'TOGGLE_RULE_FALL' }
  | { readonly type: 'CYCLE_RULE_MULT' }
  | { readonly type: 'APPLY_RULE_PRESET'; readonly presetId: string }
  | { readonly type: 'SAVE_RULE_PRESET' }
  | { readonly type: 'COPY_RULE_CODE' }
  | { readonly type: 'IMPORT_RULE_CODE_PROMPT' }
  | { readonly type: 'RESEARCH_TOGGLE_PLAY' }
  | { readonly type: 'RESEARCH_STEP_FRAME'; readonly delta: number }
  | { readonly type: 'RESEARCH_CYCLE_SPEED' }
  | { readonly type: 'RESEARCH_SEEK_RATIO'; readonly ratio: number }
  | { readonly type: 'RESEARCH_TOGGLE_LAYER'; readonly layer: 'PRESSURE' | 'WIND_WET' | 'TRAJECTORY' }
  | { readonly type: 'SHARE_REPLAY_URL' }
  | { readonly type: 'EXPORT_BEST_GIF' }
  | { readonly type: 'SHARE_TO_X' }
  | { readonly type: 'REMATCH_OR_NEXT'; readonly nextStage: boolean }
  // ---- V3.0 ----
  | { readonly type: 'CYCLE_RULE_ZERO_G' }
  | { readonly type: 'TOGGLE_RULE_KINGS_GUARD' }
  | { readonly type: 'OPEN_MODE_WIZARD' }
  | { readonly type: 'WIZARD_PICK_PLAYERS'; readonly players: 'SOLO' | 'VERSUS' }
  | { readonly type: 'WIZARD_PICK_RULE'; readonly rule: 'STANDARD' | 'KINGS_GUARD' | 'CHAOS' }
  | { readonly type: 'WIZARD_BACK' }
  | { readonly type: 'DISMISS_MINI_GUIDE' };

export interface ViewportCoordinateMapper {
  screenToWorld(clientX: number, clientY: number): Vec2;
  hitTestUi(clientX: number, clientY: number): UiActionPayload | 'BLOCKED' | null;
}

export interface SnapInputCallbacks {
  onFirstInteraction(): void;
  onPointerMove(worldPos: Vec2, screenPos: Vec2, isTouch?: boolean): void;
  onUiAction(action: UiActionPayload): void;
  onDraftBoardTap(worldPos: Vec2): boolean;
  /** worldPos を渡すとその位置の自駒（定規 / 王様消しゴム）を操作対象として選ぶ */
  queryInteractiveRuler(worldPos?: Vec2): {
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
 * えんぴつキャップ押し付け・しなり・縁越えスナップ ＆ ドラフト配置・UI入力制御
 */
export class SnapController {
  private activePointerId: number | null = null;
  private isCharging = false;
  private anchorLocal: Vec2 = { x: 0, y: 0 };
  private lastLaunchDirWorld: Vec2 = { x: 0, y: 1 };
  private lastChargePower = 0;
  private hasInteractedOnce = false;

  public constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly mapper: ViewportCoordinateMapper,
    private readonly callbacks: SnapInputCallbacks
  ) {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private getCanvasRelativePos(e: PointerEvent): Vec2 {
    if (typeof this.canvas.getBoundingClientRect === 'function') {
      const rect = this.canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    return { x: e.clientX, y: e.clientY };
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.hasInteractedOnce) {
      this.hasInteractedOnce = true;
      this.callbacks.onFirstInteraction();
    }

    const isTouch = e.pointerType === 'touch';
    const screenPos = this.getCanvasRelativePos(e);
    const worldPos = this.mapper.screenToWorld(screenPos.x, screenPos.y);
    this.callbacks.onPointerMove(worldPos, screenPos, isTouch);

    const uiHit = this.mapper.hitTestUi(screenPos.x, screenPos.y);
    if (uiHit === 'BLOCKED') return;
    if (uiHit !== null) {
      this.callbacks.onUiAction(uiHit);
      return;
    }

    // ドラフト配置フェーズ中は盤面タップで自陣へ1個配置
    if (this.callbacks.onDraftBoardTap(worldPos)) {
      return;
    }

    if (this.activePointerId !== null) return;

    const target = this.callbacks.queryInteractiveRuler(worldPos);
    if (!target || !target.canInteract) return;

    const localPt = this.worldToLocal(worldPos, target.position, target.yaw);
    const hitMargin = isTouch ? 0.95 : 0.48;
    if (!this.isInsideRulerWithMargin(localPt, target.spec.localPolygon, hitMargin)) return;

    const clampedLocal = this.clampInsidePolygon(localPt, target.spec.localPolygon);
    this.activePointerId = e.pointerId;
    this.isCharging = true;
    this.anchorLocal = clampedLocal;
    this.lastChargePower = 0;

    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }

    const anchorWorld = this.localToWorld(clampedLocal, target.position, target.yaw);
    this.callbacks.onAnchorDown(this.anchorLocal, anchorWorld);
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const isTouch = e.pointerType === 'touch';
    const screenPos = this.getCanvasRelativePos(e);
    const worldPos = this.mapper.screenToWorld(screenPos.x, screenPos.y);
    this.callbacks.onPointerMove(worldPos, screenPos, isTouch);

    if (!this.isCharging || e.pointerId !== this.activePointerId) return;

    const target = this.callbacks.queryInteractiveRuler();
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

    if (!insideStrict && dragDist >= 0.45) {
      const firePower = Math.max(0.18, Math.min(maxCapCharge, (dragDist / (maxPullDist * 0.82)) * maxCapCharge));
      const anchor = this.anchorLocal;
      const dir = this.lastLaunchDirWorld;
      this.resetChargeState();
      this.callbacks.onEdgeSnapFire({ anchorLocal: anchor, launchDirWorld: dir, chargePower: firePower });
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
      this.callbacks.onEdgeSnapFire({ anchorLocal: anchor, launchDirWorld: dir, chargePower: power });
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
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
  }

  private localToWorld(local: Vec2, origin: Vec2, yaw: number): Vec2 {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return { x: origin.x + local.x * c - local.y * s, y: origin.y + local.x * s + local.y * c };
  }

  private isInsideRulerWithMargin(pt: Vec2, poly: ReadonlyArray<Vec2>, margin: number): boolean {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey) || 1;
      if ((ex * (pt.y - a.y) - ey * (pt.x - a.x)) / len < -margin) return false;
    }
    return true;
  }

  private clampInsidePolygon(pt: Vec2, poly: ReadonlyArray<Vec2>): Vec2 {
    return isPointInConvexPolygon(pt.x, pt.y, poly) ? pt : { x: pt.x * 0.75, y: pt.y * 0.75 };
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
      const d = (ex * (pt.y - a.y) - ey * (pt.x - a.x)) / len;
      if (d < minSignedDist) minSignedDist = d;
    }
    return Math.max(0, Math.min(1, 1 - minSignedDist / 1.8));
  }
}
