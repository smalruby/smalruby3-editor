# Mesh v2

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

## 概要

複数の Smalruby インスタンス間で **broadcast event** と **グローバル変数** をリアルタイム共有する機能。子供たちが教室や家庭でネットワークを通じて連携した作品（複数人で協力するゲーム、リレー型のお絵描きなど）を作れるようにする。

旧 Mesh (v1) は外部サービス Skyway に依存していたが、v1 のサービス停止に伴い、AWS AppSync + DynamoDB をバックエンドに自社で再構築したのが Mesh v2。v1 拡張のランタイム（`scratch3_mesh/`）と依存の `skyway-js` は削除済みで、v1 のブロックを含む作品・スプライト・バックパックは読み込み時に v2 のブロックへ書き換える（[`docs/scratch-vm/serialization.md`](../scratch-vm/serialization.md) の「Mesh v1 → v2 マイグレーション」）。

## ユーザーストーリー

- **小学生**として、友達のスモウルビーと自分のスモウルビーで「メッセージを送る」「相手の変数を読む」をして、複数人で動くゲームを作りたい
- **教師**として、教室全員がインターネット越しに簡単な合言葉でグループに入れて、リアルタイム通信を体験させたい
- **家庭学習中の子**として、別の場所にいる家族や友達と画面を分けて協力プレイができる作品を作りたい

## UI / 操作フロー

1. ブロックパレットの「拡張機能を追加」から **Mesh** を選ぶ
2. 接続モーダル (`connection-modal`) が開く。**ホスト**として新しいグループを作るか、**メンバー**として既存グループ名で参加するかを選択

   ![接続モーダル初期画面](screenshots/0101-modal-initial-1280x800.png)

3. ホスト選択時：自動的にランダムグループ名（例: `【いきたにんた】`）が割り当てられて登録完了

   ![ホスト登録完了](screenshots/0102-modal-host-created-1280x800.png)

4. 「エディターへ行く」でブロックパレットに戻ると、メッシュカテゴリに緑チェックが付く

   ![ブロックパレット - mesh 接続済み](screenshots/0201-block-palette-active-1280x800.png)

5. メニューバーの「メッシュ」をクリックすると、ドメイン / グループ名 / **接続期限のカウントダウン** が確認できる

   ![メッシュメニューの接続状態](screenshots/0202-menu-status-with-timer-1280x800.png)

   メッシュカテゴリのブロックは少なく、`センサーの値` で他ノードのグローバル変数を読み取るのが基本。

   ![メッシュ ブロックパレット](screenshots/0301-block-palette-only-1280x800.png)

6. 接続後、`broadcast` ブロックでイベント送信、グローバル変数の自動同期、`mesh.sensor_value(name)` で他ノードの値読み取りが可能に
7. グループの最大接続時間は **35 分**（`MESH_MAX_CONNECTION_TIME_SECONDS`）

通信モードは環境に応じて自動選択される：

| モード | リアルタイム配信 | 環境制約 |
|---|---|---|
| **WebSocket** | AppSync subscription | プロキシ/フィルタが WebSocket を許可 |
| **Polling** | 2 秒周期の query | フォールバック（403/503 で WebSocket 不可な環境）|

URL パラメータ `?force_polling=1` でクライアント側から強制 polling 化できる。

接続が切れると「メッシュへの接続が失われました」の知らせを 1 つ出す。どこからつなぎ直しても、つながったら自動で消え、つなぎ直せなかったら残る（切れたあとにつなぐ画面を開くと、開いているあいだは画面にかぶらないように隠す。つなぐ画面を開いたまま切れたときは、画面の上に出す）
（`packages/scratch-gui/src/lib/vm-listener-hoc.jsx`。ほかの、つないで使う拡張機能も同じ・`docs/adr/0014-close-connection-lost-alerts-when-connected.ja.md`）。

WebSocket モードでの参加（ホストになる・グループに入る）の流れ:

- 購読の準備の合図（AppSync の start_ack）が届くまで「接続中」のままにする（最大 `subscriptionReadyTimeoutMs` = 10 秒）。準備の前に「つながった」にすると、その間にほかの人が送ったメッセージを受け取れないため。
- 10 秒たっても届かない、または購読がエラーになったときは、購読を 1 回だけ張り直す。それでもだめなら切断して接続を失敗にする（理由 `subscriptionFailed`）。購読が死んだまま「つながった」表示になり、メッセージが来なくなるのを防ぐため。
- 抜けてすぐつなぎ直しても、はじめてつなぐときと同じように届く。購読のライブラリは、どの WebSocket の `close` でも「いまの接続が切れた」とみなして購読を全部張り直し、ブラウザの `close` は閉じてからしばらく遅れて届く。前の接続の `close` が新しい購読を切らないよう、自分で閉じた接続は、その場で 1 回だけ「閉じた」と伝える（`subscription-socket.js`。合図が途切れて張り直すときも同じ）。サーバーや回線が切った接続は、これまでどおり自動で張り直す。
- 制限: start_ack のあとも数秒（stg の実測で 3〜6 秒）は、AppSync の側でデータ（変数）やメッセージの一部が配信されないことがある。
  - **データ**: サーバーに残っている値を、つないでから 2・4・7 秒後（`joinDataSyncDelaysMs`）に取り直し、そのあとは 15 秒ごとの同期で追いつく。問い合わせを待つ間に購読で届いた新しい値は、取り直した古い値で上書きしない。グループを抜けると残りの取り直しは止まる。
  - **データの取り直しで戻らないもの**: サーバーは、ノードごと・変数ごとに、最後に送られた値と時刻を残す（クライアントは変わった変数だけを送る）。そのため、あとから参加した人も、参加の前に送られた変数を読める。ただし、その端末が 10 分（`MESH_MEMBER_HEARTBEAT_TTL_SECONDS`）のあいだ変数を 1 つも送らないと、その端末の変数はサーバーから取り直せなくなる。その変数がもう一度送られれば届く。
  - **名前を変えた・消した変数**: 古い名前の値は、その端末がグループを抜けるか、グループが解散するまで残る（10 分送らないあいだも返らない）。参加したままの端末にも同じように残るので、あとから参加した人とそろう。
  - **メッセージ**: WebSocket モードのイベントはサーバーに残らないため、クライアントからは取り直せない（届かないまま）。

### クラス管理との連動

クラスに参加中（生徒）または先生がクラス管理でクラスを選択中の場合、**Mesh ドメインはそのクラスの参加コードに自動で固定される**。

- 例: 参加コードが `xuzk93` のクラスに参加中 → Mesh ドメインの初期値・固定値は `xuzk93`
- 接続モーダルのドメイン入力欄は読み取り専用になる（クラスを抜けると編集可能に戻る）
- 同じクラスの先生・生徒は自動的に同じドメインに集まるため、グループ検索・参加が容易になる
- 先生の「選択中のクラス」は Redux 上に保持される（モーダルを閉じても維持／ページリロードでクリア。先生 idToken のキャッシュ仕様と整合）
- **連動解除時の挙動**: 生徒がクラスから退出 / 先生がログアウトすると、Mesh ドメインは**連動前の値に戻る**（連動開始時にスタッシュ）。連動前にユーザーが手動で設定したドメインや URL `?mesh=` のデフォルト値が復元される

実装: `packages/scratch-gui/src/lib/mesh-v2-classroom-binding.jsx`

#### 出席番号（グループ名・ノード ID）

クラス参加中は、出席番号をグループ名とノード ID に入れる。**メッシュのサーバーは変えない**（名前はただの文字列として保存され、ノード ID は `GROUP#<groupId>#NODE#<nodeId>` のキーの一部になるだけ）。

- **ノード ID**: 生徒は末尾に `s<2 桁以上の番号>` が付く（例 `…s07`）。先生とクラス外では付かない。元の ID は uuid の hex なので `s` で区別できる。グループ内のノード一覧 `listNodesInGroup`（`MeshV2Service#listNodesInGroup`）を読めば、何番が参加したかが分かる。ノード ID はグループに入っている間は変えない（接続中に `setClassroomSeat` で番号が変わったら覚えておき、次の接続の開始時（`connect`）に反映する。どの経路から接続しても最新の番号になる）。
- **グループ名**: 先頭はホストのノード ID のまま、うしろに `|` 区切りで番号の情報を足す。

  | 場面 | グループ名 |
  |---|---|
  | クラス外 | `<hostNodeId>`（従来どおり） |
  | 生徒が「ホストになる」 | `<hostNodeId>\|host=7` |
  | 先生が「ホストになる」 | `<hostNodeId>\|host=teacher` |
  | 番号を選んだグループ | `<hostNodeId>\|seats=3,7,12\|host=3` |

  先頭 6 文字から作る合言葉（`makeMeshIdLabel`）と、名前の前方一致で探す `searchGroupsByNamePrefix` は変わらないので、古いクライアントには従来どおりの名前に見える。壊れた名前や古い名前は「番号の情報なし」として扱う。
- **名前を信じすぎない**: グループ名とノード ID はほかのクライアントが自由に決められ、サーバーは長さも文字も検査しない。そのため読み取り（`parseGroupName`）は厳しくし、次のどれかに当たる名前は「番号の情報なし」（従来の「【…】」表示）にする: 名前が 512 文字を超える / 先頭がノード ID の形（16 進 + 任意の `s<番号>`）でない / 番号が 1〜999 の範囲外・重複・100 個超 / `host=<番号>` が先頭のノード ID の番号と一致しない / `host=teacher` なのに先頭に番号が付いている / 先頭がサーバーに記録されたホスト（`hostId`）と一致しない。それでも番号の情報は**ホストの自己申告**であり、本人確認ではない（「先生のグループ」と名乗ることは、合言葉＝ドメインを知っていれば誰でもできる）。一覧の表示と参加前の確認にだけ使い、権限の判断には使わない。
- **一覧の表示**（クラス参加中のみ）: 「3・7・12番のグループ（ほしくま）」「7番がホストのグループ（…）」「先生のグループ（…）」。番号の情報が無いグループとクラス外では従来の「【…】」のまま。
- **選ばれていない番号での参加**: `seats=` のグループに含まれない番号の生徒が入ろうとすると、一覧の下に、モーダルの中の知らせ（「このグループは 3・7・12番用です。あなた（20番）は選ばれていません。つないでよいか、先生に確かめてください。」）と［やめる］［つなぐ］を出す（`meshV2-not-chosen`・`-cancel`・`-confirm`）。［つなぐ］を押したときだけ入る。［やめる］と Esc は知らせだけを閉じて一覧に戻る。知らせのあいだは、名前の検索と［戻る］［更新］の場所に出す（ボタンを一度に 1 組にし、授業の PC の高さ 600px に収めるため）。一覧からそのグループが消えたら、知らせも消える。部品は [確かめる知らせ](../design-system/components/confirm.md#モーダルの中の確かめる知らせ)。

  ![選ばれていない番号での参加](screenshots/0112-seat-not-chosen-notice-1300x600.png)

実装: `packages/scratch-vm/src/extensions/scratch3_mesh_v2/seat-naming.js`（名前の組み立て・読み取りの純粋関数）、`packages/scratch-gui/src/lib/mesh-v2-seat-label.js`（一覧の表示と確認の判定）

end-to-end 動作確認: [`tools/playwright-verify/mesh-v2-classroom-binding.mjs`](../../tools/playwright-verify/README.md) — 2 タブ (教師 + 生徒) を自動で操作してドメイン連動を検証する手動 E2E スクリプト。

#### 出席番号でつながる

クラスに参加中の生徒は、接続モーダルの最初の画面の先頭（横幅いっぱい）に「出席番号でつながる」が出る。ホストを決めて合言葉を伝え合う手間（授業で約 10 分かかっていた）を、番号を選ぶだけにするため。従来の「メッシュのホストになる」「メッシュに参加する」は、その下の「従来の方法でつなぐ（ホストになる / グループに参加）▾ ひらく」の中にたたむ（`mesh-v2-classic-methods.jsx`）。授業では使わない方法だと伝え、生徒が迷わず「出席番号でつながる」を押すようにするため。開くと「クラスの外や、先生に言われたときだけ使います。」と 2 つのボタンが出る。開いた状態は覚えず、モーダルを開くたびにたたんだ状態から始まる。出席番号・従来の方法・ドメイン欄は左右の端をそろえる。先生とクラス外ではたたまず、従来どおりの画面のまま。

![従来の方法を開いたところ](screenshots/0110-seat-classic-open-1300x600.png)

![最初の画面（出席番号でつながる）](screenshots/0103-seat-entry-1300x600.png)

1. **番号を選ぶ**: クラスの人数ぶんの番号を 8 列で出す。自分の番号は外せない。人数と参加中の番号は開くたびに `POST /classrooms/lookup`（`studentCount` / `takenSeats`）で照会し、参加していない番号は点線の「欠席」（選べるが待たない）。ほかのグループに参加中の番号は「使用中」で、押すとそのグループに入るか尋ねる。上限は課題の `meshGroupLimit`（6 人まで / `0` = 制限なし。値が無い応答も制限なし）。上限に達したら残りは押せず「6人まで」、制限なしなら「全員を選ぶ」。下に選んだ人とホストを要約する。

   ![番号を選ぶ](screenshots/0104-seat-pick-1300x600.png)

2. **待ち合わせ**: 選んだ番号ごとに「参加しました / 待っています / 欠席のため待ちません / 別のグループにいます」を出す。3 秒ごとにクラスのグループ一覧（と 9 秒ごとに参加中の番号）を読み直し、下の決まりで「作る / 入る / 待つ」を決める。ホストでない人は「ホストの N番さんを待っています」。

   ![ホストを待つ](screenshots/0105-seat-waiting-host-1300x600.png)

   - 全員（欠席を除く）そろったら「そろいました！」を 2 秒出して自動で閉じる。
   - 「待たずに始める」でその時点のメンバーで始める（自分の番号が入ったグループがあれば入り、無ければホストになる）。選んだ全員が欠席なら 1 人で始めるかを尋ねる。
   - 選んだ人が別の組み合わせのグループにいたら ⚠ と［外す / 番号を選びなおす / このまま待つ］。

   ![そろいました](screenshots/0106-seat-all-arrived-1300x600.png)

3. **つないだあと**: 接続済みの画面に「そろい具合」の 1 行（`1 ✓ 2 ✓ 3 欠席`）を出す。モーダルを閉じても拡張のボタンから開き直せば見られる。

   ![そろい具合](screenshots/0107-seat-connected-progress-1300x600.png)

- **［先生のグループに入る］**: 課題が制限なしで、先生が「ホストになる」で作ったグループ（`host=teacher`）があれば、最初の画面の先頭に「出席番号でつながる」と横並びで出る（クラス全員を先生とつなぐ使い方）。

  ![先生のグループに入る](screenshots/0109-seat-entry-teacher-group-1300x600.png)
- **［グループに呼ばれています］**: 自分の番号を選んだグループ（名前の `seats=`）があるのにまだ入っていないとき（例: 欠席中に「待たずに始める」で始まり、あとからクラスに参加した）は、モーダルを開くと最初の画面の代わりに「1番さんのグループに呼ばれています」を出す。だれが参加中か（ホスト・参加中 / 参加中 / まだ来ていません / 欠席）と自分（まだ入っていません）を並べ、［グループに入る］ですぐ入る。［入らずに、ほかの方法でつなぐ］でいつもの最初の画面へ。待っている側の生徒に気付かず別のグループを作ってしまうのを防ぐため。自分がもうどこかのグループに入っているとき・先生・クラス外では出ない。複数あればホストの番号が小さいグループ（`findInvitingGroup`）。選ばれていない人がそのグループに入るときは、一覧で知らせを出して確かめる（上の「選ばれていない番号での参加」）。

  ![グループに呼ばれています](screenshots/0111-seat-invited-1300x600.png)
- **従来の方法と混ぜてよい**: 番号で作ったグループは従来の「メッシュに参加する」（「従来の方法でつなぐ」を開いた中）の一覧にも「1・2・3番のグループ（…）」として出る（選ばれていない番号なら、知らせで確かめてから入る）。

  ![従来の一覧に出る番号のグループ](screenshots/0108-seat-group-in-classic-list-1300x600.png)

**決まり**（`packages/scratch-gui/src/lib/mesh-v2-seat-connect.js` の純粋関数。画面はその結果を出すだけ）:

| 決まり | 内容 |
|---|---|
| ホスト | 選んだ中で、クラスに参加している一番小さい番号の人。その人がクラスにいてもメッシュを開いていなければ、20 秒ごとに次に小さい番号へ交代（`pickHostSeat`） |
| 作る前に一覧を見る | 自分の番号が入ったグループ（名前の `seats=` か、参加中のノード ID の番号）があれば作らずに入る。遅れて来た元のホストも、交代後のグループに入る（`decideSeatAction`） |
| 2 つできたとき | ホストの番号が小さいグループを残す。大きい方のホストは自分のグループを抜け（解散）、次の読み直しで残った方に入る。メンバーも同じく入り直す（`findGroupToMergeInto`） |
| 呼ばれている | 名前の `seats=` に自分の番号があり、参加中の番号に無い生徒のグループ（先生・番号情報なしは除く）。自分がどこかに入っていれば無し。複数ならホストの番号が小さい方（`findInvitingGroup`） |
| 番号の状態 | `describeSeatStatuses` / `isEveryoneHere` / `needsAloneConfirm` |

グループ名の `seats=` は、ホストが作る直前に `setSeatGroupSeats(seats)` で VM に渡す。グループ一覧と各グループの参加番号は VM の `listSeatGroups()`（`seats=` / `host=` のあるグループだけ `listNodesInGroup` で番号を集める）。番号の情報は自己申告なので、待ち合わせの目印にだけ使う。

実装: 画面 = `src/containers/mesh-v2-seat-connect.jsx`（番号を選ぶ・待ち合わせ）、`src/components/connection-modal/mesh-v2-seat-{entry,pick-step,wait-step,status-line}.jsx`、`mesh-v2-classic-methods.jsx`（たたんだ従来の方法）、データ = `src/lib/mesh-v2-seat-snapshot.js`、決まり = `src/lib/mesh-v2-seat-connect.js`。

end-to-end 動作確認: [`tools/playwright-verify/verify-mesh-v2-seat-connect.mjs`](../../tools/playwright-verify/README.md)（生徒 3 タブ・選んだ 1 人が欠席・従来の参加と混在）。

### クラスで読み込んだ作品の接続モーダル自動表示

生徒がクラスの流れで作品を読み込んだとき、次の 3 つがすべて当てはまれば、拡張の接続ボタンと同じ接続モーダル（`meshV2`）を**自動で開く**。授業で生徒が接続ボタンを探して止まらないようにするため。

1. 読み込み元がクラスの流れ: スターター（選択肢の「スターターから始める」・課題パネルの「スタータープロジェクトを開く」）、または提出物から続ける（前回 / 今回）
2. 読み込んだ作品がメッシュ拡張を使っている（mesh v1 から v2 へ移行された作品も含む）
3. まだメッシュに接続していない

- **クラスのモーダルと重ねない**: 接続モーダルはクラスのモーダル（生徒・先生とも）が閉じてから開く。選択肢から始めた場合は読み込み直後にクラスのモーダルが閉じるのでそのまま開き、課題パネルの「スタータープロジェクトを開く」でパネルが開いたままの場合は、**パネルを閉じたときに開く**（その場で前面に出すと課題パネルと接続モーダルが重なり、どちらを操作すればよいか分かりにくいため）。
- **出さない**: 上書き確認をキャンセルしたとき、読み込みに失敗したとき、メッシュを使わない作品を読み込んだとき（それ以前の未表示の依頼も取り消す）、表示までの間に接続済みになったとき。
- **1 回だけ**: 依頼は開いた時点で消える。生徒が接続モーダルを閉じても、次にクラスの流れで読み込むまでは再表示しない。
- 対象外: 先生が提出物を開く経路、クラス外でのファイル / URL 読み込み。

実装: 判定 = `packages/scratch-gui/src/lib/classroom-mesh-connect.js`（純粋関数）、依頼 = `src/containers/use-student-assignment.js` → Redux `classroom.meshConnectPending`、表示 = `src/containers/classroom-mesh-connect-prompt.jsx`。

end-to-end 動作確認: [`tools/playwright-verify/verify-classroom-mesh-connect.mjs`](../../tools/playwright-verify/README.md)。

### 見た目のきまり（デザインシステム）

メッシュの画面は [`../design-system/`](../design-system/) に合わせる。メッシュは「つなぐ」画面なので、接続のモーダルと状態と履歴のウィンドウの見出しは**濃い緑**（`$extensions-tertiary`）で、題は**太字 1.2rem**（白い文字を WCAG の大きい文字にして AA を満たす）。ヘッダーに小さい文字は置かない（接続のモーダルの「ヘルプ」は、どの画面でも本文の下・`meshV2-help`。`src/components/connection-modal/mesh-v2-help-row.jsx`）。

- 操作のボタンは紫: 主ボタン（［つなぐ…］・出席番号の［つなぐ］など）は `$color-primary`、ほかは副ボタン（白・灰色の枠）。緑のボタンは作らない。ホバーの見た目は付けない。
- 選ばれた状態も紫: ウィンドウのタブ（白い地・紫の文字・下の紫の線）、出席番号の自分・選んだ番号、ステージの上のボタンは緑の旗と同じ小さいアイコンのボタンの形（ホバーは淡い紫、開いている間は少し濃い紫 `$color-primary-transparent`）。
- フォーカスは `:focus-visible` で 2px の紫の線（濃い緑の見出しの上は白）。入力欄は紫の枠と輪。
- 色の付いた文字を本文に使わない。「送った／受け取った」はお知らせ・注意のアラートの色の組の札、止まっている知らせは注意のアラートの形。
- 状態と履歴のウィンドウは浮いたパネル（チュートリアルのカードの枠・影・角丸 0.75rem）。
- CSS は `src/css/smalruby-tokens.css` を `@import` して、色・余白・角丸・文字をトークンで書く。

### 状態と履歴のウィンドウ

メッシュがつながっているか・だれとつながっているか・相手の変数の値・送った／受け取ったメッセージを、作品を動かしたまま確かめられる小さなウィンドウ。メッシュのプログラムがうまく動かないときに、生徒が自分で原因を探せるようにするため。

![ステージの上のメッシュのボタン](screenshots/0203-status-button-1300x600.png)

- **開き方**: ステージの上の緑の旗・停止のすぐ右にあるメッシュのボタン（メッシュの拡張を足した作品のときだけ出る。つながっていると右下に緑の点）。ほかに、メニューバーの「メッシュ」→「状態と履歴を見る」、接続済みの画面の［状態と履歴］、スマホではドロワーの「メッシュの状態と履歴」。
- **形**: モーダルではない、動かせる小さなウィンドウ（見出しをドラッグ。画面の外には出ない）。開いたまま作品を動かせる。全画面のステージの上にも出る（全画面で［つなぐ…］を押すと、全画面を解除してから接続の画面を開く）。
- **キーボード**: 開くとフォーカスがウィンドウに移り、閉じると開いたボタンに戻る。Escape で閉じる。タブは左右の矢印キーで切り替える（`tablist` / `tab` / `tabpanel`）。
- **状態**のタブ: 接続（WebSocket / ポーリング / つながっていない）、グループ（合言葉）、つないでいる人数、相手ごとの変数と値・最後に値が届いた時刻。つながっていないときは［つなぐ…］で接続の画面を開く。

  ![状態のタブ](screenshots/0204-status-tab-1300x600.png)

- **相手の見せ方**（名前は集めない）: クラスに参加中は出席番号で「03 番」（自分は「03 番（あなた）」）。クラスの外や番号の無いノード（先生など）は、自分が「あなた」、ほかは初めて見えた順（最初の値が届いた順。値をまだ送っていない相手はそのあと、履歴にだけ出る相手は古い順）に「相手 1」「相手 2」…。同じグループの間は一度付けた番号を変えない（ウィンドウを閉じても同じ）。グループが変わったとき・抜けたときは 1 から付け直す。
- **履歴**のタブ: 送ったもの・受け取ったものを新しい順に、時刻・送った／受け取った・だれ・メッセージの名前・値。ふだんは 3 件、［もっと見る（50 件まで）］で 50 件まで。

  ![履歴のタブ](screenshots/0205-history-tab-1300x600.png)

**見るだけ・サーバーの負担を増やさない**:

- 画面は VM がすでに受け取っている値（`remoteData`）と、VM のメモリの履歴を 1 秒ごとに読み直すだけ。
- 履歴は VM（`MeshV2Service`）がメモリに新しい順で 50 件まで持つ。記録は送受信の処理のあと・別の try で行い、記録に失敗しても送受信や接続には影響しない。作品にもサーバーにも残さない。新しいグループに入ると空にする（切れたあとは残る）。「送った」は実際に送れた（まとめ送りが成功した）ものだけ。同じ名前を 1 秒の間に何回も送ると最後の 1 つしか送らないので、履歴にも 1 つだけ出る。
- 人数は、変数の値を 1 つも送っていない相手や、抜けた相手の古い値もあるので `listNodesInGroup` で確かめる。問い合わせるのはウィンドウを開いたとき・つないだときと、開いている間 30 秒ごと。VM の側でも 30 秒に 1 回までにしている（`refreshGroupNodes`）。ウィンドウを閉じていれば問い合わせない。一覧を知るまでは値の届いた相手を出す。`listNodesInGroup` はホストを返さない（サーバーはホストを `hostId` にだけ記録する）ので、参加するときにグループ一覧の `hostId` を覚えておいて足す。`hostId` が分からないとき（一覧に無いグループに ID で参加したなど）だけ、グループ名の先頭（ホストのノード ID）から足す。一覧を問い合わせたあとに値が届いた相手は、次の問い合わせを待たずに出す。

**data-testid**:

| data-testid | 要素 |
|---|---|
| `mesh-status-button` | ステージの上のボタン（中の点は `mesh-status-button-connected` / `mesh-status-button-disconnected`） |
| `menu-bar-mesh-status` | メニューバーの「状態と履歴を見る」 |
| `mesh-v2-open-status` | 接続済みの画面の［状態と履歴］ |
| `mobile-drawer-mesh-status` | スマホのドロワーの項目 |
| `mesh-status-popup` / `mesh-status-drag-handle` / `mesh-status-close` | ウィンドウ / 見出し（ドラッグ） / 閉じる |
| `mesh-status-panel` | タブの中身（`tabpanel`） |
| `mesh-status-tab-status` / `mesh-status-tab-history` / `mesh-status-tab-practice` | タブ |
| `mesh-status-connection` / `mesh-status-group` / `mesh-status-count` / `mesh-status-connect` | 接続 / グループ / 人数 / ［つなぐ…］ |
| `mesh-status-nodes` / `mesh-status-node` | 相手の一覧 / 1 人ぶん |
| `mesh-status-history` / `mesh-status-history-item` / `mesh-status-history-expand` / `mesh-status-history-empty` | 履歴 / 1 件 / もっと見る・たたむ / まだ無い |

実装: VM = `scratch3_mesh_v2/status-history.js`（履歴とノード一覧の問い合わせ）・`status-snapshot.js`（ウィンドウに渡す値）・`index.js` の `getStatusSnapshot()` / `refreshGroupNodes()`、画面 = `src/components/mesh-status-popup/`・`src/containers/mesh-status-popup.jsx`・`src/components/mesh-status-button/`、表示の決まり = `src/lib/mesh-v2-status.js`、拡張の有無 = `src/lib/use-mesh-v2-presence.js`、開閉 = Redux `meshV2.statusPopupOpen`。

### ポーリングでメッセージを読む位置

WebSocket を使えない学校の通信では、2 秒に 1 回、前に読んだ位置より後ろのメッセージをサーバーに聞く。何人かが同時に送り続けても欠けず、2 回流れないように、次の決まりで読む（`polling-client.js`）。読む回数は変わらない。

- **自分が送っても、読む位置を進めない**。進めると、自分のメッセージより前にある、まだ読んでいないほかの人のメッセージを飛ばす。
- **2 秒戻って読み、読んだものを除く**。サーバーは秒の単位の時刻と、送り主の時計で作る番号（`orderKey`）で並べるので、読んだ位置より前に、あとから入ることがある。グループに入った時刻より前には戻らない。
- 1 回の上限（100 件）まで返ってきたら、次は戻らずに続きを読む。
- 同じ人の同じ名前のメッセージは、新しいものを受け取ったあとに届いた古いものを流さない。
- 読み始める位置は、端末の時計で決める。時計が進んでいる端末は、その時刻になるまで何も読めないので、自分が送ったときに分かるサーバーの時刻まで戻す。

### グループを抜けたあとに届いた返事

変数・メッセージ・接続の維持（ハートビート）・ポーリングの返事が、グループを抜けたあとに届くことがある。前のグループのものなので、成功も失敗も使わない（次のグループを切断しない・「送った」と数えない・次のグループで同じ値の変数を送り忘れない）。

### グループを抜けるときに、まだ送っていないメッセージ

抜ける直前（ふだんは 1 秒、メッシュブースト中は 0.2 秒以内。ブースト中でも前と同じ中身なら 1 秒以内）に送ったメッセージは、まとめ送りを待っているあいだに抜けると捨てる（`cleanup()`）。前のグループ宛てのものなので、次のグループには送らない。前のグループにも届かない。変数の待ち行列は捨てない。つないだときに今ある変数の値を全部送り直すので、待っていた値も今の値に置きかわる。

### メッシュブーストモード

発表などの場面で、グループの全員の送りを 3 分だけ約 5 倍にする。速さと状態は VM（`boost.js`）が決め、画面はその状態を読んで出す。

| 通信 | ふだん | ブースト中 |
|---|---|---|
| 変数を送る | 返事が来てから 1 秒 | 送り始めから 0.2 秒 |
| メッセージのまとめ送り | 1 秒 | 0.2 秒 |
| 読む（ポーリングのとき） | 2 秒 | 0.4 秒 |

ブーストに入ったことが無いグループでは、動きと通信の回数はブーストの無いときと同じ。

**状態**: まだ（`idle`）→ ブースト中（`boosting`）→ 休み中（`resting`）。3 分で必ず休みに入る。休みのあいだは自動では入らず、だれかが絵を押したときだけ、また 3 分速くなる。グループを抜けると「まだ」に戻る。

**画面**: ステージが**全画面のときだけ**、緑の旗・停止ボタンの次にロケットを出す。ふだんの画面は変わらない。

| 状態 | 出るもの |
|---|---|
| まだ | 何も出さない |
| ブースト中 | ロケットと残りのおおよその分。3分 = 残り 2:59〜2:00、2分 = 1:59〜1:00、1分 = 0:59〜0:00。押せない |
| 休み中 | 眠っているロケット。押すと、グループの全員がまた 3 分速くなる |

![ブースト中](screenshots/0208-boost-boosting-1280x800.png)

![休み中](screenshots/0209-boost-resting-1280x800.png)

- 出すのは、生徒として課題に入っていて、メッシュにつながっているときだけ。速くなるのはグループの全員だが、ロケットが出るのは全画面にしている人の画面だけ。
- 始まった・終わったときに、アラートやモーダルは出さない。
- スマホの画面（MobileGui）では出さない。スマホは再生するといつも全画面になるので、VM にも「全画面ではない」と知らせる（動かすたびに自動で入らないように）。スマホの人も、グループのだれかが始めたブーストでは速くなる。
- キーボードで押したときは、ボタンが表示に変わって消えるので、フォーカスを全画面をやめるボタンへ移す。

**自動で入る条件**（全部を満たしたとき。「まだ」からの 1 回だけ）:

- 課題に入っていて、ステージが全画面（画面が `setBoostContext` で知らせる）。入ったあとで全画面をやめても、その 3 分は続く。
- メッシュのグループにつながっている。
- 30 秒以内に操作した（マウス・タッチ・キー・緑の旗）。
- 送りたかった回数が 2 回以上の秒が、直近の 10 秒のうち 8 秒以上ある。

**送りたかった回数**は、送る前の読み捨て・まとめよりも前（`sendData` と `fireEvent` の入口）で数える。実際に送った回数は、どんな作品でも 1 秒に 1 回ほどで頭打ちになり、判断に使えないため。直前と同じ値は数えず、同じフレームの中の変更は 1 回と数える。つないだときの全部の変数の送りと、ほかの人から届いたものは数えない。端末の中で数えるだけで、通信は増えない。

**グループへの合図**: サーバーは変えず、メッセージのまとめ送りに、予約した名前 `__smalruby_mesh_boost__` のイベントを載せる。値は `<id>:<auto|manual>:<残りのミリ秒>`。

- 受け取った側は、再生のキューに入れる前に抜き取る。Scratch のメッセージとして流れず、状態と履歴にも残らない。作品のブロックから同じ名前を送っても、メッシュには送らない。
- 途中から入った人のために、始めた人が 1 分ごとに送り直す。残りの時間は延びない。ポーリングでは、時計の進んだ端末がつないだ直後の合図を読めないことがあるので、始めの 20 秒のあいだに 3 回足す。
- 休み中の人は、自動で始まった合図（`auto`）では起きない。押した合図（`manual`）で起きる。
- 合図を知らない古い版は、速くならないだけで壊れない（履歴に合図の名前が出る）。

**同じ内容は速くしない**: 前に送ったものと同じ値の変数・メッセージは、ブースト中も 1 秒に 1 回のまま送る（捨てない）。中身の変わったものを送るときに一緒に載せる。中身の変わったメッセージを送るときは、待っている変数を先に送り、「変数を入れてからメッセージを送る」の順番を保つ。

**追いこしへの備え**: 前の返事を待たずに送るので、順番が入れかわることがある。

- 同時に返事を待つ数は、変数・メッセージ・ポーリングのそれぞれで 3 つまで。失敗しても 0.2 秒より速くは送り直さない。
- 変数: 返事のサーバーの時刻を比べ、先に送った値があとに書かれていたら、最後の値を送り直す。受け取る側は、時刻の古い値を捨てる。
- メッセージ: 同じ名前の新しいものを受け取ったあとに届いた古いものは流さない。ちがう名前のメッセージどうしは、届いた順に流す。
- ポーリング: 読み方はふだんと同じ（上の「ポーリングでメッセージを読む位置」）。
- グループを抜けたとき: 返事を待っていた送りが、抜けたあとに何本か返ってくる（扱いは上の「グループを抜けたあとに届いた返事」）。

**画面から使う口**（`vm.runtime.peripheralExtensions.meshV2`）:

| 口 | 中身 |
|---|---|
| `setBoostContext({ inAssignment, fullScreen })` | 課題に入っているか・全画面かを知らせる。変わるたびに両方を渡す。拡張を足した直後はどちらも「いいえ」なので、そのときにも渡す |
| `getBoostStatus()` | `{ state, remainingMs }` |
| `resumeBoost()` | 休み中に絵を押したとき。始まれば `true`（課題に入っていない・休み中でないときは `false`） |
| runtime のイベント `MESH_V2_BOOST_CHANGED` | 状態が変わったとき。引数は `getBoostStatus()` と同じ |

**data-testid**: `mesh-boost-boosting`（ブースト中のロケット。押せない）・`mesh-boost-resting`（休み中のロケットのボタン）。

end-to-end 動作確認: [`verify-mesh-v2-boost.mjs`](../../tools/playwright-verify/README.md)（サーバーを通した送りと合図）・[`verify-mesh-boost-screen.mjs`](../../tools/playwright-verify/README.md)（全画面のロケット。サーバーには送らない）・[`verify-mesh-boost-group.mjs`](../../tools/playwright-verify/README.md)（3 人のグループで、本物の画面と作品とサーバーを通す）。

#### ブーストを切る

費用が思ったより多いときなどに、プログラムを直さずに、GitHub の設定（Variables）の `MESH_BOOST` でブーストを切れる。

| `MESH_BOOST` | ブースト |
|---|---|
| `off`（小文字） | 切 |
| 設定なし・空・ほかの値 | 入 |

**切ったとき**:

- 自動でも、絵を押しても、ほかの人の合図でも、速くならない。ロケットは出ず、合図も送らない。通信の回数は、ブーストの無いときと同じ。
- ほかの送りの間隔（`MESH_DATA_UPDATE_INTERVAL_MS` など）は変わらない。
- 出し直す前に開いた画面は、読み直すまで入のまま。切の版と入の版が同じグループにいるときは、入の版の人だけが速くなる。切の版は合図を作品に流さず、「追いこしへの備え」のうち受け取る側（古い値・古いメッセージを捨てる）だけを働かせる。

**本番に効くまでの手順**（ビルドのときに埋めこむ値なので、変えただけでは効かない）:

1. GitHub の Settings → Secrets and variables → Actions → **Variables** で、`MESH_BOOST` を `off` にする（無ければ足す）。
2. Actions の `CI/CD` を、`develop` で **Run workflow** から動かす。`preview_only` は外す。授業の時間（`CLASS_HOURS`）に出すときは `deploy_during_class_hours` も付ける。付けないと本番へは出ず、あとの定期実行でも出ない（定期実行は commit が変わったときだけ出すので、Variables だけの変更には気づかない）。
3. 終わったら、新しく開いた画面（開いていた画面は読み直す）から効く。
4. 元に戻すときは、`MESH_BOOST` を消して、同じように出し直す。

プレビュー（`preview.smalruby.app`）で試すときは、Environment `stg` の Variables に入れて、そのブランチのビルドを流し直す。値を読むのは `boost.js` の 1 か所だけ。

#### 3 人のグループで測った値（stg）

3 人が同じ作品を動かし続けたとき、ブラウザが実際に出した通信の回数（1 人 1 秒あたり）。

| 作品 | 通信 | 送りたかった回数 | ふだんの送り | ブースト中の送り | 倍率 | 費用の倍率（※） |
|---|---|---|---|---|---|---|
| 変数だけを変え続ける | WebSocket | 約 27 | 0.85 | 4.9 | 5.8 倍 | 5.5 倍 |
| 変数だけを変え続ける | ポーリング | 約 25 | 0.80 | 4.9 | 6.2 倍 | 5.8 倍 |
| メッセージを送り続ける（値が変わる） | WebSocket | 約 30 | 1.0 | 5.0 | 5.0 倍 | 4.8 倍 |
| メッセージを送り続ける（値が変わる） | ポーリング | 約 30 | 1.0 | 5.0 | 5.0 倍 | 5.0 倍 |

※ 数えた回数（送り・読み・WebSocket で届いた数）に、[`cost.md`](cost.md) の単価の比を掛けて比べた目安。請求の額から出したものではない。ポーリングのふだんの読みは、stg では 1 秒に 1 回なので、本番の既定（2 秒に 1 回）に直して計算した（stg の設定のままだと、変数 4.2 倍・メッセージ 3.8 倍）。35 分のあいだ動かし続けて、ブーストを 3 分だけ使うと、全体では約 1.3〜1.4 倍になる。

- 変数の倍率が 5 倍をこえるのは、ふだんの間隔を「返事が来てから 1 秒」と数えるため（返事を待つ時間の分、1 秒に 1 回より少ない）。
- 動かし始めてから 7〜8 秒で入る（「多い秒」が 8 つたまったとき）。そのあいだの実際の送りは 1 秒に 1 回ほどのままで、判断には送りたかった回数だけが効いている。全画面にする前から動かし続けていれば、全画面にして操作した直後に入る。
- 入らない場面（1 秒に 1 回だけの変化・同じ値のセットの「ずっと」・同じメッセージの「ずっと」・30 秒操作なし・全画面でない・課題の外）では、送りは 1 秒に 1 回まで。ブーストの無い版で同じ場面を測った値との差は、1 秒に 0.1 回以内。
- 3 人とも、始まりから 180.0〜180.3 秒で休みに入り、送りはふだんの回数に戻る。
- 速く変え続けて止めたあとは、ふだんもブースト中も、3 人の画面の値が最後の値にそろう。

### ひとりで使える練習相手

ペアが休み・学校に来られないなど、ひとりでメッシュのプログラムを作ってデバッグする生徒のための、ブラウザの中だけで動く「相手」。メッシュのウィンドウの「練習相手」のタブで使う。

![練習相手のタブ](screenshots/0206-practice-tab-1300x600.png)

- **並ぶもの**: 作品にあるメッセージと、ステージの（すべてのスプライト用の）変数を自動で並べる（1 秒ごとに読み直す）。
  - **メッセージを送る**: 値の欄（なくてもよい）と［送る］。相手が送ったのと同じように「〜を受け取ったとき」が動き、値つきなら「メッセージの値」がその値になる（スクリプトごと）。
  - **相手の変数**: 作品の変数と、ここで作った変数。値を入れて［入れる］と、相手がその値を持つ（「センサーの値」で読める）。新しい名前で［作る］と相手の変数ができ、メッシュの「センサーの値」のドロップダウンに出る。作った変数は × で消せる（作品の変数は消せない）。
  - **自動の返事**: 「X を受け取ったら Y（値）を送り返す」。生徒の作品が X を送る（「送る」「送って待つ」「といっしょに送る」）と、0.5 秒あとに Y を送り返す。
- **入れる・切る**: 「練習相手を使う」は、開いたとき（ページを開いた・作品を読み込んだ）は切れている。チェックを入れるか、［送る］［入れる］［作る］［足す］を押すと入る。ウィンドウを閉じても動き続ける。
- **動いているしるし**（色だけにしない）: ステージの上のメッシュのボタンに「練習」の文字（ボタンの名前も「メッシュの状態と履歴（練習相手と練習中）」になる）、「練習相手」のタブに点（名前「練習中」）、「使う」の横に「練習中」。ウィンドウを閉じていても、相手の値が「センサーの値」に出ていることが分かるようにするため。
- **状態と履歴**: 入っている間、状態のタブは「つながっていません（練習相手と練習中）」になり、「あなた」（作品の変数）と「相手（練習相手）」（相手の変数）を出す。練習相手が送ったもの・生徒の作品が送ったものは、本物のメッシュと同じ履歴に出る（同じものが 1 秒の間に続いたときは 1 つだけ）。

  ![練習中の状態のタブ](screenshots/0207-status-practice-1300x600.png)

**本物のメッシュと混ぜない**:

- 動くのはメッシュにつないでいないときだけ。サーバーには何も送らない（ブラウザの中で折り返す）。
- つなぎ始めると（つないでいる途中も含む）、その場で練習相手の値と、練習で残した履歴を消し、「使う」を切る。つなぐのに失敗して切れたとき（WebSocket が通らないなど）も切れたままにする（勝手に動き出さない）。つないでいる間はタブを休ませる。切れたあとは、もう一度入れれば使える。
- 1 つの作品（VM）につながる練習相手は 1 つだけ（`loopback.js` が runtime ごとにだれがつないでいるかを覚える）。レッスンの練習相手があるチャレンジを開いているあいだは、こちらは休み、「レッスンの練習相手が動いているので、この練習相手は休みます。」と出す。
- 待っている自動の返事は、メッセージの名前ごとに 1 つ、全部で 100 まで（本物のメッシュの送るキューの上限と同じ）。値は 1,000 文字（JavaScript の `length`）までに切る（本物のメッシュとサーバーの上限と同じ）。
- 練習相手のノード ID は `smalruby-mesh-practice-partner`（本物のノード ID と重ならない）。

**設定は作品に入れない**: 相手の変数と値・メッセージごとの値・自動の返事は、作品ではなくこのブラウザに覚える。提出した作品に練習の設定は混ざらない。

- 作品の ID がある作品（Google ドライブなど）: localStorage に作品の ID ごとに 20 作品まで。
- 作品の ID が無い作品（新しい作品・ファイルから読んだ作品・クラスの課題）: このタブの sessionStorage だけ（タブを閉じると消える）。作品の名前は、既定の名前・同じファイル名・同じ課題名で別の作品とぶつかるので使わない。
- 書くのは生徒が練習相手の設定を変えたときだけ。ページを開いた・作品を変えたときは読むだけで、練習相手を使わない人のブラウザには何も残さない。覚えていない作品に変えたときは、いまの設定をそのまま使う（変えたときに、その作品の設定として覚える）。

**レッスンの練習相手との関係**: 仕組み（ブラウザの中で折り返す・つないでいないときだけ・相手の値はノード ID ごと・返事の数の上限・つないだら外す）は、レッスンの練習相手と同じ。共通の部品は `src/lib/mesh-practice/`（`partner.js` = データの形と決まり、`loopback.js` = 折り返し）に置き、練習相手の形はレッスンと同じ `{name, buttons, replies}`（`set` / `broadcast` に、値つきメッセージの `value` を足したもの）。レッスンの練習相手は、あとからこの部品に乗り換えられる。

**data-testid**:

| data-testid | 要素 |
|---|---|
| `mesh-practice` | 練習相手のタブの中身 |
| `mesh-practice-use` / `mesh-practice-active` | 「練習相手を使う」 / 「練習中」 |
| `mesh-practice-paused` / `mesh-practice-blocked` | つないでいる間の「休みます」 / レッスンの練習相手が動いている間の「休みます」 |
| `mesh-status-button-practice` | ステージの上のボタンの「練習」 |
| `mesh-practice-message` / `mesh-practice-message-value` / `mesh-practice-send` | メッセージの行 / 値 / ［送る］ |
| `mesh-practice-variable` / `mesh-practice-variable-value` / `mesh-practice-variable-set` / `mesh-practice-variable-remove` | 相手の変数の行 / 値 / ［入れる］ / × |
| `mesh-practice-new-variable` / `mesh-practice-add-variable` | 新しい変数の名前 / ［作る］ |
| `mesh-practice-reply` / `mesh-practice-reply-remove` | 自動の返事 / × |
| `mesh-practice-reply-form` / `mesh-practice-reply-on` / `mesh-practice-reply-send` / `mesh-practice-reply-value` / `mesh-practice-add-reply` | 返事を足す欄 / 受け取ったら / 送り返す / 値 / ［足す］ |

実装: 決まり = `src/lib/mesh-practice/partner.js`、折り返し = `src/lib/mesh-practice/loopback.js`（VM は変えない。`remoteData`・`recordMessage`・`startMessageHats`・`startHats` と、ブロックの実行を見る `src/lib/lessons/vm-execution-hook.js` を使う）、ブラウザに覚える = `src/lib/mesh-practice/storage.js`、状態と操作 = `src/lib/mesh-practice/use-mesh-practice-partner.js`（`src/containers/mesh-status-popup.jsx` がいつも呼ぶ）、画面 = `src/components/mesh-practice-partner/`。

### レッスンの練習相手（ブラウザの中で折り返す）

レッスンのメッシュのチャレンジでは、ひとりでも練習できるように「練習相手」を出せる（詳しくは
[`docs/lessons/README.md` の「メッシュの練習相手」](../lessons/README.md#メッシュの練習相手)）。メッシュの拡張は変えず、
ひとりで使える練習相手と同じ共通の部品（`lib/mesh-practice/loopback.js`）が、拡張の受け取り口（`meshService.remoteData` の
`smalruby-mesh-practice-partner`）・履歴と `startMessageHats` / `runtime.startHats` だけを使う。**本物のメッシュでつながっている・つなごうとしているあいだは何もしない**ので、本物のメッシュの動きは変わらない。

チャレンジを変えても（新しい作品を読み込んでも）メッシュのグループのつながりは保たれる（拡張と `meshService` は
作品の読み込みで消えない）。つながったあとに作品を読み込んでも、新しいステージの変数の見張りを付け直すので、「変数を作る」・名前の変更・ブロックでの変更は送られる
（モニターのスライダーで変えた値は、読み込みと関係なくすぐには送られない）。

## 主要ファイル

### scratch-gui

- **拡張機能登録**: `packages/scratch-gui/src/lib/libraries/extensions/index.jsx` — `extensionId: 'meshV2'`
- **接続 UI（接続モーダルの mesh-v2 専用ステップ）**:
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-initial-step.jsx`
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-network-filtered-step.jsx`
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-scanning-step.jsx`
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-classic-methods.jsx` — クラス参加中の生徒の画面で従来の 2 つをたたむ
  - `packages/scratch-gui/src/components/connection-modal/mesh-v2-seat-entry.jsx` / `mesh-v2-seat-pick-step.jsx` / `mesh-v2-seat-wait-step.jsx` / `mesh-v2-seat-status-line.jsx` / `mesh-v2-seat-invite-step.jsx` + `mesh-v2-seat-connect.css` — 出席番号でつながる（画面 1・2・3・5 と「呼ばれています」）
  - `packages/scratch-gui/src/containers/mesh-v2-seat-connect.jsx` — 番号を選ぶ・待ち合わせのコンテナ
- **出席番号でつながるの決まりとデータ**: `packages/scratch-gui/src/lib/mesh-v2-seat-connect.js`（純粋関数）、`packages/scratch-gui/src/lib/mesh-v2-seat-snapshot.js`（照会と一覧の読み直し）
- **状態管理**: `packages/scratch-gui/src/reducers/mesh-v2.js`
- **状態と履歴のウィンドウ**: `packages/scratch-gui/src/components/mesh-status-popup/`、`packages/scratch-gui/src/containers/mesh-status-popup.jsx`、`packages/scratch-gui/src/components/mesh-status-button/`、`packages/scratch-gui/src/components/connection-modal/mesh-v2-open-status-button.jsx`、`packages/scratch-gui/src/lib/mesh-v2-status.js`、`packages/scratch-gui/src/lib/use-mesh-v2-presence.js`
- **メッシュブーストの画面**: `packages/scratch-gui/src/components/mesh-boost-indicator/`（ロケット）、`packages/scratch-gui/src/lib/use-mesh-boost-status.js`（VM の状態を読む）、`packages/scratch-gui/src/lib/mesh-boost-screen.js`（出す条件と残りの分の決まり）、`packages/scratch-gui/src/containers/mesh-boost-context.jsx`（課題・全画面を VM に知らせる）
- **ひとりで使える練習相手**: `packages/scratch-gui/src/lib/mesh-practice/`（`partner.js` / `loopback.js` / `storage.js` / `use-mesh-practice-partner.js`）、`packages/scratch-gui/src/components/mesh-practice-partner/`
- **Ruby 連携**:
  - `packages/scratch-gui/src/lib/ruby-generator/mesh_v2.js` — Ruby コード → mesh ブロック変換
  - `packages/scratch-gui/src/lib/ruby-to-blocks-converter/mesh_v2.js` — mesh ブロック → Ruby コード

### scratch-vm（拡張機能本体）

`packages/scratch-vm/src/extensions/scratch3_mesh_v2/`:

| ファイル | 責務 |
|---|---|
| `index.js` | scratch 拡張ブロック定義、UI 連携。グローバル変数の変更を送るためのフック（`setVariableFunctionHOC`: つないだときにステージの `createVariable` / `setVariableValue` などを包む。作品を読み込み直すとステージが新しくなるので、`PROJECT_LOADED` で新しいステージも包み直す。これで読み込み直したあとも「変数を作る」と名前の変更がすぐ送られる。ブロックでの変更は `data_setvariableto` / `data_changevariableby` のフック（`setOpcodeFunctionHOC`）で送る。モニターのスライダーは変数の値を直接書きかえるので、どちらのフックも通らない。その分は `data-sender.js` の毎フレームの見張りで送る） |
| `mesh-service.js` | ファサード。各 manager mixin を集約 |
| `mesh-client.js` | Apollo Client、GraphQL endpoint URL |
| `subscription-socket.js` | 購読の WebSocket を作る所。自分で閉じた接続の `close` が、あとから新しい購読を切らないようにする |
| `gql-operations.js` | GraphQL queries / mutations / subscription 定義 |
| `network-filter.js` | エラー分類、503 検出、testWebSocket |
| `periodic-sync.js` | WebSocket モード時の 15 秒 fallback と、つないだ直後の数回の取り直し (`fetchAllNodesData`) |
| `polling-client.js` | Polling モードの 2 秒周期 (`pollEvents` / `POLL_GROUP_DATA`) |
| `subscription-manager.js` | WebSocket subscription 受信 |
| `heartbeat-manager.js` | host/member heartbeat と接続タイマー |
| `data-sender.js` | グローバル変数送信 (REPORT_DATA)。`sendChangedGlobalVariables` が毎フレーム（`BEFORE_STEP`）ステージの変数を「最後に送った値」（`latestQueuedData`）と比べ、ブロックを通らずに変わったもの（モニターのスライダーなど）を送る。ブロックで送った値は「最後に送った値」と同じなので 2 回は送らない。送るのは 1 秒の rate limit を通るので、スライダーを動かし続けても REPORT_DATA は 1 秒に 1 回まで |
| `broadcast-receiver.js` | 受信した event を順序保証して Scratch broadcast に流す |
| `event-sender.js` | `fireEvent` キューイング + バッチ送信 + orderKey 生成 |
| `group-lifecycle.js` | createDomain / createGroup / joinGroup / leaveGroup |
| `rate-limiter.js` | `sendData` の rate limit + マージ |
| `utils.js`, `name-search-utils.js` | URL パラメータ、グループ名検索 |
| `seat-naming.js` | 出席番号入りのグループ名・ノード ID の組み立てと読み取り |
| `message-value.js` | 値つきメッセージの値の決まり（文字列にする・1,000 文字で切る・スレッドに持たせるプロパティ名） |
| `status-history.js` | 状態と履歴のウィンドウ用: 送った・受け取ったメッセージの履歴（メモリに 50 件）と、30 秒に 1 回までのノード一覧の問い合わせ |
| `status-snapshot.js` | 状態と履歴のウィンドウに渡す値（接続・人数・相手ごとの変数・履歴）を手元の値だけで作る |
| `boost.js` | メッシュブーストモード（状態・グループへの合図・送りたかった回数・自動で入る条件・ブースト中の送りと読みの決まり） |

### infra/smalruby-mesh-v2 (CDK + AppSync + DynamoDB)

サーバー側実装。詳細は専用ドキュメントを参照：

- [`infra/smalruby-mesh-v2/docs/architecture.md`](../../infra/smalruby-mesh-v2/docs/architecture.md) — システムアーキテクチャ、データフロー、テーブル設計
- [`infra/smalruby-mesh-v2/docs/api-reference.md`](../../infra/smalruby-mesh-v2/docs/api-reference.md) — GraphQL スキーマ完全リファレンス
- [`infra/smalruby-mesh-v2/docs/deployment.md`](../../infra/smalruby-mesh-v2/docs/deployment.md) — デプロイ手順
- [`infra/smalruby-mesh-v2/docs/development.md`](../../infra/smalruby-mesh-v2/docs/development.md) — 開発ガイド
- [`infra/smalruby-mesh-v2/docs/operations.md`](../../infra/smalruby-mesh-v2/docs/operations.md) — モニタリング・コスト・スケーリング

## 関連ブロック

Mesh 拡張機能のブロックは「メッセージ送信」「他ノードの変数読み取り」が中心：

| ブロック ID | 説明 |
|---|---|
| `meshV2_broadcast` | 名前付きイベントを送信 |
| `meshV2_broadcastAndWait` | イベント送信して受信側の処理完了を待つ |
| `meshV2_whenIReceive` | イベント受信時の Hat ブロック |
| `meshV2_getSensorValue` | 他ノードのグローバル変数を読み取り |
| `meshV2_broadcastWithValue` | 値といっしょにメッセージを送る（同じ名前は、値があってもなくても 1 秒の間で最後に送ったものだけ送る。詳細は [`docs/extension-mesh-v2/`](../extension-mesh-v2/README.md#値つきメッセージといっしょに送るとメッセージの値)） |
| `meshV2_messageValue` | そのスクリプトを動かしたメッセージの値 |

> 各ブロックの詳細仕様は [`docs/smalruby-language-spec-extensions.ja.md`](../smalruby-language-spec-extensions.ja.md) を参照。

## 設定・データ永続化

### 環境変数（クライアント側、`.env`）

- `MESH_GRAPHQL_ENDPOINT` — AppSync GraphQL エンドポイント
- `MESH_API_KEY` — API キー
- `MESH_AWS_REGION` — リージョン (`ap-northeast-1`)
- `MESH_BOOST` — `off` でメッシュブーストモードを切る。設定なし・空・ほかの値は入（「[ブーストを切る](#ブーストを切る)」）

### localStorage

- `mesh_v2_domain` — ユーザー固有のドメイン名（CRC32 ハッシュベース）
- `smalruby:meshPracticePartner` — ひとりで使える練習相手の設定（`{version: 1, projects: {'id:<作品 ID>': 設定}}`、20 作品まで）。作品の ID が無い作品は sessionStorage の同じキー（`{version: 1, settings: 設定}`）。作品には入れない

### URL パラメータ

- `?force_polling=1` — Polling モード強制（前からの名前 `?mesh_polling=1` も使える）
- `?mesh=<ドメイン>` — ドメインを指定する（localStorage より優先）

## コスト

詳細試算は **[`cost.md`](cost.md)** を参照。AppSync + DynamoDB の per-operation 単価と production 設定での月額試算を網羅。

## 開発・テスト

mesh は最重要機能のため、関連コードを変更したときは必ず **Playwright によるデグレ確認** を実施する。手順は `.claude/rules/scratch-gui/mesh.md` の「デグレ確認手順」を参照（heartbeat TTL の関係で 5 分以内に完了させること）。

```bash
# 単体テスト
bin/dx bash -c "cd packages/scratch-vm && npm exec tap -- test/unit/mesh_service_v2*.js"

# integration test
bin/dx bash -c "cd packages/scratch-vm && npm exec jest test/integration/extensions/mesh-v2-*.test.js"
```

## 関連ドキュメント

- [`cost.md`](cost.md) — AWS コスト試算
- [`docs/extension-mesh-v2/`](../extension-mesh-v2/) — 拡張機能としての観点 (準備中、本ページとの分担は要検討)
- `.claude/rules/scratch-gui/mesh.md` — クライアント側開発ルール、デグレ確認手順
- `.claude/rules/infra/smalruby-mesh-v2.md` — サーバー側開発ルール

## 関連 Issue / PR

- 旧 Mesh (v1) → v2 移行: 複数の関連 Issue
- Issue #554 (pollGroupData 統合) — PR #564
- Issue #555 (プロトコルロギング) — PR #557
- Issue #556 (orderKey によるイベント順序保証) — PR #563
- Issue #566 (mesh-service.js 責務分割) — PR #569
- Issue #592 (Skyway 停止対応によるバックパック自動マイグレーション)
