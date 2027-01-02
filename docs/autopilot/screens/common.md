# 共通: 並べ方・キー・ツールチップ・データの読み方（`common`）

どの欄にもかかわること。欄ごとの中身は [モニターの画面カタログ](README.md) の表から開く。

- **部品**: `monitor.js`・`monitor-inbox.js`・`monitor-split.js`（`tools/autopilot/src/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md)

## 並べ方

daemon の `GET /`（既定 `http://localhost:8787/`）は、人間と同意した並べ方 **D「作業机＋表」** の画面を出す。
見た目の決まりは [`design-system.md`](../design-system.md)。左に**人間がすること**（作業机）、右に
**全体の状況**（EPIC の流れ。Issues の表に切りかえられる）を並べ、幅の広い画面では**ページ自体はスクロールせず、各列の中だけが動く**。
幅 900px 未満では、作業机と EPIC の流れを縦に並べる。上のタブ「作業机 / 流れ・表 / 実行履歴 / 学び・タスク」（件数つき）は、その欄へ飛ぶ目次。

![モニター D（ライト）](../screenshots/monitor-d-wide-light.png)

| 場所 | 出すもの・操作 |
|---|---|
| 上の 1 行 | 幅 1280〜1470 で 1 行（`monitor-topline.js`・`docs/autopilot/design-system.md` の 6 節）。動いている / 一時停止中（AUTH ⚠・USAGE ⏸・起動中・認証待ちも。担当の名前と更新の時刻はツールチップ）・札「worker 実行中/上限 · 重 · 空きメモリ ▾」（押すと並列の上限の窓）・札「**Claude** セッションの %」（週間と更新の経過はツールチップ、印を押すと詳細）・札「**API** 残り」・[**探す欄**](topbar.md#探す欄)・数の付いた小さなボタン「実行履歴」「タスク」（押すと右から開く）・一時停止 / 再開・**⋯**（担当の名前・更新 `POST /refresh`・tick `POST /tick`・現在地を作る `POST /current-status` と現在地を開く） |
| アラートの帯 | 認証（Bot のトークンが取れない）・Claude 使用量の自動 pause（2 段階の強制再開）・強制実行中・API レートの僅少・起動中・レート制限の起動待ち。地は塗らず文字と細い線だけ |
| 左「作業机」 | **止まっている worker**（`blocked-panel.js`）→ **次の 1 件**（1 つだけ大きく）→ **そのあと**（優先度の順の 1 列）→ **小さなタスクのいま** → たたんだ欄（まだ出さない作業 など）。くわしくは [`desk.md`](desk.md) |
| 右「EPIC の流れ」 | 設計・作る・受け入れ確認・リリースの 4 つの列。くわしくは [`epic-flow.md`](epic-flow.md) |
| 右「Issues」（［表］を押したとき） | GitHub Projects の表の形。1 行 = 1 EPIC（EPIC に属さない Issue は優先度ごとのまとまり「EPIC に属さない · P0」〜「· P3」）。`▶` で sub-issue の行を開く。左端は Issue と PR の番号（`#2512` `PR #2513`）。チップ（すべて / 人間の番 / AI が作業中 / 止まった / 💤 あとで）。並列の計画は上の帯の worker の札へ移した |
| 右から開く欄 | 実行履歴（最新 100 件）、学び・タスク（`monitor-learn-tasks.js`。学びの PR、タスクの Issue の一覧（`monitor-task-issues.js`）・下書き） |
| 下の帯 | 稼働バージョン（`branch @ shortCommit`）と ⬆️ 更新ありバッジ（更新手順のモーダル）・**daemon の動作ログ**の最新の行（[下の帯の動作ログ](footer.md#下の帯の動作ログ2668)） |

### data-testid

| 出るもの | data-testid |
|---|---|
| 作業机・Issues の欄 | `inbox`・`board-panel` |
| 右から開く欄（実行履歴・タスク・失敗した操作） | `drawer` |

## 見出しの「時点」と回る印

各ペインの見出しの右に「✓ HH:MM 時点」を出す。読み直しが 1 秒を超えたときだけ、✓ の場所を
回る印に入れかえ（文はそのまま・見出しの幅は変わらない）、出したら 0.6 秒は残す。1 秒未満で終われば印は変えず、時刻だけが進む。
時刻がまだ無いときだけ「更新中…」を出す。
Issues は daemon の tick 中・ボードの取り直し中（`GET /board` の `ticking` / `boardRefreshing`）が読み直しで、時刻は `updatedAt`。
作業机は tick 中と、モニターが `/board`・`/blocked`・`/learnings`・`/tasks` を読み直しているあいだが読み直しで、時刻は最後に読み直した時刻。
interval（`GET /board` の `intervalMs`）の 2 倍より古いと、注意の色で「（古い）」を足す（回る印のあいだも残す）。GitHub の API は増やさない。

![作業机と Issues（ライト・Issues が古いとき）](../screenshots/monitor-desk-split-light.png)
![読み直しが 1 秒を超えたとき（ダーク・✓ の場所だけが回る）](../screenshots/monitor-desk-fresh-dark.png)
![読み直しが 1 秒を超えたとき（ライト）](../screenshots/monitor-desk-fresh-light.png)
![読み直しが 1 秒を超えたとき（スマホの幅）](../screenshots/monitor-desk-fresh-phone.png)
![スマホの幅のタブ](../screenshots/monitor-desk-phone.png)

### data-testid

| 出るもの | data-testid |
|---|---|
| 作業机の「時点」・Issues の「時点」 | `desk-fresh`・`board-fresh` |

## タイトルのツールチップ

（「作業机」の質問・まとまりの見出し・人間待ちの行と、Issues の表の EPIC の行・子の行）

… で切れたタイトルの全文と
`#番号`、今の状態（例「In Progress · 見守り」）を小さなポップオーバー（`#titletip`、`role="tooltip"`）で出す。
マウスは乗せると出て外れると消える。押す / タップすると出たままになり、もう一度押す・ツールチップを押す・外を押す・`Esc` で消える。
タブキーでタイトルに移っても出る（`aria-describedby`）。開くのは常に 1 つ。切り替わるのはタイトルの文字の部分だけで、
`#番号` のリンクやボタンの動作は変わらない。「作業机」を細い帯に畳んでいるときは、作業机のタイトルでは出さない
（Issues の表のタイトルは作業机の開け閉めに関係なく出す・`titleTipDisabled`）。Issues の表の子の行では、担当
（「担当: …（駆動）」）もツールチップの中に出す。探す欄で当たった所の強調は表の中にそのまま残る。開け閉めの判定は
`titleTipNext`、置き場所は `titleTipPlace`、中身は `titleTipInfo`（どれも `monitor-inbox.js`）。

![タイトルのツールチップ（幅の広い画面）](../screenshots/monitor-title-tip-wide.png)
![タイトルのツールチップ（スマホの幅でタップ）](../screenshots/monitor-title-tip-phone.png)
![Issues の表の題名のツールチップ（幅の広い画面・作業机を閉じたまま押した）](../screenshots/monitor-board-title-tip-wide.png)
![Issues の表の題名のツールチップ（スマホの幅でタップ）](../screenshots/monitor-board-title-tip-phone.png)

data-testid は `title-tip`。

## 数字キー

数字のほかに、`n` で「新しいアイデアを話す」の窓が開く（[talk.md](talk.md)）。

`1` 作業机・`2` Issues・`3` 実行履歴・`4` 学び・タスク。入力欄の中と ⌘ / Ctrl / Alt との
組み合わせでは効かない（ブラウザのタブの切りかえと重なるため）。`[` は「作業机」の開け閉め（同じ条件）。
`Esc` でメニュー・欄・モーダルを閉じる。

## データ

ブラウザは 5 秒ごとに `GET /board`（daemon のキャッシュ）と `GET /learnings`・`GET /tasks`
（手元のファイル）を読むだけで、GitHub には触らない。board の再取得（`listItems` は REST＋ETag。変わっていなければ 0 点、
変わったページだけ 1 ページ 1 点）は専用のタイマーを持たず、すぐ最新にしたいときは ⋯ の「更新」（`POST /refresh`）。

## 判断の置き場

作業机の組み立て・Issues の行の絞り込み・答えの組み立て・数字キーは
`src/monitor-inbox.js` の純粋関数（`inboxModel` / `boardRows` / `recommendedAnswers` /
`chosenAnswers` / `digitTarget` / `isInboxToggleKey`）、表の行がだれの番かは `src/monitor-board.js`（`boardTurns`。作業机と流れの結果から写す）、仕切りの幅と「時点」の文は `src/monitor-split.js`（`clampDeskFrac` /
`parseDeskFrac` / `deskDragPlan` / `deskKeyPlan` / `freshnessMark` / `freshSpinPlan`）で、`phases.js` の `splitLaterBoard` などと同じく `fn.toString()` でページに埋め込む
（二重定義しない）。

## 色のトークン（`--ap-*`）

- 見た目の決まり（型・密度・意味の色・「AI に任せる」・並べ方・ライトとダーク）は
  [`design-system.md`](../design-system.md) が正。画面を変えるときはそれに合わせる。
- モニターの色は、`tools/autopilot/src/monitor.js` の `<style>` の先頭にある `:root`（ライト）と、
  ダークの 2 つの塊（OS に従う形・`data-theme="dark"` で固定する形）の CSS 変数（`--ap-` で始まる）で持ち、
  各ルールは `var(--ap-...)` で参照する。**トークンの一覧は monitor.js が正**（ここには書き写さない）。
  新しい色を足すときも、直書きせずトークンを足す。モニターに差しこむ部品（学び・タスク、止まっている worker）も同じ。
- 自己完結ページのため外部の CSS は読まない。favicon と見出しのアイコン（虹色の ∞ + A）は PNG の data URI で埋め、
  Claude の印の SVG の色は絵として直書きのまま。アイコンの決まりと作り直し方は [`design-system.md`](../design-system.md) の「ロゴ」。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
