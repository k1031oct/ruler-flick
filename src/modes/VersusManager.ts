import type { Owner } from '../core/PhysicsWorld';
import type { Vec2 } from '../data/StationeryCatalog';

export type VersusSubMode = 'PASS_FACE_TO_FACE' | 'HOTSEAT_PC' | 'P2P_ONLINE';

export interface KeyboardAimState {
  readonly active: boolean;
  readonly angleRad: number;
  readonly anchorOffsetRatio: number; // -0.7 .. +0.7
  readonly chargeRatio: number;
  readonly isCharging: boolean;
}

/**
 * 2P対戦モード（対面180度自動反転 / PCホットシート＆キー補助 / P2Pオンライン）およびラウンド先取・制限時間管理
 */
export class VersusManager {
  public subMode: VersusSubMode = 'PASS_FACE_TO_FACE';
  public p1Score = 0;
  public p2Score = 0;
  public roundsToWin: 1 | 2 | 3 = 1;
  public turnTimeLimitSec: 0 | 10 | 20 | 30 = 0;
  public remainingTurnSec = 0;

  /** 盤面180度回転アニメーション角度 (0 rad = P1手前, PI rad = P2手前) */
  private currentBoardRotationRad = 0;
  private targetBoardRotationRad = 0;

  /** キーボード精密操作状態 (1P: WASD+Space, 2P: 矢印+Enter) */
  private keyAimAngleRad = Math.PI * 0.5;
  private keyAnchorOffset = 0;
  private keyCharge = 0;
  private keyIsCharging = false;
  private keyActive = false;

  public startMatch(subMode: VersusSubMode, roundsToWin: 1 | 2 | 3, timeLimitSec: 0 | 10 | 20 | 30): void {
    this.subMode = subMode;
    this.p1Score = 0;
    this.p2Score = 0;
    this.roundsToWin = roundsToWin;
    this.turnTimeLimitSec = timeLimitSec;
    this.remainingTurnSec = timeLimitSec;
    this.currentBoardRotationRad = 0;
    this.targetBoardRotationRad = 0;
    this.resetKeyboardAim('P1');
  }

  public onTurnStarted(activeOwner: Owner): void {
    this.remainingTurnSec = this.turnTimeLimitSec;
    this.resetKeyboardAim(activeOwner);
    if (this.subMode === 'PASS_FACE_TO_FACE') {
      this.targetBoardRotationRad = activeOwner === 'P2' ? Math.PI : 0;
    } else {
      this.targetBoardRotationRad = 0;
    }
  }

  public update(dt: number, isAimPhase: boolean): { timedOut: boolean; boardRotationRad: number } {
    // 180度反転アニメーションを滑らかに補間
    const diff = this.targetBoardRotationRad - this.currentBoardRotationRad;
    if (Math.abs(diff) > 0.001) {
      this.currentBoardRotationRad += diff * Math.min(1, dt * 8.5);
    } else {
      this.currentBoardRotationRad = this.targetBoardRotationRad;
    }

    if (this.keyIsCharging) {
      this.keyCharge = Math.min(1.0, this.keyCharge + dt * 0.95);
    }

    let timedOut = false;
    if (isAimPhase && this.turnTimeLimitSec > 0) {
      this.remainingTurnSec = Math.max(0, this.remainingTurnSec - dt);
      if (this.remainingTurnSec <= 0) {
        timedOut = true;
      }
    }

    return { timedOut, boardRotationRad: this.currentBoardRotationRad };
  }

  public getBoardRotationRad(): number {
    return this.currentBoardRotationRad;
  }

  /**
   * ラウンド勝者を記録し、マッチ決着かどうかを返す
   */
  public recordRoundWinner(winner: Owner): { matchWinner: Owner | null; p1Score: number; p2Score: number } {
    if (winner === 'P1') this.p1Score++;
    else this.p2Score++;

    const matchWinner =
      this.p1Score >= this.roundsToWin ? 'P1' : this.p2Score >= this.roundsToWin ? 'P2' : null;
    return { matchWinner, p1Score: this.p1Score, p2Score: this.p2Score };
  }

  // --- キーボード補助操作 (1P: WASD + Space / 2P: ArrowKeys + Enter) ---

  public resetKeyboardAim(owner: Owner): void {
    this.keyAimAngleRad = owner === 'P1' ? Math.PI * 0.5 : -Math.PI * 0.5;
    this.keyAnchorOffset = 0;
    this.keyCharge = 0;
    this.keyIsCharging = false;
    this.keyActive = false;
  }

  public handleKeyDown(key: string, activeOwner: Owner): void {
    const isP1Key = ['w', 'a', 's', 'd', 'W', 'A', 'S', 'D', ' '].includes(key);
    const isP2Key = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(key);

    if (activeOwner === 'P1' && !isP1Key) return;
    if (activeOwner === 'P2' && !isP2Key) return;

    this.keyActive = true;
    if (key === 'a' || key === 'A' || key === 'ArrowLeft') {
      this.keyAimAngleRad += 0.08;
    } else if (key === 'd' || key === 'D' || key === 'ArrowRight') {
      this.keyAimAngleRad -= 0.08;
    } else if (key === 'w' || key === 'W' || key === 'ArrowUp') {
      this.keyAnchorOffset = Math.min(0.7, this.keyAnchorOffset + 0.14);
    } else if (key === 's' || key === 'S' || key === 'ArrowDown') {
      this.keyAnchorOffset = Math.max(-0.7, this.keyAnchorOffset - 0.14);
    } else if (key === ' ' || key === 'Enter') {
      this.keyIsCharging = true;
    }
  }

  public handleKeyUp(
    key: string,
    activeOwner: Owner,
    rulerLength: number
  ): { anchorLocal: Vec2; launchDirWorld: Vec2; chargePower: number } | null {
    if (activeOwner === 'P1' && key !== ' ') return null;
    if (activeOwner === 'P2' && key !== 'Enter') return null;
    if (!this.keyIsCharging) return null;

    const power = Math.max(0.22, this.keyCharge);
    const shot = {
      anchorLocal: { x: this.keyAnchorOffset * rulerLength * 0.42, y: 0 },
      launchDirWorld: { x: Math.cos(this.keyAimAngleRad), y: Math.sin(this.keyAimAngleRad) },
      chargePower: power
    };
    this.resetKeyboardAim(activeOwner);
    return shot;
  }

  public getKeyboardAimState(): KeyboardAimState {
    return {
      active: this.keyActive,
      angleRad: this.keyAimAngleRad,
      anchorOffsetRatio: this.keyAnchorOffset,
      chargeRatio: this.keyCharge,
      isCharging: this.keyIsCharging
    };
  }
}
