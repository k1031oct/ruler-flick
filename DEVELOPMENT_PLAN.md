# DEVELOPMENT_PLAN.md — "RULER FLICK" v2.0 大型アップデート実装計画書

本書は [DATA_FLOW.md](file:///c:/Engineering/FirstGamePackage/DATA_FLOW.md) v2.0 に基づき、既存の物理・描画基盤へ「図解チュートリアル＆創発現象紹介」「全15ステージ拡張＆難易度別ポイント配分」「定規・鉛筆・キャップのショップ＆装備システム」「フローティング特徴説明」を統合する実装計画を定める。

---

## 1. フェーズ別アップデート計画

| フェーズ / タスク | 対象ファイル・モジュール | 完了条件（Validation Criteria） |
| :--- | :--- | :--- |
| **Phase 1: 装備カタログ・全15ステージ・ポイント永続化基盤** | — | 型検査パス・`localStorage` 永続化・レベルデザイン整合 |
| `└─ 1.1 装備カタログ＆定規拡張` | `src/core/RulerModels.ts`, `src/core/EquipmentCatalog.ts`, `src/repository/RulerSpecRepository.ts` | 定規7種・鉛筆5種・キャップ5種の物理補正値・描画カラー・特徴説明文を実装 |
| `└─ 1.2 全15ステージ＆難易度報酬設計` | `src/core/StageData.ts`, `src/repository/StageEnvironmentRepository.ts` | ★1〜★5の15ステージ環境構成と勝利獲得PT（`+100`〜`+1000`）・敗北喪失PT（`-20`〜`-350`）を実装 |
| `└─ 1.3 プレイヤー進行 Repository` | `src/repository/PlayerProgressRepository.ts` | 所持PT（下限0）・解放ステージ・購入済み装備・現在装備・チュートリアル既読状態の保存/復元 |
| **Phase 2: ViewModel 拡張（ショップ・ステージ選択・ホバー解析）** | — | 単方向データフローで全UI遷移と物理補正が連動 |
| `└─ 2.1 装備物理補正＆勝敗PT精算` | `src/core/PhysicsWorld.ts`, `src/viewmodel/GameBattleViewModel.ts` | 選択中の定規・鉛筆・キャップ性能の物理反映、勝敗時のポイント増減＆ステージ解放処理 |
| `└─ 2.2 フローティング説明エンジン` | `src/viewmodel/GameBattleViewModel.ts`, `src/viewmodel/GameBattleUiState.ts` | カーソルホバー（および `[i]` 一括表示）による定規・障害物・4大空間現象スポットの特徴説明抽出 |
| **Phase 3: 図解チュートリアル・ショップ・フローティングUI描画** | — | 全モーダル・図解・カスタム鉛筆＆キャップの視覚検証完了 |
| `└─ 3.1 図解チュートリアル＆現象紹介` | `src/core/Renderer.ts` | 3ステップ操作図解イラスト ＆ 4つの創発空間現象（エアクッション・負圧急停止・結露・陽だまり）の図解パネル描画 |
| `└─ 3.2 ショップ・ステージ選択・HUD` | `src/core/Renderer.ts`, `src/input/SnapController.ts`, `src/core/SoundEngine.ts` | 所持PT・増減ポップアップ・ショップ購入/装備切替UI・全15ステージ選択UI・購入効果音の実装 |
| `└─ 3.3 フローティング特徴説明＆外観反映` | `src/core/Renderer.ts` | 引き出し線付きフローティング説明カード、および鉛筆5種×キャップ5種のカスタムカーソル外観描画 |
| **Phase 4: 検証・Windows `.exe` 再ビルド・デプロイ準備** | — | コンパイルエラーゼロ・E2E検証パス・パッケージ更新 |
| `└─ 4.1 統合E2Eテスト＆ `.exe` ビルド` | `dist/win-64/RulerFlick.exe`, `package.json` (`v2.0.0`) | 全15ステージ・ショップ購入・勝敗PT増減の自動検証と Windows 実行ファイルの更新ビルド |
