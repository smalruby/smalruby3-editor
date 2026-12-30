# クラス管理の画面カタログ

1 つの画面を 1 つのファイルにまとめる。**動かして確かめなくても、いまの画面とふるまいが分かる**ようにするため。設計と結合試験で使う。

| 画面 | ファイル |
|---|---|
| 共通: 画面の移り変わり・画面サイズ・部品・端末に残すもの | [common.md](common.md) |
| 共通: 先生の画面の決まり | [common-teacher.md](common-teacher.md) |
| 共通: 生徒の画面の決まり | [common-student.md](common-student.md) |
| 共通: メニューバーの「クラス」と「提出する」 | [menu-bar.md](menu-bar.md) |
| 先生: メニューバーの「クラス管理」・席を待っている生徒のお知らせ | [teacher-menu.md](teacher-menu.md) |
| 先生: 課題の状況（パネル） | [teacher-status-panel.md](teacher-status-panel.md) |
| 先生: ［⛶ 映す］の画面 | [teacher-projection.md](teacher-projection.md) |
| 先生: ログイン | [teacher-login.md](teacher-login.md) |
| 言葉の対応表（Google Classroom にそろえる） | [words.md](words.md) |
| 先生: クラス一覧 | [teacher-class-list.md](teacher-class-list.md) |
| 先生: クラスの設定・このクラスで使う AI | [teacher-class-settings.md](teacher-class-settings.md) |
| 先生: クラスの画面のタブと［ストリーム］ | [teacher-class-stream.md](teacher-class-stream.md) |
| 先生: ［授業］（課題の一覧・作る・並べる） | [teacher-classwork.md](teacher-classwork.md) |
| 先生: ［いまの様子］ | [teacher-class-now.md](teacher-class-now.md) |
| 先生: 標準課題から作成 | [teacher-standard-assignments.md](teacher-standard-assignments.md) |
| 先生: みんなの課題 | [teacher-shared-catalog.md](teacher-shared-catalog.md) |
| 先生: お知らせセンター | [teacher-notifications.md](teacher-notifications.md) |
| 先生: 作品を開いたあとの「戻る帯」 | [teacher-work-bar.md](teacher-work-bar.md) |
| 先生: Google Classroom から取り込む | [teacher-google-courses.md](teacher-google-courses.md) |
| 先生: 標準課題を割り当てる（クラスごとにまとめて） | [teacher-standard-assign.md](teacher-standard-assign.md) |
| 先生: Google Classroom に課題を配信する | [teacher-post-assignment.md](teacher-post-assignment.md) |
| 先生: 課題の詳細と［メンバー］ | [teacher-members.md](teacher-members.md) |
| 先生: 課題の説明 | [teacher-assignment-description.md](teacher-assignment-description.md) |
| 先生: 課題の「レッスン」欄 | [teacher-lesson-settings.md](teacher-lesson-settings.md) |
| 先生: レッスンの進み具合 | [teacher-lesson-progress.md](teacher-lesson-progress.md) |
| 先生: 採点簿 | [teacher-gradebook.md](teacher-gradebook.md) |
| 先生: 課題の採点 | [teacher-grading.md](teacher-grading.md) |
| 先生: 基準づくり | [teacher-grading-rubric.md](teacher-grading-rubric.md) |
| 先生: 総合評価 | [teacher-grading-overall.md](teacher-grading-overall.md) |
| 生徒: 参加コード入力 | [student-join.md](student-join.md) |
| 生徒: 出席番号選び・席を待つ | [student-seat.md](student-seat.md) |
| 生徒: 課題パネル・課題のページの書き方 | [student-assignment-panel.md](student-assignment-panel.md) |
| 生徒: 参加完了・始め方 | [student-joined.md](student-joined.md) |
| 生徒: 提出の確認・提出できました | [student-submit.md](student-submit.md) |
| 生徒: おかえりなさい | [student-welcome.md](student-welcome.md) |
| 生徒: クラスのストリーム（今日の課題） | [student-stream.md](student-stream.md) |
| 生徒: 課題の一覧 | [student-class-assignments.md](student-class-assignments.md) |
| 生徒: ふりかえり | [student-reflection.md](student-reflection.md) |
| 生徒: 課題を移る | [student-switch.md](student-switch.md) |
| 生徒: 「提出しよう」の吹き出し | [student-submit-reminder.md](student-submit-reminder.md) |
| 生徒: みんなの作品を見る | [student-peer-works.md](student-peer-works.md) |
| 生徒: レッスンの課題 | [student-lesson.md](student-lesson.md) |
| 決まり: GA の計測（参加〜提出） | [student-analytics.md](student-analytics.md) |
| 決まり: レッスンの点と CSV | [lesson-scoring.md](lesson-scoring.md) |

クラス管理の画面は、全部ここにある。新しい画面を足したら、ファイルを作ってこの表に 1 行足す。

## 1 つのファイルに書くこと

1. **頭**: 前の画面・次の画面・部品のファイル・画像の撮り直し方。
2. **状態の移り変わり**: 状態が 3 つ以上ある画面だけ。「いま・起きること・次」の表。
3. **状態ごとに**: 画像 → 出るものの表（文言・押すと何が起きるか・出る条件・data-testid）→ 決まりと、その理由。
4. ほかに要るもの: 並べ方・端末に残すもの（localStorage）・計測の行き先。

書かないもの: 色や px の値、関数や props の説明（コードを見れば分かり、設計でも試験でも引かないため）。
教室で起きることと、授業のやり方から決めたことは [`../stories/`](../stories/README.md) が正。ここからはリンクする。

## 画面を変えたとき

- **直すのは、その画面のファイル 1 つ。** 文言・押したときの動き・data-testid・画像を、同じ PR で直す。
- 画像は、見た目が変わった画面だけ撮り直す。共通の部品が変わって多くの画面が少しずつ変わるときは、その PR では撮り直さず、あとでまとめて 1 回にする。

### 道具（`bin/screen-catalog`）

| すること | コマンド |
|---|---|
| data-testid のずれを知る | `bin/screen-catalog check [<画面>…]` |
| 画面の画像だけを撮り直す | `bin/screen-catalog shots <画面>…` |

- `<画面>` はファイルの名前（例 `student-seat`）。
- **check** は、部品にあってカタログに無い名前（足し忘れ）と、カタログにあってコードに無い名前（消し忘れ）を並べる。**知らせるだけで、止めない**（式で作る名前があり、まちがって知らせることがあるため）。クラス管理の画面を変えると、`bin/lint-changed` の中でも流れる。
- **shots** は、頭の「画像の撮り直し」のスクリプトを流し、**見た目が変わった画像だけ**を残す。ほかの画面の画像と、描画のゆれだけの違いは、前の画像に戻す。devcontainer の中で、dev server を動かして使う（`BASE=<プレビューの URL>/` でもよい）。Mac では文字の形が違い、どの画像も変わったことになるので動かない。
