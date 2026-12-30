# 先生: みんなの課題（さがす・取り込む・共有する）

しくみと公開の決まりは [みんなの課題の docs](../../assignment-sharing/README.md)。

- **前の画面**: [［授業］](teacher-classwork.md)の［＋ 作成 ▾］→「みんなの課題からさがす」。共有は、課題の行の ⋮ の「共有」
- **部品**: `shared-assignment-catalog.jsx`・`teacher-passcode-import.jsx`・`shared-assignment-form.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: 0272 は、撮るスクリプトが無い（手で撮る）

- 「みんなの課題からさがす」（EPIC #1066）: 全国の先生が共有した課題のカタログを、ボードの**サブ画面**として開く（ボードの中身は隠す。いまいる所は「クラス管理 › {クラス} › みんなの課題」）。
  - **一覧**: 左上の ✕（「課題一覧に戻る」）と見出し「みんなの課題からさがす」、1 行の説明。［すべて］［自分の投稿］のタブ。絞り込みは **学校の種類・教科・学年・タグ**（どれもラベル付き）で、**選ぶとすぐ絞り込む**（タグは Enter か、入力が止まって 0.5 秒で。［絞り込む］ボタンは無い）。カードは題・札・説明・「中学校・技術・家庭（技術分野）・1・2年」の補助の文字・「#タグ」・投稿者と取り込み回数。札は文字で意味を書く（推薦 = 緑の枠、限定公開・取り下げ中 = 灰色の枠）。カードはホバーで枠が青になる。カードの一覧の枠だけがスクロールする（R6 の例外）。
  - **詳細**: 左上の ✕（「みんなの課題に戻る」）と見出し（課題の題）。クレジット「© 表示名 / CC BY 4.0」と学校・教科・学年の補助の文字（限定公開は CC BY の同意を取らないので「© 表示名」だけ。表示名・学校の種類・教科・学年の無いものは出さない。カードも表示名が無ければ「取り込み N 回」だけ）、説明ページ、スターターの説明、補足資料（テキストボタン＋外部リンクのアイコン。押すと確認のダイアログ「外部のサイトを開きますか？」を出す。説明は開く先の名前（例: docs.google.com）と「リンク先の内容は投稿者が管理しています。」、ボタンは［キャンセル］［開く］（外部リンクのアイコン付き・はじめからフォーカス）。［開く］で新しいタブに開いてダイアログを閉じ、［キャンセル］はダイアログだけを閉じる）。主ボタンは右下の **［このクラスに取り込む］1 つ**（左に［キャンセル］）。まれな操作は見出しの行の右端の **⋮**: 自分の投稿は「みんなの課題に公開」（限定公開のとき・先頭）・「取り下げる」/「再公開」、他人の投稿は「通報」。「取り下げる」は確認のダイアログ（問い「『{課題名}』を取り下げますか？」・説明「みんなの課題に出なくなります。［再公開する］でいつでも戻せます。」・［キャンセル］［取り下げる］。［再公開する］で戻せるので決める方は青）で確かめ、「再公開」は確認なしで行う。どちらも済んだら［自分の投稿］のタブの一覧に戻り、左下のトーストで「『{課題名}』を取り下げました」「『{課題名}』を再公開しました」と知らせる。推薦を受けた自分の限定公開には、本文の上に青の**提案の帯**（★・見出し「運営がこの課題を推薦しました」・一言・右に［あとで］［みんなの課題に公開する］。部品は [`../design-system/components/alerts.md`](../../design-system/components/alerts.md) の「提案の帯」）を出す。［みんなの課題に公開する］は ⋮ の項目と同じ動き、［あとで］はその投稿では帯をもう出さない（⋮ の項目は残る）。提案は青、済んだ知らせ（取り込み・通報）は緑で、色を分ける。
  - **通報**: ⋮ の「通報」で確認のダイアログ（`ClassroomConfirmDialog`・「この課題を通報しますか？」）を開く。理由の欄にはラベル「通報の理由」と、その横の補助の文字「（必須・200字まで）」。プレースホルダーは「例: …」。理由の欄にはじめからフォーカス。右下に［キャンセル］［通報を送る］（理由が空のあいだは押せない）。送って失敗したとき（通信できないなど）は、ダイアログを開いたままにし、失敗の文を理由の欄の下・ボタンの上に出す（画面の上には出さない）。理由は残るので、そのまま［通報を送る］で送り直せる。開き直す・［キャンセル］で前の失敗は消える。

    ![通報を送って失敗したとき（失敗の文は理由の欄の下・ボタンの上）](../screenshots/0272-shared-report-error-in-dialog.png)

  - **取り込んだあと**: スターターごと課題として複製し（新しい参加コードが発行される）、課題の一覧を読み直してから（読み直すあいだは取り込みの画面のままで、ボタンは押せない。空の一覧と知らせを同時に出さない）**授業のタブ（課題一覧）**に戻って、画面の**左下のトースト**（成功の緑の枠。`docs/design-system/components/alerts.md` の「知らせの使い分け」）で「『{課題名}』をこのクラスに取り込みました。新しい参加コードが発行されています。」と知らせる。トーストの［課題を開く］で取り込んだ課題を開く。トーストは 10 秒で消え（マウスが乗っている・フォーカスが中にあるあいだは消えない）、✕ で閉じられる。合言葉で取り込んだときも同じ。

- **クラスを離れたとき**: みんなの課題・合言葉で取り込み・共有の手順を開いたまま、クラスの一覧へ戻る（パンくずの「クラス管理」など）か、お知らせ・メニューバーの「前に開いた課題を開く」からクラスを開くと、これらの画面は閉じる（書きかけは残らない）。クラスを開くと、いつもクラスの画面が出る。取り込みの知らせも消え、ほかのクラスには出ない。取り込みの途中で離れても取り込みは終わり、課題は元のクラスの［授業］に入る（知らせは出ない。失敗したときだけ、いまいる画面にその文を出す。通報も同じ）。クラス管理を隠して戻しただけのときは、開いたまま残る（[共通](common-teacher.md)）。

## 一覧と詳細の data-testid

| data-testid | 要素 | 説明 |
|---|---|---|
| `shared-catalog` | div | みんなの課題カタログ（ボードのサブ画面。開いている間はボードの中身を隠す） |
| `shared-catalog-close` | button | 左上の ✕（名前は「課題一覧に戻る」）。課題一覧に戻る |
| `shared-catalog-tab-all` / `shared-catalog-tab-mine` | button | すべて / 自分の投稿 タブ |
| `shared-catalog-filter-level` / `shared-catalog-filter-subject` / `shared-catalog-filter-grade` / `shared-catalog-filter-tag` | select/input | 絞り込み（学校の種類・教科・学年・タグ。ラベル付き）。選ぶとすぐ絞り込む。タグは Enter か、入力が止まって 0.5 秒で |
| `shared-catalog-list` / `shared-catalog-item-{id}` / `shared-catalog-open-{id}` | ul/li/button | カード一覧（学校・教科・学年の補助の文字・「#タグ」・投稿者・取り込み回数） |
| `shared-catalog-load-more` | button | 次ページ読み込み（cursor があるときのみ） |
| `shared-catalog-empty` | p | 空メッセージ |
| `shared-catalog-detail` | div | 詳細（サブ画面。見出しは課題の題） |
| `shared-detail-close` | button | 左上の ✕（名前は「みんなの課題に戻る」）。一覧に戻る |
| `shared-detail-cancel` | button | 右下の［キャンセル］。一覧に戻る |
| `shared-detail-more-menu` / `shared-detail-more-menu-list` | button/div | 見出しの行の右端の ⋮ とその中身 |
| `shared-detail-credit` | p | 「© 表示名（所属） / CC BY 4.0」クレジット行（限定公開は「© 表示名（所属）」だけ。表示名が無いと出ない） |
| `shared-detail-attrs` | p | 学校の種類・教科・学年の補助の文字（どれも無いと出ない） |
| `shared-detail-starter` | p | スターター付きの説明 |
| `shared-detail-url` | button | 補足資料（テキストボタン＋外部リンクのアイコン。押すと確認のダイアログを出す） |
| `shared-detail-url-confirm` | div (`role="dialog"`) | 補足資料の確認のダイアログ「外部のサイトを開きますか？」（開く先の名前を出す。［キャンセル］でダイアログだけ閉じる） |
| `shared-detail-url-open` / `shared-detail-url-cancel` | a/button | そのダイアログの［開く］（外部リンクのアイコン付き・rel=noopener・新しいタブ・開いたときにフォーカス。押すとダイアログも閉じる）/［キャンセル］ |
| `shared-detail-import` | button | 右下の主ボタン［このクラスに取り込む］（published のみ表示） |
| `shared-detail-report` | button (menuitem) | ⋮ の「通報」（他人の投稿のみ） |
| `shared-detail-unlist` / `shared-detail-republish` | button (menuitem) | ⋮ の 取り下げる（確認のダイアログを出す）/ 再公開（確認なし）（自分の投稿） |
| `shared-card-limited-badge` / `shared-card-recommended-badge` | span | カードの 限定公開（灰色の枠）/ 推薦（緑の枠）の札（#1110） |
| `shared-detail-recommended-note` | div | 自分の限定公開が推薦を受けたときの青の提案の帯（#1110・#3020。`data-kind="suggestion"`） |
| `shared-detail-recommended-note-action` / `shared-detail-recommended-note-later` | button | 提案の帯の［みんなの課題に公開する］（⋮ の「みんなの課題に公開する」と同じ動き）/［あとで］（その投稿では帯を出さない） |
| `shared-detail-broaden` | button (menuitem) | ⋮ の先頭の「みんなの課題に公開する」（自分の限定公開のみ・#1110） |
| `external-link-icon` | svg | 新しいタブで開くリンクの外部リンクのアイコン（`aria-hidden`。読み上げは隣の見えない文字「（新しいタブで開きます）」） |

## 通報・取り下げ・公開・取り込みの知らせ

| data-testid | 要素 | 説明 |
|---|---|---|
| `shared-report-form` / `shared-report-reason` / `shared-report-cancel` / `shared-report-submit` | dialog/textarea/button/button | 通報の確認のダイアログ（`ClassroomConfirmDialog`。ラベル「通報の理由」と補助の文字「（必須・200字まで）」）と［キャンセル］［通報を送る］ |
| `shared-report-reason-hint` | span | 通報の理由のラベルの横の補助の文字（理由の欄の `aria-describedby`） |
| `shared-report-sent` | p | 通報完了メッセージ |
| `shared-unlist-dialog` / `shared-unlist-cancel` / `shared-unlist-confirm` | div (`role="dialog"`)/button/button | 取り下げの確認のダイアログ「『{課題名}』を取り下げますか？」（`ClassroomConfirmDialog`。決める方は青の主ボタン）と［キャンセル］［取り下げる］。Esc と［キャンセル］では何もしない |
| `shared-status-done` | div | 取り下げ・再公開の完了の知らせ「『{課題名}』を取り下げました / 再公開しました」。画面の左下のトースト（`#classroom-toast-region` の中） |
| `shared-status-done-close` | button | 取り下げ・再公開の完了のトーストの ✕ |
| `shared-broaden-done` | div | 全体公開の完了の知らせ。画面の左下のトースト（`#classroom-toast-region` の中・5 秒で消える） |
| `shared-broaden-done-close` | button | 全体公開の完了のトーストの ✕ |
| `shared-import-success` | div | 取り込み完了の知らせ。画面の左下のトースト（`#classroom-toast-region` の中・10 秒で消える。マウスが乗っている・フォーカスが中にあるあいだは消えない） |
| `shared-import-success-close` | button | 取り込み完了のトーストの ✕ |
| `shared-import-open` | button | 取り込み完了のトーストの「課題を開く」。取り込んだ課題を開く（トーストも閉じる） |

## 合言葉で取り込み

［授業］の［＋ 作成 ▾］→「合言葉で取り込み」。限定公開の課題を、先生からもらった合言葉でこのクラスに取り込む。取り込んだあとは、みんなの課題から取り込んだときと同じ。

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 画面全体 | — | `classroom-phase-passcode-import` |
| 「合言葉」の欄（6 文字まで） | — | `classroom-passcode-input` |
| ［確認］（主ボタン） | 合言葉の課題をさがす。空の間は押せない | `classroom-passcode-lookup` |
| 「「{課題名}」を取り込みます。」 | 見つかったとき | `classroom-passcode-preview` |
| ［このクラスに取り込む］（主ボタン） | 見つかったあと、［確認］の代わりに出る | `classroom-passcode-import` |
| エラー | 見つからないとき・取り込めないとき | `classroom-passcode-error` |
| ［キャンセル］ | ［授業］へ戻る | `classroom-passcode-cancel` |

## 共有のフォーム

| data-testid | 要素 | 説明 |
|---|---|---|
| `shared-form` | form | みんなの課題の共有フォーム |
| `shared-form-title` / `shared-form-summary` | input | タイトル / 短い説明 |
| `shared-form-level` | select | 学校種 |
| `shared-form-subject` | select | 教科（制御語彙。学校種=その他のときは `shared-form-subject-free` input） |
| `shared-form-grade-{n}` | checkbox | 対象学年 |
| `shared-form-tags` | input | タグ（カンマ区切り・最大5） |
| `shared-form-lesson-count` | input | 想定コマ数 |
| `shared-form-url` | input | 補足資料 URL（https のみ。ガイダンス=`shared-form-url-hint`、エラー=`shared-form-url-error`） |
| `shared-form-author-name` / `shared-form-author-affiliation` | input | 表示名（畳む側の外） / 所属表記（「詳しい設定」の中）。前回の値（localStorage・無ければ自分の投稿）を入れておく |
| `shared-form-consent` | checkbox | CC BY 4.0 同意（未チェックだと送信不可） |
| `shared-form-hint` | p | 何が公開されるかの 1 行（ボタンの行の［キャンセル］と［共有する］の間） |
| `shared-form-advanced` | details | 「詳しい設定」（コマ数・タグ・補足資料 URL・所属を畳む。いつも閉じて始める） |
| `shared-form-advanced-toggle` | summary | 「詳しい設定」の開閉（押すと開く・閉じる） |
| `shared-form-advanced-summary` | span | 閉じていても出す、いまの値の 1 行（コマ数・タグ・補足資料・所属） |
| `shared-form-advanced-summary-url-error` | span | 1 行の要約の中の、補足資料の URL の誤り（https でないとき）。赤（`$color-error`） |
| `shared-form-submit` / `shared-form-cancel` | button | 共有する / キャンセル |
| `shared-form-success` | p | 公開完了メッセージ（© 表示名 / CC BY 4.0） |
