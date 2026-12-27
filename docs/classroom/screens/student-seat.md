# 生徒: 出席番号選び（`student-seat`）

参加コードを確かめたあと、自分の出席番号を選んで課題に入る画面。上の帯は「② 番号」。

- **前の画面**: 参加コードの入力。参加リンク（`?classcode=`）で開いたときは、ここから始まる
- **次の画面**: 参加完了。課題のページがあれば課題パネル
- **飛ばすとき**: この PC に同じ課題の参加の情報が残っていて、セッションが有効なら、「おかえりなさい」を出す
- **教室での流れと、決めたことの理由**: [別の Chromebook で始める](../stories/seat-takeover.md)
- **部品**: `student-seat-selector.jsx`・`student-seat-waiting.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-viewport.mjs`

画面全体の data-testid は `classroom-phase-student-seat`。左の列は `classroom-seat-main`、右のお知らせの列は `classroom-seat-notices`。

## 状態の移り変わり

| いま | 起きること | 次 |
|---|---|---|
| 番号の表 | 番号を押す・番号を入れて決める | 確認 |
| 確認 | ［はい、NN 番です］。だれも使っていないか、前の端末が **8 時間以上**使われていない | 参加完了。提出した作品から続けられる |
| 確認 | ［はい、NN 番です］。前の端末が 8 時間以内に使われている | 席を待つ（先生に自動で知らせる） |
| 確認 | 通信などの失敗 | 確認のまま、エラー「参加できませんでした」 |
| 確認 | 「選び直す」 | 番号の表 |
| 席を待つ | 先生が席を用意する | **何も押さずに**参加完了 |
| 席を待つ | 空いた席に、別の端末が先に入った | もう一度先生に知らせて、待ち続ける |
| 席を待つ | 先生がことわる・1 時間たつ | 番号の表 ＋ お知らせ |
| 席を待つ | 「選び直す」 | 番号の表。先生のお知らせも消える（`DELETE /classrooms/lookup/kick-request`） |

## 番号の表

![番号の表](../screenshots/0302-student-seat.png)

| 出るもの | 文言・見た目 | 押すと・出る条件 | data-testid |
|---|---|---|---|
| 見出しの行 | 「出席番号を選んでください」 | — | `classroom-seat-heading` |
| 前回の番号 | 見出しと同じ行の右に「前回は 03 番でした」 | この PC で同じクラスに前に入ったことがあるとき | `classroom-seat-previous` |
| 番号の表 | 1 行 10 席 | — | `classroom-seat-grid` |
| 番号のボタン | 「1」〜定員。白地に青い点線の枠。前回の番号だけ太い光る枠 | 確認へ | `classroom-seat-{n}`（前回の番号は `data-previous="1"`） |
| 番号が見つからないとき | 表の下の小さなリンク | 番号を入れる欄を開く。開いたあとは消える | `classroom-seat-number-toggle` |
| 番号を入れる欄 | 「1〜定員」。全角の数字も入る | リンクを押したときだけ | 欄 `classroom-seat-number-input`・全体 `classroom-seat-number-form` |
| この番号にする | ボタン | 確認へ | `classroom-seat-number-submit` |
| 入力のエラー | 「1から N までの数字を入れてください。」 | 範囲の外・数字でないとき | `classroom-seat-number-error` |

- **どの番号も同じ見た目で、同じように押せる。「使用中」は出さない。** 使われていたかは、押して確かめたあとに画面が引き受ける。
- 番号を入れる欄を先に見せないのは、席を選ぶ方法を 1 つにして、主な操作を 1 画面に 1 つにするため。
- **前回の番号は光らせるだけで、自動では選ばない。** 共用の PC では、前に使った別の生徒の番号のことがあるため。
  見出しと同じ行に出すのは、40 席でも 1300×600 に収めるため。
- 「おかえりなさい」の「出席番号がちがう」から来たときは、空けた番号を前回の番号として光らせない（ちがう番号だったため）。

## 確認

![確認](../screenshots/0315-student-seat-confirm.png)

番号の表と入力の欄の代わりに出る。**どの番号でも必ず確かめる**（押しまちがいで、ほかの生徒の席に入らないため）。

| 出るもの | 文言・見た目 | 押すと | data-testid |
|---|---|---|---|
| 確認の全体 | — | — | `classroom-seat-confirm` |
| 問い | 大きな字で「あなたの出席番号は NN 番でまちがいありませんか？」 | — | `classroom-seat-confirm-message` |
| 主ボタン | 「はい、NN 番です」（横幅いっぱい） | その番号で参加する | `classroom-confirm-seat` |
| 選び直す | 主ボタンの下の左の小さなリンク | 番号の表に戻る | `classroom-seat-reselect` |
| 選んだ番号 | 画面には見えない。値の取り出し用 | — | `classroom-selected-seat` |

## 席を待つ

![待ち始め](../screenshots/0308-student-kick-request-pending.png)

![1 分たったあと](../screenshots/0327-student-seat-waiting-call.png)

生徒は画面で行き先が分からなくなると、聞かずに止まって待つことがあるので、**待てばよいのか、動くのかを言い切る**。

| 出るもの | 文言 | data-testid |
|---|---|---|
| 待つ画面の全体 | — | `classroom-seat-waiting` |
| はじめ | 「出席番号 NN の席を、先生が用意しています」「少し待っていてください。用意ができたら、自動で始まります。1 分待っても始まらないときは、先生に声をかけてください。」 | `classroom-seat-waiting-message`（`data-call="0"`） |
| 知らせてから 1 分（`SEAT_CALL_TEACHER_MS`） | 「手をあげて、先生を呼んでください」「出席番号 NN の席を待っています。先生には、もう知らせてあります。」 | 同じ（`data-call="1"`） |
| 選び直す | 小さなリンク | `classroom-seat-waiting-stop` |

- 開き直しても待ち続ける。1 分は知らせた時刻から数え、開き直しても数え直さない。
- クラスの画面を閉じても裏で見張りを続け、答えが来ると画面を開き直す。
- 答えの見張りは 5 秒ごと（`KICK_REQUEST_POLL_INTERVAL_MS`）。**待っている間（最長 1 時間）・タブが見えている間・まだ参加していない間だけ**動く。
  タブが隠れている間は止め、戻ったときに 1 回だけすぐ確かめる。待っていない生徒の通信は増えない。

## 右の列のお知らせ

| いつ | 文言 | data-testid |
|---|---|---|
| 先生がメンバーの画面から退室させた | 「先生によって課題から退室させられました。」「『（クラス名）』に再度参加するには出席番号を選びなおしてください。」 | `classroom-kicked-banner`・× は `classroom-kicked-banner-dismiss` |
| 別の端末が席を引き継いだなどで、席を失った | 「もう一度、出席番号を選んでください。」（× は無い） | `classroom-seat-lost-banner` |
| 先生がことわった・1 時間たった | 「先生が、出席番号 NN の席を用意しませんでした。先生に声をかけてください。」 | `kick-request-rejected-banner`・× は `kick-request-rejected-banner-dismiss` |

![退室させられたとき](../screenshots/0307-student-kicked-banner.png)

![先生がことわったとき](../screenshots/0309-student-kick-request-rejected.png)

- 退室させられたお知らせがあるときは、席を失ったお知らせを出さない。
- **席を失った端末からは提出できない。** 次にクラスの画面を開いたときか、提出したときに、この画面に戻る。参加コードは聞かない
  （生徒は課題のアドレスから入り、参加コードを知らないため）。作品は開いたままなので、入り直して提出できる。
  課題が終わっていて番号の表を出せないときは、参加コードの画面に戻る。
- 先生がことわったあとも、同じ番号をもう一度選べば、また待てる。

## 並べ方

- 2 列。左が操作、右がお知らせ。エラーは左に出す（右はお知らせで埋まっていて、長いエラーを足すと 600px を超えるため）。
- 幅 1023px 以下では、お知らせ → 操作の順に縦に積む（選ぶ前に、なぜこの画面に戻ってきたかを読めるように）。
- 40 席でも 4 行で、1300×600 に収まる。

## 端末に残すもの（localStorage）

| キー | 中身 |
|---|---|
| `smalruby:classroom:lastSeats` | 参加したときの出席番号。クラスに入っている課題は `group:<groupId>`、入っていない課題は `assignment:<classroomId>` ごと。`groupId` は `POST /classrooms/lookup` の応答のもの |
| `smalruby:classroom:kickRequest` | 待っている席と、知らせた時刻 |

## 計測

`seat_view`・`seat_select`・`kick_request`。項目の意味は [GA の計測](../ui-ux.md#ga-の計測生徒の参加提出)。
