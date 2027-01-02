# 先生: 課題の説明（課題の詳細の［説明］のタブ・`teacher-class-detail`）

生徒に見せる説明・画像・スターター・設定を編集する画面。右に、生徒から見える姿を出す。

- **前の画面**: 課題を開く（ふだんは［メンバー］のタブが先に出る）
- **次の画面**: ✕ で［授業］へ。ほかのタブへは上のタブで
- **部品**: `teacher-assignment-editor.jsx`・`teacher-detail-menu.jsx`（⋮）・`teacher-class-detail.jsx`・`mesh-group-limit-field.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-assignment-detail.mjs`
- **生徒の側**: [課題パネル](student-assignment-panel.md)

![課題詳細 — 説明タブ](../screenshots/0212-teacher-detail-description.png)

課題をひらくと、ふだんは「メンバー」タブが最初に表示される。「説明」タブが最初に出るのは、**このセッションで新しく作った課題をはじめてひらいたときだけ**（説明を書くのは作った直後なので。そこで書かなかった課題は、説明が要らない課題とみなす）。メニューバーの「前に開いた課題を開く」は常に「メンバー」タブでひらく。「説明」タブでは左に生徒へ表示する説明・画像・スターターの編集フォーム、**右ペインに生徒視点プレビュー**（編集内容をライブ表示・ページ送り。生徒への反映は保存時のみ）。

課題（1 授業）には任意で**課題コンテンツ**（(数行テキスト + 画像1枚) × 最大10ページ + スタータープロジェクト1つ）を持たせられます。生徒は参加コードで参加した瞬間に課題ページが表示され、最後のページの主ボタン（生徒ごとに[始め方を決める順番](student-joined.md#始め方を決める順番)で決まる。前回の提出物などが無くスターターがあれば「スターターから始める」）を押すと、その作品が開きます（プログラム配付の手作業をなくす機能）。

- **1300×600 で縦スクロールしない**（R6）。［課題を保存］は、上の 1 行の右（⋮ の左）に置き、スクロールせずに見える（Google Classroom の［割り当て］と同じく上。[画面の組み立て](common-teacher.md#画面の組み立て)）。「✕ ＋ 課題名」の行より下（左のページの編集欄とスターター、右の生徒のプレビュー）は、**1 本の枠**としてまとめてスクロールする。ページの欄・右の列・プレビューの本文がそれぞれの中でスクロールすると、枠が入れ子になって、先生はどこを回せば下が見えるのか迷うため（ページの数やページの文の長さは先生が決めるので、収まらないことがある）。［課題を保存］は枠の外なので、いつも見える。スターターと「詳しい設定」はページの右の列
- 出席・提出の自動の読み直し（30 秒ごと）は、**［メンバー］と［進み具合］のタブを出しているときだけ**。このタブでは読み直さない（費用を抑えるため）
- 課題の所属クラス変更・人数編集・課題単位の共同管理者・複製は**できない**（クラス設定 / 課題一覧の再利用へ集約）。「**課題をアーカイブ**」は上の 1 行の右端の ⋮ の中（soft-delete。ボードの「アーカイブ済みの課題」からいつでも復元可能。testid は歴史的経緯で `classroom-delete-classroom` のまま）。押すと座席・説明の下に確認が出る

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-tab-description` | button | 課題詳細の「説明」タブ（新しく作った課題の初回のみアクティブ。それ以外は `classroom-tab-members` が既定） |
| `classroom-description-editor` | div | 説明タブの課題編集フォーム（埋め込み） |
| `classroom-assignment-save` | button | 課題を保存（「説明」タブのときだけ、課題詳細の「✕ ＋ 課題名」の行の右端） |
| `classroom-detail-copy-link` | button | ⋮ の「招待リンクをコピー」（押しても ⋮ は閉じず、「✓ コピーしました」に変わる。できなければ「コピーできませんでした」） |

## 案内の 1 行と、生徒のプレビュー

- 最上段の案内の 1 行は、プレビューの下の「参加したとき: …」と同じ始め方を言う。どちらも、生徒の画面と同じ判定から決める `assignmentStartKind`（`lib/classroom-continue-options.js`）で文を選び、レッスンやスターターを付ける・外すと、保存を待たずに一緒に変わる

  | 課題 | 案内 | 参加したとき |
  |---|---|---|
  | レッスンあり・スターターなし | 「はじめる」ボタンでレッスン表を開きます | 「はじめる」ボタンでレッスン表を開きます |
  | レッスンあり・スターターあり | 同上 | 「はじめる」ボタンでレッスン表を開きます（スターターは「ほかの始め方」から開けます） |
  | レッスンなし・スターターあり | ボタンでスタータープロジェクトから始めます | ボタンでスターターから始めます |
  | レッスンなし・スターターなし | いまの作品のまま始めます | いまの作品のまま始めます |

  コースを選んでもチャレンジが 0 このあいだは、レッスンなしとして扱う（生徒の画面と同じ。このままでは保存できない）

  例外は、保存済みのチャレンジがいまのコースに 1 つも無い課題（[レッスン欄](teacher-lesson-settings.md)の「コースにもう無いチャレンジ」だけになった課題）。
  生徒の画面は保存済みの設定を見て「はじめる」でレッスン表を開くので、先生が選び直すまでは、案内も「参加したとき」も
  保存済みの設定で決める（レッスンありの文）。チャレンジを選び直す・「レッスンを使わない」にすると、これまでどおり下書きで決める
- **プレビューが空のとき**（どのページにも文字も画像も無い）は「ページを書くとここに出ます」の 1 行だけ
- 生徒の始め方は、課題の設定ではなく生徒ごとに[始め方を決める順番](student-joined.md#始め方を決める順番)で決まる（この課題で出した作品 → 前回の提出物 → スターター → いまの作品）。レッスンの課題だけは、どの生徒も「はじめる」でレッスン表を開く。右ペインのプレビューの下に「参加したとき: …」として、生徒がどう始まるかを表示する。API に残っている課題の設定 `startFromPrevious` は、GUI では読まず送らない（送らなければサーバーは保存済みの値を変えない）

![説明が空のときのプレビュー](../screenshots/0238-detail-description-empty.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-assignment-editor-hint` | p | フォームの最上段の案内 1 行（レッスン・スターターの有無で文言が変わる） |
| `classroom-description-preview-teacher-files` | div | 生徒のプレビューの「先生用の資料は生徒には出ません」 |
| `classroom-description-preview` | div | 右ペインの生徒視点プレビュー |
| `classroom-description-preview-body` | div | プレビュー本文（テキスト+画像） |
| `classroom-description-preview-text` | div | プレビューのページ本文（生徒の課題パネルと同じ書式） |
| `classroom-description-preview-empty` | p | どのページも空のときの 1 行「ページを書くとここに出ます」（本文・ページ送り・「参加したとき」の代わり） |
| `classroom-description-preview-prev` / `classroom-description-preview-next` | button | プレビューのページ送り |
| `classroom-description-preview-start` | div | プレビュー下の「参加したとき: …」（レッスン・スターターの有無で文言が変わる） |
| `classroom-description-preview-lesson` | div | プレビュー下のゴールのカードの入れ物（レッスンを紐付けたときだけ。保存済みのチャレンジが全部コースから無くなった課題でも、選び直すまで出す） |
| `classroom-description-preview-goal` | section | 生徒に出るのと同じゴールのカード（中は `-count` / `-lessons` / `-next`。保存前の設定で出す） |

## ページ

- ページの追加・削除・並べ替え（↑↓）、1ページ500文字 + 画像1枚（png/jpeg・**画像が上、テキストが下**）
- 本文は[課題のページの書き方](student-assignment-panel.md#課題のページの書き方)のしるしで、見出し・マーカー・箇条書き・ラベルにできる。欄の下に書き方を 1 行で出し、右のプレビューで生徒の見え方を確かめられる
- 保存すると画像・スターターは Presigned URL で S3 に直接アップロードされる

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-assignment-pages` | div | ページの編集欄の枠（この枠の中だけスクロールする） |
| `classroom-assignment-page-{n}` | div | ページ n（0-indexed）のカード |
| `classroom-assignment-page-text-{n}` | textarea | ページ n の本文（最大500文字） |
| `classroom-assignment-page-hint-{n}` | span | 本文の欄の下の書き方の短い説明（1 行目＝見出し・`*ことば*`＝マーカー・箇条書き・`【 】`＝ラベル・空行＝段落） |
| `classroom-assignment-page-up-{n}` / `classroom-assignment-page-down-{n}` | button | ページの並べ替え |
| `classroom-assignment-page-remove-{n}` | button | ページ削除 |
| `classroom-assignment-page-image-attach-{n}` | button | 画像を追加（png/jpeg） |
| `classroom-assignment-page-image-{n}` | img | 画像プレビュー |
| `classroom-assignment-page-image-remove-{n}` | button | 画像を削除 |
| `classroom-assignment-add-page` | button | ページを追加（最大10） |

## スターター

- スターターは「今開いているプロジェクトを使う」（保存時に `vm.saveProjectSb3()` で生成）か「.sb3 ファイルを選ぶ」

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-assignment-starter-status` | div | スターターの状態表示 |
| `classroom-assignment-starter-current` | button | 今開いているプロジェクトをスターターに設定 |
| `classroom-assignment-starter-file` | button | .sb3 ファイルをスターターに設定 |
| `classroom-assignment-starter-remove` | button | スターターを削除 |

### スターターから説明を作る

- **［スターターから説明を作る］**（スターターの欄のボタンの下・AI を使うボタンなので「AI」の印と虹色の枠）。スターターから課題の説明の案を AI に書いてもらい、**1 ページめ**に入れる。作品がまだ無くても使える（採点の［基準］の「AI に説明の案を書いてもらう」と同じ `describe` を、作品 0 件で送る）
  - 押せるのはスターターがあるとき（新しいスターター = ファイル・今開いているプロジェクト、またはそのまま使う保存済みのスターター）だけ。無いときは押せず、ボタンの下に「スタータープロジェクトを入れると使えます。」を出す
  - 押すと、スターターの `project.json` を `analyzeProject(...).pseudocode`（採点のタブと同じ）で文にし、`POST /classrooms/{id}/evaluate` に `mode: "describe"`・`assignmentName`・`starterPseudocode`・`submissions: []` で送る（`buildStarterDescribeRequest`）。保存済みのスターターは `GET /assignment` の `starterUrl` から読む。作っているあいだはボタンが「説明を作っています…」になり押せない
  - 1 ページめにもう文があるときは、AI を呼ぶ**前に**ページの上で「1 ページめの文を、AI の案で置きかえますか？」と聞く（確認の枠の色。［やめる］なら AI を呼ばないので、AI の回数も減らない）
  - 案を入れたら、ページの上に「AI の案です。合っているか読んで、直してから保存してください。」を出す。**自動では保存しない**（保存は［課題を保存］）。1 ページめの画像と、ほかのページはそのまま
  - 失敗したら、何が起きてどうすればよいかをページの上に 1 行で出す（ブロックが無いスターター・読み込めないスターター・サーバーの失敗は `classroom-error-utils.js` の言い方）。空の案が返ったときも失敗として扱い、1 ページめはそのまま
  - 作っているあいだにほかの課題を開いた・スターターを選び直した・保存したときは、あとから返った案を捨てる（別の課題の 1 ページめに入らないように）
  - 確認・知らせ・失敗をページの上に出すのは、1300×600 で右の列に余白が無いため（R6。レッスンの「上書きしますか？」と同じ置き場）

![説明タブ — スターターから作った説明の案を 1 ページめに入れたところ](../screenshots/0265-detail-description-starter-draft.png)

![説明タブ — 1 ページめに文があるときの確認](../screenshots/0266-detail-description-starter-confirm.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-assignment-describe-starter-section` | div | ［スターターから説明を作る］の欄（スターターのボタンの下・Issue #2517） |
| `classroom-assignment-describe-starter` | button | ［スターターから説明を作る］（AI のボタン。スターターが無いときと作っているあいだは `disabled`。作っているあいだは `aria-busy="true"`） |
| `classroom-assignment-describe-starter-reason` | p | 押せない理由（スターターが無いときだけ） |
| `classroom-assignment-describe-starter-confirm` | div | 1 ページめに文があるときの「置きかえますか？」（ページの上） |
| `classroom-assignment-describe-starter-cancel` / `classroom-assignment-describe-starter-replace` | button | ［やめる］（AI を呼ばない）/［置きかえる］ |
| `classroom-assignment-describe-starter-drafted` | p | 「AI の案です。…直してから保存してください。」（ページの上） |
| `classroom-assignment-describe-starter-error` | p | 失敗の 1 行（ページの上） |

## 詳しい設定

- **詳しい設定**（R3）: 「他者参照」「メッシュのグループの人数」（レッスンの課題では採点の点も）は「詳しい設定」1 つに畳む。閉じた状態でも「他者参照: しない・メッシュ: 6人まで」と**いまの値**（保存前の選択も含む）を出す。保存した値から変えた設定は、要約の値と開いた中の欄をオレンジ色にし、見出しの横に「保存していません」を出す（［課題を保存］で保存すると元の色に戻る。色だけに頼らない・赤は使わない）。開くとページ欄の上に重ねて出し（［課題を保存］は隠さない）、右上の **✕（閉じる）**・外を押す・Esc のどれかで閉じる（✕ はほかのモーダルの見出しの ✕ と同じ見た目。閉じたら開閉ボタンにフォーカスを戻す）
- 「**他者参照**」（プルダウン・既定「しない」）。`しない` / `いつでも見られる` / `自分が提出したら見られる`。生徒に、提出済みのクラスメイトの**ステージの画像とブロックの画像だけ**を見せる（作品ファイル `.sb3`・ニックネーム・先生のコメントは見せない。作品をそのまま読み込めると単なる写しになるため）。「自分が提出したら」は、まず自分で取り組んでから参照させたい先生向け。保存で反映。特定の提出だけを外すにはメンバー詳細の「他の生徒に見せない」を使う
- 「**メッシュのグループの人数**」（プルダウン）。`6人まで` / `制限なし`。出席番号でメッシュに接続するときのグループの人数の上限で、課題（`meshGroupLimit`）に保存する（`6` / `0` = 制限なし）。**新しく作る課題は「6人まで」で作られる**（作成画面では聞かない。変えるのはここ）。この設定より前に作った課題は値を持たないので「制限なし」と表示され、ここで「6人まで」に変えられる。「制限なし」はクラス全員を 1 つのグループにでき、先生が「ホストになる」と「先生のグループ」になって、生徒はそこへ 1 タップで入れる。保存で反映（値を変えたときだけ `PATCH /classrooms/{id}` を送る）

![詳しい設定を開いたところ](../screenshots/0228-detail-advanced-settings.png)

![保存した値から変えた設定（オレンジ色・「保存していません」）](../screenshots/0239-detail-advanced-unsaved.png)

![説明タブの「詳しい設定」の「他者参照」（「自分が提出したら見られる」を選んだところ。保存する前なので「保存していません」が出ている）](../screenshots/0222-teacher-description-peer-view.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-assignment-advanced-toggle` | button | 「詳しい設定」の開閉（`aria-expanded`） |
| `classroom-assignment-advanced-summary` | span | 閉じた「詳しい設定」のいまの値（「他者参照: しない・メッシュ: 6人まで」） |
| `classroom-assignment-advanced-summary-{peerView\|mesh}` | span | 要約の各値。保存した値から変えたものは `data-changed="true"`（オレンジ色） |
| `classroom-assignment-advanced-unsaved` | span | 「保存していません」（保存した値から変えた設定があるときだけ） |
| `classroom-assignment-advanced-panel` | div | 開いた「詳しい設定」（下の 3 つの設定はこの中・開いたときだけある） |
| `classroom-assignment-advanced-close` | button | 開いた「詳しい設定」の右上の ✕（`aria-label`「閉じる」。閉じたら開閉ボタンにフォーカスを戻す） |
| `classroom-assignment-peer-view` | select | 「他者参照」（`none` = しない（既定） / `always` = いつでも見られる / `afterSubmit` = 自分が提出したら見られる・保存で反映・Issue #1208） |
| `classroom-assignment-mesh-group-limit` | select | 「メッシュのグループの人数」（`6` = 6人まで / `0` = 制限なし（この設定より前の課題の表示）・保存で反映・Issue #1257） |
| `classroom-assignment-advanced-summary-scoring` | span | 要約の「レッスンの点: 100 点（★ 70）」（レッスンを紐付けた課題だけ・変えたら `data-changed="true"`） |
| `classroom-lesson-scoring` | div | 「詳しい設定」の中のレッスンの点（レッスンを紐付けた課題だけ）。採点の画面にも同じ欄を出す |
| `classroom-lesson-scoring-total` | input (number) | 満点（1〜1000・既定 100。欄を出る・Enter のときに確定。空なら前の値） |
| `classroom-lesson-scoring-required` | input (number) | 必須（★）を全部こなしたときの点（0〜満点・既定は満点の 70%。欄を出る・Enter のときに確定。空なら既定。必須が 0 個か、必須だけで課題クリアになる（必須の数 = 条件の数）ときは disabled） |
| `classroom-lesson-scoring-required-unused` | span | 必須の点の欄を使わない理由（必須が 0 個 / 必須だけで課題クリア） |
| `classroom-lesson-scoring-each` | span | 1 つの点（「必須 1 つ 35 点・必須でない 1 つ 7.5 点」） |

## レッスン

- **レッスン**欄: コース・チャレンジ・必須（★）・完了の条件・作品の提出・採点の点を選ぶ（[レッスン欄](teacher-lesson-settings.md)）

## 標準課題から作った課題

標準課題から作った課題では、資料の一覧と、新しい版の知らせもこのタブに出る（[標準課題](../../standard-assignments/README.md)・[作った課題の知らせ](teacher-standard-assignments.md#作った課題の説明のタブ)）。

## この課題を共有

入り口は、クラスの［授業］の行の ⋮。詳しくは[みんなの課題](../../assignment-sharing/README.md)。

- 課題（説明ページ + スターター）を「みんなの課題」（全国の先生の共有ライブラリ、EPIC #1066）に公開するフォームを開く。欄はすべてラベル付き（プレースホルダーは「例: …」だけ・任意の欄に「（なくてもよい）」）。題名・説明・学校の種類・教科・**表示名（必須。前に共有したときの値か、自分の投稿の表示名を入れておく）**・対象の学年・**CC BY 4.0 同意（必須。ふつうのチェックボックス）**はいつも出し、コマ数・タグ・補足資料 URL（https のみ + 期待内容のガイダンス表示。https でないと欄の下の文と欄の枠が赤（`$color-error`）になり、畳んだ 1 行の要約でも誤りの部分だけ赤くなる）・所属は「**詳しい設定**」に畳む（いつも閉じて始め、閉じても今の値を 1 行で出す）。［キャンセル］［共有する］は `ClassroomButton` で、1300×600 でも全体公開を選んだ直後に同意と［共有する］がスクロールせずに見える（「限定公開を広げる」フォームも同じ）。公開後は「© 表示名 / CC BY 4.0」付きの完了メッセージを表示

## 共有推奨バナー

![共有推奨バナー](../screenshots/0219-share-suggestion-banner.png)

運営（Admin）が「みんなの課題に共有する価値がある」と判断した課題には、課題詳細の上部（どのタブでも）に「**この課題、みんなの課題に共有しませんか？**」が出る。

| data-testid | 要素 | 押すと・出る所 |
|---|---|---|
| `classroom-share-suggestion-banner` | div | バナー |
| `classroom-share-suggestion-open` | button | 「共有フォームを開く」。［授業］へ戻って「課題を共有」の画面を開く |
| `classroom-board-share-suggested-{classroomId}` | span | ［授業］の課題の行の「**共有おすすめ**」の印 |

- 公開は、CC BY への同意を伴う**先生本人の共有の操作だけ**。運営が代わりに公開しない。
- 推奨と同時に、運営からのお知らせ（🔔・`share_suggestion`）も届く。押すとこの課題の詳細へ移る。
- 印は、admin が取り消すまで出る（先生の側から消す操作は無い）。
