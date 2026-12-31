# メニューバー

> **🔧 upstream 改良** — upstream にあるが Smalruby で機能を改良・拡張している
> **改良点**: ① **Smalruby ロゴ**に置換（upstream の Scratch ロゴから）。② **クラスルーム** ボタン追加。③ **Smalrubot ファームウェア** メニュー追加。④ **バージョン更新通知** バナー追加。⑤ **設定** メニューにクラスルーム管理を追加。⑥ **チュートリアル / デバッグ** のボタンをメニューバーから外し、右上の **「?」メニュー** の項目にした。⑦ 最初の画面を教科書にそろえる（「クラス」は一度使ってから・授業の時間はようこその吹き出しを出さない。[`docs/design-system/textbook-layout.md`](../design-system/textbook-layout.md)）。

## 概要

エディタ最上部の**メニューバー**。新規/開く/保存/ファイル名変更などのファイル操作、編集メニュー、設定メニュー、言語選択、アカウントメニュー、Smalruby 独自のクラスルームボタン・Smalrubot ファームウェアメニュー・バージョン更新通知などを集約する。

## ユーザーストーリー

- **小学生**として、Smalruby のロゴで自分が今何のアプリを使っているか確認したい
- **教師**として、メニューバーから直接「クラス」や「設定」にアクセスしたい
- **Smalrubot 利用者**として、ロボットのファームウェア書き込みをメニューから起動したい
- **長期間使っているユーザー**として、Smalruby に新しいバージョンが出たら通知してほしい
- **多言語ユーザー**として、画面右下の地球アイコンから言語を切り替えたい

## UI / 操作フロー

### メニューバー構成

| 要素 | 機能 |
|---|---|
| Smalruby ロゴ | アプリ識別（Smalruby 改良） |
| ファイルメニュー | 新規 / 開く / 保存 / Drive 連携 / URL ローダー / 作品をスマホで見せる（[`docs/play/`](../play/README.md)。クラスの設定が入のときだけ） |
| 編集メニュー | 元に戻す / やり直し / ターボモード切替 |
| 設定メニュー (⚙) | 言語 / カラーモード / 表示モード / クラスに参加 ／ 便利な機能を使ってみる / 設定のリセット ／ ルビー / ブロック表示 ／ クラス管理（Smalruby 改良） |
| クラスボタン | クラスルームモーダルを開く（Smalruby 独自。その端末が一度クラスを使ってから出す）|
| Smalrubot メニュー | ファームウェア書き込み（Smalruby 独自）|
| プロジェクトタイトル入力欄 | タイトル編集 |
| 共有 / 見る ボタン | upstream の Scratch アカウント機能（Smalruby では削減）|
| バージョン更新通知 | 新バージョン検出時にバナー表示（Smalruby 独自）|
| レッスン ボタン | レッスン表を開く（Smalruby 独自。upstream の「チュートリアル」ボタンの場所。[`docs/lessons/`](../lessons/)）|
| 「?」メニュー（右端） | チュートリアル / デバッグ / 不具合を報告 / フィードバックを送信 / ウェルカムをもう一度見る / スモウルビーについて / プライバシーポリシー / バージョン（Smalruby 独自構成。upstream はチュートリアル・デバッグをメニューバーのボタンとして出す）|

### 設定メニュー

![設定メニュー展開](screenshots/0101-settings-menu-1280x800.png)

設定メニューは使う人で分けて、区切りの線で 4 つにまとめる: **言語 / カラーモード / 表示モード / クラスに参加**（生徒）、**便利な機能を使ってみる / 設定のリセット**、**ルビー (バージョン切替) / ブロック表示**（いま使っていないもの）、**クラス管理**（先生）。カラーモードより下は Smalruby 独自追加。並びの決まりは [`docs/design-system/textbook-layout.md`](../design-system/textbook-layout.md) の「設定のメニューの並び」。

- **便利な機能を使ってみる**（`settings-handy-features`）: 入にすると、パレットをたたむ（◀）・カメラ（コードの場所と、ルビー・日本語のタブ）・バックパックが出る。切にすると、たたんだパレットを開く。スマホの画面では ◀ だけが切でもいつも出る。スマホではドロワーの「設定」に同じ項目（`mobile-drawer-handy-features`）と「設定のリセット」（`mobile-drawer-toggle-settings-reset`）がある。フラグは PC とスマホで共通。
- **クラスに参加...**（`settings-join-classroom`）: クラスをまだ使っていない端末だけに出る。生徒の参加の画面を開く。
- **設定のリセット**（`settings-reset`）: 押すと、次の 2 つのサブメニューが開く。バックパックに中身があるあいだは、2 つとも「便利な機能を使ってみる」と同じく非活性にし、ホバーのツールチップで理由を出す（サブメニューは開ける）。
  - **表示の設定をリセット...**（`settings-reset-display`）: 確かめてから、作品は残して表示の設定だけを最初に戻す（`src/lib/reset-display.js`）。
  - **すべての設定と記録をリセット...**（`settings-reset-all`）: 共用の端末を次の人に渡すときのもの。確かめの画面（`src/components/reset-all-dialog/`）を開き、この端末に残っている設定と記録を全部消して、初めての端末と同じ画面で始める（`src/lib/reset-all.js`）。保存した作品は消えない。

決まりと理由は [`docs/design-system/textbook-layout.md`](../design-system/textbook-layout.md)。

### 「?」メニュー（ヘルプ）

![「?」メニュー展開](screenshots/0102-help-menu-1280x800.png)

右上の「?」を押すと、区切り線で分けた 3 つのまとまりが並ぶ。

| まとまり | 項目 | 押したとき |
|---|---|---|
| 1. 困ったとき | チュートリアル | チュートリアル一覧（upstream の `tips-library`）を開く |
| | デバッグ | デバッグ画面（upstream の `debug-modal`）を開く |
| 2. 知らせる | 不具合を報告 | 不具合の報告の画面を開く（`BUG_REPORT_API_ENDPOINT` のあるビルドだけ。ルビー・日本語のタブの右の「不具合を報告」・スマホのドロワーの「不具合を報告」と同じ名前にそろえる） |
| | フィードバックを送信 | 確認のモーダル（[画像](screenshots/0106-feedback-confirm-1280x800.png)）の［フォームを開く］で、フィードバックのフォームを新しいタブで開く |
| 3. スモウルビーのこと | ウェルカムをもう一度見る | はじめのウェルカムをもう一度出す |
| | スモウルビーについて | `about.html` を新しいタブで開く |
| | プライバシーポリシー | `/privacy-policy.html` を新しいタブで開く |
| | バージョン | このビルドのコミット（7 文字。手元のビルドは「開発版」）を出す。押すと新しい版があるかを確かめ、あればロゴで知らせる |

並べ方の考え（並びと区切りは `src/lib/help-menu.js` の `HELP_MENU_SECTIONS` だけで決まる。並べかえるときはそこを書きかえる）:

- **よく使うヘルプを上に**: 「?」を開く人は困っていることが多いので、チュートリアル・デバッグを一番上に置く。
- **不具合を報告は別のまとまり**: ヘルプとは目的が違い、押しまちがえると画面が開くので、区切り線で分ける。
- **スモウルビーのことは下に、バージョンは一番下**: ふだんは使わない情報なので下にまとめる。バージョンは不具合を報告するときに見る情報なので、ほかのアプリと同じく一番下に置く。
upstream ではチュートリアルとデバッグはメニューバーのボタン（「編集」の右）だが、Smalruby はふだん目に入らないよう「?」の中に置く（レッスン機能がチュートリアルの役目を引き継ぐため。`docs/lessons/` 参照）。押したときの動きは upstream のボタンと同じ（チュートリアル一覧 `tips-library` / デバッグ画面 `debug-modal` を開く）。

- `?tutorial=<urlId>` で直接チュートリアルを開く経路はそのまま動く（[`docs/tutorial/`](../tutorial/)）。
- SP / iPad の `MobileGui` にはもともとチュートリアル / デバッグのボタンは無い（ドロワーの「ヘルプ」は「スモウルビーについて」「ウェルカムをもう一度見る」「不具合を報告」のみ）。
- はじめての人向けの吹き出し（旧 `tutorial-tooltip`「ルビーを試してみよう!」）は廃止した。「レッスン」ボタンの下にも吹き出しは出さない（[`docs/lessons/`](../lessons/)）。
- SP / iPad の `MobileGui` では、ドロワーの「レッスン」（`mobile-drawer-lessons`）からレッスン表を開く。

| data-testid | 要素 | 説明 |
|---|---|---|
| `menu-bar-lessons` | div | 「レッスン」ボタン（レッスン表を開く） |
| `menu-bar-about` | div | 「?」ボタン（押すとメニューが開く） |
| `menu-bar-help-tutorials` | li (`MenuItem`) | チュートリアル一覧を開く |
| `menu-bar-help-debug` | li (`MenuItem`) | デバッグ画面を開く |
| `menu-bar-help-bug-report` | li (`MenuItem`) | 不具合の報告の画面を開く（報告の API があるビルドだけ） |
| `menu-bar-help-feedback` | li (`MenuItem`) | フィードバックのフォームを開く |
| `menu-bar-help-privacy` | li (`MenuItem`) | プライバシーポリシーを開く |
| `menu-bar-help-welcome` | li (`MenuItem`) | ウェルカムをもう一度出す |
| `menu-bar-help-about` | li (`MenuItem`) | `about.html` を開く |
| `menu-bar-help-version` | li (`MenuItem`) | バージョンを出す・新しい版を確かめる |

### 新しい版の知らせ

新しい版を公開すると、ロゴがハッチに変わり、タブの並びの右の空き（日本語のタブの後ろ）に、緑の札「新しいスモウルビーを使ってみよう！」が出る。どちらを押しても、確認のモーダル（`docs/design-system/components/confirm.md` の「共通の確認のモーダル」）を出し、［読み込み直す］で読み直す。
［あとで］（Esc・閉じるも同じ）は知らせを消し、1 時間後にもう一度確かめる。

![新しい版の知らせ](screenshots/0103-update-notification-1280x800.png)

![新しい版の知らせを押したときの確認](screenshots/0105-update-confirm-1280x800.png)

- 札は矢印の無い角丸の形で、上下にゆっくり揺れる（動きを減らす設定の端末では揺れない）。揺れは上へだけ動くので、エディタ（コードの場所）にはかからない。
- タブの後ろに置く理由: ロゴの横に出すと「設定」「ファイル」をふさぎ、押すと読み直しの確かめが出てしまう。タブの右はいつも空いている。
- 幅 1100px 以下では、文字を小さくして 2 行にし、右の端にそろえる。
- iPad の縦（幅 1023px 以下）はタブの右に空きが無いので、タブの上に出す。メニューバーの下の端に少しかかるが、「設定」「ファイル」「編集」とタブはふさがない（[画面](screenshots/0104-update-notification-768x1024.png)）。レッスン中は、課題バーの「ガイド」「ヒント」をふさがないように、課題バーの高さだけ上へよけ、同じくメニューバーの下の端に出す。この幅では、メニュー（「編集」など）を開いているあいだ札を隠し、閉じるとまた出す（1 番目の項目にかからないように）。
- 幅 1439px 以下では、札が出ているあいだ「不具合を報告」のリンクを隠す（「?」のメニューからも開ける）。
- 判断は `MenuBar` が持ち、札だけを portal でタブの右の置き場（`gui.jsx` の `UpdateNotificationSlot`）に出す。

| data-testid | 要素 | 説明 |
|---|---|---|
| `update-notification-slot` | div | 札の置き場（知らせが無いあいだは空） |
| `update-notification` | button | 札。押すと読み直しを確かめる |

版の確かめ（`src/lib/version-checker.js`）は、開いてから 5 秒後と 1 時間ごとに `version.json` を見る（「?」メニューの「バージョン」を押したときも見る）。

版は **ビルドの中身のハッシュ（`buildId`）** で比べる。エディタが変わらないデプロイ（`.github/**`・`scripts/**`・docs だけの変更など）では
`buildId` が同じなので、知らせは出ない。

- CI（本番の `build-and-deploy` とブランチのプレビュー）は、ビルドのあとに `scripts/build-id.mjs` を流す。ビルドの出力の全ファイル（パスと中身）の
  sha-256 を `buildId` にし、`version.json`（`{"commitId": "<sha>", "buildId": "<hash>"}`）と、`index.html` の
  `<meta name="smalruby-commit-id">`・`<meta name="smalruby-build-id">` に書く。ハッシュからは `version.json`・その meta・
  あとで作る `.br` / `.gz` を外す。
- コミットの sha は JS に埋めこまない（埋めこむとコミットごとに JS が変わり、`buildId` も変わる）。エディタは
  `src/lib/build-info.js` で meta から読む。「?」メニューの「バージョン」の 7 文字も、この meta の sha。
- `version.json` に `buildId` が無いとき（この形より前の版へ戻したとき）は、これまでどおり `commitId` で比べる。
  `commitId` だけを比べる古いエディタのために、`commitId` も残す（移り変わりのデプロイでは、古いエディタに 1 回だけ知らせが出る）。
- 手元のビルド（meta が無い）では、版を確かめない。

知らせを出すか・待つかは `src/lib/update-notification.js` の純粋関数で決める。

| 状況 | 知らせ |
|---|---|
| 保存していない変更がある | 保存のあとまで待つ（出ている知らせは消さない） |
| 生徒がクラスの課題に参加している（クラス名と席番号がある。ようこそのバルーンと同じ条件） | 出さない。出ていた知らせも隠して待つ。クラスから出たら出す（保存していない変更があれば保存のあと） |
| 先生としてログインしている（クラスに参加していても） | 出さない。出ていた知らせも隠して待つ。ログアウトしたら出す（保存していない変更があれば保存のあと） |
| 授業の時間（`CLASS_HOURS`。既定 平日 8:00〜17:00。端末のローカルの時刻） | 出さない。出ていた知らせも隠して待つ。授業の時間が終わってから、次に画面が変わったときか、次の版の確かめ（1 時間ごと）で出す |
| クラスに参加していない生徒・レッスン中 | これまでどおり出す |

- 生徒の参加中に出さない理由: 授業中に出ると、生徒が押して読み直しやすい。読み直すと、クラスの画面の途中や入れかけた欄が消える。
  参加中に出さなければ、まちがって授業の時間にリリースしても、生徒が自分で読み直さないかぎり影響しない。
- 参加中も版の確かめは続ける（知らせの表示だけを止める）。
- 先生のログイン中に出さない理由: 授業で先生が使っている画面（教室の前に映すこともある）に、自分から出てくるものを増やさない。
- 授業の時間に出さない理由: クラスに参加していない生徒も、教科書の画面を見ながら操作している。ロゴと札が教科書と違って見え、
  押して読み直すと作りかけの作品が消える（[`docs/design-system/textbook-layout.md`](../design-system/textbook-layout.md)）。

## GA の計測（メニューの項目を押した数）

「?」と、メニューバーのメニュー（設定・ファイル・編集・レッスン・クラス）の全部の項目について、押した数を GA4 で測る。
数を見て、使われていない項目をあとで消す（消す基準は人間が決める・[`docs/design-system/textbook-layout.md`](../design-system/textbook-layout.md)）。
仕組みと GTM・GA4 の設定は [`docs/analytics/README.md`](../analytics/README.md)。

- イベント名（category）は `menu_item`。`action` は項目の決まった名前（`<メニュー>_<項目>`）、`label` はメニューの名前。追加の項目は送らない。
- 決めた名前（`lib/menu-item-analytics.js` の `MENU_ITEMS`）のほかは送らない。作品名・選んだ言語やテーマなどの値は送らない。
- 押せないとき（「復元」に戻すものが無い・「Google ドライブに直接保存」でつながったファイルが無い・バックパックに中身があるときの「便利な機能を使ってみる」）も、押した数として数える。
- サブメニュー（言語・テーマ・カラーモード・ルビー・表示モード・設定のリセット）は、どれかを選んだときに数える。開いただけでは数えない。メニューを開いただけ（「ファイル」を押した）も数えない。
- 先生がクラス管理にログインしているあいだは送らない（授業の準備で数がゆがむため）。そのため、先生用の「クラス管理」メニューの項目は数えない。
- 参加中の「提出する」は、生徒の計測（`classroom_student` の `submit_open`・[`docs/classroom/screens/student-analytics.md`](../classroom/screens/student-analytics.md)）が数えているので、ここでは数えない。
- スマホの画面（`MobileGui`）のドロワーは数えない（PC・iPad のメニューバーだけ）。
- 拡張機能を読みこんだときに出るメニュー（メッシュ・Smalrubot S1・スモウルビー甲子園）と、upstream の「モード」のメニューは、対象のメニューの外なので数えない。

| メニュー（`label`） | 項目（`action`） |
|---|---|
| `help`（「?」） | `help_tutorials`・`help_debug`・`help_bug_report`・`help_feedback`・`help_welcome`・`help_about`・`help_privacy`・`help_version` |
| `settings` | `settings_language`・`settings_theme`・`settings_color_mode`・`settings_ruby_version`・`settings_display_mode`・`settings_block_display`・`settings_classroom_management`・`settings_handy_features`・`settings_join_classroom`・`settings_reset_display`・`settings_reset_all` |
| `file` | `file_new`・`file_save_now`・`file_save_as_copy`・`file_remix`・`file_load_from_computer`・`file_save_to_computer`・`file_load_from_scratch`・`file_load_from_google_drive`・`file_save_directly_to_google_drive`・`file_save_copy_to_google_drive`・`file_show_on_phone`（「作品をスマホで見せる…」。出せるときだけ出る） |
| `edit` | `edit_restore`・`edit_turbo_mode`・`edit_generate_ruby_from_code` |
| `lessons` | `lessons_open`（「レッスン」のボタン。メニューは無く、押すとレッスン表が開く） |
| `classroom` | `classroom_open`（「クラス」のボタン。押すとクラスの画面が開く） |

項目を足す・消すときは、`MENU_ITEMS` とこの表を直し、その `MenuItem` に `analyticsId` を付ける（付けない項目は数えない）。

## 主要ファイル

### scratch-gui

| ファイル | 役割 |
|---|---|
| `packages/scratch-gui/src/components/menu-bar/menu-bar.jsx` | メニューバー本体（Smalruby マーカー多数）|
| `packages/scratch-gui/src/components/menu-bar/menu-bar.css` | スタイル（mobile-ui 用 `max-height: 800px` 圧縮も含む）|
| `packages/scratch-gui/src/components/menu-bar/settings-menu.jsx` | 設定メニュー（Smalruby のクラスルーム管理を含む）|
| `packages/scratch-gui/src/lib/menu-item-analytics.js` | メニューの項目を押した数の計測（`menu_item`。項目の名前の一覧 `MENU_ITEMS`・`trackMenuItem`・先生のログイン中かを渡す `MenuItemAnalyticsContext`）|
| `packages/scratch-gui/src/containers/menu-bar-hoc.jsx` | メニューバー HOC（「?」メニューのチュートリアル項目用 `onOpenTipsLibrary`、「レッスン」ボタン用 `onOpenLessonsLibrary` / `lessonModeActive` を供給）|
| `packages/scratch-gui/src/components/gui/gui.jsx` | 「?」メニューの「スモウルビーについて」「ウェルカムをもう一度見る」「不具合を報告」の定義（about menu マーカー）|
| `packages/scratch-gui/src/lib/help-menu.js` | 「?」メニューの並びと区切り（`HELP_MENU_SECTIONS`）・バージョンの表示（`shortVersion`）|
| `packages/scratch-gui/src/lib/feedback-confirm.js` | 「フィードバックを送信」の確認と、フォームを開く処理 |
| `packages/scratch-gui/src/components/language-selector/` | 言語選択 |
| `packages/scratch-gui/src/lib/version-checker.js` | バージョン更新確認（Smalruby 独自）|
| `packages/scratch-gui/src/lib/build-info.js` | このエディタのコミットの sha と `buildId` を `index.html` の meta から読む（Smalruby 独自）|
| `scripts/build-id.mjs` | ビルドの中身から `buildId` を作り、`version.json` と `index.html` の meta に書く（CI で使う。テストは `scripts/build-id.test.mjs`）|
| `packages/scratch-gui/src/components/update-notification/` | 新しい版の知らせの札と、タブの右の置き場（Smalruby 独自）|
| `packages/scratch-gui/src/lib/update-notification.js` | 新しい版の知らせを出すか・待つかの判断（保存していない変更・生徒のクラスへの参加。Smalruby 独自）|

#### Smalruby マーカー (upstream への埋め込み)

主な箇所（詳細は `docs/maintenance/smalruby-markers-gui.md`）：

- smalrubot firmware menu — Smalrubot ファームウェアメニュー
- classroom button — クラスルームボタン
- replace Scratch logos with Smalruby logo — ロゴ置換
- version update notification — バージョン更新通知
- help menu — チュートリアル / デバッグ / バージョンを「?」メニューの項目にし、`HELP_MENU_SECTIONS` の並びで描く（menu-bar.jsx / menu-bar-hoc.jsx）
- welcome tooltip / about menu — 「?」まわりのウェルカム吹き出しとメニュー項目

### scratch-vm

なし。

### infra

なし。

## 関連ブロック

なし。

## 設定・データ永続化

### Redux state

- `menus.js` — メニュー開閉状態（「?」メニューは `aboutMenu`）
- `locales.js` — 言語設定
- `textbook-layout.js` — 便利な機能（`handyFeatures`）と、その端末がクラスを使ったか（`classroomUsed`）、いまスマホの画面か（`mobileGui`）。出すかは `selectHandyFeaturesShown` で決める

### localStorage

| キー | 値 | 書く所 | 消える時 |
|---|---|---|---|
| `smalruby:handyFeatures` | `'true'` / `'false'`（切も覚えて、バックパックの跡より優先する） | `reducers/textbook-layout.js` の `SET_HANDY_FEATURES`（URL の `?features=handy` で入にしたときは書かない） | 「すべての設定と記録をリセット」（切にしたとき・「表示の設定をリセット」では消さずに `'false'` を書く） |
| `smalruby:classroomUsed` | `'true'` | `reducers/textbook-layout.js`（生徒の参加 `SET_SESSION`・先生のログイン `SET_TEACHER_LOGGED_IN`） | 「すべての設定と記録をリセット」だけ（「表示の設定をリセット」では残す） |
| `smalruby:classHours` | `off` か `mon-fri 08:00-17:00` の形 | 人間が画面の確認・テストのために書く | 書いた人が消す |

URL のパラメータ `class_hours`（例 `?class_hours=off`）でも、同じ書き方で授業の時間を変えられる。その画面のあいだだけで、localStorage には書かず、`smalruby:classHours` より優先する（`lib/url-params.js` が読み、`lib/class-hours.js` が使う）。

`classroomUsed` は、`smalruby:classroom`・`smalruby:classroomTeacherToken` があるときも true と読む（前からクラスを使っている端末）。

### 環境変数

- `CLASS_HOURS` — 授業の時間（ビルドのとき。端末のローカルの時刻で読む。既定 `mon-fri 08:00-17:00`）。授業の時間は、ようこその吹き出しを出さない（`src/lib/class-hours.js`）

## 関連ドキュメント

- [`docs/classroom/`](../classroom/) — クラスルームボタン → クラスルームモーダル
- [`docs/extension-smalrubot-s1/`](../extension-smalrubot-s1/) — Smalrubot ファームウェアメニュー
- [`docs/tutorial/`](../tutorial/) — 「?」メニューから開くチュートリアル一覧
- [`docs/lessons/`](../lessons/) — チュートリアルの役目を引き継ぐレッスン機能
- [`docs/mobile-ui/`](../mobile-ui/) — mobile での menu-bar 圧縮
- `docs/maintenance/smalruby-markers-gui.md` — upstream マーカー一覧

## 関連 Issue / PR

- Issue #600 — narrow-height (max-height: 800px) で menu-bar 48→40px 圧縮
