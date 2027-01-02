---
paths:
  - "packages/scratch-vm/src/extensions/scratch3_mesh_v2/**"
  - "packages/scratch-vm/test/**/*mesh*"
  - "packages/scratch-vm/test/**/*mesh*/**"
  - "packages/scratch-gui/src/**/*mesh*"
  - "packages/scratch-gui/src/**/*mesh*/**"
  - "packages/scratch-gui/test/**/*mesh*"
  - "infra/smalruby-mesh-v2/**"
  - "docs/mesh-v2/**"
  - "docs/extension-mesh-v2/**"
  - "tools/playwright-verify/*mesh*"
---

# Mesh v2 Extension

Smalruby の mesh 拡張は、複数の Smalruby インスタンス間で **broadcast event** と **global variable** をリアルタイム共有する機能。AWS AppSync (GraphQL) をバックエンドに使う。

mesh は **最重要機能** のため、関連コードを変更したときは必ず本ドキュメントの「デグレ確認手順」に従って Playwright で検証する。

## 機能概要

| 共有対象 | 仕組み | 関連クライアント API |
|---------|--------|---------------------|
| Broadcast event | host/member が `broadcast` ブロックを発火 → AppSync mutation → 全ノードに配信 | `fireEvent(name, payload)` |
| Global variable (scalar) | ステージのグローバル変数を 1 秒ごとに rate-limit してデルタ送信 | `sendData([{key, value}])` |
| Sensor value (read) | 他ノードから受信した変数を最新タイムスタンプ優先で読む | `mesh.sensor_value(name)` (Ruby) / `meshV2_getSensorValue` (block) |

`fireEvent` のまとめ方 (#1843): 1 秒のまとめ送りの中で、同じ名前のメッセージは値があってもなくても最後に送ったものだけを、最後に送った位置に残す（payload は 1,000 (`String#length`) で切る）。

### 通信モード (host / member の両方が同じモードで動く)

| モード | リアルタイム配信 | 1 秒未満の遅延 | 環境制約 |
|--------|----------------|--------------|----------|
| **WebSocket** | AppSync subscription (`onMessageInGroup`) | ✅ | プロキシ/フィルタが WebSocket をブロックしない環境 |
| **Polling** | クライアントが 2 秒ごとに `pollGroupData` を query (issue #554) | ⚠️ 最大 2 秒 | フォールバック。403/503 で WebSocket が張れない環境 |

WebSocket / Polling の判定は `testWebSocket()` で行い、`useWebSocket: false` をサーバーに送ると polling グループとして作成される。URL パラメータ `?force_polling=1` でクライアント側から強制的に polling にできる。

### グループライフサイクル

- グループの最大接続時間は **35 分** (サーバー側 `MESH_MAX_CONNECTION_TIME_SECONDS` で制御)
- ただし **stg / 開発時の試験的な再接続では heartbeat TTL が 5 分** になる構成があり、デグレ確認では **5 分以内に検証を完了** すること
- host が `dissolveGroup` を呼ぶか接続上限に達すると全 member が自動切断される

## ファイル構成

### scratch-vm (本体)

`packages/scratch-vm/src/extensions/scratch3_mesh_v2/`

| ファイル | 行数目安 | 責務 |
|---------|---------|------|
| `index.js` | ~620 | scratch 拡張ブロック定義、UI 連携、`new MeshV2Service` |
| `mesh-service.js` | ~320 | ファサード。constructor / cleanup / listGroups / Object.assign で mixin 集約 |
| `mesh-client.js` | ~40 | Apollo Client, GraphQL endpoint URL |
| `subscription-socket.js` | ~40 | 購読のライブラリが使う WebSocket。自分で閉じた接続の遅れた `close` を、新しい購読に届かせない |
| `gql-operations.js` | ~290 | GraphQL queries / mutations / subscription の定義 |
| `network-filter.js` | ~170 | エラー分類, 503 検出, testWebSocket |
| `periodic-sync.js` | ~70 | WebSocket モード時の 15 秒 fallback (`fetchAllNodesData`) |
| `polling-client.js` | ~210 | Polling モードの 2 秒周期 (`pollEvents` / `POLL_GROUP_DATA`)。読む位置の決まり（2 秒戻って読み、読んだものを除く。自分の送りで進めない）もここ |
| `subscription-manager.js` | ~100 | WebSocket subscription 受信 (`onMessageInGroup`) と dispatch |
| `heartbeat-manager.js` | ~140 | host/member heartbeat と接続タイマー |
| `data-sender.js` | ~230 | グローバル変数送信 (REPORT_DATA), `getRemoteVariable`。ブロックを通らない変更（モニターのスライダー）は `sendChangedGlobalVariables` が毎フレーム（`BEFORE_STEP`）見つけて同じ rate limit で送る |
| `broadcast-receiver.js` | ~175 | 受信した event を順序保証して Scratch broadcast に流す |
| `event-sender.js` | ~220 | `fireEvent` キューイング + バッチ送信 (FIRE_EVENTS / RECORD_EVENTS) + orderKey 生成 |
| `group-lifecycle.js` | ~230 | createDomain / createGroup / joinGroup / leaveGroup |
| `rate-limiter.js` | ~220 | `sendData` の rate limit + マージ |
| `utils.js` | ~70 | URL パラメータパース, ドメイン localStorage |
| `name-search-utils.js` | ~55 | グループ名検索のひらがな→hex 変換 |
| `status-history.js` | ~130 | 状態と履歴のウィンドウ用: 送った・受け取ったメッセージの履歴（メモリに 50 件）と、30 秒に 1 回までの `listNodesInGroup`（#1844）。記録は送受信の try の外・失敗しても送受信に影響させない |
| `status-snapshot.js` | ~100 | 状態と履歴のウィンドウに渡す値を手元の値だけで作る（通信しない）。ホストは `listNodesInGroup` に入らないので `groupHostId`（サーバーの `hostId`）から足す |
| `boost.js` | ~530 | メッシュブーストモード（状態・合図・自動で入る条件・ブースト中の送りの決まり）。詳しくは `docs/mesh-v2/boost.md` |
| `one-time-connection.js` / `one-time-domain.js` | ~300 / ~120 | 1 回の接続だけ別のドメインでつなぐ（席番号を外す・切れたら元のドメインと席に戻す）。詳しくは `docs/mesh-v2/one-time-connection.md` |

mesh-service.js は **mixin パターン** で各 manager を `Object.assign(MeshV2Service.prototype, XxxMixin)` として集約している (issue #566)。`this.X` 参照はすべて MeshV2Service インスタンスを指すため、外部 API は単一のクラスに見える。

### scratch-gui (UI / 接続ダイアログ)

| ファイル | 責務 |
|---------|------|
| `src/components/connection-modal/mesh-v2-*.jsx` | 接続ステップの UI |
| `src/reducers/mesh-v2.js` | 接続状態の Redux state |
| `src/lib/ruby-generator/mesh_v2.js` | Ruby コード → mesh ブロックへの変換 |
| `src/lib/ruby-to-blocks-converter/mesh_v2.js` | mesh ブロック → Ruby コード |

### infra/smalruby-mesh-v2

サーバー側 (CDK + AppSync + DynamoDB)。詳細は `.claude/rules/infra/smalruby-mesh-v2.md`。

### 関連ドキュメント

- `infra/smalruby-mesh-v2/docs/architecture.md` — システム全体図
- `infra/smalruby-mesh-v2/docs/api-reference.md` — GraphQL スキーマ
- `infra/smalruby-mesh-v2/docs/operations.md` — CloudWatch ログ運用
- `docs/mesh-v2/cost.md` — コスト試算

## 開発の流れ

### 1. クライアント側の変更

1. **TDD で書く** — `test/unit/mesh_service_v2_*.js` (tap) で RED → GREEN → REFACTOR
2. `bin/dx bash -c "cd packages/scratch-vm && npm run lint"`
3. 関連 unit test を実行: `bin/dx bash -c "cd packages/scratch-vm && npm exec tap -- test/unit/mesh_service_v2_*.js test/unit/extension_mesh_v2*.js"`
4. push (CI が integration を含む全テストを実行)
5. **マージ前に必ず本書「デグレ確認手順」を実行**

### 2. mixin に変更を入れる場合

各 mixin は **MeshV2Service.prototype** に `Object.assign` で集約される。新しい mixin を追加する場合:

```javascript
// new-mixin.js
const NewMixin = {
    myMethod() { /* uses this.* */ },
};
module.exports = { NewMixin };

// mesh-service.js
const { NewMixin } = require('./new-mixin');
// ...
Object.assign(MeshV2Service.prototype, NewMixin);
```

### 3. サーバー側の変更

`.claude/rules/infra/smalruby-mesh-v2.md` を参照。CDK deploy の前後で:
1. `infra/smalruby-mesh-v2/spec/requests/` の RSpec を更新
2. `bundle exec rspec spec/requests/<対象>` で stg 確認
3. stg → prod の順でデプロイ
4. クライアント側のデグレ確認 (本書) を実行

## デグレ確認手順 (Playwright)

mesh 関連の変更時は必ず実行する。 **5 分以内** に完了すること (heartbeat TTL 制約)。

### 準備済み E2E リグレッションスクリプト (`tools/playwright-verify/`)

mesh のリグレッション確認には `tools/playwright-verify/` の **スタンドアロン Playwright スクリプト**が用意されている（CI 非組込・手動 `node <script>.mjs`、各自の browser を起動）。一覧は `tools/playwright-verify/README.md`。

| スクリプト | 検証対象 |
|-----------|---------|
| `verify-mesh-v2-boost.mjs` | **下の Step 3・4 とメッシュブースト**。1 つの画面に 2 人分を作り、WebSocket とポーリングを同時に確かめる（1 分ほど。ブランチのプレビューの URL を `BASE_URL` に渡す） |
| `verify-mesh-v2-reconnect.mjs` | **抜けてすぐつなぎ直しても、はじめてつなぐときと同じようにメッセージが届くこと**（WebSocket の購読・接続を変えたとき。6 回分を 1 分半ほど） |
| `verify-mesh-v2-one-time.mjs` | **1 回の接続だけのドメイン**。1 つの画面に 2 台分を作り、WebSocket とポーリングを同時に確かめる（1 分ほど。ドメイン・席・切れ方を変えたとき） |
| `verify-mesh-boost-screen.mjs` | **メッシュブーストの画面**（全画面のロケット）。サーバーには送らない（30 秒ほど） |
| `verify-mesh-boost-group.mjs` | **メッシュブーストの速さ・入る条件・終わり**。3 人のグループを本物の画面と作品で通し、通信の回数を数える（ブーストか送りの間隔を変えたとき。場面ごとに 1 分半〜4 分） |
| `mesh-host-chrome.js` | **人間に見せる確認**（下の節）。`node` では動かさず、Playwright MCP（ホストの Chrome）に渡す |
| `mesh-v2-classroom-binding.mjs` | **mesh v2 ↔ クラス管理ドメイン連動の本命リグレッション**。teacher/student 2 タブで参加コード→ `state.scratchGui.meshV2.domain` 一致、接続モーダル入力欄 disabled、解除時の復元 |

実行（dev server 起動 + `.env` の `DEV_BYPASS_TOKEN`/mesh/classroom エンドポイントが前提）:

```bash
cd tools/playwright-verify
node mesh-v2-classroom-binding.mjs           # コンテナ内: headless 既定で実行・assert 後 exit 0
HEADLESS=false CHANNEL=chrome node mesh-v2-classroom-binding.mjs   # ホスト: 実 Chrome で目視
```

- **コンテナ（devcontainer）は画面が無いので必ず headless で実行**。`xvfb-run` は使わない。headful で見たいときはホスト側で `HEADLESS=false CHANNEL=chrome`（`KEEP_OPEN=1` で終了後も開いたまま）。
- mesh の**ユニット/インテグレーション**回帰は `bin/dx`/コンテナ内で: `npm exec tap -- test/unit/mesh_service_v2*.js test/unit/extension_mesh_v2*.js` と `test/integration/extensions/mesh-v2-*.test.js`。

### 人間に見せる確認（ホストの Chrome・4 分割）

メッシュの変更を**人間に確かめてもらうとき（リリース確認の人間の回など）は、いつもこの形**で行う（人間の決め・2026-12-31）。
**ホストで行う**（コンテナの AI は、指示書でホストの Claude に頼む。コンテナからホストの Chrome は使えない）。目視は人間、準備と操作はホストの AI。道具は `tools/playwright-verify/mesh-host-chrome.js`。1 つの場面は 1〜2 分。

- ホストの画面を 4 分割し、別々のブラウザの context のエディタを **0.5 倍に縮小して、俯瞰できる形**で並べる。
- 作品は、1 秒ごとに「自分が送った数」をメッセージと変数で送り、届いた数をステージに出す。届いているか・止まっているかが数字で分かる。
- どの窓がだれかを色の札で、いま何をしているかを画面の中の文で示す。押す前に、赤い枠で場所を見せる。

| 場面 | 窓 | 見ること |
|---|---|---|
| グループを移る（`rc.openMove` → `rc.move`） | 1 番（移る生徒）・2 番と 3 番（ホスト）・右下は 3 人の数字の表（緑 = 動いている・灰色 = 止まっている） | 移った先とだけ届き合う。前のグループは止まる。戻るとまた届く |
| いまの版と比べる（`rc.openCompare` → `rc.compare`） | 左が新しい版・右が develop。上が生徒・下がホスト | つなぐ・「状態と履歴」・ホストが抜けた知らせ・入り直しが、左右で同じ。文は道具も比べる（`text` の `same`） |

手順:

1. ホスト用の clone で `tools/host-playwright-mcp.sh` が動いているかと、プレビューの `version.json` が PR の先頭の版かを確かめる。
2. `mcp__playwright-headful__browser_run_code_unsafe` の `code` に、ホスト用の clone の道具のファイルの中身をそのまま渡す。
3. **先に AI だけで通し**（リハーサル）、動くことを確かめてから、何を見るかを伝えて人間の「進めて」を待ち、もう一度動かす。
   リハーサルを人間が見ていて OK と言えば、もう一度は要らない。
   ```javascript
   async (page) => { const rc = page.context().browser().__rc; await rc.openMove('https://preview.smalruby.app/<slug>/'); return rc.move(); }
   ```
   次の場面へは `await rc.closeWindows()` のあと `rc.openCompare(...)` → `rc.compare()`。
4. 返り値を見る: `bad`（stg でない送り先）と `errors` が空・`text` が全部 `same: true`・数が 1 秒に約 1 ずつ増えている。
5. 画を残す: `await rc.show('<名前>')` で 4 枚を並べ、続けて `browser_take_screenshot`（`filename` なし）で撮る。名前は `Object.keys(rc.shots)`
   （`joined`・`moved`・`returned`・`status`・`history`・`hostleft`・`rejoined`）。確認ページへの載せ方は `/release-check`。
6. 終わったら `await rc.close()`（作品を止め、メッシュを切断し、開いた窓だけを閉じる。返り値が全部 `disconnected`）。

はまった所（道具を直すとき）:

- **Playwright の `page.screenshot` は、縮小（`Emulation.setDeviceMetricsOverride` の `scale`）を外す。** 人間の見ている窓が急に大きくなる。
  エディタの窓は CDP の `Page.captureScreenshot` で撮る（道具の `rc.keep`）。外れたかは `rc.zoom()` で見る（`innerWidth` では分からない）。
- 縮小した窓では、マウスの座標が縮小の分だけずれ（(200, 100) が画面の中の (400, 200) になる）、`locator.click` が当たらない。要素の `click()` を呼ぶ。
- つながっているときの接続の画面は、パレットの右上の印の四角（`.blocklyTouchTargetBackground`）に `pointerup` を送ると開く
  （scratch-blocks のソースは `mouseup` だが、Blockly が `pointerup` に読みかえる。`click`・`mouseup` では開かない）。

### 事前準備

1. dev server を **対象の worktree** からマウントする:
   ```bash
   docker compose stop app && docker compose rm -f app
   docker compose up -d app   # CWD の worktree から /app にマウント
   docker inspect smalruby3-editor-app-1 --format '{{ range .Mounts }}{{ if eq .Destination "/app" }}{{ .Source }}{{ end }}{{ end }}'
   ```
2. `until curl -sf -o /dev/null http://localhost:8601; do sleep 5; done`

### Step 1: 単体テスト + 整形チェック (group 時間消費なし)

```bash
bin/dx bash -c "cd packages/scratch-vm && npm run lint"
bin/dx bash -c "cd packages/scratch-vm && npm exec tap -- test/unit/mesh_service_v2*.js test/unit/extension_mesh_v2*.js test/integration/extensions/mesh-v2-*.test.js"
```

すべて pass しないと先に進まない。

### Step 2: Playwright 事前チェック (group 時間消費なし)

接続前に検証可能なものをすべてここでやる。**5 分タイマーは消費しない**。

```javascript
// http://localhost:8601/?no_beforeunload=1&tab=ruby&ruby_version=2 を開いてから:
const vm = window.smalruby.vm;
await vm.extensionManager.loadExtensionURL('meshV2');
await new Promise(r => setTimeout(r, 500));

let req;
await new Promise(resolve => {
    window.webpackChunkGUI.push([['__probe__'], {}, r => { req = r; resolve(); }]);
});
const MeshV2Service = req.c['../scratch-vm/src/extensions/scratch3_mesh_v2/mesh-service.js'].exports;
window.__MeshV2Service = MeshV2Service;

// チェック:
// 1. 全 mixin メソッドが MeshV2Service.prototype に存在するか
// 2. constructor が落ちずに必須プロパティを初期化するか
// 3. testWebSocket() が解決するか (boolean)
// 4. createDomain() が成功するか (string が返る)
// 5. listGroups() が空配列を返すか
// 6. _generateOrderKey が `\d{14}-\d{7}` 形式 + 連番が単調増加するか
// 7. shouldDisconnectOnError / isNetworkFilterError のマトリクス
// 8. getRemoteVariable('any') が remoteData={} で null を返すか
```

### Step 3: WebSocket モード (group 時間 ~2 分消費)

```javascript
// 同じタブ内に host と node の 2 つの MeshV2Service を作る (2 タブを開く必要なし)
const ts = Date.now();
const domain = `ws-test-${ts}`;
const blocks = {
    runtime: window.smalruby.vm.runtime,
    opcodeFunctions: { event_broadcast: () => {} },
};

const host = new MeshV2Service(blocks, `host-${ts}`, domain);
host.testWebSocket = () => Promise.resolve(true);
await host.createGroup(`ws-grp-${ts}`);

const node = new MeshV2Service(blocks, `node-${ts}`, domain);
node.testWebSocket = () => Promise.resolve(true);
await node.joinGroup(host.groupId, host.domain, `ws-grp-${ts}`);

// 検証 (assertions):
// - host.useWebSocket === true && node.useWebSocket === true
// - host.subscriptions.length > 0 && node.subscriptions.length > 0
// - node.dataSyncTimer (15s periodic-sync 起動)
// - node.pollingTimer === null

// データ同期: host が REPORT_DATA mutate → node.remoteData[hostId] に反映 (subscription 経由)
// 期待: 4 秒以内に node.remoteData[hostId].score?.value === '42'

// イベント配信: node.broadcastEvent をフックしてから、ちがう名前で
//   host.fireEvent('a', '1'); host.fireEvent('b', '2'); host.fireEvent('c', '3');
// 期待: broadcastCalls の長さ 3、name/payload/orderKey が送信順と一致
// 同じ名前のまとめ (#1843): 1 秒以内に host.fireEvent('a', '1'); ('a', '2'); ('a', '3')
// 期待: broadcastCalls の長さ 1、payload は '3'（同じ名前は最後に送ったものだけ送る）

host.cleanup(); node.cleanup();
```

### Step 4: Polling モード (group 時間 ~2 分消費)

```javascript
// 同様の流れだが forcePolling = true
const host = new MeshV2Service(blocks, `pl-host-${ts2}`, domain2);
host.forcePolling = true;
host.useWebSocket = false;
await host.createGroup(`pl-grp-${ts2}`);

const node = new MeshV2Service(blocks, `pl-node-${ts2}`, domain2);
node.forcePolling = true;
node.useWebSocket = false;
await node.joinGroup(host.groupId, host.domain, `pl-grp-${ts2}`);

// 検証:
// - host.useWebSocket === false && node.useWebSocket === false
// - host.subscriptions.length === 0 (polling は subscription 張らない)
// - host.pollingTimer (2s pollEvents 起動)
// - host.dataSyncTimer === null (issue #554: polling では periodic-sync 起動しない)

// データ同期: host が REPORT_DATA mutate → node が pollGroupData で取得 (最大 2s 遅延)
// 期待: 6 秒以内に node.remoteData[hostId].kp1?.value === '999'

// イベント配信: node.broadcastEvent をフックしてから、ちがう名前で
//   host.fireEvent('alpha', '11'); host.fireEvent('beta', '12'); host.fireEvent('gamma', '13');
// fireEventsBatch は polling 時は RECORD_EVENTS を使う、node は pollGroupData の events で受け取る
// 期待: broadcastCalls の長さ 3、順序が送信順と一致
// 同じ名前のまとめ (#1843): 1 秒以内に host.fireEvent('alpha', '11'); ('alpha', '12')
// 期待: broadcastCalls の長さ 1、payload は '12'

host.cleanup(); node.cleanup();
```

### 完了基準

- Step 1: lint OK + 全 unit/integration test pass
- Step 2: 全 prototype メソッド + プロパティ + helper メソッドが正常動作
- Step 3: WebSocket でデータ + イベントが配信される、タイマー構成が正しい
- Step 4: Polling でデータ + イベントが配信される、タイマー構成が正しい

### よくある落とし穴

- **dev server のマウント**: `docker compose run` する CWD が worktree の root と一致するか必ず確認 (`docker inspect ... --format '{{ range .Mounts }}{{ if eq .Destination "/app" }}{{ .Source }}{{ end }}{{ end }}'`)
- **`bin/setup-worktree`**: 新しい worktree では `npm install` + `npm run build:dev` が必要 (詳細: `.claude/rules/git-workflow.md`)
- **テスト失敗の本物 / 偽陽性**: `dist/` や per-package `node_modules` が無いと jest や tap が解決失敗する。本物のリグレッションと区別するため、まず setup の完了を確認する
- **5 分タイマー**: createGroup から 5 分経過すると heartbeat 失効 → mutation が `GroupNotFound` で失敗する。新しい group を作り直す
- **同一タブ host + node**: 同じ JS context で host と node を作ると subscription が 1 つの WebSocket 接続を共有するが、AppSync 側では別個の subscription として扱われる。テスト目的では問題ない

## 参照

- issue #554 (pollGroupData 統合) — PR #564
- issue #555 (プロトコルロギング) — PR #557
- issue #556 (orderKey によるイベント順序保証) — PR #563
- issue #566 (mesh-service.js 責務分割) — PR #569
