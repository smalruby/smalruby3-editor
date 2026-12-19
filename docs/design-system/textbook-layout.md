# 教科書の画面を崩さない

> **🆕 Smalruby 独自** — 授業で使う教科書の「Scratch を始める」画面に、最初の画面をそろえる決まり。

検索やブックマークで開いた生徒・先生の多くは、教科書の手順を順に追っている。最初の画面が教科書と違うと、
「書いてあるボタンが見つからない」で止まる。そこで、**最初の画面は、いちばん新しい教科書とほぼ一致させ、
最初期の教科書とも、できる範囲で違和感を少なくする**。

## 決まり

| 決まり | 値（トークン） | なぜ |
|---|---|---|
| 最初の画面に出すものは、教科書に近づける。増えた機能は、要るときだけ出す | 便利な機能は既定で切（`smalruby:handyFeatures` が無い） | 教科書より多いボタンは、生徒と先生が探す手間になる |
| パレットをたたむ（◀）・カメラ（コードの場所と、ルビー・日本語のタブ）・バックパックは、設定のメニューの「便利な機能を使ってみる」が入のときだけ出す | `textbookLayout.handyFeatures` | 主に説明の資料を作るときに使う。授業では出さなくても困らない |
| スマホの画面（`MobileGui`）では、パレットをたたむ（◀）・カメラ・バックパックをいつも出す | `textbookLayout.mobileGui`（端末に覚えない）・`selectHandyFeaturesShown` | スマホの画面は教科書に無い。ドロワーに便利な機能の切りかえが無く、狭い画面ではパレットをたたんでコードの場所を空ける。サイドレールのバックパックのボタンも、バックパックが無いと効かない。抜けるとき（PC モードに切りかえた・画面を広げた）は、便利な機能が切ならたたんだパレットを開く（PC の画面に ◀・▶ が無く、開けなくなるため・`leaveMobileGuiActions`） |
| すでに使っている人の画面から、使っているものを消さない。クラス・便利な機能の跡がある端末は、前の画面で始める | 下の「状態の読み書き」の跡 | 版を上げただけで、授業で使っている「クラス」やバックパックの中身が見えなくなると困る |
| メニューバーの「クラス」は、その端末が一度クラスを使ってから出す | `textbookLayout.classroomUsed`（`smalruby:classroomUsed`） | 教科書に「クラス」は無い。初めては URL か、設定のメニューの「クラスに参加...」から入る |
| 自分から出てくる案内の吹き出し（ようこそ・新しい版の知らせ）は、授業の時間には出さない。新しい版の知らせは、授業の時間のあとに出す | `CLASS_HOURS`（既定 `mon-fri 08:00-17:00`・端末のローカルの時刻） | 教科書が示す所にかぶる。新しい版の知らせを押すと読み直して作りかけが消える。家や授業の外では出す。授業で使うための吹き出し（提出しよう・AI の案内・レッスンのヒント・クラス管理の説明）は、授業の時間にも出す |
| コードの上には「不具合を報告」だけを、ルビーと日本語のタブのときだけ出す | — | 教科書のコードの上にリンクは無い。フィードバックとプライバシーポリシーは「?」のメニューに置く |
| メニューバーの「レッスン」の右に「チュートリアル」を置く（「?」のメニューの「チュートリアル」も残す）。デバッグは「?」のメニューだけ | `menu-bar-tutorials`（`lessons button` の中の `tutorials button`） | 教科書のメニューは「設定／ファイル／編集／作品名／チュートリアル」。教科書の手順で「チュートリアル」を探す生徒・先生が止まらないようにする。アイコンは教科書と同じ電球。幅 1024px 以下は、ほかのボタンと同じく文字を消してアイコンだけにする（レッスン・チュートリアルとも `title` があり、ポインタを当てると名前が出る。2 つを見た目で見分けるアイコンは、モックアップで人間と相談中） |
| 設定は、歯車のアイコンと「設定」の文字のままにする | — | 最初期の教科書の「地球儀」とは違うが、いまは地球儀のアイコンだけのほうが違和感が大きい（人間の判断・2026-12-18） |
| この表に無いもの（舞台の既定「中」・スプライトの欄・日本語のタブ・レッスン・色）は変えない | — | Chromebook は縦が 600 しかない。色は紫のまま |

iPad（幅 744〜1023）は PC と同じ画面なので、PC の決まりに従う。スマホのドロワーの「クラス」は、PC の設定のメニューの
「クラスに参加...」にあたる入り口なので、そのまま出す（メニューバーのように見えている所ではない）。

入・切は、設定のメニューのほかの項目と同じチェックの印にする（`check.svg`。[`components/menus.md`](components/menus.md)）。新しい形は作らない。

## 状態の読み書き

状態は `reducers/textbook-layout.js` がページを開いたときに決める。跡から入にしたものは記録して、次からはその記録で決める。

### クラスを使ったことがある（`textbookLayout.classroomUsed`）

次の跡が 1 つでもあれば使ったとみなし、`smalruby:classroomUsed` に `true` を書く。**一度書いたら消さない**
（クラスから抜けても・ログアウトしても・「表示を最初に戻す」でも消さない）。キーは、それぞれの置き場のモジュールの定数を使う。
reducer が React の hooks や UI の部品を読みこまないように、hooks・パネルのキーは、キーだけのモジュール（`lib/classroom-teacher-storage-keys.js`）に置く。

| 跡 | 置き場 | だれ | いつ消えるか | 定数の場所 |
|---|---|---|---|---|
| `smalruby:classroomUsed` | localStorage | 生徒・先生 | 消さない | `reducers/textbook-layout.js` |
| `smalruby:classroom`（参加中の記録） | localStorage（古い版は sessionStorage） | 生徒 | クラスから抜けると消える | `reducers/classroom.js` |
| `smalruby:classroom:classSeatIds`（クラスごとの出席番号） | localStorage | 生徒 | 抜けても残る | `lib/classroom-class-seat-ids-storage.js` |
| `smalruby:classroom:lastSeats`（前に座った席） | localStorage | 生徒 | 抜けても残る | `lib/classroom-last-seats-storage.js` |
| `smalruby:lessonAssignmentConsent`（課題のレッスン） | localStorage | 生徒 | 残る（上限 50） | `lib/lessons/lesson-progress-sync.js` |
| `smalruby:classroomTeacher`（先生のログインの記録） | localStorage | 先生 | ログアウト・復元の失敗で消える | `lib/classroom-teacher-session.js` |
| `smalruby:classroomTeacherToken` | sessionStorage | 先生 | タブを閉じると消える | `lib/classroom-teacher-session.js` |
| `smalruby:classroomTeacherPanelPosition` | localStorage | 先生 | 残る | `lib/classroom-teacher-storage-keys.js` |
| `smalruby:classroomNotifications` | localStorage | 先生 | 残る | `lib/classroom-teacher-storage-keys.js` |
| `smalruby:sharedAuthorProfile` | localStorage | 先生 | 残る | `lib/shared-author-profile.js` |
| `smalruby:classroom:standardSchool`（標準課題の学校の種類） | localStorage | 先生 | 残る | `lib/classroom-standard-school-storage.js` |
| `smalruby:classroom:sharedRecommendLater`（推薦の［あとで］） | localStorage | 先生 | 残る | `lib/shared-recommend-later-storage.js` |
| `smalruby:classroomOverallGrade:<クラス>`（総合の評価の設定） | localStorage | 先生 | 残る | `lib/classroom-teacher-storage-keys.js` |
| URL の `?classcode=` | URL | 生徒 | 参加で消費 | — |

開いたあとは、生徒の参加（`SET_SESSION`）と先生のログイン（`SET_TEACHER_LOGGED_IN`）でも記録する。

### 便利な機能（`textbookLayout.handyFeatures`）

| `smalruby:handyFeatures` | バックパック（`smalrubyBackpack`。`lib/backpack-local-storage.js`） | 始めの状態 |
|---|---|---|
| `true` | どれでも | 入 |
| `false` | どれでも | 切（人間が切にした・「表示を最初に戻す」。跡より優先する） |
| 無い | 中身がある | 入。`true` を書く |
| 無い | 空・無い | 切 |

URL の `?features=handy` で開いたときは、上の表より優先して入で始め、`smalruby:handyFeatures` には書かない
（バックパックの跡から `true` を書くこともしない）。テスト・確かめの道具・先生が配る URL を一度開いただけで、
端末の既定が変わらないようにするため。開いたあとに人間が設定のメニューで切りかえたときは、ふだんどおり覚える。

## 困ったとき

設定のメニューの「表示を最初に戻す」で、ひとつの操作で最初の画面に戻せる。

- 戻すもの: 言語（ブラウザの言語）・色のモードとテーマ・ルビーのバージョン（v2）・表示モード（自動）・舞台の大きさ（中）・
  ルビーのタブの文字の大きさ・命令一覧の開け閉め・便利な機能（切。`smalruby:handyFeatures` に `false` を書き、バックパックの跡で入に戻らないようにする）・たたんだパレット（開く）。
- 残すもの: 作品・クラスの記録とログイン・ブロックの表示・自動置換・レッスンの進み。
- 戻す前に確かめる（`window.confirm`）。

## これからの版の上げ方（人間の決定・2026-12-18）

- **最初の画面を、みんなに向けて変えない。** 版を上げてトップの画面の UI・UX を変えるときは、
  クラス管理を使っている先生にお知らせの機能で知らせ、**クラス管理でオンにしたクラスにだけ**新しい UI・UX を有効にする。
- 新しい機能も「便利な機能」かクラスの設定に入れ、検索やブックマークで開いた人の最初の画面には出さない。

## 画面を確かめるとき

- 授業の時間を端末で無くす: `localStorage.setItem('smalruby:classHours', 'off')`（同じ書き方でほかの時間も書ける）。
- 便利な機能を入にする: URL に `?features=handy` を付ける（その画面のあいだだけ。端末には覚えない。ほかの `features` の値と `?features=classroom,handy` のように並べられる）。端末に覚えさせるときは、設定のメニューの「便利な機能を使ってみる」、または `localStorage.setItem('smalruby:handyFeatures', 'true')`。
- 確かめる大きさ: 1366×768（見える縦は約 600）と、ふつうの PC。スマホ（844×390）と iPad（768×1024・1024×768）も見る。
