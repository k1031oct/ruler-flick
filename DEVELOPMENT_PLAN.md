# DEVELOPMENT_PLAN.md — "RULER FLICK" 実装計画書

本書は [AntiGravity用 プロジェクト仕様書・実装計画書.md](file:///c:/Engineering/FirstGamePackage/AntiGravity%E7%94%A8%20%E3%83%97%E3%83%AD%E3%82%B8%E3%82%A7%E3%82%AF%E3%83%88%E4%BB%95%E6%A7%98%E6%9B%B8%E3%83%BB%E5%AE%9F%E8%A3%85%E8%A8%88%E7%94%BB%E6%9B%B8.md) および [DATA_FLOW.md](file:///c:/Engineering/FirstGamePackage/DATA_FLOW.md) に基づき、本日中の itch.io 有料ストアリリースに向けた全4フェーズの自律実装手順と完了条件を定める。

---

## 0. 基本原則・品質基準

* **Data-Flow Driven**: 実装前・実装後に各クラス・メソッドの入出力が `DATA_FLOW.md` のツリー定義と一致していることを検証する。
* **アセットゼロ原則**: PNG/JPG/WAV/MP3等の外部メディアファイルは一切読み込まず、すべて Canvas 2D ベクター描画と Web Audio API 波形合成のみで完結させる（ストア用 `cover.png` のみスクリプトで自動生成出力する）。
* **機密情報保護**: `BUTLER_API_KEY` 等の秘密情報は `.env` から読み込み、ソースコードやワークフロー定義へハードコードしない。
* **コンパイル保証**: `tsc --noEmit` および `npm run build` がエラーゼロで通過することを各フェーズの必須ゲートとする。

---

## 1. フェーズ別実装ロードマップ

| フェーズ / タスク | 対象ファイル・モジュール | 完了条件（Validation Criteria） |
| :--- | :--- | :--- |
| **Phase 1: 基盤構築 ＆ 空間環境演算・3D薄板物理** | — | 60fps安定動作・型検査パス・`DATA_FLOW.md` 整合 |
| `└─ 1.1 プロジェクト初期化` | `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html` | Vite + TypeScript + `cannon-es` の導入、`SPEC_AND_PLAN.md` 配置 |
| `└─ 1.2 スペック＆Repository層実装` | `src/core/RulerModels.ts`, `src/core/StageData.ts`, `src/repository/*` | `RulerSpecRepository`・`StageEnvironmentRepository` による5種定規＆全5ステージ定義 |
| `└─ 1.3 空間パケット演算エンジン` | `src/core/SpatialPacketGrid.ts` | `Float32Array` SoAによる①正圧滑走 ②負圧急停止 ③結露水膜吸着＆乾燥 ④陽だまり上昇気流 ＋ 偏心トルク外積積分の実装 |
| `└─ 1.4 3D薄板物理＆入力制御` | `src/core/PhysicsWorld.ts`, `src/input/SnapController.ts` | テーパー潜り込み・乗り上げ・180度裏返り・アンカー押し付け曲がり・Edge-Snap発射の統合 |
| **Phase 2: 2.5D描画・合成音響・ViewModel統合** | — | 言語ゼロUIで起動即プレイ〜全5ステージ完走確認 |
| `└─ 2.1 ViewModel ＆ UiState 実装` | `src/viewmodel/GameBattleUiState.ts`, `src/viewmodel/GameBattleViewModel.ts` | ターン制進行・落下判定・ヒットストップ（`40ms`）・カメラシェイクの単方向データフロー制御 |
| `└─ 2.2 CPU思考ルーチン実装` | `src/core/AIController.ts` | 空間パケット場（風・傷・結露・陽だまり）を評価したCPUショット算出 |
| `└─ 2.3 真俯瞰2.5Dプロシージャル描画` | `src/core/Renderer.ts` | 机環境視覚化（ツヤ・木目傷・気流塵・結露水滴・陽だまり光）、Zソート擬似パース＆動的影、ベジェしなり、目盛り、鉛筆キャップカーソル |
| `└─ 2.4 Web Audio リアルタイム合成音` | `src/core/SoundEngine.ts`, `src/main.ts` | 初回操作 `AudioContext.resume()`、全8メソッド（`playSnapDown` 湿潤/乾燥分岐含む）実装、ブラウザ動作検証 |
| **Phase 3: Windows `.exe` パッケージング構築** | — | `dist/win-64/` に単体起動可能な配布一式を生成 |
| `└─ 3.1 デスクトップラッパー構築` | `desktop/` | 環境確認済みのツールチェーン（.NET `10.0` WebView2 / Rust `1.92` / Neutralinojs）を用い、Webビルド成果物を内包した軽量スタンドアロン `.exe` ラッパーを構築 |
| `└─ 3.2 ライセンス抽出＆ビルドスクリプト` | `scripts/build-win.mjs`, `LICENSE.txt` | `npm run build:win` 一発で `dist/win-64/RulerFlick.exe` と使用OSSライセンス自動抽出 `LICENSE.txt` を出力 |
| **Phase 4: ストア素材自動生成 ＆ デプロイ基盤** | — | itch.io 即時公開可能な素材・自動化スクリプト完備 |
| `└─ 4.1 カバー画像自動描画生成` | `scripts/generate-assets.mjs`, `store-assets/cover.png` | `630×500px` のゲーム画面モチーフ＋タイトルロゴPNGをコード描画で自動出力 |
| `└─ 4.2 ストアページ原稿・CSS作成` | `store-assets/STORE_PAGE.md` | 日英併記の紹介文・特徴・おすすめタグ・itch.io用カスタムCSSを出力 |
| `└─ 4.3 butler デプロイ＆CI構築` | `scripts/deploy-itch.mjs`, `.github/workflows/deploy.yml` | `.env` から `BUTLER_API_KEY` 等を読み込む `npm run deploy` スクリプトと GitHub Actions 自動デプロイ定義を作成 |

---

## 2. 実行環境プロファイル（確認済み）

* **OS**: Windows
* **Node.js / npm**: `v22.16.0` / `10.9.2`
* **Rust (`rustc`)**: `1.92.0`
* **.NET SDK (`dotnet`)**: `10.0.101`

> **Phase 3 ラッパー選定方針**:  
> Windows 10/11 標準搭載の Edge WebView2 ランタイムを活用する軽量デスクトップラッパー（`desktop/` 配下）を構成し、巨大ランタイムの同梱を避けつつ高速ビルド・省サイズ・フルスクリーン/ウィンドウ切替・Web Audio 完全動作を満たす `dist/win-64/RulerFlick.exe` を生成する。

---

## 3. 役割分担とレビューゲート

| マイルストーン | 担当 | アクション |
| :--- | :--- | :--- |
| **Gate 1（現在）** | **User (Tech Lead)** | `DATA_FLOW.md`, `DEVELOPMENT_PLAN.md`, `README.md` の確認・承認 |
| **Phase 1〜4 実行** | **Antigravity** | 承認後、Phase 1 から Phase 4 まで自律実装・コンパイル検証・`.exe` 生成・ストア素材出力を実行 |
| **Gate 2（実機検証）** | **User (Tech Lead)** | 生成された `dist/win-64/RulerFlick.exe` の手触り確認・パラメータ微調整指示・itch.io 公開 |
