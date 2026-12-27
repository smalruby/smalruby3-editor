# 生徒: 提出の確認（`submit-confirm`）と、提出できました（`submit-done`）

いまの作品を提出する画面。上の帯は「⑤ 提出」。

- **前の画面**: メニューバーの「提出する」/「提出済み ✓」/「返却済み ✓」（`classroom-menu-submit`）。提出済み・返却済みからは、再提出の文言になる
- **次の画面**: 提出できました
- **部品**: `student-submit-confirm.jsx`・`student-submit-done.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-menu-submit.mjs`（サムネイルの事前設定もふくむ）

画面全体の data-testid は `classroom-phase-submit-confirm`、提出したあとは `classroom-phase-submit-done`。

## 提出の確認

| はじめての提出 | 提出済みから | 返却済みから |
|---|---|---|
| ![提出の確認](../screenshots/0306-student-submit-confirm.png) | ![再提出の確認](../screenshots/0342-student-resubmit-confirm.png) | ![返却済みからの再提出](../screenshots/0343-student-resubmit-returned.png) |

| 出るもの | はじめて | 再提出（提出済み・返却済み） | data-testid |
|---|---|---|---|
| 見出し | 「作品を提出します」 | 「もう一度提出します」 | — |
| サムネイル | いまのステージの画像。事前に設定していれば、その画像 | 同じ | `classroom-submit-preview` |
| 確認の文 | 「現在のプロジェクトを提出してよろしいですか？」 | 「前に出した作品は、いまの作品に置きかわります。」 | — |
| 先生からのコメント | 出ない | 返却済みのときだけ、吹き出しで出す | `classroom-submit-teacher-comment` |
| 主ボタン | 「提出する」 | 「もう一度提出する」 | `classroom-submit-confirm` |
| やめる | 小さなリンク | 同じ | `classroom-submit-cancel` |

- **開いた直後**は、提出の状態をサーバーに確かめる間、「提出の状態を確かめています...」の 1 行（`classroom-submit-checking`）と「やめる」だけを出す
  （確かめたあとで、見出しが「もう一度提出します」に切りかわらないように）。
- **送っている間だけ**、主ボタンが「提出中...」になって押せない。クラスの画面も閉じられない。
- **「やめる」の行き先**: ふつうはクラスの画面を閉じる（提出しない）。次から開いたときは、閉じずに元の画面へ戻る。
  - ［提出してから移る］: 移る前の確認を出した画面（[課題を移る](../ui-ux.md#課題を移る)の 2.）
  - クラスのストリームの「前回の作品を出す」「この作品を出す」: そのストリームの画面
- **並べ方**: 帯 → 見出し → サムネイル（中央の白い枠の中）→ 確認の文 → 主ボタン（右）・「やめる」（左）。

### 「提出する」を押すと

1. Ruby タブで書きかえたコードがまだブロックに直っていなければ、先にブロックに直す（保存や実行と同じ）。Ruby のコードにエラーがあって直せないときは、
   **提出せずに**モーダルを閉じ、Ruby タブでそのスプライトのエラー（アラートとエディタの印）を見せる。
2. プロジェクトのファイル（.sb3）を保存する（ファイル名はプロジェクト名 = 課題名）。
3. サムネイルを作る（事前に設定した画像があればそれを使い、無ければ自動で撮る）。
4. ステージのスクリーンショットと、ブロックがあるスプライトごとのブロック画像を撮る。ブロック画像と同じ順で**スプライト名**も送る
   （他者参照のビューアで「どのスプライトのプログラムか」を出すため。各 100 文字まで）。
5. Presigned URL で S3 に上げる。
6. 済んだら「提出できました」へ。

## 提出できました

![提出できました](../screenshots/0340-student-submit-done.png)

帯は全部緑（⑤ に ✓）。メニューバーのボタンは、緑の「提出済み ✓」に変わる。

| 出るもの | 文言 | 押すと・出る条件 | data-testid |
|---|---|---|---|
| 題 | 大きな「提出できました ✓」 | — | `classroom-submit-done-title` |
| 主ボタン | 「つづける」 | クラスの画面を閉じる | `classroom-submit-done-continue` |
| 主ボタン（代わり） | 「今日の課題にもどる」と、今日の課題名 | 今日の課題へ移る。ストリームの「前回の作品を出す」「この作品を出す」から出したとき | `classroom-submit-done-back-to-today`・課題名 `classroom-submit-done-back-to-today-note` |

## 提出のサムネイルを先に決めておく

課題に参加中の生徒は、ステージの右上の「提出サムネイルを設定」（✓ のアイコン）を押すと、その瞬間のステージを提出のサムネイルに決めておける。

| 参加していないとき（ボタンは出ない） | 参加中 | 押したときの確認 |
|---|---|---|
| ![ボタンなし](../screenshots/0310-submission-thumbnail-button-hidden.png) | ![ボタンあり](../screenshots/0311-submission-thumbnail-button.png) | ![確認の吹き出し](../screenshots/0312-submission-thumbnail-confirm.png) |

- 押すと「いまの実行画面を提出サムネイルにしますか？」と聞き、「はい」でその瞬間の画面を覚える。
- 決めたあとにステージの中身を変えても、確認の画面と実際の提出には、決めた画像を使う（下の図は、左上の大きいネコが決めた画像、背後の右下の小さいネコがいまのステージ）。
- 決めずに提出したときは、提出のボタンを押した瞬間の画面を自動で撮る。
- ボタンを出すかは、生徒のセッションがあるか（`state.scratchGui.classroom`）で決める。

![先に決めたサムネイルが使われる](../screenshots/0313-submission-thumbnail-used-on-submit.png)

## 計測

`submit_open`・`submit_result`。項目の意味は [GA の計測](../ui-ux.md#ga-の計測生徒の参加提出)。
