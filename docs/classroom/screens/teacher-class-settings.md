# 先生: クラスの設定・このクラスで使う AI

- **前の画面**: [クラス一覧](teacher-class-list.md)のカードの［⚙ 設定］・クラスの中の、ヘッダーの右の［⚙ クラスの設定］（1023px 以下はタブの行）
- **部品**: `teacher-class-list.jsx`・`class-ai-settings.jsx`・`class-ai-student-preview.jsx`・`class-play-share-setting.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-class-ai-settings-viewport.mjs` と、アーカイブの確認は `verify-classroom-undoable-actions.mjs`

## クラスの設定

クラスのプロパティは GC 準拠: **クラス名（必須）/ セクション / 年度（必須・現在年度デフォルト）/ 人数（出席番号の数）**。どの入力欄も上に**常に見えるラベル**を出し、プレースホルダーは入力例だけ（「例: 技術」「例: 1組、A コース（なくてもよい）」「例: 40」）。カードの「設定」で編集（名前・年度・セクション・人数・**クラス単位の共同管理者**・**生成AI・ルビティー**・**作品をスマホで見せる**・アーカイブ）。設定画面の名前・セクション・年度・人数にも作成と同じラベルが付く。共同管理者の欄の下には「Microsoftのアカウントの先生は、アカウントにメールアドレスが登録されていないと、共同管理者として入れません。」と出す。**共同管理者の一覧を変えられるのは、クラスの持ち主だけ**。共同管理者がひらくと、一覧のメールは見えるが、入力欄・［追加］・外す × は押せない。ほかの設定は保存できる（保存のとき、共同管理者の一覧は送らない）。確認済みのメールが無い Microsoft のアカウントでログインした先生には、クラス一覧の見出しの下でも、共同管理者として入れないことを伝える（`lib/microsoft-verified-email.js`）。表示形式は「%クラス名% %年度%年度 / %セクション%」。**ログアウトはヘッダー右端のアバターメニューの中**。

![クラス設定のアーカイブ確認](../screenshots/0215-class-archive-confirm.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-class-settings-{groupId}` | form | クラス設定のインライン編集フォーム |
| `classroom-class-settings-name` / `classroom-class-settings-year` / `classroom-class-settings-section` / `classroom-class-settings-count` | input | クラス設定の各フィールド（それぞれ見えるラベル付き） |
| `classroom-class-settings-co-teacher-input` | input | 共同管理者メール入力（クラス単位） |
| `classroom-class-settings-co-teacher-hint` | p | 共同管理者の欄の下の注意（メールの無い Microsoft のアカウントは入れない） |
| `classroom-class-settings-add-co-teacher` | button | 共同管理者を追加 |
| `classroom-class-settings-remove-co-teacher-{email}` | button | 共同管理者を削除 |
| `classroom-class-settings-archive` | button | アーカイブ/もどす（アーカイブは 2 段階確認: 1 回目で確認表示、2 回目で実行） |
| `classroom-class-settings-archive-confirm-message` | p | アーカイブ確認メッセージ |
| `classroom-class-settings-archive-cancel` | button | アーカイブ確認のキャンセル |
| `classroom-class-settings-save` / `classroom-class-settings-cancel` | button | 保存 / キャンセル |
| `classroom-class-settings-decrease-confirm-message` | p | 人数を減らして［保存］を押したときの確認「このクラスの人数を N 人に減らしますか？このクラスのすべての課題で X〜Y 番の席がなくなり、その席に提出された作品は表示されなくなります。」。ボタンは［人数はそのまま］［減らして保存］に変わる |
| `classroom-class-settings-save-hint` | button | ［保存］が押せない理由（足りない必須チェック: 生成AI / ルビティー）。押すとそのチェックへスクロールしてフォーカス。足りないチェックが無いときは出ない |
| `classroom-board-settings-view` | div | クラスの中で開いたクラスの設定の画面（中のフォームは `classroom-class-settings-{groupId}`） |

共同管理者に入れた先生は、すぐに（承認なしで）そのクラスが「共同管理」の札付きで[クラス一覧](teacher-class-list.md)に出て、中の課題を全部管理できる。

## このクラスで使う AI

**このクラスで使う AI（クラス単位）**: クラス設定の中ほどに「このクラスで使う AI」の枠があり、独立した 2 つの設定を常に表示する。見出し「このクラスで使う AI」は枠の上の線に載せ（凡例の形）、見出しだけの行を作らない（1300×600 で生成AI とルビティーの両方の確認を開いても本文がスクロールしないように）。先生が**何を決めるのか**と、**それで生徒の画面に何が起こるのか**を同じ行に書く。保存はほかの項目と同じ「保存」ボタンで行い、変わった項目だけ API に送る。

- **学校の生成AI に相談** — 「使わない / Gemini（Google） / ChatGPT（OpenAI） / その他」をラベルと同じ行に一列に並べる（幅が足りないときは次の行へ折り返す）。説明「コードタブと Ruby タブの両方に『生成AI に相談』ボタンが出ます。生徒が貼り付けるので、スモウルビーからは何も送りません。」。Claude（Anthropic）は 18 歳以上だけが使えるので選択肢に出さない（「その他」に Claude の URL を入れたときは URL のエラーで止める）
- **ルビティー** — オン/オフのトグル（既定オフ）。同じ行に「生成AI の答えが使えないとき、［ルビティーにまかせる］でスモウルビーの AI（Claude）が直します。申し込みは要りません。」。生徒の画面では同意を取らない（オンにするときに先生が条件を確かめる。下記）。生成AI の選択によって居場所は変わらない

### 生成AI を選んだとき

- 選んだサービスの条件
  - Gemini（Google）: 学校の Google アカウントで使う。学校（自治体）が児童・生徒の利用を認めていること
  - ChatGPT（OpenAI）: 13 歳以上。18 歳未満は保護者の同意が必要
  - その他: URL を入れる。利用条件は学校で確認
- 必須のチェック「このクラスは条件を満たしています（必須）」。チェックしないと保存できない。保存できない理由は［保存］の左の「生成AI の条件にチェックすると保存できます」が言うので、確認の中には書かない
- 生徒が開くページの URL。Gemini（`https://gemini.google.com/app`）と ChatGPT（`https://chatgpt.com/`）は既定値のままでよいので、「生徒が開くページを変える（いまは gemini.google.com/app）」を押したときだけ入力欄を出す。畳んでいる間、このリンクと「試す」（新しいタブ・外部リンクのアイコン付き）は必須のチェックと同じ行の右に置く（ルビティーの「利用規約 / プライバシーポリシー」と同じ形）。「その他」は URL が必須なので最初から入力欄を出す。https のみ・18 歳以上限定サービスは不可。誤りは「試す」と同じ場所に出す

### ルビティーをオンにしたとき

ルビティーをオンにすると、その行の下にだけ確認を開く（以前は生徒の同意画面に書いていた注意を、先生が確かめる形にしたもの）:

- 条件は 1 行の要約「条件: 答えのまちがい・個人情報・18 歳未満の保護者の許可」に畳み（R3）、［詳しく］を押したときだけ箇条書きを開く（［閉じる］で畳む）
  - ルビティーは AI（Anthropic の Claude）で、答えがまちがっていることがある
  - 生徒が名前や住所などの個人情報を入れないよう指導する
  - 18 歳未満の生徒は保護者の許可が必要（学校で確認している）
- 「利用規約 / プライバシーポリシー」へのリンク（新しいタブ・外部リンクのアイコン付き）
- 必須のチェック「このクラスは上の条件を満たしています（必須）」。チェックしないと保存できない。保存すると API に `rubytee: {enabled, confirmed}` を送る
- オフにすると確認は外れ（オフで保存すると `confirmed: false`）、もう一度オンにしたときは確認からやり直す
- 確認の仕組みより前にルビティーを有効にしたクラス（`rubytee.confirmed` が無い）は**有効のまま動く**。設定画面では確認の上に「まだ確認されていません。ルビティーはこのまま使えます。次に保存するときに下のチェックを入れてください。」を出し、次に保存するとき（名前だけ変えるときも）チェックを求める

### 選び直し・未保存・［保存］が押せないとき

サービスを選び直すと、条件の確認は外れ、URL はそのサービスの既定値に戻る（API 側も同じ規則）。「使わない」を選ぶと選んだサービス・URL・確認を消し、「使わない」で保存すると確認も消える。もう一度選んだときは確認からやり直す。

保存済みの値から変わった行には、行ごとに小さな「未保存」の印を付ける。［キャンセル / アーカイブ / 保存］の行は**本文の下端に留める**（`position: sticky`）。確定のボタンはいつも見えるので、別の「下の［保存］で確定します」は出さない。必須のチェックが足りなくて［保存］が押せないときは、［アーカイブ］の左に「生成AI の条件にチェックすると保存できます」/「ルビティーの条件にチェックすると保存できます」（上にある生成AI を先に）を出し、押すとそのチェックまでスクロールしてフォーカスする。チェックが確認の折り返しの下に隠れていても、なぜ保存できないかが分かる。

### 生徒の画面の見本

**生徒の画面の見本**: フォームの右（1300px 幅で空いている所）に「生徒の画面はこうなります」の小さな見本を出す。見本は**まだ保存していない入力**に合わせてその場で変わる。

- 「コード」「Ruby」: ブロックの絵とコードの絵。生成AI を使うときは、どちらも左下に「AI に相談」の顔（実際の生徒の画面と同じ位置）。使わないときは顔を描かず「生成AI を使わないので、コードタブにも Ruby タブにも『AI に相談』の顔は出ません。」
- 顔のパネル: 生成AI を使うときは、コードの絵の右上に顔のパネルを開いた形で［ルビティーにまかせる］を描く。ルビティーがオフのときは薄く表示し「ルビティーがオフなので、顔のパネルに［ルビティーにまかせる］は出ません。」。ルビティーには専用のボタンが無く顔のパネルからしか使えないので、生成AI を使わずルビティーだけオンのときは「ルビティーは『AI に相談』のパネルから使うので、生成AI を使わないと出ません。」
- CSS と簡単な要素で描く（画像やスクリーンショットは使わない）。生徒の画面の顔やパネルの見た目が変わったら `class-ai-student-preview.jsx` を合わせる
- 幅 1100px 未満の画面では出さない（フォームの説明文だけで足りる）

### 色と文字の大きさ

**色と文字の大きさ**（`class-ai-settings.css`。値はどれもトークン・[`../design-system/tokens.md`](../../design-system/tokens.md)）:

- AI の欄であることは、欄の枠と条件の確認の囲みの紫（`$color-ai-border` / `$color-ai-background`。「AI に相談」と同じ紫）で示す。
- 先生が選ぶ・押すもの（選んだサービスのボタン・スイッチのオン・フォーカスの輪）は、クラス管理の主の色の青（`$color-action`）。文字リンク（「生徒が開くページを変える」「試す」「詳しく」・規約へのリンク）は、どれも条件の確認の淡い紫の地に乗り、`$color-action` では 4.1:1 で小さい文字に要る 4.5:1 に足りないので、濃い青（`$color-action-dark`・4.65:1）にする。紫はヘッダーと AI の印だけにする。
- スイッチのオフは、デザインシステムのスイッチと同じく白いトラックに補助の文字の色の枠とつまみ（`$color-surface` / `$color-text-muted`）。
- 文字は、行の名前・サービスのボタン・確認のチェックが `$font-size-dialog`（13.6px）、説明・条件・リンク・「未保存」の印が `$font-size-small`（12px。［保存］の左の注意書きと同じ）、欄の見出しが `$font-size-medium`（14px）。

### 画面

![生成AI を使わない・ルビティーがオフのとき](../screenshots/0231-class-ai-settings-service.png)

![Gemini とルビティーの両方を確認したとき（未保存・［保存］の行は下に留まる）](../screenshots/0230-class-ai-settings-confirm.png)

![「その他」は URL を最初から入れる](../screenshots/0232-class-ai-settings-other.png)

![ルビティーをオンにしたときの確認（チェック前は保存できない）](../screenshots/0242-class-ai-settings-rubytee-confirm.png)

![確認の仕組みより前にルビティーを有効にしたクラス](../screenshots/0243-class-ai-settings-rubytee-unconfirmed.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-class-ai-settings` | div | クラス設定の「このクラスで使う AI」欄（生成AI とルビティーの 2 行を常に表示） |
| `classroom-class-ai-genai` | div | 「学校の生成AI に相談」の行 |
| `classroom-class-ai-genai-unsaved` | span | 生成AI の行の「未保存」の印（保存済みの値から変わったときだけ） |
| `classroom-class-ai-service-none` / `classroom-class-ai-service-gemini` / `classroom-class-ai-service-chatgpt` / `classroom-class-ai-service-other` | button | 「使わない / Gemini / ChatGPT / その他」（選んでいるものは `aria-pressed="true"`。Claude は出さない） |
| `classroom-class-ai-confirm-panel` | div | 生成AI を選んだときだけ行の下に開く確認（条件・確認チェック・URL） |
| `classroom-class-ai-confirm` | checkbox | 「このクラスは条件を満たしています（必須）」。未チェックだと保存できない。サービスを変えると外れる |
| `classroom-class-ai-url-change` | button | 「生徒が開くページを変える（いまは …）」。必須のチェックと同じ行の右。押すと URL の入力欄を出す（「その他」では出ず、最初から入力欄） |
| `classroom-class-ai-url` | input | 生徒が開くページの URL（Gemini / ChatGPT は既定値入り） |
| `classroom-class-ai-url-error` | span | URL の誤り（空・https 以外・18 歳以上限定サービス）。「試す」と同じ場所に出る |
| `classroom-class-ai-try` | a | 「試す」＋外部リンクのアイコン（新しいタブ。URL が正しいときだけ表示） |
| `classroom-class-ai-rubytee-row` | div | ルビティーの行 |
| `classroom-class-ai-rubytee` | checkbox (`role="switch"`) | ルビティーのオン/オフ（既定オフ） |
| `classroom-class-ai-rubytee-unsaved` | span | ルビティーの行の「未保存」の印 |
| `classroom-class-ai-rubytee-confirm-panel` | div | ルビティーをオンにしたときだけ行の下に開く確認（条件・リンク・確認チェック） |
| `classroom-class-ai-rubytee-conditions-summary` | span | ルビティーの条件の 1 行の要約 |
| `classroom-class-ai-rubytee-conditions-toggle` | button | ［詳しく］/［閉じる］（`aria-expanded`）。条件の箇条書きを開く・畳む |
| `classroom-class-ai-rubytee-conditions` | ul | ルビティーの条件の箇条書き（［詳しく］で開いたときだけ） |
| `classroom-class-ai-rubytee-confirm` | checkbox | 「このクラスは上の条件を満たしています（必須）」。オンなのに未チェックだと保存できない。オフにすると外れる |
| `classroom-class-ai-rubytee-terms` / `classroom-class-ai-rubytee-privacy` | a | 利用規約 / プライバシーポリシー（新しいタブ・外部リンクのアイコン付き） |
| `classroom-class-ai-rubytee-unconfirmed` | p | 確認の仕組みより前に有効にしたクラス（`rubytee.confirmed` が無い）の「まだ確認されていません」 |
| `classroom-class-ai-preview` | aside | 「生徒の画面はこうなります」の見本（幅 1100px 未満では `display: none`） |
| `classroom-class-ai-preview-consult` | span | 見本のコード画面の「AI に相談」の顔（生成AI を使うときだけ） |
| `classroom-class-ai-preview-consult-ruby` | span | 見本の Ruby 画面の「AI に相談」の顔（生成AI を使うときだけ） |
| `classroom-class-ai-preview-consult-off` | p | 生成AI を使わないときの説明 |
| `classroom-class-ai-preview-rubytee` | span | 見本の顔のパネルの［ルビティーにまかせる］（生成AI を使うときだけ。`data-on="true/false"`。オフは薄く表示） |
| `classroom-class-ai-preview-rubytee-off` | p | 生成AI を使い、ルビティーがオフのときの説明 |
| `classroom-class-ai-preview-rubytee-no-genai` | p | 生成AI を使わず、ルビティーがオンのときの説明（ルビティーは顔のパネルから使う） |

## 作品をスマホで見せる

「このクラスで使う AI」の枠の下に、スイッチ［作品をスマホで見せる］の枠がある。はじめは切（この設定より前に作ったクラスも切）。
入にすると、生徒と、生徒の作品を開いた先生の「ファイル」メニューに［作品をスマホで見せる…］が出る。保存は、ほかの項目と同じ［保存］で行い、変えたときだけ API に `playShare: {enabled}` を送る。
切にして保存すると、出ている QR コードと合言葉は、すぐに開けなくなる。もう一度入にしても、前のものは開けない。
生徒の画面にいつ届くか・出したあとの動きは [`docs/play/README.md`](../../play/README.md) の「見せる」。

![「作品をスマホで見せる」を入にしたところ（未保存）](../../play/screenshots/0305-class-settings-1300x600.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-class-play-share` | button (`role="switch"`) | ［作品をスマホで見せる］の入・切 |
| `classroom-class-play-share-unsaved` | span | 「未保存」の印（保存済みの値から変わったときだけ） |
