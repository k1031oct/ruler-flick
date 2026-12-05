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

  // スマホ・タブレット（指で操作する小さめの画面）は描画負荷を抑える：
  // 画素密度の上限 1.5、3D は最初から軽量モード、人物の段ボール合成は等倍で焼く
  const isMobile = (() => {
    try {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const ua = navigator.userAgent ?? '';
      const smallScreen = Math.min(window.screen?.width ?? 9999, window.screen?.height ?? 9999) < 900;
      return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (coarse && smallScreen);
    } catch {
      return false;
    }
  })();
  const dprCap = isMobile ? 1.5 : 2.5;
  if (isMobile) renderer.maxCardboardDpr = 1;

  const handleResize = (): void => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.resize(w, h, Math.min(dprCap, window.devicePixelRatio || 1));
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => handleResize());
    ro.observe(canvas);
  }
  handleResize();

  // 【2.5D】Three.js ワールドを遅延読み込み（?gfx=2d で従来の 2D 表示、?gfx=low で軽量モード、?gfx=high で高画質を強制）。
  // WebGL が使えない環境や読み込み失敗時は 2D 表示のまま動き続ける。
  const worldCanvas = document.getElementById('world-canvas') as HTMLCanvasElement | null;
  const gfxParam = new URLSearchParams(window.location?.search ?? '').get('gfx');
  if (worldCanvas && gfxParam !== '2d') {
    void import('./render/three/World3D')
      .then(({ World3D, DECAL_PPC, CHAR_TEX_W, CHAR_TEX_H }) => {
        if (!World3D.isSupported()) return;
        // ?gfx=high で強制的に高画質、?gfx=low またはスマホでは軽量モード
        const quality = gfxParam === 'high' ? 'high' : gfxParam === 'low' || isMobile ? 'low' : 'high';
        const world = new World3D(worldCanvas, quality);
        renderer.attachWorld3D(world, DECAL_PPC, CHAR_TEX_W, CHAR_TEX_H);
        handleResize();
      })
      .catch((err) => {
        console.warn('[RulerFlick] 3D 表示を初期化できなかったため 2D 表示で続行します', err);
        worldCanvas.style.display = 'none';
      });
  } else if (worldCanvas) {
    worldCanvas.style.display = 'none';
  }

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
      gifExporter.captureFrameIfDue(canvas, dt, undefined, renderer.world?.canvas ?? null);
    }

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

bootstrap();
