# 先生: Google Classroom から取り込む（`teacher-google-courses`）

Google Classroom のクラスを探し、スモウルビーのクラスとしてまとめて取り込む画面。ストーリーと受け入れ基準（P1〜）は [授業の準備](../stories/lesson-prepare.md)。

- **前の画面**: [クラス一覧](teacher-class-list.md)の［Google Classroom からクラスを取り込む］・［Google Classroom からインポート］（`classroom-class-import-gc`）
- **次の画面**: 取り込むと、続けて[標準課題を割り当てる](teacher-standard-assign.md)画面になる。「キャンセル」はクラス一覧へ戻る
- **部品**: `teacher-google-courses-phase.jsx`（`packages/scratch-gui/src/components/classroom-teacher-modal/`）・`google-course-picker.jsx`・`google-course-list.jsx`・`google-import-progress.jsx`（同 `classroom-modal/`）。どのクラスを出す・選べるかの判断は `lib/classroom-google-import.js`、取り込みの処理は `containers/use-google-class-import.js`
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-prepare.mjs`

画面全体の data-testid は `classroom-phase-teacher-google-courses`。ヘッダーは「クラス管理 › Google Classroom から取り込む」で、「クラス管理」（`classroom-breadcrumb-class-list`）を押すとクラス一覧へ戻る（取り込んでいるあいだは押せない）。

## 状態の移り変わり

| いま | 起きること | 次 |
|---|---|---|
| はじめての案内 | 「わかりました」 | 読み込み中 |
| 読み込み中 | クラスを読めた | クラスを選ぶ（1 つも無ければ、クラスが無い） |
| 読み込み中 | 読めなかった・Google の窓を閉じた | つなげなかった |
| クラスが無い・つなげなかった | 「もう一度つなぐ」 | 読み込み中 |
| クラスを選ぶ | 「N クラスを取り込む」 | 取り込み中 |
| 取り込み中 | 全部できた | 標準課題を割り当てる |
| 取り込み中 | 途中で失敗した | 途中で止まった |
| 途中で止まった | 「まだの分を取り込む」 | 取り込み中 |
| 途中で止まった | 「取り込めた分だけで進む」 | 標準課題を割り当てる |
| 途中で止まった（1 つも取り込めていない） | 「クラスの一覧へもどる」 | クラス一覧 |

## はじめて使うときの案内

画面の上に重ねて出す。「わかりました」を押すまで、クラスを読みに行かない（一度見たら、次からは出さずにすぐ読む）。

| 出るもの | 文言 | data-testid |
|---|---|---|
| 題 | 「Google Classroom からクラスを取り込む前に」 | — |
| 説明と見本の絵 | 「認可の画面が表示されたら、下の画像のようにすべてのチェックボックスにチェックを入れてください。」「▼ 見本」 | — |
| ボタン | 「わかりました」。押すと案内を閉じ、クラスを読む | `classroom-auth-hint-ok` |

## クラスを選ぶ

![取り込むクラスを選ぶ](../screenshots/0389-teacher-google-courses.png)

| 出るもの | 文言・見た目 | 押すと・出る条件 | data-testid |
|---|---|---|---|
| 見出し | 「取り込むクラスを選んでください」 | — | — |
| 読み込み中 | 輪と「Google Classroom のクラスを読み込んでいます…」 | 読んでいるあいだ | `classroom-google-courses-loading` |
| 探す欄 | 「クラスを探す」。最初は「技術」 | 打つとすぐ絞る | `classroom-google-search` |
| 探す欄の説明 | 「「技術」に合うクラスだけを出しています。文字を消すと、全部のクラスが出ます。」／合うクラスが無いとき「「音楽」に合うクラスが無いので、全部のクラスを出しています。」／空のとき「全部のクラスを出しています。」 | — | `classroom-google-search-note` |
| 全部選ぶ | チェックボックス「全部選ぶ（N クラス）」 | 出ているクラスをまとめて選ぶ・外す。選べるものが無ければ出ない | `classroom-google-select-all` |
| 一覧の枠 | 学年の見出し（「1年」…・「そのほか」・「前の年度の名前のクラス」）とタイル | この枠の中だけがスクロールする | `classroom-google-course-scroll` |
| クラスのタイル | 名前・セクション・人数「34 人」（取れないとき「人数が取れないので 40 席」） | どこを押しても、選ぶ・外す | `classroom-google-course-{courseId}` |
| タイルのチェックボックス | — | 同じ | `classroom-google-course-check-{courseId}` |
| 取り込み済みの札 | 「取り込み済み」 | 今年度に取り込んだクラス。選べない | `classroom-google-course-imported-{courseId}` |
| 前の年度の札 | 「前の年度に取り込み済み」 | 前の年度に取り込んだクラス。選べる | — |
| 作った年月 | 「Classroom で 2026年4月に作成」 | 同じ名前と組のクラスが 2 つ以上あるとき | — |
| 隠れている選択 | 「いま出ていない 2 クラスも選んでいます。」 | 選んだあとで絞って見えなくなったクラスがあるとき | `classroom-google-hidden-selected` |
| キャンセル | 左下 | クラス一覧へ戻る | `classroom-google-import-cancel` |
| 取り込む | 右下の主ボタン「N クラスを取り込む」 | 選ぶまで押せない（「クラスを取り込む」） | `classroom-google-import-confirm` |

### 決まり

- **探す**: 名前とセクションの両方から、打った言葉を全部含むクラスを探す。全角・半角、大文字・小文字、空白を区別しない。先生が変えた言葉は端末に残し、次はその言葉で始める。
- **学年**: 「2年1組」「2-1」の形から読む（セクションが先、無ければ名前）。「2026年度」「令和9年」は学年と読まない。1 つも読めなければ、分けずに並べる。
- **［全部選ぶ］に入れないもの**: 取り込み済み、前の年度の名前のクラス（「技術2026」「令和8年度」）、同じ名前と組のうち古いほう、前の年度に取り込んだクラス。取り込み済みのほかは、自分で選べば取り込める。
- **取り込み済み**: 取り込み元が同じで、今年度（か、それより後）の、アーカイブしていないクラスがあるとき。ほかの先生が取り込んだ共同管理のクラスも数える。
- **作るクラス**: 名前とセクションは 50 文字まで、年度はいまの年度（4 月から）、席は生徒の人数（50 まで。取れないときは 40）。

## 取り込み中・途中で止まったとき

![取り込みが途中で止まった](../screenshots/0390-teacher-google-courses-stopped.png)

| 出るもの | 文言 | 押すと・出る条件 | data-testid |
|---|---|---|---|
| 取り込み中 | 「取り込んでいます… 2 / 7」 | クラスを 1 つずつ作っているあいだ | `classroom-google-importing` |
| 見出し | 「取り込みが途中で止まりました」 | — | — |
| 理由 | 「通信できませんでした。インターネットのつながりを確かめてください。」など | — | `classroom-error` |
| クラスごとの結果 | 「✓ 取り込みました」／「まだです」 | — | `classroom-google-import-item-{courseId}` |
| 進む | 左下「取り込めた分だけで進む」。1 つも取り込めていなければ「クラスの一覧へもどる」 | クラスを読み直して、取り込めたクラス（返事だけ失われたものを含む）の標準課題を割り当てる画面へ進む。「クラスの一覧へもどる」はクラス一覧へ戻る | `classroom-google-import-leave` |
| やり直す | 右下の主ボタン「まだの分を取り込む」 | まだの分だけを作る | `classroom-google-import-retry` |

- **同じクラスを 2 つ作らない**: 取り込みを始めるたびに、先にサーバーのクラスを読む。取り込み元が同じ今年度のクラスがもうあれば、作らずに「取り込みました」とする。サーバーに届いて返事だけ失われたクラスも、これで見つかる。
- クラス管理を隠しても取り込みは続き、開き直すと続きが出る。途中でログインが切れたときも、同じ先生がログインし直すとこの画面に戻る。取り込んでいる途中でログアウトすると、残りのクラスは作らない。

## つなげなかったとき・クラスが無いとき

![許可が足りないとき](../screenshots/0391-teacher-google-courses-denied.png)

どの場合も、右下に主ボタン「もう一度つなぐ」（`classroom-google-reconnect`）、左下に「キャンセル」を出す。

| 起きたこと | 文言 | data-testid |
|---|---|---|
| 許可が足りない（チェックを外した） | 「Google Classroom を見る許可が足りません。もう一度つなぎ、出てくる項目すべてにチェックを入れてください。」 | `classroom-error` |
| 許可の時間切れ | 「Google の許可の時間が切れました。もう一度つなぎ直してください。」 | `classroom-error` |
| 通信が切れた | 「通信できませんでした。インターネットのつながりを確かめて、［もう一度つなぐ］を押してください。」 | `classroom-error` |
| Google のほかの失敗 | 「Google Classroom のクラスを読み込めませんでした。少し待ってから、もう一度つないでください。」 | `classroom-error` |
| Google の窓を閉じた | 「まだ Google Classroom とつながっていません。［もう一度つなぐ］を押してください。」（失敗ではないので赤くしない） | `classroom-google-not-connected` |
| クラスが 1 つも無い | 「Google Classroom に、先生として入っているクラスがありません。Google Classroom でクラスを作ってから、［もう一度つなぐ］を押してください。自分でクラスを作成することもできます。」 | `classroom-google-no-courses` |

クラスが 1 つも無いときだけ、「自分でクラスを作成する」（`classroom-google-create-own`）も出す。押すと、クラス一覧で「クラスを作成」が開く。
