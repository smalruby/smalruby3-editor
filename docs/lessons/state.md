# レッスン — 記録と状態

> 全体は [`README.md`](README.md)。

端末の記録・Redux の状態・設定。

## 記録の形（端末）

`packages/scratch-gui/src/lib/lessons/lesson-progress.js`。localStorage の **`smalruby:lessonProgress`** に、
クラスに関係ない形で残す。

```json
{
  "version": 1,
  "challenges": {
    "blocks-l1-click-say": {
      "completedAt": "2026-11-10T01:02:03.000Z",
      "courseId": "kyou-kara-programmer",
      "lessonId": "blocks-l1"
    }
  }
}
```

- 同じチャレンジをもう一度できても、**最初にできた日時を残す**（クラスの課題に引き継ぐとき、
  課題の前からできていたものを分けるため）。
- localStorage が使えない・例外になる・中身が壊れているときは空の記録として扱い、落ちない。
- 本人の確認で記録を消す（`clearProgress`）と、空の記録に消した日時 **`clearedAt`** を書く。
  画面の記録（Redux）は localStorage の写しで、別のタブが書いた分と合わせる（`mergeProgress`）。そのとき、
  相手の `clearedAt` がこちらより新しければ、写しのそれより前の記録を落とす。共有のパソコンでタブを 2 つ
  開いたままにして、片方で消したあと、もう片方の「できた」で前の人の記録が書き戻らないようにするため。
  消したあとにできた記録は残る。
- `exportProgress` が送るための形（`{challengeId, courseId, lessonId, completedAt}` の並び、できた順）を返す。
- **記録の主はチャレンジ id**。`courseId` / `lessonId` は書いたときの定義の写しなので、`loadProgress` が
  **いまの定義（`courses.js`）から読みかえる**（古い記録の `lessonId` を信じない）。11 のチャレンジが 1 つの
  レッスンだったころの記録（どれも `lessonId: 'blocks-l1'`）も、そのまま 3 つのレッスンの進み具合になる。
  `completedAt` だけの記録も読める。知らないチャレンジ（ほかの版で足されたもの）の記録は、`courseId` /
  `lessonId` がそろっていれば書いてあるとおりに残す。

| 関数 | 説明 |
|------|------|
| `loadProgress(storage?)` / `saveProgress(progress, storage?)` | 読み書き（例外を出さない） |
| `markChallengeCompleted(progress, challengeId, completedAt)` | 「できた」にした新しい記録を返す |
| `mergeProgress(progress, other)` | 2 つの記録を合わせる（同じチャレンジは早い日時を残す） |
| `isChallengeCompleted(progress, challengeId)` | できたか |
| `lessonProgress(lesson, progress)` | `{completedCount, total, checkCount, allCompleted, advancedCompletedCount, advancedTotal, allAdvancedCompleted}`（レッスンの進み具合。`completedCount` は必須のできた数・[`data.md`](data.md) の「必須と発展」） |
| `courseProgress(course, progress)` | `{completedCount, total, allCompleted, advancedCompletedCount, advancedTotal, allAdvancedCompleted, lessons}`。`completedCount` / `total` は必須だけ（レッスンごとに `checkCount` まで）。`lessons` はレッスンごとの lessonProgress の値と `{lesson, number, challenges: [{challenge, completed}]}`（レッスン表が見せるもの） |
| `exportProgress(progress)` | 送るための形 |

## 状態（Redux）

`packages/scratch-gui/src/reducers/lesson-mode.js`（`state.scratchGui.lessonMode`）。

| 項目 | 説明 |
|------|------|
| `courseId` / `lessonId` / `challengeId` | いま開いているチャレンジ。`challengeId` が null ならレッスンモードではない |
| `pendingChallengeId` | 開こうとしているチャレンジ（新しい作品ができるまでの間だけ入る。[`lesson-mode.md`](lesson-mode.md) の「レッスンモード」） |
| `hintVisible` / `hintIndex` | ヒントの吹き出しを出しているか・何番めのヒントか（`steps` の番号・0 から。飛ばすページも数えるので、同じページはいつも同じ番号。チャレンジを開く・閉じるたびに最初にもどる。開いたときは、ヒントがあれば出す） |
| `meshConnected` | メッシュにつながっているか（ヒントの要らないページを飛ばす。`setMeshConnected`。レッスンを閉じても残す・保存しない） |
| `hintMinimized` | ヒントを小さくして札だけを残しているか（`hideHint` で true、`showHint`・`finishHint`・できた・チャレンジを開く・閉じるで false） |
| `taskPartsDone` / `notYetOffered` | 課題の文の言葉ごとの「できた」（`taskParts` の順。無ければ null）と、課題バーに［どこがまだ？］を出しているか。見張り（`lesson-goal-watcher.jsx`）が入れる。チャレンジを開く・閉じる・役を変えると最初にもどり、`notYetOffered` は「できた！」でも false |
| `hintSession` | チャレンジを開いた回数（`openChallenge` のたびに増える。同じチャレンジを開き直しても増える）。吹き出しの `key` にして、開き直したらドラッグした位置・確認・入れられなかったわけを持ち越さない（吹き出しは開いたまま次のチャレンジに移ることがあり、そのときは作り直されないため） |
| `hintSpotlight` | はじめて開いたチャレンジか（`spotlight` のヒントで周りを暗くする）。`openChallenge` で `smalruby:lessonSpotlightSeen` を見て決め、同時に「見た」と記録する。レッスン 0（`warmup`）は画面を知らない子のためのもので、やり直す子ほど迷っているので、開くたびに true |
| `progress` | 記録の写し（起動時に localStorage から読む） |
| `justCompletedId` | 「できた！」を出しているチャレンジ id（null なら出していない） |
| `libraryFocusChallengeId` | レッスン表を開いたときに見せるチャレンジ（「次のチャレンジ」で開いたとき）。レッスン表はこれから見せるレッスンと次のチャレンジを決める（`lessonsLibraryFocus`）。レッスンを閉じても消さず、レッスン表が閉じるときに消す |
| `role` / `roleSource` / `rolePair` | いまのチャレンジの役（`shimaraby` / `shimacat`。役のあるチャレンジだけ）・どう決めたか（`default` / `remembered` / `seat` / `chosen`）・出席番号のペアの印（`'3-7'`）。[`practice-partner.md`](practice-partner.md) の「ペアの役」 |
| `pendingRole` / `pendingRoleSource` | 役を選びなおして始めなおすときの役（開くまでの間だけ入る） |
| `readiness` | じゅんびチェックの記録の写し（起動時に localStorage から読む。[`quizzes.md`](quizzes.md) の「じゅんびチェック」） |
| `fromAssignment` / `fromReview` | いまのチャレンジを、クラスの課題から開いたか / 課題の「おさらい（課題の外）」として開いたか（`startChallenge` の引数を `openChallenge` まで引き継ぐ。`pendingFromAssignment` / `pendingFromReview` はその間だけ）。閉じると false |
| `lastAssignmentChallengeId` | 最後に課題から開いた課題のチャレンジ id（「課題にもどる」の行き先）。レッスンを閉じても消さない |
| `readinessAnswered` / `readinessChoice` | じゅんびチェックで答えて進んだ問いの数（いまの問いの番号）と、いまの問いで選んだもの（`{index, choice}`。1 回めだけ）。チャレンジを開くたびに 0 / null |
| `libraryStartFocus` | レッスン表を、ウェルカムの「レッスンを始める」で開いたか。レッスン表は記録から次にやるチャレンジを決める（`startLessonsFocus`）。レッスン表が閉じるときに消す |

| action / selector | 説明 |
|------|------|
| `startChallenge(challengeId)` | **チャレンジを開く入口**（レッスン表が呼ぶ）。新しい作品 → setup → `openChallenge` の順にコンテナが進める（知らない id は無視）。日本語モードのときは、作品の置きかえが決まってから、ふりがなモードに戻す（日本語モードのパレットの絞り込みとチャレンジの絞り込みが重なってブロックが出なくなるため。置きかえを断ったときは変えない） |
| `startChallenge(challengeId, {role, roleSource})` | 役を選びなおして始めなおす（その役で始める。ヒントのページは保つ） |
| `startChallenge(challengeId, {fromAssignment, fromReview})` | クラスの課題から / 課題の「おさらい」として開く（GA・クラスへ送る current・課題バーの帯が使う） |
| `setLessonRole(role, {roleSource, rolePair})` | いまのチャレンジの役・決め方を変える（始めなおさない変更。役の無いチャレンジでは何もしない）。端末には書かない（選んだ役を覚えるのはコンテナ） |
| `getCurrentRole(state)` | `{role, source}`（役の無いチャレンジでは null） |
| `cancelStartChallenge()` | 開こうとしていたチャレンジを取り消す（「保存しますか」で取りやめたとき） |
| `openChallenge(challengeId)` | レッスンモードに入る（作品の準備は済んでいる前提。知らない id は無視）。「できた！」は消す |
| `closeLesson()` | レッスンモードを抜ける（記録は残す） |
| `showHint()` / `hideHint()` / `nextHint()` / `prevHint()` | ヒントの吹き出しの出し入れと「進める・もどる」（ヒントが無いチャレンジでは出ない。両端で止まる）。`hideHint` は閉じずに小さくする（札が残る・ページを保つ） |
| `finishHint()` | 「おわり」で閉じる（次に開くときは 1 ページ目から） |
| `markChallengeCompleted(challengeId, completedAt?)` | 「できた」にして localStorage にも書く。書く前に localStorage の最新と合わせる（別のタブが書いた分を消さない）。`justCompletedId` をそのチャレンジにする（すでにできていても）。いま開いているチャレンジなら、ヒントの吹き出しを閉じる（ページは保つ） |
| `dismissCompleted()` | 「できた！」を閉じる |
| `answerReadiness(challengeId, index, choice)` / `nextReadiness(challengeId)` | じゅんびチェックのいまの問いで選ぶ（1 回めだけ記録に入れ、localStorage にも書く）/ 次の問いへ進む（答えたあとだけ） |
| `markReadinessOffered(courseId)` | 「先にじゅんびチェックをする？」を聞いたことを覚える（localStorage にも書く） |
| `focusLessonsLibraryStart()` | レッスン表を開いたときに、記録から次にやるチャレンジを目立たせる（ウェルカムの「レッスンを始める」）。2 つをまとめて出すのは `openLessonsLibraryToStart(dispatch)` |
| `focusLessonsLibrary(challengeId)` / `clearLessonsLibraryFocus()` | レッスン表で見せるチャレンジを入れる / 消す（知らない id は無視）。開くのは modals の `openLessonsLibrary`。2 つをまとめて出すのは `openLessonsLibraryAt(dispatch, challengeId)` |
| `reloadProgress()` | localStorage の最新を写しに取り込む（別のタブが書いた分を、レッスン表を開くときなどに反映する。書かない） |
| `isLessonMode(state)` / `getCurrentChallenge(state)` | レッスンモードか / `{course, lesson, challenge}` |
| `getLessonDnclModeAllowed(state)` | 日本語タブを使ってよいか（レッスンモードでなければ true、レッスンモードならいまのレッスンの `allowDnclMode`）。`containers/ruby-tab.jsx` が読んで「日本語」ボタンを押せなくする |
| `getLessonAllowedBlocks(state)` | パレットに出すブロック（チャレンジの `allowedBlocks`。無ければ null）。Blocks コンテナがこれでパレットを絞る（prop の名前は `tutorialAllowedBlocks` のまま） |
| `getCurrentHint(state)` | `{visible, index, stepIndex, count, step, spotlight, lastResort, debug, code, session}`（レッスンモードでなければ null）。`index`（0 から）と `count` は画面に出す番号と総数で、飛ばしたページを除き、最後の手段のページを含む。`stepIndex` は `steps` の番号（ページが変わったかを見るときに使う）。`step` はいまのヒント（最後の手段のページでは null）、`spotlight` はこのページで周りを暗くするか、`lastResort` は最後の手段のページか。吹き出しのコンテナ（`containers/lesson-hint.jsx`）はこれを読む |

## 設定・データ永続化

| 種類 | キー | 説明 |
|------|------|------|
| URL パラメータ | `lesson` | `<コース id>/<レッスン id>/<チャレンジ id>`（後ろは省いてよい）。そのチャレンジを始める・レッスン表を開く（[`lesson-url.md`](lesson-url.md) の「レッスンを URL で開く」） |
| localStorage | `smalruby:lessonProgress` | チャレンジ ID → できた日時（とコース・レッスン） |
| localStorage | `smalruby:lessonReadiness` | じゅんびチェックの記録（コース → 土台のチャレンジ → `{correct, answeredAt, clearedAt?}`）と、「先にじゅんびチェックをする？」を聞いた日時（コース → 日時）、記録を消した日時（`clearedAt?`）。[`quizzes.md`](quizzes.md) の「じゅんびチェック」 |
| localStorage | `smalruby:lessonAssignmentConsent` | 本人の確認の答え（課題 × 席 × 席に入った人（参加した時刻、無ければトークンの短いハッシュ）→ `{answer: mine\|cleared\|none, beforeIds, decidedAt}`。新しいものから 50 件） |
| localStorage | `smalruby:lessonPractice` | 通し練習の、初めて計って解いた点（レッスン → `{total, max, finishedAt}`）と、計っている途中か結果（1 回分だけ）。どこにも送らない。いつ消えるかは [`answer-problems.md`](answer-problems.md) の「点と途中の答えを残す」 |
| localStorage | `smalruby:lessonRole` | ペアのチャレンジで生徒が前回**選んだ**役と、そのときの出席番号のペアの印（`{role: 'shimaraby'\|'shimacat', pair: '3-7'\|null}`）。既定の役・出席番号で決まった役は書かない |
| localStorage | `smalruby:lessonSentOnce` | 端末で 1 回だけ送る計測（`first_answer_*`・`course_mostly_done`）の、送ったものの控え。イベントの名前とコース・チャレンジの id・記録を消した日時だけ（書いた答えも、合ったかも持たない） |
| localStorage | `smalruby:lessonSpotlightSeen` | チャレンジ ID → はじめて開いた日時（ヒントのスポットライトを 2 回目から出さないため） |
| localStorage | `smalruby:lessonAnnouncementsSeen` | 一度押したお知らせの id の配列（「新しい」の印を出さないため） |
| localStorage | `smalruby:tutorialSeen` | レッスン表を開くと `true` を書く（`tutorial-onboarding` reducer の `markTutorialSeen`）。いまは読む画面が無い（「レッスン」ボタンの下の吹き出しは出さないため） |
