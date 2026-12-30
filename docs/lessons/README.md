# レッスン（コース › レッスン › チャレンジ）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

## 概要

スモウルビーの独自のチュートリアル（いまは上流のチュートリアルに戻した。`docs/tutorial/`）の役目を、**コース › レッスン › チャレンジ** の形に作り直した機能。
探すための一覧ではなく、「何をやって、何ができるようになったか」が見えるレッスンにして、先生の
説明がなくてもスモウルビーでのプログラミングのやり方が身につくようにする。

**設計の方針（決まったこと・入れないと決めたこと・その理由）は [`design.md`](design.md)**。コースやチャレンジを足す・画面を直すときは、先にそちらを読む。

このドキュメントは仕組みの全体像（データの形・記録の形・状態・レッスン表・レッスンモード・主要ファイル）をまとめる。
ヒントの吹き出しと判定は、それぞれの実装に合わせて追記する。

Ruby のコース（ルビータブのレッスン）は、R1「きょうからプログラマー（Ruby）」のレッスン 0〜4 と、R2「正多角形をかこう（Ruby）」のレッスン 1〜3 と、R3「ちほうクイズをつくろう（Ruby）」のレッスン 1〜2 と、R4「リズムをつくろう（Ruby）」のレッスン 1〜2 と、R5「キャッチゲームをつくろう（Ruby）」のレッスン 1〜2 がある（下の「コース「きょうからプログラマー（Ruby）」のチャレンジ」「コース「正多角形をかこう（Ruby）」のチャレンジ」「コース「ちほうクイズをつくろう（Ruby）」のチャレンジ」「コース「リズムをつくろう（Ruby）」のチャレンジ」「コース「キャッチゲームをつくろう（Ruby）」のチャレンジ」）。画面の案と人間と決めたことは [`design.md`](design.md) の
「Ruby のコース（ルビータブのレッスン）」。レッスンのあいだは、ルビータブに命令一覧（チャレンジの `allowedBlocks` で絞った Ruby の命令）が出る
（同じ節の「ルビータブの命令一覧（レッスンのあいだ）」）。
Ruby を書きはじめた子のための手がかり（全角の「、」「。」の自動置換・`end` の無い `do` / `if` の行を指すエラー）は、
レッスンのあいだに限らずルビータブでいつも効く（同じ節の「子ども向けのまちがいの手がかり」）。

日本語のコース（日本語タブのレッスン）は、高校の情報Ⅰのコース H1「順に・もし・くり返し」がある（下の「コース「順に・もし・くり返し」のチャレンジ」）。設計は [`design.md`](design.md) の「情報Ⅰのコース（日本語タブのレッスン）」。

## ユーザーストーリー

- **はじめてスモウルビーを使う子**として、先生がいなくても、順番にやれば基本の操作が身につくようにしたい
- **学習者**として、どのチャレンジができたか・何ができるようになったかを見たい
- **先生**として、授業の前に生徒がやっていた分も、あとでクラスの課題に引き継ぎたい

## 階層

| 階層 | 説明 | 例 |
|------|------|----|
| 言語 | ブロック／Ruby／日本語（DNCL）。言語の中にコースが並ぶ | `blocks` |
| コース | レッスンの並び。コースのチャレンジが全部できると、レッスン表のコース名の前に ✓ が付く | 「きょうからプログラマー」 |
| レッスン | チャレンジの並び | レッスン 1「うごかしてみよう」（4 個）・2「えらんで たずねよう」（3 個）・3「おぼえて つたえよう」（4 個） |
| チャレンジ | いまの deck 1 本に当たる。毎回、新しい作品から始める | 「押したら話そう」 |

段 1 には**「できること」が無い**。レッスンやコースの「全部できた」（✓・「できた！」の場面）は、そのレッスンの
**必須のチャレンジ**が全部できたとき（テーマを選ぶレッスンだけは、決めた数できたとき。下の「レッスン」の `checkCount`）。
チャレンジは既定では必須で、新しいコースは一部を**発展**（`advanced: true`）にする（下の「必須と発展」）。
先生が課題で必須（★）にするチャレンジは、段 2 でクラス管理の「レッスンの課題」の側に持つ。
「できること」はバッジなどを考えるときにあらためて作る。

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
| `baseChallenges` | string[] | コースの土台のチャレンジ id（始める前にできていてほしいことを教えるチャレンジ。ほかのコースのものでもよい）。じゅんびチェック（下の「じゅんびチェック」）はこの 1 つに 1 問ずつ聞く。書いていなければ `[]` |
| `category` | `basics` \| `sound-and-shapes` \| `apps-and-games` \| `hardware` | カテゴリ（`COURSE_CATEGORIES`。作るものの種類）。レッスン表は、言語の中でこの見出しで区切る（下の「レッスン表」）。書いていなければ `null` |
| `audience` | `{grades: [n, m], subject}` | 対象。`grades` は学年の範囲を**通しの数**で（小 1 = 1 〜 小 6 = 6、中 1 = 7 〜 中 3 = 9、高 1 = 10 〜 高 3 = 12。はじめ ≦ おわり）、`subject` は教科（`SUBJECTS`: `general`（各教科）/ `math` / `music` / `social-studies` / `science` / `class-activities`（学級活動）/ `technology` / `informatics`）。コース名の横の「教科・学年」の印と、クラス管理の絞り込みに使う。書いていなければ `null`（印を出さない） |
| `hideAnswer` | boolean | **答えを見せない**コースか。`true` なら、ヒントの最後の手段のページに「正解のプログラムを確認する」（`code` を作品に入れる）を出さない（ヒントと「うまく動かないときは」は出す）。レッスン・チャレンジの `hideAnswer` で上書きできる（下の「答えを見せないコース」）。**書いていなければ見せる**（`false`）。甲子園の 2 つのコースだけ `true` |
| `setup` | object | コースのどのチャレンジにも当てる setup（`lib/lessons/challenge-setup.js`）。言語の既定（ブロックはコードタブ・Ruby はルビータブと Ruby モードと version 2・日本語は日本語タブ）を上書きし、チャレンジの `setup` に上書きされる。Ruby のコースのふりがなモード（`{rubyMode: 'furigana'}`・下の「Ruby のコースはふりがなモードを前提にする」）に使う。書いていなければ `null` |
| `materials` | `{id, kind, url, editions?}[]` | 関連する教材（下の「関連する教材」）。`kind` は `MATERIAL_KINDS`（`book` 書籍 / `textbook` 教科書会社のページ / `worksheet` スモウルビーのワークシート）、`url` は `https://` のリンクか `null`（リンクなし）。`editions`（任意）は標準課題の新しい年度版（`{from, url}[]`。`from` の 0 時（日本時間）から `url` の代わりに開く）。題名と一言は `gui.lessons.material.<id>.title` / `.note`（`defineCourse` が message descriptor にして `title` / `note` に入れる）。「できた！」で使う短い題名と短い一言は任意で `.shortTitle` / `.shortNote`（`shortTitle` / `shortNote`。無ければ `null`）。書いていなければ `[]`（出さない） |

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
| 日本語タブをたんけんしよう（言語は日本語・情報Ⅰ H0） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| 順に・もし・くり返し（言語は日本語） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| 配列で合計・平均・最大・最小（言語は日本語） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| 関数で整理し、テストで確かめる（言語は日本語） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| 乱数でシミュレーションしよう（言語は日本語・情報Ⅰ H5） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| リストでデータを探して整理しよう（言語は日本語・情報Ⅰ H6） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| AI に頼んで作り、確かめて直そう（言語は日本語・情報Ⅰ H7） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| AI の認識を使ってみよう（言語は日本語・情報Ⅰ H8） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| 甲子園の AI をつくろう（言語は日本語・情報Ⅰ H9） | アプリ・ゲーム | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| 計測データを読み取り、関係を調べよう（言語は日本語・情報Ⅰ H10） | きほん | `{grades: [10, 10], subject: 'informatics'}` | 情報・高校 1 年生 |
| スモウルビー甲子園にちょうせん（Ruby）（言語は Ruby） | アプリ・ゲーム | `{grades: [5, 12], subject: 'general'}` | 各教科・小学 5 年生〜 |

カテゴリは **きほん／音と図形／アプリ・ゲーム／ハードウェア** の 4 つで、この順に見出しを並べる（`COURSE_CATEGORY_ORDER`）。
「小学生」のような対象ではくくらない（スモウルビーが幼いと思われないように）。小学生向けであることは、クラス管理でレッスンを
選ぶときに対象で伝える（コースの一覧の「対象: すべて／小 3〜4／小 5〜6／中学／高校」とカテゴリのチップ・行の「教科・学年」と機材。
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
| `allowDnclMode` | boolean | レッスンのあいだ Ruby タブを日本語モードに切りかえてよいか。**書いていなければ不可**（`false`）。下の「日本語モードの切りかえ」 |
| `showPartNames` | boolean | チャレンジを開いたときから画面の部分の名前の札を出しておくか（下の「名前の札」。課題バーの「ガイド」で消せる）。**書いていなければ出さない**（`false`）。画面の部分の名前を覚えるレッスン 0 で使う |
| `autoAdvanceHints` | boolean | ヒントのページの操作ができたら、吹き出しが**自分で次のページへ進む**か（ヒントの `advanceOn`・下の「ヒントの吹き出し」の「自分で次へ進む」）。**書いていなければ進まない**（`false`。「進める」で進む）。レッスン 0 だけ `true` |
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
- 将来の日本語のレッスン（DNCL のコース）は `allowDnclMode: true` にし、パレットの絞り込みは日本語モードの
  絞り込みと重ねても使うブロックが残るように `allowedBlocks` を決める。
- 日本語のコースでも、日本語で書けないブロック（TM2Scratch など）を使うチャレンジは、`setup` を
  `{tab: 'code', rubyMode: null, …}` にしてコードタブで始め、レッスンの `allowDnclMode` は書かない（不可のまま）。
  そのチャレンジの［プログラムを入れる］は、日本語タブではなくコードタブを開く（`challenge-setup.js` の `insertLanguageFor`）。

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
| `card` | `{category, main}` \| null | null | レッスン表のカード。`category` = 左の帯の色のなかま、`main` = そのチャレンジで覚えるメインのなかま（同じ数で並んだときの色）。どちらも `CATEGORIES` の値（`motion` / `looks` / `sound` / `events` / `control` / `sensing` / `operators` / `variables` / `lists` / `extensions`）。決め方は下の「カードの色」 |
| `goal` | 条件[] \| null | null | できた の判定。条件の配列で、全部を満たしたら「できた」（下の「できた の判定」）。null なら判定しない |
| `allowedBlocks` | object \| null | null | パレットに出すブロック（deck と同じ形）。項目は opcode か、初期値を持つ `{opcode, fields, inputs}`（下の「パレットのブロックの初期値」） |
| `setup` | object \| null | null | 始めるときの準備。deck と同じ項目（`tab` / `rubyMode` / `extensions` / `rubyVersion`。`lib/lessons/apply-setup.js`）と甲子園の練習設定（`koshien`）に、作品の準備（`sprites` / `code` / `spriteCodes` / `stageCode`。`lib/lessons/challenge-start.js`）を足せる。下の「レッスンモード」の **setup** |
| `steps` | ヒント[] | [] | ヒント（下の表） |
| `code` | string \| `{ja, 'ja-Hira', en}` \| null | null | ヒントの最後の手段「プログラムを入れる」（Ruby。deck の `code` と同じ）。作品の中の名前が locale で変わるときは locale ごとに書く（下の「英語の UI でも使う（locale ごとの `code`）」） |
| `hideAnswer` | boolean \| null | null | このチャレンジだけ答え（`code`）を見せない（`true`）・見せる（`false`）。null はレッスン・コースに従う。下の「答えを見せないコース」 |
| `codeTarget` | `'stage'` \| null | null | `code` を入れる相手。null はいま編集中のスプライト。`'stage'` はステージのプログラムのチャレンジ（入れる前にステージをえらぶ） |
| `spriteCodes` | `{sprite, code}`[] | [] | `code` のほかに、名前で決めたスプライトに入れるプログラム（2 つのスプライトでやりとりするチャレンジ用）。`sprite` はライブラリのスプライトの名前。`code` は `code` と同じく locale ごとにも書ける。下の「最後の手段」 |
| `debug` | message[] | [] | うまく動かないときは |
| `activityDiagram` | boolean | false | 答えのプログラム（`code` と `spriteCodes`）から描くアクティビティ図を、課題の全文とヒントの 1 ページ目に出すか。答えが無いチャレンジでは true でも出さない。描き方は下の「アクティビティ図（答えから描く）」 |
| `partner` | object \| null | null | メッシュの練習相手の定義 `{name, buttons: [{label, set, broadcast}], replies: [{onBroadcast, set, broadcast}], watch}`（`set` = `{variable, value}` か、その配列。`watch` は任意で、パネルの「〜に届いた」に出す生徒の変数の名前の配列）。あればチャレンジ中に練習相手のパネルを出す（下の「メッシュの練習相手」）。図では相手のスイムレーンになる。無ければ自分のプログラムだけを描く |
| `quiz` | `{question, choices, answer, explanation}` \| null | null | ふりかえりのクイズ（3 択）。「できた！」の表示の中に出す（下の「ふりかえりのクイズ」）。`question` / `choices`（3 つ）/ `explanation` は message、`answer` は正解が `choices` の何番目か（0 から）。ふつうは `challengeQuiz(id, answer)` で書く |
| `partQuiz` | `{questions: [label \| {rubyLine, name}, ...], offerLessonSkip?: boolean}` \| null | null | 「どこでしょう？」のクイズ（下の「どこでしょう？のクイズ」）。`{rubyLine, name}` はルビータブの行を聞く問い（Ruby のコースの「読む」段・同じ節の「何行目でしょう？」）。`offerLessonSkip: true` なら、1 回もまちがえずに全部答えたとき「できた！」で次のレッスンへ進むこともえらべる。`label` は名前の札の名前（`lib/lessons/part-names.js` の `PART_NAMES`）。クイズのあいだは画面のクリックをクイズが受け、名前の札と「ガイド」のボタンは出さない。行を聞く問いのあいだは、聞いているプログラムのスプライト（チャレンジの `code` を入れたスプライト・`partQuizAnswerSprite`）を編集中にもどし、ほかのスプライト（ネズミなど）のプログラムが出ているあいだは行を押しても答え合わせしない（行の番号だけでは、どのスプライトの行か分からないため）。`validatePartQuiz` が形を確かめる |
| `readinessCheck` | `{questions: [{baseChallengeId, blocks, question, choices, answer, explanation}]}` \| null | null | じゅんびチェック（下の「じゅんびチェック」）。問いはふりかえりのクイズと同じ形に、土台のチャレンジ id と問いの上に描くブロック（`blocks`。ヒントの `blocks` と同じ Ruby・locale ごとにも書ける）を足したもの。ふつうは `readinessQuestion(checkId, baseChallengeId, answer, blocks)` で書く。文言の id は `gui.lessons.challenge.<checkId>.<baseChallengeId>.question` / `.choice1`〜`3` / `.explanation`。`validateReadinessCheck` が形を確かめる |
| `mode` | `'readDiagram'` \| null | null | チャレンジの形。null = ふつう。`'readDiagram'` = **読んで作る**（説明とアクティビティ図だけで指示する）。図を必ず出し（`activityDiagram` は true になる）、ヒントを 3 ページ（図と説明 → 試す → 答えを見る）に置き換える（`steps` は使わない）。最後の手段のページ（「正解のプログラムを確認する」）は付かない。答えは `code`。下の「読んで作るチャレンジ」 |
| `explanation` | message \| null | null | 読んで作るチャレンジのヒントの 1 ページ目の説明。無ければ `task` を出す |
| `wrongPlaceTip` | `{click: 'codeArea', blocks: [opcode], message}` \| null | null | まちがった場所での操作に**すぐ出す一言**。そのブロックを**スクリプトエリアで押した**ら、ヒントの吹き出しの文言の上に `message` を出す（小さくしていたら吹き出しを出す。ページが変わる・パレットで押すと消える）。判定は `lib/lessons/hint-advance.js` の `isWrongPlaceClick`、パレットかスクリプトエリアかは「できた」の `trigger: {click}` と同じ `describeThread`（`goal-monitor.js`）で分ける。いまは 0-3 だけ |

ヒント（`steps` の要素）。deck の step と同じ `title` を文言にし、吹き出しのための項目を足す。
省いた項目は `defineChallenge` が既定値で埋める。

| 項目 | 型 | 既定 | 説明 |
|------|----|------|------|
| `title` | message \| null | null | 吹き出しの文言 |
| `target` | string \| null | null | 指す場所（`lib/lessons/hint-targets.js` の `HINT_TARGETS`）: `palette`（ブロックパレット）・`code-area`（スクリプトエリア）・`stage`（ステージ）・`sprite-list`（スプライトペイン）・`sounds-tab`（音タブ）・`costumes-tab`（コスチュームタブ）・`backdrop`（背景を選ぶ）・`extension-button`（拡張機能のボタン）・`green-flag`（緑の旗）・`stop-button`（停止ボタン）・`code-tab`（コードタブ）・`ruby-tab`（ルビータブ）・`japanese-tab`（日本語タブ。日本語のコース）・`task-bar`（課題バー）・`hint-button`（課題バーの「ヒント」）・`practice-partner`（メッシュの練習相手のパネル。閉じているときは小さな「練習相手」のボタン）・`practice-game`（スモウルビー甲子園の右の列の練習ゲーム。出しているあいだステージは隠れるので、ステージの代わりに指す）・`role-picker`（課題バーの役のボタン。役のあるチャレンジの「役を決めよう」のページ）・`ruby-editor`（ルビータブのエディタ）・`ruby-toolbar`（ルビータブのツールバー）・`genai`（「生成AI に相談」。開いたパネルを先に探し、閉じているときは顔と「AI に相談」の吹き出しの行〈`genai-face-row`〉。顔は生成AI を使うクラスの生徒にだけ出るので、出ていなければ画面の真ん中に出す。パネルは吹き出しで隠さない）・`keyboard`（場所の無いもの。画面の左下に出す。スマホでは真ん中）。ルビータブの 2 つは、周りを暗くせずに黄色の輪で指す（下の「ヒントの吹き出し」） |
| `focus` | object \| null | null | `target` の場所の中の、**押すもの 1 つ**（`lib/lessons/hint-targets.js` の `HINT_FOCUS`）。見つかればそれを指して照らし、見つからなければ `target` の場所を指す（何も指さない・落ちる、はしない）。`{kind: 'paletteBlock', opcode, category}`（ブロックパレットのブロック。パレットの見えている範囲に無ければ、左のなかまのボタン `category` を指す）・`{kind: 'codeBlock', opcode}`（スクリプトエリアのブロック 1 つ。下につながったブロックは入れない）・`{kind: 'codeField', opcode, shadow}`（そのブロックの白いところ・▼。`shadow` は入れてある影のブロックの opcode。数は `math_number`、▼ は `motion_goto_menu` など）・`{kind: 'stageSprite'}`（ステージのいま選んでいるスプライト。DOM が無いので描画の位置から求める）・`{kind: 'costume', number}`（コスチュームタブの一覧の n 番目の絵）・`{kind: 'soundPlay'}`（音タブの再生ボタン）・`{kind: 'spriteAdd'}` / `{kind: 'backdropAdd'}`（スプライトを選ぶボタン・背景を選ぶボタン）・`{kind: 'rubyLine', line}`（ルビータブのエディタの `line` 行目〈1 から〉の文の部分。字下げのあとから行の終わりまで。見えていない行ならエディタを指す。DOM の要素ではないので `advanceOn` の `focusClicked` には使えない）・`{kind: 'rubyRun'}`（ルビータブのツールバーの ▶）・`{kind: 'rubyCommandList'}`（ルビータブのツールバーの「命令一覧」のスイッチ。スイッチは命令一覧のあるタブにだけ出る。ルビータブに命令一覧が入るまでは見つからず、`target` を指す） |
| `blocks` | string \| `{ja, 'ja-Hira', en}` \| null | null | 吹き出しに描くブロック（Ruby。`code` と同じ変換でブロックにする）。`code` と同じく locale ごとにも書ける |
| `ruby` | string \| `{ja, 'ja-Hira', en}` \| null | null | 吹き出しで、ブロックの絵の右に並べて見せる Ruby の文（Ruby のコース。ブロックと Ruby を見比べる）。字下げを残して 1 行ずつ出す。`blocks` が無いページでは Ruby だけを出す。`code` と同じく locale ごとにも書ける |
| `spotlight` | boolean | false | はじめて開いたチャレンジだけ（レッスン 0 は開くたびに）、周りを暗くして `target`（`focus` が見つかればそれ）を照らす |
| `advanceOn` | object \| null | null | そのページの操作ができたら自分で次のページへ進む（レッスンが `autoAdvanceHints` のときだけ）。1 つだけ書く: `{click: 'palette', block}`（パレットのそのブロックを押した）・`{placed: opcode}`（スクリプトエリアに置いた）・`{together: [opcode, ...]}`（1 つのスクリプトにつながった）・`{tab}`（そのタブを開いた）・`{costume: n}`（n 番目の絵になった）・`{spriteAdded: true}`・`{backdropChanged: true}`・`{field: {opcode, input, ne}}`（入れるところの値が `ne` でなくなった）・`{focusClicked: true}`（`focus` を押した）。無いページは今までどおり「進める」で進む |
| `alsoTarget` | string \| null | null | `target` のほかに**もう 1 か所、押す場所**（`HINT_TARGETS`）。スプライトをえらんでからパレットのブロックを使うページに付ける。吹き出しはスクリプトエリアの右下に出し、照らすときは両方に輪を付ける（下の「グループで決めた置き場所」） |
| `noPalette` | boolean | false | **パレットを使わないページ**か（入れてあるスクリプトを読む・直すだけ）。スクリプトエリアの全体を指すページだけに付ける。スマホで、吹き出しがステージをふさがない代わりにパレットの上に出てよい印（下の「ヒントの吹き出し」） |

`steps` の後ろには、`debug` か `code` があれば**最後の手段のページ**（「うまく動かないときは」と「プログラムを入れる」）が
1 つ付く（`getCurrentHint` の `count` はこのページを含む）。

#### 答えを見せないコース（`hideAnswer`）

先生が「答えは見せず、ヒントだけ」と決めたコースでは、`defineCourse` に `hideAnswer: true` を書く。そのコースでは
`getCurrentHint` の `code` が `null` になり、最後の手段のページに「正解のプログラムを確認する」が出ない
（`debug` が無いチャレンジでは、最後の手段のページそのものが付かない）。ヒントのページと「うまく動かないときは」は今までどおり出す。
`code` はアクティビティ図・前の段の答え（`setup.code`）などほかの用途に残すので、消さずに書いておく。

どれに従うかは、チャレンジ → レッスン → コースの順に、`hideAnswer` が書いてある（`true` か `false`）いちばん近いもの
（`courses.js` の `isAnswerHidden`）。コースで見せないことにして、あるレッスン・チャレンジだけ見せる（`false`）こともできる。
いまは「スモウルビー甲子園にちょうせん」と「スモウルビー甲子園にちょうせん（Ruby）」の 2 つのコースが `true`。

記録（下の「記録の形」）は **できたチャレンジだけ**を持つ。「はじめて開いたか」（`spotlight` の判定）は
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
入っている（下の「コース「きょうからプログラマー」のチャレンジ」）。

### コース「きょうからプログラマー」のチャレンジ

最初に **レッスン 0「スモウルビーをたんけんしよう」**（`blocks-l0`・`warmup`。下の「レッスン 0 のチャレンジ」）を置き、その後ろに
13 のチャレンジを 3 つのレッスンに分ける。下の表の # は 11 のチャレンジだったころからの通し番号（テストの名前や下のメモが
使う）で、課題バーやレッスン表の番号はレッスンの中の番号（例: 6 は レッスン 2 の 3 個め）。書籍『小学生から楽しむ きらきら
Ruby プログラミング』の第 1 章で学ぶ「ネコがマウスを追いかけ、つかまえる」に合わせて足した「おいかけよう」（2-1）と
「つかまえよう」（3-3）は、通し番号を持たない（表の # は「2-1」「3-3」）。

| レッスン | id | 名前（ja / ja-Hira / en） | チャレンジ（通し番号） |
|---------|----|------------------------|---------------------|
| 0 | `blocks-l0` | スモウルビーをたんけんしよう / スモウルビーを たんけんしよう / Explore Smalruby | 0-1〜0-8（コースの数に入れない） |
| 1 | `blocks-l1` | うごかしてみよう / うごかしてみよう / Let's Move | 1〜4 |
| 2 | `blocks-l2` | えらんで たずねよう / えらんで たずねよう / Choose and Ask | おいかけよう（2-1）・5〜7 |
| 3 | `blocks-l3` | おぼえて つたえよう / おぼえて つたえよう / Remember and Tell | 8・9・つかまえよう（3-3）・10・11 |

1 つのチャレンジは 5 分・3〜5 ブロック。どれも「キー・スプライト・緑の旗を押したら、何かが起きる」形で、毎回
新しい作品（ネコ）から始める。文言は `lessons.locale.js`（ja / ja-Hira / en）。

| # | id | 課題 | パレット（`allowedBlocks`） | できた の条件（`goal`） |
|---|----|------|---------------------------|------------------------|
| 1 | `blocks-l1-key-sound` | スペースキーを押したら、ネコが「ニャー」と鳴く（音タブを使わない。はじめての操作を少なくする） | `event_whenkeypressed` / `sound_playuntildone` | スペースキーのスクリプトで `sound_playuntildone` か `sound_play` が動いた（音の名前は見ない） |
| 2 | `blocks-l1-arrow-move` | 上向き矢印キーで上へ、下向き矢印キーで下へ、ネコを動かす | `event_whenkeypressed` / `motion_changeyby` | 上向き矢印キーのスクリプトで `DY > 0`、下向き矢印キーのスクリプトで `DY < 0` の `motion_changeyby` が動いた |
| 3 | `blocks-l1-click-say` | コスチュームを足して、押したら「こんにちは！」と言って、見た目がかわる | `event_whenthisspriteclicked` / `looks_sayforsecs` / `looks_nextcostume` | コスチュームが始めより 1 つ以上増え、スプライトを押したスクリプトで `looks_sayforsecs` と `looks_nextcostume` が動いた |
| 4 | `blocks-l1-repeat` | 1 のキーを押したら、「Canyon」という名前の背景と「Arctic」という名前の背景に 3 回かわる（**ステージのプログラム**） | `event_whenkeypressed` / `control_repeat` / `control_wait` / `looks_switchbackdropto` | ステージの 1 のキーのスクリプトで `control_repeat` が動き、`looks_switchbackdropto` が 6 回動いた |
| 2-1 | `blocks-l2-chase` | 緑の旗を押したら、ネコがマウスのポインターをずっと追いかける（追いかける = 向ける + 進む を「ずっと」） | `event_whenflagclicked` / `control_forever` / `motion_pointtowards` / `motion_movesteps` | 旗のスクリプトで `TOWARDS` がマウスのポインターの `motion_pointtowards` と `motion_movesteps` が動き、ネコの位置が変わった（`moved`） |
| 5 | `blocks-l1-if` | マウスでネコにさわったら「くすぐったい！」、さわっていないときは「さわってみて」と言う | `event_whenflagclicked` / `control_forever` / `control_if` / `control_if_else` / `sensing_touchingobject` / `looks_say` | 旗のスクリプトで `sensing_touchingobject` が動き、ちがうセリフ（`MESSAGE`）の `looks_say` が 2 種類動いた |
| 6 | `blocks-l1-ask-answer` | ネコを押したら名前を聞いて、答えた名前と、答えるまでにかかった秒数を言う | `event_whenthisspriteclicked` / `sensing_resettimer` / `sensing_askandwait` / `sensing_answer` / `sensing_timer` / `operator_join` / `looks_sayforsecs` | スプライトを押したスクリプトで `sensing_resettimer` → `sensing_askandwait` の順に動き、`sensing_answer`・`sensing_timer`・`looks_sayforsecs` 2 回が動いた。答えと同じことばを言った |
| 7 | `blocks-l1-quiz` | ネコを押したら「4＋3＝？」と聞いて、7 なら「正解です」、ちがえば「ちがいます」と言う | `event_whenthisspriteclicked` / `sensing_askandwait` / `sensing_answer` / `control_if` / `control_if_else` / `operator_equals` / `looks_sayforsecs` | 答えが 7 のときに「正解です」（ja-Hira の「せいかいです」、en の "Correct" も可）、7 でないときに「ちがいます」（en の "Wrong" も可）を言った（両方） |
| 8 | `blocks-l1-count` | ネコを押した回数を数えて、その数を言う。3 回押す | `event_whenflagclicked` / `event_whenthisspriteclicked` / `data_setvariableto` / `data_changevariableby` / `data_variable` / `looks_say` | 変数「回数」（ja-Hira の「かいすう」、en の `count` も可）が 3 以上になり、その値を言った |
| 9 | `blocks-l1-broadcast` | ペンギンを足して、ネコを押したらペンギンが「やあ！」と言う（**2 つのスプライト**。『Penguin』という名前のスプライトだという説明はヒント 1 に書き、課題バーは短くする） | `event_whenthisspriteclicked` / `event_broadcast` / `event_whenbroadcastreceived` / `looks_sayforsecs` | スプライト 2 つ以上・押されたときで送る・**別のスプライト**が受け取ったときに言う（`sentBy: 'other'`） |
| 3-3 | `blocks-l3-catch` | ネズミ（`Mouse1`）を足して、ずっとマウスのポインターへ行かせる。ネコはずっとネズミへ向けて動き、ネズミにふれたら「つかまえた！」と言う（**2 つのスプライト**）。最後のヒントで、ファイルメニューの「コンピューターに保存する」で名前を付けて保存する | `event_whenflagclicked` / `control_forever` / `control_if` / `motion_goto` / `motion_pointtowards` / `motion_movesteps` / `sensing_touchingobject` / `looks_say` | スプライト 2 つ以上・旗のスクリプトで `TOWARDS` がマウスのポインターでない `motion_pointtowards` と、`TOUCHINGOBJECTMENU` がマウスのポインターでも端でもない（スプライトの）`sensing_touchingobject` が動いた・何か言った（`said` の `text: /\S/`。言う文字は何でもよい。ローマ字をまだ習っていない子のため） |
| 10 | `blocks-l1-speak` | 拡張機能「音声合成」を足して、ネコを押したら「ボタンが押されました」としゃべる | `event_whenthisspriteclicked` / `text2speech_speakAndWait` | 拡張機能 `text2speech` が読み込まれている・押されたときで `text2speech_speakAndWait` |
| 11 | `blocks-l1-message-list` | ネコを押したら「メッセージは？」と聞いて、答えをリスト「トーク」にためる。3 つためる | `event_whenflagclicked` / `event_whenthisspriteclicked` / `data_deletealloflist` / `data_addtolist` / `sensing_askandwait` / `sensing_answer` | リスト「トーク」（en の `talk` も可）の長さ 3 以上・中身が答えから（`itemsFromAnswers`） |

#### レッスン 0 のチャレンジ

画面の部分の名前とレッスンの進め方（ヒントを出したまま操作する）を覚える。8 チャレンジ・合計 約 12〜15 分で、
1 チャレンジで新しく出る名前は 1〜2 個。`showPartNames: true`（名前の札を最初から出す）で、
**パレットはしぼらない**（`allowedBlocks: null`）。ヒントは各 1〜6 ページで、**1 ページで 1 つの操作**。吹き出しは
**押すもの 1 つ**（`focus`。パレットの「10 歩動かす」・ステージのネコ・「15」・▼・2 つめの絵・再生ボタン・スプライトを選ぶ
ボタンなど。タブ・旗・止めるは `target` がもうボタン 1 つ）を指して照らし（「見よう」のページのほかは `spotlight`）、
そのページの操作ができたら**自分で次のページへ進む**（`autoAdvanceHints: true` と各ページの `advanceOn`。止めるボタンの
ページは押さなくてよいので「進める」で進む）。授業で、子どもが何を押すのかをまちがえ（0-3 でブロックをスクリプトエリアに
置いてから押し、なぜできたにならないかわからなかった）、「タブ」という言葉を知らずにコードタブを見つけられなかったため。
0-3 はスクリプトエリアで「10 歩動かす」を押すと、すぐ「それはスクリプトエリアのブロックだよ。…」と出す（`wrongPlaceTip`）。
課題・ヒントの文では、画面の部分の名前のあとに見える字・形を添える（「コードタブ（左上の「コード」と書いてあるところ）」・
「スプライトを選ぶボタン（右下の、ネコの顔の丸いボタン）」・「背景（ステージのうしろの絵）」など）。
判定は**結果で見る**（タブを開いたことは見ない）。最初の 0-1 は
「どこでしょう？」（画面の場所の名前を答えながら覚える入口。下の「どこでしょう？のクイズ」）。0-5 は前の答え、0-6 は
「15 度回す」と「マウスのポインターへ行く」の旗のスクリプト（`setup.code`）から、0-7 はシマラビ（`setup.sprites`。絵が 2 つ）と、旗で動くブロック（`setup.code`）から始める。課題・ヒント・クイズの部分の名前は **Scratch Wiki「Scratchユーザーインターフェース (3.0)」の名前**
（ブロックパレット・スクリプトエリア・コスチュームタブ・音タブ・コードタブ・ステージ・緑の旗・
停止ボタン・スプライトペイン。Wiki に無い背景・課題バー・ヒントはそのまま。en は Block Palette / Code Area / Green Flag /
Stop Button / Sprite Pane など）で書く。

| # | id | 課題 | 新しい名前 | できた の条件（`goal`） |
|---|----|------|-----------|------------------------|
| 0-1 | `blocks-l0-where` | 「ブロックパレットはどこ？」のように聞かれたら、画面のその場所をクリックして答える（5 問）。まちがえると答えの場所が光るので、答えながら名前を覚える | 画面の場所の名前（はじめに） | `partQuiz`（`count: 5`・`offerLessonSkip: true`。下の「どこでしょう？のクイズ」） |
| 0-2 | `blocks-l0-drag-cat` | ステージのネコを、マウスでつかんで好きなところへ動かす | ステージ・スプライト | `moved`（ネコの位置がチャレンジを開いたときから変わった） |
| 0-3 | `blocks-l0-click-block` | ブロックパレットの「10 歩動かす」を押す（置かずにブロックパレットで） | ブロックパレット | `uses`・`trigger: {click: 'palette'}`・`motion_movesteps`（ブロックパレットで押して動いた。スクリプトエリアで押したもの・つかんで動かしたものは数えない） |
| 0-4 | `blocks-l0-snap` | 「10 歩動かす」と「15 度回す」をスクリプトエリアに置いて、くっつけて押す | スクリプトエリア・ドラッグ・くっつける | `uses`・`trigger: {click: 'codeArea'}`・`together: true`（スクリプトエリアで押した 1 回の実行で 2 つとも動いた = つながっている） |
| 0-5 | `blocks-l0-flag` | 「旗が押されたとき」をいちばん上にくっつけて緑の旗を押す。止めるときは停止ボタン（赤い ●）。「できた！」で「プログラムとは」を聞く（ふりかえりのクイズ） | 緑の旗・停止ボタン・プログラム | `uses`・旗のスクリプトで「歩動かす」か「度回す」が動いた |
| 0-6 | `blocks-l0-change-number` | 「15 度回す」の「15」を「90」に変え、「マウスのポインターへ行く」の ▼ で「どこかの場所」をえらぶ。いらないブロックはブロックパレットへもどすと消える | 白いところ・▼・消す | `uses`・`trigger: {click: 'any'}`・`DEGREES` が 15 でない「度回す」と、`TO` がマウスのポインターでない「へ行く」が動いた（旗でも押してでも・別々の実行でもよい） |
| 0-7 | `blocks-l0-tabs` | シマラビ（絵が 2 つ）と、旗で動くブロック（ずっと 10 歩動かす・端で跳ね返る。左右だけ向きを変える。絵を変えるブロックは判定とぶつかるので入れない）で始め、コスチュームタブで 2 つめの絵をえらび、音タブで ▶ を押して「Chirp」という名前の音を聞き、コードタブにもどってから、さいごにルビータブを開く（コードタブのブロックが Ruby の文で書かれているのを見る。タブはコードのまま、ルビータブだけを**ふりがなモード**にして始める（`setup.rubyMode: 'furigana'`）。ヒントは 6 ページ: コスチュームタブ → 2 つめの絵 → 音タブ → 再生ボタン → コードタブ → ルビータブ） | タブ・ルビータブ | `currentCostume`（`number: 2`）・`tab`（`ruby`）。音の再生は判定しない。次のチャレンジはコースの既定でコードタブから始まる（`challenge-setup.js`）。ふりがなの設定（`smalruby:furiganaEnabled`）はチャレンジのあとも残る（ルビーのツールバーの切りかえと同じ設定。ルビーのコースは `rubyMode: 'ruby'` を当てなおす） |
| 0-8 | `blocks-l0-sprite-backdrop` | スプライトを選ぶボタンからスプライトを 1 つ足し、背景を選ぶボタンで背景も 1 つえらぶ | スプライトペイン・背景 | `sprites`（`min: 2`）・`currentCostume`（`target: 'stage'`・`changed: true`） |

「足す・えらぶ」場所を指すものと、
ブロックパレット・スクリプトエリアを指して**本物のブロック**を描くもの、ステージ・キーボードを指して「動かしてみよう」と
言うものの並び。スポットライト（はじめて開いたときだけ）は基本操作（出す・くっつける・押す・消す）のヒントに
だけ付けている（チャレンジ 1 のブロックパレットとキーボード、チャレンジ 3 のブロックパレット・ステージ・スクリプトエリア）。

どのチャレンジも、できあがりのプログラムの帽子のブロックを置くページがあり、ブロックを描くページは
そのページで置いてほしいブロックを置いてほしい並びのまま描く（決まりは [`design.md`](design.md) の「ヒント」）。
帽子のブロックが描かれていることは `courses.test.js`（`every hat block of the answer is drawn in a hint`）が
3 locale で確かめる（最初から入っていて書きかえないスプライトのプログラムは除く）。
文言がつなげる相手・置く位置を言うページ（「〜の下に」「〜の上に」「〜の中に」「穴に」「つなげ」「くっつけ」など）は、
置くブロックを**相手のブロックとつないだ 1 つのかたまり**で描く（例: 「その下に『y座標を 10 ずつ変える』を
くっつけよう」は帽子のブロック＋「y座標を 10 ずつ変える」、「『ずっと』の中に『もし〜なら でなければ』を入れよう」は
「ずっと」に入れた「もし〜なら でなければ」）。描くのは相手（すぐ上のブロック・入れる先のブロック）と置くブロックで、
スクリプト全体ではない。これは `hint-pictures.test.js`（`a hint that names where to put a block draws it connected
with its partner`）が、文言の言い方（正規表現 `NAMES_A_PARTNER`）と描いたかたまりの数で 3 locale とも確かめる。
手順の最後のヒント（「うまく動かないときは」のページの前）は、どのチャレンジも「できた」になる操作を促すページ（ステージ・キーボード・緑の旗を指す）で、
それより前のページはステージ・キーボード・緑の旗を指さない（できたら吹き出しが閉じて、そのあとのページは
見られないため）。これは `courses.test.js`（`the hint that asks to try it out is the last one`）が確かめる。
チャレンジ 3 は、ブロックの消し方（スクリプトエリアを指す）を、ステージのスプライトを押すページの前に置く。

作るときの注意:

- **ヒントに描くブロックは、まだ足していない音・背景でもよい**。吹き出しの変換（`hint-blocks.js`）は
  converter の `validateAssets: false` で音・コスチューム・背景の存在を確かめない（「Canyon の背景にする」は
  Canyon を足す前から描く）。**`code` を入れるときの変換は従来どおり確かめる**ので、チャレンジ 4 の `code` は
  ヒント 1 のとおり背景を足してから入れる（足していなければ入れずに、吹き出しの中に「まだプログラムを
  入れられないよ。先にヒントのとおりに足そう。」と変換のエラーを出す）。
- 中身の無い「繰り返す」を描くときは **`3.times`**（ブロック無し）と書く（帽子のブロックの下なら
  `when_key_pressed("1") do\n  3.times\nend\n`）。`3.times do ... end` は中身が無いと変換できない。帽子のブロックだけを描くときは `when_key_pressed("1") do\nend\n` のように中身の無い
  `do ... end` でよい（帽子のブロックは中身が無くても変換できる）。
- チャレンジ 4 のヒント 5 は、「繰り返す」の中に入れる 4 つ（`switch_backdrop("Canyon")` / `sleep(1)` /
  `switch_backdrop("Arctic")` / `sleep(1)`）を、「繰り返す」に入れた 1 つのかたまり（`3.times do ... end`）として描く。
- `self.y += -10` は「y座標を -10 ずつ変える」になる（チャレンジ 2 の下向き矢印）。
- **チャレンジ 1 は音タブを使わない**。はじめての操作を少なくするため（[`design.md`](design.md) の「はじめの一歩」）、
  音を足す手順は無く、ネコの音だけを鳴らす。ヒントは、イベントのブロックを置く → 音のブロックをくっつける →
  キーを押す、の 3 ページ（と「うまく動かないときは」）。
- チャレンジ 1 の `code` とヒント 2 のネコの音は locale ごとに書く（ja は「ニャー」、en / ja-Hira は "Meow"。上の
  「英語の UI でも使う」）。`goal` は音の名前を見ない。
- ライブラリの背景「Canyon」「Arctic」・スプライト「Penguin」の表示名は日本語でも英語のまま（ライブラリの名前は
  翻訳されない）。英語の名前だけでは何のことか分からないので、課題とヒントの文言は「『Canyon』という名前の背景」
  「『Penguin』という名前のスプライト」のように、何の名前かを書く（ja-Hira も「『Meow』というなまえのおと」）。
  ただしチャレンジ 9 の課題は「ペンギン」だけにして課題バーを短く保ち、『Penguin』という名前のスプライトだという説明は
  ヒント 1 に書く。
- **ヒントの文の画面の部分の呼び方**は、レッスン 0 で覚える 9 つの名前（タブ・ブロックパレット・スクリプトエリア・ステージ・
  緑の旗と停止ボタン・スプライトペイン・背景・課題バー・ヒント）にそろえる（「上の『音』タブ」ではなく「音タブ」、
  「右下の『スプライトを選ぶ』」ではなく「スプライトペインの『スプライトを選ぶ』」）。名前は Scratch Wiki の名前
  （決まりと 3 locale の対応表は `design.md` の「はじめの一歩」の「部分の名前は Scratch Wiki の名前」）。
  ブロックの名前（「旗が押されたとき」）はブロックの文字のまま書く。
- チャレンジ 4 のように**ステージのプログラム**のチャレンジは `codeTarget: 'stage'` にする。
  「プログラムを入れる」がステージをえらんで（`vm.setEditingTarget`）Ruby タブの相手（`rubyCode.target`）も
  ステージにしてから入れるので、スプライトを編集中に押してもステージに入る。
- **5 もし〜なら**: パレットには「もし <> なら」と「もし <> なら でなければ」の両方を出す（ヒント 3 は
  「でなければ」のほう）。ヒント 2（「旗のブロックの下に『ずっと』をつなげよう」）の吹き出しは
  `when_flag_clicked do\n  loop do\n  end\nend` で、旗のブロックとつないだ「ずっと」を描く（「ずっと」だけだと、
  旗とつなげることが伝わらない）。ヒント 3 の吹き出しは `loop do\n  if false\n  else\n  end\nend` で、「ずっと」に
  入れた空の穴の「もし <  > なら でなければ」を描く（Ruby → ブロックの変換は中身の無い `else` も「でなければ」として
  残す）。ヒント 4 は「調べる」の六角形を穴に入れた「もし〜なら でなければ」。
  チャレンジ 7 のヒント 3 も `if false` で、「聞いて待つ」の下につないで、中に「言う」2 つを入れた
  「もし <  > なら でなければ」を描く。ヒント 4 はその穴に「=」を入れたもの。
- **ヒントの絵は本番のビルドでも同じブロックになること**を `hint-pictures.test.js` が確かめる。本番のビルドは
  @ruby/prism のノードのクラス名を縮めるので、`constructor.name` でノードの種類を見る変換は、開発のビルドと
  本番のビルドで絵が変わる（中身の無い `else` が消えて「もし〜なら」になっていた）。テストはクラス名を縮めた
  状態でも全ヒントの絵の opcode が同じこと、Ruby の `else` の数だけ「もし〜なら でなければ」があることを見る。
- **6 聞いて答えよう**: ヒント 4（「『聞いて待つ』の上に『タイマーをリセット』を入れよう」）の吹き出しは
  `timer.reset` の下に `ask("なまえは？")`（en は "What's your name?"）をつないだ 2 つで描き、「聞いて待つ」の
  上に置くことを見せる。`code` とヒント 5 の吹き出しは `timer.value + "秒でした"`（ヒントは「言う」に入れた形の `say(timer.value + "秒でした", 2)`）（「(タイマー) と (秒でした)」の
  「と」1 つ。子どもが作ったブロックから生成される Ruby も同じ形）。仕様の `timer.value.to_s + "秒でした"` は、
  `.to_s` も「(タイマー) と ()」の「と」になるので、入れると「と」2 つの入れ子になり子どもが作るものと見た目が
  ちがう。秒数は 3.217 のような小数のまま言う（四捨五入は入れない）。
- **7 クイズを作ろう**: 比べ方は Scratch と同じなので、全角の「７」は 7 と等しくない（「ちがいます」になる）。
  ヒントの「うまく動かないときは」で半角の 7 を案内し、判定は `answer: {eq: 7}` と `{ne: 7}` の両方を見る。
- **8 数えよう**: Ruby の `$回数` はステージの変数（ブロックの「すべてのスプライト用」）で、「変数を作る」の
  既定と同じ。先に「変数を作る」で「回数」を作ってから「プログラムを入れる」でも、変数は 1 つのまま
  （integration テストで確かめている）。日本語の変数名も Ruby ⇔ ブロックで行き来できる。
  `allowedBlocks` に変数のブロックを書いたので「変数」のカテゴリと「変数を作る」が出る（下の「パレットを絞る」）。ja-Hira のヒントは「かいすう」という
  変数を作ろうと書き、en は `count` と書くので、`goal` は「回数」「かいすう」「count」のどれでもよい（7 の「せいかいです」も同じ）。
- エディタ（コードエリア）にフォーカスがあってもキーはステージに届く（`vm-listener-hoc` は SVG への
  keydown を VM に渡す）。`integration` テストはコードエリアをクリックしてからキーを押して確かめている。

### コース「チャットをつくろう」のチャレンジ

中学 2 年の授業のコース（方針は [`design.md` の「中 2 のコース「チャットをつくろう」」](design.md#中-2-のコースチャットをつくろう)）。
コース id は `chat-wo-tsukurou`、文言は `chat.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。
レッスン 0（じゅんびチェック）とレッスン 1〜5 が入っている。

レッスン 0「始める前に」（`chat-l0`・`warmup`。ja-Hira「はじめる まえに」、en "Before You Start"）は、チャレンジ
`chat-l0-readiness`「じゅんびチェック」1 つ（下の「じゅんびチェック」）。コースの土台（`baseChallenges`）は「きょうからプログラマー」の
4 つで、問いのプログラムはそのチャレンジの答えと同じネコのプログラム（このチャレンジだけシマラビにしない）:

| # | 土台のチャレンジ | 問いのブロック（ja） | 問い（ja） | 正解 |
|---|----------------|--------------------|-----------|------|
| 1 | `blocks-l0-where` どこでしょう？ | 旗が押されたとき → 10 歩動かす | このプログラムを動かすには、画面のどこを押す？ | ①緑の旗 |
| 2 | `blocks-l1-ask-answer` 聞いて答えよう（2-2） | このスプライトが押されたとき → 「名前は？」と聞いて待つ → 「こんにちは」と（答え）を 2 秒言う | ネコを押して「たろう」と入力したら、ネコは何と言う？ | ②「こんにちはたろう」と言う |
| 3 | `blocks-l1-count` 数えよう（3-1） | 旗で（回数）を 0 にする ／ 押されたら（回数）を 1 ずつ変えて（回数）と言う | 緑の旗を押してから、ネコを 3 回押した。ネコは何と言う？ | ③3 と言う |
| 4 | `blocks-l1-broadcast` なかまに合図しよう（3-2） | 押されたら「あいさつ」を送る ／ 「あいさつ」を受け取ったとき「やあ！」と 2 秒言う（2 つのスクリプトは左と右に並べて描く） | 左はネコ、右はペンギンのプログラム。ネコを押すと、どうなる？ | ①ペンギンが「やあ！」と言う |

- **始め方**: どのチャレンジも、新しい作品のネコを**シマラビ**（ライブラリの Shimaraby）に置きかえて始める
  （`setup.sprites: ['Shimaraby']`）。「プログラムを入れる」の `code` もシマラビに入る。レッスン 1・2 はメッシュを使わない。
  レッスン 3 の 3-2・3-3 はシマラビとシマネコで始める（`setup.sprites: ['Shimaraby', 'Shimacat']`。シマネコのプログラムは `spriteCodes`）。
- **キャラクターの名前**: シマラビとシマネコは、作品に足すときに**言語の名前**にする（ja / ja-Hira「シマラビ」「シマネコ」、
  en ほかは「Shimaraby」「Shimacat」。`lib/lessons/sprite-names.js`）。チャレンジの始め方・「プログラムを入れる」・
  「スプライトを選ぶ」（3-1 で生徒が足す）のどれで足しても同じ名前になる。ライブラリ（`sprites.json`）・`setup.sprites`・
  `spriteCodes` の `sprite` はライブラリの名前（英語）のまま書き、スプライトを名前で探すとき（`findSpriteByName`）は、どの言語の
  名前でも見つける（日本語で作った作品を英語の画面で開いても、「プログラムを入れる」が同じスプライトに入る）。判定（`goal`）は
  スプライトの名前を見ない。コスチューム（`shimacat-a` など）と音の名前はライブラリのまま。
- **アクティビティ図**: 全チャレンジ `activityDiagram: true`。課題の全文に入らない大きい図は、ヒントの 1 ページ目で見る。
- **ヒントの 1 ページ目**は、どのチャレンジも「課題の説明と、アクティビティ図を理解しよう。」（ja-Hira「かだいの せつめいと、
  アクティビティずを りかいしよう。」、en "Understand the task and the activity diagram."）で始め、図の読み方（ひし形・戻る線・
  とがった図形・くぼんだ図形・レーン）もこのページに書く。ブロックの絵は描かず、吹き出しはステージの左に出す（`kind: 'understand'`・
  `courses.js` の `withDiagramFirst`）。図はこのページだけに出し、手順は 2 ページ目から（手順のページに図を重ねると情報が
  多すぎるため）。読んで作る 1-4 は、もとから 1 ページ目が図と説明（下の「読んで作るチャレンジ」）。
- **ヒントの文に色の言葉を書かない**: 「黄色い『イベント』の」ではなく「『イベント』の」と、なかまの名前だけで書く（ブロックの絵が
  付くので、色は絵に任せる）。手順・つまずき・課題の文の 3 locale とも。`courses.test.js` が確かめる。
- **変数**: 「すべてのスプライト用」（Ruby の `$`）。名前は ja / ja-Hira が「シマラビのメッセージ」（カタカナなので
  ja-Hira も同じ。画面のキャラクターの名前もカタカナ）、en が `shimaraby_message`。判定はどの名前でも通す。
- **クイズ**: 用語は教科書（順次処理・反復処理・分岐処理・変数など）にそろえる。文は自分の言葉で書く。教科書に無いもの（乱数）は教科書の用語を使わない。
- 「聞いて待つ」の質問は「メッセージを入力」（ja-Hira「メッセージを にゅうりょく」、en "Enter a message"）。

レッスン 1「手順を図にしよう」（`chat-l1`。ja-Hira「てじゅんを ずに しよう」、en "Draw the Steps"）:

| # | id | 課題 | 答え（ja） | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------------------------|-------------|
| 1 | `chat-l1-sequence` | 旗を押したら「メッセージを入力」と聞き、答えを変数「シマラビのメッセージ」に入れて 2 秒言う（順次処理） | `ask` → `$シマラビのメッセージ = answer` → `say($シマラビのメッセージ, 2)` | 旗のスクリプトで `sensing_askandwait` → `data_setvariableto` → `looks_sayforsecs` の順に動いた ＋ 答えを入れた変数を言った | ②順次処理 |
| 2 | `chat-l1-repeat` | 「メッセージを入力」と聞いたあと、ずっと「変数を (答え) にして、(変数) と聞いて待つ」をくり返す（反復処理） | `ask` → `loop do` 〔`$シマラビのメッセージ = answer` → `ask($シマラビのメッセージ)`〕 | 旗のスクリプトで `control_forever`・`data_setvariableto` と、`sensing_askandwait` が 3 回（2 回以上入力した）＋ 答えを入れた変数「シマラビのメッセージ」を質問にした（「聞いて待つ」の質問は吹き出しに出るので `said` の `equalsAnswer` と `equalsVariable` で見る） | ③反復処理 |
| 3 | `chat-l1-branch` | 何も入力しなければ「何か書いてね」、書いたら変数に入れて 2 秒言う（分岐処理） | `if answer == ""` 〔`say("何か書いてね", 2)`〕 `else` 〔変数に入れて言う〕 | 旗のスクリプトで `control_if_else` が動いた ＋ 答えが空のときに「何か書いてね」（ja-Hira「なにか かいてね」、en "Write something"）を言った ＋ 答えを入れた変数を言った（2 回試す） | ①分岐処理 |
| 4 | `chat-l1-read-diagram` | 読んで作る: 「おわり」と入力するまで聞いて言うをくり返し、最後に「またね」と言う | `ask` → `until answer == "おわり"` 〔`say(answer, 1)` → `ask`〕 → `say("またね")` | 旗のスクリプトで `control_repeat_until` と、`sensing_askandwait` が 2 回と、「言う」ブロックで「またね」（en "Bye!"）を言った（入力した「またね」では通さない） | ②またね |

- **2 の答え**は、教科書のチャットの送る側から「送る」を抜いた形。レッスン 4 で「送る」を 1 つ足すと教科書のチャットになる。
  「聞いて待つ」の質問に変数を入れるので、入力を待つあいだ、前のメッセージが吹き出しに出る。
- **3 の「=」の右**はパレットの初期値を空にしてある（何も入力しなかった = 空の文字と等しい）。
- **4 の答え**は、くり返しの前に 1 回聞き、くり返しの中は「言う → 聞く」にする（教科書のチャットの送る側と同じ
  「聞く → くり返し〔… → 聞く〕」の形）。Scratch の「答え」は前の実行の値を覚えているが、旗を押すたびに最初に聞くので、
  前に「おわり」と入力していても、すぐ「またね」にはならない。「おわり」と入力したら「おわり」は言わずにくり返しをぬける。
  判定の「聞いて待つが 2 回」は、くり返しの前の 1 回とくり返しの中の 1 回（くり返しを 1 回は通った）。終わりの言葉は
  en が `end`。答えはふつうのチャレンジと同じく `code` に書き、ヒントの 3 ページ目に描く（置き換えない）。
- ヒントの図の読み方は、教科書の記号にそろえた図（ひし形の合流と戻る線）に合わせて、1 ページ目に書く（例: 「いちばん下から上の
  ひし形へもどる線が『ずっと』」）。

![チャットをつくろう 1-1 の課題の全文と図（1300×600）](screenshots/0701-chat-l1-sequence-full-text-1300x600.png)

![チャットをつくろう 1-1 のヒントの 1 ページ目（課題の説明と、アクティビティ図を理解しよう・1300×600）](screenshots/0726-chat-l1-sequence-hint1-1300x600.png)

![チャットをつくろう 1-1 のヒントの 2 ページ目（手順から。図は出さない・1300×600）](screenshots/0727-chat-l1-sequence-hint2-1300x600.png)

![チャットをつくろう 1-2 のヒントの 1 ページ目（1300×600）](screenshots/0702-chat-l1-repeat-hint1-1300x600.png)

![チャットをつくろう 1-4 読んで作るのヒントの 1 ページ目（1300×600）](screenshots/0703-chat-l1-read-diagram-hint1-1300x600.png)

![チャットをつくろう 1-1 の「できた！」のクイズ（1300×600）](screenshots/0704-chat-l1-sequence-quiz-1300x600.png)

![チャットをつくろう 1-4 読んで作るのヒントの 3 ページ目（答え・1300×600）](screenshots/0705-chat-l1-read-diagram-answer-1300x600.png)

![レッスン表の「チャットをつくろう」（1300×600）](screenshots/0706-chat-lessons-library-1300x600.png)

レッスン 2「データとイベント」（`chat-l2`。ja-Hira も「データとイベント」、en "Data and Events"）:

| # | id | 課題 | 答え（ja） | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------------------------|-------------|
| 1 | `chat-l2-omikuji` | シマラビを押したら 1〜3 の乱数を変数「くじ」に入れ、1 なら「大吉」、それ以外は「小吉」と 2 秒言う | `$くじ = rand(1..3)` → `if $くじ == 1` 〔`say("大吉", 2)`〕 `else` 〔`say("小吉", 2)`〕 | 押したときのスクリプトで `operator_random`（1 から 3）・`data_setvariableto`・`control_if_else` が動いた ＋ 「くじ」が 1 のときに「大吉」、1 でないときに「小吉」を言った（`said` の `variable`） | ①3 回に 1 回 |
| 2 | `chat-l2-timer` | 旗でタイマーをリセットし、タイマーが 10 より大きくなるまで待ってから「10秒たったよ」と言う | `timer.reset` → `wait until timer.value > 10` → `say("10秒たったよ")` | 旗のスクリプトで `sensing_resettimer` → `control_wait_until` → `looks_say` の順に動き、`sensing_timer` と、右が 10 以上の `operator_gt` が動いた ＋ 「10秒たったよ」（ja-Hira「10びょう たったよ」、en "10 seconds passed"）を言った | ①使う時間を自分で制御できなくなる |
| 3 | `chat-l2-janken` | 「0:グー 1:チョキ 2:パー」と聞き、0〜2 の乱数を変数「手」に入れ、答えと同じなら「あいこ」、ちがえば「勝負あり」と 2 秒言う | `ask` → `$手 = rand(0..2)` → `if answer == $手` 〔`say("あいこ", 2)`〕 `else` 〔`say("勝負あり", 2)`〕 | 押したときのスクリプトで `operator_random`（0 から 2）・`sensing_askandwait`・`data_setvariableto`・`control_if_else` が動いた ＋ 「手」と答えが同じときに「あいこ」、ちがうときに「勝負あり」を言った（`said` の `variable.equalsAnswer`） | ②値を入れておき、あとで比べるのに使う |

- **変数の名前**: 「くじ」は ja / ja-Hira とも「くじ」、en が `fortune`。「手」は ja が「手」、ja-Hira が「て」、en が `hand`。
  言うことは ja-Hira が「だいきち」「しょうきち」「しょうぶあり」、en が "Great luck" / "Small luck" / "Tie" / "No tie"。
- **1・3 の判定**は「分岐で言い分けたこと」を、言った時点の変数の値で見る。分岐を使わずに両方を言うプログラムは通らない。
  くじを見ずに別の乱数で分けるプログラム、答えを決まった数と比べるプログラムは、乱数の出方しだいで何回か試すうちに通ることがある
  （判定は動いた結果を見るので、そこまでは見分けない）。`challenge-goals-chat-l1-l4.test.js` の「通ってはいけない例」は、
  乱数を決めた場合に、これらが通らないことを確かめる。
- **2 のタイマー**は、授業で試せるように 10 秒にする。課題の全文に「本当に使いすぎを知らせるなら 600 秒（10 分）」と書く。
  判定は「>」の右が 10 以上（600 にしても通る）。左の値（タイマー）は実行ごとに変わり、記録する引数の種類に上限がある
  （`goal.js` の `MAX_ARGS_SEEN`）ので条件にしない。右は数に限る（「10秒」のような文字だと Scratch は文字として比べ、2 秒ほどで
  成り立つ）。同じスクリプトの「言う」は待つが終わってから動くので、`order` で「待ったあとに言った」ことになる。ただし `order` は
  それぞれのブロックが**最初に動いた順だけ**を見る（あとで動いた分は見ない）。`> 1` のように早く終わる条件では通らない。
- **クイズ**: 1 の乱数は教科書に無いので教科書の用語は使わない。2 は教科書の「使う時間を自分で制御できなくなる」（使いすぎへの
  対策）、3 は変数のはたらき。
- ヒントの図の読み方は、分岐のひし形と、枝の [条件] / [それ以外] に合わせて、1 ページ目に書く（例: 「枝の [くじ = 1] が『もし』の条件」）。

![チャットをつくろう 2-1 の課題の全文と図（1300×600）](screenshots/0707-chat-l2-omikuji-full-text-1300x600.png)

![チャットをつくろう 2-2 のヒントの 1 ページ目（1300×600）](screenshots/0708-chat-l2-timer-hint1-1300x600.png)

![チャットをつくろう 2-3 のヒントの 5 ページ目（1300×600）](screenshots/0709-chat-l2-janken-hint4-1300x600.png)

![チャットをつくろう 2-2 の「できた！」のクイズ（1300×600）](screenshots/0710-chat-l2-timer-quiz-1300x600.png)

レッスン 3「メッシュでつながろう」（`chat-l3`。ja-Hira「メッシュで つながろう」、en "Connect with Mesh"）。ペアが基本で、
ひとりのときは練習相手の**シマネコ**とやる（`partner`）。ペアでシマネコの役の人は、課題バーで役を選ぶと名前を入れかえた形で出る（3-3。下の「ペアの役」）。
判定はどちらの役の名前も通す。変数とメッセージは同じ名前にする（教科書の形）。拡張機能「メッシュ」は 3-2 で生徒が足し、
3-3 は `setup.extensions: ['meshV2']` で読み込んでおく:

| # | id | 課題 | 答え（ja） | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------------------------|-------------|
| 1 | `chat-l3-local-message` | ライブラリからシマネコを足し、旗でシマラビが聞いた答えを変数「シマラビのメッセージ」に入れてメッセージ「シマラビのメッセージ」を送る。受け取ったシマネコがその変数を 3 秒言う（同じコンピューターの中） | シマラビ: `ask` → `$シマラビのメッセージ = answer` → `broadcast("シマラビのメッセージ")`、シマネコ: `when_receive("シマラビのメッセージ")` 〔`say($シマラビのメッセージ, 3)`〕 | スプライトが 2 つ以上 ＋ 旗のスクリプトで `sensing_askandwait` → `data_setvariableto` → `event_broadcast` の順に動いた ＋ ほかのスプライトから受け取ったスクリプトで `looks_sayforsecs` と、変数「シマラビのメッセージ」を読む `data_variable` が動いた ＋ **ほかのスプライトから受け取ったスクリプトで**、答えを入れた変数を言った（`said` の `trigger`） | ①「送ったよ」という知らせだけ |
| 2 | `chat-l3-mesh-signal` | 拡張機能「メッシュ」を足し、ペアならホストと参加（ひとりなら練習相手）。スペースキーでシマラビがメッセージ「てをふる」を送り、受け取ったシマネコが「やあ！」と 2 秒言う | シマラビ: `when_key_pressed("space")` 〔`broadcast("てをふる")`〕、シマネコ: `when_receive("てをふる")` 〔`say("やあ！", 2)`〕 | `meshV2` を読み込んだ ＋ スペースキーのスクリプトで「てをふる」を送った（「送る」「送って待つ」「値つきで送る」のどれでもよい。`blocks` の `opcode` の配列）＋ 「てをふる」を受け取ったスクリプトで `looks_sayforsecs` が動いた（自分の送ったメッセージも自分に届くので、ひとりでも「できた」になる） | ③プロトコル |
| 3 | `chat-l3-mesh-variable` | 1 のキーで変数「シマラビのきぶん」を「うれしい」、2 のキーで「ねむい」にする。シマネコを押したら「シマネコのきぶん」のセンサーの値を 2 秒言う | シマラビ: `when_key_pressed("1")` 〔`$シマラビのきぶん = "うれしい"`〕・`when_key_pressed("2")` 〔`$シマラビのきぶん = "ねむい"`〕、シマネコ: `when_clicked` 〔`say(mesh.sensor_value("シマネコのきぶん"), 2)`〕 | 1 のキーのスクリプトで気分の変数を「うれしい」に、2 のキーのスクリプトで「ねむい」にした ＋ 気分の変数が**ステージの変数**（すべてのスプライト用。メッシュで共有されるのはこれだけ）で、いま「うれしい」か「ねむい」（`variable` の `target: 'stage'`）＋ 押したときのスクリプトで、気分の名前の `meshV2_getSensorValue` と `looks_sayforsecs` が動いた ＋ 押したときのスクリプトで「うれしい」か「ねむい」を言い、それが**ほかのノード（練習相手・ペアの相手）から届いた値**だった（`said` の `remoteValue`。センサーに値が届いていないと何も言わないので、相手が気分を変えてから押したことになる） | ②IP アドレス |

- **名前**: メッシュで相手に届く名前（メッセージ・共有する変数）は、**ja と ja-Hira で同じ**にする（漢字を使わない形。ja と ja-Hira の
  生徒がペアになっても届くように）。メッセージは「てをふる」、気分の変数は「シマラビのきぶん」「シマネコのきぶん」（Ruby の変数名に
  空白は入れられないので続けて書く）。en は別の名前（メッセージ `wave`、変数 `shimaraby_mood` / `shimacat_mood`。en と ja のペアは
  考えない）。値は「うれしい」「ねむい」（en "happy" / "sleepy"）、「やあ！」は en "Hi!"。判定はどの名前・どちらの役の名前でも通す。
  課題の文の「気分」は言葉としては漢字で書き、名前だけを「〜のきぶん」と書く。
- **練習相手**: 3-2 は「てをふる」のボタン（`broadcast`）だけ。3-3 は「うれしい」「ねむい」のボタンで「シマネコのきぶん」を変える（`set` の
  `value` は locale ごとの `{ja, 'ja-Hira', en}`）。3-3 は `watch: ['シマラビのきぶん']`（locale ごと）で、1・2 のキーで変えた
  自分の気分もパネルの「シマネコに届いた」に出す。3-1 は同じコンピューターの中なので練習相手はいない。
- **3-1 の判定**は、「受け取ったスクリプトで変数を読んで言った」ことを見る（`uses` の `data_variable` と `said` の `trigger`）。シマラビが
  自分で変数を言い、シマネコは別のことを言うプログラム、変数に入れたうえでシマネコが (答え) を言うプログラムは通らない。「言う」ブロックは
  見張りのすぐあとに同じブロックの中で吹き出しを出すので、goal-monitor は最後にブロックを動かしたスクリプト（同じスプライトのもの
  だけ。1 つの吹き出しに 1 回だけ使う）を、その吹き出しを言ったスクリプトにする。
- **3-2 の判定**は、メッシュで届いた合図の送り手を記録しないので `sentBy` を使わない（上の「メッシュの練習相手」）。
- **3-3 の判定**は、言った文字が、言ったときに**自分以外のノード**（練習相手 `smalruby-mesh-practice-partner`・ペアの相手）から届いて
  いた変数の値のどれかと同じかを見る（`remoteValue`）。自分の変数の値（`remoteData[自分]`。自分の変数の「センサーの値」用）は入れないので、
  自分の気分のセンサーの値や自分の気分の変数を言うプログラムは、相手の気分と同じ値でない限り通らない。
- **3-3 の判定で見分けないもの**: 押したスクリプトでセンサーの値のブロックを動かしたうえで、相手から届いている値と同じ文字（「うれしい」）を
  書いて言うプログラムは通る。自分の気分のセンサーの値でも、相手の気分とたまたま同じ値なら通る。
- **3-3 のヒント**: 「センサーの値」の ▼ には、届いた変数（と自分のグローバル変数）の名前だけが出る。そのため、先に練習相手の
  「うれしい」を押してから（ペアなら相手が 1 のキーを押してから）▼ で「シマネコのきぶん」をえらぶ順にしてある。「うまく動かないときは」
  に「▼ で自分の気分をえらばない」を入れてある。
- **練習相手のパネルとヒント**: パネルを押すページ（3-2 の 3 ページ目・3-3 の 7 ページ目）は `practice-partner` を指す。パネルが出ている
  ときは、どのページの吹き出しもパネルにかからない位置に置く（下の「ヒントの吹き出し」）。
- ヒントの図の読み方は、送信は「端がとがった図形」、受信は「端がくぼんだ図形」、とがった図形からくぼんだ図形へ矢印、と書き、
  1 ページ目に書く（「五角形」「へこんだ箱」は分かりにくいので使わない。`courses.test.js` が確かめる）。どちらの端がとがる・くぼむかは
  相手のいる側で変わる（送信は相手の側がとがり、受信は送り手の側がくぼむ・両側にいれば両端）ので、そのチャレンジの図に合わせて
  「右端」「左端」「両端」を書く。
- **ヒントの強調（`**…**`）**: 文言の `**…**` は、吹き出しで淡い注意の地に濃い朱色の太字で出る（`$color-emphasis` /
  `$color-emphasis-background`・`lib/lessons/hint-text.js` の `splitEmphasis`。文字として出すので HTML にはならない）。スプライトを
  足すとえらばれているスプライトが変わり、えらびなおし忘れが多いので、別のスプライトをえらぶ手順の「〜をえらんで」「〜をえらびなおして」に
  使う（3-1 の 3・5 ページ目など）。前の手順で別のスプライトを足した・見たときは「えらびなおして」と書く。3 locale で同じ数だけ付ける
  （`courses.test.js` が確かめる）。手順と「うまく動かないときは」で使える。
  メッセージを新しく作る手順は、新しく作ることに気づかない生徒が多いので「**▼ の『新しいメッセージ』で**」を強調する
  （チャットのコースの 8 か所すべて。`courses.test.js` が確かめる）。
- **受け取る準備のページ**: ブロックを置かずに、練習相手（ペアなら相手）に送ってもらって、センサーの値の ▼ に相手の変数の
  名前を出すだけのページ（3-3 の 7 ページ目・4-3 の 6 ページ目）は、「〜を受け取る準備をしよう。」で始める（ブロックを置く
  手順とまちがえないように）。
- **メッシュのつなぎ方（クラスの中と外）**: つなぎ方の手順（3-2 の 3 ページ目・4-1 の 4 ページ目）は、手順に `classroom: true` を
  付け、`stepN.inClass` の文言を足す。クラスに参加中の生徒（出席番号がある・接続モーダルが「出席番号でつながる」を出す人。
  `isSeatedStudent`）には「2 人とも『出席番号でつながる』を選び、相手の出席番号を選んで『つなぐ』」を、ほか（クラスの外・先生）には
  「1 人が『メッシュのホストになる』、もう 1 人が『メッシュに参加する』」を出す。ひとりのときの練習相手のパネルはどちらにも書く。
- **「メッシュにつなごう」のページ**: つなぐ手順の無かったペア・グループのチャレンジ（3-3・4-2〜5-5）は、2 ページ目に
  「メッシュにつなごう」を置く（`connectStep`）。チャレンジを始めると作品を読み込み直すので、前のチャレンジからつながったままかは
  生徒にはわからないため、「もうつながっていれば次へ」と書く。文は短く（ペアは 100 字ほど）。文はどのチャレンジでも同じなので、チャレンジの
  `stepN` ではなく共通の文言（`gui.lessons.chat.connect.pair` / `.group` と、それぞれの `.inClass`）を使う（`withTitles` は手順に
  `title` / `classroomTitle` があればそれを使う）。4-4・4-5 は 3 人以上のグループの文（クラスの中は「グループの人の出席番号を全部選ぶ」）。
  役を決めることはこのページに書かず、次の「役を決めよう」のページに分ける（下の「ペアでやるチャレンジの役」）。
- **相手が人間のときの確かめ方（4-1・4-2・3-3）**: 自分の画面の「送った」では、相手に届いたかはわからない。確かめのページは
  「ひとりなら練習相手のパネルの『シマネコに届いた』、ペアなら**相手の画面**で『メッシュの状態と履歴』のウィンドウを開き、『履歴』に
  『受け取った』の行が出るか（3-3 は『状態』の届いた変数に自分の気分が出るか）、2 人で見せ合う」と書く（相手の画面には
  受け取るプログラムがまだ無いため）。
- **D7（メッセージが変数より先に届く）**: 3-1 は同じコンピューターの中なので起こらない。本物のメッシュ（ペア）での回数はレッスン 4
  の実装の確認で見る（答えはこのまま）。

![チャットをつくろう 3-1 の課題の全文と図（1300×600）](screenshots/0711-chat-l3-local-message-full-text-1300x600.png)

![チャットをつくろう 3-2 のヒントの 1 ページ目と練習相手のパネル（1300×600）](screenshots/0712-chat-l3-mesh-signal-hint1-1300x600.png)

![チャットをつくろう 3-3 のヒントの 1 ページ目（スイムレーンの図）と練習相手のパネル（1300×600）](screenshots/0713-chat-l3-mesh-variable-hint1-1300x600.png)

![チャットをつくろう 3-3 の「できた！」のクイズ（1300×600）](screenshots/0714-chat-l3-mesh-variable-quiz-1300x600.png)

![チャットをつくろう 3-3 のヒント 7 ページ目（練習相手のパネルを指し、パネルにはかからない・1300×600）](screenshots/0715-chat-l3-mesh-variable-hint4-partner-1300x600.png)

レッスン 4「チャットを作ろう」（`chat-l4`。ja-Hira「チャットを つくろう」、en "Make a Chat"）。1 回送る → くり返し送る → おたがいに →
グループ → ダイレクトメッセージ、と育てて教科書の形のチャットを作る。どの段も、シマラビ・シマネコと拡張機能「メッシュ」に、前の段の
**答え**を入れて始める（`setup: {sprites: ['Shimaraby', 'Shimacat'], extensions: ['meshV2'], code, spriteCodes}`。4-1 はプログラムなし）。
4-1〜4-3 はシマラビの役（練習相手 = シマネコの役。ペアでシマネコの役を選ぶと名前と受け持ちを入れかえた形で出る。判定は両方の名前を通す・下の「ペアの役」）。
4-4 からは、みんなで 1 つの変数・メッセージ「メッセージ」に切りかえる（4-4 の始めは 4-3 をその形に置きかえたもの。シマネコはみんなの発言を言う役）:

| # | id | 課題 | 足すもの（ja） | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------------------------|-------------|
| 1 | `chat-l4-send-once` | 旗でシマラビが聞いた答えを変数「シマラビのメッセージ」に入れ、メッセージ「シマラビのメッセージ」を送る | シマラビ: `ask` → `$シマラビのメッセージ = answer` → `broadcast("シマラビのメッセージ")` | 旗のスクリプトで `sensing_askandwait` → `data_setvariableto` → 送る の順に動いた（変数とメッセージは自分のメッセージの名前）＋ 自分のメッセージの変数が**ステージの変数**で、入力した答えが入っている（`variable` の `fromAnswer`） | ②パケット |
| 2 | `chat-l4-send-repeat` | 「〜にする」と「送る」を「ずっと」に入れ、その下に「(シマラビのメッセージ) と聞いて待つ」（レッスン 1-2 の形） | `loop do` 〔`$シマラビのメッセージ = answer` → `broadcast(…)` → `ask($シマラビのメッセージ)`〕 | 旗のスクリプトで `control_forever` が動き、聞いて待つ・変数に入れる・送る がそれぞれ 2 回以上動いた ＋ 変数に入力した答えが入っている | ②サーバ |
| 3 | `chat-l4-both-ways` | シマネコが、メッセージ「シマネコのメッセージ」を受け取ったら、そのセンサーの値を言う | シマネコ: `when_receive("シマネコのメッセージ")` 〔`say(mesh.sensor_value("シマネコのメッセージ"))`〕 | 旗のスクリプトで自分のメッセージを送った ＋ 相手（またはペアで入れかえた側）のメッセージを受け取ったスクリプトで、その名前の `meshV2_getSensorValue` と「言う」が動いた ＋ そのスクリプトで言った文字が**ほかのノードから届いた値**（`said` の `remoteValue`） | ②「(変数) を言う」を「(〜のセンサーの値) を言う」に |
| 4 | `chat-l4-group` | はじめに「名前は？」と聞いて変数「なまえ」に入れ、「なまえ：メッセージ」の形で送る | `ask("名前は？")` → `$なまえ = answer`、`$メッセージ = $なまえ + "：" + answer` | 旗のスクリプトで「なまえ」に入れ、`operator_join` が 2 回動き、「メッセージ」を送った ＋ 「なまえ」に入力した答えが入っている（`fromAnswer`）＋ ステージの変数「メッセージ」が「：」を含み、「なまえ」の値を含む（`includesVariable`） | ②人が増えるたびに変数と受け取るプログラムを足す |
| 5 | `chat-l4-dm` | メッセージのあと「だれに送る？」と聞いて変数「あてさき」に入れてから送る。シマネコは「あてさき」のセンサーの値が自分の名前と同じときだけ言う | シマラビ: `ask("だれに送る？")` → `$あてさき = answer`、シマネコ: `if mesh.sensor_value("あてさき") == $なまえ` 〔言う〕 | 旗のスクリプトで「あてさき」に入れて「メッセージ」を送った ＋ 「あてさき」がステージの変数で入力した答え ＋ 「メッセージ」を受け取ったスクリプトで `control_if`・`operator_equals`・「あてさき」の `meshV2_getSensorValue`・変数「なまえ」の `data_variable`・言う が動いた ＋ そのスクリプトで、ほかのノードから届いたメッセージ（「：」を含む）を言った | ①機密性 |

- **名前**: メッシュで相手に届く名前は ja と ja-Hira で同じ（「シマラビのメッセージ」「シマネコのメッセージ」「メッセージ」）。「なまえ」
  「あてさき」もすべてのスプライト用の変数なのでメッシュで共有されるから、同じ決まりで漢字を使わない形にする（判定は「名前」「あて先」も
  通す）。en は `shimaraby_message` / `shimacat_message` / `message` / `name` / `to`。つなぐ文字は ja / ja-Hira が「：」、en が ": "。
- **練習相手**: 4-1〜4-3 は「こんにちは」「元気？」のボタン（シマネコのメッセージを変えて送る）と、「シマラビのメッセージ」を受け取ったら
  「とどいたよ」を送り返す自動の返事。4-4 は「シマネコとして送る」「ミミとして送る」（「メッセージ」を「シマネコ：こんにちは」などにして送る）。
  4-5 は「あなたに DM」（「あてさき」を、押したときの生徒の「なまえ」の値にする `fromVariable`。「名前」「name」でもよい）と「ミミに DM」。
  名前をまだ入れていない（空・作ったときの 0）ときは「あなたに DM」を押しても送らず、パネルに「「なまえ」がまだ空。先に旗を押して
  入れよう。」と出す。ミミはキャラクターではない人の名前。
- **見分けないもの**: 4-1 で、決まった文字を入れても、それと同じ文字を入力すれば通る。4-3 で、受け取るメッセージの ▼ を自分のメッセージに
  しても、前に届いた相手の値を言えば通る（センサーの値の名前は見るが、ハットの名前との組み合わせは見ない）。4-5 で、いつも成り立つ条件の
  「もし」（「あてさき」のセンサーの値と「なまえ」を読んだうえで比べ方をずらすなど）は、自分あての DM が届けば通る。
  `challenge-goals-chat-l1-l4.test.js` の「通ってはいけない例」は、変数に入れずに送る・決まった文字を入れる・このスプライトのみの変数・
  入れる前に送る（4-1）、ずっとを使わない・聞かずに送り続ける（4-2）、自分のメッセージのセンサーの値・3-1 の形・センサーを読まずに同じ文字（4-3）、
  名前を聞かない・聞いたのに決まった名前・「：」なし・決まった名前（4-4）、もし無し・自分の「あてさき」の変数と比べる・このスプライトのみの
  「あてさき」・「だれに送る？」なし・ほかの人あての DM だけ（4-5）が通らないことを確かめる。
- **ヒントの図**: 左が「あなた」のレーン（4-3 からはシマラビとシマネコの列）、右が相手のレーン。「ずっと」はひし形への戻る線、4-5 の「もし」は
  ひし形から出る [「あてさき」のセンサー値 = なまえ] の枝（どれも 1 ページ目に書く）。4-4 の 5 ページ目・4-5 の 3 ページ目はできあがりの形を描く（「なまえ」が文字の変数だと
  分かる代入が同じ絵に無いと「+」がつなぐにならないため）。
- **D7（メッセージが変数より先に届く）**: 4-5 は「メッセージ」と「あてさき」を続けて送るので、本物のメッシュでは前の「あてさき」で届くことがある。
  答えはこのままにし、「うまく動かないときは」に「もう一度送ってみよう」を 1 行入れてある。
- メッシュの「センサーの値」の名前と同じ名前のグローバル変数がある（4-4・4-5 の「メッセージ」）。同じ名前を知らせるメッシュのお知らせは無くしたので、出ない。

![チャットをつくろう 4-1 のヒントの 1 ページ目（「あなた」と相手のスイムレーン）と練習相手のパネル（1300×600）](screenshots/0716-chat-l4-send-once-hint1-1300x600.png)

![チャットをつくろう 4-3 のヒント 6 ページ目（練習相手のパネルを指し、パネルにはかからない・1300×600）](screenshots/0717-chat-l4-both-ways-hint3-partner-1300x600.png)

![チャットをつくろう 4-4 のヒント 5 ページ目（できあがりの形・1300×600）](screenshots/0718-chat-l4-group-hint3-1300x600.png)

![チャットをつくろう 4-5 のヒント 4 ページ目（シマネコの「もし」・1300×600）](screenshots/0719-chat-l4-dm-hint2-1300x600.png)

![チャットをつくろう 4-5 の「できた！」のクイズ（1300×600）](screenshots/0720-chat-l4-dm-quiz-1300x600.png)

レッスン 5「チャットを改良しよう」（`chat-l5`。ja-Hira「チャットを かいりょう しよう」、en "Improve the Chat"）。改良のテーマを 1 つずつ
チャレンジにしたもので、生徒は 1 つ以上を選んでやる。**テーマを 1 つ「できた」にすればレッスンの ✓ がつく**（`checkCount: 1`・
design.md の「中 2 のコース」。コースの ✓ もこれで数える）。どのテーマも、シマラビ・シマネコ・メッシュに **4-3 の答え**（シマラビが聞いて送り、シマネコが
相手のメッセージを言う 2 人のチャット）を入れて始め（`setup: {sprites, extensions: ['meshV2'], code, spriteCodes}`）、最低限の機能を
足したところまでを「できた」にする。その先の工夫は判定せず、課題の全文の最後の「さらに工夫するなら」に 1 行書くだけ（提出した作品で
先生が見る）:

| # | id | 課題 | 足すもの（ja） | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------------------------|-------------|
| 1 | `chat-l5-read-receipt` | 相手のメッセージが届いたらシマネコが「Meow」を鳴らし、シマネコを押すと「シマラビがよんだ」を送る。シマラビは「シマネコがよんだ」を受け取ったら「既読」と 2 秒言う | シマネコ: 受け取ったときに `play("Meow")`、`when_clicked` 〔`broadcast("シマラビがよんだ")`〕、シマラビ: `when_receive("シマネコがよんだ")` 〔`say("既読", 2)`〕 | 相手のメッセージを**相手から**受け取ったスクリプトで音を鳴らした ＋ 押したスクリプトで既読の合図（どちらかの役の名前）を送った ＋ **相手から**届いた既読の合図を受け取ったスクリプトで「既読」と言った | ①双方向性 |
| 2 | `chat-l5-ng-word` | 入力した言葉がリスト「NGワード」に入っていたら、送らずに「その言葉は送れません」と言う。入っていなければ送る | 「ずっと」の中を `if $NGワード.include?(answer)` 〔注意〕 `else` 〔`$シマラビのメッセージ = answer` → 送る〕に | 旗のスクリプトで `data_listcontainsitem`・`control_if_else`・送る が動いた ＋ NG ワード（「ばか」「きらい」）を入力したときに「送れません」と言った ＋ 自分のメッセージの変数（ステージの変数）に入力したふつうの言葉が入っている ＋ 最後に旗を押した実行で NG ワードを自分のメッセージの変数に入れていない（`uses` の `not`。直して旗を押し直せば通る） | ①フィルタリング |
| 3 | `chat-l5-auto-reply` | 「シマネコのメッセージ」を受け取ったとき、現在の時が 21 より大きければ「もう寝ています。朝に返事します」を送り返す。昼は 21 を小さい数にして確かめる | シマラビ: `when_receive("シマネコのメッセージ")` 〔`if Time.now.hour > 21` 〔変数に入れて送る〕〕 | 相手のメッセージを**相手から**受け取ったスクリプトで、もし・「現在の (時)」（`sensing_current` の `HOUR`）・比べる（`>` か `<`）・自分のメッセージの変数に入れる・送る が動いた（自動返信が送られた） | ①一度も返信しない（「かつ」と「または」・バグとデバッグ） |
| 4 | `chat-l5-password` | 旗で「合言葉は？」と聞き、「もみじ」ならチャットを始め、ちがえば「合言葉がちがいます」と言う | `ask("合言葉は？")` → `if answer == "もみじ"` 〔4-3 の送る側〕 `else` 〔`say("合言葉がちがいます", 2)`〕 | 旗のスクリプトで `operator_equals`・`control_if_else`・送る が動いた ＋ 合言葉でない答えのときに「ちがいます」と言った ＋ 自分のメッセージの変数に合言葉のあとに入力したメッセージが入っている ＋ 最後に旗を押した実行で合言葉を自分のメッセージの変数に入れていない | ①認証システム |
| 5 | `chat-l5-stamp` | シマラビを押すと「シマラビのスタンプ」を送る。「シマネコのスタンプ」を受け取ったら、シマネコのコスチュームを「shimacat-b」にして 2 秒待ち「shimacat-a」にもどす | シマラビ: `when_clicked` 〔`broadcast("シマラビのスタンプ")`〕、シマネコ: `when_receive("シマネコのスタンプ")` 〔`switch_costume` ×2・`sleep(2)`〕 | 押したスクリプトでスタンプの合図を送った ＋ **相手から**届いたスタンプの合図を受け取ったスクリプトで、ちがう 2 つのコスチュームにかえ（`distinct: 'COSTUME'`）、待った | ②静止画 |

- **5-3 は「時間で自動返信」**（教科書の改良の例が、時刻での自動返信と、その条件の誤りのデバッグのため）。使いすぎを知らせるタイマーは、
  レッスン 2-2 と 5-3 の「さらに工夫するなら」に残す。
- **「相手から」**（`trigger.sentBy: 'remote'`）: この作品のスクリプトが送っていない合図（メッシュでほかのノード・練習相手から届いた）で
  動いたスクリプトだけを数える。押して送る名前と受け取る名前を同じにする（自分の画面だけで既読・スタンプになる）プログラム、受け取る ▼ を
  自分のメッセージにするプログラムを通さない。メッシュが届いた合図を流すときは「送る」の関数を直接呼ぶので、見張りはスレッドがいま送る
  ブロックにいるときだけ「送った」と記録する（下の「VM の見張り方」）。
- **名前**: 相手に届く名前は ja と ja-Hira で同じ（「シマラビがよんだ」「シマネコがよんだ」「シマラビのスタンプ」「シマネコのスタンプ」。
  リスト「NGワード」もカタカナと英字）。en は `shimaraby_read` / `shimacat_read` / `shimaraby_stamp` / `shimacat_stamp` / `ng_words`。
  ペアでシマネコの役を選ぶと名前と受け持ちを入れかえた形で出る（下の「ペアの役」）。判定は両方の役の名前を通す。音「Meow」とコスチューム
  「shimacat-a」「shimacat-b」はライブラリの Shimacat の名前で、locale によらない（シマネコの役では Shimaraby の「Chirp」「shimaraby-a」「shimaraby-b」）。
- **始め方**: 5-2 だけ、ステージに「旗でリスト『NGワード』を空にして『ばか』『きらい』（en は "stupid" "idiot"）を入れる」プログラムを入れて
  始める（`setup.stageCode`）。リストの「含まれる」は丸ごと一致（大文字小文字は区別しない）なので、「ばかやろう」は止まらない
  （「さらに工夫するなら」の題材）。
- **練習相手**: 5-2・5-4 は 4-1〜4-3 と同じ。5-1 は「発言する」（「明日の持ち物は？」を送る）と「既読にする」（「シマネコがよんだ」を送る）。
  5-3 は「こんにちは」「元気？」だけで**自動の返事（「とどいたよ」）を持たない**（自動返信どうしが行き来し続けないように。ペアで 2 人とも
  条件が成り立つと同じことが起きるので、ヒントと「うまく動かないときは」に「どちらか 1 人だけ数を小さくする」と書いてある）。5-5 は
  「スタンプを送る」と、「シマラビのスタンプ」を受け取ったら「シマネコのスタンプ」を返す自動の返事、それに 4-1〜4-3 と同じ「とどいたよ」の
  自動の返事（最初から入っている、相手のメッセージを言うシマネコのプログラムが、ひとりでも動くように。図でも送り手のいない受信にならない）。
- **見分けないもの**: 5-2 で「でなければ」の外で送るプログラムは、ふつうの言葉を送ったあとに NG ワードを入れると、注意の 2 秒のあいだに
  「できた」になる（NG ワードを先に入れれば通らない）。「もし」を 2 つ使う正しい作り方（入っていれば注意・入っていなければ送る）は、
  「もし〜なら でなければ」を見るので通らない。5-3 は、もしの条件の数（21）は見ないので、数を小さくしたまま（いつも返信する形）でも通る
  （ヒントで「確かめたら 21 にもどそう」と書く）。昼は答えのとおりでも返事が出ないので「できた」にならない（数を小さくして試す）。
  5-1・5-5 で、自分で一度でも相手の名前の合図を送ったあとは、相手から届いても「この作品が送った」とみなす（ずるのあとにやり直したら、
  チャレンジを開き直す）。
- `challenge-goals-chat-l5.test.js` の「通ってはいけない例」: 押して送る名前と受け取る名前が同じ・音を押したときに鳴らす・メッセージが
  届いたときに「既読」と言う（5-1）、「もし」だけで注意して送る・「でなければ」の外で送る（NG ワードが先）・リストを使わず決まった言葉と
  比べる・NG ワードしか入れていない（5-2）、自分のメッセージに返事する・もしの中が空・時を調べずにいつも返事する・昼に 21 のまま（5-3）、
  確かめずに注意してから始める・合言葉をそのまま送る・ちがう合言葉だけ（5-4）、押して送る名前と受け取る名前が同じ・もどさない・待たずに
  2 回かえる（5-5）。正しい答えは 3 locale と、ペアでシマネコの役の入れかえた形で通ること、5-2・5-4 は NG ワード・合言葉を送って
  しまったあと、ヒントどおり直して旗を押し直せば（開き直さずに）通ることを確かめる。
- **ヒント**: 1 ページ目は課題と図のページで、図の読み方（相手の「送る」は左端がとがった図形、相手から受け取る「受け取ったとき」は右端が
  くぼんだ図形、ひし形の枝）をテーマごとに一言そえる。2 ページ目は「メッシュにつなごう」、3 ページ目は「役を決めよう」。5-2〜5-5 の
  4 ページ目は最初から入っている 4-3 のチャット（2 つのスプライトのプログラム）の説明で、1 つの吹き出しに収まらないので**絵は描かずに文で書く**。
  どのテーマも最後のページは旗（4-3 の送る側の絵）。ブロックを「もし〜なら でなければ」で囲むページ（5-2・5-4）は、C の形のブロックを
  途中に入れたときに下のブロックが中に入るかどうかによらないよう、動かしたあとの形で書く。5-3 の「〜を送る」は、▼ の最初の名前が
  受け取る名前（「シマネコのメッセージ」）なので、▼ で自分のメッセージを選ぶよう書く（そのままだと自分の返事を自分で受け取り続ける）。
  練習相手のパネルを押すページは `practice-partner` を指す。

**作品の提出**: このコースのための提出の仕組みは作らない。段 2 の「作品の提出もする」課題で出す（[design.md の「作品の提出」](design.md#作品の提出)）。
生徒は最後にやったテーマのプログラムから続けて自分で工夫し、課題クリアのあとに提出する。先生の課題の設定の例:

| 項目 | 例 |
|------|----|
| 紐付けるレッスン | 「チャットをつくろう」のレッスン 3・4・5（レッスン 1・2 の復習も入れるなら 1〜5） |
| クリアの条件（「n こできたら」） | レッスン 3・4 の 8 つ＋テーマ 1 つ = **9 つ**（テーマは生徒が選ぶので、テーマを必須にしない） |
| 作品の提出もする | ON |
| 課題の説明 | ワークシート 7〜8 ページ（設計・計画、制作・デバッグ）を書きながら作ることなど、学校ごとのこと |

![チャットをつくろう 5-1 の課題の全文と図（1300×600）](screenshots/0721-chat-l5-read-receipt-full-text-1300x600.png)

![チャットをつくろう 5-2 のヒント 7 ページ目（「もし〜なら でなければ」に入れたできあがり・1300×600）](screenshots/0722-chat-l5-ng-word-hint4-1300x600.png)

![チャットをつくろう 5-3 のヒント 8 ページ目（練習相手のパネルを指す・1300×600）](screenshots/0723-chat-l5-auto-reply-hint5-partner-1300x600.png)

![チャットをつくろう 5-3 の「できた！」のクイズ（「かつ」と「または」・1300×600）](screenshots/0724-chat-l5-auto-reply-quiz-1300x600.png)

![チャットをつくろう 5-5 のヒントの 1 ページ目（図と練習相手のパネル・1300×600）](screenshots/0725-chat-l5-stamp-hint1-1300x600.png)

### コース「自動でセンサーとモーターでうごかそう」のチャレンジ

中学 3 年の計測・制御の授業のコース（方針は [`design.md` の「中 3 のコース「自動でセンサーとモーターでうごかそう」」](design.md#中-3-のコース自動でセンサーとモーターでうごかそう)）。
コース id は `jidou-sensor-motor`、文言は `control.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。
チャレンジ id は `ctrl-l<n>-...`。拡張機能「アーテックロボ」（id `smalrubotS1`・Ruby は `studuino.`。
[`docs/extension-smalrubot-s1/`](../extension-smalrubot-s1/README.md)）を使う。
レッスン 0（じゅんびチェック）とレッスン 1〜5 が入っている。

このコースは**通常モード（つないで動かす）専用**。コースの途中で Studuino モード（書きこんで動かす）へは切り替えられず、
Studuino モードのまま始めようとすると、通常モードへもどすよう促す（もどせば始まり、やめれば始まらない）。
コースの途中に Studuino モードの作品をファイル（コンピューター・Google ドライブ）・URL・クラスの課題から読みこもうとすると、読みこむ前に知らせ、
レッスンをおえて開くか、読みこまないかを選ぶ。
ふるまいと実装は [`docs/studuino-mode/mode.md` の「計測と制御のコースとは重ねない」](../studuino-mode/mode.md#計測と制御のコースとは重ねない)。

レッスン 0「始める前に」（`ctrl-l0`・`warmup`。ja-Hira「はじめる まえに」、en "Before You Start"）は、チャレンジ
`ctrl-l0-readiness`「じゅんびチェック」1 つ（下の「じゅんびチェック」。計測と制御だけをやる学校もあるため付ける）。コースの土台
（`baseChallenges`）は「きょうからプログラマー」の 4 つで、問いのプログラムはそのチャレンジの答えと同じネコ（ステージ）のプログラム
（アーテックロボのブロックは使わない）。レッスン 1 の最初のチャレンジ（`ctrl-l1-measure`）をはじめて開いたときに
「先にじゅんびチェックをする？」と聞く:

| # | 土台のチャレンジ | 問いのブロック（ja） | 問い（ja） | 正解 |
|---|----------------|--------------------|-----------|------|
| 1 | `blocks-l0-where` どこでしょう？ | 旗が押されたとき → 10 歩動かす | このプログラムを動かすには、画面のどこを押す？ | ①緑の旗 |
| 2 | `blocks-l1-repeat` くり返そう（1-4） | 1 のキーが押されたとき → 3 回繰り返す〔背景を Canyon にする → 1 秒待つ → 背景を Arctic にする → 1 秒待つ〕（ステージのプログラム） | ステージのプログラム。1 のキーを押すと、背景は全部で何回かわる？ | ②6 回 |
| 3 | `blocks-l1-if` もし〜なら（2-1） | 旗が押されたとき → ずっと〔もし マウスのポインターに触れた なら「くすぐったい！」と言う でなければ「さわってみて」と言う〕 | 緑の旗を押して、マウスでネコにさわった。ネコは何と言う？ | ③「くすぐったい！」と言う |
| 4 | `blocks-l1-count` 数えよう（3-1） | 旗で（回数）を 0 にする ／ 押されたら（回数）を 1 ずつ変えて（回数）と言う | 緑の旗を押してから、ネコを 3 回押した。ネコは何と言う？ | ①3 と言う |

![自動でセンサーとモーターでうごかそう のじゅんびチェック（くり返しの問いをまちがえて、正しい答えと解説が出たところ・1300×600）](screenshots/0901-ctrl-readiness-check-wrong-1300x600.png)

![じゅんびチェックの結果（くり返しと変数をまちがえて「おすすめ」が出たところ・1300×600）](screenshots/0902-ctrl-readiness-result-recommended-1300x600.png)

- **始め方**: 新しい作品から始め、ネコをロボット（ライブラリの「Retro Robot」）に置きかえる（どのチャレンジも
  `setup.sprites: ['Retro Robot']`。スプライトの名前は言語によらず「Retro Robot」）。1-1 だけは生徒が拡張機能を足し
  （ヒントの 2 ページ目が「拡張機能を追加」を指す）、ほかは `setup.extensions: ['smalrubotS1']` で読みこんでおく。
- **練習用の基板**: 実機がつながっていなければ、拡張機能の練習用の基板で動く。センサーの値を変えて試すページは
  `practice-board`（`HINT_TARGETS.PRACTICE_BOARD`。パネルか、たたんだときの「練習用の基板」のボタン）を指す。ヒントの吹き出しは
  パネルにかぶせない（`hint-targets.js` の `AVOID_SELECTORS`）。
- **基準のセンサー**: 赤外線センサー（フォトリフレクタ）(A4)（Ruby `ir_a4`）。光センサーを入れている学校は少ないので、光センサー (A6) は
  代わりに使ってよいセンサーにする。明るさをはかるときは赤外線センサーを天井に向け、**明るいと小さく（30 くらい）、暗いと大きい（300 くらい）**。
  さかい目 250 より大きい＝暗い、で、近さ（大きい＝近い）と同じ「大きい側」にそろう。拡張機能の値は基板の生の値（0〜1023）のまま。
- **判定**: 拡張機能の命令とセンサーの値の記録（`boardCommand` / `sensorRead`）と、同じスクリプトで「ずっと」「もし」と
  センサーのブロックが動いたこと（`uses`）で見る。代わりのセンサーでも「できた」にする。明るさは向きがセンサーで逆
  （光センサーは暗い＝小さい）なので、明るさの `whenSensor` はポートで分けた 2 つ（A4・A5・A7 は 250 より大きい／A6 は 250 より小さい
  ＝暗い）のどれかに合えばよい（`courses.js` の `CTRL_DARK` / `CTRL_BRIGHT`）。近さの `whenSensor` はセンサーの種類を書かない
  （`CTRL_NEAR` / `CTRL_FAR`）。
- **変数**: 「明るさ」（ja-Hira「あかるさ」、en `brightness`。Ruby の `$`）。判定はどの名前でも通す。
- **アクティビティ図**: 全チャレンジ `activityDiagram: true`。ヒントの 1 ページ目は「課題の説明と、アクティビティ図を理解しよう」
  （`withDiagramFirst`）。図の「処理」の箱は、アーテックロボのブロックを教科書の図のように書く（「LED (A0) をつける」「赤外線センサーの値」
  「0.5秒 DC モーター (M1) を正転させる」「1秒でアームを90度にする」「車を止める」。`activity-diagram/labels.js` と
  `activity-diagram.locale.js` の `studuino.*`）。

レッスン 1「センサーと LED をためそう」（`ctrl-l1`。ja-Hira「センサーと LED を ためそう」、en "Try the Sensors and LEDs"。ワークシート第 2 時）:

| # | id | 課題 | 答え（ja） | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------------------------|-------------|
| 1 | `ctrl-l1-measure` | 拡張機能を足し、天井に向けた赤外線センサー (A4) の値を変数「明るさ」に入れて、ずっと言う | `loop do` 〔`$明るさ = studuino.sensor_value(:ir_a4)` → `say($明るさ)`〕 | 拡張機能を読みこんだ ＋ 旗のスクリプトで `control_forever`・「明るさ」への `data_setvariableto`・センサーの値・`looks_say` が 2 種類の値で動いた（値が変わった）＋ センサーを読んだ | ②Studuino（インタフェース） |
| 2 | `ctrl-l1-blink` | LED (A0) を 1 秒ごとにつけたり消したりする | `loop do` 〔`studuino.turn_led_on(:left)` → `sleep(1)` → `studuino.turn_led_off(:left)` → `sleep(1)`〕 | 旗のスクリプトの 1 回の実行で `control_forever`・`control_wait` と LED のオン・オフが 2 回ずつ動いた ＋ LED のオン・オフの命令 | ②仕事を行う部分 |
| 3 | `ctrl-l1-touch-led` | タッチセンサー (A2) を押しているあいだだけ LED をつける | `if studuino.sensor_value(:touch) == 0` 〔オン〕 `else` 〔オフ〕 | 旗のスクリプトで `control_forever`・`control_if_else`・センサーの値 ＋ センサーが 0 のときに LED オン ＋ 1 以上のときに LED オフ | ②デジタル |
| 4 | `ctrl-l1-threshold` | 赤外線センサー (A4) の値がさかい目 250 より大きければ「暗い」、そうでなければ「明るい」と言う | `if studuino.sensor_value(:ir_a4) > 250` 〔`say("暗い")`〕 `else` 〔`say("明るい")`〕 | 旗のスクリプトで `control_forever`・`control_if_else`・センサーの値・`<` か `>` ＋ 「暗い」（ja-Hira「くらい」、en "dark"）と「明るい」（「あかるい」・"bright"）の両方を言った | ①部屋の明るさで値が変わるから |

- **タッチセンサー**は押すと 0、はなすと 1（拡張機能のライブラリと同じ）。3 は「0 のときにオン・1 以上のときにオフ」で見るので、
  タッチセンサーが無ければ、ほかのセンサー（練習用の基板ならスライダーを 0 にする）で試しても通る。
- **さかい目の 250** は答えの値。教室の明るさで変わるので、4 の判定は値そのものを見ない（言い分けたことを見る）。

レッスン 2「自動で動かそう」（`ctrl-l2`。ja-Hira「じどうで うごかそう」、en "Move It Automatically"。ワークシート第 3 時）:

| # | id | 課題 | 答え（ja） | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------------------------|-------------|
| 1 | `ctrl-l2-auto-light` | 自動点灯 LED ライト: 明るさを変数「明るさ」に入れ、250 より大きければ（暗い）LED をつけ、そうでなければ消す | `loop do` 〔`$明るさ = studuino.sensor_value(:ir_a4)` → `if $明るさ > 250` 〔オン〕 `else` 〔オフ〕〕 | 旗のスクリプトで `control_forever`・`control_if_else`・センサーの値・「明るさ」への `data_setvariableto` ＋ 暗いとき（赤外線センサーなら 250 より大きい）に LED オン ＋ 明るいときに LED オフ | ①1 回はかるだけで、あとは変わらない |
| 2 | `ctrl-l2-near-light` | 近づいたらつけよう: 赤外線センサー（フォトリフレクタ）(A4) の値が 250 より大きければ LED をつける | `if studuino.sensor_value(:ir_a4) > 250` 〔オン〕 `else` 〔オフ〕 | 旗のスクリプトで `control_forever`・`control_if_else`・センサーの値 ＋ 250 より大きいときにオン ＋ 250 までのときにオフ（どのセンサーでも） | ①何を計測したいか |
| 3 | `ctrl-l2-read-diagram` | 読んで作る（夜だけ押しボタン式）: 暗い「かつ」タッチセンサーを押しているときだけ LED をつける | `if studuino.sensor_value(:ir_a4) > 250 && studuino.sensor_value(:touch) == 0` 〔オン〕 `else` 〔オフ〕 | 旗のスクリプトの 1 回の実行で `control_forever`・`control_if_else`・`operator_and` とセンサーの値 2 回 ＋ 暗いときにオン ＋ 明るいときにオフ | ①「〜かつ〜」 |

- **判定は答えのさかい目 250 の前後で見る**。練習用の基板でスライダーを 250 の前後に動かせば通る。生徒が教室で決めた値（400 など）でも、
  十分暗くしてつけ・明るくして消せば通る（その命令が 1 度でもあればよい）。
  逆の向き（明るいときにつける）は通らない。光センサーで試すときは向きが逆（暗い＝250 より小さい）でも通る。
- 2 は 1 とプログラムの形が同じで、センサーと判断だけが変わる（教科書の「センサーの選択」）。

レッスン 3「モーターで動かそう」（`ctrl-l3`。ja-Hira「モーターで うごかそう」、en "Move It with Motors"。ワークシート第 4 時）:

| # | id | 課題 | 答え（ja） | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------------------------|-------------|
| 1 | `ctrl-l3-dc-motor` | DC モーター (M1) を 0.5 秒正転 → 1 秒待つ → 0.5 秒逆転 | `studuino.control_motor(:M1, :normal, 0.5)` → `sleep(1)` → `studuino.control_motor(:M1, :reverse, 0.5)` | 旗のスクリプトで `control_wait` ＋ モーターの正転と逆転の命令（どのモーター・どのブロックでもよい） | ①逆転させる |
| 2 | `ctrl-l3-servo` | 1 秒でアームを 0 度 → 1 秒待つ → 1 秒で 90 度 | `studuino.bend_arm(0, 1)` → `sleep(1)` → `studuino.bend_arm(90, 1)` | 旗のスクリプトでアームが 2 回動いた ＋ 30 度までの角度 ＋ 60 度からの角度 | ①決めた角度で止まる |
| 3 | `ctrl-l3-auto-switch` | 自動スイッチ: 暗いときはアームを 90 度、明るいときは 0 度 | `if studuino.sensor_value(:ir_a4) > 250` 〔`bend_arm(90, 1)`〕 `else` 〔`bend_arm(0, 1)`〕 | `control_forever`・`control_if_else`・センサーの値・アーム ＋ 暗いときに 60 度から ＋ 明るいときに 30 度まで | ①ギヤ比を変えて大きい歯車を回す |
| 4 | `ctrl-l3-bumper-car` | ぶつかったら止まる車: タッチセンサーが押されたら止め、そうでなければ進める | `if studuino.sensor_value(:touch) == 0` 〔`action("stop")`〕 `else` 〔`action("forward")`〕 | `control_forever`・`control_if_else`・センサーの値・`action` ＋ 1 以上のときにモーター正転 ＋ 0 のときに停止 | ①エレベーターのドア |

- **サーボの角度**は、生徒がスイッチに合わせて変えるので、判定は 30 度まで／60 度からで見る（ちょうど 0 度・90 度でなくてよい）。
- **トルク・ギヤ比・てこ**はワークシートと実物でやる（3 のクイズで少しふれるだけ）。電池ボックスのことは課題とつまずきに書く。

レッスン 4「はなれた場所から計測・制御しよう（IoT）」（`ctrl-l4`。ja-Hira「はなれた ばしょから けいそく・せいぎょ しよう（IoT）」、
en "Measure and Control from Far Away (IoT)"。ワークシート第 5 時）。どれも `setup.extensions: ['smalrubotS1', 'meshV2']` で始め、
ヒントの 2 ページ目はチャットのコースと同じ「メッシュにつなごう」（`connectStep`）。練習相手はシマネコ。メッシュで届く名前は
ja / ja-Hira とも「あかるさ」「うごけ」（en `brightness` / `move`）:

| # | id | 課題 | 答え（ja） | 練習相手 | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|---------|------------------------|-------------|
| 1 | `ctrl-l4-send` | 計測する側: 赤外線センサー (A4) の値を共有する変数「あかるさ」に入れ続ける | `loop do` 〔`$あかるさ = studuino.sensor_value(:ir_a4)`〕 | `watch: ['あかるさ']` だけ（届いた値を見せる） | 旗のスクリプトで `control_forever`・センサーの値・「あかるさ」への `data_setvariableto` を 2 種類以上の値で ＋ ステージの変数「あかるさ」 | ①はなれた場所のようすで機器が動く |
| 2 | `ctrl-l4-receive-led` | 仕事をする側: 届いた「あかるさ」が 250 より大きければ（暗い）LED をつける | `if mesh.sensor_value("あかるさ") > 250` 〔オン〕 `else` 〔オフ〕 | 「明るくする」（あかるさ = 30）・「暗くする」（= 300）。赤外線センサーで測った値 | 旗のスクリプトで `control_forever`・`control_if_else`・「あかるさ」の `meshV2_getSensorValue`・LED のオンとオフ ＋ LED のオン・オフの命令 | ①はなれた場所のようすで動かせる |
| 3 | `ctrl-l4-signal-motor` | スペースキーで合図「うごけ」を送り、受け取ったら DC モーター (M1) を 1 秒正転 | `when_key_pressed("space")` 〔`broadcast("うごけ")`〕／`when_receive("うごけ")` 〔`studuino.control_motor(:M1, :normal, 1)`〕 | 「うごけ」ボタン（合図を送る） | スペースキーのスクリプトで「うごけ」を送った ＋ 「うごけ」を受け取ったスクリプトでモーターのブロック ＋ モーター正転の命令 | ①合図は「いま」、変数は値を伝える |

- **ペアの進め方**: 1 人が 4-1、もう 1 人が 4-2 を同時にやり、終わったら交代する（課題の文に書く）。役の入れかえ（`roles`）は使わない
  （計測する側と仕事をする側でプログラムの形がちがうため）。
- 4-2 の「センサーの値」の ▼ は、相手のあかるさが届いてから「あかるさ」が出る。ひとりなら先に練習相手の「暗くする」を押す（ヒントに書く）。

レッスン 5「計測・制御システムを作ろう」（`ctrl-l5`。ja-Hira「けいそく・せいぎょ システムを つくろう」、en "Build a Measurement and
Control System"。ワークシート第 6〜10 時）。テーマを 1 つ以上「できた」にすればレッスンの ✓（`checkCount: 1`）。その先の工夫は
判定せず、クラスの課題の「作品の提出もする」で提出した作品を先生が見る（チャットのコースのレッスン 5 と同じ）。教科書の例の部品は
Studuino の部品に置きかえた（超音波センサー → 赤外線センサー）:

| # | id | テーマ | 答え（ja）の要点 | 始め方 | できた の条件（`goal`） | クイズの正解 |
|---|----|------|-----------|------|------------------------|-------------|
| 1 | `ctrl-l5-hallway` | 読んで作る: 暗いろうかを自動で照らす（近づいた かつ 暗い → LED を 3 秒） | `if ir_a5 > 250 && ir_a4 > 250` 〔オン → `sleep(3)`〕 `else` 〔オフ〕（近さは A5、明るさは天井に向けた A4） | 拡張機能だけ | `control_forever`・`control_if_else`・`operator_and`・`control_wait`・センサーの値 2 回 ＋ LED のオンとオフ | ①つかない |
| 2 | `ctrl-l5-fridge` | 冷蔵庫の開けっぱなしを知らせる（明るいあいだ LED を点滅） | `if ir_a4 < 250` 〔オン・0.5 秒・オフ・0.5 秒〕 `else` 〔オフ〕 | 拡張機能だけ | `control_forever`・`control_if_else`・センサーの値・`control_wait`・LED オン 2 回 ＋ 明るいとき（赤外線センサーなら 250 まで）にオン ＋ 暗いときにオフ | ①開くと中が明るくなるから |
| 3 | `ctrl-l5-trash-can` | 自動で開くごみ箱（近づいたらアームでふたを開けて 2 秒後に閉める） | `if ir_a4 > 250` 〔`bend_arm(90, 0.5)`・`sleep(2)`・`bend_arm(0, 0.5)`〕 | 拡張機能だけ | `control_forever`・`control_if`・センサーの値・`control_wait`・アーム 2 回 ＋ 250 より大きいときに 60 度から ＋ 30 度まで | ①手がよごれず、衛生的 |
| 4 | `ctrl-l5-slow-car` | ぶつかる前にゆっくり止まる車（少し近いと速さ 20、遠いと 60） | 土台の「でなければ」に `if ir_a4 > 300` 〔左右の速さ 20〕 `else` 〔60〕を足す | `setup.code` = 近づいたら止まる車（`ir_a4 > 700` で `action("stop")`） | `control_forever`・センサーの値・`setMotorSpeed`・`action` ＋ 速さ 30 までで正転 ＋ 50 からで正転 ＋ 停止 | ①赤外線センサー |
| 5 | `ctrl-l5-doorbell` | はなれた場所に知らせる（IoT・タッチセンサーで合図「よびだし」） | 旗 → ずっと 〔`if touch == 0` 〔`broadcast("よびだし")`・`sleep(1)`〕〕 | `setup.code` = 受け取ったら LED を 3 回点滅（メッシュも読みこむ・練習相手の「よびだし」ボタン） | 旗のスクリプトで `control_forever`・センサーの値・「よびだし」を送る ＋ 受け取ったスクリプトで LED オン ＋ LED オンの命令 | ①病院のナースコール |

- **土台のプログラムもヒントに描く**（4・5 の 2 ページ目・3 ページ目）。帽子のブロックをどこかのヒントに描く決まりのため。
- 5 の合図「よびだし」は ja / ja-Hira で同じ（en `call`）。自分の合図も自分に届くので、ひとりでもできる。

### コース「リズムをつくろう」のチャレンジ

音楽・小学 3 年のためのコース（書籍『小学生から楽しむ きらきら Ruby プログラミング』の第 2 章「音楽をつくろう！」への
入り口・カテゴリは音と図形）。コース id は `rizumu-wo-tsukurou`、文言は `rhythm.locale.js`（ja / ja-Hira / en。
`lessons.locale.js` に spread する）。レッスンは 1 つ（`rhythm-l1`「ドラムでリズムを組み立てよう」）で、チャレンジ id は `rhythm-l1-...`。

- **書籍とは題材を変える**。書籍はメロディ（けんばんのスプライトの電子オルガン）から入るが、ここはドラムのリズムから入り、
  メロディは発展の 5 だけにする。学ぶ考え方（順次・くり返し・同時に動くスクリプト）は章と合わせる。
- **拍は Scratch の数え方のまま**（4 分音符 = 1 拍・8 分音符 = 0.5 拍）。書籍の Ruby は 4 分音符を 0.25（1 小節 = 1）と書くので、
  そのちがいを 1 のヒントの 2 ページ目と 3 のクイズの説明で言う（書籍・Ruby と対応が分かるように）。
- 音楽（拡張機能）はチャレンジを開くと読み込む（setup の `extensions: ['music']`）。
- 判定は**鳴らしたドラム・音符と拍の数**で見る。「1 小節の拍の合計がそろっている」「2 つが同時に鳴った」は `goal` で見られない。
  拍の数だけ待つ音楽のブロック（ドラム・休む・音符）は、待つあいだ毎フレーム呼ばれるので、見張りは待ちの呼び直しを記録しない
  （`goal-monitor.js` の `MUSIC_TIMED_OPCODES`。鳴らした回数で数える。下の「VM の見張り方」）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1 | `rhythm-l1-beat` | 4 拍のリズムを鳴らそう: 旗で「タン・タン・タン・ウン」（ドラム 1 拍 × 3・休む 1 拍）（クイズ: 何拍？） | 旗・1 回の実行で 1 拍以上のドラム × 3 と `music_restForBeats`（`together`） |
| 2 | `rhythm-l1-repeat` | くり返して 4 小節にしよう: 1 の小節を「繰り返す」で 4 回 | 旗・1 回の実行で `control_repeat` とドラム × 12（`together`） |
| 3 | `rhythm-l1-ending` | 最後だけ変えよう: 3 回くり返したあと、最後の小節を「タン・タタ・タン・ウン」（8 分音符 = 0.5 拍）にして終わる（クイズ: 8 分音符は何拍？） | 旗・1 回の実行で `control_repeat` と 0 より大きく 1 より小さい拍のドラム（`together`） |
| 4（発展） | `rhythm-l1-together` | 2 つの楽器をいっしょに鳴らそう: 旗のスクリプトを 2 本にして、バスドラムとハイハットを同時に刻む | 旗・バスドラム（`DRUM` 2）とハイハット（`DRUM` 5 か 6）が鳴った（同時かは見ない） |
| 5（発展） | `rhythm-l1-melody` | キーでメロディを鳴らそう: 1・2・3 のキーでド・レ・ミ（音符 60・62・64）を、えらんだ楽器で鳴らす | キー 1 で 60・キー 2 で 62・キー 3 で 64 の `music_playNoteForBeats`、どこかのスクリプトで `music_setInstrument` |

このあと書籍の第 2 章で、けんばんの絵のスプライトを並べ、メッセージで音色を切りかえられる電子オルガンを作れる
（関連する教材の紹介の 1 文・コースの `materials` の `kirakira-ruby-ch2`）。指導案は `assignments/src/es-lesson-plan/music3-rhythm.html`（下の節）。

### コース「正多角形をかこう」のチャレンジ

算数・小学 5 年「正多角形と円」のためのコース（書籍『小学生から楽しむ きらきら Ruby プログラミング』の第 5 章
「幾何学模様をかいてみよう！」への入り口・カテゴリは音と図形）。コース id は `seitakakkei-wo-kakou`、文言は
`polygon.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。レッスンは 1 つ（`polygon-l1`
「回る角度を見つけよう」）で、チャレンジ id は `polygon-l1-...`。

- **必須の 3 つは書籍とほぼ同じ流れ**にする（文部科学省の指導案もこの流れのため）。正三角形で「ネコが回るのは内側の角ではなく
  180 − 角」に気づき、くり返しで正方形・正六角形、**内角のきまり 180 ×（角の数 − 2）÷ 角の数** で正七角形をかく。
  **発展の 2 つは書籍と変える**（星・円に近づける）。
- **変数は使わない**。角の数は 7 などを直接書く。辺の数を変数にして正 n 角形をかき分けるのは書籍に任せる。
- どのチャレンジも緑の旗でかく。ペン（拡張機能）はチャレンジを開くと読み込む（setup の `extensions: ['pen']`）。
  答えのプログラムは左に回す（形がステージの真ん中から上にかける）。判定は右に回しても左に回しても通す。
- 判定は**回る角度と回数**で見る（「図形が閉じた」「線を描いた」は `goal` で見られないので、その代わり）。
  角度は計算した値（ブロックの引数の値）で見るので、3 は演算のブロックで書いても数を直接書いても角度は同じだが、
  演算のブロック（`operator_multiply`・`operator_divide`）を使ったことも見る。
- 1 の課題の全文に、内側の角（60 度）と回る角度（120 度）の絵（`images/turn-angle.svg`）を出す。

| # | id | 課題 | 判定（`goal`。きっかけはどれも旗） |
|---|---|---|---|
| 1 | `polygon-l1-triangle` | 正三角形をかこう: ペンを下ろし、1 辺 100 歩の正三角形。60 度回すとうまくいかない理由を考え、回す角度を直す（クイズ: 1 つの角で何度回った？） | `pen_penDown`・`motion_movesteps` × 3・回す（右か左）120 度 × 3 |
| 2 | `polygon-l1-repeat` | くり返しで正多角形: 同じ組を「繰り返す」でまとめ、正方形と正六角形をかく（1 つの角は角の大きさの和から求める） | `control_repeat`・回す 90 度 × 4・回す 60 度 × 6（同じ実行でなくてよい） |
| 3 | `polygon-l1-heptagon` | 計算して正七角形: 回す角度を 180 −（180 ×（7 − 2）÷ 7）と演算のブロックで計算する（クイズ: 回る角度はどれ？） | `control_repeat`・`operator_multiply`・`operator_divide`・回す 51.42〜51.44 度 × 7（1 回の実行の中で。`together`） |
| 4（発展） | `polygon-l1-star` | 星をかこう: 同じ長さ・同じ角度を 5 回くり返して、とがりが 5 つの星（ヒントで正五角形の 72 度の 2 倍） | `control_repeat`・回す 144 度 × 5 |
| 5（発展） | `polygon-l1-circle` | 円に近づけよう: 角の数を増やして正三十六角形をかき、円に近づくことを確かめる（回る角度は 3 と同じきまり） | `control_repeat`・回す × 36（角度は問わない） |

このあと書籍の第 5 章で、辺の数を変数にしていろいろな正多角形をかき分け、正八角形を並べてペンの色を少しずつ変える
幾何学模様をかける（関連する教材の紹介の 1 文。コースの `materials` の `kirakira-ruby-ch5`）。指導案は `assignments/src/es-lesson-plan/math5-polygon.html`（下の節）。

### コース「マイクロビットで万歩計をつくろう」のチャレンジ

理科・小学 6 年「電気の利用」のためのコース（書籍『小学生から楽しむ きらきら Ruby プログラミング』の第 6 章
「マイクロビットを使ってみよう！」への入り口・カテゴリはハードウェア）。コース id は `manpokei-wo-tsukurou`、文言は
`microbit.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。レッスンは 1 つ（`mbit-l1`
「LED とセンサーを使おう」）で、チャレンジ id は `mbit-l1-...`。

- **micro:bit More の拡張機能**（`microbitMore`。Ruby は `microbit.`）を使う。チャレンジを開くと拡張機能を読み込む
  （setup の `extensions: ['microbitMore']`）。micro:bit をつなぐのは児童（1 の最初のヒント）。micro:bit には
  **専用のファームウェア**を先生が入れておく（指導案の準備に書く）。
- 明るさのセンサーは使わない。**LED の模様**と**加速度センサー**（ふる・かたむける）だけにする。LED に好きな絵をかくのは
  子どもがみんな好きなので、必須に入れる。
- 判定はブロックの記録で見る（LED に何が出たかは `goal` で見られない）。模様は「[模様] を表示する」の引数 `MATRIX`
  （25 マスの 0 / 1 の文字。上の段から 5 マスずつ・1 が光る）を**正規表現**で比べる（数として比べると 25 けたが丸まる）。
- 「ゆさぶられたとき」などのハットとセンサーのブロックは、micro:bit をつながないと動かない。3〜5 は実機が要る
  （1・2 は旗で動くので、判定はつながなくても通る）。
- 文字を出すのは「[ ] を表示する」（`microbitMore_display`）と「文字 [ ] を [ ] ミリ秒間隔で流す」のどちらでもよい。
- 発展は、授業中に早く終わった子が進める（家に micro:bit が無い子が多いので、家でやる前提にしない）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1 | `mbit-l1-heart` | LED に模様を出そう: micro:bit をつなぎ、旗でハートの模様を 5×5 の LED に出す | 「[模様] を表示する」がハート（`0101011111111110111000100`）で動いた（きっかけは問わない） |
| 2 | `mbit-l1-draw` | 好きな絵をかこう: マス目に好きな絵をかいて LED に出す（クイズ: LED のマスはいくつ？） | 「[模様] を表示する」が、ハートと違い 1 マスでも光る模様で動いた |
| 3 | `mbit-l1-pedometer` | ふって万歩計: ふるたびに変数「歩数」を 1 ふやして LED に出す。旗で 0 にもどす（クイズ: ふったことを感じとった部品は？） | 「ゆさぶられたとき」などジェスチャーのハットの 1 回の実行で、「歩数」を変えると表示（`together`）＋ 変数「歩数」（ja-Hira `ほすう`・en `steps`）が 3 以上 |
| 4（発展） | `mbit-l1-dice` | ふってサイコロ: ふったら 1〜6 のどれかを LED に出す | ジェスチャーのハットの 1 回の実行で、「1 から 6 までの乱数」と表示（`together`） |
| 5（発展） | `mbit-l1-tilt` | かたむけてネコを動かそう: 左にかたむけると左へ、右にかたむけると右へ | 次のどちらか（`anyOf`）: 旗のスクリプトの 1 回の実行で、`control_forever`・傾きのブロック（`isTilted` / `getTiltAngle` / `getRoll`）・x を負の数で変える・正の数で変える ／ 左に傾いたときのハット（「[左] に傾いたとき」か「[左に傾いた] とき」）で x を負の数で変え、右に傾いたときのハットで x を正の数で変える |

このあと書籍の第 6 章で、micro:bit をふるとネコが進み、オニに見つかるとおわる「だるまさんが転んだ」を作れる
（関連する教材の紹介の 1 文。コースの `materials` の `kirakira-ruby-ch6`）。指導案は `assignments/src/es-lesson-plan/science6-microbit.html`。
本物の VM の確かめ（`challenge-goals-per-locale-microbit.test.js`）は、micro:bit をつながないので、ハット・センサー・表示の
ブロックの関数を差しかえて動かす（`test/helpers/lesson-goal-operations.js`）。実機での確かめは人間が行う。

### コース「ちほうクイズをつくろう」のチャレンジ

社会・小学 4 年「都道府県の様子」のためのコース（書籍『小学生から楽しむ きらきら Ruby プログラミング』の第 3 章
「なぞなぞゲームをつくろう！」への入り口・カテゴリはアプリ・ゲーム）。コース id は `chihou-quiz-wo-tsukurou`、文言は
`region.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。レッスンは 1 つ（`region-l1`
「県と地方のクイズ」）で、チャレンジ id は `region-l1-...`。

- **書籍とは題材を変える**: 県の名前から地方（8 地方区分）を当てるクイズ。学ぶ考え方（聞いて答える・分岐・変数・リスト）は章と合わせる。
- **「きょうからプログラマー」の「聞いて答えよう」「クイズ」と重なってよい**（前提にしない。じゅんびチェックの土台も持たない）。
  一度試しただけではどう使えるのかまだ分からないので、ここで目的のある使い方をして学びを確かにする。やっていない子も始められる。
- **答えはひらがなで入力する**（ja も。かな入力なら変換しなくてよい）。問題は鳥取県（ちゅうごく）・宮城県（とうほく）・香川県（しこく）。
  en は Tottori / Miyagi / Kagawa → Chugoku / Tohoku / Shikoku。変数・リストの名前は ja「得点」「番号」「県名」「地方」「にがて」、
  ja-Hira「とくてん」「ばんごう」「けんめい」「ちほう」「にがて」、en `score` / `number` / `prefectures` / `regions` / `review`（判定はどれでも通す）。
- 1 の判定は、**表記のゆれ**（ちゅうごく／ちゅうごくちほう／中国地方／Chugoku）をどれも正しい答えとして見る。子どものプログラムが
  「ちゅうごく」だけを正解にしていて「ちゅうごくちほう」で「ざんねん」と言っても、まちがえたときを試したことにはしない（ほかの地方で試す）。
- 3・4 の「◯番目」は変数「番号」で数える（Ruby の答えは `$県名[$番号 - 1]`。ブロックは「(県名) の (番号) 番目」）。
- 4 は書籍とちがい、まちがえた県を「にがて」にためて、最後に「にがて: 」とリストの中身（全部をつないだ文字）を言う
  （もう一度問題を出すのは、2 つのリストの番号を合わせる手間が大きいので、言うだけにした）。
- 5 は足したスプライトを押して紹介する。答えのプログラムはライブラリの建物（`Buildings`）に入れ（`spriteCodes`）、
  ネコには旗で「建物を押してね」と言う案内を入れる（`code`。判定には入れない）。ヒントに、住所や名前を書かない注意を入れる。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1 | `region-l1-ask` | ちほうクイズを出そう: 旗で「鳥取県は何地方？」と聞き、あっていれば「せいかい！」、ちがえば「ざんねん！ ちゅうごく地方だよ」（クイズ: もし〜なら でなければ） | 旗のスクリプトで、正しい答えのときに「せいかい」と言い（`said` の `answer`）、まちがった答えのときに「せいかい」を言わずに地方の名前を言った（分けずにいつも「せいかい！ ちゅうごく地方だよ」と言うプログラムは通さない。「不正解」「Incorrect」は「せいかい」に数えない） |
| 2 | `region-l1-score` | 3 問出して点数をつけよう: 変数「得点」を 0 にし、3 問を順に出して、あっていたら 1 ふやし、最後に得点を言う | 旗の 1 回の実行で `data_setvariableto`・ちがう問題の `sensing_askandwait` × 3（`distinct: 'QUESTION'`）・`data_changevariableby`（`together`）＋ 得点の値を言った（`equalsVariable`） |
| 3 | `region-l1-list` | リストから順番に出そう: 「県名」「地方」に 3 つずつ入れ、番号を 1 からふやして 3 回くり返す（クイズ: 問題をふやすにはどこを直す？） | リスト「県名」「地方」が 3 つ以上 ＋ 旗の 1 回の実行で `control_repeat`・`data_itemoflist` × 3・ちがう問題の `sensing_askandwait` × 3 |
| 4（発展） | `region-l1-weak` | にがてをおぼえよう: まちがえた県をリスト「にがて」にため、最後に「にがて: 」とつないで言う | リスト「にがて」が 1 つ以上で、中身がまちがえた県だけ（`wrongAnswers`。全部の県を入れるプログラムは通さない） ＋ 旗の 1 回の実行で `data_addtolist`・`data_listcontents` |
| 5（発展） | `region-l1-intro` | ふるさとを紹介しよう: スプライトを 1 つ足し、押したらちがう紹介の文を 3 つ順に言う | スプライト 2 つ以上 ＋ 押したときのスクリプトで、ちがう文の「言う」が 3 つ（`distinct: 'MESSAGE'`） |

このあと書籍の第 3 章で、乱数で出題し続けるなぞなぞゲームや、自分で描いた町の地図に紹介の場所を置いた紹介マップを作れる
（関連する教材の紹介の 1 文。コースの `materials` の `kirakira-ruby-ch3`）。指導案は `assignments/src/es-lesson-plan/social4-region.html`（下の節）。

### コース「キャッチゲームをつくろう」のチャレンジ

学級活動・総合（小学 5 年生〜）のためのゲームのコース（書籍『小学生から楽しむ きらきら Ruby プログラミング』の第 4 章
「シューティングゲームをつくろう！」への入り口・カテゴリはアプリ・ゲーム）。コース id は `catch-game-wo-tsukurou`、文言は
`catch.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。レッスンは 1 つ（`catch-l1`「リンゴをキャッチ」）で、
チャレンジ id は `catch-l1-...`。

- **題材は書籍と変える**（撃つのではなく、上から落ちるリンゴをボウルで受ける）。学ぶ考え方（キーで動かす・座標・
  〜まで繰り返す・当たり判定・得点の変数・乱数・クローン）は章とそろえる。
- どのチャレンジも新しい作品で、ネコをライブラリの **Bowl と Apple** に置きかえて始める（`setup.sprites`）。1 はボウル、
  2 からはリンゴを編集する（`sprites` の 1 つめが編集中になる）。ボウルを下（y = -130）に置く旗のプログラムは 1 の始めから
  入れておき、2 からはボウルに 1 の答えを入れておく（`setup.spriteCodes`）。3 からは前のチャレンジの答えから始める（`setup.code`）。
- 4 からは、キャッチしたら「キャッチ！と 1 秒言う」の代わりに得点をふやす（言っているあいだはリンゴが止まるため）。
- 変数は ja「得点」・ja-Hira「とくてん」・en `score`。言うことは「キャッチ！」（en "Caught!"）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1 | `catch-l1-bowl` | ボウルを左右に動かそう: 右と左の矢印キーで、下のボウルを左右に動かす | 右向き矢印キーのスクリプトで x を増やす `motion_changexby`、左向き矢印キーのスクリプトで x を減らす `motion_changexby` |
| 2 | `catch-l1-fall` | リンゴを落とそう: 旗でリンゴが上（y = 140）から落ち、端に触れるまで y を減らし、下まで来たら隠れる（クイズ: いつくり返しをやめる？） | 旗の 1 回の実行で `control_repeat_until`・y を減らす `motion_changeyby`・`looks_hide` |
| 3 | `catch-l1-catch` | キャッチしよう: 落ちるあいだに、ボウルに触れたら「キャッチ！」と言って隠れる（クイズ: 「もし」をどこに入れる？） | 旗の 1 回の実行で `control_repeat_until` と、`Bowl` に触れたかの `sensing_touchingobject` ＋「キャッチ」（en "Caught"）で始まることを言った |
| 4（発展） | `catch-l1-score` | 点数をつけよう: キャッチしたら得点を 1 ふやし、ずっと、乱数の x の上からまた落とす | 得点の変数が 3 以上 ＋ 旗の 1 回の実行で `control_forever`・`operator_random`・`data_changevariableby` |
| 5（発展） | `catch-l1-clone` | たくさん落とそう: もとのリンゴは隠れて 1 秒ごとに自分のクローンを作り、クローンが落ちて端で消える | 旗のスクリプトで `control_create_clone_of` が 3 回 ＋ クローンされたときのスクリプトの 1 回の実行で y を減らす `motion_changeyby` と `control_delete_this_clone` |

本物の VM のテスト（`challenge-goals-per-locale-catch.test.js`）は、レンダラーが無いので触れ方を y 座標で決める
（下の端は y < -150、ボウルは見えていて y < -80。`test/helpers/lesson-goal-operations.js`）。

このあと書籍の第 4 章で、タマを撃って、次々に現れる敵をやっつけるシューティングゲームを作れる（関連する教材 `kirakira-ruby-ch4`
の一言。文言は `catch.locale.js`）。
指導案は `assignments/src/es-lesson-plan/class5-catch-game.html`（下の節）。

### コース「きょうからプログラマー（Ruby）」のチャレンジ

Ruby のコース R1（言語は Ruby・EPIC #2806）。ブロックのコース「きょうからプログラマー」を終えた子（小学 5 年生〜）が、
同じプログラムを Ruby（version 2）で読み・書きかえ・書く。コース id は `kyou-kara-programmer-ruby`、文言は `ruby.locale.js`
（ja / ja-Hira / en。`lessons.locale.js` に spread する）。チャレンジ id は `ruby1-...`。

- ルビータブで始める（言語の既定。Ruby の版も 2 にする）。小学生向けなので、コースの `setup` で**ふりがなモード**を既定にする
  （Ruby の各行の上に日本語の読みが出る）。チャレンジの `setup` で上書きできる（0-1 はブロックと見比べるのでコードタブで始める）。
- レッスン 0（`ruby1-l0`「ルビータブをたんけんしよう」・`warmup`）と、レッスン 1〜4（数えるレッスン・16 チャレンジ。うち発展が 4）。
  レッスン 0 だけのあいだはクラス管理の課題に選べなかった（数えるチャレンジの無いコースは一覧に出さない。`assignableCourses`・
  `lib/classroom-course-picker.js`）が、レッスン 1〜3 が入ったので選べる。
- 関連する教材は、ブロックのコースと同じ書籍の第 1 章（`kirakira-ruby-ch1`）。題名・補足の文（「このコースで学ぶことが、
  本の第 1 章にまとまっているよ」）・短い文言も、ブロックのコースと同じキーを使う。
- レッスン 1〜4 は、どれも **読む → 書きかえる ×2 → 書く（発展）** の 4 チャレンジ。同じレッスンのプログラムを、読む段では答えの
  プログラムが入った状態で読み、書きかえる段ではその数・文字・▼ に当たるところを書きかえて動かす。書く段は白紙のルビータブで
  書く（小学生向けのコースなので発展・`advanced`。レッスンの ✓ は必須の 3 つ）。書く段のヒントは 3 段（ブロックの絵 → 穴あきの
  Ruby（`＿＿`）→ ▶ で動かす）で、最後の手段は「正解のプログラムを確認する」。命令一覧は、書く段のチャレンジで使う命令だけ
  （`allowedBlocks`）。作品の中の文字は ja / ja-Hira が同じひらがな、en は英語（`r1Code`）。変数とリストの名前は英字
  （`$count`・`$talk`・`$name`）。
- レッスン 4「おいかけっこ」は、ブロックのコースの「おいかけよう」（`blocks-l2-chase`）と「つかまえよう」（`blocks-l3-catch`）の Ruby。
  読む・書きかえる段は「つかまえよう」の答え（ネコがネズミ `Mouse1` を追いかけ、ふれたら言う）で始め、ネズミのプログラム
  （ずっとマウスのポインターへ行く）は `setup.spriteCodes` で入れる（いなければライブラリから足す）。ルビータブに出るのはネコの
  プログラム。書く段は「おいかけよう」（ネコがマウスのポインターを追いかける）を白紙から書く。
- レッスン 0 は、ブロックのコースのレッスン 0 と同じく **1 ページで 1 つの操作**を指し、できたら自分で次のページへ進む
  （`autoAdvanceHints`）。ルビータブの中は `ruby-editor`・`ruby-toolbar` と、押すもの `rubyLine`・`rubyRun`・`rubyCommandList`
  で指す（下の「ヒントの吹き出し」）。ブロックと見比べるページは、吹き出しにブロックの絵と Ruby（`ruby`）を並べる。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 0-1 | `ruby1-l0-open` | ルビータブをひらこう: コードタブの「旗が押されたとき・10 歩動かす」で始め、ルビータブで同じプログラムが Ruby の文（`move(10)`）になっているのを見比べ、ルビータブのまま緑の旗で動かす | 旗のスクリプトで `motion_movesteps` が動いた ＋ `tab`（`ruby`） |
| 0-2 | `ruby1-l0-run` | ▶ で動かそう: ツールバーの ▶（カーソルのある行のスクリプトを動かす）でネコを動かす | `trigger: {click: 'any'}`（▶ でも旗でも）で `motion_movesteps`・`motion_turnright` が動いた ＋ `tab`（`ruby`） |
| 0-3 | `ruby1-l0-edit` | 数を書きかえよう: `turn_right(15)` の 15 をほかの数に書きかえて動かす | 15 でない `motion_turnright` が動いた ＋ `rubyEdited` |
| 0-4 | `ruby1-l0-command-list` | 命令一覧から入れよう: ツールバーの「命令一覧」から「右に 15 度回す」を選んで `move(10)` の下に入れて動かす。パレット（命令一覧）は旗・歩動かす・度回すだけ。一覧ははじめから開いている（ブラウザが覚えた開閉）ので、ヒント 1 はスイッチを押させず（押すと閉じる）、一覧が出ていることを見せて「進める」で進む。出ていないときだけスイッチを押す | `motion_movesteps`・`motion_turnright` が動いた ＋ `rubyEdited` |
| 1-1 | `ruby1-l1-read` | Rubyを読もう（キーとクリック）: `when_key_pressed("right arrow")`（`move(10)`）と `when_clicked`（`say("こんにちは！", 2)`）を読み、「10 歩動かす」「このスプライトが押されたとき」「「こんにちは！」と 2 秒言う」が何行目かを答える | `partQuiz`（`count: 3`） |
| 1-2 | `ruby1-l1-edit-say` | 言うことを書きかえよう: `say` の「こんにちは！」を自分の言葉にして、ネコを押す | ネコを押したときに「こんにちは！」でない `looks_sayforsecs` が動いた ＋ `rubyEdited` |
| 1-3 | `ruby1-l1-edit-key` | キーを書きかえよう: `"right arrow"` を `"space"` にして、そのキーで動かす | 右向き矢印キーでないキーで `motion_movesteps` が動いた ＋ `rubyEdited` |
| 1-4 ☆ | `ruby1-l1-write` | 旗のプログラムを書こう: 白紙に `when_flag_clicked`・`move`・`say` を書く | 旗で `motion_movesteps` と `looks_say(forsecs)` が動いた ＋ `rubyEdited` |
| 2-1 | `ruby1-l2-read` | Rubyを読もう（くり返しと、もし）: `4.times`（正方形）と `when_clicked` の `loop`・`if touching?("_mouse_")`・`else` を読み、「4 回繰り返す」「ずっと」「でなければ」が何行目かを答える | `partQuiz`（`count: 3`） |
| 2-2 | `ruby1-l2-edit-times` | 回数と角度を書きかえよう: `3.times`・`turn_right(120)` にして三角形にする | 旗で `control_repeat` と 90 でない `motion_turnright` が動いた ＋ `rubyEdited` |
| 2-3 | `ruby1-l2-edit-if` | もしのときの言葉を書きかえよう: `if` の下の `say` の言葉を変え、ネコを押してマウスのポインターを当てる | ネコを押したスクリプトで `sensing_touchingobject` と、もとの 2 つの言葉でない `looks_say` が動いた ＋ `rubyEdited` |
| 2-4 ☆ | `ruby1-l2-write` | くり返しを書こう: 白紙に `10.times`（`move(10)`・`turn_right(36)`）を書く | 旗で `control_repeat`・`motion_movesteps`・`motion_turnright` が動いた ＋ `rubyEdited` |
| 3-1 | `ruby1-l3-read` | Rubyを読もう（聞く・変数・リスト・メッセージ）: `ask`・`$talk.push(answer)`・`$count += 1`・`broadcast` / `when_receive` を読み、「聞いて待つ」「答えをリストに追加する」「メッセージを受け取ったとき」が何行目かを答える | `partQuiz`（`count: 3`） |
| 3-2 | `ruby1-l3-edit-ask` | 聞くことを書きかえよう: `ask` の質問を変えて、ネコを押して答える | ネコを押したスクリプトで、もとの質問でない `sensing_askandwait` が動いた ＋ `rubyEdited` |
| 3-3 | `ruby1-l3-edit-count` | 変数の変え方を書きかえよう: `$count += 1` を `+= 10` にする | ネコを押したスクリプトで、1 でない `data_changevariableby` が動いた ＋ `rubyEdited` |
| 3-4 ☆ | `ruby1-l3-write` | 聞いて覚えるプログラムを書こう: 白紙に `ask`・`$name = answer`・`say($name, 2)` を書く | 旗で `sensing_askandwait` と `data_setvariableto` が動いた ＋ `rubyEdited` |
| 4-1 | `ruby1-l4-read` | Rubyを読もう（おいかけっこ）: ネコの `loop` の中の `point_towards("Mouse1")`・`move(10)`・`if touching?("Mouse1")`・`say` を読み、「Mouse1 へ向ける」「もし Mouse1 にふれたなら」「「つかまえた！」と言う」が何行目かを答える | `partQuiz`（`count: 3`） |
| 4-2 | `ruby1-l4-edit-speed` | 追いかける速さを書きかえよう: `move(10)` を `move(5)` にする | 旗で、ネズミ（マウスのポインターでない）への `motion_pointtowards` と、10 でない `motion_movesteps` が動いた ＋ `rubyEdited` |
| 4-3 | `ruby1-l4-edit-say` | つかまえたときの言葉を書きかえよう: `say("つかまえた！")` の言葉を変えて、ネズミをつかまえる | 旗で、ネズミへの `motion_pointtowards`・スプライトへの `sensing_touchingobject`・「つかまえた！」でない `looks_say` が動いた ＋ `rubyEdited` |
| 4-4 ☆ | `ruby1-l4-write` | 追いかけるプログラムを書こう: 白紙に `loop`（`point_towards("_mouse_")`・`move(10)`）を書く | 旗で、マウスのポインターへの `motion_pointtowards` と `motion_movesteps` が動いた ＋ `rubyEdited` |

☆ は発展。読む段の問いの行は、`ruby-course.test.js` がルビータブの Ruby（ブロックから作る・version 2）と同じ行であることを確かめる。

判定は結果で見る（ルビータブにいて動いた・ルビータブで書きかえて動いた）。Ruby の文の形は見ない。仕様のテストは
`test/unit/lib/lessons/ruby-course.test.js`。

### コース「正多角形をかこう（Ruby）」のチャレンジ

Ruby のコース R2（言語は Ruby・EPIC #2806）。ブロックのコース「正多角形をかこう」の Ruby 版で、`pen.down`・`N.times`・
`360 / n`・変数を学ぶ。数を変えるだけで図形が変わる、Ruby の良さを見せる。コース id は `seitakakkei-wo-kakou-ruby`、
文言は `ruby2.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。チャレンジ id は `ruby2-...`。

- カテゴリは音と図形、対象は算数・小学 5〜6 年生（ブロックのコース「正多角形をかこう」と R1 を終えた子）。
  コースの `setup` で**ふりがなモード**と**ペン**（`extensions: ['pen']`）を既定にする（どのチャレンジもペンでかく）。
- レッスン 0 は無い（ルビータブの使い方は R1 のレッスン 0 で覚える）。レッスン 1〜3 は R1 と同じ
  **読む → 書きかえる ×2 → 書く（発展）** の 4 チャレンジ（12 チャレンジ。うち発展が 3）。
- 書きかえる段は、どれも**数だけ**を書きかえて図形を変える。レッスン 1 は回る角度を直接書き、レッスン 2 は回る角度を
  `360 / 角の数` で計算し（式の形は見ない。`45` と直接書いても通す）、レッスン 3 は角の数を変数 `$n` にして
  `$n = 6` の 1 か所を変えるだけで図形を変える。角の数は 360 を割り切れるものだけを使う（Ruby の整数の割り算で迷わないように）。
- 判定はブロックのコースと同じく**回る角度と回数**で見て（右に回しても左に回しても通す）、`rubyEdited` を足す。
  答えのプログラムは左に回す（形がステージの真ん中から上にかける）。
- 関連する教材は、ブロックのコースと同じ書籍の第 5 章（`kirakira-ruby-ch5`）。

| # | id | 課題 | 判定（`goal`。きっかけはどれも旗） |
|---|---|---|---|
| 1-1 | `ruby2-l1-read` | Rubyを読もう（ペンとくり返し）: 正方形（`pen.clear`・`pen.down`・`4.times`・`move(100)`・`turn_left(90)`）を読み、「ペンを下ろす」「4 回繰り返す」「左に 90 度回す」が何行目かを答える | `partQuiz`（`count: 3`） |
| 1-2 | `ruby2-l1-edit-hexagon` | 正六角形にしよう: `4.times` を `6.times`、`turn_left(90)` を `turn_left(60)` に | `control_repeat`・回す 60 度 × 6 ＋ `rubyEdited` |
| 1-3 | `ruby2-l1-edit-size` | 大きさを変えよう: `move(100)` の数を変える | `control_repeat`・100 でない `motion_movesteps` ＋ `rubyEdited` |
| 1-4 ☆ | `ruby2-l1-write` | 正三角形を書こう: 白紙に書く（回るのは 180 − 60 = 120 度） | `pen_penDown`・`control_repeat`・回す 120 度 × 3 ＋ `rubyEdited` |
| 2-1 | `ruby2-l2-read` | Rubyを読もう（角度の計算）: 正六角形（`6.times`・`move(60)`・`turn_left(360 / 6)`）を読み、「全部消す」「6 回繰り返す」「左に（360 ÷ 6）度回す」が何行目かを答える | `partQuiz`（`count: 3`） |
| 2-2 | `ruby2-l2-edit-octagon` | 正八角形にしよう: 2 か所の 6 を 8 に | `control_repeat`・回す 45 度 × 8 ＋ `rubyEdited` |
| 2-3 | `ruby2-l2-edit-circle` | 円に近づけよう: 角の数を 36 に、`move(60)` を `move(10)` に | `control_repeat`・回す 10 度 × 36 ＋ `rubyEdited` |
| 2-4 ☆ | `ruby2-l2-write` | 正十角形を書こう: 白紙に、角度を `360 / 10` で書く | `pen_penDown`・`control_repeat`・回す 36 度 × 10 ＋ `rubyEdited` |
| 3-1 | `ruby2-l3-read` | Rubyを読もう（変数）: `$n = 6`・`$n.times`・`turn_left(360 / $n)` を読み、「n を 6 にする」「n 回繰り返す」「左に（360 ÷ n）度回す」が何行目かを答える | `partQuiz`（`count: 3`） |
| 3-2 | `ruby2-l3-edit-n` | 変数だけを変えよう: `$n = 6` の 6 だけをほかの数に | 1 回の実行の中で、6 でない `data_setvariableto`・`control_repeat`・60 度でない回す ＋ `rubyEdited` |
| 3-3 | `ruby2-l3-edit-star` | 星をかこう: `$n = 5` にして、`360 / $n` を `720 / $n` に（2 周して 5 つのとがり）。`move(60)` を `move(150)` にして大きくする（辺が 60 だと中央のネコに隠れる。判定は辺の長さによらない） | `control_repeat`・回す 144 度 × 5 ＋ `rubyEdited` |
| 3-4 ☆ | `ruby2-l3-write` | 変数で正五角形を書こう: 白紙に `$n = 5`・`$n.times`・`360 / $n` を書く | 1 回の実行の中で `pen_penDown`・`data_setvariableto`・`control_repeat`・回す 72 度 × 5 ＋ `rubyEdited` |

☆ は発展。書く段のヒントは R1 と同じ 3 段（ブロックの絵 → 穴あきの Ruby → ▶ で動かす）で、命令一覧は書く段で使う命令だけ
（ペン・くり返す・歩動かす・回す。レッスン 2・3 は割り算、レッスン 3 は変数も）。読む段の問いの行は、`ruby-polygon-course.test.js` が
ルビータブの Ruby（ブロックから作る・version 2）と同じ行であることを確かめる。仕様のテストは
`test/unit/lib/lessons/ruby-polygon-course.test.js`。

### コース「ちほうクイズをつくろう（Ruby）」のチャレンジ

Ruby のコース R3（言語は Ruby・EPIC #2806）。ブロックのコース「ちほうクイズをつくろう」の Ruby 版で、`==`（くらべる）と
配列（リスト）を学ぶ。コース id は `chihou-quiz-wo-tsukurou-ruby`、文言は `ruby3.locale.js`（ja / ja-Hira / en。
`lessons.locale.js` に spread する）。チャレンジ id は `ruby3-...`。

- カテゴリはアプリ・ゲーム、対象は社会・小学 5〜6 年生（ブロックのコース「ちほうクイズをつくろう」と R1 を終えた子）。
  コースの `setup` で**ふりがなモード**を既定にする。
- レッスン 0 は無い（ルビータブの使い方は R1 のレッスン 0 で覚える）。レッスン 1〜2 は R1 と同じ
  **読む → 書きかえる ×2 → 書く（発展）** の 4 チャレンジ（8 チャレンジ。うち発展が 2）。
- 答えのプログラムはブロックのコースと同じもの（レッスン 1 はブロックのコースの 1、レッスン 2 は 3）で、
  変数とリストの名前だけを英字（`$prefectures`・`$regions`・`$number`）にする（R1 と同じ。Ruby の名前を日本語で打たなくてよい）。
  作品の中の文字（問い・言う言葉・県と地方）は locale で変える（ブロックのコースと同じ `REGION_WORDS`）。
- リストは `$prefectures.clear` と `$prefectures.push("鳥取")` で作り、`$regions[$number - 1]` で取り出す
  （ルビータブに出る形と同じ。Ruby の配列は 0 番から数えるので `$number - 1`）。
- 判定はブロックのコースと同じく**言った文字・答え・リストの中身**で見て、`rubyEdited` を足す。Ruby の文の形は見ない。
- 関連する教材は、ブロックのコースと同じ書籍の第 3 章（`kirakira-ruby-ch3`）。

| # | id | 課題 | 判定（`goal`。きっかけはどれも旗） |
|---|---|---|---|
| 1-1 | `ruby3-l1-read` | Rubyを読もう（== でくらべる）: 1 問のクイズ（`ask`・`if answer == "ちゅうごく"`・`else`）を読み、「聞いて待つ」「もし 答え = ちゅうごく なら」「でなければ」が何行目かを答える | `partQuiz`（`count: 3`） |
| 1-2 | `ruby3-l1-edit-question` | 問題を変えよう: 鳥取県を宮城県に、`==` の右を「とうほく」に | 鳥取県でない問いの `sensing_askandwait` ＋ 「ちゅうごく」でない答えに「せいかい」と言った ＋ `rubyEdited` |
| 1-3 | `ruby3-l1-edit-say` | ほめる言葉を変えよう: 「せいかい！」を好きな言葉に | 正しい答えに「せいかい！」でない言葉を言った ＋ `rubyEdited` |
| 1-4 ☆ | `ruby3-l1-write` | クイズを書こう: 白紙に、香川県の 1 問のクイズを書く | `sensing_askandwait`・`control_if_else` ＋ 「せいかい」と言った・「せいかい」でない言葉を言った ＋ `rubyEdited` |
| 2-1 | `ruby3-l2-read` | Rubyを読もう（リスト）: リストに入れた 3 問を順に出すプログラムを読み、「鳥取 を prefectures に追加する」「もし 答え = regions の number 番目 なら」「number を 1 ずつ変える」が何行目かを答える | `partQuiz`（`count: 3`） |
| 2-2 | `ruby3-l2-edit-add` | 問題を 1 つふやそう: 2 つのリストに大分・きゅうしゅうを `push` し、`3.times` を `4.times` に | リスト「prefectures」「regions」が 4 つ以上 ＋ 1 回の実行の中で `control_repeat`・ちがう問い 4 つ ＋ `rubyEdited` |
| 2-3 | `ruby3-l2-edit-item` | 問題を入れかえよう: 2 番目の宮城・とうほくを長野・ちゅうぶに | はじめのリストに無い地方の答えに「せいかい」と言った ＋ `rubyEdited` |
| 2-4 ☆ | `ruby3-l2-write` | リストを順に言おう: 白紙に、リストに県を 3 つ入れ、`$number` を 1 ずつふやして順に言う | リスト「prefectures」が 3 つ以上 ＋ 1 回の実行の中で `control_repeat`・`data_itemoflist` × 3・ちがう言葉を 3 つ言う ＋ `rubyEdited` |

☆ は発展。書く段のヒントは R1 と同じ 3 段（ブロックの絵 → 穴あきの Ruby → ▶ で動かす）で、命令一覧は書く段で使う命令だけ。
読む段の問いの行は、`ruby-region-course.test.js` がルビータブの Ruby（ブロックから作る・version 2・ja / ja-Hira / en）と
同じ行であることを確かめる。仕様のテストは `test/unit/lib/lessons/ruby-region-course.test.js`。

### コース「リズムをつくろう（Ruby）」のチャレンジ

Ruby のコース R4（言語は Ruby・EPIC #2806）。ブロックのコース「リズムをつくろう」の Ruby 版で、音楽の命令
（`music.play_drum`・`music.rest`・`music.instrument`・`music.play_note`）とくり返しを学ぶ。コース id は `rizumu-wo-tsukurou-ruby`、
文言は `ruby4.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。チャレンジ id は `ruby4-...`。

- カテゴリは音と図形、対象は音楽・小学 5〜6 年生（ブロックのコース「リズムをつくろう」と R1 を終えた子）。
  コースの `setup` で**ふりがなモード**と**音楽**（拡張機能）を既定にする。
- レッスン 0 は無い。レッスン 1〜2 は R1 と同じ **読む → 書きかえる ×2 → 書く（発展）** の 4 チャレンジ（8 チャレンジ。うち発展が 2）。
- 答えのプログラムはブロックのコースと同じもの（レッスン 1 はブロックのコースの 2「くり返して 4 小節」、レッスン 2 は 5「キーでメロディ」。
  楽器はピアノ（1）から始める）。拍はブロックのコースと同じ Scratch の数え方（4 分音符 = 1 拍・8 分音符 = 0.5 拍）。
- 書きかえる段は**数だけ**を書きかえて音を変える（ドラムの種類・くり返す回数・楽器・音の高さ）。`drum:`・`instrument` の数はブロックの ▼ の番号と同じ。
- 読む段の問いは、プログラムの中で**同じ文の行がほかに無い行**だけにする（ドラムの行は 3 つ同じなので聞かない）。
- 判定はブロックのコースと同じく**鳴らしたドラム・音符・楽器と回数**で見て、`rubyEdited` を足す。Ruby の文の形は見ない。
- 関連する教材は、ブロックのコースと同じ書籍の第 2 章（`kirakira-ruby-ch2`）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `ruby4-l1-read` | Rubyを読もう（ドラムとくり返し）: 「タン・タン・タン・ウン」を `4.times` でくり返すプログラムを読み、「4 回繰り返す」「1 拍休む」「「4 回繰り返す」のおわりの end」が何行目かを答える | `partQuiz`（`count: 3`） |
| 1-2 | `ruby4-l1-edit-drum` | ドラムの音を変えよう: 1 つ目の `drum: 1` を `drum: 2` に | 旗で、スネアドラム（1）でないドラムを鳴らした ＋ `rubyEdited` |
| 1-3 | `ruby4-l1-edit-times` | くり返す回数を変えよう: `4.times` を `8.times` に | 旗で、4 回でない `control_repeat` とドラムを 1 回の実行の中で ＋ `rubyEdited` |
| 1-4 ☆ | `ruby4-l1-write` | 「ドン・タン」を書こう: 白紙に、バスドラム（2）とスネアドラム（1）を交互に 8 回くり返す | 旗で、1 回の実行の中で `control_repeat`・バスドラム・スネアドラム ＋ `rubyEdited` |
| 2-1 | `ruby4-l2-read` | Rubyを読もう（楽器と音符）: 旗で楽器をピアノにし、1・2・3 のキーでド・レ・ミを鳴らすプログラムを読み、「楽器を ピアノ にする」「1 キーが押されたとき」「62 の音符を 1 拍鳴らす」が何行目かを答える | `partQuiz`（`count: 3`） |
| 2-2 | `ruby4-l2-edit-instrument` | 楽器を変えよう: `music.instrument = 1` を 3 などに | ピアノ（1）でない楽器にした ＋ `rubyEdited` |
| 2-3 | `ruby4-l2-edit-note` | 音を変えよう: 3 のキーの `note: 64`（ミ）を `note: 67`（ソ）に | 3 のキーで、64 でない音符を鳴らした ＋ `rubyEdited` |
| 2-4 ☆ | `ruby4-l2-write` | メロディをくり返そう: 白紙に、旗で「ド・レ・ミ」（0.5・0.5・1 拍）を 2 回くり返す | 旗で、1 回の実行の中で `control_repeat`・ちがう音符 3 つ ＋ `rubyEdited` |

☆ は発展。書く段のヒントは R1 と同じ 3 段（ブロックの絵 → 穴あきの Ruby → ▶ で動かす）で、命令一覧は書く段で使う命令だけ。
読む段の問いの行は、`ruby-rhythm-course.test.js` がルビータブの Ruby（ブロックから作る・version 2）と同じ行であることを
確かめる。仕様のテストは `test/unit/lib/lessons/ruby-rhythm-course.test.js`。

### コース「キャッチゲームをつくろう（Ruby）」のチャレンジ

Ruby のコース R5（言語は Ruby・EPIC #2806）。ブロックのコース「キャッチゲームをつくろう」の Ruby 版で、イベント
（旗・矢印キー・`until`・`if touching?`）とクローン（`create_clone`・`when_start_as_a_clone`・`delete_this_clone`）を学ぶ。
コース id は `catch-game-wo-tsukurou-ruby`、文言は `ruby5.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。
チャレンジ id は `ruby5-...`。

- カテゴリはアプリ・ゲーム、対象は学級活動・小学 5〜6 年生（ブロックのコース「キャッチゲームをつくろう」と R1 を終えた子）。
  コースの `setup` で**ふりがなモード**を既定にする。
- レッスン 0 は無い。レッスン 1〜2 は R1 と同じ **読む → 書きかえる ×2 → 書く（発展）** の 4 チャレンジ（8 チャレンジ。うち発展が 2）。
- どのチャレンジもネコを Apple と Bowl に置きかえて始め（`setup.sprites`）、ボウルに矢印キーで動くプログラムを入れておく
  （`setup.spriteCodes`）。ルビータブに出るのはリンゴのプログラム。1-4 だけはボウルが白紙で、リンゴに 1-1 のプログラムを入れておく。
- 答えのプログラムはブロックのコースと同じもの（レッスン 1 はブロックのコースの 3「キャッチしよう」、レッスン 2 は 5「たくさん落とそう」）。
  得点の変数は英字の `$score`（R1・R3 と同じ）。「〜ずつ変える」の負の数はルビータブに出る形と同じ `self.y -= 5` と書く。
- 判定はブロックのコースと同じく**動いた結果**（落ちる速さ・言った言葉・クローンを作る間・得点のふやし方）で見て、`rubyEdited` を足す。
  Ruby の文の形は見ない。
- 関連する教材は、ブロックのコースと同じ書籍の第 4 章（`kirakira-ruby-ch4`）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `ruby5-l1-read` | Rubyを読もう（落とすとキャッチ）: リンゴが落ちてボウルに触れたら「キャッチ！」と言うプログラムを読み、「端に触れたまで繰り返す」「y座標を -5 ずつ変える」「もし Bowl に触れたなら」が何行目かを答える | `partQuiz`（`count: 3`） |
| 1-2 | `ruby5-l1-edit-speed` | 落ちる速さを変えよう: `self.y -= 5` を `self.y -= 10` に | 旗で、`control_repeat_until` と、-5 でない下向きの `motion_changeyby` を 1 回の実行の中で ＋ `rubyEdited` |
| 1-3 | `ruby5-l1-edit-say` | キャッチしたときの言葉を変えよう: 「キャッチ！」を「やったね！」などに | 旗で、Bowl に触れて「キャッチ！」でない言葉を言った ＋ `rubyEdited` |
| 1-4 ☆ | `ruby5-l1-write` | ボウルを動かそう: 白紙のボウルに、右と左の矢印キーで 10 ずつ動くプログラムを書く | 右向き矢印キーで x が増え、左向き矢印キーで x が減った ＋ `rubyEdited` |
| 2-1 | `ruby5-l2-read` | Rubyを読もう（クローン）: 1 秒ごとにクローンを作り、クローンが落ちるプログラムを読み、「自分自身のクローンを作る」「クローンされたとき」「このクローンを削除する」が何行目かを答える | `partQuiz`（`count: 3`） |
| 2-2 | `ruby5-l2-edit-wait` | クローンを作る間を変えよう: `sleep(1)` を `sleep(0.5)` に | 旗で、クローンを作り、1 秒でない間を待った ＋ `rubyEdited` |
| 2-3 | `ruby5-l2-edit-score` | 得点のふやし方を変えよう: `$score += 1` を `$score += 10` に | クローンされたときのスクリプトで、1 でない数だけ変数を変えた ＋ `rubyEdited` |
| 2-4 ☆ | `ruby5-l2-write` | クローンを書こう: 白紙のリンゴに、隠れて 3 つのクローンを作り、クローンが落ちて端で消えるプログラムを書く | 旗でクローンを 3 つ作り、クローンが下へ動いて消えた ＋ `rubyEdited` |

☆ は発展。書く段のヒントは R1 と同じ 3 段（ブロックの絵 → 穴あきの Ruby → ▶ で動かす）で、命令一覧は書く段で使う命令だけ。
読む段の問いの行は、`ruby-catch-course.test.js` がルビータブの Ruby（ブロックから作る・version 2・ja / ja-Hira / en）と
同じ行であることを確かめる。仕様のテストは `test/unit/lib/lessons/ruby-catch-course.test.js`。

### コース「日本語タブをたんけんしよう」のチャレンジ

高校の情報Ⅰの最初のコース H0（`info1-h0-japanese-tab`・言語は日本語（`LANGUAGES.DNCL`）・高 1。[EPIC #3617](https://github.com/smalruby/smalruby3-editor/issues/3617)）。
日本語タブ（日本語モード・共通テスト用プログラム表記）で書く最初のコース。文言は `lib/lessons/info1.locale.js`。方針は
[`design.md` の「高校の情報Ⅰのコース」](design.md#高校の情報ⅰのコース)。

- **どのチャレンジも日本語タブで始める**（言語の既定・`challenge-setup.js`。1-1 だけはブロックと見比べるのでコードタブで始める）。
  日本語タブに鍵がかからないよう、レッスン 0 にもレッスン 1 にも `allowDnclMode: true` を書く。コースの `setup` でコンソールの拡張機能
  （`smalrubyConsole`）を読み込む（「表示する」はコンソールのブロック）。プログラムにハットは無く、日本語タブの ▶・緑の旗は
  ハットの無いプログラムを押して動かす（判定は `trigger: {click: 'any'}`）。
- **日本語タブの無い表示の言葉（英語など）では、レッスン表にこのコースを出さない**（`coursesForLibrary`・`lib/lessons/library-filter.js`）。
  文言は 3 つの言葉にそろえる。
- **入口は 2 つ**: レッスン 0（`warmup`）のじゅんびチェックで、中学校までにブロックで学ぶ順次・くり返し・もし・変数を聞く
  （土台はブロックのコースの `blocks-l1-click-say`・`blocks-l1-repeat`・`blocks-l1-if`・`blocks-l1-count`）。全部できた生徒は
  そのままレッスン 1 へ、初めての生徒はまちがえた問いのブロックのチャレンジが「おすすめ」に出るので、そこから始める。
- 判定は結果で見る（コンソールに何を表示したか = `smalrubyConsole_print` の `TEXT`）。どのチャレンジにもふりかえりのクイズがある。
  1-4・1-5 は、「もし」・くり返しと表示を 1 回の実行の中で見る（`together`。前に動かした記録と、値だけを書いて表示した記録を合わせない）。

| # | id | 中身 | できた の判定 |
|---|---|---|---|
| 0 | `info1-h0-l0-readiness` | じゅんびチェック（4 問） | `readinessCheck`（`count: 4`） |
| 1-1 | `info1-h0-l1-open` | 日本語タブをひらこう: コードタブの「(こんにちは) を表示する」で始め、日本語タブで `表示する("こんにちは")` と見比べ、緑の旗で動かす | 「こんにちは」を表示した ＋ `tab`（`japanese`） |
| 1-2 | `info1-h0-l1-run` | ▶ で動かそう: 3 行の「表示する」が上から順に動く（順次） | 最後の行の「こんばんは」を表示した |
| 1-3 | `info1-h0-l1-edit` | 書きかえよう: `" "` の中の文字を書きかえて動かす | 「こんにちは」でない文字を表示した |
| 1-4（発展） | `info1-h0-l1-command-list` | 命令一覧から入れよう: 「もし … ならば:」を入れ、`tensu >= 60` なら「合格」と表示する | 「もし」（`control_if` か `control_if_else`）が動き、「合格」を表示した（`together`） |
| 1-5（発展） | `info1-h0-l1-loop` | 行番号で読もう: 1 から 5 まで表示するくり返しを、10 まで表示するように書きかえる | くり返し（`control_repeat_until`）の中で 10 を表示した（`together`） |

### コース「順に・もし・くり返し」のチャレンジ

高校の情報Ⅰのコース H1（言語は日本語・EPIC #3617）。単元は `情報I (3) ア(イ)・イ(イ)`（コースの説明に書く）。
中学校までの順次・分岐・反復を、日本語タブ（共通テスト用プログラム表記）で読み、**手でトレース表を書いて予想してから実行し、
照らし合わせて直す**（「予想 → 実行 → 照らし合わせ → 直す」）。コース id は `jun-ni-moshi-kurikaeshi`、文言は
`info1-h1.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する。ja は「です・ます」）。チャレンジ id は `h1-...`。

- カテゴリはきほん、対象は情報・高校 1 年生。言語の既定で日本語タブ・日本語モードで始める。どのレッスンも `allowDnclMode: true`。
- レッスン 0 は無い。レッスン 1「順に・もし」・レッスン 2「くり返し」は、それぞれ トレース → 直す → 書きかえる（必須 3）と発展 1 の
  4 チャレンジ（8 チャレンジ。うち発展が 2）。パレットと命令一覧は絞らない（日本語モードの絞り込みだけ）。
- プログラムは Ruby（`@変数`・`console.puts`）で持ち、日本語タブには日本語にして見せる。数える繰り返しは `while` と `@i += 1` で
  書くと「i を 1 から 5 まで 1 ずつ増やしながら繰り返す」に戻る。日本語の表示は `表示する`（コンソール）。
  問題は共通テストの問題を写さず、表記をまねた自作のもの。
- トレース表は**手で（ノート・ワークシートに）書く**。画面にトレース表の機能は無い（トレースの機能は EPIC #3678）。
- 判定はどれも**結果（変数の値）**で見る（`variable`）。日本語のプログラムの形は見ない。トレースするチャレンジは、入っている
  プログラムを実行すれば「できた」になり、直す・書きかえるチャレンジは、入っているプログラムのままでは「できた」にならない。
  知識（代入・条件の順・初期化と増分の場所）は、どのチャレンジにも付けたふりかえりのクイズで確かめる。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `h1-l1-swap-trace` | 値の入れかえをトレースしよう: `t = a`・`a = b`・`b = t` を a・b・t の表で追い、予想してから実行する | `a` が 5・`b` が 3 |
| 1-2 | `h1-l1-swap-fix` | 入れかえの誤りを直そう: `a = b`・`b = a` で両方 5 になる誤りを直す | `a` が 5・`b` が 3 |
| 1-3 | `h1-l1-branch` | 「もし」をトレースして、値を変えよう: 75 点の枝を表で追い、`ten` を 60 より小さくして C を予想して確かめる | `ten` が 60 より小さく、`hyouka` が C |
| 1-4 ☆ | `h1-l1-branch-order` | 条件の順の誤りを直そう: `ten >= 60` を先に調べて 90 点が B になる誤りを、90 点のまま直す | `ten` が 90・`hyouka` が A |
| 2-1 | `h1-l2-sum-trace` | 数える繰り返しをトレースしよう: 1 から 5 までの合計を i・goukei の表で追う | `goukei` が 15 |
| 2-2 | `h1-l2-init-fix` | 初期化の場所の誤りを直そう: `goukei = 0` をくり返しの中に書いて 5 になる誤りを直す | `goukei` が 15 |
| 2-3 | `h1-l2-while-rewrite` | 条件の繰り返しに書きかえよう: 合計が 100 を超えるまで足す。初期化と増分を自分で置く | `goukei` が 105 |
| 2-4 ☆ | `h1-l2-doubling` | 2 倍をくり返す回数を数えよう: 白紙から、1 を 2 倍して 1000 を超えるまでの回数を数える | `x` が 1024・`kaisu` が 10 |

☆ は発展。2-3 は増分を足し算の前に置くか後に置くかで i の初期値が変わるので、判定は合計だけを見る。
仕様のテストは `test/unit/lib/lessons/info1-h1-course.test.js`（日本語タブに出る形と、本物の VM で答えが「できた」になり、
入っているプログラムのままではならないこと）。

### コース「配列で合計・平均・最大・最小」のチャレンジ

高校の情報Ⅰのコース H2（言語は日本語・EPIC #3617）。日本語タブ（共通テスト用プログラム表記）で、添字が 1 から始まる
1 次元の配列を、くり返しで 1 つずつ読む。コース id は `info1-h2-array`、文言は `info1-h2.locale.js`（ja / ja-Hira / en。
`lessons.locale.js` に spread する）。チャレンジ id は `info1-h2-l1-...`。

| 資料 | 項目 |
|---|---|
| 次の情報Ⅰ（文部科学省の資料・仮称） | (4)①・(3)① |
| いまの情報Ⅰ（平成 30 年告示） | (3) ア(イ) |
| 情報処理学会のモデルカリキュラム | 2-2・3-1 |

- カテゴリはきほん、対象は情報・高校 1 年生。コースの `setup` でコンソールの拡張機能（`smalrubyConsole`）を読み込む
  （「表示する」はコンソールのブロック）。言語の既定で日本語タブ・日本語モードで始まり、レッスンは `allowDnclMode: true`。
- どのプログラムも冒頭に説明文 `# すべての配列の添字は 1 から始まる。` を書き、共通テストと同じく `Tensu[1]` が 1 つ目の要素になる
  （Ruby にすると添字を 1 ずらす。`docs/smalruby-dncl-spec.ja.md` の「配列アクセス」）。`code` と `setup.code` は Ruby で持ち、
  日本語タブには日本語モードの変換で出る（変換と往復は `info1-h2-course.test.js` が確かめる）。
- データは自作（5 人の小テストの点数 `Tensu = [7, 4, 9, 6, 4]`・6 日の最高気温 `Kion = [12, 16, 15, 19, 19, 21]`）。
  共通テストの問題は写さない（#3617 の Q6）。知識はふりかえりのクイズで確かめる（Q9）。
- レッスン 0（じゅんびチェック）は無い（土台の H1 のチャレンジができてから足す）。1 レッスン 5 チャレンジで、1〜3 が必須、4〜5 が発展。
- 判定は H0 と同じく**結果**（コンソールに表示した値）で見る。書きかえる前のプログラムが表示しない値にして、▶ で動かしただけでは
  できたにならないようにする。1-4 は後ろの人の添字（5）を最小の値（4）とちがう数にして、添字ではなく値を表示したとき
  （`saisho = Tensu[i]`・`表示する(Tensu[saisho])`）にできたにならないようにする。行は日本語タブの行番号（`(01)` が冒頭の説明文）で指す。
  1-3〜1-5 は「もし」と表示を 1 回の実行の中で見る（`together`。前に動かした記録と、値だけを書いて表示した記録を合わせない）。
- 2 次元配列は扱わない。日本語モードの 2 次元配列（#3676）ができたら、発展のチャレンジとしてあとで足す。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `info1-h2-l1-sum` | 合計を求めよう: 点数を 1 つずつ表示するくり返しの `(05)` を `goukei = goukei + Tensu[i]` に書きかえ、合計を表示する | 30 を表示した |
| 1-2 | `info1-h2-l1-average` | 平均を求めよう: `heikin = goukei / 要素数(Tensu)` を足して平均を表示する | 6 を表示した |
| 1-3 | `info1-h2-l1-min` | 最大から最小へ: 最大の値（9）を求めるプログラムを読み、最小の値を表示するように書きかえる（`>` を `<` に） | 「もし」を使って 4 を表示した |
| 1-4 ☆ | `info1-h2-l1-min-index` | 最小の値の添字: 最小の 4 点が 2 人。前の人の添字 2 を表示するプログラムを、後ろの人の添字を表示するように書きかえる（`<` を `<=` に） | 「もし」を使って 5 を表示した |
| 1-5 ☆ | `info1-h2-l1-previous` | 1 つ前の要素とくらべよう: 前の日との差（`Kion[i] - Kion[i - 1]`）を表示するプログラムを、前の日より上がった日の数を表示するように書きかえる | 「もし」を使って 3 を表示した |

☆ は発展。答えのプログラムは、本物の VM で動かして求める値になること・書きかえる前の値と違うこと・日本語モードの警告
（添字の範囲の外など）が出ないことを `test/unit/lib/lessons/info1-h2-course.test.js` が確かめる。日本語タブの無い表示の言葉
（英語など）では、レッスン表に日本語のコースを出さない（`library-filter.js` の `coursesForLibrary`）。

### コース「関数で整理し、テストで確かめる」のチャレンジ

高校の情報Ⅰのコース H4（言語は日本語・EPIC #3617）。日本語タブ（共通テスト用プログラム表記）で、問題文で「用意されている」と
される関数を自分で `関数 名前(引数):` で定義して使い、期待する値とくらべるテストで確かめる。コース id は `info1-h4-function`、
文言は `info1-h4.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。チャレンジ id は `info1-h4-l1-...`。

| 資料 | 項目 |
|---|---|
| 次の情報Ⅰ（文部科学省の資料・仮称） | (4)①③ |
| いまの情報Ⅰ（平成 30 年告示） | (3) 内容の取扱い (4) |
| 情報処理学会のモデルカリキュラム | 2-3 F2L3・F3L3 |

- カテゴリはきほん、対象は情報・高校 1 年生。コースの `setup` でコンソールの拡張機能（`smalrubyConsole`）を読み込む
  （「表示する」はコンソールのブロック）。言語の既定で日本語タブ・日本語モードで始まり、レッスンは `allowDnclMode: true`。
- 問題文の関数は自作（`大きいほう(a, b)`・`料金(ninzu)`・`いちばん大きい(a, b, c)`）。関数の名前は共通テストの問題文の関数と
  同じく日本語、変数は H2 と同じくローマ字。共通テストの問題は写さない（#3617 の Q6）。知識はふりかえりのクイズで確かめる（Q9）。
- 関数の定義はプログラムの前（冒頭の説明文 `# すべての配列の添字は 1 から始まる。` のすぐ後）に置く。日本語タブの ▶ は、
  定義のあとの 1 本のスクリプトを動かす。`code` と `setup.code` は Ruby（`def 大きいほう(a, b)`）で持ち、日本語タブには
  日本語モードの変換で出る。
- **テストの形**は、どのチャレンジも「`ok = 0` → `もし 関数(…) == 期待する値 ならば:` の中で `ok = ok + 1` を並べる →
  `表示する(ok)`」にそろえる（通ったテストの数を表示する）。テストつきで作る形を、機能を足さずにコースの書き方で表す。
- レッスン 0（じゅんびチェック）は無い。1 レッスン 5 チャレンジで、1〜3 が必須、4〜5 が発展。
- 判定は H2 と同じく**結果**（コンソールに表示した値）に加えて、関数を呼んだこと（`procedures_call`）とテストの `もし` の数を見る。
  書きかえる前のプログラムが表示しない値にして、▶ で動かしただけではできたにならないようにする（1-3 は始めのプログラムも 9 を
  表示するので、関数を 4 回呼んだことで見る）。1-1 で関数を直さずに `表示する(8)` と書いても、1-2 でテストを足さずに表示する
  値だけを 3 にしても、できたにならない。1-4・1-5 は始めのプログラムにテストが 3 つあるので、テストの比較（`==`）で関数の値と
  期待する値がそろったこと（`operator_equals` の実行の記録）も見て、関数を直さずにテストの期待する値を書きかえても、表示する値に
  1 を足しても、できたにならないようにする。どれも 1 回の実行の中で見る（`together`。試しに動かした実行と、まちがえた実行の記録を
  合わせない）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `info1-h4-l1-define` | 用意された関数を定義しよう: `a` をそのまま返す `大きいほう` を、大きいほうの値を返すように直す | 「もし」を使い、関数を呼んで 8 を表示した |
| 1-2 | `info1-h4-l1-test` | テストで確かめよう: `大きいほう` のテスト 2 つに、同じ値（5 と 5）のテストを足す | テストの「もし」を 3 回動かし、関数を呼んで 3 を表示した |
| 1-3 | `info1-h4-l1-use` | 関数で整理しよう: 配列の最大を求めるくり返しの「もし」を `saidai = 大きいほう(saidai, Tensu[i])` にまとめる | 関数を 4 回呼んで 9 を表示した |
| 1-4 ☆ | `info1-h4-l1-boundary` | テストで誤りを見つけよう: 「10 人以上は 1 人 400 円」の `料金` の `>` を `>=` に直す（10 人のテストだけ通らない） | テストの「もし」を 3 回動かし、`料金(10) == 4000` のテストが通り、関数を呼んで 3 を表示した |
| 1-5 ☆ | `info1-h4-l1-combine` | 関数の中で関数を使おう: `いちばん大きい` を `大きいほう(大きいほう(a, b), c) を返す` に直す | テストの「もし」を 3 回動かし、`== 3` のテストが 3 つとも通り、関数を呼んで 3 を表示した |

☆ は発展。答えと始めのプログラムを本物の VM で動かし、実行の記録から `goal` を判定して、答えはできたになり、始めのプログラムは
できたにならないこと・日本語モードの警告が出ないこと・吹き出しが指す行が話している行であることを
`test/unit/lib/lessons/info1-h4-course.test.js` が確かめる。日本語タブの無い表示の言葉（英語など）では、レッスン表に日本語の
コースを出さない（`library-filter.js` の `coursesForLibrary`）。

### コース「乱数でシミュレーションしよう」のチャレンジ

高校の情報Ⅰのコース H5（`info1-h5-random-simulation`・言語は日本語・高 1・単元は `情報I (3) ア(ウ)・イ(ウ)`。[EPIC #3617](https://github.com/smalruby/smalruby3-editor/issues/3617)）。
乱数で起こることをまね（シミュレーション）、回数や値を変えて結果を比べる。文言は `lib/lessons/info1.locale.js`。方針は
[`design.md` の「H5「乱数でシミュレーションしよう」」](design.md#h5乱数でシミュレーションしよう)。

- 日本語タブで始め、出力・▶ の押し方・判定の形は H0 と同じ（コンソールの「表示する」・ハットの無いプログラム・`trigger: {click: 'any'}`）。
  レッスン 1 に `allowDnclMode: true` を書く。
- 乱数の結果は毎回変わるので、**判定は値そのものを見ず**、範囲（1〜6）・動いた回数（`count`）・変えた設定の変数の値で見る。
  答えのプログラムが本物の VM で「できた」になること（もとのプログラムでは、ならないこと）は `challenge-goals-info1-h5.test.js` が確かめる。
- 分布はグラフにせず、配列に数えた度数を表示して見る（グラフの拡張機能ができたら、グラフで見るチャレンジを足す）。

| # | id | 中身 | できた の判定 |
|---|---|---|---|
| 1-1 | `info1-h5-l1-dice` | サイコロをふろう: `乱数(6)`（0〜5）に 1 を足して 1〜6 の目にする | 1 回の実行で、0〜5 の乱数（`FROM: 0, TO: 5`。`乱数(6 + 1)` は 0〜6 なので通さない）と `+` が動き、1〜6 を表示した（`together`） |
| 1-2 | `info1-h5-l1-count` | 度数を数えよう: 出た目の度数を配列 `Kaisu` に数える。60 回を 600 回にふやし、度数がそろってくるのを見る | 1 回の実行で、配列の要素の置きかえ（`data_replaceitemoflist`）が 600 回以上動き、表示した |
| 1-3 | `info1-h5-l1-queue` | レジの待ち行列: 1 分ずつ 60 分を進めるモデル（10 分の `kuru` の確率で来て、10 分の `deru` の確率で会計が済む）を読み、`kuru` を 4 にして最大の待ち人数を比べる | 変数 `kuru` が 4 以上 ＋ 1 回の実行で、くり返し・乱数・表示が動いた |
| 1-4（発展） | `info1-h5-l1-compare` | 値を変えて比べよう: `kuru` を 1 から 5 まで変えるくり返しで包み、`kuru` ごとの最大を表示する | 1 回の実行で、くり返しが動き、乱数が 300 回以上（60 分のまね 5 回分。もとのプログラムを 1 回動かすだけでは 60〜120 回）動き、5 回表示した |

### コース「リストでデータを探して整理しよう」のチャレンジ

高校の情報Ⅰのコース H6（`info1-h6-list-data`・言語は日本語・高 1・単元は `情報I (4) ア(ウ)`。[EPIC #3617](https://github.com/smalruby/smalruby3-editor/issues/3617)）。
日本語タブ（共通テスト用プログラム表記）で、配列（リスト）に入れた表のデータを探して整理する（データベースの入口）。
文言は `info1-h6.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。チャレンジ id は `info1-h6-l1-...`。

| 資料 | 項目 |
|---|---|
| 次の情報Ⅰ（文部科学省の資料・仮称） | (4)② |
| いまの情報Ⅰ（平成 30 年告示） | (4) ア(ウ) |
| 情報処理学会のモデルカリキュラム | 3-1 D1L3 |

- カテゴリはきほん、対象は情報・高校 1 年生。コースの `setup` でコンソールの拡張機能（`smalrubyConsole`）を読み込む。
  レッスンは `allowDnclMode: true`。冒頭の説明文 `# すべての配列の添字は 1 から始まる。` は H2 とそろえる。
- **表は、同じ添字の要素を 1 行とする配列の組**で表す（貸し出しの記録の `Machi`・`Kashi`）。2 次元配列は発展の扱いなので使わない。
- 題材は自作（町の人口と図書館の貸し出し・教室の明るさ・読書の時間）。1-3 の明るさは、中 3 のコース「自動でセンサーとモーターで
  うごかそう」で天井に向けた赤外線センサー（A4）ではかった値で、記録できなかった時を `-1` で表す。共通テストの問題は写さない（#3617 の Q6）。
- 1-4・1-5 の並べ替えは「用意されたプログラム」（となりどうしをくらべて入れかえる）として始めのプログラムに入れておく。
  並べ替えを書くのは H3 で扱う。四分位数は、7 個のデータで中央値を除いた前半・後半の真ん中（数学 I と同じ求め方）。
- レッスン 0（じゅんびチェック）は無い。1 レッスン 5 チャレンジで、1〜3 が必須、4〜5 が発展。
- 判定は H2 と同じく**結果**（コンソールに表示した値）と `もし` で見る。書きかえる前のプログラムが表示しない値にする。
  1-2 は割り算（`operator_divide`）も見て、人口でわらずに町の番号を書いて表示してもできたにならないようにする。
  1-4・1-5 は並べ替えの入れかえ（`data_replaceitemoflist` を 10 回以上）も見て、並べ替えを消してもとの順の要素を表示しても
  できたにならないようにする。どれも 1 回の実行の中で見る（`together`。前に動かした記録と、値だけを書いて表示した記録を合わせない）。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `info1-h6-l1-search` | 番号で探そう: 3 件目の記録（`Kashi[3]`・町 5 の 45）を表示しているのを、`Machi[i] == 3` の記録を探して町 3 の冊数を表示するように直す | 「もし」を使い、40 を表示した |
| 1-2 | `info1-h6-l1-join` | 2 つの表を対応づけよう: 冊数がいちばん多い町（2）を表示しているのを、`hitori = Kashi[i] / Jinko[Machi[i]]` で 1 人あたりにしてくらべる | 「もし」と割り算を使い、3 を表示した（`Jinko[i]` で引くと 5） |
| 1-3 | `info1-h6-l1-missing` | 欠けた値を除こう: `-1` も足して 6 でわっている平均（約 26.3）を、`Akarusa[i] != -1` の値だけを足して数でわる | 「もし」を使い、40 を表示した |
| 1-4 ☆ | `info1-h6-l1-median` | 並べ替えて中央値を出そう: 並べ替えのあとの `Jikan[1]`（30）を表示しているのを、`Jikan[(n + 1) ÷ 2]` にする | 並べ替えの入れかえが動き、75 を表示した（並べ替えないと 4 番目は 200） |
| 1-5 ☆ | `info1-h6-l1-quartile` | 四分位数を出そう: 中央値を表示しているのを、第 1 四分位数 `Jikan[2]` と第 3 四分位数 `Jikan[6]` の表示にする | 並べ替えの入れかえが動き、40 と 120 を表示した |

☆ は発展。答えと始めのプログラムを本物の VM で動かし、表示する値と、日本語モードの警告が出ないこと・吹き出しが指す行が
話している行であることを `test/unit/lib/lessons/info1-h6-course.test.js` が確かめる。日本語タブの無い表示の言葉（英語など）では、
レッスン表に日本語のコースを出さない（`library-filter.js` の `coursesForLibrary`）。

### コース「AI に頼んで作り、確かめて直そう」のチャレンジ

高校の情報Ⅰのコース H7（`info1-h7-ai-consult`・言語は日本語・高 1・単元は `情報I (3) ア(イ)・イ(イ)`。[EPIC #3617](https://github.com/smalruby/smalruby3-editor/issues/3617)）。
生成AI（[「AI に相談」](../genai-consult/README.md)）に条件を書いてプログラムを頼み、返ってきた答えの妥当性を自分で確かめて直し、
使うかを決める。文言は `info1-h7.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。チャレンジ id は `info1-h7-l1-...`。
方針は [`design.md` の「H7「AI に頼んで作り、確かめて直そう」」](design.md#h7ai-に頼んで作り確かめて直そう)。

| 資料 | 項目 |
|---|---|
| 次の情報Ⅰ（文部科学省の資料・仮称） | (4)③・新しいプログラミング的思考 |
| いまの情報Ⅰ（平成 30 年告示） | (3) |
| 情報処理学会のモデルカリキュラム | 2-3 F4L2・3-3 X2L3 |

- カテゴリはきほん、対象は情報・高校 1 年生。コースの `setup` でコンソールの拡張機能（`smalrubyConsole`）を読み込む。
  レッスンは `allowDnclMode: true`。冒頭の説明文は H2 とそろえる。題材は自作で、共通テストの問題は写さない（#3617 の Q6）。
- **生成AI に頼むのは 1-1 だけ**。1-2 からは、よくある誤りを入れた「AI の答え」を始めのプログラム（`setup.code`）に入れておく。
- 1-1 のヒントの 1・2 ページ目は、開いたパネルか「AI に相談」の顔の行（ヒントの指す場所 `genai`）を指す。顔は生成AI を
  「使う」にしたクラスの生徒にだけ出るので、出ていないときはヒントのプログラムを見て自分で書けば進める（1 ページ目と
  「うまく動かないときは」の 1 つめで伝える）。
- レッスン 0（じゅんびチェック）は無い。1 レッスン 5 チャレンジで、1〜3 が必須、4〜5 が発展。
- 判定は H4 と同じく**結果**（コンソールに表示した値）と動いた命令で見る。AI に相談したかは見ない。どれも 1 回の実行の中で見る
  （`together`。試しに動かした実行と、まちがえた実行の記録を合わせない）。1-2・1-3 は、計算した値が
  変数に入ったことも見て、表示する値だけを書きかえてもできたにならないようにする。1-2 は、始めの値を手で求めた -2 そのものに
  書きかえただけでもできたにしない（-2 より低い値から始めて、くらべて求める）。1-4 はテストの比較（`==`）が 366 日・365 日で
  2 つずつそろったことを見る。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `info1-h7-l1-ask` | 条件を書いて AI に頼もう: 最高気温が 30 度以上の日数を数えるプログラムを、境目（30 も入れる）と表示の形を書いて頼み、予想してから入れる | 「もし」を使い、4 を表示した（30 を入れないと 3） |
| 1-2 | `info1-h7-l1-check` | 手で求めた値とくらべよう: 0 より低い気温だけの最大を、始めの値 0 で求めている答え（0 を表示する）を直す | 「もし」を使い、-2 より低い値と -2 を変数に入れ、-2 を表示した |
| 1-3 | `info1-h7-l1-judge` | 頼んでいない条件を見つけよう: 「手伝える日数が 2 日以上」と頼んだのに「2 年生以上」も条件にしている答え（2 人）を直す | 「もし」を使い、数えた 4 を表示した |
| 1-4 ☆ | `info1-h7-l1-tests` | AI のテストも確かめよう: 4 で割り切れるかだけを見る `日数(toshi)` と、全部通る AI のテスト 3 つに、2100 年のテストを足して関数を直す | テストの「もし」を 4 回動かし、366 日と 365 日のテストが 2 つずつ通り、4 を表示した |
| 1-5 ☆ | `info1-h7-l1-compare` | 2 つの答えをくらべて選ぼう: 100 円単位に切り上げる `プランA`・`プランB` を 50 円から 300 円までくらべ、ちがう金額を表示する | 「もし」を使い、関数を 12 回呼んで 100・200・300 を表示した |

☆ は発展。答えと始めのプログラムを本物の VM で動かし、答えはできたになり、始めのプログラムとまちがった直し方はできたに
ならないこと・別の正しい書き方でもできたになること・日本語モードの警告が出ないこと・吹き出しが指す行が話している行であることを
`test/unit/lib/lessons/info1-h7-course.test.js` が確かめる。日本語タブの無い表示の言葉（英語など）では、レッスン表に日本語の
コースを出さない（`library-filter.js` の `coursesForLibrary`）。

### コース「AI の認識を使ってみよう」のチャレンジ

高校の情報Ⅰのコース H8（`info1-h8-ai-recognition`・言語は日本語・高 1・単元は `情報I (3) ア(イ)・イ(イ)`。[EPIC #3617](https://github.com/smalruby/smalruby3-editor/issues/3617)）。
TM2Scratch（[`docs/extension-tm2scratch/`](../extension-tm2scratch/README.md)）で AI に手の形を見分けさせて記録し、正解率と学習データのかたよりを評価する。
小学校のコース「AI に見分けさせよう」と、中 3 の AI の認識からつながる。文言は `lib/lessons/info1-h8.locale.js`、
方針は [`design.md` の「H8「AI の認識を使ってみよう」」](design.md#h8ai-の認識を使ってみよう)。

| 資料 | 項目 |
|---|---|
| 次の情報Ⅰ（文部科学省の資料・仮称） | (1)② |
| いまの情報Ⅰ（平成 30 年告示） | (3) |
| 情報処理学会のモデルカリキュラム | 3-3 X1L2 |

- **レッスン 1 はコードタブのブロック**で作る。日本語モードは TM2Scratch のブロックを書けないため、チャレンジの `setup` で
  `{tab: 'code', rubyMode: null, extensions: ['tm2scratch']}` にし、`allowDnclMode` は書かない（日本語タブを使わせない）。
  日本語のコースでも、日本語モードで始めないチャレンジの［プログラムを入れる］はコードタブに入れる（`challenge-setup.js` の `insertLanguageFor`）。
- **レッスン 2 は日本語タブ**（共通テスト用プログラム表記・添字は 1 から）。10 回分の記録を始めのプログラムに入れてあるので、
  カメラが使えない教室では、レッスン 2 だけを進められる。判定は H6 と同じ形で、「もし」・割り算・表示を 1 回の実行の中で見る（`together`）。
- レッスン 1 には**カメラとインターネット**（`teachablemachine.withgoogle.com`）が要る。答えのプログラムのモデルは拡張機能の見本のもの。
  写真をとるときは、顔が写らないように声をかける。
- 拡張機能は見分けた結果を 1 秒で消して見分け直し、そのあいだ「画像ラベル」は空になる。答えのプログラムは「画像を分類する」で
  見分けさせてから読む（じかに読むと、10〜30% ほどの割合で空が記録される）。
- 判定で見ないもの: 1-1・1-2 は、AI の答えが合っていたか、「画像を分類する」を使ったか、1-2 で自分のモデルに入れかえたか。「画像ラベル」は何も見分けないと空なので、
  空でない項目が答えの数より多いこと（1 回は見分けた）を見る。くり返しを 6 回より増やすと、見分けていなくても満たすことがある。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `info1-h8-l1-record` | AI の答えを記録しよう: 6 回、正解を聞いて見分けさせ、正解と画像ラベルを 2 つのリストに足す | 旗の 1 回の実行で、モデルの URL を入れ、6 回聞き、画像ラベルを 6 回読み、空でない項目をリストに 7 回以上足した |
| 1-2 ☆ | `info1-h8-l1-hands` | 右手と左手でくらべよう: 右手の写真だけで学習させたモデルに入れかえ、右手か左手かもリスト「手」に記録する | 1-1 と同じ形で、2 種類の問いを合わせて 12 回聞き、空でない項目を 13 回以上足した |
| 2-1 | `info1-h8-l2-accuracy` | 正解率を求めよう: どの回も数えて 100 を表示しているのを、`Seikai[i] == Yosoku[i]` の回だけを数える | 「もし」と割り算を使い、70 を表示した |
| 2-2 | `info1-h8-l2-group` | 左手だけの正解率を求めよう: 全体の 70 を表示しているのを、`Te[i] == "左"` の記録だけにする | 「もし」と割り算を使い、40 を表示した（全部の回数でわると 20） |
| 2-3 | `info1-h8-l2-training` | 学習データのかたよりを調べよう: 写真の合計 200 を表示しているのを、左手の写真の割合にする | 「もし」と割り算を使い、10 を表示した |
| 2-4 ☆ | `info1-h8-l2-confidence` | 自信がないときは答えさせない: 確度が 0.8 以上の記録だけを数え、答えた回数と正解率を表示する | 「もし」と割り算を使い、8 と 87.5 を表示した |

☆ は発展。レッスン 1 は、見分けた結果を差しかえて本物の VM で動かし `challenge-goals-info1-h8.test.js` が、レッスン 2 は、
答えと始めのプログラムを本物の VM で動かし `info1-h8-course.test.js` が確かめる。

### コース「甲子園の AI をつくろう」のチャレンジ

高校の情報Ⅰのコース H9（`info1-h9-koshien-ai`・言語は日本語・高 1・単元は `情報I (3) ア(イ)・イ(イ)`。[EPIC #3617](https://github.com/smalruby/smalruby3-editor/issues/3617)）。
スモウルビー甲子園の AI を日本語タブで書き、練習ゲームで動かす（日本語で書ける甲子園の命令は [`docs/dncl/koshien.md`](../dncl/koshien.md)）。
文言は `lib/lessons/info1-h9.locale.js`。方針は [`design.md` の「H9「甲子園の AI をつくろう」」](design.md#h9甲子園の-ai-をつくろう)。

- コースの `setup` で甲子園の拡張機能を読み込み、練習設定を入れる（すいろ・プレイヤー 2・相手は止まる AI（`stop`）・ターン間隔 0.5 秒）。
  1-4 だけ、チャレンジの `setup.koshien` でマップをくらにする。レッスン 1 に `allowDnclMode: true` を書く。
- 判定は練習ゲームの状態（`koshien`）で見る。相手は止まる AI なのでアイテムを取り合わず、毎回同じ結果になる。
  答えのプログラムが本物の VM と練習ゲームで「できた」になること（始めのプログラムでは、ならないこと）は `challenge-goals-info1-h9.test.js` が確かめる。

| # | id | 中身 | できた の判定 |
|---|---|---|---|
| 1-1 | `info1-h9-l1-goal` | ゴールへ進もう: `移動する(経路[0])`（いまいるマス）を `経路[1]`（次のマス）に直す | ゴールした（`goal: true`） |
| 1-2 | `info1-h9-l1-items` | アイテムを取ろう: まわり 5 マス四方に加点のアイテムがあれば 0 番目へ、なければゴールへ進む（もし） | 加点のアイテムを 1 つ以上取ってゴールした（すいろのプレイヤー 2 では、爆弾（D）も踏む） |
| 1-3 | `info1-h9-l1-avoid` | 減点のマスをよけよう: 減点のアイテムの座標を集め、`最短経路` の 3 つ目（通らない座標）に渡す | 加点のアイテムを 1 つ以上取り、減点のアイテムを取らずにゴールした |
| 1-4（発展） | `info1-h9-l1-function` | 作戦を関数に分けよう: 行き先を決めるところを `関数 行き先を決める` に分け、くらのマップでも確かめる | 自分で定義した関数を呼び（`procedures_call`）、加点のアイテムを 2 つ以上取り、減点のアイテムを取らずにゴールした（関数に分けないもとのプログラムも、くらで同じ結果になるため） |

### コース「計測データを読み取り、関係を調べよう」のチャレンジ

高校の情報Ⅰのコース H10（`info1-h10-sensor-data`・言語は日本語・高 1・単元は `情報I (4) ア(ウ)・イ(ウ)`。[EPIC #3617](https://github.com/smalruby/smalruby3-editor/issues/3617)）。
日本語タブ（共通テスト用プログラム表記）で、CSV の文字列を列ごとの配列に直し、人数と CO2 濃度の関係を調べる。
文言は `info1-h10.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。チャレンジ id は `info1-h10-l1-...`。
方針は [`design.md` の「H10「計測データを読み取り、関係を調べよう」」](design.md#h10計測データを読み取り関係を調べよう)。

| 資料 | 項目 |
|---|---|
| 次の情報Ⅰ（文部科学省の資料・仮称） | (3)① |
| いまの情報Ⅰ（平成 30 年告示） | (4) ア(ウ)・イ(ウ) |
| 情報処理学会のモデルカリキュラム | 3-1 |

- **記録の値は、教材用に作った自作のもので、本物の計測値ではない**。コースの説明と 1-1 の課題の文にも書く。
- カテゴリはきほん、対象は情報・高校 1 年生。コースの `setup` でコンソールの拡張機能（`smalrubyConsole`）を読み込む
  （「表示する」と「折れ線グラフを表示する」）。レッスンは `allowDnclMode: true`。1 レッスン 5 チャレンジで、1〜3 が必須、4〜5 が発展。
- 1-1 の CSV は、1 行（`人数,濃度`）を 1 つの文字列にした配列 `Gyo`。1 行目から 10 分ごとの記録で、時刻は件の順で表す。
  1-2 からは、分けたあとの列ごとの配列（`Ninzu`・`Nodo`）で始める。1-1 の 4 件は、1-2・1-3 の 8 件のはじめの 4 件と同じ値。
- 長い計算（1 文字ずつ読むくり返し・平均・偏差の合計）は始めのプログラムに入れておき、生徒は大事な 1〜2 行だけを直す。
  書きかえる行は 18 行目までに置く（授業のパソコンの 1300×600 で見えるのは 18 行目まで。見えていない行は吹き出しが指せない）。
- 判定は、表示した値・グラフにした配列（`smalrubyConsole_chart` の `LIST_NAME`）と、計算の途中の命令（配列の置きかえ・引き算・
  平方根）で見る。1 回の実行の中で見る（`together`）ので、値だけを書いて表示してもできたにならない。

| # | id | 課題 | 判定（`goal`） |
|---|---|---|---|
| 1-1 | `info1-h10-l1-csv` | CSV を配列に直そう: `","` のところで `ji` を空に戻していないので濃度が 20600 になるのを、`ji = ""` を足して直す | 配列に 30 と 1200 を入れ、「30人 1200ppm」を表示した |
| 1-2 | `info1-h10-l1-chart` | 折れ線グラフで見よう: 人数のグラフを濃度のグラフにし、換気で下がった分 `Nodo[4] - Nodo[6]` を求める | `Nodo` の折れ線グラフを描き、1200 − 500 を計算して 700 を表示した |
| 1-3 | `info1-h10-l1-correlation` | 相関係数を求めよう: 偏差の積の合計（13000）を `平方根(nijouX * nijouY)` でわる | 平方根を使い、0.86〜0.87 を表示した（約 0.866。小数第 2 位で丸めてもよい） |
| 1-4 ☆ | `info1-h10-l1-smooth` | 移動平均でならそう: 3 件の真ん中を入れているのを、3 件の平均にする | 配列に 720 と 800 を入れ、`Narashi` の折れ線グラフを描いた |
| 1-5 ☆ | `info1-h10-l1-deviation` | 標準偏差でくらべよう: どちらも 800 の平均の代わりに、2 つの教室の標準偏差を表示する | 40000 と 2500 の平方根を求め、200 と 50 を表示した |

☆ は発展。答えと始めのプログラムを本物の VM と見張り（`attachGoalMonitor`）で動かし、答えだけが「できた」になること・
日本語モードの警告が出ないこと・吹き出しが指す行が話している行であることを `test/unit/lib/lessons/info1-h10-course.test.js` が確かめる。
日本語タブの無い表示の言葉（英語など）では、レッスン表に日本語のコースを出さない（`library-filter.js` の `coursesForLibrary`）。

### コース「スモウルビー甲子園にちょうせん」のチャレンジ

スモウルビー甲子園の AI を、ブロックで作るコース（小学 5 年生〜高校の特別授業・カテゴリはアプリ・ゲーム）。公式のマニュアルの
流れ（決まった道を歩く → 調べてゴールへ）を、甲子園の練習ゲーム（シミュレーター。`docs/extension-koshien/README.md`）で
1 ターンずつ確かめながら進める。コース id は `koshien-ni-chousen`、文言は `koshien.locale.js`（ja / ja-Hira / en。
`lessons.locale.js` に spread する）。ブロックの名前は、公式のマニュアルと同じ表示名（「座標 (0:0) に移動する」「ターンを終了する」など）にそろえる。

- **準備**: どのチャレンジも `setup.koshien` で練習設定を入れる（レッスン 1〜7 はマップ「そうげん」`meadow`・自分は player1・
  相手の AI は「停止」・ターン間隔 1 秒）。player1 は 3:2 から始まり、ゴールは 8:9（決まった道 3:2 → 8:2 → 8:9 は 12 歩で、壁が無い）。
  レッスン 1 の 2 から、接続のブロック「プレイヤー名を (player1) にして、ゲームサーバへ接続する」だけを置いて始める（`setup.code`）。
- **相手の呼び名**: 課題・ヒントの文では、対戦相手の AI を練習設定の見出しと同じ「相手のAI」（にほんごは分かち書きで「あいての AI」）と
  書く。読んだ言葉を練習設定の画面でそのまま見つけられるようにするため（ルビーのコースも同じ。`koshien-course.test.js` で確かめている）。
  生徒が手もとで見る甲子園のワークシート（`assignments/src/hs-koshien-2h/worksheet.html`）も「相手のAI」と書く（`standard-assignments.test.js`）。
- **練習マップと相手の AI の使い分け**（レッスン 7〜11）: そのレッスンで学ぶことが、練習ゲームの結果に出るものを選ぶ。答えと同じ動きを
  練習ゲーム（`mock-game.js`）で動かして、unit テスト（`koshien-course.test.js`）で確かめている（マップを変えたら分かる）。
  - 7 そうげん・停止: 近いアイテムを取ると、取らないとき（レッスン 6 の作り）より点が多い（a・b を取る）
  - 8 めいろ・停止: ゴールまでの最短の道に減点アイテム B がある（レッスン 6 の作りでは踏む）
  - 9 くら・停止: アイテムを取り続けると 49 ターン目にやっとゴール（時間切れの 1 つ手前）。20 ターンで切りかえると 43 ターン目
  - 10 すいろ・アイテム優先: 相手がアイテムを取るので、自分のマップ（「じぶん」）にアイテムが残って見える。水たまりもある
  - 11 めいろ・アイテム優先: まとめ。決めるターンや探す範囲を変えて点をくらべ、「AIを試す」「AIを保存」（`.rb`）で本物の甲子園へ
- **相手の近くを調べる**（レッスン 10）: 練習ゲームの「対戦キャラクターの座標」は、自分の調べた範囲に入るまで空なので、奇数ターンは
  「目指す座標」（向かっているアイテム。まだあるか）のまわりを調べる。調べたあとにアイテムのリストを作り直すので、取られたアイテムは
  リストから消える。
- **判定**: 練習ゲームの状態（`koshien` の `goal: true`）で見る。手で押して動かしても、プログラムで動かしても同じ。レッスン 3〜6 は、
  そのレッスンで覚えるブロックを接続のブロックの下で使ったこと（`uses`）も見る。レッスン 7〜11 は、ゴールのほかに、取ったアイテムの数
  （`itemCount`）・減点アイテムを取っていないか（`noPenaltyItems`）・ゴールしたターン（`goalTurn`）も見る。
- **答えは見せず、ヒントだけ**: 課題とアクティビティ図（`activityDiagram`）を見せ、ヒントは使うブロックの知識を書く。
  ヒントの絵は使うブロックやプログラムの一部だけにし、答えのプログラムを丸ごと描かない（unit テストで確かめる）。
  どのチャレンジにも、右の列の練習ゲームでのデバッグのしかた（ログ・「すべて」と「じぶん」・マスのツールチップ）を `debug` に入れる。
  コースに `hideAnswer: true` を書き、最後の手段のページには「うまく動かないときは」だけを出す（「正解のプログラムを確認する」は出さない・
  上の「答えを見せないコース」）。答えのプログラム（`code`）はアクティビティ図を描くのに使うので、どのチャレンジにも書いておく。
- **パレットはしぼらない**（`allowedBlocks` なし）。甲子園の AI はスプライトの中では動かないので、使うのは「甲子園」「制御」「演算」
  「変数」「ブロック定義」のブロックだけ、とヒントで伝える。
- **数と文字列**: 座標は「x:y」の文字列、「(プレイヤー) の (x座標)」は数。数を「つなぐ」に直に入れると、本番の Ruby と同じく
  練習ゲームも止まる（`ruby-type-check.js`）。数は「(x) と ( )」（Ruby の `x.to_s`）で文字にしてからつなぐ。
  ルビータブの式展開 `"#{x}:#{y}"` は、数のままでも止まらない。
- **リストの添字**: Ruby の `$最短経路[1]` はブロックの絵で「(1 + 1) 番目」、`delete_at(0)` は「(0 + 1) 番目」と描かれる
  （変換が Ruby の形を保つため）。ヒントの文で「2 番目のこと。ブロックでは 2 と入れてよい」と補う。
- 変数・リストの名前は ja「ゴール」「最短経路」・ja-Hira「ゴール」「さいたんけいろ」・en `goal` / `route`（`x` / `y` は共通）。
  レッスン 7〜11 は、リスト「アイテム」「通らない座標」と変数「目指す座標」「一番近い距離」「距離」「番号」「ターン」
  （ja-Hira「アイテム」「とおらないざひょう」「めざすざひょう」「いちばんちかいきょり」「きょり」「ばんごう」「ターン」・
  en `items` / `avoid` / `target` / `best` / `distance` / `number` / `turn`）。

| レッスン | # | id | 課題 | 判定（`goal`） |
|---|---|---|---|---|
| 0 始める前に | - | `koshien-l0-readiness` | じゅんびチェック（4 問）: くり返そう（1-4）・もし〜なら（2-1）・数えよう（3-1）・メッセージをためよう（3-4）。コースの数に入れない（`warmup`） | `readinessCheck` の 4 問 |
| 1 ゲームにつなごう | 1 | `koshien-l1-connect` | 接続のブロックの下に「ターンを終了する」をつなぎ、緑の旗で動かす。拡張機能・ブロックの 3 つの形・パネルの見方（ログ・ターン・緑の旗と停止・「すべて」と「じぶん」・マスのツールチップ・練習設定） | 接続のブロックの実行で `koshien_turnOver` |
| | 2 | `koshien-l1-walk` | 決まった道を歩こう: 3:2 から右へ 8:2、下へ 8:9 まで、1 ターンに 1 マスずつ | ゴールした |
| 2 手でゴールまで進めよう | 1 | `koshien-l2-by-hand` | 命令のブロックを 1 つずつ押して、調べる → 移動する → ターンを終了する の順でゴールまで進める。1 ターンの行動の回数（2 回・移動は 1 回）をログで確かめる | ゴールした |
| 3 座標は文字列 | 1 | `koshien-l3-join` | 座標をつないで作ろう: x に 1 を足して文字にし、「:」と y をつないで、右へ 5 マス・下へ 7 マス | ゴールした ＋ `operator_join`・`koshien_moveTo` |
| | 2 | `koshien-l3-split` | 座標を分けよう: ゴールの座標の 1 番目の文字（x）・3 番目の文字（y）になるまで進む（1 けたの座標のとき） | ゴールした ＋ `operator_letter_of`・`koshien_moveTo` |
| | 3 | `koshien-l3-position` | 座標のブロックを使おう: 「座標 (x) (y)」で作り、「(座標) の (x座標)」で分ける | ゴールした ＋ `koshien_position`・`koshien_positionOf` |
| 4 変数で覚えよう | 1 | `koshien-l4-variable` | ゴールの座標と次のマスの x・y を変数に覚え、x がゴールの x より小さいあいだは右へ、それからは下へ | ゴールした ＋ `data_setvariableto`（「ずつ変える」でも「(x) を ((x) + 1) にする」でもよい） |
| 5 リストで道をたどろう | 1 | `koshien-l5-route` | 「ゴールまでの最短経路をリスト (最短経路) に保存する」で道をリストに入れ、1 番目（いまいるマス）を消してから、1 番目へ移動して消す、をリストが空になるまで | ゴールした ＋ `koshien_calcGoalRoute`・`data_itemoflist` |
| 6 しらべてゴールへ | 1 | `koshien-l6-search` | 毎ターン、まわりを調べて最短経路を作り直し、2 番目（となりのマス）へ移動する。行動 2 回・移動 1 回と、移動の予約と「ターンを終了する」の関係をログのエラーで確かめる | ゴールした ＋ `koshien_getMapArea`・`koshien_calcGoalRoute`・`koshien_moveTo`・`koshien_turnOver` |
| 7 近いアイテムを取りながら | 1 | `koshien-l7-nearest` | 毎ターン、まわりを調べ、見つけた加点アイテム（`locate_objects`・範囲 5）の座標のリストを順に見て、x・y の差の絶対値の和が一番小さいものへ「最短経路 (始点・終点・通らない座標)」で進む。無ければゴールへ | ゴールした・アイテム 1 つ以上 ＋ `koshien_locateObjects`・`koshien_calcRoute`・`operator_mathop` |
| 8 減点アイテムをよけよう | 1 | `koshien-l8-avoid` | 減点アイテム（ABCD）の座標を、自分のマップ全体（中心 8:8・範囲 17）から「通らない座標」に集め、そこを通らない最短経路でゴールへ | ゴールした・減点アイテムなし ＋ `koshien_locateObjects`・`koshien_calcRoute` |
| 9 ターンを数えよう | 1 | `koshien-l9-count` | 変数「ターン」で数え、20 ターンより前は近いアイテム、それからはゴールへ（減点アイテムはよける） | 45 ターンまでにゴール・アイテム 2 つ以上 ＋ `data_setvariableto`・`koshien_locateObjects` |
| 10 かわりばんこに調べよう | 1 | `koshien-l10-alternate` | 奇数ターン（余り）は目指す座標のまわり、偶数ターンは自分のまわりを調べ、アイテムのリストを作り直す（取られたアイテムが消える）。「すべて」と「じぶん」のずれを見る | ゴールした・アイテム 1 つ以上 ＋ `operator_mod`・`koshien_getMapArea`・`koshien_locateObjects` |
| 11 まとめ | 1 | `koshien-l11-final` | 減点アイテムをよけ、アイテムを取りながら最短の道でゴール。作戦（点の取り方）をくらべ、「AIを試す」「AIを保存」で本物の甲子園へ | ゴールした・減点アイテムなし・アイテム 2 つ以上 ＋ `koshien_locateObjects`・`koshien_calcRoute` |

### コース「スモウルビー甲子園にちょうせん（Ruby）」のチャレンジ

ブロックのコース「スモウルビー甲子園にちょうせん」と同じレッスン・同じチャレンジを、ルビータブで `koshien.*` を書いて進めるコース
（ブロックのコースを終えている前提）。コース id は `koshien-ni-chousen-ruby`、チャレンジ id はブロックのコースの `koshien-` を
`koshien-ruby-` にしたもの。文言は `koshien-ruby.locale.js`（ja / ja-Hira / en。`lessons.locale.js` に spread する）。

- **準備**: ほかの Ruby のコースと同じく、コースの `setup` で**ふりがなモード**にしてルビータブで始める（`rubyMode: 'furigana'`）。
  書く Ruby は Ruby モードと同じで、ふりがなは各行の上に読みを足すだけ（甲子園の命令にも読みがある）。
  練習設定（マップ・相手の AI・ターン間隔）と最初のプログラム（接続の `koshien.when_connect_game(name: "player1") do ... end`）は
  ブロックのコースと同じ。レッスン 1 の 1 だけは、接続の do 〜 end から書く。
  レッスン 3 の 2（`split`）は、ヒントの絵に Ruby 拡張の「メソッド」のブロックを使うので、`setup` で Ruby 拡張も読み込む。
- **判定**: ブロックのコースと同じ `goal`（練習ゲームの状態と、そのレッスンで使うブロック）に、`rubyEdited`（ルビータブで書いた Ruby が
  ブロックになってから動いた）を足したもの。手で進めるレッスン 2 は、命令を 1 行だけ書いてツールバーの ▶ で動かし、
  次の命令に書きかえて 1 つずつ確かめる。慣れたら「調べる・移動・ターン終了」の 3 行をならべ、座標を書きかえながら ▶ で 1 ターンずつ進める
  （12 ターンでゴール）。ルビータブでは、空の行をはさんでも、続けて書いた命令は 1 つのスクリプトになり、▶ でまとめて動く。
- **じゅんびチェック**（レッスン 0）: 土台はブロックのコースの「決まった道を歩こう」「座標をつないで作ろう」「リストで道をたどろう」
  「しらべてゴールへ」。まちがえたら、ブロックのコースのそのチャレンジをすすめる。
  問いの絵に甲子園のブロックを使うので、チャレンジの `setup` で甲子園の拡張機能を読み込む（右の列には、ほかのチャレンジと同じく
  練習ゲームが出る。練習設定は変えない）。
- **答えは見せず、ヒントとアクティビティ図だけ**: ヒントは書く行の一部の Ruby と、同じプログラムのブロックの絵を並べる。
  答えのプログラムを丸ごと出さない（unit テスト `koshien-ruby-course.test.js` で確かめる）。
  全チャレンジの答えを変換器でブロックにし、練習ゲームで「できた！」になるまで動かすテストは `koshien-ruby-play.test.js`。
  ブロックのコースと同じく `hideAnswer: true` で、
  最後の手段に「正解のプログラムを確認する」を出さない。
- **Ruby だけの書き方**をヒントで説明する:
  - 文字列と数: `"3" + "4"` は `"34"`、`3 + 4` は `7`。数は `to_s` で文字列にしてからつなぐ。式展開 `"#{x}:#{y}"` なら `to_s` も `+` も
    要らない（レッスン 3 の 1 の答えは式展開で座標を作る。ブロックでは「つなぐ」のブロック）。
  - `koshien.goal.split(":")[0]`（分けた 0 番目の項目）を `to_i` で数にしてから `koshien.player_x` とくらべる（レッスン 3 の 2 の答え。
    ブロックでは Ruby 拡張の「メソッド」のブロック。`koshien.goal[0]` の 1 文字目だと 2 けたの座標で x を取りちがえる、とデバッグの手がかりで伝える）。
    このチャレンジのゴールは、ブロックのコースの「何文字目」（`operator_letter_of`）を Ruby 拡張の「メソッド」（`smalrubyRuby_stringMethod`）に替えたもの。
    3 の 1・3 の 2 のカードの色は、できあがりのブロックで拡張機能（甲子園と Ruby 拡張）がいちばん多いので、拡張機能の色（カードの色の決め方どおり）。
  - **判定が決まった命令を求めるときは、課題の文でその命令を名前で言う**（3 の 2 の `split(":")`・5 の `[0]`・7 の `abs`）。
    Ruby は同じことをほかの書き方（3 の 2 の `position_of_x`、5 の `first`、7 の `if` で差を正にする）でも書けて、ゴールもできる。
    言わないと、ゴールしたのに「できた！」が出ない理由が画面から分からない。
  - 配列は 0 番目から数える（ブロックの「1 番目」は `[0]`）。`length`・`delete_at`・`push`（レッスン 5）、`each do |item|`（レッスン 7）。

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
| `lessonProgress(lesson, progress)` | `{completedCount, total, checkCount, allCompleted, advancedCompletedCount, advancedTotal, allAdvancedCompleted}`（レッスンの進み具合。`completedCount` は必須のできた数・上の「必須と発展」） |
| `courseProgress(course, progress)` | `{completedCount, total, allCompleted, advancedCompletedCount, advancedTotal, allAdvancedCompleted, lessons}`。`completedCount` / `total` は必須だけ（レッスンごとに `checkCount` まで）。`lessons` はレッスンごとの lessonProgress の値と `{lesson, number, challenges: [{challenge, completed}]}`（レッスン表が見せるもの） |
| `exportProgress(progress)` | 送るための形 |

## できた の判定（`goal`）

レッスンモードのあいだ、エディタは VM の実行を見張り、チャレンジの `goal` を満たしたら記録に「できた」と
書いて「できた！」を出す。**プログラムの形は見ない**（ブロックの
並び・個数は条件にしない。いろいろな作り方を認めるため）。ヒントの最後の手段「プログラムを入れる」で入れた
プログラムでも、動けば「できた」になる。

判定は `packages/scratch-gui/src/lib/lessons/goal.js`（純粋関数）、VM との接続は `goal-monitor.js`。

### `goal` の形

`goal` は **条件の配列**。全部を満たしたら「できた」。条件は `type` で分かれる。

| `type` | 見るもの | 項目 |
|--------|---------|------|
| `uses` | 決めたきっかけ（`trigger`）から始まったスクリプトで、決めたブロックが動いた | `trigger`（省略可）, `blocks`（必須）, `order` |
| `said` | 言った（考えた）文字 | `text`, `equalsAnswer`, `equalsVariable`, `answer`, `variable`, `target`, `trigger` |
| `variable` | 変数の値（ステージの変数を先に探す） | `name`, `value`, `target`（`'stage'` ならステージの変数 = すべてのスプライト用だけ、`'sprite'` ならスプライトの変数だけ）, `fromAnswer: true`（値が「聞いて待つ」に入力した答えのどれか。空は合わない。作っただけの変数（0）や決まった文字を入れた変数を通さない）, `includesVariable`（値が、その変数（名前か名前の配列）の空でない値を含む。例: 「なまえ：メッセージ」に「なまえ」を入れた） |
| `list` | リストの中身 | `name`, `length`, `itemsFromAnswers`, `wrongAnswers` |
| `sprites` | スプライトの数（クローンを除く） | `min` |
| `costumes` | コスチューム（`target: 'stage'` なら背景）の数が、チャレンジを開いたときより増えた。後から足したスプライトは数えない | `added`（既定 1）, `target` |
| `extension` | 拡張機能を読み込んだ | `id`（例: `text2speech`） |
| `moved` | スプライトの位置が、チャレンジを開いたとき（見張りを始めたとき）から `min`（既定 1）以上動いた。後から足したスプライトは見ない | `min` |
| `currentCostume` | いまのコスチューム（`target: 'stage'` なら背景）。`number` = 何番め（1 から）、`changed: true` = 開いたときと別のコスチュームになった。始めにいたものだけ見る | `number`, `changed`, `target`（どちらか 1 つは要る） |
| `tab` | いま開いているタブ（エディタの画面の状態。`code` / `costumes` / `sounds` / `ruby` / `japanese`） | `tab` |
| `partQuiz` | 「どこでしょう？」のクイズに `count` 問正しく答えた（エディタの画面の状態） | `count` |
| `readinessCheck` | じゅんびチェックの問いに `count` 問答えて進んだ（正しかったかは見ない。エディタの画面の状態） | `count` |
| `boardCommand` | アーテックロボの拡張機能が基板に出した命令（実機でも練習用の基板でも同じ記録） | `kind`（必須。`led` / `motor` / `servo` / `servoCalibration`。配列も可）, `port`, `value`, `speed`, `whenSensor` |
| `sensorRead` | アーテックロボの拡張機能がセンサーの値を読んだ | `port`, `sensor`, `value` |
| `rubyEdited` | ルビータブで書きかえた Ruby をブロックに変えたあとで、スクリプトが動いた（Ruby のコース。下の「Ruby のコースの判定」） | なし |
| `koshien` | 甲子園の練習ゲームの状態（自分のプレイヤー）。ゴールしたか・何ターンでゴールしたか・スコア・取ったアイテム・減点アイテムを取っていないか | `goal`, `goalTurn`, `score`, `items`, `itemCount`, `noPenaltyItems`, `finished`（`goal: true` か、`goalTurn` / `score` / `items` / `itemCount` / `finished` のどれかが要る。`noPenaltyItems` や `goal: false` だけでは、ゲームを始めたとたんに満たすため） |
| `anyOf` | `options` のどれか 1 つを満たした。`options` は goal（条件の配列）の配列で、1 つの案の中は全部を満たす。作り方が何通りもあり、案ごとに条件の組がちがうときに使う（例: かたむけてネコを動かす） | `options`（必須） |

`tab` と `partQuiz` は VM ではなく**エディタの画面の状態**を見る。見張り（`attachGoalMonitor`）に `getUi`（`{activeTab, partQuizSolved}` を
返す関数。じゅんびチェックの `readinessAnswered` も入る）を渡し、`containers/lesson-goal-watcher.jsx` がタブ・クイズの答えが変わったら `refresh()` で判定を予約する。
`tab` は「タブを開いた」ことを数えるのではなく、ほかの条件（コスチュームを変えた）を満たしたあとに**いまそのタブにいる**ことを見る。

**Ruby のコースの判定**（`rubyEdited`）

- Ruby のコースの `goal` は、ブロックのコースの条件（`uses`・`said` など）をそのまま使い、`{type: 'rubyEdited'}` を足す。
  旗のボタンは Ruby をブロックに変えてから動かすので、何が動いたか・何を言ったかはブロックのコースと同じ形で見られる。
  キーを押したときとステージ（スプライト）を押したときも同じで、Ruby に変えていない書きかえがあれば、ブロックに変えてから
  その入力を VM に渡す（`lib/ruby-input-gate.js`。下の「書きかえた Ruby をブロックに変えたところ」）。
  ルビータブにいることも見るなら `{type: 'tab', tab: 'ruby'}` を足す。
- `rubyEdited` は「ルビータブで書きかえた Ruby がブロックになり、そのあとでスクリプトが動いた」。書きかえる前に動かしたものは数えない。
  Ruby の文の形（構文木）は見ない（いろいろな書き方を認める）。日本語タブ（日本語モード）で書いたプログラムは数えない。
  ヒントの［プログラムを入れる］で入れた Ruby も、ルビータブの Ruby が変わったので書きかえとして数える
  （ブロックのコースと同じく、答えのプログラムを入れて動かしても「できた」と区別しない・`design.md`）。
- 書きかえた Ruby をブロックに変えたところ（旗・タブの切りかえ・保存・キーやステージを押したときが通る
  `lib/ruby-to-blocks-converter-hoc.jsx` と、
  ルビータブの実行ボタンの `containers/ruby-tab.jsx` の `handleExecuteLine`）が、`emitRubyEditApplied(vm)`（`goal-monitor.js`）で
  runtime にイベント `SMALRUBY_RUBY_EDIT_APPLIED` を出す。見張りはこれを記録し（`recordRubyEdit`）、そのあとで始まった run があれば満たす。
  run は上限で古いものから消えるので、「書きかえたあとで動いた」は facts の `ranAfterRubyEdit` に別に覚える。
- 「読む」段（Ruby を読んで答える）は動きでは判定できないので、問い（`readinessCheck` と同じ 3 択の問い）で「できた」にする。

**`uses` の項目**

- `trigger`: `{hat, key, message, target, sentBy}`。`hat` はハットの opcode（`event_whenkeypressed` /
  `event_whenflagclicked` / `event_whenthisspriteclicked` / `event_whenbroadcastreceived` など）。
  `key` はキー（`space` / `up arrow` / `1` ...。「どれかのキー」のスクリプトも合格）、`message` はメッセージ名
  （名前の配列も書ける。どれか 1 つに合えばよい。ペアで役を入れかえると合図の名前も入れかわるので、両方の役と
  3 つの locale の名前を並べる。例 `['シマネコのメッセージ', 'シマラビのメッセージ', 'しまねこのめっせーじ', …]`）、
  `target` は `'stage'` / `'sprite'`、`sentBy: 'other'` は「メッセージを別のスプライト（ステージ）が送った」、`sentBy: 'remote'` は
  「この作品のスクリプトが送っていない合図（メッシュでほかのノード・練習相手から届いた）」（自分で一度でも送った名前は、あとで届いても
  合わない。メッシュの合図に `'other'` は使えない。`'remote'` はレッスン 5 で使う）。
  省くとどのハットから始まったスクリプトでもよい。コードエリアでスクリプトをクリックして動かしたものは
  数えない（きっかけが違う）。
  `fields` はハットのフィールドの条件（フィールド名 → 値の条件。例: `{DIRECTION: 'LEFT'}` = 「[左] に傾いたとき」）。そのフィールドの
  無いハットは合わない。`trigger` は、どれでもよい trigger の配列にも書ける（例: `[{hat: 'microbitMore_whenTilted', fields: {DIRECTION: 'LEFT'}},
  {hat: 'microbitMore_whenGesture', fields: {GESTURE: 'TILT_LEFT'}}]` = 「[左] に傾いたとき」と「[左に傾いた] とき」のどちらで始まってもよい）。
  `click` は、ブロックを**押して**動かしたものを数える: `'palette'` = パレットで（置かずに）押した、`'codeArea'` = コードエリアで
  押した、`'any'` = どちらでもよく、ハットから始まった実行も数える。パレットで押したかは、スレッドの先頭のブロックがスプライトの
  ブロックに無く `runtime.flyoutBlocks` にあることで分ける（`goal-monitor.js` の `describeThread`）。
- `blocks`: 動いたブロックの一覧。要素は opcode の文字列か `{opcode, count, args, distinct}`。`opcode` は、どれでもよい opcode の
  配列でもよい（例: `['event_broadcast', 'event_broadcastandwait', 'meshV2_broadcastWithValue']` = どの「送る」で送ってもよい。数は合計する）。
  - `count`: **1 回のスクリプトの実行（スレッド 1 本）の中で** その回数以上動いた（例: 背景を 6 回かえた）。
    「待つ」「繰り返す」のように待ちながら何度も呼ばれるブロックは、呼ばれた回数になる
  - `args`: 引数の条件（引数名 → 値の条件。例: `{DY: {gt: 0}}`）。条件に合う実行を数える
  - `distinct`: その引数の **ちがう値** が `count` 種類以上あった（例: `{opcode: 'looks_say', distinct: 'MESSAGE', count: 2}` =
    2 種類のセリフを言った）
  - 要素ごとに「きっかけに合うどれかのスクリプトの実行で満たした」を見るので、同じキーのスクリプトが 2 本に
    分かれていてもよい
- `not: true`: 「`trigger` に合う**いちばん新しい**スクリプトの実行で、`blocks` のとおりに動いていない」（例: 最後に旗を押した実行で、
  NG ワードを自分のメッセージの変数に入れていない）。前の実行は見ないので、直して旗を押し直せば満たす（チャレンジを開き直さなくてよい）。
  きっかけに合う実行がまだ無ければ満たす。ほかの条件と組み合わせて使う。`uses` 以外の条件には書けない（`validateGoal` が弾く）
- `together: true`: `blocks` が全部、**1 回のスクリプトの実行（スレッド 1 本）の中で**動いた（= くっついている。別々に押して
  動かしたものは合わない）。書いていなければ、要素ごとに別の実行で満たしてよい
- `order`: opcode の並び。1 回のスクリプトの実行の中で、それぞれの **最初の実行** がこの順だった
  （例: `['sensing_resettimer', 'sensing_askandwait']`）

**値の条件（matcher）**: 値そのもの（等しい）・RegExp（`test`）・`{eq, ne, gt, gte, lt, lte, includes, matches}`。
比べ方は Scratch と同じで、両方が数なら数として、そうでなければ文字（大文字小文字を区別しない）として比べる
（全角の「７」と 7 は等しくない）。

**`said` の項目**: `text`（matcher）、`equalsAnswer: true`（最後に「聞いて待つ」で入力した答えと同じ文字を言った）、
`equalsVariable: '<変数名>'`（言った時点のその変数の値と同じ。名前の配列ならどれか 1 つ）、`answer`（言った時点の最後の答えの条件。
例: `{eq: 7}` / `{ne: 7}`。まだ答えていなければ合わない）、`variable: {name, value, equalsAnswer}`（言った時点の変数の値の条件。
`value` は matcher、`equalsAnswer: true` は変数が最後の答えと同じ・`false` はちがう（まだ答えていなければ合わない）。`value` か
`equalsAnswer` のどちらかは要る。
例: `{name: ['くじ', 'fortune'], value: 1}` =「くじが 1 のときに言った」。分岐で言い分けたことを見るのに使う）、`target`（`'stage'` / `'sprite'`）、
`trigger`（言ったスクリプトのきっかけ。形は `uses` の `trigger` と同じ。例: `{hat: 'event_whenbroadcastreceived', sentBy: 'other'}` =
「ほかのスプライトから受け取ったスクリプトで言った」。言ったスクリプトは、吹き出しを出す直前にブロックを動かしたスクリプト
（同じスプライトのもの）。分からないときは合わない）。`remoteValue: true`（言った文字が、言ったときにメッシュで**自分以外のノード**（練習相手を含む）から届いていた
変数の値のどれかと同じ。自分の変数の「センサーの値」を読んだだけでは合わない）。
吹き出しを消す（空の文字）は記録しない。

**変数・リストの名前**（`variable` / `list` の `name`、`said` の `equalsVariable` と `variable.name`）は、文字列か名前の配列
（見つかった変数のどれか 1 つが合えばよい）。ja-Hira のヒントは変数名をひらがなで書き（「かいすう」）、en は英語で
書く（`count`）ので、`['回数', 'かいすう', 'count']` のように全部を書く。言う文字も同じで、ja-Hira の課題がひらがなで書く文字は
RegExp で両方を許す（例: `/^(正解です|せいかいです|correct)$/i`。en の `code` が言う文字も許す）。

**`list` の項目**: `length`（matcher。例: `{gte: 3}`）、`itemsFromAnswers: true`（中身が全部「聞いて待つ」に
入力した答え）、`wrongAnswers: {questions, answers}`（中身が全部、まちがえた問題のもの。`questions` は問いのリスト、
`answers` は正しい答えのリストの名前（配列でもよい）。項目を問いのリストで探し、答えのリストの同じ番目を正しい答えにして、
その項目の名前を含む問い（文に問いのリストの名前がいくつも含まれるときは、いちばん長い名前の問い。「京都」と「東京都」など）への**いちばん新しい**答えが正しい答えとちがえば合う。比べ方は Scratch の「=」と同じ。
「聞いて待つ」の問いの文に項目の名前を入れるプログラムを前提にする。例: 「にがて」にまちがえた県だけを入れた）。

**`boardCommand` / `sensorRead` の項目**（Studuino の命令とセンサーの値の記録。形は `docs/extension-smalrubot-s1/README.md` の「命令とセンサーの値の記録」）

- 実機（`board: 'device'`）か練習用の基板（`'practice'`）かは見ない。どちらでも同じ事実で「できた」にする。
- `port`（`A0` / `M1` / `D10` / `A6` ...）と `sensor`（`touch` / `irPhotoreflector` / `light` / `sound`。部品のブロックでは `temperature` / `button` も）は、文字列か配列（どれか 1 つに合えばよい）。
  `value` と `speed` は matcher。LED の `value` は `on` / `off`、モーターは `normal` / `reverse` / `stop`、サーボは角度。
- `whenSensor: {port, sensor, value}`: 命令を出したときに、**最後に読んでいたセンサーの値**（ポートごと）のどれかが合った。
  `port` も `sensor` も書かなければ、どのセンサーでもよい（手元に無いセンサーの代わりに、ほかのセンサーで試してもよいため）。
  配列にすると、どれか 1 つに合えばよい（向きの違うセンサーを両方通す。例: 暗い＝赤外線センサーは大きい・光センサーは小さい）。
  緑の旗・作品の読みこみで記録が消えたら、その前に読んだ値は使わない（前の実行の値で合わない）。
- 命令・読みの事実はチャレンジのあいだ残る（上限はそれぞれ 1000 件）。一度でも満たせばよい。

```js
// 暗いとき（光センサー < 50）に LED をオンにし、明るいとき（>= 50）にオフにした
[
    { type: 'boardCommand', kind: 'led', value: 'on', whenSensor: { sensor: 'light', value: { lt: 50 } } },
    { type: 'boardCommand', kind: 'led', value: 'off', whenSensor: { sensor: 'light', value: { gte: 50 } } },
]

// 暗いとき（赤外線センサー (A4) > 250、または光センサー (A6) < 250）に LED をオンにした
[
    {
        type: 'boardCommand',
        kind: 'led',
        value: 'on',
        whenSensor: [
            { port: 'A4', value: { gt: 250 } },
            { port: 'A6', value: { lt: 250 } },
        ],
    },
]

// どれかのセンサーの値で車を前に動かした（センサーの種類はしばらない）
[{ type: 'boardCommand', kind: 'motor', port: 'M1', value: 'normal', whenSensor: { value: { gte: 1 } } }]

// 光センサーの値を読んだ
[{ type: 'sensorRead', sensor: 'light' }]
```

**`koshien` の項目**（甲子園の練習ゲーム。ルールとアイテムの記号は `docs/extension-koshien/README.md` の「練習ゲームのルール」）

- 判定の正は**練習ゲームの状態**（拡張機能が出す `KOSHIEN_MOCK_STATE` の、自分のプレイヤーの分）。ブロックの並びは見ない
  （答えの形を決めつけない）。手で 1 つずつ押して動かしても、プログラムで動かしても同じに判定する。
- **見張りを始めたあとに始まったゲームだけ**を見る。チャレンジを開く前のゲームでゴールしていても「できた」にしない
  （前のチャレンジのプログラムが動いたままだと、ゴールしたあとも、命令を出すとゴールした状態が届くため）。
  新しいゲームは、拡張機能がゲームの無い状態（`game: null`）を出してから始まるので、それを見てから届いた状態だけを使う。
  開いたときにゲームが無ければ、次のゲームから見る。見るのはいちばん新しい状態なので、ゲームを始め直したら新しいゲームで判定する。
- `goal: true`: ゴールした（`false` ならゴールしていない）。`finished: true`: 自分のゲームが終わった（ゴールか、50 ターンで時間切れ）。
- `goalTurn`（matcher）: ゴールしたターン（例: `{lte: 30}` = 30 ターン以内にゴール）。ゴールしていなければ合わない。
- `score`（matcher）: いまのスコア。ゲームのとちゅうでも、その値になったときに満たす（最後のスコアを見るなら `finished: true` と組む）。
- `items`: アイテムの記号 → 取った数の matcher（例: `{e: {gte: 1}}` = 草薙剣を取った）。記号は `a`〜`e`（加点）と `A`〜`D`（減点）。
  取っていない記号は 0。両方のプレイヤーが同じターンに同じマスで取ったものも数える。
- `itemCount`（matcher）: 加点アイテム（`a`〜`e`）を取った数の合計。
- `noPenaltyItems: true`: 減点アイテム（`A`〜`D`。相手が置いた爆弾を踏んだものも入る）を 1 つも取っていない。これだけではゲームを
  始めたとたんに満たすので、`goal: true` などと組む（`validateGoal` が弾く。`goal: false` だけも同じ）。

```js
// 減点アイテムを取らずに、30 ターン以内にゴールした
[{ type: 'koshien', goalTurn: { lte: 30 }, noPenaltyItems: true }]

// アイテムを 2 つ以上取って、ゲームを終えた
[{ type: 'koshien', finished: true, itemCount: { gte: 2 } }]
```

`validateGoal(goal)` が形を確かめる（courses.js に入れる前のテスト用）。

### レッスン 1 の 11 のチャレンジの `goal`（例）

1-g で courses.js に入れるときの形。「できた の条件」（各 Issue の仕様）をこの形で書いたもの。

```js
// 1 キーで音を鳴らそう: スペースキーで、2 つの音が順に鳴った
[{ type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: ['sound_playuntildone', 'sound_play'], order: ['sound_playuntildone', 'sound_play'] }]

// 2 矢印キーで動かそう: 上と下の矢印キーで、ネコが上と下の両方に動いた
[
    { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'up arrow' }, blocks: [{ opcode: 'motion_changeyby', args: { DY: { gt: 0 } } }] },
    { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'down arrow' }, blocks: [{ opcode: 'motion_changeyby', args: { DY: { lt: 0 } } }] },
]

// 3 押したら話そう: コスチュームを 1 つ以上足し、ネコを押して、セリフが出て、コスチュームがかわった
[
    { type: 'costumes', added: 1 },
    { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: ['looks_sayforsecs', 'looks_nextcostume'] },
]

// 4 くり返そう: ステージの 1 のキーで、背景が 6 回かわった
[{ type: 'uses', trigger: { hat: 'event_whenkeypressed', key: '1', target: 'stage' }, blocks: ['control_repeat', { opcode: 'looks_switchbackdropto', count: 6 }] }]

// 5 もし〜なら: さわったときのセリフと、さわっていないときのセリフの両方が出た
[{ type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['sensing_touchingobject', { opcode: 'looks_say', distinct: 'MESSAGE', count: 2 }] }]

// 6 聞いて答えよう: リセット → 聞く の順で、入力した答えと、かかった秒数を言った
[
    {
        type: 'uses',
        trigger: { hat: 'event_whenthisspriteclicked' },
        blocks: ['sensing_resettimer', 'sensing_askandwait', 'sensing_answer', 'sensing_timer', { opcode: 'looks_sayforsecs', count: 2 }],
        order: ['sensing_resettimer', 'sensing_askandwait'],
    },
    { type: 'said', equalsAnswer: true },
]

// 7 クイズを作ろう: 7 を入れたら「正解です」、ほかの数で「ちがいます」と言った
[
    { type: 'said', text: /^(正解です|せいかいです|correct)$/i, answer: { eq: 7 } },
    { type: 'said', text: /^(ちがいます|wrong)$/i, answer: { ne: 7 } },
]

// 8 数えよう: 変数「回数」（en は count）が 3 以上になり、その数を言った
[
    { type: 'variable', name: ['回数', 'かいすう', 'count'], value: { gte: 3 } },
    { type: 'said', equalsVariable: ['回数', 'かいすう', 'count'] },
]

// 9 なかまに合図しよう: スプライト 2 つ以上。ネコを押して送ったメッセージで、別のスプライトがセリフを言った
[
    { type: 'sprites', min: 2 },
    { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: ['event_broadcast'] },
    { type: 'uses', trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' }, blocks: ['looks_sayforsecs'] },
]

// 10 しゃべらせよう: 音声合成を足して、しゃべるブロックが動いた
[
    { type: 'extension', id: 'text2speech' },
    { type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: ['text2speech_speakAndWait'] },
]

// 11 メッセージをためよう: リスト「トーク」に、入力したメッセージが 3 つ以上たまった
[{ type: 'list', name: ['トーク', 'talk'], length: { gte: 3 }, itemsFromAnswers: true }]
```

これらが形として書けて、意図したプログラムで満たされることは `test/unit/lib/lessons/goal.test.js` で確かめている。

### VM の見張り方（scratch-vm は変えない）

scratch-vm には「ブロックが動いた」を知らせるイベントが無い（`BLOCK_GLOW_ON` はクリックしたスクリプトだけ、
`SCRIPT_GLOW_ON` は編集中のスプライトだけ、Profiler は opcode ごとの回数だけでスレッドが分からない）。
そこで `vm-execution-hook.js` が **runtime インスタンスの `getOpcodeFunction` を包む**。execute.js がブロックの
関数（primitive）を取りに来たときに、呼び出しを記録してから元の関数へ渡すラッパーを返す。ラッパーは
`(args, util)` をそのまま受けるので、`util.thread` から **どのスレッド（＝どのハットから始まったスクリプト）か**
（`thread.topBlock` のブロック・`thread.target`・クリックで動かしたか `thread.stackClick`）と、引数の値が分かる。

| 事実 | 取り方 |
|------|--------|
| ブロックの実行（opcode・引数・スレッド） | 上のフック。スレッドの最初の実行で run（1 回のスクリプトの実行）を作る。モニター用のスレッド（`thread.updateMonitor`）は除く |
| きっかけ（ハット） | `thread.topBlock` のブロックの opcode とフィールド（`KEY_OPTION` / `BROADCAST_OPTION`） |
| 誰がメッセージを送ったか | `event_broadcast` / `event_broadcastandwait` / `meshV2_broadcastWithValue`（メッシュの「といっしょに送る」）の実行を記録（メッセージ名 → ターゲット id）。受け取ったスクリプトの run に送り主を持つ |
| 言った文字 | runtime の `SAY` イベント（`say` / `think` も。空の文字は吹き出しを消すだけなので記録しない）。言った時点の変数の値も一緒に持つ |
| 答え | runtime の `ANSWER` イベント |
| ルビータブの書きかえ | エディタが、書きかえた Ruby をブロックに変えたときに出す runtime のイベント `SMALRUBY_RUBY_EDIT_APPLIED`（`emitRubyEditApplied`。scratch-vm は出さない） |
| Studuino の命令・センサーの読み | 拡張機能の runtime のイベント `STUDUINO_COMMAND_LOG`（1 件ずつ）。`STUDUINO_COMMAND_LOG_CLEAR`（緑の旗・作品の読みこみ）で「そのときのセンサーの値」を消す。この記録だけは scratch-vm の拡張機能が出す |
| 甲子園の練習ゲームの状態 | 拡張機能の runtime のイベント `KOSHIEN_MOCK_STATE`（状態が変わるたびに全体）。見張りを始めたあとに始まったゲーム（`game: null` の状態のあとに届いたもの）のいちばん新しいものから、自分のプレイヤー（`isUser`）の `status` / `score` / `goalTurn` / `items` を `snapshot.koshien` に載せる（`readKoshienPlayer`）。`items`（取ったアイテムの記号 → 数）と `goalTurn`（ゴールしたターン）は練習ゲーム（`mock-game.js` の `snapshot()`）が出す |
| 変数・リスト・スプライト数・コスチューム数・拡張機能 | 判定のたびに VM を読む（`takeSnapshot`）。コスチューム数は見張りを始めたときの数と比べる |

注意:

- execute.js は取った関数を **ブロックごとの cache**（`BlockCached`）に持つので、見張りを始めるとき全ターゲットの
  `blocks.resetCache()` を呼んで、包む前に取られた関数を作り直させる。一度包んだら runtime の間は包んだまま
  （listener が無いときは元の関数を呼ぶだけ）。
- primitive の中から別の primitive を呼ぶもの（mesh v2 の broadcast など）は外側だけ記録する。
- メッシュの拡張は、ほかのノードから届いた合図を、つないだときに取った「送る」の関数（＝見張りの包み）を直接呼んで流す
  （`broadcast-receiver.js`）。そのときの `util` は最後に使われたもので、スレッドは「送る」を動かしていない。そこで「送る」の
  ブロック（`event_broadcast` / `event_broadcastandwait` / `meshV2_broadcastWithValue`）は、スレッドがいまその送るブロックに
  いて（`thread.peekStack()` のブロックが送るブロック）、そのブロックのメッセージ（▼ の影ブロックの `BROADCAST_OPTION`）が送る名前と
  同じときだけ記録する（「送って待つ」で別のメッセージに止まっているスレッドにも数えない。レポーターを入れた「送る」は名前を比べない）。届いた合図が、たまたま最後に動いたスクリプトの
  「送った」に数えられない（`sentBy: 'remote'` が本物のメッシュでも合う）。
- 判定は、何か記録があったあとの次の step（runtime の `BEFORE_STEP`）で 1 回だけ行う（1 step に何度も判定しない）。
  スプライト・コスチューム・拡張機能の変化は `PROJECT_CHANGED` / `targetWasCreated` / `EXTENSION_ADDED` で判定を
  予約する。
- 拍の数だけ待つ音楽のブロック（`music_playDrumForBeats` / `music_restForBeats` / `music_playNoteForBeats`）は、待つあいだ
  毎フレーム呼ばれる。スタックのタイマー（`util.stackFrame.timer`）がもうある呼び直しは記録しない（鳴らした回数で数える）。
  「待つ」など本体のブロックの数え方は変えない（呼ばれた回数のまま）。
- 記録は上限つき（run 200 本・言った文字 500・答え 500・1 ブロックの引数の組み合わせ 50 種）。ずっと動く
  プログラムでも増え続けない。
- 満たしたら見張りをやめる（1 チャレンジにつき「できた」は 1 回。同じチャレンジを開き直せばまた見張る）。

### 「できた！」の表示

`containers/lesson-goal-watcher.jsx`（gui.jsx に常時マウント）が、レッスンモードのあいだだけ見張りをつなぎ、
満たしたら `markChallengeCompleted` を dispatch して `components/lesson-completed-toast/` を出す。
記録にすでにある（前にできた）チャレンジでも「できた！」は出す（記録の日時は最初のまま）。

| data-testid | 要素 | 説明 |
|------------|------|------|
| `lesson-completed-toast` | div | 「できた！」の toast。`data-action` が場面（`next` / `otherLessons` / `library`）、`data-challenge-id` ができたチャレンジ（名前は出さないので、テストはこれで見る） |
| `lesson-completed-toast-title` | div | 「できた！」／「レッスン n ぜんぶできた！」／「レッスン n クリア！」／「レッスン n 発展まで ぜんぶできた！」 |
| `lesson-completed-toast-dots` | span | レッスンの中のできた数の丸（じゅんびチェックでまちがえたとき＝`data-readiness-missed="true"` は出さない。説明の行の無い丸が「できた」の印に見えないため） |
| `lesson-completed-toast-dot` | span | 丸 1 つ（`data-completed` = できたか、`data-current` = いまできたものか、`data-advanced` = 発展か（点線の丸）） |
| `lesson-completed-toast-remaining` | span | 「このレッスンは、あと n こ」（レッスンの途中だけ。必須だけを数える） |
| `lesson-completed-toast-advanced` | div | 発展の行（発展のあるレッスンの必須が全部できたときだけ・課題クリアでは出さない）。`data-all-done` が `false` なら「☆ 発展の n こにも挑戦できます」、`true` なら「☆ 発展の n こもできました。すごい！」 |
| `lesson-completed-toast-detail` | span | 2 行目「「レッスン名」の n こ、全部できました」／「「コース名」のレッスンは、これで全部です」（レッスンのチャレンジが全部できたときだけ） |
| `lesson-completed-toast-next` | button | 「次のチャレンジへ」／「次のレッスンへ」／「レッスン表へ」。`data-action` が `next` / `otherLessons` / `library`（`COMPLETED_ACTIONS`） |
| `lesson-completed-toast-close` | button | 「もう少し見る」（閉じるだけ） |
| `lesson-completed-toast-submit` | button | 「課題を提出する」（クラスの課題がはじめて課題クリアになり、作品も提出する課題のときだけ。主ボタン） |
| `lesson-quiz` | div | ふりかえりのクイズ（チャレンジに `quiz` があるときだけ）。`lesson-completed-toast` の `data-has-quiz` が `true` / `false` |
| `lesson-quiz-label` | div | 「ふりかえりクイズ」 |
| `lesson-quiz-question` | div | 問い |
| `lesson-quiz-choice` | button | 選択肢 1 つ（3 つ並ぶ・`role="radio"`）。`data-index` = 何番目か（0 から）、`aria-checked` = 選んでいるか、`data-result` = 選んでいるものだけ `correct` / `wrong` |
| `lesson-quiz-result` | div | 「2: 正解！」／「3: はずれ。もう一度選んでみよう」（選んだあとだけ。前に選んだ番号）。`data-correct` が `true` / `false` |
| `lesson-quiz-explanation` | div | 解説（選んだあとだけ。正解でもはずれでも出す） |

クラスの課題に参加しているとき、その課題の条件をはじめて満たしたチャレンジでは、`lesson-completed-toast` の
`data-assignment-cleared="true"` で、タイトルが「課題クリア！」、丸が課題のチャレンジ（★ は必須）になる
（design.md の「課題クリア」）。

**3 つの場面**（方針は `design.md` の「「できた！」のあと」）。チャレンジの名前は出さない（課題バーに出ている）。
× は置かず、2 つめのボタン「もう少し見る」（白地に枠）で閉じる。

**出し方**: 作業に割り込まれた感じがしないよう、少し上から **ふわっと（フェードで）出す**（0.45 秒。動きを減らす設定のときは
すぐ出す）。ふだんは画面の上の真ん中に出すが、**Studuino の練習用の基板のパネル**（コードエリアの右上）が出ていて
かさなるときは、パネルの左の空いたところの真ん中に寄せる（センサーの値が見えなくなる・パネルを触れなくなるのを防ぐ。
`lib/lessons/toast-placement.js`。左が狭すぎるときは真ん中のまま）。ほかのコースでは場所は変わらない。

![練習用の基板の左に寄せた「できた！」](screenshots/0108-completed-toast-practice-board-1300x600.png)

スマホの画面では、左のサイドレールが「できた！」より上の層にあるので、**サイドレールの右の範囲の真ん中**に、左右の端から
8px 内側に収まる幅（最大 560px）で置く（同じ `toast-placement.js`。使える範囲は問いの札・ヒントと同じ `hintViewport`）。
幅 360px 以下では余白・絵・字を詰める（見出しは 24px。「ぜんぶできた！」の「！」だけが次の行に落ちない大きさ）。
長いボタンは枠の中で折り返し、「関連する教材」は 1 行に並ばないときだけ、札・教材・◀ 点 ▶ を行に分ける。

![サイドレールの右に収めた「できた！」（SP 縦・375×667）](screenshots/0109-completed-toast-375x667.png)

| 場面（`completedAction`） | タイトル | 2 行目 | ボタン | 色・アイコン |
|---|---|---|---|---|
| `next`（レッスンの途中） | できた！ | 丸＋「このレッスンは、あと n こ」 | 次のチャレンジへ ／ もう少し見る | 青・🎉 |
| `otherLessons`（レッスンが全部できた・まだ全部できていないレッスンがある） | レッスン n ぜんぶできた！ | 丸（全部塗り）＋「「レッスン名」の n こ、全部できました」 | 次のレッスンへ ／ もう少し見る | オレンジ・🏆 |
| `library`（レッスンが全部できた・後ろに残っているレッスンが無い） | レッスン n ぜんぶできた！ | 丸（全部塗り）＋「「コース名」のレッスンは、これで全部です」（コースのチャレンジが全部できたとき。前のレッスンを飛ばしているときは「「レッスン名」の n こ、全部できました」） | レッスン表へ ／ もう少し見る | オレンジ・🏆 |

見出しは、語のまとまりを区切る空白の所だけで折り返す（`word-break: keep-all`。「ぜんぶでき / た！」にしない）。
日本語の見出しの文言は、まとまりを空白で区切って書く（例「レッスン {number} はってんまで ぜんぶできた！」）。

発展のあるレッスン（上の「必須と発展」）では、「レッスンが全部できた」は**必須が全部できた**ことを言う。そのときの
`otherLessons` / `library` の場面は次のように変わる（課題クリアの場面は変えない）:

| 発展 | タイトル | 2 行目 | 3 行目（`lesson-completed-toast-advanced`） |
|---|---|---|---|
| 残っている | レッスン n クリア！（「ぜんぶ」と言わない） | 「「レッスン名」は 3 こできました。このレッスンはこれでクリア」（コースが全部できたときは「これで全部です」） | ☆ 発展の n こにも挑戦できます |
| 全部できた | レッスン n 発展まで ぜんぶできた！ | 「「レッスン名」の 3 こ、全部できました」（同上） | ☆ 発展の n こもできました。すごい！ |

丸はレッスンのチャレンジの並び順で、できたもの = 塗り、いまできたもの = 塗り＋外側の輪。数（レッスン番号・
レッスン名・コース名・できたかどうか）は `containers/lesson-goal-watcher.jsx` が `findChallenge` と記録
（`isChallengeCompleted`）から渡す。コースが全部できたかは `courseProgress` で決める（「次のレッスンへ」を出すかは
`completedAction` が後ろのレッスンだけを見るので、前のレッスンを飛ばした生徒に「これで全部です」と言わないため）。
オレンジの場面の字は読みやすさ（WCAG AA の 4.5:1）のため、明るいオレンジのボタンの上は濃い茶色、白地の上は
濃いオレンジにする。

**次のチャレンジへ**: 「できた！」のあと何をすればよいかがわかるように、「次のチャレンジへ」を置く。押すと「できた！」を
閉じ、**レッスン表をいまのレッスンで開く**（`lib/lessons/open-lessons-library.js` の `openLessonsLibraryAt`。
レッスンモードは抜けない。レッスン表を閉じれば、いまのチャレンジにもどる）。レッスン表は、そのレッスンへ
スクロールして囲み、**次のまだできていないチャレンジ**に「次はこれ！」の印を付ける（下の「レッスン表」）。

- ボタンは `completedAction(challengeId, progress)`（`lesson-progress.js`）で決める:
  - レッスンにまだできていないチャレンジがある →「次のチャレンジへ」（並び順で最後のチャレンジでも。
    途中を飛ばした生徒に「おわり」と言わないため）。
  - レッスンのチャレンジが全部できた → コースの後ろにまだ全部はできていないレッスンがあれば「次のレッスンへ」
    （レッスン表でそのレッスンを見せる。全部できているレッスンは飛ばす）、無ければ「レッスン表へ」。
- レッスンが 3 つあるので、レッスン 1・2 のチャレンジが全部できると「次のレッスンへ」（レッスン表で次の
  レッスンを見せる）、レッスン 3 のチャレンジが全部できると「レッスン表へ」になる。

![できた！（1300×600）](screenshots/0101-completed-toast-1300x600.png)

![レッスンのチャレンジが全部できたときの「できた！」（次のレッスンあり・1300×600）](screenshots/0103-completed-toast-lesson-1300x600.png)

![最後のレッスンのチャレンジが全部できたときの「できた！」（1300×600）](screenshots/0102-completed-toast-last-1300x600.png)

#### ふりかえりのクイズ

チャレンジの定義に `quiz` があれば、「できた！」の表示の中（丸の行とボタンのあいだ）に **3 択のクイズ**を出す
（`components/lesson-completed-toast/lesson-completed-quiz.jsx`。方針は `design.md` の「ふりかえりのクイズ」）。
`quiz` の無いチャレンジは、これまでどおりクイズを出さない。

「きょうからプログラマー」は、**新しい考え方が出る 8 つ**だけに出す（毎回出すと読まずに押すようになるため）:
0-5 プログラムとは（命令を順にならべたもの）・1-1 きっかけ（イベント）・1-4 くり返し（反復）・2-2 分岐・2-3 入力（答え）・
3-1 変数・3-2 メッセージ・3-5 リスト。
ヒントのとおりに置くだけで「できた」になるので、何ができるようになったのかを言葉にしてもらうのがねらい。
問いは「〜できたね。今回できるようになったことは？」の形で、いまやったことをふり返ってから、それを一般化した
「できること」を選ぶ。言葉の名前（反復・分岐など）は解説にかっこで添える（教科書の「順次・繰り返し・分岐」や、
あとのコースとつなぐ）。まちがいの選択肢は、ほかのチャレンジのことや、そのチャレンジのヒントで直すよくある失敗にする。

![きょうからプログラマー 1-4 の「できた！」のクイズ（正解を選んだところ・1300×600）](screenshots/0107-completed-toast-quiz-programmer-1300x600.png)

- 3 つの場面（`next` / `otherLessons` / `library`）でも「課題クリア！」でも同じように出す。
- 選ぶと、選んだ選択肢に ○（正解）／×（はずれ）を付け、「正解！」／「はずれ。もう一度選んでみよう」と解説を出す。
  **何度でも選び直せる**（正解のあとも）。選択肢の並びは定義のまま（混ぜない）。
- 選んだものは記録しない（「できた」の判定にも記録にも入れない）。答えなくても「次のチャレンジへ」などで先へ進める。
  別のチャレンジの「できた！」では選んだものを消す（`key` = チャレンジ id）。
- **見られるのは「できた！」が出ているあいだだけ**。「もう少し見る」で閉じたら、そのチャレンジではクイズをもう出さない
  （もう一度「できた」にすれば出る）。閉じるまでに生徒はクイズを見ている。
- **課題バーの全文をタップで開いても閉じない**。全文を開いているあいだだけ隠し（`lessonMode.completedHidden`。
  reducer の `hideCompleted` / `showCompleted`）、全文を閉じたら出し直す。toast は描いたまま `hidden` にするので、
  選んだ答えは残る。隠しているあいだは、課題バーから見て toast は出ていない扱い（`toastVisible` が false）。
  閉じる・チャレンジを開き直す・もう一度「できた」になると、隠したのは解ける。クイズの無い「できた！」は、全文を
  開くとこれまでどおり閉じる。
- 読み上げ: クイズは `role="radiogroup"`（問いを `aria-labelledby`）、選択肢は `role="radio"` + `aria-checked`。
  結果の文の前に選んだ番号を付ける（「3: はずれ。もう一度選んでみよう」）ので、はずれを続けて選んでも字が変わって
  読み上げられる。live region は toast の `role="status"` だけ（クイズの中には置かない）。
- 文言は、クイズの部品の言葉（`gui.lessons.completed.quizLabel` / `quizCorrect` / `quizWrong`）と、チャレンジごとの
  問い・選択肢・解説（上の「チャレンジ」の message id）。どれも en / ja / ja-Hira にそろえる（ja-Hira は漢字なし）。
- クイズがあるときは toast の幅を 560px に決める（選んで解説が出ても横幅が変わらない）。**文言の長さの目安**は
  問い 2 行・選択肢 1 行・解説 3 行（ja で問い 50 字・選択肢 20 字・解説 75 字くらいまで）。この長さで 1300×600 の
  画面に収まる（解説まで出して toast の下の端が 560px くらい）。目安を超えたときだけ、画面の外に出さずに toast の
  中をスクロールする（保険）。

![クイズのある「できた！」（選ぶ前・1300×600）](screenshots/0104-completed-toast-quiz-1300x600.png)

![はずれを選んだところ（解説が出る・選び直せる・1300×600）](screenshots/0105-completed-toast-quiz-wrong-1300x600.png)

![「レッスン 1 ぜんぶできた！」の中で正解を選んだところ（1300×600）](screenshots/0106-completed-toast-quiz-lesson-correct-1300x600.png)

デバッグ・テスト用に `window.smalruby.lessonGoal` を出している（integration テスト
`test/integration/lesson-goal.test.js` と pw-check が使う。レッスン表・レッスンモードの UI ができるまでの入口）:

| 関数 | 説明 |
|------|------|
| `attach(goal, onSatisfied)` | チャレンジを開かずに、いまの VM に goal をつないで試す。見張りをやめる関数を返す |
| `evaluateGoal` / `validateGoal` | goal.js の関数そのもの |
| `openChallenge(id)` / `closeLesson()` | チャレンジを開く / レッスンモードを抜ける（Redux の action） |
| `markCompleted(id)` | 「できた」にする（記録 + 「できた！」） |

## メッシュの練習相手

> 方針は [design.md の「メッシュの練習相手」](design.md#メッシュの練習相手)。ここは定義の形と動き方。

メッシュのチャレンジをひとりでもできるように、チャレンジの `partner` に相手を**データだけ**で書く。チャレンジごとに
コードは書かない。

```js
partner: {
    name: 'ロボ',
    buttons: [
        // パネルのボタン。押すと set → broadcast の順に起きる
        { label: 'あいさつする', set: { variable: 'へんじ', value: 'こんにちは' }, broadcast: 'へんじ' },
    ],
    replies: [
        // 自動の返事。生徒の作品が onBroadcast の合図を送ったら、少しあと（0.5 秒）に set → broadcast
        { onBroadcast: 'メッセージ', set: [{ variable: 'へんじ', value: 'やあ' }], broadcast: 'へんじ' },
    ],
    // 任意。パネルの「届いた」に出す生徒の変数（相手が使わない変数でも出す。例: 3-3 の自分の気分）
    watch: ['気分'],
}
```

- `set` は共有する変数を変える `{ variable, value }`（複数なら配列）。`value` は文字列・数・locale ごとの文字列
  `{ja, 'ja-Hira', en}`（例: 3-3 の気分「うれしい」/ "happy"）のほかに、`{ fromVariable: '名前' }` と書ける（押したとき・返事のときの**生徒の作品の変数の値**。ステージの変数を先に、
  無ければスプライトの変数を探し、どちらにも無ければ空文字。名前は文字列か `{ja, 'ja-Hira', en}`。例: DM の
  「あなたに DM」で、生徒が入力した名前をあて先にする `{ variable: 'あて先', value: { fromVariable: '名前' } }`）。
  `orVariables`（配列か locale ごとの配列）で同じ意味のほかの名前を書くと、`fromVariable` が無いときに順に探す。
  `required: true` にすると、その値がまだ入っていない（変数が無い・空・作ったときのまま数の 0）ときは押しても何もせず、
  パネルのボタンの下に「「なまえ」がまだ空。先に旗を押して入れよう。」と出す（`data-testid="lesson-practice-partner-missing"`）。
  空のあて先で送ると、押しても何も起きないように見えるため。
  アクティビティ図では「あて先を(名前の値)にする」と描く。
- `watch`（任意）は、パネルの「届いた」の行に出す**生徒の共有する変数**の名前の配列（文字列か `{ja, 'ja-Hira', en}`）。
  行に出す変数はふつう相手が使う名前だけなので、相手が読まない変数を見せたいときに書く（例: 3-3 は
  `watch: ['シマラビの気分']`。1・2 のキーで変えた自分の気分が、ひとりのときもパネルに出る）。書かなければ今までどおり。
  ボタン・返事が無く `watch` だけの定義は、届いたものを見せるだけの練習相手になる（「〈相手〉から送る」の欄を出さず、図に
  相手のレーンを描かない。計測・制御の 4-1）。`watch` も無ければ練習相手にならない。`watch` は図には描かない。`broadcast` / `onBroadcast` は合図の名前
  （大文字小文字は区別しない）。`name` / `label` / `variable` / `broadcast` / `onBroadcast` は、作品の中の名前が
  locale で変わるときは `code` と同じく `{ja, 'ja-Hira', en}` でも書ける。
- アクティビティ図（相手のスイムレーン）も同じ定義から、動かすときと同じ読み方（`normalizePartner`。locale ごとの書き方の選び方も同じ）で描く。動かすときに使わない行（ラベルの無いボタン・名前の無い変数や `fromVariable`・何もしない返事）は図にも描かない。

### 動き方（ブラウザの中で折り返す・scratch-vm は変えない）

`lib/lessons/practice-loopback.js` が、メッシュの練習相手の共通の部品（`lib/mesh-practice/loopback.js`。ひとりで使える練習相手と同じもの）に
`owner: 'lesson'` でつなぎ、メッシュの拡張の受け取り口に相手の分を入れる。サーバーには何も出さない。レッスンの側に残るのは、
定義を読む `normalizePartner`（locale ごとの文字列を選ぶ）と、相手に届いたものをパネルに出す（`onReceived`）ことだけ。

- 1 つの作品（runtime）につなげる練習相手は 1 つだけ。レッスンの練習相手がつないでいるあいだ、ひとりで使える練習相手は休む。
  ひとりで使える練習相手がまだつないでいたときは、それが外れてからつなぐ。
- 送った・受け取ったものは、メッシュの「状態と履歴」のウィンドウの履歴にも出る（相手は「相手（練習相手）」）。外すと消える。

| 向き | 本物のメッシュ | 練習相手 |
|---|---|---|
| 相手の変数 → 生徒 | ほかのノードの値を `meshService.remoteData[ノード]` に入れ、「〜のセンサー値」が読む | 同じ置き場の `remoteData['smalruby-mesh-practice-partner']` に入れる |
| 相手の合図 → 生徒 | 「〜を受け取ったとき」のハットを動かす（作品にその合図が無ければ何もしない） | 同じ（`runtime.startHats`） |
| 生徒の合図 → 相手 | サーバーへ送る | 「〜を送る」「〜を送って待つ」が動いたのを `vm-execution-hook.js` で見て、自動の返事を返す |
| 生徒の変数 | 自分のノードの値として `remoteData[自分]` にも入れる（自分の変数の「〜のセンサー値」も読める） | 同じ（ブロックで変えたときに入れる） |

- 「できた」の判定（`goal`）は変えない。相手の合図で動いたスクリプトは、本物のメッシュで受け取ったときと同じ事実
  （「〜を受け取ったとき」から始まった）として数える。どちらも届いた合図の送り手は記録しないので、メッシュの合図を
  受け取るスクリプトの条件に `sentBy` を使わない（design.md の「メッシュの練習相手」）。
- 自動の返事は、同じ合図の返事が待っているあいだは新しく積まない（本物のメッシュの `fireEvent` が、まだ送っていない
  同じ合図をまとめるのと同じ）。「ずっと『メッセージ』を送る」でも、返事は 0.5 秒ごとに 1 回まで。待っている返事は
  合図の名前ごとに 1 つで、全部で 100 まで（本物のメッシュの送るキューの上限と同じ）。
- **本物のメッシュでつながっている・つなごうとしているあいだは何もしない**（`practiceAllowed`）。つながるとパネルを
  閉じ、切れたら小さな「練習相手」のボタンを出す（自分で開き直す）。
  - メッシュの拡張は「つないでいる途中」になったことを知らせないので、折り返しは毎フレームの最初（`BEFORE_STEP`。
    スクリプトが動く前）に接続のようすを見て、つなぎ始めていたら入れた値をその場で消す。そのあとに押されたボタン・
    発火した返事のタイマーは何もしない。
- パネルを閉じる・チャレンジを変える・レッスンを出ると、折り返しを外し、入れた値を `remoteData` から消す
  （あとから本物のメッシュが入れた値は消さない）。自分の変数の値は、書いたときのノード ID から消す（つながっていない
  あいだにも出席番号で `meshId` が変わるため）。
- **パネルは枠と見出しで 2 つに分ける**: 「〈相手の名前〉から送る」（相手のボタン。2 つまでなら横に並べて 1 段）と
  「〈相手の名前〉に届いた」（生徒の作品から相手に届いたもの）。見出しの名前はチャレンジの `partner.name` で、シマネコの役を
  選ぶと入れかわる（「シマラビから送る」「シマラビに届いた」）。ヒントでは「練習相手のパネルの『シマネコに届いた』」と書く
  （シマネコの役では自動の入れかえで「シマラビに届いた」になる）。
- **「〈相手の名前〉に届いた」**: 生徒の作品から相手に届いたものを、**新しいものを上に 3 行**出す（古い行は薄く）。
  ひとりのときに、送るだけの段や自動返信の段で届いたことが見えるようにするため。
  - 1 行は、**変数なら値を大きく、その下に変数の名前を小さく**（「へいへい！」の下に「← シマラビのメッセージ」）。
    **合図なら合図の名前だけ**。ただし同じ名前の共有する変数があればその値と名前（このコースは変数と合図に同じ名前を使う。
    名前はまず大文字小文字まで一致する変数、無いときだけ区別なしで探す）。値は文字として出し（HTML にしない）、
    はみ出しは省略して全文は行の title（「名前 = 値」）で見る。
  - **同じものが続けて届いても 1 行ずつ足す**（同じ見た目のままだと、届いたかどうかが分からないため）。変数は値が
    変わったときだけ行にする（同じ値を入れ直しても相手には何も新しく届かない。ずっと同じ値を入れるスクリプトで行が
    増え続けないように）。
  - **新しい行は 1 秒ほど光らせる**（縁の色。`prefers-reduced-motion: reduce` では光らせない）。
  - 行になる変数は、**その練習相手が使う名前**（`set` の変数・`fromVariable`・相手が受け取る / 送る合図と
    同じ名前の変数）と `watch` の名前だけ（`partnerNames`）。ずっと得点を変えるような、相手に関係の無い変数では増えない。
  - 知らせるのはフレームの最初（`BEFORE_STEP`）にまとめて 1 回まで。同じフレームの中で変数を入れて合図を送ると 1 行。
  - 読み上げ（`aria-live="polite"`）は**合図が届いたときだけ**（画面には出さない読み上げ用の要素
    `lesson-practice-partner-announcement`。「シマネコに届いた: シマラビのメッセージ = へいへい！」。変数が変わるたびには
    読み上げない。同じ合図が続けて届いたときも読み上げ直す）。
  - パネルの幅（11rem）は変えない。「届いた」の枠は**3 行ぶんの高さで固定**（まだ何も届いていないときは
    「（まだ何も届いていない）」を出す）し、届いてもパネルの高さは動かない。
  - 1300×600 で、パネルは 176×269px（コードエリアの右上、ステージの列の左。ボタンが 2 つの段）。コードエリアの右下の
    スクリーンショットのボタンに少しかかるが、拡大・縮小のボタンにはかからない。fixed で重ねるだけなので、パネルが
    あってもなくても、コードエリアとステージの列の位置・大きさは変わらない。667×375 でも画面の高さに収まる。
  - 相手のボタン・返事（相手から生徒へ）は行にしない。チャレンジを変えると消える。同じ練習相手を使うチャレンジ
    （4-1〜4-3）に移ったときも、折り返しをチャレンジごとにつなぎ直し、前のチャレンジで届いたもの・覚えた値を持ち越さない。
    定義（`partner`）の項目は増やさない。

![チャットをつくろう 4-1 の練習相手のパネル: 「シマネコから送る」と「シマネコに届いた」（同じメッセージが 2 回届き、新しい行が光っている・1300×600）](screenshots/0601-practice-partner-1300x600.png)

![チャットをつくろう 4-1 の練習相手のパネル（667×375）](screenshots/0731-chat-l4-send-once-partner-received-667x375.png)

- × で閉じると「練習相手」のボタンへ、開き直すと最初のボタンへフォーカスを移す（チャレンジを開いたときは動かさない）。
- チャレンジを開くとパネルは開いた状態で出る（本物のメッシュでつながっていれば出さない）。
- 置き場所はコードエリアの右上（ステージの列のすぐ左。`stage_stage-wrapper_` の位置から測り、window の resize と
  ステージの列の大きさの変化で測り直す）。ステージの列は動かさない。

### data-testid（練習相手）

| data-testid | 要素 | 説明 |
|------------|------|------|
| `lesson-practice-partner` | section | 練習相手のパネル（開いているときだけある） |
| `lesson-practice-partner-name` | span | 「練習相手: 名前」 |
| `lesson-practice-partner-send` | div | 「〈相手〉から送る」の見出しと枠（`role="group"`） |
| `lesson-practice-partner-button` | button | 相手のボタン（`data-index` = 定義の何番目か） |
| `lesson-practice-partner-missing` | p | 押したのに、相手が使う生徒の変数（`required`）がまだ空で何もしなかったときの短い文（`role="status"`） |
| `lesson-practice-partner-received-group` | div | 「〈相手〉に届いた」の見出しと枠（`role="group"`） |
| `lesson-practice-partner-received` | ol | 届いたものの枠（3 行ぶんの高さで固定。何も無いときは「（まだ何も届いていない）」） |
| `lesson-practice-partner-received-item` | li | 届いた 1 行（新しいものが先）。`data-kind`（`message` / `variable`）・`data-old`（2 行め以降）・`data-flash`（届いて 1 秒ほど）。全文は title |
| `lesson-practice-partner-received-value` | span | 行の大きい文字（変数の値か、合図の名前） |
| `lesson-practice-partner-received-name` | span | 行の小さい文字「← 変数の名前」（値のある行だけ） |
| `lesson-practice-partner-announcement` | span | 読み上げ用（画面には出さない・`aria-live="polite"`）。合図が届いたときだけ変わる |
| `lesson-practice-partner-note` | p | 「ペアでやるときは、閉じて本物のメッシュでつなごう。」 |
| `lesson-practice-partner-close` | button | パネルを閉じる（本物のメッシュに切りかえる） |
| `lesson-practice-partner-open` | button | 閉じたあとの小さな「練習相手」ボタン（押すとパネルをもう一度出す） |

### スクリーンショット（練習相手）

0601 と 0731 は「チャットをつくろう」の 4-1 で、生徒の作品が「シマラビのメッセージ」を「やあ」「へいへい！」「へいへい！」の順に送ったところ。0602 は、コースに練習相手のあるチャレンジがまだ無かったときに、チャレンジ 9 に仮の `partner`（と `setup`）を一時的に足して撮った。

| ファイル | 説明 |
|---------|------|
| `screenshots/0601-practice-partner-1300x600.png` | 1300×600 で、「シマネコから送る」と「シマネコに届いた」の 2 つの枠。届いたものは新しいものを上に 3 行（古い行は薄い）、同じメッセージが 2 回続けて届いて 2 行になり、新しい行が光っている。値（「へいへい！」）が大きく、変数の名前（「← シマラビのメッセージ」）が小さい |
| `screenshots/0731-chat-l4-send-once-partner-received-667x375.png` | 667×375（SP の横向き）で同じところ。パネルは画面の高さに収まる |
| `screenshots/0602-practice-partner-closed-1300x600.png` | パネルを閉じたところ（小さな「練習相手」のボタンだけ残る） |

## ペアの役（シマラビの役 / シマネコの役）

> 方針は [design.md の「ペアの役」](design.md#ペアの役)。ここはしくみ。

「チャットをつくろう」のペアでやるチャレンジは、2 人が**同じ形のプログラムを、名前を入れかえて**作る（シマラビの役は
「シマラビのメッセージ」を送って「シマネコのメッセージ」を受け取る。シマネコの役はその逆）。役を選ぶと、画面がその役の
名前で出る（**鏡の形**）。生徒が頭の中で名前を入れかえなくてよい。

- **役のあるチャレンジ**: チャレンジの `roles: true`。3-3・4-1〜4-3・5-1〜5-5。みんな同じ名前を使う段（3-2・4-4・4-5）と、
  同じコンピューターの中の段（レッスン 1〜3-1）は付けない（入れかえない）。
- **入れかえるもの**（`lib/lessons/role-swap.js` の `swapChallengeRoles` / `challengeForRole`）: 課題・ヒントの文・
  うまく動かないときは・ヒントのブロックの絵・「プログラムを入れる」（`code` / `spriteCodes`）・最初から入っている
  プログラム（`setup`）・練習相手（`partner`）・パレットの絞り込みの値。語は シマラビ ↔ シマネコ（ja / ja-Hira）、
  Shimaraby ↔ Shimacat、`shimaraby` ↔ `shimacat`（変数・メッセージ・コスチュームの名前）、Chirp ↔ Meow（スプライトの音。
  シマラビは Chirp だけを持つ）。ミミなどほかの名前は変えない。2 回入れかえると元にもどる。
- **入れかえないもの**: id・チャレンジの名前（レッスン表）・カード・**判定（`goal`）**・クイズ。判定は両方の役の名前を
  もう通すので、シマネコの役の答えもそのまま「できた」になる（`challenge-goals-shimacat-role.test.js` が、役のある
  チャレンジを入れかえた答えで動かして確かめる）。
- **文言**: message descriptor は入れかえた文字を持てないので、入れかえたチャレンジの文言には `roleSwapped: true` の
  印を付け、出すときに `formatRoleMessage(intl, descriptor)` が文字にしてから入れかえる（課題バー・ヒントの吹き出し）。
  自動の入れかえで不自然になる文は、`<id>.asShimacat` の文言を足せばそれを使う（いまは無い）。
- **`getCurrentChallenge`** がいまの役で入れかえたチャレンジを返す（同じ役なら同じ参照）。ヒント・「プログラムを入れる」・
  練習相手・アクティビティ図は、この値を読むだけで鏡の形になる。
- **役の決め方**（`lib/lessons/lesson-role.js` の `resolveChallengeRole`。チャレンジを始める前に決める。最初から入る
  プログラムも役で入れかわるため）:
  1. 役を選びなおして始めなおすときは、その役。
  2. クラスで**出席番号のペア**（2 人のグループ）につながっていれば、**出席番号の小さい人がシマラビの役**。同じペアで
     前に選んだ役を覚えていれば、そちら（ペアで入れかえた役を、次のチャレンジで戻さない）。ペアの出席番号は、
     つながっているグループの名前（「出席番号でつながる」の `seats=` と `host=`）から読む（`connectedGroupSeats`）。
     3 人以上のグループでは決めない。
  3. それ以外は**前回選んだ役**（`smalruby:lessonRole`）。
  4. 何も無ければ**シマラビの役**（ひとりは選ばなくてよい）。
  覚えている役といまのつながりだけで決まるので、**チャレンジをどの順にやっても同じ**（3-2 を先にやった、のような前提を
  置かない）。端末に覚えるのは**生徒が自分で選んだ役だけ**（既定のシマラビの役・出席番号で決まった役は覚えない。一度も
  選んでいない生徒に「前回は…」を出さない）。前回の役を読むのはチャレンジを開くとき、書くのは役を選んだときで、どちらも
  コンテナ（`containers/lesson-mode.jsx`）がする（reducer は端末に触らない）。
- **課題バーの役のボタン**: 「シマラビの役」「シマネコの役」（いまの役が白地）。ボタンの下に、役をどう決めたかを小さく出す
  （前回の役 → 「前回はシマネコの役」、出席番号 → 「出席番号で決めた役」。自分で選んだら出さない）。横に並べると、768px や
  SP（844×390）で課題の 1 行がほとんど見えなくなるため、ボタンの下に置いてバーの高さ（40px）に収める。
- **役を変えたとき**: 役のあるチャレンジはすべて、その役でチャレンジを始めなおす（`roleChangeRestarts`。作品に変更が
  あれば、置きかえの確認が出る。メッシュはつながったまま。ヒントのページはそのまま）。最初から入っているプログラムの
  名前が役で変わるうえ、先に作った変数の名前と、入れかわった練習相手の変数の名前がぶつかるのを防ぐため。
- **途中で出席番号のペアにつながったら**: まだこのチャレンジで役を選んでいなければ、開くときと同じ決め方
  （`resolveChallengeRole`）で決めなおす。同じペアで前に選んだ役を覚えていれば、出席番号の役で上書きしない。役が変わる
  ときは始めなおすので、作品をもう変えていたら決めなおさない（作ったものを消さない。ボタンで変えられる）。役が同じで
  決め方だけ変わるとき（出席番号でも同じ役）は、始めなおさずに「出席番号で決めた役」にする。
- **アクティビティ図**: 役のあるチャレンジの見出しは「あなた（シマラビの役）」「相手（シマネコの役）」。シマネコの役では
  左のレーンが入れかえた答え、右のレーンが入れかえた練習相手になる。相手のレーンの絵は、ひとりのときもペアのときも
  練習相手のボタンの形のまま（ペアの途中で絵が変わらないように）。ペアの相手の人間が作るものは、相手の画面の
  「あなた」のレーンと同じ形（名前ちがい）になる。図の変換結果は役ごとに覚える。
- **役を決めよう（ヒントのページ）**: 役のあるチャレンジ（3-3・4-1〜4-3・5-1〜5-5）は、メッシュにつなぐページのすぐ次に
  「役を決めよう」のページを置く（`roleStep`・`kind: 'role'`。3-3・4-2・4-3・5-1〜5-5 は 3 ページ目、4-1 はつなぎ方の手順の次の
  5 ページ目）。「役を決める」がどの操作かわかるよう、つなぐページの文には書かず独立させ、吹き出しのしっぽで**課題バーの
  役のボタン**を指す（`target: 'role-picker'` → `lesson-task-bar-role-buttons`。課題バーは吹き出しより上に描かれ、吹き出しは
  バーの下から置くので、下に置いてしっぽを上に向ける。置く側は下だけ — 画面の上にあるので、下ならパネルをよけたあとも役のボタンの真ん中が
  吹き出しの辺の中に入り、しっぽが出る）。1300×600 では役のボタンが練習相手のパネルの真上にあるので、
  このページだけはパネルにかぶってもボタンの真下に置く（`coverAvoid`。パネルをよけるとしっぽがボタンに届かない）。
  文はどのチャレンジでも同じ共通の文言（`gui.lessons.chat.role`。ペアなら 2 人で決めて役のボタンで選ぶ、ひとりなら
  もうシマラビの役なのでそのまま次へ）。シマネコの役でも名前を入れかえない（`.asShimacat` に同じ文）。
  このチャレンジで役を選ぶと（始めなおしてもヒントのページはそのまま）、文の下に「『シマネコの役』を選んだよ。次へ進もう。」を
  出す（`lesson-role.js` の `roleStepNote`）。選ばなくても次へ進める。

![チャットをつくろう 4-2 の「役を決めよう」のページ。しっぽが課題バーの役のボタンを指す（1300×600）](screenshots/0730-chat-role-page-l4-2-1300x600.png)

![同じページでシマネコの役を選んだところ（「『シマネコの役』を選んだよ。次へ進もう。」・1300×600）](screenshots/0734-chat-role-page-chosen-l4-2-1300x600.png)

![SP（844×390）の「役を決めよう」のページ](screenshots/0732-chat-role-page-l4-2-844x390.png)

![幅の広い画面（1440×900）の「役を決めよう」のページ（しっぽが役のボタンを指す）](screenshots/0733-chat-role-page-l4-2-1440x900.png)

![チャットをつくろう 3-3 を前回シマネコの役で開いたところ（課題バーに「前回はシマネコの役」と役のボタン、ヒントと練習相手がシマネコの役の名前・1300×600）](screenshots/0728-chat-role-l3-shimacat-hint3-1300x600.png)

![チャットをつくろう 3-3 のシマネコの役のヒントの 1 ページ目（図の見出し「あなた（シマネコの役）」・1300×600）](screenshots/0729-chat-role-l3-shimacat-hint1-diagram-1300x600.png)

## 状態（Redux）

`packages/scratch-gui/src/reducers/lesson-mode.js`（`state.scratchGui.lessonMode`）。

| 項目 | 説明 |
|------|------|
| `courseId` / `lessonId` / `challengeId` | いま開いているチャレンジ。`challengeId` が null ならレッスンモードではない |
| `pendingChallengeId` | 開こうとしているチャレンジ（新しい作品ができるまでの間だけ入る。下の「レッスンモード」） |
| `hintVisible` / `hintIndex` | ヒントの吹き出しを出しているか・何番めのヒントか（チャレンジを開く・閉じるたびに最初にもどる。開いたときは、ヒントがあれば出す） |
| `hintMinimized` | ヒントを小さくして札だけを残しているか（`hideHint` で true、`showHint`・`finishHint`・できた・チャレンジを開く・閉じるで false） |
| `hintSession` | チャレンジを開いた回数（`openChallenge` のたびに増える。同じチャレンジを開き直しても増える）。吹き出しの `key` にして、開き直したらドラッグした位置・確認・入れられなかったわけを持ち越さない（吹き出しは開いたまま次のチャレンジに移ることがあり、そのときは作り直されないため） |
| `hintSpotlight` | はじめて開いたチャレンジか（`spotlight` のヒントで周りを暗くする）。`openChallenge` で `smalruby:lessonSpotlightSeen` を見て決め、同時に「見た」と記録する。レッスン 0（`warmup`）は画面を知らない子のためのもので、やり直す子ほど迷っているので、開くたびに true |
| `progress` | 記録の写し（起動時に localStorage から読む） |
| `justCompletedId` | 「できた！」を出しているチャレンジ id（null なら出していない） |
| `libraryFocusChallengeId` | レッスン表を開いたときに見せるチャレンジ（「次のチャレンジ」で開いたとき）。レッスン表はこれから見せるレッスンと次のチャレンジを決める（`lessonsLibraryFocus`）。レッスンを閉じても消さず、レッスン表が閉じるときに消す |
| `role` / `roleSource` / `rolePair` | いまのチャレンジの役（`shimaraby` / `shimacat`。役のあるチャレンジだけ）・どう決めたか（`default` / `remembered` / `seat` / `chosen`）・出席番号のペアの印（`'3-7'`）。上の「ペアの役」 |
| `pendingRole` / `pendingRoleSource` | 役を選びなおして始めなおすときの役（開くまでの間だけ入る） |
| `readiness` | じゅんびチェックの記録の写し（起動時に localStorage から読む。下の「じゅんびチェック」） |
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
| `getCurrentHint(state)` | `{visible, index, count, step, spotlight, lastResort, debug, code, session}`（レッスンモードでなければ null）。`count` は最後の手段のページを含む。`step` はいまのヒント（最後の手段のページでは null）、`spotlight` はこのページで周りを暗くするか、`lastResort` は最後の手段のページか。吹き出しのコンテナ（`containers/lesson-hint.jsx`）はこれを読む |

## レッスン表

メニューバーの「レッスン」ボタン（upstream の「チュートリアル」ボタンがあった場所）を押すと開くモーダル
（`components/lessons-library/`。フルスクリーン）。SP / iPad の `MobileGui` ではドロワーの「レッスン」から開く。

見た目はスモウルビーの「スプライトを選ぶ」画面（`components/library/`）や Scratch の「チュートリアルを選ぶ」
画面に近い形にそろえる（児童・生徒が見慣れているため）。部品も同じもの（`Filter` / `Divider` / `TagButton`）を使う。

![レッスン表（1300×600）](screenshots/0302-lessons-library-1300x600.png)

- **上の帯**: 紫のヘッダー（← 戻る ／ 「レッスンを選ぶ」）、その下の薄い紫の帯に**検索ボックス** ＋ 区切り ＋
  **言語のボタン**（選んでいるものはオレンジ・`aria-pressed`）。言語のボタンは**コースがある言語だけ**出す
  （いまは「ブロック」「Ruby」「日本語」。`libraryLanguages`）。
  帯は 1 行に収め、はみ出すボタンは横にスクロールする（SP）。
- **ジャンルへのリンク（2 段目）**: 1 ページに縦に並べ、帯の 2 段目に**ジャンル（カテゴリ）へのリンク**を出す
  （色の点＋名前。押すとそのジャンルの見出しまでスクロール）。コースごとのボタンは出さない（コースが増えると 1 行に
  収まらないため）。点線の枠は付けない（進み具合は各コースにあるので、リンクには要らない）。リンクは表に出ている
  ジャンルだけで（検索で隠れたジャンルは出さない・`categoryNavItems`）、2 つ以上のときだけ出す（`showCategoryNav`）。
  クラスの課題のチャレンジだけのレッスン表では出さない。**いま見ているジャンル**（見出しが表の枠の上から 40px 以内まで
  来た最後のジャンル。いちばん下までスクロールしたら最後のジャンル。ただし、リンクで選んだジャンルの見出しが見えて
  いれば、いちばん下でもそのジャンル・`currentCategory`）は、白い地＋ジャンルの色の輪
  （`aria-current="true"`）。リンクは折り返すので、1300×600 で全部見える。

  ![ジャンルのリンクで「ハードウェア」まで移ったところ（1300×600）](screenshots/0310-lessons-library-genre-nav-1300x600.png)
- **カテゴリの見出し**: 言語のボタンで選んだコースを、カテゴリ（きほん／音と図形／アプリ・ゲーム／ハードウェア）の
  小さな見出しで区切って並べる（チップで絞らない。スクロールで全部を見わたせるように）。見出しの順は `COURSE_CATEGORY_ORDER`（ジャンルのリンクとはじめに開くコースも同じ順・`sortCoursesByCategory`）、
  見出しの中は**対象の学年の低い順**（`audience.grades` のはじめ。同じ学年は `COURSES` の並び。対象の無いコースはそのジャンルの最後）。
  例: ハードウェアは「マイクロビットで万歩計をつくろう」（小 6）→「自動でセンサーとモーターでうごかそう」（中 3）。
  コースの無いカテゴリの見出しは出さない（検索で隠れたときも）。
  **ジャンルの色**: ジャンルのまとまり全体に、ブロックのなかまの色を 12% 混ぜた薄い地を敷き、見出しの文字と下の線、
  見出しの左の小さな丸（上のジャンルの帯の丸と同じ形）もその色に寄せる（きほん＝動き・音と図形＝音・アプリ・ゲーム＝イベント・ハードウェア＝拡張。
  色はいまの色のモードのブロックの色で、ダークは縁の色。値と理由は `design.md` の「レッスン表」）。
  カテゴリの無いコースは、最後に見出し無しで並べる（`groupStatusesByCategory`）。クラスの課題のチャレンジだけのレッスン表は
  課題のコースだけなので、見出しで区切らない。見出しの文言は `gui.lessons.courseCategory.<category>`。
- **コース** = 大きい見出し。名前の右に**教科・学年の小さな印**（「算数・小学 5 年生」。学年に幅があれば
  「各教科・小学 3 年生〜」。`courseAudienceLabel`）、その右に**プログレスバー**と「**5 / 13**」（コース全体のできた数 / 全部の数。
  `courseProgress`）。コースのチャレンジが**全部できたら名前の前に ✓**。印に「小学生」「小学生向け」とは書かない。
  文言は `gui.lessons.subject.<subject>` と `gui.lessons.audience.*`（ja「小学 {grade} 年生」・ja-Hira「しょうがく {grade} ねんせい」・
  en「Grade {number}」（通しの数））。

  ![カテゴリの見出しと教科・学年の印（1300×600。コースをたたんだところ）](screenshots/0308-lessons-library-categories-1300x600.png)
- **レッスン** = コースの中の小さい見出し（「レッスン 1」＋ 名前）。
- **チャレンジ** = カード（左にブロックの色の帯 ＋ 右に名前。白地で横長・背が低い）。できたら右上に ✓。
  **画面の幅に合わせて折り返す**（`repeat(auto-fill, minmax(240px, 1fr))`。SP 縦は 150px を目安に 2 列）ので、
  800px などの狭い窓でもはみ出さない。表の本文・上の帯は、中の幅でレッスン表を広げない（1 行の「関連する教材」などの
  最小の幅でモーダルが広がらないように。CSS の `contain: inline-size`）。カードを押すと `startChallenge(id)` を呼んで
  レッスン表を閉じ、レッスンモードに入る（作品を置きかえる確認を含む）。カードの絵（イラスト・絵文字）は使わない
  （描き続けるのが難しいため。`design.md` の「カード」）。

  ![800×600 の狭い窓でもカードが折り返す](screenshots/0311-lessons-library-800x600.png)
- **カードの色**: そのチャレンジで多く使うブロックのなかまの色（`card.category`。なかまの名前は帯の `aria-label`）。
  決め方（`design.md` の「カード」）:
  - 「プログラムを入れる」で入るできあがりのプログラム（`code` と `spriteCodes`、ja）をブロックにして、
    形のあるブロック（帽子・値のブロックを含む。shadow は数えない）をなかまごとに数える。なかまは opcode の
    接頭辞（`data_` は名前に `list` があればリスト、無ければ変数。分からない接頭辞は拡張機能）。
  - いちばん多いなかま。同じ数で並んだら `card.main`。
  - 色はいまの色のモード（`lib/settings/color-mode`）のブロックの色（`colourPrimary`。ダークはブロックの地がほぼ黒でなかまの色が縁に出るので、縁の `colourTertiary`）。拡張機能は拡張の緑（`pen`）。

  数えるのは重い（Ruby → ブロックの変換）ので実行時にはせず、結果を `card.category` に書いておく。
  決め方どおりかは `test/unit/lib/lessons/card-color.test.js` が本物の `RubyToBlocksConverter` で数えて確かめる
  （チャレンジを足したり中身を変えたりして外れたら落ちる）。判定は `lib/lessons/card-color.js`（純粋関数）。
  いまの 11 枚:

  | チャレンジ | 数 | 色 |
  |---|---|---|
  | key-sound | サウンド 1・イベント 1（同数） | サウンド（メイン） |
  | arrow-move | 動き 2・イベント 2（同数） | 動き（メイン） |
  | click-say | 見た目 2・イベント 1 | 見た目 |
  | repeat | 制御 3・見た目 2・イベント 1 | 制御 |
  | if | 制御 2・見た目 2（同数）・調べる 1・イベント 1 | 制御（メイン） |
  | ask-answer | 調べる 4・見た目 2・演算 1・イベント 1 | 調べる |
  | quiz | 調べる 2・見た目 2（同数）・演算 1・制御 1・イベント 1 | 調べる（メイン） |
  | count | 変数 3・イベント 2・見た目 1 | 変数 |
  | broadcast | イベント 3・見た目 1 | イベント |
  | speak | 音声合成 1・イベント 1（同数） | 拡張機能（メイン） |
  | message-list | リスト 2・イベント 2・調べる 2（同数） | リスト（メイン） |
- **発展のカード**: 発展のチャレンジ（`advanced: true`）は、右上に **☆**（色は `$text-primary-transparent`）と**点線の枠**
  （`border-style: dashed`）。できたら ☆ は ✓ の左。レッスンの「n / m」とコースのバーには数えない（上の「必須と発展」）。
- **出さないもの**: 「クリア！」「プログラマー デビュー！」、必須のマーク・必須のバー、「できること」の一覧。
  （段 2 で先生が必須にしたときだけ、バーを「必須」と「そのほか」の 2 本にする予定。今は作らない）
- **検索**: チャレンジの名前（いまの locale の文言）の部分一致。前後の空白は無視し、大文字・小文字、全角・半角、カタカナ・ひらがなは
  区別しない（`normalizeQuery`）。合うチャレンジだけ出し、合うものが無いレッスン・コースは隠す。コースの
  バーと「n / m」は絞り込みで変えない。1 つも無いときは「『○○』に合うチャレンジはありません」。
  判定は `lib/lessons/library-filter.js` の `filterCourseStatuses`（純粋関数）。
- **たたみ方**: コースとレッスンの見出しはボタン（`aria-expanded`・`aria-controls`・キーボードの Enter / Space でも開閉）。
  表を開いたときは**いま進めているところだけ開く**（決まりは `design.md` の「たたみ方」。判定は
  `lib/lessons/library-fold.js` の `initialFoldState`（純粋関数））:
  - いま進めているコース（いちばん最近チャレンジができた、まだ全部できていないコース。どれも始めていなければ最初のコース。
    「次のチャレンジ」から開いたときはそのレッスンのコース）だけ開く。たたんだコースは見出しと進み具合のバーだけ。
  - コースの中では、いまのレッスン（まだ全部できていない最初のレッスン。`focusLessonId` があればそれ）と、
    その後ろのまだ全部できていないレッスン 1 つを開く。全部できたレッスンとそれより後ろは閉じる。
  - 閉じたレッスンは 1 行（▶・✓・「レッスン 2」・名前・チャレンジの数だけの丸・「2 / 4」）。丸はできた＝緑の塗り、
    次（「次はこれ！」のチャレンジ）＝オレンジ、まだ＝白（`lessonDots`）。開いたレッスンの行には丸を出さない（カードで見える）。
  - 閉じてもカードは DOM に残して隠す（`hidden`）。
  - 開閉は覚えない（表を開くたびに決まりどおり）。検索中と、クラスの課題のチャレンジだけのレッスン表は全部開く。
    検索を始めた・やめたときは、見出しを押して変えた分を捨てる。ジャンルのリンクを押しても開閉は変えない（スクロールするだけ）。
- **記録の取り込み**: 開くたびに `reloadProgress()` を呼び、別のタブで書いた記録も反映する。
- **ほかのチャレンジへ → もどる**: レッスンモードの「ほかのチャレンジへ」は `closeLesson()` のあとレッスン表を開く（次のチャレンジを
  すぐ選べる）。
- **いまのレッスンを見せて開く**: 「できた！」の「次のチャレンジ」で開いたときは、いまのチャレンジから
  `lessonsLibraryFocus(challengeId, progress)`（`lesson-progress.js`）で見せるものを決める:
  - レッスンにまだできていないチャレンジがある: いまのレッスン。次は、いまの次から並び順にさがした
    まだできていないチャレンジ（最後まで行ったら先頭にもどる。いまのチャレンジは選ばない）。
  - 全部できていて、コースに次のレッスンがある: 次のレッスンの、まだできていない最初のチャレンジ。
  - 全部できていて、次のレッスンが無い（レッスン 3）: いまのレッスンを見せ、「次はこれ！」は付けない。

  そのレッスンの言語を選び、レッスンへスクロールして薄い紫で囲み
  （どのコースか分かるよう、コースの見出しが上の端に見える位置。見出しからレッスンの見出しまでが表の高さに収まらないときだけ
  レッスンを上の端に出す・`library-fold.js` の `focusedLessonScrollTop`）
  （`data-focused="true"`）、次のチャレンジのカードをオレンジの太い枠と右下の「次はこれ！」で目立たせる
  （`data-next="true"`・`lessons-library-challenge-next`）。メニューから開いたときは、どれも付けない。
- **ウェルカムの「レッスンを始める」で開く**: 同じ見せ方で、記録から次にやるチャレンジに「次はこれ！」を付ける
  （`startLessonsFocus(progress)`）。まだ何もしていなければレッスン 1 の最初のチャレンジ、途中ならいちばん最近できた
  チャレンジを「いまのチャレンジ」として `lessonsLibraryFocus` と同じ決め方、全部できていればメニューから開いたときと同じ
  （詳しくは [`docs/welcome/README.md`](../welcome/README.md)）。

  ![次のチャレンジで開いたレッスン表（1300×600）](screenshots/0305-lessons-library-next-1300x600.png)
- **チャレンジの途中で開き直す（いまやっている）**: レッスンモードでチャレンジを開いているあいだ
  （`lessonMode.challengeId`）にメニューの「レッスン」で開くと、`currentChallengeFocus(challengeId)`（`lesson-progress.js`）で
  そのチャレンジの言語・コース・レッスンを決め、**その言語で開き、そのコースとレッスンを開く**（`initialFoldState` の
  `focusLessonId` に、いまのレッスンを渡す）。カードは**紫の 3px の枠＋外側に紫の薄い 3px の輪＋右下の紫の札「いまやっている」**
  （`data-current="true"`・`lessons-library-challenge-current`。「次はこれ！」と同じ作りで色だけ紫）。開いたときは、カードを
  **表のスクロールする領域の上から 1/3** に合わせ（`library-fold.js` の `currentCardScrollTop`。いちばん上や下で届かないときは
  届くところまで）、紫の輪が 2 回広がる短い強調を付ける（`data-pulse`。`prefers-reduced-motion` のときは付けない）。
  - 「次のチャレンジ」・ウェルカム・課題の「はじめる」など、ほかの開き方があるときは、そちらの言語・レッスン・スクロールが先。
    印はいつも付ける（課題だけの表でも、いまのカードが出ていれば付く）。
  - 「次はこれ！」と「いまやっている」が同じカードになるときは、「いまやっている」だけを出す。
  - レッスンの外（チャレンジを開いていない）は、これまでどおりの開き方・スクロール。
  - 値と理由は `design.md` の「いまやっているチャレンジ」。
- **いちばん下の余白**: 表のいちばん下に、表（スクロールする領域）の高さの半分の余白を置く
  （`lessons-library-bottom-space`。CSS の `height: 50%`）。いちばん下のチャレンジも、上から 1/3 あたりまで上げられる。
- **お知らせ（いちばん下のカード）**: 余白の上に「お知らせ」の領域を置き、教材の紹介や作者などからのメッセージを小さなカードで
  並べる（`components/lessons-library/lessons-library-announcements.jsx`。幅 210px を目安に折り返す）。カードは、左に画像
  （書影・写真・イラスト・サイトの画面の一部。無ければ種類のアイコン）、右に札・「新しい」の印・題・一言・だれのものか（ほかの会社のものだけ）・押すと何が開くか。
  カードのどこを押しても開く。
  - **中身**: `lib/lessons/announcements.js` の `ANNOUNCEMENTS`（`defineAnnouncement({...})`）。文言は `lessons.locale.js` の
    `gui.lessons.announcement.<id>.title` / `.note`（メッセージは `.body`（本文）と `.from`（名前）も、ほかの会社のものは `.from`（会社の名前）も）を ja / jaHira / en に入れる。
    **消すときは `ANNOUNCEMENTS` から 1 つ外すだけ**でよい。いまは書籍『小学生から楽しむ きらきら Ruby プログラミング』・
    標準課題（ワークシート）・開隆堂出版の「やってみよう！プログラミング」・スモウルビーの作者からのメッセージの 4 つで、
    上限の 4 枚（`MAX_ANNOUNCEMENTS`）。超えるとテストが落ちるので、次に足すときは 1 つ外す。
  - **札**（`label`・`ANNOUNCEMENT_LABELS`）: 作者の本・教材・紹介・メッセージ・広告。
  - **押すと開くもの**（`opens`・`ANNOUNCEMENT_OPENS`）: `site` = 外のサイト（「ほかのサイトが開くよ」）、`worksheet` = 標準課題の
    ワークシートのページ（「ワークシートが開くよ」）、`page` = スモウルビーの本の紹介ページ（「本の紹介ページが開くよ」）、
    `window` = 中の窓（「この画面で読めるよ」）。`window` のほかは新しいタブで開く。
  - **絵の出し方**（`imageFocus`）: ふつうは絵の全体を枠（52×66px）に収める。`'38% 50%'` のように書くと、枠いっぱいに出し、
    はみ出す分のどこを見せるかをこの値で決める（`object-fit: cover` と `object-position`。`0%` が左・上の端、`100%` が右・下の端）。横長で、縮めると何か分からない「やってみよう！プログラミング」の絵だけに付けている。
  - **メッセージの窓**: `components/lessons-library/lessons-library-message.jsx`（共有のモーダル）。本文は 200 字まで
    （`MAX_BODY_LENGTH`）、写真かイラスト 1 枚（無くてもよい）・名前・日付（`date`）。閉じるとレッスン表に戻る。
    ブラウザ（スマホ・タブレット）の「戻る」でも、窓だけを閉じてレッスン表を残す。もう一度「戻る」を押すとレッスン表が閉じる。
    共有のモーダル（`containers/modal.jsx`・upstream）は、重ねて開いたものがどれも「戻る」で閉じようとするので、窓を開いている
    あいだはレッスン表の側（`lessons-library.jsx` の `closeMessageRef`）が受けて、窓だけを閉じる。
    キーボードだけでも使える。✕ は `Enter` と `Space` で押せ、閉じると押したカードにフォーカスが戻る。`Tab` は窓の中だけを回る
    （窓は React の木ではレッスン表の中にあるので、`Tab` を後ろのレッスン表のモーダルへ伝えない。伝えると、Safari では
    `react-modal` がフォーカスをレッスン表へ動かす）。
    日付は `YYYY-MM-DD` か、年だけの `YYYY`（「2026年」のように出す。文言は `gui.lessonsLibrary.announcements.year`）。
  - **「新しい」の印**: 一度も押していないカードに付け、押すと消す。端末に覚える（`lib/lessons/announcements-seen.js`）。
    覚えられない端末では、レッスン表を開いているあいだだけ消える。
  - **期間**（`period: {start, end}`）: 日本時間の日付で、どちらの日も含む。片方だけでもよい。外れたら出さない。
  - **相手**（`audience: {locales, inClass}`）: 画面の言語と、生徒としてクラスに参加中か（`selectIsStudentInClass`）で絞る。
  - 出すものが無ければ、領域ごと出さない。クラスの課題のチャレンジだけのレッスン表でも出さない（課題に集中できるように）。
  - **方針**: 何を・どう載せるかは [`announcements.md`](announcements.md)。企業などからのメッセージも、しくみの上ではデータに 1 つ足して
    文言を入れるだけで出るが、載せてよいかはこの方針に従う。

  - **きらきら Ruby 本の紹介ページ**: 本のカードは `https://smalruby.app/guide/kirakira-ruby/`（`KIRAKIRA_RUBY_PAGE_URL`）を開く。
    書影・解説・著者・出版社のページへのボタン・いまの画面とちがうところ・レッスンのつづきを学べる本の章（表は「レッスン → 本」の順）を載せる。文の原本は
    [`kirakira-ruby.ja.md`](kirakira-ruby.ja.md)、書誌と章の対応は `guide/src/kirakira-ruby.json`、作り方は
    [`../docs-site/README.md`](../docs-site/README.md) の「本の紹介ページ」。コースの「関連する教材」の章のリンクは、出版社のページのまま。

  ![レッスン表のいちばん下のお知らせ（1300×600）](screenshots/0312-lessons-library-announcements-1300x600.png)

  ![メッセージの窓（1300×600）](screenshots/0313-lessons-library-message-1300x600.png)

  ![きらきら Ruby 本の紹介ページ（1280×800）](screenshots/0320-kirakira-ruby-page-1280x800.png)
- **はじめての人向けの吹き出しは出さない**: 「レッスン」ボタンの下に吹き出しで誘うことはしない（どの端末でも）。
  レッスンに入る道は、メニューの「レッスン」（SP はドロワーの「レッスン」）と、段 2 のクラス管理との統合
  （課題にレッスンを紐付けたときだけ、クラスに参加して「はじめる」を選ぶとそのコースを開く）にする。
- **課題に参加中のメニューの「レッスン」**: 生徒がクラスに参加していて、課題にレッスンが付いている
  （`selectStudentLesson(state)` がある）あいだは、メニューの「レッスン」（SP はドロワーの「レッスン」）も、「はじめる」と同じ
  課題だけのレッスン表で開く（`openMenuLessonsLibrary`。チャレンジを開いていれば、その次の課題のチャレンジに「次はこれ！」）。
  リロードでレッスンモードが終わっても、メニューの「レッスン」で課題へ戻れる。課題に参加していない・課題にレッスンが無いときは、
  いままでどおりコース全体の表で開く。開き方の値は `menuLessonsProps`、つなぎは `mergeMenuLessonsProps`
  （`menu-bar-hoc.jsx` と `mobile-drawer.jsx` の connect）。
- **レッスンモードのあいだはウェルカムバルーンを出さない**（課題バーに重なるため）。ウェルカムバルーンの記録は
  変えないので、レッスンモードを抜ければ元どおり出る。判定は `menu-bar-hoc.jsx` の `isLessonMode(state)`
  （`lessonModeActive`）。

状態は `modals.lessonsLibrary`（`openLessonsLibrary` / `closeLessonsLibrary`）。コンテナは
`containers/lessons-library.jsx`（`gui.jsx` に常時マウントし、`modals.lessonsLibrary` が true の間だけ描く）。

| SP 横（667×375） | SP 縦（375×667） |
|---|---|
| ![レッスン表（SP 横）](screenshots/0306-lessons-library-667x375.png) | ![レッスン表（SP 縦）](screenshots/0303-lessons-library-375x667.png) |

![検索したとき（1300×600）](screenshots/0307-lessons-library-search-1300x600.png)

ひらがな表示で確かめるときは URL に `?locale=ja-Hira` を付ける（大文字・小文字は区別しない。`ja-hira` でもよい）。

### 関連する教材（1 行のカルーセル）

コースの `materials` を、**1 行の小さなカルーセル**（1 度に 1 つ・◀ ▶ で送る・**自動では送らない**）で紹介する。
授業中に目が動かないように、チャレンジ中の画面（課題バー）には出さず、選ぶときと終わったときだけに出す。

| 出す場所 | いつ |
|---|---|
| レッスン表 | コースを**開いている**とき、コース名の下（レッスンの上）。たたんだコースには出さない。課題のチャレンジだけのレッスン表（クラスの課題の「はじめる」）でも出す |
| 「できた！」の画面 | レッスンの**必須が全部できた**とき（「レッスン n ぜんぶできた！」「レッスン n クリア！」）と「課題クリア！」。ボタンの上に出す。チャレンジの途中の「できた！」には出さない |

- 1 つの教材は、アイコン（📖 書籍・🌐 教科書会社のページ・📄 スモウルビーのワークシート）・題名・一言。左に「関連する教材」の札、
  右に ◀ 点 ▶（教材が 1 つなら出さない。最後の次は最初に戻る）。レッスン表では長い題名と一言を 1 行で出し、長いときは省く（…）。
- **「できた！」の画面では「…」で切らない**。幅が狭い（1300×780 で約 460px）ので、`LessonMaterials` の `compact` の形で
  **短い題名**（`gui.lessons.material.<id>.shortTitle`。例「『きらきらRuby』第2章」）と**短い一言**（`.shortNote`。例
  「電子オルガンを作れるよ」）を出し、収まらなければ 2 行に折り返す。折り返すときは、題名と一言（「・」から後ろ）を
  それぞれ 1 つのまとまりにして、一言をまとまりごと次の行へ送る（一言の最後の 1 文字だけが次の行に落ちないように）。
  間の空白はまとまりの外に置く（まとまりの頭の空白は行頭として消え、題名と「・」の間が詰まるため）。
  元の長い題名と一言は、マウスを乗せると出る（`title`）。
  ただし `url` のある教材の題名（リンク）の上では、リンクの「新しいタブで開く」が出る（書籍の章も `url` を持つので、題名の上では「新しいタブで開く」、一言の上では元の長い題名と一言が出る）。
  短い文言は任意で、無い教材（いまはワークシートと教科書会社のページ）は長い文言のまま折り返す。`defineCourse` は ja にキーが
  あるときだけ `shortTitle` / `shortNote` を作る（無ければ `null`）。書籍の章（`kirakira-ruby-ch1`〜`ch6`）は短い文言を持つ。
- `url` のある教材は題名がリンク（外部リンクのアイコン `ExternalLinkIcon`）で、**新しいタブ**で開く（`rel="noopener noreferrer"`）。押すと GA に `material_open` を送る
  （下の「GA の計測」）。`url` が `null` の教材はリンクなしで題名だけ。書籍の章（`kirakira-ruby-ch1`〜`ch6`）は、出版社（日経 BP）が書籍を公式に紹介しているページ（`KIRAKIRA_RUBY_URL`）へ飛ぶ。
- 標準課題のワークシートは、開いた日（日本時間）に前に出ている年度版を開く（「チャットをつくろう」は 2027-04-01 から `/assignments/chat-2027/`）。
  決まりと、日付を進めて見る `?assignments_date=` は [`docs/standard-assignments/README.md`](../standard-assignments/README.md) の「年度版」。
- 見た目は同意したモックアップ（EPIC #2773 の相談のページの「関連する教材」）の値（見せていない点の色だけは、地と見分けられるように濃くした）。トークンは
  [`docs/design-system/components/carousel.md`](../design-system/components/carousel.md) の「1 行の小さなカルーセル」。
- 部品は `components/lesson-materials/`（`LessonMaterials`）。レッスン表は `components/lessons-library/` の `CourseSection`、
  「できた！」は `components/lesson-completed-toast/` が置く。GA に送るのはコンテナ（`containers/lessons-library.jsx`・
  `containers/lesson-goal-watcher.jsx`）。

教科書会社のページ（`MATERIAL_KINDS.TEXTBOOK`・🌐）は、スモウルビーに特化したコンテンツの、開隆堂「やってみよう！プログラミング」だけを載せている
（レッスン表の「お知らせ」のカードにも載せている）。
教科書の該当箇所の教材（QR コードの先・教科書のリンクページ）は、その教科書を使う生徒だけのものなので、リンクしない
（リンク先ごとの決まりは `.claude/rules/education-content.md`）。

いまのコースの教材:

| コース | 教材 | リンク |
|---|---|---|
| きょうからプログラマー | 📖 『小学生から楽しむ きらきら Ruby プログラミング』第 1 章（第 1 章の内容は、このコースで網羅している） | https://bookplus.nikkei.com/atcl/catalog/20/P60510/（出版社の紹介ページ。どの章も同じ） |
| きょうからプログラマー（Ruby） | 📖 同じ第 1 章（ブロックのコースと同じ教材） | 同上 |
| チャットをつくろう | 🌐 開隆堂「やってみよう！プログラミング」 | https://www.kairyudo.co.jp/contents/02_chu/gijutsu/r7/twowayweb/ |
| チャットをつくろう | 📄 ワークシート「双方向性のあるコンテンツ」 | https://smalruby.app/assignments/chat/（標準課題の単元の URL） |
| 自動でセンサーとモーターでうごかそう | 📄 ワークシート「計測・制御」 | https://smalruby.app/assignments/sensor-control/ |
| スモウルビー甲子園にちょうせん | 📄 ワークシート「スモウルビー甲子園にちょうせん」（高校 2 時間の特別授業。命令の一覧・座標の方眼・作戦シート・練習マップ集） | https://smalruby.app/assignments/koshien/ |
| スモウルビー甲子園にちょうせん（Ruby） | 📄 同じワークシート（ブロックのコースと同じ教材） | 同上 |
| リズムをつくろう | 📖 『小学生から楽しむ きらきら Ruby プログラミング』第 2 章（このあと、けんばんの絵のスプライトで電子オルガンを作れる） | https://bookplus.nikkei.com/atcl/catalog/20/P60510/（出版社の紹介ページ。どの章も同じ） |
| リズムをつくろう（Ruby） | 📖 同じ第 2 章（ブロックのコースと同じ教材） | 同上 |
| 正多角形をかこう | 📖 『小学生から楽しむ きらきら Ruby プログラミング』第 5 章（このあと、辺の数を変数にしていろいろな正多角形をかき分け、幾何学模様をかける） | https://bookplus.nikkei.com/atcl/catalog/20/P60510/（出版社の紹介ページ。どの章も同じ） |
| 正多角形をかこう（Ruby） | 📖 同じ第 5 章（ブロックのコースと同じ教材） | 同上 |
| マイクロビットで万歩計をつくろう | 📖 『小学生から楽しむ きらきら Ruby プログラミング』第 6 章（このあと、micro:bit をふるとネコが進む「だるまさんが転んだ」を作れる） | https://bookplus.nikkei.com/atcl/catalog/20/P60510/（出版社の紹介ページ。どの章も同じ） |
| ちほうクイズをつくろう | 📖 『小学生から楽しむ きらきら Ruby プログラミング』第 3 章（このあと、なぞなぞゲームと町の紹介マップを作れる） | https://bookplus.nikkei.com/atcl/catalog/20/P60510/（出版社の紹介ページ。どの章も同じ） |
| ちほうクイズをつくろう（Ruby） | 📖 同じ第 3 章（ブロックのコースと同じ教材） | 同上 |
| キャッチゲームをつくろう | 📖 『小学生から楽しむ きらきら Ruby プログラミング』第 4 章（このあとシューティングゲームを作れる） | https://bookplus.nikkei.com/atcl/catalog/20/P60510/（出版社の紹介ページ。どの章も同じ） |
| キャッチゲームをつくろう（Ruby） | 📖 同じ第 4 章（ブロックのコースと同じ教材） | 同上 |

書籍の各章の入口のコース（第 1〜6 章）は、それぞれその章を教材に持つ。新しいコースの教材は、そのコースの sub-issue で足す。

| data-testid | 要素 | 説明 |
|------------|------|------|
| `lesson-materials` | section | カルーセル全体（教材が無いコースでは無い）。`aria-roledescription="carousel"`・`aria-label`「関連する教材」。`data-compact`（「できた！」の短い文言の形なら `true`） |
| `lesson-materials-item` | div | いま見せている教材。`data-material-id`・`data-kind` |
| `lesson-materials-icon` | span | 種類のアイコン |
| `lesson-materials-text` | span | 題名と一言。`compact` のとき `title` に元の長い題名と一言 |
| `lesson-materials-title` | span | 題名 |
| `lesson-materials-note` | span | 一言 |
| `lesson-materials-link` | a | 題名のリンク（`url` のある教材だけ。新しいタブ） |
| `lesson-materials-prev` / `lesson-materials-next` | button | 前の教材・次の教材（教材が 2 つ以上のときだけ） |
| `lesson-materials-dot` | span | いまどこかの点。`data-current` |

![レッスン表で開いたコースの関連する教材（1300×600）](screenshots/1001-lessons-library-related-materials-1300x600.png)

![「レッスン 1 ぜんぶできた！」の関連する教材（1300×600）](screenshots/1002-completed-toast-related-materials-1300x600.png)

### data-testid（レッスン表）

| data-testid | 要素 | 説明 |
|------------|------|------|
| `menu-bar-lessons` | div | メニューバーの「レッスン」ボタン |
| `mobile-drawer-lessons` | button | SP のドロワーの「レッスン」 |
| `lessons-library` | div | レッスン表の本文（開いているときだけある） |
| `lessons-library-search` | div | 検索ボックス（中の `input` に入力する。`button` は消すボタン） |
| `lessons-library-no-match` | p | 検索に合うチャレンジが無いときの文 |
| `lessons-library-tab-<blocks\|ruby\|dncl>` | button | 言語のボタン（コースがある言語だけ。`aria-pressed`） |
| `lessons-library-category-nav` | nav | ジャンルへのリンクの段（ジャンルが 2 つ以上のときだけ。課題だけの表では出さない） |
| `lessons-library-category-nav-<category>` | button | ジャンルへのリンク（押すとそのジャンルまでスクロール。いま見ているものは `aria-current="true"`。`data-genre-color` = 色） |
| `lessons-library-category-<category>` | section | カテゴリのまとまり（見出しとコース。`aria-labelledby` = 見出し。`data-genre-color` = ジャンルの色） |
| `lessons-library-category-heading-<category>` | div | カテゴリの見出し（「きほん」など） |
| `lessons-library-course-<courseId>` | section | コース（`data-expanded="true\|false"`） |
| `lessons-library-course-audience` | span | コース名の横の「教科・学年」の印（`audience` のあるコースだけ） |
| `lessons-library-course-toggle-<courseId>` | button | コースの見出し（押すと開閉。`aria-expanded`・`aria-controls`） |
| `lessons-library-course-lessons-<courseId>` | div | コースのレッスンの入れ物（たたむと `hidden`） |
| `lessons-library-course-done` | span | コース名の前の ✓（コースのチャレンジが全部できたときだけ） |
| `lessons-library-course-progress` | div | コースのプログレスバー（`role="progressbar"`）と数（課題のチャレンジだけのレッスン表では出さない） |
| `lessons-library-course-progress-text` | span | 「m / n」（コース全体） |
| `lessons-library-lesson-<lessonId>` | section | レッスン（`data-focused`・`data-expanded="true\|false"`） |
| `lessons-library-lesson-toggle-<lessonId>` | button | レッスンの見出し（押すと開閉。`aria-expanded`・`aria-controls` = カードの並び `lessons-library-lesson-cards-<lessonId>`） |
| `lessons-library-lesson-done` | span | レッスン名の前の ✓（レッスンが全部できたときだけ） |
| `lessons-library-lesson-progress-text` | span | 見出しの右の「m / n」（レッスン） |
| `lessons-library-lesson-dots` | span | 閉じたレッスンの丸の並び（閉じているときだけ） |
| `lessons-library-lesson-dot` | span | 丸 1 つ（`data-state="done\|next\|todo"`、`data-advanced` = 発展か（点線の丸）） |
| `lessons-library-challenge-<challengeId>` | button | チャレンジのカード（`data-completed="true\|false"`・`data-next`） |
| `lessons-library-card-band` | span | カードの左の色の帯（`data-category` = なかま） |
| `lessons-library-challenge-done` | span | カードの右上の ✓ |
| `lessons-library-challenge-next` | span | 「次はこれ！」 |
| `lessons-library-challenge-current` | span | 「いまやっている」（カードにも `data-current`。開いたときの強調は `data-pulse`） |
| `lessons-library-content` | div | 表のスクロールする領域 |
| `lessons-library-bottom-space` | div | いちばん下の余白（表の高さの半分） |
| `lessons-library-announcements` | section | いちばん下の「お知らせ」（課題だけの表では出さない） |
| `lessons-library-announcement` | li | お知らせのカード 1 つ（`data-announcement-id`・`data-kind`）。中に `-label`（札）・`-new`（「新しい」の印）・`-from`（だれのものか。あるときだけ）・`-opens`（押すと何が開くか）。画像が無いときは `lessons-library-announcement-icon` |
| `lessons-library-message` | div | お知らせのメッセージを読む窓の本文 |
| `lessons-library-message-title` | span | 同じ窓の見出しの題 |
| `lessons-library-challenge-required` | span | カードの右の ★（クラスの課題で先生が必須にしたチャレンジ・課題に参加しているときだけ）。カードにも `data-required` |
| `lessons-library-challenge-advanced` | span | カードの右上の ☆（発展のチャレンジ・`aria-label`「発展」）。カードにも `data-advanced`（点線の枠）。先生が ★ にしたときは出さない |
| `lesson-assignment-band` | div | クラスの課題の帯（課題に参加しているときだけ。`data-cleared`） |
| `lesson-assignment-band-name` / `lesson-assignment-band-condition` | span | 帯の課題名・条件（「条件: 全部（6 こ）」） |
| `lesson-assignment-dot` | span | クラスの画面の進み具合の丸 1 つ（`data-challenge-id` / `data-completed` / `data-required`）。課題の帯には出さない |
| `lesson-assignment-remaining` | span | 帯の文「あと N こ（★ R こ）で課題クリア」（小さな帯は「あと N こ（★ R こ）」。`data-count` = N・`data-required` = R）。クラスの画面では「あと n こで課題クリア」 |
| `lesson-assignment-required-remaining` | span | クラスの画面の進み具合の「★ あと n」 |
| `lesson-assignment-cleared` | span | 「✓ 課題クリア」 |
| `lesson-assignment-band-submit-guide` / `lesson-assignment-band-submit` | span / button | 作品も提出する課題で課題クリアのあと（または、この版に無いチャレンジがあるとき）の案内と「課題を提出する」。はじめて提出するまで |
| `lesson-assignment-band-unknown` | span | 「新しいレッスンがあります。ページを読み込み直してね」（この版のコースに無いチャレンジがあるとき） |
| `lesson-task-bar-assignment` | span | 課題バーの同じ行の小さな帯（課題のチャレンジのときだけ） |
| `lessons-library-review` | section | 課題だけのレッスン表の「おさらい（課題の外）」（課題のコースにじゅんびチェックがあるときだけ。中のカードは `lessons-library-challenge-<challengeId>`） |
| `lesson-task-bar-review` / `lesson-task-bar-review-back` | span / button | 「おさらい」のチャレンジの課題バーの「おさらい中 — 課題の数には入らない」と［課題にもどる］ |

## レッスンモード

チャレンジを開いたときの画面。ふだんのエディタはそのまま使い、次を足す。

- **新しい作品から始める**: `startChallenge(id)` → いまの作品に変更があればメニューの「新規」と同じ
  「保存しますか」の確認（取りやめると `cancelStartChallenge`）→ 新しい作品（Google Drive のファイルとの
  結び付きも切る）→ 作品ができたらチャレンジの setup を適用 → `openChallenge(id)`。
  この流れは `containers/lesson-mode.jsx` が進める（作成中 → 表示中の遷移で「できた」を検出する）。
  - **setup は頼んだ作品にだけ当てる**: `?lesson=` で起動すると、起動時の作品を読みこんでいるうちにチャレンジが
    頼まれ、起動時の作品ができたところで新しい作品を頼む。起動時の作品にも setup を当てると、頼んだ作品ができたときに
    `project-fetcher-hoc` がタブをコードタブへ戻し、setup のタブ（Ruby のコースのルビータブ）が消える。そこで、
    新しい作品を頼んだ回数を覚え、頼むより前に作り始めていた作品の完了では setup を当てない。
  - **レッスンの作品からは確認しない**: ▶ や旗で動かしただけでも作品は「変更あり」になるので、レッスンの中で
    次のチャレンジへ移るたびに確認が出ていた。いまの作品が、最後に開いたチャレンジのために作った作品なら、
    確認を出さない（「次のチャレンジ」「ほかのチャレンジへ」のあとにレッスン表から選ぶとき）。判定は
    `lib/lessons/replace-confirm.js` の `startNeedsReplaceConfirm`。「レッスンの作品か」は、チャレンジを開いたときの
    ステージの target がいまもそのままかで決める（作品を読みこむ・新しくすると target が作り直される）。
  - 次のときは、これまでどおり確認する: レッスンの外で作っていた作品・あとから読みこんだ作品、「レッスンをおえる」の
    あとの作品（レッスンの外の作品として扱う）、いま開いているチャレンジの始めなおし（役を変えた・同じチャレンジを
    選んだ。「ほかのチャレンジへ」などでレッスンを閉じたあとに、最後に開いたチャレンジを選びなおしたときも含む。
    取り組み中のプログラムが消えるため）。
- **setup**: `lib/lessons/challenge-setup.js` の `setupForChallenge(course, challenge)` が
  `lib/lessons/apply-setup.js` の `applySetup` に渡す形を作る（レッスンだけが使う）。コースの言語から既定（ブロック = コードタブ、Ruby = Ruby タブ・Ruby
  モード、DNCL = Ruby タブ・DNCL モード）を決め、チャレンジの `setup` で上書きする。
  `tab` を書かずに `rubyMode: 'furigana'` だけを書くと、タブはコースの既定のまま、ルビータブを開いたときのモードだけを決められる
  （0-7「タブをめぐろう」。出ているルビータブにはイベントで知らせる・`docs/furigana/README.md`）。
  deck と同じ項目を適用したあと（拡張機能を読み込んでから）、作品の準備をする（`lib/lessons/challenge-start.js`）:

  | 項目 | 形 | 何をするか |
  |---|---|---|
  | `sprites` | string[] | 新しい作品のネコを、ライブラリのスプライトに置きかえる（例 `['Shimaraby']`・`['Shimaraby', 'Shimacat']`）。1 つめはネコのいた場所、2 つめは「プログラムを入れる」で足すときと同じネコと重ならない右（x=150, y=0）、3 つめからはその下へ 100 ずつずらす。1 つめを編集中にする。ライブラリに 1 つも無いときはネコを残す |
  | `code` | Ruby（locale ごとにも書ける） | 前の段の**答え**を、`sprites` の 1 つめ（無ければネコ）に入れておく。生徒の前の作品ではない |
  | `spriteCodes` | `{sprite, code}`[] | ほかのスプライトの前の段の答え。チャレンジの `spriteCodes` と同じ形（いなければライブラリから足す） |
  | `stageCode` | Ruby（locale ごとにも書ける） | ステージのプログラム（例: 旗でリスト「NGワード」を作り直す準備） |

  甲子園のコースは、deck の項目に `koshien`（練習設定）を足せる（`apply-setup.js`）:

  | 項目 | 形 | 何をするか |
  |---|---|---|
  | `koshien` | `{mapId, side, rival, turnInterval}`（どれも省ける） | 甲子園の練習ゲームの設定を入れる。練習設定モーダルと同じ場所（localStorage `smalruby:koshienMockConfig`・`lib/koshien-mock-config.js`）に保存し、書いた項目だけを変える（ほかはいまの設定のまま。値は `normalizeKoshienMockConfig` で正す）。`mapId` = 練習マップ（`meadow` / `canal` / `vault` / `maze`）、`side` = 自分のプレイヤー（1 / 2）、`rival` = 相手の AI（`goal` / `item` / `stop` / `random`）、`turnInterval` = ターン間隔（秒・0〜5）。甲子園の拡張機能（`koshien`）も読みこむ（`extensions` に書かなくてよい）。拡張機能は AI が接続するたびに設定を読むので、次のゲームから効く。設定は チャレンジのあとも残る（モーダルで変えたときと同じ） |

  入れる順はステージ → `spriteCodes` → `code`。変換は「プログラムを入れる」の `spriteCodes` と同じ（`targetCodeToBlocks` → `apply`）。
  Ruby のバージョンは `setup.rubyVersion` があればそれ、無ければいまの設定。
  - **失敗はとばして続ける**: ライブラリに無い・足すのに失敗したスプライト、変換できない・入れるのに失敗したプログラムは
    とばし（コンソールに警告）、残りのスプライト・プログラム、編集中の切りかえ、Ruby タブの出し直しは行う。
  - **途中で止める**: 準備のあいだにほかのチャレンジを選んだ・作品が差しかわった（ステージの target が変わった）ときは、
    段ごとの確かめで止め、変わったあとの作品には手を入れない。
  - **「変更あり」にしない**: スプライトを足すと VM が「作品が変わった」を出すので、準備のあとに「変更なし」にもどす
    （そのままだと、チャレンジを選び直すだけで「作品を置きかえますか」やページを離れるときの確認が出る）。
    編集中のスプライトの Ruby も出し直す（Ruby タブは編集中のスプライトが変わったときしか作り直さないため）。

  `sprites` のあるチャレンジでは、「正解のプログラムを確認する」の `code` も `sprites` の 1 つめに入る（生徒がほかの
  スプライトを選んでいても。決め方は `insert-sprite-code.js` の `resolveCodeSprite` で、始め方と共通）。
  アクティビティ図・読んで作るチャレンジの見出しの名前も「ネコ」の代わりにそのスプライトの名前になる。このコースの
  キャラクター（Shimaraby → シマラビ、Shimacat → シマネコ）は、課題の文とそろえて locale の名前で書く
  （`gui.lessons.activityDiagram.sprite.<名前>`。スプライトの名前そのもの・`spriteCodes`・判定はライブラリの名前のまま）。
  全チャレンジの `setup.sprites` / `setup.spriteCodes` のスプライトがライブラリにあることは `courses.test.js` が確かめる。
- **課題バー**（`components/lesson-task-bar/`）: メニューバーのすぐ下に、**画面の幅いっぱい**（エディタの列と
  ステージの列の両方の上）で 1 行・40px で出す（`gui.jsx` がメニューバーと本体のあいだに置き、本体は
  `.body-wrapper-with-lesson-task-bar` でその分だけ縮む）。
  「何個め / レッスンの中の数」（例: 「3 / 4」）・課題の 1 行（`task`。無ければチャレンジの名前）・ヒント・ほかのチャレンジへ・
  レッスンをおえる。課題の文が残りの幅を取るので、「ヒント」「ほかのチャレンジへ」「レッスンをおえる」は**画面の右端**に
  寄る（ステージの列の上）。
  ステージの列（旗・止める・ステージの大きさのボタン）は帯の下に 40px 下がり、そのまま押せる。
  課題バーが出る・消えるとき、`containers/lesson-mode.jsx` は window に `resize` を送る。ステージ
  （`containers/stage.jsx`）は canvas の位置を resize / scroll のときにしか測り直さないので、送らないと
  マウスの位置が課題バーの高さの分ずれ、「マウスのポインターに触れた」がネコに重ねても真にならない
  （ネコを押す操作は押すたびに測り直すので困らない）。ブロックの作業場所も同じ resize で高さを合わせ直す。
  1300×600 の授業のパソコンでは、エディタの列もステージの列も縦が 40px 減る。中サイズのステージ（既定）の
  ステージ（360×270）は小さくならず、スプライトの情報を 2 行に詰めて（`docs/sprite/README.md`）スプライトの
  一覧が隠れないようにし、右下のステージの列は見出し「ステージ」を出さずに背景の番号が「背景を選ぶ」ボタンと
  重ならないようにしている（`docs/stage/README.md`。ページはスクロールしない）。大きいステージ（480×360）を選んだときは、
  レッスンモードでなくても 600px の縦に収まらず、スプライトの情報の下が画面の外に出る（upstream の形のまま）。
  課題の文は長くてもバーを広げない（`width: 0`）。入りきらない分は
  … で切る（全文は下のパネルで読む）。課題の文の改行（下の「課題の全文」）は、バーの 1 行ではつなぐ
  （前後が両方とも半角なら空白でつなぎ、日本語は空白を入れない）。
  SP（MobileGui）にはステージの列が無いので、これまでどおり編集エリアの上（サイドレールの右）に出す
  （`mobile-gui.css` の 5b。バーの左に 56px の余白を取り、本体を 2.5rem 縮める）。
  縦向きのスマホではボタンだけで幅が足りないので、はみ出す分はバーを**横に動かして**見る（レッスン表の上の帯と同じ形。
  高さ・ボタンの形・並びは同じ）。課題の文は 8rem より狭くしない（押して全文を開けるように）。次のチャレンジに移ると、
  動かしたバーは始めにもどる。
- **はじめての人向けの表示と重ねない**: ウェルカムバルーンはレッスンモードのあいだ
  出さない（抜けたら元どおり）。SP の「スマホ用の画面です」の案内（`MobileModeNotice`、画面の上に `fixed` で
  出る）は、レッスンモードに入ったら閉じて、閉じたことを記録する（一度きりの案内で、レッスンを始めた人は
  もう画面を使えているため。課題バーの下へずらすと、課題バーの下に出る全文パネル・ヒント・「できた！」と重なる）。
- **課題の全文**: 課題バーにマウスを乗せているあいだ、課題が短くても長くても、課題バーのすぐ下に全文を
  出す（バーから離れるとすぐ消える）。出すのは乗せてから 300ms たってから（`HOVER_DELAY_MS`。バーはタブと
  コードエリアのあいだにあるので、横切っただけでパネルがちらつかないように）。先生がプロジェクターに映して「今日の課題は〜です」と説明する場面を想定し、
  字は大きめ（`clamp(1rem, 1.8vw, 1.5rem)`。1300px 幅で約 23px、SP では 16px まで小さく）。課題の文は
  チャレンジの定義（`lessons.locale.js`）で読みやすいところに改行（`\n`）を入れておき、パネルでは
  その改行どおりに出す（`white-space: pre-line`）。チャレンジに `image` があれば、文の下に画像も出す
  （縦は 10rem まで）。
  - **SP・タッチ**: タッチでは乗せる操作が無いので、課題の文（`button`）のタップで開き、もう一度のタップで
    閉じる。開いているあいだは外（コードエリアも含む）を押す・Esc でも閉じる。キーボードでも課題の文に
    フォーカスして Enter で開閉できる。ルビー・日本語のタブのツールバーの開くメニュー（`⋯`・スプライトの候補）も開いているときは、
    メニューを全文より手前に出し（`$z-index-ruby-toolbar-popup` = 479）、1 回目の Esc でメニューだけ、次の Esc で全文を閉じる。乗せて出すのはポインタの種類が `mouse` のときだけ（タッチでも
    `pointerover` が来るため）で、マウスで課題の文を押しても開いたままにはしない（離せば消える）。
  - **パネルの置き方**: `position: absolute` でバーの下に、バーと同じ幅（画面の幅）で重ねるので、エディタの列・
    ステージの列の幅も高さも変えない（ステージは押し出さない）。マウスで出しているときは `pointer-events: none`（パネルの上へ動かしても
    バーから離れたことになり消える）、タップで開いたときだけ中をスクロールできる。
  - **ヒントの吹き出しが出ていても、マウスを乗せれば全文を出す**: チャレンジを始めるとヒントが自動で開くので、
    吹き出しが出ているあいだ止めると、先生がプロジェクターで課題を説明する前にまず吹き出しを閉じる操作が要る。
    乗せて出す全文は一時的なものなので、吹き出しの状態（ページ・ドラッグした位置）は変えずに、パネルを吹き出しの
    上に重ねる（z-index は `$z-index-menu-bar` = 491。吹き出しの 490 より上。メニューバーと同じ層で DOM では
    後ろにあるので、メニューバーのメニュー（ファイルなど）が開いているあいだは乗せても出さない）。バーの「ヒント」を押して吹き出しを出したときは、乗せたままでもパネルを引っ込める（出したばかりの
    吹き出しを隠さない。乗せ直せばまた出る）。
  - **「できた！」・タップで開いたパネルは重ねない**: 「できた！」の toast が出ているあいだは、乗せても全文を
    出さない。タップで開いたまま（pinned）のパネルは、吹き出し・toast のどちらかが出ると閉じ、タップで開くと
    その 2 つを閉じる（z-index は 470。toast の 480・吹き出しの 490 より下）。名前の札が出ているあいだだけは、
    札が課題の文を隠さないように、札（489）の上の 490 に出す。ただし**クイズのある「できた！」は
    閉じずに隠す**（`hideCompleted`。toast は描いたまま `hidden`）。全文のパネルが閉じたら（タップ・外を押す・Esc・
    吹き出しが出る、のどれでも。課題バーの `onCloseFullText`）、`showCompleted` で出し直す（下の「ふりかえりのクイズ」）。

  ![課題の全文（1300×600）](screenshots/0203-lesson-task-full-text-1300x600.png)

  ![画像つきの課題の全文（1300×600）](screenshots/0205-lesson-task-full-text-image-1300x600.png)
- **チャレンジの画像**（`image`。任意）: `{src, alt}`。`src` は `src/lib/lessons/images/` に置いた画像を
  `courses.js` で import した URL（webpack の asset。バンドルに入るので file:// の integration テストでもそのまま
  読める）。`alt` は message descriptor（`gui.lessons.challenge.<id>.image`）。画像の文字は言語で変わるので、
  画像の中には字を入れない（言葉は課題の文と `alt` に書く。言語で変わらない数と記号（`60°`）は入れてよい）。
  例: チャレンジ 2「矢印キーで動かそう」の `images/arrow-keys.svg`（上・下の矢印キーとネコの動く向き）、
  「正多角形をかこう」1 の `images/turn-angle.svg`（内側の角 60° と回る角度 120°）。
- **パレットを絞る**: チャレンジの `allowedBlocks`。Blocks コンテナの `tutorialAllowedBlocks`（名前はもとの
  チュートリアルのまま）にレッスンの分を渡す（`allowedBlocks` が null なら絞らない。上流のチュートリアルは絞らない）。
  - **「変数」「ブロック定義」も絞る**: この 2 つは scratch-blocks が flyout を開くたびに中身を作る動的カテゴリ
    （toolbox XML では `custom="VARIABLE"` / `custom="PROCEDURE"` の空の category）なので、ふつうのカテゴリの
    絞り込み（`only_blocks`）が効かない。`allowedBlocks` があるときは `src/lib/lesson-dynamic-categories.js` で
    次のように決める。
    - カテゴリを出すか: そのカテゴリの opcode（`data_*` / `procedures_*`）が `allowedBlocks` に 1 つも無ければ
      出さない（`make-toolbox-xml.js` の最後の引数。Smalruby マーカー `lesson dynamic category filtering`）。
    - 中身: `allowedBlocks` にあるブロックだけ（`blocks.jsx` で登録するカテゴリのコールバックで絞る）。
      「変数を作る」は変数のブロック（`data_variable` など）が、「リストを作る」はリストのブロック
      （`data_addtolist` など）が、「ブロックを作る」は `procedures_*` が 1 つでもあれば出す。
      変数・リストのレポーター（`data_variable` / `data_listcontents`）も同じ条件で出す。モニターの
      チェックボックスを持ち、作った変数・リストをステージに出すのはこのチェックボックスなので、
      残さないと「リストを作る」で作ったリストの箱がステージに出ない。
    - 変数を使うチャレンジは、`allowedBlocks` に `data: [...]`（ブロック定義なら
      `procedures: [...]`）を書く。キー名は自由（中の opcode だけを見る）。チャレンジのプログラム（`code`・ヒントのブロック）が使う
      変数・リスト・ブロック定義の opcode が `allowedBlocks` に入っているかは
      `test/unit/lib/lessons/challenge-dynamic-categories.test.js` が Ruby をブロックに変換して確かめる
      （道具は `test/helpers/dynamic-category-opcodes.js`）。
    - `?only_blocks=`・ステージのコメント・ブロックの選択（`selectedBlocks`）で絞るときは、これまでどおり
      2 つとも出る。
- **パレットのブロックの初期値**: `allowedBlocks` の項目は opcode の文字列のほかに
  `{opcode, fields: {名前: 値}, inputs: {名前: 値}}` と書ける。仕様のパレットの表記（`[1 ▼]`・`(3)`）の初期値を
  ここに書く（`src/lib/lessons/block-defaults.js`。Blocks コンテナがツールボックスの XML と「変数」「ブロック
  定義」の flyout に入れる）。
  - `fields` はブロックそのもののフィールド（「キーが押されたとき」の `KEY_OPTION` など。ツールボックスの XML に
    書いていないフィールドは足す）。`inputs` は入力の影のフィールド（数・文字・音や背景のメニュー）。影の無い
    入力（「もし」の六角形の穴など）には入れられない。「[端 ▼] に触れた」の `TOUCHINGOBJECTMENU` のように
    ツールボックスの XML が影のフィールドを書いていないメニューは、入力と同じ名前のフィールドを影に足す
    （ブロックそのものには無いので `fields` ではなく `inputs` に書く）。入力と影のフィールドの名前が違うもの
    （「メッセージを送る」の `BROADCAST_INPUT` → `BROADCAST_OPTION`、色の `COLOR` → `COLOUR`）には効かない。
    1 つの opcode に初期値は 1 つだけ。
  - 値は文字列・数か、locale ごとの `{ja, 'ja-Hira', en}`（`code` と同じ選び方。無い locale は en → ja）。作品の
    中の名前（ネコの音「ニャー」/ "Meow"）は作品を作った locale で変わるので locale ごとに書く。▼ に無い名前
    （足す前の背景「Canyon」など）も、そのまま ▼ に出る。
  - 書かないブロックはツールボックスの初期値のまま。メッセージ（「あいさつ」）・変数（「回数」）・リスト
    （「トーク」）の ▼ は子どもが作るものなので書かない（無い名前を入れると flyout が作ってしまう）。
  - レッスン 1 で書いている初期値: 1 = キー「スペース」・音「ニャー」（終わるまで鳴らす）、
    2 = キー「上向き矢印」、3・6・8 = 言う「こんにちは！」（en "Hello!"。ツールボックスの初期値は半角の
    「こんにちは!」なので書く）、4 = キー「1」・繰り返す 3・背景「Canyon」、5 = 言う「くすぐったい！」、
    6 = 聞く「なまえは？」、7 = 聞く「4+3=?」・`=` の右 7・言う「正解です」、9 = 言う「やあ！」、
    10 = しゃべる「ボタンが押されました」、11 = 聞く「メッセージは？」。ほか（「(1) 秒待つ」、変数の 0・1、
    「なにか」を追加など）はツールボックスの初期値が仕様と同じ。
    初期値で済むようになったヒント（▼で「上向き矢印」をえらぶ・「こんにちは！」と書く・「なまえは？」と書く・
    右に 7 を入れる・ことばを書く）は、「なっているか見よう」「のままでいいよ」の文言にしている。
- **ヒント**: どのコースのどのチャレンジも、チャレンジを始めると（`openChallenge`）ヒントの 1 ページ目が
  **自動で開く**（ヒントボタンに気づかない子・ヒントを出したまま操作してよいとわからない子でも、何から始めるかが
  わかるように。レッスンごとの設定は無い）。開いたあとは「ヒント」ボタンで `showHint` / `hideHint`
  （`hideHint` は閉じずに小さくする。下の「ヒントの吹き出し」の「小さくする」）。
  吹き出し（下の「ヒントの吹き出し」）は `containers/lesson-mode.jsx` の `<LessonTaskBar>` の次に置いた
  `containers/lesson-hint.jsx` が出す。ヒントが無いチャレンジでは自動で開かず、ボタンも無効。
  自動で開くのはレッスンモードに入ったあとなので、「保存しますか」の確認・レッスン表とは重ならない。
  ウェルカムバルーンはレッスンモードのあいだ出さず、SP の「スマホ用の画面です」の案内は
  閉じる（上の「はじめての人向けの表示と重ねない」）。SP 縦の「横向きにしてください」は吹き出しより上に出て、
  「このまま使う」で閉じると吹き出しが見える。スポットライトは 1 ページ目が `spotlight` のときだけ（レッスン 1 の
  1 ページ目はどれも照らさない）。
- **ほかのチャレンジへ**（いまのチャレンジを終える）: `closeLesson()` のあとレッスン表を開く。課題バーが消え、パレットが元にもどる（作品はそのまま）。
- **レッスンをおえる**（課題バーの右端）: `closeLesson()` だけ（レッスン表は開かない・確認も出さない）。課題バー・
  ヒント・「できた！」が消え、`getLessonAllowedBlocks` が null になってパレットは全部のブロックにもどる。作品
  （プログラム）はそのまま残る（チャレンジは毎回新しい作品から始めるので、残しても前の作品とまざらない）。
  レッスンにもどるのはメニューの「レッスン」から。「ほかのチャレンジへ」（白地）より目立たせない（透明地に白い枠）。
- **上流のチュートリアル（カード）との関係**: 両方が同時に開くと画面が重なって分かりにくいので、どちらか一方だけにする。チャレンジを開くときは開いていたカードを閉じ
  （`closeCards`）、レッスンモード中に「?」メニューなどからチュートリアルを開く（`activateDeck`）と
  レッスンモードを抜ける（開こうとしていたチャレンジも取り消す）。

レッスン表のほかに、コンテナがマウント中は `window.smalruby.startChallenge(id)` で
`startChallenge` を呼べる（Playwright / Selenium から使う）。URL から開く道は下の「レッスンを URL で開く」（`?lesson=`）。

### ヒントの吹き出し

`components/lesson-hint/`（見た目）と `containers/lesson-hint.jsx`（状態と変換）。`document.body` に portal で出すので、
エディタの列のレイアウトには影響しない。

- **見た目の土台は共通の吹き出し**（`components/balloon/`）: 枠・角丸・影・しっぽ・ヘッダー（色の帯 + 閉じる）・
  もどる / 進めるのボタン・色と文字のトークンは、ほかの吹き出し（「レッスン」ボタンの下の案内・ウェルカムバルーン）と
  同じ部品を使う（下の「吹き出しの共通の土台」）。ヒントの吹き出しが持つのは置き方・スポットライト・本物のブロック・
  最後の手段の中身だけ。

- **本物のブロックを描く**: ヒントの `blocks`（Ruby）を、いまの `code` と同じ Ruby → ブロック変換
  （`lib/ruby-to-blocks-converter`）でブロックにし、VM の target には入れずに Blockly の XML
  （`lib/lessons/blocks-xml.js`。scratch-vm の `Blocks#toXML` と同じ形）にして、吹き出しの中の
  **scratch-blocks の読み取り専用ワークスペース**（`lesson-hint-blocks.jsx`。`inject` に `readOnly: true`、
  エディタより大きい 0.8 倍。吹き出しの幅より広いかたまりは、右が切れないように幅に合わせて縮める。描いたあとに
  吹き出しの幅が変わったときも縮め直す）に描く。
  **0.55 倍（字が読める大きさ）より小さくしない**。ふつうの並べ方と幅では 0.55 倍で入らないページだけ、絵の場所を広げる
  （`data-roomy="true"`）。Ruby と並べるページは縦に重ね、絵だけのページは吹き出しを 500px までで、パレットと、
  開いている練習用のパネル（練習相手・練習用の基板・甲子園の練習ゲーム。`findPracticePanelRects`）にかからない幅に広げる
  （`hintWideWidth`。これから使うブロックと、ヒントを読みながら操作するパネルを隠さないため。1024×768 では広げる余地が無い
  ページが多く、ふつうの幅のまま）。ふつうの幅でもうパネルに重なっているページ（ステージを小さくしたときなど）は、
  **下限を付けずに絵を枠の幅まで縮めたときの吹き出し**で見えていた所を、新しく隠さない（広さで比べると、広さは減っても、前は触れた部品を隠すことがある）。`hintWideWidth` の `normalHeight` に、そのときの
  高さを測って渡す。どの幅でも隠すなら、ふつうの幅のまま、絵の枠（`lesson-hint-blocks-frame`）を縮めた絵の高さまでにする
  （`hintCoversMore`。0.55 倍の絵は、枠の中を縦にも動かして読む）。倍率の丸めだけで 1px 高くなるページも同じにする
  （隠れるのは絵の下の余白だけなので、縦には動かさない）。パネルに重ならないページと、Ruby と並べるページの高さは変えない。
  広げると絵が大きく描かれて吹き出しが高くなるので、パネルとの重なりは、その幅での高さ（測った文の高さと、`hintBlocksHeight` で求めた絵の高さ）で求める。それでも入らない絵は
  0.55 倍で描き、絵の枠（`lesson-hint-blocks-frame`）の中を横にスクロールして読む。広げるかどうかと幅は、ページと使える幅・
  パネルの場所ごとに 1 回だけ、ふつうの並べ方で測って決める（パネルを開いた・たたんだとき、窓やステージの大きさを変えたときは決め直す。広げたあとの幅で決め直すと、行ったり来たりするため）。
  生徒が吹き出しを動かしたあとは、動かした場所で決める（下の「ドラッグで動かす」）。
  「じゅんびチェック」の問いの絵（`lesson-readiness-check/`）も同じ部品で描き、同じ下限を付ける（`keepReadable`）。パネルの幅は
  広げず、入らない分はスクリプトごとの枠の中を横にスクロールする。
  スクリプトが 2 つ以上あるときは、XML の順に左をそろえて縦に並べる（読み取り専用では Blockly の `cleanUp()` が
  ブロックを動かさないので、自前で並べる。2 つ目からのハットは帽子の分も空ける）。
  スクリーンショットは使わない。言語・色のモードはエディタと同じ
  （Blocks コンテナが Redux に置いた ScratchBlocks を使う）。inject は main workspace を差し替えるので、
  描いたあとにエディタのワークスペースを `setMainWorkspace` で戻す。変換した XML は Ruby ごとに覚える。
  XML の先頭にはブロックが使う変数・リスト・メッセージを `<variables>` で宣言する（「(変数)」のブロックは id で変数を
  探すだけで作らないので、「〜にする」の無い絵では名前が空になるため）。
  変換できない Ruby は「（このブロックは描けませんでした）」を出す（文言は出る）。`blocks` が locale ごとの
  オブジェクトなら、いまの UI の locale のものを描く（`localizeCode`）。
  条件の穴に入った `false` は空の穴として描く（`if false` = 「もし <  > なら」）。これは Ruby → ブロック変換
  そのものの決まり（ブロック → Ruby が空の穴を `false` と書くのに合わせて、条件の穴の `false` は空の穴になる。
  `docs/smalruby-language-spec.ja.md` の「リテラル」）なので、ヒント側で手を加えない。
- **グループで決めた置き場所**: 吹き出しの位置を計算で探さず、押す場所のグループごとに、いつも同じ所に置く。
  表は `hint-targets.js` の `HINT_GROUPS`（押す場所 → **見る場所**と置き場所）で、`hintGroup` が引き、
  `computeHintCornerPlacement` が置く。

  | 押す場所（`target`） | 見る場所 | 置き場所 |
  |---|---|---|
  | `green-flag`・`stop-button`・`ruby-toolbar`（▶）・`stage`・`keyboard`・`practice-partner`・`practice-board`・`practice-game` | ステージと、開いている練習用のパネル | 画面の左下（左端から 8px） |
  | `sprite-list`・`backdrop` | スクリプトエリア | 画面の左下（左端から 8px） |
  | `palette`・`extension-button`・`code-area` | スクリプトエリア | 画面の右下（右端から 8px） |
  | `ruby-editor` | ルビーのエディタ | 画面の右下（右端から 8px） |
  | スプライトとパレットの両方（`alsoTarget` のあるページ） | スクリプトエリア | スクリプトエリアの右下（その右端から 5px） |
  | 甲子園の練習ゲームが右の列に出ているときの、`palette`・`extension-button`・`code-area`・`ruby-editor` | 上のグループのまま | スクリプトエリア（ルビータブではエディタ）の右下（その右端から 5px） |
  | 「何行目でしょう？」の問いの札が出ているときの、上のどのページも | 上のグループのまま | ルビーのエディタの右下（その右端から 5px） |

  - 下端は画面の下から 8px。高い吹き出しでも、課題バーの下 8px（1300×600 で上から 88px）より上には出さない。
  - なぜ: 指す場所のそばに出した吹き出しが、押した結果を見る場所（ステージのスプライト・置いたブロック）をふさいだ。
    押す場所と見る場所のどちらも隠れない所は、押す場所のグループごとに 1 つに決まる。
  - 「何行目でしょう？」の問いの札（`lesson-part-quiz-panel`。右の列の下）とルビーのエディタの両方が出ているあいだは、押す場所の
    グループによらず、エディタの右下に置く（`LINE_QUIZ_PLACE`）。画面の右下では問いの札が、左下では行の番号が隠れるため。
    行の番号にかからないよう、幅の上限を番号の右からエディタの右端までにする（`hintGroupMaxWidth`。256px より狭くはしない）。
    1300×600 では効かず、1024×768 のようにエディタが狭いときだけ効く。500px より狭めたときは、横に並べたブロックと Ruby を
    縦に重ねる（横のままだと、ブロックの字が読めないほど縮む）。
    ステージの小サイズでも同じ（問いの札は、スプライトの一覧と背景の列を合わせた幅に出る。下の「何行目でしょう？」）。右の列に
    札が入らず、エディタの下に出るときだけは、エディタの右下に置くと札に重なるので、上の表のグループのままに置く。

    ![問いの札が出ているあいだのヒント（吹き出しはエディタの右下・1300×600）](screenshots/1115-hint-line-quiz-1300x600.png)

    ![ステージの小サイズで問いの札が出ているあいだのヒント（問いの札は右の列ぜんたいの幅・1300×600）](screenshots/1116-hint-line-quiz-small-stage-1300x600.png)
  - 命令一覧を見せるページ（`focus` が `rubyCommandList`）は、一覧がルビータブの左にあるので使わない。スイッチのそばに、一覧を
    よけて置く。
  - 甲子園の練習ゲームなどの後ろに隠れているステージは、押す場所にも見る場所にも数えない。
  - **図を読むページでは使わない**（`lesson-hint.jsx` の `reading`。「図を理解しよう」の 1 ページ目 = `kind: 'understand'` と、読んで作る
    チャレンジの全部のページ）。`target` は `stage` だが、パレットと組み立てるところを隠さないように右へ寄せているだけで、
    ステージを押すページではない。ステージの左に出す。
  - 指す場所から離れるので、しっぽは出さない。
  - **スマホ（MobileGui）では使わない**（サイドレールがあれば `hintGroup` は null）。下の「指す場所」の決まりで置く。
  - 表に無い場所（コスチュームタブ・音タブ・コードタブ・ルビータブ・課題バー・役のボタン・どこでしょうのクイズ）も、下の「指す場所」の
    決まりで、そのそばに置く。
    決まった形の表は [`docs/design-system/components/lesson-hint.md`](../design-system/components/lesson-hint.md)。

    ![ルビーのエディタを指すページ（吹き出しは右下・1300×600）](screenshots/1113-hint-ruby-editor-group-1300x600.png)

    ![スプライトとパレットの両方を使うページ（吹き出しはスクリプトエリアの右下・1300×600）](screenshots/1114-hint-sprite-palette-group-1300x600.png)
- **指す場所**: `target` の場所を DOM から探し（`lib/lessons/hint-targets.js` の `findHintTargetRect`。
  Smalruby の部品は data-testid（SP のサイドレール `mobile-side-rail-*`・拡張機能のボタン `extension-button`）、
  upstream の部品は data-testid を持たないので CSS Modules のクラス名の接頭辞 `<css ファイル名>_<クラス名>_`
  — `blocks_blocks_`・`gui_tab_`（タブは並び順で選ぶ）・`stage_stage-wrapper_`・`sprite-selector_sprite-selector_`・
  `stage-selector_stage-selector_`・`green-flag_green-flag_` — で探す）、そのそばに出す（`computeHintPlacement`。上のグループの
  ページは、探した場所を照らすのにだけ使う）。
  **upstream がクラス名を変えると静かに壊れる**（見つからず画面の真ん中に出る）ので、使っている接頭辞と
  そのクラスが css に残っていることを `test/unit/lib/lessons/hint-targets.test.js` が見張る（upstream マージで
  落ちたら接頭辞を直す）。置く側は場所ごとに決めてある（パレット = 右、
  スプライトリスト・背景 = 左、タブ = 下、…。グループのある場所の側は、スマホと、ステージ = 左を図を読むページで使う）。画面幅で収まらないときは下（→ 上）にずらし、
  それも収まらなければ指す場所の中に置く。場所が無い（スマホの `keyboard`）・いまのタブに無いときは画面の真ん中
  （グループのあるページは、いまのタブに無くても決めた置き場所のまま。押す場所も見る場所も無ければ、暗くしない）。
  タブの切り替えで場所が現れたり消えたりするので、resize のほかに短い間隔（300ms）でも測り直す。
  次の「かぶせない部品」は、**指す場所のそばに置くときだけ**効く。グループの置き場所ではよけないので、`alsoTarget` のページでは
  練習相手のパネルに、吹き出しが重なる（動かす・小さくすることができる）。
  練習相手のパネル（`lesson-practice-partner`）が出ているときは、吹き出しをパネルにかぶせない（`findHintAvoidRects` →
  `computeHintPlacement` の `avoid`）。かぶる置き方は、横に置くときは縦に・縦に置くときは横にずらし、それでもかぶれば
  パネルの左（右）へずらす。指す場所にかからない置き方を先に選び、無ければ指す場所にかかる面積がいちばん小さいもの
  （1300×600 で図のある 1 ページ目をパレットの右に置くと、パネルをよけてパレットの右はしに少しかかる）。どう置いても
  かぶるときは、今までどおりに置く。
  同じしくみで、スモウルビー甲子園の右の列の練習ゲーム（`koshien-practice-game`。旗を押したあとに見る盤面を、旗を指す吹き出しで
  隠さない）、コスチュームタブ・音タブの左の一覧（`selector_wrapper_`。ヒントを読みながら絵や音をえらぶ）と、
  スクリプトエリアを指すときはそこに置いてあるスクリプト（いちばん上のブロックの組。置いてあるブロックの数や ▼ を
  変えさせるヒントで、そのブロックを隠さない）にもかぶせない。
  スマホでは、スクリプトエリアを指すヒントは、スクリプトのほかに、ページの印（`steps[].noPalette`）で決まるものもできるだけふさがない
  （`findHintClearance` → `computeHintPlacement` の `clearance`）。
  - **印の無いページ**: **パレット**をふさがない。スクリプトにもパレットにもかからない所を先に選び、無ければ、パレットに
    かかってもスクリプトをよける。
  - **印のあるページ**（パレットを使わない）: **ステージ**（旗・停止ボタンも）をふさがない。①スクリプトにもステージにも
    かからない所、②画面の左の端（パレットの上。スクリプトの左の端にかかるのが 40px〔`SCRIPT_EDGE`〕以内のときだけ。
    パネルにはかけない）、③どちらも無ければ、ステージにかかってもスクリプトをよける。
  - ブロック 1 つを指す（`focus`）ヒントでは見ない。

  ずらした結果、しっぽの位置が次のどれかになるときは、しっぽを出さない（何も指さず、閉じるボタンの横の白いひし形に見えるため）:
  指す場所の真ん中が吹き出しの辺の外、左右の辺でヘッダーの帯の横、上の辺で閉じるボタンの上。
  帯の下の端と閉じるボタンの位置は、吹き出しの DOM から測って渡す。
- **押すもの 1 つを指す（`focus`）**: ヒントに `focus` があれば、`findHintFocusRect`（`hint-targets.js`）でその 1 つを探して
  指し、照らす（置く側は `focusSides`）。見つからなければ `target` の場所を指す。DOM を読むだけで、Blockly のメソッドは
  呼ばない: パレット・スクリプトエリアのブロックは、scratch-blocks がブロックの `g` に付ける **opcode の class**
  （`g.blocklyBlock.motion_movesteps`）で探し、パレットの見えている範囲（`.blocklyFlyout`）に上下とも入っているものだけを使う
  （入っていなければツールボックスのなかまのボタン `.blocklyToolboxCategory#<なかまの id>` を指す。押すとパレットがそこへ動き、
  次に測るとブロックを指す）。スクリプトエリアのブロックは、その形（`:scope > path.blocklyPath`）だけ、白いところ・▼ は
  子の影のブロックの `g`。ステージのスプライトは `renderer.getBounds` をステージの canvas の上の矩形にする
  （`stageBoundsToRect`）。絵・再生ボタン・スプライトを選ぶ / 背景を選ぶボタンは CSS Modules の接頭辞
  （`selector_list-item_`・`sound-editor_round-button_`・`sprite-selector_add-button_` / `stage-selector_add-button_` の中の
  `action-menu_main-button_`）。パレットのブロックを指すときは、スクリプトエリアに置いたスクリプトにも吹き出しを
  かぶせない（パレットからドラッグして置いたブロックが吹き出しに隠れて押せなかった）。
- **ブロックの絵と Ruby を並べる（`ruby`・Ruby のコース）**: ヒントに `ruby` があれば、吹き出しの中で、ブロックの絵（左）の
  右に同じプログラムの Ruby を並べる（`lesson-hint-ruby.jsx`。命令一覧と同じ等幅の書体で、字下げを残して 1 行ずつ出す）。
  2 つを並べるページは、吹き出しを 500px（`balloon-compare`）に広げる（広い吹き出しの 480px では絵が枠からはみ出すため）。
  2 つが入らないときは、先に絵を縮める（字が読める 0.55 倍まで。幅は 2 つの半分まで守る）。それでも入らない分は Ruby を狭め、
  横にスクロールして読む（Ruby は縮めて描けず、狭めると行の終わりの `do` などが隠れるため、絵から先に縮める）。
  半分の幅では絵が 0.55 倍で入らないページは、縦に重ねる（上の「本物のブロックを描く」）。
  狭い画面（768px 以下）では、吹き出しの幅（16rem）のまま縦に重ねる。絵は 0.55 倍まで縮め、入らない分は枠の中を横にスクロールする。`blocks` が無いページは Ruby だけを出す。最後の手段のページには出さない。
- **ルビータブを指す（`ruby-editor`・`ruby-toolbar`・`rubyLine`・`rubyRun`・`rubyCommandList`）**: エディタの包みと
  ツールバーの data-testid（`ruby-editor`・`ruby-toolbar`・`ruby-toolbar-execute`・`ruby-toolbar-command-list`）で探す。
  エディタの行は、ルビータブが出している Monaco（`window.monaco.editor.getEditors()` のうち、`ruby-editor` の中にあるもの）の
  `getScrolledVisiblePosition` で、行の文の部分（最初の字から行の終わりまで）の矩形を求める（ふりがなモードの行の高さも
  Monaco が数える）。見えていない行・プログラムに無い行はエディタを指す。ルビータブの場所は、スポットライトの代わりに
  **黄色の輪**（`outline` 3px・`#FFD500`。`hintRing`）で指し、周りを暗くしない。読む段では、指した行の前後の行と吹き出しの
  ブロックを見比べながら読むため（`design.md` の「Ruby のコース」）。輪は `spotlight` に関係なく、場所が見えていれば出す。
  吹き出しは、エディタを指すページでは画面の右下、ツールバーを指すページでは画面の左下に置く（上のグループの表）。
- **自分で次へ進む（`autoAdvanceHints` のレッスンの `advanceOn`）**: `lib/lessons/use-hint-auto-advance.js` が、ページを
  出したときのエディタの様子（`takeHintObservation`: いまのスプライトのブロック・つながり・入れた値・絵の番号・背景・
  スプライトの数・タブ）を覚え、300ms ごとに今の様子と比べる。「ページを出したときにはできていなかったことが、
  できたとき」だけ（`isStepAdvanced`）`nextHint` する（もどるで開いたページは、もうできていてもすぐには進まない）。
  パレット・スクリプトエリアで押したブロックは「できた」の見張りと同じ `vm-execution-hook.js`、`focus` を押したことは
  document の `pointerdown`（capture・読むだけ）で知る。白いところに数を入れている・▼ のメニューを開いているあいだ
  （`.blocklyHtmlInput` / `.blocklyDropDownDiv`）は進めない。最後の手順のページからは進めない（「うまく動かないときは」の
  ページへは行かない）。吹き出しを小さくしていても進む（札のページが変わる）が、閉じているときは進まない。
- **まちがった場所の一言（`wrongPlaceTip`）**: 同じ hook が、スクリプトエリアで押したブロックを見て
  `isWrongPlaceClick` なら、吹き出しの文言の上に一言（`lesson-hint-tip`・`role="alert"`）を出す。
- **スポットライト**: `spotlight: true` のヒントで、かつ `hintSpotlight`（はじめて開いたチャレンジ。レッスン 0 は開くたび）のときだけ、
  指す場所（`focus` が見つかればその 1 つ）の矩形に穴を開けた巨大な box-shadow で周りを暗くする。`pointer-events: none` なので、照らした
  パレットやステージはそのまま操作できる（ドラッグ中のブロックは吹き出しより上を通る）。
  - **グループの決まっているページ**（上の「グループで決めた置き場所」）は、1 つだけでなく、**押す場所・見る場所・吹き出しの
    3 つを残して**ほかを 50% 暗くし、押す場所に黄色の輪（4px・`$color-hint-press`）を付ける（`lesson-hint-dim.jsx`。
    穴がいくつも要るので SVG の mask）。旗を押すページでも、見る場所のステージが明るく残る。キーボードのページは、画面に
    押す場所が無いので、輪を付けずにステージを残す。2 か所を使うページ（`alsoTarget`）は、
    両方に輪を付ける。照らす時機は、ほかのページと同じ（はじめて開いたチャレンジの
    `spotlight` のページだけ）。暗い所の下も、これまでどおり操作できる。
  - ほかのページは、照らす場所と指す場所が同じ（別々には決められない）。
  - **課題バーは、どちらの照らし方でも暗くしない**（いま何をする課題なのかを読めるように）。幕と box-shadow を、課題バーの
    下の端より上で `clip-path` で切る（`lesson-hint.jsx`。下の端は `hintViewport` の `top`）。z-index は変えない。課題の全文のパネルも
    暗くならない: マウスを乗せて出したものは幕（481）より上の 491。タップで開いたままのもの（470）は、開くとヒントが小さくなって
    幕も消えるので、幕と一緒には出ない。
  - 旗を押してから、ステージのスプライトを押す・マウスを重ねるページには、旗を指すもの（`green-flag`。
    `blocks-l3-catch` ヒント 6 など）と、ステージを指すもの（`stage`。`blocks-l1-if` ヒント 6 など）がある。吹き出しの場所は
    どちらも同じで、照らしたときの輪の場所だけが違う（指す場所に付く）。
  - スマホ（MobileGui）では、ステージが画面の外にあるので、ステージを指すページの吹き出しは画面の真ん中に出て、周りを暗くしない
    （旗を指すページは、サイドレールの再生ボタンを指して照らす）。

    ![旗を押すページを照らしたところ（押す場所の旗に輪・見る場所のステージが明るい・吹き出しは左下・1300×600）](screenshots/1112-hint-run-group-1300x600.png)
- **進める・もどる・小さくする**: `nextHint` / `prevHint` / `hideHint`。最初で「もどる」が無効。最後のページは
  そのあとが無いので、「進める」の代わりに **「おわり」**（`lesson-hint-finish`。押すと閉じる）を出す。
- **小さくする（閉じない）**: ヘッダーのボタンは × ではなく **「－」**（ヒントを小さくする）。押すと吹き出しの代わりに、
  課題バーのすぐ下に**小さな札**（`lesson-hint-minimized`。いまのページの「ヒント n/N」と、文言の最初の文から作った
  短い見出し・もどす印 ⤢）が残り、押すと同じページで元の大きさにもどる（課題バーの「ヒント」でももどる）。
  授業で、子どもがヒントを読んで操作するときに閉じてしまい、手順を見失っていたため（ヒントを出したまま操作して
  よいことがわかっていなかった）。小さくしても消えず、「もどしたくなる」ように吹き出しのヘッダーと同じ色の札にする。
  - 札の置き場所（`lib/lessons/hint-minimized.js` の `minimizedHintPosition`）: 課題バーのすぐ下で、右の端をバーの
    「ヒント」ボタンにそろえる。ステージの列（旗・止める・ステージの大きさのボタン）にかかるときはその左（コードエリアの
    右上）へずらし、そこがパレットにかかるとき（SP の狭い画面）はパレットの右へずらす。ルビータブ（日本語タブ）の
    ツールバーのボタン・スイッチ（▶・命令一覧・自動置換など）を覆うときは、そのすぐ下（エディタの上の端）へ下げる。
    SP の横向き（844×390）では課題バーのすぐ下にツールバーがあり、ヒントが指すスイッチを札が覆って押せなかったため。
    下げた先で命令一覧（開いているとき）にかかるときは、命令一覧の右（エディタの上の端）へ横にずらす。下げ続けると
    命令一覧の検索の欄を覆うため。右に入らないとき・ずらすとステージの列にかかるときは検索の欄の下へ下げる。
    1300×600 ではコードエリアの右上（タブの行の右）に出る。スマホで「何行目でしょう？」に答えているあいだだけは、
    見出しを出さず、画面の右の端に寄せる（下の「何行目でしょう？のスマホの画面」）。
  - 小さくしたらスポットライトも消す（照らしたまま操作のじゃまをしない）。札の z-index は 460（タップで開いたままの
    課題の全文のパネル 470 より下で、全文を隠さない）。
  - 「おわり」・できたとき・レッスンを出たときは、札も残さず閉じる（今までどおり）。
  - 状態は `lessonMode.hintMinimized`（`getCurrentHint` の `minimized`。`visible` と同時に true にならない）。
- **手が止まったら光らせる**: プログラム（ブロックの変化）もステージ（スプライトの位置・見た目・実行）も **2 分**変わらなければ、
  課題バーの「ヒント」と小さくしたヒントの札をゆっくり（2.4 秒で 1 往復）オレンジに光らせ、その下に「ヒントを見てみよう」
  （`lesson-hint-nudge`。押せない文字・`role="status"`）を出す。音は出さない。何か操作したら（押す・キー・ホイール・
  プログラムやステージの変化）止め、そこからまた 2 分を数える。ヒントを大きく出しているあいだ・「できた！」のあいだは
  光らせない。ヒントのページを変えた・小さくした・チャレンジを変えたときも数え直す。
  - 動きを減らす設定（`prefers-reduced-motion: reduce`）では光らせず、文字だけを出す。
  - 判定は純粋関数（`lib/lessons/idle-nudge.js` の `shouldNudgeHint` / `nextNudgeCheckIn`。2 分は `IDLE_NUDGE_MS`）、
    変化は `lib/lessons/use-idle-nudge.js` が VM のイベントで知る（VM の `PROJECT_CHANGED`・`targetsUpdate`・`workspaceUpdate`、
    runtime の `PROJECT_RUN_START`・`SAY`）。イベントでは時刻を覚えるだけで、光らせる時刻にタイマーを 1 つ置いて判定し直す
    （毎フレームの処理はしない）。`containers/lesson-mode.jsx` が hook を呼び、課題バー（`hintNudge`）・札（`nudge`）・
    文字（`LessonHintNudge`）に渡す。GA には送らない。
- **開き直したときのページ**: 閉じ方で変える。
  - **「－」（小さくする・`hideHint`）**: 同じページから。読みかけを一度よけただけなので。
  - **「おわり」（`finishHint`）**: 1 ページ目から。最後まで読んだので、次に「ヒント」を押したときに最後のページ
    （うまく動かないときは）がまた出ると、何をすればよいかわかりにくいため。
  - **できたとき（`markChallengeCompleted` がいま開いているチャレンジ）**: 吹き出しを自動で閉じる。できたあとは
    ヒントの役目が終わり、「できた！」（の「次のチャレンジ」）を吹き出しで隠さないため（1300×600 でも角が重なりうる・
    動かしていると隠しうる）。ページは × と同じくそのまま（課題バーの「ヒント」で開き直すと同じページ。読みかけの
    ページを見直したいときにそのまま戻れるように）。別のチャレンジの「できた」では閉じない。
- **ドラッグで動かす**: 吹き出しのヘッダー（色の帯。`lesson-hint-drag-handle`）をドラッグすると動かせる。
  Pointer Events なのでマウスとタッチの両方で動き、帯は `touch-action: none`（タッチのドラッグをスクロールにとられない）。
  閉じるボタンを押したときはドラッグを始めない。押しただけの手ぶれ（4px 未満）では動かさない（しっぽが消えないように）。
  ボタンを離したのに `pointerup` が来なかったとき（窓の外で離した等）は、次のボタンを押していない `pointermove` で終える。動かした位置は画面の内側に収める（`clampHintPosition`。端から 8px。
  ページが変わって大きさが変わったとき・練習用の基板の開け閉めで幅が変わったとき・画面の大きさが変わったときも収め直す）。
  - **大きさが元に戻れば、動かした場所に戻る**: 生徒が動かした場所と、画面の内側に収めて描く場所を分けて覚え、いつも
    動かした場所から収め直す（収めた場所で上書きすると、基板をたたんで開いただけで、ずれた吹き出しが基板を隠したまま残るため）。
    ずれて描かれているときにつかむと、見えている場所から動き、そこが新しい「動かした場所」になる。
  - **基板をたたんでいるあいだに動かしても、開いた基板を隠さない**: たたむと吹き出しが広がり、開くと狭くなる。狭くなったとき、
    左の端を保つと基板にかかり、右の端を保つとかかりにくいなら、右の端を保つ（`settleDraggedHint`）。
    生徒が開いているパネルの上に置いたときは、動かさない。
  - **広げる幅も、動かした場所で決める**: 絵のために広げる幅（上の「本物のブロックを描く」）を、動かしたあとに決め直すとき（窓の高さ・
    ステージの大きさ・パネルの開け閉め・ページが変わったとき）は、動かす前の置き場所ではなく、動かした場所から収めて描く場所で
    求める（`fitBalloon` の `chosen`）。窓を高くすると、動かす前の置き場所はパネルの下になるので、そこで決めると 500px まで広がり、
    動かした場所では左へずれてパネルを隠すため。比べる相手（広げないとき）も、同じ動かした場所で求める。
    左の端を保って右へ広がるので、ステージの左の端か、生徒が置いたときの右の端の、右にあるほうをこえない（ステージの左に置いて
    「進める」と、広がった分がステージを隠すため。`hintWideWidth` の `rightLimit`）。
    ドラッグしているあいだは大きさを決め直さない。動かしたときと同じ画面（窓・ステージ・パネル・ページ）に戻れば、
    そのときの大きさに戻す。動かす前に見たページの大きさは、動かしたら忘れて、そのページに戻ったときに決め直す。
  - **ページを進めても動かした位置を保つ**: じゃまだから動かしたのに、次のページで元の場所（同じじゃまな場所）に
    戻ってくると、ページのたびに動かし直すことになるため。吹き出しを閉じて開き直すと、元の置き方（指す場所のそば）に戻る。
    チャレンジを開き直したとき（同じチャレンジでも）も元の置き方に戻る（`hintSession`）。
  - **動かしたあとはしっぽ（場所を指す三角）を出さない**: 指す場所から離れたしっぽは、違う場所を指して見えるため。
    スポットライト（周りを暗くして場所を照らす）は吹き出しの位置と関係なく指す場所を照らし続ける（場所はそれでわかる）。
    動かしたかは `lesson-hint` の `data-dragged="true|false"`。
  - **SP のサイドレールの右に置く**: サイドレール（`mobile-side-rail`。z-index 9200）は吹き出し（490）より上の層なので、
    吹き出しの置き方・ドラッグの範囲はレールの右からにする（`hintViewport`）。レールの下に吹き出しの左側が
    隠れて、取っ手や「もどる」を押せなくなるのを防ぐ。
  - **課題バーの下に置く**: 課題バー（`lesson-task-bar`）もメニューバーと同じ層で吹き出しより上に描かれるので、
    置き方・ドラッグの範囲は課題バーの下からにする（`hintViewport` の `top`）。吹き出しの高さ（`max-height`）も
    課題バーの下から画面の下までに収める。指す場所が無いとき（画面の真ん中）も、課題バーの下の範囲の真ん中に置く。高い吹き出し（図のある 1 ページ目・読んで作るチャレンジの答えのページ）を
    ステージの横に出すと、上の端がバーの下にもぐってヘッダーと閉じるが隠れるのを防ぐ。
- **最後の手段**: 最後のページは「うまく動かないときは」（`debug` の箇条書き）と**「正解のプログラムを確認する」**
  （`code`。`lesson-hint-insert-code`）。「プログラムを入れる」では、なぜあるのか生徒にわからなかったため。押すと
  吹き出しの中に確認（`lesson-hint-insert-code-confirm`）「正解のプログラムで置き換えますか？あなたが作成したプログラムは
  消えます。」［やめる］［正解のプログラムにする］を出す（`window.confirm` は使わない。アプリの外の見た目になり、子どもには何のダイアログか
  わかりにくいため）。ボタンの文字はデザインシステムの「警告と確認の使い分け」に従い、決める方に何が起きるかを動詞で書く。
  開くと最初のフォーカスは**やめる**に置き（Enter を続けて押して置き換えてしまわないように）、Esc は**やめる**と同じ。
  **やめる**では何も変えずにボタンにもどる（フォーカスもボタンにもどる）。**正解のプログラムにする**で正解のプログラムを入れる（下の動き。この
  ドキュメントで「プログラムを入れる」と書くのはこの動き）。ページを変えると確認は消える。
  プログラムを入れる動きは
  （`updateRubyCode(code)` → ブロックのコースではコードタブ、Ruby / DNCL のコースでは Ruby タブを出す。
  コードタブでは Ruby タブが変換してブロックにする）。チャレンジの `codeTarget` が `'stage'` なら、入れる前に
  ステージをえらび、Ruby タブの相手（`rubyCode.target`）もステージにする（ステージのプログラムのチャレンジ）。
  入れる前に同じ変換を音・コスチューム・背景の確かめ込みで試し（`rubyToBlocksXml` の `validateAssets: true`）、
  失敗するとき（チャレンジ 4 のヒントの「背景を足そう」をまだしていない等）は入れずに、ボタンの下にわけを出す
  （`lesson-hint-insert-code-error`。入れると Ruby タブに切りかわってエラーになり、ブロックのコースの子どもには
  何が起きたかわかりにくいため）。入れると吹き出しは閉じる。入れて動かしても「できた」になる（判定側は区別しない）。
- **ほかのスプライトのプログラム（`spriteCodes`）**: Ruby タブは編集中のスプライト 1 つに向けて変換するので、
  `spriteCodes` のプログラムは Ruby タブを通さず、それぞれのスプライトへ直接変換して入れる
  （`lib/lessons/insert-sprite-code.js`。「生成AI に相談」と同じ `targetCodeToBlocks` → `apply`）。そのスプライトが
  いなければ（子どもがヒントの途中で押したとき）ライブラリから足す（ネコと重ならないようにステージの右 x=150, y=0 に
  置く）。そのあと残りのスプライト（`spriteCodes` に名前の無い最初のスプライト = ネコ）をえらび、Ruby タブの相手も
  そのスプライトにしてから `code` を入れる。入れる前の確かめ（`validateAssets: true`）は `spriteCodes` の全部と `code`
  に対して行い、1 つでも失敗したら何も入れない（まだいないスプライトは target なしで確かめる）。
- **文言**: `gui.lessonHint.*`（`src/locales/{en,ja,ja-Hira}.js`）。

### 読んで作るチャレンジ（`mode: 'readDiagram'`）

**説明とアクティビティ図だけで指示する**チャレンジの形。生徒はやれるだけやってみて、最後に自分のプログラムと答えを
見くらべて確かめる。方針は [`design.md` の「アクティビティ図」](design.md#アクティビティ図)の「読んで作る」。

- **定義**: ふつうのチャレンジに `mode: 'readDiagram'` を足す。答えは `code`（と `spriteCodes`）、判定は `goal`
  （`uses` / `result`。ほかのチャレンジと同じ）、パレットは `allowedBlocks`（ふつうと同じ）。1 ページ目の説明を
  課題の 1 行と変えたいときは `explanation` に書く。`steps` / `debug` は使わない（書いても無視する）。
  決まりを当てはめるのは `defineChallenge`（`lib/lessons/read-diagram.js` の `applyChallengeMode`）。
- **図**: 必ず出す（`activityDiagram` を true にする）。課題の全文とヒントの 1 ページ目（下の「アクティビティ図（答えから描く）」）。
- **課題バー**: 位置の丸の右に「読んで作る」の印（`lesson-task-bar-read-diagram`）を出す。始める前に、説明と図だけの
  チャレンジだとわかるように。
- **ヒントは 3 ページだけ**（`readDiagramSteps`）。どのページもステージの左（コードエリアの右側）に出す（パレットと、
  組み立てているコードエリアの左側を隠さない）。スポットライトは使わない。
  1. **図と説明**: チャレンジを始めたら自動で開く。図・説明（`explanation` か `task`）・「答えはヒントの最後の
     ページにあるよ」（文言の下の一言 `note`。`lesson-hint-note`）。
  2. **試す**: 動かして図のとおりか試す・ちがったら図を読み直す、と、答えは次のページにあること。答えを見る前に
     試してもらうため、答えのページの手前に置く。
  3. **答えを見る**: 答えのプログラム（`code` のいまの locale のもの）を、ヒントの絵と同じ描き方で吹き出しの中に
     **スクリプト全体**描く（「描くのは相手と置くブロックまで」の例外）。**生徒のプログラムは置き換えない**。
     「正解のプログラムを確認する」は置かない（置き換えると、そのまま動かすだけで「できた」になるため）。最後の
     ページなので「おわり」。
- **当てはめないヒントの決まり**: 帽子のブロックを置く手順を抜かさない・絵は置いてほしいブロックを並びのまま描く・
  つなげる相手もいっしょに描く、は手順のページの決まりで、読んで作るチャレンジは手順のページを持たない。
- **プログラムが 2 つ以上あるとき**（`spriteCodes` があるとき）: 3 ページ目に描くのは 1 つだけ（ページを 3 つに
  保つため）。`code` があればそれ（残りのスプライト = ネコ、`codeTarget: 'stage'` ならステージ）、無ければ
  `spriteCodes` の最初のもの。ほかのスプライトの答えは図（スプライトごとに名前を書く）で見る。描いたブロックの上には、
  どのスプライトのものかの見出し「ネコのプログラム」（`gui.lessonHint.readDiagram.answerOf`。名前は図の見出しと同じ
  「ネコ」「ステージ」か、`spriteCodes` の `sprite`。`lesson-hint-blocks-label`）を出す。プログラムが 1 つだけの
  ときは見出しを出さない（`readDiagramAnswer`）。
- **答えの無い定義を止める**: 読んで作るチャレンジに答え（`code` か `spriteCodes`）が無いと、図も答えの絵も出ない。
  `courses.test.js` が全チャレンジを見て止め、開発のときは `applyChallengeMode` が警告を出す（本番では投げずに動かす）。
- **吹き出しの高さ**: 図のある 1 ページ目と答えのページは高くなるので、吹き出しは課題バーの下から置き
  （`hintViewport` の `top`）、高さも課題バーの下から画面の下までに収める。1300×600 で見本（クリック → 聞く →
  もし〜でなければ・言う 2 つ）の 1 ページ目・答えのページとも、中をスクロールせずに収まることを確かめた。

![読んで作る: 図と説明（1 ページ目・1300×600）](screenshots/0411-lesson-hint-read-diagram-page1-1300x600.png)

![読んで作る: 答えを見るページ（1300×600）](screenshots/0413-lesson-hint-read-diagram-answer-1300x600.png)

### アクティビティ図（答えから描く）

チャレンジの定義で `activityDiagram: true` にすると、答えのプログラムから描いたアクティビティ図を、**課題の全文**
（課題バーにマウスを乗せたとき・タップしたとき。文の下）と**ヒントの 1 ページ目**（文言の上）に出す。ヒントの
ほかのページには出さない。方針は [`design.md` の「アクティビティ図」](design.md#アクティビティ図)。

- **図のもと**: 答えの Ruby（`code` と `spriteCodes`、いまの locale のもの）を、ヒントの絵と同じ Ruby → ブロック変換に
  かけたブロック。変換は VM も target も使わない（図に要るのはブロックの形と文だけ。まだ足していないスプライトや音の
  名前で迷わないように）。変換の結果はチャレンジ・locale・Ruby のバージョンごとに覚え、全文とヒントで同じ図を使う。
  作品には入れない。答えが変換できないときは図を出さない（全文・ヒントはそのまま）。
- **描き方**（`layout.js`）: 記号は**教科書のアクティビティ図**（技術・家庭 技術分野の「アクティビティ図に使われる記号」）に
  そろえる。上から下へ流す。
  - **開始・終了**: 帽子のブロックは開始（黒丸）の横の文、最後に終了（二重丸）。最後が「ずっと」のスクリプトと、
    「すべてを止める」「このスクリプトを止める」で終わるスクリプトは、終了の記号とそこへの矢印を描かない。
    両方の枝が終わる（ずっと・止める）分岐は合流を描かず、その後ろのブロック（届かない）も描かない。
  - **処理**: つながったブロックは角の丸い箱。
  - **分岐・合流**: 「もし〜なら」は**中に字を書かないひし形**から、条件に合う枝を左・合わない枝を右へ分け、枝に
    ガード「[答え = 7]」「[それ以外]」を書く。下の**同じ大きさのひし形**（合流）でまとめる（「でなければ」が
    無いときは右はそのまま合流へ）。合わない枝を「[〜ではない]」と書かないのは「[触れたではない]」のような文に
    なるため（UML の [else] と同じ考え方）。
  - **くり返し**: 点線の枠は使わず、**ひし形の合流と戻る線**で描く。「ずっと」は、上のひし形（合流）→ 本体 →
    本体の下から左を回ってひし形の左のかどへ戻る線（出口が無い）。「〜回くり返す」「〜までくり返す」は、上のひし形が
    合流と分岐を兼ね、下へ続ける枝に「[それ以外]」、右から出てぬける枝に「[3回くり返した]」
    「[答え = 「おわり」]」を書く。ぬける線は戻る線の下を通って真ん中へ戻り、次の記号へ続く。
  - **送信**: 「〜を送る」「〜を送って待つ」（メッシュの合図も同じブロック）と、メッシュの値つきで送る
    （`meshV2_broadcastWithValue`）は、相手の向きがとがった五角形。相手が左右両側にいれば両側がとがる。
    「送って待つ」は記号の中の文で読む（待つための線は描かない）。合図を送るブロックは `model.js` の
    `SEND_OPCODES` に並べる。
  - **受信**: 「〜を受け取ったとき」で始まるスクリプトは、開始の黒丸の代わりに受信の記号（送り手の向きがへこんだ
    箱。中に「「〜」を受け取ったとき」）で始める。送り手が左右両側にいれば両側がへこむ。
  - **送信から受信への矢印**: 送信から、**ほかのスプライト・レーン**の同じ合図の受信へ矢印を引く。合図の名前は
    Scratch と同じく大文字と小文字を区別しない。矢印は送信の相手のいる側の辺から出て、受信の送り手のいる側の
    へこみへ入り、**両はしの記号のほかのどの記号の内側も通らない**。道すじは次の順に、ほかの記号を通らないものを選ぶ:
    1. まっすぐ横（受信のスクリプトは、まっすぐ引ける送信がいれば、その高さまで下げる。近いスプライトから選ぶ）
    2. 受け手の手前のすき間で曲げる
    3. 送り手の先のすき間で曲げる
    4. 図の下を回る（合図ごとに段を分け、そのぶん図が高くなる）

    すき間（スクリプトの間）を何本も通るときと、レーンの境目のすき間では、線を少しずつずらす。
    **同じスプライトの中の合図**には矢印を引かず、合図の名前（送信と受信の記号の中の文）で読む（スクリプトが
    横に並ぶので、矢印を引くとほかの記号を回りこむ長い線になるため）。相手の側へ寄せるため、スプライトの中の
    スクリプトは「左の相手とやりとりするもの → どちらでもないもの → 右の相手とやりとりするもの」の順に並べる
    （同じ寄せ方どうしは書いた順）。
  - スクリプトは横に並べる。答えにスクリプトが 1 つも無い（コメントだけなど）ときは図を出さない。
- **対応するブロック**: 順次・くり返し・もし・聞いて待つ・言う / 考える・待つ・変数（〜にする・〜ずつ変える）・
  メッセージ（送る・受け取ったとき）・メッシュ（センサー値）と、その中の値（答え・タイマー・比べる・かつ / または・
  つなぐ・乱数・数学の関数（「(…) の絶対値」）・「(…) の (1) 番目の文字」・触れた など）。数学の関数と「番目の文字」は、
  opcode と scratch-blocks の文言の名前（`OPERATORS_MATHOP`・`OPERATORS_LETTEROF`）が違ってテンプレートを引けないので、
  `labels.js` で文にする（式が入るときは「(x - y)の絶対値」のように ( ) で囲む）。ほかにも名前が違う「長さ」「四捨五入」
  「含まれる」「このクローンを削除する」「クローンを作る」は、`labels.js` の `MSG_NAMES` で Msg の名前を引く（▼ の「自分自身」も Msg の文言で書く）。▼ の値を持つブロックと、穴が 2 つ以上あるブロック（「1 層 手前に出す」「現在の 時」「ステージ の 背景 #」「ピッチ の効果を 50 にする」「(リスト) に (答え) が含まれる」「1 秒で どこかの場所 へ行く」など）は、`labels.js` の `TEMPLATE_ARGS` に、
  テンプレートの穴の順（ブロックの定義の `args0` の順）と、▼ の値 → Msg の名前を持つ。「回す」の向きの矢印（定義では画像）は「↻ 15 度回す」のように記号で書く。▼ のメニューの「どこかの場所」「ステージ」「次の背景」などは `MENU_MSG_NAMES` で引く。表がブロックの定義（scratch-blocks と、`lib/blocks.js` が入れる「(…) の (…)」・▼ のメニュー）とずれると、単体テスト（`activity-diagram.test.js`）が落ちる。自分で作ったブロックの引数は名前で書く。**対応していないブロック**は処理の箱に、ブロックの文（scratch-blocks の文言の
  テンプレート「背景を %1 にする」に値を入れたもの）を書く。**拡張機能のブロック**（甲子園・micro:bit など）は
  scratch-blocks の文言に無いので、VM が読みこんだ拡張機能の情報（`runtime._blockInfo` のブロックの JSON。パレットに
  出ているのと同じ、いまの言語の文と ▼ の項目）から書く（`extension-blocks.js`）。拡張機能の帽子のブロック（甲子園の
  「プレイヤー名を〜にして、ゲームサーバへ接続する」など）は開始の文にする。拡張機能はチャレンジを始めるときに
  読みこむので、読みこんだ・言語が変わったら図を描き直す（覚えておくキーに拡張機能の文を入れる）。
  文言が引けないときは opcode を書く。
- **▼ の値の書き方**: 組みこみと拡張機能でそろえる。
  - 値の穴に入る ▼（メッセージ・スプライトや音の名前、拡張機能のメニュー）は「」で囲む。拡張機能のメニューは、項目の文（いまの言語）を囲む
    （例「ピン P0 をデジタル出力 「ハイ」 にする」）。組みこみのブロックの、言葉で書くキー（「スペース」「上向き矢印」「どれかの」など。文字のキーは「a」と囲む）と
    「マウスのポインター」「端」「自分自身」は囲まない。
  - ブロック自身のフィールドの ▼（音や見た目の効果・数学の関数・甲子園の「ゴール の 座標」・Studuino のセンサーの名前など）は囲まない。
    ただし、帽子のブロックの、生徒が付けた名前（合図・背景）は囲む。
- **Ruby のメソッド**（`"10:3".split(":")[0]` など。`method-calls.js`）: 値を返すメソッドは、変換すると「メソッドのブロック」と、
  次のブロックの穴の「戻り値」に分かれる。図では 1 つの文にまとめ、メソッドのブロックだけの箱は出さない。
  - `split` は「〜を「:」で分けたもの」、その `[0]` は「〜を「:」で分けた0番目」（Ruby と同じく 0 から数える）、文字列を返すメソッドの値の `to_i` は
    「〜を数にした値」（ブロックは「切り下げ」だが、数にすることが伝わらないため）。右クリックして描く図では、変数などの `to_i` も、
    変換器が付ける注釈 `@ruby:method:to_i` で `.floor` と見分けて「〜を数にした値」と書く（`commentText`）。ほかのメソッドは Ruby の書き方（「〜.reverse」）で書く。
  - 「戻り値」は最後に動いたメソッドの値なので、まとめるのは**すぐ次のブロックだけが読むとき**（あとのブロックも同じ「戻り値」を読むなら、まとめない）。「〜までくり返す」の条件は、変換が
    本体の終わりにも同じ呼び出しを置くので、同じものがあるときだけ両方をまとめる。まとめられないときは、メソッドの箱と「戻り値」を書く。
  - ブロックを右クリックして描く図では、まとめたメソッドを読むブロックの文に、ワークスペースの文（「戻り値」としか出ない）を使わず、
    scratch-blocks の文言か拡張機能の情報から作る。
- **折り返し**: 箱の文は幅に合わせて折り返す（英語はできるだけ空白で切る）。空白の所で折り返したら、次の行を空白で始めない。
  画面の行（SVG の `tspan`）には、折り返しで落とした空白を、幅 0（字の大きさ 0）で行の終わりに残す（幅があると、真ん中寄せの行が左へずれる）。行の文字をつなげて読む道具（選択・コピー・読み上げ）で、英語の語が
  くっつかない（「the」「player」→「theplayer」）ようにするため（`layout.js` の `linesWithBreakSpaces`）。
- **スプライトが 2 つ以上**（`spriteCodes` がある）のときは、スプライトごとに名前（`code` の分は「ネコ」、ステージの
  プログラムは「ステージ」、ほかは `sprite` の名前）を上に書く。
- **練習相手**（`partner`）があるときは、「あなた」と相手の名前の**スイムレーン**にする。相手のレーンは、練習相手の
  定義（形は [`design.md` の「メッシュの練習相手」](design.md#メッシュの練習相手)）から描く:
  - ボタン `buttons: [{label, set, broadcast}]` → 開始「「〜」ボタンを押したとき」。
  - 自動の返事 `replies: [{onBroadcast, set, broadcast}]` → 受信「「〜」を受け取ったとき」（`onBroadcast` の合図）。
  - どちらも `set`（共有する変数を変える `{variable, value}`。複数なら配列）を「〈変数〉を〈値〉にする」の処理、
    `broadcast` を「「〜」を送る」の送信にし、`set` → `broadcast` の順に並べる。自動の返事は受信の記号で始まる。
  - `value` が `{fromVariable}` なら「(名前の値)」と書く（ja-Hira「(名前のあたい)」、en「(value of 名前)」）。
  - 定義は練習のパネルと同じ `normalizePartner` で読む（locale ごとの `{ja, 'ja-Hira', en}` も同じ選び方。キーが無ければ
    en → ja）。動かすときに使わない行（ラベルの無いボタン・名前の無い変数や `fromVariable`・何もしない返事）は描かない。
  - 定義が無い・描くものが無いときは自分のレーンだけ（見出しも描かない）。
- **大きさ**: 置き方は字の大きさ 12 の単位で作り、SVG は縦横の比のまま縮める。**縮めるのは、いちばん小さい字（11）が
  10px になるところ（`MIN_DIAGRAM_SCALE` = 10/11 ≒ 0.91）まで**（`diagramScaleFor`）。それより小さくすると読めないため。
  - 課題の全文: 図に使えるのは、縦は 60vh から課題の文の高さ（開いたときに測る。測れないうちは 2 行ぶんの 6.25rem）と
    余白・すき間・枠の 2.25rem を引いた残り、横はパネルの幅（`lesson-task-bar.jsx`）。下限まで縮めても入らないときは
    図を出さず、代わりに「図はヒントの 1 ページ目で見られます」の 1 行を出す（マウスで乗せて出すパネルは中を
    スクロールできないため）。1300×600 で課題の文が 2 行なら、図に使えるのは約 250px（置き方の高さで約 275 まで）。
    チャットの答えのような 8 ブロックほどの 1 本のスクリプトは入らず、案内の 1 行になる。
  - ヒントの 1 ページ目: 図のあるページは吹き出しを最大 30rem に広げ（分岐のある図が下限の大きさのまま横に入るように）、
    縦 `min(16rem, 100vh − 16rem)`・幅は吹き出しの幅まで縮める。下限まで縮めても入らないときは、図の枠の中を
    スクロールする。
- **代わりの文**: SVG に `<title>`（「アクティビティ図」）と、流れを文にした `<desc>`（`aria-describedby`）を付ける
  （`describeActivityModel`。例「このスプライトが押されたとき → 「4+3=?」と聞いて待つ → 答え = 7？（[答え = 7]: … / [それ以外]: …）」）。
  分岐の枝は図と同じガードで書き、送信・受信には矢印の相手（例「「あいさつ」を送る（受け取る: ロボ）」
  「「やあ」を受け取ったとき（送る: あなた）」）を書く。
  スクリーンリーダーでも流れがわかるように（「読んで作る」は図だけで指示するため）。

![課題の全文のアクティビティ図（1300×600）](screenshots/0207-lesson-task-full-text-activity-diagram-1300x600.png)

![練習相手があるときのスイムレーン（1300×600）](screenshots/0208-lesson-task-full-text-activity-diagram-swimlane-1300x600.png)

![ヒントの 1 ページ目のアクティビティ図（1300×600）](screenshots/0726-chat-l1-sequence-hint1-1300x600.png)

### アクティビティ図（ブロックを右クリックして描く）

コードエリアのブロックを**右クリック →「アクティビティ図」**（ja-Hira「アクティビティず」、en "Activity diagram"）で、
そのブロックのある**1 本のスクリプト**の図をパネルに描く。方針は [`design.md` の「アクティビティ図」](design.md#アクティビティ図)の
「描く」。レッスンモードでなくても使える（自分のプログラムを図にして読む練習に）。

- **メニューの項目**: scratch-blocks（Blockly）の `ContextMenuRegistry` に足す（id `smalrubyActivityDiagram`。
  上流の項目の下）。upstream のファイルは変えず、`gui.jsx` に常時マウントしたコンテナ（`containers/block-activity-diagram.jsx`）が
  登録する。**出さない**のは、パレット（フライアウト）のブロックと、どこにもつながっていない値のブロック（「x座標」だけ・
  「答え = 7」だけなど。流れが無い）。スクリプトの中の値のブロックを右クリックしたときは、そのスクリプトを描く。
- **図のもと**: VM の target のブロック。右クリックしたブロックから親をたどったいちばん上のブロックと、そこから
  next・入力でたどれるブロックだけを使う（ほかのスクリプトは描かない。`script-diagram.js`）。描き方（記号・置き方・
  代わりの文）は上の「アクティビティ図（答えから描く）」と同じ部品（`model.js` / `layout.js` / `lesson-activity-diagram`）。
  見出し（レーン・スプライトの名前）は描かず、パネルの見出しに「アクティビティ図（スプライトの名前）」と書く。
- **図にできないもの**:
  - 帽子の無いスクリプト（つながっているだけのブロック）は、開始の黒丸から描く。
  - 対応していないブロックは処理の箱に、**ワークスペースに出ているブロックの文**（Blockly の `toString()`。
    拡張機能のブロックの文も出る）を書く。そのスプライトを選んでいないときは、答えから描く図と同じく scratch-blocks の
    文言のテンプレート、それも無ければ opcode。
  - 拡張機能の「〜とき」のように opcode で分からない帽子は、上につながらない形（`previousConnection` も
    `outputConnection` も無い）なら開始の文にする。
  - 自分で作ったブロック: 定義は開始「ジャンプ (高さ)の定義」、呼び出しは「ジャンプ 10」（穴に入っている値）。
  - スクリプトを消した・ほかのプロジェクトを読んだなどでブロックが無くなったら、「このスクリプトはなくなりました。
    ブロックを右クリックして、もう一度開いてください。」を出す。
- **描き直し**: 開いている間は、ブロックを変えると図も変わる（VM の `PROJECT_CHANGED` を 150ms まとめて読み直す）。
  右クリックしたブロックをほかのスクリプトにつなぐと、つないだ先のスクリプトを描く。パネルの下に
  「ブロックを変えると、図も変わります。」を出す。開いたまま別のブロックを右クリックすると、そのスクリプトに替わる
  （位置はそのまま）。
- **GA**: 開くたびに `lessons` の `activity_diagram_open` を送る（下の「GA の計測」）。
- **パネル**: モーダルにしない（後ろのブロックと見くらべながら直せるように）。開くと右上（メニューバーの下・ステージの上）に
  出て、見出しをつかんで動かせる（`react-draggable`、画面の外へは出ない）。×か Esc で閉じる。幅は図に合わせ（16〜40rem）、
  高さは画面の高さ − 4.5rem まで。それより大きい図はパネルの中をスクロールする（字は答えから描く図と同じく下限
  `MIN_DIAGRAM_SCALE` より小さくしない）。1300×600 でチャットの答えくらいのスクリプト（くり返しと分岐と送る）は
  スクロールなしで入る。重なりはメニューバー・モーダルより下（485）。本文は白（後ろが透けない）。

| data-testid | 要素 | 説明 |
|------------|------|------|
| `block-activity-diagram` | div | パネル全体（開いているときだけある） |
| `block-activity-diagram-title` | span | 見出し「アクティビティ図（スプライトの名前）」（ドラッグの取っ手のヘッダーの中） |
| `block-activity-diagram-close` | button | 閉じる（×） |
| `block-activity-diagram-body` | div | 図（`lesson-activity-diagram`）の入れ物 |
| `block-activity-diagram-gone` | p | スクリプトが無くなったときの文 |

![ブロックを右クリックしたメニューの「アクティビティ図」（1300×600）](screenshots/0801-block-activity-diagram-menu-1300x600.png)

![右クリックしたスクリプトのアクティビティ図のパネル（1300×600）](screenshots/0802-block-activity-diagram-popup-1300x600.png)

### 吹き出しの共通の土台

吹き出し・ツールチップ・はじめての案内の**見た目**（枠・角丸・影・しっぽの向きと位置・色・閉じるボタン・ボタン・文字）は
`components/balloon/` にまとめてある。**いつ出すか・どこに置くか・中身**は使う側が持つ。

| 部品 | 役割 |
|---|---|
| `balloon.jsx`（`Balloon`） | 吹き出しの枠。`variant` = `callout`（色で塗った小さな案内）/ `panel`（白地に色の枠、中に操作を持つ）、`color` = `blue` / `green`、`arrowSide` = 吹き出しが指す場所のどちら側にあるか（`bottom` なら上の辺にしっぽ。`null` でしっぽなし）、`arrowStyle` = しっぽの辺に沿った位置（`{left}` / `{top}`。無ければ真ん中）。ref と残りの props（`data-testid`・`role`・`style`・`onClick` など）はそのまま根の要素に渡す |
| `balloon-header.jsx`（`BalloonHeader`） | panel のヘッダー（色の帯 + 見出し + 閉じる） |
| `balloon-close-button.jsx`（`BalloonCloseButton`） | 閉じる（×）。色の上に置く半透明の丸 |
| `balloon-button.jsx`（`BalloonButton`） | 吹き出しの中のボタン。`primary` は塗り、そうでなければ枠だけ |
| `balloon-tokens.css` | 色・角丸・影・文字・しっぽ・ボタンの変数。`Balloon` を使わない部品もこれを `@import` してそろえる |

しっぽは `position: absolute` なので、使う側は吹き出しに `position`（relative / absolute / fixed）を付ける。

| 使っているところ | 形 |
|---|---|
| ヒントの吹き出し（`lesson-hint/`） | `panel` + `BalloonHeader` + `BalloonButton`。置き方は `computeHintPlacement`（`position: fixed`） |
| ウェルカムバルーン（`welcome-tooltip/`。`docs/welcome/`） | 青の `callout` + `BalloonCloseButton`、しっぽは右 |
| クラス管理のツールチップ（`classroom-tutorial/`。`docs/tutorial/`） | 画面の真ん中のカードで吹き出しとは形が違うので `Balloon` は使わず、`balloon-tokens.css`（白地・角丸・影・文字色）と `BalloonButton`（OK）だけを使う |

### 名前の札（「ガイド」）

画面の部分の名前（ヒントの文と同じ呼び方。Scratch Wiki の名前・`design.md`）を、部分を囲む枠と札で重ねて出す。「音タブを押して」が通じない子が、
名前と場所を結びつけられるようにする。

- **出す部分**: 課題バー・ヒント（課題バーの「ヒント」）・コードタブ・コスチュームタブ・音タブ・ルビータブ・緑の旗・停止ボタン・
  ブロックパレット・スクリプトエリア・ステージ・スプライトペイン・背景（9 つの部分。タブは 4 つ、緑の旗と停止ボタンは 2 つの札）。
  スプライトペインの札は「スプライトペイン（スプライトをえらぶところ）」と短い説明を付ける（クイズの問いは名前だけ）。
  部分の探し方はヒントの吹き出しと同じ（`findHintTargetRect`）で、いまの画面に無い部分（コスチュームタブを開いているときの
  ブロックパレットなど）は出さない。ルビータブは 4 つめのタブ（SP はサイドレールの `mobile-side-rail-ruby`）。
- **置き方**（`lib/lessons/part-names.js` の `computePartNameLayout`。純粋関数）: 小さな部分（ボタン・タブ）は札をすぐ下
  （入らなければ横）に、広い部分は中の左上に置く。札が画面の外にはみ出さず、札どうし・小さな部分（自分の部分も）・ヒントの
  吹き出し・練習相手のパネルに重ならない置き場所を、部分に近いものから選ぶ。部分が動く（タブの切りかえ・画面の
  大きさの変化）のに合わせて 0.5 秒ごとに置き直す。重ならない置き場所が無い札は、重なりのいちばん小さい所に出す。
  - **課題バーの文とメニューバーには、札をかけない**（`keepClear`）: かかる札は、ほかの重ならない所に置き、置き場所が無ければ
    **出さない**（囲む枠は残る）。課題の文が隠れると読めず、文を押すつもりで札を押すとタブが開くため。メニューバーは札より上の
    層なので、かかった札は半分だけ見える。例: 「タブをめぐろう」では、ヒントの吹き出しがタブのすぐ下に出るページで、
    コードタブ・コスチュームタブ・音タブの札が出ない。
  - **タブの札は、しっぽが自分のタブを指せるときだけ出す**（`PART_NAMES` の `mustPoint`）: 吹き出しをよけて横へずれ、しっぽが
    自分のタブの幅の外に出る札は**出さない**（囲む枠は残る）。タブはとなり合うので、ずれた札は、となりのタブの名前に見えるため。
    例: 「タブをめぐろう」のヒント 1〜5 のルビータブ（日本語タブの下に出ていた）。
  - **スマホ**（サイドレールがある画面）: レールは札より上の層なので、札はレールの右に置く。レールの中の部分（タブ・緑の旗・
    スプライト）の札は、ボタンの真横にだけ置いてしっぽで指す（縦にずらすと、隣のボタンを指すため）。重ならない置き場所が
    無い札と、見えていない小さな部分（横に動かした課題バーの「ヒント」・スマホの画面に無い停止ボタン）の札は出さない。スプライトペインの札は、一覧が閉じているあいだは
    レールの「スプライト」を指し、長いので縦向きでは折り返す。
- **小さな部分の札は吹き出し**（タブ・緑の旗・停止ボタン・ヒント）: 札は部分の外にあるので、札だけを見ると押す場所が
  わからない（授業で、札「コードタブ」を押して何も起きなかった子がいた）。そこで、札にしっぽを付けて部分の真ん中を指す。
  しっぽの辺は札を置いた側で決まる（下に置けば上の辺、左に置けば右の辺。`computePartNameLayout` が返す `arrow`）。
  しっぽが入るよう、部分とのすき間は広い部分より広い（10px）。さらに、**札を押すと部分を押したことにする**
  （`clickPartNameTarget`。探し方は `findHintTargetRect` と同じ候補で、緑の旗・停止ボタンは絵を包むボタン、タブはタブそのものを押す）。
  「ガイド」で出したときは、押したあとに札を消す。キーボードで操作するのは部分そのもので、札はフォーカスを取らない（`aria-hidden`）。
- **出し方**: 課題バーの「ガイド」（「ヒント」の左。en は "Guide"）で出し、**6 秒たつか、どこかを押すか、
  Esc で消える**。もう一度「ガイド」を押しても消える。押した操作はそのまま下の部品に届く。
- **「ガイド」のボタン**: 大きさ・字・枠は「ヒント」と同じ（`lesson-task-bar.css` の `.button`。字は `$font-size-small`・
  上下の余白は `$space-small`）。字の左に目のアイコンを付け、札を出しているときは開いた目と白地（`aria-pressed="true"`）、
  隠しているときは斜めの線で消した目（`aria-pressed="false"`）にして、出し入れの状態がわかるようにする。
- **最初から出す**: レッスンの `showPartNames: true` なら、チャレンジを開いたときから出したままにする（時間でも
  押しても消えない。「ガイド」で消せ、もう一度押すと出したままにもどる）。枠と広い部分の札は `pointer-events: none` なので、
  出したままでもブロックのドラッグやクリックを邪魔しない（小さな部分の札は押せるが、押すと部分を押したことになる）。
- 層はヒントの吹き出し・課題バーの全文のパネルより下（吹き出しを読みながら操作するため）。課題バーの帯そのものには層が無いので、
  課題の文は上の `keepClear` で守る。

### どこでしょう？のクイズ（`partQuiz`）

レッスン 0 の最初（0-1）。「「ブロックパレット」はどこ？ クリックしよう」と聞き、生徒が画面の部分を
クリックして答える。知らなくてよい入口で、まちがえると答えの場所が光るので、答えながら名前を覚える（ふりかえりではない）。
レッスン 0 は名前の札を最初から出すレッスンだが、最初のチャレンジがこのクイズなので、始めたときに札は出ない（下）。

- **問い**: チャレンジの `partQuiz.questions`（名前の札の `label`。問いに出す名前は Scratch Wiki の名前で、クイズの文言
  `gui.lessonPartQuiz.part.<label>` に持つ。0-1 は `palette` / `codeArea` / `soundsTab` / `greenFlag` /
  `spriteList` の 5 問・固定。9 つの名前から、レッスン 0 で手で操作した場所をえらんだ）。並び順に 1 問ずつ聞く。
- **判定**: クリックした点が、問いの部分の矩形（`findHintTargetRect`。ヒントの吹き出し・名前の札と同じ探し方）の中か
  （`lib/lessons/part-quiz.js` の `isPartQuizAnswer`。純粋関数）。正しければ「せいかい！」と出して次の問いへ。まちがえたら
  「ちがうよ。光っているところを見て、もう一度」と出し、正しい場所を 2.5 秒光らせる（`PART_QUIZ_REVEAL_MS`。動きを減らす設定では
  点滅しない）。同じ問いをやり直す（数は減らない）。全部答えたら「5 問ぜんぶ せいかい！」。
- **できた**: 正しく答えた数は Redux（`lessonMode.partQuizSolved`。`solvePartQuiz(challengeId, index)` で、いまの問いのときだけ 1 つ
  増える。チャレンジを開くたびに 0）に持ち、goal の `partQuiz`（`count: 5`）が「できた」を決める。
- **クリックを奪う**: クイズのあいだは画面全体に透明な受け皿（`lesson-part-quiz-catcher`）を重ね、`pointerdown` / `mousedown` /
  `click` / `contextmenu` を下へ届けない（答えのクリックでブロック・タブ・旗が動かない）。受け皿は、小さくしたヒントの札（460）・
  「できた！」（480）・ヒントの吹き出し（490）・クイズのあいだの課題バー（460。`LessonTaskBar` の `overQuiz`）より下の層（459）
  なので、それらは押せる。全部答えたら外す。スマホのサイドレールは受け皿より上の層（9200）なので、レールの中のクリックは
  document で先に受けて答え合わせをし、レールには届けない（タブは切りかわらない。☰ だけは押せる）。まちがえてレールの中を
  光らせる枠は、レールの上の層に出す。
- **スマホでの答えの場所**: 「スプライトペイン」は、一覧が閉じているのでサイドレールの「スプライト」（`HINT_TARGETS.SPRITE_LIST`。
  ヒントの吹き出しも、その右に出て同じボタンをしっぽで指す。幅 320px では右に入らないので、しっぽ無しで上に出る）。縦向きで画面の右の端に少ししか見えない部分（スクリプトエリア）は、端から 44px までを
  正解にする（`partQuizAnswerRect`）。
- **問いの札**: コードエリアの下のほう（真ん中）に出す（パレット・タブ・旗・スプライトリストを隠さない。1300×600 で問いの文と
  結果が見える）。ヒントの 1 ページ目はこの札を指す（`HINT_TARGETS.PART_QUIZ`）。スマホではコードエリアが右に寄っている・
  画面の外まで続くので、札の幅を測り、画面の右の端とサイドレールから 16px 内側に収める（`partQuizPanelPlace`）。
- クイズのチャレンジでは、名前の札（`showPartNames` のレッスンでも）と課題バーの「ガイド」を出さない（答えが見えてしまう）。
- **何行目でしょう？**（Ruby のコースの「読む」段）: 問いを `{rubyLine, name}`（行の番号と、聞くブロックの名前の message
  descriptor。文言は `gui.lessons.challenge.<id>.quiz<n>`）にすると、「「10 歩動かす」は何行目？ ルビータブのエディタで、その行を
  クリックしよう」と聞き、エディタの行をクリックして答える（題は「何行目でしょう？ 1 / 3」）。行の文の外（行番号・行の終わりのうしろ・
  ふりがなモードで行の上に出る読み）を押しても、その行にする（`lib/lessons/hint-targets.js` の `findRubyLineAtPoint`。受け皿が上に
  重なるので、Monaco の当たり判定ではなく行の位置から求める）。まちがえたら正しい行ぜんたいを光らせる（`findRubyLineRowRect`）。
  問いの札は右の列（スプライトの一覧）の下に、列の幅に収めて出す（`partQuizPanelPlace`）。エディタの下に出すと札が行を覆い、
  1300×600 のふりがなモードでは答えの行がいちばん下までスクロールしても隠れたため。ステージの小サイズでは
  スプライトの一覧だけでは狭い（200px 未満）ので、となりの背景の列まで合わせた幅（約 240px）に出す（`partQuizSideRect`。
  スマホは合わせない）。それでも狭い・右の列が無いときはエディタの下のほうに出す。
  ヒントの吹き出しは、問いの札にも行の番号にもかからないエディタの右下に置く（上の「ヒントの吹き出し」）。
  受け皿が受けたホイールはエディタのスクロールに渡す（`scrollRubyEditorBy`。ふりがなモードでは
  プログラムがエディタに収まらず、下のほうの行が見えないことがあるため）。まちがえたとき、正しい行が見えていないか問いの札に隠れて
  いたら、その行をエディタの真ん中に出してから光らせる（`revealRubyLine`。自分でスクロールしなくても答えられるように）。
  真ん中が札に隠れるときは、札に隠れていない所の真ん中に出す。札は「ちがうよ」の文が出ると高くなるので、出たあとの札を測る。
  行の番号は、ルビータブがブロックから作る Ruby（version 2）の行なので、始めのプログラムがそのとおりの行で出ることを
  `ruby-course.test.js` が往復の変換で確かめる。
- **何行目でしょう？のスマホの画面**: 受け皿が上に重なり、画面の部品を自分で動かせないので、プログラムが見えるように画面を空ける。
  - 命令一覧（重なる引き出し）は、答えているあいだ出さない（`isCommandListShown`・`isAskingRubyLine`）。ブラウザが覚えている
    開け閉め（`smalruby:commandListOpen`）は書きかえず、全部答えたら元にもどる。スマホのほか、iPad の縦向き（768×1024）のように
    エディタが狭くて一覧が重なる画面でも同じ。一覧がエディタの横に並ぶ画面（820×1180・1024×768・PC）では出したままにする。
  - スプライトの一覧を開いたまま問いが始まったら、一覧を閉じる（`mobile-gui.jsx`）。
  - 指でエディタを縦に動かせる。指のタッチは、はなしたときに答え合わせし、10px より動かしたらスクロールにして答えにしない。
    マウスは、押したときに答え合わせする。最後の行に答えると受け皿が外れるので、その押しのつづきの click は止める
    （もどってきた命令一覧に当たると、命令がプログラムに入るため）。
  - 横向き（幅 950px 以下で高さ 500px 以下）では、問いの札の余白と文を小さくして、札の上に行を 3 行ほど残す（`.line-panel`）。
  - 小さくしたヒントの札は「ヒント n/N」だけにし、画面の右の端・課題バーのすぐ下（ツールバーの上）に置く。問いの札とプログラムに
    重ならない（ツールバーは、このあいだ押せないので覆ってよい）。
- **レッスンを飛ばす**（`partQuiz.offerLessonSkip: true`）: 1 回もまちがえずに全部答えたら、その「できた！」に
  「1 回もまちがえずに全問正解！ …レッスン 1 へ進んでもいいよ」の行と「レッスン 1 へ進む」を足し、主ボタンを
  「続けてレッスン 0 をやる」にする（動きは「次のチャレンジへ」と同じ）。まちがえたかは Redux の
  `lessonMode.partQuizMissed`（クイズの `onMiss` → `missPartQuiz(challengeId)`。チャレンジを開くたびに false）。
  出すかどうかは `lib/lessons/lesson-progress.js` の `lessonSkipOffer`（純粋関数）が決める。出さないのは、
  その「できた」で記録が増えていない（前にもできていた）・まちがえた・レッスンがもう全部できている・参加している課題で先生が
  レッスン 0 のチャレンジを必須（★）にしている・後ろにまだ全部はできていないレッスンが無いとき。「課題クリア！」の
  ときも出さない（そちらが先）。「レッスン 1 へ進む」は、次のまだ全部はできていないレッスンの、まだできていない最初の
  チャレンジをすぐ始める（レッスン表は開かない。課題から開いていて、そのチャレンジも課題のものなら課題から開いたまま）。
  飛ばしたチャレンジは「できた」にしない（記録は変えない）。

### じゅんびチェック（`readinessCheck`）

コースの最初に、そのコースの土台（`baseChallenges`）ができているかを確かめるチャレンジ（方針は
[`design.md` の「じゅんびチェック」](design.md#じゅんびチェックコースの土台を確かめる)）。いまは「チャットをつくろう」・
「自動でセンサーとモーターでうごかそう」・「スモウルビー甲子園にちょうせん」・「スモウルビー甲子園にちょうせん（Ruby）」の
レッスン 0 にある（上の、それぞれのコースのチャレンジの節）。

- **問いのパネル**: コードエリアの上に 1 問ずつ出す（`components/lesson-readiness-check/lesson-readiness-check.jsx`・
  document.body への portal。クリックは止めない。ルビー・日本語のタブのツールバーの開くメニュー（`⋯`・スプライトの候補）は、
  開いているあいだパネルより手前に出る）。上に問いのブロックの絵（ヒントの吹き出しと同じ `LessonHintBlocks`。Ruby は
  `rubyToBlocksXml` で XML にするだけで、作品には入れない）、下にふりかえりのクイズと同じ 3 択（`LessonCompletedQuiz` の
  `oneTry`。見出しは「じゅんびチェック n / 4」）。
- **パネルの置き場所**（`lesson-readiness-check.jsx` の `placeOf`）:
  - 左右の真ん中は、コードエリア（ルビー・日本語のタブではエディタ）の真ん中。画面の左右に 1rem の余白を残して中に収め、
    スマホのサイドレールも隠さない。幅は 36rem で、入らない画面では縮める。
  - 上は、コードエリアかエディタの上の端の 12px 下。エディタはツールバー（日本語のタブでは言語の名前の帯も）の下にあるので、
    パネルを出したままツールバーのボタンを押せる。高さはその下の端までで、入りきらない問いはパネルの中を送って読む。
  - コスチューム・音のタブでは、画面の左右の真ん中で、タブの並びの 12px 下から出す（レッスン中は課題バーの分だけタブが
    下がるので、測る）。パネルを出したままほかのタブへ移れる。タブがサイドレールにあるスマホでは、上の端は 100px。
  - タブを切りかえたとき・画面の大きさが変わったときと、300ms ごとに測りなおす（答えの途中は変わらない。最後の問いのあとは測らない）。
  - 幅 663px 以下では 2 つのスクリプトの絵を半分ずつの幅に描き（0.55 倍までは縮め、入らない分は枠の中を横にスクロールする。パネルの幅が変わったら描き直す）、結果の文が
    細長くなるときは「次の問いへ」を下の行に送る。
- **「先にじゅんびチェックをする？」のスマホでの置き場所**（`lib/lessons/readiness-placement.js`）: サイドレールの右の
  使える範囲（「できた！」と同じ `hintViewport`）の真ん中（最大 416px・端から 8px 内側）で、課題バーのすぐ下に置く
  （入りきらない分は中を縦にスクロールする）。サイドレールの無い画面の場所は変わらない。
- **拡張機能のブロックを使う問い**: チャレンジの `setup.extensions` にその拡張機能を書く。読み込んでいないとブロックの定義が無く、
  絵が出ない（パネルは setup が済んでから開くので、書いておけば間に合う）。ヒントの `blocks` も同じ（生徒が自分で足す拡張機能は、
  goal の `extension` に書いてあるので要らない）。書き忘れは `courses.test.js` が見つける。
- **1 回めだけ**: 選んだら選びなおせない。まちがえたら、その場で正しい選択肢に ○ を付け、「はずれ。正しい答えは n」と解説を出す。
  答えたら「次の問いへ」（最後は「結果を見る」）で進む。最後まで進むと goal の `readinessCheck`（`count: 4`）を満たし、
  パネルを閉じて「できた！」に結果を出す。
- **答えたあとのスクロール**: ブロックの絵が高くて「次の問いへ」（「結果を見る」）や解説がパネルの下に隠れるときは、答えるとパネルの中を
  スクロールして見せる（解説まで入りきらないときはボタンを優先。動きを減らす設定ではすぐに動かす）。次の問いへ進むと上へ戻す。
  全部見えているときは動かさない。
- **帯の題**: 全部 1 回で正解なら、ほかのレッスンと同じ「🏆 レッスン 0 ぜんぶできた！」（お祝いのオレンジ）。まちがえた問いが
  あるときは、🏆・「ぜんぶできた！」・レッスン名の行と進み具合の丸（`lesson-completed-toast-dots`）を出さず、「📝 じゅんびチェック おわり」（「できた！」と同じ青）にして、下の
  正解の数と「おすすめ」を主にする（生徒が 🏆 を見て、おすすめを読まずに先へ進まないように）。課題クリアのときは「課題クリア！」が
  優先。進み具合（レッスン 0 は数に入らない）とおすすめの出し方は変わらない。
- **結果**（「できた！」の中）: 全部 1 回で正解なら「じゅんび OK！」。ほかは「n / 4 問 正解」と、まちがえた問いのチャレンジを
  「おすすめ」として並べる（コースの名前とレッスン・番号も添える。押すと「できた！」を閉じてそのチャレンジを始める。課題の流れの
  中（課題・おさらいのチャレンジ）なら、課題に入っているものは課題から、課題の外のものは「おさらい」として開く。下の「課題の
  「おさらい（課題の外）」」）。
- **ボタンの行は帯の下に固定**: まちがいが多い（おすすめが 3〜4 つ）と、1300×600 では帯が画面の下まで伸び、中がスクロールする。
  そのときも「次のレッスンへ」「もう少し見る」の行は帯の下に固定し、結果・おすすめ・関連する教材だけをスクロールする
  （まちがえた生徒が、帯の閉じ方・次への進み方を探して止まらないように）。クイズのある「できた！」も同じ。帯が伸びないときの見た目は変わらない。
  Tab でたどるときは、行の高さ（ボタン 1 段）を空けてスクロールするので（`scroll-padding-bottom`）、フォーカスのある要素が行の後ろに隠れない。
- **「おすすめ」の印**: レッスン表のカードの右下に「おすすめ」（「次はこれ！」もあるときはその左）。どれかのコースで
  「おすすめ」のチャレンジに付ける（`recommendedChallengeIds`）。あとでその問いに正しく答えなおすか、そのチャレンジが「できた」に
  なったら消える（`markChallengeCompleted` が記録に `clearedAt` を入れる）。チェックをやりなおすと、答えた問いから上書きする。
- **「先にじゅんびチェックをする？」**: じゅんびチェックのあるコースのレッスン 1 の最初のチャレンジ（チャット・計測と制御の 1-1）を、はじめて
  開いたときに 1 回だけ聞く（`readinessOffer`。もう聞いた・チェックの問いに 1 つでも答えたときは聞かない）。クラスの課題から
  開いたときも聞く（じゅんびチェックは課題の「おさらい」にいつも出ていて、「課題にもどる」で 1-1 にもどれるため）。そのときは
  チェックを「おさらい」として開く（課題に入っていれば課題から）。
  「じゅんびチェックをする」でチェックを始め、「このまま始める」で閉じる。答えないまま課題ができたときも閉じる（「できた！」の帯に重なるため）。聞いたらすぐ覚える（`markReadinessOffered`）。
- **記録**: localStorage の `smalruby:lessonReadiness`（`lib/lessons/readiness.js`。読み書きの失敗では落ちない）。
  本人の確認で「消す」（`clearProgress`）を選ぶと、レッスンの記録といっしょに消し、消した日時（いちばん外の `clearedAt`。
  答えの `clearedAt` とは別）を書く。画面の記録（Redux）は localStorage の写しで、答える・「聞いた」印を付ける・チャレンジが
  「できた」になる・レッスン表を開くときに、localStorage の最新と合わせる（`mergeReadiness`）。同じ問いは新しい答え、「聞いた」印は
  早い日時を残し、相手の `clearedAt` がこちらより新しければ、写しのそれより前の答えと印を落とす（開いたままの別のタブが、
  消した前の人の「おすすめ」を書き戻さないため）。
- **クラスへ送る結果**: クラスのレッスンの課題では、進み具合といっしょに結果（`readiness: {checkedAt, missing}`）を送る
  （`readinessPayloadOf`・`lib/lessons/lesson-progress-sync.js`）。先生の「進み具合」の表に小さく出すだけで、できた数・課題クリア・
  得点・CSV には使わない（[`docs/classroom/screens/README.md` の「先生: 「進み具合」タブ」](../classroom/screens/teacher-lesson-progress.md#進み具合のタブ)）。
  - 送るのは、課題のコースにじゅんびチェックがあり、**全部の問いに答えた**とき（途中までの答えでは「じゅんび ✓」に見えてしまうので
    送らない）。
  - `missing` は `readinessResult` の `recommendedIds`（1 回めにまちがえ、そのあと正しく答えなおしても「できた」にもしていない
    土台のチャレンジ。`baseChallenges` の並び・20 件まで）。`checkedAt` は一番新しい答えの日時。
  - ほかの進み具合と同じ本人の確認に従う: 答えた日時が本人の確認の答え（`decidedAt`）より後の答えだけを使う。じゅんびチェックの
    チャレンジを本人の確認で「わたしの記録です」にした（課題にじゅんびチェックが入っている）ときは、その前の答えも使う。
  - 結果が変わったとき（答えなおした・「おすすめ」のチャレンジができた）に送る。最後に送れたものと同じなら送らない。

ほかの画面（課題の「おさらい」・先生の表）から使う関数（どれも純粋関数・`lib/lessons/readiness.js`）:

| 関数 | 返すもの |
|------|---------|
| `readinessResult(course, readiness)` | `{total, answeredCount, correctIds, wrongIds, recommendedIds, allCorrect}`。`wrongIds` はまちがえた問いの土台のチャレンジ（あとでできたものも入る）、`recommendedIds` はそのうちまだ「おすすめ」のもの |
| `recommendedChallenges(course, readiness)` | 「おすすめ」のチャレンジ（`findChallenge` の結果 `{course, lesson, challenge}` の配列。`baseChallenges` の並び） |
| `recommendedChallengeIds(readiness)` | どれかのコースで「おすすめ」のチャレンジ id |
| `readinessOffer({challengeId, readiness})` | 「先にじゅんびチェックをする？」を聞くなら `{courseId, checkChallengeId}`、聞かないなら null |
| `assignmentReviewChallenges(lesson, readiness)` | 課題の「おさらい（課題の外）」に出すチャレンジ（課題のコースのじゅんびチェックと、いまの「おすすめ」。課題に入っているものは外す。じゅんびチェックの無いコースでは `[]`） |
| `challengeOpenContext(lesson, challengeId, inAssignmentFlow)` | 課題の流れの中で開くときの `{fromAssignment, fromReview}`（課題のチャレンジなら課題から、課題の外なら「おさらい」。流れの外ではどちらも false） |
| `reviewReturnTarget(lesson, progress, lastAssignmentChallengeId)` | 「課題にもどる」の行き先。`{challengeId}`（おさらいの前の課題のチャレンジが、まだ課題にあってできていない）か `{libraryAfterId}`（課題だけのレッスン表） |
| `courseReadinessCheck(course)`（`courses.js`） | コースのじゅんびチェックのチャレンジ（無ければ null） |

| data-testid | 要素 | 説明 |
|------------|------|------|
| `lesson-readiness-check` | div | 問いのパネル（`data-index` = いまの問いの番号、`data-base-challenge-id` = 土台のチャレンジ）。中の 3 択は `lesson-quiz` / `lesson-quiz-choice` / `lesson-quiz-result` / `lesson-quiz-explanation` |
| `lesson-readiness-check-blocks` | div | 問いのブロックの絵 |
| `lesson-readiness-check-next` | button | 「次の問いへ」/「結果を見る」（`data-last`）。答えたあとだけある |
| `lesson-readiness-result` | div | 「できた！」の中の結果（`data-all-correct`） |
| `lesson-readiness-result-ok` / `lesson-readiness-result-score` | div | 「じゅんび OK！」/「n / 4 問 正解」 |
| `lesson-readiness-recommended` | button | 「おすすめ」のチャレンジ（`data-challenge-id`） |
| `lessons-library-challenge-recommended` | span | レッスン表のカードの「おすすめ」（カードの `data-recommended` も `true`） |
| `lesson-readiness-offer` / `-yes` / `-skip` | div / button | 「先にじゅんびチェックをする？」と、その 2 つのボタン |

![チャットをつくろう のじゅんびチェック（まちがえて、正しい答えと解説が出たところ・1300×600）](screenshots/0735-chat-readiness-check-wrong-1300x600.png)

![サイドレールの右に収めたじゅんびチェック（SP 縦・375×667）](screenshots/0739-chat-readiness-check-wrong-375x667.png)

![じゅんびチェックの結果（2 問まちがえて「おすすめ」が出たところ・1300×600）](screenshots/0736-chat-readiness-result-recommended-1300x600.png)

#### 課題の「おさらい（課題の外）」

クラスの課題がチャレンジを絞っているとき、生徒が課題の外の土台のチャレンジへ行けるようにする（方針は
[`design.md` の「じゅんびチェック」](design.md#じゅんびチェックコースの土台を確かめる)）。先生がこれを止める設定は無い（まず授業で様子を見る）。

- **レッスン表**: 課題だけのレッスン表（「はじめる」「レッスンを続ける」・課題に参加中のメニューの「レッスン」で開いたとき）の、課題のチャレンジのあとに
  「おさらい（課題の外）」の区切り（点線の枠）を出す。中は、課題のコースのじゅんびチェック（いつも出す）と、そのチェックで
  いま「おすすめ」のチャレンジだけ（`assignmentReviewChallenges`。ほかのコースのチャレンジもある）。課題に入っているものは
  課題のほうに出るので外す。じゅんびチェックの無いコース（きょうからプログラマー）の課題では出さない。検索中は名前で絞る。
  課題に参加していないときにメニューの「レッスン」から開いた（コース全体の）レッスン表には出さない。
- **開く**: 区切りのカードを押すと「おさらい」として開く（`startChallenge(id, {fromReview: true})`）。課題バーの課題の帯の
  かわりに「おさらい中 — 課題の数には入らない」と［課題にもどる］を出す。
- **課題の数に入れない**: 課題の帯・課題クリア・クラスへ送る「できた」は、課題のチャレンジだけで数える（いままでどおり）。
  おさらいで「できた」になったものは端末の記録に残るので、あとの課題に入っていれば、いままでどおり引き継げる。
- **課題にもどる**: おさらいの前にやっていた課題のチャレンジ（`lastAssignmentChallengeId`）が、まだ課題にあってできていなければ
  開きなおす。ほかは課題だけのレッスン表を開く（そのチャレンジの次から「次はこれ！」・`reviewReturnTarget`）。おさらいの
  「ほかのチャレンジへ」と「できた！」の「次のチャレンジ」も、課題だけのレッスン表を開く。
- **クラスへ送る**: おさらいのチャレンジを開いているあいだは、current に `review: true` を付けて送る
  （`{challengeId, openedAt, review: true}`。本人の確認など、進み具合を送る決まりはいままでどおり）。サーバーは課題の外でも
  current に残すので、先生の表で「おさらい中」と分かる。課題のチャレンジにもどったら、ふつうの current を送る。

![課題の「おさらい（課題の外）」（じゅんびチェックとおすすめ・1300×600）](screenshots/0737-chat-assignment-review-1300x600.png)

![おさらいのチャレンジの課題バー（「おさらい中」と［課題にもどる］・1300×600）](screenshots/0738-chat-review-task-bar-1300x600.png)

### data-testid

| data-testid | 要素 | 説明 |
|------------|------|------|
| `lesson-task-bar` | div | 課題バー全体（レッスンモードのときだけある） |
| `lesson-task-bar-position` | span | 「何個め / レッスンの中の数」（例: 「3 / 4」。en は "3 of 4"） |
| `lesson-task-bar-read-diagram` | span | 「読んで作る」の印（チャレンジの `mode` が `'readDiagram'` のときだけ） |
| `lesson-task-bar-task` | button | 課題の 1 行（長いときは省略記号）。タップ・キーボードで全文のパネルを開閉する（`aria-expanded` / `aria-controls`） |
| `lesson-task-bar-full-text` | div | 課題の全文のパネル（マウスを乗せているあいだ・タップで開いているあいだだけある） |
| `lesson-task-bar-full-text-text` | p | パネルの課題の文（改行つき） |
| `lesson-task-bar-full-text-image` | img | パネルの画像（チャレンジに `image` があるときだけ） |
| `lesson-task-bar-full-text-diagram` | div | パネルのアクティビティ図（チャレンジの `activityDiagram` が true のときだけ。文の下） |
| `lesson-task-bar-full-text-diagram-note` | p | 図が大きくて全文に入らないときの「図はヒントの 1 ページ目で見られます」（図の代わり） |
| `lesson-activity-diagram` | svg | アクティビティ図の SVG（全文のパネルとヒントの 1 ページ目）。記号は `[data-shape]`（`start` / `end` / `action` / `decision` / `merge` / `loop` / `guard` / `lane` / `caption`）、矢印は `[data-edge]` |
| `lesson-task-bar-role` | span | 役のボタンと、役をどう決めたかの一言（役のあるチャレンジだけ） |
| `lesson-task-bar-role-buttons` | span | 役のボタンの並び（ヒントの「役を決めよう」の吹き出しが指す・`role-picker`） |
| `lesson-task-bar-role-shimaraby` / `lesson-task-bar-role-shimacat` | button | 「シマラビの役」/「シマネコの役」（いまの役は `aria-pressed="true"`） |
| `lesson-task-bar-role-note` | span | 「前回はシマネコの役」/「出席番号で決めた役」（前回の役・出席番号で決めたときだけ。ボタンの下） |
| `lesson-task-bar-part-names` | button | 「ガイド」。画面の部分の名前の札の出し入れ（出ているときは `aria-pressed="true"`） |
| `lesson-task-bar-part-names-icon` | svg | 「ガイド」の目のアイコン（札が出ているときは `data-open="true"` の開いた目、隠しているときは `"false"` の消した目） |
| `lesson-task-bar-hint` | button | ヒントの吹き出しの出し入れ（ヒントが無ければ disabled） |
| `lesson-part-names` | div | 名前の札の重ね（出ているときだけある。document.body への portal） |
| `lesson-part-names-frame-<label>` | div | 部分を囲む枠（見つかった部分だけ）。`<label>` は `taskBar` / `hint` / `codeTab` / `costumesTab` / `soundsTab` / `greenFlag` / `stop` / `palette` / `codeArea` / `stage` / `spriteList` / `backdrop` |
| `lesson-part-quiz` | div | 「どこでしょう？」のクイズ（チャレンジに `partQuiz` があるときだけ。document.body への portal） |
| `lesson-part-quiz-catcher` | div | クリックを受ける透明な受け皿（全部答えるまで） |
| `lesson-part-quiz-panel` | div | 問いの札（コードエリアの下のほう） |
| `lesson-part-quiz-title` | div | 「どこでしょう？ n / 5」 |
| `lesson-part-quiz-question` | div | 問いの文（`data-part` = 問いの部分の `label`） |
| `lesson-part-quiz-feedback` | div | 答えの結果（`data-result` = `correct` / `wrong`） |
| `lesson-part-quiz-reveal` | div | まちがえたときに光らせる正しい場所（2.5 秒） |
| `lesson-part-quiz-done` | div | 全部答えたときの「5 問ぜんぶ せいかい！」 |
| `lesson-completed-toast-skip-detail` | div | 「どこでしょう？」を 1 回もまちがえずに答えたときの、レッスンを飛ばせることを伝える行 |
| `lesson-completed-toast-skip` | button | 「レッスン n へ進む」（`data-lesson-number`）。このとき `lesson-completed-toast-next` は「続けてレッスン 0 をやる」 |
| `lesson-part-names-label-<label>` | span | 部分の名前の札（置いたものは `data-placed="true"`、画面に無い部分は `false` で見えない。小さな部分の札は `data-part-names-small="true"` で、押すと部分を押す） |
| `lesson-part-names-arrow-<label>` | span | 小さな部分の札のしっぽ（`data-side` = しっぽを出す札の辺 `top` / `bottom` / `left` / `right`。札が部分に重なるときは無い） |
| `lesson-task-bar-quit` | button | ほかのチャレンジへ（いまのチャレンジを終えてレッスン表を開く。白地で目立たせる） |
| `lesson-task-bar-end` | button | レッスンをおえる（右端。レッスンから出て、いつもの画面にもどる。レッスン表は開かない） |
| `lesson-hint` | div | ヒントの吹き出し（`data-side` = 置いた側 `right` / `left` / `bottom` / `top` / `inside` / `center`、`data-target` = 指す場所） |
| `lesson-hint-spotlight` | div | スポットライトの穴（照らしているときだけある） |
| `lesson-hint-position` | span | 「ヒント n / N」 |
| `lesson-hint-title` | p | ヒントの文言 |
| `lesson-hint-tip` | p | まちがった場所での操作にすぐ出す一言（チャレンジの `wrongPlaceTip`。文言の上・`role="alert"`） |
| `lesson-hint-emphasis` | strong | ヒントの文言の中の強調（`**…**`） |
| `lesson-hint-note` | p | 文言の下の一言（読んで作るチャレンジの 1 ページ目の「答えは最後のページ」） |
| `lesson-hint-blocks-label` | p | 描いたブロックの見出し（読んで作るチャレンジの答えのページで、プログラムが 2 つ以上あるとき「ネコのプログラム」） |
| `lesson-hint-activity-diagram` | div | ヒントの 1 ページ目のアクティビティ図（文言の上。チャレンジの `activityDiagram` が true のときだけ） |
| `lesson-hint-blocks` | div | 本物のブロックを描く読み取り専用ワークスペース（`.blocklyBlockCanvas g[data-id]` がブロック） |
| `lesson-hint-blocks-error` | p | ブロックを描けなかったときの注意 |
| `lesson-hint-debug-title` / `lesson-hint-debug` | div / ul | 「うまく動かないときは」と箇条書き（最後のページ） |
| `lesson-hint-insert-code` | button | 正解のプログラムを確認する（最後のページ。`code` があるときだけ。押すと確認を出す） |
| `lesson-hint-insert-code-confirm` | div | 「正解のプログラムで置き換えますか？…」の確認（押したあとだけある） |
| `lesson-hint-insert-code-yes` / `lesson-hint-insert-code-no` | button | 確認の「正解のプログラムにする」（プログラムを入れる）/「やめる」（何もしない。最初のフォーカス・Esc） |
| `lesson-hint-finish` | button | おわり（最後のページで「進める」の代わり。押すと閉じ、次は 1 ページ目から開く） |
| `lesson-hint-drag-handle` | div | 吹き出しのヘッダー（ドラッグで動かす取っ手） |
| `lesson-hint-insert-code-error` | div | プログラムを入れられないときのわけ（音・背景をまだ足していない等） |
| `lesson-hint-prev` / `lesson-hint-next` / `lesson-hint-close` | button | もどる / 進める（最後のページには無い） / 小さくする（「－」。閉じずに札を残す。testid は前の「閉じる」のまま） |
| `lesson-hint-minimized` | button | 小さくしたヒントの札（押すと同じページで元の大きさにもどる） |
| `lesson-hint-minimized-position` / `lesson-hint-minimized-heading` | span | 札の「ヒント n/N」と短い見出し |
| `lesson-hint-nudge` | div | 手が止まったときの「ヒントを見てみよう」（光らせているあいだだけある。課題バーの「ヒント」と札は `data-nudge="true"`） |

### スクリーンショット

| ファイル | 説明 |
|---------|------|
| `screenshots/0201-lesson-mode-1300x600.png` | 授業のパソコン（1300×600）でチャレンジ 3「押したら話そう」を開いたところ |
| `screenshots/0202-lesson-mode-667x375.png` | SP 横（MobileGui）で同じチャレンジを開いたところ |
| `screenshots/0203-lesson-task-full-text-1300x600.png` | 1300×600 でチャレンジ 5「もし〜なら」の課題バーにマウスを乗せ、改行つきの全文を出したところ |
| `screenshots/0204-lesson-task-full-text-667x375.png` | SP 横（MobileGui）で同じ課題の文をタップして全文を開いたところ |
| `screenshots/0206-lesson-task-bar-end-1300x600.png` | 課題バーの右端の「レッスンをおえる」（「ほかのチャレンジへ」は白地、「レッスンをおえる」は透明地に白い枠） |
| `screenshots/0205-lesson-task-full-text-image-1300x600.png` | 1300×600 でチャレンジ 2「矢印キーで動かそう」の全文（画像つき）を出したところ |
| `screenshots/0207-lesson-task-full-text-activity-diagram-1300x600.png` | 1300×600 で全文にアクティビティ図を出したところ（「もし〜なら」を `activityDiagram: true` にして撮影。ずっと・分岐・合流） |
| `screenshots/0208-lesson-task-full-text-activity-diagram-swimlane-1300x600.png` | 練習相手の定義があるときのスイムレーン（「クイズを作ろう」にテスト用の `partner`（ボタンで変数を変えて合図を送る・合図を受け取ったら返す）を足して撮影） |
| `screenshots/0209-lesson-task-full-text-activity-diagram-too-tall-1300x600.png` | 図が大きくて全文に入らないときの案内の 1 行（テスト用の 8 ブロックの答えで撮影） |
| `screenshots/0210-lesson-task-full-text-read-diagram-1300x600.png` | 読んで作るチャレンジの課題バー（「読んで作る」の印）と全文の図（撮影のため、「クイズを作ろう」を見本の読んで作るチャレンジに実行時に差し替えた。いまのコースに読んで作るチャレンジは無い） |
| `screenshots/0211-editor-map-1300x600.png` | 標準課題「はじめの一歩」の「スモウルビーの地図」に使った画面（1300×600 でチャレンジ 2「矢印キーで動かそう」を開き、ヒントを「－」で小さくしたところ。地図はこの写真に 9 つの名前を書きこむ） |
| `screenshots/0410-lesson-hint-activity-diagram-scroll-1300x600.png` | 大きい図をヒントの 1 ページ目で出したところ（チャット 4-4「`chat-l4-group`」。下限の大きさで、図の枠の中を縦と横にスクロールできる） |
| `screenshots/0411-lesson-hint-read-diagram-page1-1300x600.png` | 読んで作るチャレンジのヒント 1 ページ目（自動で開く。図・説明・答えは最後のページ）。見本は 0210 と同じ |
| `screenshots/0412-lesson-hint-read-diagram-page2-1300x600.png` | 同じチャレンジの 2 ページ目（試す） |
| `screenshots/0413-lesson-hint-read-diagram-answer-1300x600.png` | 同じチャレンジの 3 ページ目（答えのプログラム全体をブロックで描く。置き換えのボタンは無い・おわり） |
| `screenshots/0401-lesson-hint-1300x600.png` | ヒント 2（パレットを指す・はじめてなのでスポットライト・本物のブロック）を 1300×600 で開いたところ |
| `screenshots/0402-lesson-hint-667x375.png` | 同じヒントを SP 横（667×375）で開いたところ（パレットの右に収まる） |
| `screenshots/0403-lesson-hint-375x667.png` | 同じヒントを SP 縦（375×667。縦持ちゲートを閉じたあと）で開いたところ（収まらないのでパレットの中） |
| `screenshots/0404-lesson-hint-last-resort-1300x600.png` | 最後の手段のページ（うまく動かないときは・正解のプログラムを確認する・おわり） |
| `screenshots/0405-lesson-hint-check-answer-confirm-1300x600.png` | 「正解のプログラムを確認する」を押したあとの確認（やめる・正解のプログラムにする） |
| `screenshots/0406-lesson-hint-auto-open-1300x600.png` | チャレンジを始めたら自動で開いたヒントの 1 ページ目（1300×600） |
| `screenshots/0414-lesson-hint-minimized-1300x600.png` | ヒントを「－」で小さくしたところ（1300×600。課題バーの下・コードエリアの右上に「ヒント 2/7」と見出しの札。ステージの列にはかからない） |
| `screenshots/0415-lesson-hint-minimized-844x390.png` | 同じところを SP 横（844×390）で（札はパレットの右） |
| `screenshots/0416-lesson-hint-nudge-1300x600.png` | 2 分変化が無く、「ヒント」と札を光らせ、「ヒントを見てみよう」を出したところ（1300×600） |
| `screenshots/0417-lesson-hint-nudge-reduced-motion-1300x600.png` | 動きを減らす設定のとき（光らせず文字だけ・ヒントを閉じたあとなので札も無い。1300×600） |
| `screenshots/0407-lesson-hint-dragged-667x375.png` | SP 横でヘッダーをタッチでドラッグして動かしたところ（しっぽは消える） |
| `screenshots/0408-lesson-hint-auto-open-375x667.png` | SP 縦（縦持ちの案内を閉じたあと）で自動で開いたヒント（サイドレールの右に置く） |
| `screenshots/0301-lessons-button-1300x600.png` | メニューバーの「レッスン」ボタン（1300×600。はじめての人にも吹き出しは出ない） |
| `screenshots/0302-lessons-library-1300x600.png` | レッスン表（1300×600）。レッスン 0 ができて、レッスン 1 の途中。レッスン 0（✓）・3 と「チャットをつくろう」はたたんである |
| `screenshots/0303-lessons-library-375x667.png` | レッスン表（SP 縦 375×667。カード 2 列） |
| `screenshots/0304-lessons-library-cleared-1300x600.png` | コースのチャレンジが全部できた状態（コース名の前に ✓。そのコースはたたまれ、次のコースが開く） |
| `screenshots/0306-lessons-library-667x375.png` | レッスン表（SP 横 667×375） |
| `screenshots/0307-lessons-library-search-1300x600.png` | 検索したとき（「キー」） |
| `screenshots/0308-lessons-library-categories-1300x600.png` | カテゴリの見出し（きほん・音と図形・アプリ・ゲーム・ハードウェア）とジャンルの色の地、コース名の横の教科・学年の印（コースはたたんである）。上の段はジャンルへのリンク |
| `screenshots/0310-lessons-library-genre-nav-1300x600.png` | ジャンルのリンクで「ハードウェア」を押したところ。ハードウェアの見出しまでスクロールし、リンクに白い地と緑の輪の印が付く。万歩計（小 6）が先 |
| `screenshots/0311-lessons-library-800x600.png` | 800×600 の狭い窓。チャレンジのカードが 3 列に折り返し、はみ出さない |
| `screenshots/0312-lessons-library-announcements-1300x600.png` | レッスン表のいちばん下のお知らせ。札・「新しい」の印・押すと何が開くか |
| `screenshots/0313-lessons-library-message-1300x600.png` | お知らせのメッセージ（スモウルビーの作者から）を窓で開いたところ |
| `screenshots/0314-lessons-library-announcements-375x667.png` | レッスン表のいちばん下のお知らせ（SP 縦 375×667。カードは縦に並ぶ） |
| `screenshots/0315-lessons-library-message-375x667.png` | 同じメッセージを SP 縦で開いたところ（窓は画面いっぱい） |
| `screenshots/0320-kirakira-ruby-page-1280x800.png` | きらきら Ruby 本の紹介ページ（PC・ページ全体） |
| `screenshots/0321-kirakira-ruby-page-375x667.png` | 同じページ（スマホの幅・ページ全体） |
| `screenshots/0101-completed-toast-1300x600.png` | 「できた！」（レッスンの途中。丸と「あと n こ」・次のチャレンジへ・もう少し見る） |
| `screenshots/0102-completed-toast-last-1300x600.png` | 最後のレッスン（レッスン 3）のチャレンジが全部できたときの「レッスン 3 ぜんぶできた！」（コース名の行・レッスン表へ） |
| `screenshots/0103-completed-toast-lesson-1300x600.png` | レッスン 1 のチャレンジが全部できたときの「レッスン 1 ぜんぶできた！」（レッスン名の行・1-4 のクイズ（選ぶ前）・関連する教材・次のレッスンへ） |
| `screenshots/0104-completed-toast-quiz-1300x600.png` | ふりかえりのクイズのある「できた！」（選ぶ前）。きょうからプログラマー 1-1「キーで音を鳴らそう」のクイズ |
| `screenshots/0105-completed-toast-quiz-wrong-1300x600.png` | 同じクイズで、はずれを選んだところ（×・「はずれ。もう一度選んでみよう」・解説） |
| `screenshots/0106-completed-toast-quiz-lesson-correct-1300x600.png` | 「レッスン 1 ぜんぶできた！」の中のクイズで正解を選んだところ（○・「正解！」・解説） |
| `screenshots/0305-lessons-library-next-1300x600.png` | 「次のチャレンジ」で開いたレッスン表（1〜3 ができていて、4 に「次はこれ！」） |
| `screenshots/0523-lesson0-drag-cat-1300x600.png` | レッスン 0 の 0-2「ネコをつかんで動かそう」（ヒントが自動で開き、ステージのネコ 1 つを照らす。名前の札を最初から出す。1300×600） |
| `screenshots/0531-lesson0-click-block-palette-spotlight-1300x600.png` | 0-3「ブロックを押してみよう」のヒント 1（ブロックパレットの「10 歩動かす」1 つを照らす。1300×600） |
| `screenshots/0530-lesson0-click-block-wrong-place-tip-1300x600.png` | 0-3 でスクリプトエリアに置いた「10 歩動かす」を押したところ（吹き出しの文言の上に「それはスクリプトエリアのブロックだよ。…」の一言 `lesson-hint-tip`。1300×600） |
| `screenshots/0528-lesson0-change-number-hint1-1300x600.png` | 0-6「数と ▼ を変えよう」のヒント 1（「15 度回す」と「マウスのポインターへ行く」の旗のスクリプトから始まる。「15」を照らす。吹き出しはスクリプトにかぶらない。1300×600） |
| `screenshots/0529-lesson0-change-number-hint2-1300x600.png` | 0-6 のヒント 2（「マウスのポインターへ行く」の ▼ で「どこかの場所」をえらぶ。▼ のところを照らす。1300×600） |
| `screenshots/0538-lesson0-tabs-hint1-1300x600.png` | 0-7「タブをめぐろう」のヒント 1（吹き出しがタブのすぐ下に出るので、タブの札は出さず、課題バーの文を見せる。囲む枠は残る。1300×600） |
| `screenshots/0524-lesson0-tabs-1300x600.png` | 0-7「タブをめぐろう」のコスチュームタブ（シマラビの 2 つの絵。コスチュームタブを開くとヒントが自分で 2 ページ目へ進み、2 つめの絵を照らす。ヒントは左の絵の一覧にかぶらない。1300×600） |
| `screenshots/0525-lesson0-where-1300x600.png` | 0-1「どこでしょう？」の問い（コードエリアの下の問いの札。ヒントは「－」で小さくした。1300×600） |
| `screenshots/0526-lesson0-where-wrong-1300x600.png` | 0-1 でまちがえたところ（「ちがうよ」と、正しい場所を光らせる。1300×600） |
| `screenshots/0532-lesson0-where-perfect-skip-1300x600.png` | 0-1 を 1 回もまちがえずに答えたときの「できた！」（「…レッスン 1 へ進んでもいいよ」の行と「レッスン 1 へ進む」、主ボタンは「続けてレッスン 0 をやる」。1300×600） |
| `screenshots/0533-lesson0-where-375x667.png` | SP 縦（375×667）の 0-1。問いの札がサイドレールと画面の右の端から 16px 内側に収まり、課題バーは横に動かせる |
| `screenshots/0534-lesson0-drag-cat-names-375x667.png` | SP 縦の 0-2 の名前の札（サイドレールの右に置き、しっぽでレールのボタンを指す。ヒントは小さくした） |
| `screenshots/0535-lesson0-drag-cat-full-text-375x667.png` | 同じところで課題の文をタップして全文を開いたところ（名前の札より上に出る） |
| `screenshots/0536-line-quiz-wrong-568x320.png` | スマホの横向き（568×320）の「何行目でしょう？」で、まちがえたところ。命令一覧は出さず、正しい行が問いの札の上で光る。ヒントの札は右上 |
| `screenshots/0537-line-quiz-wrong-375x667.png` | 同じところのスマホの縦向き（375×667） |
| `screenshots/0527-lessons-library-lesson0-1300x600.png` | レッスン表の最初の「レッスン 0」（レッスン 0 の 3 つができても、コースの数は 0 / 11 のまま。1300×600） |
| `screenshots/0501-challenge1-key-sound-hint1-1300x600.png` | チャレンジ 1「キーで音を鳴らそう」の最初のヒント（パレットを指し、帽子のブロック「スペースキーが押されたとき」を描く。音タブは使わない） |
| `screenshots/0502-challenge2-arrow-move-hint1-1300x600.png` | チャレンジ 2「矢印キーで動かそう」の最初のヒント（パレットを指し、帽子のブロック「上向き矢印キーが押されたとき」を描く） |
| `screenshots/0503-challenge3-click-say-hint1-1300x600.png` | チャレンジ 3「押したら話そう」の最初のヒント（コスチュームタブを指す） |
| `screenshots/0504-challenge4-repeat-hint1-1300x600.png` | チャレンジ 4「くり返そう」の最初のヒント（背景を選ぶを指す） |
| `screenshots/0505-challenge5-if-hint1-1300x600.png` | チャレンジ 5「もし〜なら」のヒント 1（帽子のブロック「旗が押されたとき」を描く） |
| `screenshots/0506-challenge6-ask-answer-hint1-1300x600.png` | チャレンジ 6「聞いて答えよう」のヒント 1（帽子のブロック「このスプライトが押されたとき」を描く） |
| `screenshots/0507-challenge7-quiz-hint1-1300x600.png` | チャレンジ 7「クイズを作ろう」のヒント 1（帽子のブロック「このスプライトが押されたとき」を描く） |
| `screenshots/0508-challenge8-count-hint1-1300x600.png` | チャレンジ 8「数えよう」のヒント 1（「変数を作る」） |
| `screenshots/0512-challenge8-count-variables-1300x600.png` | チャレンジ 8 のパレット（「変数」カテゴリに「変数を作る」と許可した変数のブロックだけ。「ブロック定義」は無い） |
| `screenshots/0513-challenge4-no-variables-1300x600.png` | チャレンジ 4 のパレット（変数を使わないので「変数」「ブロック定義」が無い） |
| `screenshots/0514-challenge4-repeat-hint3-1300x600.png` | チャレンジ 4 のヒント 3（帽子のブロック「1 キーが押されたとき」を置く） |
| `screenshots/0515-challenge4-repeat-hint5-1300x600.png` | チャレンジ 4 のヒント 5（「繰り返す」の中に入れる 4 つを、入れる並びのまま描く） |
| `screenshots/0516-challenge7-quiz-hint3-1300x600.png` | チャレンジ 7 のヒント 3（「もし〜なら でなければ」と、その中の「言う」2 つ） |
| `screenshots/0517-challenge9-broadcast-hint4-1300x600.png` | チャレンジ 9 のヒント 4（ペンギンの「あいさつを受け取ったとき」と「やあ！と 2 秒言う」） |
| `screenshots/0518-challenge3-click-say-hint5-1300x600.png` | チャレンジ 3 のヒント 5（ブロックの消し方。コードエリアを照らす。押して試すページより前） |
| `screenshots/0519-challenge3-click-say-hint6-1300x600.png` | チャレンジ 3 のヒント 6（最後のヒント「ステージのスプライトをクリックしてみよう。」。ステージを照らす） |
| `screenshots/0520-challenge5-if-hint2-1300x600.png` | チャレンジ 5 のヒント 2（旗のブロックとつないだ「ずっと」） |
| `screenshots/0521-challenge5-if-hint3-1300x600.png` | チャレンジ 5 のヒント 3（空の穴の「もし <  > なら でなければ」） |
| `screenshots/0522-challenge6-ask-answer-hint4-1300x600.png` | チャレンジ 6 のヒント 4（「タイマーをリセット」の下に「なまえは？と聞いて待つ」） |

### チャレンジ 9〜11 のメモ

レッスン 1 のチャレンジ 9〜11 の中身を入れたときに決めたこと・確かめたこと。

- **9 なかまに合図しよう**: ペンギンはライブラリの **`Penguin`**（「スプライトを2つ使ってみよう」の操作 GIF で
  えらんでいるもの。`Penguin 2` ではない）。`code` はネコのプログラム、ペンギンのプログラムは `spriteCodes` で持つ。
  「プログラムを入れる」はペンギンがいればそこに、いなければライブラリから足して入れ、最後にネコをえらんで
  ネコのプログラムを入れる（上の「最後の手段」）。判定は「スプライト 2 つ以上・ネコの押されたときで送った・
  別のスプライトが受け取ったときに言った（`sentBy: 'other'`）」。
- **10 しゃべらせよう**: ブロックは `text2speech_speakAndWait`（ja「[WORDS]としゃべる」、ja-Hira も同じ、
  Ruby は `text2speech.speak("...")`）。拡張機能は子どもがヒント 1 で足す（`setup.extensions` では入れない）。
  足す前に「プログラムを入れる」を押しても、Ruby → ブロックの変換が音声合成を読み込む（`target-applier.js`）ので
  失敗しない。音声の取得（インターネット）に失敗しても、ブロックの実行は記録されるので「できた」になる
  （headless の integration テストで確かめている）。拡張機能のカテゴリはパレットを絞っても全部出る
  （`allowedBlocks` の `text2speech` は使うブロックの記録）。
- **11 メッセージをためよう**: Ruby の `$トーク` はステージのリスト（「リストを作る」の既定 = すべてのスプライト用）。
  先に「リストを作る」で「トーク」を作ってから「プログラムを入れる」でも、リストは 1 つのまま（integration テスト）。
  日本語のリスト名も Ruby ⇔ ブロックで行き来できる（`$トーク.clear` = 「トーク のすべてを削除する」、
  `$トーク.push(answer)` = 「(答え) を トーク に追加する」）。

| ファイル | 説明 |
|---------|------|
| `screenshots/1112-hint-run-group-1300x600.png` | 旗を押すページを照らしたところ（`blocks-l3-catch` のヒント 6。旗に輪・ステージが明るい・吹き出しは画面の左下・1300×600） |
| `screenshots/1113-hint-ruby-editor-group-1300x600.png` | ルビーのエディタを指すページ（吹き出しは画面の右下・指す行に黄色の輪・1300×600） |
| `screenshots/1114-hint-sprite-palette-group-1300x600.png` | スプライトとパレットの両方を使うページ（吹き出しはスクリプトエリアの右下・1300×600） |
| `screenshots/1115-hint-line-quiz-1300x600.png` | 「何行目でしょう？」の問いの札が出ているあいだのヒント（`ruby1-l1-read` の 1 ページ目。吹き出しはエディタの右下で、問いの札と行の番号が見える・1300×600） |
| `screenshots/1116-hint-line-quiz-small-stage-1300x600.png` | ステージの小サイズで、「何行目でしょう？」の問いの札が出ているあいだのヒント（`ruby1-l1-read` の 1 ページ目。問いの札は、スプライトの一覧と背景の列を合わせた幅・1300×600） |
| `screenshots/1117-hint-spotlight-task-bar-1300x600.png` | 1 つの場所だけを照らすページ（`blocks-l0-tabs` の 1 ページ目。コスチュームタブを照らし、課題バーは明るいまま・1300×600） |
| `screenshots/1118-hint-wide-blocks-1300x600.png` | 幅の広いブロックの絵だけのページ（`koshien-l7-nearest` のヒント 3。吹き出しを 500px に広げ、入らない分は枠の中を横にスクロールする・1300×600） |
| `screenshots/1119-hint-wide-blocks-ruby-1300x600.png` | 幅の広いブロックの絵と Ruby のページ（`ruby3-l2-read` のヒント 1。Ruby は絵の下に重ねる・1300×600） |
| `screenshots/0509-challenge9-hint-1300x600.png` | チャレンジ 9「なかまに合図しよう」のヒント 1（スプライトリストを照らす） |
| `screenshots/0510-challenge10-hint-1300x600.png` | チャレンジ 10「しゃべらせよう」のヒント 1（拡張機能のボタンを照らす） |
| `screenshots/0511-challenge11-hint-1300x600.png` | チャレンジ 11「メッセージをためよう」のヒント 1（「リストを作る」） |

![チャレンジ 9 のヒント 1（1300×600）](screenshots/0509-challenge9-hint-1300x600.png)

## レッスンを URL で開く

ワークシートの紙や QR から、目的のレッスン・チャレンジを直接開けるように、**変わらない URL** を持つ。
標準課題の単元のページ（生徒向けの入口・先生用の単元のページ・学校の種類のページ）も、この URL でその単元のコースを開く
（`docs/standard-assignments/README.md` の「単元のレッスン」）。

```
https://smalruby.app/?lesson=<コース id>/<レッスン id>/<チャレンジ id>
```

| 書き方 | 開くもの |
|---|---|
| `?lesson=kyou-kara-programmer/blocks-l1/blocks-l1-repeat` | そのチャレンジを始める（レッスン表で選んだときと同じ `startChallenge`） |
| `?lesson=kyou-kara-programmer/blocks-l1` | レッスン表を開き、そのレッスンへスクロールして、そのレッスンのまだできていない最初のチャレンジに「次はこれ！」を付ける |
| `?lesson=kyou-kara-programmer` | レッスン表を開き、**コースの見出し**（コース名と「教科・学年」の印）へスクロールして、そのコースの最初のレッスン（レッスン 0 があればそれ）のまだできていない最初のチャレンジに「次はこれ！」を付ける |
| 見つからない id・id の形でない値 | レッスン表（コースの一覧）をふつうに開く |

- **「次はこれ！」は URL が指したチャレンジから数える**。「できた！」の「次のチャレンジ」（いま終えたチャレンジの**次**に付ける・
  `lessonsLibraryFocus`）とは違い、URL で開いたときは指したレッスンの最初のチャレンジ自身から探す（`lessonsLibraryFocusAt`）。
  チャレンジが 1 つだけのレッスン（チャットをつくろうのじゅんびチェックなど）でも印が付く。
  レッスンが全部できていれば、「次のチャレンジ」と同じく後ろのまだ全部はできていないレッスンへ移る（コースが全部できていれば、
  そのレッスンを見せて印は付けない）。
- **コースの URL はコースの見出しへスクロールする**。レッスンの見出しへ寄せると、上にあるコース名と印・関連する教材の行が
  表の上の端（ジャンルの段の下）で切れ、検索や単元のページから来た人には、どのコースが開いたのかが読めないため
  （`library-fold.js` の `focusScrollTarget`）。レッスンの URL はこれまでどおりそのレッスンへスクロールする。
- **区切りはクエリ（`?lesson=`）**。`?tutorial=`・`?classcode=` など、ほかの URL パラメータと同じ形にした。
  静的な配信（S3 / CloudFront）でも、クエリはそのまま `index.html` に届く。`/` はエンコードしなくてよい（`%2F` でも読む）。
  大文字・前後の空白と `/` は無視する。id の形（小文字の英数字と `-`、64 文字まで）でない値は id として扱わない。
- **表示名ではなく id を使う**。名前や順番を変えても URL は変わらない。チャレンジの id はコース全体で 1 つに決まるので、
  チャレンジは**その id だけで探す**（コースやレッスンを移しても、古い URL の前の部分が合わなくても開く）。
  チャレンジが見つからなければレッスン、レッスンも無ければコースへ戻る。
- **作品が変更されていれば、先に確かめる**（レッスン表から始めるときと同じ。`startChallenge` の流れ）。共通の確認のモーダル
  （`docs/design-system/components/confirm.md`）で［置きかえて始める］を押したときだけ始まり、［やめる］・Esc・閉じるでは何も変わらない。

  ![レッスンを始める前の、作品を置きかえる確認](screenshots/1003-lesson-replace-confirm-1280x800.png)

  ページを開いたばかりの作品は変更なしなので、ふつうは確かめずに始まる。開くのはページを開いてから 1 回だけで、
  PC 表示とスマホ表示の切りかえでは開き直さない。URL から `?lesson=` は消さないので、再読み込みすると同じチャレンジを始めなおす。
- **開くときの順序**: URL から開くチャレンジは、ページを開いたときの既定の作品の読みこみの途中で決まる。始め方
  （`containers/lesson-mode.jsx`）は、作品が表示されてから新しい作品を頼み、**頼んだ新しい作品ができたときだけ** setup
  （ネコの置きかえ・最初のプログラムとリスト）を 1 回当てる。起動のときの既定の作品の読みこみの終わりでは当てない
  （当てると、頼んだ作品とあわせて 2 回当たり、スプライトが 2 体になって編集中のスプライトにプログラムが入らない）。
  確かめるのは `test/integration/smalruby-lesson-url-open.test.js`。
- **スマホ表示（幅 744px 未満）では開かない**。レッスンモードとレッスン表は PC・iPad の表示（`<GUI>`）にだけあり、
  スマホ表示（`<MobileGui>`）には無いため。スマホで QR を読んだときは、ふつうのスマホの画面が開く。そのまま画面を横にするなどして
  PC の表示になったときに、1 回だけ開く。
- **クラスの課題との関係**: URL から開いたチャレンジは、レッスン表のコース全体から選んだときと同じ、**ふつうのチャレンジ**として
  開く（`fromAssignment` を付けない）。課題のチャレンジとして開くのは、これまでどおりクラスの画面とレッスン表の課題の表から。
- 計測と制御のコースを Studuino モードで開いたときの確かめ（「計測と制御のコースは通常モードで」）も、メニューから選んだときと同じく出る。
- 開いたら「レッスン」を見たことにする（`markTutorialSeen`）。GA に `url_open` を送る（下の「GA の計測」）。
  先生のログインはページを開いたあとで戻るので、開くときにまだ戻っていなくても、このブラウザに先生のログインが残っていれば
  （`smalruby:classroomTeacher`・`?devlogin=`）先生として送らない。

### id の決まり

- **公開したコース・レッスン・チャレンジは、消さない・id を変えない・並びと番号を変えない**。内容の手直しはよい。
  足すのは互換性があるとき（レッスンの最後に、発展として）だけ。新しいコースを足すのはよい。
  決まりの正は [`.claude/rules/scratch-gui/lessons.md`](../../.claude/rules/scratch-gui/lessons.md)。
- 公開した id は `lib/lessons/lesson-ids.js` の `PUBLISHED_LESSON_IDS` に、公開した構成（並びと、必須 / 発展）は
  `test/unit/lib/lessons/published-courses.json` に持つ。足したら両方に書く（忘れるとテストが落ちる。構成は
  `UPDATE_PUBLISHED_COURSES=1` を付けて `published-courses.test.js` を流すと書かれる）。
- `LESSON_ID_ALIASES`（無くなった id → 今の id）は、ふだんは空のまま。つないでも、公開したものを消してよいことにはならない。
- `published-courses.test.js` が確かめること: 公開したレッスン・チャレンジが消えていない・並びと番号と必須が変わっていない・
  足したチャレンジが発展でレッスンの最後にある。
- `lesson-ids.test.js` が確かめること: 今の id がどれも公開した一覧にある・id が種類の中で重ならない・
  対応表の行き先がある・すべてのチャレンジが自分の URL で開く。
- **小学校・中学校の学年（`audience.grades` が 3〜9 に重なる）のコースを公開したら**、標準課題の学校の種類のページのカタログ
  `assignments/src/pages/site.json` の `courses` にも足し、`node assignments/src/pages/build.mjs` でページを作り直す。
  コースの表示名・言語・教科・学年を変えたときも、`courses` の同じ行を直す（足し忘れ・ずれは `standard-assignments.test.js` が落とす。
  決まりの正は `docs/standard-assignments/README.md` の「学校の種類のページと入口のレッスン」）。
- URL を作るときは `lessonUrlFor({courseId, lessonId, challengeId})`・`lessonUrlForChallenge(challengeId)`（`lib/lessons/lesson-url.js`）。
  QR はこの URL から作る（ワークシートの生成スクリプトで作る道は、まだ無い）。

## GA の計測

GTM・GA4 の設定（トリガー・データレイヤー変数・カスタム定義）は [`docs/analytics/README.md`](../analytics/README.md)。

レッスン全体（課題の外もふくむ・クラスに参加していないときもふくむ）の使われ方を GA で計測する。目的は
**人気のないコンテンツ**と**滞在の長いヒント**を見つけて見直すこと（方針は [`design.md`](design.md) の
「GA の計測の方針」）。

仕組みは、いまの GUI の計測（ルビータブ・接続など）と同じ `lib/analytics.js`（GTM の `dataLayer` に push）。
`category` はすべて **`lessons`**、`action` がイベントの名前、`label` はチャレンジ id（レッスン表はどう開いたか）。
数を見る項目（ページ・秒・課題からか）は、`label` に詰めずに **dataLayer の項目**として同じ push に入れる
（`analytics.js` の Smalruby マーカー `extra GA params`。GA4 で見るには GTM でデータレイヤー変数を作る）。
- **`lessons` のイベントは、いつも 6 つの項目（`course_id`・`lesson_id`・`challenge_id`・`from_assignment`・`page`・
  `seconds`）を全部入れ、使わない項目は `undefined` にする**。GTM の data layer は前の push の値を
  上書きされるまで覚えているので、消さないと前のイベントの `page` / `seconds` やチャレンジの id が次のイベントに残る。
  同じ理由で `analytics.js` は、前のイベントで入れた追加の項目を、それを入れないあとのイベント（ルビータブ・接続など
  ほかの category もふくむ）で `undefined` にもどす（マーカー `extra GA params`）。

| `action` | いつ | `label` | 項目 |
|---|---|---|---|
| `library_open` | レッスン表を開いた（メニュー・SP のドロワー・「ほかのチャレンジへ」・「できた！」の「次のチャレンジへ」・ウェルカムの「レッスンを始める」） | `menu`（ふつうに開いた。ウェルカムから開いたときもこれ）／`next`（「次のチャレンジへ」で、いまのレッスンを見せて開いた） | — |
| `challenge_open` | チャレンジを開いた（レッスンモードに入った。同じチャレンジを開き直しても送る） | チャレンジ id | `course_id`・`lesson_id`・`challenge_id`・`from_assignment` |
| `challenge_complete` | 「できた！」になった（もう一度できたときも送る） | チャレンジ id | 上の 4 つ + `seconds`（チャレンジを開いてから「できた！」まで） |
| `hint_view` | ヒントの 1 ページを見おわった（下の「ヒントの滞在時間」） | チャレンジ id | 上の 4 つ + `page`（1 から。最後の手段のページもふくむ）・`seconds` |
| `answer_view` | 「正解のプログラムを確認する」で、正解のプログラムを入れた（「正解のプログラムにする」で入れたとき。「やめる」・入れられなかったときは送らない） | チャレンジ id | 上の 4 つ |
| `other_challenge` | 課題バーの「ほかのチャレンジへ」を押した | チャレンジ id | 上の 4 つ |
| `lesson_end` | 課題バーの「レッスンをおえる」を押した | チャレンジ id | 上の 4 つ |
| `lesson_skip` | レッスン 0 の「どこでしょう？」を 1 回もまちがえずに答え、「できた！」の「レッスン n へ進む」を押した（飛ばした回数を見て、レッスン 0 が要らない子の割合を知る） | チャレンジ id（押したときの「どこでしょう？」） | 上の 4 つ |
| `material_open` | レッスン表・「できた！」の関連する教材のリンクを押した（上の「関連する教材」） | 教材の id（コースのデータにあるものだけ） | `course_id`（そのコース）。ほかの 5 つは `undefined` |
| `url_open` | `?lesson=` の URL で開いた（上の「レッスンを URL で開く」。ページを開いたときに 1 回） | `exact`（書いてあった id のまま見つかった）／`alias`（対応表でつないで見つかった）／`fallback`（チャレンジかレッスンが無く、その上を開いた）／`not_found`（どれも無く、コースの一覧を開いた）。URL の値そのものは送らない | `course_id`・`lesson_id`・`challenge_id`（開いたもの。開かなかった段は `undefined`）。ほかの 3 つは `undefined` |
| `activity_diagram_open` | ブロックを右クリック →「アクティビティ図」でパネルを開いた（下の「アクティビティ図（ブロックを右クリックして描く）」。**レッスンモードの外でも送る**。メニューから開くたびに 1 回送る（開いたまま別のブロックで開き直したときも送る）） | `sprite`／`stage`（図にしたスクリプトがスプライトのものかステージのものか） | レッスンモードの中なら上の 4 つ（いまのチャレンジ）、外なら 4 つとも `undefined`（レッスン中かどうかは `challenge_id` があるかで見る） |

- **ヒントの滞在時間**（`hint_view` の `seconds`）: ページごとに、**そのページを出してから、次のページ・前のページへ
  移る・吹き出しを閉じる（×・「おわり」）・「できた！」になる・チャレンジを閉じる／ほかのチャレンジを開く**までの秒
  （整数に丸める）。1 ページを見おわるたびに 1 回送る（ページを出したときには送らない）。同じページを閉じて開き直すと、
  開き直したところから測りなおして、もう 1 回送る。タブを閉じた・再読み込みしたときの見ていたページは送らない。
- **秒（`hint_view` と `challenge_complete` の `seconds`）は、タブが裏にあった時間を引く**。
  `visibilitychange` で `document.hidden` のあいだを数え（PC のスリープもふくむ）、見えていた時間だけで測る
  （`activeNow`）。別のタブへ行ったままの何十分が平均を引っぱらないため。
- **PC 表示とスマホ表示の切りかえ**（`<GUI>` と `<MobileGui>` の入れかえでコンテナがマウントし直される）では、
  二重に送らず、見ていたページの滞在時間も続けて測る。どこまで送ったかの覚えをコンテナではなくモジュールに
  1 つ持つため（画面に GUI は 1 つだけ）。
- **`from_assignment`**: クラスの課題のチャレンジから開いたか（true / false だけ）。レッスン表が、
  課題のチャレンジを開くときに `startChallenge(id, {fromAssignment: true})` を渡す（課題の外のチャレンジや、課題に参加していないときは false）。
- **送らないもの**: 個人を特定する ID・クラス・席番号・ニックネーム・セッション・課題の ID・参加コード・入力した文字
  （検索の文字もふくむ）・ブロックの文字・スプライトの名前。送るのはコース・レッスン・チャレンジの id・ページの番号・秒・課題からか・
  図にしたのがスプライトかステージか、だけ。
- **先生（ログイン中）からは送らない**: 先生がクラス管理にログインしているあいだは、エディタでレッスンを開いても
  何も送らない（`state.scratchGui.classroom.teacherLoggedIn`。授業の準備で開くと数がゆがむため）。どこまで送ったかの
  覚えだけは進めるので、ログアウトしても、先生のときに開いたチャレンジを開いたことにはしない。
- レッスン 0（`blocks-l0`）も同じイベントを送る（`lesson_id` = `blocks-l0`、`challenge_id` = `blocks-l0-*`）。項目は増やしていない。
- 計測の失敗（`dataLayer` が無いなど）は握りつぶし、レッスンの動きを止めない。
- 判断は純粋関数 `lib/lessons/lesson-analytics.js`（`stepLessonAnalytics`。前の状態と今の状態と時刻から、送るイベントを
  決める）、送るのは `containers/lesson-analytics.jsx`（gui.jsx のマーカー `lesson mode` の中に常時マウント）。
  ボタンで決まる `answer_view` / `other_challenge` / `lesson_end` / `lesson_skip` は、押したところ（`containers/lesson-hint.jsx` / `containers/lesson-goal-watcher.jsx` /
  `containers/lesson-mode.jsx`）から `sendLessonEvent` で送る。
  `activity_diagram_open` は、イベントを決める純粋関数 `activityDiagramEvent` を `containers/block-activity-diagram.jsx` が
  `sendActivityDiagramEvent` で送る（新しい項目は足していない。GTM の共通タグのパラメータは 25 個で満杯のため）。

## いまのチュートリアルの入口

学ぶ入口はレッスン（メニューバーの「レッスン」）。チュートリアルは上流（Scratch）のものをそのまま使い、**「チュートリアル」「デバッグ」のボタンはメニューバーに置かず、右上の「?」メニューの項目**にした（ふだんは目に入らないようにする）。

- 「?」メニュー › チュートリアル → 上流のチュートリアル一覧（`tips-library`）
- 「?」メニュー › デバッグ → デバッグ画面（`debug-modal`）
- `?tutorial=<urlId>` で直接開く経路は上流のまま動く。前にスモウルビーにあったチュートリアルの `urlId`（`chat1Basic1` など）はもう開かず、開かれた数を GA で数える（[`docs/tutorial/`](../tutorial/) の「GA の計測」）
- はじめての人向けの吹き出し（旧 `tutorial-tooltip`）は出さない。代わりに「レッスン」ボタンの下に吹き出しを出す（上の「レッスン表」）

詳細は [`docs/menu-bar/`](../menu-bar/) の「「?」メニュー（ヘルプ）」と [`docs/tutorial/`](../tutorial/) を参照。

## 主要ファイル

| ファイル | 説明 |
|---------|------|
| `packages/scratch-gui/src/lib/lessons/images/` | チャレンジの `image` に使う画像（`courses.js` で import する）と、お知らせの絵（`announcements.js` で import する） |
| `packages/scratch-gui/src/lib/lessons/card-color.js` | レッスン表のカードの色の決め方（ブロックをなかまごとに数える・いちばん多いなかま、同数ならメイン） |
| `packages/scratch-gui/src/lib/lessons/courses.js` | コース・レッスン・チャレンジのデータと検索。locale ごとの Ruby を選ぶ `localizeCode` / `challengeCodeFor` / `challengeCodeCandidates`。ふりかえりのクイズを作る `challengeQuiz` と形を確かめる `validateQuiz` |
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
| `packages/scratch-gui/src/lib/lessons/info1-h1.locale.js` | 情報Ⅰのコース H1「順に・もし・くり返し」（日本語）の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/info1-h7.locale.js` | 情報Ⅰのコース H7「AI に頼んで作り、確かめて直そう」（日本語）の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/info1-h8.locale.js` | 情報Ⅰのコース H8「AI の認識を使ってみよう」（日本語）の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
| `packages/scratch-gui/src/lib/lessons/info1-h10.locale.js` | 情報Ⅰのコース H10「計測データを読み取り、関係を調べよう」（日本語）の文言（en / ja / ja-Hira。`lessons.locale.js` に spread） |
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
| `packages/scratch-gui/src/components/balloon/` | 吹き出し・ツールチップの見た目の土台（`Balloon` / `BalloonHeader` / `BalloonCloseButton` / `BalloonButton` / `balloon-tokens.css`。上の「吹き出しの共通の土台」） |
| `packages/scratch-gui/src/components/lesson-hint/` | ヒントの吹き出し（`lesson-hint-nudge.jsx` = 手が止まったときの「ヒントを見てみよう」、`lesson-hint.jsx` = 中身・置き方・スポットライト・ドラッグ・正解のプログラムの確認（枠は `balloon/`）、`lesson-hint-blocks.jsx` = 読み取り専用ワークスペースに本物のブロックを描く、`lesson-hint-ruby.jsx` = ブロックの絵と並べる Ruby の文、`lesson-hint-dim.jsx` = 押す場所・見る場所・吹き出しの 3 つを残して暗くする幕と輪、`lesson-hint-minimized.jsx` = 小さくしたヒントの札） |
| `packages/scratch-gui/src/lib/lessons/idle-nudge.js` / `use-idle-nudge.js` | 手が止まったら「ヒント」を光らせるかの判定（純粋関数）と、VM のイベントで変化を知る hook |
| `packages/scratch-gui/src/lib/lessons/hint-minimized.js` | 小さくしたヒントの札の短い見出し（`shortHintHeading`）と置き場所（`minimizedHintPosition`）（純粋関数） |
| `packages/scratch-gui/src/containers/lesson-hint.jsx` | 吹き出しのコンテナ（`getCurrentHint` を読み、`blocks` を XML にし、「プログラムを入れる」を dispatch。クラスに参加中の生徒には手順の `classroomTitle` を出す） |
| `packages/scratch-gui/src/lib/lessons/hint-text.js` | ヒントの文言の決まり（`**…**` の強調を分ける `splitEmphasis`、クラスの中と外で文言を選ぶ `hintStepTitle` / `isSeatedStudent`） |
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
| `packages/scratch-gui/src/lib/lessons/lesson-analytics.js` | GA の計測の判断（`stepLessonAnalytics`。前の状態・今の状態・時刻から送るイベントを決める純粋関数）と、ボタンで決まるイベントを送る `sendLessonEvent`（上の「GA の計測」） |
| `packages/scratch-gui/src/containers/lesson-analytics.jsx` | GA の計測のコンテナ（描画しない。state を渡して `analytics.event` に送る）。`gui.jsx` のマーカー `lesson mode` の中に常時マウント |
| `packages/scratch-gui/test/unit/lib/lessons/lesson-analytics.test.js` / `test/unit/containers/lesson-analytics.test.jsx` | GA の計測の unit テスト（イベントの名前・項目・ヒントの滞在時間・送らない項目） |
| `packages/scratch-gui/src/lib/lessons/lesson-progress-sync.js` | クラスの課題へ進み具合を送るときの決まり（送る中身・本人の確認を出すか・「前」・送らなくてよいか・失敗の扱い）の純粋関数と、本人の確認の答えの保存（design.md の「本人の確認」「進み具合の送り方」） |
| `packages/scratch-gui/src/containers/lesson-progress-sync.jsx` | 進み具合を送るコンテナ（できた・課題のチャレンジを開いた・クラスの画面を開いたときに `PUT /classrooms/{id}/lesson-progress`）と本人の確認のダイアログ。`gui.jsx` のマーカー `lesson mode` の中に常時マウント |
| `packages/scratch-gui/src/components/lesson-progress-confirm/` | 本人の確認のダイアログ（「わたしの記録です」/「ちがう（記録を消す）」→［戻る］［消す］） |
| `packages/scratch-gui/test/unit/lib/lessons/lesson-progress-sync.test.js` / `test/unit/containers/lesson-progress-sync.test.jsx` | 進み具合の送信と本人の確認の unit テスト |
| `packages/scratch-gui/src/lib/lessons/spotlight-seen.js` | スポットライトを見せたチャレンジの記録（`smalruby:lessonSpotlightSeen`） |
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
| `packages/scratch-gui/src/components/lessons-library/lessons-library-announcements.jsx` | レッスン表のいちばん下の「お知らせ」のカード |
| `packages/scratch-gui/src/components/lessons-library/lessons-library-message.jsx` | お知らせのメッセージを読む窓 |
| `packages/scratch-gui/src/lib/lessons/announcements.js` | お知らせのデータ（`ANNOUNCEMENTS`・`defineAnnouncement`・`validateAnnouncement`）と、いま出すものの決め方（`visibleAnnouncements`・純粋関数） |
| `packages/scratch-gui/src/lib/lessons/images/kirakira-ruby-cover.jpg` | お知らせの本のカードの書影（幅 360px。撮影の情報は消してある） |
| `packages/scratch-gui/src/lib/lessons/images/kairyudo-twoway-web.png` | お知らせの「やってみよう！プログラミング」のカードの絵（サイトの画面からエディターの所だけを切り出したもの。幅 360px） |
| `docs/lessons/kirakira-ruby.ja.md`・`guide/src/kirakira-ruby.json` | きらきら Ruby 本の紹介ページの原本（文）と、書誌・章とコースの対応 |
| `packages/scratch-gui/src/lib/lessons/announcements-seen.js` | 一度押したお知らせの記録（`smalruby:lessonAnnouncementsSeen`） |
| `packages/scratch-gui/test/unit/lib/lessons/library-current.test.js` | いまやっているチャレンジ（`currentChallengeFocus`・`currentCardScrollTop`）とお知らせのデータの unit テスト |
| `packages/scratch-gui/test/unit/lib/lessons/announcements.test.js` | お知らせの枚数・期間・相手・データの検査・押した記録の unit テスト |
| `packages/scratch-gui/src/components/lesson-materials/` | 関連する教材の 1 行のカルーセル（レッスン表と「できた！」に置く。種類のアイコン `materialIcon`） |
| `packages/scratch-gui/src/lib/lessons/library-filter.js` | レッスン表の検索（`filterCourseStatuses`）・出す言語（`libraryLanguages`）・ジャンルのリンク（`categoryNavItems` / `showCategoryNav` / `currentCategory`）・コースの並び（`sortCoursesByCategory`） |
| `packages/scratch-gui/test/unit/lib/lessons/library-filter.test.js` | 上の unit テスト |
| `packages/scratch-gui/src/lib/lessons/library-fold.js` | レッスン表を開いたときのたたみ方（`initialFoldState`・いま進めているコース `currentCourseId`・閉じた行の丸 `lessonDots`・いまのカードのスクロールの位置 `currentCardScrollTop`・見せたいレッスンへのスクロールの位置 `focusedLessonScrollTop`。純粋関数） |
| `packages/scratch-gui/test/unit/lib/lessons/library-fold.test.js` | 上の unit テスト（全部できた・いま・つぎ・後ろ、検索中、課題だけの表、`focusLessonId`、コースのたたみ、見せたいレッスンへのスクロールの位置） |
| `packages/scratch-gui/src/lib/lessons/lesson-url.js` | `?lesson=` の値から開くものを決める（`resolveLessonUrl`。対応表をたどり、チャレンジ → レッスン → コースの順に探す）・開く（`openLessonUrl`）・URL を作る（`lessonUrlFor` / `lessonUrlForChallenge`）・GA の `url_open`（`lessonUrlOpenEvent`）（上の「レッスンを URL で開く」） |
| `packages/scratch-gui/src/lib/lessons/lesson-ids.js` | 公開した id（`PUBLISHED_LESSON_IDS`）と、無くなった id → 今の id の対応表（`LESSON_ID_ALIASES`） |
| `packages/scratch-gui/src/containers/lesson-url-opener.jsx` | 起動のときに `?lesson=` を 1 回だけ開くコンテナ（描画しない）。`gui.jsx` のマーカー `lesson mode` の中に常時マウント |
| `packages/scratch-gui/test/unit/lib/lessons/lesson-url.test.js` / `lesson-ids.test.js` / `test/unit/containers/lesson-url-opener.test.jsx` | URL の読み方・対応表・GA のイベントの unit テストと、公開した id を変えないことのデータのテスト |
| `packages/scratch-gui/test/unit/lib/lessons/published-courses.test.js` / `published-courses.json` | 公開したコースの構成の台帳と、途中で変えていないかの見張り（上の「id の決まり」） |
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

## 設定・データ永続化

| 種類 | キー | 説明 |
|------|------|------|
| URL パラメータ | `lesson` | `<コース id>/<レッスン id>/<チャレンジ id>`（後ろは省いてよい）。そのチャレンジを始める・レッスン表を開く（上の「レッスンを URL で開く」） |
| localStorage | `smalruby:lessonProgress` | チャレンジ ID → できた日時（とコース・レッスン） |
| localStorage | `smalruby:lessonReadiness` | じゅんびチェックの記録（コース → 土台のチャレンジ → `{correct, answeredAt, clearedAt?}`）と、「先にじゅんびチェックをする？」を聞いた日時（コース → 日時）、記録を消した日時（`clearedAt?`）。下の「じゅんびチェック」 |
| localStorage | `smalruby:lessonAssignmentConsent` | 本人の確認の答え（課題 × 席 × 席に入った人（参加した時刻、無ければトークンの短いハッシュ）→ `{answer: mine\|cleared\|none, beforeIds, decidedAt}`。新しいものから 50 件） |
| localStorage | `smalruby:lessonRole` | ペアのチャレンジで生徒が前回**選んだ**役と、そのときの出席番号のペアの印（`{role: 'shimaraby'\|'shimacat', pair: '3-7'\|null}`）。既定の役・出席番号で決まった役は書かない |
| localStorage | `smalruby:lessonSpotlightSeen` | チャレンジ ID → はじめて開いた日時（ヒントのスポットライトを 2 回目から出さないため） |
| localStorage | `smalruby:lessonAnnouncementsSeen` | 一度押したお知らせの id の配列（「新しい」の印を出さないため） |
| localStorage | `smalruby:tutorialSeen` | レッスン表を開くと `true` を書く（`tutorial-onboarding` reducer の `markTutorialSeen`）。いまは読む画面が無い（「レッスン」ボタンの下の吹き出しは出さないため） |
