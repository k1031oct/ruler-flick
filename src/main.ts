import { SoundEngine } from './core/SoundEngine';
import { SnapController } from './input/SnapController';
import { GifExporter } from './render/GifExporter';
import { Renderer } from './render/Renderer';
import { PlayerProgressRepository } from './repository/PlayerProgressRepository';
import { RulePresetRepository } from './repository/RulePresetRepository';
import { RulerSpecRepository } from './repository/RulerSpecRepository';
import { StageEnvironmentRepository } from './repository/StageEnvironmentRepository';
import { GameBattleViewModel } from './viewmodel/GameBattleViewModel';

/**
 * RULER FLICK Master V2.0 エントリポイント
 * ?replay=... URL 起動検知・MVVM + Repository 結線・ベストショットGIF録画統合
 */
function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('#game-canvas が見つかりません');
  }

  const stageRepo = new StageEnvironmentRepository();
  const rulerRepo = new RulerSpecRepository();
  const progressRepo = new PlayerProgressRepository(stageRepo.getTotalStages());
  const ruleRepo = new RulePresetRepository();
  const soundEngine = new SoundEngine();
  const gifExporter = new GifExporter();
  const renderer = new Renderer(canvas, (npcId) => stageRepo.getNpc(npcId));
  const viewModel = new GameBattleViewModel(
    stageRepo,
    rulerRepo,
    progressRepo,
    ruleRepo,
    soundEngine,
    gifExporter
  );

  // URL パラメータ (?replay=...) による神プレイ共有再生の自動起動チェック
  if (typeof window !== 'undefined' && window.location?.search) {
    viewModel.tryStartFromReplayParam(window.location.search);
  }

  new SnapController(canvas, renderer, {
    onFirstInteraction: () => viewModel.onFirstInteraction(),
    onPointerMove: (worldPos, screenPos) => viewModel.onPointerMove(worldPos, screenPos),
    onUiAction: (action) => viewModel.onUiAction(action),
    onDraftBoardTap: (worldPos) => viewModel.onDraftBoardTap(worldPos),
    queryInteractiveRuler: () => viewModel.queryInteractiveRuler(),
    onAnchorDown: (anchorLocal) => viewModel.onAnchorDown(anchorLocal),
    onBendDrag: (params) => viewModel.onBendDrag(params),
    onEdgeSnapFire: (params) => viewModel.onEdgeSnapFire(params),
    onCancelCharge: () => viewModel.onCancelCharge()
  });

  window.addEventListener('keydown', (e) => {
    viewModel.onFirstInteraction();
    if (e.key === 'Tab') e.preventDefault();
    viewModel.handleKeyDown(e.key);
  });

  window.addEventListener('keyup', (e) => {
    viewModel.handleKeyUp(e.key);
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

    // バトル中のベストショットをリングバッファへ軽量サンプリング記録
    if (uiState.route === 'BATTLE' && uiState.activeModal === 'NONE' && uiState.turnPhase === 'SIMULATING') {
      gifExporter.captureFrameIfDue(canvas, dt);
    }

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

bootstrap();
