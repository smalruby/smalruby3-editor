# レッスン — 主要ファイル

> 全体は [`README.md`](README.md)。

レッスンのファイルの一覧。

## 主要ファイル

| ファイル | 説明 |
|---------|------|
| `packages/scratch-gui/src/lib/lessons/images/` | チャレンジの `image` に使う画像（`courses.js` で import する）と、お知らせの絵（`announcements.js` で import する） |
| `packages/scratch-gui/src/lib/lessons/card-color.js` | レッスン表のカードの色の決め方（ブロックをなかまごとに数える・いちばん多いなかま、同数ならメイン） |
| `packages/scratch-gui/src/lib/lessons/courses.js` | コース・レッスン・チャレンジのデータと検索。locale ごとの Ruby を選ぶ `localizeCode` / `challengeCodeFor` / `challengeCodeCandidates`。ふりかえりのクイズを作る `challengeQuiz` と形を確かめる `validateQuiz` |
| `packages/scratch-gui/src/lib/lessons/answer-problems/`・`isolated-vm.js` | 答えを書く問題のデータ・判定・VM での記録（[`answer-problems.md`](answer-problems.md) の「答えを書く問題」） |
| `packages/scratch-gui/src/components/lesson-answer/`・`src/containers/lesson-answer.jsx`・`lesson-practice.jsx`・`src/reducers/answer-problem.js`・`lesson-practice.js` | 答えを書く問題の画面（右の列の欄・エディタに足すもの）・開いているチャレンジとつなぐコンテナ・書いた答え・通し練習の途中の状態（ブラウザに残すのは `src/lib/lessons/answer-problems/practice-store.js`） |
| `packages/scratch-gui/src/lib/lessons/lessons.locale.js` | 文言（en / ja / ja-Hira。`src/locales/*.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/chat.locale.js` | コース「チャットをつくろう」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/control.locale.js` | コース「自動でセンサーとモーターでうごかそう」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/rhythm.locale.js` | コース「リズムをつくろう」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/polygon.locale.js` | コース「正多角形をかこう」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/microbit.locale.js` | コース「マイクロビットで万歩計をつくろう」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/region.locale.js` | コース「ちほうクイズをつくろう」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/catch.locale.js` | コース「キャッチゲームをつくろう」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/koshien-ruby.locale.js` | コース「スモウルビー甲子園にちょうせん（Ruby）」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/koshien.locale.js` | コース「スモウルビー甲子園にちょうせん」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/ruby.locale.js` | Ruby のコース「きょうからプログラマー（Ruby）」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/ruby2.locale.js` | Ruby のコース「正多角形をかこう（Ruby）」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/ruby3.locale.js` | Ruby のコース「ちほうクイズをつくろう（Ruby）」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/ruby4.locale.js` | Ruby のコース「リズムをつくろう（Ruby）」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/ruby5.locale.js` | Ruby のコース「キャッチゲームをつくろう（Ruby）」の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/images/turn-angle.svg` | 「正三角形をかこう」の課題の絵（内側の角 60 度と、ネコが回る角度 120 度） |
| `packages/scratch-gui/src/lib/lessons/readiness.js` | じゅんびチェックの記録（`smalruby:lessonReadiness`）と、結果・「おすすめ」・「先にじゅんびチェックをする？」の決め方（純粋関数） |
| `packages/scratch-gui/src/components/lesson-readiness-check/` | じゅんびチェックの問いのパネル（`lesson-readiness-check.jsx`）と「先にじゅんびチェックをする？」（`lesson-readiness-offer.jsx`） |
| `packages/scratch-gui/src/lib/lessons/readiness-placement.js` | 「先にじゅんびチェックをする？」を置く場所（純粋関数。スマホではサイドレールの右に収める） |
| `packages/scratch-gui/src/lib/lessons/use-measured-place.js` | 画面を測って決めた置き場所を持つフック（窓の大きさ・サイドレールの出入りで測り直す。「先にじゅんびチェックをする？」と「できた！」が使う） |
| `packages/scratch-gui/src/containers/lesson-readiness-check.jsx` | 問いのパネルのコンテナ（問いのブロックを XML にし、選ぶ・進むを dispatch） |
| `packages/scratch-gui/src/lib/lessons/lesson-progress.js` | 端末への記録（いまの定義での読みかえ）・レッスン／コースの進み具合・「できた！」のボタンとレッスン表で見せるもの |
| `packages/scratch-gui/src/lib/lessons/role-swap.js` | ペアの役の名前の入れかえ（`swapRoleText` / `swapChallengeRoles` / `challengeForRole` / `formatRoleMessage` / `roleOfChallenge`） |
| `packages/scratch-gui/src/lib/lessons/lesson-role.js` | 役の決め方（`resolveChallengeRole`・出席番号のペア `seatRoleFor` / `connectedGroupSeats`）・前回の役の保存（`smalruby:lessonRole`）・役を変えたら始めなおすか（`roleChangeRestarts`） |
| `packages/scratch-gui/src/components/lesson-task-bar/lesson-role-picker.jsx` | 課題バーの役のボタン |
| `packages/scratch-gui/src/lib/lessons/challenge-setup.js` | チャレンジを開くときの setup（言語の既定 + チャレンジの `setup`） |
| `packages/scratch-gui/src/components/balloon/` | 吹き出し・ツールチップの見た目の土台（`Balloon` / `BalloonHeader` / `BalloonCloseButton` / `BalloonButton` / `balloon-tokens.css`。[`hints.md`](hints.md) の「吹き出しの共通の土台」） |
| `packages/scratch-gui/src/components/lesson-hint/` | ヒントの吹き出し（`lesson-hint-nudge.jsx` = 手が止まったときの「ヒントを見てみよう」、`lesson-hint.jsx` = 中身・置き方・スポットライト・ドラッグ・正解のプログラムの確認（枠は `balloon/`）、`lesson-hint-blocks.jsx` = 読み取り専用ワークスペースに本物のブロックを描く、`lesson-hint-ruby.jsx` = ブロックの絵と並べる Ruby の文、`lesson-hint-dim.jsx` = 押す場所・見る場所・吹き出しの 3 つを残して暗くする幕と輪、`lesson-hint-minimized.jsx` = 小さくしたヒントの札） |
| `packages/scratch-gui/src/lib/lessons/idle-nudge.js` / `use-idle-nudge.js` | 手が止まったら「ヒント」を光らせるかの判定（純粋関数）と、VM のイベントで変化を知る hook |
| `packages/scratch-gui/src/lib/lessons/hint-minimized.js` | 小さくしたヒントの札の短い見出し（`shortHintHeading`）と置き場所（`minimizedHintPosition`）（純粋関数） |
| `packages/scratch-gui/src/containers/lesson-hint.jsx` | 吹き出しのコンテナ（`getCurrentHint` を読み、`blocks` を XML にし、「プログラムを入れる」を dispatch。クラスに参加中の生徒には手順の `classroomTitle` を出す） |
| `packages/scratch-gui/src/lib/lessons/hint-text.js` | ヒントの文言の決まり（`**…**` の強調を分ける `splitEmphasis`、クラスの中と外で文言を選ぶ `hintStepTitle` / `isSeatedStudent`） |
| `packages/scratch-gui/src/lib/lessons/hint-pages.js` | いま出すヒントのページ（つながっているときの「メッシュにつなごう」と、ひとりのときの「役を決めよう」を飛ばす `visibleHintPages`・`nextHintPage`・`prevHintPage`）（純粋関数） |
| `packages/scratch-gui/src/lib/lessons/hint-advance.js` | ヒントのページを自分で次へ進めるか（`isStepAdvanced` / `canAutoAdvance`）・まちがった場所の操作か（`isWrongPlaceClick`）・エディタの様子を VM から集める（`takeHintObservation`）（純粋関数） |
| `packages/scratch-gui/src/lib/lessons/use-hint-auto-advance.js` | 上を使う hook（押したブロック・`focus` を押したこと・300ms ごとの様子を集め、`nextHint` と一言を出す）。`containers/lesson-hint.jsx` が使う |
| `packages/scratch-gui/src/lib/lessons/hint-targets.js` | 指す場所の名前（`HINT_TARGETS`）・押すもの 1 つ（`HINT_FOCUS`・`findHintFocusRect` / `findHintFocusElement`・`stageBoundsToRect`）・DOM の探し方・置き方・ドラッグした位置を画面に収める（`clampHintPosition`）・置いてよい範囲（`hintViewport`。SP のサイドレールの右・課題バーの下）・輪で指す場所か（`hintRing`。ルビータブ）・押す場所のグループと見る場所・置き場所（`hintGroup`・`findHintLookRects`・`computeHintCornerPlacement`）（純粋関数） |
| `packages/scratch-gui/src/lib/lessons/part-names.js` | 名前の札を出す部分（`PART_NAMES`）・探し方（`findPartNameRects`）・札の置き方としっぽ（`computePartNameLayout`。純粋関数）・小さな部分の札を押したときに押す部品（`clickPartNameTarget`） |
| `packages/scratch-gui/src/components/lesson-part-names/` | 名前の札の重ね（枠と札・置き直し・6 秒で消す） |
| `packages/scratch-gui/src/lib/lessons/part-quiz.js` | 「どこでしょう？」のクイズの判定（`isPartQuizAnswer` / `partQuizTarget` / `validatePartQuiz`。純粋関数） |
| `packages/scratch-gui/src/components/lesson-part-quiz/` | 「どこでしょう？」のクイズ（問いの札・クリックを受ける受け皿・まちがえたときに光らせる） |
| `packages/scratch-gui/src/lib/lessons/read-diagram.js` | 読んで作るチャレンジ（`mode: 'readDiagram'`）のヒントの 3 ページを作る・定義に決まりを当てはめる（`readDiagramSteps`・`applyChallengeMode`。純粋関数） |
| `packages/scratch-gui/test/unit/lib/lessons/read-diagram.test.js` | 読んで作るチャレンジの unit テスト |
| `packages/scratch-gui/src/lib/lessons/hint-blocks.js` / `blocks-xml.js` | Ruby → ブロック → Blockly の XML |
| `packages/scratch-gui/src/lib/command-list/ruby-commands.js` | ルビータブの命令一覧の Ruby（version 2）の命令の表（命令ごとの `opcodes`）と、レッスンのあいだにチャレンジの `allowedBlocks` で絞る `rubyLessonCommandLanguage`（純粋関数。[`design.md`](design.md) の「ルビータブの命令一覧（レッスンのあいだ）」） |
| `packages/scratch-gui/src/lib/lessons/activity-diagram/` | アクティビティ図。`labels.js`（ブロックの文）・`model.js`（ブロック → 記号の木・練習相手のレーン）・`layout.js`（置き方）は純粋関数。`challenge-diagram.js` がチャレンジの定義から図を作り、`use-challenge-activity-diagram.js` がいまのチャレンジの図を返す hook（変換の結果を覚える）。`extension-blocks.js` は、VM が読みこんだ拡張機能の情報から拡張機能のブロックの文（パレットの文）を引く。`method-calls.js` は、Ruby のメソッドのブロックと「戻り値」の組を求める（図で 1 つの文にまとめるため）。文言は `activity-diagram.locale.js`（`src/locales/*.js` に spread） |
| `packages/scratch-gui/src/components/lesson-activity-diagram/` | 置き方を SVG に描く部品（課題の全文・ヒントの 1 ページ目・右クリックのパネル） |
| `packages/scratch-gui/src/lib/lessons/activity-diagram/script-diagram.js` | 右クリックしたブロックのスクリプトだけを取り出して図にする（`scriptRootId` / `scriptBlocksOf` / `scriptActivityDiagram`。純粋関数） |
| `packages/scratch-gui/src/containers/block-activity-diagram.jsx` | ブロックのメニューに「アクティビティ図」を登録し、パネルを開く・描き直す・閉じる。`gui.jsx` に常時マウント（Smalruby マーカー `block activity diagram`） |
| `packages/scratch-gui/src/components/block-activity-diagram/` | 右クリックで開くアクティビティ図のパネル（動かせる・閉じられる） |
| `packages/scratch-gui/test/unit/lib/lessons/script-diagram.test.js` / `test/unit/containers/block-activity-diagram.test.jsx` | 右クリックで描く図の unit テスト（スクリプトの取り出し・図にできないもの・メニューの項目・開閉・描き直し） |
| `packages/scratch-gui/test/unit/lib/lessons/activity-diagram.test.js` / `test/unit/components/lesson-activity-diagram.test.jsx` | アクティビティ図の unit テスト（本物の変換でモデル・置き方を確かめる） |
| `packages/scratch-gui/test/unit/lib/lessons/extension-menu-diagram.test.js` | 拡張機能の ▼ の値の書き方（メニューは「」で囲む・フィールドは囲まない）の unit テスト（ペン・micro:bit・甲子園） |
| `packages/scratch-gui/src/lib/lessons/insert-sprite-code.js` | 「プログラムを入れる」で `spriteCodes` をそれぞれのスプライトに入れる（いなければライブラリから足す） |
| `packages/scratch-gui/src/lib/lessons/sprite-names.js` | コースのキャラクター（Shimaraby / Shimacat）の言語ごとの名前（足すときの名前・どの言語の名前でも探す・「スプライトを選ぶ」の一覧。`containers/sprite-library.jsx` がマーカー付きで使う） |
| `packages/scratch-gui/src/lib/lessons/lesson-analytics.js` | GA の計測の判断（`stepLessonAnalytics`。前の状態・今の状態・時刻から送るイベントを決める純粋関数）と、ボタンで決まるイベントを送る `sendLessonEvent`（[`analytics.md`](analytics.md) の「GA の計測」） |
| `packages/scratch-gui/src/containers/lesson-analytics.jsx` | GA の計測のコンテナ（描画しない。state を渡して `analytics.event` に送る）。`gui.jsx` のマーカー `lesson mode` の中に常時マウント |
| `packages/scratch-gui/test/unit/lib/lessons/lesson-analytics.test.js` / `test/unit/containers/lesson-analytics.test.jsx` | GA の計測の unit テスト（イベントの名前・項目・ヒントの滞在時間・送らない項目） |
| `packages/scratch-gui/src/lib/lessons/lesson-progress-sync.js` | クラスの課題へ進み具合を送るときの決まり（送る中身・本人の確認を出すか・「前」・送らなくてよいか・失敗の扱い）の純粋関数と、本人の確認の答えの保存（design.md の「本人の確認」「進み具合の送り方」） |
| `packages/scratch-gui/src/containers/lesson-progress-sync.jsx` | 進み具合を送るコンテナ（できた・課題のチャレンジを開いた・クラスの画面を開いたときに `PUT /classrooms/{id}/lesson-progress`）と本人の確認のダイアログ。`gui.jsx` のマーカー `lesson mode` の中に常時マウント |
| `packages/scratch-gui/src/components/lesson-progress-confirm/` | 本人の確認のダイアログ（「わたしの記録です」/「ちがう（記録を消す）」→［戻る］［消す］） |
| `packages/scratch-gui/test/unit/lib/lessons/lesson-progress-sync.test.js` / `test/unit/containers/lesson-progress-sync.test.jsx` | 進み具合の送信と本人の確認の unit テスト |
| `packages/scratch-gui/src/lib/lessons/spotlight-seen.js` | スポットライトを見せたチャレンジの記録（`smalruby:lessonSpotlightSeen`） |
| `packages/scratch-gui/test/unit/lib/lessons/hint-text-rules.test.js` / `hint-text-exceptions/` / `test/helpers/lesson-hint-text-rules.js` | 全部のコースのヒントの文の検査（1 行の字数・「これ」「それ」だけの指し方・ひらがなの表示の漢字・3 言語の数）と、コースごとの例外の一覧（[`design.md`](design.md#ヒントの文の書き方の決まり)） |
| `packages/scratch-gui/test/unit/components/lesson-hint.test.jsx` / `test/unit/containers/lesson-hint.test.jsx` | 吹き出しとコンテナの unit テスト |
| `packages/scratch-gui/test/unit/components/balloon.test.jsx` | 吹き出しの共通の土台の unit テスト |
| `packages/scratch-gui/test/integration/smalruby-lessons-hint.test.js` | 始めるとヒントが自動で開く → 本物のブロック・指す場所・初回だけのスポットライト → 進める → 正解のプログラムを確認する（やめるで何も変わらない／正解のプログラムにするで入れる）→ 2 回目はスポットライト無し。ヘッダーのドラッグ（画面の外に出ない・次のページでも位置を保つ・しっぽが消える）と「おわり」。課題バーと全文のパネルが、2 つの照らし方のどちらでも暗くならない（画面の写真の色で見る）（Selenium） |
| `packages/scratch-gui/test/integration/smalruby-lesson1-challenges-1-4.test.js` | レッスン 1 のチャレンジ 1〜4 を開く → ヒントを最後まで進めて「プログラムを入れる」→ 課題の操作（実際のキー入力・ステージのネコをクリック）→「できた！」（Selenium） |
| `packages/scratch-gui/test/integration/smalruby-lesson1-challenges-5-8.test.js` | チャレンジ 5〜8 を開く → プログラムを入れる → 旗・マウス・ネコを押す・答えを入力する →「できた！」（Selenium・1300×600） |
| `packages/scratch-gui/test/integration/smalruby-lesson1-challenges-9-11.test.js` | チャレンジ 9〜11 を開く → ペンギン・リストを足す → プログラムを入れる → ネコを押す・旗・答えを入力する →「できた！」（Selenium・1300×600） |
| `packages/scratch-gui/test/integration/smalruby-lesson1-clear.test.js` | コースの全体: レッスン表から 11 個すべてが開ける（課題バーはレッスンの中の番号）→ レッスン 1・2 を 1 つのレッスンだったころの記録で入れ、レッスン 3 の 4 つを「プログラムを入れる」→ 操作 →「できた！」→ コースの進み具合とコース名の前の ✓（Selenium・1300×600） |
| `packages/scratch-gui/src/lib/lessons/practice-partner.js` | 練習相手の定義を読む純粋関数（`normalizePartner`・`repliesFor`・`practiceAllowed`） |
| `packages/scratch-gui/src/lib/lessons/practice-loopback.js` | 練習相手のブラウザの中での折り返し（`attachPracticeLoopback`） |
| `packages/scratch-gui/src/components/lesson-practice-partner/` | 練習相手のパネル |
| `packages/scratch-gui/src/containers/lesson-practice-partner.jsx` | 練習相手のコンテナ（開閉・本物のメッシュのつながりを見る・置き場所を測る）。`lesson-mode.jsx` からマウント |
| `packages/scratch-gui/test/unit/lib/lessons/practice-partner.test.js` / `test/unit/containers/lesson-practice-partner.test.jsx` | 練習相手の unit テスト |
| `packages/scratch-gui/src/lib/lessons/task-parts.js` | 課題の文の言葉ごとの「できた・まだ」（`taskParts` の形・できたことを覚える・初めてまだの 1 か所） |
| `packages/scratch-gui/src/lib/lessons/try-watch.js` | 動かしたのに「できた！」が出ないことを見張る（［どこがまだ？］を出すとき） |
| `packages/scratch-gui/src/lib/lessons/goal.js` | できた の判定（`goal` の形・事実の記録・判定の純粋関数・`validateGoal`） |
| `packages/scratch-gui/src/lib/lessons/vm-execution-hook.js` | ブロックの実行をスレッドつきで取るフック（runtime の `getOpcodeFunction` を包む） |
| `packages/scratch-gui/src/lib/ruby-input-gate.js` | ルビータブで書きかえた Ruby がまだブロックでないとき、キー・マウスを押した入力を止めて、Ruby をブロックに変えてから VM に渡す（`installRubyInputGate`。`containers/ruby-tab.jsx` がつなぐ）。変えられないときは押した入力を捨て、離した・動かした入力だけを渡す |
| `packages/scratch-gui/src/lib/lessons/goal-monitor.js` | VM を見張って goal を判定する（`attachGoalMonitor` / `takeSnapshot`） |
| `packages/scratch-gui/src/containers/lesson-goal-watcher.jsx` | レッスンモードのあいだ見張りをつなぎ、できたら記録して「できた！」を出す（gui.jsx に常時マウント） |
| `packages/scratch-gui/src/components/lesson-completed-toast/` | 「できた！」の表示（`lesson-completed-quiz.jsx` = その中のふりかえりのクイズ） |
| `packages/scratch-gui/src/reducers/lesson-mode.js` | いま開いているチャレンジ・開こうとしているチャレンジ・ヒント・「できた！」・記録の写し |
| `packages/scratch-gui/src/containers/lesson-mode.jsx` | チャレンジを開く流れ（新しい作品 → setup → レッスンモード）と課題バーのマウント。`gui.jsx` のエディタ列の先頭に常時マウント |
| `packages/scratch-gui/src/components/lesson-task-bar/` | 課題バー（1 行・40px） |
| `packages/scratch-gui/src/components/lessons-library/` | レッスン表（モーダル） |
| `packages/scratch-gui/src/components/lessons-library/lessons-library-announcements.jsx` | レッスン表のいちばん[`lesson-table.md`](lesson-table.md) の「お知らせ」のカード |
| `packages/scratch-gui/src/components/lessons-library/lessons-library-message.jsx` | お知らせのメッセージを読む窓 |
| `packages/scratch-gui/src/lib/lessons/announcements.js` | お知らせのデータ（`ANNOUNCEMENTS`・`defineAnnouncement`・`validateAnnouncement`）と、いま出すものの決め方（`visibleAnnouncements`・純粋関数） |
| `packages/scratch-gui/src/lib/lessons/images/kirakira-ruby-cover.jpg` | お知らせの本のカードの書影（幅 360px。撮影の情報は消してある） |
| `packages/scratch-gui/src/lib/lessons/images/kairyudo-twoway-web.png` | お知らせの「やってみよう！プログラミング」のカードの絵（サイトの画面からエディターの所だけを切り出したもの。幅 360px） |
| `docs/lessons/kirakira-ruby.ja.md`・`guide/src/kirakira-ruby.json` | きらきら Ruby 本の紹介ページの原本（文）と、書誌・章とコースの対応 |
| `docs/lessons/high-school-joho.ja.md`・`guide/src/high-school-joho.json` | 高校生向けの案内のページの原本（文）と、始めるコース・コースのカード（[`../docs-site/README.md`](../docs-site/README.md) の「高校生向けの案内のページ」） |
| `packages/scratch-gui/src/lib/lessons/announcements-seen.js` | 一度押したお知らせの記録（`smalruby:lessonAnnouncementsSeen`） |
| `packages/scratch-gui/test/unit/lib/lessons/library-current.test.js` | いまやっているチャレンジ（`currentChallengeFocus`・`currentCardScrollTop`）とお知らせのデータの unit テスト |
| `packages/scratch-gui/test/unit/lib/lessons/announcements.test.js` | お知らせの枚数・期間・相手・データの検査・押した記録の unit テスト |
| `packages/scratch-gui/src/components/lesson-materials/` | 関連する教材の 1 行のカルーセル（レッスン表と「できた！」に置く。種類のアイコン `materialIcon`） |
| `packages/scratch-gui/src/lib/lessons/japanese-tab-offered.js` | 日本語タブを出すか（`isJapaneseTabOffered`。[`answer-problems.md`](answer-problems.md) の「英語などの表示」） |
| `packages/scratch-gui/src/components/high-school-joho-notice/`・`src/lib/high-school-joho.js` | 高校の「情報」の知らせ（レッスン表と、生徒のふりかえり）と、出す条件・開く先 |
| `packages/scratch-gui/src/lib/lessons/library-filter.js` | レッスン表の検索（`filterCourseStatuses`）・表示の言語で出すコース（`coursesForLocale`）・出す言語（`libraryLanguages`）・ジャンルのリンク（`categoryNavItems` / `showCategoryNav` / `currentCategory`）・コースの並び（`sortCoursesByCategory`） |
| `packages/scratch-gui/test/unit/lib/lessons/library-filter.test.js` | 上の unit テスト |
| `packages/scratch-gui/src/lib/lessons/library-fold.js` | レッスン表を開いたときのたたみ方（`initialFoldState`・いま進めているコース `currentCourseId`・閉じた行の丸 `lessonDots`・いまのカードのスクロールの位置 `currentCardScrollTop`・見せたいレッスンへのスクロールの位置 `focusedLessonScrollTop`。純粋関数） |
| `packages/scratch-gui/test/unit/lib/lessons/library-fold.test.js` | 上の unit テスト（全部できた・いま・つぎ・後ろ、検索中、課題だけの表、`focusLessonId`、コースのたたみ、見せたいレッスンへのスクロールの位置） |
| `packages/scratch-gui/src/lib/lessons/lesson-url.js` | `?lesson=` の値から開くものを決める（`resolveLessonUrl`。対応表をたどり、チャレンジ → レッスン → コースの順に探す）・開く（`openLessonUrl`）・URL を作る（`lessonUrlFor` / `lessonUrlForChallenge`）・GA の `url_open`（`lessonUrlOpenEvent`）（[`lesson-url.md`](lesson-url.md) の「レッスンを URL で開く」） |
| `packages/scratch-gui/src/lib/lessons/lesson-ids.js` | 公開した id（`PUBLISHED_LESSON_IDS`）と、無くなった id → 今の id の対応表（`LESSON_ID_ALIASES`） |
| `packages/scratch-gui/src/containers/lesson-url-opener.jsx` | 起動のときに `?lesson=` を 1 回だけ開くコンテナ（描画しない）。`gui.jsx` のマーカー `lesson mode` の中に常時マウント |
| `packages/scratch-gui/test/unit/lib/lessons/lesson-url.test.js` / `lesson-ids.test.js` / `test/unit/containers/lesson-url-opener.test.jsx` | URL の読み方・対応表・GA のイベントの unit テストと、公開した id を変えないことのデータのテスト |
| `packages/scratch-gui/test/unit/lib/lessons/published-courses.test.js` / `published-courses.json` | 公開したコースの構成の台帳と、途中で変えていないかの見張り（[`lesson-url.md`](lesson-url.md) の「id の決まり」） |
| `packages/scratch-gui/src/lib/lessons/open-lessons-library.js` | レッスン表をいまのレッスンを見せて開く（`openLessonsLibraryAt`。「次のチャレンジ」が使う）・クラスの課題のチャレンジだけで開く（`openAssignmentLessonsLibrary`。「はじめる」「レッスンを続ける」）・メニューとドロワーの「レッスン」の開き方（`openMenuLessonsLibrary` / `menuLessonsProps` / `mergeMenuLessonsProps`。課題に参加中は課題だけ） |
| `packages/scratch-gui/src/lib/lessons/replace-confirm.js` | チャレンジを始めるときに作品を置きかえる確認を出すか（`startNeedsReplaceConfirm`。レッスンの作品からは出さない） |
| `packages/scratch-gui/test/unit/lib/lessons/open-lessons-library.test.js` | 上のメニューの「レッスン」の開き方の unit テスト（課題に参加中・リロードのあと・参加していない・レッスンの無い課題・先生） |
| `packages/scratch-gui/src/lib/lessons/assignment-progress.js` | クラスの課題のレッスンの数え方（設定をそろえる・条件の数・あと n こ・課題クリア・メニューバーの印・はじめての課題クリア・レッスン表を課題のチャレンジに絞る・次にやる課題のチャレンジ・クラスへ送る分の記録）の純粋関数 |
| `packages/scratch-gui/test/unit/lib/lessons/assignment-progress.test.js` | 上の unit テスト |
| `packages/scratch-gui/src/components/lesson-assignment-band/` | クラスの課題の帯（レッスン表の上の 1 行の文・課題バーの小さな帯・クラスの画面の丸と数） |
| `packages/scratch-gui/src/components/classroom-modal/classroom-menu-status.jsx` | メニューバーの課題の横の印（提出状態、レッスンの課題では ○ / 2/4 / ✓） |
| `packages/scratch-gui/test/integration/smalruby-lessons-next-challenge.test.js` | 「できた！」の「次のチャレンジ」→ レッスン表のいまのレッスン・「次はこれ！」→ 選ぶと開く。3 つの場面のタイトル・丸・「あと n こ」・2 行目・ボタンの文言（Selenium） |
| `packages/scratch-gui/src/containers/lessons-library.jsx` | レッスン表のコンテナ（開くたびに記録を取り込む・チャレンジを押したら `startChallenge` + 閉じる）。`gui.jsx` に常時マウント（Smalruby マーカー `lessons library`） |
| `packages/scratch-gui/src/reducers/modals.js` | `lessonsLibrary` モーダルの開閉（Smalruby マーカー `lessons library`） |
| `packages/scratch-gui/src/components/mobile-drawer/mobile-drawer.jsx` | SP のドロワーの「レッスン」 |
| `packages/scratch-gui/src/containers/blocks.jsx` | `getLessonAllowedBlocks` でパレットを絞る（Smalruby マーカー `lesson mode`）。「変数」「ブロック定義」のコールバックも絞る（マーカー `lesson dynamic category filtering`） |
| `packages/scratch-gui/src/lib/lessons/block-defaults.js` | `allowedBlocks` に書いたブロックの初期値を集め、ツールボックスの XML・flyout の要素に入れる純粋関数（`blocks.jsx` のマーカー `lesson palette block defaults`） |
| `packages/scratch-gui/src/lib/lesson-dynamic-categories.js` | 「変数」「ブロック定義」を `allowedBlocks` で絞る純粋関数（カテゴリを出すか・flyout の中身） |
| `packages/scratch-gui/src/lib/make-toolbox-xml.js` | `allowedBlocks` に無ければ「変数」「ブロック定義」のカテゴリを出さない（マーカー `lesson dynamic category filtering`） |
| `packages/scratch-gui/test/unit/lib/lesson-dynamic-categories.test.js` | 上の純粋関数・toolbox XML・既存のチャレンジの unit テスト |
| `packages/scratch-gui/test/unit/lib/lessons/challenge-dynamic-categories.test.js` | すべてのチャレンジのプログラムを変換し、使う変数・リスト・ブロック定義の opcode が `allowedBlocks` にあるか（deck の分は `test/unit/lib/libraries/decks/deck-dynamic-categories.test.js`。道具は `test/helpers/dynamic-category-opcodes.js`） |
| `packages/scratch-gui/src/lib/lessons/apply-setup.js` | チャレンジの setup（タブ・Ruby のモード・拡張機能・Ruby の版）を当てる `applySetup` |
| `packages/scratch-gui/test/unit/lib/lessons/` | データの形・記録・クリア判定・setup・できた の判定・見張り・カードの色の決め方（`card-color.test.js`）の unit テスト |
| `packages/scratch-gui/test/unit/reducers/lesson-mode-reducer.test.js` | reducer の unit テスト |
| `packages/scratch-gui/test/unit/components/lesson-completed-toast.test.jsx` / `test/unit/components/lesson-completed-quiz.test.jsx` / `test/unit/containers/lesson-goal-watcher.test.jsx` | 「できた！」と見張りのコンテナの unit テスト |
| `packages/scratch-gui/test/integration/lesson-goal.test.js` | 本物の VM に Ruby のプログラムを入れて動かし、判定が true になる integration テスト |
| `packages/scratch-gui/src/components/menu-bar/menu-bar.jsx` | 「レッスン」ボタン（`lessons button` マーカー）、「?」メニューのチュートリアル / デバッグ項目（`help menu` マーカー） |
| `packages/scratch-gui/src/containers/menu-bar-hoc.jsx` | `onOpenLessonsLibrary` / `lessonModeActive`（`lessons button` マーカー）と `onOpenTipsLibrary`（`help menu` マーカー）の供給 |
| `packages/scratch-gui/test/unit/components/lesson-task-bar.test.jsx` / `test/unit/containers/lesson-mode.test.jsx` | 課題バーとチャレンジを開く流れの unit テスト |
| `packages/scratch-gui/test/integration/smalruby-lesson-task-bar-full-text.test.js` | 課題バーにマウスを乗せると改行つきの全文（画像も）が出て離すと消える・ヒントの吹き出しが出ていても吹き出しより上に出る・タップで開閉・「ほかのチャレンジへ」でレッスン表（Selenium・1300×600） |
| `packages/scratch-gui/test/unit/components/ruby-toolbar-escape-with-task-bar.test.jsx` | 課題バーの全文を開いたままツールバーのメニュー（`⋯`・スプライトの候補）を開いたとき、1 回目の Esc でメニューだけ、次の Esc で全文が閉じる |
| `packages/scratch-gui/test/integration/smalruby-lesson-task-bar-layout.test.js` | 課題バーが画面の幅いっぱい・ボタンが右端・ステージの列の旗/止める/ステージの大きさが押せる・ページがスクロールしない、中サイズのステージのスプライトの情報が詰まった形でどの入力欄も押せる（大きいステージでは upstream の形）（Selenium・1300×600） |
| `packages/scratch-gui/test/unit/components/sprite-info-compact.test.jsx` | 中サイズのステージのスプライトの情報（「スプライト」の字なし・x / y が左隣・大きさ / 向きのアイコンとツールチップ en / ja / ja-Hira、小・大は upstream のまま） |
| `packages/scratch-gui/test/integration/smalruby-lesson-phone.test.js` | スマホの 7 つの画面（320×568〜844×390）で、問いの札が画面に収まる・課題バーの文と全部のボタンが使える・名前の札が重ならずサイドレールに隠れない（日本語・ひらがな・英語）、クイズに最後まで答えられる（Selenium）。じゅんびチェックの札が収まり、最後の問いまで進められる |
| `packages/scratch-gui/test/integration/smalruby-lesson-phone-line-quiz.test.js` | スマホの 6 つの画面の「何行目でしょう？」で、命令一覧がプログラムを覆わない（縦に持ったタブレット〈768×1024〉も。横に並ぶ画面では出したまま）・正しい行が札の外で光って最後まで答えられる・命令一覧の開け閉めがもどる（日本語・ひらがな・英語）、指でエディタを動かせる・最後の行に指で答えても命令がプログラムに入らない（Selenium） |
| `packages/scratch-gui/test/integration/smalruby-lessons.test.js` | チャレンジを開く → 課題バー・絞ったパレット → やめる → 元にもどる。「レッスンをおえる」でレッスン表を開かずに出て、プログラムが残り、パレットが全部にもどる（Selenium） |
| `packages/scratch-gui/test/unit/components/lessons-library.test.jsx` / `test/unit/containers/lessons-library.test.jsx` / `test/unit/components/menu-bar-lessons.test.jsx` | レッスン表（3 つのレッスン・カードの色の帯・✓・コースのバー・検索・言語とコースのボタン・「次はこれ！」・見出しの開閉と丸）、コンテナ、「レッスン」ボタン（吹き出しを出さないこと）の unit テスト |
| `packages/scratch-gui/test/integration/smalruby-lessons-library.test.js` | メニューから開く → チャレンジを押す → レッスンモード → やめる → レッスン表にもどる・記録に合わせた ✓ とコースの進み具合・検索（Selenium） |
