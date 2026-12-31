# 生徒: 参加完了（`student-joined`）と、始め方

参加できたことを伝え、始める画面。上の帯は「③ はじめる」。始め方（主ボタンと「ほかの始め方」）は、参加した直後の課題パネルの最後のページと同じもの。

- **前の画面**: [出席番号選び](student-seat.md)
- **次の画面**: 主ボタンを押すと、その作品を読み込んでクラスの画面を閉じる
- **代わりに出る画面**: 課題のページがある課題では、この画面の代わりに[課題パネル](student-assignment-panel.md)を出し、主ボタンは最後のページに置く
- **レッスンの課題**: 課題名の下に「ゴール」のカードを足す（[レッスンの課題](student-lesson.md)）
- **部品**: `student-joined-confirmation.jsx`・`student-start-method.jsx`・`student-replace-confirm.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）。始め方を決めるのは `lib/classroom-continue-options.js`
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-viewport.mjs`

参加すると、メニューバーにも参加中であることが出て、プロジェクト名が課題名に自動で変わる（例外は[作品の名前](student-submit.md#作品の名前)）。画面全体の data-testid は `classroom-phase-student-joined`。

## 出るもの

![参加完了](../screenshots/0303-student-joined.png)

![「ほかの始め方」を開いたところ](../screenshots/0329-student-joined-other-ways.png)

| 出るもの | 文言・見た目 | 押すと・出る条件 | data-testid |
|---|---|---|---|
| 詳細 | 「テスト8年1組 ・ 出席番号03」 | — | 全体 `classroom-joined-details`・クラス名 `classroom-joined-class-name`・番号 `classroom-joined-seat-number`（2 桁） |
| 課題名 | 「第１回チャットアプリを作ろう」（大きい字） | 課題名があるとき | `classroom-joined-assignment` |
| ゴールのカード | 「チャレンジを N こクリア（★ M こはかならず）」・レッスン・提出 | レッスンの課題のとき | 入れ物 `classroom-joined-lesson-notice`・カード `classroom-joined-goal`・中は `classroom-joined-goal-count` / `classroom-joined-goal-lessons` / `classroom-joined-goal-next`（課題パネルの `classroom-assignment-goal-*` と同じ中身） |
| 前回のコメント | 先生からのコメントの吹き出し。「先生から」の横に「前回の課題「課題名」」（[見せ方](student-welcome.md#先生からのコメントの見せ方)） | あるとき | — |
| 返却の札とコメント | 「返却」の札と「先生から」のコメント（コメントが無ければ札だけ） | この課題の作品を、先生がもう返却しているとき（参加し直した・別の端末で出した）。状態は参加のあとに読み、待たずに画面を出す（読めなければ出ないだけで、始められる）。[課題を移った](student-switch.md)ときも同じ。前回の課題のコメントもあるときは、左に前回・右にこの課題の 2 つを横に並べ、どちらも 3 行半で止める（続きは吹き出しの中でスクロール）。札だけのときは、前回のコメントの下の行に置く | `classroom-returned-note`・2 つの入れ物 `classroom-joined-notes` |
| 主ボタン | 決めた始め方（下の表）。2 行目に何を開くか（例:「『ねこの迷路（第 1 回）』10/25 に出したもの」） | その作品で始める | `classroom-start-main`・2 行目 `classroom-start-main-note` |
| ほかの始め方 | 小さなリンク | 主ボタンの下の同じ行に、残りの始め方を小さなリンクで並べる（1300×600 で高さを増やさない）。ほかに無ければ出さない | `classroom-start-others-toggle`（`aria-expanded`）・開いた所 `classroom-start-others`・1 つずつ `classroom-start-other-{kind}` |

![参加した課題が返却済みのとき](../screenshots/0423-student-joined-returned.png)

始め方のまとまりは `classroom-start-method`。`data-main` が、決めた始め方（`current`・`previous`・`starter`・`keep`・`lesson`）。

**並べ方**: 帯 → クラス名と出席番号 → 課題名 → 前回のコメントと返却 → 主ボタン（横幅いっぱい）→「ほかの始め方」の順に、中央へ縦に並べる。1300×600 でスクロールしない。

## 始め方を決める順番

**参加しただけでは何も読み込まない。** 上から順に見て、最初に当てはまったものを主ボタンにする。

| 順 | 当てはまるとき | 主ボタン | ボタンの 2 行目 | `data-main` |
|---|---|---|---|---|
| 1 | この課題で自分の席がすでに提出している | 「この課題で出した作品から続ける」 | 提出日時 | `current` |
| 2 | 同じクラスの前の課題（最大 3 回分さかのぼる）に、同じ席番号の提出物がある | 「前回の作品から続ける」 | 課題名・提出日時 | `previous` |
| 3 | 課題にスターターがある | 「スターターから始める」 | 「先生が用意した作品から作る」 | `starter` |
| 4 | どれも無い | 「はじめる」 | 「いまの作品のまま作る」 | `keep` |

レッスンの課題では、どの生徒も「はじめる」でレッスン表を開く（`lesson`）。

- **先生の課題の設定で、この順番を変えることはしない。** この課題で提出済みのときに前回の提出物を先にすると、今日の作業を前回の作品で上書きしてしまうため。
  前回の提出物は、主ボタンにならないときも「ほかの始め方」から選べる。
- **「ほかの始め方」**には、主ボタンにしなかった始め方のうち、使えるもの（スターター・前回の提出物・この課題で出した作品）と「いまの作品のまま始める」を並べる。押すとその作品で始める。
- **勝手に開かない。** 押したときに 1 回だけ読み込む。`keep` は何も読み込まずに閉じる。
- 作品のダウンロード URL は、押した時点で取り直す（課題を読んでいる間に期限が切れても開ける）。取り直したら無くなっていた（期限切れ・スターターを消した）ときは、エラーを出す。
- 席番号は匿名なので、同じクラスの次の課題で同じ席を選んだ別の生徒も、前回の提出物を開ける（[プライバシーの前提](../architecture.md)）。
- 参加した直後の課題パネルでは、読むのを待つ間、主ボタンの文字が「よく読もう… 3」になる（`classroom-start-wait`）。待つ間は、主ボタンと「ほかの始め方」を押せない。提出済み・クリア済みなど、もう知っている課題では待たない（[待つ・待たないの表](student-assignment-panel.md)）。

## 作品を置きかえる前の確認

![作品を置きかえる前の確認（おかえりなさい）](../screenshots/0387-student-replace-confirm.png)

どの始め方でも、**編集中のプロジェクトがあれば先に確かめる**（勝手に上書きしない）。モーダルは重ねず、始め方のボタンとリンクの代わりに
[モーダルの中の確かめる知らせ](../../design-system/components/confirm.md)を出す。「おかえりなさい」の「作品を読み込み直す」も同じ確認。

| 出るもの | 文言 | 押すと | data-testid |
|---|---|---|---|
| 確認 | 開くものに合わせる:「前回の提出物を開きますか？」「この課題で提出した作品を開きますか？」「課題のスタータープロジェクトを開きますか？」 | — | `classroom-replace-confirm`（`role="alertdialog"`） |
| 置きかえて開く | ボタン | その作品で始める | `classroom-replace-confirm-confirm` |
| やめる | ボタン。Esc も同じ | クラスの画面を閉じずに、始め方に戻る | `classroom-replace-confirm-cancel` |

答えるまで何も取りに行かない。聞いているあいだに画面・ページ・課題が移るか、セッションが切れたら、問いを取り下げる（別の課題の作品を開かないため）。

## 計測

`start_view`・`start_choose`。項目の意味は [GA の計測](student-analytics.md)。
