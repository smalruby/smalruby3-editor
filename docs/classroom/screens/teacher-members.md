# 先生: 課題の詳細と［メンバー］（`teacher-detail`）

- **前の画面**: [［授業］](teacher-classwork.md)の［課題を開く］。✕ で戻る
- **次の画面**: [課題の説明](teacher-assignment-description.md)・[レッスンの進み具合](teacher-lesson-progress.md)・[映す画面](teacher-projection.md)・[Google Classroom に配信](teacher-post-assignment.md)
- **部品**: `teacher-class-detail.jsx`・`teacher-assignment-name.jsx`（課題名）・`teacher-detail-notices.jsx`（下の 1 段）・`teacher-detail-menu.jsx`（⋮）・`teacher-member-detail.jsx`・`teacher-work-list.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-assignment-detail.mjs`・`verify-classroom-status-icons.mjs`（0205・0206）・
  `verify-classroom-undoable-actions.mjs`（0208・0223・0258）・`verify-classroom-return.mjs`（0404〜0406）・`verify-classroom-work-list.mjs`（0419・0420）・`verify-classroom-board-expiry.mjs`（0281）。0262 は、撮るスクリプトが無い

1 つの課題（1 授業）の参加状況と提出を管理する画面。クラス名と課題名はヘッダーの「クラス管理 › {クラス名} › {課題名}」に出す（本文の上にクラス名の見出しは置かない）。本文のいちばん上は 1 行（✕・課題名・タブ・参加コード・［⛶ 全画面で映す］・⋮）で、✕ で［授業］へ戻る（[画面の組み立て](common-teacher.md#画面の組み立て)）。

![課題詳細 — メンバータブ](../screenshots/0204-teacher-detail.png)

課題詳細はタブ切替（「メンバー」がデフォルト = 出席・提出の座席グリッド、「説明」= 課題編集フォーム + 生徒視点プレビュー。新しく作った課題をはじめてひらいたときだけ「説明」が先）。共同管理者は**クラス設定（クラス一覧）**に移動した。まれな操作は、上の行の右端の ⋮。

| 要素 | テキスト | 操作 |
|------|---------|------|
| メンバータブ | 「メンバー」 | 凡例 + 人数 + 更新 + 座席グリッド（表示中のみ 30 秒ごとに読み直す・既定） |
| 説明タブ | 「説明」 | 課題編集フォーム + 右ペインの生徒視点プレビュー（作成直後の初回のみ既定） |

課題を切り替えるとメンバータブに戻る。

## 上の 1 行と、要るときだけの 1 段

- **上の 1 行**: 左から ✕・課題名・タブ・参加コード・［⛶ 全画面で映す］・⋮。どのタブでも同じ。［説明］のタブでは、⋮ の左に［課題を保存］も出て、いつも見える。
  長い課題名は「…」で切れ、参加コードは切れない。1023px 以下では、タブと［課題を保存］を次の行に置く。
- **下の 1 段**: いま先生に関係することだけを、次の順で出す。何も無ければ、段ごと出さない。
  1. 保存期限（残り 7 日以内・切れたあと）
  2. 配信の失敗（やり直す操作も。「できたか分からない」「ほかの画面で変わった」も）
  3. ［課題を配信］（Google Classroom とつないだクラスで、まだ配信していないとき。配信の返事を待つあいだは出さない。配信できない理由と［自分も…先生です（確認する）］も）
  4. みんなの課題に共有するおすすめ
- 段は **2 段にしない**。前から入るだけ出し、残りは［ほか N 件］にまとめる（押すと下に開く。Esc で閉じて、ボタンへフォーカスを戻す）。
  1 つめも入りきらないときは「…」で切り、［全部読む］を出す。段は閉じられない（直すと消える）。
- **⋮**: 授業日（未定のとき）・［今日の課題にして配信する］・配信中と配信ずみの様子・［Google Classroom で確認する］・招待リンクと参加コードのコピー・ふだんの保存期限・
  進み具合の CSV（［進み具合］のタブのとき）・全作品ダウンロード・アーカイブ。コピーの 2 つは、押しても ⋮ を閉じずに「✓ コピーしました」（できなければ「コピーできませんでした」）と 2 秒ほど出す。
  ダウンロードの進み具合・アーカイブの確かめ・エラーの文は、⋮ が閉じても見える所に出す。

| 要素 | テキスト例 | 操作 |
|------|----------|------|
| 課題名 | 「ねこを動かそう」 | 見出しの形の入力欄（重ねる・押すと枠が出る）。欄から離れる（blur）か Enter で保存、Esc で元の名前に戻す。空のまま離れても元の名前に戻る。カーソルがある間だけ、欄の下に灰色の小さな字で「Enter か欄の外をクリックで保存」。保存できたら欄の横に「✓ 保存しました」を 2 秒ほど、失敗したら赤で「保存できませんでした」（次に入力すると消える）。名前が変わっていないときは何も出さない |
| 課題配信ボタン | 「課題を配信」 | → teacher-post-assignment。つないだクラスで**未配信のとき**、下の 1 段に表示 |
| 共有できない理由 | 「このクラスの Google Classroom は ◯◯ 先生が連携しています。…」 | 連携した先生以外に表示（配信ボタンは `disabled`） |
| GC 教師の確認ボタン | 「自分もこの Google Classroom のクラスの先生です（確認する）」 | 上の理由表示の中。押すと同意を求めて判定し、GC 教師なら共有が解禁される |
| Google Classroom で開くリンク | 「Google Classroom で確認する」 | 配信済みのとき ⋮ の中に表示（新しいタブ） |
| 参加コード表示 | 「参加コード: 3cexm5」 | 上の 1 行に表示。コピーは ⋮ |
| 保存期限 | 「保存期限: 2026/4/6」 | 自動削除の期日（TTL）。ふだんは ⋮ の中に小さく出す。**残り 7 日以内**のときだけ下の 1 段に赤い警告（`classroom-retention-banner`）と「全作品ダウンロード」が出る（R4・課題一覧の行と同じ扱い・下図）。**期限が切れた課題**は赤にせず、課題のボードの開いた中と同じ灰色の地（`$color-expired-background`）・文字（`$color-expired-text`）と砂時計の 1 行で「保存期限切れ（2026/4/6）。まもなく自動で削除されます。」と出す（末尾の「ダウンロードして保存してください。」は、残り 7 日以内の警告と同じく、枠の幅が 900px 以下では省く。1300 幅の課題詳細では省かれる。過ぎた日付を「期限を過ぎると」の未来の形で書かない。太字にしない）。［全作品ダウンロード］は残す（行が消えるまでは提出の一覧を読めるため）。ボタンの hover はボードの開いた中と同じ（近いときは淡い赤、切れたときは `$color-expired-background`）。日付は利用者の言葉の書式（`intl`）で出す |
| ［⛶ 全画面で映す］ | ⛶ アイコン + 「全画面で映す」 | 参加コードの右。[映す画面](teacher-projection.md) を開く。閉じると、元のタブとこのボタンに戻る |
| ⋮ メニュー | ⋮ | 上の 1 行の右端（tablist の外）。中身は上のとおり。ダウンロード中は ⋮ の左に進み具合「n/m」 |

課題名の欄にカーソルがある間だけ、欄の下に保存のしかたを出します（「名前を変える」のような押せそうなラベルは置きません）。保存できたら欄の横に「✓ 保存しました」を 2 秒ほど出します。

![課題名の欄にカーソルがあるとき](../screenshots/0240-detail-assignment-name-focused.png)

![課題名を保存したとき](../screenshots/0241-detail-assignment-name-saved.png)

![課題詳細の保存期限（残り 7 日以内）](../screenshots/0214-detail-retention-banner.png)

![課題詳細の保存期限（期限切れ。灰色の地と砂時計の 1 行）](../screenshots/0281-detail-expired-retention.png)

![課題詳細の⋮ メニュー](../screenshots/0227-detail-more-menu.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-detail-assignment-name` | input[type=text] | 課題名（1 行・blur / Enter で保存） |
| `classroom-detail-lesson-date-undecided` | div | 授業日が未定の課題の「授業日 未定 ［今日にする］ 日付を選ぶ [日付]」（⋮ の中・#3470）。保存期限の切れた課題には出ない（#4194） |
| `classroom-detail-lesson-date-today` | button | ［今日にする］（1 回で今日を授業日にする） |
| `classroom-detail-lesson-date-input` | input[type=date] | 「日付を選ぶ」の欄（選ぶとその日を授業日にする） |
| `classroom-detail-make-today` | button | ［今日の課題にして配信する］（配信しないときは［今日の課題にする］）。確かめずに、[ストリームと同じこと](teacher-class-stream.md#決めると起きること)を行い、[配信の様子](teacher-class-stream.md#配信の様子)は ⋮ の中に出す（失敗は下の 1 段）。［今日にする］と日付の欄は、授業日だけを変える。もう今日の課題で授業日も今日のとき・保存期限の切れた課題・［進み具合］のタブでは出さない |
| `classroom-detail-assignment-name-save-hint` | div | 課題名の欄の下の「Enter か欄の外をクリックで保存」（欄にカーソルがある間だけ） |
| `classroom-detail-assignment-name-saved` | span | 課題名の欄の横の「✓ 保存しました」（`role="status"`・保存後 2 秒ほど） |
| `classroom-detail-assignment-name-save-error` | span | 課題名の欄の横の赤い「保存できませんでした」（`role="alert"`・保存に失敗したとき） |
| `classroom-detail-two-pane` | div | 課題詳細の「✕ ＋ 課題名」の行より下（左の列と右の列）。［説明］のタブではこの枠 1 本だけがスクロールする（#3434） |
| `classroom-detail-expires-at` | div | 保存期限（ふだんは ⋮ の中。残り 7 日以内と期限切れは下の 1 段に出し、`classroom-retention-banner` を含む。`data-expiry="near"`（残り 7 日以内）/ `"expired"`（期限切れ）） |
| `classroom-detail-notices` | div | 下の 1 段。知らせが無ければ出ない。1 件ずつの枠は `data-notice`（`retention` / `postProblem` / `post` / `share`） |
| `classroom-detail-notices-row` | div | 段の中で、知らせを並べる行 |
| `classroom-detail-notices-more` | button | ［ほか N 件］（1 つめが切れているときは［全部読む］） |
| `classroom-detail-notices-panel` | div | ［ほか N 件］で開く、残りの知らせ |
| `classroom-detail-notices-full` | div | 開いた中の、切れていた 1 つめの全文 |
| `classroom-detail-post-notice` | div | 下の 1 段の［課題を配信］の知らせ |
| `classroom-detail-copy-link` | button (menuitem) | ⋮ の「招待リンクをコピー」 |
| `classroom-detail-copy-code` | button (menuitem) | ⋮ の「参加コードをコピー」 |
| `classroom-detail-project` | button | 参加コードの右の［⛶ 全画面で映す］（tablist の外）。`classroom-projection` を開く |
| `classroom-detail-more-menu` | button | 上の 1 行の右端の⋮（tablist の外。一覧は `classroom-detail-more-menu-list`） |
| `classroom-download-progress` | span | ⋮の左の全作品ダウンロードの進み具合（`n/m`・ダウンロード中のみ） |
| `classroom-tab-members` | button | 「メンバー」タブ（凡例 + 人数 + 更新 + 座席グリッド） |
| `classroom-view-assignment` | a | ⋮ の中の、配信した課題を Google Classroom で開くリンク（配信済みのとき・新しいタブ。生徒のステータス画面にもある） |
| `classroom-detail-join-code` | div | 参加コード |
| `classroom-detail-footer` | div | 左の列の下の帯の枠（アーカイブの確認・エラー）。確認を出すと、この枠を見えるところまでスクロールする（中の確認の箱は伸びるアニメーションをするので、箱ではなく枠に合わせる・#3465） |
| `classroom-download-all` | button (menuitem) | ⋮の「全作品ダウンロード」 |
| `classroom-view-assignment-button` | button | 小さなリンク「課題を見る」（hasAssignment 時のみ） |

## 座席

![課題詳細 — 提出あり](../screenshots/0205-teacher-detail-submitted.png)

| 要素 | テキスト例 | data-testid | 説明 |
|---|---|---|---|
| メンバー見出し | 「メンバー」 | — | — |
| メンバー数 | 「1 / 35」 | `classroom-members-count` | 参加人数 / 最大人数 |
| 更新ボタン | ↻ アイコン（名前とツールチップ: 「読み込み直す」・32px 四方以上） | `classroom-refresh` | メンバー・提出を再取得 |
| 座席の色の凡例 | 「▢ 空席 ■ 参加済み ■ 提出済み ✓ ■ 返却済み ↩」 | `classroom-seat-color-legend` | 凡例の先頭。色見本は座席と同じ色と印（[座席の色](common.md#座席の色)・R5） |
| 凡例 | 状態アイコン + ラベル | `classroom-status-legend` | — |
| 座席グリッド | — | `classroom-members-grid` | 座席（最大 40）は一覧なので、この枠の中だけスクロールする（ページはスクロールしない・R6） |
| 全作品ダウンロード | 「全作品ダウンロード」 | `classroom-download-all` | ⋮ メニューの中 |
| 課題アーカイブ | 「課題をアーカイブ」 | `classroom-delete-classroom` | ⋮ メニューの中。押すと確認（淡いオレンジの枠と主ボタン（青）の［アーカイブ］。戻せる操作なので赤にしない・R4。「課題ボードから見えなくなり、生徒の振り返りからも消えますが、…いつでも元に戻せます」と知らせる）。soft-delete（復元可能） |

座席番号が格子状に並び（1行 10列）、各セルは**出席番号 + 状態アイコン**（[状態アイコン](common.md#状態アイコン)）と背景色で状態を表します。色だけに頼らず、アイコンの形と `title` / `aria-label` でも区別できます。出席番号・アイコン・退室依頼バッジはセルの大きさに合わせて拡大縮小します（CSS の container query 単位 `cqi`。狭い画面でも読めるよう下限、広い画面で大きくなりすぎないよう上限を `clamp()` で設定）。

**タイルの大きさ:** **幅も高さも 58px まで**。狭い画面・低い画面では縮む。幅は 10 列が枠に入る幅まで縮み（下限なし。
枠が横にスクロールしない）、高さは 40 席（4 行）が枠に入る高さまで縮む（**高さの下限は 36px**。それより低くなる画面では
枠の中が縦にスクロールする）。授業 PC の 1300×600 では、ふつうの課題もレッスンも 58×58px（ひらがなも同じ）で、4 行が枠に収まる。
幅が 64px 以下のレッスンの席は、下の行の「★ あと 1」を「★1」にする（右下の提出の印と重ならないように）。iPad の横（1024×768）は 49px 前後の四角。幅は枠の幅（CSS の container
query 単位 `cqw`）から、高さは枠（`classroom-members-grid`）の高さ（`cqh`）から決める。

**iPad の縦（幅 1023px 以下）:** 右の詳細の欄（メンバー詳細・説明タブのプレビュー）を**座席の下**に回し、1 列にする。
右に 380px の欄を残すと座席の欄が 280px 前後しかなく、タイルが 24px 前後まで縮んで中身（「★1」と提出の印）が重なるため。
高さは座席の側 3 : 詳細の側 2 で分け、それぞれの枠の中だけがスクロールする。768×1024・820×1180 とも 58×58px で 4 行が枠に収まる。
幅 1024px 以上（授業 PC・iPad の横・大きい画面）は 2 列のまま。

![iPad の縦（768×1024）— 詳細は座席の下](../screenshots/0262-detail-lesson-members-ipad-portrait.png)

| セル内のアイコン | 状態 |
|---------|------|
| 着席系（左） | 着席中 / 未着席 / 空席 のいずれか |
| 提出系（右） | 提出済み / 未提出 / 返却済み のいずれか（空席には出さない） |
| 右上バッジ（`classroom-seat-kick-request-{n}`） | 退室依頼あり |

着席判定は `lastActiveAt` が 1 時間以内かどうか。一覧から別の課題へ移った生徒（参加の行に `movedAt` がある）は、移る前の課題では未着席にする。

セルをクリックすると右カラムに詳細パネルが表示されます。選んでいるセルと、キーボードで動かしたときのセル（`:focus-visible`）には、セルの 2px 外に青い線（`$color-action`・白に 4.7:1）と淡い輪を出す。外に引くので、どの色のセルの上でも見える。

座席の色は、[どの画面でも同じ意味](common.md#座席の色)。

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-members-grid` | div | 座席グリッド |
| `classroom-seat-color-legend` | div | 座席の色の凡例（空席・参加済み・提出済み ✓・返却済み ↩。状態アイコンの凡例より前） |
| `classroom-seat-color-legend-{kind}` | span | 凡例の 1 項目（`kind` = `empty` / `joined` / `submitted` / `returned`） |
| `classroom-status-legend` | div | 状態アイコンの凡例（各項目 `classroom-status-legend-{status}`） |
| `classroom-status-icons` | span | 1 セル内の着席系 + 提出系アイコンのまとまり |
| `classroom-status-icon-{status}` | span[role=img] | 状態アイコン（`data-status` と `aria-label` を持つ。status は `seated` / `notSeated` / `notJoined` / `submitted` / `notSubmitted` / `returned` / `kickRequested` / `occupied`） |
| `classroom-members-count` | span | メンバー数 |
| `classroom-seat-kick-request-{seatNumber}` | span | 先生の課題詳細の座席グリッドに表示する退室依頼アイコン（`classroom-status-icon-kickRequested`）のバッジ |

## 出した作品の一覧（右の列。席を選ぶ前）

![出した作品の名前の一覧](../screenshots/0419-teacher-members-work-list.png)

席を選ぶ前の右の列に、出した作品の名前を並べる。先生が 1 人ずつ開かなくても、だれの・何のための作品かを見くらべて選べる
（名前の決まりは[提出の確認](student-submit.md)の「作品の名前」）。読みずみの提出の情報だけで出し、30 秒ごとの読み直しで一緒に新しくなる。

| 出るもの | 決まり |
|---|---|
| 見出し「出した作品（7）」 | 提出のある席の数 |
| 行（席の番号・名前） | 席の番号の順。退室した生徒の提出も出す。番号の地の色は[座席の色](common.md#座席の色)と同じで、返却済みには ↩ も付く。押すと、右の列がその生徒の作品とコメントの欄に替わる（座席を押したときと同じ） |
| 「名前はそのまま」（灰色） | 生徒が名前を書いていない提出。印（`projectNameWritten`）が `false` のとき。印の無い古い提出は、いまの課題名・はじめの題名（どの言語でも）と違う名前なら、その名前を出す |
| 「押すと、作品とコメントの欄が開きます。」 | 行があるとき |
| 「提出された作品は、まだありません。出席番号をクリックすると、生徒の詳細が見られます。」 | 0 件のとき |

- 課題を開くと、いつも一覧から始まる（前に選んだ席は残さない）。［いまの様子］の席・作品の「戻る帯」から来たときだけ、その席が開く。
- 件数が多いと、行の枠の中だけがスクロールする（見出しと下の 1 文は動かない・R6 の一覧の例外）。
- ［◀ 一覧］で一覧に戻る。行を押すとフォーカスは［◀ 一覧］へ、［◀ 一覧］を押すと同じ席の行（提出の無い席からは見出し）へ移る。座席を押したときは、フォーカスは座席のまま。
- 作品を出さないレッスンの課題と、［進み具合］のタブでは、一覧も［◀ 一覧］も出さず、「出席番号をクリックして生徒の詳細を見る」と出す。

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-work-list` | div | 一覧の全体 |
| `classroom-work-list-title` | h4 | 「出した作品（7）」 |
| `classroom-work-list-rows` | ul | 行の枠（ここだけスクロールする） |
| `classroom-work-list-seat-{NN}` | button | 1 つの行 |
| `classroom-work-list-name` | span | 行の中の名前、または「名前はそのまま」 |
| `classroom-work-list-hint` | p | 一覧の下の 1 文 |
| `classroom-work-list-empty` | p | 0 件のときの文 |

## メンバーの詳細（右の列。幅 1023px 以下では座席の下）

![メンバー詳細パネル](../screenshots/0206-teacher-member-detail.png)

席を選ぶ前は、[出した作品の一覧](#出した作品の一覧右の列席を選ぶ前)を出す。

| 要素 | テキスト例 | 操作 |
|------|----------|------|
| パネル全体 | — | — |
| 一覧へ戻る | 「◀ 一覧」 | 見出しの行の左端。[出した作品の一覧](#出した作品の一覧右の列席を選ぶ前)に戻る。書いたコメントは残る |
| 席番号ヘッダー | 「出席番号05」 | — |
| ニックネーム | 「- 」(未設定時) | — |
| 提出時刻 | 提出済み / 返却済みアイコン + 「10/26 19:11」（月/日と時刻。言語の設定に合わせて書く。時刻が分からないときはアイコンだけ） | 緑（返却済みはオレンジ）テキスト |
| 未提出 | 未提出アイコン + 「未提出」 | 提出が無いときのみ |
| 着席状態 | 着席中 / 未着席アイコン + 「着席中」/「未着席」 | — |
| ⋮（その他の操作） | 見出しの行の右端の ⋮ | 開くと「退室させる」。まれな操作なので見出しの行に直接置かない（R2）。押すと見出しの下に確認「出席番号 N の生徒を課題から退室させますか？（作品は残ります）」と［キャンセル］［退室させる］（主ボタン）を出し、［退室させる］で退室させる。作品は残り、生徒は参加し直せるので赤にしない（R4） |
| 作品の名前 | 「だまされたくない人のためのチャット」 | 画像の上の見出し。生徒が書いていなければ、提出したときの課題名。長い名前は 1 行にして「…」で省略し、ホバーかタップで全体を出す |
| サムネイル画像 | — | プロジェクトのサムネイル |
| 「スモウルビーで開く」 | — | 副ボタン（白地に青い文字）、左寄せ |
| コメント入力 | 欄の上にラベル「生徒へのコメント（返却で届きます）」（R1）。プレースホルダーは無し | — |
| 他の生徒に見せない | チェックボックス「他の生徒に見せない」 | 提出があるときだけ。ON にするとその提出を他者参照から外す（不適切な内容など）。切り替えるとすぐ保存し、再提出しても引き継ぐ |
| 前のコメント | 「前のコメント（出し直す前）」+ コメント | 出し直された提出で、前の提出に返したコメントがあるときだけ。コメントの欄とは分けて出す（読むだけ）。新しく返却しても残る。いちばん新しい 1 つだけ |
| 返却の選択 | 「見ました　出し直さなくてよい」/「直して、もう一度出してもらう　生徒の振り返りに「もう一度出そう」と出ます」 | はじめは「見ました」。コメントの欄・［返却する］と一緒に右の列の下に留め、列をスクロールしてもいつも見える（R6。高さ 500px 以下の画面では留めない）。知らせか前のコメントがあるときは、「1 / 2」の行を画像の横に並べ、作品の画像は右の列の余った高さだけを使う（窓が低いほど小さく、余れば、ほかの席と同じ 200px まで）。高さ 700px 以下の窓では 56px、両方あるときは 44px にする。どちらの 1 行目も、スクロールせずに読める（長い前のコメントの続きは、列をスクロールして読む） |
| 返却ボタン | 「返却する」（返却したままなら「返却済み」で押せない。コメントか選択を変えると「返却する」に戻り、返し直せる） | **この列の主ボタン**（青・全幅・R2）。退室させるは見出しの ⋮ の中 |
| 新しい提出の知らせ | 「新しい提出があります。書いたコメントは残っています。新しい作品を見てから返してください。」［新しい作品を見る］ | [返却と出し直しが重なったとき](#返却と出し直しが重なったとき) |

![メンバー詳細 — 作品の名前の見出し](../screenshots/0420-teacher-member-work-name.png)

![メンバー詳細 — 「直して、もう一度出してもらう」を選んだところ](../screenshots/0404-teacher-member-return-choice.png)

![メンバー詳細 — 出し直された提出の「前のコメント」](../screenshots/0405-teacher-member-previous-comment.png)

### 返却と出し直しが重なったとき

先生の画面が前の提出のまま、生徒が出し直すことがある（一覧は 30 秒ごとに読み直す）。書いたコメントは、どの場合も消えない。

| 起きること | 画面 |
|---|---|
| 前の提出に［返却する］を押した（「他の生徒に見せない」を切りかえたときも同じ） | 返却されず、「新しい提出があります」の知らせと［新しい作品を見る］が出る。選択は隠れ、［返却する］は押せない |
| ［新しい作品を見る］を押した・更新した・自動で読み直された | 新しい作品に替わる。コメントは残り、選択は「見ました」に戻る（「もう一度」は前の作品への選択なので外す）。知らせは、コメントを書き足すか選び直すまで残る。何も書いていない席には出さない |

![メンバー詳細 — 返却と出し直しが重なったとき](../screenshots/0406-teacher-member-new-submission.png)

![メンバー詳細の「他の生徒に見せない」](../screenshots/0223-teacher-member-detail-hide-from-peers.png)

![メンバー詳細の「退室させますか？」の確認](../screenshots/0258-teacher-member-remove-confirm.png)

スクリーンショットが複数枚ある場合:

| 要素 | 操作 |
|------|------|
| 画像インデックス | 「1/3」等 |
| 前の画像ボタン | — |
| 次の画像ボタン | — |

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-member-detail` | div | 詳細パネル |
| `classroom-member-detail-back` | button | ［◀ 一覧］ |
| `classroom-member-detail-name` | span | ニックネーム |
| `classroom-member-detail-seat` | span | 出席番号 |
| `classroom-member-detail-seated` | span | 着席状態（着席中 / 未着席アイコン付き） |
| `classroom-member-detail-not-submitted` | span | 未提出表示（提出が無いときのみ） |
| `classroom-member-detail-submitted` | span | 提出状態 |
| `classroom-member-detail-thumbnail` | img | サムネイル |
| `classroom-member-detail-project-name` | h4 | 画像の上の作品の名前 |
| `classroom-member-detail-image-index` | span | 画像インデックス |
| `classroom-member-detail-prev` | button | 前の画像 |
| `classroom-member-detail-next` | button | 次の画像 |
| `classroom-member-detail-open` | button | スモウルビーで開く（副ボタン）。作品を開くとクラス管理を閉じる（隠して残す）。返却していないコメントは消えないので確かめない。エディタに保存していない変更があれば `classroom-teacher-open-work-confirm-box` を先に出す |
| `classroom-member-detail-return` | button | 返却（選んだ席の詳細の主ボタン） |
| `classroom-member-detail-return-seen` | input[type=radio] | 「見ました」（はじめに選ばれている） |
| `classroom-member-detail-return-resubmit` | input[type=radio] | 「直して、もう一度出してもらう」 |
| `classroom-member-detail-previous-comment` | div | 「前のコメント（出し直す前）」（あるときだけ） |
| `classroom-member-detail-new-submission` | div | 「新しい提出があります。」の知らせ（`role="status"`） |
| `classroom-member-detail-show-new` | button | ［新しい作品を見る］（前の提出を表示しているときだけ） |
| `classroom-member-detail-comment-label` | label | コメント欄の上のラベル「生徒へのコメント（返却で届きます）」 |
| `classroom-member-detail-comment` | textarea | コメント入力。下書きは課題と席ごとにクラス管理（container）が持ち、作品を開いても・席を移っても残る |
| `classroom-member-detail-hide-from-peers` | input (checkbox) | 他の生徒に見せない（提出があるときだけ・切り替えで即保存・Issue #1208） |
| `classroom-member-more-menu` | button | メンバー詳細の見出しの右端の ⋮（開くと `classroom-member-more-menu-list`） |
| `classroom-member-remove` | button | ⋮ の中の「退室させる」。押すと確認を開く（すぐには退室させない） |
| `classroom-member-remove-confirm-box` | div | 「退室させますか？」の確認（見出しの下・淡いオレンジ） |
| `classroom-member-remove-confirm-message` | p | 「出席番号 N の生徒を課題から退室させますか？（作品は残ります）」 |
| `classroom-member-remove-cancel` | button | 確認の［キャンセル］ |
| `classroom-member-remove-confirm` | button | 確認の［退室させる］（主ボタン。押すとメンバーを退室させる） |

### 席を待っている生徒がいるとき

退室依頼がある席を選ぶと、見出しの下に待っている生徒の数だけ［席を用意する］［ことわる］を出す。［席を用意する］は確認を挟まずに前の端末を退室させる（待っている生徒に応える操作）。色は、お知らせ・状況のパネルの［席を用意する］と同じ、白い文字が読める濃いオレンジ（`$color-attention-action`・白に 4.8:1）。

![メンバー詳細の退室依頼](../screenshots/0208-teacher-kick-request-panel.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-member-kick-request-panel` | div | 先生メンバー詳細パネルに表示される依頼一覧 |
| `classroom-kick-request-row-{requestId}` | div | 1 リクエストの行 |
| `classroom-kick-request-approve-{requestId}` | button | 「席を用意する」（kick + リクエスト削除）。色はお知らせ・状況のパネルの［席を用意する］と同じ濃いオレンジ（`$color-attention-action`）。確認を挟まずに退室させる |
| `classroom-kick-request-reject-{requestId}` | button | 「ことわる」（リクエストのみ削除）|

## 課題をアーカイブ

「課題をアーカイブ」ボタンを押すと確認ダイアログが表示されます。

| 要素 | テキスト | 操作 |
|------|---------|------|
| 確認ボタン | 「アーカイブする」 | 課題のアーカイブ（soft-delete）を実行 |
| キャンセルボタン | 「キャンセル」 | ダイアログを閉じる |

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-delete-classroom` | button (menuitem) | ⋮の「課題をアーカイブ」（歴史的経緯で testid は delete のまま。soft-delete・復元可能） |
| `classroom-delete-confirm` | button | アーカイブ確認 |
| `classroom-delete-cancel` | button | アーカイブキャンセル |
