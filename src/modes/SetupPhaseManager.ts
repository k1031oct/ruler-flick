import { PRNG } from '../core/PRNG';
import type { Owner } from '../core/PhysicsWorld';
import type { NpcCharacterDef } from '../data/CharacterCatalog';
import { DRAFTABLE_OBSTACLES, type ObstacleKind, type Vec2 } from '../data/StationeryCatalog';
import type { StageConfig } from '../data/StageData';

export interface DraftPlacement {
  readonly owner: Owner;
  readonly kind: ObstacleKind;
  readonly position: Vec2;
  readonly yawRad: number;
}

export interface DraftSetupSnapshot {
  readonly active: boolean;
  readonly currentDrawer: Owner;
  readonly candidates: ReadonlyArray<ObstacleKind>;
  readonly selectedKind: ObstacleKind | null;
  readonly p1Placement: DraftPlacement | null;
  readonly p2Placement: DraftPlacement | null;
  readonly p1Ready: boolean;
  readonly p2Ready: boolean;
}

/**
 * ドラフト式（ランダム抽選・1個限定）配置フェーズ管理クラス
 * 環境とシードに応じて 4 種類の候補を提示し、1個だけ選んで自陣エリアへ配置・角度調整を行う
 */
export class SetupPhaseManager {
  private candidates: ObstacleKind[] = [];
  private selectedKind: ObstacleKind | null = null;
  private currentDrawer: Owner = 'P1';
  private p1Placement: DraftPlacement | null = null;
  private p2Placement: DraftPlacement | null = null;
  private p1Ready = false;
  private p2Ready = false;
  private active = false;

  public startDraft(seed: number, stage: StageConfig, isVersusHuman: boolean, npc?: NpcCharacterDef): void {
    const rng = new PRNG(seed ^ 0x91a2b3c4);
    const shuffled = rng.shuffle(DRAFTABLE_OBSTACLES);
    this.candidates = shuffled.slice(0, 4);
    this.selectedKind = this.candidates[0] ?? 'mono_eraser';
    this.currentDrawer = 'P1';
    this.p1Placement = null;
    this.p2Placement = null;
    this.p1Ready = false;
    this.p2Ready = false;
    this.active = true;

    // ソロモード時は NPC が自身の思考スタイルに応じた 1個を敵陣エリアへ決定論的に配置予約する
    if (!isVersusHuman && npc) {
      const preferred = this.candidates.includes(npc.preferredDraft)
        ? npc.preferredDraft
        : this.candidates[0];
      const px = Math.round(rng.range(-stage.deskWidth * 0.25, stage.deskWidth * 0.25) * 10) / 10;
      const py = Math.round(rng.range(4.5, stage.deskHeight * 0.28) * 10) / 10;
      // 三角クリップは相手側(-Y)へ向けてジャンプ台にする
      const yaw = preferred === 'triangle_clip' ? -Math.PI * 0.5 : Math.round(rng.range(-0.5, 0.5) * 100) / 100;
      this.p2Placement = {
        owner: 'P2',
        kind: preferred,
        position: { x: px, y: py },
        yawRad: yaw
      };
      this.p2Ready = true;
    }
  }

  public skipDraft(): void {
    this.active = false;
    this.p1Placement = null;
    this.p2Placement = null;
    this.p1Ready = true;
    this.p2Ready = true;
  }

  public isActive(): boolean {
    return this.active;
  }

  public selectCandidate(kind: ObstacleKind): void {
    if (!this.candidates.includes(kind)) return;
    this.selectedKind = kind;
    // すでに配置済みの場合は種類だけ差し替える（1個上限厳守）
    if (this.currentDrawer === 'P1' && this.p1Placement && !this.p1Ready) {
      this.p1Placement = { ...this.p1Placement, kind };
    } else if (this.currentDrawer === 'P2' && this.p2Placement && !this.p2Ready) {
      this.p2Placement = { ...this.p2Placement, kind };
    }
  }

  /**
   * 自陣エリア（Deploy Zone）内の指定ワールド座標に 1個限定で配置・位置移動する
   */
  public placeOrMoveAt(worldPos: Vec2, stage: StageConfig): boolean {
    if (!this.active || !this.selectedKind) return false;
    const hw = stage.deskWidth * 0.5 - 4.5;
    const hh = stage.deskHeight * 0.5 - 5.5;
    const clampedX = Math.max(-hw, Math.min(hw, Math.round(worldPos.x * 10) / 10));

    if (this.currentDrawer === 'P1' && !this.p1Ready) {
      // P1 自陣は y ∈ [-hh, -3.5] (定規初期位置と重なりすぎない場合は微調整)
      const clampedY = Math.max(-hh, Math.min(-3.2, Math.round(worldPos.y * 10) / 10));
      const prevYaw = this.p1Placement?.yawRad ?? (this.selectedKind === 'triangle_clip' ? Math.PI * 0.5 : 0);
      this.p1Placement = {
        owner: 'P1',
        kind: this.selectedKind,
        position: { x: clampedX, y: clampedY },
        yawRad: prevYaw
      };
      return true;
    }

    if (this.currentDrawer === 'P2' && !this.p2Ready) {
      const clampedY = Math.max(3.2, Math.min(hh, Math.round(worldPos.y * 10) / 10));
      const prevYaw = this.p2Placement?.yawRad ?? (this.selectedKind === 'triangle_clip' ? -Math.PI * 0.5 : 0);
      this.p2Placement = {
        owner: 'P2',
        kind: this.selectedKind,
        position: { x: clampedX, y: clampedY },
        yawRad: prevYaw
      };
      return true;
    }

    return false;
  }

  /**
   * 配置済みオブジェクトの角度を微調整する
   */
  public rotateCurrent(deltaRad: number): void {
    if (this.currentDrawer === 'P1' && this.p1Placement && !this.p1Ready) {
      this.p1Placement = {
        ...this.p1Placement,
        yawRad: Math.round((this.p1Placement.yawRad + deltaRad) * 100) / 100
      };
    } else if (this.currentDrawer === 'P2' && this.p2Placement && !this.p2Ready) {
      this.p2Placement = {
        ...this.p2Placement,
        yawRad: Math.round((this.p2Placement.yawRad + deltaRad) * 100) / 100
      };
    }
  }

  /**
   * READY 確定する。両者 READY になったら true（バトル開始）を返す
   */
  public confirmReady(isLocal2P: boolean): boolean {
    if (this.currentDrawer === 'P1') {
      this.p1Ready = true;
      if (isLocal2P && !this.p2Ready) {
        this.currentDrawer = 'P2';
        this.selectedKind = this.candidates[0] ?? 'mono_eraser';
        return false;
      }
    } else {
      this.p2Ready = true;
    }

    if (this.p1Ready && this.p2Ready) {
      this.active = false;
      return true;
    }
    return false;
  }

  /** P2P通信対戦で相手側の確定配置を受け取る */
  public applyRemotePlacement(placement: DraftPlacement | null): boolean {
    this.p2Placement = placement;
    this.p2Ready = true;
    if (this.p1Ready && this.p2Ready) {
      this.active = false;
      return true;
    }
    return false;
  }

  public getFinalPlacements(): ReadonlyArray<DraftPlacement> {
    const list: DraftPlacement[] = [];
    if (this.p1Placement) list.push(this.p1Placement);
    if (this.p2Placement) list.push(this.p2Placement);
    return list;
  }

  public getSnapshot(): DraftSetupSnapshot {
    return {
      active: this.active,
      currentDrawer: this.currentDrawer,
      candidates: this.candidates,
      selectedKind: this.selectedKind,
      p1Placement: this.p1Placement,
      p2Placement: this.p2Placement,
      p1Ready: this.p1Ready,
      p2Ready: this.p2Ready
    };
  }
}
