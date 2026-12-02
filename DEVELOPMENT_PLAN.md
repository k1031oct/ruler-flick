# DEVELOPMENT_PLAN.md — "RULER FLICK" V2.5 アップデート実装計画書

本書は [V2.5 アップデート仕様書（バグ修正＆シュール学園ブラックジョーク刷新）.md](file:///c:/Engineering/FirstGamePackage/V2.5%20%E3%82%A2%E3%83%83%E3%83%97%E3%83%87%E3%83%BC%E3%83%88%E4%BB%95%E6%A7%98%E6%9B%B8%EF%BC%88%E3%83%90%E3%82%B0%E4%BF%AE%E6%AD%A3%EF%BC%86%E3%82%B7%E3%83%A5%E3%83%BC%E3%83%AB%E5%AD%A6%E5%9C%92%E3%83%96%E3%83%A9%E3%83%83%E3%82%AF%E3%82%B8%E3%83%A7%E3%83%BC%E3%82%AF%E5%88%B7%E6%96%B0%EF%BC%89.md) および [DATA_FLOW.md](file:///c:/Engineering/FirstGamePackage/DATA_FLOW.md) に基づき、V2.5 全改修の実装手順と検証基準を定める。

---

## 実装ステップと検証基準

| ステップ | 対象モジュール | 完了条件（Validation Criteria） |
| :--- | :--- | :--- |
| **1. 最優先バグ修正 ＆ 拡張物理** | `PhysicsWorld.ts`, `SpatialPacketGrid.ts` | ・乗り上げ（Stacking）時の旧高度ゲートを撤廃し、連続10フレーム低速判定＋重なり減衰＋最大 `1.5s` ハードタイムアウトで操作ロック遅延を完全ゼロ化<br>・ダブルテーパー潜り込み、静電気帯電＆バチッと放電、マグナス効果カーブ、きな粉/チョーク粉スリップ、熱膨張反り、消しゴム質量 `50%` 軽量化 |
| **2. シュール学園世界観 ＆ ぶっ飛び文房具** | `StageData.ts`, `StationeryCatalog.ts`, `CharacterCatalog.ts` | ・全25ステージをブラックジョーク学園名称へ全面改訂<br>・薄い櫛・割れた下敷き・広辞苑のしおり・両面アルミ製図定規・弟のロボ足・2cm赤青鉛筆・先割れスプーン・むき出しコンパス・練り消し・ペットボトル蓋を追加 |
| **3. 4体混戦バトルロイヤル** | `GameBattleViewModel.ts`, `GameBattleUiState.ts`, `HomeScreen.ts` | ・1つの机に最大4本の定規（`P1` vs `P2/P3/P4`）が同時配置され、玉突き・3段乗り上げ・漁夫の利が創発する乱戦モード実装 |
| **4. グラフィック抜本向上 ＆ 教室環境音** | `Renderer.ts`, `SoundEngine.ts` | ・立体六角鉛筆＆特殊押し付け棒、彫刻刀V字彫り陰影ベベル、窓サッシゴボ光＆チリ、有機的屈折結露クラスター、同心円パワーサークル＆臨界リング描画<br>・蛍光灯ハム・秒針・窓風・遠い校庭残響によるプロシージャル教室環境音アンビエント合成 |
| **5. 検証・Windows再ビルド・デプロイ** | `dist/win-64/RulerFlick.exe` | ・乗り上げ後0.2秒以内の即時操作可能E2Eテスト通過、`tsc --noEmit` エラーゼロ、GitHub ＆ itch.io (`v2.5.0`) 配信完了 |
