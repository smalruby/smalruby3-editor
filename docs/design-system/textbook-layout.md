# 教科書の画面を崩さない

> **🆕 Smalruby 独自** — 授業で使う教科書の「Scratch を始める」画面に、最初の画面をそろえる決まり。

検索やブックマークで開いた生徒・先生の多くは、教科書の手順を順に追っている。最初の画面が教科書と違うと、
「書いてあるボタンが見つからない」で止まる。そこで、**最初の画面は、いちばん新しい教科書とほぼ一致させ、
最初期の教科書とも、できる範囲で違和感を少なくする**。

## 決まり

| 決まり | 値（トークン） | なぜ |
|---|---|---|
| 最初の画面に出すものは、教科書に近づける。増えた機能は、要るときだけ出す | 便利な機能は既定で切（`smalruby:handyFeatures` が無い） | 教科書より多いボタンは、生徒と先生が探す手間になる |
| パレットをたたむ（◀）・カメラ（コードの場所と、ルビー・日本語のタブ）・バックパックは、設定のメニューの「便利な機能を使ってみる」が入のときだけ出す。クラスに参加しているだけでは出さない | `textbookLayout.handyFeatures` | 主に説明の資料を作るときに使う。授業では出さなくても困らない。設定の名前は、押してみたくなる名前にする |
| バックパックに中身があるあいだは、「便利な機能を使ってみる」を切にできず、「設定のリセット」の中の 2 つ（「表示の設定をリセット...」「すべての設定と記録をリセット...」）も押せない。どの項目も非活性にし、ホバーのツールチップで理由を出す（アラートは出さない） | `textbookLayout.handyFeatures`・バックパックの中身 | 設定で、利用者が作ったもの（バックパックの中身）を見えなくしない（`.claude/rules/user-content-settings.md`）。中身を空にすれば切にできる |
| スマホの画面（`MobileGui`）でも、便利な機能の入・切に従う。いつも出すのは ◀ だけ。カメラとバックパック（サイドレールのボタンを含む）は入のときだけ出す。ドロワーに「便利な機能を使ってみる」と「設定のリセット」を置く | `textbookLayout.mobileGui`（端末に覚えない）・`selectPaletteToggleShown`（◀）・`selectHandyFeaturesShown`（カメラ・バックパック） | 狭い画面ではパレットをたたんでコードの場所を空けたいので、◀ はいつも要る。フラグ（`smalruby:handyFeatures`）は PC とスマホで共通で、どちらで切りかえても両方に効く。iPad は PC と同じ。抜けるとき（PC モードに切りかえた・画面を広げた）は、便利な機能が切ならたたんだパレットを開く（PC の画面に ◀・▶ が無く、開けなくなるため・`leaveMobileGuiActions`） |
| すでに使っている人の画面から、使っているものを消さない。クラス・便利な機能の跡がある端末は、前の画面で始める | 下の「状態の読み書き」の跡 | 版を上げただけで、授業で使っている「クラス」やバックパックの中身が見えなくなると困る |
| メニューバーの「クラス」は、その端末が一度クラスを使ってから出す | `textbookLayout.classroomUsed`（`smalruby:classroomUsed`） | 教科書に「クラス」は無い。初めては URL か、設定のメニューの「クラスに参加...」から入る |
| 自分から出てくる案内（ようこその吹き出し・新しい版の知らせの札）は、授業の時間には出さない。新しい版の知らせは、授業の時間のあいだに来ても捨てずに、授業の時間のあとに出す | `CLASS_HOURS`（既定 `mon-fri 08:00-17:00`・端末のローカルの時刻） | 教科書が示す所にかぶる。新しい版の知らせを押すと読み直して作りかけが消える。家や授業の外では出す。授業で使うための吹き出し（提出しよう・AI の案内・レッスンのヒント・クラス管理の説明）は、授業の時間にも出す |
| コードの上には「不具合を報告」だけを、ルビーと日本語のタブのときだけ出す | — | 教科書のコードの上にリンクは無い。フィードバックとプライバシーポリシーは「?」のメニューに置く |
| メニューバーの並びは「設定／ファイル／編集／作品名／レッスン」。メニューバーに「チュートリアル」のボタンを置かない。「クラス」は使った端末だけに出し、「?」は右の端 | — | 教科書のメニューの最後は「チュートリアル」だが、チュートリアルは児童がそのままでは進められず、動画もそのままでは見られないので、授業の入り口に置くのは向かない。教科書と違うことは受け入れる |
| 「?」のメニューの「チュートリアル」とデバッグは残す。「?」とメニューバーのメニュー（設定・ファイル・編集・レッスン・クラス）の全部の項目について、押した数を GA4 で測る。数を見て、使われていない項目は消す（消す基準はあとで人間が決める） | GA4 のイベント `menu_item`（個人を特定する値は送らない・項目の一覧は [`docs/menu-bar/README.md`](../menu-bar/README.md) の「GA の計測」・[`docs/analytics/README.md`](../analytics/README.md)） | 使われない項目は、保守にむだな手間がかかる |
| 設定は、歯車のアイコンと「設定」の文字のままにする | — | 最初期の教科書の「地球儀」とは違うが、いまは地球儀のアイコンだけのほうが違和感が大きい。いまの Scratch と同じにして、いつでも Scratch に戻れるようにする（Scratch への敬意・人間の判断・2026-12-20） |
| 舞台の大きさのボタン（小・中・大・全画面）は、いまのまま出す | — | 授業で使っている |
| この表に無いもの（舞台の既定「中」・スプライトの欄・日本語のタブ・レッスン・色）は変えない | — | Chromebook は縦が 600 しかない。色は紫のまま |

iPad（幅 744〜1023）は PC と同じ画面なので、PC の決まりに従う。スマホのドロワーの「クラス」は、PC の設定のメニューの
「クラスに参加...」にあたる入り口なので、そのまま出す（メニューバーのように見えている所ではない）。

入・切は、設定のメニューのほかの項目と同じチェックの印にする（`check.svg`。[`components/menus.md`](components/menus.md)）。新しい形は作らない。

## 設定のメニューの並び

設定のメニューは、使う人で分けて並べる。生徒が使うものを上に、便利な機能をその下に、いま使っていないものを次に置き、
先生が使う「クラス管理...」は**いちばん下**に置く。`---` は区切りの線（`MenuSection` を分ける）。

```
言語
カラーモード
表示モード
クラスに参加...          （クラスをまだ使っていない端末だけ）
---
便利な機能を使ってみる
設定のリセット ▶          （中: 表示の設定をリセット... / すべての設定と記録をリセット...）
---
ルビー
ブロック表示...
---
クラス管理...            （クラス管理が使えるとき。`isClassroomConfigured()`。使えないときは区切りの線ごと出さない）
```

- 「クラス管理...」は、先生が設定の中でもっともよく使う項目。メニューの途中に置くと、ほかの項目が出る・出ないで
  場所が変わって探すことになるので、**いつも同じ所（いちばん下）**に置く（人間の判断・リリース確認）。
- 「設定のリセット」は 1 つのサブメニューにまとめる。めったに使わない 2 つの項目でメニューを長くせず、取り消せない操作を
  うっかり押さないようにするため。開き方は、ほかのサブメニューと同じ（クリックでもホバーでも開く・`components/menu/menu.css`）。
- 「ルビー」（Ruby の版）は互換性のためだけにあり、もっとも使わない。
- 「ブロック表示...」は、レッスンの機能があるので、いまは使っていない。
- 「クラスに参加...」は生徒の入り口なので、教科書の 2 つの項目（`TextbookSettingsItems`）から分けて、表示モードのすぐ下に出す
  （`TextbookJoinItem`。どちらも `components/menu-bar/textbook-settings-items.jsx`）。
- スマホのドロワーの「設定」も同じ考えで並べる: 言語 → 便利な機能を使ってみる → 設定のリセット（押すと下に 2 つ開く） → ルビー → クラス管理...
  （ドロワーに無い項目は除く。表示モードは「PC の画面にする」、クラスへの参加は「クラス」として、設定の外にある）。

## 状態の読み書き

状態は `reducers/textbook-layout.js` がページを開いたときに決める。跡から入にしたものは記録して、次からはその記録で決める。

### クラスを使ったことがある（`textbookLayout.classroomUsed`）

次の跡が 1 つでもあれば使ったとみなし、`smalruby:classroomUsed` に `true` を書く。**一度書いたら消さない**
（クラスから抜けても・ログアウトしても・「表示の設定をリセット」でも消さない。消すのは「すべての設定と記録をリセット」だけ）。キーは、それぞれの置き場のモジュールの定数を使う。
reducer が React の hooks や UI の部品を読みこまないように、hooks・パネルのキーは、キーだけのモジュール（`lib/classroom-teacher-storage-keys.js`）に置く。

| 跡 | 置き場 | だれ | いつ消えるか | 定数の場所 |
|---|---|---|---|---|
| `smalruby:classroomUsed` | localStorage | 生徒・先生 | 消さない | `reducers/textbook-layout.js` |
| `smalruby:classroom`（参加中の記録） | localStorage（古い版は sessionStorage） | 生徒 | クラスから抜けると消える | `reducers/classroom.js` |
| `smalruby:classroom:classSeatIds`（クラスごとの出席番号） | localStorage | 生徒 | 抜けても残る | `lib/classroom-class-seat-ids-storage.js` |
| `smalruby:classroom:lastSeats`（前に座った席） | localStorage | 生徒 | 抜けても残る | `lib/classroom-last-seats-storage.js` |
| `smalruby:lessonAssignmentConsent`（課題のレッスン） | localStorage | 生徒 | 残る（上限 50） | `lib/lessons/lesson-progress-sync.js` |
| `smalruby:classroomTeacher`（先生のログインの記録） | localStorage | 先生 | ログアウト・復元の失敗で消える | `lib/classroom-teacher-session.js` |
| `smalruby:classroomTeacherToken` | sessionStorage | 先生 | ログアウト・ログイン切れ・タブを閉じると消える | `lib/classroom-teacher-session.js` |
| `smalruby:classroomTeacherPanelPosition` | localStorage | 先生 | 残る | `lib/classroom-teacher-storage-keys.js` |
| `smalruby:classroomNotifications` | localStorage | 先生 | ログアウト・ログイン切れで消える | `lib/classroom-teacher-storage-keys.js` |
| `smalruby:sharedAuthorProfile` | localStorage | 先生 | ログアウト・ログイン切れで消える | `lib/shared-author-profile.js` |
| `smalruby:classroom:standardSchool`（標準課題の学校の種類） | localStorage | 先生 | 残る | `lib/classroom-standard-school-storage.js` |
| `smalruby:classroomStandardPlans`（割り当ての途中の標準課題） | localStorage | 先生 | 残る | `lib/classroom-standard-plan-storage.js` |
| `smalruby:classroomStandardNotes`（割り当てで「なにもしない」と決めた印・席の数を変えた理由） | localStorage | 先生 | 残る | `lib/classroom-standard-note-storage.js` |
| `smalruby:classroom:googleImportSearch`（Google Classroom から取り込む画面で探した言葉。先生ごと） | localStorage | 先生 | 残る | `lib/classroom-google-import-storage.js` |
| `smalruby:classroom:sharedRecommendLater`（推薦の［あとで］） | localStorage | 先生 | 残る | `lib/shared-recommend-later-storage.js` |
| `smalruby:classroomOverallGrade:<クラス>`（総合の評価の設定） | localStorage | 先生 | 残る | `lib/classroom-teacher-storage-keys.js` |
| URL の `?classcode=` | URL | 生徒 | 参加で消費 | — |

開いたあとは、生徒の参加（`SET_SESSION`）と先生のログイン（`SET_TEACHER_LOGGED_IN`）でも記録する。

### 便利な機能（`textbookLayout.handyFeatures`）

| `smalruby:handyFeatures` | バックパック（`smalrubyBackpack`。`lib/backpack-local-storage.js`） | 始めの状態 |
|---|---|---|
| どれでも | 中身がある | 入。`true` を書く（`false` でも。中身があるあいだは切にできないため） |
| `true` | 空・無い | 入 |
| `false` | 空・無い | 切（人間が切にした・「表示の設定をリセット」） |
| 無い | 空・無い | 切 |

バックパックに中身があれば、便利な機能の全部を入にする（バックパックだけのフラグは作らない）。
バックパックを使えるほど慣れている人なら、全部が出ても困らないため。

URL の `?features=handy` で開いたときは、上の表より優先して入で始め、`smalruby:handyFeatures` には書かない
（バックパックの跡から `true` を書くこともしない）。テスト・確かめの道具・先生が配る URL を一度開いただけで、
端末の既定が変わらないようにするため。開いたあとに人間が設定のメニューで切りかえたときは、ふだんどおり覚える。

開いたあとも、バックパックに中身があるか（`textbookLayout.backpackHasContents`。端末に覚えない）を見張る。

- バックパックへ入れた・出したときは、`lib/backpack-api.js` が `smalruby:backpack-changed` の window のイベントを出し、
  `containers/backpack-contents-watcher.jsx`（PC とスマホの両方の画面で常にマウント）が `setBackpackHasContents` で知らせる。
  ほかのタブでの出し入れは `storage` のイベントで知る。
- 中身が入ったら、便利な機能を入にして `true` を書く。中身があるあいだは `setHandyFeatures(false)` を受けつけない
  （覚えた値も変えない）。空にすれば、ふだんどおり切にできる。
- 設定のメニューの「便利な機能を使ってみる」は、中身があるあいだ非活性（不透明度 0.5・`aria-disabled`）にし、
  ホバーのツールチップ（`title`）で「バックパックに中身があるあいだは切にできません。」と出す。押してもメニューは閉じない。
  形はメニューのほかの押せない項目とそろえ、`<li>`（`MenuItem`）に `.disabled`（`menu-bar.css`）と `title`・`aria-disabled` を付ける。
  項目の左右の余白にポインタを当ててもツールチップが出て、カーソルもほかの押せない項目と同じ（pointer のまま）。
- 「設定のリセット」の中の 2 つも同じ形で非活性にし、それぞれのツールチップで「バックパックに中身があるあいだはリセットできません。」と出す。
  親の「設定のリセット」は開ける（中を見て、押せない理由が分かるようにするため）。
  押しても何も起きず、メニューも閉じない。アラートは出さない（自動で閉じないアラートはじゃまなので、押せない形で伝える）。

  ![バックパックに中身があるあいだの設定のメニュー](screenshots/0103-settings-handy-features-locked.png)

- 判定は `selectHandyFeaturesLocked`（Redux）と `readBackpackHasContents`（`lib/backpack-local-storage.js`。localStorage を直に読む）。
  スマホのドロワーも同じものを使う。ドロワーでは「設定」の中（言語の下）に「便利な機能を使ってみる」（入は ✓）と
  「設定のリセット」（押すと下に 2 つ開く）を並べ、押せないあいだは同じく不透明度 0.5・`aria-disabled` にする。押したらドロワーを閉じて、変わった画面を見せる。

  ![スマホのドロワーの設定（便利な機能が入）](screenshots/0105-mobile-drawer-handy-features.png)
  ![バックパックに中身があるあいだのスマホのドロワー](screenshots/0106-mobile-drawer-handy-features-locked.png)

| 読み書きする所 | `smalruby:handyFeatures` | `smalrubyBackpack` |
|---|---|---|
| `reducers/textbook-layout.js`（始めの状態・`SET_HANDY_FEATURES`・`SET_BACKPACK_HAS_CONTENTS`） | 読む・書く | 読む |
| `lib/reset-display.js`（表示の設定をリセット） | 書く（`false`。中身が無いときだけ） | 読む |
| `lib/reset-all.js`（すべての設定と記録をリセット） | 消す（始めるのは中身が無いときだけ） | 読む・消す（中身が無いときだけ） |
| `containers/backpack-contents-watcher.jsx` | — | 読む |
| `lib/backpack-api.js`（入れる・出す・一覧） | — | 読む・書く（入れる・出すで知らせる） |
| `lib/backpack-mesh-v1-migration.js` | — | 読む・書く（中身の数は変えないので知らせない） |

## 困ったとき

設定のメニュー（スマホはドロワー）の「設定のリセット」に、戻す操作を 2 つ置く。PC とスマホのどちらで戻しても、両方に効く。

| 項目 | いつ使うか | 戻るもの |
|---|---|---|
| 表示の設定をリセット... | 画面が教科書と違って困ったとき | 表示の設定だけ。クラスの記録・レッスンの進みは残る |
| すべての設定と記録をリセット... | 共用の端末を次の人に渡すとき | この端末に残っているもの全部。初めての端末と同じ画面で始まる |

### 表示の設定をリセット

- バックパックに中身があるあいだは戻さない（戻すと便利な機能が切になり、バックパックの中身が見えなくなるため）。
  そのあいだ、項目は「便利な機能を使ってみる」と同じく非活性で、ホバーのツールチップで理由を出す（上の「バックパックに中身があるあいだ」）。
  アラートは出さない。`lib/reset-display.js` も、中身があるときは何もせずに `false` を返す（念のための守り）。

- 戻すもの: 言語（ブラウザの言語）・色のモードとテーマ・ルビーのバージョン（v2）・表示モード（自動）・舞台の大きさ（中）・
  ルビーのタブの文字の大きさ・命令一覧の開け閉め・便利な機能（切。`smalruby:handyFeatures` に `false` を書く。バックパックが空のときだけ戻すので、跡で入に戻ることはない）・たたんだパレット（開く）。
- 残すもの: 作品・クラスの記録とログイン・ブロックの表示・自動置換・レッスンの進み。
- 戻す前に、共通の確認のモーダル（[`components/confirm.md`](components/confirm.md) の「共通の確認のモーダル」）で確かめる。PC とスマホで同じ文
  （`components/menu-bar/textbook-settings-items.jsx` の `askResetDisplay`）。ボタンは［最初に戻す］と［やめる］。

![表示の設定をリセットする前の確認](screenshots/0406-reset-display-confirm.png)

### すべての設定と記録をリセット

`lib/reset-all.js` が消し、`components/reset-all-dialog/`（つなぎは `containers/reset-all-dialog.jsx`）で確かめる。

![すべての設定と記録をリセットの確かめの画面](screenshots/0107-reset-all-dialog-1280x800.png)

- **確かめの画面**: 最初の文で「保存した作品は消えません。」と伝え、続けて**この端末に本当にあるものだけ**を短く並べ、最後に残るものを書く。
  何が消えるかを読まずに押しても、いちばん心配なこと（作品）は最初の 1 文で分かるようにするため。
  クラスへの参加の行は、かっこの中にクラスの名前と出席番号のうち、**端末の記録にあるものだけ**を入れる（どちらも無ければ、かっこごと出さない）。
  はじめのフォーカスは［キャンセル］に置く（Enter で消してしまわないように）。決める方は［リセットする］。
  低い画面（授業の PC の 1300×600）では、文のところだけを送る。押せない理由の枠とボタンの段は、いつも見えるようにする。
  見出しは、閉じるボタン（×）の手前で折り返し、× と重ねない（幅 744px 以上はダイアログの幅 - 6.5rem、縦の細いスマホ（743px まで）は画面の幅 - 8.25rem。744px 以上で折り返すのは、長いひらがなの表示だけ）。日本語は語の途中で切らず、翻訳に入れた目印（U+200B）で折り返す（幅 320px のひらがなだけは入りきらず、語の途中で切れる）。
- **消すもの**:

  | 置き場 | キー |
  |---|---|
  | localStorage | `smalruby:` で始まるもの全部と、`smalrubyBackpack`（空のときだけ）・`mesh_v2_domain`・`hasIntroducedEditorManualSetThumbnail` |
  | sessionStorage | `smalruby:` で始まるもの全部と、`msal.` で始まるもの（Microsoft のログイン） |
  | Cookie | `scratchtheme`・`scratchblockstheme`（色のモードとテーマ） |

  新しく覚える値のキーは `smalruby:` で始める。そうすれば、ここに足さなくても消える。ほかの名前にするときは `lib/reset-all.js` の一覧に足す。
- **残すもの**: パソコンや Google ドライブに保存した作品・クラスに提出した作品・同じ場所のほかのアプリのキー。
- **クラスに参加しているとき**は、先にクラスから出て席を空ける（端末の記録だけを消すと、先生の画面で席が使用中のまま残る）。
  通信できないときも、5 秒で待つのをやめて端末の記録は消す。
  待っているあいだに別のタブでバックパックに物を入れても、止めずに、**バックパックだけを残して**ほかを全部消す
  （席は空いたので、前の人のクラスの名前・出席番号を端末に残さない）。中身があれば便利な機能は入で始まるので、バックパックは見えるまま。
- **先生の端末**では、ログインの記録と、総合の評価の設定（この端末にだけある）を、名前を出してから消す。
- **消したあと**は、URL のクエリとハッシュを外して読み込み直す（クエリに残ったタブ・クラス・作品の指定で始まらないように）。
  閉じていく画面が古い値を書き戻すことがあるので、`pagehide` でもう一度消す。
- **押せないとき**（どれも、利用者が作ったものを消さないため）:

  | 場面 | どうなるか |
  |---|---|
  | バックパックに中身がある | メニューの項目を押せない形にする（上の「バックパックに中身があるあいだ」） |
  | 開いている作品に保存していない変更がある | 確かめの画面は開き、［リセットする］が押せない。その画面の［コンピューターに保存する］で保存すると押せる |
  | クラス管理に途中の作業（返却していないコメントなど）がある | 確かめの画面は開き、［リセットする］が押せない。先に済ませるか、ログアウトする |

  ![保存していない変更があるとき](screenshots/0108-reset-all-dialog-unsaved-1280x800.png)
- スマホでは、ほかのモーダルと同じく画面いっぱいに出る。

  ![スマホの確かめの画面](screenshots/0109-mobile-reset-all-dialog.png)
- **受け入れる振る舞い**: 同じブラウザの別のタブでスモウルビーを開いていると、そのタブが覚えている値をあとから書き戻すことがある。
  渡す前にほかのタブを閉じてもらう。

## 日本語のタブ

日本語のタブは、いまのまま 5 つ目のタブに置く。教科書の手順で日本語のタブへ迷いこんだ生徒が困らないように、次の 3 つを守る。

### 重なりの順

日本語のタブは、ルビーのタブより下に重ねる。ルビーのタブの重なりの順は上げない（上げると音のタブの見た目が変わるため）。

- タブは左が上に重なる（上流の `.tab:nth-of-type(1〜3)` が 3・2・1）。4 つ目のルビーと 5 つ目の日本語は z-index を持たず、DOM で後ろの日本語が上に描かれていた。
- 日本語のタブ（`language-tabs.css` の `.japanese-tab`）を `z-index: -1` にして下げる。タブの並び（`gui.css` の `.tab-list`）を `isolation: isolate` で重なりの基準にするので、下げたタブもタブの並びの地より上に描かれ、押せる。
- 日本語のタブを選んだときは、上流の `.tab.is-selected`（4）でいちばん上に出る。

![日本語のタブがルビーのタブの下に重なる](screenshots/0513-tabs-japanese.png)

### 何もせずに戻ったら日本語モードを抜ける

- 日本語のタブを開き、プログラムを作らずにルビーかコードのタブへ戻ったら、ふつうのモードに戻す。
  「作らずに」は、開いたときの文から一度も書きかえず、実行もしていないこと。
- 戻したときは、日本語のタブを開く前のパレットのスクロールの位置と、選んでいたカテゴリを戻す。
- コンソールの拡張機能が足されたまま残ることは受け入れる。
- 例外は、日本語モードで作った作品を開いたときだけ（そのときは抜けない）。コードやルビーのタブで作ってから日本語のタブを開いたときは、例外に入れない。
  - 見分け方: 作品の印（`project.json` の `extensionStorage.smalrubyJapaneseMode` が `{ written: true }`）。
  - 受け持ち: 印を読む側（この例外と、下の「使える時刻」）はこの決まりの `containers/ruby-tab.jsx` と `lib/japanese-tab-lock.js`
    が受け持つ。作品を開いたとき（VM の runtime の `PROJECT_LOADED`）に印を読み、次の作品を開くまでの訪れを抜けないものにする。
    日本語のタブを開くと印が書き直されるので、印は開いたときにだけ読む。日本語のタブを開いているあいだに作品を開いたときは、その訪れの例外を新しい作品の印に合わせ直す
    （印のある作品なら抜けないものに、印の無い作品なら下ろして、1 回目の往復から抜けるようにする。日本語モードを使うレッスンは例外のまま）。
  - 生徒が自分で日本語モードを抜けたら（帯の「すべてのブロックを使う」・ルビーのタブ・拡張機能のボタン）、例外を下ろす。
    次の作品を開くまで、ふだんの「何もせずに戻ったら抜ける」にそろえる（作品を開いた直後に何もせずに往復したときは、これまでどおり抜けない）。
    日本語モードを使うレッスンは、抜けたあとも例外のまま。
  - 作り手: 印を書く・消すのは、日本語モードで作った作品を開くと日本語のタブに移る機能（`lib/dncl/dncl-project-mark.js`）。
    印の無いあいだは、この例外も使える時刻も働かない（どちらが先に入っても害が無い）。
  - 1 つにまとめる: `lib/japanese-tab-lock.js` の `JAPANESE_MODE_PROJECT_KEY`・`projectMadeInJapanese` は、
    `lib/dncl/dncl-project-mark.js` の `JAPANESE_MODE_STORAGE_KEY`・`hasJapaneseModeMark` と同じ値・同じ判定。
    両方が別々に作られているあいだの重なりなので、後から develop に入る側が、`dncl-project-mark.js` の
    `hasJapaneseModeMark`・`JAPANESE_MODE_STORAGE_KEY` を使う形に 1 つにまとめる（`japanese-tab-lock.js` の定数と判定を消す）。
    `projectMadeInJapanese` は VM を、`hasJapaneseModeMark` は VM の runtime を受け取るので、`hasJapaneseModeMark(vm && vm.runtime)` のように呼ぶ
    （名前だけ置きかえると印をいつも読めなくなる）。下の「読み書きする所」の表の `lib/japanese-tab-lock.js` の行も直す。
- ページを日本語のタブで開いたとき（`?tab=japanese`）と、レッスンのあいだは抜けない（日本語で書くつもりで開いているため）。
  日本語のタブを開いて日本語に直し終わる前に離れたときも、抜けない（何もしていないかを決める前のため）。

状態の読み書き（日本語モードの状態を読む所と、この決まりで変わるか）:

| 読み書きする所 | 読む / 書く | この決まりで変わるか |
|---|---|---|
| `reducers/dncl-mode.js`（`dnclMode`・`smalruby:dnclMode`） | 書く | 何もせずに離れると `false` を書く（ルビーのタブへ移ったときは、いままでどおり `switchLanguage`） |
| `containers/ruby-tab.jsx`（`japaneseVisitRef`・`projectMadeInJapaneseRef`・`leaveJapaneseModeUntouched`） | 読む・書く | 作品を開いたときに印を読んで覚え、印のある作品の訪れは抜けない（`keepJapanese`）。日本語のタブの訪れの途中で作品を開いたら、訪れの `keepJapanese` を新しい作品の印に合わせ直す（`lib/dncl/dncl-japanese-visit.js` の `noteJapaneseProjectOpened`）。生徒が自分で日本語モードを抜けたら（外から抜ける頼み・日本語モードのままルビーのタブを開いた）、覚えた印を下ろす。日本語のタブを別のタブから開いたときに訪れを始め、文の書きかえと実行（実行のボタン・緑の旗の `handleExecuteLine` と `PROJECT_RUN_START`）を記録する。コードなどのタブへ移ったときはエディタの文を Ruby に戻す（元に戻すの履歴も始めなおす）。ルビーのタブで書きかえた Ruby をブロックにするために日本語のタブへ一度戻るときは、新しい訪れにしない（パレットを戻す頼みを残す） |
| `containers/blocks.jsx`（パレットの絞り込み・`_keepPaletteBeforeHide`・`_restorePaletteIfRequested`） | 読む・書く | コードのタブを離れるときに場所を覚え、`paletteRestoreRequested` があればふつうのパレットに戻ったあとに戻し、頼みを消す（`clearPaletteRestoreRequest`）。拡張機能を足したときのスクロールより優先する |
| `components/dncl-mode-notice/`（コードのタブの帯） | 読む | `dnclMode` が `false` になるので出ない |
| `containers/extension-library.jsx`（日本語モードで足せる拡張機能の制限） | 読む | `dnclMode` が `false` になるので制限が外れる |
| コンソールの表示（`reducers/smalruby-console.js`・`hideSmalrubyConsole`） | 書く | コードなどのタブへ移ったときも、ルビーのタブと同じくコンソールを隠してステージに戻す。足された拡張機能は残る。甲子園の練習ゲームがあるときは、日本語のタブが出したコンソールだけを隠し、人が `>_` で出した・閉じたコンソールはそのままにする（[`code-tab.md`](code-tab.md) の「甲子園の練習ゲームの右の列」） |

### 日本語のタブを押せなくする

日本語モードで書けない命令を使ったあとは、しばらく日本語のタブを押せなくする。時刻を 2 つ localStorage に覚えて決める。

| 時刻 | 書くとき（するたびに書き直す） |
|---|---|
| 使える時刻 | 日本語のタブで文を書きかえた・実行した（開いただけでは書かない）。`?tab=japanese` の URL で開いた。日本語モードを使うレッスンを開いた。知らせの「それでも使う」を押した。日本語モードで作った作品（印のある作品）を開いた |
| 使えない時刻 | 日本語モードで使えない拡張機能を足した。使えないブロックを置いた・クリックして実行した。ルビーのタブで使えない命令を書いてブロックになった。そのようなブロックの入った作品を開いた（印のある作品は除く） |

- 甲子園とコンソールは、使えない拡張機能に数えない（`DNCL_EXTENSIONS` と同じ一覧）。アーテックロボは数える（通常モードで足しても押せなくなる）。
- Studuino モード（書きこんで動かす）の間は、この時刻と関係なく日本語のタブを押せない（「それでも切り替える」も出さない。`docs/studuino-mode/README.md` の「日本語モードとは同時に使わない」）。
- 判定: 使える時刻から `JAPANESE_TAB_LOCK_MINUTES` 分のあいだは押せる（使えない時刻より優先する）。そうでなく、
  使えない時刻から `JAPANESE_TAB_LOCK_MINUTES` 分のあいだは押せず、知らせを出す。
- `JAPANESE_TAB_LOCK_MINUTES` はビルドの値（repo の Variables）。既定は 35（50 分の授業で生徒が触る時間の最大）。最後の操作から数えるので、90 分の授業でも困らない。
- スマホのタブとキー操作も押せなくする。URL とレッスンからは押せなくしない（上の表のとおり、使える時刻を書く）。
- 共用の端末は考えない（すべての設定を元に戻す操作で扱う）。
- 知らせは、アラートの「お知らせ」（青・`INFO_BLUE`）。文は「今は日本語タブは使えません」。
  ボタン「それでも使う」を、上流の「クラスに入り直す」と同じ形で足す。閉じるボタンを付け、10 秒で消える。
  文とボタンは短くし、押せない理由は文に入れない（ボタンの文が長いと折れて、お知らせが縦に大きくなり、エディタを覆うため）。
  新しいトークンは作らない（クラス管理の `ClassroomToast` は使わない）。
- 時刻の名前は `smalruby:japaneseUsableAt`（使える時刻）と `smalruby:japaneseUnusableAt`（使えない時刻）。値はミリ秒。端末の時計を戻して未来になった時刻は数えない。
- パレット（ブロックの一覧）は描きなおすたびにブロックを作るので、パレットではクリックだけを数える。作品の読みこみ・スプライトの切りかえで作業場を作りなおすときは数えない。
- ルビーのタブで「使えない命令を書いてブロックになった」は、ブロックにしたスプライトのブロックに、日本語モードで使えないもの（影のブロックは数えない）があるかで決める。

時刻を読み書きする所:

| 場所 | 読む / 書く | 何をするか |
|---|---|---|
| `lib/japanese-tab-lock.js` | 読む・書く | 判定の純粋関数 `isJapaneseTabLocked`、時刻を書く `markJapaneseUsable`・`markJapaneseUnusable`、長さ `japaneseTabLockMinutes`（URL・ビルドの値・35 の順）、作品の印を読む `projectMadeInJapanese` と、作品を開いたときに時刻を書く `noteJapaneseProjectLoaded` |
| `lib/japanese-tab-lock-guard.js` | 読む・書く | タブを押したときの関門 `activateTabUnlessJapaneseLocked` と、お知らせのボタンの `switchToJapaneseAnyway` |
| `containers/gui.jsx`・`mobile-bottom-tabs.jsx`・`mobile-side-rail.jsx` | 読む | PC のタブ（クリックと矢印キー）とスマホのタブを関門に通す。日本語のタブのあいだにもう一度押したときは止めない |
| `containers/ruby-tab.jsx` | 書く | 日本語のタブでの書きかえ・実行と `?tab=japanese` で使える時刻、作品の読みこみ（VM の runtime の `PROJECT_LOADED`）で、印のある作品なら使える時刻、そうでなければ使えない時刻 |
| `lib/lessons/apply-setup.js` | 書く | 日本語モードを使うレッスン（`tab: 'japanese'` か `rubyMode: 'dncl'`）で使える時刻 |
| `containers/blocks.jsx` | 書く | 使えないブロックを置いた・クリックした（`createJapaneseUnusableBlockListener`） |
| `containers/extension-library.jsx` | 書く | 使えない拡張機能を足した |
| `lib/ruby-to-blocks-converter-hoc.jsx` | 書く | ルビーのタブで書いた使えない命令がブロックになった |

## これからの版の上げ方（人間の決定・2026-12-18）

- **最初の画面を、みんなに向けて変えない。** 版を上げてトップの画面の UI・UX を変えるときは、
  クラス管理を使っている先生にお知らせの機能で知らせ、**クラス管理でオンにしたクラスにだけ**新しい UI・UX を有効にする。
- 新しい機能も「便利な機能」かクラスの設定に入れ、検索やブックマークで開いた人の最初の画面には出さない。

## 画面を確かめるとき

- 授業の時間を端末で無くす: `localStorage.setItem('smalruby:classHours', 'off')`（同じ書き方でほかの時間も書ける）。
- 授業の時間と、日本語のタブを押せなくする長さは、URL のパラメータでも変えられる（`class_hours`・`japanese_tab_lock_minutes`。その画面のあいだだけ）。
  - `class_hours` の書き方は `smalruby:classHours` と同じ（例 `?class_hours=off`）。端末に覚えず、localStorage より優先する。
  - `japanese_tab_lock_minutes` は分の数（例 `?japanese_tab_lock_minutes=0` で押せなくしない）。読めない値は無視して、ビルドの値か既定の 35 にする。
  - 押せない状態を作るときは、開いたあとに `localStorage.setItem('smalruby:japaneseUnusableAt', String(Date.now()))`。
- 便利な機能を入にする: URL に `?features=handy` を付ける（その画面のあいだだけ。端末には覚えない。ほかの `features` の値と `?features=classroom,handy` のように並べられる）。端末に覚えさせるときは、設定のメニューの「便利な機能を使ってみる」、または `localStorage.setItem('smalruby:handyFeatures', 'true')`。
- 確かめる大きさ: 1366×768（見える縦は約 600）と、ふつうの PC。スマホ（844×390）と iPad の横（1024×768）も見る。
  iPad の縦（768×1024）は見た目の崩れを NG にしない（操作ができないときだけ直す・[`docs/mobile-ui/ui-ux.md`](../mobile-ui/ui-ux.md) の「3. iPad / 中サイズ desktop GUI」）。
