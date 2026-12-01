import { Renderer } from './core/Renderer';
import { SoundEngine } from './core/SoundEngine';
import { SnapController } from './input/SnapController';
import { RulerSpecRepository } from './repository/RulerSpecRepository';
import { StageEnvironmentRepository } from './repository/StageEnvironmentRepository';
import { GameBattleViewModel } from './viewmodel/GameBattleViewModel';

/**
 * RULER FLICK エントリポイント
 * 起動即プレイのフルスクリーン Canvas ループと MVVM + Repository の結線を行う
 */
function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('#game-canvas が見つかりません');
  }

  // Repository & Core Engine インスタンス化
  const stageRepo = new StageEnvironmentRepository();
  const rulerRepo = new RulerSpecRepository();
  const soundEngine = new SoundEngine();
  const renderer = new Renderer(canvas);
  const viewModel = new GameBattleViewModel(stageRepo, rulerRepo, soundEngine);

  // 入力コントローラ結線
  new SnapController(canvas, renderer, {
    onFirstInteraction: () => viewModel.onFirstInteraction(),
    onPointerMove: (worldPos, screenPos) => viewModel.onPointerMove(worldPos, screenPos),
    onMuteToggle: () => viewModel.onMuteToggle(),
    queryPlayerRulerTarget: () => viewModel.queryPlayerRulerTarget(),
    onAnchorDown: (anchorLocal) => viewModel.onAnchorDown(anchorLocal),
    onBendDrag: (params) => viewModel.onBendDrag(params),
    onEdgeSnapFire: (params) => viewModel.onEdgeSnapFire(params),
    onCancelCharge: () => viewModel.onCancelCharge()
  });

  // キーボードショートカット (1〜5 でステージ切替検証、M でミュート、R でリスタート)
  window.addEventListener('keydown', (e) => {
    viewModel.onFirstInteraction();
    if (e.key >= '1' && e.key <= '5') {
      viewModel.loadStage(Number(e.key));
    } else if (e.key === 'm' || e.key === 'M') {
      viewModel.onMuteToggle();
    } else if (e.key === 'r' || e.key === 'R') {
      const state = viewModel.update(0.001);
      viewModel.loadStage(state.stageIndex);
    }
  });

  // リサイズ追従
  const handleResize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  };
  window.addEventListener('resize', handleResize);
  handleResize();

  // 60fps アニメーションループ
  let prevTime = performance.now();
  const loop = (now: number): void => {
    const dt = (now - prevTime) / 1000;
    prevTime = now;

    const uiState = viewModel.update(dt);
    renderer.render(uiState, dt);

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

bootstrap();
