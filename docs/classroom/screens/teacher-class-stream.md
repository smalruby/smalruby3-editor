# 先生: クラスの画面のタブと［ストリーム］（`teacher-dashboard`）

- **前の画面**: [クラス一覧](teacher-class-list.md)
- **次の画面**: 課題の詳細・[［授業］](teacher-classwork.md)・[［採点］](teacher-gradebook.md)・[映す画面](teacher-projection.md)
- **部品**: `teacher-class-tabs.jsx`・`teacher-assignment-board.jsx`・`teacher-today-post.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-board-classwork.mjs`（決める・配信する様子と、課題が無いときは `verify-classroom-today.mjs`）

![クラスの画面 — ストリームのタブ](../screenshots/0226-board-stream.png)

クラスをひらいたときのメイン領域。Google Classroom と同じく、**［ストリーム］［授業］［いまの様子］［採点］のタブ**がある（クラス名はヘッダーの「クラス管理 › {クラス名}」に出す）。［採点］は採点の画面（[採点簿](teacher-gradebook.md)）を開く。最初に開くのは［ストリーム］。［授業］が課題一覧（課題管理ボード）にあたる。課題を開いてから同じクラスへ戻ったときは、離れたときのタブ（たいてい［授業］）に戻る。別のクラスやクラス一覧から開いたときは［ストリーム］から。

- **サイドバーとパンくずの行は無い**。いまいる所はヘッダーに出す（[画面の組み立て](common-teacher.md#画面の組み立て)）。クラスの画面では「クラス管理 › {クラス名}」、作成・再利用・クラスの設定などの画面では「クラス管理 › {クラス名} › 課題を作成」のようにクラス名がクラスの画面へ戻るリンクになる。課題詳細は「クラス管理 › {クラス名} › {課題名}」（クラス名で、離れたときのタブへ戻る）
- タブの行の右端の［⚙ クラスの設定］で、クラスの設定をクラスの中で開く

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board` | div | 課題管理ボード（クラス内のメイン領域） |
| `classroom-class-tabs` | div (tablist) | クラスの中のタブの行（クラスの画面と採点の画面の両方に出る） |
| `classroom-board-tab-stream` / `classroom-board-tab-classwork` / `classroom-board-tab-now` / `classroom-board-tab-grading` | button (tab) | クラスの中の［ストリーム］［授業］［いまの様子］［採点］タブ（`aria-selected`。最初は［ストリーム］。採点の画面では［採点］が選ばれる。採点の画面からほかのタブへ移るときは離れる確認を通る） |
| `classroom-board-class-settings` | button | タブの行の右端の［⚙ クラスの設定］（ストリーム・授業のとき） |

いまいる所（ヘッダー）:

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-breadcrumbs` | nav | ヘッダーの中のいまいる所（クラス管理 › {クラス名} › 課題を作成などのサブビュー｜{課題名}）。いまの画面は `aria-current="page"` |
| `classroom-breadcrumb-class-list` / `classroom-breadcrumb-assignments` | button | いまいる所の「クラス管理」（クラス一覧へ）/ {クラス名}（クラスの画面へ）のリンク |
| `classroom-breadcrumb-assignment-name` | span | 課題詳細のいまいる所の末尾（課題名） |
| `classroom-breadcrumb-assignment-detail` | button | Google Classroom に共有の画面で、課題名（課題詳細へ戻る） |
| `classroom-breadcrumb-assignments` | button | いまいる所のクラス名リンク（クラスの画面へ戻る。testid は「課題一覧」だった頃の名前のまま。クラスに属さない古い課題では「課題一覧」） |
| `classroom-breadcrumb-top` | button | お知らせの一覧ページのいまいる所の「クラス管理」（トップ = クラス一覧へ） |

## 上の帯

- **［ストリーム］の上: クラスの色の帯**（クラス一覧のカードと同じ色・[クラスの色](common-teacher.md#クラスの色)）に、クラス名と「2026年度・1組・生徒 40 人」

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-stream-band` | div | ［ストリーム］の上のクラスの色の帯（クラス名・年度・セクション・人数） |

## 左の列（幅 17rem）

### 「今日の課題」のカード

クラスの色の帯のすぐ下に、横いっぱいに **1 枚だけ**出す。📌 で決めたときも決めていないときも、見出しは「**今日の課題**」（`streamTodayAssignment`・`lib/classroom-today-assignment.js`）。
クラスの一覧のカード・［授業］の札・全画面・生徒の画面も、同じ 1 つの課題になる。

- **カードの中身**: 見出し・（授業日の翌日から）「**前回 11/14 の課題**」の印・［**⛶ 全画面で映す**］／課題名（押すと課題詳細へ）・「📘 第 N 時」（［授業］の行と同じ決まり）・授業日／**参加コード（大きく）**・「参加 24 / 40・提出 12」（レッスンの課題は「クリア N」）
  - ［⛶ 全画面で映す］はこのタブの主ボタン。その課題を開いて、課題詳細の［⛶ 映す］と**同じ画面**（参加コード・座席・数。[［⛶ 映す］画面](teacher-projection.md)）を出す。［閉じる］と Esc で**ストリームに戻る**
  - **前回の印**: 授業日が今日より前のとき（授業日の翌日から）。印に日付があるので、授業日は重ねて出さない。授業日の無い課題には出さない。**生徒の画面には出さない**
- **どの課題を今日の課題とするか**: 📌 で決めた課題。先生が決め直すまで、翌週も、ほかの課題の授業日が来ても変わらない。決めた課題をしまう・消す・保存期限が切れると、決めていないときに戻る。決めていなければ、次の決め方で選ぶ
  - **決めていないとき**: そのクラスのアクティブな課題のうち、**授業日（無ければ作成日）が今日**のもの。無ければ**授業日がいちばん近い**もの（前でも後でも日数の差が小さいほう。差が同じならこれからの授業）。同じ日に複数あれば**第何時の小さいもの**（先生は「第 3 時の課題」のように口で第何時を指示するため。第何時の決め方と比べ方は[［授業］の並び](teacher-classwork.md#課題の並び)の今日の課題と同じなので、第何時が違えば［授業］の同じトピックの今日の課題のいちばん上と同じ課題になる。第何時が分からない課題は番号のある課題の後ろ。第何時が分からない・同じ課題どうしは名前順で決める（［授業］と生徒の一覧の今日の並びも同じ名前の順なので、いちばん上と同じ課題になる））。日付は**利用者の時間帯（日本時間）**で数える（授業日の入力は日本時間の 0 時で保存されるので、UTC の日付で数えると前の日にずれる）。**授業日が未定の課題は選ばない**。**保存期限（`expiresAt`）の切れた課題も選ばない**（授業日が今日でも。境目はサーバーの `isLiveAssignment` と同じで、期限がいまより前なら切れている。サーバーは切れた課題を生徒の一覧に返さないので、選ぶと先生と生徒で今日の課題が食い違い、映した参加コードでも参加できない）。📌 が付いたまま期限が切れた課題も、📌 が無いものとして扱う。未定の課題（と、授業日も作成日も読めない古い課題）しか無いときは、下の「まだ決まっていないとき」の提案を出す。**保存期限の切れた課題しか無いとき**は、「まだ課題がありません」（課題があるのに無いと読める）ではなく「保存期限の切れた課題しかありません。［授業］の［＋ 作成 ▾］から新しい課題を作れます。」と出す（期限の切れていない課題が残っていれば、それを提案する）。本当に課題が無いときだけ「まだ課題がありません。［授業］の［＋ 作成 ▾］から作れます。」どちらのときも、下に主ボタン［**今日の課題を選ぶ**］を出す（標準課題の画面を開く）
  - 数は［授業］で行を開いたときと同じ読み込み（`listMembers` + `listSubmissions` + `getAssignment`）を、今日の課題 1 つにだけ行う。読み込んだ数は［授業］の行の札にも使う。［ストリーム］を出すたびに読み直す（前に読んだ数は読み直すあいだも出したまま）

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-current` | section | ストリームの「今日の課題」のカード（📌 で決めた課題、無ければ授業日がいちばん近い課題） |
| `classroom-board-current-title` | h3 | カードの見出し「今日の課題」 |
| `classroom-board-current-previous` | span | 「前回 11/14 の課題」の印（授業日の翌日から） |
| `classroom-board-current-standard` | span | 「📘 第 N 時」（［授業］の行と同じ決まり） |
| `classroom-board-current-name` | button | 今日の課題の名前（押すと課題詳細へ） |
| `classroom-board-current-date` | span | 今日の課題の「授業日」（ラベル付き。前回の印があるときは出さない） |
| `classroom-board-current-code` | span | 今日の課題の参加コード（大きく） |
| `classroom-board-current-fullscreen` | button | ［⛶ 全画面で映す］（ストリームの主ボタン。配信のボタンが押せるあいだは副ボタン。今日の課題を開き、その［⛶ 映す］画面 `classroom-projection` を出す。閉じるとストリームに戻る） |
| `classroom-board-current-counts-{classroomId}` | span | 今日の課題の「参加 N / N・提出 N」（レッスンの課題は「クリア N」）。読み込み中は「読み込み中…」、失敗は「-」 |
| `classroom-board-current-empty` | p | 課題が無いクラスの今日の課題のカードの案内 |
| `classroom-board-current-choose` | button | ［今日の課題を選ぶ］（課題が無い・保存期限の切れた課題しか無いとき。標準課題の画面を開く） |
| `classroom-board-current-expired` | p | 保存期限の切れた課題しか無いクラスの今日の課題のカードの案内（#3918） |
| `classroom-board-current-mark-{classroomId}` | span | ［授業］の課題の行の「今日の課題」（📌 で決めたときも決めていないときも、今日の課題の行だけ） |

#### まだ決まっていないとき（提案）

![今日の課題がまだ決まっていないとき](../screenshots/0396-board-stream-suggested.png)

📌 も、授業日の決まった課題も無いとき。**単元のいちばん前の時間**を提案する（`suggestFirstAssignment`。標準課題を先に、クラスのトピックの順 → 第何時 → 作った順。しまった課題と保存期限の切れた課題は飛ばす）。

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-suggest-chip` | span | 「まだ決まっていません」 |
| `classroom-board-suggest-name` | button | 提案する課題の名前（押すと課題詳細へ） |
| `classroom-board-suggest-today` | button | 主ボタン［**今日の課題にして配信する**］。確かめずに、下の「決めると起きること」を行う。配信しないとき（つないでいないクラス・Microsoft の先生・もう配信した課題・コースの先生と確かめられない共同の先生）は［**今日の課題にする**］ |
| `classroom-board-suggest-other` | button | 文字のリンク［ほかの課題を選ぶ］。［授業］へ移る（どの課題も 📌 で決められる） |

#### 決めると起きること

ストリームの提案・［授業］の 📌・課題の画面の［今日の課題にして配信する］は、**同じ処理**（`containers/use-today-assignment.js`）を通る。📌 だけは、確かめの画面が 1 回出る。

1. 今日の課題にして、授業日を今日にする（`POST /classrooms/{id}/today-lesson`）。**保存できなければ、配信もしない**（理由を画面の下のエラーに出す）。
   同じ日に決め直すと、まちがえた課題の授業日が元に戻る（応答の `restored` を一覧にも入れる。生徒がもう入っていれば戻らない）。
2. Google Classroom に配信する（`POST /classrooms/{id}/google-assignment`。題は課題名・説明なし・トピックなし）。もう配信した課題は、配信し直さない。

- Google の許可の窓は、押したらすぐに求める（あとから開くと、ブラウザが止めることがあるため）。窓を開いているあいだや、配信の前の読み直しのあいだに別の課題へ決め直したら、前の課題は配信しない。
- 途中でログアウトしても、始まった配信は最後まで行う。次の先生の画面には何も出さない。

#### 配信の様子

カードのいちばん下の 1 行（`todayPostView`・`lib/classroom-today-post.js`。部品は `teacher-today-post.jsx`）。［授業］で 📌 を押したときは、タブを移らなくても分かるように［授業］の一覧の上にも、課題の画面で決めたときは課題の画面にも出す。

| いつ | 出るもの | data-testid |
|---|---|---|
| 返事を待っている（ほかの画面が配信の途中のときも） | 「Google Classroom に配信しています…」。ボタンは出さない | `classroom-today-post-posting` |
| 配信した（授業の日まで。翌週は出さない） | 「✓ Google Classroom に配信しました」と［Classroom を開く］（新しいタブ） | `classroom-today-post-posted`・`classroom-today-post-open` |
| まだ配信していない・できなかった（翌週も） | **赤い文字**「まだ Google Classroom に配信していません」と、主ボタン［Google Classroom に配信する］（このあいだ［全画面で映す］は副ボタン）。できなかった理由があれば、その下に出す | `classroom-today-post-unposted`・`classroom-today-post-submit`・`classroom-today-post-message` |
| できたか分からない | 「配信できたか確かめられません」と［確かめる］（同じ配信の口をもう一度呼ぶ。2 つにはならない）。赤い文字は出さない | `classroom-today-post-unknown`・`classroom-today-post-check` |
| コースの先生と確かめられない共同の先生 | 赤い文字と、押せないボタン。だれに頼むかと「自分もこの Google Classroom のクラスの先生です（確認する）」（[配信の画面](teacher-post-assignment.md)と同じ決まり） | `classroom-today-post-blocked`・`classroom-today-post-verify` |
| 古いタブから配信しようとした（ほかの画面で 📌 が外されていたときも） | 配信せずに、いまの今日の課題を出し、「ほかの画面で今日の課題が替わっていたので、配信しませんでした。…」 | `classroom-today-post-stale` |
| つないでいないクラス・Microsoft の先生 | 決めた直後だけ「✓ 今日の課題にしました」。Classroom の言葉を出さない | `classroom-today-post-decided` |

まとまり全体は `classroom-today-post`。

![配信した直後](../screenshots/0397-board-stream-posted.png)

![配信できなかったとき](../screenshots/0399-board-stream-unposted.png)

![できたか分からないとき](../screenshots/0400-board-stream-post-unknown.png)

![コースの先生と確かめられない共同の先生](../screenshots/0401-board-stream-post-blocked.png)

- **通信が切れたとき**: 画面は、課題を読み直して配信できていたかを見る。できていれば「配信しました」、できていなければ 1 回だけ送り直し、それでもだめなら「通信が切れたようです。もう一度押してください。」。読み直しもできなければ「配信できたか確かめられません」。
- **赤い文字の下のボタン**を押すと、配信の前にクラスと課題を読み直す（古いタブを見分けるため）。授業日から出ている課題（📌 が無い）なら、ここで今日の課題に決めたことになり、授業日も今日になる。もう 📌 で決めてあれば、翌週に配信しても授業日は変えない。
- 様子は課題ごとに覚える。前の課題の返事があとから届いても、いまの課題の表示は変わらない。

### 「保存期限」のカード

- **「保存期限」カード**: 残り **7 日以内**に自動で消える課題があるときだけ赤（R4）で「⚠ 保存期限」と課題ごとの「「〜」は 11/20 に自動で削除されます」（押すと［授業］でその課題へ）。無いときは灰色で「7 日以内に消える課題はありません。」と「次の保存期限: 2027/2/3「〜」」（何か月も先の期限の年が読めるように、［授業］の行と同じ年つきの書式）

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-retention-card` | section | ストリームの左の「保存期限」カード。`data-urgent="true"` は 7 日以内に消える課題があるとき（赤） |
| `classroom-board-retention-card-item-{classroomId}` | button | 7 日以内に消える課題（押すとストリームの行と同じく［授業］でその課題へ） |
| `classroom-board-retention-card-none` | p | 「7 日以内に消える課題はありません。」（灰色） |
| `classroom-board-retention-card-next` | p | 次の保存期限（灰色。7 日以内のものが無いとき） |

## 右の列（記録）

- **［ストリーム］の右（記録）**: 先生が課題を**作成・アーカイブ**したことを新しい順に 1 行ずつ並べる（Google Classroom のストリームの「新しい課題を投稿しました」に合わせ、説明の変更・返却・生徒の提出は出さない。提出状況は［授業］で見る）。作成日の読めない課題も「作成」の行に入れ、日付を「-」にしていちばん下に並べる（課題があるのに「まだ何もありません」と出して、クラスのカードの「課題 N 件」と食い違わないため）
  - 「課題「〜」を作成しました」（右に「作成日 10/20」）／「課題「〜」をアーカイブしました」（右に「アーカイブした日 10/10」。`archivedAt` が無い古いデータは API が返す更新日）。右端の日付にも何の日付かのラベルを付ける（R1）
  - 「課題「〜」は 11/1 に自動削除されます」: 保存期限が**残り 7 日以内**の課題だけ、**いちばん上**に（期限の近い順）。赤にはせず、ほかの記録と同じ灰色（赤い警告は左の「保存期限」カードに 1 つだけ・R4）。期限を過ぎて消えた課題はデータごと無いので出さない
  - 行を押すとその課題へ: アクティブな課題は［授業］でその行を開いた状態、アーカイブ済みは［授業］のアーカイブ済みの一覧を開いて［元に戻す］の行へ
  - 件数が多いときは**記録の枠の中だけ**スクロールする（R6 の一覧の例外）。帯と左の列はスクロールしない
  - **課題がまだ無いとき**: 記録の欄に「まだ何もありません。作成した課題がここに表示されます。」と、その下に「📘 標準課題から、単元ぶんの課題をまとめて作れます。」と副ボタン［**📘 標準課題から作る**］を出す（「今日の課題」のカードの空の文はそのまま）。押すと［授業］のタブに移って「標準課題から作成」の画面を開く（✕・［キャンセル］で［授業］に戻る。標準課題の画面は［授業］の下の画面のため）。55 歳の技術の先生が、標準課題があることと単元ぶんをまとめて作れることに、最初の画面で気づけるようにする

    ![ストリーム — 課題がまだ無いとき](../screenshots/0274-board-stream-empty-standard.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-stream` | div | ［ストリーム］の右の記録の枠（件数が多いときはこの中だけスクロール） |
| `classroom-board-stream-item-{type}-{classroomId}` | button | ストリームの 1 行。`{type}` は `created`（作成）/ `archived`（アーカイブ）/ `expiring`（残り 7 日以内の自動削除の予定。ほかの行と同じ灰色・赤い警告は `classroom-board-retention-card`）。押すと［授業］でその課題へ |
| `classroom-board-stream-date-{type}-{classroomId}` | span | ストリームの行の右端の日付とラベル（「作成日」／「アーカイブした日」）。`expiring` の行には無い（日付は文中） |
| `classroom-board-stream-empty` | p | ストリームが空のときの案内 |
| `classroom-board-stream-loading` / `classroom-board-current-loading` / `classroom-board-list-loading` | div | 課題がまだ届いていないときの［ストリーム］の一覧・今日の課題・［授業］の一覧の読みこみ中の形（#3572） |
| `classroom-board-stream-empty-standard` | div | ストリームが空のときの標準課題への案内（文とボタン） |
| `classroom-board-stream-empty-standard-open` | button | ［📘 標準課題から作る］（［授業］に移って標準課題の画面を開く） |
