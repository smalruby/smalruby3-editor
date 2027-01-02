# autopilot — 外の人の文に当たったら、止めてホストに渡す

> **🆕 Smalruby 独自** — 開発運用のために作られた仕組み。upstream（Scratch Foundation）には存在しない。

autopilot は、安全なものだけを処理する。**信じるのは、書きこみの権限がある人間・autopilot の Bot・機械（GitHub Actions・CodeQL）の文だけ。**
それ以外の人（dependabot を含む。本文に外の人が書いた変更の説明が入る）が書いた Issue・PR・コメントに当たったら、
worker に見せずに止め、人間に知らせ、**ホストの AI と人間が引き継いで完了まで進める**。autopilot には戻さない。

## どこで確かめるか

| いつ | すること | 場所 |
|---|---|---|
| 始める前 | Issue と対象の PR の会話（本文・編集・コメント・レビュー・枝の持ち主・この Issue を閉じるという PR）の書き手を確かめる | `daemon.js` の `checkOutsideText` |
| 対象の PR を選ぶとき | 枝がこのリポジトリにあり、作者を信じてよい PR だけを選ぶ | `project.js` の `findPrForIssue`（`isOwnPr`） |
| 作業の途中 | worker の `gh` が関所を通る（下の節） | `bin/gate/gh`・`outside-text-io.js` の `runGate` |
| 終わったとき | 作業中に外の人の書きこみが増えていないかを、結果を反映する前にもう一度確かめる | `checkOutsideText` |

判断は `outside-text.js`（純粋関数）にまとめてある。確かめられなかったとき（GitHub に問い合わせられないなど）は、見せずに見送る。

## 関所（worker の `gh`）

worker の `PATH` の頭に `bin/gate/` を置く。`bin/bot-gh` も中で `gh` を呼ぶので、どちらも同じ関所を通る。古いブランチの worktree でも、
daemon が動いている checkout の関所が使われる。シェルが `PATH` を作り直しても、新しい `bin/bot-gh` は関所を直接呼ぶ。

- **先に取り、書いた人を確かめてから見せる。** 確かめたあとに読み直さないので、作業中に書きかえられた文も見せない。
- 外の人の文があれば、中身を出さずに終了コード 3 で終わり、だれが・どこにだけを `AUTOPILOT_OUTSIDE_FILE` に残す。`runner.js` が気づいて worker を止める。
- `gh issue list`・`gh pr list` では、外の人のものの題名を隠し、番号だけを出す（一覧に出ただけでは止めない）。
  GraphQL で取った一覧に外の人のものが混ざったときは、中身を出さずに終了コード 5 で断り、`gh pr list`・`gh issue list` で取り直させる（作業は止めない）。
  1 件を名指しで読んだとき・一覧の中で外の人のコメントを取ったときは、止める。
- 書いた人を確かめられない形は、終了コード 5 で断り、代わりの書き方を出す。例: `gh search issues`・一覧の `--json comments`・`--json parent,subIssues`・
  PR の題名が出る `gh run list`（`--json` で題名の無い欄だけにする）・`author` も `number` も無い GraphQL・`title` に別名を付けた GraphQL。
- gh が失敗したときの文は、そのまま出さない（`--jq` の式に当たった値が入ることがある）。
- 確かめられなかったときは終了コード 4。文を出さず、記録もしない（人間を外の人と取りちがえない）。
- 書きこみと、ほかのリポジトリの読み取りは、そのまま通す。
- 話したことを見分ける worker（`talk-sort`）は `gh` を持たず、道具（`talk-tools.js`）が同じ `runGate` を呼ぶ。外の人の文に当たっても止めず、
  中身を見せずに番号だけを返す（[`talk.md`](talk.md#worker-にできること)）。

**手順書の選別（`bin/author-permissions --filter`）は残す。** 関所は、選別を書き忘れた手順や、worker が自分でたどった先でも効く。

## 止めたあと

1. daemon が、ラベル `🖥 ホストで続ける`（`HOST_ONLY_LABEL`）→ Blocked + 🙋 と説明のコメント（目印 `<!-- autopilot-outside-text at=… -->`）の順に書く。
   コメントには、だれが・どこに書いたかだけを書き、文は写さない。
2. モニターの作業机に、札「🖥 ホストですること」の行が出る。押すと[手順の案内](screens/host-guide.md)が開く。人間が GitHub で原文を読み、続けるなら、
   **してほしいことを自分の言葉で、その Issue にコメントする**。続けないなら Issue を閉じる。
   ホストの Claude には「#N を引き継いでください」の 1 行だけを貼る。コメントは人間の名義で送る（モニターは代わりに送らない。Bot の名義のコメントは、人間の頼みとして読まれない）。
3. ホストの AI が引き継ぐ。手順の正は `.claude/rules/host-handoff.md` の「autopilot が止めた作業を引き継ぐ」。

人間のコメントとして見るのは、止まったあとに、書きこみの権限がある人が書いたものだけ（`host-turn.js` の `humanRequests`）。
ホストの AI は、それを `tools/autopilot/bin/host-request <N>` で読む。`safe-gh` は、同じ Issue に外の人のコメントが 1 つでもあると全部を止めるため。
外の人の書きこみは、時刻だけを使って捨てる。モニターにも出さない。

外の人が作った Issue は、題名も外の人の文なので、モニター・通知・worker への文のどこにも出さず「外の人が作った Issue」と出す。
権限を確かめられない・アカウントが消えているときは「作った人を確かめられない Issue」。置きかえるのは `project.js` の `listItems` の出口 1 か所（`hideOutsideTitles`）。
`AUTOPILOT_ITEMS_READS=graphql`（予備の読み方）では作った人が分からないので、置きかえられない。

ラベルが付いているあいだは、🙋 を外しても autopilot は拾わない（`phaseForItem`）。autopilot に戻したいときだけ、人間がラベルを外す。
外の人の書きこみが残っていれば、始める前の確かめでまた止まる。

## 塞いでいないもの

- `curl` など、`gh` を使わずに GitHub を読む道。読む前の worker は操られていないので、うっかり読むのを防げば足りると考える。
- ほかのリポジトリ・ウェブ・npm の文。
- だれでも、コメント 1 つで作業を止められる。止まった分はホストで続ける。

## License

このドキュメントは MIT ライセンス（`tools/autopilot/LICENSE`）。
