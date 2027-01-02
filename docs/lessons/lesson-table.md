# レッスン — レッスン表

> 全体は [`README.md`](README.md)。

レッスン表の画面と、関連する教材。

## レッスン表

メニューバーの「レッスン」ボタン（upstream の「チュートリアル」ボタンがあった場所）を押すと開くモーダル
（`components/lessons-library/`。フルスクリーン）。SP / iPad の `MobileGui` ではドロワーの「レッスン」から開く。

見た目はスモウルビーの「スプライトを選ぶ」画面（`components/library/`）や Scratch の「チュートリアルを選ぶ」
画面に近い形にそろえる（児童・生徒が見慣れているため）。部品も同じもの（`Filter` / `Divider` / `TagButton`）を使う。

![レッスン表（1300×600）](screenshots/0302-lessons-library-1300x600.png)

- **上の帯**: 紫のヘッダー（← 戻る ／ 「レッスンを選ぶ」）、その下の薄い紫の帯に**検索ボックス** ＋ 区切り ＋
  **言語のボタン**（選んでいるものはオレンジ・`aria-pressed`）。言語のボタンは**コースがある言語だけ**出す
  （いまは「ブロック」「Ruby」「日本語」。「日本語」は高校の「情報Ⅰ」のコースで、英語の表示では出さない。`libraryLanguages`）。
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
- **高校の「情報」の知らせ**: ジャンルの段の右端に、1 行のリンク「高校の「情報」も、スモウルビーで学べます」を出す。
  授業の外で進める生徒が、次のレッスンを選ぶときに、いまのコースの先に続きの勉強があると目に入るようにするため。
  部品は生徒のふりかえりと同じ（[`../classroom/screens/student-reflection.md`](../classroom/screens/student-reflection.md) の「高校の「情報」の知らせ」）。

  | 決まり | 中身 |
  |---|---|
  | 出す条件 | レッスンの記録（`smalruby:lessonProgress`）に、「チャットをつくろう」か「自動でセンサーとモーターでうごかそう」のチャレンジが 1 つ以上ある（レッスン 0 も数える・`hasStartedHighSchoolJohoCourse`）。途中でも、全部終えたあとでも出る。表を開いたまま記録が変われば、その場で出る・消える |
  | 出さない所 | Ruby と日本語の一覧・クラスの課題だけのレッスン表・「できた！」の画面。検索でジャンルの段が消えたあいだは、一緒に消える |
  | 押すと | 高校生向けの案内のページ（`/guide/high-school-joho/?from=lessons`）が新しいタブで開く。レッスン表も作品も、そのまま残る |
  | 言葉と幅 | 日本語とにほんごの表示だけ。幅 1024px 以上では出す。744〜1023px では 1 行に入れば出す。スマホの大きさでは出さない。1 行に入らなければ、どの幅でも知らせのほうを出さない（段の高さもジャンルの場所も変えない） |
  | 消し方 | × は付けない。動かず、入れかわらない |

  ![ジャンルの段の右に、高校の「情報」の知らせ（1300×600）](screenshots/0316-lessons-library-high-school-1300x600.png)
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
  （`border-style: dashed`）。できたら ☆ は ✓ の左。レッスンの「n / m」とコースのバーには数えない（[`data.md`](data.md) の「必須と発展」）。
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
  （[`analytics.md`](analytics.md) の「GA の計測」）。`url` が `null` の教材はリンクなしで題名だけ。書籍の章（`kirakira-ruby-ch1`〜`ch6`）は、出版社（日経 BP）が書籍を公式に紹介しているページ（`KIRAKIRA_RUBY_URL`）へ飛ぶ。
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
| `high-school-joho-notice` | a | 高校の「情報」の知らせ（ジャンルの段の右端。1 行に入らないあいだは `visibility: hidden`） |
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
