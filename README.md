# RULER FLICK `[SERIES: 01/06]` (V2.7: SURREAL SCHOOL LAB MASTER TEMPLATE)

* **itch.io Store**: https://k1031oct.itch.io/ruler-flick
* **GitHub Repository**: https://github.com/k1031oct/ruler-flick

小学生時代の「定規戦争（えんぴつキャップで定規の端を押し付けて弾き、相手の定規を机から落とす遊び）」を、**シュールで哀愁漂う日本の学校ブラックジョーク世界観 × 黒板スレート計器デザイン × 真俯瞰2.5D/3Dハイブリッド物理演算 × 高解像度「空間パケット（Spatial Packet Field）」環境シミュレーション**で再現したPC・モバイル対応物理マイクロゲームです。

全6作品シリーズ **「SURREAL SCHOOL LAB / 4D Scale Space Engine」** の第1弾（`[SERIES: 01/06]`）兼マスターテンプレートとして設計されています。

---

## 配信形態（基本無料 `$0 or Donate` 統一モデル）

* **🌐 HTML5 ブラウザ版 (`:html5` / `WEB_TRIAL`)**: ストアページ上でインストール不要・即試遊できる「WEBテストプレイ版」。第1〜5話・本日の課題（デイリーシード）・ローカル2P対戦・全32種図鑑閲覧に加え、**バイラル拡散機能（URLコピー・GIF保存・Xポスト）を制限なしでフル開放**。
* **📥 Windows ダウンロード版 (`:win-64` / `FULL`)**: 全25ステージ・4体同時サバイバル乱戦（バトルロイヤル）・全32種闇文具・P2P通信対戦・カスタムルール編集を完全収録した無料本編（`RulerFlick.exe` 単一バイナリ）。

---

## 主な特徴（V2.7 シリーズ共通基盤統合版）

* **全6作品共通 物理ゲーム基盤モジュール群**:
  * **共通デザインシェル (`SeriesShell.ts` / `CatalogShopModal.ts`)**: 深緑の黒板スレート（`#1B2A24`）× 生成りチョーク線画 × 赤ペン先生の花丸スタンプ（`◎`）採点リザルトUI。
  * **バイラル共有＆GIF保存 (`SeriesShareKit.ts` / `GifExporter.ts`)**: 黒板枠＋`RULER FLICK [01/06]` 透かし焼き込みGIF89a出力、リプレイURL（`?replay=`）＆挑戦状URL（`?seed=`）ワンクリック共有、X投稿連携。
  * **デイリー課題エンジン (`DailyChallengeEngine.ts`)**: サーバー不要で毎日全プレイヤー共通の盤面・目標ターンを生成する「📅 本日の課題」。
  * **名前空間セーブ＆ストア導線 (`SeriesProfileStore.ts` / `StoreBridge.ts`)**: `4d_series_ruler-flick_save` による安全なデータ分離（旧セーブ自動移行）と、無料本編DL・開発応援寄付（Donate）案内モーダル。
  * **外部アセットゼロ合成音響 (`SeriesAudioKit.ts` / `SoundEngine.ts`)**: 紙・ゴム・水滴・氷・金属・木・アクリルの材質別物理衝突音、ペンタトニック上昇コンボ音、花丸スタンプ押印音、放課後の教室アンビエント音。
* **創発空間パケット現象 (`SpatialPacketGrid.ts`) ＆ ゼロ遅延ターン進行 (`PhysicsWorld.ts`)**:
  * 正圧エアクッション・負圧急停止・風裏結露吸着・陽だまりサーマル・静電気帯電ショック・マグヌス効果カーブ・きな粉/チョーク粉ドリフト層・西日熱反りの8現象が創発。
  * **文字完全ゼロ・動作アニメーション図解 (`TutorialOverlay.ts`)** を完全維持。

---

## ディレクトリ構成

```text
ShortGames/ruler-flick/
├── README.md
├── CHANGELOG.md                           # Keep a Changelog 準拠の更新履歴
├── DATA_FLOW.md                           # データフロー定義書（Source of Truth）
├── DEVELOPMENT_PLAN.md                    # 実装計画書
├── 00_共通デザインガイドライン_SERIES_DESIGN_SYSTEM.md
├── 00_共通開発ルール_デプロイ・リリース運用ガイド.md
├── src/
│   ├── main.ts                            # エントリ・?replay= / ?seed= URL検知・ループ駆動
│   ├── core/                              # 【純粋TS・DOM/Canvas非依存】物理・乱数・AI層
│   │   ├── PRNG.ts                        # 決定論的疑似乱数生成器 (Mulberry32) & QR生成
│   │   ├── DailyChallengeEngine.ts        # 日替わり共通シード＆挑戦状URL生成・解析
│   │   ├── SpatialPacketGrid.ts           # 高解像度空間パケット場演算
│   │   ├── PhysicsWorld.ts                # 固定ステップ 3D薄板物理 + 空間パケット力統合
│   │   ├── ReplayEngine.ts                # 入力ログ記録・Base64 URL変換・研究履歴管理
│   │   ├── SoundEngine.ts                 # 教室アンビエント＆物理イベント音響制御
│   │   └── AIController.ts                # 個性派NPC思考ルーチン
│   ├── audio/
│   │   └── SeriesAudioKit.ts              # 【シリーズ共通】材質別合成音・コンボ音・花丸印音
│   ├── ui/
│   │   ├── SeriesShell.ts                 # 【シリーズ共通】黒板スレートHUD・花丸採点シェル
│   │   └── CatalogShopModal.ts            # 【シリーズ共通】黒板チョーク汎用ショップUI
│   ├── share/
│   │   └── SeriesShareKit.ts              # 【シリーズ共通】URLコピー・透かしGIF・X投稿連携
│   ├── store/
│   │   ├── SeriesProfileStore.ts          # 【シリーズ共通】4d_series_<id>_save 永続化基盤
│   │   └── StoreBridge.ts                 # 【シリーズ共通】IS_WEB_DEMO判定・無料DL＆Donate導線
│   ├── data/                              # ステージ(全25話)・文具(全32種)・NPC・エディション定義
│   ├── state/                             # プロファイルアダプタ・偏差PT計算・ルール保存
│   ├── modes/                             # ドラフト配置＆対面2P/4P乱戦進行管理
│   ├── network/                           # WebRTC P2P DataChannel & 4桁PIN同期
│   ├── render/                            # 真俯瞰2.5D描画・空間パケット観測レイヤー・GIF89a出力
│   ├── screens/                           # ホーム・購買部・ルール編集・文字ゼロ図解モーダル
│   ├── repository/                        # MVVM Repository 層
│   └── viewmodel/                         # MVVM ViewModel & UiState 層
├── desktop/                               # Windows WebView2 単一バイナリラッパー (v2.7.0)
├── store-assets/                          # 自動生成ストアカバー (630x500) ＆ 告知プロモキット
└── scripts/
    ├── series-cli/index.mjs               # 【シリーズ共通CLI】カバー画像＆告知テンプレ自動生成
    ├── run-tests.mjs                      # 自動回帰テストスイート
    ├── build-win.mjs                      # FULL版 .exe 生成 ＋ WEB_TRIAL版再ビルドパイプライン
    └── deploy-itch.mjs                    # butler デュアルチャネル (:html5 / :win-64) デプロイ
```

---

## コマンド一覧

```powershell
npm run dev              # 開発サーバー起動 (ブラウザで確認)
npm test                 # 自動テストスイート実行 (物理・文字ゼロ図解・共通基盤検証)
npm run generate:assets  # ストアカバー画像 (store-assets/cover.png 630x500) 自動生成
npm run series:promo     # Devlog / X 告知テンプレート (store-assets/PROMO_KIT.md) 生成
npm run build            # 型チェック＆HTML5 WEBテストプレイ版ビルド (dist/web/)
npm run build:win        # Windows 64bit 完全版 (.exe) ビルド ＋ WEBテストプレイ版再生成
npm run deploy:web       # itch.io へ HTML5 ブラウザ版のみ即デプロイ (:html5)
npm run deploy           # itch.io へ HTML5版 (:html5) ＋ Windows完全版 (:win-64) 一括デプロイ
```
