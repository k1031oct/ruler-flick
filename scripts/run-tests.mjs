import assert from 'node:assert/strict';
import { createServer } from 'vite';

/** 先攻・後攻ルーレットを飛ばして P1 先攻で始める（既存テストは P1 先攻前提） */
function skipTurnRoulette(vm) {
  if (vm['turnPhase'] !== 'TURN_ROULETTE') return;
  vm['roulette'] = null;
  vm['matchFirstActor'] = 'P1';
  vm['beginFirstTurn']('P1');
}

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
    bezierCurveTo() {},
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
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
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
  const { setEditionOverrideForTest, DOWNLOAD_EDITION_URL, RULER_FLICK_STORE_BRIDGE } = await vite.ssrLoadModule(
    '/src/data/EditionConfig.ts'
  );
  const { buildSeriesStorageKey } = await vite.ssrLoadModule('/src/store/SeriesProfileStore.ts');
  const { PlayerProfileStore } = await vite.ssrLoadModule('/src/state/PlayerProfileStore.ts');
  const { DailyChallengeEngine } = await vite.ssrLoadModule('/src/core/DailyChallengeEngine.ts');
  const { SeriesAudioKit } = await vite.ssrLoadModule('/src/audio/SeriesAudioKit.ts');
  const { CatalogShopModal } = await vite.ssrLoadModule('/src/ui/CatalogShopModal.ts');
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

  // 0.5. V2.7 共通基盤モジュール検証 (SeriesProfileStore / DailyChallengeEngine / SeriesAudioKit / CatalogShopModal)
  assert.equal(buildSeriesStorageKey('ruler-flick'), '4d_series_ruler-flick_save', '名前空間キー一致');
  globalThis.localStorage.clear();
  globalThis.localStorage.setItem(
    'ruler_flick_master_profile_v2',
    JSON.stringify({
      points: 777,
      unlockedStage: 9,
      clearedStages: [1, 2, 3],
      ownedRulers: ['acrylic_15cm', 'bamboo_30cm']
    })
  );
  const migratedProfile = new PlayerProfileStore(25);
  assert.equal(migratedProfile.getSeriesStore().storageKey, '4d_series_ruler-flick_save');
  assert.equal(migratedProfile.getState().points, 777, '旧セーブからのPT自動引き継ぎ確認');
  assert.equal(migratedProfile.getState().unlockedStage, 9, '旧セーブからの解放ステージ引き継ぎ確認');
  assert.ok(
    globalThis.localStorage.getItem('4d_series_ruler-flick_save')?.includes('777'),
    '新名前空間キーへの永続化確認'
  );
  globalThis.localStorage.clear();

  // DailyChallengeEngine の決定論的シード＆挑戦状URL往復検証
  const dailyA = DailyChallengeEngine.getDailyChallenge({
    gameId: 'ruler-flick',
    maxSelectableStage: 5,
    dateKey: '2026-12-03'
  });
  const dailyB = DailyChallengeEngine.getDailyChallenge({
    gameId: 'ruler-flick',
    maxSelectableStage: 5,
    dateKey: '2026-12-03'
  });
  assert.deepEqual(dailyA, dailyB, '同一日付・同一gameIdで完全決定論的に一致すること');
  assert.ok(dailyA.stageNumber >= 1 && dailyA.stageNumber <= 5, 'WEB上限ステージ内に収まること');
  const challengeUrl = DailyChallengeEngine.buildChallengeUrl({
    baseStoreUrl: 'https://k1031oct.itch.io/ruler-flick',
    seed: dailyA.seed,
    stageNumber: dailyA.stageNumber,
    targetTurns: dailyA.targetTurns,
    dailyDateKey: dailyA.dateKey
  });
  const parsedChallenge = DailyChallengeEngine.parseChallengeQuery(new URL(challengeUrl).search);
  assert.equal(parsedChallenge?.seed, dailyA.seed, '挑戦状URLのseed往復一致');
  assert.equal(parsedChallenge?.stageNumber, dailyA.stageNumber, '挑戦状URLのstage往復一致');
  assert.equal(parsedChallenge?.targetTurns, dailyA.targetTurns, '挑戦状URLのtarget往復一致');
  assert.equal(parsedChallenge?.dailyDateKey, '2026-12-03', '挑戦状URLのdaily日付一致');

  // SeriesAudioKit (AudioContext未接続でも安全にノーオペ動作し、モック接続時も例外ゼロであること)
  const audioKit = new SeriesAudioKit();
  audioKit.playMaterialHit('paper', 0.8);
  audioKit.playHanamaruStamp();
  audioKit.playComboScale(3);
  audioKit.playLimitGaugeWarning(0.95);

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

  // CatalogShopModal の単体描画検証
  CatalogShopModal.draw(canvas._ctx, {
    vw: 1280,
    vh: 760,
    headerTitle: '購買部カタログ',
    rankLabel: '初段',
    points: 500,
    isWebDemo: true,
    demoUpgradeReason: '全32種解放',
    activeCategory: 'RULERS',
    tabs: [{ category: 'RULERS', label: '定規', accent: SERIES_COLORS.accentPrimary }],
    items: [
      {
        id: 'acrylic_15cm',
        title: '15cmアクリル定規',
        pricePt: 0,
        owned: true,
        equipped: true,
        isDemoLocked: false,
        swatchColor: '#4CC9F0',
        description: '標準的な透明定規'
      }
    ],
    makeTabAction: (cat) => ({ type: 'SET_SHOP_CATEGORY', category: cat }),
    makeItemAction: (cat, itemId) => ({ type: 'BUY_OR_EQUIP', category: cat, itemId }),
    registerHit: () => {}
  });

  // 1. 全25ステージ＆全32種データ不変検証
  const st0 = vm.update(1 / 60);
  assert.equal(st0.catalogRulers.length, 11);
  assert.equal(st0.catalogSkins.length, 7);
  assert.equal(st0.catalogPencils.length, 7);
  assert.equal(st0.catalogCaps.length, 7);
  assert.equal(st0.allStages.length, 25);

  // 1.5. 挑戦状URL (`?seed=...&stage=...&target=...`) ＆ 本日の課題 (`START_DAILY_CHALLENGE`) 起動検証
  const startedChallenge = vm.tryStartFromReplayParam('?seed=12345&stage=2&target=3');
  assert.equal(startedChallenge, true, '?seed= クエリから直接ステージ起動成功');
  assert.equal(vm.update(1 / 60).route, 'BATTLE', '挑戦状URL起動時はBATTLE画面へ遷移');
  vm.onUiAction({ type: 'NAVIGATE', route: 'HOME' });
  vm.onUiAction({ type: 'START_DAILY_CHALLENGE' });
  assert.equal(vm.update(1 / 60).route, 'BATTLE', '本日の課題ボタンからBATTLE画面へ遷移');
  vm.onUiAction({ type: 'NAVIGATE', route: 'HOME' });

  // 2. ノンバーバル（文字ゼロ）原則の厳密検証（操作・現象の図解タブ。V3.4 の「流れ」タブは文章で説明する）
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
  skipTurnRoulette(vm);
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

  // 5. WEB_TRIAL (WEB試遊版) での GIF/URL/X 開放 ＆ 本編機能ロック・Donate導線検証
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
  assert.equal(lastOpenedUrl, DOWNLOAD_EDITION_URL, 'ストアの無料本編DLセクション (#download) へ遷移');

  lastOpenedUrl = '';
  vmTrial.onUiAction({ type: 'OPEN_DONATE_URL' });
  assert.equal(lastOpenedUrl, RULER_FLICK_STORE_BRIDGE.getDonateSupportUrl(), 'ストアの応援寄付ページ (/purchase) へ遷移');

  // =====================================================================
  // V3.0 ZERO-G & KING'S GUARD 回帰テスト
  // =====================================================================
  const { clampRadius, safeFrameDelta } = await vite.ssrLoadModule('/src/render/CanvasSafety.ts');
  const { resolvePlayableBaseUrl, SeriesShareKit, RULER_FLICK_SHARE_CONFIG } = await vite.ssrLoadModule('/src/share/SeriesShareKit.ts');
  const { RulePresetStore, DEFAULT_STANDARD_RULE } = await vite.ssrLoadModule('/src/state/RulePresetStore.ts');
  const { ReplayEngine } = await vite.ssrLoadModule('/src/core/ReplayEngine.ts');
  const { StrainField } = await vite.ssrLoadModule('/src/core/StrainField.ts');
  const { PhysicsWorld } = await vite.ssrLoadModule('/src/core/PhysicsWorld.ts');
  const { SpatialPacketGrid } = await vite.ssrLoadModule('/src/core/SpatialPacketGrid.ts');
  const { KING_ERASER_SPEC, resolveKingEraserVisual } = await vite.ssrLoadModule('/src/data/StationeryCatalog.ts');
  const { pickLiveReaction } = await vite.ssrLoadModule('/src/data/LiveReactionLines.ts');

  // V3-1. 描画ループ停止（arcTo 負半径 IndexSizeError）対策
  assert.equal(clampRadius(-0.202886), 0, '負の半径は0にクランプ');
  assert.equal(clampRadius(Number.NaN), 0, 'NaN半径は0');
  assert.equal(safeFrameDelta(1000, 1009), 0, '初回rAFで now < prev でも dt は負にならない');
  assert.equal(safeFrameDelta(0, -5000), 0.1, 'タブ復帰時の巨大dtは0.1sに制限');
  {
    const negCanvas = createMockCanvas();
    let negativeRadiusCalls = 0;
    negCanvas._ctx.arcTo = (_a, _b, _c, _d, r) => {
      if (r < 0) negativeRadiusCalls++;
    };
    negCanvas._ctx.arc = (_x, _y, r) => {
      if (r < 0) negativeRadiusCalls++;
    };
    vm.onUiAction({ type: 'OPEN_MODAL', modal: 'TUTORIAL' });
    vm.onUiAction({ type: 'SET_TUTORIAL_TAB', tab: 'CONTROLS' });
    const tst = vm.update(1 / 60);
    for (const clock of [-0.0095, -1.3, 0, 2.1]) {
      tut.drawModal(negCanvas._ctx, tst, 1920, 540, clock, () => {});
    }
    vm.onUiAction({ type: 'CLOSE_MODAL' });
    assert.equal(negativeRadiusCalls, 0, '負のclock（初回フレーム）でも負半径の arc/arcTo を呼ばない');
    // Renderer に負の dt を渡しても例外にならない
    const wideRenderer = new Renderer(negCanvas, (id) => stageRepo.getNpc(id));
    wideRenderer.resize(1920, 540, 1);
    wideRenderer.render(vm.update(1 / 60), -0.009);
    assert.equal(negativeRadiusCalls, 0, 'Renderer に負のdtを渡しても負半径なし');
  }

  // V3-2. 共有URL修正（itch.io ストアページはクエリをiframeへ転送しない）
  const STORE = 'https://k1031oct.itch.io/ruler-flick';
  assert.deepEqual(
    resolvePlayableBaseUrl(STORE, { protocol: 'https:', hostname: 'html-classic.itch.zone', origin: 'https://html-classic.itch.zone', pathname: '/html/123/index.html' }),
    { baseUrl: 'https://html-classic.itch.zone/html/123/index.html', paramsReachGame: true },
    'itch.io 埋め込みフレーム内では直接プレイできるURLを使う'
  );
  assert.equal(
    resolvePlayableBaseUrl(STORE, { protocol: 'https:', hostname: 'k1031oct.itch.io', origin: 'https://k1031oct.itch.io', pathname: '/ruler-flick' }).paramsReachGame,
    false,
    'ストアページURLはパラメータが届かない扱い'
  );
  assert.equal(
    resolvePlayableBaseUrl(STORE, { protocol: 'https:', hostname: 'app.rulerflick.local', origin: 'https://app.rulerflick.local', pathname: '/index.html' }).baseUrl,
    STORE,
    'デスクトップ版(WebView2仮想ホスト)はストアURLへフォールバック'
  );
  assert.ok(!JSON.stringify(RULER_FLICK_SHARE_CONFIG).includes('pathforest'), '誤ったitch.ioユーザー名を含まない');
  {
    const re = new ReplayEngine();
    re.beginRecording({ seed: 99, stageNumber: 2, rules: DEFAULT_STANDARD_RULE, p1Loadout: vm['progressRepo'].getActiveLoadout(), p2Loadout: vm['progressRepo'].getActiveLoadout(), drafts: [] });
    re.recordShot({ actor: 'P1', anchorLocal: { x: 1, y: 0 }, launchDirWorld: { x: 0, y: 1 }, chargePower: 0.7, pieceId: 'king_p1' });
    const kit = new SeriesShareKit(RULER_FLICK_SHARE_CONFIG, re);
    const share = kit.resolveReplayShare({ protocol: 'https:', hostname: 'html-classic.itch.zone', origin: 'https://html-classic.itch.zone', pathname: '/html/123/index.html' });
    assert.equal(share.isReplayLink, true);
    assert.ok(share.url.startsWith('https://html-classic.itch.zone/html/123/index.html?replay='), 'リプレイ付き直接プレイURL');
    const parsed = ReplayEngine.parseFromParam(new URL(share.url).search);
    assert.equal(parsed?.shots[0].pieceId, 'king_p1', '王様を弾いたショットの駒IDがURL往復で保持される');
    const desktopShare = kit.resolveReplayShare({ protocol: 'https:', hostname: 'app.rulerflick.local', origin: 'https://app.rulerflick.local', pathname: '/index.html' });
    assert.equal(desktopShare.url, STORE, 'デスクトップ版は壊れたリンクではなくストアURLを共有');
  }

  // V3-3. ルールコード RF3（無重力・王様護衛）と RF2 後方互換
  const kgRule = { ...DEFAULT_STANDARD_RULE, zeroGMode: 'ALWAYS', matchRule: 'KINGS_GUARD' };
  const code3 = RulePresetStore.encodeRuleCode(kgRule);
  assert.ok(code3.startsWith('RF3-') && code3.endsWith('-2-1'), `RF3コード: ${code3}`);
  assert.deepEqual(RulePresetStore.decodeRuleCode(code3), kgRule, 'RF3 往復一致');
  const legacy = RulePresetStore.decodeRuleCode('RF2-1F-1-0-0-10');
  assert.equal(legacy?.zeroGMode, 'OFF', '旧RF2コードは無重力OFF（旧リプレイ再現性）');
  assert.equal(legacy?.matchRule, 'STANDARD');

  // V3-4. 空間歪み場：圧縮波の運動量保存 ＆ 密度結合 α
  {
    const field = new StrainField(40, 30, () => 0.3);
    field.releasePulse('b1', { x: 4, y: 0 }, { x: 0, y: 1 }, 100, 10);
    let sumY = 0;
    let sumZ = 0;
    for (let i = 0; i < 64 && field.hasActivePulses(); i++) {
      for (const t of field.transferPulses(() => ({ x: 0, y: 0 }))) {
        sumY += t.impulse.y;
        sumZ += t.impulse.z;
      }
    }
    assert.ok(!field.hasActivePulses(), '圧縮波は有限ステップで受け渡し完了');
    assert.ok(Math.abs(sumY - 100) < 1e-6, `物体に届く運動量が入力と一致 (${sumY})`);
    assert.ok(Math.abs(sumZ - 10) < 1e-6, 'ホップ成分も保存');
    assert.ok(StrainField.strainPotential({ x: 0, y: 0 }, { x: 3, y: 4 }) === 12.5, 'U = ½k|Δx|²');
  }

  // V3-5. 無重力タイム（浮遊・外周バリア・重力復帰ショック）
  {
    const st = stageRepo.getStageConfig(1);
    const grid = new SpatialPacketGrid(st);
    const w = new PhysicsWorld(st, grid);
    const spec = rulerRepo.getVisualRuler('acrylic_15cm', 'skin_clear_blue', 'P1');
    w.addRuler('ruler_p1', 'P1', spec, { x: 0, y: -10 }, 0);
    w.addRuler('king_p1', 'P1', resolveKingEraserVisual('P1'), { x: 10, y: -10 }, 0);
    assert.ok(w.densityCouplingAlpha(spec) < 0.05, '定規の密度結合αは極小（他者の風圧では動かない）');
    w.enterZeroGravity();
    for (let i = 0; i < 40; i++) w.stepFixed();
    assert.ok(w.rulers[0].body.position.z > spec.thickness * 0.5 + 0.7, `無重力で定規が浮き上がる (z=${w.rulers[0].body.position.z.toFixed(2)})`);
    w.applyEdgeSnapImpulse('ruler_p1', { x: 0, y: 0 }, { x: 1, y: 0 }, 1.0);
    let bounces = 0;
    for (let i = 0; i < 300; i++) bounces += w.stepFixed().barrierBounces.length;
    assert.ok(bounces > 0, '外周バリアで反射する');
    assert.ok(!w.rulers[0].isFallen, '無重力タイム中はバリアで場外に出ない');
    w.exitZeroGravity();
    assert.equal(w.world.gravity.z, -98, '重力復帰');
    for (let i = 0; i < 120; i++) w.stepFixed();
    assert.ok(w.rulers[1].body.position.z < KING_ERASER_SPEC.thickness + 0.3, `重力復帰で王様消しゴムも机へ叩きつけられる (z=${w.rulers[1].body.position.z.toFixed(2)}, fallen=${w.rulers[1].isFallen})`);
    assert.equal(KING_ERASER_SPEC.mass, 3.5, '王様消しゴムは通常定規の約3.5倍の質量');
  }

  // V3-6. 王様護衛（KING'S GUARD）：王様を落としたら即勝利 ＆ AIの防衛/狙撃
  setEditionOverrideForTest('FULL');
  {
    const kgRuleRepo = new RulePresetRepository();
    kgRuleRepo.updateRules('SOLO', { draftEnabled: false, matchRule: 'KINGS_GUARD', zeroGMode: 'OFF', roundsToWin: 1 });
    const kvm = new GameBattleViewModel(stageRepo, rulerRepo, new PlayerProgressRepository(stageRepo.getTotalStages()), kgRuleRepo, sound, gifExporter);
    kvm.onUiAction({ type: 'CLOSE_MODAL' });
    kvm.startSoloBattle(3, 2468);
  skipTurnRoulette(kvm);
    const ks = kvm.update(1 / 60);
    assert.equal(ks.matchRule, 'KINGS_GUARD');
    assert.equal(ks.rulers.filter((r) => r.isKing).length, 2, '双方に王様消しゴム');
    assert.ok(ks.liveSpeech && ks.liveSpeech.text.length > 0, '試合開始時のライブ発言');
    // 王様をクリックすると操作対象が王様になる
    const kingP1 = kvm['physicsWorld'].rulers.find((r) => r.id === 'king_p1');
    const q = kvm.queryInteractiveRuler({ x: kingP1.body.position.x, y: kingP1.body.position.y });
    assert.equal(q?.spec.isKingEraser, true, '自軍の王様を直接選んで弾ける');
    // AI：自軍王様が端にいると緊急回避
    const kingP2 = kvm['physicsWorld'].rulers.find((r) => r.id === 'king_p2');
    kingP2.body.position.set(0, kvm['stageConfig'].deskHeight * 0.5 - 2.5, kingP2.body.position.z);
    const plan = kvm['aiController'].computeKingsGuardShot(
      { ruler: kvm['findPiece']('P2', 'RULER'), king: kingP2 },
      { ruler: kvm['findPiece']('P1', 'RULER'), king: kingP1 },
      [],
      kvm['packetGrid'],
      kvm['stageConfig'],
      'fortress',
      new (await vite.ssrLoadModule('/src/core/PRNG.ts')).PRNG(7)
    );
    assert.equal(plan?.intent, 'EVADE', '王様ピンチ時は王様自身を弾いて緊急回避');
    assert.equal(plan?.pieceId, 'king_p2');
    // 相手の王様を机から落とす → 即勝利
    kingP2.body.position.set(0, kvm['stageConfig'].deskHeight * 0.5 + 6, -3);
    kingP2.isFallen = true;
    kvm['turnPhase'] = 'SIMULATING';
    let winner = null;
    for (let f = 0; f < 120; f++) {
      const s2 = kvm.update(1 / 60);
      if (s2.turnPhase === 'MATCH_RESULT') {
        winner = s2.matchWinner;
        break;
      }
    }
    assert.equal(winner, 'P1', '相手の王様を落とした側が即勝利');
  }

  // V3-7. 無重力タイムのターン進行（EVENT: 3ターンごとに2ターン → 重力復帰ショック）
  {
    const zRuleRepo = new RulePresetRepository();
    zRuleRepo.updateRules('VERSUS', { draftEnabled: false, matchRule: 'STANDARD', zeroGMode: 'EVENT' });
    const zvm = new GameBattleViewModel(stageRepo, rulerRepo, new PlayerProgressRepository(stageRepo.getTotalStages()), zRuleRepo, sound, gifExporter);
    zvm.onUiAction({ type: 'CLOSE_MODAL' });
    zvm.startVersusBattle('HOTSEAT_PC', 1357, 6);
  skipTurnRoulette(zvm);
    const seen = { zeroG: false, shock: false };
    for (let turn = 0; turn < 8; turn++) {
      const st = zvm.update(1 / 60);
      if (st.turnPhase === 'MATCH_RESULT') break;
      zvm['executeActorShot'](st.activeActor, { x: 0, y: 0 }, { x: 1, y: 0 }, 0.08, false);
      for (let f = 0; f < 600; f++) {
        const s3 = zvm.update(1 / 60);
        if (s3.zeroG.active) seen.zeroG = true;
        if (s3.zeroG.shockwaveProgress >= 0) seen.shock = true;
        if (s3.turnPhase === 'AIM' || s3.turnPhase === 'MATCH_RESULT') break;
      }
    }
    assert.ok(seen.zeroG, '3ターン経過で無重力タイムが発動');
    assert.ok(seen.shock, '無重力2ターン後に重力復帰ショックが発生');
  }

  // V3.3 先攻・後攻ルーレット：開始時に回すボタン待ち → 止まった扇形が先攻 → 2ラウンド目は交互
  {
    const rRuleRepo = new RulePresetRepository();
    rRuleRepo.updateRules('VERSUS', { draftEnabled: false, matchRule: 'STANDARD', zeroGMode: 'OFF', roundsToWin: 2 });
    const firsts = new Set();
    for (const seed of [11, 12, 13, 14, 15, 16, 17, 18]) {
      const rvm = new GameBattleViewModel(stageRepo, rulerRepo, new PlayerProgressRepository(stageRepo.getTotalStages()), rRuleRepo, sound, gifExporter);
      rvm.onUiAction({ type: 'CLOSE_MODAL' });
      rvm.startVersusBattle('HOTSEAT_PC', seed, 6);
      let st = rvm.update(1 / 60);
      assert.equal(st.turnPhase, 'TURN_ROULETTE', '試合開始時はルーレット待ち');
      assert.equal(st.turnRoulette?.phase, 'READY');
      for (let f = 0; f < 30; f++) st = rvm.update(1 / 60);
      assert.equal(st.turnPhase, 'TURN_ROULETTE', '回すまで試合は始まらない');
      rvm.onUiAction({ type: 'SPIN_TURN_ROULETTE' });
      let result = null;
      for (let f = 0; f < 60 * 8; f++) {
        st = rvm.update(1 / 60);
        if (st.turnRoulette?.phase === 'RESULT' && !result) {
          result = st.turnRoulette;
          // 鉛筆（真上）の下の扇形が結果と一致している
          const sa = (Math.PI * 2) / result.sectorCount;
          const local = (((-Math.PI / 2 - result.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const sector = Math.floor(local / sa);
          assert.equal(sector % 2 === 0 ? 'P1' : 'P2', result.first, '鉛筆が刺している扇形が先攻');
        }
        if (st.turnPhase !== 'TURN_ROULETTE') break;
      }
      assert.ok(result, 'ルーレットが止まって結果が出る');
      assert.equal(st.turnPhase, 'AIM');
      assert.equal(st.activeActor, result.first, '結果の側から手番が始まる');
      firsts.add(result.first);
      // 2ラウンド目は交互
      rvm['versusManager'].p1Score = 1;
      rvm['initRoundOrDraft']();
      st = rvm.update(1 / 60);
      assert.equal(st.turnPhase, 'AIM', '2ラウンド目はルーレットなし');
      assert.equal(st.activeActor, result.first === 'P1' ? 'P2' : 'P1', '2ラウンド目は先攻が入れ替わる');
    }
    assert.equal(firsts.size, 2, 'シードによって先攻・後攻どちらも出る');
  }

  // V3-8. ライブ発言カタログ & ウィザード
  assert.ok(pickLiveReaction('tank_boss', 'KING_PINCH', 3).text.length > 0);
  {
    const wvm = new GameBattleViewModel(stageRepo, rulerRepo, new PlayerProgressRepository(stageRepo.getTotalStages()), new RulePresetRepository(), sound, gifExporter);
    wvm.onUiAction({ type: 'CLOSE_MODAL' });
    wvm.onUiAction({ type: 'OPEN_MODE_WIZARD' });
    assert.equal(wvm.update(1 / 60).modeWizard.open, true);
    wvm.onUiAction({ type: 'WIZARD_PICK_PLAYERS', players: 'SOLO' });
    assert.equal(wvm.update(1 / 60).modeWizard.step, 1);
    wvm.onUiAction({ type: 'WIZARD_PICK_RULE', rule: 'KINGS_GUARD' });
    const ws = wvm.update(1 / 60);
    assert.equal(ws.route, 'SOLO_SELECT', 'ウィザード完了でステージ選択へ');
    assert.equal(ws.soloRules.matchRule, 'KINGS_GUARD', '選んだルールが反映される');
    renderer.render(ws, 1 / 60);
  }

  // V3.1 グラフィック強化：共通 FX モジュール（キャラリグ・パーティクル）とスローモーション
  {
    const { FaceRig, resolveCharacterStyle } = await vite.ssrLoadModule('/src/render/fx/CharacterRig.ts');
    const { ParticleField } = await vite.ssrLoadModule('/src/render/fx/ParticleFx.ts');
    const rig = new FaceRig();
    let blinked = false;
    let talked = false;
    for (let f = 0; f < 60 * 8; f++) {
      rig.update(1 / 60, { mood: null, speechText: 'ノート見せてくれたら手加減してやるよ', speechAgeSec: (f % 120) / 60, lookDir: { x: 1, y: 1 }, thinking: false }, 'calm');
      if (rig.blink > 0.5) blinked = true;
      if (rig.mouthOpen > 0.2) talked = true;
    }
    assert.ok(blinked, 'FaceRig: 自動でまばたきする');
    assert.ok(talked, 'FaceRig: 発言テキストに合わせて口パクする');
    rig.update(1 / 60, { mood: 'shock', speechText: null, speechAgeSec: -1, lookDir: null, thinking: false }, 'calm');
    assert.equal(rig.mood, 'shock');
    assert.ok(rig.startle > 0.9, '驚き表情でビクッと跳ねる');
    const kenta = resolveCharacterStyle('npc_rookie', 'balanced', { bgHex: '#3b82f6', hairHex: '#4b3621', expression: 'grin' });
    const rep = resolveCharacterStyle('npc_class_rep', 'fortress', { bgHex: '#10b981', hairHex: '#1e293b', hasGlasses: true, expression: 'calm' });
    assert.notEqual(kenta.hair, rep.hair, '性格ごとに髪型が違う');
    assert.notEqual(rep.glasses, 'none', '委員長はメガネ');
    const field = new ParticleField(64, 1);
    for (let i = 0; i < 20; i++) field.burstImpact(100, 100, 1, 1);
    assert.ok(field.activeCount <= 64, 'パーティクルは上限数を超えない');
    for (let i = 0; i < 400; i++) field.update(1 / 60);
    assert.equal(field.activeCount, 0, 'パーティクルは寿命で消える');

    // 決着でスローモーションが発動し、その後リザルトへ進む
    const svm = new GameBattleViewModel(stageRepo, rulerRepo, new PlayerProgressRepository(stageRepo.getTotalStages()), new RulePresetRepository(), sound, gifExporter);
    svm.onUiAction({ type: 'CLOSE_MODAL' });
    svm.startSoloBattle(1, 4242);
  skipTurnRoulette(svm);
    svm.onUiAction({ type: 'CLOSE_MODAL' });
    for (const r of svm['physicsWorld'].rulers) {
      if (r.owner !== 'P1') {
        r.body.position.set(0, svm['stageConfig'].deskHeight * 0.5 + 6, -3);
        r.isFallen = true;
      }
    }
    svm['turnPhase'] = 'SIMULATING';
    let sawSlow = false;
    let reachedResult = false;
    for (let f = 0; f < 240; f++) {
      const st = svm.update(1 / 60);
      if (st.slowMo > 0.5) sawSlow = true;
      renderer.render(st, 1 / 60);
      if (st.turnPhase === 'MATCH_RESULT') {
        reachedResult = true;
        break;
      }
    }
    assert.ok(sawSlow, '決着の瞬間にスローモーション');
    assert.ok(reachedResult, 'スローモーション後にリザルトへ進む');
  }

  // V3.4 CPU の先読み：候補を影武者ワールドで試し打ちして選ぶ（本番ワールドは触らない・同じ盤面なら同じ手）
  {
    const planOf = (seed, rule) => {
      const rr = new RulePresetRepository();
      rr.updateRules('SOLO', { draftEnabled: false, matchRule: rule, zeroGMode: 'OFF', roundsToWin: 1 });
      const cvm = new GameBattleViewModel(stageRepo, rulerRepo, new PlayerProgressRepository(stageRepo.getTotalStages()), rr, sound, gifExporter);
      cvm.onUiAction({ type: 'CLOSE_MODAL' });
      cvm.startSoloBattle(4, seed);
      cvm['activeModal'] = 'NONE';
      cvm['roulette'] = null;
      cvm['matchFirstActor'] = 'P2';
      cvm['beginFirstTurn']('P2');
      assert.equal(cvm['turnPhase'], 'CPU_THINKING', 'CPU 先攻なら CPU が考え始める');
      const before = cvm['physicsWorld'].rulers.map((r) => [r.id, r.body.position.x, r.body.position.y]);
      let frames = 0;
      while (cvm['turnPhase'] === 'CPU_THINKING' && frames < 60 * 12) {
        cvm.update(1 / 60);
        frames++;
      }
      assert.equal(cvm['turnPhase'], 'CPU_CHARGING', `CPU が手を決めて構える (${rule})`);
      const after = cvm['physicsWorld'].rulers.map((r) => [r.id, r.body.position.x, r.body.position.y]);
      before.forEach((b, i) => {
        assert.ok(Math.hypot(b[1] - after[i][1], b[2] - after[i][2]) < 0.5, '先読み中も本番の駒は動かない');
      });
      assert.ok(cvm['cpuShotPlan']?.pieceId, '打つ駒が決まっている');
      return JSON.stringify(cvm['cpuShotPlan']);
    };
    for (const rule of ['STANDARD', 'KINGS_GUARD']) {
      assert.equal(planOf(3131, rule), planOf(3131, rule), `同じ盤面なら CPU は同じ手を選ぶ (${rule})`);
    }
  }

  // V3.4 チュートリアル「1ゲームの流れ」：初回と「?」は流れタブの 1 ページ目から、ページ送り・はじめるで閉じる
  {
    globalThis.localStorage.clear();
    const fvm = new GameBattleViewModel(stageRepo, rulerRepo, new PlayerProgressRepository(stageRepo.getTotalStages()), new RulePresetRepository(), sound, gifExporter);
    let fs = fvm.update(1 / 60);
    assert.equal(fs.activeModal, 'TUTORIAL', '初回起動でチュートリアル');
    assert.equal(fs.tutorialTab, 'FLOW', '最初は 1 ゲームの流れ');
    assert.equal(fs.tutorialFlowPage, 0);
    const fCanvas = createMockCanvas();
    const hits = [];
    for (let i = 0; i < 8; i++) {
      fs = fvm.update(1 / 60);
      hits.length = 0;
      tut.drawModal(fCanvas._ctx, fs, 1280, 760, 0.7 + i, (x, y, w, h, a) => hits.push(a));
      fvm.onUiAction({ type: 'TUTORIAL_FLOW_PAGE', delta: 1 });
    }
    fs = fvm.update(1 / 60);
    assert.equal(fs.tutorialFlowPage, 5, '最後のページで止まる');
    hits.length = 0;
    tut.drawModal(fCanvas._ctx, fs, 1280, 760, 1, (x, y, w, h, a) => hits.push(a));
    assert.ok(hits.some((a) => a && a.type === 'CLOSE_MODAL'), '最後のページに「はじめる」');
    fvm.handleKeyDown('ArrowLeft');
    assert.equal(fvm.update(1 / 60).tutorialFlowPage, 4, '← キーで前のページ');
    fvm.onUiAction({ type: 'CLOSE_MODAL' });
    fvm.onUiAction({ type: 'OPEN_MODAL', modal: 'TUTORIAL' });
    fs = fvm.update(1 / 60);
    assert.equal(fs.tutorialTab, 'FLOW', '「?」で開くと流れタブ');
    assert.equal(fs.tutorialFlowPage, 0, '「?」で開くと 1 ページ目から');
    // 狭い画面でも描ける
    tut.drawModal(fCanvas._ctx, fs, 640, 360, 2, () => {});
  }

  console.log(`ALL V3.0 ZERO-G & KING'S GUARD + V2.7 SERIES FOUNDATION TESTS PASSED! (Settle frames: ${framesUntilAim})`);
} finally {
  await vite.close();
}
