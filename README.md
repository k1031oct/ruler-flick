# RULER FLICK

* **itch.io Store**: https://k1031oct.itch.io/ruler-flick
* **GitHub Repository**: https://github.com/k1031oct/FirstGamePackage

小学生時代の「定規戦争（えんぴつキャップで定規の端を押し付けて弾き、相手の定規を机から落とす遊び）」を、**真俯瞰2.5D/3Dハイブリッド物理演算 ＋ 弾性曲がり（しなり） ＋ 高解像度「空間パケット（Spatial Packet Field）」環境・流体シミュレーション**で再現した、言語説明ゼロのPC向け物理演算マイクロゲームです。

---

## 特徴 (v2.0 大型アップデート)

* **図解チュートリアル ＆ 創発現象ビジュアルガイド**: 初回起動時および `[？ 図解ガイド]` ボタンから、3ステップ操作図解と4つの創発物理現象をベクターイラストで確認可能。
* **Spatial Packet Field（4つの創発空間現象）**:
  1. **正圧エアクッション滑走**（エアホッケーのような超低摩擦滑走）
  2. **負圧ダウンフォース急停止**（傷や木目溝での空気抜け相転移による急ブレーキ吸着）
  3. **風裏の結露（水膜吸着）**（水筒の影に生じる水膜の表面張力メニスカス吸着＆高速通過による乾燥）
  4. **陽だまりサーマル（上昇気流）**（直射日光スポットでの浮揚・3D乗り上げ促進）
* **全15ステージ ＆ 難易度連動ポイント経済**: ★1〜★5の5ワールド・全15ステージ構成。勝利でポイントを獲得し、敗北でポイントを失う緊張感あるレベルデザイン。
* **ショップ ＆ 装備カスタマイズ（全17種）**: 貯めたポイントで **定規（7種）・鉛筆（5種）・鉛筆キャップ（5種）** を購入し、自機の形状・しなり・初速・スピン・Zホップ・外観を自由にカスタマイズ！
* **フローティング特徴説明**: 定規・水筒・消しゴム・結露・陽だまり・深い傷へカーソルを重ねる（または `[ℹ 特徴表示]` / `Tab` キー）だけで特徴と攻略ヒントが浮かび上がります。
* **完全プロシージャル（外部アセットゼロ）**: すべての映像・図解は HTML5 Canvas 2D ベクター描画、すべての効果音・滑走音は Web Audio API 波形合成で生成。

---

## ドキュメント構成（必読コンテキスト）

| ドキュメント | 役割 |
| :--- | :--- |
| [DATA_FLOW.md](file:///c:/Engineering/FirstGamePackage/DATA_FLOW.md) | **Source of Truth**: MVVM + Repository 構造、単方向データフロー、空間パケット数理モデル定義 |
| [DEVELOPMENT_PLAN.md](file:///c:/Engineering/FirstGamePackage/DEVELOPMENT_PLAN.md) | Phase 1〜Phase 4 の自律実装ロードマップおよび品質検証基準 |
| [AntiGravity用 プロジェクト仕様書・実装計画書.md](file:///c:/Engineering/FirstGamePackage/AntiGravity%E7%94%A8%20%E3%83%97%E3%83%AD%E3%82%B8%E3%82%A7%E3%82%AF%E3%83%88%E4%BB%95%E6%A7%98%E6%9B%B8%E3%83%BB%E5%AE%9F%E8%A3%85%E8%A8%88%E7%94%BB%E6%9B%B8.md) | ゲーム仕様・演出・サウンド・ディレクトリ要件の原典仕様書 |

---

## ディレクトリ構成（予定）

```text
FirstGamePackage/
├── README.md                     # 本ドキュメント
├── DATA_FLOW.md                  # データフロー定義書（Source of Truth）
├── DEVELOPMENT_PLAN.md           # フェーズ別実装計画書
├── .env.example                  # 環境変数テンプレート（秘密鍵直書き禁止）
├── package.json                  # スクリプト定義 (dev, build, build:win, deploy)
├── LICENSE.txt                   # 使用OSSライブラリの自動抽出ライセンス表記
├── index.html                    # フルスクリーンCanvasエントリ
├── src/
│   ├── main.ts                   # ブートストラップ・リサイズ制御
│   ├── viewmodel/
│   │   ├── GameBattleViewModel.ts # ターン進行・物理統合・状態発行（MVVM）
│   │   └── GameBattleUiState.ts   # イミュータブルUI状態定義
│   ├── repository/
│   │   ├── StageEnvironmentRepository.ts # 全5ステージ環境データ取得
│   │   └── RulerSpecRepository.ts        # 定規5種＆障害物スペック取得
│   ├── core/
│   │   ├── SpatialPacketGrid.ts  # 高解像度空間パケット場演算
│   │   ├── PhysicsWorld.ts       # cannon-es 3D薄板物理 + 弾性ビーム統合
│   │   ├── RulerModels.ts        # 定規・障害物の3D形状＆素材データ
│   │   ├── StageData.ts          # 全5ステージの環境・配置データ
│   │   ├── Renderer.ts           # 真俯瞰2.5Dプロシージャル描画
│   │   ├── SoundEngine.ts        # Web Audio API リアルタイム合成サウンド
│   │   └── AIController.ts       # 空間フィールド評価型CPU思考ルーチン
│   └── input/
│       └── SnapController.ts     # 押し付け・曲がりチャージ・Edge-Snap発射制御
├── desktop/                      # Windows実行ファイル(.exe)ラッパー
├── scripts/
│   ├── build-win.mjs             # Windows配布パッケージ＆LICENSE.txt生成
│   ├── generate-assets.mjs       # ストア用カバー画像(630x500 PNG)自動描画
│   └── deploy-itch.mjs           # itch.io CLI (butler) 自動デプロイ
├── store-assets/
│   ├── cover.png                 # 自動生成カバー画像
│   └── STORE_PAGE.md             # itch.io掲載用の日英紹介文・タグ・カスタムCSS
└── .github/
    └── workflows/
        └── deploy.yml            # GitHub Actions 自動ビルド＆butlerデプロイ
```

---

## コマンド一覧（Phase 1〜4 実装後）

```powershell
# 依存パッケージのインストール
npm install

# 開発サーバー起動（ブラウザ確認）
npm run dev

# Web本番ビルド＆型チェック
npm run build

# Windows 64bit スタンドアロン実行ファイル生成 (dist/win-64/)
npm run build:win

# ストア用カバー画像生成 (store-assets/cover.png)
npm run generate:assets

# itch.io への自動デプロイ (.env の設定が必要)
npm run deploy
```

## 環境変数設定（デプロイ時）

`.env.example` を `.env` にコピーし、itch.io で発行した API キーとターゲット情報を設定してください（`.env` は Git 管理対象外とします）。

```ini
BUTLER_API_KEY=your_itch_io_api_key_here
ITCH_USER=your_itch_username
ITCH_GAME=ruler-flick
ITCH_CHANNEL=win-64
```
