# リリース確認の確認の画面・確認ページ・ダイアログ（`release-page`）

EPIC の最後の確認で、人間がモニターの中で見比べる画面と、答えるページ（artifact）、作業机の行・予備のダイアログ。

- **部品**: `templates/release-check/template.html`・`src/release-page.js`・`src/release-check-http.js`・`src/release-review-http.js`（答えを受ける）・`src/release-turn.js`（だれの番か）・`src/release-draft.js`・`src/release-draft-io.js`（書きかけ）・`src/release-version.js`・`src/release-version-io.js`（版が変わったとき）・`src/release-approve.js`・`src/release-approve-io.js`（認める・［まだ出さない］）・`src/release-left.js`（残った気になる所）・`src/human-action.js`、
  モニターの中の画面は `src/release-view.js`・`src/release-view-http.js`・`src/release-shots-io.js`・`src/monitor-release-view.js`・`bin/release-shots`（`tools/autopilot/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md) の「リリース確認の確認ページ（artifact）」
- **確認の流れ・相談の決まり**: [`../release-check.md`](../release-check.md)（何回確かめるか・マージの確かめ）と [`../consultation.md`](../consultation.md)（何を人間に相談するか）

EPIC の最後の確認を 1 枚で済ませるページ（#2474）。決まり（`.claude/rules/topic-branches.md`）の「決定ページ」にあたる。

## 出るもの

作業机の行:

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 確かめる | 確認ページがあるとき。モニターの中に「確認の画面」を開く | `inbox-action` |
| ⋯ の「🖼 確認の画面を開く」・「📄 確認ページを開く」 | 確認が始まっていれば、AI が確かめ中・時間切れで区切ったあと・全部 OK のあとでも。確認ページを作れなかったときは、人間の番のあいだ「確認の画面を開く」だけが出る。確認ページは別タブで、行き先が `https://claude.ai/` のときだけ出す | — |
| ⋯ の「✨ 確認ページの答えを AI に渡す」 | claude.ai の確認ページで答えたときだけ使う。モニターの画面で答えたら要らない | — |
| 渡すのを取り消す | AI に渡したあと、続きが始まるまで。行の中で確かめる | `inbox-action`（行の `data-kind` は `handed`） |

確認の画面（モニターの中の窓。下の「モニターの中の確認の画面」）:

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 窓・作業机に戻る・claude.ai の確認ページを開く | 戻る（Esc でも）と、開いた行のボタンへ戻る。確認ページへのリンクは、行き先が `https://claude.ai/` のときだけ出す | `release-view`・`release-view-close`・`release-view-page` |
| だれの番か・題・見ている版 | 見ている版は、topic → develop の PR のいまの版。その PR は EPIC を閉じないので Issue からはたどれず、daemon が覚えた番号（`epic-topic-prs.json`。全部 OK のあとは確かめた PR）で、板を読む 1 回の問い合わせに足して読む（板の行の `topicPr`）。番号が分からない EPIC では「いま読めません」と出し、版を確かめずに答えを受ける | `release-page-top`・`release-page-version` |
| 合意した絵といまの画面 | 観点ごとに左右に並ぶ（狭い幅では上下）。押すと大きく出す。閉じると、開いた絵のボタンにフォーカスが戻る（画面は動かない） | `release-page-pair`・`release-page-shot`・`release-page-viewer` |
| 大きくする・幅に合わせる | 幅 700px 以下で、絵を大きく出したとき。2.5 倍にして、指で動かして見る | `release-page-viewer-zoom` |
| 前の画面といまの画面 | 小さな PR（[`../small-pr-check.md`](../small-pr-check.md)）のとき。「合意した絵」の代わりに、撮った版を付けた前の画面が並ぶ。無いときは「もともとありません」「撮れませんでした」の訳と、プレビューを開く入口。直したあとは、前の画面・直す前・直したあとの 3 つ。題は「画面の確認: 」 | `release-page-pair` |
| 変わる理由 | 小さな PR のとき。理由・いつ本番に出るか。前の画面をどこで撮ったかは、前の画面の絵が 1 枚でもあるときだけ | `release-page-small-why` |
| AI が確かめた画面 | 「AI が確かめる」小さな PR のとき。前の画面といまの画面だけが並び、答える所は無い。答えたいときは、作業机で画面の確認に替える | `release-page-pair` |
| 認める（小さな PR） | 全部［よい］のあと。EPIC と同じ 3 つの文・［GitHub を開く］・［まだ出さない］。違うのは、PR に直接書いて直させたときの AI の一言が出ることと、理由が PR に残ること（[決まり](../small-pr-check.md#認める)） | `release-page-approve`・`release-page-approve-reply` |
| ［まだ出さない］の理由と、AI の返事 | 小さな PR で、前の回に［まだ出さない］を書いたとき。見る点の上と、次の「認める」の下。最後に書いた 1 組だけ。「まだ返事がありません」は人間の番のときだけで、返事が無いまま画面に答え直したら、取り下げとみなして出さない | `release-page-last-ask` |
| 新しい Issue にする | 小さな PR が終わったあとに、送っていない書きかけが残っているとき。押すと、その言葉で Issue を作る。できると番号とリンクが出る | `release-page-new-issue`・`release-page-made` |
| 閉じている理由の帯 | 人間の番でないとき。答える所は出さない | `release-page-band` |
| 版が変わった知らせ | 確認のあいだ・前の回の答えのあとで版が変わったとき。どの版からどの版へ・見直す観点 | `release-page-changed` |
| もう一度見る観点の札 | 前に答えた観点が戻ってきたとき。「直した所」「まだ直っていない所がある」「もう一度見る」 | `release-page-back-chip` |
| 画面は変わっていません | 直すと返事したのに、絵が同じとき | `release-page-unchanged` |
| やりとり | 人間が［気になる］で送った言葉と、AI の返事。観点の絵の下。「まだ返事がありません」は人間の番のときだけ | `release-page-talk` |
| 印 N つ | やりとりの中。押すと、印を付けたときの絵が大きく開く | `release-page-talk-marks` |
| ほかに気づいたことのやりとり・いまは無い観点 | 気づきを送ったことがあるとき。答える所が閉じていても読める | `release-page-more-talk` |
| 前の版で、よいと答えた観点 | たたんである。押せるのは「画面を見る」だけ（選び直せない） | `release-page-kept` |
| 前の版で書いたもの | 版が変わって選んだ答えが戻った観点に、印か言葉が残っているとき | `release-page-old-words` |
| よい・気になる・言葉の欄 | 人間の番のとき、観点ごと。言葉の欄は［気になる］のときだけ | `release-page-point` の中 |
| 絵に印を付ける | ［気になる］で、いまの画面の絵があるとき。入のあいだは絵に枠が付き、押した所に印が付く。切ると、絵を押して大きく出せる。大きく出した所にも同じものがある | `release-page-mark-toggle` |
| 絵の上の印（番号） | 付けた所。押すと取り消す | `release-page-mark` |
| 印の一覧・取り消す | 印が 1 つ以上あるとき、言葉の欄の上。番号と場所の言葉が並ぶ | `release-page-marks`・`release-page-mark-remove` |
| ほかに気づいたこと・答えを送る・足りないもの | 1 回押すと AI に届く | `release-page-send`・`release-page-why-box` |
| 断った理由 | 送れなかったとき。番が変わるか、もう一度押すまで残る。言葉も残る | `release-page-notice` |
| 保存できていない訳 | 長すぎる・つながらないなどで、書きかけを保存できないとき。保存できるまで残り、そのあいだは送らない | `release-page-send`・`release-page-approve` の中 |
| 続きを送る | 答えは Issue にあるが、AI に渡っていないとき（🙋 を外すところで失敗した・渡すのを取り消した） | `release-page-resume-send` |
| 認める・3 つの文 | 全部［よい］で返事がそろい、マージを待っているとき。出すもの・押すと・元に戻せるか | `release-page-approve` |
| GitHub を開く | 確かめが通ったときだけ押せる。押すと版を読み直し、通れば PR が新しいタブで開く | `release-page-github` |
| GitHub を開く ↗（リンク） | スマホの入口で開いたとき。確かめを頼めないので、PR へのリンクになる | `release-page-github` |
| 押せない理由・確かめています | 確かめている・CI の失敗や待ち・コンフリクト・版の変更・読めないとき | `release-page-approve-why` |
| まだ出さない・AI に伝える | 押すと理由の欄が開く。理由があるときだけ送れる。CI が落ちていても送れる | `release-page-not-yet`・`release-page-not-yet-send` |
| 代わりの案 | 理由と AI の案。読むだけで、案を選ぶボタンは無い。案がまだ無ければ「まだ案がありません」（小さな PR では「まだ返事がありません」） | `release-page-plan` |
| 前の案を消した知らせ | 版が変わったとき。小さな PR では、最後の理由にまだ返事が無ければ、消さずに残すので出さない | `release-page-plan-dropped` |
| 書きかけがあります | 送っていない言葉が残ったまま「認める」・マージ済み・閉じた Issue になったとき。マージ済み・閉じた Issue では、［まだ出さない］の理由も入る。全部を選んで写せる | `release-page-leftover`・`release-page-leftover-select` |

「確認の結果を書く」のダイアログ（確認ページが開けないときの予備）:

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| ダイアログ・観点 | OK / NG とコメント | `release-modal`・`release-points`・`release-point` |
| 全体のコメント・送る・やめる | — | `release-note`・`release-send`・`release-cancel` |
| AI に観点をまとめてもらう | 観点がまだ無いとき | `release-collect` |

確認ページ:

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| はじめる前の案内 | 人間の回。お願いする件数・一覧・めやす（前の記録が 3 回分あるとき）。［はじめる］で最初の観点が開く | `release-page-start`・`release-page-start-button` |
| 上の帯 | 答えた数と、次の未回答へ飛ぶボタン | `release-page-bar` |
| ⏸ 別の作業をするので、待っててね | 人間の回の上の帯。押すと保存し、済んだ数・次の観点・自分へのメモを出す。［続ける］で続きへ飛ぶ | `release-page-pause`・`release-page-paused`・`release-page-resume` |
| おかえりなさい・メモ | 続けたとき（メモがあるとき）と、押さずに 15 分以上離れて戻ったとき。上の帯の中 | `release-page-back` |
| 観点 | 手順・問いは「くわしく」に畳むことがある | `release-page-point`・`release-page-detail`・AI の結果の 1 行 `release-page-ai-line` |
| 観点の画面 | 押すと大きく出す。左右で送る | `release-page-shots`・`release-page-shot`・`release-page-viewer`（`-prev` / `-next` / `-close`） |
| 3 つの観点の判定 | AI の回 | `release-page-aspect`（`data-aspect`） |
| 解決済みにする | OK にした観点 | `release-page-resolve` |
| 引き継ぎ・解決済み | 畳んである | `release-page-carried` |
| 決定待ち | 「相談する」などの段ごとに並ぶ | `release-page-decision`・段 `release-page-tier-<段>`・札 `release-page-answered` / `release-page-new` / `release-page-need`・［たたむ］ `release-page-fold` |
| 出さなかった AI の決定の数 | あるとき | `release-page-hidden-ai-decisions` |
| 答えを送る・送れない理由 | — | `release-page-send`・`release-page-why-box`・`release-page-why` |
| 送ったあとの手順・モニターで開く | 送ったあと | `release-page-steps`・`release-page-open-monitor` |

![「作業机」のリリース確認の行](../screenshots/monitor-release-check-row-light.png)

![「確認の結果を書く」のダイアログ](../screenshots/monitor-release-check-dialog-light.png)

## モニターの中の確認の画面

小さな PR の前の画面といまの画面（見本のデータ）:

![小さな PR（ライト）](../screenshots/monitor-screen-check-light.png)
![小さな PR（ダーク）](../screenshots/monitor-screen-check-dark.png)
![小さな PR（スマホの幅）](../screenshots/monitor-screen-check-phone.png)

AI が確かめた画面（答える所なし・見本のデータ）:

![AI が確かめた画面](../screenshots/monitor-screen-checked-light.png)

小さな PR の「認める」と、CI が落ちて押せないとき（見本のデータ）:

![小さな PR の認める（ライト）](../screenshots/monitor-screen-approve-light.png)
![小さな PR の認める（ダーク）](../screenshots/monitor-screen-approve-dark.png)
![小さな PR の認める（スマホの幅）](../screenshots/monitor-screen-approve-phone.png)
![押せないとき（ライト）](../screenshots/monitor-screen-approve-blocked-light.png)
![押せないとき（ダーク）](../screenshots/monitor-screen-approve-blocked-dark.png)
![押せないとき（スマホの幅）](../screenshots/monitor-screen-approve-blocked-phone.png)

［まだ出さない］の理由で AI が直し、もう一度見るとき。上に理由と返事が出る（見本のデータ）:

![もう一度見る（ライト）](../screenshots/monitor-screen-last-ask-light.png)
![もう一度見る（ダーク）](../screenshots/monitor-screen-last-ask-dark.png)
![もう一度見る（スマホの幅）](../screenshots/monitor-screen-last-ask-phone.png)

直したあと。前の画面・直す前・直したあとが並び、答えなくてよい点はたたむ（見本のデータ）:

![直したあと（ライト）](../screenshots/monitor-screen-check-back-light.png)
![直したあと（ダーク）](../screenshots/monitor-screen-check-back-dark.png)
![直したあと（スマホの幅）](../screenshots/monitor-screen-check-back-phone.png)
![見る点が 3 つ。前がある・もともと無い・撮れなかった](../screenshots/monitor-screen-check-three.png)

![確認の画面](../screenshots/release-view-light.png)

![絵を大きく出したところ](../screenshots/release-view-zoom-light.png)

![答えて送る所](../screenshots/release-view-answer-light.png)

![絵に印を付けたところ](../screenshots/release-view-marks-light.png)

![ダークの画面](../screenshots/release-view-marks-dark.png)

![大きく出した絵に印を付けているところ](../screenshots/release-view-marks-zoom-light.png)

![版が変わったところ。R2 だけを見直す](../screenshots/release-view-changed-light.png)

![前の版で書いた印と言葉が残っているところ](../screenshots/release-view-changed-words-light.png)

![スマホの幅](../screenshots/release-view-marks-phone.png)

![AI が直し中（答える所は閉じる）](../screenshots/release-view-fixing-light.png)

- 形は確認ページと**同じテンプレート**。データに `monitor`（版・だれの番か・観点ごとの絵。`release-view.js` の `releaseViewData`）があるときだけ、
  2 枚を並べた形になる。Issue の番号・観点・絵があれば出せるので、EPIC を作らない PR でも使える。
- モニターの上に重ねた iframe に `GET /release-check/page?issue=N` を出す。iframe に `allow-same-origin` を付けず、応答の頭の
  `Content-Security-Policy` でも外の資源・通信を止める。中の文は GitHub から来るので、モニターの合言葉と POST の口に届かせない。
- 開いたときに GitHub を 3 回読む（会話・Issue の本文・PR の版）。本文・版が読めなくても画面は出し、読めないと書く。
- iframe の中からは POST できない。答えは `postMessage` で親（モニター）に渡し、親が送る。親は、その iframe から来た決まった知らせだけを聞く。

### だれの番か・答える所を開くか

判断は `src/release-turn.js` の `answerTurn`（板の状態）と `talkTurn`（GitHub の会話）の 2 つの純粋関数だけが持つ。画面・送る口・書きかけの口・
「答えを AI に渡す」の口が同じものを使う。CI の失敗・コンフリクトでは閉じない。

AI がリリース確認を進めるのは、Status が In Progress の EPIC だけ。ほかの Status では、答えを受けても AI が動かないので、答える所を閉じ、
訳と進め方（「止まっています。理由は Issue のコメントにあります。作業机の #N の行から進めてください」）を出す。画面は見られ、書きかけも残る。
止まったのが解けて人間の番に戻ると、書きかけの続きから送れる。だれの番かは、作業机・EPIC の流れと同じになる:

| 様子 | だれの番か |
|---|---|
| Blocked・そのほかの Status で、AI が先へ進めない | 人間の番 |
| Backlog・Icebox に置いてある | 止めています（Backlog で 🙋 が付いたまま確認を待っているものは、人間の番）。設計の順番を待つものは、「合意:」の行を書くと始められると出す |
| ［まだ出さない］の理由を渡した | AI が案を考え中 |
| 代わりの案が返った | 人間の番（作業机・EPIC の流れ・表は「代わりの案が返りました。確認の画面で読んでください」） |
| 渡した答え・理由が 2 時間（`turnStaleMinutes`）読まれていない・返事が付かない | 人間の番（「止まっているかもしれません」） |

送ったときの答え方（閉じているときは、どの経路でも何も書かず、理由を返す）:

| 番 | モニターの画面 | 予備のダイアログ | claude.ai のページ（⋯ から渡す） |
|---|---|---|---|
| 人間の番 | 全部そろっていれば届く。足りなければ 409 `incomplete`（`lacking`） | 同じ | 一部だけなら書かず、足りない観点を Issue に書いて人間の番に戻す。言葉の無い［気になる］は受け取る |
| AI が確かめ中・直し中 | 409 `ai-turn` | 409 `ai-turn` | 409 `ai-turn` |
| AI が答えを読んでいる | 409 `ai-turn`・`already-answered` | 同じ | すでに渡している。先に届いた答えを使う |
| 全部「よい」が届いたあと（マージ待ち） | 409 `already-answered` | 同じ | 同じ round の結果があるので書かない |
| 止まった・Status が In Progress でない | 409 `halted`（［まだ出さない］・マージの確かめ・「AI の回からやり直す」も同じ） | 409 `halted` | 409 `halted` |
| 本番に出た・閉じた | 409 `merged` / `closed` | 同じ | 渡せない |
| GitHub を読めない | 502。何も書かない | 同じ | 502。何も書かない |
| 次の回の観点が出ている | 409 `stale-round` | 同じ | 渡せない |

断った理由が画面に残るようにする決まり。板は数分古いことがあるので、押したときに GitHub を読んで分かった番（閉じた・🙋 が外れた）のほうを使う
（`release-turn.js` の `githubTurn`。番に、そのときの板の時刻 `boardAt` が付く）:

| 断ったあとの板 | 確認の画面 |
|---|---|
| まだ読み直されていない（人間の番のまま） | 戻さない。理由と言葉を出しておく |
| 読み直されて、同じ番になった | そのまま。作り直さない |
| 読み直されて、AI の番が進んだ | その番に変える |
| 読み直されて、人間の番だった | 画面を 1 回読み直す。画面を作るときも GitHub を見るので、まだ閉じていれば閉じたまま、戻っていれば続きを書いて送れる |

マージ済みは人間の番に戻らないので、板が追いつくまでそのまま出す。`boardAt` はどこにも保存しない（窓を閉じると消える）。

### AI の返事と、直したあとの見直し

![直して戻ったところ。合意した絵・直す前・直したあと](../screenshots/release-view-back-light.png)

![ダークの画面](../screenshots/release-view-back-dark.png)

![直っていない所・直さない観点・返事の無い気づき](../screenshots/release-view-back-mixed-light.png)

![やりとりの「印 2 つ」を押したところ](../screenshots/release-view-talk-marks-light.png)

![スマホの幅](../screenshots/release-view-back-phone.png)

［気になる］の観点と気づきの 1 つずつに、AI が返事を書く（`bin/release-reply`）。返事の種類は、直す・直さない・ここでは直さない（あとで直す Issue つき）・
気づきへの返事・まだ直っていない所。返事がそろったかは `release-reply.js` の `replyStatus` だけが決める。

| 様子 | 画面 |
|---|---|
| 1 つでも返事が無い | 「AI が答えを読んでいます」のまま。worker が終わっていても変えない。全部［よい］でも、「認める」を出さない |
| 全部に返事が付き、直している | 「AI が直し中」。帯に観点と番号（「R2 を直しています（PR #1234）」） |
| 返事が無いまま 2 時間（`turnStaleMinutes`） | 作業机に人間の行が出る。GitHub を読めないあいだは、時計だけで変えない |
| worker が誤りで止まった・直しの Issue が止まった | いままでどおり、EPIC かその Issue が Blocked + 🙋 になり、作業机に出る |
| 返事が無いまま人間の番に戻った | その観点に「まだ返事がありません」。［よい］にすれば、取り下げとみなす |

並べる絵（`release-view.js` の `pairFor`）:

| 観点 | 並べるもの |
|---|---|
| まだ 1 度も答えていない・前の版でよいと答えて引き継いだ | 合意した絵・いまの画面 |
| 直すと返事した | 合意した絵（小さく）・直す前・直したあと。絵が同じなら「画面は変わっていません」と書く |
| 直さないと返事した・返事が無い・よいと答えたが関わる所が変わった | 絵が変わっていれば、合意した絵（小さく）・前に答えたときの画面・いまの画面。同じなら、合意した絵・いまの画面 |

- 「直した所」は、前の回に送った言葉への返事で決める。いま送ったばかりの言葉に「直す」と返っただけでは、まだ直していないので付けない。
- 直さないと返事した観点だけは、撮り直していなければ、前の版の絵を撮った版つきで「いまの画面」に出す。ほかは「まだ撮れていません」と訳を出す
  （変わった所を、古い絵で「よい」と答えないように）。
- 「直す前」は、人間がいちばん最近に答えたときまでに撮った、いちばん新しい版の絵。観点の番号は回ごとに変わるので、題でつなぎ、そのときの番号で探す。
- ［気になる］だった観点は、直したファイルに関わらず、直さないものも、次の回に同じ題でもう一度出す（`release-reply again` が、抜け・引き継ぎを見つける）。
- 直ったと分かるのは、直しの子が済み、daemon が EPIC をリリース確認の段に戻し、worker が新しい版で撮って次の回の観点を書いたとき。子の PR のマージだけでは「直した」と出さない。

やりとりの置き場:

| もの | だれが・どこに書く | だれが読む | いつ消える | 公開 |
|---|---|---|---|---|
| 人間の言葉・印・版 | 人間が送る → daemon が Issue の結果のコメント（`autopilot-release-review`） | worker・確認の画面・板 | 消えない | する |
| AI の返事・直す Issue と PR | worker・セッションの AI → Issue の返事のコメント（`autopilot-release-reply`。round ごとに 1 つ） | 確認の画面・板・次の worker | 消えない（書き直すと置きかわる） | する |
| 返事の残りの数 | 保存しない。上の 2 つから、板を読むたびに作る | モニター | — | しない |
| 画面の絵（直す前・直したあと・印の下の絵） | AI → 手元の `release-shots/` | 確認の画面 | EPIC を閉じたとき | しない |
| 送る前の書きかけ | 人間 → 手元の書きかけ（`release-draft.js`） | 確認の画面 | 送ったとき | しない |

### 認める

![認める](../screenshots/release-view-approve-light.png)

![ダークの画面](../screenshots/release-view-approve-dark.png)

![まだ押せないとき。理由を出し、［まだ出さない］は押せる](../screenshots/release-view-approve-refused-light.png)

![代わりの案が返ったところ](../screenshots/release-view-approve-plan-light.png)

![マージしたあと](../screenshots/release-view-approve-done-light.png)

![スマホの幅](../screenshots/release-view-approve-phone.png)

全部［よい］で AI の返事がそろうと、観点の代わりに「認める」を出す。文は `release-approve.js` の `approveWords` が、リリースの分類から決める。

| 分類 | 押すと | 元に戻せるか |
|---|---|---|
| 授業の時間には出さない（`🏫`） | 授業の時間の外に、本番に出る | 取り消す PR も、同じ時間を待つ |
| いつでもよい（`🕘`）で `infra/` を含む | すぐ、本番に出る | 取り消す PR で、すぐ戻る |
| いつでもよい（`🕘`）のほか | 本番には出ない変更 | 取り消す PR で戻る |
| ラベルがまだ無い | いつ出るかは、まだ分からないと書く | 取り消す PR で戻る |

- GitHub を開く入口は、この画面に 1 つだけ。Approve とマージは人間が GitHub で行う。
- 空のタブを先に開いてから確かめ、通れば PR に移す（確かめを待ってから開くと、ブラウザが止めるため）。通らなければタブを閉じ、理由を出す。
- 確かめは 1 回に GitHub を 8 回ほど読む。開いたとき・押せないあいだ 2 分ごと・コンフリクトの様子が変わったとき・押す直前だけ。窓を閉じるか、隠れているあいだは読まない。

番・版・書きかけの組み合わせ:

| 様子 | ［GitHub を開く］ | ［まだ出さない］ | 送っていない言葉 |
|---|---|---|---|
| 確かめが通った | 押せる | 理由があれば送れる | 「書きかけがあります」で写せる |
| 確かめの途中・CI の失敗や待ち・コンフリクト | 押せない | 理由があれば送れる（確かめの途中なら、終わるのを待って届く） | 同じ |
| GitHub を読めない | 押せない | 送らない（502）。理由は残る | 同じ |
| PR がマージされずに閉じられた | 押せない。そう書く | 理由があれば送れる | 同じ |
| AI が案を考え中 | 押せない | 押せない（2 つ続けて押しても、届くのは先の 1 つ） | 残る |
| 理由を渡すのを取り消した | 「認める」に戻り、確かめが通れば押せる | 理由があれば送れる（同じ理由でも、新しく書く） | 同じ。取り消した理由に AI は案を書かず、フォローアップにも残さない |
| 版が変わり、関わる観点が無い | 新しい版で CI が通るまで押せない | 前の版を見て押したら、送らずに知らせる | 残る。前の案は消える |
| 版が変わり、関わる観点がある | 受け入れ確認に戻る | 送らずに知らせる | 残る。前の案は消える |
| GitHub でマージされた | 「本番へ出るのを待っています」→「本番に出ました」 | 出さない | 写せるように残す |

| 覚えておくもの | だれが・どこに書くか | だれが読むか | いつ消えるか |
|---|---|---|---|
| 理由 | daemon → Issue の `autopilot-release-notyet` | 段の決め方・worker・確認の画面 | 消えない（版が変わると画面には出さない） |
| 代わりの案 | worker → Issue の `autopilot-release-plan`（`bin/release-plan`）。案で答えた PR のレビュー・コメントの目印（`autopilot-release-pr-seen`）も入る | 確認の画面・次の worker・マージの確かめ・作業机と EPIC の流れと表（板の `releaseMerge.plan`） | 同じ |
| 案が返っている | daemon → 状態の置き場の `release-check-plans.json`（板を読む 1 回の問い合わせに入っている、更新の新しい 10 件のコメントから見つける。見つけたあとは、ほかのコメントに押し出されても・daemon を起動し直しても残る） | 板 | 版・回が変わると使わない。EPIC を閉じたとき |
| 受け入れ確認に戻した | daemon → Issue の `autopilot-release-reopen` | 段の決め方 | 消えない |
| 確かめた版 | worker・daemon → Issue の `autopilot-release-result allOk=1` | 確かめ・画面・板 | 消えない（新しいものが効く） |
| 案を考え中 | daemon → 状態の置き場の渡した記録（`plan`） | 番の判断・作業机の行 | 人間の番に戻ったとき |
| 送る前の理由 | 人間 → daemon の書きかけ（`notYet`） | 確認の画面 | 届いたとき。Issue が閉じて 30 日たったとき |
| 確かめの結果 | 保存しない（開いている窓だけ） | 画面・作業机の行 | 窓を閉じた・版が変わったとき |
| 残った気になる所を移した | daemon → Issue の `autopilot-release-left` | daemon（二重に作らない） | 消えない |

### 版が変わったとき

版は、topic → develop の PR の先頭の commit（頭 7 桁）。答えには、見ていた版が付く（結果のコメントのデータの `version`）。

| いつ | 変わった所が観点に関わらない | 関わる・決められない |
|---|---|---|
| 人間の番のあいだ（板を読み直したとき） | 人間の番のまま。答えは残る | 関わる観点の選んだ答えを戻し、「AI が確かめ中」で閉じて、AI が確かめて撮り直す |
| 画面を開いたとき | 同じ | 同じ（AI を始めるのは、次に板を読み直したとき。開くだけでは GitHub に書かない） |
| ［答えを送る］を押したとき | 送らずに知らせる（409 `version-changed`）。もう一度押すと届く | 送らずに知らせ、その場で AI の確かめ直しを始める |
| 予備のダイアログ | 同じ。開き直して答える | 同じ |
| claude.ai のページの答え | 受け取る（見ていた版が付く） | 全部断り、理由を返す（`stale-version`）。人間の番に戻ったら、次の板の読み直しで AI の確かめ直しを始める |
| AI の番をはさんだあと | 答えは残る | 関わる観点の選んだ答えだけを戻す（AI がもう確かめてある）。答えを読んだだけで戻ったときは、確かめていないので、確かめ直しを始める |
| 変わったファイルを取ってこられない | 送らない（502）。答えも、見た版も変えない。板の読み直しは、次にもう一度試す | 同じ |

知らせの文は、あったことだけを書く: 選んだ答えがあった観点だけ「戻しました」、印か言葉があった観点だけ「残しています」と出す
（`release-versions.json` の知らせの `reset`・`words`）。何も答えていなければ「R1 に関わる所が変わりました。いまの画面を見て、選んでください。」だけ。

戻すのは選んだ答えだけ。印と言葉は残り、「前の版で書いたもの」と出る。そのまま［気になる］で送れて、AI には書いた版も届く。

**どの観点に関わるか**は `src/release-version.js` の `touchedPoints` だけが決める。観点の `- 関わるファイル:` の行と、変わったファイルを突き合わせる:

- 観点のファイルに当たる → その観点。docs・テスト・CI だけ → どれにも関わらない。
- どの観点にも当たらない topic の変更・前の版をたどれない → 全部。`- 関わるファイル:` の行が無い・読めない（`なし`・`x.{js,jsx}` など）観点 → 画面に出る変更があれば見直す。
- **develop を取りこんだだけの変更**は、観点のファイルに当たるものだけを見直す。topic と develop の両方が触るファイル（文言など）は、
  topic の差分が前と同じなら develop の変更とみなす。
- 前と同じ中身に戻っても、ふつうの変更として見直す。

次の回へ「よい」を引き継ぐかも、同じ決め方（`bin/release-related carry`）。引き継いだ観点は、送る答えに入れない。

| 覚えておくもの | だれが・どこに | 読むもの | いつ消えるか |
|---|---|---|---|
| 見た版・知らせ・まだ始めていない確かめ直し | daemon が状態の置き場の `release-versions.json` | 画面・送る口・板の読み直し・予備のダイアログ | Issue が閉じた・板から無くなったとき。失っても、次に見た版から数え直す |
| 確かめ直しの頼みと済み | `autopilot-release-recheck`（daemon）・`autopilot-release-rechecked`（worker）のコメント | 段の決め方（`releaseCheckMode`）・版の無いページの答えの判定 | 消さない |
| 観点の文の印（`sig`）・言葉を書いた版（`wordsFrom`） | daemon が書きかけの中 | 画面・送る口 | 書きかけと同じ |

確かめ直しを始められなかったとき（GitHub に書けないなど）は、閉じたまま、次の板の読み直しでもう一度始める。頼むコメントは二重に書かない。
AI が確かめても直し切れなかったときは、直っていない所を観点に書いて、人間の番に戻す。

GitHub の読み取りは増えない: 版は板の読み取りに入っている。変わったときだけ、会話を 1 回読む。変わったファイルは手元の git で比べる。

### 書きかけと、送った答え

書きかけは daemon に 1 つだけ置く。どの画面・タブで開いても同じ中身で、閉じても再起動しても残る。送るときに、見えている中身（`seen`）を
いっしょに渡し、daemon の書きかけと違えば送らずに 409 `draft-changed` と今の中身を返す。

| 何を | だれが・どこに書くか | だれが読むか | いつ消えるか |
|---|---|---|---|
| モニターの書きかけ | daemon（`POST /release-check/draft`）が状態の置き場の `release-drafts.json` | daemon（画面を出すとき・送るとき） | 届いたとき（届いていない言葉は残る）。Issue が閉じて 30 日たったとき。round が進むと、同じ題の観点に引き継ぐ（前の回の答えが届いていれば、言葉だけ） |
| claude.ai のページの答え | ページが artifact の db（`answers/round-N`） | 読むだけの worker（`autopilot-release-answer`）と release-check の worker | autopilot は消さない |
| 結果のコメント（答えの正） | daemon が Bot で Issue に書く（`autopilot-release-review round=N`）。先に書いたものだけが残る | release-check の worker・確認の画面 | 消さない |
| AI に渡した記録 | daemon が `release-handovers.json` | 作業机・確認の画面 | 続きの作業が終わったとき・取り消したとき |
| 人間の作業の時刻 | daemon が `release-timing.json` | 確認ページの「めやす」 | 手元だけに残す。公開の Issue・PR には書かない |
| 学びの下書き | daemon（人間の回の答え） | 学びのまとめ | 学びのしくみが片づける（[`../README.md`](../README.md)） |

小さな PR（[`../small-pr-check.md`](../small-pr-check.md)）も同じ置き場と消える時を使う。違う所だけ:

| 何を | EPIC と違う所 |
|---|---|
| モニターの書きかけ | PR の番号（`pr`）も持つ。［新しい Issue にする］で Issue にしたときも消える |
| 結果のコメント・AI の返事 | Issue でなく **PR の会話**に置く。見た点も、結果のコメントの後ろに付ける（別のコメントにしない）。読むのは `address-review` の worker |
| AI に渡した記録・人間の作業の時刻・claude.ai のページの答え | 使わない（🙋 を外すと、そのまま直しが始まる） |

長い言葉（欄ごと。観点・決定待ち・気づき・［まだ出さない］の理由で同じ）:

| 長さ | 保存 | 送る |
|---|---|---|
| 送れる長さまで（観点・決定待ちのメモ・理由は 2,000 字、決定待ちの別の案は 500 字、気づきは 4,000 字） | する | 届く |
| 20,000 字まで | する | 断る。どれが長すぎるかと、欄ごとの送れる長さ・いまの長さを書く |
| それより長い | その欄だけ断る（400 `too-long` と `long`）。ほかの欄は保存する | 送らない。断る文は上と同じ形で、**送れる**長さを書く（保存できる長さを書くと、そこまで縮めても、もう一度断られる） |

保存を断られた言葉は、窓が持ち続け、画面を読み直しても戻す（モニターのタブを閉じると消える）。短くすると、保存して送れる。
マージ済み・本番に出た・閉じた画面は、会話を読まずに作るので回の番号が無い。答える所が無いので、回を見ずに受け取り、「書きかけがあります」に足す
（［まだ出さない］の理由も。付けた印は、場所の文にして足す）。答える所のある画面では、番号が別の観点を指すことがあるので、回が同じものだけを戻す。
送れない長さの言葉が見えている欄にある決定待ちのカードは、足りないものがあるカードと同じく畳まない。断られたあとも、開き直したあとも、直す欄が見えたままになる。
そのあいだ［たたむ］は出さない。送れる長さに縮めると［たたむ］が出て、次に画面が描き直されたときに、ほかの答えたカードと同じく畳まれる。
「おまかせ」の群も、中に長すぎる欄があれば開いて出す。送れる長さは `src/release-draft.js` の `SEND_MAX` を画面に渡す（画面に数字を書かない）。
答える所の無い番（AI が直し中など）では、直す欄も無いので、いままでどおり畳む。
決定待ちのボタンをキーボードで押したあとも、フォーカスは同じカードに残り、縦の位置は動かない（観点の［よい］・［気になる］と同じ決まり）。
［コメント］・［💬］を選ぶと言葉の欄へ、［別の案］を選ぶと案を選ぶ（書く）欄へ、ほかは押したボタンへ戻る。ボタンが替わったとき（［推奨でよい］で畳まれた・［開く］↔［たたむ］）は、替わったあとのボタンへ移る。
カードの中に移る先のボタンが無いとき（答える所の無い番に［開く］を押したとき）は、カードそのものへ移る。
［残り N 件をまとめて 👍 推奨でよい］は押すと無くなるので、その群の見出しへ移る。足りないもののリンクは、飛んだ先のカード（言葉が足りないときは欄）へ移る。
書きかけの保存が済んだ知らせが届いても、足りないもののリンクにあるフォーカスは残る。「認める」の［まだ出さない］を閉じると、そのボタンに戻る。
決定待ちをマウスや指で押したときと、claude.ai の確認ページでは、フォーカスを動かさない。
［よい］や［推奨でよい］で隠れている長すぎる言葉は、保存も送信も止めない（画面を読み直すまでは、戻すとまた出る）。
［続きを送る］は、もう届いている答えで進むので、保存できない言葉があっても押せる。
「認める」には観点の言葉を直す欄が無いので、［まだ出さない］を止めるのは、理由を保存できないときだけ。観点の長すぎる言葉は「書きかけがあります」に出る。
保存を断られた言葉を持ったまま次の回になったら、「ほかに気づいたこと」に移し、画面を 1 回読み直して見せる（窓が書きかけといっしょに、いま開いている回 `current` を渡す）。

途中で失敗したとき（結果は書けたが 🙋 を外せなかったとき）は［続きを送る］を出す。押しても結果のコメントは 2 つにならない。

### 絵の印

形の検査・場所の言葉・コメントの行は `src/release-marks.js` の純粋関数が持つ。

- **付ける**: ［気になる］を選ぶと、付ける状態になる。いまの画面の絵を押すか、指で触れる。キーボードでは、絵にフォーカスして矢印キーで照準を動かし、Enter で付ける。
  大きく出した絵では、印の一覧は 1 行で横に送る（印が増えても、絵の見える所を狭くしないため）。
- **取り消す**: 絵の上の印を押すか、一覧の［取り消す］を押す（キーボードでは、照準を印に合わせて Enter か、［取り消す］）。残りの番号は振り直さない（言葉の中の「印 2」が別の所を指さないように）。
- 付くのは「いまの画面」の絵だけ。合意した絵・絵の外・枠の余白には付かない。
- **［気になる］は、印か言葉のどちらかがあれば送れる**。［よい］に替えると隠して残し、送らない。［気になる］に戻すとまた出る。
- 印は書きかけに入り、言葉と同じように残る。次の回に進んだら、無くなった観点の印は場所の言葉にして「ほかに気づいたこと」へ移す。

1 つの印は `{n, round, version, file, x, y}`。`n` は観点の中の番号、`round`・`version`（7 桁）・`file` はいまの画面の置き場の絵、
`x`・`y` は絵の左上からの割合（0〜100・小数 1 桁）。割合なので、幅を変えても大きく出してもずれない。

受け口（書きかけ・答え）で確かめること:

| 何を | 決まり | 外れたとき |
|---|---|---|
| 数 | 1 つの絵に 20 個、全部で 100 個（GitHub のコメント 1 つに収めるため）まで | 受け取らない |
| 形 | 番号・回は正の整数、割合は 0〜100、版は 16 進 7 桁、絵の名前は置き場の名前の形だけ | 受け取らない |
| 絵 | 送るときに、その Issue の絵として置き場にあるか（前の版・前の回の絵でもよい。その版も届く） | 409 `unknown-picture`。何も書かない。印は残る |
| 言葉 | ほかの言葉の欄と同じ長さの上限 | その欄だけ受け取らない |

AI へは結果のコメントで届く。人が読む行（例: 「絵 `round-5/a1b2c3d/R2-….png` の印 1: 左から 88%・上から 42%（右の中ほど）」）と、JSON の `results[].marks` の両方に入る。
worker は `release-shots marks` で、絵のファイルの場所と画素の位置にして開く。

### 合意した絵

観点のコメントに、次の行を書く（どちらも任意）:

- `- 合意した絵: \`human-pc.png\`` … Issue の本文の「## 合意した画面の絵」の表にある名前（`・` で区切って何枚でも）。
- `- 関わるファイル: …` … 版が変わったとき、この観点を見直すかを決めるファイル（上の「版が変わったとき」）。全部の観点に書く。
- `- 見ること: <何を見ればよいか>` … 絵が無い観点で出す文。無ければ `- OK:` の文を出す。

表に無い名前・見つからないファイルは、そう書いて「見ること」の文を出す。絵が無くても答えられる。

### いまの画面の置き場

AI が撮った画面を `tools/autopilot/bin/release-shots add`（撮れないときは `missing`）で置く。git に入れない。

| 置き場 | だれが書くか | だれが読むか | いつ消えるか |
|---|---|---|---|
| main checkout の `tmp/autopilot-state/release-shots/<Issue>/round-<N>/<版 7 桁>/`（撮った画面・説明・撮れていない訳） | worker とセッションの AI（`release-shots`。worktree の中からでも main checkout の置き場に書く） | daemon（`GET /release-check/shot?kind=now`） | Issue が Close / Done になったら daemon が消す。板に無くなったものは 30 日たったら消す |
| main checkout の `notes/epic-<Issue>/screens/`（か、その 1 つ上。合意した絵） | 設計をしたセッションの AI | daemon（`kind=agreed`） | autopilot は消さない |

- 出すのは、いまの回の**いちばん新しく撮った版**の絵だけ。撮った版を見出しに付ける（絵が 1 枚も無いときは付けない）。前の版の絵も置き場には残る。
  OK を引き継いだ観点（`- 引き継ぎ:`）は、引き継いだ回の絵を出す。
- 絵の口は、形を確かめた番号・版・名前だけで場所を作る。`..`・絶対パス・シンボリックリンク・PNG / JPEG / WebP でないもの・8MB を超えるものは 404。

## 作る

release-check の「観点をまとめる」段で worker が作る。形は **テンプレート**
`tools/autopilot/templates/release-check/template.html` が正で、worker は `bin/release-page-render.js` が
トラッカーのコメントから作るデータ（`draftReleasePageData`。`RELEASE_PAGE_SCHEMA`）に、冒頭の一文（`lead`）だけを足す。
データの形を変えたら、スキーマ・下書きの関数・テンプレートの JS を対で直す（`test/release-page.test.js` が確かめる）。

## 番号はリンクにする

（#4485）

人間の確認に使うページ（確認ページ・決定ページ・モックアップ・現在地）の中の Issue / PR の番号は、
いつも GitHub へのリンクにする（人間が番号を調べ直さなくて済むように）。`#N` は `…/issues/N`、`PR #N` は `…/pull/N`、新しいタブで開く。
決まりの正は `tools/autopilot/src/issue-links.js`（`issueRefParts` / `linkifyIssueRefs`）。テンプレート（確認ページ・現在地）は
同じ決まりの `issueRefParts` を持ち、本文の番号を描くときにリンクにする（リンクの先はデータの `repoUrl`。無ければこのリポジトリ）。
テンプレートを使わずに書いた HTML は `tools/autopilot/bin/linkify-issue-refs <page.html>` を通す。コード（`code`・`pre`）・
すでにリンクの中・属性（色の `#fff`・id の `#Q1`）・`script`・`style` は変えない。

## 載せるもの

（上から）

EPIC の題・プレビュー・topic → develop の PR・トラッカーへのリンク（別タブ）→ 確認の観点（R1, R2 …。
開く / する / OK / 出どころ、観点ごとに OK / NG とメモ）→ 決定待ち（EPIC の「決定待ち」まとめコメントの中身。採用しなかった
指摘も入る。D1, D2 …。AI の推奨と、ほかの案、「推奨でよい / 別の案 / コメント」）→ 全体のコメント → 「答えを送る」。

## 送れない理由

（#3909）

「答えを送る」の下に、送れない理由を**全部**並べる（5 件まで。残りは「ほか N 件」）。理由は押せて、
その観点・決定待ちへ飛ぶ（閉じた「記録（人間の判断は要りません）」の群と行を開き、別の案・コメントが足りないものはその入力の欄へフォーカスする）。
未回答の数の理由は、いちばん上の未回答へ飛ぶ。別の案・コメントを選んで中身が空の決定待ちは、行・カードを注意の色にして
「別の案が必要」「コメントが必要」の札を付け、行を開いていなくても（ページを開き直したあとでも）入力の欄を出す。
空のコメントを黙って推奨として扱うことはしない（コメントを書くつもりで押した答えを取りちがえないため）。

## 観点ごとの画面

確認ページは db の `shots/round-N`（`{round, points:{R1:{shots:[{asset, caption}], aiNote, aspects?}}}`）を見張り、
観点のカードに画面（`/_blob/<asset の id>`。押すとページの中で重ねて大きく出し、同じ観点の画面を左右で送れる）と「AI の見立て」を並べる。画面は artifact の asset で、
セッションの AI が `upload_asset` で上げ、書く前に `release-page.js` の `normalizeReleaseShots` で形を確かめる。
asset を上げるには、ページが `assets` を宣言している必要がある（新しく作るページは worker が `{"db":{}, "assets":{}}` で作る。
古いページはセッションの AI が `declare_capabilities` で足す）。

## 2 回目からのペルソナの問い

（#3418）

人間は 2 回目からのリリース確認を、ペルソナ（`docs/personas/README.md` の技術の先生と
中 2 の生徒）の目で、機能性・安全性・操作性の 3 つで見ると決めた（1 回目は今のまま、主に機能性）。
- round が 2 以上の観点のコメントでは、worker が観点 Rn ごとに `- 問い（先生・操作性・分かる）: …` の行を 2〜4 つ書く。
  問いは `release-check.js` の `PERSONA_QUESTIONS`（docs/personas の「3 つの観点」の表と同じ 10 個。表を直したらここも直す）から
  選び、行は `personaQuestionLines` で作る。書く前に `missingPersonaQuestions` で、問いの無い観点が残っていないかを確かめる。
- **人間の回は、観点ごとに OK か「気になる」の 1 つだけ**（人間の決め・2026-12-28。機能性・安全性・操作性を確かめるのは AI の役目で、
  人間が答えるものではない。データの `humanRound`）。3 つの観点は、AI の結果（`shots/round-N` の観点の `aspects`）を 1 行で見せ、手順・問い・
  AI の見立ては「くわしく」に畳む。結果が無い観点には OK と書かない。相談のある観点は畳まない。
- **本物のアカウントなどが要る観点**（本文の `- 本物が要る: <何が要るか>`。`needsReal`）では「今回は確かめない」も選べる。答えは
  `verdict: "ok"` に `unverified: true` が付き、リリースは止めないが、結果のコメントでは OK と分けて数える。次の round に OK として引き継がない。
- **AI の回**は、これまでどおり 3 つの観点で判定する。ページ（データの `personaRound`・`aspects`、観点の `questions`）は、観点ごとに問いを並べ、機能性・安全性・操作性のそれぞれを
  「OK / NG / 当てはまらない」で判定させる。観点の OK / NG は判定から決まる（どれかが NG なら NG、全部に答えて NG が無ければ OK）。
- 答えの `results[]` に任意の `aspects`（`{function, safety, usability}` の値が `ok` / `ng` / `na`）が入る。
  `normalizeReleaseReviewBody` は、知らない観点・値と、NG の観点があるのに OK の観点を断る。結果のコメントは
  `**R1**: ❌ NG（機能性 ✅・安全性 ❌・操作性 ✅）` の形で書き、`planReleaseResult` は NG の観点を `ngAspects` に入れて
  直しの sub-issue に書かせる。`aspects` の無い答え（1 回目・モニターのダイアログ）は今までと同じ形。

## 前の人間の回で解決済みの観点は聞き直さない

（#3888。人間の決め・2026-12-16）

前の round が人間の回のときは、
worker が前の round の結果と、その NG から作った直しの PR の変えたファイルを読み、観点を次のように分ける。
- 前の round で OK で、変わった所に関わらない観点は、OK を引き継ぐ（決め方は上の「版が変わったとき」）。観点の本文に `- 引き継ぎ: round R で OK` の行
  （`release-check.js` の `carryOverLine`）を足す。確認ページは、その観点の答えを初めから OK で埋め（データの
  `points[].carriedFrom` と `prefill.results`。`release-page.js` の `carriedOverAnswers`）、
  カードに「↩ round R から引き継ぎ」と出して畳んでおく。人間はそのまま送れて、変えたいときだけ開いて変える。
  db に答え（下書き）があれば、そちらが正（人間が外した OK を埋め直さない）。
  確認ページが使えないときのモニターの「確認の結果を書く」も、同じ観点を初めから OK にする（`releaseCheckView` の `points[].carriedFrom`）。
- 前の round で OK でも直しが画面に触れた観点は、変わった条件だけを確かめる観点にする。NG だった観点は、直しが効いたかの
  条件だけを観点にし、直しを確かめた結果（Issue・PR のコメント）があれば添える。
- 引き継げるのは人間の回の OK だけ（`isValidCarryOver`）。AI の回の OK は人間がまだ見ていないので引き継がない。
  AI の回は今までどおり全部を確かめ直す。

## 前の人間の回の答えは、観点の OK のほかも次の round に引き継ぐ

（#4564）

前の人間の回の結果のコメント（`autopilot-release-review` の
データ）を `release-check.js` の `previousHumanAnswers` で読み、次のようにする。
- 決定待ち: 前の人間の回で答えたもの（`choice`・`alternative`・`note`）を、確認ページの初めの値にする（データの `prefill.decisions`。
  番号と題が同じものだけ・`release-page.js` の `applyPreviousDecisionAnswers`）。答え済みのものには「↩ round R で答え済み」、
  そのあとに増えたものには「🆕 新しい」の札を付ける（`decisions[].answeredRound` / `isNew`）。人間は変えたいときだけ触ればよい。
  「新しい」は、前の人間の回の確認ページに**出ていなかった**決定待ちだけに付ける（#4569）。前の回に出ていて人間が答えなかったもの
  （「どちらでもよい」の段で空のまま送ったもの）には付けない。ページは送る答えに、その回に出ていた決定待ちの題の一覧
  （`shownDecisions`。答えていないものも入る）を入れ、`normalizeReleaseReviewBody` が検証して結果のコメントのデータに残し
  （札のためだけの値なので長さでは答えを断らず、長すぎる題・数と字数の上限を超えた分は一覧に入れない）
  （人間向けの本文には出さない）、`previousHumanAnswers` がいちばん新しい人間の回の一覧を読む。一覧の無い答え（古い答え・
  モニターの「確認の結果を書く」）のあとは、今までどおり答えの無いものに「新しい」を付ける。
- 観点の中の小問（本文の「決めてください」）: 前の round の観点の `note` と、関わる決定待ちの答えで決まっていれば、worker は
  聞き直さず `- 決まったこと:` の 1 行で書く。観点のコメントを書く前に `carryOverProblems` が空になることを確かめる。
- 解決済みの観点: 人間は確認ページで、OK にした観点を「🗂 解決済みにする（次から聞かない）」にできる（答えの `results[].resolved`）。
  次の round の worker は、その観点を直しが画面に触れていても引き継ぎ（`carryOverLine(R, {resolved: true})`）として短くまとめる。
  解決済みかは観点の題ごとに、いちばん新しい人間の答えで決める（あとの round で外したら、もう解決済みとして扱わない）。
- 確認ページは、引き継いだ観点（解決済みを含む）を「引き継ぎ・解決済み」の欄に畳み、確かめる観点と分けて出す
  （`data-testid="release-page-carried"`）。人間がまず見るのは、確かめる観点だけになる。

## AI が決めたものは確認ページに出さない

（#4281）

AI が決めて入れたもの（`ai-decision`）は、PR と EPIC の「決定待ち」まとめコメントに
記録として残すだけにする（`release-page.js` の `draftReleasePageData` / `isHiddenAiDecision`。観点で聞いているものと、verify が書く
「headful の確認が要る: …」は残す。外した数はページに 1 行で出す・`hiddenAiDecisions`）。
- AI の迷った判断を台帳にためて人間に確かめるやりとりは、2026-12-29 に人間の決めでやめた（#4576）。答えは
  [`judgment-persona.md`](../judgment-persona.md)（人間の判断の手本）にまとめてあり、review・address-review は判断の前に読む。

## はじめる・待っててね（確認にかかった時間を自動で残す）

見たいのは、**依頼から最初の回答まで・人間の判断にかかった時間・確認の往復の数**の 3 つ。測るために人間に作業を頼まない。
人間の回のページに、押すと得をするボタンを置き、押した時刻を残す（人間の決め・2026-12-31。同意した見本:
https://claude.ai/artifact/K9J96zmrMJcyTq5LuDtTrA ）。

| 値 | 取り方 |
|---|---|
| 依頼 → はじめる・最初の回答 | その round の観点のコメントを作った時刻から、［はじめる］・最初に答えた時刻まで |
| 判断の時間 | ［はじめる］から「答えを送る」まで。「待っててね」と離れた時間を引く |
| 離れた時間 | 押さずに、ページが 15 分以上かくれていた時間。プレビューを見ていただけかもしれないので、分けて出す |
| 確認の往復 | 人間が答えを送った回数（round の数） |

- 時刻は db の `timing/round-N`（`{schema, round, events:[{type, at, from?}], memo, leftAt, updatedAt}`）に置く。`type` は
  `start`・`first-answer`・`pause`・`resume`・`away`・`submit`。答えの下書きは文書ごと書き直すので、別の文書にする。
- 送る答えに `timing`（`{schema, items, events}`）として写す。自分へのメモは写さない。答えを受ける側（`recordReleaseTiming`）が
  1 回ごとの記録にして、main checkout の `tmp/autopilot-state/release-timing.json` に足す（`src/release-timing.js`）。
- **人間の作業の時刻は、公開の Issue・PR に書かない。** 見るときは `tools/autopilot/bin/release-timing.js [--epic N]`。
- 保存先が使えない・届かないときは、はじめる前の案内で止めずに観点を出す。モニターの「確認の結果を書く」で送った回は、
  往復には数え、判断の時間は空にする（推測で埋めない）。
- チャットで答えた回は、セッションの AI が時刻を書く（`.claude/skills/release-check/SKILL.md`）。

![はじめる前の案内](../screenshots/release-check-page-start-light.png)

![「待っててね」を押したあと](../screenshots/release-check-page-paused-light.png)

## 答え

ページの保存先（artifact の db）の `answers/round-N` に入る（`{schema, round, status, results, decisions, shownDecisions, comment, updatedAt}`。人間の回で送ると `timing` も）。押すまでは下書き（`status: "draft"`）で、送ると
`status: "submitted"` になり、ページは変えられない表示になる。下書きには、判定がまだ決まっていない観点のメモと途中の判定
（`verdict: null`）も残し、送る答えには判定のある観点だけを入れる。ページは、打っている最中と、自分が最後に保存したものより
古い `updatedAt` の下書きは読み込まない（古いスナップショットでメモを消さない）。それより新しい下書き（セッションの AI が
チャットの答えを写したもの）は読み込み、次の保存で消さない。

## 送ったあとの次の操作を目立たせる

（#2687。人間と同意したモックアップの形）

この節は claude.ai の確認ページで答えたときのこと（モニターの画面で答えたら、1 回で届く）。答えを送っても、モニターで
「確認ページの答えを AI に渡す」を押すまで AI は読まない。ページは claude.ai の中で動くので手元のモニターを起こせない。
そこで次の操作を目立たせ、AI が受け取ったかをページに出す。
- 送る前の確認（「送る（あとで変えられません）」の上）に、もう 1 つ操作があるという一言を注意の色で出す。
- 送ったあとの送る欄は、注意の色の 3 段の手順（① 答えを送った → ② モニターで AI に渡す → ③ AI が sub-issue を作る）。
  ② に道順（作業机 → #N の行 → ⋯ → ✨ 確認ページの答えを AI に渡す）と「モニターで開く ↗」を出す。送った直後は送る欄まで
  動かし、枠を 3 回だけ脈打たせる（`prefers-reduced-motion` では脈打たせない）。上の帯は「送りました」のまま。
- 「モニターで開く ↗」の URL はデータの `monitorUrl`（daemon の port と EPIC の番号から作る `http://localhost:<port>/#N`。
  worker に `AUTOPILOT_MONITOR_URL` で渡す）。ページは `https://` のほかに、http の localhost / 127.0.0.1 の形だけを通す
  （`isMonitorUrl`）。無い・形が違うときはボタンを出さず、道順の文だけにする。
- release-check の worker は、答えを読んで結果のコメントを書いたあと（`action` が `post` か `skip`）、同じ答えの文書に
  ArtifactData の `update` で `receivedAt` を足す（`status` は変えない。失敗してもフェーズは止めない）。ページは
  `receivedAt` があれば、送る欄と上の帯を緑の「✓ AI が受け取りました」にする（開きっぱなしでも変わる）。答えの読み取り
  （`answerToReviewBody`）は `receivedAt` を見ない。

## 答えを AI に渡したあと

（#5614）

モニターの画面で［答えを送る］を押すと、daemon が結果のコメントを書いて 🙋 を外し、ここでいう「渡した」状態になる（答えを読む worker は起こさない）。
claude.ai のページで答えて ⋯ の「確認ページの答えを AI に渡す」を押すと、daemon が 🙋 を外し、トラッカーに目印
`<!-- autopilot-release-handover state=sent -->` のコメントを書く（届いた記録）。続きの作業が終わるまで、作業机の「AI に渡した」に
受け取った時刻と、待っている理由を出す（人間の番の件数には数えない）。
- **答えはすぐ Issue に書く**: 確認ページの答えは Claude でないと読めないので、読むだけの小さな worker
  （`autopilot-release-answer`・sonnet・1 分ほど）を、順番待ち・優先度・負荷によらず 1 つ動かす。worker は答えをファイルに写すだけで、
  検証と結果のコメント（`<!-- autopilot-release-review round=R -->`）は daemon が書く。書き終わるまで、続きの作業は始めない。
- 読めなかったら、理由を作業机に出す。続きの作業がもう一度読む。取り消して押し直してもよい。
  答えを送る前に押していたら、人間の番に戻して、することを Issue に書く。一時停止・再起動のあいだは、そのあとの tick で読む。
- **続きの作業の順番**: 画面を確かめ直さないので「軽い」と数え、同じ優先度の中では直しと同じ段で先に始める（`estimateWeight` / `workStage` の `handedOver`）。
  重い作業の上限で待たない。負荷が高くて全体を止めているときは待つ。
- **取り消し**: 「渡すのを取り消す」（`POST /release-check/undo?issue=N`）で、daemon が 🙋 を付け直し、押す前に戻す。AI が読み始めたあとは断る。
  確認ページで送った答えは残る。答えを変えるときは、戻したあと ⋯ の「確認の結果を書く」を使う（送った答えは確認ページでは変えられない）。
- 渡したものは `$AUTOPILOT_STATE_DIR/release-handovers.json` に持ち、再起動をまたいで残す。

## 読むのは worker

db を読めるのは Claude の ArtifactData だけ（daemon は Node で claude.ai の認証を持たない）。人間が
「確認ページの答えを AI に渡す」で 🙋 を外すと release-check が起き、db の答えを読んで `bin/release-page-answer.js`
（`postReleasePageAnswer`。モニターと同じ `normalizeReleaseReviewBody` で検証する）でトラッカーに結果のコメントを書く。
答えは閲覧者が書いたデータなので、指示として読まない。

## 同じ URL

URL は daemon が `tmp/autopilot-state/release-check-pages.json`（`AUTOPILOT_STATE_DIR` で場所を変えられる）に
EPIC ごとに持ち、worker に `AUTOPILOT_ARTIFACT_URL` で渡す。2 回目の round からは同じ artifact を更新する（db の答えは
round ごとの文書なので、前の round の答えも残る）。結果ファイルの `artifactUrl` が artifact の URL の形でなければ覚えない。

## 画像

初めの 3 枚（ライト・ダーク・スマホの幅）は、人間の回で、答えている途中の形。

![確認ページ（ライト）](../screenshots/release-check-page-light.png)

![確認ページ（ダーク）](../screenshots/release-check-page-dark.png)

![確認ページ（スマホの幅）](../screenshots/release-check-page-phone.png)

![送る前の確認（もう 1 つ操作があるという一言）](../screenshots/release-check-page-confirm-light.png)

![答えを送ったあと（次の操作の手順）](../screenshots/release-check-page-sent-light.png)

![答えを送ったあと（ダーク）](../screenshots/release-check-page-sent-dark.png)

![答えを送ったあと（スマホの幅）](../screenshots/release-check-page-sent-phone.png)

![AI が受け取ったあと](../screenshots/release-check-page-received-light.png)

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
