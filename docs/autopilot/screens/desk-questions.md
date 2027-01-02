# 質問に答える（`desk-questions`）

worker やセッションの AI が選択肢を出し、人間が作業机の行で選ぶ。質問がどこから来て、答えがどこへ行くかもここに書く。

- **部品**: `src/monitor.js`・`src/monitor-inbox.js`・`src/monitor-answers.js`・`src/ask.js`・
  `src/answer-draft.js`（書きかけと送り方の判断。iPhone と同じ）・`src/monitor-answer-view.js`（`tools/autopilot/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md)

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 質問の行 | 質問があるとき。[作業机](desk.md)の 1 列に、札「答える」で並ぶ。閉じた行に、質問の数と AI の推奨を出す | `inbox-question` |
| 答える / 閉じる | 行の中に質問の欄を開く・閉じる | `inbox-question-open` → `inbox-question-card` |
| 前の決め | 質問の評価に `earlier` があるとき | `inbox-question-earlier` |
| 選ぶと Icebox に置く案の説明 | 選択肢に `recheck` があるとき。「🔁 選ぶと Icebox に置き、N 日後に AI が確かめ直す」 | `inbox-option-recheck` |
| AI に任せる（推奨 … で進める） | 全部の問いに推奨があるとき。推奨の選択肢を送って 🙋 を外す | `inbox-answer-recommended` |
| 選んだ答えで進める | 選んだ答えを送って 🙋 を外す | `inbox-answer-chosen` |
| メモだけ保存 | 手元に置くだけ。GitHub に書かず、🙋 も外さない | `inbox-answer-save` |
| 質問が新しくなりました | 書いているあいだに質問が替わったとき。前の答えは送らず、言葉だけを残す | `inbox-question-renewed` |

選ぶ・書くと、少し待って自動で置き場に写る（押さなくても、iPhone に同じ書きかけが出る）。送る直前に iPhone で書き直されていたら、
送らずに、新しいほうを見せる。決まりは [iPhone の番の画面](phone.md) の「答えが届くまで」と同じ（10 分の確かめは、自動で送り直す iPhone だけ）。

![質問に答える欄](../screenshots/monitor-question-marks-wide.png)

## 質問が出てから答えが渡るまで

worker が人間に選んでほしいことがあるとき、`signal=hitl` の結果に `questions`（選択肢・一行の説明・AI の推奨）を書く
（形は `autonomous-contract.md` §2.3）。

daemon が覚えるもの（モニターの質問・確認ページの URL・人間の一時停止・操作の失敗など）は、checkout の `tmp/autopilot-state/`（git の外）に
置く。コンテナの中だけにあるホームに置くと、コンテナを作り直したときに消え、質問は GitHub に残っているのにモニターで答えられなくなる。
前の置き場（`~/.config/autopilot/`）の記録は、`tmp/autopilot-state/` がまだ無い起動のときに 1 回だけ写す。`settings.json` は
開発者ごとの設定なので、いまも `~/.config/autopilot/` に置く。

質問があるとき、daemon は:

1. 質問を Issue にマーカー付きで書く（`<!-- autopilot-monitor-questions issue=N round=R -->`。同じ質問なら書き直さない。
   新しい質問なら round を 1 つ進める。同じ文でも、もう片づいた質問の聞き直しなら進める）。worker の文字列は `sanitizeForSurface` を通す。
2. 質問をローカルの置き場（`tmp/autopilot-state/monitor-answers.json`。`AUTOPILOT_STATE_DIR` で変更可）に置き、
   `GET /board`・`GET /status` の `monitorQuestions` に載せる（`answered / total` と、答えた内容・時刻）。
3. 人間がモニターで答える（`POST /answer`）:
   - どちらも、見ていた質問の回（`round`）が替わっていれば、受けずに 409 を返す。
   - **メモだけ保存**（`proceed:false`）: 置き場に置くだけ。GitHub に書かない・🙋 も外さない。
   - **答えて先へ進める**（`proceed:true`）: 質問ごとに答えを Issue に書き（`<!-- autopilot-monitor-answer issue=N round=R q=<id> -->`。
     同じ答えは書き直さない）、Issue / PR の 🙋 を外し、すぐ 1 tick 回す。ゲートは `state-machine.md` の
     「モニターの『答えて先へ進める』も 🙋 を外す合図」のとおり開く。
4. 次にその Issue の worker を起こすとき、答え（質問 ID・選んだ選択肢・メモ）を worktree の
   `tmp/autopilot-answers-<issue>.md` に書き、`AUTOPILOT_ANSWERS_FILE` と起動の指示で渡す。worker を起こすと
   置き場からは消える（答えていない質問も、worker を起こし直した時点で古くなるので消す）。
5. worker が二度と起きない Issue（閉じた・PR がマージされた）の項目は、ボードを読み直すとき（起動時の最初の読み直しを含む）に
   Project の Status が終端（Close / Done）なら置き場と `monitorQuestions` から消す（`selectClosedAnswerIssues`）。
   Project に無い Issue（アーカイブされた・`bin/autopilot-ask` で聞いたが Project に入れていない）は、tick の閉じたかの確かめ
   （`checkClosedStates`）のまとめ読みに番号を足して確かめ、GitHub で閉じていれば消す（開いていれば残す）。

**画面での見せ方**: 選択肢の `key` は答えのデータ（`POST /answer` の `key`）のための id で、**画面には出さない**。
選択肢の頭には並び順の印（A・B・C…。26 個を超えたら番号）を出す。畳んだ行の「AI の推奨」と「AI に任せる（推奨 … で進める）」は、
1 問なら「印＋選択肢の頭（長ければ `…`）」、2 問以上なら「Q1: B・Q2: A」と言う（推奨の無い問いは飛ばす）。
worker の 1 文字の key（`a` / `b`）も、セッションの長い key（`quarter1` など）も同じに見える
（`monitor-inbox.js` の `optionMark` / `recommendedSummary`）。

判断と本文の組み立ては `phases.js`（`planMonitorQuestionsComment` / `planMonitorAnswer` / `planMonitorAnswerComments` /
`renderMonitorAnswersForPrompt` ほか）、置き場と受け口と GitHub のつなぎは `monitor-answers.js`、書き込みは `project.js`
（`applyCommentPlans`）。モニターでは「作業机」に、札「答える」の行で出る（[作業机](desk.md)）。

**worker 以外が質問を出す — `bin/autopilot-ask`**: セッションの AI や人間が「人間の判断が要る Issue」を作るときは、
本文に案を書くだけにしない（モニターは決まった形の質問のコメントしか読まないので、「答える」に出ず、「返事」の行に
なってしまう。押すと答えないまま 🙋 が外れて実装が始まる）。代わりに質問を JSON に書いて道具で出す:

```bash
bin/autopilot-ask <issue> tmp/questions-<issue>.json   # --repo owner/name / --port 8787（env AUTOPILOT_PORT）/ --replace
```

- 中身の形は worker の結果の `questions` と同じ（`autonomous-contract.md` §2.3 の「worker 以外が質問を出す」）。検証も同じ
  （`contract.js` の `questionListErrors` → `phases.js` の `normalizeAskInput`）。加えて、質問ごとに相談の評価 `evaluation` が要る
  （[`../consultation.md` の「相談の評価」](../consultation.md#相談の評価)）。無ければ、何も書かずに理由を出して止まる（終了コード 1）。
- 質問のコメントは worker と同じ道（`monitor-answers.js` の `writeQuestionsComment`）で **Bot 名義**で書く。同じ中身は書かず、
  新しい質問は round を続ける。Bot のトークンが取れなければ何も書かずに止まる（個人のトークンで書かない）。
- 書いたあと、daemon の `POST /questions`（合言葉 `X-Autopilot-Token` が要る。`ask.js` が合言葉のファイルを読む）で置き場に載せる。
  同じ round の同じ質問は置き直さない（モニターで書いた「メモだけ保存」を消さない）。worker が動いている Issue は受けない（409）。
  答えたがまだ worker に渡していない質問も置き換えない（409 `answers not yet delivered`）。worker が答えを受け取ったあとに流し直す。
  答えのあとに worker が来ない Issue（セッションが進めている In Progress・AI Status 空、人間の作業の Backlog、答えのあとに閉じた Issue）では
  409 がずっと続くので、そう分かっているときだけ **`--replace`** を付けて流す（`POST /questions` の body に `replace: true`）。
  答え済みの項目を新しい質問で置き換える（前の答えは Issue の答えのコメントに残る）。worker が動いている Issue は `--replace` でも受けない（409）。
  daemon に届かないときはコメントだけ書いて終了コード 2 で終わる。daemon を起こしてからもう一度流せば、コメントは書き直さずに載る。
- **答えの無い質問がある Issue には着手しない**（#4410）: Issue に手をつける段（triage・implement・decompose）を New Item / Sprint Backlog から
  始める前に、daemon が
  いちばん新しい round の質問に答えがあるかを確かめる（`daemon.js` の `checkPendingQuestions`・判断は `phases.js` の
  `pendingMonitorQuestions` / `questionsHoldPlan`）。答え（モニターの答えのコメント・質問より後の人間のコメント・質問より後に 🙋 を外した記録）が
  無ければ、worker を起こさず Status は変えずに 🙋 を付け、説明のコメント（`<!-- autopilot-questions-hold issue=N round=R -->`）を round ごとに
  1 度だけ書く。質問を出したのに 🙋 が付かなかった Issue（道具で質問だけ出した・Project に入れた順が逆になった）でも、答えを待たずに進まない。
  答えずに AI のおすすめで進めてよいときは、🙋 を外すだけで着手する。🙋 を外して開いた段（Blocked など）は、外したことが人間の合図なので確かめない。
- 載った質問は、Status（Sprint Backlog・Backlog・Blocked など）・⏳ 待ちによらず「答える」になる（`humanAction`）。
  「返事」にはしない。EPIC の子でも隠さない: 子は札「答える」の行で出て、EPIC の行は段階によらずそれを指す
  （Release Check の行は「確かめる」のまま、一文に「子 #N に答え待ちの質問があります」を足す。任せる前の
  「この EPIC を AI に任せる」には質問のある子を入れず、同じ一文で子を指す）。
- 答えると、いまと同じく答えを記録して 🙋 を外す。Sprint Backlog の Issue は implement に進み、答えのファイル
  （`tmp/autopilot-answers-<issue>.md`）を受け取る。

## モニターを開けないとき（GitHub で答える）

（`github-answers.js`・`github-answers-io.js`）

質問の Issue に**コメントで答えを書いてから 🙋 を外す**と、モニターで答えたのと同じに扱う。コメントだけでは動かさない。

- 答えとして読むのは、いちばん新しい質問のコメントよりあとに、人間（書きこみの権限がある人）が書いたものだけ。前の質問への答えは当てない。
- 止まった Issue でも、質問した段（implement など）から続ける。答えずに 🙋 だけを外すと、triage か address-review から始まる。
- daemon は板を読み直したとき・着手を選ぶ前・worker を起こす直前に確かめ、worker に `AUTOPILOT_ANSWERS_FILE` で渡す。Mac が寝ていたあいだの答えは、起きてから受け取る。
- **先に届いた答えを使う**。
  - GitHub が先なら、モニターで答えを送っても断り、先の答えで進めていると伝える。
  - モニターが先なら、あとから GitHub に書いたコメントに「先の答えで進めています。」と 1 つの質問に 1 回だけ返す（24 時間まで）。
    別の用で 🙋 が付いているあいだは、その用への返事かもしれないので返さない。済んだ Issue にも返さない。
- 先に届いた答えの覚えは `tmp/autopilot-state/settled-answers.json`。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
