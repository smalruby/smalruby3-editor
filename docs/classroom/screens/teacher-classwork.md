# 先生: クラスの［授業］（課題の一覧・作る・並べる）

- **前の画面**: [クラスの画面](teacher-class-stream.md)
- **次の画面**: 課題の詳細・[標準課題から作成](teacher-standard-assignments.md)・[みんなの課題](teacher-shared-catalog.md)
- **部品**: `teacher-assignment-board.jsx`・`retention-icons.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-board-classwork.mjs`・`verify-classroom-board-expiry.mjs`（保存期限の札）・
  `verify-classroom-assignment-detail.mjs`（課題を作成）・`verify-classroom-standard-empty.mjs`（課題が無いとき）。0282 は `capture-classroom-current-assignment-docs.mjs`
- **確かめ**: `node tools/playwright-verify/verify-classroom-board-list-detail.mjs`（左右の形と、標準課題 8 件の行の数。API はまねる）・`verify-classroom-retention-notice.mjs`（保存期限の知らせの折り返し）

![クラスの画面 — 授業のタブ](../screenshots/0211-teacher-assignment-board.png)

## 左に一覧・右に選んだ課題

[左で選んで、右で見る画面](common-teacher.md)の 1 つ。左に［＋ 作成 ▾］・一覧・凡例、右に**選んだ課題 1 つの中身**を出す。行を押しても一覧は見えたまま。

- **右に出す課題**（`shownBoardAssignment`・`lib/classroom-today-assignment.js`）: 先生が選んだ課題 → 今日の課題 → これから使う課題（`suggestFirstAssignment`）→ 一覧のいちばん上、の順に決める。右に出ている課題の行に色を付ける。今日の課題なら、右の題の横にも「今日の課題」の札を出す。課題が 1 つも無い・一覧をまだ読めていないときは、右の枠を出さず、左だけを全幅で出す
- **選んだ扱いになるもの**: 行を押した課題・標準課題から作った課題・［ストリーム］の「確かめること」と記録から開いた課題・［全画面で映す］を押した課題。自動で出しているあいだだけ、📌 を付けかえると右も替わる
- **もう一度押す**: 数を読み直し、フォーカスを右の題へ移す。読み直しているあいだは前の数を残す。読めなかったときも前の数を残し、「数を読めませんでした。…」を出す。読み込み中に続けて押しても、読むのは 1 回
- **覚えるもの**: 選んだ課題と読んだ数。課題の画面・映す画面・ほかのタブから戻っても同じ課題を出し、数は読み直す。エディタへ隠して戻したときも同じ課題で、数は読んだものをそのまま使う。クラス一覧へ戻る・別のクラスを開く・ログアウトで忘れる。端末には保存しない。選んだ課題をしまったら、次の課題を自動で出す（元に戻しても、選んだ扱いには戻らない）
- **読む数**: ［授業］を開いたときに読むのは、右に出す 1 件だけ（名簿・提出・課題の 3 つ）。「いま N 人」はクラスの presence 1 回で全部の行に付く
- **見える所へ送る**: 右に出た課題の行が見えなければ、一覧の枠の中だけを送る。閉じた「これからの課題」の中なら開く。手で閉じたものは、右の課題が替わるまで開け直さない
- **1023px 以下**は左右に並べず、いままでどおり行がその場で開く（開く行は 1 つだけ）。ほかの画面から［ストリーム］に戻ったときは、開いていた行の数を、［授業］を開くまで読まない。広い幅から狭めると、右に出ていた課題の行が開く。狭い幅から広げると、開いていた行（閉じていれば、前に選んだ課題）が右に出る

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-pane` | div (region) | 右の枠（1024px 以上で、出す課題があるときだけ） |
| `classroom-board-pane-title` | h3 | 右の題（もう一度押すと、ここへフォーカスが移る） |
| `classroom-board-pane-current-mark` | span | 右の題の横の「今日の課題」 |
| `classroom-board-pane-share-suggested` | span | 右の題の横の「共有おすすめ」（運営が共有をすすめた課題だけ。行の印は縮むので、全文をここで読む）。題と 1 段に入らない印は、題の下へ回る |
| `classroom-board-pane-tag-{種類}-{classroomId}` | span | 右の「いまの数」の札（`now`・`joined`・`submitted`・`cleared`・`unreturned`） |
| `classroom-board-pane-failed` | p (status) | 「数を読めませんでした。…」 |
| `classroom-board-row-failed-{classroomId}` | p (status) | 1023px 以下の開いた行の「数を読めませんでした。行を閉じて、もう一度開くと読み直します。」（前の数は残す） |

## ［＋ 作成 ▾］

- **作る操作は［＋ 作成 ▾］の 1 つだけ**（主ボタン・R2）。開くと「✎ 課題／★ レッスン／📘 標準課題／⇄ 課題を再利用／⌕ みんなの課題からさがす／# 合言葉で取り込み」、線で区切って「≡ トピック」（各項目の左にアイコン）。いちばんよい作り方を決めず、毎回選んでもらう（先生によって使う作り方が違うため）
  - 「課題」: **課題名だけ**を聞く作成画面（クラス名・人数はクラスから）。メッシュのグループの人数は既定の「6人まで」で作り、変えたいときは説明タブの「詳しい設定」で変える（[課題の説明](teacher-assignment-description.md)）

    ![課題を作成](../screenshots/0253-board-create-assignment.png)
  - 「レッスン」: 「課題」と同じ、課題名だけを聞く作成画面（見出しは「レッスンの課題を作成」）。［作成］すると、作った課題を
    **すぐ開き**（説明タブ）、**レッスン欄が開いた状態**で、**最初のコースの最初のレッスン（中のチャレンジ全部・レッスンの既定の印つき）が選ばれている**。
    空のページにはレッスンの説明文が入る（[レッスンの説明文](teacher-lesson-settings.md#レッスンの説明文をページに入れる)）。どちらも
    ［課題を保存］するまでは保存されない。先生に「レッスンってなんだろう？」と思ってもらう入口なので、
    「課題」のときのように一覧には戻さない
  - 「標準課題」: [標準課題から作成](teacher-standard-assignments.md)
  - 「課題を再利用」: 全クラスの課題を日付降順に表示し、クラスフィルタ → 「このクラスに複製」（説明・スターター・トピックごと複製。同一クラスは「のコピー」付き）
  - 「みんなの課題からさがす」: [みんなの課題](teacher-shared-catalog.md)
  - 「トピック」: 「**トピックを追加**」の小さな画面（名前 1 つと［キャンセル］［追加］）
- **課題がまだ無いとき**の［授業］: 「まだ課題がありません。［＋ 作成］→「課題」から追加しましょう。」の下に「📘 標準課題から、単元ぶんの課題をまとめて作れます。」と副ボタン［**📘 標準課題から作る**］を出す。押すと「📘 標準課題」と同じ画面が開く。主ボタンは［＋ 作成 ▾］の 1 つのまま（R2）。トピックだけがあって課題が無いときも出す（トピックの見出しの上）。課題が 1 つでもあれば出さない

  ![授業 — 課題がまだ無いとき](../screenshots/0275-board-classwork-empty-standard.png)

![［＋ 作成 ▾］のメニュー](../screenshots/0224-board-create-menu.png)

![トピックを追加](../screenshots/0225-board-topic-dialog.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-create-menu` | button | ［＋ 作成 ▾］（主ボタン）。開いた一覧は `classroom-board-create-menu-list`（`role="menu"`） |
| `classroom-board-create` | button (menuitem) | 作成メニューの「課題」（課題の作成画面へ） |
| `classroom-board-create-lesson` | button (menuitem) | 作成メニューの「レッスン」（「課題」のすぐ下。同じ作成画面へ。作ると説明タブでレッスン欄が開き、最初のコースの最初のレッスンが選ばれる） |
| `classroom-board-create-standard` | button (menuitem) | 作成メニューの「📘 標準課題」（「レッスン」のすぐ下・#3036）。「標準課題から作成」のサブ画面を開く |
| `classroom-board-create-topic` | button (menuitem) | 作成メニューの「トピック」（トピックを追加の小さな画面へ） |
| `classroom-board-empty` | p | ボードの空メッセージ |
| `classroom-board-empty-standard` | div | ［授業］が空のときの標準課題への案内（文とボタン） |
| `classroom-board-empty-standard-open` | button | ［📘 標準課題から作る］（標準課題の画面を開く） |
| `classroom-topic-add-dialog` | form (dialog) | 「トピックを追加」の小さな画面 |
| `classroom-topic-add-input` | input | トピック名 |
| `classroom-topic-add-cancel` / `classroom-topic-add` | button | ［キャンセル］［追加］ |
| `classroom-board-shared-catalog` | button (menuitem) | 作成メニューの「みんなの課題からさがす」 |
| `classroom-board-passcode-import` | button (menuitem) | 作成メニューの「合言葉で取り込み」 |
| `classroom-board-create-view` | form | 課題・レッスンの課題の作成画面 |
| `classroom-board-create-name` / `classroom-board-create-submit` | input / button | インライン課題作成（課題名） |
| `classroom-board-reuse` | button (menuitem) | 作成メニューの「課題を再利用」 |
| `classroom-board-reuse-view` | div | 再利用ビュー（全課題を日付降順） |
| `classroom-board-reuse-filter` | select | 再利用ビューのクラスフィルタ |
| `classroom-board-reuse-copy-{classroomId}` | button | このクラスに複製 |
| `classroom-board-create-cancel` / `classroom-board-reuse-cancel` | button | インラインフォームのキャンセル |

## 課題の並び

- **課題はトピックの見出しの下にまとめて並ぶ**。トピックなしの課題も「トピックなし」の見出し 1 つにまとまり最上部、以下クラスのトピック順。トピックの見出しの ⋮ から「名前を変更」（クラス内の課題へ一括追従）・「削除」（課題はトピックなしへ）
- **トピックの中の並びは、生徒の課題の一覧と同じ**（先生が見ているものと生徒が見ているものを合わせる。Google Classroom も先生と生徒で同じ並び）。単元のトピックも、ほかのトピック・トピックなしも同じ決まり。**同じ授業日の課題の並べ方（第何時の順）も先生と生徒で同じ**で、どちらも同じ比べ方（`compareLessonOrder`・`lib/classroom-group-utils.js`）を使う（生徒の一覧の帯・行の分け方は[課題の一覧](student-class-assignments.md)）:
  1. **今日の課題**: 📌 で決めた課題と、授業日が今日の課題（📌 が先。ほかは第何時の小さい順。生徒の一覧で帯に出なかった授業日が今日の課題も同じ順）。
     📌 が無いときは、授業日がいちばん近い課題（［ストリーム］のカードと同じ決め方。生徒の一覧の帯に出る課題）をいちばん上に置く。どちらのときも、今日の課題の行に「**今日の課題**」の札（「📘 第 N 時」と同じ形の文字の札・`classroom-board-current-mark-{classroomId}`）を付ける。札のクラスは 📘 の札と分けてある（`.board-row-current-mark`。見た目は今は同じ）。
     1023px 以下で札が並んで行の幅が足りないときは、名前より先に数の札（いま N 人・参加・提出・返却）を丸ごと隠し、名前を残す（札の途中で切らない）。名前が切れたときは、名前に重ねると全文が出る（`title`）。
     今日の授業日の課題が無い日は、いちばん近い授業日の課題が今日の課題になる。その課題を過ぎた課題（新しい順・同じ日は第何時の大きい順）や「これからの課題」の中に置いたままにすると、生徒の一覧では帯（いちばん上）に出るので、同じ日の課題の上下が先生と生徒で逆になる（先生「第 2 時 → 第 1 時」、生徒「帯に第 1 時 → 行に第 2 時」）。先生が口で言う「上から 2 つ目」がそろうように、その課題だけを上へ動かし、同じ日のほかの課題はもとのまとまりの並びのまま。決めていないときに授業日が今日の課題があれば、それはもともと今日のまとまりの先頭なので、並びは変わらない。

     ![今日の授業日の課題が無い日の［授業］（いちばん近い過去の授業日の第 1 時が今日の課題。「今日の課題」の札が付いていちばん上に来て、その下に同じ日の第 2 時が並ぶ）](../screenshots/0282-board-current-past-lesson-date.png)

     保存期限の切れた課題は、授業日が今日でもここに入れず、2. の過ぎた課題に並べる（行は残し、全作品ダウンロードはできる）。期限の切れた課題の 📌 は押せない（薄くして、ツールチップで「保存期限の切れた課題は、今日の課題にできません」）。📌 が付いたまま切れた課題は、📌 が無いものとして扱う。
  2. **授業日が今日より前の課題**を、**新しい順**（同じ日の課題は第何時の大きい順）。
  3. **「これからの課題（N）」**: 授業日が先の課題（近い順）と、授業日が未定の課題（第何時の順）。見出し（▼／▶ のボタン・`classroom-board-later-toggle-{トピック}`。トピックなしは `none`）の下にまとめる。**先生の画面では開いておく**（単元の準備で授業日を入れたり中身を直したりするため）。押すと閉じる（閉じたことはその画面を出している間だけ覚える）。生徒の画面では閉じておく。
  - 日付は利用者の時間帯（日本時間）で数える。授業日（`sortDate`、既定=作成日・並び順キー）が無い古い課題は作成日で数える。
  - **第何時**は、課題の `standardSource.id` を標準課題の目録（`index.json`）で引いて決める（先生も生徒も同じ）。第何時が分からない課題（標準課題でない・目録に無い・目録が読めない）は、番号のある課題の後ろ（過ぎた課題は向きが逆なので前）にまとめる。**同じ日で第何時が同じ・分からない課題は名前の順**（「今日の課題」の決め方と同じ。過ぎた課題は名前の逆の順）、名前も同じなら作った順、最後は課題の ID（`classroomId`）の順で決める（過ぎた課題はどれも逆の向き）。先生の画面（`/classrooms` の応答の順）と生徒の画面（サーバーの順）で、届く順が違っても同じ並びになる。授業日が未定の課題は名前を使わず、第何時の順、その次は作った順。生徒の画面は、一覧に標準課題の課題があるときだけ目録を読み、読めるまで・読めなかったときは第何時の無い課題として並べる。
  - 行の操作（📌・授業日・⋮）は、どのまとまりの行でも同じ。準備の画面には Google Classroom の言葉を出さない（Microsoft の先生にも同じ画面）。

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-section-{topic}` | div | トピックセクション（未設定は `-none`） |
| `classroom-board-section-title-{topic}` | h3 | セクションの見出し（未設定は `-none` =「トピックなし」） |
| `classroom-board-section-standard-{topic}` | span | トピックの見出しの「📘 標準課題から」（課題が全部標準課題から作ったものなら） |
| `classroom-board-later-toggle-{topic}` | button | トピックの中の「これからの課題（N）」の見出し（授業日が先・未定の課題があるときだけ。`aria-expanded`。先生の画面では開いておき、押すと閉じる。未設定は `-none`） |
| `classroom-board-later-list-{topic}` | ul | 「これからの課題」の行の一覧（開いているときだけ。未設定は `-none`） |
| `classroom-topic-menu-{topic}` | button | トピック見出しの ⋮ |
| `classroom-topic-rename-{topic}` | button (menuitem) | 「名前を変更」（見出しがその場の入力欄になる） |
| `classroom-topic-rename-input-{topic}` | input | リネーム入力（Enter/blur で確定） |
| `classroom-topic-remove-{topic}` | button (menuitem) | 「削除」（課題側はトピックなしへ） |
| `classroom-board-pin-{classroomId}` | button | 行の左の 📌（`aria-pressed`。押すと確かめてから今日の課題にする・もう一度押すと外す。決めた行は「今日」が付く） |
| `classroom-board-pin-confirm` | div (dialog) | 📌 で決めるときの確かめ。［今日の課題にして配信する］（配信しないときは［今日の課題にする］）= `classroom-board-pin-confirm-ok`・［キャンセル］= `classroom-board-pin-confirm-cancel` |
| `classroom-board-pin-toast` | div | 📌 のあとのトースト「今日の課題を「〜」にしました」/「今日の課題を外しました」 |
| `classroom-board-legend` | p | ［授業］の一覧の枠（`classroom-board-list`）の外、すぐ下の凡例（📌 と「いま N 人」の意味。一覧がスクロールしても見えたまま） |

## 今日の課題を決める（📌）

- ［授業］の課題の行の左に 📌 のボタン（押すと「今日の課題」にする。もう一度押すと外す。クラスで 1 つだけ）。決めた行は 📌 が青く塗られ、行に「今日の課題」の札が付く（札は、決めていないときの今日の課題にも同じ言葉で付く。決めたかどうかは 📌 の色で分かる）。凡例「📌 = 今日の課題（押して決める・もう一度押すと外す）」を一覧の下に置く（R5）。凡例は一覧の枠（スクロールする枠）の**外**、枠のすぐ下に置き、課題が多くて一覧の枠がスクロールするときも見えたままにする（R6）。
- **決めるときは、1 回だけ確かめる**: 「「〜」を今日の課題にしますか？」授業日が今日になること・Google Classroom にも配信すること（もう配信してあれば、配信し直さないこと）を書く。授業日と配信も一緒に変わり、並んだ行の小さな印はまちがえて押しやすいため。ストリームと課題の画面では確かめない。**外すとき**は今日の課題の印だけが外れるので確かめない（授業日も配信も変えない）。
- 決めると起きることは、[ストリームの「決めると起きること」](teacher-class-stream.md#決めると起きること)と同じ。左下のトースト「今日の課題を「〜」にしました」と、一覧の上に[配信の様子](teacher-class-stream.md#配信の様子)を出す（ほかのタブへ移ると消える。ストリームのカードには残る）。

![📌 の確かめ](../screenshots/0398-board-pin-confirm.png)

- ［ストリーム］の「今日の課題」のカードは、📌 で決めた課題があればそれを出す。決めていないときは、授業日がいちばん近い課題を出す（見出しは同じ）。
- ［ストリーム］の記録には足さない（決めた日時をサーバーが持たないため。決めたことは上のトーストと、ストリームの「今日の課題」カードで分かる）。

## 課題の行

- **課題の行**: 「📌・第 N 時・課題名・札・授業日・⋮」。押すと右の中身が替わる（1023px 以下では、その場で開く）。
  - **札は 1 つ**（1024px 以上）: 保存期限が 7 日以内なら「保存期限」、無ければ「いま N 人」、それも無ければ「返却していない N」。課題名は全角 8 文字より縮めず、札が入らなければ「返却していない N」は「…」、保存期限は「⚠ …」にする（重ねると全文）。「いま N 人」と「保存期限切れ」は縮めず、いつも全文を見せる。「第 N 時」は、どの行でも課題名の前に出す。そのあとに「今日の課題」「レッスン」「共有おすすめ」・札・授業日の順に続ける。分からない数は札を出さない
  - **入りきらないとき**（1024px 以上）: 1 行に収めるため、長い「共有おすすめ」は「共…」まで縮める（重ねると全文。右の題の横にも全文を出す）。空きは「保存期限 → 共有おすすめ → 返却していない N → 課題名」の順に使い、「第 N 時」と、「今日の課題」か「レッスン」も並ぶ行だけは、全文が入らない札より共有おすすめを先にする。「第 N 時」「レッスン」と「いま N 人」が並ぶ行（今日の課題を除く）は、「共…」まで縮めても入らないので、そのあいだ「共有おすすめ」を行に出さない（右の題の横には出る）。保存期限が近く「共有おすすめ」も付いた行と、「いま N 人」のある行では、英語の「Undecided」（授業日が未定）も、入らなければ縮める（重ねると全文）。「第 N 時」「今日の課題」「レッスン」・日付は縮めない。それでも入りきらないもの（「今日の課題」の行の「いま N 人」と授業日や、「保存期限切れ」の行）は、消さずに後ろの方から 2 行目へ回す
  - **1023px 以下の行の札**: 「参加 24/40」「提出 12」（レッスンの課題は「クリア 31」）「返却していない 3」も、いまある値だけを並べる。presence が届いたときに、**今日の課題**と**いま開いている生徒がいる課題**（人数の多い順）の数を、合わせて **3 件まで**（`BOARD_SUMMARY_MAX`）読む。［いまの様子］の 30 秒ごとの読み直しでは読まない
  - 返却していない数は課題の一覧の `unreturnedCount`（レッスンの課題には無い）。課題の数を読んだら、数えた値をこの一覧の値に書きもどすので、行の札と［ストリーム］の「確かめること」もそろう
  - 授業日は利用者の時間帯の日付で出す（⋮ の「授業日」の入力も同じ）
  - **選んだ課題の中身**（右の枠と、1023px 以下の開いた行で同じ部品 `AssignmentDetail`）: 参加コードと［⛶ **全画面で映す**］（これからの課題でも出す）、いまの数、説明の 1 行目、保存期限。下に［**説明を直す**］（課題の画面の［説明］）・［**課題を開く**］（主ボタン。［メンバー］）・［**採点**］（その課題の採点）。右では、返却していない数が分からなければ「-」と出す（0 は出さない）
  - 中身の数と説明は**選ぶたびに読み直す**（`listMembers` + `listSubmissions` + `getAssignment`）。席の数は課題の一覧の `studentCount` を使い、クラスの設定で人数を変えたら一覧を読み直す。［⚙ クラスの設定］から戻ったときも読み直す
  - 表示だけの値にもラベル（「参加コード」「授業日」）を付ける（R1）
  - 行の ⋮: 「トピック」「授業日」の変更と「共有」（中身＝説明ページかスターターがある課題だけ）。標準課題から作った課題で授業日が決まっているものには「授業日を未定にする」も出す
  - 授業日が未定の課題は、閉じた行に「授業日 未定」と出す（ラベル付き）
  - レッスンの課題: 開いた中に「課題クリア N」、閉じた行に「レッスン」の印（[レッスンの課題](student-lesson.md)）

![選んだ課題の保存期限が 7 日以内のとき](../screenshots/0213-board-expiry-badge-download.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-standard-mark-{classroomId}` | span | 課題の行の「📘 第 N 時」（標準課題から作った課題で、同じ単元の番号が 2 種類以上あるときだけ） |
| `classroom-board-name-{classroomId}` | span | 課題の行の名前（切れたときは `title` に全文） |
| `classroom-board-row-{classroomId}` | li | 課題行 |
| `classroom-board-row-toggle-{classroomId}` | button | 課題行本体（押すと右の中身が替わる・`aria-pressed`・`aria-controls`。1023px 以下はその場で開く・`aria-expanded`） |
| `classroom-board-row-date-{classroomId}` | span | 閉じた行の「授業日」（ラベル付き。利用者の時間帯の日付） |
| `classroom-board-row-date-undecided-{classroomId}` | span | 閉じた行の「授業日 未定」（授業日が未定の課題・#3470） |
| `classroom-board-row-tags-{classroomId}` | span | 行の数の札のまとまり（出す札が無い行には無い） |
| `classroom-board-row-tag-joined-{classroomId}` / `classroom-board-row-tag-submitted-{classroomId}` / `classroom-board-row-tag-cleared-{classroomId}` | span | 「参加 N/N」「提出 N」（レッスンの課題は「クリア N」）。**今日の課題の行の「参加」は、その日に入った生徒**（[ストリームのカード](teacher-class-stream.md#今日の課題のカード)と同じ数）、ほかの行は単元を通した数。1023px 以下だけ。数を読み込んだ課題だけ |
| `classroom-board-row-tag-unreturned-{classroomId}` | span | 「返却していない N」（課題の一覧の `unreturnedCount` が 1 以上の課題） |
| `classroom-board-row-tag-now-{classroomId}` | span | 「いま N 人」（青。その課題をいま開いている席の数。1 人以上のときだけ） |
| `classroom-board-row-menu-{classroomId}` | button | 課題行の ⋮（中にトピック・授業日・共有） |
| `classroom-board-topic-{classroomId}` | select | ⋮ の「トピック」 |
| `classroom-board-date-{classroomId}` | input | ⋮ の「授業日」（並び順キー） |
| `classroom-board-date-undecide-{classroomId}` | button | ⋮ の「授業日を未定にする」（標準課題から作り、授業日が決まっている課題だけ・#3470） |
| `classroom-board-row-detail-{classroomId}` | div | 選んだ課題の中身（右の枠か、開いた行の中） |
| `classroom-board-row-code-{classroomId}` | span | 選んだ課題の「参加コード」 |
| `classroom-board-row-description-{classroomId}` | p | 開いた中の説明の 1 行目（読み込み後・説明があるときだけ） |
| `classroom-board-row-counts-{classroomId}` | span | いまの数（右では札、1023px 以下の開いた行では「提出済み・参加済み（N 人中）」。参加の数え方は上の札と同じ） |
| `classroom-board-row-lesson-cleared-{classroomId}` | span | 開いた中の「課題クリア N」（レッスンの課題だけ・#1603） |
| `classroom-board-lesson-mark-{classroomId}` | span | 閉じた行の「レッスン」の印（レッスンの課題だけ・#1603） |
| `classroom-board-row-fullscreen-{classroomId}` | button | 参加コードの横の［⛶ 全画面で映す］ |
| `classroom-board-edit-description-{classroomId}` | button | ［説明を直す］（課題の画面の［説明］へ） |
| `classroom-board-open-{classroomId}` | button | ［課題を開く］（課題詳細へ） |
| `classroom-board-open-grading-{classroomId}` | button | ［採点］（その課題の採点へ） |
| `classroom-board-share-{classroomId}` | button (menuitem) | 課題行の ⋮ の「共有」（説明ページかスターターがある課題だけ） |

## 保存期限

- **保存期限**: 残り **7 日以内**のときだけ赤（R4）。閉じた行に小さな札（文字で印の意味をその場で読めるように・R5）、開いた中に自動削除の警告と「全作品ダウンロード」。それより先は開いた中に灰色で「保存期限: 2027/3/8」（年をまたぐ期限でも年が読めるように、近い方・切れた方・課題詳細と同じ年つきの書式。閉じた行の札だけ月/日）
  - 閉じた行の札は、**期限が近い**ものと**期限の切れた**ものを、言葉を読まなくても色と印で見分けられるようにする（数の札と同じ丸い形・`.board-row-expiry-mark` / `.board-row-expiry-mark-expired`）。

    | 状態 | 札 | トークン | 理由 |
    |---|---|---|---|
    | 残り 7 日以内 | 淡い赤の地の丸い札に ⚠ の印と「保存期限: 11/11」 | 地 `$color-error-background`・枠 `$color-error-border`・文字と印 `$color-error-strong` | いま対処が要る（R4 の赤）。数の札と同じ丸い形にして、行の札の並びにそろえる |
    | 期限切れ | 灰色の地の丸い札に砂時計の印と「保存期限切れ」。行の名前・印・数・授業日を薄く（不透明度 0.55）し、行の地を `$color-expired-row-background` にする | 地 `$color-expired-background`・文字と印 `$color-expired-text` | もう取り戻せない（対処の赤ではない）。「終わったもの」として沈め、📌 が押せないことと合わせる。日付ではなく「保存期限切れ」と書き、📌 が押せない理由を行で読めるようにする |

  - 期限切れの札に点線の枠を使わない（点線はプレースホルダーだけ。[`../design-system/README.md`](../../design-system/README.md) の「点線の使いどころ」）。濃い赤の塗りで強めることもしない（もう対処できないものを強調しない）。
  - 印は絵文字ではなく、札の文字の色で描く（絵文字の ⌛ は色つきで出て、灰色の札に沈まない）。
  - 期限の切れた課題を**開いた中**も、赤の警告にせず、札と同じ灰色の地と砂時計の 1 行にする（`.board-row-retention-expired`・地 `$color-expired-background`・文字 `$color-expired-text`。太字にしない）。文は「保存期限切れ（2026/11/11）。まもなく自動で削除されます。ダウンロードして保存してください。」と、過ぎた日付を未来の形（「〜に削除されます」）で書かない。ダウンロードのヒントは期限の近い警告（「この課題と提出物は 2026/11/11 に自動削除されます。ダウンロードして保存してください。」）と同じ言い方にする。開いた中の日付は、近い方も切れた方も期限まで 8 日より先の灰色の 1 行も、課題詳細と同じ年つきの書式（利用者の言葉の書式 `intl`）で書き、ブラウザの言葉に従わない。閉じた行の札は幅が狭いので月/日のまま。［全作品ダウンロード］は残す（DynamoDB の TTL で行が消えるまでは、先生の提出の一覧 `GET /classrooms/{id}/submissions` は ttl で絞らずに読めるため）。ボタンのふだんの地は白で、hover の地は札と同じ灰色（`$color-expired-background`・白に約 1.16:1）にし、期限が近いボタンの淡い赤の hover（約 1.14:1）と同じくらい見分けられるようにする。
  - 開いた中の 1 行（期限が近い・期限切れの両方）は、幅が足りないと［全作品ダウンロード］だけが下の段へ回り、文は印（⚠・砂時計）の右で折り返す。印は文の 1 行めにそろえ、印だけの段を作らない（`.retention-lead`。課題の画面の保存期限も同じ部品の形）。
  - 見た目はモックアップで人間と決めた（案 A。https://claude.ai/artifact/WPxeDXPNs9HMuN2AHpuCCj ・決めた値 `plan=a`・`dim=on`）。

![閉じた行の保存期限の札（期限が近い淡い赤の札と、期限の切れた灰色の札・薄くした行）](../screenshots/0279-board-expiry-marks.png)

![期限の切れた課題を開いた中（灰色の 1 行と砂時計・［全作品ダウンロード］は残す）](../screenshots/0280-board-expired-open.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-expiry-mark-{classroomId}` | span | 閉じた行の保存期限の札（保存期限 7 日以内のときだけ）。`data-expiry="near"` は淡い赤の札（⚠ +「保存期限: 日付」・印は `data-icon="warning"`）、`data-expiry="expired"` は期限の切れた灰色の札（砂時計 +「保存期限切れ」・印は `data-icon="hourglass"`）。期限の切れた行の `classroom-board-row-{classroomId}` には `data-expired="true"` が付く（名前と日付を薄くする） |
| `classroom-board-retention-{classroomId}` | span | 開いた中の灰色の保存期限（7 日より先） |
| `classroom-board-expiry-{classroomId}` | div | 開いた中の保存期限の 1 行（保存期限 7 日以内のときだけ）。`data-expiry="near"` は赤の自動削除の警告（⚠ +「{日付} に自動で削除されます」）、`data-expiry="expired"` は期限の切れた課題の灰色の 1 行（砂時計 +「保存期限切れ（{日付}）。まもなく自動で削除されます」・印は `data-icon="hourglass"`） |
| `classroom-board-download-{classroomId}` | button | 開いた中の「全作品ダウンロード」（その課題だけ。期限の切れた課題でも出る） |

課題の詳細に出るもの:

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-retention-banner` | div | 課題詳細の保存期限の赤い警告（残り 7 日以内のときだけ・保存期限の右）。期限が切れた課題では赤にせず、灰色の地と砂時計（`[data-icon="hourglass"]`）の「保存期限切れ（{日付}）。まもなく自動で削除されます。」 |
| `classroom-retention-banner-download` | button | 警告の中の「全作品ダウンロード」 |

## アーカイブ済みの課題・まとめてダウンロード

- **アーカイブ済みの課題**: 一覧の最下部に「アーカイブ済みの課題（{count}）」トグル（1 件以上のとき表示）。展開すると課題名・保存期限（TTL 由来の `expiresAt`）・「元に戻す」ボタンの行が日付降順に並ぶ。アーカイブしても保存期限は延長されない
- **まれな操作は右上の ⋮**: 「全課題の提出物をダウンロード」= クラス内の全課題（アーカイブ済み含む — どちらも保存期限で消えるため）の提出物を 1 つの zip（`課題名/席番号_名前/作品.sb3` + サムネ/スクショ + `提出状況.csv`）でダウンロード。進捗は「n/m」表示

![アーカイブ済み課題の一覧と復元](../screenshots/0217-board-archived-section.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-more-menu` | button | 右上の ⋮（中に `classroom-board-download-class`） |
| `classroom-board-archived-section` | div | アーカイブ済み課題セクション（1 件以上のとき表示） |
| `classroom-board-archived-toggle` | button | 「アーカイブ済みの課題（{count}）」トグル |
| `classroom-board-archived-list` | ul | アーカイブ済み課題の行一覧 |
| `classroom-board-archived-row-{classroomId}` | li | アーカイブ済み課題行（保存期限を表示） |
| `classroom-board-restore-{classroomId}` | button | アーカイブ済み課題の「元に戻す」 |
| `classroom-board-download-class` | button (menuitem) | ⋮の「全課題の提出物をダウンロード」（active + アーカイブ済みを 1 つの zip に） |
