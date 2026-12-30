# Mesh v2 — 状態と履歴のウィンドウ

> 全体は [`README.md`](README.md)。

つながりの状態・相手の変数・送受信の履歴を見る小さなウィンドウ。

## 状態と履歴のウィンドウ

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
