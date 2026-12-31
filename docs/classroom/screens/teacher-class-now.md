# 先生: クラスの［いまの様子］

- **前の画面**: [クラスの画面](teacher-class-stream.md)のタブ
- **次の画面**: 課題の詳細（［メンバー］のタブで、押した席）
- **部品**: `teacher-presence-tab.jsx`
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-presence.mjs` と `verify-classroom-board-legend-now.mjs`

- 座席（出席番号）を格子に並べ、席ごとに**いま開いている課題**の名前（短く）を、課題ごとの色で塗る。開いていない席は「—」。「いま開いている」は、課題の参加か verify-session から **1 時間以内**（着席中と同じ目安・[自動更新](common-teacher.md#自動の読み直し)）。
- 色だけで伝えないよう、席には課題名の文字を入れ、格子の下に凡例「■ 課題名（N 人）」と「— = 開いていない」を置く（R5）。
- 席を押すと、その課題の課題詳細のメンバータブで、その席の詳細（右の「出席番号NN …」の欄）を開く。
- **ニックネームは出さない**（出席番号だけ）。
- 開いている間は 30 秒ごとに読み直す（`GET /classroom-groups/{groupId}/presence`。課題詳細の自動更新と同じ間隔。ブラウザのタブが隠れている間は読まない）。読めなかったときは前に読んだ格子を残し、1 行「生徒の様子を読めませんでした。30 秒後にもう一度読みます。」を出す。
- 席は、クラスの人数（出席番号の数）まで全部並べる。人数より大きい番号の席も、開いていれば並べる。格子の枠の中だけスクロールする（座席の数で長さが変わる一覧・R6 の例外）。
- 課題の色は［授業］の並びの順に 6 色をくり返す（読み直しても同じ課題は同じ色）。6 色は紫・赤紫・桃・黄・黄緑・水色の淡い地に濃い文字（トークン `$color-presence-1`〜`6`）。席を押すとメンバータブへ移るので、**座席の状態の色（参加済み=青・提出済み=緑・返却=だいだい・始めていない=灰）と同じ色・近い色を使わない**（色相を 20° 以上離す）。同じ色が画面をまたいで別の意味になると、先生が読みちがえるため。
- 席から課題詳細を開いて ✕ で閉じると、［いまの様子］に戻る。採点の画面のタブにも［いまの様子］を出す。
- ［授業］の行の数の札に「**いま N 人**」（青）を足す（［いまの様子］と同じ読み込みで、席ごとにいちばん新しく開いた課題がその課題である席の数。1 人を 2 つの課題で数えない。［いまの様子］か ［授業］を開いたときに読んだ値だけを出す）。凡例に「いま N 人 = その課題を開いている生徒（1 時間以内）」。

![［いまの様子］のタブ（1300×600）](../screenshots/0247-board-now.png)

![席を押すと、その課題のメンバータブでその席の詳細が開く](../screenshots/0248-board-now-seat-detail.png)

**1300×600 での測り方:** `tools/playwright-verify/verify-classroom-board-legend-now.mjs` が、課題 7 つ（トピックなし 3・トピック 2 つに 4・📌 あり）と
32 席（28 席が 4 つの課題を開いている）のクラスを開いて測る（API はスタブ）。どちらもページとクラスの画面（`classroom-board`・518/518）はスクロールせず、
タブの行の下端は 107、主ボタン［＋ 作成 ▾］（`classroom-board-create-menu`・［授業］だけ）の下端は 155。

- ［授業］: 一覧の枠（`classroom-board-list`）だけがスクロールする（506/371）。凡例（`classroom-board-legend`）は枠の外で、546〜564。
- ［いまの様子］: 32 席の格子（`classroom-board-now-grid`）は枠に収まり（252/252）、凡例（`classroom-board-now-legend`）は 547〜564。
- ひらがな（`LOCALE=ja-Hira`）でも同じ位置（格子は 312/312）。

![［授業］に課題 7 つ（1300×600）。一覧の枠だけスクロールし、凡例は枠の下に見えたまま](../screenshots/0373-board-classwork-legend.png)

![［いまの様子］に 32 席（1300×600）。格子と凡例が収まる](../screenshots/0374-board-now-seats.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-board-now` | div | ［いまの様子］のタブの中身 |
| `classroom-board-now-grid` | ul | 座席の格子（この枠の中だけスクロール） |
| `classroom-board-now-seat-{seatNumber}` | button / li | 席。開いている課題があれば button（押すとその課題のメンバータブでその席を開く）、無ければ「—」の li |
| `classroom-board-now-legend` / `classroom-board-now-legend-{classroomId}` | ul / li | 凡例（課題名と人数・「— = 開いていない」） |
| `classroom-board-now-loading` / `classroom-board-now-failed` | p | 読み込み中・読めなかったときの 1 行 |
