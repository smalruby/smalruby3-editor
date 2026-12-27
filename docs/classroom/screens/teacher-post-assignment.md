# 先生: Google Classroom に課題を配信する（`teacher-post-assignment`）

Google Classroom につないだクラスの課題で、参加リンクを Google Classroom に投稿する画面。

- **前の画面**: 課題の詳細の、参加コードの横の［（Google Classroom のアイコン）に共有］
- **次の画面**: 配信すると、同じ画面が「配信しました！」に変わる。✕・［課題詳細にもどる］で課題の詳細へ
- **部品**: `teacher-post-assignment.jsx`・入り口のボタンは `teacher-class-detail.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **教室での流れ**: [授業を始める](../stories/lesson-start.md)
- **画像**: まだ無い

画面全体の data-testid は `classroom-phase-teacher-post-assignment`。

## 入り口のボタン（課題の詳細）

クラスか課題が Google Classroom のコースにつながっているときだけ出る。

| いつ | 出るもの | 押すと | data-testid |
|---|---|---|---|
| まだ配信していない | ［（アイコン）に共有］ | この画面を開く | `classroom-post-assignment` |
| 配信した | ［（アイコン）で開く］ | 投稿した課題を、新しいタブの Google Classroom で開く | `classroom-view-assignment` |
| 共有できない先生（コースの先生と確かめられない共同の先生） | ボタンは押せず、近くに理由を出す | — | `classroom-post-assignment-blocked` |
| 上のうち、自分で確かめられるとき | 「自分もこの Google Classroom のクラスの先生です（確認する）」 | 確かめられたら、共有のボタンが押せるようになる | `classroom-post-assignment-verify` |

共有できる先生の決まりは[システム構成](../architecture.md)の「共有できる先生の判定」。

## 配信する前

| 出るもの | 文言・初めの値 | 押すと | data-testid |
|---|---|---|---|
| ✕ の行 | 「Google Classroom に課題を配信します」 | ✕（「課題に戻る」）で課題の詳細へ | — |
| クラス名 | 課題の詳細と同じ書き方（例: 技術 2026年度） | — | — |
| タイトル | 「タイトル:」。初めは課題名 | — | `classroom-post-assignment-title` |
| 説明 | 「課題の詳細（省略可）」 | — | `classroom-post-assignment-description` |
| 案内 | 「配信後、課題の詳細の装飾、割当先、点数などの設定は Google Classroom で行えます。配信した課題は Google Classroom から削除できます。」 | — | — |
| キャンセル | 左下 | 課題の詳細へ | `classroom-post-assignment-cancel` |
| 配信 | 右下「Google Classroom に配信する」。タイトルが空のとき・送っている間は押せない | 投稿する | `classroom-post-assignment-submit` |

## 配信したあと

| 出るもの | 文言 | 押すと | data-testid |
|---|---|---|---|
| ✕ の行 | 「✓ 配信しました！」 | ✕ で課題の詳細へ | — |
| 中身 | 「配信した課題は Google Classroom で編集・削除できます。」 | — | `classroom-post-assignment-success` |
| もどる | 「課題詳細にもどる」 | 課題の詳細へ | `classroom-post-assignment-done` |
| 確認 | 「Google Classroom で確認する」 | 新しいタブで開く。投稿のリンクが返ったときだけ | `classroom-view-posted-assignment` |

- **同じ課題を二度配信しない。** 配信したことはサーバー（DynamoDB）に残し、入り口のボタンが「で開く」に変わる。
- Google の許可が切れていた・足りなかったときは、覚えていた許可を捨てる。もう一度押すと、許可の画面から始まる（同じ失敗をくり返さないため）。
