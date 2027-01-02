# autopilot — 小さな PR の画面の確認の分け

> autopilot の全体は [`README.md`](README.md)。EPIC の最後の確認は [`release-check.md`](release-check.md)。

EPIC を作らない小さな PR（develop 宛て）を、AI のレビューのあとに、画面をだれが確かめるかで 3 つに分ける。

| 分け | どんな PR | 作業机の言葉 |
|---|---|---|
| `human` | 新しい文・部品・操作が増える。見た目や場所が変わる | 人間が先に見る |
| `ai` | 崩れや誤りを、あるべき形に戻すだけ。生徒の画面でも同じ | AI が確かめる |
| `none` | サーバー・文書・autopilot・開発の道具だけ。または見えない所だけ | 画面の確認なし |

`ai` と `none` の行は「PR を見る」。`ai` には AI が確かめた前と後の画面が付き、どちらも人間が画面の確認に替えられる（下の 2 つの節）。

## 人間が先に見る PR の進み方

1. レビュー（か直し）が済むと、daemon が 🙋 を付けずに Status=DoD・AI Status=Running DoD にする（`planShot`）。Must が残るもの・相談で止まったものは、いままでどおり Review で人間へ。このときの行は「Approve 待ち」と言わず、「AI が途中で止まった。画面の確認はまだ」と出す（ボタンは［PR を見る］。表と EPIC の流れは「画面の確認の前で止まっている」）。全部［よい］のあとでも、見た版より PR が進んでいれば同じ。答えて 🙋 を外すと、直しのあと 2 へ進む。
2. AI（`verify`）が、develop のプレビュー（前）と PR のプレビュー（あと）を、同じ手順で撮る。
3. 撮り終えると、daemon が撮った版を分けのコメントに書き（`recordShot`。撮っているあいだに PR が進んでいたら、撮った絵の版を書く。次に AI の段が動いたときに撮り直す）、DoD のまま 🙋 を付けて人間に渡す。撮れなかった点も、訳を付けて渡す。
4. 人間が確認の画面で、見る点ごとに［よい］か［気になる］を答えて送る。
   - ［気になる］か気づきがある → daemon が答えを PR に書いて 🙋 を外し、`address-review` が同じ PR で直す。1 つずつ返事をして、1 に戻る。
   - 全部［よい］→ 🙋 は外さない。行は「認める」になり、人間が GitHub で Approve してマージする（下の「認める」）。
5. 直ると、daemon が画面を撮り直し（1〜3）、**直った所だけ**をもう一度見せる（下の「もう一度見る点」）。

画面で答えずに、PR に直接書いて 🙋 を外す形も、いままでどおり使える。直って中身が変わったら 1 から、変わっていなければ撮り直さずに人間へ。

## AI が確かめる PR の進み方

撮る段は上の 1〜3 と同じ（`planShot`・`recordShot`）。違うのは次の所だけ。

- **撮り終えるまでは AI の番**で、作業机に出ない。撮れると「PR を見る」に「AI が画面を確かめた（前と後あり）」と付き、分けの行の［前と後を見る］で確認の画面を開ける（答える所は無い）。前だけ撮れない点があれば「後だけ」と書く。
- **あとの画面が撮れない・直っていると確かめられない点が 1 つでもあれば、「人間が先に見る」に替える**（`shotSort`）。理由の頭に、どの点の何が確かめられなかったかを書く。頼んだ版の絵が置かれていないときも同じ（前の版の絵で「確かめた」と言わない）。
- **版が変わったら、いつも AI の番に移して撮り直し**、「PR を見る」に戻す（`watchScreens`・`needsLook`）。途中の版でマージしないようにするため。撮り直しに移るまでのあいだ（一時停止など）は、行に「版が進みました」と出し、「確かめた」とは言わない。PR に直接書いて 🙋 を外したものも、直ると「PR を見る」に戻る。返事だけで版が同じでも、見る点が増えていれば撮り直す（`recordSort`）。
- ［PR を見る］を押すと版を確かめてから PR を開く。行の版と違えば、開かずに知らせて行を新しくする。GitHub を読めなければ、そのまま開く。
- CI の失敗と develop とのぶつかりは、行を残して理由を添え、AI が直す（[下の節](#ci-の失敗とぶつかりを行を残したまま-ai-が直す)）。

## 人間が画面の確認に替える

「PR を見る」の行の［画面の確認に替える］か、⋯ の同じ項目で、`human` に替える（`POST /screen-check/switch`・`src/screen-switch-io.js`）。**取り消しは無い**ので、どちらから押しても、作業机の行の中で 1 回確かめる（たたんだ欄の行なら開く。探す欄で絞っていて行が無いときは、送らずに知らせる）。

- 替えられるのは、エディタか公開のページを変えた PR だけ（見えない所だけの `none` も替えられる）。文書だけ・サーバーだけの PR は見る画面が無いので、⋯ に押せない形で出し、送られても断る。
- 理由の頭に「人間が、画面を見ると決めた」が付き、PR が閉じるまで効く（分け直しても軽くならない）。画面の変更が全部無くなったときだけ `none` に戻り、また増えたら `human` に戻る。
- いまの版の画面がもう撮ってあれば、そのまま［画面を見る］になる。無ければ 🙋 を外して撮る段へ移す。2 時間動かなければ、ほかと同じく［Issue を見る］の行になる。
- GitHub を読めない・終わった PR・AI が作業しているあいだは断る。
- もとの分け方と理由を、学びの下書きにためる（出どころ `screen-switch`・[`learnings-and-tasks.md`](learnings-and-tasks.md)）。分け方の手本を直す材料にする。

## 決まり

判断は `src/screen-sort.js` の純粋関数（`decideSort`）。review / address-review の worker は事実（`screenSort`）を返すだけで、種類は事実から決め直す。

1. **まず変えたファイルで分ける。** エディタか公開のページが変わるファイル（`scripts/release-gate.mjs` の `deployedFiles`）が無ければ `none`。
   名前を変えた・動かしたファイルは、元の場所でも見る。使い方のページ（`guide/`）のもとの文書は、ページとみなす。サーバーだけの PR は、画面に出る文や数が変わっても `none` で、どこに出るかを理由に書く。
2. **エディタかページが変わるものだけ、AI が読んだ事実で決める。** 増えるもの・変わるものがあれば `human`（直しと混ざっていても）、直しだけなら `ai`、どちらも無ければ `none`。
3. **決められないときは `human`**: 事実が無い・形が違う・食い違う（見えないはずなのに生徒の画面の印がある など）・変えたファイルを全部は読めない。
4. **中身が変わったら分け直す。** 一度 `human` になったら軽くしない。画面の変更が全部無くなった（1 に当たる）ときだけ `none` に戻し、また増えたら `human` に戻る。`ai` は、見えない所だけになったら `none` にする。
5. 見る点は 1〜3 個。無ければ「変わった所の全体」、4 つ以上は 3 つめにまとめる。

**対象にしないもの**: EPIC の子（topic 宛ても、develop へ単独で出るサーバーの PR も）・分けを始める前からある人間待ちの PR。行はいままでと同じ。
親が EPIC かは Project の一覧で見る。閉じてアーカイブされた親は一覧に無いので、親の Issue のラベル（`🧭 tracking`）で見分ける。小さなタスクの後続の PR は分ける。
始める前からある PR も、差し戻して AI がもう一度直したときは分ける。

分け直すのは review と address-review が終わったとき。人間やセッションが PR に直接 push したもの・develop を取りこんだだけのものは、次に AI の段が動くまで前の分けのまま。

## セッションの AI が自分で作った小さな PR

同じ決まりで、マージを頼む前に分け、会話の中で頼む（作業机には出ない）。手本は `tools/autopilot/prompts/parts/screen-sort.md`。

| 分け | 頼み方 |
|---|---|
| 人間が先に見る | 前（develop のプレビュー）と後（PR のプレビュー）の画面を並べて見せ、見る点を 1〜3 個書く。**人間が「よい」と答えてから**マージを頼む |
| AI が確かめる | 前（develop のプレビュー）と後（PR のプレビュー）の画面を撮り、直っていることを AI が確かめてから、その画面を添えてマージを頼む |
| 画面の確認なし | そのままマージを頼む。サーバーだけで画面に出る文や数が変わるなら、どこかを 1 行で書く |

- 撮る所: 前は `https://preview.smalruby.app/develop/`、後は `tools/autopilot/bin/preview-status --pr <PR>` の `url`（`state` が `ready` になってから）。2 つを同じ手順で撮る。
- どの頼みにも、分けた先・理由の 1 行・いつ本番に出るか（`.claude/rules/merge-and-release.md` の分類）を書く。
- 前の画面が無い新しい画面は「前は無い」、撮れなかったものは「撮れなかった」と訳を書く。

## 確認の画面

［画面を見る］で、EPIC の確認と同じ画面（[`screens/release-page.md`](screens/release-page.md)）が開く。違うのは、「合意した絵」の所に**前の画面**が並ぶこと。見る点ごとに、前の画面といまの画面を、撮った版を付けて並べる。
開いたときに、PR の会話と版を読む。読めないあいだも、手元の絵と daemon の覚えている会話で開く（覚えも無ければ、答える所だけを閉じる）。
直したあとは、点ごとに**前の画面・直す前・直したあと**の 3 つが並び、人間の言葉と AI の返事が出る。

- **前の画面は、develop のプレビュー（`https://preview.smalruby.app/develop/`）で撮る**。本番のサイトはコンテナから開けず、あとの画面（PR のプレビュー）と同じ stg の API で比べられるため。まだ本番に出ていない develop の変更が写ることがあるので、画面にも「develop のプレビュー」と書く（前の画面の絵が 1 枚も無いときは書かない）。
- 前の画面は、本番や develop が進んでも撮り直さない（`bin/release-shots` が、同じ点の別の版を断る）。
- 絵が無い所には訳を書く。「もともとありません」（新しい画面）・「撮れませんでした」・「まだ撮れていません」を分け、プレビューを開く入口を置く。
- 絵は、点の番号でなく題で探す。分け直すと番号が振り直されるため。
- ［画面を見る］を押すと GitHub の版を確かめる（`POST /screen-check/open`）。行の版と違えば、開かずに知らせて行を新しくし、もう一度押すと開く。読めなければ、そのまま開く。
- ⋯ から PR を開くのは止めない。まだ見ていなければ「まだ画面を見ていません」と添える（見た版はブラウザの `localStorage` の `autopilot:screenSeen`）。
- 画面を撮る前のまま 2 時間（`turnStaleMinutes`）動かなければ、人間の番に［Issue を見る］で出す。

置き場は `release-shots/<Issue>/`。あとの画面は `round-1/<版>/`、前の画面は `before/<版>/`。撮り方は `tools/autopilot/prompts/parts/small-pr-screens.md`。

## 答えと、もう一度見る点

書き方・書きかけ・印・送る口は EPIC の確認と同じ（[`screens/release-page.md`](screens/release-page.md)）。違うのは、**答えと返事を Issue でなく PR の会話に置く**こと。判断は `src/screen-check.js` の純粋関数。

- **送れるとき**: 答える点に全部答え、［気になる］には言葉か印がある。前の版の画面からの送信・GitHub を読めないときの送信は断り、書きかけは残る。版が変わって断るときは、AI が解消している途中でも、何から何へ変わったかを書く。2 つの画面から送ると、先の 1 つだけが届く。送った答えは取り消せない。
- **AI の返事**: ［気になる］と気づきの 1 つずつに、直した・直さない（理由）・別の Issue で直す、のどれかを返す（`bin/release-reply`。手順書は `prompts/parts/small-pr-answers.md`）。
- **もう一度見る点**（`planRound`）:

| 前の答え | そのあとの変更 | 次の回 |
|---|---|---|
| ［気になる］ | 何でも（直さなかったときも） | 必ず開く |
| ［よい］ | 点に関わるファイルが変わった | 開く（「もう一度見る」） |
| ［よい］ | 関わらない所だけ | ［よい］のまま、たたむ |
| ［よい］ | 変わったファイルを決められない | 開く |

- **分け直しで点が変わったとき**（`settlePoints`）: ［気になる］の点は、分け直しに無くても残す。3 個を超えたら 3 つめにまとめ、もとの題（`parts`）で前の言葉と絵をつなぐ。点は番号でなく題でつなぐので、worker は前の題を変えない。
- **全部［よい］のあと**: 関わらない版なら［よい］のまま。PR に直接書いて直させたときの AI の一言は、行と「認める」の画面に添える。

## 認める

全部［よい］のあと、行の札が「認める」になる。ボタンと画面は EPIC と同じもの（[`screens/release-page.md`](screens/release-page.md)）で、中身を PR から作る。判断は `src/screen-approve.js`。

- **出るもの**: 出すもの（PR と版）・押すと（いつ本番に出るか）・元に戻せるか、［GitHub を開く］と［まだ出さない］。
- **［GitHub を開く］**: 押すと（画面を開いたときは自動で）daemon が PR を読み直して確かめ、通れば PR を新しいタブで開く。Approve とマージは人間が GitHub で行う。Approve だけしたものは「認める」のまま。
- **［まだ出さない］**: 理由を書いて送ると、daemon が PR に書いて 🙋 を外し、`address-review` が読む。AI は PR を直すか、代わりの案を返す（`bin/release-plan … --pr <PR>`）。戻ると「認める」に返事が並ぶ。直しが見る点に関わっていれば、その点をもう一度見る。そのときは、もう一度見る画面の上と、次の「認める」に、最後に書いた理由とその返事が 1 組で出る（`lastAskOf`）。済んだやりとりなので、版が進んでも消さず、前の版への返事ならその版を書く。
  「認める」に戻ったあとで版が変わると、前の版への返事は理由ごと消え、「前の代わりの案は消しました」と出る。**最後の理由にまだ返事が無いときは消さず**、理由と「まだ返事がありません」を 1 組で出す（`screenApproveOf`。画面を開いたまま版が変わったときは、テンプレートの `newVersion`）。

| 「認める」のあいだに起きたこと | ［GitHub を開く］ | すること |
|---|---|---|
| CI が落ちた | 押せない。理由を出す | 行を残したまま AI が直す（[下の節](#ci-の失敗とぶつかりを行を残したまま-ai-が直す)）。板で分かるので、押さなくても始める。Approve ずみなら始めず、頼み方を出す |
| develop とコンフリクトした | 押せない。理由を出す | 同じ |
| CI を待っている・GitHub が計算している | 押せない。理由を出す | 待つ。画面を開いていれば 2 分ごとに確かめ直す |
| 版が変わった | 開かずに知らせる（画面を撮った版 → いまの版。AI がもう確かめた版で、行だけが古いときは、行の版 → いまの版で、もう一度押すと開く。画面を開いているあいだの自動の確かめは、行を新しくして、止めずに続ける。［まだ出さない］は、もう一度押すと AI に届く）。一時停止中に板が先に新しい版を読んでいたら、どの点に関わるので答え直しになるかを書く | AI がその版を 1 回確かめ（撮り直し）、済むまで AI の番。見る点に関われば確認に、関わらなければ「認める」に戻る |
| GitHub を読めない | 断る | 行も書いた理由も残る |
| AI が直せなかった | 押せない。直せなかったと書く | ［まだ出さない］で伝えるか、作業机の ⋯ から頼むと、もう一度直す |

［まだ出さない］は、CI の失敗・コンフリクト・確かめの途中でも送れる。

画面を 1 度も見ないままマージしたものは、本番待ちの行に「見ないまま出す」と付く（`keepWords` が、答えの無い「人間が先に見る」PR を見つける）。

### CI の失敗とぶつかりを、行を残したまま AI が直す

相手は、人間の番の小さなタスクの行（PR を見る・画面を見る・認める・動作の確認。PR が develop 宛てのもの）。EPIC・EPIC の子・止まった行には理由を足さず、いままでどおり。
行とボタンは替えず、もとの文の下に理由を 1 行だけ出す（文は `careWords`、始めてよいかは `src/pr-care.js`）。

| PR の様子 | 理由の 1 行 | AI |
|---|---|---|
| CI が通り、ぶつかっていない | 出さない | — |
| CI が流れている | CI が流れています | 待つ |
| CI を読めない・check が 1 つも無い | CI の様子は分かりません | 始めない |
| CI が落ちた | CI が落ちています。AI が直します → AI が直しています → （だめなら）AI では直せませんでした | 続けて 2 回まで。直せなかった回も数える。1 度通るか新しい PR になると数え直す。流れている check がそろってから始める |
| develop とぶつかった | develop とぶつかっています。（後ろは同じ） | PR の同じ版で 1 回。develop だけが進んでも直し直さない |
| 両方 | ぶつかりのほう | ぶつかりを先に直す。直せなければ CI に進まない。回数は別 |
| 停止中 | 後ろが「再開すると AI が直します」 | 始めない。動いていた直しは終わりまで進める |

- **Approve ずみの版では、自動で始めない**（push すると Approve が外れるため）。「Approve ずみですが、CI が落ちています」のように 1 つの文で両方を出す。
  直している途中で Approve されたら、止めずに「AI が直しています。直すと Approve が外れます」と出す。
- **⋯ から頼める**: 「🔀 コンフリクトを解消」か「🔧 CI の失敗を直してもらう」（直すものがあるときだけ出る。`POST /resolve-conflict`）。
  直せなかったあとも Approve ずみでも、頼んだ 1 回ずつ始める。停止中は「一時停止中です」、直すものが無ければ「直すものがありません」と断る。
- **始めないとき**: 質問の答え待ち・🙋 だけが残った行・空きが無いとき。直しは重いので、自動の分はコンフリクトの解消と同じ上限と空きメモリ
  （`conflictCapacity`）を通し、無ければ次の板の読み直しで始める。⋯ から頼んだものは待たせない。
- **数えないもの**: 始められなかった回・daemon の入れ直しで切れた直し・認証の停止で切れた直し。次の読み直しでやり直す（Approve ずみなら、もう一度頼んでもらう）。
- 直しが終わる前に読み始めた板の「落ちた」は古いので、次に読むまで「CI が流れています」と出し、2 回目を始めない。
- 解消しているあいだに人間が答えたら、解消できなくても 🙋 を付け直さない。

### 版が変わったとき・終わったとき

| 起きたこと | すること |
|---|---|
| 人間の番のあいだに PR の版が進んだ（`watchScreens`） | `ai` は、いつも撮り直す。`human` は手元の git で比べる。点に関わる（決められないときも）なら 🙋 を外して画面を撮り直し、済むまで AI の番。関わらなければ、答える前は何もしない。全部［よい］のあとは、AI がその版を 1 回確かめてから「認める」に戻す |
| 直している途中にマージされた（`keepWords`） | まだ直っていない言葉（返事の付いていない［まだ出さない］の理由と、マージより後に返事が付いた理由も）を、1 つの新しい Issue にして autopilot に乗せてから閉じる。Issue を作れないときは閉じるのを待ってやり直し、3 回だめなら PR に「残っている」と書いて閉じる |
| マージせずに閉じた | Issue は作らない |
| 終わったあとの、古い画面からの［気になる］ | 断る。言葉は残り、［新しい Issue にする］で Issue にできる（`POST /screen-check/new-issue`） |
| 答えは届いたが、途中で止まった（🙋 を外せなかったなど） | ［続きを送る］が出る。答えは 2 つにならない |
| 気づきに AI の返事が無いまま、開く点も無く戻ってきた | 「全部よい」にせず、［続きを送る］を出す（気づきが埋もれないように） |

## 残し方

daemon（`src/screen-sort-io.js` の `recordSort`）が、PR の 1 つのコメント `<!-- autopilot-screen-sort kind=… head=… -->` に書く（2 行目に理由・見る点・いつ本番に出るか・直したことの一言・見る画面があるか `site`・前の画面がそろっているか `before`・人間が替えたか `chosen` と、もとの分け `from` の JSON）。
これが正で、daemon は PR ごとに覚える（`state.screenSorts`）。再起動のあとは、人間待ちの PR ごとに 1 回だけコメントを読み直す（`attachSorts`。目印が無いことも覚える）。

## 読み書きする所

DoD の段（`verify`）を「画面を見る」に使い、状態は増やさない。読み書きする所の表（`.claude/rules/state-change-impact.md`）。

| 状態 | 書く所 | 読む所 |
|---|---|---|
| Status（`Review`・`DoD`） | daemon の `applyIntents`（worker の結果の `nextStatus`）・merge-progression（Close）・`markBlocked`（Blocked）。人間が Project で動かす | `phaseForItem`（解除された Review / DoD → address-review）・`HUMAN_GATE_STATUSES`・`MERGE_CHECK_STATUSES`・`PR_SYNC_STATUSES`・`READY_STATUSES`・`humanWaitReason`・`applyDodHandoffs`（DoD の PR に headful の引き継ぎを書く）・PR の sticky の文・作業机（`humanAction`・`deskWords`・`boardNeeds` の鍵 `dod#<PR>`）・表（`monitor-inbox.js`）・ホストの番（`host-turn.js`・`monitor-host.js`）・topic の PR（`epic-pr.js`） |
| AI Status（`Running DoD`） | daemon が、画面を撮る段へ移すとき（`planShot`）と着手のときに書き、終わりに消す | `phaseForItem`（DoD + Running DoD + 🙋 なし → `verify`。空なら差し戻しの address-review）・`needsDodHandoff`（撮る前は引き継ぎを書かない）・stalled の復帰（`selectStalledInFlightItems` → `verify`）・stuck の検知・`handOffAiStatusFromIntents` |
| 🙋（Issue と PR） | 付けるのは daemon（`syncFacesAfterIntents`・`markBlocked`）。外すのは人間（モニターのボタンは daemon が代わりに外す） | `isGateReleased`・`isStuckCandidate`・作業机（`forYouModel`）・`attachHitlAnswered`・`attachSorts`（付いているあいだだけ読む） |
| 前の画面・あとの画面（`release-shots/<Issue>/`） | verify の worker（`bin/release-shots`）。閉じた Issue のものは `sweepShots` が消す | `screenView`（確認の画面）。EPIC の確認の `listShots` は `before/` を読まない |
| 答え（PR のコメント `autopilot-release-review round=N`。後ろに、見た点 `autopilot-release-check round=N`） | daemon の `screenReviewOnce`（人間が送ったとき。1 回に 1 つ） | `planRound`（画面・行・番）・`recordSort`（`settlePoints`）・`address-review`（`screenTasks`）・`release-reply`・`keepWords`。EPIC の確認は Issue の会話だけを読むので、ここは読まない |
| 返事（PR のコメント `autopilot-release-reply round=N`） | `address-review` の worker（`bin/release-reply`） | 確認の画面のやりとり・`planRound`（［続きを送る］を出すか）・`screenTasks`・`keepWords` |
| ［まだ出さない］の理由と返事（PR のコメント `autopilot-release-notyet`・`autopilot-release-plan`） | 理由は daemon の `screenNotYet`、返事は `address-review` の worker（`bin/release-plan … --pr`） | 「認める」の画面（`screenApproveOf`）・もう一度見る画面（`lastAskOf`）・`screenTasks`・`keepWords`（`openNotYet`）。EPIC の `approveTalk` は Issue の会話だけを読む |
| AI の直しの回数と版（`state.screenFixes`・`screen-fixes.json`。PR の番号ごと） | daemon の `attachCare`（読んだ様子で数え直す）・`startFix`（板の読み直し・「認める」の確かめ・⋯ から頼んだとき） | `careView`（板の `care` → 作業机の行・⋯ の項目・EPIC の流れの言葉）・押せない理由の文・`fixKindNow`（2 度始めない）。30 日動きの無い記録は消える |
| 見ないままマージした印（`state.screenUnseen` → `finished.json` の `unseen`） | daemon の `keepWords` → `trackFinished` | 作業机の「小さなタスクのいま」・確認の画面の帯 |
| 残った言葉を Issue にした印（PR のコメント `autopilot-screen-left issue=N`） | daemon の `keepWords` | `keepWords`（あれば、もう作らない） |
| 書きかけ（`release-drafts.json`。小さな PR のものには `pr` が付く） | daemon（`POST /release-check/draft`） | 画面・`screenReviewOnce`・`newIssueOnce`。EPIC と同じ 1 つの置き場で、Issue の番号で分かれる |
| 会話の覚え（`state.screenTalks`）・撮り直しを始めた版（`state.screenShoots`） | daemon（ほかの用で読んだ会話を使い回す） | `refreshTalk`（板の `screenSort.check`）・`watchScreens`（同じ版を 2 度撮り直さない） |
| 待ち始めた時刻（`state.shotWaits`・板の `shotStale`） | daemon の `attachSorts`（覚えだけ。再起動で数え直す） | 作業机（`humanAction`）・`boardNeeds` の鍵 `shoot#<PR>` |
| 分けた結果（`autopilot-screen-sort`・`state.screenSorts`・板の `screenSort`） | daemon の `recordSort`（review / address-review のあと）・`recordShot`（verify のあと。撮った版 `shot`・前がそろっているか `before`・`ai` → `human`）・`switchOnce`（人間が替えたとき。`chosen`・`from`） | 次の `recordSort`（前の分け・撮った版・`chosen`）・`planShot`・`applyDodHandoffs`（撮った PR には引き継ぎを書かない）・`attachSorts` → `GET /board` → `deskSort`（作業机の行）。`phaseForItem` は読まない |

- **いつ消えるか**: コメントは PR に残る（消さない）。書きかけは、届いたとき・Issue にしたとき・閉じて 30 日で消える。板の `screenSort` は読み直すたびに作り直し、🙋 が外れる・PR が閉じると出ない。daemon の覚えは再起動で消え、コメントから戻る。
- **別の経路**: 表と EPIC の流れは分けを見せない（作業机の行だけ）。EPIC のリリース確認は、この結果を読まない。
- **受け入れる振る舞い**: GitHub に書けなかったときは前の分けのまま（ログに残す）。無ければ、分けの行が出ない。
- **分けの目印が `site` を持たない前からの PR** は、`none` なら見る画面が無いとみなす（替えられない）。次に分け直すと付く。
- **前からある、Review のままの `ai` の PR** は撮り直さない。行はいままでどおり「PR を見る」で、画面の確認に替えれば撮る。
- **撮り直しても、いまの版の絵が撮れないとき**は、`human` では同じ版では 1 回でやめる（daemon を再起動すると数え直す）。
- **AI が直しているあいだ**は AI Status だけが変わり、Status と 🙋 は変わらない。直して push すると版が変わるので、そのあとは「版が変わった」と同じに進む。
- **daemon を再起動すると**、確かめた版の覚えが消え、同じ版をもう 1 回だけ確かめることがある（直した回数と版は残る）。見ないままの印は、マージに気づいてから次の読み直しまでに再起動すると付かない。
- **板の読み直しで、GitHub の問い合わせの回数は増えない**: CI の様子は、板の 1 回の問い合わせに、人間の番の小さなタスクの分だけ足して読む（50 件の板で、CI を読む 5 件ごとに 1 点ほど増える）。会話は分けを読むときの 1 回を使い回し、版の比べは手元の git で行う。画面を開いたときと、「認める」を確かめるときだけ、3 回ずつ読む。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
