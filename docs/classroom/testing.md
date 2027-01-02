# テスト

data-testid は、[画面カタログ](screens/README.md)のその画面のファイルにある（いまどの画面が出ているかを見分けるものは[共通の決まり](screens/common.md#画面全体の-data-testid)）。ここには書かない。

> **はじめて開いた端末には、メニューバーの「クラス」が無い。** 生徒は `?classcode=` か参加の記録（`smalruby:classroom`）を入れて開き、先生は設定の「クラス管理...」から入る。
> 入り方の正は [`.claude/rules/scratch-gui/e2e-test.md`](../../.claude/rules/scratch-gui/e2e-test.md) の「教科書にそろえた最初の画面での入り方」。

## Playwright MCP でのテスト

### 基本的なテスト URL

```
http://localhost:8601?no_beforeunload=1
```

### devlogin でのテスト（stg 環境）

```
http://localhost:8601?no_beforeunload=1&devlogin=<DEV_BYPASS_TOKEN>
```

`devlogin=<DEV_BYPASS_TOKEN>` を指定すると、Google ログインをバイパスして `DEV_BYPASS_TOKEN` で先生としてログインできます（stg/ローカル環境のみ）。先生ダッシュボードへは「⚙ 設定 → クラス管理」からアクセスしてください。

- **URL からは消える**: エディタは `devlogin` を読み取った直後に、アドレスバーの URL からこのパラメータだけを取り除きます（`history.replaceState`。ほかのパラメータとハッシュは残る）。スクリーンショット・履歴・共有した URL に値が写らないようにするためです。値はページを開いている間だけメモリに残り、保存されないので、**再読み込みするとログインは外れます**。もう一度 `?devlogin=` を付けて開いてください。
- **値を書かない**: トークンの値を PR / Issue のコメント・PR 本文・コミット（コード・テスト・メッセージ）・スクリーンショットの説明に書かないでください。手順は `?devlogin=<DEV_BYPASS_TOKEN>` / `Authorization: Bearer <DEV_BYPASS_TOKEN>` のように**キー名で**書き、値は `.env` から読みます。テストにはダミーの値を使います。
- **コミット前と CI で止まる**: 追跡ファイルに `DEV_BYPASS_TOKEN` の値（16 文字以上）が入っていると（`DEV_BYPASS_TOKEN=<値>` の形も、Playwright スクリプトや docs の手順に書いた `?devlogin=<値>` の URL の形も）、コミット前の検査（`.githooks/pre-commit`）と `npm run lint`（CI）が失敗します（`scripts/check-dev-bypass-token.mjs`）。空の値（`.env.example`）や `<DEV_BYPASS_TOKEN>` / `${DEV_BYPASS_TOKEN}` のようなプレースホルダー、`?devlogin=1` のような短いダミーは通ります。autopilot が GitHub に書くエラー文も `sanitizeForSurface` が `DEV_BYPASS_TOKEN=` / `devlogin=` / `Bearer` の値を伏せます。

### Google Classroom の取り込みを、人間のログイン無しで確かめる（stg）

`tools/playwright-verify/google-classroom-mock.mjs` を使う。Google のログインのボタンと許可の画面をブラウザの中で替え、stg のサーバーが
Google の代わりに答える（`infra/smalruby-classroom/lambda/google-classroom-mock.ts`。応答の形は本物から採った）。画面・サーバー・保存は本物のまま動く。

```js
const google = await installGoogleClassroomMock(context, { credential: DEV_TOKEN, onlyMyClasses: true });
```

- 場面（`ok`・`many`・`empty`・`denied`・`expired`・`noroster`・`nopost`・`notteacher`・`lostpost`・`closed`・`unchecked`）の一覧と使い方は、ファイルの頭のコメント。
- `?devlogin=` では Google の先生にならず、取り込みのボタンが出ない。ログインの画面の `google-mock-signin` を押す。
- `onlyMyClasses: true` で、クラスが 1 つも無い先生から始められる（stg の確認用の先生は、ほかの確認のクラスをたくさん持っている）。
- 作ったものは `google.cleanup()` で片づける。
- 課題の配信（`courseWork`）もモックが答える（形は本物から採った）。配信だけができない場面は `nopost`（許可が足りない）・`notteacher`（そのクラスの先生でない）・`lostpost`（課題はできたのに返事だけ失われる）。
  配信した課題は、サーバーのプログラムが動いているあいだだけ覚える。まだ形を採っていない呼び出し（トピックを作る など）は 501 になる。
- まとめて取り込み、標準課題を割り当てる流れ（途中で切れたときのやり直しを含む）は `verify-classroom-prepare.mjs` で確かめる（`ONLY=lost`・`ONLY=odd,plain` のように場面を絞れる）。English・「にほんご」の画面は `ONLY=lang`、取り込みから続きまでの通しは `ONLY=through`、クラスの無いアカウントからつなぎ直して続けるのは `ONLY=empty`、クラスを選ぶ画面でアカウントを選び直すのは `ONLY=choose-account`、「なにもしない」のクラスと席の断りは `ONLY=assign-nothing`（`google.prompts()` で、アカウントを選ぶ窓を求めたかを見る）。
- 授業の開始の通し（はじめての週 → 続きの週 → 次の時間 → 単元の最後）は、下の「授業の開始の通し」。
- 今日の課題を決めて配信する流れ（失敗・返事が届かない・2 つのタブ・共同の先生・ログアウト・続きの週を含む）は `verify-classroom-today.mjs` で確かめる（`ONLY=ok,cut` のように場面を絞れる）。
- dev server で流すときは、`GOOGLE_CLIENT_ID` に何かの値が要る（モックなので `mock` でよい）。API の宛先は stg にする。
- 動いているかは `verify-classroom-google-mock.mjs` で確かめる（1 分ほど・読むだけ）。

### tools/playwright-verify/ の手動 E2E スクリプト

クラス管理を絡めた end-to-end の動作確認は [`tools/playwright-verify/`](../../tools/playwright-verify/README.md) にあるスクリプトで自動化されています（CI には組み込まれていません。手動で `node ...` で実行）。

代表例: `tools/playwright-verify/mesh-v2-classroom-binding.mjs` は教師タブで devlogin → クラスを作成 → 課題ボードで課題を作成 → 課題管理ボードの行をクリックして課題を選択、生徒タブで `?classcode=` 経由参加 という 2 タブのフローを自動で回し、Mesh v2 ドメインが課題の参加コードに揃うことを確認します。

スクリプトを書く際の落とし穴と対処は `tools/playwright-verify/README.md` を参照してください（ログインバイパスの方法、Redux store の取り出し方、tutorial overlay の dismiss 等）。

#### 生徒の参加から提出までの通し（stg・ブランチプレビュー）

生徒の画面（参加 → 番号 → はじめる → つくる → 提出・入り直し・共用の PC・使われている番号）を、stg の API で先生 1・生徒 3 の通しで確かめるのが `tools/playwright-verify/verify-classroom-student-flow-e2e.mjs` です。

```bash
# 確かめるブランチのプレビュー（stg の API を見る）がブランチの先頭から作られていることを先に確かめる
git ls-remote origin refs/heads/<branch>          # PR の preview-deploy のコメント・CI の run と見比べる
cd tools/playwright-verify
BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-student-flow-e2e.mjs
```

- 前提: `.env` の `DEV_BYPASS_TOKEN`（スクリプトが読み、ログに出さない）。headless・同梱の chromium で動く（Playwright MCP は使わない）。
- 見るもの: 各画面の帯の段・主ボタンが 1 つ・1300×600 でページとクラスの画面がスクロールしないこと、メニューバーの「提出する」→「提出済み ✓」→「返却済み ✓」、始め方の主ボタン（いまのまま・前回・スターター・レッスン）、前回の番号・席を待つ画面と先生の［席を用意する］・待つのをやめる、クラスから出る、出席番号がちがう、en / ja-Hira、スマホのドロワー。
- 片付け: 作ったクラス（「段2.5検証-」）と課題はアーカイブする。途中で落ちて残ったクラスも次の実行で片付く。
- 結果は `tmp/verify-classroom-student-flow-e2e/results.json`（手順ごとの PASS / FAIL と測った値）とスクショ。
- docs のスクリーンショット（0301〜0346 と、クラスの課題を選ぶ 0367〜0372 の生徒の画面）は API をスタブするスクリプトで撮る: `DOCS_SHOTS=1 node verify-classroom-viewport.mjs`（番号選び・参加完了・課題パネル・おかえりなさい・課題の一覧）と `DOCS_SHOTS=1 node verify-classroom-menu-submit.mjs`（メニューバー・提出確認・提出できました・提出サムネイルの事前設定）。`BASE` にはプレビューの URL も使える。

生徒の[ふりかえり](screens/student-reflection.md)は `verify-classroom-reflection.mjs` で確かめる（API はスタブ。`PART=flow`・`join`・`catchup`・`tabs`・`fits`・`phone`・`joho`・`joho-opens` のように分けて流せる）。先生と生徒の本物の通しは、下の「振り返りと返却の通し」。

前の時間の提出が、気づかないまま置きかわらないこと（[止まって確かめるとき](screens/student-submit.md#止まって確かめるとき)）は、`verify-classroom-submit-guard-e2e.mjs` が
授業 PC とスマホの横で確かめる（stg の API。`ONLY=week`・`phone`・`device`・`seat` に分けて流せる）。

別の Chromebook で始める流れ（席を待つ・先生が席を用意する）だけなら、`verify-classroom-seat-takeover.mjs` が受け入れ基準の番号つきで 2 分ほどで確かめます。

#### 授業の開始の通し（stg・人間のログインは要らない）

[授業を始めるストーリー](stories/lesson-start.md)の受け入れ基準を、先生 1・生徒 3 の本物の画面で、週をまたいで確かめるのが `tools/playwright-verify/verify-classroom-lesson-start.mjs` です。基準の番号（A1〜）つきで PASS / FAIL を出します。

```bash
cd tools/playwright-verify
BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-lesson-start.mjs   # ONLY=weeks のように場面を絞れる
```

| 場面 | 見るもの |
|---|---|
| `weeks` | 提案 → 1 回で配信 → 映す → 生徒が入る（先に入った 1 人が進められる・まだの番号が分かる）→ 7 日後（何もしない）→ 次の時間 → 前の課題のアドレスから入る → 単元の最後 |
| `unposted` | 配信できないまま授業が始まっても、生徒は入って進められる。同じ番号が 2 回入っても 1 人に数える |
| `failures` | 配信の失敗（`nopost`・`notteacher`・`expired`・通信が切れる・`lostpost`）を続けて。どれも、すぐ下のボタンで直せる |

- 週の移りかわりは、課題の授業日を前の日にして作る。そのため、生徒の「参加した日」は今日のままで、続きの週の生徒の画面の札は「新しい課題」になる（本当の翌週は「前回のつづき」）。続きの週の人数を 0 から数えることは、ブラウザの時計を進める `verify-classroom-today.mjs` の `weekcount` が見る。
- 1 つずつの細かい場面（2 つのタブ・共同の先生・ログアウト・つないでいないクラスなど）は `verify-classroom-today.mjs`。共通の準備と片づけは `classroom-lesson-kit.mjs`。
- 作ったクラスと課題は、最後に片づける。

#### 振り返りと返却の通し（stg・人間のログインは要らない）

[授業を振り返るストーリー](stories/reflection.md)の受け入れ基準を、先生と生徒の 2 つのブラウザを同時に動かして確かめるのが `tools/playwright-verify/verify-classroom-reflection-e2e.mjs` です。基準の番号（R1〜）つきで PASS / FAIL を出します。生徒の操作はタップだけです。

```bash
cd tools/playwright-verify
BASE=https://preview.smalruby.app/<slug>/ ONLY=lesson,stays,unit,overlap,devices,nextday node verify-classroom-reflection-e2e.mjs   # 3 分ほど（2 つずつ並べて流す）
BASE=https://preview.smalruby.app/<slug>/ ONLY=halfyear node verify-classroom-reflection-e2e.mjs                              # 1 分ほど（速さを測るので単独で流す）
```

| 場面 | 見るもの |
|---|---|
| `lesson` | 参加 → 今日の回 → ここから出す（要求が届かない・届いたのに返事が来ない）→ 先生の画面に届く → 出し直す → 先生が今日の課題を替える |
| `stays` | 回を移らずに出すあいだに、先生が今日の課題を替える（提出が届かない・届く）・アーカイブする。見ていた回のまま |
| `unit` | 単元が 2 つ・トピックなし・未定・片づけた・レッスンだけの回の並びと札 → 先生がその場で返す → 「もう一度」の回と、出していない回を取り戻す → 一覧から返却済みの課題へ移る |
| `overlap` | 先生が書いているあいだ・返したあとに直しているあいだ・送っている途中に、出し直しが重なる。まとめて返却 |
| `devices` | 2 つのタブ・別の端末・共用のパソコン（読み込みの途中も見る）・別の端末で入り直す・先生が席を空ける |
| `nextday` | きのうから開いたままのページで続きを始める |
| `halfyear` | 20 回分を順に見る速さ（コンテナの回線と、下り 5Mbps・遅れ 100ms）と、1300×600 でタップだけの通し |

- 「返却はまだ」と日をまたぐ動きは、生徒のブラウザの時計を 1 日進めて作る（提出した日はサーバーが付けるので、前の日の提出は作れない）。そのため `unit` では、いま出した作品にも「返却はまだ」が付く。
- 保存期限が切れた課題は作れないので、サーバーの単体テスト（`handler-my-class-submissions.test.ts`）が見る。
- 確認用の先生は stg にたくさんのクラスを持っていて、クラスの一覧を開くのに 15 秒以上かかることがある。`WAIT_MS` を短くしない。
- 失敗すると、先生と生徒の画面を `tmp/verify-classroom-reflection-e2e/fail-*.png` に残す。

速さの目安（2026-12-29・20 回・1 回の画像 185KB・コンテナの headless）:

| 回線 | 開いてから最初の回 | 次の回へ（文字） | 次の回へ（画像） |
|---|---|---|---|
| コンテナの回線 | 0.6 秒 | 中央 0.06 秒・最大 0.8 秒 | 中央 0.1 秒・最大 0.9 秒 |
| 下り 5Mbps・遅れ 100ms | 0.6 秒 | 中央 0.07 秒・最大 0.6 秒 | 中央 0.5 秒・最大 0.8 秒 |

#### 提出・保存期限・期限切れを AI の回で確かめる（stg・devcontainer の中）

stg はテストだけに使う。AI・autopilot の worker は、確認のために stg のクラス・課題・提出を自由に作る・変える・消してよい
（`.claude/rules/host-handoff.md` の「方針」）。リリース確認の AI の回でも、次の 3 つを人間の回へ回さずに確かめる。

- **提出**: 作品・サムネイル・スクリーンショットは、ブラウザが stg の API の署名付き URL で S3 に直接置く
  （宛先は `smalruby-classroom-submissions-stg.s3.ap-northeast-1.amazonaws.com`）。この名前は外への通信の許可の一覧
  （`.devcontainer/proxy/allowlist.txt`）にある。一覧を変えたあとは、人間がホスト用の clone の `bin/devc up` で反映するまで通らない。
  通らないときは、ホストのプロキシの拒否のログ（`.devcontainer/README.md` の「外へ出られないネットワークとプロキシ」）で、弾かれた名前を見てもらう。
  反映したかは `BASE=https://preview.smalruby.app/<slug>/ node tools/playwright-verify/verify-stg-s3-uploads.mjs` で確かめられる
  （一覧にある stg の S3 の名前すべてに届くかと、不具合の報告の添付が S3 に置けて読み戻せるかを見る）。提出そのものは
  `verify-classroom-student-flow-e2e.mjs`（下の「生徒の参加から提出までの通し」）で見る。
- **保存期限**（残り 7 日以内の赤い表示）と **期限切れ**: 課題の TTL は作った日から `CLASSROOM_TTL_DAYS`（365 日）で決まり、
  API からは短くできない。そこで、**Playwright の応答の書きかえ**（`page.route` で stg の API の応答の JSON を書きかえる）で作る。
  - 保存期限: 先生の課題の一覧・課題の詳細の応答の `expiresAt` を、いまから 3 日後に書きかえる。
    `classroom-detail-expires-at` の中の `classroom-retention-banner`、`classroom-board-retention-card` の `data-urgent="true"`、
    `classroom-board-expiry-mark-{classroomId}` が出ることを見る。
  - 期限切れ（生徒）: `GET /classrooms/{id}/class-assignments` の応答の `currentExpired` を `true` にし、期限内の課題へ移れることを見る。
    行が消えたあとの形は、`POST /classrooms/verify-session` の応答を 401 にして見る。
  - 書きかえるのは見せ方の確認だけ。stg の API を本当に通す確認（提出・一覧）は書きかえずに流す。
- **採らない案**: DynamoDB の行（`ttl`）を直接書きかえる。コンテナには AWS の認証を置かない（`.claude/rules/host-handoff.md` の「コンテナとホストの役割」）。
  TTL を短くして作る API を足すときは、infra の変更なので別の Issue（🧱 infra）にする。

### 参加した直後の［はじめる］は数秒押せない

はじめて開く課題では、［はじめる］（`classroom-start-main`）と「ほかの始め方」が 1〜5 秒 `disabled` になり、ボタンの中に
「よく読もう… 3」（`classroom-start-wait`）が出る（[仕様](screens/student-assignment-panel.md)）。**不具合ではない。**

`disabled` のボタンへの `element.click()`・`dispatchEvent('click')` は、エラーも出さずに無視される。「押したのに何も開かない」と
見えるので、スクリプトでも画面を動かす確認でも、**押す前に待ちが消えるのを待つ**。

```javascript
await page.getByTestId('classroom-start-main').waitFor();
await page.getByTestId('classroom-start-wait').waitFor({ state: 'detached' }); // 待ちが無い課題では、すぐに通る
await page.evaluate(() => document.querySelector('[data-testid="classroom-start-main"]').click());
```

Playwright の `locator.click()` は、押せるようになるまで自分で待つので、この 1 行は要らない。

### data-testid を使ったテスト例

```javascript
// フェーズの確認
await page.getByTestId('classroom-phase-student-join').waitFor();

// ボタンクリック
await page.getByTestId('classroom-join-submit').click();

// テキスト入力
await page.getByTestId('classroom-join-code-input').fill('ABC123');

// テキスト取得
const className = await page.getByTestId('classroom-status-class-name').textContent();

// data-testid 経由の JavaScript クリック
await page.evaluate(() => {
    document.querySelector('[data-testid="classroom-menu-button"]').click();
});
```

---

## 結合テスト (infra)

### 実行方法

```bash
docker compose run --rm -w /app/infra/smalruby-classroom infra npm run test:integration
```

宛先（`CLASSROOM_API_ENDPOINT`）と `DEV_BYPASS_TOKEN` は、`infra/smalruby-classroom/.env`（`.env.stg` への symlink）から読みます。
`DEV_BYPASS_TOKEN` があれば教師フローも動き、無ければ skip されて、認証なしのテスト（バリデーション・CORS など）だけになります。
本物の先生のトークンで流すときは `-e GOOGLE_ID_TOKEN=...` を渡します（こちらを優先します）。

作品をスマホで見せる API の、開けなくなる条件は `lambda/tests/play-share.integration.test.ts` が確かめます（期限は `expiresInSeconds` で 5 秒にします）。

devcontainer の中では、プロキシを通すために `NODE_USE_ENV_PROXY=1` を付けて直接流します。
