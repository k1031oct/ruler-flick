# Changelog — RULER FLICK `[SERIES: 01/06]`

All notable changes to **RULER FLICK** (SURREAL SCHOOL LAB / 4D SPACE MICRO-GAMES) are documented in this file.

---

## [2.7.0] - 2026-12-03 — SURREAL SCHOOL LAB Series Common Foundation & CLI Update

### Added
- **全6作品共通 アーキテクチャ基盤モジュール5種の新設・統合 (`00_共通開発ルール_デプロイ・リリース運用ガイド` Sec 2 完全準拠)**:
  - **`src/store/SeriesProfileStore.ts` & `src/ui/CatalogShopModal.ts`**: ゲームID別名前空間（`4d_series_ruler-flick_save`）によるセーブ分離・旧データ自動マイグレーション、および黒板スレートデザイン共通の汎用ショップモーダル基盤。
  - **`src/audio/SeriesAudioKit.ts`**: 外部音声ファイルゼロの材質別リアルタイム合成音（`paper`, `rubber`, `water`, `ice`, `metal`, `wood`, `acrylic`）、ペンタトニック上昇コンボ音、赤ペン先生の花丸スタンプ押印音、発射臨界ゲージ警告ビープ。
  - **`src/store/StoreBridge.ts`**: `IS_WEB_DEMO` ビルドフラグ一元管理 ＆ 基本無料の本編ダウンロード（`#download`）・開発応援ドネーション（`/purchase` Donate）一体型黒板モーダル。
  - **`src/core/DailyChallengeEngine.ts`**: サーバー不要・純粋TS（FNV-1a ＋ Mulberry32）による日付共通シード生成（「📅 本日の課題」ワンクリック出撃）＆ 目標ターン付き挑戦状URL（`?seed=...&stage=...&target=...`）発行・直リンク起動。
  - **`scripts/series-cli/index.mjs`**: `package.json (seriesMeta)` から黒板スレート＋赤ペン花丸＋`[SERIES: 01/06]` 刻印カバー画像（`store-assets/cover.png` `630x500`）および Devlog / X 告知テンプレート（`store-assets/PROMO_KIT.md`）を自動生成する共通 CLI。

---

## [2.6.0] - 2026-12-03 — SURREAL SCHOOL LAB Series Design & Share Kit Update

### Added
- **共通デザインシステム（黒板 × 昭和ノスタルジー × 物理観測計器）完全適用**:
  - ベース背景を深緑の黒板スレート（`#1B2A24` / `#24362F`）、UI線画を生成りチョークホワイト（`#F4F1EA`）、アクセントを黄チョーク（`#F2B705`）・赤ペン採点朱色（`#E05A47`）・水色チョーク（`#4CC9F0`）・緑黒板消し（`#52B788`）へ全面統一。
  - 数値・距離・スコア・フレーム表示に等幅計器フォントを採用。
- **全6作品共通 UI シェルモジュール (`src/ui/SeriesShell.ts`) 切り出し**:
  - 高さ `48px` 固定のミニマル上部計器 HUD（タイトルロゴ ＋ `[SERIES: 01/06]` 刻印 ＋ 計器数値 ＋ 物理観測・全画面・図解・サウンド切替）。
  - 学校のテスト採点用紙風リザルトモーダル ＆ **「赤ペン先生の手描き花丸スタンプ（◎）」バウンス押印演出**。
- **全6作品共通 バイラル共有＆GIF保存モジュール (`src/share/SeriesShareKit.ts`) 統合**:
  - ワンクリックで決定論的リプレイ付きURL（`?replay=`）をコピー＆「`URL COPIED!`」黒板チョーク通知（モバイル Web Share API 対応）。
  - 黒板スレート枠＋`RULER FLICK [01/06]` 透かし焼き込み入りのベストショット GIF89a 即時ダウンロード（`ruler-flick_<timestamp>.gif`）。
  - ハッシュタグ付き X（旧Twitter）投稿画面のワンクリック起動（`𝕏 ポスト` ボタン）。
- **配信形態の棲み分け（基本無料 `$0 or Donate` 統一）**:
  - **HTML5 ブラウザ版 (`:html5`)**: ストア上で即遊べる「WEBテストプレイ（第1〜5話・ローカル2P・全32種図鑑閲覧・URL/GIF/Xバイラル共有フル開放）」＋ 無料ダウンロード本編への案内モーダル。
  - **Windows ダウンロード版 (`:win-64`)**: 全25ステージ・4体同時サバイバル乱戦・全32種闇文具・P2P通信対戦・カスタムルール編集をフル収録した無料本編（`RulerFlick.exe`）。

### Changed
- **空間パケット観測モード (`ResearchOverlay.ts`)**: 気圧偏差ヒートマップを水色チョーク（`#4CC9F0`）〜赤ペン朱色（`#E05A47`）へ、運動量フローを水色チョーク流線ベクトルへ統一。
- **購買部カタログ (`LibraryShopScreen.ts`)**: 黒板チョーク線画カード ＋ 装備中の赤ペン検印バッジ（`◎ 装備中`）へ刷新。

---

## [2.5.0] - 2026-12-02 — Surreal School & Absurd Stationery Update

### Fixed
- 定規同士が上下に重なった（スタッキング）際の静止判定・入力ロック遅延を根絶（10フレーム低速静止判定＋`0ms` 即時ターン移行）。

### Added
- 全25ステージのシュール学園 × ブラックジョーク名称＆構成刷新。
- **4体同時サバイバル乱戦「バトルロイヤル（ROYAL）」モード** 追加。
- **カオス＆メタ闇文具10種追加（全32種）**: プラスチックコーム、割れた下敷き、広辞苑のしおり、両面斜めアルミ定規、バトルロッカーの足、2cm赤青ちび鉛筆、給食の先割れスプーン、むき出しのコンパス針、丸めた練り消し、ペットボトルのフタ。
- 創発物理4種追加（下敷き静電気帯電＆放電、マグヌス効果カーブ、きな粉/チョーク粉ドリフト層、西日熱反り）＆ MONO消しゴム50%軽量化。
- 立体3面シェーディング六角鉛筆、彫刻刀のリアルな木彫りV字傷、窓サッシ枠斜光ゴボ、屈折結露水滴、同心円パワーサークル、放課後の教室アンビエント環境音。

---

## [2.0.0] - 2026-12-01 — Master V2.0 All-in-One Update
- 文字完全ゼロ・動作アニメーション図解（`TutorialOverlay.ts`）、全25ステージ、ドラフト1個限定配置、2P対戦（180°対面反転 / ホットシート / WebRTC P2P）、研究モード＆GIF89aエクスポーター実装。
