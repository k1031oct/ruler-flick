// CPU 先読みの 1 手の質を比べる（開発用）: node scripts/bench-ai2.mjs <new|old> <stage> <trials>
import { createServer } from 'vite';
globalThis.__LA_SUB = Number(process.env.SUB ?? 2);
globalThis.document = { hidden: false, createElement() { return { getContext() { return null; } }; }, body: { appendChild() {} }, addEventListener() {} };
globalThis.localStorage = (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; })();
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
globalThis.window = { location: { origin: 'x', pathname: '/', search: '' }, addEventListener() {}, open() { return {}; } };
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { StageEnvironmentRepository } = await vite.ssrLoadModule('/src/repository/StageEnvironmentRepository.ts');
const { RulerSpecRepository } = await vite.ssrLoadModule('/src/repository/RulerSpecRepository.ts');
const { PlayerProgressRepository } = await vite.ssrLoadModule('/src/repository/PlayerProgressRepository.ts');
const { RulePresetRepository } = await vite.ssrLoadModule('/src/repository/RulePresetRepository.ts');
const { SoundEngine } = await vite.ssrLoadModule('/src/core/SoundEngine.ts');
const { GameBattleViewModel } = await vite.ssrLoadModule('/src/viewmodel/GameBattleViewModel.ts');
const { PRNG } = await vite.ssrLoadModule('/src/core/PRNG.ts');
const { setEditionOverrideForTest } = await vite.ssrLoadModule('/src/data/EditionConfig.ts');
setEditionOverrideForTest('FULL');
const stageRepo = new StageEnvironmentRepository();
const rulerRepo = new RulerSpecRepository();
const mode = process.argv[2] ?? 'new';
const stage = Number(process.argv[3] ?? 5);
const trials = Number(process.argv[4] ?? 30);
let ko = 0, self = 0, both = 0, nearEdgeEnd = 0, ms = 0;
for (let g = 0; g < trials; g++) {
  const vm = new GameBattleViewModel(stageRepo, rulerRepo, new PlayerProgressRepository(stageRepo.getTotalStages()), new RulePresetRepository(), new SoundEngine());
  vm.onUiAction({ type: 'CLOSE_MODAL' });
  vm.startSoloBattle(stage, 500 + g);
  vm.activeModal = 'NONE';
  if (vm.turnPhase === 'SETUP_DRAFT') { vm.setupManager.skipDraft(); vm.spawnBattleWorld(vm.progressRepo.getActiveLoadout(), vm.p2Loadout, []); }
  vm.roulette = null;
  const rng = new PRNG(9000 + g);
  const hw = vm.stageConfig.deskWidth / 2, hh = vm.stageConfig.deskHeight / 2;
  const place = (id) => { const r = vm.physicsWorld.rulers.find((x) => x.id === id); r.body.position.x = rng.range(-hw + 5, hw - 5); r.body.position.y = rng.range(-hh + 5, hh - 5); r.body.quaternion.setFromAxisAngle({ x: 0, y: 0, z: 1, length() { return 1; } }, rng.range(-3.1, 3.1)); };
  place('ruler_p1'); place('ruler_p2');
  for (let i = 0; i < 60; i++) vm.physicsWorld.stepFixed();
  if (mode === 'old') vm.continueCpuThink = function () { return this.cpuThink.candidates[0]; };
  const oc = vm.continueCpuThink.bind(vm); vm.continueCpuThink = function () { const t = this.cpuThink; const a0 = performance.now(); const r = oc(); globalThis.__pure = (globalThis.__pure ?? 0) + performance.now() - a0; if (r) vm.__lastThink = t; return r; };
  vm.activeActor = 'P2'; vm.turnPhase = 'CPU_THINKING'; vm.phaseTimerSec = 0;
  const a = performance.now();
  let f = 0;
  while (vm.turnPhase === 'CPU_THINKING' && f < 2000) { vm.update(1 / 60); f++; }
  ms += performance.now() - a;
  f = 0;
  while ((vm.turnPhase === 'CPU_CHARGING' || vm.turnPhase === 'SIMULATING') && f < 600) { vm.update(1 / 60); f++; }
  for (let i = 0; i < 120; i++) vm.update(1 / 60);
  const p1 = vm.physicsWorld.rulers.find((r) => r.id === 'ruler_p1'), p2 = vm.physicsWorld.rulers.find((r) => r.id === 'ruler_p2');
  if (process.env.DBG) { const t = vm.__lastThink; console.log(g, 'pred', t ? t.bestScore.toFixed(0) : '-', 'n', t ? t.candidates.length : 0, 'actual p1f', p1.isFallen, 'p2f', p2.isFallen); }
  if (p1.isFallen && p2.isFallen) both++; else if (p1.isFallen) ko++; else if (p2.isFallen) self++;
  else { const gap = Math.min(hw - Math.abs(p2.body.position.x), hh - Math.abs(p2.body.position.y)); if (gap < 4) nearEdgeEnd++; }
}
console.log(`mode=${mode} stage=${stage} trials=${trials}: KO ${ko}, self-fall ${self}, both ${both}, CPU left on edge ${nearEdgeEnd}; think ${(ms / trials).toFixed(0)}ms, pure ${((globalThis.__pure ?? 0) / trials).toFixed(0)}ms`);
await vite.close();
