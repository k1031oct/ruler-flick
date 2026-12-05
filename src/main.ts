import { SoundEngine } from './core/SoundEngine';
import { SnapController } from './input/SnapController';
import { GifExporter } from './render/GifExporter';
import { installCanvasSafetyGuards, safeFrameDelta } from './render/CanvasSafety';
import { Renderer } from './render/Renderer';
import { PlayerProgressRepository } from './repository/PlayerProgressRepository';
import { RulePresetRepository } from './repository/RulePresetRepository';
import { RulerSpecRepository } from './repository/RulerSpecRepository';
import { StageEnvironmentRepository } from './repository/StageEnvironmentRepository';
import { GameBattleViewModel } from './viewmodel/GameBattleViewModel';

/**
 * RULER FLICK V2.5 エントリポイント（PCブラウザ / itch.io iframe / スマホ・タブレット / WebView2 共通）
 * ?replay=... URL 起動検知・iframe キーボードフォーカス・バックグラウンド静音・自動リサイズ統合
 */
function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('#game-canvas が見つかりません');
  }

  installCanvasSafetyGuards();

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

  // 開発サーバー時のみ：自動テスト・検証用に ViewModel を公開（本番ビルドでは除去される）
  if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
    (window as unknown as { __rulerFlickVm?: GameBattleViewModel }).__rulerFlickVm = viewModel;
    (window as unknown as { __rulerFlickRenderer?: Renderer }).__rulerFlickRenderer = renderer;
  }

  // URL パラメータ (?replay=...) による神プレイ共有再生の自動起動チェック
  if (typeof window !== 'undefined' && window.location?.search) {
    viewModel.tryStartFromReplayParam(window.location.search);
  }

  new SnapController(canvas, renderer, {
    onFirstInteraction: () => {
      try {
        window.focus();
        canvas.focus({ preventScroll: true });
      } catch {
        // ignore iframe focus restrictions
      }
      viewModel.onFirstInteraction();
    },
    onPointerMove: (worldPos, screenPos, isTouch) => viewModel.onPointerMove(worldPos, screenPos, isTouch),
    onUiAction: (action) => viewModel.onUiAction(action),
    onDraftBoardTap: (worldPos) => viewModel.onDraftBoardTap(worldPos),
    queryInteractiveRuler: (worldPos) => viewModel.queryInteractiveRuler(worldPos),
    onAnchorDown: (anchorLocal) => viewModel.onAnchorDown(anchorLocal),
    onBendDrag: (params) => viewModel.onBendDrag(params),
    onEdgeSnapFire: (params) => viewModel.onEdgeSnapFire(params),
    onCancelCharge: () => viewModel.onCancelCharge()
  });

  // iframe 埋め込み時の Space / 矢印キーによる親ページ勝手スクロールを防止
  const blockedScrollKeys = new Set(['Tab', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  window.addEventListener(
    'keydown',
    (e) => {
      viewModel.onFirstInteraction();
      if (blockedScrollKeys.has(e.key)) {
        e.preventDefault();
      }
      viewModel.handleKeyDown(e.key);
    },
    { passive: false }
  );

  window.addEventListener('keyup', (e) => {
    viewModel.handleKeyUp(e.key);
  });

  // ブラウザの別タブ移動・最小化時に教室環境音やスライド音を自動ミュート待機
  document.addEventListener('visibilitychange', () => {
    soundEngine.setPageHidden(document.hidden);
  });

  const handleResize = (): void => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.resize(w, h, window.devicePixelRatio || 1);
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => handleResize());
    ro.observe(canvas);
  }
  handleResize();

  let prevTime = performance.now();
  let renderErrorLogged = false;
  const loop = (now: number): void => {
    const dt = safeFrameDelta(now, prevTime);
    prevTime = Math.max(prevTime, now);

    const uiState = viewModel.update(dt);
    try {
      renderer.render(uiState, dt);
    } catch (err) {
      // 1フレームの描画例外でループ全体を止めない（暗転防止）
      const ctx2d = canvas.getContext('2d') as (CanvasRenderingContext2D & { reset?: () => void }) | null;
      if (ctx2d) {
        if (typeof ctx2d.reset === 'function') ctx2d.reset();
        else ctx2d.setTransform(1, 0, 0, 1, 0, 0);
      }
      if (!renderErrorLogged) {
        renderErrorLogged = true;
        console.error('[RulerFlick] render error (loop continues):', err);
      }
    }

    // バトル中のベストショットをリングバッファへ軽量サンプリング記録
    if (uiState.route === 'BATTLE' && uiState.activeModal === 'NONE' && uiState.turnPhase === 'SIMULATING') {
      gifExporter.captureFrameIfDue(canvas, dt);
    }

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

bootstrap();
