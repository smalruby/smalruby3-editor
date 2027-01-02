# レッスン — レッスンモード

> 全体は [`README.md`](README.md)。

レッスンをしているあいだの画面（課題バー・名前の札・data-testid・スクリーンショット）。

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
    吹き出しが出る、のどれでも。課題バーの `onCloseFullText`）、`showCompleted` で出し直す（[`done.md`](done.md) の「ふりかえりのクイズ」）。

  ![課題の全文（1300×600）](screenshots/0203-lesson-task-full-text-1300x600.png)

  ![画像つきの課題の全文（1300×600）](screenshots/0205-lesson-task-full-text-image-1300x600.png)

- **［どこがまだ？］**: 動かしたのに「できた！」が出ないとき、課題バーの「ガイド」の左に出す。押すと、課題の全文のパネルに
  「まだ」の印を付けて見せる。`taskParts`（[`goal.md`](goal.md) の「課題の文の言葉ごとの、できた・まだ」）のあるチャレンジだけ。
  - **出すとき**（`lib/lessons/try-watch.js`）: 「動かした」あとに、「できた！」が出ないまま**プログラムが止まった**とき。動き続ける
    プログラムでは、**10 秒**（`TRY_SECONDS`。チャレンジの `notYetSeconds` で変えられる。チャット 2-2 は 10 秒待つ課題なので 15 秒）
    たったとき。「聞いて待つ」の答えを待つあいだと、PC がスリープしていた時間は数えない。旗を押し直すと、時間は数え直す。
    チャットのように、答えてもまた聞くプログラムは、止まりも 10 秒動きもしないので、**3 回**（`TRY_ANSWERS`）答えたあと、また聞いたときに出す
    （正しい作品は、多くが 2 回までに「できた！」になる）。
  - **相手の返事を待つあいだ**: 相手から届くのを待つ課題（`goal` に `sentBy: 'remote'` がある）で、メッセージを送って止まったときは、返事で動く
    スクリプトが始まるまで、1.5 秒（`REPLY_WAIT_MS`。練習相手の返事は 0.5 秒あと）待つ。届かなければ、そこで出す。
  - **「動かした」に数えるもの**: 旗・スプライトを押した・その課題で使うキー（`goal` の `trigger.key`）を押した。ハットを置き忘れると
    何も始まらないので、始まりではなく、押したことを数える。ほかのキーとステージは、押してスクリプトが始まったときだけ数える。
    スプライトを引っぱって場所を変えただけ（押して始まるスクリプトが無いとき）は数えない。
  - **数えないもの**: 相手（練習相手）の合図で動いただけ・ブロックを押しただけ（`trigger.click` のある、ブロックを押す課題のほか）。
    ブロックを押す課題では、`trigger.click` の場所（`palette` = パレット・`codeArea` = スクリプトエリア・`any` = どちらでも）で
    押せば「動かした」に数える（0-3 はパレット、0-4 はスクリプトエリア、0-5 と 0-6 はどちらでも）。ハットの無いブロックも、
    動くかを自分で決めるハット（「音量 > 10 のとき」など）の付いたスクリプトも同じ。
  - 一度出たら「できた！」が出るまで残す。「できた！」・チャレンジを開き直す・役を変えると消え、また動かすまで出ない。
    できた印（✓）の付いたチャレンジを開き直したときも、ふつうに出す。
  - **パネル**: 文の上から見て初めてまだの 1 か所だけに、地の色・下線・「まだ」の札。できた言葉には ✓
    （ブロックが動いても、作品がまだその言葉のとおりでなければ付けない）。下に
    「『まだ』の所を読もう。作ってあるなら、もう一度ためしてみよう。」と［ヒントを見る］（前に見ていたページから開く）。相手を待つ言葉
    （`waitsForPartner`）が「まだ」なら、その上に「相手（練習相手）から送ってもらおう。」を太字で出す。
    答えのプログラムから描くアクティビティ図と、画像は出さない。開いたまま動かすと、印も動く。
  - **閉じ方**: 外を押す・Esc・もう一度押す。開くと、ヒントの吹き出しは小さくなる（同じページに戻れる）。
    マウス・タッチで押したときは、開いたままでも、どの閉じ方でも、次のスペースキー・矢印キーが作品に届く（課題バーのボタンは、どれも押したあとに
    フォーカスを残さない。`lib/release-button-focus.js`）。キーボードで開いたときはボタンにフォーカスが残り、Esc でボタンに戻る。
    マウスを乗せて出す全文・課題の文を押して開く全文には、印を付けない。

  ![［どこがまだ？］が出たところ（1300×600）](screenshots/0212-lesson-not-yet-button-1300x600.png)

  ![「まだ」の印の付いた全文（1300×600）](screenshots/0213-lesson-not-yet-panel-1300x600.png)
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
  （`hideHint` は閉じずに小さくする。[`hints.md`](hints.md) の「ヒントの吹き出し」の「小さくする」）。
  吹き出し（[`hints.md`](hints.md) の「ヒントの吹き出し」）は `containers/lesson-mode.jsx` の `<LessonTaskBar>` の次に置いた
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
`startChallenge` を呼べる（Playwright / Selenium から使う）。URL から開く道は[`lesson-url.md`](lesson-url.md) の「レッスンを URL で開く」（`?lesson=`）。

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
| `lesson-task-bar-not-yet` | button | ［どこがまだ？］（動かしたのに「できた！」が出ないときだけある。`aria-expanded`） |
| `lesson-task-bar-not-yet-mark` / `lesson-task-bar-not-yet-tag` | mark / span | パネルの中の、初めてまだの言葉と、その後ろの「まだ」の札 |
| `lesson-task-bar-done` | span | できた言葉の後ろの ✓（`data-words` = その言葉） |
| `lesson-task-bar-not-yet-partner` | span | パネルの「相手（練習相手）から送ってもらおう。」（相手を待つ言葉が「まだ」のときだけある） |
| `lesson-task-bar-not-yet-hint` | button | パネルの［ヒントを見る］ |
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
| `screenshots/0212-lesson-not-yet-button-1300x600.png` | 1300×600 で、1-3 の作品を動かしたのに「できた！」が出ず、［どこがまだ？］が出たところ |
| `screenshots/0213-lesson-not-yet-panel-1300x600.png` | 同じところで［どこがまだ？］を押し、「まだ」と ✓ の付いた全文を出したところ |
| `screenshots/0214-lesson-not-yet-panel-667x320.png` | SP 横（667×320）で、長い課題（チャット 3-1）のパネルを出したところ |
| `screenshots/0410-lesson-hint-activity-diagram-scroll-1300x600.png` | 大きい図をヒントの 1 ページ目で出したところ（チャット 4-4「`chat-l4-group`」。下限の大きさで、図の枠の中を縦と横にスクロールできる） |
| `screenshots/0411-lesson-hint-read-diagram-page1-1300x600.png` | 読んで作るチャレンジのヒント 1 ページ目（自動で開く。図・説明・答えは最後のページ）。見本は 0210 と同じ |
| `screenshots/0412-lesson-hint-read-diagram-page2-1300x600.png` | 読んで作るチャレンジ（チャット 1-4「`chat-l1-read-diagram`」）の 2 ページ目（試す） |
| `screenshots/0413-lesson-hint-read-diagram-answer-1300x600.png` | 0412 と同じチャレンジの 3 ページ目（答えのプログラム全体をブロックで描く。置き換えのボタンは無い・おわり） |
| `screenshots/0401-lesson-hint-1300x600.png` | ヒント 4（パレットを指す・はじめてなのでスポットライト・本物のブロック）を 1300×600 で開いたところ |
| `screenshots/0402-lesson-hint-667x375.png` | 同じヒントを SP 横（667×375）で開いたところ（パレットの右に収まる） |
| `screenshots/0403-lesson-hint-375x667.png` | 同じヒントを SP 縦（375×667。縦持ちゲートを閉じたあと）で開いたところ（収まらないのでパレットの中） |
| `screenshots/0404-lesson-hint-last-resort-1300x600.png` | 最後の手段のページ（うまく動かないときは・正解のプログラムを確認する・おわり） |
| `screenshots/0405-lesson-hint-check-answer-confirm-1300x600.png` | 「正解のプログラムを確認する」を押したあとの確認（やめる・正解のプログラムにする） |
| `screenshots/0406-lesson-hint-auto-open-1300x600.png` | チャレンジを始めたら自動で開いたヒントの 1 ページ目（1300×600） |
| `screenshots/0414-lesson-hint-minimized-1300x600.png` | ヒントを「－」で小さくしたところ（1300×600。課題バーの下・コードエリアの右上に「ヒント 4/9」と見出しの札。ステージの列にはかからない） |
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
| `screenshots/0316-lessons-library-high-school-1300x600.png` | 「チャットをつくろう」の途中で開いたレッスン表。ジャンルの段の右に、高校の「情報」の知らせ |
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
| `screenshots/0512-challenge8-count-variables-1300x600.png` | チャレンジ 8 のヒント 3 のときのパレット（変数「回数」を作ったあと。「変数」カテゴリに「変数を作る」と許可した変数のブロックだけ。「ブロック定義」は無い） |
| `screenshots/0513-challenge4-no-variables-1300x600.png` | チャレンジ 4 のパレット（変数を使わないので「変数」「ブロック定義」が無い） |
| `screenshots/0514-challenge4-repeat-hint4-1300x600.png` | チャレンジ 4 のヒント 4（帽子のブロック「1 キーが押されたとき」を置く） |
| `screenshots/0515-challenge4-repeat-hint8-1300x600.png` | チャレンジ 4 のヒント 8（「繰り返す」の中の 2 組めの ▼ を「Arctic」に変える。できあがりの並びで描く） |
| `screenshots/0516-challenge7-quiz-hint6-1300x600.png` | チャレンジ 7 のヒント 6（「もし〜なら でなければ」の下の口の「言う」を「ちがいます」に書きかえる） |
| `screenshots/0517-challenge9-broadcast-hint7-1300x600.png` | チャレンジ 9 のヒント 7（ペンギンの「あいさつを受け取ったとき」と「やあ！と 2 秒言う」） |
| `screenshots/0518-challenge3-click-say-hint7-1300x600.png` | チャレンジ 3 のヒント 7（ブロックの消し方。コードエリアを照らす。押して試すページより前） |
| `screenshots/0519-challenge3-click-say-hint8-1300x600.png` | チャレンジ 3 のヒント 8（最後のヒント「ステージのスプライトを押そう。話して、見た目がかわれば OK。」。ステージを照らす） |
| `screenshots/0520-challenge5-if-hint2-1300x600.png` | チャレンジ 5 のヒント 2（旗のブロックとつないだ「ずっと」） |
| `screenshots/0521-challenge5-if-hint3-1300x600.png` | チャレンジ 5 のヒント 3（空の穴の「もし <  > なら でなければ」） |
| `screenshots/0522-challenge6-ask-answer-hint3-1300x600.png` | チャレンジ 6 のヒント 3（「タイマーをリセット」の下に「なまえは？と聞いて待つ」） |
