import { Renderer } from './core/Renderer';
import { SoundEngine } from './core/SoundEngine';
import { SnapController } from './input/SnapController';
import { PlayerProgressRepository } from './repository/PlayerProgressRepository';
import { RulerSpecRepository } from './repository/RulerSpecRepository';
import { StageEnvironmentRepository } from './repository/StageEnvironmentRepository';
import { GameBattleViewModel } from './viewmodel/GameBattleViewModel';

/**
 * RULER FLICK v2.0 エントリポイント
 * フルスクリーン Canvas ループと MVVM + Repository の結線を行う
 */
function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('#game-canvas が見つかりません');
  }

  const stageRepo = new StageEnvironmentRepository();
  const rulerRepo = new RulerSpecRepository();
  const progressRepo = new PlayerProgressRepository(stageRepo.getTotalStages());
  const soundEngine = new SoundEngine();
  const renderer = new Renderer(canvas);
  const viewModel = new GameBattleViewModel(stageRepo, rulerRepo, progressRepo, soundEngine);

  new SnapController(canvas, renderer, {
    onFirstInteraction: () => viewModel.onFirstInteraction(),
    onPointerMove: (worldPos, screenPos) => viewModel.onPointerMove(worldPos, screenPos),
    onUiAction: (action) => viewModel.onUiAction(action),
    queryPlayerRulerTarget: () => viewModel.queryPlayerRulerTarget(),
    onAnchorDown: (anchorLocal) => viewModel.onAnchorDown(anchorLocal),
    onBendDrag: (params) => viewModel.onBendDrag(params),
    onEdgeSnapFire: (params) => viewModel.onEdgeSnapFire(params),
    onCancelCharge: () => viewModel.onCancelCharge()
  });

  // キーボードショートカット (Esc: モーダル閉じる, Tab/I: 特徴説明一括切替, H: 図解ガイド, S: ショップ, R: リスタート, M: ミュート)
  window.addEventListener('keydown', (e) => {
    viewModel.onFirstInteraction();
    if (e.key === 'Escape') {
      viewModel.closeModal();
    } else if (e.key === 'Tab' || e.key === 'i' || e.key === 'I') {
      e.preventDefault();
      viewModel.toggleCallouts();
    } else if (e.key === 'h' || e.key === 'H' || e.key === '?') {
      viewModel.openOrCloseModal('TUTORIAL');
    } else if (e.key === 's' || e.key === 'S') {
      viewModel.openOrCloseModal('SHOP');
    } else if (e.key === 'm' || e.key === 'M') {
      viewModel.onUiAction({ type: 'TOGGLE_MUTE' });
    } else if (e.key === 'r' || e.key === 'R') {
      const state = viewModel.update(0.001);
      if (state.activeModal === 'NONE') {
        viewModel.loadStage(state.stageIndex);
      }
    }
  });

  const handleResize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  };
  window.addEventListener('resize', handleResize);
  handleResize();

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
