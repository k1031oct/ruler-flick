# DATA_FLOW.md — "RULER FLICK" Master V2.0 データフロー定義書（Source of Truth）

本書はプロジェクト憲法および [MASTER_SPEC_V2_ALL_IN_ONE.md](file:///c:/Engineering/FirstGamePackage/MASTER_SPEC_V2_ALL_IN_ONE.md) に基づき、**RULER FLICK 完全統合 V2.0** の全モジュール構造・決定論的物理・ポイント経済・ドラフト配置・2P対戦・リプレイ研究モード・文字ゼロ動作アニメーション図解のデータフロー（Source of Truth）を定義する。  
すべての実装は MVVM + Repository パターンおよび単方向データフロー（UDF）を厳守する。

---

## 1. 全体アーキテクチャとディレクトリ責務（MVVM + Repository 統合構成）

| レイヤー / モジュール | パス | 責務および入出力データ |
| :--- | :--- | :--- |
| **Entry & Router** | `src/main.ts` | 起動・`?replay=` URL検知・リサイズ制御・60fps固定ステップ駆動 |
| `└─ View / Screens Layer` | — | `GameAppUiState` のプロシージャルベクター投影と入力イベント捕捉 |
| `   └─ Renderer` | `src/render/Renderer.ts` | 真俯瞰2.5D盤面・Zソート擬似パース・ベジェしなり・7種表面デザインスキン・環境パケット描画 |
| `   └─ HomeScreen` | `src/screens/HomeScreen.ts` | マイセット2.5D試し弾きライブプレビュー ＋ 4大モード導線アイコン（SOLO / VERSUS / LIBRARY / RULES） |
| `   └─ LibraryShopScreen` | `src/screens/LibraryShopScreen.ts` | 定規(7種)×表面スキン(7種)・鉛筆・キャップの購入/着せ替え ＋ 5段階スペックチャート描画 |
| `   └─ RuleEditorModal` | `src/screens/RuleEditorModal.ts` | ソロ用/対戦用分離ルール編集・名前付きプリセット・ルールコード＆プロシージャルQR共有 |
| `   └─ TutorialOverlay` | `src/screens/TutorialOverlay.ts` | **【文字完全ゼロ】** 連続アニメーション図解のみで「押し付け→しなり→縁越え発射」と「4大創発物理現象」を視覚伝達 ＋ フローティングスペックバー表示 |
| `   └─ ResearchOverlay` | `src/render/ResearchOverlay.ts` | 研究モードUI（`0.25x` スロー・コマ送り・シークバー・空気圧ヒートマップ・気流/結露ベクトル・重心軌跡） |
| `   └─ GifExporter` | `src/render/GifExporter.ts` | ベストショット自動リングバッファ記録 ＆ ワンクリック WebM / GIF ファイル出力 |
| `   └─ SnapController` | `src/input/SnapController.ts` | ポインター操作・180度対面反転座標変換・キーボード補助（`WASD+Space` / `矢印+Enter`）・長押し/ホバー検知 |
| `   └─ SoundEngine` | `src/core/SoundEngine.ts` | Web Audio API リアルタイム合成サウンド（物理8種＋UI/購入/ドラフト配置音） |
| `└─ ViewModel Layer` | — | 全画面遷移・モード進行・決定論的物理ステップ・UI状態生成の中枢 |
| `   └─ GameAppViewModel` | `src/viewmodel/GameBattleViewModel.ts` | Home / SetupDraft / Battle / Research / Modals の状態遷移を統括し `GameBattleUiState` を発行 |
| `   └─ GameBattleUiState` | `src/viewmodel/GameBattleUiState.ts` | 全スクリーン・オーバーレイが参照する単一イミュータブル状態ツリー |
| `└─ Domain / Mode / Network Layer` | — | 決定論的3D物理・空間パケット・ドラフト配置・2P対戦・リプレイ演算 |
| `   └─ PRNG` | `src/core/PRNG.ts` | Mulberry32 シード付き決定論的疑似乱数生成器（Windows/Android/リプレイ完全一致保証） |
| `   └─ SpatialPacketGrid` | `src/core/SpatialPacketGrid.ts` | 微細パケット場 $p(x, y)$ 管理：従来の4現象に加え **⑤静電気帯電＆放電 ⑥マグナス効果カーブ ⑦チョーク/きな粉スリップ層 ⑧日向熱膨張反り** を統合 |
| `   └─ PhysicsWorld` | `src/core/PhysicsWorld.ts` | 3D薄板剛体・**両面傾斜（ダブルテーパー）潜り込み**・消しゴム軽量化・**乗り上げ時10フレーム即時静止判定＆1.5秒ハードタイムアウト** |
| `   └─ SetupPhaseManager` | `src/modes/SetupPhaseManager.ts` | 環境連動ランダム4候補抽選 → 1個限定ピック＆自陣配置・角度調整ロジック |
| `   └─ VersusManager` | `src/modes/VersusManager.ts` | 1v1・**4体混戦バトルロイヤル (`P1..P4`)**・対面180度反転・PCホットシート進行管理 |
| `   └─ P2PConnector` | `src/network/P2PConnector.ts` | WebRTC DataChannel による4桁合言葉/QR接続 ＆ ドラフト配置・発射ベクトル決定論的同期 |
| `   └─ ReplayEngine` | `src/core/ReplayEngine.ts` | 環境シード・装備・ドラフト配置・全ターン発射ベクトルの記録・決定論的スナップショット再生・`?replay=` Base64 URL変換 |
| `   └─ EconomyCalculator` | `src/state/EconomyCalculator.ts` | レベル差 $\Delta L$ と係数 $\alpha$ に基づく偏差ポイント計算（勝利報酬・敗北ペナルティ） |
| `   └─ AIController` | `src/core/AIController.ts` | 個性派NPCキャラクター別の思考クセ（堅実盾・鋭角特攻・中央重戦車等）に基づくドラフト配置＆ショット算出 |
| `└─ Repository Layer` | — | カタログマスターデータと永続化ストアの抽象化（MVVM + Repository 厳守） |
| `   └─ StationeryRepository` | `src/repository/RulerSpecRepository.ts` | `StationeryCatalog.ts` から定規7種・表面スキン7種・鉛筆・キャップ・配置オブジェクト5種＆5段階スペックを取得 |
| `   └─ StageCharacterRepository` | `src/repository/StageEnvironmentRepository.ts` | `StageData.ts`（全25ステージ：5環境×5）と `CharacterCatalog.ts`（個性派NPC定義＆レベル）を取得 |
| `   └─ PlayerProfileRepository` | `src/repository/PlayerProgressRepository.ts` | `PlayerProfileStore.ts` と連携し、所持PT・装備ランク・所持文房具＆スキン・マイセットを永続化 |
| `   └─ RulePresetRepository` | `src/repository/RulePresetRepository.ts` | `RulePresetStore.ts` と連携し、`soloRules` / `versusRules` 分離保存・プリセット・ルールコード変換を管理 |

---

## 2. コア機能別データフローツリー

### 2.1 ホーム画面試し弾き ＆ 4大モード遷移フロー

| 状態 / アクション | データフロー | 挙動 |
| :--- | :--- | :--- |
| **`HOME` 画面（起動直後）** | `PlayerProfileRepository` → `HomeScreen` | 机上にマイセット（鉛筆＋キャップ＋定規\[形状×表面デザインスキン\]）を2.5D配置 |
| `└─ マイセット試し弾き` | `SnapController` → `PhysicsWorld` (Home Sandbox) | ホーム画面上でそのまま定規をドラッグ＆縁越えスナップして滑走・しなり・スキン質感を試遊可能（机外落下時は自動リスポーン） |
| `└─ 4大アイコン導線` | `SOLO` / `VERSUS` / `LIBRARY` / `RULES` | 文章説明を排した大型ベクターアイコンボタンから各モードへ即遷移 |

### 2.2 ドラフト配置フェーズ（`SetupPhaseManager`）〜 決定論的バトル〜リプレイ

| フェーズ | 伝達データ | 処理内容 |
| :--- | :--- | :--- |
| **1. Seed & Rule 確定** | `{ seed, GameRuleConfig }` | `PRNG(seed)` を初期化。`draftEnabled === true` ならセットアップフェーズへ |
| **2. ドラフト候補抽選** | `DraftPool` (3〜4種) | 1.MONO消しゴム(重盾) / 2.転がる丸鉛筆(転動トラップ) / 3.水滴スポイト(結露ゾーン生成) / 4.下敷きピース(超滑走床) / 5.三角クリップ(跳躍ランプ) から抽選 |
| **3. 1個限定ピック＆配置** | `{ objectKind, pos, yaw }` | 自陣エリア内に **1個だけ** 配置＆角度調整。確定時に `SpatialPacketGrid`（水滴スポイトによる結露等）を再計算してバトル開始 |
| **4. 決定論的ターン進行** | `TurnShotRecord` | 固定 `dt = 1/60s` で進行し、`ReplayEngine` に全入力ベクトルとフレームスナップショット（研究モード高速シーク用）を記録 |
| **5. 偏差ポイント精算** | $\Delta L = L_{\text{opp}} - L_{\text{player}}$ | $\alpha = \text{clamp}(1.0 + 0.25 \Delta L,\ 0.2,\ 3.0)$ により勝利 $+\text{round}(100 \alpha m)$、敗北 $-\text{round}((50/\alpha) m)$（下限 `0 PT`）を反映 |

### 2.3 文字ゼロ「図の動作（モーション図解）」チュートリアル ＆ 創発現象紹介

`TutorialOverlay.ts` 内の図解キャンバスでは**説明文章・ラベル文字を一切描画せず**、時間変数 `t` に連動したベクターアニメーションの動きだけで直感理解させる。

| モーション図解シーン | アニメーション動作シーケンス（文字ゼロ表現） |
| :--- | :--- |
| **操作図解ループ（1シーン完結）** | ①鉛筆キャップが降下して定規端を押し波紋＆回転アークが光る → ②手前へ引いて定規が弓なりにしなりテンション線が緑→黄→赤へ変化 → ③エッジを越えた瞬間スパークが弾け、スピン滑走して敵定規を机外へ撃墜！ |
| **創発現象① 正圧エアクッション** | 光沢ハイライトのある机面へ定規が水平進入 → 底面にシアン色の空気層ストリームが発生し減速せずスーーーッと滑走 |
| **創発現象② 負圧急停止** | 滑走中の定規が茶色い傷溝を跨いだ瞬間 → 空気層が消滅しマゼンタ色の収縮リングと下向き吸着矢印が出てピタッ！と急停止 |
| **創発現象③ 風裏の結露吸着** | 横風ラインを青い水筒が遮り風下に水滴粒が輝く → 進入した定規に水飛沫とロックアンカー記号が出てピタッと固定（次周期では超高速定規が水滴を吹き飛ばす） |
| **創発現象④ 陽だまりサーマル** | 黄金色の光スポットから光の粒子が上昇 → 進入した定規がフワッと拡大（Z浮上＋影分離）し、敵定規の背中を飛び越え・乗り上げる |

### 2.4 研究モード（`ResearchOverlay`）・2P対戦（`VersusManager` / `P2PConnector`）

| システム | データ構造・動作仕様 |
| :--- | :--- |
| **研究モード＆バイラル共有** | リザルト画面または一時停止から起動 |
| `└─ スロー・コマ送り・シーク` | 記録済みフレームリング/決定論的再生により `0.25x` / `0.5x` / `1.0x` 再生、1フレーム送り、シークバー自在移動 |
| `└─ 空間パケット可視化レイヤー` | ①空気圧ヒートマップ（正圧シアン／負圧マゼンタ） ②気流矢印＆結露・温度マップ ③運動ベクトル＆重心軌跡の個別トグル |
| `└─ URL共有 ＆ GIF/WebM保存` | `?replay=<Base64>` URLのクリップボードコピー ＋ ベストショット数秒間のリングバッファから GIF / WebM ワンクリック書き出し |
| **2P対戦モード** | サーバー維持費ゼロの3方式をサポート |
| `└─ Pass & Play (180°対面反転)` | 1Pショット静止後、盤面視点またはUI・操作有効ゾーンが180度自動反転し、向かい合った2Pがそのまま操作可能 |
| `└─ PC ホットシート＆キー補助` | マウス交互操作に加え、`WASD + Space`（1P）および `矢印キー + Enter`（2P）によるカーソル移動＆チャージ発射に対応 |
| `└─ WebRTC P2P (4桁コード/QR)` | DataChannel でドラフト配置結果と発射ベクトル `{ anchorLocal, launchDirWorld, chargePower }` のみを同期 |
| `└─ HTML5 ブラウザ & タッチ最適化` | `Renderer.uiScale` による小窓 iframe（`960×540` 等）・モバイル自動スケーリング、`[⛶]` Fullscreen API 切替、タッチヒット許容拡張（`0.95cm`）、`visibilitychange` バックグラウンド静音 |

### 2.5 エディション分離（WEB試遊版 `IS_WEB_DEMO` / ダウンロード本編 `FULL`）＆ シリーズ共通基盤（V2.6）

| エディション / 共通モジュール | データフロー | 挙動・仕様（`00_共通デザインガイドライン` ＆ `00_共通開発ルール` 準拠） |
| :--- | :--- | :--- |
| **`src/ui/SeriesShell.ts`** | `GameBattleUiState` → `Renderer` / 各Screen | 全6作共通の**黒板スレート（`#1B2A24` / `#24362F`）× 生成りチョーク（`#F4F1EA`）× 黄チョーク（`#F2B705`）× 赤ペン採点（`#E05A47`）**UIシェル |
| `└─ 高さ48px固定 上部計器HUD` | `SeriesShell.drawTopHud` | 左：タイトルロゴ＋`[SERIES: 01/06]`刻印 / 中央：等幅計器スコア・ステージ / 右：研究モード`🔬`・全画面`⛶`・音`♪`・図解`?` |
| `└─ 採点用紙リザルトモーダル` | `SeriesShell.drawGradingResultModal` | **赤ペン先生の手描き二重渦巻き「花丸スタンプ◎」演出** ＋ `[SERIES: 01/06]` 刻印 ＋ 共通バイラル共有ドック |
| **`src/share/SeriesShareKit.ts`** | `ReplayEngine` + `GifExporter` 統合 | 全作共通のURL共有（`?replay=` クリップボードコピー＆`URL COPIED!`チョーク通知＆Web Share API）、黒板枠＋透かし入りGIF89a保存（`<game>_<timestamp>.gif`）、X投稿インテント起動（**WEB試遊版でも全開放**） |
| **`src/store/SeriesProfileStore.ts`** | `4d_series_<game_id>_save` (`localStorage`) | 全作共通セーブ・PT経済・ハイスコア・アンロック・設定永続化基盤（旧キーからの後方互換マイグレーション内蔵）＆汎用黒板ショップUI（`src/ui/CatalogShopModal.ts`）連携 |
| **`src/store/StoreBridge.ts`** | `__IS_WEB_DEMO__` ビルドフラグ → 各ViewModel/Modal | WEBテストプレイ版（`IS_WEB_DEMO = true`）とWindowsダウンロード本編（`IS_WEB_DEMO = false`）の自動切り分け、および itch.io 無料本編ダウンロード・応援寄付（Donate）モーダル誘導ドック |
| **`src/audio/SeriesAudioKit.ts`** | Web Audio API 合成プリセット → `SoundEngine` | 外部音声ゼロの共通マテリアル別ヒット音（`paper` / `rubber` / `water` / `ice` / `metal` / `acrylic`）、コンボ上昇スケール音、赤ペン花丸スタンプ押印音、限界ゲージ警告音 |
| **`src/core/DailyChallengeEngine.ts`** | `YYYY-MM-DD + gameId` → `PRNG` (Mulberry32) | サーバー不要の純粋TSデイリーシード＆「本日の課題ステージ」決定、目標スコア付き挑戦状URL（`?seed=...&target=...`）生成・解析 |
| **`scripts/series-cli/`** | `package.json (seriesMeta)` → `store-assets/` | 黒板スレート背景＋タイトル＋`[SERIES: 01/06]`バッジ入り itch.io カバー画像（`630×500`）自動生成、およびX告知文・Devlogテンプレート一括出力CLI |
| **`WEB_TRIAL`（`IS_WEB_DEMO`）** | `vite build` → `StoreBridge` | 基本無料（\$0 / 寄付歓迎）の入口となるブラウザテストプレイ版。Stage 1〜5・本日の課題（Daily Challenge）・ローカル2P・全32種図鑑閲覧・GIF保存・URL/Xシェアを開放し、Stage 6〜25・4体乱戦・上位闇文具は無料のWindowsダウンロード本編（`RulerFlick.exe`）へ誘導 |
