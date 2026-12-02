# RULER FLICK (V2.5: SURREAL SCHOOL & ABSURD STATIONERY)

* **itch.io Store**: https://k1031oct.itch.io/ruler-flick
* **GitHub Repository**: https://github.com/k1031oct/FirstGamePackage

小学生時代の「定規戦争（えんぴつキャップで定規の端を押し付けて弾き、相手の定規を机から落とす遊び）」を、**シュールで哀愁漂う日本の学校ブラックジョーク世界観 × 真俯瞰2.5D/3Dハイブリッド物理演算 × 高解像度「空間パケット（Spatial Packet Field）」環境シミュレーション**で再現したPC・モバイル対応物理マイクロゲームです。

---

## 主な特徴（V2.5 アップデート版）

* **重なり時のゼロ遅延・爆速ターン進行 (`PhysicsWorld.ts` / `GameBattleViewModel.ts`)**: 定規同士の重なり（スタッキング）時にも10フレーム静止判定＆0ms即時遷移により、手番表示と同時にストレスフリーで次打を入力可能。
* **シュール学園 × ブラックジョーク刷新 (`StageData.ts` / `StationeryCatalog.ts` / `CharacterCatalog.ts`)**:
  * 「4年2組 給食袋の墓場」「39.8℃の鉄机」「卒業生が彫った相合傘の残骸」など全25ステージを哀愁と皮肉たっぷりに一新。
  * **4体同時サバイバル乱戦「バトルロイヤル（ROYAL）」モード** を新搭載！
* **カオス＆メタ文具10種追加・合計32アイテム (`LibraryShopScreen.ts`)**:
  * **定規 (11種)**: プラスチックコーム（空気層0%・櫛歯スピンカウンター）、割れた下敷きの破片、広辞苑のしおり（質量0.18）、両面斜めアルミ製図定規（1.35倍潜り込み）など
  * **表面スキン (7種)** / **弾き棒 (7種)**: バトルロッカーの足（角度ブレ＋28%バネ暴発ホームラン）、2cm赤青ちび鉛筆、給食の先割れスプーンなど
  * **先端キャップ (7種)**: むき出しのコンパス針（最高初速＋引っ掻き傷）、丸めた練り消し、ペットボトルのフタなど
* **創発空間パケット現象拡張 (`SpatialPacketGrid.ts`)**:
  * 従来の4現象（正圧エアクッション・負圧急停止・風裏の結露吸着・陽だまりサーマル）に加え、**①下敷き静電気帯電＆放電ショック、②マグヌス効果カーブ、③きな粉／チョーク粉ドリフト層、④西日によるプラ定規の熱反り** が創発！MONO消しゴムも約50%軽量化し、強打で吹っ飛ぶダイナミック挙動へ進化。
* **ビジュアル＆学校環境サウンド刷新 (`Renderer.ts` / `SoundEngine.ts`)**:
  * 立体3面シェーディング六角鉛筆、彫刻刀のリアルな木彫りV字傷、窓サッシ枠ゴボ斜光＆ホコリ粒子、屈折結露水滴、同心円パワーサークル＆臨界リミットリング。
  * Web Audio による蛍光灯ハム音・秒針・窓風・遠くの校庭反響のプロシージャル環境音。
  * **文字完全ゼロ・動作アニメーション図解 (`TutorialOverlay.ts`)** も引き続き完全維持。

---

## ディレクトリ構成

```text
FirstGamePackage/
├── README.md
├── DATA_FLOW.md                   # データフロー定義書（Source of Truth）
├── DEVELOPMENT_PLAN.md            # 実装計画書
├── MASTER_SPEC_V2_ALL_IN_ONE.md   # V2.0 完全統合仕様書
├── src/
│   ├── main.ts                    # エントリ・?replay= URL検知・ループ駆動
│   ├── core/
│   │   ├── PRNG.ts                # 決定論的疑似乱数生成器 (Mulberry32) & QR生成
│   │   ├── SpatialPacketGrid.ts   # 高解像度空間パケット場演算
│   │   ├── PhysicsWorld.ts        # 固定ステップ 3D薄板物理 + 空間パケット力統合
│   │   ├── ReplayEngine.ts        # 入力ログ記録・Base64 URL変換・研究履歴管理
│   │   ├── SoundEngine.ts         # Web Audio API リアルタイム合成サウンド
│   │   └── AIController.ts        # 個性派NPC思考ルーチン
│   ├── data/
│   │   ├── StationeryCatalog.ts   # 定規・表面スキン・鉛筆・キャップ・配置物定義
│   │   ├── CharacterCatalog.ts    # 個性派NPCライバル定義
│   │   └── StageData.ts           # 全25ステージ(5環境×5)構成データ
│   ├── state/
│   │   ├── PlayerProfileStore.ts  # 所持PT・所持品・マイセット永続化
│   │   ├── EconomyCalculator.ts   # レベル差ΔLに基づく偏差ポイント計算
│   │   └── RulePresetStore.ts     # ソロ/対戦分離ルール保存・コード変換
│   ├── modes/
│   │   ├── SetupPhaseManager.ts   # ランダム抽選1個限定ドラフト配置管理
│   │   └── VersusManager.ts       # 180度反転対面2P / キー補助 / ラウンド管理
│   ├── network/
│   │   └── P2PConnector.ts        # WebRTC DataChannel & 4桁PIN同期
│   ├── render/
│   │   ├── Renderer.ts            # 真俯瞰2.5Dプロシージャル描画エンジン
│   │   ├── ResearchOverlay.ts     # 研究モード可視化レイヤー＆シークUI
│   │   └── GifExporter.ts         # ベストショットリングバッファ＆GIF89a出力
│   ├── screens/
│   │   ├── HomeScreen.ts          # マイセット試し弾き＆4大モードハブ
│   │   ├── LibraryShopScreen.ts   # 5段階スペックチャート・着せ替え・PTショップ
│   │   ├── RuleEditorModal.ts     # ソロ/対戦分離ルール設定＆QR共有モーダル
│   │   └── TutorialOverlay.ts     # 文字完全ゼロ動作アニメーション図解＆スペックカード
│   ├── repository/                # MVVM Repository 層
│   └── viewmodel/                 # MVVM ViewModel & UiState 層
├── desktop/                       # Windows WebView2 単一バイナリラッパー
└── scripts/                       # Windowsビルド・カバー画像生成・butlerデプロイ
```

---

## コマンド一覧

```powershell
npm run dev          # 開発サーバー起動 (ブラウザで確認)
npm run build        # 型チェック＆HTML5ブラウザ版ビルド (dist/web/)
npm run build:win    # Windows 64bit 単一実行ファイル生成 (dist/win-64/RulerFlick.exe)
npm run deploy:web   # itch.io へ HTML5 ブラウザ版のみ即デプロイ (:html5)
npm run deploy       # itch.io へ HTML5 ブラウザ版 (:html5) ＋ Windows版 (:win-64) 一括デプロイ
```
