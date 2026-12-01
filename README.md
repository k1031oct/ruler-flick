# RULER FLICK (Master V2.0 All-in-One)

* **itch.io Store**: https://k1031oct.itch.io/ruler-flick
* **GitHub Repository**: https://github.com/k1031oct/FirstGamePackage

小学生時代の「定規戦争（えんぴつキャップで定規の端を押し付けて弾き、相手の定規を机から落とす遊び）」を、**真俯瞰2.5D/3Dハイブリッド物理演算 ＋ 弾性曲がり（しなり） ＋ 高解像度「空間パケット（Spatial Packet Field）」環境・流体シミュレーション**で再現したPC・モバイル対応物理マイクロゲームです。

---

## 主な特徴（Master V2.0 完全統合版）

* **文字完全ゼロ・動作アニメーション図解 (`TutorialOverlay.ts`)**: 図解内のテキストを完全に排除し、連続ループする図の動きだけで「押し付け→しなり→縁越えスナップ発射」と「4つの創発空間現象（正圧エアクッション・負圧急停止・風裏の結露吸着・陽だまりサーマル）」を直感伝達。
* **ホーム画面ライブ試し弾き ＆ 文房具・表面スキン着せ替え (`HomeScreen.ts` / `LibraryShopScreen.ts`)**:
  * **定規 (7種)**: 15cmアクリル、30cm竹定規、三角定規60°、半円分度器、極薄PET下敷き定規、反った古定規（コマ回転特化）、アルミ重戦車定規
  * **表面デザインスキン (7種)**: クリアブルー、ネオンイエロー、レトロ木目、方眼グリッド、宇宙ホログラム、シール貼りまくり、金箔プレミアム
  * **鉛筆 (4種) ＆ えんぴつキャップ (4種)**: 5段階スペックチャート（重・滑・曲・転・耐）付き。ホーム机上でそのままテストフリック可能！
* **ドラフト1個限定配置 (`SetupPhaseManager.ts`) ＆ 全25ステージ (`StageData.ts`)**:
  * 5つの環境フィールド × 5ステージ ＝ **全25ステージ** ＋ プロシージャル顔アイコン付き個性派NPCライバル。
  * バトル開始前にランダム抽選された候補（MONO消しゴム・転がる丸鉛筆・水滴スポイト・下敷きピース・三角クリップ）から **1個だけ** 自陣へピック＆配置！
* **偏差付きポイント経済 (`EconomyCalculator.ts`)**: 相手レベルと自分の装備ランク差 $\Delta L$ に応じて獲得・消失ポイントが変動する Elo 風レート報酬。
* **サーバー維持費ゼロ 2P対戦 (`VersusManager.ts` / `P2PConnector.ts`)**:
  * **180度自動反転・対面2P**: 1台平置きでターン毎に盤面と操作エリアが180度自動反転。
  * **PCホットシート＆キー補助**: マウス交互操作に加え、`WASD + Space`（1P）/ `矢印キー + Enter`（2P）に対応。
  * **WebRTC P2P 通信対戦**: 4桁合言葉PINまたは招待コード/QRによるサーバーレス直接接続。
* **空間演算「研究モード」＆ バイラル共有 (`ResearchOverlay.ts` / `ReplayEngine.ts` / `GifExporter.ts`)**:
  * `0.25x` スロー再生・コマ送り・シークバー ＋ 3種の科学可視化レイヤー（空気圧ヒートマップ・気流結露マップ・運動軌跡ベクトル）。
  * `?replay=` Base64 URL 共有 ＆ ベストショット自動リングバッファからのワンクリック GIF 保存。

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
npm run dev          # 開発サーバー起動
npm run build        # 型チェック＆Web/Android共通ビルド (dist/web/)
npm run build:win    # Windows 64bit 単一実行ファイル生成 (dist/win-64/RulerFlick.exe)
npm run deploy       # itch.io へ差分パッチ自動デプロイ
```
