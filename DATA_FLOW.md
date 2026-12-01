# DATA_FLOW.md — "RULER FLICK" データフロー定義書（Source of Truth）

本書はプロジェクト憲法に基づき、**RULER FLICK** の全モジュール構造・状態遷移・物理演算パイプラインの唯一の正解（Source of Truth）を定義する。  
すべての実装は MVVM + Repository パターンおよび単方向データフロー（Unidirectional Data Flow: UDF）に従い、本書のツリー構造と一致しなければならない。

---

## 1. 全体アーキテクチャとレイヤー責務（MVVM + Repository）

将来の Android（Capacitor / WebView Wrapper）展開を見据え、演算・描画・音響エンジンは純粋な TypeScript（外部アセットゼロ）で疎結合に保ち、`GameBattleViewModel` が全データの流れを統括する。

| レイヤー / クラス・モジュール | パス | 責務および入出力データ |
| :--- | :--- | :--- |
| **Entry / Bootstrap** | `src/main.ts` | アプリ起動・Canvasリサイズ監視・アニメーションループ駆動 |
| `└─ View Layer` | — | ユーザー入力の検知、および `GameBattleUiState` の視覚・聴覚への投影 |
| `   └─ SnapController` | `src/input/SnapController.ts` | ポインター座標を監視し、押し付け・曲がりチャージ・縁越えスナップ（Edge-Snap）入力イベントを ViewModel へ送出 |
| `   └─ Renderer` | `src/core/Renderer.ts` | `GameBattleUiState` を受け取り、空間パケット環境・Zソート擬似パース定規・ベジェしなり・鉛筆キャップカーソル・エフェクトを Canvas 2D に描画 |
| `   └─ SoundEngine` | `src/core/SoundEngine.ts` | ViewModel からの音響コマンドおよび連続滑走パラメータを受け取り、Web Audio API で8種の波形をリアルタイム合成出力 |
| `└─ ViewModel Layer` | — | ゲーム進行・ターン遷移・物理ステップ実行・UI状態生成の中枢 |
| `   └─ GameBattleViewModel` | `src/viewmodel/GameBattleViewModel.ts` | 入力イベントと Repository データを統合して Model を駆動し、毎フレーム最新の `GameBattleUiState` を発行 |
| `   └─ GameBattleUiState` | `src/viewmodel/GameBattleUiState.ts` | View が描画・再生に必要とする全情報のイミュータブルなスナップショット |
| `└─ Model / Domain Layer` | — | 3D剛体物理・空間パケット環境流体演算・CPU思考ロジック |
| `   └─ PhysicsWorld` | `src/core/PhysicsWorld.ts` | `cannon-es` 3D薄板剛体（テーパー潜り込み・乗り上げ・裏返り）・障害物衝突・弾性ビーム復元インパルス演算 |
| `   └─ SpatialPacketGrid` | `src/core/SpatialPacketGrid.ts` | 机上の微細パケット場 $p(x, y)$ の管理、4つの創発現象（正圧滑走・負圧急停止・結露吸着・陽だまり上昇気流）と偏心トルク積分 |
| `   └─ AIController` | `src/core/AIController.ts` | 空間パケット場（風・結露・傷・陽だまり）と相手座標を評価し、CPUの最適アンカー点と弾きベクトルを算出 |
| `└─ Repository Layer` | — | ステージ環境構成および定規スペック定義の供給源 |
| `   └─ StageEnvironmentRepository` | `src/repository/StageEnvironmentRepository.ts` | `StageData.ts` から全5ステージの机寸法・環境分布・障害物・対戦構成を取得 |
| `   └─ RulerSpecRepository` | `src/repository/RulerSpecRepository.ts` | `RulerModels.ts` から各種定規・障害物の3D形状・質量・剛性・テーパー特性を取得 |

---

## 2. 単方向データフロー（Unidirectional Data Flow）ツリー

1フレーム（`requestAnimationFrame`）あたりのイベント伝播と状態更新の順序を以下に定義する。

| ステップ / データフロー経路 | 伝達データ | 処理内容 |
| :--- | :--- | :--- |
| **Step 1: Input Capture** | `PointerInputEvent` | ユーザーのポインター操作を正規化座標・机上ワールド座標へ変換 |
| `└─ SnapController -> GameBattleViewModel` | `AnchorDown` / `BendDrag` / `EdgeSnapFire` / `MuteToggle` | プレイヤーターン中のみ定規内アンカー固定・しなり量更新・縁越え発射イベントを発火 |
| **Step 2: Turn & AI Orchestration** | `TurnPhase` | ターンフェーズに応じた分岐制御 |
| `└─ TurnPhase === 'CPU_THINKING'` | `WorldSnapshot` | `AIController.computeBestShot()` に空間パケット場と双方の定規状態を渡し、狙いパラメータを決定 |
| `└─ TurnPhase === 'CPU_CHARGING'` | `ChargeProgress` | CPUの仮想鉛筆キャップが定規を押し付けてしならせる演出進行後、発射インパルスを適用 |
| **Step 3: Physics & Spatial Packet Step** | `dt` (最大 `1/60s`, サブステップ分割) | ヒットストップ中でない限り物理・空間環境を進める |
| `└─ SpatialPacketGrid.updateEnvironment(dt)` | `PacketField` | 気流ゆらぎ・水筒影の結露生成・定規高速通過による水膜乾燥を更新 |
| `└─ SpatialPacketGrid.integrateRulerForces()` | `IntegratedForceTorque` | 各定規の底面ポリゴン $\Omega_{\text{ruler}}$ が覆う全パケットの局所力 $\vec{f}_i$ と偏心トルク $\vec{\tau} = \sum (\vec{r}_i \times \vec{f}_i)$ を算出 |
| `└─ PhysicsWorld.step(dt, packetForces)` | `RigidBodyStates` & `CollisionEvents` | 空間パケット力・重力・テーパーエッジ接触反力を統合して3D剛体を更新し、衝突イベント・ヒットストップ（`40ms`）を検知 |
| **Step 4: Audio Synchronization** | `SoundTriggerEvents` | 物理イベント・入力状態に同期して `SoundEngine` を制御 |
| `└─ Event Triggers` | `Press` / `Creak` / `Flick` / `Hit` / `SnapDown` / `Fall` / `Result` | 離散イベント音の発火、および `updateSlide(speed, airRatio)` による連続エアクッション滑走音の更新 |
| **Step 5: Settlement & Rule Judgment** | `RuleCheckResult` | 落下判定およびターン交代判定 |
| `└─ Desk Bounds & Z-Height Check` | `CenterOfMass (x, y, z)` | 重心が机領域外かつ一定高度以下へ落ちた瞬間、`ROUND_FALLING` → 勝敗確定へ遷移 |
| `└─ Rest Velocity Check` | `Linear/Angular Velocity` | 全定規が静止閾値以下に収束したら次のターン（`PLAYER_AIM` ⇄ `CPU_THINKING`）へ遷移 |
| **Step 6: State Projection** | `GameBattleUiState` | 描画用イミュータブル状態の構築と描画実行 |
| `└─ GameBattleViewModel -> Renderer` | `GameBattleUiState` | Z高さソート済みの定規リスト・影パラメータ・しなりベジェ制御点・パーティクル・UIアイコンを描画 |

---

## 3. UI状態ツリー定義（`GameBattleUiState`）

言語テキストを一切含まず、アイコン・ゲージ・ステージ番号（`1 / 5` 等）と2.5D描画情報のみで構成する。

| 状態プロパティ | 型 / 構造 | 説明 |
| :--- | :--- | :--- |
| **`GameBattleUiState`** | `Readonly<Object>` | View に渡されるルート状態オブジェクト |
| `└─ stageIndex` | `number` (`1..5`) | 現在のステージ番号（画面上部に `1 / 5` 形式で最小限表示） |
| `└─ totalStages` | `number` (`5`) | 全ステージ数 |
| `└─ turnPhase` | `TurnPhase` | `'PLAYER_AIM'` \| `'PLAYER_CHARGING'` \| `'SIMULATING'` \| `'CPU_THINKING'` \| `'CPU_CHARGING'` \| `'ROUND_FALLING'` \| `'STAGE_CLEAR'` \| `'STAGE_FAIL'` \| `'ALL_CLEAR'` |
| `└─ activeActor` | `'PLAYER' \| 'CPU'` | 現在手番のアクター（アイコンインジケーター表示用） |
| `└─ isMuted` | `boolean` | 右上スピーカー/ミュートアイコンの状態 |
| `└─ hitStopRemainingMs` | `number` | 強衝突時のヒットストップ残り時間（`40ms` 基準） |
| `└─ cameraShake` | `{ offsetX, offsetY, intensity }` | 衝突・落下時の減衰カメラシェイク量 |
| `└─ stageConfig` | `StageConfig` | 現在の机サイズ・材質テーマ・傷・陽だまり・結露源の構成データ |
| `└─ packetGrid` | `SpatialPacketGrid` | 気流・結露水膜・表面凹凸・温度を保持する空間パケット場参照 |
| `└─ obstacles` | `ReadonlyArray<ObstacleRenderState>` | 消しゴム・水筒などの立体障害物の位置・回転・高さデータ |
| `└─ rulers` | `ReadonlyArray<RulerRenderState>` | Z座標昇順（高いものほど手前）にソートされた定規の描画スナップショット |
| `   └─ id / owner / spec` | `string / RulerSpec` | 識別子、`'PLAYER' \| 'CPU'`、解決済み定規スペック |
| `   └─ position3D` | `{ x, y, z }` | 重心の3Dワールド座標 |
| `   └─ rotation3D` | `{ yaw, pitch, roll, isFlipped }` | 3D姿勢角および180度裏返り状態フラグ |
| `   └─ bendState` | `{ anchorLocal, bendDirLocal, bendRatio }` | チャージ中および発射直後の減衰振動における二次ベジェ曲線変形量 |
| `   └─ packetContactSummary` | `{ airRatio, isNegativeSnap, wetRatio, thermalLift }` | トレイル・波紋・水飛沫演出用の接触パケット集計値 |
| `   └─ speed / fallAnimProgress` | `number` | 水平速度、および机外落下時の縮小・傾き回転進行度 (`0..1`) |
| `└─ cursorState` | `PencilCursorRenderState` | カスタム鉛筆＋半透明キャップの座標、アンカー位置、発射方向、チャージ率、縁接近率 |
| `└─ effects` | `ReadonlyArray<VisualEffectItem>` | 正圧滑走トレイル、負圧急停止リング波紋、結露水飛沫パーティクル、衝突スパーク |
| `└─ bannerProgress` | `number` (`0..1`) | ステージ勝敗・全クリア時の言語ゼロ・シンボルバッジ演出進行度 |

---

## 4. 空間パケット演算（`SpatialPacketGrid`）と創発物理モデル

机領域 $(W \times H)$ を微細グリッド（1パケット = `4px × 4px` ワールド単位相当）に分割し、`Float32Array` ベースの SoA（Structure of Arrays）メモリレイアウトで60fps高速演算を行う。

| パケットデータ / 演算フェーズ | パラメータ・数式モデル | 創発する物理挙動とゲームプレイ効果 |
| :--- | :--- | :--- |
| **Packet State $p(i, j)$** | `SoA TypedArrays` | 各セルが保持する静的・動的環境パラメータ |
| `└─ gloss / roughness / tack` | `[0.0 .. 1.0]` | 平滑度（ツヤ）、微細凹凸（木目溝・深い傷）、高摩擦スポット（消しゴムカス等） |
| `└─ tiltVector` | `(tx, ty)` | 机面の微小傾斜による局所重力ドリフト成分 |
| `└─ windVector` | `(wx, wy)` | 窓からの横風気流ベクトル、および水筒・消しゴム背後での風遮蔽・カルマン渦ゆらぎ |
| `└─ humidity / temperature` | `[0.0 .. 1.0]` | 局所湿度と表面温度（直射日光スポットで高温、水筒周囲で低温・高湿） |
| `└─ condensationFilm` | `[0.0 .. 1.0]` | 動的水膜厚：高湿度・低温・弱風（風裏）で成長し、定規の高速通過風で吹き飛び乾燥する |
| **創発現象① 正圧エアクッション** | $\Delta P > 0$ （高速水平進入 × 高 `gloss`） | 動摩擦係数が $\mu \approx 0.02$ まで激減し、微小Z揚力が発生してエアホッケーのように滑走 |
| `└─ 発生条件` | 水平速度 $v > v_{\text{crit}}$ かつピッチ/ロール角が小、凹凸 `roughness` が閾値未満 | `SoundEngine.updateSlide()` の `airRatio` が上昇し、滑走トレイルが発生 |
| **創発現象② 負圧ダウンフォース急停止** | $\Delta P < 0$ （空気抜け相転移） | ベンチュリ負圧と吸着により動摩擦が $\mu \approx 0.45$ へ急増し、机に吸い付く急ブレーキが発生 |
| `└─ 発生条件` | 傷・木目溝（高 `roughness`）を跨いで空気層が破断した瞬間、または臨界速度 $v_{\text{crit}}$ 通過時（マイクロ渦ゆらぎ含む） | 空気抜け波紋リングを生成し、`SoundEngine.playSnapDown(false)` を発火 |
| **創発現象③ 結露（水膜メニスカス吸着）** | `condensationFilm > threshold` | 水の表面張力による強力な下向きメニスカス吸着力と高静止摩擦が発生 |
| `└─ 発生条件` | 低温・高湿かつ障害物の風裏パケットに生成された水膜領域への進入・着地 | 不動の要塞陣地の構築や相手の貼り付け拘束が可能。着地時に水飛沫と `playSnapDown(true)` を発火、高速通過時は水膜を削り取る |
| **創発現象④ 陽だまりサーマル上昇気流** | 高 `temperature` 光スポット | 微弱な $+Z$ 上昇気流と空気膨張により有効接地圧が低下 |
| `└─ 発生条件` | 窓からの直射日光が差し込む高温パケット群を通過 | エアクッション滑走距離が伸び、かつ衝突・段差での乗り上げ（Z浮遊）が発生しやすくなる |
| **局所力と偏心トルクの積分** | $\vec{F} = \sum_{i \in \Omega} \vec{f}_i,\quad \vec{\tau} = \sum_{i \in \Omega} (\vec{r}_i \times \vec{f}_i)$ | 定規の左右で踏んでいるパケット（例：右半分がツヤ、左半分が傷や結露）の抗力差から自然なスピン・首振りが創発 |

---

## 5. 3D薄板物理・テーパーエッジ・Edge-Snap 発射フロー

| 機構 | 内部データ・演算フロー | 出力挙動 |
| :--- | :--- | :--- |
| **Edge-Snap チャージ＆発射** | `SnapController` → `GameBattleViewModel` → `PhysicsWorld` | えんぴつキャップによる押し付け〜弾き飛ばしの再現 |
| `└─ 1. アンカー固定 (Anchor)` | 定規上面ポリゴン内のクリック点をローカル座標 $\vec{r}_{\text{anchor}}$ として記録 | `SoundEngine.playPress()` 発火、キャップ先端が定規表面に密着 |
| `└─ 2. 曲がりチャージ (Bend)` | ドラッグ変位 $\Delta \vec{d}$ と定規剛性 $k$・厚み $t$ から弾性エネルギー $U = \frac{1}{2} k \|\Delta \vec{d}\|^2$ を蓄積 | ベジェしなり変形を更新し、変化量に応じて `SoundEngine.playCreak(bendRatio)` を発火 |
| `└─ 3. 縁越え解放 (Edge-Snap)` | カーソルが定規外形エッジを跨いで外に出た瞬間（またはドラッグ後の `pointerup` 時）にトリガー | 水平推進インパルス＋偏心距離 $\vec{r}_{\text{anchor}}$ による回転トルク（Yaw/Roll）＋しなり復元 $+Z$ インパルスを同時印加し、`playFlick(power)` 発火 |
| **3D薄板＆テーパーエッジ衝突** | `cannon-es` 複合剛体 / カスタム接触法線補正 | 真俯瞰でありながら立体的な重なり合いを実現 |
| `└─ 滑り込み（潜り込み）` | 薄いテーパーエッジ側が高速で相手側面へ進入した際、接触法線が相手を $+Z$ へ押し上げ自身は下に潜る | 相手定規を浮かせて摩擦を奪い、机外へ弾き出しやすくする |
| `└─ 乗り上げ＆裏返り` | 陽だまりサーマルやZ跳ね上がり成分を伴う衝突時、相手定規の背中に乗り上げ、強トルク時に180度ロール反転 | `Renderer` のZソート・動的スケール・ドロップシャドウ距離変化により直感的に立体視認可能 |

---

## 6. Repository データ定義（全5ステージ ＆ 定規バリエーション）

### 6.1 `RulerSpecRepository`（`src/core/RulerModels.ts`）

| `specId` | 形状・特徴 | 厚み $t$ / 剛性 $k$ | 物理特性・重心 |
| :--- | :--- | :--- | :--- |
| **`plastic_15cm`** | 15cm クリア直定規（Player標準 / Stage 1-2 CPU） | `2.0mm` / 標準 | 中心重心・バランス型・目盛り側テーパーエッジ |
| **`thin_pet_15cm`** | 薄型PET定規（Stage 2 等） | `1.5mm` / 柔軟（低 $k$） | 大きくしなりムチのように高初速で跳ねる・潜り込み特化・軽量 |
| **`set_square_30_60`** | 三角定規（Stage 3 CPU） | `2.2mm` / やや硬め | 直角寄り偏心重心・鋭角頂点による引っ掛け＆高スピン |
| **`protractor_180`** | 半円分度器（Stage 4 CPU） | `2.0mm` / 標準 | 直線辺寄り偏心重心・円弧エッジによる受け流しと曲線軌道 |
| **`heavy_aluminum`** | アルミ定規ボス（Stage 5 CPU） | `3.0mm` / 高剛性（高 $k$） | 高質量・底面滑り止めラバー帯（高摩擦耐性）を持つ重戦車 |

### 6.2 `StageEnvironmentRepository`（`src/core/StageData.ts`）

| Stage | 机環境テーマ | 空間パケット特徴・配置ギミック | 対戦CPU構成 |
| :--- | :--- | :--- | :--- |
| **Stage 1** | 標準の木目学習机 | 中央ツヤ滑走帯 ＋ 外周の木目溝（負圧急停止の基礎体験） | クリアオレンジ `plastic_15cm` |
| **Stage 2** | ステンレス・オフィスデスク | 全面超高 `gloss`（超高速エアクッション）＋ 対角線上の深い傷トラップ | 薄型高速 `thin_pet_15cm` |
| **Stage 3** | 窓際の風と水筒の影 | 左からの強い横風気流 ＋ 中央脇「冷たい水筒」障害物の風裏に広がる**結露（水膜吸着）ゾーン** | 三角定規 `set_square_30_60` |
| **Stage 4** | 陽だまりと消しゴム障害物 | 窓から差し込む高温**陽だまり（サーマル上昇気流）スポット** ＋ 弾性反発する消しゴム障害物 | 分度器 `protractor_180` |
| **Stage 5** | 放課後の総力戦デスク | 木目傷・横風気流・水筒裏の結露・西日の陽だまりが複合した最終環境 | 重戦車ボス `heavy_aluminum` |

---

## 7. サウンドイベント・マッピング定義（`SoundEngine`）

初回ポインター操作時に `AudioContext.resume()` を実行し、外部音声ファイルなしで以下の8系統を合成する。

| メソッド | 発火元データフロー | 波形合成アルゴリズム概要 |
| :--- | :--- | :--- |
| `playPress()` | `AnchorDown` 確定時 | 短周期ローパス・インパルスによる低い「コツッ」という接地音 |
| `playCreak(bendRatio)` | `BendDrag` 変化量が閾値を超えた時 | 微小ピッチ変調パルス列によるプラスチックの微かな軋み音 |
| `playFlick(power)` | `EdgeSnapFire` 解放時 | ホワイトノイズ超短パルス ＋ 高Qバンドパスフィルターによる鋭い「パシッ！」 |
| `playHit(impact)` | `PhysicsWorld` 剛体衝突イベント時 | 非整数倍2周波数の減衰サイン波＋三角波による硬質アクリル衝突音（「カチッ！」「ガツン！」） |
| `updateSlide(speed, airRatio)` | 毎フレーム滑走状態更新時 | ピンクノイズ ＋ 速度・`airRatio` 連動ローパスフィルターによる連続「サーッ…」空気摩擦音 |
| `playSnapDown(isWet)` | 負圧相転移 / 結露着地イベント時 | 負圧急停止時は「スッ…ピタッ」吸着音、結露水膜時はピッチ変調を加えた湿潤な「ピチャッ」吸着音 |
| `playFall()` | 重心が机外落下判定に入った瞬間 | `600Hz -> 110Hz` 周波数スイープダウン ＋ 低域着地パルス |
| `playResult(isWin)` | ステージ勝敗確定時 | 勝利時：明るい上昇アルペジオ和音 ／ 敗北時：短い下降2音 |
