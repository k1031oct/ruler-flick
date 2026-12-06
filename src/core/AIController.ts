import { PRNG } from './PRNG';
import { extractEulerAndFlip, type ObstacleBodyEntity, type RulerBodyEntity } from './PhysicsWorld';
import type { SpatialPacketGrid } from './SpatialPacketGrid';
import type { AiPersonaStyle } from '../data/CharacterCatalog';
import type { Vec2 } from '../data/StationeryCatalog';
import type { StageConfig } from '../data/StageData';

export interface AIShotPlan {
  readonly anchorLocal: Vec2;
  readonly launchDirWorld: Vec2;
  readonly chargePower: number;
  /** 【V3.0】弾く駒のID（省略時は手番の定規） */
  readonly pieceId?: string;
  /** 【V3.0 王様護衛】AIの意図：狙撃 / 王様の緊急回避 / 盾崩し */
  readonly intent?: 'SNIPE' | 'EVADE' | 'BREAK_SHIELD';
}

/**
 * 個性派NPCキャラクターのペルソナ（慎重盾・鋭角特攻・精密狙撃・重戦車）と決定論的PRNGを用いた思考エンジン
 */
export class AIController {
  public computeBestShot(
    cpuRuler: RulerBodyEntity,
    playerRuler: RulerBodyEntity,
    obstacles: ReadonlyArray<ObstacleBodyEntity>,
    packetGrid: SpatialPacketGrid,
    stage: StageConfig,
    persona: AiPersonaStyle,
    rng: PRNG
  ): AIShotPlan {
    const skill = stage.aiSkill;
    const cpuPos = { x: cpuRuler.body.position.x, y: cpuRuler.body.position.y };
    const playerPos = { x: playerRuler.body.position.x, y: playerRuler.body.position.y };
    const { yaw: cpuYaw } = extractEulerAndFlip(cpuRuler.body.quaternion);

    const halfW = stage.deskWidth * 0.5;
    const halfH = stage.deskHeight * 0.5;
    const nearEdge = Math.abs(cpuPos.x) > halfW - 6.5 || Math.abs(cpuPos.y) > halfH - 6.5;

    let bestScore = -Infinity;
    let bestPlan: AIShotPlan = {
      anchorLocal: { x: 0, y: 0 },
      launchDirWorld: { x: 0, y: -1 },
      chargePower: 0.65
    };

    const baseAngleToPlayer = Math.atan2(playerPos.y - cpuPos.y, playerPos.x - cpuPos.x);
    const baseAngleToCenter = Math.atan2(-cpuPos.y, -cpuPos.x);

    const candidateAngles: number[] = [];
    for (let i = -8; i <= 8; i++) {
      candidateAngles.push(baseAngleToPlayer + i * 0.085);
    }
    if (nearEdge || persona === 'fortress' || persona === 'tank_boss') {
      for (let i = -3; i <= 3; i++) {
        candidateAngles.push(baseAngleToCenter + i * 0.18);
      }
    }

    const powerCandidates =
      persona === 'blitz_spin'
        ? [0.72, 0.88, 1.0]
        : persona === 'fortress'
          ? [0.42, 0.58, 0.76]
          : [0.48, 0.66, 0.84, 0.96];

    for (const angle of candidateAngles) {
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      for (const power of powerCandidates) {
        const score = this.evaluateTrajectory(cpuPos, playerPos, dir, power, nearEdge, persona, obstacles, packetGrid, stage);
        const jitterScore = score + (rng.next() - 0.5) * (1 - skill) * 26.0;
        if (jitterScore > bestScore) {
          bestScore = jitterScore;

          const spinBias = persona === 'blitz_spin' ? 0.42 : persona === 'sniper' ? 0.12 : 0.25;
          const spinOffset = (rng.next() - 0.5) * cpuRuler.spec.length * spinBias * skill;
          const anchorLocal = this.clampToSpec(cpuRuler, spinOffset, 0);
          const finalAngle = angle + (rng.next() - 0.5) * (1 - skill) * 0.15;

          bestPlan = {
            anchorLocal,
            launchDirWorld: { x: Math.cos(finalAngle), y: Math.sin(finalAngle) },
            chargePower: Math.max(0.3, Math.min(1.0, power + (rng.next() - 0.5) * 0.06))
          };
        }
      }
    }

    if (Math.abs(cpuYaw) > 0.001) {
      return bestPlan;
    }
    return bestPlan;
  }

  /**
   * 【V3.4】先読み用の候補ショットを、ざっくり軌道予測の良い順に maxCount 本まで返す。
   * 似た向き・強さの候補は間引き、つまむ位置（中央＝直進 / 端＝回転）も変えて幅を持たせる。
   */
  public proposeCandidates(
    shooter: RulerBodyEntity,
    target: RulerBodyEntity,
    obstacles: ReadonlyArray<ObstacleBodyEntity>,
    packetGrid: SpatialPacketGrid,
    stage: StageConfig,
    persona: AiPersonaStyle,
    rng: PRNG,
    maxCount: number
  ): AIShotPlan[] {
    if (maxCount <= 0) return [];
    const from = { x: shooter.body.position.x, y: shooter.body.position.y };
    const to = { x: target.body.position.x, y: target.body.position.y };
    const halfW = stage.deskWidth * 0.5;
    const halfH = stage.deskHeight * 0.5;
    const nearEdge = Math.abs(from.x) > halfW - 6.5 || Math.abs(from.y) > halfH - 6.5;
    const base = Math.atan2(to.y - from.y, to.x - from.x);

    const scored: Array<{ angle: number; power: number; score: number }> = [];
    for (let i = -10; i <= 10; i++) {
      const angle = base + i * 0.07;
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      for (const power of [0.4, 0.55, 0.7, 0.85, 1.0]) {
        scored.push({
          angle,
          power,
          score: this.evaluateTrajectory(from, to, dir, power, nearEdge, persona, obstacles, packetGrid, stage)
        });
      }
    }
    scored.sort((a, b) => b.score - a.score);

    const picked: Array<{ angle: number; power: number }> = [];
    for (const c of scored) {
      if (picked.length >= Math.ceil(maxCount / 2)) break;
      if (picked.some((p) => Math.abs(p.angle - c.angle) < 0.1 && Math.abs(p.power - c.power) < 0.2)) continue;
      picked.push(c);
    }

    const plans: AIShotPlan[] = [];
    const spinSide = rng.next() < 0.5 ? -1 : 1;
    for (const p of picked) {
      const dir = { x: Math.cos(p.angle), y: Math.sin(p.angle) };
      plans.push({ pieceId: shooter.id, anchorLocal: this.clampToSpec(shooter, 0, 0), launchDirWorld: dir, chargePower: p.power });
      if (plans.length >= maxCount) break;
      // 端をつまんで回転をかける版（相手を巻き込む・角度を変える）
      const off = shooter.spec.length * 0.3 * spinSide * (plans.length % 4 < 2 ? 1 : -1);
      plans.push({ pieceId: shooter.id, anchorLocal: this.clampToSpec(shooter, off, 0), launchDirWorld: dir, chargePower: p.power });
      if (plans.length >= maxCount) break;
    }
    return plans;
  }

  private evaluateTrajectory(
    cpuPos: Vec2,
    playerPos: Vec2,
    dir: Vec2,
    power: number,
    nearEdge: boolean,
    persona: AiPersonaStyle,
    obstacles: ReadonlyArray<ObstacleBodyEntity>,
    packetGrid: SpatialPacketGrid,
    stage: StageConfig
  ): number {
    const halfW = stage.deskWidth * 0.5;
    const halfH = stage.deskHeight * 0.5;

    let simX = cpuPos.x;
    let simY = cpuPos.y;
    // 【V3.4】本番の弾く強さ（V3.2.1: 26 + 78p）に合わせる
    let vx = dir.x * (26 + power * 78);
    let vy = dir.y * (26 + power * 78);

    let minPlayerDist = Infinity;
    let speedAtClosest = 0;
    let hitBottle = false;

    const dt = 0.04;
    for (let step = 0; step < 26; step++) {
      const env = packetGrid.sampleAt(simX, simY);
      vx += env.windX * 3.2 * dt;
      vy += env.windY * 3.2 * dt;

      const sp = Math.hypot(vx, vy);
      if (sp < 1.5) break;

      let drag = 14.0;
      if (env.condensation > 0.25 && sp < 38) drag = 56.0;
      else if (env.boost || (sp > 14 && env.roughness < 0.45)) drag = 3.8 - env.temperature * 1.4;
      else if (env.roughness >= 0.48 || env.chem) drag = 40.0;

      const nextSp = Math.max(0, sp - drag * dt);
      vx = (vx / sp) * nextSp;
      vy = (vy / sp) * nextSp;
      simX += vx * dt;
      simY += vy * dt;

      for (const obs of obstacles) {
        if (!obs.body) continue;
        const od = Math.hypot(simX - obs.body.position.x, simY - obs.body.position.y);
        const rad = (obs.spec.radius ?? 2.8) + 1.6;
        if (od < rad) {
          if (obs.kind === 'water_bottle') hitBottle = true;
          else {
            vx *= 0.45;
            vy *= 0.45;
          }
        }
      }

      const dPlayer = Math.hypot(simX - playerPos.x, simY - playerPos.y);
      if (dPlayer < minPlayerDist) {
        minPlayerDist = dPlayer;
        speedAtClosest = nextSp;
      }
    }

    let score = 0;
    if (hitBottle) score -= 85;

    const selfOut = Math.abs(simX) > halfW - 2.2 || Math.abs(simY) > halfH - 2.2;
    if (selfOut && minPlayerDist > 5.0) score -= 170;

    if (minPlayerDist < 6.8) {
      const atkWeight = persona === 'blitz_spin' || persona === 'sniper' ? 1.25 : 1.0;
      score += ((7.2 - minPlayerDist) * 18.0 + speedAtClosest * 0.85) * atkWeight;
      const pushX = playerPos.x + dir.x * 12.0;
      const pushY = playerPos.y + dir.y * 12.0;
      score += Math.max(Math.abs(pushX) / halfW, Math.abs(pushY) / halfH) * 28.0;
    } else {
      score -= minPlayerDist * 1.6;
    }

    const endEnv = packetGrid.sampleAt(simX, simY);
    if (!selfOut && endEnv.condensation > 0.28) {
      score += persona === 'fortress' ? 38.0 : 18.0;
    }
    if ((nearEdge || persona === 'tank_boss') && !selfOut) {
      const centerSafety = 1 - Math.max(Math.abs(simX) / halfW, Math.abs(simY) / halfH);
      score += centerSafety * 34.0;
    }

    return score;
  }

  /**
   * 【V3.0 王様護衛（KING'S GUARD）】防衛・狙撃評価ルーチン
   *  ① 自軍の王様が机の端に近い → 王様自身を中央へ弾いて緊急回避
   *  ② 相手の定規が自軍の王様に迫っている（慎重派・重戦車）→ 自分の定規で相手の盾/突撃役を崩す
   *  ③ それ以外 → 生き残っている駒で相手の王様を狙撃（定規が落ちていたら王様で体当たり）
   */
  public computeKingsGuardShot(
    own: { readonly ruler: RulerBodyEntity | null; readonly king: RulerBodyEntity | null },
    rival: { readonly ruler: RulerBodyEntity | null; readonly king: RulerBodyEntity | null },
    obstacles: ReadonlyArray<ObstacleBodyEntity>,
    packetGrid: SpatialPacketGrid,
    stage: StageConfig,
    persona: AiPersonaStyle,
    rng: PRNG
  ): AIShotPlan | null {
    const halfW = stage.deskWidth * 0.5;
    const halfH = stage.deskHeight * 0.5;
    const ownKing = own.king && !own.king.isFallen ? own.king : null;
    const ownRuler = own.ruler && !own.ruler.isFallen ? own.ruler : null;
    const rivalKing = rival.king && !rival.king.isFallen ? rival.king : null;
    const rivalRuler = rival.ruler && !rival.ruler.isFallen ? rival.ruler : null;

    if (ownKing) {
      const kx = ownKing.body.position.x;
      const ky = ownKing.body.position.y;
      const edgeGap = Math.min(halfW - Math.abs(kx), halfH - Math.abs(ky));
      const evadeThreshold = persona === 'fortress' || persona === 'tank_boss' ? 8.5 : 6.0;
      if (edgeGap < evadeThreshold || (!ownRuler && !rivalKing)) {
        const toCenter = Math.atan2(-ky, -kx) + (rng.next() - 0.5) * 0.25;
        const dist = Math.hypot(kx, ky);
        return {
          pieceId: ownKing.id,
          intent: 'EVADE',
          anchorLocal: { x: 0, y: 0 },
          launchDirWorld: { x: Math.cos(toCenter), y: Math.sin(toCenter) },
          chargePower: Math.max(0.35, Math.min(0.8, 0.3 + dist * 0.012 + (8 - edgeGap) * 0.03))
        };
      }
      const defensive = persona === 'fortress' || persona === 'tank_boss';
      if (defensive && ownRuler && rivalRuler) {
        const threat = Math.hypot(rivalRuler.body.position.x - kx, rivalRuler.body.position.y - ky);
        if (threat < 14) {
          const plan = this.computeBestShot(ownRuler, rivalRuler, obstacles, packetGrid, stage, persona, rng);
          return { ...plan, pieceId: ownRuler.id, intent: 'BREAK_SHIELD' };
        }
      }
    }

    if (rivalKing) {
      const shooter = ownRuler ?? ownKing;
      if (!shooter) return null;
      const plan = this.computeBestShot(shooter, rivalKing, obstacles, packetGrid, stage, persona, rng);
      return { ...plan, pieceId: shooter.id, intent: 'SNIPE' };
    }
    return null;
  }

  private clampToSpec(ruler: RulerBodyEntity, lx: number, ly: number): Vec2 {
    if (ruler.spec.shapeKind === 'triangle') return { x: -1.5 + lx * 0.3, y: -0.8 };
    if (ruler.spec.shapeKind === 'semicircle') return { x: lx * 0.4, y: 0.4 };
    return { x: lx, y: ly };
  }
}
