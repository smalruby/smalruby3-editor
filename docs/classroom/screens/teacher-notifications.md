# 先生: お知らせセンター（🔔）

- **部品**: `teacher-notifications.jsx`・`teacher-notifications-list.jsx`
- **出る所**: クラス管理のヘッダーの右端。送る側は [admin の docs](../../admin/README.md)
- **画像の撮り直し**: 撮るスクリプトが無い（手で撮る）

![お知らせセンター](../screenshots/0218-teacher-notifications.png)

クラス管理のヘッダーの右端は **アバターメニュー**（メール頭文字 + ▼）に固定。その左に **白一色のベル**（お知らせ）を置く。運営（Admin）からのお知らせが届くと未読数バッジが付く。

- **アバターメニュー**: メール頭文字（`kouji@…`→`K` / `kouji.takao@…`→`KT`）の丸アイコン + ▼。クリックでポップアップ（メール表示 + ログアウト。将来の設定項目もここに集約）。紫背景で視認できる白丸 + 紫文字
- パネルは、**外側を押しても閉じる**（マウス・タッチ・キーボードのどれでも。名前のメニューや ⋮ のメニューと同じ `use-dismiss-menu.js`）。開いたまま名前を押すと、パネルが閉じて名前のメニューが出る（［ログアウト］がパネルの下に隠れない）。パネルの中（⋮ のメニューを含む）と、あとから出た確認（ダイアログ・採点の画面の下の行に出る「[離れるときの確認](teacher-grading.md#離れるとき)」）を押しても閉じない（［キャンセル］［採点を続ける］のあと、押したお知らせへフォーカスが戻る）
- ベルのクリックで一覧パネルを開閉。**開くだけでは既読にしない**（バッジは残る）。既読はパネルヘッダーの **⋮ メニュー**から明示的に行う
- パネルは **先頭 5 件**のみプレビュー表示。ヘッダーの **⋮ メニュー**に「**すべて既読にする**」「**お知らせを開く**（全件一覧ページ・`teacher-notifications` フェーズ・**10 件/ページ**）」。一覧は件数に関係なく開ける
- お知らせ本文をクリックすると、`link` の種類に応じて該当画面へジャンプ（`kind: 'classroom'` → そのクラスを選択して課題詳細へ / `kind: 'shared-mine'` → みんなの課題の自分の投稿へ）。未知の kind は無視（前方互換）
- みんなの課題の自分の投稿へは、クラスの一覧を読み終わってから移る（クラスの中の画面のため）。まだ読んでいるときは、[クラス一覧](teacher-class-list.md)で「読み込み中…」を出して待つ。前に読めなかったときは読み直し、それでも読めなければ、クラス一覧の「クラスを読み込めませんでした。」で止まる。待つあいだに別の画面・別のお知らせを開いたら移らない。「みんなの課題を開くには、先にクラスを作成してください。」は、読み終わって使えるクラスが 1 つも無いときだけ出す
- 行き先の課題が先生の課題の一覧に無いとき（削除された・管理できなくなった）は、API を呼ばずに「このお知らせの課題は見つかりませんでした。…」を出す。アーカイブ済みなら「…アーカイブされています。開くには、アーカイブから戻してください。」を出す。一覧を読み込む前と、一覧の読み込みに失敗したときは、これまでどおり API で開く。詳細を開くときも、`getClassroom` の 404 をほかの呼び出しの 401 より先に見て「見つかりません」と出す（課題が無いことをログインの期限切れと取りちがえて、自動のログインし直しを始めない）
- **全件一覧ページ**のヘッダーは「クラス管理 › **お知らせ**」（「クラス管理」でトップ=クラス一覧へ戻れる）+ **左下に「戻る」ボタン**（キャンセルが不適切な画面のポリシー）
- **取得は 1 日 1 回**（コスト削減）: その日はじめてクラス管理を開いたときだけ `GET /notifications` を 1 回呼び、localStorage に日付つきでキャッシュ。同じ日の再オープンは API を叩かない（旧 60 秒ポーリングは廃止）。共有 PC 対策として、先生のログインの ID（`sub`。メールアドレスは使わない）でキャッシュを識別し、ログアウト・ログイン切れで消す。取得エラーはクラス管理本体に影響させない（表示しない）。※その日の初回取得後に届いたお知らせは翌日反映（運営連絡は多くて週 1 回程度の前提）
- 送信側は Admin SPA（課題詳細の「先生へのお知らせ」フォーム → `POST /admin/notifications`）。`docs/admin/README.md` を参照

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-notifications-button` | button | ベル（クリックでパネル開閉） |
| `classroom-notifications-badge` | span | 未読数（10 以上は「9+」。未読 0 で非表示） |
| `classroom-notifications-panel` | div | 一覧パネル（先頭 5 件プレビュー） |
| `classroom-notifications-menu-button` | button | パネルヘッダー右の ⋮ |
| `classroom-notifications-menu` | div | ⋮ メニュー |
| `classroom-notifications-mark-all-read` | button | すべて既読にする（未読 0 で無効） |
| `classroom-notifications-open-all` | button | お知らせを開く（全件一覧ページへ） |
| `classroom-notification-item-{notificationId}` | button | パネル内のお知らせ 1 件（クリックでリンク先へ + パネルを閉じる） |
| `classroom-notification-unread-dot` | span | 未読ドット（未読アイテムのみ） |
| `classroom-notifications-empty` | div | お知らせ 0 件のとき |
| `classroom-notifications-page` | div | 全件一覧ページ（`teacher-notifications` フェーズ） |
| `classroom-notifications-back` | button | 左下の「戻る」（クラス一覧へ） |
| `classroom-notification-page-item-{notificationId}` | button | 一覧ページ内のお知らせ 1 件 |
| `classroom-notifications-page-list` / `classroom-notifications-page-empty` | ul / p | 一覧ページの一覧 / 0 件のとき |
| `classroom-notifications-pager` / `classroom-notifications-prev` / `classroom-notifications-next` | div / button | ページャ（10 件/ページ） |
