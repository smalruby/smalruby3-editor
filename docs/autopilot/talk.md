# autopilot — 話したこと（言葉と画像の置き場・見分ける worker・めやす）

> **🆕 Smalruby 独自** — 開発運用のために作られた仕組み。upstream（Scratch Foundation）には存在しない。

人間がモニターでふつうの言葉で話すと、AI が行き先（EPIC・小さなタスク・定期タスク・答える・いまの作業に送る・ホストに相談）を見分け、
欄の案を返す。人間が選ぶまで、GitHub には何も書かない。**話したことを、ホストの作業・Approve・マージを認めたことに使わない。**

いまあるのは、置き場・受け口（HTTP）・見分ける worker まで。モニターの画面はまだ無い。

## 流れ

1. `POST /talks` で言葉と画像を受け、置き場に書けたら、めやす（`etaAt`）といっしょに返す。書けなければ 500（「渡せませんでした」）。
2. daemon が、読むだけの worker（`autopilot-talk-sort`）をすぐ動かす。Issue の順番待ちとは別で、同時に `talk.maxWorkers` 件まで。
   一時停止中（使用量の上限を含む）は始めず、再開したあとの tick で読む。
3. worker が `submit` で返した返事の形を確かめて置く。合わない返事は使わず、`late` にして「もう一度頼む」を選べるようにする（自分からはくり返さない）。

## 置き場

`tmp/autopilot-state/talks/<id>/`（`AUTOPILOT_STATE_DIR` で変えられる）に、1 件 1 フォルダで `talk.json` と画像（`1.png` など）を置く。
git に入れず、コンテナの外に出さない。コンテナを作り直しても残る。期限は決めず、人間が 1 つずつ消す（`POST /talks/remove`。フォルダごと消える）。

- 壊れたファイルは、上書きも自動の片づけもせず、`GET /talks` の `broken` に id を出す。ほかのものは読める。
- 話した言葉は、daemon のログと失敗の一覧に出さない。worker の作業場所（`tmp/autopilot-talk-sort-*`）は終わると消し、残っていれば起動のときに消す。
- Claude Code 自身の会話の記録（`~/.claude/projects/`）には、消したあとも残る（コンテナの中だけ）。

## だれが書き・だれが読み・いつ変わるか

| 欄 | 中身 | 書く | 読む | いつ変わるか |
|---|---|---|---|---|
| `id`・`at`・`text`・`images` | 話した言葉と画像（`{n, type, bytes}`） | `POST /talks` | 画面・見分ける worker・作る子（本文の先頭に残す） | 変わらない |
| `purpose` | 何のために話したか。いまは `idea` だけ | `POST /talks` | 画面・#6098・#6099 | 変わらない |
| `issue` | 結ぶ EPIC・Issue の番号（無ければ null） | `POST /talks` | 前に話したことの選び方・#6098・#6099 | 変わらない |
| `state` | `reading`・`read`・`done`・`stopped`・`closed` | 下の表 | 全部 | 下の表 |
| `try`・`askedAt`・`etaAt` | 何回めに頼んだか・頼んだ時刻・めやす | `POST /talks`・`/talks/again` | 画面・job | 頼みなおしたときだけ。ほかの待ちが減っても増えても変えない |
| `error` | 読めなかった理由 | job | 画面 | 頼みなおすと消える |
| `reply`・`readAt`・`repliedTry`・`searched` | AI の返事・読めた時刻・何回めの返事か・似たものを GitHub で探せたか | job（先に来た 1 つだけ） | 画面・作る子・次の AI | 1 回だけ |
| `marks` | 公開しないほうがよい言葉の印 `{words, why, state}`。`state` は `open`・`ok`・`reworded` | job（`open`）・作る子（`ok`・`reworded`） | 作る子（`open` が残れば作らせない）・次の AI への渡し方 | 人間が言い換える・「出してよい」を選ぶ |
| `picked` | 人間が選んだ行き先 `{kind, at}` | 作る子 | job（入ったあとに来た返事は捨てる）・画面 | 人間が替えたとき |
| `result` | 作った・足した・渡した結果（番号など） | 作る子・#6098・#6099 | 画面 | 済んだとき |

`picked`・`result`・`done`・`closed` は、続きの子（GitHub に作る・足す・定期タスク・ホストに貼る文・案・分ける）が書く。いまは形だけを決めてある。
欄を足すときは、この表に足す。

| 様子 | いつ入るか | 次に行けるところ |
|---|---|---|
| `reading` 読んでいる | 話した・もう一度頼んだ | `read`・`done`・`stopped`・`closed` |
| `late` めやすを過ぎた（**置かない**。`reading` のうち、`etaAt` を過ぎたか `error` があるもの） | 時刻から決める | `reading`（もう一度頼む）・`read`（遅れて返事が来た）・終わりの 3 つ |
| `read` 読めた | 返事を受け取った | `done`・`stopped`・`closed` |
| `done` 済んだ・`stopped` やめた・`closed` 閉じた（言い直した） | 人間が選んだ | 変わらない。探せば出るが、もう作れない |

`late` を置かないのは、daemon を起動し直しても、画面を開いていなくても、同じ時刻に同じ様子になるようにするため。

- **起動し直したとき**: `reading` のものは、いまの回をもう一度読む。めやすは延ばさない。
- **返事が 2 つ来たとき**: 先に来たほうを使い、あとの worker は止める。前の回の返事でもよい。
- **読んでいるあいだに消した・やめた・行き先を替えたとき**: worker を止め、返事を使わない。

## めやす

「`baseMinutes` ＋ AI の返事を待っているほかのもの 1 つにつき `perWaitingMinutes`」、長くて `maxMinutes`（既定 10・5・60 分）。
読めなかったもの（`error`）と、人間が行き先を選んだもの（`picked`）は、返事を待っていないので数えない。
ちょうどの時刻は、まだ過ぎていない。`settings.json` の `talk` で変える。

## HTTP の口

| 口 | すること |
|---|---|
| `GET /talks` | 全部（古い順）と、壊れて読めないものの id。`phase` に様子（`late` を含む）が入る。GitHub は読まない |
| `GET /talks/image?id=&n=` | 画像 1 枚 |
| `POST /talks` | `{text, images:[{data: base64}], issue?}`。言葉は 20000 字、画像は 6 枚・1 枚 5 MB まで（PNG・JPEG・GIF・WebP。中身で見分ける） |
| `POST /talks/again` | `{id}` もう一度頼む。`late` のときだけ（ほかは 409） |
| `POST /talks/stop` | `{id}` やめる |
| `POST /talks/remove` | `{id}` 1 つ消す |

モニターの操作の一覧（`monitor-ops.js`）には、画面の子が `runOp` の呼び出しと対で足す（一覧にあって画面で使わないものがあると、テストが落ちる）。

## 見分ける worker

- **決まりと手本は `tools/autopilot/prompts/parts/talk-sorting.md` の 1 つだけ。** 人間も直せる。直したら PR にし、daemon を再起動すると効く。
- **渡す材料**（`talk.json`）: 言葉・画像・いま進んでいる作業（板から）・前に話したこと・GitHub の EPIC と小さなタスクの題名（5 分覚える）。
  外の人が作った Issue の題名は置きかえる。GitHub を読めなければ `github.ok: false` で渡し、置き場の `searched` も false にする（黙って「無い」に見せない）。
- **前に話したこと**は、同じ `issue` の話・言葉が似ているもの・「本件」「これ」などで話し始めたときのすぐ前の 1 つだけ。消したもの・
  `open` の印が残るもの・まだ読んでいないもの（印が要るか分からない）は渡さない。すぐ前の 1 つがそれなら、もっと前の話で代えない。
  渡さなかったものに言葉の似ているものがあれば、daemon が返事の `similar` に id だけを足す（黙って「無い」に見せない）。
- **返事の形**は `talk.js` の `checkReply`。欄の意味は手順書（`prompts/autopilot-talk-sort.md`）にある。

### worker にできること

人間の言葉と公開リポジトリの文を読むので、操られても何も書けない形にする。

| 渡すもの | 渡さないもの |
|---|---|
| `Read`・`Grep`・`Glob`（daemon の checkout・手順書の写し・作業場所の中だけ） | Bash・Write・Edit・WebFetch・artifact の道具・コネクター |
| `github_view`・`github_list`（関所を通して、このリポジトリの決めた欄を読む） | `gh` そのもの・書きこみ・ほかのリポジトリ |
| `submit`（形を確かめて返事を置く） | Bot の鍵の場所・トークン |

- 許していない道具は、人間に聞かずに断る（`--permission-mode dontAsk --restricted`。`settings.js` の `readOnly`。設定では緩められない）。
- `.env`・`.git/`・`notes/`・状態の置き場（ほかの話）・ほかの worktree は、`Read` でも読めない。
- 関所は権限の確かめに Bot のトークンが要る。トークンは道具のプロセス（`bin/talk-mcp`）だけが取り、worker には番号と文だけが返る。
  worker の環境の `SMALRUBY_BOT_DIR` は、無い場所を指す。
- 外の人の文に当たっても止めず、中身を見せずに番号だけを返し、返事の `outside` に入れる（[`outside-text.md`](outside-text.md)）。

## 主要ファイル

| ファイル | 中身 |
|---|---|
| `tools/autopilot/src/talk.js` | 1 件の形・様子・めやす・次に読むもの・返事の形・渡す材料の選び方の**純粋関数** |
| `tools/autopilot/src/talk-io.js` | 置き場と HTTP の口 |
| `tools/autopilot/src/talk-sort-job.js` | worker を動かす・材料を集める・返事を置く |
| `tools/autopilot/src/talk-tools.js`・`bin/talk-mcp` | worker に渡す 3 つの道具 |
| `tools/autopilot/prompts/autopilot-talk-sort.md`・`parts/talk-sorting.md` | 手順書・見分けの決まりと手本 |

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
