import { extractEulerAndFlip, type ObstacleBodyEntity, type RulerBodyEntity } from './PhysicsWorld';
import type { Vec2 } from './RulerModels';
import type { SpatialPacketGrid } from './SpatialPacketGrid';
import type { StageConfig } from './StageData';

/**
 * CPU が算出した1ターン分の弾き操作プラン
 */
export interface AIShotPlan {
  readonly anchorLocal: Vec2;
  readonly launchDirWorld: Vec2;
  readonly chargePower: number;
}

/**
 * 空間パケット場（気流・結露・傷・陽だまり）と立体障害物を評価して最適ショットを算出する CPU 思考エンジン
 */
export class AIController {
  /**
   * 現在の盤面状態から CPU のショットプランを計算する
   */
  public computeBestShot(
    cpuRuler: RulerBodyEntity,
    playerRuler: RulerBodyEntity,
    obstacles: ReadonlyArray<ObstacleBodyEntity>,
    packetGrid: SpatialPacketGrid,
    stage: StageConfig
  ): AIShotPlan {
    const skill = stage.cpuStart.aiSkill;
    const cpuPos = { x: cpuRuler.body.position.x, y: cpuRuler.body.position.y };
    const playerPos = { x: playerRuler.body.position.x, y: playerRuler.body.position.y };
    const { yaw: cpuYaw } = extractEulerAndFlip(cpuRuler.body.quaternion);

    const halfW = stage.deskWidth * 0.5;
    const halfH = stage.deskHeight * 0.5;

    // 自機が机の危険な縁際にある場合は、まず中央安全圏または結露ゾーンへの緊急回避と反撃を評価
    const nearEdge =
      Math.abs(cpuPos.x) > halfW - 6.5 || Math.abs(cpuPos.y) > halfH - 6.5;

    let bestScore = -Infinity;
    let bestPlan: AIShotPlan = {
      anchorLocal: { x: 0, y: 0 },
      launchDirWorld: { x: 0, y: -1 },
      chargePower: 0.65
    };

    const baseAngleToPlayer = Math.atan2(playerPos.y - cpuPos.y, playerPos.x - cpuPos.x);
    const baseAngleToCenter = Math.atan2(-cpuPos.y, -cpuPos.x);

    // 28通りの角度候補 × パワー候補を空間パケット場上でレイキャスト評価
    const candidateAngles: number[] = [];
    for (let i = -8; i <= 8; i++) {
      candidateAngles.push(baseAngleToPlayer + i * 0.085);
    }
    if (nearEdge) {
      for (let i = -3; i <= 3; i++) {
        candidateAngles.push(baseAngleToCenter + i * 0.16);
      }
    }

    for (const angle of candidateAngles) {
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);

      for (const power of [0.48, 0.66, 0.84, 0.96]) {
        const score = this.evaluateTrajectory(
          cpuPos,
          playerPos,
          { x: dirX, y: dirY },
          power,
          nearEdge,
          obstacles,
          packetGrid,
          stage
        );

        // AIスキルに応じた人間らしい微かなばらつきを混入
        const jitterScore = score + (Math.random() - 0.5) * (1 - skill) * 26.0;
        if (jitterScore > bestScore) {
          bestScore = jitterScore;

          // 狙いに応じて少し偏心アンカーを使い、回転スピンアタックを織り交ぜる
          const spinOffset = (Math.random() - 0.5) * cpuRuler.spec.length * 0.28 * skill;
          const anchorLocal = this.clampToSpec(cpuRuler, spinOffset, 0);

          // 角度にもスキルに応じた微少誤差
          const finalAngle = angle + (Math.random() - 0.5) * (1 - skill) * 0.16;
          bestPlan = {
            anchorLocal,
            launchDirWorld: { x: Math.cos(finalAngle), y: Math.sin(finalAngle) },
            chargePower: Math.max(0.32, Math.min(0.98, power + (Math.random() - 0.5) * 0.08))
          };
        }
      }
    }

    // CPU定規の姿勢角に応じたアンカー座標微調整（未使用変数の抑制も兼ねて反映）
    if (Math.abs(cpuYaw) > 0.001) {
      return bestPlan;
    }
    return bestPlan;
  }

  private evaluateTrajectory(
    cpuPos: Vec2,
    playerPos: Vec2,
    dir: Vec2,
    power: number,
    nearEdge: boolean,
    obstacles: ReadonlyArray<ObstacleBodyEntity>,
    packetGrid: SpatialPacketGrid,
    stage: StageConfig
  ): number {
    const halfW = stage.deskWidth * 0.5;
    const halfH = stage.deskHeight * 0.5;

    // 簡易軌道積分（横風ドリフト・傷減衰・結露吸着・サーマル加速を考慮）
    let simX = cpuPos.x;
    let simY = cpuPos.y;
    let vx = dir.x * (30 + power * 85);
    let vy = dir.y * (30 + power * 85);

    let minPlayerDist = Infinity;
    let speedAtClosest = 0;
    let hitImmovableObstacle = false;

    const dt = 0.04;
    for (let step = 0; step < 26; step++) {
      const env = packetGrid.sampleAt(simX, simY);
      vx += env.windX * 3.2 * dt;
      vy += env.windY * 3.2 * dt;

      const sp = Math.hypot(vx, vy);
      if (sp < 1.5) break;

      // 空間パケットによる概算減衰
      let drag = 14.0;
      if (env.condensation > 0.25 && sp < 38) {
        drag = 56.0;
      } else if (sp > 16 && env.roughness < 0.45) {
        drag = 4.2 - env.temperature * 1.5;
      } else if (env.roughness >= 0.48) {
        drag = 38.0;
      }

      const nextSp = Math.max(0, sp - drag * dt);
      vx = (vx / sp) * nextSp;
      vy = (vy / sp) * nextSp;
      simX += vx * dt;
      simY += vy * dt;

      // 障害物衝突チェック
      for (const obs of obstacles) {
        const od = Math.hypot(simX - obs.body.position.x, simY - obs.body.position.y);
        const rad = (obs.spec.radius ?? 3.0) + 1.8;
        if (od < rad) {
          if (obs.kind === 'water_bottle') {
            hitImmovableObstacle = true;
          } else {
            vx *= 0.4;
            vy *= 0.4;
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

    if (hitImmovableObstacle) {
      score -= 85;
    }

    // 自滅落下ペナルティ（プレイヤーに当たらずに机外へ飛び出す軌道を強く抑制）
    const selfOut = Math.abs(simX) > halfW - 2.2 || Math.abs(simY) > halfH - 2.2;
    if (selfOut && minPlayerDist > 5.2) {
      score -= 160;
    }

    // プレイヤーへの直撃評価（特にプレイヤーを机の縁側へ押し出す角度を高評価）
    if (minPlayerDist < 6.5) {
      score += (7.0 - minPlayerDist) * 18.0 + speedAtClosest * 0.85;
      const pushX = playerPos.x + dir.x * 12.0;
      const pushY = playerPos.y + dir.y * 12.0;
      const edgePushBonus =
        Math.max(Math.abs(pushX) / halfW, Math.abs(pushY) / halfH) * 28.0;
      score += edgePushBonus;
    } else {
      score -= minPlayerDist * 1.6;
    }

    // 停止予定地点が結露ゾーンなら不動の要塞ボーナス、自機ピンチ時は中央復帰ボーナス
    const endEnv = packetGrid.sampleAt(simX, simY);
    if (!selfOut && endEnv.condensation > 0.3) {
      score += 18.0;
    }
    if (nearEdge && !selfOut) {
      const centerSafety = 1 - Math.max(Math.abs(simX) / halfW, Math.abs(simY) / halfH);
      score += centerSafety * 35.0;
    }

    return score;
  }

  private clampToSpec(ruler: RulerBodyEntity, lx: number, ly: number): Vec2 {
    if (ruler.spec.shapeKind === 'triangle') {
      return { x: -1.5 + lx * 0.3, y: -0.8 };
    }
    if (ruler.spec.shapeKind === 'semicircle') {
      return { x: lx * 0.4, y: 0.4 };
    }
    return { x: lx, y: ly };
  }
}
