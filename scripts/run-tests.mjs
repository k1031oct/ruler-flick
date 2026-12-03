import assert from 'node:assert/strict';
import { createServer } from 'vite';

function createMockCanvas() {
  let textCalls = 0;
  const ctx = {
    get textCalls() {
      return textCalls;
    },
    resetTextCalls() {
      textCalls = 0;
    },
    save() {},
    restore() {},
    scale() {},
    translate() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    ellipse() {},
    quadraticCurveTo() {},
    rect() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fill() {},
    stroke() {},
    clip() {},
    setLineDash() {},
    drawImage() {},
    getImageData(_x, _y, w, h) {
      return { data: new Uint8ClampedArray(w * h * 4) };
    },
    measureText(str) {
      return { width: String(str).length * 8 };
    },
    fillText() {
      textCalls++;
    },
    strokeText() {
      textCalls++;
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    }
  };
  return {
    width: 1280,
    height: 760,
    clientWidth: 1280,
    clientHeight: 760,
    addEventListener() {},
    setPointerCapture() {},
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1280, height: 760 };
    },
    getContext() {
      return ctx;
    },
    _ctx: ctx
  };
}

let lastClipboard = '';
let lastOpenedUrl = '';

globalThis.document = {
  hidden: false,
  createElement(tag) {
    if (tag === 'canvas') return createMockCanvas();
    if (tag === 'a') return { click() {}, remove() {} };
    return {};
  },
  body: { appendChild() {} },
  addEventListener() {}
};
globalThis.localStorage = (() => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };
})();
Object.defineProperty(globalThis, 'navigator', {
  value: {
    clipboard: {
      writeText: async (txt) => {
        lastClipboard = txt;
      }
    }
  },
  configurable: true
});
globalThis.window = {
  location: { origin: 'https://k1031oct.itch.io', pathname: '/ruler-flick', search: '' },
  addEventListener() {},
  open(url) {
    lastOpenedUrl = url;
    return {};
  }
};

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });

try {
  const { setEditionOverrideForTest, DOWNLOAD_EDITION_URL } = await vite.ssrLoadModule('/src/data/EditionConfig.ts');
  const { StageEnvironmentRepository } = await vite.ssrLoadModule('/src/repository/StageEnvironmentRepository.ts');
  const { RulerSpecRepository } = await vite.ssrLoadModule('/src/repository/RulerSpecRepository.ts');
  const { PlayerProgressRepository } = await vite.ssrLoadModule('/src/repository/PlayerProgressRepository.ts');
  const { RulePresetRepository } = await vite.ssrLoadModule('/src/repository/RulePresetRepository.ts');
  const { SoundEngine } = await vite.ssrLoadModule('/src/core/SoundEngine.ts');
  const { GifExporter } = await vite.ssrLoadModule('/src/render/GifExporter.ts');
  const { GameBattleViewModel } = await vite.ssrLoadModule('/src/viewmodel/GameBattleViewModel.ts');
  const { Renderer } = await vite.ssrLoadModule('/src/render/Renderer.ts');
  const { TutorialOverlay } = await vite.ssrLoadModule('/src/screens/TutorialOverlay.ts');
  const { SERIES_COLORS } = await vite.ssrLoadModule('/src/ui/SeriesShell.ts');

  // 0. シリーズ共通カラーパレット整合性チェック
  assert.equal(SERIES_COLORS.bgPrimary, '#1B2A24', '黒板スレート背景色 #1B2A24 一致');
  assert.equal(SERIES_COLORS.accentPrimary, '#F2B705', '黄チョーク #F2B705 一致');
  assert.equal(SERIES_COLORS.accentDanger, '#E05A47', '赤ペン朱色 #E05A47 一致');
  assert.equal(SERIES_COLORS.accentPhysics, '#4CC9F0', '水色チョーク #4CC9F0 一致');

  setEditionOverrideForTest('FULL');
  const stageRepo = new StageEnvironmentRepository();
  const rulerRepo = new RulerSpecRepository();
  const progressRepo = new PlayerProgressRepository(stageRepo.getTotalStages());
  const ruleRepo = new RulePresetRepository();
  const sound = new SoundEngine();
  const gifExporter = new GifExporter();
  const vm = new GameBattleViewModel(stageRepo, rulerRepo, progressRepo, ruleRepo, sound, gifExporter);

  const canvas = createMockCanvas();
  const renderer = new Renderer(canvas, (id) => stageRepo.getNpc(id));
  renderer.resize(1280, 760, 1);

  // 1. 全25ステージ＆全32種データ不変検証
  const st0 = vm.update(1 / 60);
  assert.equal(st0.catalogRulers.length, 11);
  assert.equal(st0.catalogSkins.length, 7);
  assert.equal(st0.catalogPencils.length, 7);
  assert.equal(st0.catalogCaps.length, 7);
  assert.equal(st0.allStages.length, 25);

  // 2. ノンバーバル（文字ゼロ）原則の厳密検証
  const tut = new TutorialOverlay();
  const tutCanvas = createMockCanvas();
  for (const tab of ['CONTROLS', 'PHENOMENA']) {
    vm.onUiAction({ type: 'OPEN_MODAL', modal: 'TUTORIAL' });
    vm.onUiAction({ type: 'SET_TUTORIAL_TAB', tab });
    const st = vm.update(1 / 60);
    tutCanvas._ctx.resetTextCalls();
    tut.drawModal(tutCanvas._ctx, st, 1280, 760, 1.5, () => {});
    assert.equal(tutCanvas._ctx.textCalls, 0, `TutorialOverlay(${tab})の文字描画は完全0回であること`);
  }
  vm.onUiAction({ type: 'CLOSE_MODAL' });

  // 3. 上下重なり時の即静止＆ゼロ遅延入力受付検証
  ruleRepo.updateRules('VERSUS', { draftEnabled: false });
  vm.startVersusBattle('HOTSEAT_PC', 7777, 1);
  const world = vm['physicsWorld'];
  world.rulers[0].body.position.set(0, 0, world.rulers[0].spec.thickness * 0.5);
  world.rulers[1].body.position.set(0, 0, world.rulers[0].spec.thickness + world.rulers[1].spec.thickness * 0.5 + 0.02);
  world.rulers[0].body.velocity.set(0.1, 0.1, 0);
  world.rulers[1].body.velocity.set(-0.1, 0.1, -0.4);
  vm['turnPhase'] = 'SIMULATING';
  vm['activeActor'] = 'P2';

  let framesUntilAim = -1;
  for (let f = 1; f <= 25; f++) {
    const st = vm.update(1 / 60);
    if (st.turnPhase === 'AIM') {
      framesUntilAim = f;
      assert.ok(vm.queryInteractiveRuler()?.canInteract);
      break;
    }
  }
  assert.ok(framesUntilAim > 0 && framesUntilAim <= 16, `重なり静止フレーム数: ${framesUntilAim}`);

  // 4. 赤ペン花丸採点リザルトモーダル描画 ＆ SeriesShareKit (URL共有・GIF保存・Xポスト) 検証
  vm['turnPhase'] = 'MATCH_RESULT';
  vm['matchWinner'] = 'P1';
  renderer.render(vm.update(1 / 60), 1 / 60);

  // 5. WEB_TRIAL (WEB試遊版) での GIF/URL/X 開放 ＆ 本編機能ロック検証
  setEditionOverrideForTest('WEB_TRIAL');
  const vmTrial = new GameBattleViewModel(
    stageRepo,
    rulerRepo,
    new PlayerProgressRepository(stageRepo.getTotalStages()),
    new RulePresetRepository(),
    sound,
    gifExporter
  );
  vmTrial.onUiAction({ type: 'CLOSE_MODAL' });
  gifExporter.captureFrameIfDue(canvas, 0.2, 'RULER FLICK [01/06]');

  // WEB試遊版でも GIF保存・URL共有・Xポストがロックされず動作すること！
  vmTrial.onUiAction({ type: 'SHARE_REPLAY_URL' });
  assert.ok(lastClipboard.includes('k1031oct.itch.io/ruler-flick'), 'URL COPIED 確認');
  assert.equal(vmTrial.update(1 / 60).statusToast?.text, 'URL COPIED!', '黒板チョーク通知 URL COPIED! 一致');

  vmTrial.onUiAction({ type: 'EXPORT_BEST_GIF' });
  const gifState = vmTrial.update(1 / 60);
  assert.notEqual(gifState.activeModal, 'UPGRADE_DL', 'WEB試遊版でもGIF保存はロックされないこと');
  assert.ok(gifState.statusToast?.text.startsWith('GIF SAVED!'), '黒板枠透かし入りGIF保存成功');

  lastOpenedUrl = '';
  vmTrial.onUiAction({ type: 'SHARE_TO_X' });
  assert.ok(lastOpenedUrl.startsWith('https://twitter.com/intent/tweet'), 'Xシェアインテント起動確認');

  // Stage 6 選択時は無料本編DL案内モーダルが開くこと
  vmTrial.onUiAction({ type: 'SELECT_SOLO_STAGE', stageNumber: 6 });
  assert.equal(vmTrial.update(1 / 60).activeModal, 'UPGRADE_DL', 'Stage 6 は本編案内モーダルへ誘導');
  renderer.render(vmTrial.update(1 / 60), 1 / 60);

  lastOpenedUrl = '';
  vmTrial.onUiAction({ type: 'OPEN_DOWNLOAD_URL' });
  assert.equal(lastOpenedUrl, DOWNLOAD_EDITION_URL, 'ストアの無料本編DLセクションへ遷移');

  console.log(`ALL V2.6 SERIES DESIGN & SHARE KIT TESTS PASSED! (Settle frames: ${framesUntilAim})`);
} finally {
  await vite.close();
}
