# 先生: Google Classroom から取り込む（`teacher-google-courses`）

Google Classroom のコースを選び、スモウルビーのクラスとして取り込む画面。

- **前の画面**: クラス一覧の［Google Classroomからインポート］（`classroom-class-import-gc`）
- **次の画面**: 取り込むと、コースの名前（50 文字まで）・いまの年度（4 月から）・コースの生徒の人数（50 人まで）でクラスを作り、そのクラスの画面を開く。課題は作らない
- **部品**: `teacher-google-courses-phase.jsx`（`packages/scratch-gui/src/components/classroom-teacher-modal/`）・`google-course-list.jsx`（同 `classroom-modal/`）
- **画像**: まだ無い

画面全体の data-testid は `classroom-phase-teacher-google-courses`。

## はじめて使うときの案内

コースの一覧の上に重ねて出す。「わかりました」を押すまで、コースを読みに行かない（一度見たら、次からは出さずにすぐ読む）。

| 出るもの | 文言 | data-testid |
|---|---|---|
| 題 | 「Google Classroom からインポートする前に」 | — |
| 説明と見本の絵 | 「認可の画面が表示されたら、下の画像のようにすべてのチェックボックスにチェックを入れてください。」「▼ 見本」 | — |
| ボタン | 「わかりました」。押すと案内を閉じ、コースを読む | `classroom-auth-hint-ok` |

## コースの一覧

| 出るもの | 文言・見た目 | 押すと・出る条件 | data-testid |
|---|---|---|---|
| いまいる所 | 「クラス管理 › Google Classroomからインポート」 | 「クラス管理」でクラス一覧へ戻る | `classroom-breadcrumb-class-list` |
| 見出しと説明 | 「Google Classroomからインポート」「インポートするクラスを選択して「インポート」ボタンを押してください。」 | — | — |
| 読みこみ中 | ぐるぐる回る印 | 読んでいる間、一覧の代わり | — |
| 0 件 | 「クラスが見つかりません」 | 使っているコースが無いとき | — |
| コース | タイル。名前とセクション。幅に合わせて列の数が変わる | 選ぶ（1 つだけ） | `classroom-google-course-{courseId}` |
| 取り込み済みの札 | 「インポート済み」 | 前に取り込んだコース | `classroom-google-course-imported-{courseId}` |
| キャンセル | 左下 | クラス一覧へ戻る。読んでいる間は押せない | `classroom-google-import-cancel` |
| インポート | 右下 | 選ぶまで・読んでいる間は押せない | `classroom-google-import-confirm` |
