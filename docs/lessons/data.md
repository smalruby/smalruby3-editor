# レッスン — データの形

> 全体は [`README.md`](README.md)。

コース・レッスン・チャレンジのデータと、英語の UI での使い方。

## データの形

データは `packages/scratch-gui/src/lib/lessons/courses.js`。文言は message descriptor（`{id, defaultMessage}`）
で持ち、文字列は `lessons.locale.js`（en / ja / ja-Hira）に置く。id は
`gui.lessons.<course|lesson|challenge>.<id>.<field>`。

### コース

| 項目 | 型 | 説明 |
|------|----|------|
| `id` | string | 例: `kyou-kara-programmer` |
| `language` | `blocks` \| `ruby` \| `dncl` | `LANGUAGES` |
| `name` | message | コースの名前 |
| `lessons` | レッスン[] | 並び順。**コースの数に入れるレッスンだけ**（`warmup` のレッスンは入らない） |
| `warmupLessons` | レッスン[] | コースの数に入れない、はじめのレッスン（レッスン 0）。`defineCourse` が渡されたレッスンから `warmup: true` のものを分けて置く |
| `baseChallenges` | string[] | コースの土台のチャレンジ id（始める前にできていてほしいことを教えるチャレンジ。ほかのコースのものでもよい）。じゅんびチェック（[`quizzes.md`](quizzes.md) の「じゅんびチェック」）はこの 1 つに 1 問ずつ聞く。書いていなければ `[]` |
| `category` | `basics` \| `sound-and-shapes` \| `apps-and-games` \| `hardware` | カテゴリ（`COURSE_CATEGORIES`。作るものの種類）。レッスン表は、言語の中でこの見出しで区切る（[`lesson-table.md`](lesson-table.md) の「レッスン表」）。書いていなければ `null` |
| `audience` | `{grades: [n, m], subject}` | 対象。`grades` は学年の範囲を**通しの数**で（小 1 = 1 〜 小 6 = 6、中 1 = 7 〜 中 3 = 9、高 1 = 10 〜 高 3 = 12。はじめ ≦ おわり）、`subject` は教科（`SUBJECTS`: `general`（各教科）/ `math` / `music` / `social-studies` / `science` / `class-activities`（学級活動）/ `technology` / `informatics`）。コース名の横の「教科・学年」の印と、クラス管理の絞り込みに使う。書いていなければ `null`（印を出さない） |
| `hideAnswer` | boolean | **答えを見せない**コースか。`true` なら、ヒントの最後の手段のページに「正解のプログラムを確認する」（`code` を作品に入れる）を出さない（ヒントと「うまく動かないときは」は出す）。レッスン・チャレンジの `hideAnswer` で上書きできる（下の「答えを見せないコース」）。**書いていなければ見せる**（`false`）。甲子園の 2 つのコースだけ `true` |
| `setup` | object | コースのどのチャレンジにも当てる setup（`lib/lessons/challenge-setup.js`）。言語の既定（ブロックはコードタブ・Ruby はルビータブと Ruby モードと version 2・日本語は日本語タブ）を上書きし、チャレンジの `setup` に上書きされる。Ruby のコースのふりがなモード（`{rubyMode: 'furigana'}`・下の「Ruby のコースはふりがなモードを前提にする」）に使う。書いていなければ `null` |
| `materials` | `{id, kind, url, editions?}[]` | 関連する教材（[`lesson-table.md`](lesson-table.md) の「関連する教材」）。`kind` は `MATERIAL_KINDS`（`book` 書籍 / `textbook` 教科書会社のページ / `worksheet` スモウルビーのワークシート）、`url` は `https://` のリンクか `null`（リンクなし）。`editions`（任意）は標準課題の新しい年度版（`{from, url}[]`。`from` の 0 時（日本時間）から `url` の代わりに開く）。題名と一言は `gui.lessons.material.<id>.title` / `.note`（`defineCourse` が message descriptor にして `title` / `note` に入れる）。「できた！」で使う短い題名と短い一言は任意で `.shortTitle` / `.shortNote`（`shortTitle` / `shortNote`。無ければ `null`）。書いていなければ `[]`（出さない） |

`COURSES` のコースは、どれも `category` と `audience` を持つ（`validateCourse` が確かめ、`courses.test.js` で全部のコースを見る）。
`validateCourse` は教材も確かめる（知らない `kind`・`https://` でない `url`・同じ id が 2 つ・`editions` の日付の形や並びの誤り → `materials`）。
いまのコース:

| コース | カテゴリ | 対象 | 印（ja） |
|---|---|---|---|
| きょうからプログラマー | きほん | `{grades: [3, 9], subject: 'general'}` | 各教科・小学 3 年生〜 |
| リズムをつくろう | 音と図形 | `{grades: [3, 3], subject: 'music'}` | 音楽・小学 3 年生 |
| 正多角形をかこう | 音と図形 | `{grades: [5, 5], subject: 'math'}` | 算数・小学 5 年生 |
| チャットをつくろう | アプリ・ゲーム | `{grades: [8, 8], subject: 'technology'}` | 技術・中学 2 年生 |
| ちほうクイズをつくろう | アプリ・ゲーム | `{grades: [4, 4], subject: 'social-studies'}` | 社会・小学 4 年生 |
| キャッチゲームをつくろう | アプリ・ゲーム | `{grades: [5, 6], subject: 'class-activities'}` | 学級活動・小学 5 年生〜 |
| スモウルビー甲子園にちょうせん | アプリ・ゲーム | `{grades: [5, 12], subject: 'general'}` | 各教科・小学 5 年生〜 |
| 自動でセンサーとモーターでうごかそう | ハードウェア | `{grades: [9, 9], subject: 'technology'}` | 技術・中学 3 年生 |
| マイクロビットで万歩計をつくろう | ハードウェア | `{grades: [6, 6], subject: 'science'}` | 理科・小学 6 年生 |
| きょうからプログラマー（Ruby）（言語は Ruby） | きほん | `{grades: [5, 9], subject: 'general'}` | 各教科・小学 5 年生〜 |
| 正多角形をかこう（Ruby）（言語は Ruby） | 音と図形 | `{grades: [5, 6], subject: 'math'}` | 算数・小学 5 年生〜 |
| ちほうクイズをつくろう（Ruby）（言語は Ruby） | アプリ・ゲーム | `{grades: [5, 6], subject: 'social-studies'}` | 社会・小学 5 年生〜 |
| リズムをつくろう（Ruby）（言語は Ruby） | 音と図形 | `{grades: [5, 6], subject: 'music'}` | 音楽・小学 5 年生〜 |
| キャッチゲームをつくろう（Ruby）（言語は Ruby） | アプリ・ゲーム | `{grades: [5, 6], subject: 'class-activities'}` | 学級活動・小学 5 年生〜 |
| スモウルビー甲子園にちょうせん（Ruby）（言語は Ruby） | アプリ・ゲーム | `{grades: [5, 12], subject: 'general'}` | 各教科・小学 5 年生〜 |

カテゴリは **きほん／音と図形／アプリ・ゲーム／ハードウェア** の 4 つで、この順に見出しを並べる（`COURSE_CATEGORY_ORDER`）。
「小学生」のような対象ではくくらない（スモウルビーが幼いと思われないように）。小学生向けであることは、クラス管理でレッスンを
選ぶときに対象で伝える（コースの一覧の「対象: すべて／小 3〜4／小 5〜6／中学」とカテゴリのチップ・行の「教科・学年」と機材。
`lib/classroom-course-picker.js`）。

`course.lessons` はコースの数（レッスン表の進みぐあいのバーと「n / 13」・コースの ✓・クラス管理の課題に選べるチャレンジ・
先生の進みぐあいの表・ウェルカムの案内の数）に使う。レッスン 0 を `lessons` から外して `warmupLessons` に置くので、レッスン 0 を
足してもこれらの数とクラスの課題の中身は変わらない（課題の「全部」の条件・チャレンジ id の並びにも入らない）。レッスン表・
チャレンジの検索（`findChallenge` / `findLesson`）・「次のレッスン」・ウェルカムの「レッスンを始める」は **`courseLessons(course)`**
（レッスン 0 が先頭）を使い、レッスン表の番号は `lessonNumberOf`（レッスン 0 は 0）。

数えるレッスンにチャレンジを足すと、コースの数（「n / 13」など）は増える。すでに配ったクラス管理の課題は、作ったときの
チャレンジ id の並び（`challengeIds`）を持つので、中身も「全部」の数も変わらない（足したチャレンジは入らない。
`lib/lessons/assignment-progress.js`）。足したチャレンジを課題に入れたいときは、先生が課題を作り直す。

#### Ruby のコースはふりがなモードを前提にする

- レッスンは**ふりがなモードを前提にする**。Ruby のコースは、どれもコースの `setup` で `{rubyMode: 'furigana'}` を当て、
  ルビータブの各行の上に日本語の読みを出して始める。小学生向けのコースだけでなく、高校の特別授業でも使う
  「スモウルビー甲子園にちょうせん（Ruby）」も同じ。
- 理由: 学校の授業でプログラミングをするのは年に数回しかない。そのたびに Ruby の命令の意味を思い出せるよう、読みを出しておく。
  ふりがなは読みを足すだけで、書く Ruby は Ruby モードと同じなので、本物の Ruby（甲子園の本番など）へそのまま移れる。
- チャレンジの `setup` で上書きできる。子がツールバーでふりがなを切りかえると、その設定（`smalruby:furiganaEnabled`）は
  チャレンジのあとも残る。次のチャレンジを開くと、コースの `setup` でふりがなモードに戻す。

### レッスン

| 項目 | 型 | 説明 |
|------|----|------|
| `id` | string | 例: `blocks-l1` |
| `name` | message | レッスンの名前 |
| `challenges` | チャレンジ[] | 並び順 |
| `allowDnclMode` | boolean | レッスンのあいだ Ruby タブを日本語モードに切りかえてよいか。**書いていなければ不可**（`false`）。下の「日本語タブ（`allowDnclMode`）」 |
| `showPartNames` | boolean | チャレンジを開いたときから画面の部分の名前の札を出しておくか（[`lesson-mode.md`](lesson-mode.md) の「名前の札」。課題バーの「ガイド」で消せる）。**書いていなければ出さない**（`false`）。画面の部分の名前を覚えるレッスン 0 で使う |
| `autoAdvanceHints` | boolean | ヒントのページの操作ができたら、吹き出しが**自分で次のページへ進む**か（ヒントの `advanceOn`・[`hints.md`](hints.md) の「ヒントの吹き出し」の「自分で次へ進む」）。**書いていなければ進まない**（`false`。「進める」で進む）。レッスン 0 だけ `true` |
| `warmup` | boolean | コースの数に入れない、はじめのレッスンか（上の「コース」）。**書いていなければ数える**（`false`）。「きょうからプログラマー」のレッスン 0 だけ `true` |
| `checkCount` | number | レッスンの ✓（「全部できた」）に要る、**必須のチャレンジ**のできた数。**書いていなければ必須のチャレンジの数**（全部。発展は数えない）。書いても必須の数を超えない。テーマを選んでやるレッスン（「チャットをつくろう」のレッスン 5）だけ `1` |
| `hideAnswer` | boolean \| null | このレッスンだけ答えを見せない（`true`）・見せる（`false`）。**書いていなければコースに従う**（`null`）。下の「答えを見せないコース」 |

`checkCount` を書いたレッスンは、その数だけできれば ✓ がつく。まだ残りのチャレンジがあるときの「できた！」は、
見出しを「レッスン n クリア！」、2 行目を「「レッスン名」は n こできました。このレッスンはこれでクリア」にする（「ぜんぶ」とは言わない）。
コースの ✓ はチャレンジのあるレッスンが全部 ✓ のとき（チャレンジが 0 のレッスンは外す）、レッスン表のコースの進み具合（数とバー）は
レッスンごとに `checkCount` までを数える（バーがいっぱいになるのと ✓ をそろえる）。

クラス管理の課題で絞ったレッスン表（「はじめる」で開いたとき・`restrictCourseStatus`）は、`checkCount` を使わず、**課題のチャレンジが
全部**で数える（テーマを選ぶレッスンでも同じ。課題の残りは課題の帯が「あと n こ」で出し、先生は課題の「n こできたら」でテーマの数を決める）。

#### 必須と発展

新しいコースは 1 コース 5 チャレンジで、**3 つが必須（ルーブリックの A）、2 つが発展（できたら S）**。発展は、授業中に
早く終わった子が取り組むもの。チャレンジの `advanced: true` が発展で、書いていなければ必須（いまのコース
「きょうからプログラマー」「チャットをつくろう」「自動でセンサーとモーターでうごかそう」は印が無いので、全部が必須のまま）。
「リズムをつくろう」「正多角形をかこう」「ちほうクイズをつくろう」「マイクロビットで万歩計をつくろう」「キャッチゲームをつくろう」は 1〜3 が必須、4〜5 が発展。
「スモウルビー甲子園にちょうせん」は、公式のマニュアルの流れに合わせたレッスン 1〜6 の 8 チャレンジで、印が無いので全部が必須。
これはレッスンのデータの既定で、クラス管理の課題では先生が変えられる（先生が ★ にしたチャレンジは、レッスン表で ★ を出し ☆ を出さない）。
クラス管理の課題でコースを選ぶと、全部のチャレンジがこの既定の印つきで入る（発展は「☆ 発展（S）」、ほかは「★ 必須（A）」。
`defaultLessonDraft`・`lib/classroom-lesson-settings.js`）。［＋ 作成 ▾］→「レッスン」で
最初のレッスンが入るときも、同じ既定の印で入る（`withDefaultMarks`）。先生の「進み具合」の表は、必須の列に ★、発展の列に ☆ を付ける
（`docs/classroom/screens/` の `teacher-lesson-settings.md` と `teacher-lesson-progress.md`）。

| どこ | 必須 | 発展 |
|---|---|---|
| レッスン・コースの ✓、レッスン表の「n / m」とバー | 数える | 数えない |
| 「できた！」の「このレッスンは、あと n こ」 | 数える | 数えない |
| 「できた！」の場面（`completedAction`） | 全部できたらレッスンの場面（次のレッスンへ／レッスン表へ） | 残っていても先へ進める |
| 「次はこれ！」（`lessonsLibraryFocus`） | 残っていれば先に選ぶ | 必須が全部できたら選ぶ |
| レッスン表のカード | ふつう | 右上に **☆**・**点線の枠**（`data-advanced="true"`・「次はこれ！」やホバーでも点線のまま） |
| 「できた！」の丸・閉じたレッスンの行の丸 | ふつう | 点線の丸（`data-advanced="true"`） |

数え方は `lessonProgress` / `courseProgress`（`lesson-progress.js`）。`completedCount` は**必須の**できた数、`total` は発展も
入れたチャレンジの数、発展は `advancedCompletedCount` / `advancedTotal` / `allAdvancedCompleted`（✓ がついて、発展もあって
全部できた）に別に数える。

チャレンジのあるレッスンは、**必須を 1 つ以上**持つ（発展だけのレッスンは、何もしないうちに ✓ がついてしまう）。
`validateCourse` が確かめ、`courses.test.js` で全部のコースを見る。

#### 日本語タブ（`allowDnclMode`）

日本語モードでは、パレットが日本語で書けるブロックに絞られる。レッスン中にこれが重なると、チャレンジの
パレットの絞り込み（`allowedBlocks`）とあわせてチャレンジで使うブロックが消える。そこでレッスンごとに
日本語タブを使ってよいかを持ち、既定は不可にしている。

- **不可のレッスンのあいだ**: 日本語タブ（`gui-tab-japanese`）を押せない（薄く表示し、title に
  「このレッスンでは日本語タブを使えません」）。スマホのサイドレールの「日本語」も押せない。ルビータブは使える。
  日本語タブにいるときに不可のレッスンが始まったら、ルビータブに移る。レッスンをおえる（`closeLesson`）と元どおり押せる。
- **ほかの入口**:
  - エディタの言葉はタブに従うので、ルビータブを開き直しても日本語にはならない。日本語に入るのは日本語タブを
    開いたときだけで、不可のレッスンのあいだは入らない（`containers/ruby-tab.jsx` の `switchLanguage`）。
  - URL の `rubyMode=dncl` は起動時の初期値だけで、レッスンに入るとき（`startChallenge`）にふりがなモードへ戻すので
    塞がない。
  - レッスンの setup の `rubyMode: 'dncl'`（DNCL のコースの既定を含む）: **setup で日本語モードにするレッスンは
    `allowDnclMode: true` にする**。不可のままだと、日本語モードで始まったあとにふりがな・Ruby へ切りかえると
    日本語に戻れなくなる。`test/unit/lib/lessons/courses.test.js` が、チャレンジの setup が日本語モードになる
    レッスンはすべて `allowDnclMode: true` かを確かめる。
- 日本語のレッスン（DNCL のコース）は `allowDnclMode: true` にし、パレットの絞り込みは日本語モードの
  絞り込みと重ねても使うブロックが残るように `allowedBlocks` を決める。

### チャレンジ

いまの deck の項目（`allowedBlocks`・`setup`・`steps`・`code`）をそのまま持ち、レッスン用の項目を足す。
定義で省いた項目は `defineChallenge` が既定値で埋めるので、読む側は有無を確かめなくてよい。

| 項目 | 型 | 既定 | 説明 |
|------|----|------|------|
| `id` | string | — | **記録のキー**。並びを変えても変わらないよう番号を入れない（例: `blocks-l1-click-say`）。`blocks-l1-` は 11 のチャレンジが 1 つのレッスンだったころの名残で、レッスン 2・3 のチャレンジも `blocks-l1-…` のまま（記録を引き継ぐため変えない）。あとから足したチャレンジは、足したレッスンの id で始める（`blocks-l0-…`・`blocks-l2-chase`・`blocks-l3-catch`） |
| `number` | number | 並びから | レッスンの中で何個めか（表示用。課題バーの「3 / 4」）。`defineLesson` が並びから付ける |
| `name` | message | id から | チャレンジの名前 |
| `task` | message \| null | null | 課題の 1 行。全文では改行（`\n`）をそのまま出す（バーの 1 行ではつなぐ） |
| `image` | `{src, alt}` \| null | null | 課題の全文といっしょに出す画像（任意）。`src` は import した画像の URL、`alt` は message |
| `card` | `{category, main}` \| null | null | レッスン表のカード。`category` = 左の帯の色のなかま、`main` = そのチャレンジで覚えるメインのなかま（同じ数で並んだときの色）。どちらも `CATEGORIES` の値（`motion` / `looks` / `sound` / `events` / `control` / `sensing` / `operators` / `variables` / `lists` / `extensions`）。決め方は[`lesson-table.md`](lesson-table.md) の「カードの色」 |
| `goal` | 条件[] \| null | null | できた の判定。条件の配列で、全部を満たしたら「できた」（[`goal.md`](goal.md) の「できた の判定」）。null なら判定しない |
| `taskParts` | object[] \| null | null | 課題の文の言葉と、その条件の組（[`goal.md`](goal.md) の「課題の文の言葉ごとの、できた・まだ」）。あれば `goal` はこの条件から作るので、`goal` は書かない（両方を書くと `defineChallenge` がエラーにする） |
| `notYetSeconds` | number \| null | null | 動き続けるプログラムで、課題バーに［どこがまだ？］を出すまでの秒（`taskParts` のあるチャレンジ）。null なら 10 秒。答えのプログラムがそれより長くかかるチャレンジだけに書く |
| `allowedBlocks` | object \| null | null | パレットに出すブロック（deck と同じ形）。項目は opcode か、初期値を持つ `{opcode, fields, inputs}`（[`lesson-mode.md`](lesson-mode.md) の「パレットのブロックの初期値」） |
| `setup` | object \| null | null | 始めるときの準備。deck と同じ項目（`tab` / `rubyMode` / `extensions` / `rubyVersion`。`lib/lessons/apply-setup.js`）と甲子園の練習設定（`koshien`）に、作品の準備（`sprites` / `code` / `spriteCodes` / `stageCode`。`lib/lessons/challenge-start.js`）を足せる。[`lesson-mode.md`](lesson-mode.md) の「レッスンモード」の **setup** |
| `steps` | ヒント[] | [] | ヒント（下の表） |
| `code` | string \| `{ja, 'ja-Hira', en}` \| null | null | ヒントの最後の手段「プログラムを入れる」（Ruby。deck の `code` と同じ）。作品の中の名前が locale で変わるときは locale ごとに書く（下の「英語の UI でも使う（locale ごとの `code`）」） |
| `hideAnswer` | boolean \| null | null | このチャレンジだけ答え（`code`）を見せない（`true`）・見せる（`false`）。null はレッスン・コースに従う。下の「答えを見せないコース」 |
| `codeTarget` | `'stage'` \| null | null | `code` を入れる相手。null はいま編集中のスプライト。`'stage'` はステージのプログラムのチャレンジ（入れる前にステージをえらぶ） |
| `spriteCodes` | `{sprite, code}`[] | [] | `code` のほかに、名前で決めたスプライトに入れるプログラム（2 つのスプライトでやりとりするチャレンジ用）。`sprite` はライブラリのスプライトの名前。`code` は `code` と同じく locale ごとにも書ける。[`hints.md`](hints.md) の「最後の手段」 |
| `debug` | message[] | [] | うまく動かないときは |
| `activityDiagram` | boolean | false | 答えのプログラム（`code` と `spriteCodes`）から描くアクティビティ図を、課題の全文とヒントの 1 ページ目に出すか。答えが無いチャレンジでは true でも出さない。描き方は[`activity-diagram.md`](activity-diagram.md) の「アクティビティ図（答えから描く）」 |
| `partner` | object \| null | null | メッシュの練習相手の定義 `{name, buttons: [{label, set, broadcast}], replies: [{onBroadcast, set, broadcast}], watch}`（`set` = `{variable, value}` か、その配列。`watch` は任意で、パネルの「〜に届いた」に出す生徒の変数の名前の配列）。あればチャレンジ中に練習相手のパネルを出す（[`practice-partner.md`](practice-partner.md) の「メッシュの練習相手」）。図では相手のスイムレーンになる。無ければ自分のプログラムだけを描く |
| `quiz` | `{question, choices, answer, explanation}` \| null | null | ふりかえりのクイズ（3 択）。「できた！」の表示の中に出す（[`done.md`](done.md) の「ふりかえりのクイズ」）。`question` / `choices`（3 つ）/ `explanation` は message、`answer` は正解が `choices` の何番目か（0 から）。ふつうは `challengeQuiz(id, answer)` で書く |
| `partQuiz` | `{questions: [label \| {rubyLine, name}, ...], offerLessonSkip?: boolean}` \| null | null | 「どこでしょう？」のクイズ（[`quizzes.md`](quizzes.md) の「どこでしょう？のクイズ」）。`{rubyLine, name}` はルビータブの行を聞く問い（Ruby のコースの「読む」段・同じ節の「何行目でしょう？」）。`offerLessonSkip: true` なら、1 回もまちがえずに全部答えたとき「できた！」で次のレッスンへ進むこともえらべる。`label` は名前の札の名前（`lib/lessons/part-names.js` の `PART_NAMES`）。クイズのあいだは画面のクリックをクイズが受け、名前の札と「ガイド」のボタンは出さない。行を聞く問いのあいだは、聞いているプログラムのスプライト（チャレンジの `code` を入れたスプライト・`partQuizAnswerSprite`）を編集中にもどし、ほかのスプライト（ネズミなど）のプログラムが出ているあいだは行を押しても答え合わせしない（行の番号だけでは、どのスプライトの行か分からないため）。`validatePartQuiz` が形を確かめる |
| `readinessCheck` | `{questions: [{baseChallengeId, blocks, question, choices, answer, explanation}]}` \| null | null | じゅんびチェック（[`quizzes.md`](quizzes.md) の「じゅんびチェック」）。問いはふりかえりのクイズと同じ形に、土台のチャレンジ id と問いの上に描くブロック（`blocks`。ヒントの `blocks` と同じ Ruby・locale ごとにも書ける）を足したもの。ふつうは `readinessQuestion(checkId, baseChallengeId, answer, blocks)` で書く。文言の id は `gui.lessons.challenge.<checkId>.<baseChallengeId>.question` / `.choice1`〜`3` / `.explanation`。`validateReadinessCheck` が形を確かめる |
| `mode` | `'readDiagram'` \| null | null | チャレンジの形。null = ふつう。`'readDiagram'` = **読んで作る**（説明とアクティビティ図だけで指示する）。図を必ず出し（`activityDiagram` は true になる）、ヒントを 3 ページ（図と説明 → 試す → 答えを見る）に置き換える（`steps` は使わない）。最後の手段のページ（「正解のプログラムを確認する」）は付かない。答えは `code`。[`activity-diagram.md`](activity-diagram.md) の「読んで作るチャレンジ」 |
| `explanation` | message \| null | null | 読んで作るチャレンジのヒントの 1 ページ目の説明。無ければ `task` を出す |
| `wrongPlaceTip` | `{click: 'codeArea', blocks: [opcode], message}` \| null | null | まちがった場所での操作に**すぐ出す一言**。そのブロックを**スクリプトエリアで押した**ら、ヒントの吹き出しの文言の上に `message` を出す（小さくしていたら吹き出しを出す。ページが変わる・パレットで押すと消える）。判定は `lib/lessons/hint-advance.js` の `isWrongPlaceClick`、パレットかスクリプトエリアかは「できた」の `trigger: {click}` と同じ `describeThread`（`goal-monitor.js`）で分ける。いまは 0-3 だけ |

ヒント（`steps` の要素）。deck の step と同じ `title` を文言にし、吹き出しのための項目を足す。
省いた項目は `defineChallenge` が既定値で埋める。

| 項目 | 型 | 既定 | 説明 |
|------|----|------|------|
| `title` | message \| null | null | 吹き出しの文言 |
| `target` | string \| null | null | 指す場所（`lib/lessons/hint-targets.js` の `HINT_TARGETS`）: `palette`（ブロックパレット）・`code-area`（スクリプトエリア）・`stage`（ステージ）・`sprite-list`（スプライトペイン）・`sounds-tab`（音タブ）・`costumes-tab`（コスチュームタブ）・`backdrop`（背景を選ぶ）・`extension-button`（拡張機能のボタン）・`green-flag`（緑の旗）・`stop-button`（停止ボタン）・`code-tab`（コードタブ）・`ruby-tab`（ルビータブ）・`task-bar`（課題バー）・`hint-button`（課題バーの「ヒント」）・`practice-partner`（メッシュの練習相手のパネル。閉じているときは小さな「練習相手」のボタン）・`practice-game`（スモウルビー甲子園の右の列の練習ゲーム。出しているあいだステージは隠れるので、ステージの代わりに指す）・`role-picker`（課題バーの役のボタン。役のあるチャレンジの「役を決めよう」のページ）・`ruby-editor`（ルビータブのエディタ）・`ruby-toolbar`（ルビータブのツールバー）・`keyboard`（場所の無いもの。画面の左下に出す。スマホでは真ん中）。ルビータブの 2 つは、周りを暗くせずに黄色の輪で指す（[`hints.md`](hints.md) の「ヒントの吹き出し」） |
| `focus` | object \| null | null | `target` の場所の中の、**押すもの 1 つ**（`lib/lessons/hint-targets.js` の `HINT_FOCUS`）。見つかればそれを指して照らし、見つからなければ `target` の場所を指す（何も指さない・落ちる、はしない）。`{kind: 'paletteBlock', opcode, category}`（ブロックパレットのブロック。パレットの見えている範囲に無ければ、左のなかまのボタン `category` を指す）・`{kind: 'codeBlock', opcode}`（スクリプトエリアのブロック 1 つ。下につながったブロックは入れない）・`{kind: 'codeField', opcode, shadow}`（そのブロックの白いところ・▼。`shadow` は入れてある影のブロックの opcode。数は `math_number`、▼ は `motion_goto_menu` など）・`{kind: 'stageSprite'}`（ステージのいま選んでいるスプライト。DOM が無いので描画の位置から求める）・`{kind: 'costume', number}`（コスチュームタブの一覧の n 番目の絵）・`{kind: 'soundPlay'}`（音タブの再生ボタン）・`{kind: 'costumeAdd'}`（コスチュームタブの左下の、コスチュームを選ぶボタン）・`{kind: 'spriteAdd'}` / `{kind: 'backdropAdd'}`（スプライトを選ぶボタン・背景を選ぶボタン）・`{kind: 'rubyLine', line}`（ルビータブのエディタの `line` 行目〈1 から〉の文の部分。字下げのあとから行の終わりまで。見えていない行ならエディタを指す。DOM の要素ではないので `advanceOn` の `focusClicked` には使えない）・`{kind: 'rubyRun'}`（ルビータブのツールバーの ▶）・`{kind: 'rubyCommandList'}`（ルビータブのツールバーの「命令一覧」のスイッチ。スイッチは命令一覧のあるタブにだけ出る。ルビータブに命令一覧が入るまでは見つからず、`target` を指す） |
| `blocks` | string \| `{ja, 'ja-Hira', en}` \| null | null | 吹き出しに描くブロック（Ruby。`code` と同じ変換でブロックにする）。`code` と同じく locale ごとにも書ける |
| `ruby` | string \| `{ja, 'ja-Hira', en}` \| null | null | 吹き出しで、ブロックの絵の右に並べて見せる Ruby の文（Ruby のコース。ブロックと Ruby を見比べる）。字下げを残して 1 行ずつ出す。`blocks` が無いページでは Ruby だけを出す。`code` と同じく locale ごとにも書ける |
| `spotlight` | boolean | false | はじめて開いたチャレンジだけ（レッスン 0 は開くたびに）、周りを暗くして `target`（`focus` が見つかればそれ）を照らす |
| `advanceOn` | object \| null | null | そのページの操作ができたら自分で次のページへ進む（レッスンが `autoAdvanceHints` のときだけ）。1 つだけ書く: `{click: 'palette', block}`（パレットのそのブロックを押した）・`{placed: opcode}`（スクリプトエリアに置いた）・`{together: [opcode, ...]}`（1 つのスクリプトにつながった）・`{tab}`（そのタブを開いた）・`{costume: n}`（n 番目の絵になった）・`{spriteAdded: true}`・`{backdropChanged: true}`・`{field: {opcode, input, ne}}`（入れるところの値が `ne` でなくなった）・`{focusClicked: true}`（`focus` を押した）。無いページは今までどおり「進める」で進む |
| `alsoTarget` | string \| null | null | `target` のほかに**もう 1 か所、押す場所**（`HINT_TARGETS`）。スプライトをえらんでからパレットのブロックを使うページに付ける。吹き出しはスクリプトエリアの右下に出し、照らすときは両方に輪を付ける（[`hints.md`](hints.md) の「グループで決めた置き場所」） |
| `noPalette` | boolean | false | **パレットを使わないページ**か（入れてあるスクリプトを読む・直すだけ）。スクリプトエリアの全体を指すページだけに付ける。スマホで、吹き出しがステージをふさがない代わりにパレットの上に出てよい印（[`hints.md`](hints.md) の「ヒントの吹き出し」） |

`steps` の後ろには、`debug` か `code` があれば**最後の手段のページ**（「うまく動かないときは」と「プログラムを入れる」）が
1 つ付く（`getCurrentHint` の `count` はこのページを含む）。

#### 飛ばすページ（`kind`）

要らないページは出さない（`lib/lessons/hint-pages.js`）。つながっているかで決まる。

| ページ | `kind` | 飛ばすとき |
|---|---|---|
| 「メッシュにつなごう」（共通の `connectStep`） | `connect` | メッシュに**つながっている** |
| 「役を決めよう」（`roleStep`） | `role` | メッシュに**つながっていない**（ひとり）。「つなごう」のページを出したあとも、つながるまでは飛ばす |

- 飛ばしたページは、「ヒント n/N」の番号にも総数にも入れず（小さくした札も同じ）、「もどる」でも出さない。
- **いま読んでいるページは、つながった・切れた瞬間に消さない・変えない**。次か前のページへ移ったあとで飛ばす
  （前のページの増え減りで、番号と総数だけが変わることはある）。
- この文書の「N ページ目」は、飛ばすページも数えた番号（`steps` の順）。画面の「ヒント n/N」の n とは違うことがある。
- ページが変わったかは `stepIndex`（`steps` の番号）で見る。`index`（画面の番号）は、同じページでも変わり、ちがうページでも同じことがある。
- つながっているかは `containers/lesson-mode.jsx` が VM のイベントから Redux の `meshConnected` に入れる。画面の中だけの状態で、
  保存せず、サーバーにも送らない。つないでいる途中・切れた・エラーは「つながっていない」。
- つなぎ方を書くページを足すときは、`kind: CONNECT_STEP_KIND` を付ける（`courses.test.js` が見る）。

#### 答えを見せないコース（`hideAnswer`）

先生が「答えは見せず、ヒントだけ」と決めたコースでは、`defineCourse` に `hideAnswer: true` を書く。そのコースでは
`getCurrentHint` の `code` が `null` になり、最後の手段のページに「正解のプログラムを確認する」が出ない
（`debug` が無いチャレンジでは、最後の手段のページそのものが付かない）。ヒントのページと「うまく動かないときは」は今までどおり出す。
`code` はアクティビティ図・前の段の答え（`setup.code`）などほかの用途に残すので、消さずに書いておく。

どれに従うかは、チャレンジ → レッスン → コースの順に、`hideAnswer` が書いてある（`true` か `false`）いちばん近いもの
（`courses.js` の `isAnswerHidden`）。コースで見せないことにして、あるレッスン・チャレンジだけ見せる（`false`）こともできる。
いまは「スモウルビー甲子園にちょうせん」と「スモウルビー甲子園にちょうせん（Ruby）」の 2 つのコースが `true`。

記録（[`state.md`](state.md) の「記録の形」）は **できたチャレンジだけ**を持つ。「はじめて開いたか」（`spotlight` の判定）は
記録には入れず、**`smalruby:lessonSpotlightSeen`**（`lib/lessons/spotlight-seen.js`。チャレンジ id → 開いた日時）に
残す。チャレンジを開いた時点でそのチャレンジを「見た」と記録し、開いているあいだは照らし続ける。2 回目からは
吹き出しだけ。「できた」の有無は見ない（できていなくても 2 回目は照らさない。別のチャレンジは、それをはじめて
開くときに照らす）。

文言の message id の付け方: `gui.lessons.course.<id>.name`・`gui.lessons.lesson.<id>.name`・
`gui.lessons.challenge.<id>.name`。`task` / `steps[].title` / `debug[]` / `quiz` も
同じ `gui.lessons.` の下に置き（`quiz` は `gui.lessons.challenge.<id>.quiz.question` / `.quiz.choice1`〜`3` /
`.quiz.explanation`。`challengeQuiz` がこの id で作る）、3 locale（en / ja / ja-Hira）にそろえる（テストが解決できることを確かめる）。

`defineCourse` / `defineLesson` / `defineChallenge` は export してあるので、コースやレッスンが増えて
ファイルを分けるときも同じ形で定義できる。

### 英語の UI でも使う（locale ごとの `code`）

コースは日本語の UI だけでなく、**英語の UI（en）でも使える**（英語の生徒もいるため）。文言は 3 locale
（ja / ja-Hira / en）にそろえ、作品の中の名前に依存する Ruby（`code`・`spriteCodes[].code`・ヒントの `blocks`）は
locale ごとに書ける:

```js
code: {
    ja: 'when_key_pressed("space") do\n  play_until_done("ニャー")\nend\n',
    'ja-Hira': 'when_key_pressed("space") do\n  play_until_done("Meow")\nend\n',
    en: 'when_key_pressed("space") do\n  play_until_done("Meow")\nend\n',
},
```

- 文字列はそのまま全 locale で使う。オブジェクトはいまの UI の locale（`intl.locale`）のものを使い、キーが
  無い locale は **en**、en も無ければ **ja** に戻る（`courses.js` の `localizeCode`）。ja-Hira を ja と同じに
  したいときも、en に戻らないよう **ja-Hira のキーを省かずに書く**。
- 新しい作品の名前は作品を作ったときの locale で決まる。ネコの音は ja が「ニャー」、en と ja-Hira が "Meow"
  （scratch-l10n に ja-Hira の訳が無い）。スプライト名（「スプライト1」/ "Sprite1"）・コスチューム名・背景名も
  locale で変わるので、`code` で名前を使うときは locale ごとに書く（いまのレッスン 1 で名前を使うのはチャレンジ 1 の
  ネコの音だけ。スプライトは名前でなく「`spriteCodes` に名前の無い最初のスプライト」で探す）。ライブラリの名前
  （"Canyon" / "Arctic" / "Penguin"）は locale で変わらない。
- **「プログラムを入れる」は作品に合う組を探す**: いまの locale の `code`（と `spriteCodes`）を音・背景の確かめ込みで
  試し、作品に合わない（日本語の作品を英語の UI で開いた、先生が配った日本語の作品を英語の生徒が開いた等）ときは、
  ほかの locale の組を順に試して、合った組を入れる（`challengeCodeCandidates`）。試すのは変換だけで、作品に
  入れるのは選んだ 1 組だけ。どれも合わなければ、わけのいちばん少ない組（同じならいまの locale の組）のわけを出す
  （背景「Canyon」をまだ足していない等。日本語の作品を英語の UI で開いたときに、作品に無い "Meow" を探させない）。
- セリフ・変数名・リスト名は、その locale の課題とヒントの文言に合わせる。レッスン 1 では en の課題が
  "Hello!" / "That tickles!" / "Touch me" / "What's your name?" / " seconds" / "Correct" / "Wrong" と書くので en の
  `code` もそれを言う。
- **子どもが作る名前は en では英語**（Ruby の変数名に使える小文字の英語）。英語の生徒に日本語を入力させないため。
  en の課題・ヒント・`code`（とヒントの `blocks`）は次の名前を使い、ja / ja-Hira は日本語の名前のまま:

  | チャレンジ | ja | ja-Hira | en |
  |---|---|---|---|
  | 8 変数 | 回数 | かいすう | `count` |
  | 9 メッセージ / セリフ | あいさつ / やあ！ | あいさつ / やあ！ | `hello` / "Hi!" |
  | 10 しゃべることば | ボタンが押されました | ボタンがおされました | "The button was clicked" |
  | 11 リスト / 質問 | トーク / メッセージは？ | トーク / メッセージは？ | `talk` / "Message?" |

  ja-Hira はほかにヒントのとおり「せいかいです」・「びょうでした」。
- **`goal` は全 locale の `code` が言うものを許す**: 名前は配列（`['回数', 'かいすう', 'count']` / `['トーク', 'talk']`）、
  言う文字は RegExp（チャレンジ 7 の `/^(正解です|せいかいです|correct)$/i` と `/^(ちがいます|wrong)$/i`）。
  9〜10 の判定はメッセージ名・ことばを見ない。
- **locale をまたいだ作品**（日本語の UI で「回数」を作った作品を英語の UI で開いた、先生が日本語で配った作品を
  英語の生徒が開いた等）: 判定はどの locale の名前でも通る。同じ判定に複数の名前の変数・リストがある（「回数」と
  `count` の両方がある）ときは、どれか 1 つが条件に合えばよい（`goal.js` の `findVariables`）。「プログラムを入れる」は
  いまの UI の locale の名前で入れる（変数・リストは変換で足されるので作品に合わないことはない。英語の UI なら `$count`
  が新しく作られ、子どもが作った「回数」はそのまま残る）。名前を作品に合わせて読みかえることはしない。
- ja-Hira の新しい作品のネコの音は "Meow" なので、ja-Hira のチャレンジ 1 の課題は「ネコが「Meow」（ニャー）とないたあと」と
  書く（ブロックの ▼ に出る名前と合わせる）。
- テスト: `courses.test.js` が全チャレンジの `code` を ja / ja-Hira / en それぞれの新しい作品の名前で（音・背景の
  確かめ込みで）ブロックに変換できることを確かめる。`challenge-goals-per-locale-*.test.js` は、その `code` を
  それぞれの locale の新しい作品に入れて本物の VM で動かし、課題の操作（キー・クリック・答えの入力）をすると
  `goal` を満たす（「できた」になる）ことを、全チャレンジ × 3 locale で確かめる。integration は `smalruby-lessons-en.test.js`（en で
  チャレンジ 1・8・9 を開いて「プログラムを入れる」→ 操作 →「できた」）。

コース「きょうからプログラマー」の 13 のチャレンジは、どれも中身（課題・パレット・ヒント・判定・Ruby）が
入っている（[`course-programmer.md`](course-programmer.md) の「コース「きょうからプログラマー」のチャレンジ」）。

### 小学生向けのコースの標準課題（指導案）

小学生向けのコース（書籍『小学生から楽しむ きらきら Ruby プログラミング』の各章への入り口）の標準課題は、
**ワークシートではなく指導案**にする。小学校ではワークシート（印刷物）をほとんど使わず、先生はコンピュータだけで授業を進めるため。
児童の画面の流れ（何を作るか・ヒント）はレッスンが受け持ち、指導案には先生が授業を進めるのに要ること
（ねらい・授業展開 45 分・評価とルーブリック・教科とのつながり）だけを書く。

- 置き場: 原本（HTML）は `assignments/src/es-lesson-plan/`。雛形は `template.html`、見本は第 5 章（算数・小学 5 年）の
  `math5-polygon.html`。各コースの指導案: 第 2 章（音楽・小学 3 年）の `music3-rhythm.html`・第 3 章（社会・小学 4 年）の `social4-region.html`。PDF は同じ場所の `render.mjs` で作る（手順は `assignments/src/README.md`）。
- 各コースの指導案は、雛形を写して、それぞれのコースの Issue で作る。公開（`assignments/<課題の ID>/` に置く）は、
  コースができてレッスンの ID が決まってから行う。
- ルーブリック: **S** = 必須 3 つ＋発展 2 つ／**A** = 必須 3 つ（本時の目標）／**B** = 必須の 1〜2 つ／**C（支援）** = まだ 1 つもできていない。
  見取りはレッスン表の ✓ とクラス管理の進み具合。
- 発展のチャレンジ（4・5）のための時間は取らない。授業展開の留意点に「早くできた子は、発展のチャレンジへ進むよう伝える」と書くだけにする。
- 書籍の指導案の文は写さない（項目の形だけを参考にする）。参考には書名と章名だけを書く。
