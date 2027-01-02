# autopilot — 小さな PR の画面の確認の分け

> autopilot の全体は [`README.md`](README.md)。EPIC の最後の確認は [`release-check.md`](release-check.md)。

EPIC を作らない小さな PR（develop 宛て）を、AI のレビューのあとに、画面をだれが確かめるかで 3 つに分ける。

| 分け | どんな PR | 作業机の言葉 |
|---|---|---|
| `human` | 新しい文・部品・操作が増える。見た目や場所が変わる | 人間が先に見る |
| `ai` | 崩れや誤りを、あるべき形に戻すだけ。生徒の画面でも同じ | AI が確かめる |
| `none` | サーバー・文書・autopilot・開発の道具だけ。または見えない所だけ | 画面の確認なし |

`ai` と `none` は、いまは理由を見せるところまで（行は「PR を見る」のまま）。

## 人間が先に見る PR の進み方

1. レビュー（か直し）が済むと、daemon が 🙋 を付けずに Status=DoD・AI Status=Running DoD にする（`planShot`）。Must が残るもの・相談で止まったものは、いままでどおり Review で人間へ。
2. AI（`verify`）が、develop のプレビュー（前）と PR のプレビュー（あと）を、同じ手順で撮る。
3. 撮り終えると、daemon が撮った版を分けのコメントに書き（`recordShot`。撮っているあいだに PR が進んでいたら、撮った絵の版を書く。次に AI の段が動いたときに撮り直す）、DoD のまま 🙋 を付けて人間に渡す。撮れなかった点も、訳を付けて渡す。
4. 人間が 🙋 を外すと、いままでどおり差し戻し（address-review）になる。直って中身が変わったら 1 から、変わっていなければ撮り直さずに人間へ。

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
| 人間が先に見る | 前（いまの本番）と後（プレビュー）の画面を並べて見せ、見る点を 1〜3 個書く。**人間が「よい」と答えてから**マージを頼む |
| AI が確かめる | AI が確かめた前と後の画面を添えて、マージを頼む |
| 画面の確認なし | そのままマージを頼む。サーバーだけで画面に出る文や数が変わるなら、どこかを 1 行で書く |

- どの頼みにも、分けた先・理由の 1 行・いつ本番に出るか（`.claude/rules/merge-and-release.md` の分類）を書く。
- 前の画面が無い新しい画面は「前は無い」、撮れなかったものは「撮れなかった」と訳を書く。

## 確認の画面

［画面を見る］で、EPIC の確認と同じ画面（[`screens/release-page.md`](screens/release-page.md)）が開く。違うのは、「合意した絵」の所に**前の画面**が並ぶこと。見る点ごとに、前の画面といまの画面を、撮った版を付けて並べる。
手元の絵と板だけで作るので、GitHub を読めないあいだも開く。答えを送る所は、まだ無い。

- **前の画面は、develop のプレビュー（`https://preview.smalruby.app/develop/`）で撮る**。本番のサイトはコンテナから開けず、あとの画面（PR のプレビュー）と同じ stg の API で比べられるため。まだ本番に出ていない develop の変更が写ることがあるので、画面にも「develop のプレビュー」と書く。
- 前の画面は、本番や develop が進んでも撮り直さない（`bin/release-shots` が、同じ点の別の版を断る）。
- 絵が無い所には訳を書く。「もともとありません」（新しい画面）・「撮れませんでした」・「まだ撮れていません」を分け、プレビューを開く入口を置く。
- 絵は、点の番号でなく題で探す。分け直すと番号が振り直されるため。
- ［画面を見る］を押すと GitHub の版を確かめる（`POST /screen-check/open`）。行の版と違えば、開かずに知らせて行を新しくし、もう一度押すと開く。読めなければ、そのまま開く。
- ⋯ から PR を開くのは止めない。まだ見ていなければ「まだ画面を見ていません」と添える（見た版はブラウザの `localStorage` の `autopilot:screenSeen`）。
- 画面を撮る前のまま 2 時間（`turnStaleMinutes`）動かなければ、人間の番に［Issue を見る］で出す。

置き場は `release-shots/<Issue>/`。あとの画面は `round-1/<版>/`、前の画面は `before/<版>/`。撮り方は `tools/autopilot/prompts/parts/small-pr-screens.md`。

## 残し方

daemon（`src/screen-sort-io.js` の `recordSort`）が、PR の 1 つのコメント `<!-- autopilot-screen-sort kind=… head=… -->` に書く（2 行目に理由・見る点・いつ本番に出るかの JSON）。
これが正で、daemon は PR ごとに覚える（`state.screenSorts`）。再起動のあとは、人間待ちの PR ごとに 1 回だけコメントを読み直す（`attachSorts`。目印が無いことも覚える）。

## 読み書きする所

DoD の段（`verify`）を「画面を見る」に使い、状態は増やさない。読み書きする所の表（`.claude/rules/state-change-impact.md`）。

| 状態 | 書く所 | 読む所 |
|---|---|---|
| Status（`Review`・`DoD`） | daemon の `applyIntents`（worker の結果の `nextStatus`）・merge-progression（Close）・`markBlocked`（Blocked）。人間が Project で動かす | `phaseForItem`（解除された Review / DoD → address-review）・`HUMAN_GATE_STATUSES`・`MERGE_CHECK_STATUSES`・`PR_SYNC_STATUSES`・`READY_STATUSES`・`humanWaitReason`・`applyDodHandoffs`（DoD の PR に headful の引き継ぎを書く）・PR の sticky の文・作業机（`humanAction`・`deskWords`・`boardNeeds` の鍵 `dod#<PR>`）・表（`monitor-inbox.js`）・ホストの番（`host-turn.js`・`monitor-host.js`）・topic の PR（`epic-pr.js`） |
| AI Status（`Running DoD`） | daemon が、画面を撮る段へ移すとき（`planShot`）と着手のときに書き、終わりに消す | `phaseForItem`（DoD + Running DoD + 🙋 なし → `verify`。空なら差し戻しの address-review）・`needsDodHandoff`（撮る前は引き継ぎを書かない）・stalled の復帰（`selectStalledInFlightItems` → `verify`）・stuck の検知・`handOffAiStatusFromIntents` |
| 🙋（Issue と PR） | 付けるのは daemon（`syncFacesAfterIntents`・`markBlocked`）。外すのは人間（モニターのボタンは daemon が代わりに外す） | `isGateReleased`・`isStuckCandidate`・作業机（`forYouModel`）・`attachHitlAnswered`・`attachSorts`（付いているあいだだけ読む） |
| 前の画面・あとの画面（`release-shots/<Issue>/`） | verify の worker（`bin/release-shots`）。閉じた Issue のものは `sweepShots` が消す | `screenView`（確認の画面）。EPIC の確認の `listShots` は `before/` を読まない |
| 待ち始めた時刻（`state.shotWaits`・板の `shotStale`） | daemon の `attachSorts`（覚えだけ。再起動で数え直す） | 作業机（`humanAction`）・`boardNeeds` の鍵 `shoot#<PR>` |
| 分けた結果（`autopilot-screen-sort`・`state.screenSorts`・板の `screenSort`） | daemon の `recordSort`（review / address-review のあと）と `recordShot`（verify のあと。撮った版 `shot`） | 次の `recordSort`（前の分け・撮った版）・`planShot`・`applyDodHandoffs`（撮った PR には引き継ぎを書かない）・`attachSorts` → `GET /board` → `deskSort`（作業机の行）。`phaseForItem` は読まない |

- **いつ消えるか**: コメントは PR に残る（消さない）。板の `screenSort` は読み直すたびに作り直し、🙋 が外れる・PR が閉じると出ない。daemon の覚えは再起動で消え、コメントから戻る。
- **別の経路**: 表と EPIC の流れは分けを見せない（作業机の行だけ）。EPIC のリリース確認は、この結果を読まない。
- **受け入れる振る舞い**: GitHub に書けなかったときは前の分けのまま（ログに残す）。無ければ、分けの行が出ない。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
