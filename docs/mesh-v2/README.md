# Mesh v2

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

## 概要

複数の Smalruby インスタンス間で **broadcast event** と **グローバル変数** をリアルタイム共有する機能。子供たちが教室や家庭でネットワークを通じて連携した作品（複数人で協力するゲーム、リレー型のお絵描きなど）を作れるようにする。

旧 Mesh (v1) は外部サービス Skyway に依存していたが、v1 のサービス停止に伴い、AWS AppSync + DynamoDB をバックエンドに自社で再構築したのが Mesh v2。v1 拡張のランタイム（`scratch3_mesh/`）と依存の `skyway-js` は削除済みで、v1 のブロックを含む作品・スプライト・バックパックは読み込み時に v2 のブロックへ書き換える（[`docs/scratch-vm/serialization.md`](../scratch-vm/serialization.md) の「Mesh v1 → v2 マイグレーション」）。

## ユーザーストーリー

- **小学生**として、友達のスモウルビーと自分のスモウルビーで「メッセージを送る」「相手の変数を読む」をして、複数人で動くゲームを作りたい
- **教師**として、教室全員がインターネット越しに簡単な合言葉でグループに入れて、リアルタイム通信を体験させたい
- **家庭学習中の子**として、別の場所にいる家族や友達と画面を分けて協力プレイができる作品を作りたい

## 話題ごとのファイル

コードのコメントやほかの docs が、この README の節として名前を挙げているものは、次のファイルにある。

| ファイル | 中の見出し |
|---|---|
| [`classroom.md`](classroom.md) | クラス管理との連動 ／ 出席番号（グループ名・ノード ID） ／ 出席番号でつながる ／ クラスで読み込んだ作品の接続モーダル自動表示 ／ 先生の画面でメッシュの様子を見る |
| [`status-window.md`](status-window.md) | 状態と履歴のウィンドウ |
| [`delivery.md`](delivery.md) | ポーリングでメッセージを読む位置 ／ グループを抜けたあとに届いた返事 ／ グループを抜けるときに、まだ送っていないメッセージ |
| [`boost.md`](boost.md) | メッシュブーストモード ／ ブーストを切る ／ 3 人のグループで測った値（stg） |
| [`practice.md`](practice.md) | ひとりで使える練習相手 ／ レッスンの練習相手（ブラウザの中で折り返す） |
| [`one-time-connection.md`](one-time-connection.md) | 1 回の接続だけ、別のドメインでつなぐ（席番号を外す・切れたら元のクラスに戻る・台数・切れたわけ） |
| [`../play/README.md`](../play/README.md#作った生徒の端末とつながる) | QR コードで開いたスマホと、作った生徒の端末をつなぐ画面（1 回の接続だけのドメインを使う） |
| [`cost.md`](cost.md) | AWS のコスト試算 |

## UI / 操作フロー

1. ブロックパレットの「拡張機能を追加」から **Mesh** を選ぶ
2. 接続モーダル (`connection-modal`) が開く。**ホスト**として新しいグループを作るか、**メンバー**として既存グループ名で参加するかを選択

   ![接続モーダル初期画面](screenshots/0101-modal-initial-1280x800.png)

3. ホスト選択時：自動的にランダムグループ名（例: `【いきたにんた】`）が割り当てられて登録完了

   ![ホスト登録完了](screenshots/0102-modal-host-created-1280x800.png)

4. 「エディターへ行く」でブロックパレットに戻ると、メッシュカテゴリに緑チェックが付く

   ![ブロックパレット - mesh 接続済み](screenshots/0201-block-palette-active-1280x800.png)

5. メニューバーの「メッシュ」をクリックすると、ドメイン / グループ名 / **接続期限のカウントダウン** が確認できる

   ![メッシュメニューの接続状態](screenshots/0202-menu-status-with-timer-1280x800.png)

   メッシュカテゴリのブロックは少なく、`センサーの値` で他ノードのグローバル変数を読み取るのが基本。

   ![メッシュ ブロックパレット](screenshots/0301-block-palette-only-1280x800.png)

6. 接続後、`broadcast` ブロックでイベント送信、グローバル変数の自動同期、`mesh.sensor_value(name)` で他ノードの値読み取りが可能に
7. グループの最大接続時間は **35 分**（`MESH_MAX_CONNECTION_TIME_SECONDS`）

通信モードは環境に応じて自動選択される：

| モード | リアルタイム配信 | 環境制約 |
|---|---|---|
| **WebSocket** | AppSync subscription | プロキシ/フィルタが WebSocket を許可 |
| **Polling** | 2 秒周期の query | フォールバック（403/503 で WebSocket 不可な環境）|

URL パラメータ `?force_polling=1` でクライアント側から強制 polling 化できる。

接続が切れると「メッシュへの接続が失われました」の知らせを 1 つ出す。どこからつなぎ直しても、つながったら自動で消え、つなぎ直せなかったら残る（切れたあとにつなぐ画面を開くと、開いているあいだは画面にかぶらないように隠す。つなぐ画面を開いたまま切れたときは、画面の上に出す）
（`packages/scratch-gui/src/lib/vm-listener-hoc.jsx`。ほかの、つないで使う拡張機能も同じ・`docs/adr/0014-close-connection-lost-alerts-when-connected.ja.md`）。

WebSocket モードでの参加（ホストになる・グループに入る）の流れ:

- 購読の準備の合図（AppSync の start_ack）が届くまで「接続中」のままにする（最大 `subscriptionReadyTimeoutMs` = 10 秒）。準備の前に「つながった」にすると、その間にほかの人が送ったメッセージを受け取れないため。
- 10 秒たっても届かない、または購読がエラーになったときは、購読を 1 回だけ張り直す。それでもだめなら切断して接続を失敗にする（理由 `subscriptionFailed`）。購読が死んだまま「つながった」表示になり、メッセージが来なくなるのを防ぐため。
- 抜けてすぐつなぎ直しても、はじめてつなぐときと同じように届く。購読のライブラリは、どの WebSocket の `close` でも「いまの接続が切れた」とみなして購読を全部張り直し、ブラウザの `close` は閉じてからしばらく遅れて届く。前の接続の `close` が新しい購読を切らないよう、自分で閉じた接続は、その場で 1 回だけ「閉じた」と伝える（`subscription-socket.js`。合図が途切れて張り直すときも同じ）。サーバーや回線が切った接続は、これまでどおり自動で張り直す。
- つなぐ前から動いている作品も、つないだあとの「送る」は相手に届く。はじめてつないだときに「送る」と変数のブロックの関数を差しかえ、VM が覚えている前の関数を忘れさせる（パレットで押したブロックも。`setOpcodeFunctionHOC`）。
- 制限: start_ack のあとも数秒（stg の実測で 3〜6 秒）は、AppSync の側でデータ（変数）やメッセージの一部が配信されないことがある。
  - **データ**: サーバーに残っている値を、つないでから 2・4・7 秒後（`joinDataSyncDelaysMs`）に取り直し、そのあとは 15 秒ごとの同期で追いつく。問い合わせを待つ間に購読で届いた新しい値は、取り直した古い値で上書きしない。グループを抜けると残りの取り直しは止まる。
  - **データの取り直しで戻らないもの**: サーバーは、ノードごと・変数ごとに、最後に送られた値と時刻を残す（クライアントは変わった変数だけを送る）。そのため、あとから参加した人も、参加の前に送られた変数を読める。ただし、その端末が 10 分（`MESH_MEMBER_HEARTBEAT_TTL_SECONDS`）のあいだ変数を 1 つも送らないと、その端末の変数はサーバーから取り直せなくなる。その変数がもう一度送られれば届く。
  - **名前を変えた・消した変数**: 古い名前の値は、その端末がグループを抜けるか、グループが解散するまで残る（10 分送らないあいだも返らない）。参加したままの端末にも同じように残るので、あとから参加した人とそろう。
  - **メッセージ**: WebSocket モードのイベントはサーバーに残らないため、クライアントからは取り直せない（届かないまま）。

### 見た目のきまり（デザインシステム）

メッシュの画面は [`../design-system/`](../design-system/) に合わせる。メッシュは「つなぐ」画面なので、接続のモーダルと状態と履歴のウィンドウの見出しは**濃い緑**（`$extensions-tertiary`）で、題は**太字 1.2rem**（白い文字を WCAG の大きい文字にして AA を満たす）。ヘッダーに小さい文字は置かない（接続のモーダルの「ヘルプ」は、どの画面でも本文の下・`meshV2-help`。`src/components/connection-modal/mesh-v2-help-row.jsx`）。

- 操作のボタンは紫: 主ボタン（［つなぐ…］・出席番号の［つなぐ］など）は `$color-primary`、ほかは副ボタン（白・灰色の枠）。緑のボタンは作らない。ホバーの見た目は付けない。
- 選ばれた状態も紫: ウィンドウのタブ（白い地・紫の文字・下の紫の線）、出席番号の自分・選んだ番号、ステージの上のボタンは緑の旗と同じ小さいアイコンのボタンの形（ホバーは淡い紫、開いている間は少し濃い紫 `$color-primary-transparent`）。
- フォーカスは `:focus-visible` で 2px の紫の線（濃い緑の見出しの上は白）。入力欄は紫の枠と輪。
- 色の付いた文字を本文に使わない。「送った／受け取った」はお知らせ・注意のアラートの色の組の札、止まっている知らせは注意のアラートの形。
- 状態と履歴のウィンドウは浮いたパネル（チュートリアルのカードの枠・影・角丸 0.75rem）。
- CSS は `src/css/smalruby-tokens.css` を `@import` して、色・余白・角丸・文字をトークンで書く。

## 主要ファイル

### scratch-gui

- **拡張機能登録**: `packages/scratch-gui/src/lib/libraries/extensions/index.jsx` — `extensionId: 'meshV2'`
- **接続 UI（接続モーダルの mesh-v2 専用ステップ）**:
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-initial-step.jsx`
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-network-filtered-step.jsx`
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-scanning-step.jsx`
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-classic-methods.jsx` — クラス参加中の生徒の画面で従来の 2 つをたたむ
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-seat-entry.jsx` / `mesh-v2-seat-pick-step.jsx` / `mesh-v2-seat-wait-step.jsx` / `mesh-v2-seat-status-line.jsx` / `mesh-v2-seat-invite-step.jsx` + `mesh-v2-seat-connect.css` — 出席番号でつながる（画面 1・2・3・5 と「呼ばれています」）
  - `packages/scratch-gui/src/containers/mesh-v2-seat-connect.jsx` — 番号を選ぶ・待ち合わせのコンテナ
- **出席番号でつながるの決まりとデータ**: `packages/scratch-gui/src/lib/mesh-v2-seat-connect.js`（純粋関数）、`packages/scratch-gui/src/lib/mesh-v2-seat-snapshot.js`（照会と一覧の読み直し）
- **先生の画面のメッシュの様子**（数と、まだの番号）: `packages/scratch-gui/src/lib/classroom-mesh-nodes.js`（問い合わせ）、`packages/scratch-gui/src/lib/classroom-mesh-reader.js`（課題ごとに共有する読み手）、`packages/scratch-gui/src/lib/classroom-mesh-status.js`（数え方）、`packages/scratch-gui/src/containers/use-classroom-mesh-status.js`（画面が使うフック）、`packages/scratch-gui/src/components/classroom-teacher-panel/panel-mesh.jsx`（パネル）、`packages/scratch-gui/src/components/classroom-modal/projection-mesh.jsx`（映す画面）
- **状態管理**: `packages/scratch-gui/src/reducers/mesh-v2.js`
- **状態と履歴のウィンドウ**: `packages/scratch-gui/src/components/mesh-status-popup/`、`packages/scratch-gui/src/containers/mesh-status-popup.jsx`、`packages/scratch-gui/src/components/mesh-status-button/`、`packages/scratch-gui/src/components/connection-modal/mesh-v2-open-status-button.jsx`、`packages/scratch-gui/src/lib/mesh-v2-status.js`、`packages/scratch-gui/src/lib/use-mesh-v2-presence.js`
- **メッシュブーストの画面**: `packages/scratch-gui/src/components/mesh-boost-indicator/`（ロケット）、`packages/scratch-gui/src/lib/use-mesh-boost-status.js`（VM の状態を読む）、`packages/scratch-gui/src/lib/mesh-boost-screen.js`（出す条件と残りの分の決まり）、`packages/scratch-gui/src/containers/mesh-boost-context.jsx`（課題・全画面を VM に知らせる）
- **ひとりで使える練習相手**: `packages/scratch-gui/src/lib/mesh-practice/`（`partner.js` / `loopback.js` / `storage.js` / `use-mesh-practice-partner.js`）、`packages/scratch-gui/src/components/mesh-practice-partner/`
- **Ruby 連携**:
  - `packages/scratch-gui/src/lib/ruby-generator/mesh_v2.js` — Ruby コード → mesh ブロック変換
  - `packages/scratch-gui/src/lib/ruby-to-blocks-converter/mesh_v2.js` — mesh ブロック → Ruby コード

### scratch-vm（拡張機能本体）

`packages/scratch-vm/src/extensions/scratch3_mesh_v2/`:

| ファイル | 責務 |
|---|---|
| `index.js` | scratch 拡張ブロック定義、UI 連携。グローバル変数の変更を送るためのフック（`setVariableFunctionHOC`: つないだときにステージの `createVariable` / `setVariableValue` などを包む。作品を読み込み直すとステージが新しくなるので、`PROJECT_LOADED` で新しいステージも包み直す。これで読み込み直したあとも「変数を作る」と名前の変更がすぐ送られる。ブロックでの変更は `data_setvariableto` / `data_changevariableby` のフック（`setOpcodeFunctionHOC`）で送る。モニターのスライダーは変数の値を直接書きかえるので、どちらのフックも通らない。その分は `data-sender.js` の毎フレームの見張りで送る） |
| `mesh-service.js` | ファサード。各 manager mixin を集約 |
| `mesh-client.js` | Apollo Client、GraphQL endpoint URL |
| `subscription-socket.js` | 購読の WebSocket を作る所。自分で閉じた接続の `close` が、あとから新しい購読を切らないようにする |
| `gql-operations.js` | GraphQL queries / mutations / subscription 定義 |
| `network-filter.js` | エラー分類、503 検出、testWebSocket |
| `periodic-sync.js` | WebSocket モード時の 15 秒 fallback と、つないだ直後の数回の取り直し (`fetchAllNodesData`) |
| `polling-client.js` | Polling モードの 2 秒周期 (`pollEvents` / `POLL_GROUP_DATA`) |
| `subscription-manager.js` | WebSocket subscription 受信 |
| `heartbeat-manager.js` | host/member heartbeat と接続タイマー |
| `data-sender.js` | グローバル変数送信 (REPORT_DATA)。`sendChangedGlobalVariables` が毎フレーム（`BEFORE_STEP`）ステージの変数を「最後に送った値」（`latestQueuedData`）と比べ、ブロックを通らずに変わったもの（モニターのスライダーなど）を送る。ブロックで送った値は「最後に送った値」と同じなので 2 回は送らない。送るのは 1 秒の rate limit を通るので、スライダーを動かし続けても REPORT_DATA は 1 秒に 1 回まで |
| `broadcast-receiver.js` | 受信した event を順序保証して Scratch broadcast に流す |
| `event-sender.js` | `fireEvent` キューイング + バッチ送信 + orderKey 生成 |
| `group-lifecycle.js` | createDomain / createGroup / joinGroup / leaveGroup |
| `rate-limiter.js` | `sendData` の rate limit + マージ |
| `utils.js`, `name-search-utils.js` | URL パラメータ、グループ名検索 |
| `seat-naming.js` | 出席番号入りのグループ名・ノード ID の組み立てと読み取り |
| `message-value.js` | 値つきメッセージの値の決まり（文字列にする・1,000 文字で切る・スレッドに持たせるプロパティ名） |
| `status-history.js` | 状態と履歴のウィンドウ用: 送った・受け取ったメッセージの履歴（メモリに 50 件）と、30 秒に 1 回までのノード一覧の問い合わせ |
| `status-snapshot.js` | 状態と履歴のウィンドウに渡す値（接続・人数・相手ごとの変数・履歴）を手元の値だけで作る |
| `boost.js` | メッシュブーストモード（状態・グループへの合図・送りたかった回数・自動で入る条件・ブースト中の送りと読みの決まり） |
| `one-time-connection.js` | 1 回の接続だけ別のドメインでつなぐ（つなぐ・やめる・台数・切れたわけ） |
| `one-time-domain.js` | 上の接続のあいだの、ドメインとノード ID の出し入れ |

### infra/smalruby-mesh-v2 (CDK + AppSync + DynamoDB)

サーバー側実装。詳細は専用ドキュメントを参照：

- [`infra/smalruby-mesh-v2/docs/architecture.md`](../../infra/smalruby-mesh-v2/docs/architecture.md) — システムアーキテクチャ、データフロー、テーブル設計
- [`infra/smalruby-mesh-v2/docs/api-reference.md`](../../infra/smalruby-mesh-v2/docs/api-reference.md) — GraphQL スキーマ完全リファレンス
- [`infra/smalruby-mesh-v2/docs/deployment.md`](../../infra/smalruby-mesh-v2/docs/deployment.md) — デプロイ手順
- [`infra/smalruby-mesh-v2/docs/development.md`](../../infra/smalruby-mesh-v2/docs/development.md) — 開発ガイド
- [`infra/smalruby-mesh-v2/docs/operations.md`](../../infra/smalruby-mesh-v2/docs/operations.md) — モニタリング・コスト・スケーリング

## 関連ブロック

Mesh 拡張機能のブロックは「メッセージ送信」「他ノードの変数読み取り」が中心：

| ブロック ID | 説明 |
|---|---|
| `meshV2_broadcast` | 名前付きイベントを送信 |
| `meshV2_broadcastAndWait` | イベント送信して受信側の処理完了を待つ |
| `meshV2_whenIReceive` | イベント受信時の Hat ブロック |
| `meshV2_getSensorValue` | 他ノードのグローバル変数を読み取り |
| `meshV2_broadcastWithValue` | 値といっしょにメッセージを送る（同じ名前は、値があってもなくても 1 秒の間で最後に送ったものだけ送る。詳細は [`docs/extension-mesh-v2/`](../extension-mesh-v2/README.md#値つきメッセージといっしょに送るとメッセージの値)） |
| `meshV2_messageValue` | そのスクリプトを動かしたメッセージの値 |

> 各ブロックの詳細仕様は [`docs/smalruby-language-spec-extensions.ja.md`](../smalruby-language-spec-extensions.ja.md) を参照。

## 設定・データ永続化

### 環境変数（クライアント側、`.env`）

- `MESH_GRAPHQL_ENDPOINT` — AppSync GraphQL エンドポイント
- `MESH_API_KEY` — API キー
- `MESH_AWS_REGION` — リージョン (`ap-northeast-1`)
- `MESH_BOOST` — `off` でメッシュブーストモードを切る。設定なし・空・ほかの値は入（[`boost.md`](boost.md) の「[ブーストを切る](boost.md#ブーストを切る)」）

### localStorage

- `mesh_v2_domain` — ユーザー固有のドメイン名（CRC32 ハッシュベース）。[1 回の接続だけのドメイン](one-time-connection.md)は入れない
- `smalruby:meshPracticePartner` — ひとりで使える練習相手の設定（`{version: 1, projects: {'id:<作品 ID>': 設定}}`、20 作品まで）。作品の ID が無い作品は sessionStorage の同じキー（`{version: 1, settings: 設定}`）。作品には入れない

### URL パラメータ

- `?force_polling=1` — Polling モード強制（前からの名前 `?mesh_polling=1` も使える）
- `?mesh=<ドメイン>` — ドメインを指定する（localStorage より優先）

## コスト

詳細試算は **[`cost.md`](cost.md)** を参照。AppSync + DynamoDB の per-operation 単価と production 設定での月額試算を網羅。

## 開発・テスト

mesh は最重要機能のため、関連コードを変更したときは必ず **Playwright によるデグレ確認** を実施する。手順は `.claude/rules/scratch-gui/mesh.md` の「デグレ確認手順」を参照（heartbeat TTL の関係で 5 分以内に完了させること）。

```bash
# 単体テスト
bin/dx bash -c "cd packages/scratch-vm && npm exec tap -- test/unit/mesh_service_v2*.js"

# integration test
bin/dx bash -c "cd packages/scratch-vm && npm exec jest test/integration/extensions/mesh-v2-*.test.js"
```

## 関連ドキュメント

- [`cost.md`](cost.md) — AWS コスト試算
- [`docs/extension-mesh-v2/`](../extension-mesh-v2/) — 拡張機能としての観点 (準備中、本ページとの分担は要検討)
- `.claude/rules/scratch-gui/mesh.md` — クライアント側開発ルール、デグレ確認手順
- `.claude/rules/infra/smalruby-mesh-v2.md` — サーバー側開発ルール

## 関連 Issue / PR

- 旧 Mesh (v1) → v2 移行: 複数の関連 Issue
- Issue #554 (pollGroupData 統合) — PR #564
- Issue #555 (プロトコルロギング) — PR #557
- Issue #556 (orderKey によるイベント順序保証) — PR #563
- Issue #566 (mesh-service.js 責務分割) — PR #569
- Issue #592 (Skyway 停止対応によるバックパック自動マイグレーション)
