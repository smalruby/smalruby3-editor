# 先生: クラス一覧（`teacher-class-list`）

- **前の画面**: [ログイン](teacher-login.md)
- **次の画面**: [クラスの画面](teacher-class-stream.md)・[採点簿](teacher-gradebook.md)・[クラスの設定](teacher-class-settings.md)・[Google Classroom から取り込む](teacher-google-courses.md)・[標準課題を割り当てる](teacher-standard-assign.md)
- **部品**: `teacher-class-list.jsx`・`teacher-class-card.jsx`・`teacher-review-band.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-class-list.mjs`（0388・0395 は `verify-classroom-prepare.mjs`。「クラスを作成」の 0209 は、撮るスクリプトが無い）

![クラス一覧](../screenshots/0210-teacher-class-list.png)

ログイン直後に表示される v2 の入口。見出しは「**クラス**」。Google Classroom の「クラス」に相当するクラス（学級）の**低めのカードを 4 列**に並べ、1300×600 で 8 クラス（4 列 × 2 行）が 1 画面に入る。初回表示時に v1→v2 の冪等 migration（`POST /classroom-groups/migrate`）を自動実行する。

## 見出しの行とカード

- 見出しの行: 左に「クラス」、右に「アーカイブ済みのクラス（{count}）」（文字のボタン・1 件以上のとき）・「Google Classroom からインポート」（Google ログイン時のみ）・主ボタン「＋ クラスを作成」（通常の青。この画面の主ボタンはこれだけ）。処理中は押せない代わりに、見出しの横に「読み込み中…」と出す
- カード（Google Classroom のクラスのカードより低い）:
  - 上: **クラスの色の帯**（高さ 64px。[クラスの色](common-teacher.md#クラスの色)）に白い文字でクラス名、その下に「2026年度・2年1組」（セクションが無ければ年度だけ）。長い名前は 1 行で「…」に切り、カードにマウスを乗せると「%クラス名% %年度%年度 / %セクション%」の全体が出る
  - 本文: 要約「課題 2 件・生徒 40 人」と、**今日の課題**「今日の課題 11/5「ねこを動かそう」」（📌 で決めた課題、無ければ授業日がいちばん近い課題。[ストリームのカード](teacher-class-stream.md#今日の課題のカード)と同じ 1 つ。日付は授業日で、今日なら付けない）。授業日の翌日からは「今日の課題 **前回 11/5**「ねこを動かそう」」と「前回」を付ける（ストリームのカードの「前回 11/5 の課題」の印と同じ決まり。授業日が未定なら、日付も「前回」も付けない）。今日の課題の授業日が過ぎているとき（📌 で決めた課題の授業日が未定のときも）は、その下に**次の授業日**「次の授業日 11/12「チャットアプリを作ろう」」の行を足す（今日かそれより後でいちばん近い授業日の課題。無ければ行を足さない）。今日の課題の授業日が今日かこれからなら足さない。今日の課題が無いときは、その場所に「次の授業日はありません」、課題が 0 件なら「まだ課題がありません」と出す。授業日を設定していない課題は、作った日を授業日として扱う（課題の一覧の授業日と同じ）。**授業日が未定の課題**（標準課題から作ったもの）は、📌 で決めなければ今日の課題に選ばず、次の授業日にも選ばない。ほかに選べる課題が無く未定の課題があるときは「次の授業日は未定（授業日が未定の課題 N 件）」と出す（保存期限の切れた未定の課題は数えない。ストリームの今日の課題のカードの「保存期限の切れた課題しかありません」と食い違わないため）。日付は先生の PC の時間帯の日付で比べる。要約の右に小さな札（横に入りきらなければ要約の下に折り返す。アーカイブ済み・共同管理・Google Classroom・生成AI: Gemini。生成AI は使うときだけ。名前は Gemini / ChatGPT / その他）
  - 課題がまだ届いていないあいだは、本文の 2 行（要約と今日の課題）を灰色の棒にする（「課題 0 件」「まだ課題がありません」と出さない）。形と使い分けはデザインシステムの [読みこみ中の形](../../design-system/components/loading.md)
  - 下: ［採点］［⚙ 設定］と右端の ⋮。⋮ の中は「アーカイブ」だけ（取り消せる操作なので赤にしない・R4）。押すと確認のダイアログ「「{クラス}」をアーカイブしますか？」を開き、［アーカイブしない］／［アーカイブする］（青・開いたときにフォーカス）で決める
  - カード本体を押す（Enter でも）とクラスをひらく。Tab の順は カード本体 → ［採点］ → ［⚙ 設定］ → ⋮
- 9 クラス目からは、カードの一覧の枠の中だけがスクロールする（見出しの行と「確認が必要な課題」は動かず、［＋ クラスを作成］はいつも見える。R6 の例外）。クラスが 0 件のときは「まだクラスがありません。「クラスを作成」から始めましょう。」（クラスの一覧を読み終わってから。読んでいるあいだは、一覧の場所に輪と「読み込み中…」を出す）
- クラスをひらくとクラスの画面（［ストリーム］［授業］［いまの様子］［採点］のタブ）へ。ヘッダーの「クラス管理」でクラス一覧へ戻る

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-class-create` | button | クラス一覧の主ボタン「＋ クラスを作成」（作成ダイアログを開く） |
| `classroom-class-list-loading` | span | 「クラスを作成」の横の「読み込み中…」（処理中のみ） |
| `classroom-class-import-gc` | button | クラス一覧の「Google Classroom からインポート」（Google ログイン時のみ）。今年度のクラスが無いときは、大きな主ボタン「Google Classroom からクラスを取り込む」 |
| `classroom-class-import-hero` | div | 今年度のクラスが無いときの、取り込みの案内（下の「今年度のクラスが無いとき」） |
| `classroom-class-list` | ul | クラス一覧（カード 4 列。クラスが 0 件のときは出ない） |
| `classroom-class-list-scroll` | div | カードの一覧の枠（9 クラス目からこの枠の中だけがスクロールする） |
| `classroom-class-list-empty` | p | クラス一覧の空メッセージ（クラスを読み終わって 0 件のときだけ） |
| `classroom-class-list-no-email` | p | 確認済みのメールが無い Microsoft のアカウントの先生に、共同管理者として入れないことを伝える 1 行（見出しの下） |
| `classroom-class-list-loading-whole` | div | クラスがまだ届いていないときの全体の読みこみ中の形（輪と「読み込み中…」・#3572） |
| `classroom-class-list-assignments-loading` | span | 読み上げだけの「課題を読み込み中…」（カードが課題を待つあいだ・#3572） |

カードの中:

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-class-card-{groupId}` | li | クラスカード |
| `classroom-class-open-{groupId}` | button | クラスカード本体（クリックでクラスをひらく） |
| `classroom-class-band-{groupId}` | span | クラスカードの色の帯（クラス名・年度・セクション。色は `classColorFor`） |
| `classroom-class-summary-{groupId}` | span | クラスカードの要約（課題数・生徒数）。課題を読み終わってから出る |
| `classroom-class-loading-{groupId}` | span | クラスカードの本文の読みこみ中の形（課題がまだ届いていないとき。要約と今日の課題の代わり・#3572） |
| `classroom-class-next-{groupId}` | span | クラスカードの今日の課題（「今日の課題 11/5「課題名」」・授業日の翌日から「今日の課題 前回 11/5「課題名」」・無いとき「次の授業日はありません」・課題が 0 件のとき「まだ課題がありません」） |
| `classroom-class-next-lesson-{groupId}` | span | クラスカードの次の授業日の行（「次の授業日 11/12「課題名」」。今日の課題の授業日が過ぎていて、これからの授業日を持つ課題があるとき） |
| `classroom-class-next-undecided-{groupId}` | span | クラスカードの「次の授業日は未定（授業日が未定の課題 N 件）」（今日の課題が無く、授業日が未定の課題があるとき・#3470） |
| `classroom-class-genai-{groupId}` | span | クラスカードの生成AI の札（「生成AI: Gemini」。使うときだけ） |
| `classroom-class-evaluate-{groupId}` | button | クラスカードの「採点」 |
| `classroom-class-settings-open-{groupId}` | button | クラスカードの「⚙ 設定」（クラスの設定の画面を開く） |
| `classroom-class-menu-{groupId}` | button | クラスカードの ⋮（一覧は `classroom-class-menu-{groupId}-list`） |

クラスに入っていない古い課題は、カードの代わりに一覧で出す:

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-ungrouped-list` | div | クラス未所属の課題のフォールバック一覧（develop 互換） |
| `classroom-ungrouped-open-{classroomId}` | button | 未所属課題をひらく |

## 今年度のクラスが無いとき（Google でログインした先生）

![今年度のクラスが無いときのクラス一覧](../screenshots/0388-teacher-class-list-import-first.png)

使えるクラスが 1 つも無い、または今年度（4 月から）のクラスが無いとき、取り込みをこの画面の主ボタンにする。共同管理のクラスも数え、アーカイブ済みのクラスは数えない。

| 出るもの | 文言 | 押すと | data-testid |
|---|---|---|---|
| 案内 | 「2027年度のクラスを、Google Classroom から取り込みましょう。」 | — | `classroom-class-import-hero` |
| 主ボタン（大きい） | 「Google Classroom からクラスを取り込む」 | [取り込む画面](teacher-google-courses.md)を開く | `classroom-class-import-gc` |
| 文字のボタン | 「自分でクラスを作成する」 | 「クラスを作成」を開く | `classroom-class-create` |

- 見出しの行の 2 つのボタンと、「まだクラスがありません」の文は出さない。前の年度のクラスのカードと、「確認が必要な課題」は、案内の下にいつもどおり出る。
- Microsoft でログインした先生と、今年度のクラスがある先生（共同管理のクラスだけでも）の画面には出ない。
- クラスの一覧を読めなかったときも出さない（クラスが無いのか分からないため）。
- アーカイブ済みのクラスを出しているあいだは、案内の代わりに、いつもの見出しの行の 2 つのボタンを出す。

## 標準課題の割り当ての続き

![標準課題の割り当ての続き](../screenshots/0395-teacher-class-list-standard-left.png)

取り込みのあと、標準課題の割り当てをあとにした・途中で切れた先生が、この画面から続けるところ（[授業の準備](../stories/lesson-prepare.md) の P7・P9・P11）。当たるクラスが無ければ、何も出ない。

| 出るもの | 文言 | 押すと・出る条件 | data-testid |
|---|---|---|---|
| 案内の帯（見出しの下・[提案の帯](../../design-system/components/alerts.md)） | 「標準課題をまだ割り当てていないクラスが N あります。」 | 下の「案内に数えるクラス」が 1 つ以上あるとき。Google でログインした先生だけ | `classroom-class-unassigned` |
| 案内のボタン（副ボタン） | 「標準課題を割り当てる」 | そのクラスを並べて[標準課題を割り当てる](teacher-standard-assign.md)を開く | `classroom-class-unassigned-action` |
| カードの帯（本文と下のボタンのあいだ・淡いオレンジ） | 「途中です。あと N 件」 | 割り当てが途中で止まったクラス | `classroom-class-left-{groupId}` |
| カードの帯のボタン（副ボタン） | 「続きを作る」（読み上げは「{クラス} の続きを作る」） | 選び直さずに、残りだけを作る。2 つ目の標準課題も含む | `classroom-class-continue-{groupId}` |

- **案内に数えるクラス**: Google Classroom から取り込んだ、今年度の、アーカイブしていないクラスのうち、課題が 1 つも無いもの。先に次の年度へ動かしたクラスも数える。
  共同管理のクラスも数える（共同の先生も課題を作れるため）。課題を全部アーカイブしたクラスと、「途中です」のクラスは数えない。
  割り当てを終えたとき「なにもしない」のままだったクラスも、数えない（[端末に残すもの](teacher-standard-assign.md#端末に残すもの)。別の端末では数える）。［あとで決める］のクラスは数える。
- **「途中です」と件数**: 端末に残した印（[端末に残すもの](teacher-standard-assign.md#端末に残すもの)）と、サーバーの課題の一覧の両方から決める。課題の数だけでは、わざと数時間だけ作ったクラスと見分けられないため、印の無いクラスには出さない。中身が空のまま残った課題も、残りに数える。
  別のタブがいま作っているクラスにも出る（印は作り始めるときに書くため）。［続きを作る］を押しても作らずに、[ほかのタブで作っている](teacher-standard-assign.md#ほかのタブで作っているとき)と伝える。
- クラスと課題の一覧を**両方とも読めてから**出す。読めなかったときは出さない（課題のあるクラスまで数えないため）。
- 印が古くなったときは、次のようにする。

| 起きたこと | 一覧の出しかた |
|---|---|
| 別の画面・別の PC で残りを作り終えた | 出さない。印も消す |
| クラスをアーカイブした・クラスが無くなった・前の年度になった | 出さない（アーカイブを戻すと、また出る） |
| 作った課題の一部をアーカイブした | 残りに数える（「標準課題を割り当てる」の画面と同じ数え方） |
| その標準課題の課題を、この端末で最後の 1 つまでアーカイブした | 先生がやめたものとして、印を消す |
| 標準課題の目録から無くなった | 数えない（作れないため） |

## 確認が必要な課題

**確認が必要な課題**（カードの上の 1 行の帯。Google Classroom のホームの「最近期限超過」にあたる）: 返却していない提出がある課題を、授業日の新しい順に「**{クラス名}**・{課題名}　返却していない 12　［開く］」の形で最大 3 件並べる（それより多いときは「ほか N 件」）。［開く］はその課題の詳細を［メンバー］で開く（提出を見て返却する画面）。

- 数え方: 課題の一覧（`GET /classrooms`）の各課題の `unreturnedCount`（席ごとにいちばん新しい提出のうち、まだ返却していないものの数）を読む。提出の一覧は問い合わせない。対象はアーカイブしていないクラスの、アーカイブしていない課題すべて
- `unreturnedCount` が無い課題（レッスンの課題・数を持っていない古い課題）は数えず、帯にも出さない。どの課題にも無いとき（古い API）・課題が 1 つも無いときは帯を出さない。「返却していない提出はありません。」は、全部の課題の数がそろって 0 のときだけ（数の無い課題が残っていれば帯を出さない）
- 「返却していない」の札は淡いオレンジ（急ぐものではないので赤にしない・R4）

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-review-band` | section | 「確認が必要な課題」の帯（どの課題にも `unreturnedCount` が無いとき（古い API）・課題が無いときは出ない。数の無い課題（レッスンなど）は帯に出ない） |
| `classroom-review-item-{classroomId}` | li | 帯の 1 件（クラス名・課題名・「返却していない {数}」） |
| `classroom-review-open-{classroomId}` | button | 帯の［開く］（その課題の詳細を［メンバー］で開く＝返却する画面） |
| `classroom-review-none` | span | 帯の「返却していない提出はありません。」（全部の課題の数がそろって 0 のときだけ） |

## クラスを作成

![クラスを作成](../screenshots/0209-class-create-dialog.png)

- 「クラスを作成」: Google Classroom の「クラスを作成」と同じ**小さな画面（ダイアログ）**をクラス一覧の上に開く。欄は「クラス名（必須）・セクション・年度・人数（出席番号の数）」の 4 つ、ボタンは［キャンセル］［作成］に固定（入力しだいで名前が変わらない）。閉じると入力は既定値に戻る（Esc は［キャンセル］と同じ）。作成後は新しいクラスの中（課題ボード）に着地し、課題はそこで作る（最初の課題名の欄は無い）
- Google Classroom のクラスは、[Google Classroom から取り込む](teacher-google-courses.md)の画面でまとめて取り込む。その画面の［自分でクラスを作成する］を押すと、この画面が「クラスを作成」を開いた形で出る

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-class-create-dialog` | form (`role="dialog"`) | 「クラスを作成」の小さな画面（クラス一覧の上に開く。［キャンセル］で閉じる） |
| `classroom-class-create-name` | input | 作成: クラス名（必須） |
| `classroom-class-create-year` | input | 作成: 年度 |
| `classroom-class-create-count` | input | 作成: 人数（出席番号の数・必須） |
| `classroom-class-create-cancel` | button | 作成: キャンセル |
| `classroom-class-create-submit` | button | 作成: 作成（文言は固定） |
| `classroom-class-create-section` | input | 作成: セクション（オプション） |

## アーカイブと復元

- **アーカイブ済みのクラス**: 見出しの行の「アーカイブ済みのクラス（{count}）」（1 件以上のとき表示）を押すと、カードがアーカイブ済みのクラスに切りかわる（見出し「アーカイブ済みのクラス（{count}）」・「確認が必要な課題」は出さない）。カードの下は［元に戻す］だけで、ワンクリックで復元できる。ボタンは「クラスに戻る」に変わり、押すと元の一覧に戻る。カードの ⋮ からのアーカイブは上の確認の小さな画面、設定からのアーカイブは **2 段階確認**（1 回目で警告メッセージ、2 回目で実行）。確認の［アーカイブする］は主ボタン（青）。アーカイブは「アーカイブ済みのクラス」から元に戻せるので赤にしない（R4。赤は戻せない操作だけ）

![カードの ⋮ からのアーカイブの確認](../screenshots/0235-class-card-archive-confirm.png)

![アーカイブ済みクラスの一覧と復元](../screenshots/0216-class-list-archived.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-class-archive-{groupId}` | button (`role="menuitem"`) | ⋮ の「アーカイブ」（確認の小さな画面を開く） |
| `classroom-class-archive-dialog` | div (`role="dialog"`) | カードの ⋮ からのアーカイブの確認のダイアログ（［アーカイブしない］で閉じる） |
| `classroom-class-archive-confirm-message` | p | その確認の説明 |
| `classroom-class-archive-cancel` / `classroom-class-archive-confirm` | button | その確認の［アーカイブしない］/［アーカイブする］（開いたときにフォーカス） |
| `classroom-show-archived` | button | 見出しの行の「アーカイブ済みのクラス（{count}）」（アーカイブ済みが 1 件以上のとき表示）。押すとカードがアーカイブ済みに切りかわり、文言が「クラスに戻る」になる（`aria-expanded`） |
| `classroom-archived-class-list` | ul | アーカイブ済みクラスのカード一覧 |
| `classroom-class-restore-{groupId}` | button | アーカイブ済みクラスカードの「元に戻す」 |
