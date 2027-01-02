# アラート

上流の値は tag `v13.7.2`。ファイルは `packages/scratch-gui/src/components/alerts/alert.css`（並びは `alerts/alerts.css`）。

画面の上に出る横長の知らせ。種類は `src/lib/alerts/index.jsx` の `level` で決まる。見本: [`0507-alerts.png`](../screenshots/0507-alerts.png)（上から注意・成功・お知らせ）。

## 形

| 部分 | 値 | トークン | 実測 |
|---|---|---|---|
| 枠（`.alert`） | 幅 100%・角丸 `$space`・余白 `.875rem 1rem`・下に 7px・最小の高さ 1.5rem | `$radius-medium` | 一致（8px・14px 16px） |
| アイコン（`.icon-section`） | 1.25rem・右に 1rem | | |
| 文（`.alert-message`） | `#555`・太字・.8125rem・行の高さ .875rem | 直書き（トークンに無い色） | 一致（`rgb(85, 85, 85)`・13px・700） |
| つなぐボタン（`.alert-connection-button`） | 地 `$data-primary`・白・角丸 0.35rem・0.77rem の 700・幅 6.5rem | `$color-warning` | （撮っていない） |
| 閉じるボタン | [`buttons.md`](buttons.md) の閉じるボタン `.large.orange` | | 一致 |

## 種類

| 種類（`level`） | 地 | 枠 | 輪 | トークン | 実測（出した `alertId`） |
|---|---|---|---|---|---|
| 注意（`.warn`） | `$ui-alert-orange` | `1px solid $data-primary` | `0 0 0 2px rgba(255, 140, 26, 0.25)`（直書き） | `$color-warning-background`・`$color-warning` | 一致（`creatingError`） |
| 成功（`.success`） | `$extensions-light` | `1px solid $extensions-tertiary` | `0 0 0 2px $extensions-light` | `$color-success-background`・`$color-success` | 一致（`createSuccess`） |
| お知らせ（`.info-blue`） | `$ui-primary` | `1px solid $motion-primary` | なし | `$color-info-background`・`$color-info` | 一致（`settingThumbnail`） |

`level` の `INFO`（保存中など）はインラインの知らせ（`alerts/inline-message.css`）で、この枠を使わない。

## 状態

アラート自体にはホバー・押した・選ばれた・押せない・フォーカスの状態は無い。閉じるボタンのホバーだけ（`scale(1.1)`・輪 4px）。

独自の画面の知らせは、この 3 種類の色の組（別名 `$color-warning*`・`$color-success*`・`$color-info*`）を使う。文の色は `#555` ではなく `$color-text` にしてよい（上流でも `#555` はここだけ）。

## 同じエラーは、直るまで 1 回だけ

自動でくり返すもの（自動保存・つなぎ直し・定期的な問い合わせなど）が失敗したとき、**同じエラーのお知らせは、一度知らせたら直るまで出さない**。
授業中に、生徒の画面に同じエラーが何度も出てじゃまをしないため。エラーのお知らせを足す・直すときは、共通のしくみ
`packages/scratch-gui/src/lib/error-notices.js` の `ErrorNotices` を使う（1 度にすべては替えない。触ったところから入れる）。

使う側は「失敗した」「直った」を伝えるだけで、出すかどうかは `ErrorNotices` が決める。お知らせそのものは、いまあるアラートで出す。

```js
import { ErrorNotices } from '../lib/error-notices';

const notices = new ErrorNotices(); // 画面を開いているあいだ、1 つを使い続ける
const show = (alertId) => showAlertWithTimeout(dispatch, alertId);

// 失敗した（scope は、何についての失敗か。作品や保存先が替わったら、また知らせる）
notices.failed('googleDriveSaveFailed', { scope: `${generation}:${fileId}`, show, byUser: false });
// 直った（次に失敗したら、また 1 回知らせる）
notices.recovered({ scope: `${generation}:${fileId}` });
```

- **人が自分で押した操作の失敗は `byUser: true`** にして、毎回知らせる。押したのに何も出ないと、できたと思ってしまうため。
- **違う種類のエラーは、違うアラートの id** にする。id ごとに覚えるので、別のエラーは知らせる。
- お知らせを閉じても、覚えたことは消えない。localStorage やサーバーには残さない。
- 部品が作り直される（スマホと PC の画面の切りかえ）・同じ部品が 2 つあるときは、`ErrorNotices` を部品の外（VM ごとなど）に置く
  （手本: `containers/google-drive-saver-hoc.jsx`）。
- **成功したところで、必ず `recovered` を呼ぶ**。忘れると、次の失敗が伝わらない。
- **お知らせをプログラムで閉じるところでも `recovered` を呼ぶ**。閉じたのに覚えたままだと、まだ直っていない失敗が伝わらない。
  どの成功でもお知らせを閉じるなら、`scope` を渡さずに呼ぶ（全部忘れる）。

使わなくてよい場合:

- 人が押したときにだけ起きるエラー（読み込みの失敗・入力の誤りなど）。毎回知らせるので、覚えるものが無い。
- 一度失敗したら止まり、人が直すまで自動で試し直さないもの（コンピューターのファイルの自動保存。止めた理由 `saveTarget.problem` があるあいだは試さない）。
- お知らせではなく、状態の表示（「再認証して保存」など）を変えるだけのもの。

## 提案の帯（クラス管理・`components/classroom-modal/suggestion-banner.jsx`）

先生に「次にこうしてみませんか」と勧める帯。済んだ知らせ（緑）や入力の誤り（赤）ではなく、**提案なので青**（`$color-suggestion*`）にする。提案は、その場で動けるように**帯の中に操作を置く**（⋮ の中にだけ置かない）。

| 部分 | 値 | トークン |
|---|---|---|
| 枠 | `1px solid`・角丸 `$radius-medium`・余白 0.75rem | `$color-suggestion` |
| 地 | `#E5F0FF` | `$color-suggestion-background` |
| アイコン | 2rem の丸・地は操作の青・白の記号（既定は ★）。飾りなので読み上げない | `$color-action` |
| 見出し | 太字・`$font-size-medium` | `$color-text` |
| 一言 | `$font-size-small` | `$color-text` |
| 操作 | 右に［あとで］（副ボタン・任意）と主ボタン 1 つ（`ClassroomButton`）。主ボタンは 1 つまで（R2）。その画面にもう主ボタンがあるときは、副ボタンにする（`actionVariant="secondary"`）。狭い幅では操作が下に折り返す | |

- ［あとで］は、その対象では帯をもう出さない（ブラウザに覚える・`smalruby:` の接頭辞のキー）。帯と同じ操作は ⋮ にも残す。
- テストでは `data-kind="suggestion"` で見分ける。ボタンの `data-testid` は帯の id に `-action` / `-later` を付けたもの。
- 使っているところ: みんなの課題の詳細の、推薦を受けた自分の限定公開（[`../../assignment-sharing/README.md`](../../assignment-sharing/README.md)）。
  日本語タブの、読めなかった貼り付けを報告してよいかの確かめ（エディタの上。アイコンは「?」・［いいえ］を副ボタンに使う・[`../../dncl/paste.md`](../../dncl/paste.md) の「読めなかった貼り付けの報告」）。
  クラス一覧の「標準課題をまだ割り当てていないクラスが N あります。」（副ボタン・[`../../classroom/screens/teacher-class-list.md`](../../classroom/screens/teacher-class-list.md)）。

## 大事なお知らせの帯（クラス管理・`components/classroom-teacher-modal/teacher-important-band.jsx`）

運営から全員の先生への「大事なお知らせ」（クラス管理が止まる日など）を、クラス管理のどの画面でもヘッダーのすぐ下に出す帯。

**色は注意の橙**（`$color-warning*`）。提案・ふつうのお知らせは青だが、これは授業に響くので、始める前に気づいてもらう必要がある。
同じ理由で、ログイン切れのアラートも橙。新しい機能の紹介のような急がないお知らせは、帯にせずベルの一覧にだけ出す。
いま直さないと進めないわけではないので、赤は使わない。

| 部分 | 値 | トークン |
|---|---|---|
| 枠 | `1px solid`・角丸 `$radius-medium`・高さ 2.375rem から・外側の余白は上 0.5rem・左右 1rem（1023px 以下は 0.375rem・0.5rem） | `$color-warning` |
| 地 | `#FFF1E0` | `$color-warning-background` |
| 札「大事なお知らせ」 | 白い地・橙の枠・`$font-size-small` の太字 | `$color-surface`・`$color-warning`・`$color-confirm-text` |
| 題 | `$font-size-medium` の太字。1 行（1023px 以下は 2 行まで）・入りきらなければ「…」 | `$color-text` |
| 「ほか N 件」［くわしく］ | 文字のボタン。青は濃いほう（`$color-action` は橙の地に 4.2:1 で足りない。濃いほうは 4.9:1） | `$color-action-dark` |
| × | 18px の記号 | `$color-text` |

動きの正は [`../../classroom/screens/teacher-notifications.md`](../../classroom/screens/teacher-notifications.md) の「大事なお知らせの帯」。

## 知らせの使い分け（クラス管理）

クラス管理の画面の知らせは、**中身の種類で置き場を決める**。お手本は Google Classroom（操作の結果はスナックバー）。

| 中身 | 置き場 | 例 |
|---|---|---|
| **操作の結果（成功。「〜しました」）** | **画面の左下に浮かぶトースト**（`ClassroomToast`） | 課題を取り込んだ（みんなの課題・合言葉）、みんなの課題に全体公開した |
| **確認・失敗** | その場（押した場所・欄のすぐ近く、ページの上）に残す。消えると読めなくなるため | 「変更を破棄しますか？」、AI の案の失敗、クラスを作成のエラー。確認は確認のダイアログ（`classroom-confirm-dialog.jsx`） |
| **授業に響く、運営からの大事なお知らせ** | ヘッダーのすぐ下の橙の**大事なお知らせの帯**（上の節）。先生が × で閉じるまで残す | クラス管理が止まる日 |
| **提案（「〜してみませんか」）** | その画面の本文の上の青の**提案の帯**（上の節）。操作を帯の中に置く | 運営の推薦を受けた投稿に、全体公開を勧める |
| **その場の小さな状態** | 欄のすぐ横（そのまま） | 課題名の「保存しました」 |
| **結果の画面そのもの** | ページの中（そのまま） | 共有の完了（合言葉をコピーする画面）、通報の送信のお礼（通報のボタンを押せない理由も兼ねる） |

### トースト（`components/classroom-toast/classroom-toast.jsx`）

- **左下**に出す。右下には主ボタン（確定のボタン）があるので、1300×600 でも隠さない。
- 出たあと **5 秒**で消える。ボタン（「課題を開く」など）が付くときは **10 秒**（`lib/classroom-toast.js`）。
- **マウスが乗っている・フォーカスが中にあるあいだは消さない**（読む・押す前に消えないように）。離れたら、また 5 秒（10 秒）数える。
- 閉じるボタン（✕。名前は「閉じる」）を付ける。ボタンを押したときも閉じる。
- `role="status"`（`aria-live="polite"`）。色は成功の組（枠 `$color-success`・地 `$color-success-background`・文字 `$color-text` の太字）。ボタンは操作の青の文字のボタン。
- **結果のトーストは 1 つだけ**。新しい結果が来たら、重ねずに置きかえる（React の `key` を変える）。
- 退室依頼のトースト（いま対処が要る知らせ。自分では消えない・30 秒）も**同じ左下の置き場**に出す。置き場（`#classroom-toast-region`・`<body>` の子。モーダルが開いているあいだはモーダルの中）は下から上へ並べるので、結果のトーストと同時に出ても重ならない。
- 重なり順はクラス管理のモーダル（510）と上流のアラート（520）の上（`$z-index-toast` 600。`smalruby-z-index.css`。層の表は [`tokens.md` の「重なり順（z-index）」](../tokens.md#重なり順z-index)）。
- **モーダルが開いているあいだは、置き場をモーダルの中（いちばん上の react-modal の content）に移す**。react-modal は Tab をモーダルの中に閉じこめ、スマホの画面ではモーダルを 10000 に上げるので、`<body>` の子のままだと、キーボードでボタンに届かず、スマホではモーダルの下に隠れる。モーダルが閉じたら `<body>` に戻す。置き場は 1 つのままなので、退室依頼と結果のトーストは重ならない。
  - 置き場は `position: fixed`。モーダルの content には transform を付けないこと（付けると、置き場が画面の左下ではなく content の中に入る）。
- 出るときは下から 0.5rem 浮かび上がる（`$duration-toast-enter`）。動きを減らす設定では動かさない。

| 値 | トークン | 値の中身 |
|---|---|---|
| 画面の端（左・下）からの余白 | `$space-toast-edge` | 1.5rem（24px。Google Classroom のスナックバーと同じ） |
| 幅 | `$size-toast-width` | 24rem まで（狭い画面では画面の幅 - 2rem） |
| 重なり順 | `$z-index-toast` | 600 |
| 出るときの動き | `$duration-toast-enter` | 0.2s |
| 消えるまで | `CLASSROOM_TOAST_DURATION_MS`・`CLASSROOM_TOAST_ACTION_DURATION_MS`（JS） | 5 秒・ボタン付きは 10 秒 |
