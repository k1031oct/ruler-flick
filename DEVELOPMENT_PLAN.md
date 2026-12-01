# DEVELOPMENT_PLAN.md — "RULER FLICK" Master V2.0 自律実装計画書

本書は [MASTER_SPEC_V2_ALL_IN_ONE.md](file:///c:/Engineering/FirstGamePackage/MASTER_SPEC_V2_ALL_IN_ONE.md) および [DATA_FLOW.md](file:///c:/Engineering/FirstGamePackage/DATA_FLOW.md) に基づき、完全統合 V2.0 アップデートの実装手順と品質検証ゲートを定義する。

---

## 実装ステップと検証基準

| ステップ | 実装モジュール | 完了条件（Validation Criteria） |
| :--- | :--- | :--- |
| **Step 1: データ＆状態基盤** | `src/core/PRNG.ts`<br>`src/data/StationeryCatalog.ts`<br>`src/data/CharacterCatalog.ts`<br>`src/state/PlayerProfileStore.ts`<br>`src/state/EconomyCalculator.ts`<br>`src/state/RulePresetStore.ts`<br>`src/repository/*` | ・Mulberry32 決定論的乱数の確立<br>・定規7種（反った古定規含む）×表面スキン7種・鉛筆・キャップ・配置物5種・5段階スペック定義<br>・レベル差 $\Delta L$ による偏差ポイント計算と `soloRules` / `versusRules` 分離保存・コード変換 |
| **Step 2: 物理・リプレイ・ドラフト配置・全25ステージ統合** | `src/core/SpatialPacketGrid.ts`<br>`src/core/PhysicsWorld.ts`<br>`src/core/ReplayEngine.ts`<br>`src/modes/SetupPhaseManager.ts`<br>`src/data/StageData.ts`<br>`src/core/AIController.ts` | ・全25ステージ（5環境×5）＋個性派NPC思考AI<br>・ランダム抽選からの **1個限定ドラフト配置**（丸鉛筆・水滴スポイト・下敷きピース・三角クリップ・MONO消しゴム）<br>・決定論的リプレイ記録＆ `?replay=` Base64 URL エンコード/デコード |
| **Step 3: ホーム試し弾き・文字ゼロ動作図解・研究モード・GIF出力** | `src/render/Renderer.ts`<br>`src/screens/HomeScreen.ts`<br>`src/screens/LibraryShopScreen.ts`<br>`src/screens/RuleEditorModal.ts`<br>`src/screens/TutorialOverlay.ts`<br>`src/render/ResearchOverlay.ts`<br>`src/render/GifExporter.ts` | ・ホーム画面マイセット2.5Dライブ試し弾き＆4大アイコン導線<br>・**文字完全ゼロのループアニメーション図解**（操作＆4大創発物理現象）<br>・5段階スペックバー付きフローティング解説<br>・研究モード（0.25xスロー・コマ送り・シーク・3種可視化レイヤー）＆ GIF/WebM保存 |
| **Step 4: 2P対戦・Windows `.exe` 再ビルド・デプロイ** | `src/modes/VersusManager.ts`<br>`src/network/P2PConnector.ts`<br>`src/viewmodel/*`<br>`dist/win-64/RulerFlick.exe` | ・180度自動反転対面2P ＋ キーボード補助（`WASD+Space` / `矢印+Enter`）＋ WebRTC P2P（4桁コード/QR）<br>・`tsc --noEmit` エラーゼロ、E2E検証通過、`npm run build:win` 完了 |
