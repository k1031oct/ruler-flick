# DATA_FLOW.md — "RULER FLICK" v2.0 データフロー定義書（Source of Truth）

本書はプロジェクト憲法に基づき、**RULER FLICK v2.0**（図解チュートリアル・創発現象ガイド・全15ステージ・ポイント経済＆ショップ・装備カスタマイズ・フローティング特徴説明対応版）の全モジュール構造・状態遷移・物理演算パイプラインの唯一の正解（Source of Truth）を定義する。  
すべての実装は MVVM + Repository パターンおよび単方向データフロー（Unidirectional Data Flow: UDF）に従う。

---

## 1. 全体アーキテクチャとレイヤー責務（MVVM + Repository）

| レイヤー / クラス・モジュール | パス | 責務および入出力データ |
| :--- | :--- | :--- |
| **Entry / Bootstrap** | `src/main.ts` | アプリ起動・Canvasリサイズ監視・アニメーションループ駆動 |
| `└─ View Layer` | — | ユーザー入力の検知、および `GameBattleUiState` の視覚・聴覚への投影 |
| `   └─ SnapController` | `src/input/SnapController.ts` | プレイ操作（押し付け・しなり・Edge-Snap）および HUD / モーダル UI クリック・ホバー座標を ViewModel へ送出 |
| `   └─ Renderer` | `src/core/Renderer.ts` | 2.5D机・空間パケット環境・定規・カスタム鉛筆＆キャップ・フローティング特徴説明・図解チュートリアル・ショップ・ステージ選択画面を Canvas 2D に描画 |
| `   └─ SoundEngine` | `src/core/SoundEngine.ts` | 物理効果音8種 ＋ UI操作・ショップ購入音を Web Audio API でリアルタイム波形合成 |
| `└─ ViewModel Layer` | — | ゲーム進行・ポイント経済・装備切替・モーダル遷移・UI状態生成の中枢 |
| `   └─ GameBattleViewModel` | `src/viewmodel/GameBattleViewModel.ts` | バトル物理・ターン制御・勝敗ポイント精算・ショップ購入/装備・ホバー対象解析を統合し `GameBattleUiState` を発行 |
| `   └─ GameBattleUiState` | `src/viewmodel/GameBattleUiState.ts` | バトル状態・所持ポイント・装備状態・モーダル表示・フローティング説明を含むイミュータブル状態 |
| `└─ Model / Domain Layer` | — | 3D剛体物理・空間パケット環境流体演算・CPU思考・ホバー検査ロジック |
| `   └─ PhysicsWorld` | `src/core/PhysicsWorld.ts` | `cannon-es` 3D薄板剛体・テーパー潜り込み/乗り上げ・鉛筆/キャップ補正付き Edge-Snap インパルス演算 |
| `   └─ SpatialPacketGrid` | `src/core/SpatialPacketGrid.ts` | 微細パケット場 $p(x, y)$ の管理、4つの創発現象（正圧滑走・負圧急停止・結露吸着・陽だまりサーマル）と偏心トルク積分 |
| `   └─ AIController` | `src/core/AIController.ts` | 全15ステージの難易度・空間パケット場に応じた CPU 思考ルーチン |
| `└─ Repository Layer` | — | ステージ構成・装備カタログ・プレイヤー進行データの永続化と供給 |
| `   └─ StageEnvironmentRepository` | `src/repository/StageEnvironmentRepository.ts` | `StageData.ts` から全15ステージの環境・難易度(★1〜★5)・勝利獲得PT・敗北喪失PTを取得 |
| `   └─ RulerSpecRepository` | `src/repository/RulerSpecRepository.ts` | `RulerModels.ts` / `EquipmentCatalog.ts` から定規(7種)・鉛筆(5種)・キャップ(5種)・障害物の性能と特徴説明文を取得 |
| `   └─ PlayerProgressRepository` | `src/repository/PlayerProgressRepository.ts` | 所持ポイント・解放済みステージ・購入済みアイテム・現在装備ID・初回チュートリアル既読フラグを `localStorage` で永続化管理 |

---

## 2. 単方向データフロー（Unidirectional Data Flow）ツリー

| ステップ / データフロー経路 | 伝達データ | 処理内容 |
| :--- | :--- | :--- |
| **Step 1: UI / Pointer Input** | `PointerInputEvent` | HUDボタン・モーダル操作と盤面プレイ操作の振り分け |
| `└─ Modal Active ('TUTORIAL' \| 'SHOP' \| 'STAGES')` | `UiClick / TabSwitch` | タブ切替、定規・鉛筆・キャップの購入（PT消費）＆装備変更、挑戦ステージの切り替えを実行 |
| `└─ Battle Active ('NONE')` | `Hover / Anchor / Drag / EdgeSnap` | カーソル直下のオブジェクト＆環境パケットを解析してフローティング説明を生成、ドラッグ時はしなりチャージ〜発射 |
| **Step 2: Equipment Modifier Resolution** | `ActiveLoadout` | 選択中の「定規 × 鉛筆 × 鉛筆キャップ」の合成パラメータを解決 |
| `└─ PlayerProgressRepository -> ViewModel` | `{ rulerSpec, pencilSpec, capSpec }` | 鉛筆によるエイムガイド延長・回転トルク補正、キャップによる初速・最大しなり・Zホップ補正を物理演算へ反映 |
| **Step 3: Physics & Spatial Packet Step** | `dt` | 空間パケット環境更新 ＋ 4サブステップ3D剛体物理演算 |
| `└─ SpatialPacketGrid -> PhysicsWorld` | `IntegratedForceTorque` | 正圧滑走・負圧急停止・結露水膜吸着＆乾燥・陽だまりサーマル・偏心トルクを統合 |
| **Step 4: Settlement & Point Economy** | `MatchOutcome` | 机外落下判定と難易度別ポイント増減精算 |
| `└─ Win (CPU Fallen)` | `+rewardPoints` | ステージ難易度＋鉛筆ボーナスに応じた PT を加算し、次ステージを解放して `PlayerProgressRepository` へ保存 |
| `└─ Lose (Player Fallen)` | `-penaltyPoints` | ステージ難易度に応じた敗北ペナルティ PT を減算（下限 `0 PT` 保証）して保存 |
| **Step 5: Floating Callout Inspection** | `FloatingCalloutState` | カーソル座標（または一括表示ピン）から特徴説明カードを構築 |
| `└─ Object / Zone Hit Test` | `{ title, badge, summary, targetWorld }` | 定規・水筒・消しゴム・結露水膜・陽だまり・深い傷・強風帯の特徴説明を生成 |
| **Step 6: State Projection** | `GameBattleUiState` | `Renderer` が盤面・フローティング説明・HUD・図解モーダルを一括描画 |

---

## 3. UI状態ツリー定義（`GameBattleUiState` v2.0）

| 状態プロパティ | 型 / 構造 | 説明 |
| :--- | :--- | :--- |
| **`GameBattleUiState`** | `Readonly<Object>` | View に渡されるルート状態オブジェクト |
| `└─ stageIndex / totalStages` | `number` (`1..15` / `15`) | 現在プレイ中のステージ番号と全ステージ数 |
| `└─ activeModal` | `'NONE' \| 'TUTORIAL' \| 'SHOP' \| 'STAGE_SELECT'` | 開いているオーバーレイ画面種別（初回起動時は `'TUTORIAL'` を表示） |
| `└─ tutorialTab` | `'CONTROLS' \| 'PHENOMENA'` | 図解チュートリアル内の表示タブ（①操作図解 ／ ②4つの創発物理現象図解） |
| `└─ shopTab` | `'RULERS' \| 'PENCILS' \| 'CAPS'` | ショップ＆装備画面のカテゴリタブ |
| `└─ playerProfile` | `PlayerProfileState` | 所持ポイント `points`、最大解放ステージ `unlockedStage`、所持ID一覧、現在装備（定規・鉛筆・キャップ） |
| `└─ lastPointDelta` | `{ delta: number, reason: 'WIN' \| 'LOSE' \| null }` | 直近ラウンド勝敗による獲得/喪失ポイント演出データ |
| `└─ showAllCallouts` | `boolean` | 盤面上の全ギミック・定規のフローティング説明ピンを一括表示するトグル状態 |
| `└─ activeCallouts` | `ReadonlyArray<FloatingCalloutItem>` | 現在表示中のフローティング特徴説明（タイトル・タグ・1〜2行解説・引き出し座標） |
| `└─ turnPhase / activeActor` | `TurnPhase` / `'PLAYER' \| 'CPU'` | ターン進行フェーズと現在手番 |
| `└─ stageConfig / packetGrid` | `StageConfig` / `SpatialPacketGrid` | ステージ構成（難易度★・報酬PT・喪失PT含む）と空間パケット場 |
| `└─ rulers / obstacles / effects` | `ReadonlyArray<...>` | Zソート済み定規・障害物・パーティクルエフェクト |
| `└─ cursorState` | `PencilCursorRenderState` | 装備中の「鉛筆デザイン × キャップデザイン」を反映したカスタムカーソル＆テンションライン |

---

## 4. ポイント経済・装備カタログ・難易度レベルデザイン定義

### 4.1 装備カタログ構造（`EquipmentCatalog.ts` / `RulerSpecRepository`）

| カテゴリ | 収録アイテム（計17種） | 価格帯 (PT) | 固有パラメータ・特徴説明 |
| :--- | :--- | :--- | :--- |
| **定規 (`RULERS`: 7種)** | — | — | プレイヤー自身の定規として自由選択・装備可能 |
| `└─ plastic_15cm` | 15cm クリア直定規 | 初期所持 (`0 PT`) | 標準バランス型。素直なしなりと滑走性能を持つ基本の一本 |
| `└─ thin_pet_15cm` | 薄型PETウィップ定規 | `250 PT` | 極薄・柔軟。大きくしなりムチのように加速し、相手の下へ潜り込みやすい |
| `└─ set_square_30_60` | 30°/60° 三角定規 | `400 PT` | 直角寄り偏心重心。鋭角エッジの引っ掛けと強烈なスピン回転が武器 |
| `└─ protractor_180` | 半円クリア分度器 | `550 PT` | 円弧エッジで相手の体当たりを受け流し、独特のカーブ軌道を描く |
| `└─ wooden_classic` | 竹製クラシック定規 | `750 PT` | やや重めで横風に流されにくく、安定した直進ノックバックを生む |
| `└─ carbon_aero` | カーボンエアロ定規 | `1,200 PT` | 高剛性・鏡面底面。低速域までエアクッション滑走が持続する上級モデル |
| `└─ heavy_aluminum` | アルミ重戦車定規 | `1,800 PT` | 圧倒的質量と滑り止めラバーを備えた最強の重装甲モデル |
| **鉛筆 (`PENCILS`: 5種)** | — | — | エイム予測ガイド長・スピントルク伝達・獲得PTボーナスを付与 |
| `└─ pencil_hb_yellow` | 標準六角HB鉛筆 | 初期所持 (`0 PT`) | 扱いやすい標準の黄色六角鉛筆 |
| `└─ pencil_2b_green` | 濃緑2Bかきかた鉛筆 | `200 PT` | 芯が柔らかく安定。発射方向ガイドラインが `+35%` 長く表示される |
| `└─ pencil_red_blue` | 赤青丸軸鉛筆 | `450 PT` | 偏心押し付け時のスピントルクが `+18%` 強化されるトリッキー軸 |
| `└─ pencil_mechanical` | 製図用メタルシャーペン | `900 PT` | 高剛性金属グリップ。弾き初速 `+10%` ＆ガイドライン `+50%` 延長 |
| `└─ pencil_gold_master` | 黄金の覇者鉛筆 | `1,600 PT` | 初速 `+12%`・スピン `+12%`、さらに勝利獲得ポイント `+20%` ボーナス |
| **キャップ (`CAPS`: 5種)** | — | — | Edge-Snap 時の初速・最大チャージ・垂直ホップ特性を変化 |
| `└─ cap_clear_std` | 標準クリアキャップ | 初期所持 (`0 PT`) | 教室でおなじみの半透明プラスチックキャップ |
| `└─ cap_rubber_grip` | ラバーグリップキャップ | `220 PT` | 密着性が高く、最大しなりチャージ上限が `+14%` アップ |
| `└─ cap_metal_bullet` | アルミバレットキャップ | `520 PT` | 硬質な縁越えスナップにより水平発射パワーが `+16%` アップ |
| `└─ cap_spring_hopper` | 肉厚バウンドキャップ | `880 PT` | 解放時の垂直Zホップが高く、障害物や相手定規へ乗り上げやすい |
| `└─ cap_prism_crown` | プリズムクリスタルキャップ | `1,500 PT` | パワー `+15%`・Zホップ `+20%`・虹色テンション演出の最上位キャップ |

### 4.2 全15ステージ難易度・ポイント配分（`StageData.ts`）

| ワールド帯 | ステージ範囲 | 難易度 | 勝利報酬 (Reward) | 敗北喪失 (Penalty) | 主な環境・レベルデザイン |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **World 1: 基礎の教室** | Stage 1 〜 3 | ★1 〜 ★2 | `+100` 〜 `+150 PT` | `-20` 〜 `-35 PT` | ツヤ滑走・木目溝・彫刻刀の傷による急停止の習得 |
| **World 2: 材質と風** | Stage 4 〜 6 | ★2 〜 ★3 | `+180` 〜 `+260 PT` | `-45` 〜 `-70 PT` | ステンレス高速滑走・窓際の横風・水筒裏の結露ゾーン登場 |
| **World 3: 光と立体戦** | Stage 7 〜 9 | ★3 | `+300` 〜 `+400 PT` | `-85` 〜 `-120 PT` | 陽だまりサーマル上昇気流・ツイン水筒結露・傾斜デスク |
| **World 4: 応用ギミック** | Stage 10 〜 12 | ★4 | `+460` 〜 `+600 PT` | `-145` 〜 `-200 PT` | 強風乱気流・消しゴムバンパー迷宮・氷結ステンレス傷トラップ |
| **World 5: 放課後マスター** | Stage 13 〜 15 | ★5 | `+700` 〜 `+1000 PT` | `-240` 〜 `-350 PT` | ダブルサーマル・結露×突風・重戦車アルミ定規大将との総力戦 |

---

## 5. フローティング特徴説明 ＆ 図解チュートリアル描画仕様

| UI 機能 | トリガー・表示対象 | 描画内容 |
| :--- | :--- | :--- |
| **フローティング特徴説明** | プレイヤーターン中のカーソルホバー、または上部 `[i]` ピン一括表示ボタン | オブジェクト中心から引き出し線＋半透明カードを描画し、名称・特性バッジ・簡潔な攻略ヒントを表示 |
| `└─ 定規オブジェクト` | プレイヤー定規 / CPU定規 | 定規名、重さ・しなり特性・エッジ特徴（例：「薄型PET：大きくしなり相手の下に潜り込む」） |
| `└─ 立体障害物` | 冷たい水筒 / 消しゴム | 重さ・反発特性・環境への影響（例：「冷たい水筒：風を遮り、風下に結露水膜を作る」） |
| `└─ 空間環境スポット` | 結露水膜 / 陽だまり / 深い傷 / 横風気流 | 創発する物理現象の要点（例：「結露ゾーン：表面張力で強力吸着。超高速通過で乾燥」） |
| **図解チュートリアル (`[?]`)** | 初回起動時自動表示 ＆ 上部 `[?]` ボタンで常時再表示 | ベクターイラスト図解付きの2タブ構成カード |
| `└─ Tab 1: 操作図解` | 3ステップ図解パネル | ①定規を押さえる（端ほど回転）→ ②引いてしならせる → ③縁を越えてパシッ！と発射 |
| `└─ Tab 2: 創発現象図解` | 4現象ビジュアルカード | ①正圧エアクッション滑走 ②負圧急停止 ③風裏の結露吸着 ④陽だまり上昇気流の図解と活用法 |
