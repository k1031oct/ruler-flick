import type { Vec2 } from '../data/StationeryCatalog';
import type { GameBattleUiState, TurnPhase } from '../viewmodel/GameBattleUiState';
import {
  FaceRig,
  HandRig,
  resolveCharacterStyle,
  type CharacterStyle,
  type FaceMood,
  type HandPose
} from './fx/CharacterRig';
import {
  computeOpponentAnchors,
  computePlayerAnchors,
  drawOpponentLookingDown,
  drawPlayerSleeves,
  type DeskScreenFrame,
  type PersonPose
} from './V3Layers';

/**
 * RULER FLICK 固有のキャラ演出ディレクター
 * ゲーム状態（ターン・発言・勝敗・王様の危険度）から、対戦相手とプレイヤーの
 * 表情・視線・手のポーズを決めて、共通リグ（fx/CharacterRig）で描画する。
 */
export class CharacterDirector {
  private readonly rig = new FaceRig();
  private readonly oppHands: [HandRig, HandRig] = [new HandRig(), new HandRig()];
  private readonly plHands: [HandRig, HandRig] = [new HandRig(), new HandRig()];
  private style: CharacterStyle | null = null;
  private styleId = '';
  private prevPhase: TurnPhase | null = null;
  private phaseAge = 0;
  /** 直近のショットを撃った側（弾いた指のアニメ用） */
  private lastShooter: 'P1' | 'CPU' | null = null;
  /** 直前フレームでペンを握っていた位置（離した瞬間に指を弾く） */
  private readonly lastGrip: { P1: Vec2 | null; CPU: Vec2 | null } = { P1: null, CPU: null };

  public reset(): void {
    this.oppHands.forEach((h) => h.reset());
    this.plHands.forEach((h) => h.reset());
    this.lastShooter = null;
    this.lastGrip.P1 = null;
    this.lastGrip.CPU = null;
  }

  /** フェーズ遷移の追跡（毎フレーム1回） */
  public tick(state: GameBattleUiState, dt: number): void {
    if (state.turnPhase !== this.prevPhase) {
      if (state.turnPhase === 'SIMULATING') {
        this.lastShooter = state.activeActor === 'P1' ? 'P1' : 'CPU';
      }
      this.prevPhase = state.turnPhase;
      this.phaseAge = 0;
    } else {
      this.phaseAge += dt;
    }
  }

  private resolveStyle(state: GameBattleUiState): CharacterStyle | null {
    const npc = state.opponentNpc;
    if (!npc) return null;
    if (this.styleId !== npc.id || !this.style) {
      this.styleId = npc.id;
      this.style = resolveCharacterStyle(npc.id, npc.persona, npc.avatar);
      this.oppHands.forEach((h) => h.reset());
    }
    return this.style;
  }

  private moodFor(state: GameBattleUiState, oppKingDanger: number): FaceMood | null {
    if (state.turnPhase === 'MATCH_RESULT' && state.matchWinner) {
      return state.matchWinner === 'P1' ? 'cry' : 'happy';
    }
    if (state.liveSpeech) return state.liveSpeech.mood;
    if (oppKingDanger > 0.6) return 'panic';
    return null;
  }

  private static pencilTail(cursor: Vec2, pressed: boolean, len = 96): Vec2 {
    const a = pressed ? -0.62 : -0.7;
    return { x: cursor.x + Math.cos(a) * len, y: cursor.y + Math.sin(a) * len };
  }

  private oppFrame: { anchors: ReturnType<typeof computeOpponentAnchors>; style: CharacterStyle; pose: PersonPose; sway: number } | null = null;

  /**
   * 【2.5D】机上デカールに腕を、キャラ板に上半身を描くための2段階描画
   * update で表情・手のポーズを更新（座標は desk フレーム）し、drawParts で好きなフレームに描く
   */
  public updateOpponent(
    state: GameBattleUiState,
    desk: DeskScreenFrame,
    worldToScreen: (x: number, y: number) => Vec2,
    cursor: Vec2,
    clock: number,
    dt: number,
    headR?: number,
    pencilLen = 96
  ): boolean {
    return this.computeOpponent(state, desk, worldToScreen, cursor, clock, dt, headR, pencilLen) !== null;
  }

  /** 点の集合を囲む矩形（pad だけ広げる） */
  private static boundsOf(pts: ReadonlyArray<Vec2>, pad: number): { x: number; y: number; w: number; h: number } {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
  }

  /** 直前フレームの相手の腕（parts='arms'）または全身（'all'）が収まる範囲。未計算なら null */
  public opponentBounds(parts: 'arms' | 'all'): { x: number; y: number; w: number; h: number } | null {
    const f = this.oppFrame;
    if (!f) return null;
    const a = f.anchors;
    const pts: Vec2[] = [a.shoulders[0], a.shoulders[1], f.pose.hands[0], f.pose.hands[1], a.restHands[0], a.restHands[1]];
    if (parts === 'all') pts.push({ x: a.headCx, y: a.headCy - a.headR * 2.1 });
    return CharacterDirector.boundsOf(pts, a.headR * 1.4 + 24);
  }


  public drawOpponentParts(
    ctx: CanvasRenderingContext2D,
    parts: 'body' | 'arms',
    clock: number,
    bodyFrame?: { desk: DeskScreenFrame; headR: number }
  ): { headCenter: Vec2; headRadius: number } | null {
    const f = this.oppFrame;
    if (!f) return null;
    const anchors = bodyFrame ? computeOpponentAnchors(bodyFrame.desk, f.sway, bodyFrame.headR) : f.anchors;
    return drawOpponentLookingDown(ctx, anchors, f.style, this.rig, f.pose, clock, parts);
  }

  /**
   * 対戦相手（机の奥）を描く
   * @param cursorScreen 鉛筆カーソルのスクリーン位置
   */
  public drawOpponent(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    desk: DeskScreenFrame,
    worldToScreen: (x: number, y: number) => Vec2,
    cursorScreen: Vec2,
    clock: number,
    dt: number
  ): { headCenter: Vec2; headRadius: number } | null {
    if (!this.computeOpponent(state, desk, worldToScreen, cursorScreen, clock, dt)) return null;
    const f = this.oppFrame!;
    return drawOpponentLookingDown(ctx, f.anchors, f.style, this.rig, f.pose, clock);
  }

  private computeOpponent(
    state: GameBattleUiState,
    desk: DeskScreenFrame,
    worldToScreen: (x: number, y: number) => Vec2,
    cursorScreen: Vec2,
    clock: number,
    dt: number,
    headROverride?: number,
    pencilLen = 96
  ): PersonPose | null {
    const style = this.resolveStyle(state);
    if (!style) {
      this.oppFrame = null;
      return null;
    }
    const thinking = state.turnPhase === 'CPU_THINKING' || state.turnPhase === 'CPU_CHARGING';
    const sway = Math.sin(clock * 1.3) * 3 + (thinking ? Math.sin(clock * 5) * 2 : 0);
    const anchors = computeOpponentAnchors(desk, sway, headROverride);
    const head = { x: anchors.headCx, y: anchors.headCy };

    // 王様の危険度（相手側）
    let oppKing: { pos: Vec2; danger: number } | null = null;
    for (const r of state.rulers) {
      if (r.isKing && r.owner !== 'P1' && r.position3D.z > -0.25) {
        oppKing = { pos: worldToScreen(r.position3D.x, r.position3D.y), danger: r.kingDanger };
      }
    }

    // 視線：CPU の番は自分の鉛筆、飛んでいる間は一番速い駒、プレイヤーの番はプレイヤーの手元
    let lookTarget: Vec2 | null = null;
    if (thinking) {
      lookTarget = cursorScreen;
    } else if (state.turnPhase === 'SIMULATING' || state.turnPhase === 'ROUND_FALLING') {
      let best = -1;
      for (const r of state.rulers) {
        if (r.speed > best) {
          best = r.speed;
          lookTarget = worldToScreen(r.position3D.x, r.position3D.y);
        }
      }
    } else if (state.turnPhase === 'AIM' || state.turnPhase === 'CHARGING') {
      lookTarget = cursorScreen;
    }
    const lookDir = lookTarget ? { x: lookTarget.x - head.x, y: (lookTarget.y - head.y) * 0.6 } : null;

    const mood = this.moodFor(state, oppKing?.danger ?? 0);
    this.rig.update(
      dt,
      {
        mood,
        speechText: state.liveSpeech?.text ?? null,
        speechAgeSec: state.liveSpeech?.ageSec ?? -1,
        lookDir,
        thinking
      },
      style.baseMood
    );

    // 手のポーズ
    const r = anchors.headR;
    const targets: [Vec2, Vec2] = [{ ...anchors.restHands[0] }, { ...anchors.restHands[1] }];
    const poses: [HandPose, HandPose] = ['rest', 'rest'];
    let curl = 0;
    let slump = 0;
    let cheer = 0;
    const cpuHolding = state.cursorState.isCpuVirtualCap && (state.turnPhase === 'CPU_CHARGING' || state.turnPhase === 'CPU_THINKING');

    if (state.turnPhase === 'MATCH_RESULT' && state.matchWinner) {
      if (state.matchWinner === 'P1') {
        // 負け：頭を抱える
        slump = 1;
        targets[0] = { x: head.x - r * 0.95, y: head.y - r * 0.35 };
        targets[1] = { x: head.x + r * 0.95, y: head.y - r * 0.35 };
      } else {
        // 勝ち：ガッツポーズ
        cheer = 1;
        const pump = Math.abs(Math.sin(clock * 6)) * r * 0.35;
        targets[0] = { x: head.x - r * 1.9, y: head.y - r * 0.4 - pump };
        targets[1] = { x: head.x + r * 1.9, y: head.y - r * 0.4 - pump };
        poses[0] = 'fist';
        poses[1] = 'fist';
      }
    } else {
      if (cpuHolding) {
        const tail = CharacterDirector.pencilTail(cursorScreen, state.cursorState.isPressed, pencilLen);
        // 腕が届く範囲に制限
        const sh = anchors.shoulders[1];
        const dx = tail.x - sh.x;
        const dy = tail.y - sh.y;
        const reach = r * 7.5;
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, reach / d);
        targets[1] = { x: sh.x + dx * k, y: sh.y + dy * k };
        poses[1] = 'pinch';
        curl = state.cursorState.chargeRatio;
        this.lastGrip.CPU = targets[1];
      } else if (this.lastShooter === 'CPU' && state.turnPhase === 'SIMULATING' && this.phaseAge < 0.35 && this.lastGrip.CPU) {
        targets[1] = this.lastGrip.CPU;
        poses[1] = 'flick';
      }
      // 王様護衛：空いている手で王様の前に壁を作る（ピンチで震える）
      if (state.matchRule === 'KINGS_GUARD' && oppKing) {
        const tremble = oppKing.danger > 0.5 ? Math.sin(clock * 40) * r * 0.08 * oppKing.danger : 0;
        // 王様に近い側の手で守る（弾いている手は使わない）
        const gi = poses[1] !== 'rest' ? 0 : oppKing.pos.x < head.x ? 0 : 1;
        const rest = anchors.restHands[gi];
        const gx = Math.max(rest.x - r * 2.2, Math.min(rest.x + r * 2.2, oppKing.pos.x));
        targets[gi] = { x: gx + tremble, y: anchors.edgeY + r * (0.45 + oppKing.danger * 0.5) };
        poses[gi] = 'guard';
      }
      if (mood === 'panic' && state.matchRule !== 'KINGS_GUARD') {
        targets[0] = { x: head.x - r * 1.0, y: head.y + r * 0.2 };
      }
    }

    const stiff = poses[1] === 'flick' ? 260 : 70;
    this.oppHands[0].update(dt, targets[0].x, targets[0].y, 70, 13);
    this.oppHands[1].update(dt, targets[1].x, targets[1].y, stiff, poses[1] === 'flick' ? 18 : 13);

    const pose: PersonPose = {
      hands: [
        { x: this.oppHands[0].x, y: this.oppHands[0].y },
        { x: this.oppHands[1].x, y: this.oppHands[1].y }
      ],
      poses,
      curl,
      slump,
      cheer
    };
    this.oppFrame = { anchors, style, pose, sway };
    return pose;
  }

  /**
   * 手前のプレイヤーの腕・手を描く
   */
  public drawPlayer(
    ctx: CanvasRenderingContext2D | null,
    state: GameBattleUiState,
    desk: DeskScreenFrame,
    vh: number,
    worldToScreen: (x: number, y: number) => Vec2,
    cursorScreen: Vec2,
    clock: number,
    dt: number
  ): void {
    const anchors = computePlayerAnchors(desk, vh);
    const w = anchors.armW;
    const targets: [Vec2, Vec2] = [{ ...anchors.restHands[0] }, { ...anchors.restHands[1] }];
    const poses: [HandPose, HandPose] = ['rest', 'rest'];
    let curl = 0;

    const p1Holding =
      !state.cursorState.isCpuVirtualCap &&
      state.cursorState.isPressed &&
      state.activeActor === 'P1' &&
      (state.turnPhase === 'AIM' || state.turnPhase === 'CHARGING');

    if (state.turnPhase === 'MATCH_RESULT' && state.matchWinner) {
      if (state.matchWinner === 'P1') {
        const pump = Math.abs(Math.sin(clock * 6)) * w * 0.4;
        targets[1] = { x: anchors.restHands[1].x - w * 0.4, y: anchors.restHands[1].y - w * 1.1 - pump };
        poses[1] = 'fist';
      } else {
        targets[0] = { x: anchors.restHands[0].x, y: anchors.restHands[0].y + w * 0.6 };
        targets[1] = { x: anchors.restHands[1].x, y: anchors.restHands[1].y + w * 0.6 };
      }
    } else {
      if (p1Holding) {
        const tail = CharacterDirector.pencilTail(cursorScreen, true);
        targets[1] = { x: tail.x + w * 0.15, y: tail.y + w * 0.35 };
        poses[1] = 'pinch';
        curl = state.cursorState.chargeRatio;
        this.lastGrip.P1 = targets[1];
      } else if (this.lastShooter === 'P1' && state.turnPhase === 'SIMULATING' && this.phaseAge < 0.35 && this.lastGrip.P1) {
        targets[1] = this.lastGrip.P1;
        poses[1] = 'flick';
      }
      if (state.matchRule === 'KINGS_GUARD') {
        for (const r of state.rulers) {
          if (!r.isKing || r.owner !== 'P1' || r.position3D.z < -0.25) continue;
          const p = worldToScreen(r.position3D.x, r.position3D.y);
          const tremble = r.kingDanger > 0.5 ? Math.sin(clock * 40) * w * 0.06 * r.kingDanger : 0;
          const midX = (anchors.restHands[0].x + anchors.restHands[1].x) * 0.5;
          const gi = poses[1] !== 'rest' ? 0 : p.x < midX ? 0 : 1;
          const rest = anchors.restHands[gi];
          targets[gi] = {
            x: Math.max(rest.x - w * 2.2, Math.min(rest.x + w * 2.2, p.x)) + tremble,
            y: rest.y - w * (0.1 + r.kingDanger * 0.5)
          };
          poses[gi] = 'guard';
        }
      }
    }

    const stiff = poses[1] === 'flick' ? 260 : 80;
    this.plHands[0].update(dt, targets[0].x, targets[0].y, 70, 13);
    this.plHands[1].update(dt, targets[1].x, targets[1].y, stiff, poses[1] === 'flick' ? 18 : 14);

    this.plFrame = {
      anchors,
      pose: {
        hands: [
          { x: this.plHands[0].x, y: this.plHands[0].y },
          { x: this.plHands[1].x, y: this.plHands[1].y }
        ],
        poses,
        curl,
        slump: 0,
        cheer: 0
      }
    };
    if (ctx) drawPlayerSleeves(ctx, anchors, this.plFrame.pose, clock);
  }

  private plFrame: { anchors: ReturnType<typeof computePlayerAnchors>; pose: PersonPose } | null = null;

  /** updatePlayer の後に、左右どちらかの腕だけを描く（段ボール合成を腕ごとの小さな範囲で行うため） */
  public drawPlayerArm(ctx: CanvasRenderingContext2D, i: 0 | 1, clock: number): void {
    if (!this.plFrame) return;
    drawPlayerSleeves(ctx, this.plFrame.anchors, this.plFrame.pose, clock, i);
  }

  /** updatePlayer 後の片腕（袖の付け根〜手）が収まる範囲 */
  public playerArmBounds(i: 0 | 1): { x: number; y: number; w: number; h: number } | null {
    const f = this.plFrame;
    if (!f) return null;
    const w = f.anchors.armW;
    return CharacterDirector.boundsOf([f.anchors.roots[i], f.pose.hands[i]], w * 1.3 + 14);
  }
}
