# みんなの課題（共有課題ライブラリ）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

先生が自分で作成した課題（説明ページ + スタータープロジェクト + 補足資料 URL）を**インターネットを通じて全国の先生に共有し、再利用できる**仕組み。他の先生は共有された課題を閲覧・絞り込みし、自分のクラスに取り込むとスタータープロジェクトごと読み込まれ、そのまま授業を進められる。

設計の正典: EPIC #1066 / スパイク #1067 の Decision Log（D1〜D12）。

## 目次

| ドキュメント | 内容 |
|-------------|------|
| 本 README | 機能全体像・主要ファイル・設定 |
| [運用手順書](operations.md) | 通報対応（モデレーション）の運用者向け手順 |
| [../classroom/architecture.md](../classroom/architecture.md) | API ルート・データモデル（「みんなの課題」セクション） |
| [../classroom/testing.md](../classroom/testing.md) | data-testid 一覧（`shared-*`） |

## 全体像

```text
先生A（共有する側）                          先生B（使う側）
課題詳細 →「この課題を共有」                  課題ボード →「みんなの課題からさがす」
  タイトル・属性（学校種×学年×教科×タグ）        カタログ（新着順・絞り込み）
  補足資料URL（指導案など・https のみ）    →     詳細（説明ページ・© 表示名 / CC BY 4.0）
  表示名・所属 / CC BY 4.0 同意                  「このクラスに取り込む」→ 授業開始
```

- **閲覧・投稿とも先生ログイン必須**（D1）
- **ライセンスは CC BY 4.0 に統一**（D2）: 投稿時に同意、クレジットは表示名。取り込み後の改変・授業利用は自由
- **共有はスナップショット**: 投稿後にクラス側の課題を変えても共有側は変わらない（更新は「自分の投稿」から上書き、D10）。取り込みも独立コピー（元の更新に追従しない）
- **共有データは保存期限（TTL）の対象外**（D7・永続）。クラス機能の 90 日 TTL とは分離
- **プロフィールは最小限**（D6）: 表示名（必須）+ 所属表記（任意）のみ。メール・実名は保持しない
- **補足資料 URL**（D4）: https のみ。入力時に「学習指導案・授業スライドなど授業の進め方がわかる資料（Google ドライブ / ドキュメントの閲覧リンク推奨）」と明示し、閲覧側は確認のダイアログ（「外部のサイトを開きますか？」と開く先の名前）を挟む
- **モデレーションは事後対応型**（D3）: 通報 → 運用 CLI で unpublish（[operations.md](operations.md)）。Admin SPA（EPIC #1073）完成後は管理画面に移行

## 画面

### 共有フォーム（課題詳細 →「この課題を共有」）

![共有フォーム](screenshots/0101-share-form.png)

公開範囲で「全体公開（みんなの課題）」を選ぶと出る。欄にはいつも見えるラベルを付け、プレースホルダーは「例: …」だけにする。任意の欄には「（なくてもよい）」を添える。

- いつも出す欄: 題名・説明・学校の種類・教科・対象の学年・CC BY 4.0 の同意。
- 「詳しい設定」に畳む欄: コマ数・タグ・補足資料の URL（ガイダンス付き）・表示名・所属。閉じていても「コマ数: なし・タグ: 甲子園・補足資料: なし・表示名: るびお / 島根県」のように、いまの値を 1 行で出す。https でない URL が入っているときは、その 1 行にも「URL は https:// で始まる必要があります」を出す。
- 表示名は必須なので、まだ入れていない（localStorage に覚えていない）ときは「詳しい設定」を開いた状態で始める。
- CC BY の同意はふつうのチェックボックスと説明（注意の色の地を使わない）。
- ［キャンセル］（左）と［共有する］（右）はクラス管理のボタン（`ClassroomButton`）。畳むことで、1300×600 でも［共有する］はスクロールせずに見える。「詳しい設定」を開いて本文がスクロールしても、ボタンの行は下に固定して見えたままにする（測り方は `tools/playwright-verify/verify-shared-form-viewport.mjs`）。

### カタログ（課題ボード →「みんなの課題からさがす」）

ボードのサブ画面（左上の ✕ で課題一覧へ戻る・ボードの中身は隠す）。絞り込み（学校の種類・教科・学年・タグ）はラベル付きで、選ぶとすぐ絞り込む（タグは Enter か、入力が止まって 0.5 秒で）。カードの学校・教科・学年は補助の文字、タグは「#タグ」、推薦は緑の枠・限定公開は灰色の枠の札（文字で意味を書く）。

![カタログ](screenshots/0102-catalog.png)

### 詳細プレビュー（クレジット・補足資料リンク・取り込み）

1 枚のサブ画面（左上の ✕ で一覧へ・見出しは課題の題）。主ボタンは右下の［このクラスに取り込む］1 つ（左に［キャンセル］）。取り下げる・再公開・通報は見出しの行の右端の ⋮ へ（自分の限定公開の「みんなの課題に公開」は ⋮ の先頭）。通報は ⋮ から開く確認のダイアログ（クラス管理の確認の部品 `ClassroomConfirmDialog`。右下に［キャンセル］［通報を送る］）で、理由の欄にラベル「通報の理由」と、その横に補助の文字「（必須・200字まで）」。プレースホルダーは「例: 内容が教育に適さない画像を含んでいる」。空・空白だけでは送れない。

補足資料は、外部リンクのアイコンの付いた文字のボタン「補足資料（学習指導案など）」。押すと確認のダイアログ「外部のサイトを開きますか？」が出て、開く先の名前（例: docs.google.com）と「リンク先の内容は投稿者が管理しています。」を示す。［開く］（はじめからフォーカス）で新しいタブに開き、［キャンセル］か Esc でダイアログだけを閉じる（形はクラス管理の確認のダイアログ・[`../design-system/components/confirm.md`](../design-system/components/confirm.md)）。

![詳細プレビュー](screenshots/0103-detail.png)

### 取り込み完了（ボードに新しい課題として出現）

授業のタブ（課題一覧）に戻り、画面の左下にトースト（デザインシステムの成功の色の組。`docs/design-system/components/alerts.md` の「知らせの使い分け」）が出て、［課題を開く］で取り込んだ課題を開ける。トーストは 10 秒で消える（✕ でも閉じる）。限定公開を全体公開に広げたあとの「みんなの課題に公開しました。」も、同じ左下のトースト（5 秒）で知らせる。

![取り込み完了](screenshots/0104-imported.png)

## 限定公開と運営の推薦（#1109 / #1110）

共有時に**公開範囲**を選べる: `public`（みんなの課題カタログ）/ `limited`（**合言葉限定公開** — 参加コード同型の合言葉を知っている人だけが取り込める内輪公開。CC BY 同意・属性・著者名は任意）。

```text
限定公開（合言葉・内輪）→ Admin が把握（限定公開タブ）→ 推薦 → 先生が全体公開に広げる
```

- **推薦（Admin）**: 運営が Admin SPA から「推薦する」と、`recommendedAt`/`recommendedBy` が付き、**作成した先生へお知らせセンター（#1111・`link.kind='shared-mine'`）で通知**が届く。取り消しは通知なし（audit のみ）
- **推薦印（先生）**: 「自分の投稿」のカードに「推薦」バッジ（限定公開バッジと並ぶ）。詳細には推薦済みの注記
- **全体公開への発展（先生）**: 自分の限定公開の詳細に「**みんなの課題に公開する**」。共有フォームが**編集モード**（既存メタデータが初期値）で開き、全体公開に必要な属性・著者名・**CC BY 4.0 同意（改めて必須）**を揃えて送信すると `PATCH visibility: 'public'` でカタログに載る
- 推薦通知をクリックすると「自分の投稿」へ直接ジャンプする（クラス未選択ならアクティブな先頭クラスを開いてから表示）

### 自分の投稿の推薦バッジ

![自分の投稿と推薦バッジ](screenshots/0105-mine-recommended.png)

### 全体公開フォーム（編集モード）

![全体公開フォーム](screenshots/0106-broaden-form.png)

## 主要ファイル

### バックエンド（infra/smalruby-classroom）

| ファイル | 役割 |
|---------|------|
| `lambda/handler.ts` | `/shared-assignments` 系 7 エンドポイント（共有・一覧・詳細・取り込み・更新・取り下げ・通報）、タクソノミ/URL/プロフィールのバリデータ、`buildSharedSnapshot` |
| `lambda/shared-admin-lib.ts` | 通報対応 CLI の純粋ロジック |
| `bin/shared-assignments-admin.ts` | 通報対応 CLI（dry-run 既定） |
| `lib/classroom-stack.ts` | `SharedAssignments`（TTL なし・prod RETAIN + PITR・GSI×2）/ `SharedAssignmentReports`（TTL 90日）/ 専用バケット（lifecycle なし） |

### フロントエンド（packages/scratch-gui）

| ファイル | 役割 |
|---------|------|
| `src/components/classroom-modal/shared-assignment-form.jsx` | 共有フォーム（ラベル付きの欄・「詳しい設定」・URL ガイダンス・CC BY 同意） |
| `src/components/classroom-modal/shared-assignment-catalog.jsx` | カタログ（一覧・絞り込み・詳細・取り込み・自分の投稿・通報のダイアログ）。一覧と詳細は `TeacherSubView` のサブ画面 |
| `src/containers/use-shared-assignments.js` | 共有/カタログの状態管理フック |
| `src/lib/shared-assignment-taxonomy.js` | 学校種×教科の語彙（サーバーのミラー）+ parseTags |
| `src/lib/shared-author-profile.js` | プロフィールの localStorage 永続化 |
| `src/lib/classroom-api.js` | API クライアント（shared 系 7 メソッド） |

## 設定・データ永続化

| 種別 | キー / 変数 | 内容 |
|------|------------|------|
| localStorage | `smalruby:sharedAuthorProfile` | 表示名・所属表記の記憶 |
| env（Lambda） | `SHARE_DAILY_LIMIT`（既定 10）/ `REPORT_DAILY_LIMIT`（既定 20） | 1日あたりの共有 / 通報回数制限 |
| env（Lambda） | `SHARED_STARTER_MAX_BYTES`（既定 50MB） | 共有スターターの容量上限 |

## テスト

- unit: `lambda/tests/handler-shared-assignments.test.ts`（API 25件）/ `shared-admin-lib.test.ts`（CLI 6件）/ GUI `shared-assignment-form/catalog/taxonomy/author-profile`（24件）
- E2E: `tools/playwright-verify/verify-assignment-sharing.mjs`（共有 → カタログ → 取り込み → 自分の投稿の通し。`LOCALE=ja-JP` で日本語スクリーンショット）
