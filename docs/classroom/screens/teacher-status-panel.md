# 先生: いまの課題の状況（フローティングパネル）

- **部品**: `classroom-teacher-panel.jsx`
- **前の画面**: [メニューバーの「クラス管理」](teacher-menu.md) →「いまの課題の状況」
- **画像の撮り直し**: 撮るスクリプトが無い（手で撮る）。動きは `tools/playwright-verify/verify-teacher-status-panel.mjs` が確かめる
  （40 席・退室依頼 3 件が 1300×600 に収まる・出したままブロックをドラッグできる・位置の記憶・最小化・承認）

クラス管理はフルスクリーンなので、開いている間はスモウルビーを操作できません。先生メニューの「いまの課題の状況」は、**着席・提出状況を出したまま操作を続けられる**ドラッグ可能なパネルです。オーバーレイはクリックを素通しするので、パネルの外ではステージ・ブロック・メニューバーをそのまま使えます。

![いまの課題の状況（1300×600・40 席・退室依頼 3 件）](../screenshots/0220-teacher-status-panel.png)

![最小化した状態](../screenshots/0221-teacher-status-panel-minimized.png)

![ログインの有効期限切れ（「再認証する」リンク）](../screenshots/0229-teacher-status-panel-expired.png)

| 部品 | 内容 | data-testid |
|------|------|-------------|
| ヘッダー | ドラッグで移動。位置は localStorage `smalruby:classroomTeacherPanelPosition` に記憶し、画面外にはみ出す位置は画面内に戻す | `classroom-teacher-panel-header` |
| 更新 / 最小化 / 閉じる | 手動更新（メンバー・提出と課題の一覧を取り直す）。↻ の名前とツールチップは「読み込み直す」（クラス管理の ↻ はどこでも同じ名前）。最小化するとヘッダーだけになり、`着席/定員 · 提出/参加` と退室依頼の有無をヘッダーに出す | `classroom-teacher-panel-refresh` / `classroom-teacher-panel-minimize` / `classroom-teacher-panel-close` |
| 課題 | 最近の課題（アーカイブを除く・新しい順に 8 件）から切り替える。選んだ課題は「いまの課題を開く」と同じ「いまの課題」になる。入力欄の形（白地・1px の枠・角丸 4px・高さ 30px）で、左にいつも見えるラベル「課題」（R1） | `classroom-teacher-panel-assignment` |
| 数の札 | 丸い小さな札を 1 行に並べる（［授業］の行の札と同じ色）。「着席（目安） N / 定員」（淡い青）・「提出 N / 参加数」（緑）・退室依頼があるときだけ「席を待っている N」（淡いオレンジ）。着席は `isMemberSeated()`（直近 1 時間にクラスの画面を開いた。別の課題へ移った生徒は数えない）の目安で、tooltip でそう説明する | `classroom-teacher-panel-seated` / `classroom-teacher-panel-submitted` / `classroom-teacher-panel-kick-count` |
| 座席ミニグリッド | 8 列。#1196 の状態アイコン（着席・提出・退室依頼）と、メンバータブと同じ[座席の色](../ui-ux.md#座席の色)（小さな座席なので空席の点線は 1px）。セルを押すと、クラス管理でその課題のメンバー詳細を開く（パネルは最小化） | `classroom-teacher-panel-seat-<N>` |
| 座席の色の凡例 | 座席のすぐ下に「▢ 空席 ■ 参加済み ■✓ 提出済み ■↩ 返却済み」を 1 行で（メンバータブ・映す画面と同じ言葉。レッスンの課題では「▢ 空席 ■ まだ ■ とちゅう ■★ 課題クリア ! 10 分以上」） | `classroom-teacher-panel-seat-color-legend` / `classroom-teacher-panel-seat-legend` |
| 席を待っている生徒 | この課題で席を待っている生徒。席番号・いまの席の人のニックネームと［席を用意する］/［ことわる］。ボタンはクラス管理のボタンと同じ Scratch の形（角丸 4px・太字）で、小さなパネルなので高さ 30px。［席を用意する］は濃いオレンジの塗り、［ことわる］は副ボタンと同じ白地に青の文字 | `classroom-teacher-panel-kick-request` / `classroom-teacher-panel-kick-approve` / `classroom-teacher-panel-kick-reject` |

- **取得はパネルを開いている間だけ・30 秒ごと**（メンバータブ表示中だけ取得する既存の費用方針と同じ）。最小化中も続け、閉じる・タブ非表示で止め、開いた / 課題を切り替えた / タブに戻ったときはすぐ 1 回取得する。取得するのはメンバーと提出（レッスンの課題では進み具合も・[レッスンの課題](student-lesson.md)）。
- **退室依頼はパネルでは問い合わせない**。先生ログイン中に 10 秒ごとに動いている退室依頼の見張り（[席を待っている生徒のお知らせ](teacher-menu.md#席を待っている生徒のお知らせ)）の結果を共有する。
- **ログインの有効期限切れ**: 先生の ID トークン（約 1 時間）が切れて取得が 401 になると、「状況を取得できませんでした。自動で再試行します。」ではなく「ログインの有効期限が切れました。」と「再認証する」リンクを出し、**再認証するまで取得を止める**（401 を撃ち続けない）。401 以外の失敗は従来どおり自動で再試行する。
  - 「再認証する」を押すと、ログイン中のプロバイダ（Google / Microsoft）で再認証する（ブラウザの確認はクリックの中でないと出せないため、自動では行わない）。押している間はリンクを無効にする。
  - 成功したら新しいトークンをタブのキャッシュと sessionStorage に入れ、エラーを消してすぐ取り直す。クラス管理はこのキャッシュから始まるので、あとで開いても古いトークンで 401 → 再認証を繰り返さない。
  - 失敗したら（確認を閉じた・タイムアウト・`?devlogin=`）、**クラス管理を開いて**そこでの再認証・ログインに任せる。パネルの文言は残し、クラス管理を閉じたときにもう一度取得する。
  - 退室依頼の見張り・通知バッジは期限切れでも文言を出さない（見張りは失敗のたびに間隔を空ける・バッジはヒントだけ）。期限切れはパネルかクラス管理で気付き、どちらかで再認証すれば見張りも新しいトークンで続く。
- レッスンの課題では「課題クリア」「止まっている」の数とチャレンジごとの横棒を足す（[レッスンの進み具合](teacher-lesson-progress.md)）。
- 授業用 PC（1300×600）で 40 席・退室依頼が複数ある状態でも画面内に収まる大きさ（幅 17.5rem）。退室依頼が多いときは本文の枠の中だけスクロールする。初期位置は画面右下（ステージの上半分と旗・停止ボタンを隠さない位置）。
- **色と部品**: 形（幅・8 列の座席・並び）は変えず、色と部品だけクラス管理のトークンにそろえる。紫はヘッダーだけ（`$color-primary`）、操作の色（座席のホバーの枠・「再認証する」のリンク）は主の色の青 `$color-action`。止まっている席の「!」と注意の文字は、白い文字・白地のどちらでも読める濃いオレンジ（`$color-attention-action`）。

## ほかの data-testid

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-teacher-panel` | div | パネル全体（ドラッグ可能） |
| `classroom-teacher-panel-header-counts` | span | 最小化中の `着席/定員 · 提出/参加`（レッスンの課題は `着席/定員 · ✓課題クリア/参加`） |
| `classroom-teacher-panel-body` | div | 本文（最小化中は無い） |
| `classroom-teacher-panel-grid` | div | 座席ミニグリッド |
| `classroom-teacher-panel-seat-<N>` | button | 座席 N（`data-member-id`。押すとメンバー詳細へ。色は `data-seat-color`、レッスンの課題は `data-lesson-state`） |
| `classroom-teacher-panel-seat-stuck-<N>` | span | 座席 N の「!」（同じチャレンジに 10 分以上・レッスンの課題だけ） |
| `classroom-teacher-panel-seat-legend` | div | レッスンの課題の座席の色の凡例（空席・まだ・とちゅう・課題クリア ★・!）。項目は `classroom-teacher-panel-seat-legend-{kind}` |
| `classroom-teacher-panel-seat-color-legend` | div | ふつうの課題の座席の色の凡例（空席・参加済み・提出済み ✓・返却済み ↩）。座席のすぐ下。項目は `classroom-teacher-panel-seat-color-legend-{kind}` |
| `classroom-teacher-panel-bar-legend` | div | 横棒の凡例（できた・いまやっている） |
| `classroom-teacher-panel-bar-{challengeId}` | div | チャレンジ 1 本の横棒（`title` に人数） |
| `classroom-teacher-panel-kick-list` | div | この課題の未処理の退室依頼 |
| `classroom-teacher-panel-kick-request` | div | 依頼 1 件（`data-request-id`） |
| `classroom-teacher-panel-empty` | div | 課題が未選択 |
| `classroom-teacher-panel-error` | div | 取得・承認の失敗表示（ログインの有効期限切れの文言もここ） |
| `classroom-teacher-panel-reauth` | button | 有効期限切れのときの「再認証する」リンク（再認証中は disabled。#1250） |
