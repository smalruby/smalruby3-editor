# 先生: お知らせセンター（🔔）

- **部品**: `teacher-notifications.jsx`（ベルとパネル）・`teacher-notifications-list.jsx`（全件のページ）・`teacher-notification-sections.jsx`（見出しと一覧）・`teacher-notification-detail.jsx`（説明）・`teacher-important-band.jsx`（大事なお知らせの帯）
- **出る所**: クラス管理のヘッダーの右端。送る側は [admin の docs](../../admin/README.md)
- **画像の撮り直し**: `tools/playwright-verify/verify-notification-center.mjs`（`layout` か `band` を付けて流すと、`tmp/notification-*.png` に撮る）

![お知らせセンター](../screenshots/0218-teacher-notifications.png)

クラス管理のヘッダーの右端は **アバターメニュー**（メール頭文字 + ▼）に固定。その左に **白一色のベル**（お知らせ）を置く。読んでいないお知らせがあると、数のバッジが付く（10 件以上は「9+」）。取得・既読・端末の控えの決まりの正は [お知らせセンターの docs](../../classroom-notification-center/README.md#決まり)。

- **アバターメニュー**: メール頭文字（`kouji@…`→`K` / `kouji.takao@…`→`KT`）の丸アイコン + ▼。クリックでポップアップ（メール表示 + ログアウト。将来の設定項目もここに集約）。紫背景で視認できる白丸 + 紫文字
- パネルは、**外側を押しても閉じる**（マウス・タッチ・キーボードのどれでも。名前のメニューや ⋮ のメニューと同じ `use-dismiss-menu.js`）。開いたまま名前を押すと、パネルが閉じて名前のメニューが出る（［ログアウト］がパネルの下に隠れない）
- パネルが画面に入りきらないときは、一覧か説明の本文だけがスクロールする。題・⋮・青いボタンは、いつも見える

## 大事なお知らせの帯

![大事なお知らせの帯](../screenshots/0286-teacher-important-band.png)

まだ閉じていない「大事なお知らせ」があるとき、ログイン画面のほかのどの画面でも、ヘッダーのすぐ下（[知らせの帯の場所](common-teacher.md)）に橙の帯を出す。

- 出すのは、出し始めた日が新しい **1 件の題**と「**ほか N 件**」。N は、まだ閉じていない残りの数（0 なら出さない）
- ［くわしく］は、その 1 件の説明をベルのパネルで開く（既読になる）。「ほか N 件」は、パネルの一覧を開く。帯のボタンはパネルの下に隠れるので、フォーカスは説明の題か一覧の見出しへ移る。パネルを閉じると、フォーカスは押したボタンへ戻る
- **×** は、出ている 1 件だけを閉じ、次の 1 件を出す。既読にもなり、ほかの端末でも出なくなる。一覧には、終わりの日まで残る。続けて 2 回押しても（ダブルクリック）、次の 1 件は閉じない。最後の 1 件を閉じると、フォーカスは画面へ移る
- × を押すまでは、［くわしく］で読んでも「すべて既読にする」でも残る。終わりの日が来たら、取り直さなくても消える
- 高さは 1 行。1023px 以下の画面だけ、長い題を 2 行まで出す。入りきらない題は「…」で、［くわしく］で全部読める
- 低い画面（高さ 500px 以下・スマホの横）では、帯のぶん下の画面が低くなって一覧や席がつぶれないよう、クラスと課題の画面は帯が無いときの高さのまま送る。採点の画面は、手順のボタンを下に留めたまま、中の枠に最小の高さを残す。× で閉じれば元に戻る

| 課題の画面 | スマホの横（667×320・長い題） |
|---|---|
| ![課題の画面の帯](../screenshots/0287-teacher-important-band-assignment.png) | ![スマホの帯](../screenshots/0288-teacher-important-band-phone.png) |

## 一覧

- 見出しは **大事なお知らせ → 新しいこと → あなたへ** の順。お知らせが無い見出しは出さない
- パネルに出すのは **5 件**まで。どの見出しからも新しい 1 件ずつを出し、残りを上の見出しから詰める
- 本文は 3 行まで。続きがあれば「…」
- 開くだけでは既読にしない。ヘッダーの **⋮** に「**すべて既読にする**」と「**お知らせを開く**」（全件のページ）
- 一度も読めていないときは「読み込み中…」、読めなかったときは「お知らせを読めませんでした」。前に読めた分があれば、それを出したままにする

## 説明

![お知らせの説明](../screenshots/0284-teacher-notification-detail.png)

- お知らせを押すと、同じパネルの中で説明に変わる。その 1 件だけが既読になる。題へフォーカスが移り、「← お知らせの一覧」か Escape で戻ると、押したお知らせへ戻る
- 行き先があれば、青いボタンを出す。押すとパネルが閉じて移る

  | 行き先 | 青いボタン | 移る先 |
  |---|---|---|
  | 課題（`classroom`） | 課題を開く | その課題の詳細 |
  | 課題で、共有のすすめ（`share_suggestion`） | 共有の画面を開く（上に「共有するときにすること」の 3 つ） | その課題の共有の画面。課題がどのクラスにも入っていなければ、先頭のクラスで開く |
  | 自分の投稿（`shared-mine`） | 自分の投稿を開く | みんなの課題の「自分の投稿」 |
  | 使い方のページ（`guide`） | 使い方のページを開く | 新しいタブ |

- 知らない行き先には、ボタンを出さない（あとから増えた行き先でも、本文は読める）
- **行き先が無いとき**は、ボタンの代わりに理由を出す。説明を開いたときと、ボタンを押したときの 2 回確かめる。確かめられなかったとき（通信の失敗）は、ボタンを出す

  ![行き先が無いとき](../screenshots/0285-teacher-notification-gone.png)

  | 理由 | 文 |
  |---|---|
  | 課題が無い・管理できない | このお知らせの課題は見つかりませんでした。… |
  | 課題・クラスがアーカイブ済み | アーカイブから戻すと開けること |
  | 投稿が無い | この投稿は見つかりませんでした。削除されたか、公開をやめています。 |
  | 投稿がほかの先生のもの | この投稿は、共有した先生だけがここから開けます。 |

- **書きかけがあるとき**は、青いボタンで「変更を破棄しますか？」を出し、パネルを閉じる。［キャンセル］のあとベルを押すと、1 回だけ同じ説明から始まる。採点の画面では「[離れるときの確認](teacher-grading.md#離れるとき)」を画面の下に出し、パネルは開いたままにする。お知らせを読むだけなら聞かない。「お知らせを開く」は画面が変わるので聞く
- **いま開いている課題**が行き先なら、聞かずにパネルだけを閉じる（書きかけは残る）
- クラスでの作業が進んでいるあいだは、読むことはできるが、移る青いボタンは押せない
- みんなの課題の自分の投稿へは、クラスの一覧を読み終わってから移る（クラスの中の画面のため）。まだ読んでいるときは、[クラス一覧](teacher-class-list.md)で「読み込み中…」を出して待つ。読めなければ、クラス一覧の「クラスを読み込めませんでした。」で止まる。待つあいだに別の画面・別のお知らせを開いたら移らない。「みんなの課題を開くには、先にクラスを作成してください。」は、読み終わって使えるクラスが 1 つも無いときだけ出す
- 課題の詳細を開くときは、`getClassroom` の 404 をほかの呼び出しの 401 より先に見て「見つかりません」と出す（課題が無いことをログインの期限切れと取りちがえて、自動のログインし直しを始めない）

## 全件のページ

- ヘッダーは「クラス管理 › **お知らせ**」。**10 件ごと**にページを分け、見出しはページごとに出す
- お知らせを押すと、同じページの中で説明に変わる。「← お知らせの一覧」で、元のページへ戻る
- 左下に「戻る」（クラス一覧へ）

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-important-band` | section | 大事なお知らせの帯（無いときは出ない） |
| `classroom-important-band-title` | span | 出ている 1 件の題 |
| `classroom-important-band-more` | button | 「ほか N 件」（ベルの一覧を開く） |
| `classroom-important-band-detail` | button | ［くわしく］（説明を開く） |
| `classroom-important-band-close` | button | ×（この 1 件を閉じる。名前は「「{題}」を閉じる」） |
| `classroom-notifications-button` | button | ベル（クリックでパネル開閉） |
| `classroom-notifications-badge` | span | 未読数（10 以上は「9+」。未読 0 で非表示） |
| `classroom-notifications-panel` | div | パネル（一覧か説明） |
| `classroom-notifications-heading` | span | 一覧の見出し「お知らせ」（帯から開いたときにフォーカスが来る） |
| `classroom-notifications-menu-button` | button | パネルヘッダー右の ⋮ |
| `classroom-notifications-menu` | div | ⋮ メニュー |
| `classroom-notifications-mark-all-read` | button | すべて既読にする（未読 0 で無効） |
| `classroom-notifications-open-all` | button | お知らせを開く（全件一覧ページへ） |
| `classroom-notification-item-{notificationId}` | button | パネルの中のお知らせ 1 件（押すと説明） |
| `classroom-notifications-section-{category}` | h3 | 見出しのまとまり（`important` / `news` / `personal`） |
| `classroom-notifications-scroll` | div | パネルの一覧のスクロールする所 |
| `classroom-notifications-loading` / `classroom-notifications-failed` | p | はじめて読んでいるとき / 読めなかったとき |
| `classroom-notification-detail` | div | 説明（パネルと全件のページ） |
| `classroom-notification-detail-body` | div | 説明のスクロールする所 |
| `classroom-notification-back` | button | 「← お知らせの一覧」 |
| `classroom-notification-close` | button | 説明の × （パネルだけ） |
| `classroom-notification-go` | button / a | 青いボタン（使い方のページはリンク） |
| `classroom-notification-share-steps` | div | 「共有するときにすること」 |
| `classroom-notification-checking` | p | 行き先を確かめているとき |
| `classroom-notification-reason` | p | 行き先が無い理由 |
| `classroom-notification-unread-dot` | span | 未読ドット（未読アイテムのみ） |
| `classroom-notifications-empty` | div | お知らせ 0 件のとき |
| `classroom-notifications-page` | div | 全件一覧ページ（`teacher-notifications` フェーズ） |
| `classroom-notifications-back` | button | 左下の「戻る」（クラス一覧へ） |
| `classroom-notification-page-item-{notificationId}` | button | 一覧ページ内のお知らせ 1 件 |
| `classroom-notifications-page-list` / `classroom-notifications-page-empty` | div / p | 一覧ページの一覧 / 0 件のとき |
| `classroom-notifications-pager` / `classroom-notifications-prev` / `classroom-notifications-next` | div / button | ページャ（10 件/ページ） |
