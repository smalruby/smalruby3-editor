# 先生: ログイン（`teacher-login`）

Google か Microsoft のアカウントでログインする画面。

- **前の画面**: 設定のメニューの「クラス管理...」。ログインの期限が切れて、自動の更新にも失敗したとき
- **次の画面**: クラス一覧
- **部品**: `teacher-login-phase.jsx`（`packages/scratch-gui/src/components/classroom-teacher-modal/`）・カルーセルは `components/carousel/carousel.jsx`
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-login-carousel.mjs`。
  カルーセルの中の絵は `tools/playwright-verify/capture-classroom-login-carousel.mjs`（絵の元の画面が変わったら撮り直す）
- **試すとき**: stg とローカルでは、`?devlogin=` でログインを飛ばせる（[手順](../testing.md#devlogin-でのテストstg-環境)）

画面全体の data-testid は `classroom-phase-teacher-login`。

![先生のログイン](../screenshots/0201-teacher-login.png)

## 出るもの

| 出るもの | 文言・見た目 | 押すと・出る条件 | data-testid |
|---|---|---|---|
| ヘッダー | 「← エディタに戻る｜クラス管理」 | 「エディタに戻る」でクラス管理を閉じる | — |
| 見出しと説明 | 「ログインしてクラスを管理」「学校のアカウントでログインして、クラスを作成・管理します。」 | — | — |
| Google のボタン（代わり） | 「Googleでログイン」 | Google の本物のボタンが出るまでの代わり。Google のスクリプトが読めないときも残り、押すとやり直す | `classroom-google-login` |
| Google のボタン（本物） | Google が描くボタン。画面を開くとすぐに入り、上の代わりと入れかわる | 1 回で Google のログインが開く（Chrome は FedCM のボタン方式、ほかはポップアップ） | 置き場 `google-signin-slot`・中 `google-signin-button`（不具合報告の画面にも同じ名前がある） |
| Microsoft のボタン | 「Microsoftでログイン」 | Microsoft のポップアップを開く | `classroom-microsoft-login` |
| カルーセル | 右に、クラス管理でできることを 5 枚で紹介 | 下の「カルーセル」 | `classroom-login-carousel` |

**並べ方**: 左がログイン（2 つのボタンを同じ幅で縦に並べる）、右がカルーセル（薄い灰色の地。画像を大きく見せるため左より広い）。1300×600 でスクロールしない。
幅が 768px 未満では、ログインを上、カルーセルを下に並べる。
ボタンの形は[デザインシステム](../../design-system/components/buttons.md)の「外部アカウントでログインするボタン」。

## 決めたことと、その理由

- **Google のボタンを最初から出し、One Tap（自動の画面）は使わない。** Chrome は、一度閉じられた One Tap をしばらく（2 時間〜4 週間）出さなくなり、
  それをページに知らせない。自前のボタンから One Tap を出す形では、1 回目のクリックが何も起こさなかった。Google のボタンなら、止められていても必ず開く。
- **ログインは 1 時間で切れる。** 切れたら、画面に出さずに自動で更新する。失敗したときだけ、知らせの帯を出す（詳しくは [Microsoft 認証](../microsoft-authentication.md)）。

## カルーセル

Google Classroom を使えているなら新しく覚えることはほとんどない、と伝えたうえで、授業で役に立つところを授業の流れ（始める → 見守る → 採点）の順に見せる。
絵は、本物の画面を架空のクラスで撮り、伝えたい所だけを切り出したもの。

| # | 見出し | 説明 | 絵の元 |
|---|---|---|---|
| 1 | Google Classroom と同じ使い方 | ストリーム・授業・採点のタブと［＋ 作成］。Google Classroom を使えているなら、新しく覚えることはほとんどありません。 | 授業のタブ（0211） |
| 2 | 参加コードを映すだけで始まる | 生徒はメニューの「クラス」にコードを入れて、自分の席を選ぶだけ。生徒のアカウントは要りません。 | 映す画面（0260） |
| 3 | エディタを開いたまま、提出がわかる | 「いまの課題の状況」を出しておけば、自分の画面で授業をしながら、だれが提出したかを席の色で見られます。 | いまの課題の状況（0220） |
| 4 | つまずいている子がすぐわかる | レッスンの進み具合を一覧で。10 分以上止まっている子には印が付くので、声をかけに行けます。 | 進み具合（0248） |
| 5 | 採点は AI が下書き、決めるのは先生 | 提出を読み込み、AI が点とコメントを下書きします。先生が直して、そのまま生徒へ返却できます。 | 採点のタブ（0234） |

| 操作 | 動き | data-testid |
|---|---|---|
| いま見えているスライド | 7 秒ごとに次へ送る。見出しは中の `h3` | `classroom-login-carousel-slide` |
| ［前へ］［次へ］・← → | 1 枚送る。端では押せない（`aria-disabled="true"`） | `classroom-login-carousel-prev`・`classroom-login-carousel-next` |
| ［一時停止］ | 止める。押すと［再生］に変わる | `classroom-login-carousel-pause` |
| 点 | いま何枚目か。押せない | `classroom-login-carousel-dots` |

- マウスを乗せている間・キーボードで触っている間は止まる。
- 動きを減らす設定（`prefers-reduced-motion: reduce`）の人には自動で送らず、［一時停止］も出さない。
- 形と、自動で送る決まりは[デザインシステムのカルーセル](../../design-system/components/carousel.md)。
