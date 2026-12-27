# テスト

## data-testid 一覧

Playwright MCP および Selenium integration tests で使用する `data-testid` 属性の完全な一覧です。

> **[画面カタログ](screens/README.md)に移した画面の data-testid は、その画面のファイルにある。** それ以外は、この一覧だけに書く。画面ごとの見た目・文言・操作は [ui-ux.md](ui-ux.md) にあり、そちらには testid を書かない。testid を追加・変更したら、どちらか 1 か所だけを更新する。

> **はじめて開いた端末には、メニューバーの「クラス」が無い。** 生徒は `?classcode=` か参加の記録（`smalruby:classroom`）を入れて開き、先生は設定の「クラス管理...」から入る。
> 入り方の正は [`.claude/rules/scratch-gui/e2e-test.md`](../../.claude/rules/scratch-gui/e2e-test.md) の「教科書にそろえた最初の画面での入り方」。

### フェーズ検出

各フェーズのルート要素に付与されます。現在表示中のフェーズを判定するのに使います。

| data-testid | フェーズ |
|------------|---------|
| `classroom-modal` | モーダル全体 |
| `classroom-phase-teacher-login` | 先生: ログイン (Google / Microsoft) |
| `classroom-phase-teacher-class-list` | 先生: クラス一覧（ログイン後の入口。v2 landing） |
| `classroom-phase-teacher-dashboard` | 先生: 課題ダッシュボード（クラス選択後）。クラスを選んでいないときは「クラスの一覧からクラスを選んでください」と［クラスの一覧へ］（`classroom-teacher-empty-class-list`）を出す |
| `classroom-phase-teacher-create` | 先生: 課題作成 |
| `classroom-phase-teacher-detail` | 先生: 課題詳細 |
| `classroom-phase-teacher-google-courses` | 先生: GC コース一覧 |
| `classroom-phase-teacher-post-assignment` | 先生: 課題配信 |
| `classroom-phase-student-join` | 生徒: 参加コード入力 |
| `classroom-phase-student-seat` | 生徒: 席番号選択 |
| `classroom-phase-student-joined` | 生徒: 参加完了 |
| `classroom-phase-student-status` | 生徒: ステータス |
| `classroom-phase-submit-confirm` | 生徒: 提出確認 |
| `classroom-phase-submit-done` | 生徒: 提出できました |

### 課題詳細 (先生)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `classroom-detail-assignment-name` | input[type=text] | 課題名（1 行・blur / Enter で保存） |
| `classroom-detail-lesson-date-undecided` | div | 授業日が未定の課題の「授業日 未定 ［今日にする］ 日付を選ぶ [日付]」の行（左ペインの上・#3470）。保存期限の切れた課題には出ない（#4194） |
| `classroom-detail-lesson-date-today` | button | ［今日にする］（1 回で今日を授業日にする） |
| `classroom-detail-lesson-date-input` | input[type=date] | 「日付を選ぶ」の欄（選ぶとその日を授業日にする） |
| `classroom-detail-assignment-name-save-hint` | div | 課題名の欄の下の「Enter か欄の外をクリックで保存」（欄にカーソルがある間だけ） |
| `classroom-detail-assignment-name-saved` | span | 課題名の欄の横の「✓ 保存しました」（`role="status"`・保存後 2 秒ほど） |
| `classroom-detail-assignment-name-save-error` | span | 課題名の欄の横の赤い「保存できませんでした」（`role="alert"`・保存に失敗したとき） |
| `classroom-detail-two-pane` | div | 課題詳細の「✕ ＋ 課題名」の行より下（左の列と右の列）。［説明］のタブではこの枠 1 本だけがスクロールする（#3434） |
| `classroom-detail-expires-at` | div | 保存期限（ふだんは灰色。残り 7 日以内は `classroom-retention-banner` を含む。`data-expiry="near"`（残り 7 日以内）/ `"expired"`（期限切れ）） |
| `classroom-detail-project` | button | タブの行の右の［⛶ 映す］（tablist の外）。`classroom-projection` を開く |
| `classroom-detail-more-menu` | button | タブの行の右端の⋮（tablist の外。一覧は `classroom-detail-more-menu-list`） |
| `classroom-download-progress` | span | ⋮の左の全作品ダウンロードの進み具合（`n/m`・ダウンロード中のみ） |
| `classroom-tab-members` | button | 「メンバー」タブ（凡例 + 人数 + 更新 + 座席グリッド） |
| `classroom-view-assignment` | a | 「課題を確認」（配信済みのとき・新しいタブ。生徒のステータス画面にもある） |
| `classroom-detail-join-code` | div | 参加コード |
| `classroom-detail-expand-code` | button | 参加コードの横の［⛶ 全画面］。［⛶ 映す］と同じ `classroom-projection` を開く |
| `classroom-members-grid` | div | 座席グリッド |
| `classroom-seat-color-legend` | div | 座席の色の凡例（空席・参加済み・提出済み ✓・返却済み ↩。状態アイコンの凡例より前） |
| `classroom-seat-color-legend-{kind}` | span | 凡例の 1 項目（`kind` = `empty` / `joined` / `submitted` / `returned`） |
| `classroom-status-legend` | div | 状態アイコンの凡例（各項目 `classroom-status-legend-{status}`） |
| `classroom-status-icons` | span | 1 セル内の着席系 + 提出系アイコンのまとまり |
| `classroom-status-icon-{status}` | span[role=img] | 状態アイコン（`data-status` と `aria-label` を持つ。status は `seated` / `notSeated` / `notJoined` / `submitted` / `notSubmitted` / `returned` / `kickRequested` / `occupied`） |
| `classroom-members-count` | span | メンバー数 |
| `classroom-delete-classroom` | button (menuitem) | ⋮の「課題をアーカイブ」（歴史的経緯で testid は delete のまま。soft-delete・復元可能） |
| `classroom-delete-confirm` | button | アーカイブ確認 |
| `classroom-delete-cancel` | button | アーカイブキャンセル |
| `classroom-detail-footer` | div | 左の列の下の帯の枠（アーカイブの確認・エラー）。確認を出すと、この枠を見えるところまでスクロールする（中の確認の箱は伸びるアニメーションをするので、箱ではなく枠に合わせる・#3465） |
| `classroom-download-all` | button (menuitem) | ⋮の「全作品ダウンロード」 |

### メンバー詳細パネル (先生)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `classroom-member-detail` | div | 詳細パネル |
| `classroom-member-detail-name` | span | ニックネーム |
| `classroom-member-detail-seat` | span | 出席番号 |
| `classroom-member-detail-seated` | span | 着席状態（着席中 / 未着席アイコン付き） |
| `classroom-member-detail-not-submitted` | span | 未提出表示（提出が無いときのみ） |
| `classroom-member-detail-submitted` | span | 提出状態 |
| `classroom-member-detail-thumbnail` | img | サムネイル |
| `classroom-member-detail-image-index` | span | 画像インデックス |
| `classroom-member-detail-prev` | button | 前の画像 |
| `classroom-member-detail-next` | button | 次の画像 |
| `classroom-member-detail-open` | button | スモウルビーで開く（副ボタン）。作品を開くとクラス管理を閉じる（隠して残す）。返却していないコメントは消えないので確かめない。エディタに保存していない変更があれば `classroom-teacher-open-work-confirm-box` を先に出す |
| `classroom-member-detail-return` | button | 返却（選んだ席の詳細の主ボタン） |
| `classroom-member-detail-comment-label` | label | コメント欄の上のラベル「生徒へのコメント（返却で届きます）」 |
| `classroom-member-detail-comment` | textarea | コメント入力。下書きは課題と席ごとにクラス管理（container）が持ち、作品を開いても・席を移っても残る |
| `classroom-member-detail-hide-from-peers` | input (checkbox) | 他の生徒に見せない（提出があるときだけ・切り替えで即保存・Issue #1208） |
| `classroom-member-more-menu` | button | メンバー詳細の見出しの右端の ⋮（開くと `classroom-member-more-menu-list`） |
| `classroom-member-remove` | button | ⋮ の中の「退室させる」。押すと確認を開く（すぐには退室させない） |
| `classroom-member-remove-confirm-box` | div | 「退室させますか？」の確認（見出しの下・淡いオレンジ） |
| `classroom-member-remove-confirm-message` | p | 「出席番号 N の生徒を課題から退室させますか？（作品は残ります）」 |
| `classroom-member-remove-cancel` | button | 確認の［キャンセル］ |
| `classroom-member-remove-confirm` | button | 確認の［退室させる］（主ボタン。押すとメンバーを退室させる） |

### 生徒: 課題の一覧とストリーム


| data-testid | 要素 | 説明 |
|------------|------|------|
| `student-class-assignments` | div | 生徒の課題の一覧（EPIC #2704）。帯の ③ は「課題を選ぶ」 |
| `class-assignments-today` / `class-assignments-today-open` / `class-assignments-today-current` / `class-assignments-today-date` | div / button / span / span | 今日の課題の帯・［この課題に取り組む］・「いま取り組んでいます」・帯の授業日（授業日が今日でないときだけ） |
| `class-assignments-list` | div | 一覧の枠（この中だけスクロール） |
| `class-assignment-row-{classroomId}` | button | 一覧の行。いま開いている課題は `data-current="true"` で押せない |
| `class-assignments-past-toggle` / `class-assignments-past` | button / div | 今日の課題の帯の下の「これまでの課題（N）」（`aria-expanded`。最初は閉じている）・開いたときの中身 |
| `class-assignments-later-toggle` / `class-assignments-later` | button / div | 一覧のいちばん下の「これからの課題（N）」（`aria-expanded`。最初は閉じている）・開いたときの中身 |
| `class-assignment-status` | span | 状態の札。`data-status` = `todo` / `inProgress` / `submitted` / `returned` |
| `class-assignments-legend` / `class-assignments-back` | div / button | 凡例（これまで・これからのどちらかを開いているときだけ）・［もどる］ |
| `class-assignments-notice` / `class-assignments-error` | div | 1 行のお知らせ（席が無い・先生が席を用意しなかった）・エラー |
| `class-assignments-kick-pending` | div | 移る先の席を待っている 1 行の案内。1 分たつと「手をあげて、先生を呼んでください。…」に変わる |
| `class-assignments-kick-stop` | button | 「待つのをやめる」（依頼を取り消し、いまの課題に残る） |
| `class-assignments-expired` | div | いまの課題の保存期限が切れたことを知らせる 1 行（応答の `currentExpired`。「いまの課題「〜」は保存期限が過ぎました。ほかの課題を選んでください。」） |
| `class-assignment-switch-confirm` | div | 移る前の確認 |
| `class-assignment-switch-confirm-body` | p | 移る前の確認の説明。いまの課題が未提出なら「まだ提出していません」、提出済み・返却済みなら「提出したあとに変えたところをまだ提出していません」、保存期限が切れていれば「提出できません。…［ファイル］→［コンピューターに保存する］で保存してください」（スマホの画面では［ファイル］→［名前をつけて保存...］） |
| `class-assignment-switch-cancel` / `class-assignment-switch-without-submit` / `class-assignment-submit-then-switch` | button | ［やめる］［提出しないで移る］［提出してから移る］ |
| `class-assignment-switch-move` | button | いまの課題の保存期限が切れているときの主ボタン［移る］（［提出しないで移る］［提出してから移る］の代わり） |
| `classroom-open-class-assignments` | button | 小さなリンク「課題の一覧」。おかえりなさい・参加完了・ストリーム・参加した直後と移った直後の課題パネルの、主ボタンの下の導線の行の左 |
| `classroom-stream-meta` | div | クラスのストリーム（#3810）のクラスと出席番号の行（今日の課題がいま開いている課題でないとき） |
| `classroom-stream-today` / `classroom-stream-today-name` / `classroom-stream-today-start` | div / div / button | 今日の課題の大きなカード・課題名・［はじめる］（今日の課題へ移る） |
| `classroom-stream-today-head` | span | 今日の課題がいま開いている課題のとき、おかえりなさいの見出し・参加完了のクラスの行に添える札（新しい課題 / 前回のつづき） |
| `classroom-stream-today-kind` | span | 札「新しい課題」/「前回のつづき」（`data-kind` が `new` / `continue`） |
| `classroom-stream-previous` / `classroom-stream-previous-name` / `classroom-stream-previous-submit` | div / span / button | 「前回」の 1 行・課題名・文字リンク「前回の作品を出す」（状態の札は `class-assignment-status`。その席で前回に取り組んだ記録が無ければ行ごと出ない） |
| `classroom-stream-current` / `classroom-stream-current-name` / `classroom-stream-current-continue` / `classroom-stream-current-submit` | div / span / button / button | ストリーム（おかえりなさい・参加の完了・課題パネル）の「いまの課題」の 1 行（いま開いている課題が今日の課題でも前回でもないとき）・課題名・文字リンク「このまま つづける」か「レッスンを続ける」・「この作品を出す」（状態の札は `class-assignment-status`） |
| `classroom-stream-wrong-seat` | button | おかえりなさいのストリームの「出席番号がちがう」 |

### 生徒: 参加

| data-testid | 要素 | 説明 |
|------------|------|------|
| `classroom-join-code-input` | input | 参加コード入力（見えるラベル「参加コード（先生が見せている 6 文字）」が付く） |
| `classroom-join-submit` | button | 参加コード送信（主ボタン「次へ」） |
| `classroom-join-history` | select | これまでに参加したクラス・課題の参加コード（あるときだけ。見えるラベル「前に参加した課題」が付く） |
| `classroom-join-hint` | div | ヒント（参加コードは先生が黒板や画面に出している） |
| `classroom-join-teacher-hint` | div | ヒントの下の先生向けの小さな案内「あなたは先生ですか？…」 |
| `classroom-teacher-link` | button | 先生向けの「クラス管理を開く」。生徒の「クラス」を閉じて先生のクラス管理を開く |

### 生徒: ステータス（おかえりなさい）

参加中にクラスの画面を開いたとき（同じクラスに入り直したときもふくむ）の画面。主ボタンは 1 つ（`classroom-status-continue`、レッスンの課題のとちゅうは `classroom-continue-lesson-button`）。提出のボタンは無い（メニューバーの `classroom-menu-submit` から）。

| data-testid | 要素 | 説明 |
|------------|------|------|
| `classroom-status-title` | div | 見出し「おかえりなさい」 |
| `classroom-status-info` | div | 1 行の情報（クラス ・ 出席番号 ・ 課題 ・ 提出状況 ・ ↻）。長いクラス名・課題名は「…」で切る |
| `classroom-status-class-name` | span | クラス（学級）名（`title` に全体） |
| `classroom-status-seat-number` | span | 「出席番号03」（0埋め2桁） |
| `classroom-status-assignment` | span | 課題名（`title` に全体） |
| `classroom-submit-status` | span | 提出状況（未提出 / ✓ 提出済み (時刻) / ↩ 返却済み (時刻)）。作品を提出しないレッスンの課題では出さない |
| `classroom-student-refresh` | button | 更新 (↻)。`aria-label` / `title` は「読み込み直す」 |
| `classroom-status-teacher-comment` | div | 先生からのコメントの吹き出し（「先生から」の見出しとアイコン。返却済みのときだけ） |
| `classroom-previous-comment` / `classroom-previous-comment-text` | div | 参加した直後の、前回の課題で先生から届いたコメントの吹き出し / その本文 |
| `classroom-status-continue` | button | 主ボタン「つづける」（何も読み込まずに閉じる。説明の行は `classroom-status-continue-note`）。レッスンの課題では、作品も提出する課題で条件を満たしたあとだけ |
| `classroom-status-continue-current` | button | 主ボタン「この課題で出した作品から続ける」（リロードしたあと、作品が新しい作品のまま・この課題で出した作品がある・このタブでまだ読み込んでいないときだけ。`classroom-status-continue` の代わりに出す）。押すとその提出物を読み込んで閉じる（確認は出さない） |
| `classroom-status-start-starter` | button | 主ボタン「スターターから始める」（リロードしたあと、作品が新しい作品のまま・未提出・課題にスターターがあるときだけ。`classroom-status-continue` の代わりに出す）。押すとスターターを読み込んで閉じる |
| `classroom-status-continue-as-is` | button | 小さなリンク「このまま つづける」（`classroom-status-continue-current` か `classroom-status-start-starter` を出すときだけ）。何も読み込まずに閉じる |
| `classroom-view-assignment-button` | button | 小さなリンク「課題を見る」（hasAssignment 時のみ） |
| `classroom-peer-view-button` | button | 小さなリンク「みんなの作品を見る」（他者参照が有効なとき。押すとモーダルを閉じてパネルを開く） |
| `classroom-peer-view-locked` | span | 「提出すると見られます」（`自分が提出したら` で未提出のとき。リンクの代わりの押せない文字） |
| `classroom-status-wrong-seat` | button | 小さなリンク「出席番号がちがう」（いまの席を空けて同じ課題の番号選びへ。空けた番号は前回の番号として残さない） |
| `classroom-status-reload-toggle` | button | 小さなリンク「作品を読み込み直す ▾」（読み込めるものが 1 つ以上あるときだけ。`aria-expanded`） |
| `classroom-status-reload-options` | div | 開いたときに並ぶリンクのまとまり（同じ行に並ぶ） |
| `classroom-status-reload-{kind}` | button | 読み込めるもの（`kind` = `current` この課題で出した作品 / `previous` 前回の作品 / `starter` スターター。この順）。押すとその作品を開いてモーダルを閉じる（編集中は confirm） |
| `classroom-leave` | button | 小さなリンク「クラスから出る」（導線の行の右端。押すと確認。おかえりなさいと、今日の課題のカードが出るストリームの画面に出る） |
| `classroom-leave-dialog` | div (`role="alertdialog"`) | 確認「クラスから出ますか？ 出ても、提出した作品は残ります。」（主ボタンとリンクの代わりに出る。名前は質問の文（`aria-labelledby`）。開くとフォーカスは `classroom-leave-confirm`、Esc は確認だけを閉じる） |
| `classroom-leave-confirm` | button | 確認の主ボタン「出る」（→ student-join） |
| `classroom-leave-cancel` | button | 確認の小さなリンク「やめる」 |

1300×600 の収まりは `tools/playwright-verify/verify-classroom-viewport.mjs` が、返却のコメントと長い名前の状態・「作品を読み込み直す」を開いた状態・「クラスから出る」の確認・提出済み・リロードしたあとの「この課題で出した作品から続ける」・リロードしたあとの「スターターから始める」（未提出・スターターあり）・レッスンの課題（「作品を読み込み直す」を開いた状態）で測る（`LOCALE=ja-Hira` でひらがなでも測れる）。

### 強制退室通知 / 退室リクエスト (Issue #692)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `classroom-seat-kick-request-{seatNumber}` | span | 先生の課題詳細の座席グリッドに表示する退室依頼アイコン（`classroom-status-icon-kickRequested`）のバッジ |
| `classroom-member-kick-request-panel` | div | 先生メンバー詳細パネルに表示される依頼一覧 |
| `classroom-kick-request-row-{requestId}` | div | 1 リクエストの行 |
| `classroom-kick-request-approve-{requestId}` | button | 「席を用意する」（kick + リクエスト削除）。色はお知らせ・状況のパネルの［席を用意する］と同じ濃いオレンジ（`$color-attention-action`）。確認を挟まずに退室させる |
| `classroom-kick-request-reject-{requestId}` | button | 「ことわる」（リクエストのみ削除）|

## Playwright MCP でのテスト

### 基本的なテスト URL

```
http://localhost:8601?no_beforeunload=1
```

### devlogin でのテスト（stg 環境）

```
http://localhost:8601?no_beforeunload=1&devlogin=<DEV_BYPASS_TOKEN>
```

`devlogin=<DEV_BYPASS_TOKEN>` を指定すると、Google ログインをバイパスして `DEV_BYPASS_TOKEN` で先生としてログインできます（stg/ローカル環境のみ）。先生ダッシュボードへは「⚙ 設定 → クラス管理」からアクセスしてください。

- **URL からは消える**: エディタは `devlogin` を読み取った直後に、アドレスバーの URL からこのパラメータだけを取り除きます（`history.replaceState`。ほかのパラメータとハッシュは残る）。スクリーンショット・履歴・共有した URL に値が写らないようにするためです。値はページを開いている間だけメモリに残り、保存されないので、**再読み込みするとログインは外れます**。もう一度 `?devlogin=` を付けて開いてください。
- **値を書かない**: トークンの値を PR / Issue のコメント・PR 本文・コミット（コード・テスト・メッセージ）・スクリーンショットの説明に書かないでください。手順は `?devlogin=<DEV_BYPASS_TOKEN>` / `Authorization: Bearer <DEV_BYPASS_TOKEN>` のように**キー名で**書き、値は `.env` から読みます。テストにはダミーの値を使います。
- **コミット前と CI で止まる**: 追跡ファイルに `DEV_BYPASS_TOKEN` の値（16 文字以上）が入っていると（`DEV_BYPASS_TOKEN=<値>` の形も、Playwright スクリプトや docs の手順に書いた `?devlogin=<値>` の URL の形も）、コミット前の検査（`.githooks/pre-commit`）と `npm run lint`（CI）が失敗します（`scripts/check-dev-bypass-token.mjs`）。空の値（`.env.example`）や `<DEV_BYPASS_TOKEN>` / `${DEV_BYPASS_TOKEN}` のようなプレースホルダー、`?devlogin=1` のような短いダミーは通ります。autopilot が GitHub に書くエラー文も `sanitizeForSurface` が `DEV_BYPASS_TOKEN=` / `devlogin=` / `Bearer` の値を伏せます。

### tools/playwright-verify/ の手動 E2E スクリプト

クラス管理を絡めた end-to-end の動作確認は [`tools/playwright-verify/`](../../tools/playwright-verify/README.md) にあるスクリプトで自動化されています（CI には組み込まれていません。手動で `node ...` で実行）。

代表例: `tools/playwright-verify/mesh-v2-classroom-binding.mjs` は教師タブで devlogin → クラスを作成 → 課題ボードで課題を作成 → 課題管理ボードの行をクリックして課題を選択、生徒タブで `?classcode=` 経由参加 という 2 タブのフローを自動で回し、Mesh v2 ドメインが課題の参加コードに揃うことを確認します。

スクリプトを書く際の落とし穴と対処は `tools/playwright-verify/README.md` を参照してください（ログインバイパスの方法、Redux store の取り出し方、tutorial overlay の dismiss 等）。

#### 生徒の参加から提出までの通し（stg・ブランチプレビュー）

生徒の画面（参加 → 番号 → はじめる → つくる → 提出・入り直し・共用の PC・使われている番号）を、stg の API で先生 1・生徒 3 の通しで確かめるのが `tools/playwright-verify/verify-classroom-student-flow-e2e.mjs` です。

```bash
# 確かめるブランチのプレビュー（stg の API を見る）がブランチの先頭から作られていることを先に確かめる
git ls-remote origin refs/heads/<branch>          # PR の preview-deploy のコメント・CI の run と見比べる
cd tools/playwright-verify
BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-student-flow-e2e.mjs
```

- 前提: `.env` の `DEV_BYPASS_TOKEN`（スクリプトが読み、ログに出さない）。headless・同梱の chromium で動く（Playwright MCP は使わない）。
- 見るもの: 各画面の帯の段・主ボタンが 1 つ・1300×600 でページとクラスの画面がスクロールしないこと、メニューバーの「提出する」→「提出済み ✓」→「返却済み ✓」、始め方の主ボタン（いまのまま・前回・スターター・レッスン）、前回の番号・席を待つ画面と先生の［席を用意する］・待つのをやめる、クラスから出る、出席番号がちがう、en / ja-Hira、スマホのドロワー。
- 片付け: 作ったクラス（「段2.5検証-」）と課題はアーカイブする。途中で落ちて残ったクラスも次の実行で片付く。
- 結果は `tmp/verify-classroom-student-flow-e2e/results.json`（手順ごとの PASS / FAIL と測った値）とスクショ。
- docs のスクリーンショット（0301〜0346 と、クラスの課題を選ぶ 0367〜0372 の生徒の画面）は API をスタブするスクリプトで撮る: `DOCS_SHOTS=1 node verify-classroom-viewport.mjs`（番号選び・参加完了・課題パネル・おかえりなさい・課題の一覧）と `DOCS_SHOTS=1 node verify-classroom-menu-submit.mjs`（メニューバー・提出確認・提出できました・提出サムネイルの事前設定）。`BASE` にはプレビューの URL も使える。

別の Chromebook で始める流れ（席を待つ・先生が席を用意する）だけなら、`verify-classroom-seat-takeover.mjs` が受け入れ基準の番号つきで 2 分ほどで確かめます。

#### 提出・保存期限・期限切れを AI の回で確かめる（stg・devcontainer の中）

stg はテストだけに使う。AI・autopilot の worker は、確認のために stg のクラス・課題・提出を自由に作る・変える・消してよい
（`.claude/rules/host-handoff.md` の「方針」）。リリース確認の AI の回でも、次の 3 つを人間の回へ回さずに確かめる。

- **提出**: 作品・サムネイル・スクリーンショットは、ブラウザが stg の API の署名付き URL で S3 に直接置く
  （宛先は `smalruby-classroom-submissions-stg.s3.ap-northeast-1.amazonaws.com`）。この名前は外への通信の許可の一覧
  （`.devcontainer/proxy/allowlist.txt`）にある。一覧を変えたあとは、人間がホスト用の clone の `bin/devc up` で反映するまで通らない。
  通らないときは、ホストのプロキシの拒否のログ（`.devcontainer/README.md` の「外へ出られないネットワークとプロキシ」）で、弾かれた名前を見てもらう。
  反映したかは `BASE=https://preview.smalruby.app/<slug>/ node tools/playwright-verify/verify-stg-s3-uploads.mjs` で確かめられる
  （一覧にある stg の S3 の名前すべてに届くかと、不具合の報告の添付が S3 に置けて読み戻せるかを見る）。提出そのものは
  `verify-classroom-student-flow-e2e.mjs`（下の「生徒の参加から提出までの通し」）で見る。
- **保存期限**（残り 7 日以内の赤い表示）と **期限切れ**: 課題の TTL は作った日から `CLASSROOM_TTL_DAYS`（365 日）で決まり、
  API からは短くできない。そこで、**Playwright の応答の書きかえ**（`page.route` で stg の API の応答の JSON を書きかえる）で作る。
  - 保存期限: 先生の課題の一覧・課題の詳細の応答の `expiresAt` を、いまから 3 日後に書きかえる。
    `classroom-detail-expires-at` の中の `classroom-retention-banner`、`classroom-board-retention-card` の `data-urgent="true"`、
    `classroom-board-expiry-mark-{classroomId}` が出ることを見る。
  - 期限切れ（生徒）: `GET /classrooms/{id}/class-assignments` の応答の `currentExpired` を `true` にし、期限内の課題へ移れることを見る。
    行が消えたあとの形は、`POST /classrooms/verify-session` の応答を 401 にして見る。
  - 書きかえるのは見せ方の確認だけ。stg の API を本当に通す確認（提出・一覧）は書きかえずに流す。
- **採らない案**: DynamoDB の行（`ttl`）を直接書きかえる。コンテナには AWS の認証を置かない（`.claude/rules/host-handoff.md` の「コンテナとホストの役割」）。
  TTL を短くして作る API を足すときは、infra の変更なので別の Issue（🧱 infra）にする。

### data-testid を使ったテスト例

```javascript
// フェーズの確認
await page.getByTestId('classroom-phase-student-join').waitFor();

// ボタンクリック
await page.getByTestId('classroom-join-submit').click();

// テキスト入力
await page.getByTestId('classroom-join-code-input').fill('ABC123');

// テキスト取得
const className = await page.getByTestId('classroom-status-class-name').textContent();

// data-testid 経由の JavaScript クリック
await page.evaluate(() => {
    document.querySelector('[data-testid="classroom-menu-button"]').click();
});
```

---

## 結合テスト (infra)

### 実行方法

```bash
# 認証なしテスト（バリデーション、CORS等）
docker compose run --rm -w /app/infra/smalruby-classroom infra npm run test:integration

# 教師フロー含む全テスト（DEV_BYPASS_TOKEN を使用）
docker compose run --rm -w /app/infra/smalruby-classroom -e GOOGLE_ID_TOKEN=<DEV_BYPASS_TOKEN> infra npm run test:integration
```

`DEV_BYPASS_TOKEN` は `infra/smalruby-classroom/.env.stg` に記載されています。
