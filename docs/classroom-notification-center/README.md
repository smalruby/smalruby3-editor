# クラス管理 お知らせ通知センター & 課題共有パイプライン（トピック集約）

> **🆕 Smalruby 独自** — topic ブランチ `topic/classroom-notification-center` で実装した 3 つの EPIC を横断的にまとめた紹介ページ。各機能の一次ドキュメントは下記のとおり別にあり、ここは**全体像とスクリーンショットの集約**です。

運営（Admin）が良い課題を見つけ → 先生に届け（みんなの課題の推薦は投稿者本人、ほかは課題を管理する先生の全員） → 先生が「みんなの課題」へ公開する、という一連の流れを支える 3 機能：

| EPIC | 機能 | 一次ドキュメント |
|------|------|-----------------|
| #1111 | お知らせ通知センター（通知の共通土台） | [`docs/classroom/`](../classroom/screens/README.md) ・ [`docs/admin/`](../admin/README.md) |
| #1110 | Admin による課題推薦（限定公開 → みんなの課題への発展） | [`docs/assignment-sharing/`](../assignment-sharing/README.md) ・ [`docs/admin/`](../admin/README.md) |
| #1106 | 有益な課題を先生に「みんなの課題へ共有」促す | [`docs/classroom/`](../classroom/screens/README.md) ・ [`docs/admin/`](../admin/README.md) |

## パイプライン

```
限定公開（合言葉・内輪／先生）
  → 運営が把握（限定公開タブ #1110 / 有益候補ダッシュボード #1106）
  → 推薦・推奨（お知らせ #1111 が先生に届く）
  → 全体公開（CC BY 4.0 同意して先生本人が公開）
```

- 公開は著作権（CC BY 4.0）の都合で**必ず先生本人**が行う（運営は代理公開しない）
- 2 つの「気づき」経路（#1110 の推薦 / #1106 の共有推奨）は、どちらも #1111 のお知らせ🔔 に集約され、説明の青いボタンで該当画面へ移る

## 決まり

ベル・先生メニューの「!」・大事なお知らせの帯は、ページに 1 つの置き場（`lib/teacher-notifications-store.js`）の同じ結果を見る。画面の見た目と動きは [お知らせセンターの画面](../classroom/screens/teacher-notifications.md)。

### 分け方と並び

- 全員へのお知らせ（`broadcasts`）は「大事なお知らせ」か「新しいこと」、個別のお知らせ（`notifications`）は「あなたへ」。見出しの中は新しい順
- 全員へのお知らせは、終わりの日が来たら、取り直さなくても消える
- 日付は、全員へのお知らせは日だけ（出し始める日）、個別は日時

### 取得

- 取りに行くのは、ログインしたとき・クラス管理を出したとき・ベルを開いたとき・全件のページを開いたとき
- **1 分以内は前の結果**を使う。一部でも読めなかったときは、1 分以内でも取り直す
- 読めなかった分（API が `null` を返した・通信の失敗）は、前の結果のまま。前の結果も無ければ「お知らせを読めませんでした」。クラス管理そのものは止めない

### 既読

- 説明を開いた 1 件と、「すべて既読にする」で**受け取っている分だけ**が既読になる。まだ届いていないものを読んだことにしない
- 押したときに画面へ付けて送る。送れなければ端末に覚え、次に取るときとログアウトの前に 1 回送り直す（ログアウトは待たせない）
- 付けた印は、あとから遅れて来た返事では戻らない
- 大事なお知らせの帯の × は、全員へのお知らせを閉じる印（`dismissedAt`）を付け、既読にもする。一覧には残る

### 端末の控え

localStorage の `smalruby:classroomNotifications` に、先生のログインの ID（`sub`）・取った時刻・お知らせ・まだ送れていない印を置く。メールアドレスは置かない。ほかの先生のもの・前の形のものは読まずに消し、ログインが終わると消す。ID の分からないトークン（検証用）では何も置かない。

控えは、同じブラウザのほかのタブも書く。書く前と印を送る前に控えを読み直し、ほかのタブが付けた印を引き継ぐ。

- まだ送れていない印は、気づいたタブからも送る。同じ印が 2 つのタブから 1 回ずつ届いても、サーバーの結果は同じ。自分が送り終えた印（400 で受け付けられなかったものも）は、控えに戻っていても引き継がない
- 既読・閉じた時刻は、そのタブの画面にも付ける。ほかのタブへすぐには伝わらない（次に控えを読み直したときに付く）
- 一度あった控えが消えているか、ほかの先生のものに替わっていれば、ほかのタブでログインが終わったということ（ログアウトのほか、開いたタブがログインを引き継げなかったときも）。控えができる前なら、ログインの記録（`smalruby:classroomTeacher`）が消えたことで見分ける。開いたままのタブは控えを作り直さない（そのタブの画面とサーバーへの保存は、そのまま動く。送れなかった印は、そのタブを閉じると消える）

### 主要ファイル（`packages/scratch-gui/src/`）

| ファイル | 役目 |
|---|---|
| `lib/teacher-notifications.js` | 合わせる・見出しに分ける・5 件と 10 件に切る・行き先を読む（計算だけ） |
| `lib/teacher-notifications-store.js` | 取得・既読・送り直し・端末の控え |
| `lib/share-suggestion-group.js` | 共有のすすめを開くクラスを選ぶ |
| `containers/use-teacher-notifications.js` | パネルと全件のページの開け閉め |
| `containers/use-notification-target.js` | 行き先を確かめて移る |
| `components/classroom-teacher-modal/teacher-notification*.jsx` | 画面 |

## スクリーンショット

| ファイル | 内容 |
|---------|------|
| `screenshots/0101-notification-bell.png` | #1111 タイトルバーの 🔔 + 未読バッジ |
| `screenshots/0102-notification-panel.png` | #1111 お知らせ一覧パネル（3 つの見出し） |
| `screenshots/0103-admin-notify-form.png` | #1111 管理 SPA の先生へのお知らせ送信フォーム |
| `screenshots/0201-mine-recommended-badges.png` | #1110 先生「自分の投稿」の 限定公開 / 推薦 バッジ |
| `screenshots/0202-broaden-form.png` | #1110 全体公開フォーム（編集モード） |
| `screenshots/0203-admin-shared-recommend.png` | #1110 管理 SPA 限定公開タブ + 推薦の確認 |
| `screenshots/0301-share-suggestion-banner.png` | #1106 課題詳細の共有促しバナー |
| `screenshots/0302-board-share-suggested.png` | #1106 課題一覧（ボード）の「共有おすすめ」マーク |
| `screenshots/0303-admin-recommend-sharing.png` | #1106 管理 SPA クラス詳細の共有推奨の確認 |
| `screenshots/0304-admin-overview-candidates.png` | #1106 俯瞰ダッシュボードの有益候補 |

## 機能紹介プレゼン（HTML）

人間が機能を把握するための HTML スライドは **git 管理外の `notes/topic-classroom-notification-center/index.html`** にあります（上記スクリーンショットを相対パスで参照。ブラウザで直接開けます）。
