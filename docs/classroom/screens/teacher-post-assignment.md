# 先生: Google Classroom に課題を配信する（`teacher-post-assignment`）

Google Classroom につないだクラスの課題で、参加リンクを Google Classroom に投稿する画面。**題と説明を書きかえて配信したいとき**に使う。
ふだんは、今日の課題を決めるだけで配信まで済む（[ストリームの「決めると起きること」](teacher-class-stream.md#決めると起きること)）。どちらから配信しても 1 つしかできない。

- **前の画面**: 課題の詳細の、[下の 1 段](teacher-members.md#上の-1-行と要るときだけの-1-段)の［課題を配信］
- **次の画面**: 配信すると、同じ画面が「配信しました！」に変わる。✕・［課題詳細にもどる］で課題の詳細へ
- **部品**: `teacher-post-assignment.jsx`・入り口のボタンは `teacher-class-detail.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **教室での流れ**: [授業を始める](../stories/lesson-start.md)
- **画像**: まだ無い

画面全体の data-testid は `classroom-phase-teacher-post-assignment`。

## 入り口のボタン（課題の詳細）

クラスか課題が Google Classroom のコースにつながっているときだけ出る。まだ配信していないときは課題の詳細の下の 1 段（`classroom-detail-post-notice`）、配信したあとは ⋮ の中にある。

| いつ | 出るもの | 押すと | data-testid |
|---|---|---|---|
| まだ配信していない | ［課題を配信］ | この画面を開く | `classroom-post-assignment` |
| 配信した | ［Google Classroom で確認する］ | 投稿した課題を、新しいタブの Google Classroom で開く | `classroom-view-assignment` |
| 共有できない先生（コースの先生と確かめられない共同の先生） | ボタンは押せず、同じ段に理由を出す | — | `classroom-post-assignment-blocked` |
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
- ほかの画面が配信の途中のときは「この課題は、いま Google Classroom に配信しています。…」、できたか分からないときは「…配信できたか確かめられません。もう一度押すと確かめます。…」を出す。
- Google の許可が切れていた・足りなかったときは、覚えていた許可を捨てる。もう一度押すと、許可の画面から始まる（同じ失敗をくり返さないため）。

## 配信のボタンを出す・押せる条件

**課題配信ボタンの表示条件:** Google Classroom 連携はクラス（group）単位に移行したため、配信ボタン（`classroom-post-assignment`）は **クラスが GC 連携済み（`group.googleClassroomCourseId`）** であれば、その課題自体に courseId が無くても表示されます（課題の投稿先はクラスのコース）。課題単位の `googleClassroomCourseId`（v2 以前のフォールバック）が有る場合も表示されます。どちらの courseId も無い（非連携クラス）ときは表示されません。配信済み（課題に `googleClassroomAlternateLink` が保存済み）になると「Google Classroom で確認」リンク（`classroom-view-assignment`）に切り替わります。

**課題配信ボタンを押せる条件 (#1184):** 配信は**押した先生自身の Google アカウント**で行われるため、
紐付け先の Google Classroom コースの教師でなければ Google に拒否されます。**連携した先生以外は
既定で `disabled`** にし、`classroom-post-assignment-blocked` に誰に依頼すればよいかを表示します
（別ワークスペースの個人アカウントの共同担当は、そのコースの教師に**なれない**ため、押させてから
失敗を説明しても出口がありません）。

同じコースの GC 共同教師は、ブロック表示の中の「自分もこの Google Classroom のクラスの先生です
（確認する）」（`classroom-post-assignment-verify`）を 1 回押せば共有できます。押したときだけ
Google の同意を求め、`teacher` と確認できればボタンが有効になります（クラスを開いただけでは
同意ポップアップは出ません）。確認できなかったときはエラーバナーではなく、ブロック表示が
「…先生であることを確認できませんでした。共有は ◯◯ 先生に依頼してください。」に変わります。

**連携した先生本人**は確認導線を経ずに従来どおり共有でき、コースが削除・到達不能で失敗した
ときの文言も「連携し直してください」になります（自分に依頼させない）。
