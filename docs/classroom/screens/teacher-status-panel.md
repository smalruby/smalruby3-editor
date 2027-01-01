# 先生: 課題の状況（フローティングパネル）

- **部品**: `classroom-teacher-panel.jsx`
- **前の画面**: [メニューバーの「クラス管理」](teacher-menu.md) →「課題の状況」
- **画像の撮り直し**: 撮るスクリプトが無い（手で撮る）。動きは `tools/playwright-verify/verify-teacher-status-panel.mjs` が確かめる
  （40 席・退室依頼 3 件が 1300×600 に収まる・出したままブロックをドラッグできる・位置の記憶・最小化・承認）。
  メッシュの数と番号は `verify-teacher-status-panel-mesh.mjs`（画面の形。0290・0291 も `DOCS_SHOTS=1` で撮る）と `verify-teacher-status-panel-mesh-stg.mjs`（stg のメッシュで通し）

クラス管理はフルスクリーンなので、開いている間はスモウルビーを操作できません。先生メニューの「課題の状況」は、**着席・提出状況を出したまま操作を続けられる**ドラッグ可能なパネルです。オーバーレイはクリックを素通しするので、パネルの外ではステージ・ブロック・メニューバーをそのまま使えます。

![課題の状況（1300×600・40 席・退室依頼 3 件）](../screenshots/0220-teacher-status-panel.png)

![メッシュを使っている課題（まだの番号が 20 人）](../screenshots/0290-teacher-status-panel-mesh.png)

![まだの人が 21 人から](../screenshots/0291-teacher-status-panel-mesh-many.png)

![最小化した状態](../screenshots/0221-teacher-status-panel-minimized.png)

![ログインの有効期限切れ（「再認証する」リンク）](../screenshots/0229-teacher-status-panel-expired.png)

| 部品 | 内容 | data-testid |
|------|------|-------------|
| ヘッダー | ドラッグで移動。位置は localStorage `smalruby:classroomTeacherPanelPosition` に記憶し、画面外にはみ出す位置は画面内に戻す。押しただけ（↻ など）では記憶しない。メッシュの数が届いてパネルが低くなったら、収めるために上げた分を戻す | `classroom-teacher-panel-header` |
| 更新 / 最小化 / 閉じる | 手動更新（メンバー・提出と課題の一覧を取り直す）。↻ の名前とツールチップは「読み込み直す」（クラス管理の ↻ はどこでも同じ名前）。最小化するとヘッダーだけになり、`着席/定員 · 提出/参加` と退室依頼の有無をヘッダーに出す | `classroom-teacher-panel-refresh` / `classroom-teacher-panel-minimize` / `classroom-teacher-panel-close` |
| 課題 | 最近の課題（アーカイブを除く・新しい順に 8 件）から切り替える。選んだ課題は「前に開いた課題を開く」と同じ「前に開いた課題」になる。入力欄の形（白地・1px の枠・角丸 4px・高さ 30px）で、左にいつも見えるラベル「課題」（R1） | `classroom-teacher-panel-assignment` |
| 数の札 | 丸い小さな札を 1 行に並べる（［授業］の行の札と同じ色）。「着席（目安） N / 定員」（淡い青）・「提出 N / 参加数」（緑）・退室依頼があるときだけ「席を待っている N」（淡いオレンジ）。着席は `isMemberSeated()`（直近 1 時間にクラスの画面を開いた。別の課題へ移った生徒は数えない）の目安で、tooltip でそう説明する | `classroom-teacher-panel-seated` / `classroom-teacher-panel-submitted` / `classroom-teacher-panel-kick-count` |
| メッシュの札 | 「メッシュ 13 / 27」（淡い青緑）。提出の札の次。**生徒が 1 人でもその課題のメッシュにつながると出て、メッシュを使わない授業では出ない**（下の「メッシュの数と番号」） | `classroom-teacher-panel-mesh` |
| まだメッシュにつながっていない | 札と一緒に出る枠。出席番号を 1 行に 10 人・2 行まで並べる。21 人からは「24 人」と「番号は［いまの様子］で見られます」、全員つながったら「0 人」。**枠の高さは何人でも同じ**（つながるたびに座席が動かない） | `classroom-teacher-panel-mesh-box`・番号は `classroom-teacher-panel-mesh-missing` |
| メッシュの様子を読めませんでした | 読めなかったときだけ、枠の下に小さく出る。数と番号は前のまま残し、次に読めたら消える | `classroom-teacher-panel-mesh-error` |
| 座席ミニグリッド | 8 列。#1196 の状態アイコン（着席・提出・退室依頼）と、メンバータブと同じ[座席の色](common.md#座席の色)（小さな座席なので空席の点線は 1px）。セルを押すと、クラス管理でその課題のメンバー詳細を開く（パネルは最小化） | `classroom-teacher-panel-seat-<N>` |
| 座席の色の凡例 | 座席のすぐ下に「▢ 空席 ■ 参加済み ■✓ 提出済み ■↩ 返却済み」を 1 行で（メンバータブ・映す画面と同じ言葉。レッスンの課題では「▢ 空席 ■ まだ ■ とちゅう ■★ 課題クリア ! 10 分以上」） | `classroom-teacher-panel-seat-color-legend` / `classroom-teacher-panel-seat-legend` |
| 席を待っている生徒 | この課題で席を待っている生徒。席番号・いまの席の人のニックネームと［席を用意する］/［ことわる］。ボタンはクラス管理のボタンと同じ Scratch の形（角丸 4px・太字）で、小さなパネルなので高さ 30px。［席を用意する］は濃いオレンジの塗り、［ことわる］は副ボタンと同じ白地に青の文字 | `classroom-teacher-panel-kick-request` / `classroom-teacher-panel-kick-approve` / `classroom-teacher-panel-kick-reject` |

- **取得はパネルを開いている間だけ・30 秒ごと**（メンバータブ表示中だけ取得する既存の費用方針と同じ）。最小化中も続け、閉じる・タブ非表示で止め、開いた / 課題を切り替えた / タブに戻ったときはすぐ 1 回取得する。取得するのはメンバーと提出（レッスンの課題では進み具合も・[レッスンの課題](student-lesson.md)）。
- **メッシュの数と番号**: 課題の参加コード（小文字）をドメインにして、メッシュのサーバーに、つながっている端末を聞く（[Mesh v2 — クラス管理との連動](../../mesh-v2/classroom.md#先生の画面でメッシュの様子を見る)）。
  - 分母は、着席中（目安）の生徒と、つながっている参加中の生徒を合わせた数。先生・まだ参加していない席・退室した生徒・別の課題へ移った生徒（メッシュがつながったままでも）は数えない。移った生徒は、戻ってきたら数える。同じ番号の 2 台は 1 人。
  - 一度出たら、全員が切れても「メッシュ 0 / 27」と出し続ける（メッシュの接続は 35 分で切れるため）。その印は、その日のあいだ、このタブだけが覚える（[端末に残すもの](common.md#先生)の `smalruby:classroomMeshSeen`）。タブを開いたまま次の日になっても、前の日に読んだ数は出さない。
  - 一度も出ていない課題で読めなくても、何も出さない（メッシュを使わない授業のじゃまをしない）。
  - 枠が出ているあいだは、パネルを上に伸ばさず、ステージの上のボタンに重ねない（メッシュが出る前に上へ伸びていたときは、その場所のまま。ヘッダーを引いて動かせる）。番号と 40 席は送らずに見え、［席を用意する］は送って押すことがある（席を待っている生徒のお知らせのボタンは、いつもどおり押せる）。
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
