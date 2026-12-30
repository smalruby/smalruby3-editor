# Playwright 手動検証スクリプト

機能の end-to-end 動作確認を Playwright で自動化したスクリプト群です。CI には組み込まれていません（手動で `node <script>.mjs` で実行）。複数タブ間の連動 (Mesh v2 ↔ クラス管理など) のように unit / integration テストでは網羅しづらい挙動を、ローカルでサッと回すための場所です。

## 前提

1. **dev server が起動中**: `docker compose up -d app` で http://localhost:8601 が応答する状態
2. **`.env` の `DEV_BYPASS_TOKEN`**: 教師の Google ログインをバイパスするためのトークンが設定されている（stg / ローカル前提）
3. **このディレクトリで `npm install`** 済み（最初の 1 回のみ）
4. **はじめて開いた端末は教科書と同じ画面**（メニューバーの「クラス」・◀・カメラ・バックパック・コードの上のリンク・吹き出しが無い）。スクリプトを足す・直すときの入り方は `.claude/rules/scratch-gui/e2e-test.md` の「教科書にそろえた最初の画面での入り方」に従う（生徒は `?classcode=` か参加の記録、先生は設定の「クラス管理...」、便利な機能は `?features=handy`、吹き出しは `smalruby:classHours`）

```bash
cd tools/playwright-verify
npm install            # 初回のみ
npx playwright install chromium   # 初回のみ（OS の Playwright cache が無い場合）
```

## 実行

```bash
node <script>.mjs
```

ヘッドフルブラウザが 2 つ立ち上がります。スクリプトは Redux store / DOM testid の両方を経由して状態を確認し、最後にスクリーンショットを `.screenshots/` に保存します。

ブラウザプロファイルは `.profiles/teacher` `.profiles/student` に永続化されます (両方 gitignore 済み)。永続化されているのは Chromium の cookie / cache / IndexedDB のみ — 教師 idToken は in-memory なのでリロード/再起動で再ログインが必要です。プロファイルをリセットしたい場合:

```bash
rm -rf .profiles
```

## CI のプレビューで流す（コンテナの中の既定）

手元の dev server（webpack）は 1 つで 2〜3 GB を使うので、コンテナの中の確かめは CI のブランチのプレビューで行う。

```bash
node on-preview.mjs --pr <PR> verify-<機能>.mjs      # プレビューができるまで待ってから流す（最長 8 分。まだなら、もう一度流す）
node on-preview.mjs --url https://preview.smalruby.app/<slug>/ verify-<機能>.mjs
```

- URL は `BASE` と `BASE_URL` で渡る。新しいスクリプトも、宛先をこのどちらかで受ける。
- ブラウザは、コンテナで 1 つのものを使い回す（`tools/autopilot/src/shared-browser-hook.js` が `chromium.launch` を替える。スクリプトの書き方は
  そのままでよい）。同時に使えるのはスクリプト 3 本（1 つの作業で 2 本）・画面 5 枚まで（1 本につき 3 枚まで）で、超えた分は順番を待つ。
  プロキシもここで足す（chromium は `HTTPS_PROXY` を読まない）。
- 手元で要るときは `tools/autopilot/bin/dev-server start`（コンテナで 1 つ・最長 15 分）。

## 目視確認（ホストの Chrome で見ながら動かす）

devcontainer は画面を持たない（`DISPLAY` 未設定）ので、コンテナ内で `headless:false`
にしてもウィンドウは出ない。**ブラウザはホスト（Mac）側で開き、dev サーバはコンテナで動かす**
構成にする。`/app` はホストのバインドマウントなので、ここのスクリプトはそのままホストにもある。

前提:
- dev サーバはコンテナ内で起動（`set -a; . ./.env; set +a; SMALRUBY3_HOST=0.0.0.0 PORT=8601 npm start`）
- `devcontainer.json` の `forwardPorts: [8601]` により **ホストから `localhost:8601` に到達可能**
  （普段ホストのブラウザでエディタを見ているのと同じ経路）

ホスト（Mac）側で実行:

```bash
cd <repo>/tools/playwright-verify
# 初回のみ: ホスト用のブラウザを用意（どちらか）
#   a) 既存の Google Chrome を使う → 追加インストール不要（CHANNEL=chrome）
#   b) Playwright 同梱 Chromium を使う → npx playwright install chromium

# 目視モードで実行（実 Chrome ウィンドウが開く・ゆっくり動く・最後まで開いたまま）
HEADLESS=false CHANNEL=chrome SLOWMO=300 KEEP_OPEN=1 node smoke-teacher-dashboard.mjs
```

同じスクリプトをコンテナ内では `node smoke-teacher-dashboard.mjs`（headless 既定）で回せる。
env トグル: `HEADLESS=false` 表示 / `CHANNEL=chrome` 実 Chrome / `SLOWMO=<ms>` 低速 /
`KEEP_OPEN=1` 終了後も開いたまま / `BASE_URL=...` 接続先上書き。

> メモ: ホスト node が Linux 用に入った `node_modules` を読んで不具合が出たら、ホストで
> `npm install` し直す（playwright 本体は JS なので通常はそのまま動く。ブラウザバイナリは OS 別キャッシュ）。

## スクリプト一覧

| ファイル | 検証対象 |
|---|---|
| `capture-design-system.mjs` | デザインシステム（EPIC #1809）の撮影。上流由来の画面（メニューバー・ファイル／編集／「?」のメニュー・コードタブ（既定の「中」と上流の既定の「大」のステージ）・モニター・コスチュームタブ（と色を選ぶ吹き出し）・音タブ（と範囲を選んだところ）・録音のモーダル（録音の前・あと。Chromium の偽のマイクを使う）・拡張機能・スプライト／背景／コスチューム／音のライブラリ・チュートリアル・デバッグ・スプライトの削除の確認・変数／リスト／ブロックを作る・micro:bit の接続・右クリックのメニュー・アラート）を 1366×1024 の headless で開き、スモウルビーの吹き出しを隠して、部品ごとの計算済みのスタイル・ホバー／フォーカス／押したときに変わる値・部品の切り抜き・`--colour-*`・スクリーンショットを `tmp/design-system/` に出す。dev server のみ前提（`BASE` で URL 指定）。`ONLY=<id,...>` で一部だけ、`LIST=1` で一覧、`DOCS_SHOTS=1` で `docs/design-system/screenshots/` の見本を撮り直す（1366×1024・メニューバー 48px のときだけ）。開けない・切り抜けない・必須の部品が無い画面があれば exit 1。使い方は `docs/design-system/README.md` |
| `verify-issue-1167-ime-enter.mjs` | IME 変換確定の Enter でブロックの入力欄が閉じる問題（#1167）。dev server のみ前提（stg 不要）。VM 経由で `( ) と ( ) 秒言う` をワークスペースに置き、文字フィールドのエディタを開いて `isComposing: true` の Enter / Escape を dispatch → エディタが残ること、通常の Enter では閉じることを検証。`PORT=8611` で別ポートの dev server を指定可。**本物の IME は再現できない**ので実機（Chrome + 日本語 IME）確認は人間が行う |
| `verify-issue-1149-google-signin-cleanup.mjs` | Google サインインボタンの後片付け（#1149）。GIS を route interception で**スタブ**するので Google セッション不要（dev server 8601 のみ前提）。クラス管理のログイン画面を開くと最初から Google のボタン（FedCM のボタン方式・One Tap は使わない）がモーダル内スロットに描画され、body 直下の固定オーバーレイが生えないこと、開き直しても増えないこと、Escape ではクラス管理が閉じない（#3484。ボタンも残る）こと、「← エディタに戻る」で閉じる/ログイン完了で消え GIS が cancel されること、バグ報告のログイン画面でも Google のボタンが出ることを検証。バグ報告のリンクは `BUG_REPORT_API_ENDPOINT` 入りのビルドにしか出ないので、`.env` で空なら dev server を `BUG_REPORT_API_ENDPOINT=https://bug-report.invalid npm start` で起動する（ログインまでは API を呼ばない） |
| `verify-notification-center.mjs` | お知らせセンター（EPIC #1111）。classroom API を route interception で**スタブ**するので stg 不要（dev server 8601 のみ前提）。教師モーダル右上 🔔 + 未読バッジ → パネル開で mark-read が飛びバッジが消える → 未読ドット 1 個 → アイテムクリックでパネルが閉じる |
| `verify-shared-recommendation.mjs` | Admin 推薦 → 全体公開への発展（EPIC #1110）。同じくスタブ式で stg 不要。推薦通知（`link.kind='shared-mine'`）クリック → 自分の投稿へジャンプ → 限定公開/推薦バッジ → 「みんなの課題に公開する」フォーム（初期値・CC BY 同意必須）→ PATCH `visibility='public'` の payload まで検証 |
| `verify-share-suggestion.mjs` | 共有推奨（EPIC #1106）。同じくスタブ式で stg 不要。share_suggestion 通知クリック → 課題詳細へジャンプ → 「共有しませんか？」バナー → CTA でボードの共有ステップが開く → ボード行の「共有おすすめ」マーク |
| `verify-teacher-kick-toast.mjs` | 先生への退室依頼の通知（#1200）。stg に #1200 の API（`GET /kick-requests/pending`）が必要（PR に `deploy-stg`）。dev server は stg の classroom API を向けて起動する（**プレビュー URL は本番 API を見るので、本番デプロイ前は確認できない**）。先生（`?devlogin=`）がクラス + 課題を作ってモーダルを閉じる → 生徒 A が席 1 に着席 → 生徒 B が席 1 に退室依頼 → 先生のメイン画面に**トースト**と先生メニューの「!」→ トーストで承認 → 生徒 B が席 1 に自動で参加。ビューポートは授業 PC の 1300×600。前の実行で残った検証用の依頼はトーストの「却下」で片付ける。`TRACE=1` で先生タブの `kick-requests` の通信を出す。スクショは `tmp/verify-teacher-kick-toast/` |
| `verify-continue-from-submission.mjs` | 提出物から続ける（EPIC #1195 課題 C）の通し。stg の classroom API（`continuable-submissions`）が必要（dev server は stg を向けて起動。**プレビュー URL は本番 API を見る**）。参加しただけでは何も読み込まず、押したときだけ 1 回読み込み、作品を変えていなければ上書き確認も出ないことを各場面で確認する（作品を変えたあとの読み込み直しでは、クラスの画面の中の確認に答える）。先生がクラス + 課題1 → 生徒(席1)が目印のスプライト名で提出 → おかえりなさいの「作品を読み込み直す」→「この課題で出した作品から続ける」→ 課題2（スターターあり）で席1にスターター / 前回 / いまのまま、席2にスターター / いまのまま が出て、押したものが読み込まれる。生徒は 1300×600。スクショは `tmp/verify-continue-from-submission/` |
| `verify-classroom-mesh-connect.mjs` | クラスで読み込んだメッシュ作品の接続モーダル自動表示 (#1251)。stg の classroom API が必要。先生がメッシュのブロックを使うスターターの課題を作る → 生徒(席1)が「スターターから始める」でクラスのモーダルが閉じて接続モーダル（ドメイン=参加コード）が開く・閉じても再表示しない → おかえりなさいの「作品を読み込み直す」→ スターターでもクラスの画面が閉じてから開く → 上書き確認キャンセルでは出ない → メッシュなしのスターター（席2）では出ない。1300×600。スクショは `tmp/verify-classroom-mesh-connect/` |
| `verify-mesh-v2-seat-connect.mjs` | メッシュの「出席番号でつながる」(#1258)。stg の classroom / mesh API が必要。先生が 5 人のクラスを作る → 生徒(席1・2・4)が参加し席3 は欠席 → 席2 が 1・2・3番を選ぶと「ホストの 1番さんを待っています」→ 席1 がホストとして作ると席2 が自動で入り、3番は「欠席のため待ちません」で両方「そろいました」→ 自動で閉じる → 席4 は従来の 2 つがたたまれていることを確かめ、「従来の方法でつなぐ」を開いて「メッシュに参加する」で同じグループに入る → 接続済み画面の「そろい具合」。各画面が 600px に収まるかも見る。1300×600。スクショは `tmp/verify-mesh-v2-seat-connect/`（`SAVE_DOCS=1` で `docs/mesh-v2/screenshots/0103〜0108・0110` も撮り直す） |
| `verify-classroom-session-alerts.mjs` | 生徒の「セッションが無効になりました」アラートが不要な場面で出ず、必要な場面では出るか。stg の classroom API が必要（dev server は stg を向けて起動）。先生がクラス + 課題A・B → 生徒が A に URL で参加 → 同じブラウザで B の URL（切り替え）→ B に参加 → 同じ B の URL → 普通に開き直して「クラス」→ セッションを壊して B の URL（座席選択に戻るだけ）→ セッションを壊して URL なしで「クラス」（ここだけアラートが出る）。スクショは `tmp/verify-classroom-session-alerts/` |
| `verify-teacher-status-panel.mjs` | 先生の「課題の状況」フローティングパネル（#1203）。classroom API は `page.route` のスタブなので stg 不要（`.env` の `CLASSROOM_API_ENDPOINT` だけ使う）。1300×600 で 40 席・退室依頼 3 件の状態がビューポート内に収まる / パネル表示中にブロックをワークスペースへドラッグできる / ヘッダーのドラッグで位置を記憶 / 最小化・元に戻す / 承認で approve API が呼ばれ一覧から消える / 閉じる。`BASE_URL` で dev server を指定。スクショは `tmp/verify-teacher-status-panel/` |
| `verify-teacher-panel-reauth.mjs` | 「課題の状況」パネルのログイン期限切れ（#1250）。classroom API はスタブで、`expired.token.stub` に 401 を返す。`window.smalruby.forceTeacherPanel401()` + ↻ で期限切れの文言と「再認証する」リンクが出る / 1300×600 に収まる / 期限切れの間は 401 のポーリングを撃たない / 再認証に失敗（`?devlogin=`）でクラス管理が開く / ［← エディタに戻る］でクラス管理を閉じると取り直してエラーが消える。成功する再認証（プロバイダの確認）は headless で通らないので unit テストで確認。スクショは `tmp/verify-teacher-panel-reauth/` |
| `verify-classroom-viewport.mjs` | 授業 PC の画面サイズ 1300×600 に「クラス」の画面が収まるか（#1221）。classroom API は `page.route` のスタブなので stg 不要（dev server のみ前提・`BASE` で URL を指定、既定 `http://localhost:8601`）。生徒は一番長い状態（40 席・番号の確認 + 通信のエラー、席を待つ画面とその 1 分後、退室させられた + 席を用意しなかったお知らせ、長いクラス名・課題名・コメント、おかえりなさい（「作品を読み込み直す」を開いた状態・「クラスから出る」の確認）、提出確認、メニューバー、クラスの課題を選ぶ（今日の課題のお知らせ・課題 10 個の一覧（一覧の枠の中だけスクロールし、今日の課題の帯・凡例・［もどる］が見えるか）・移る前の確認・移る先の席を待つ案内））、先生はメニュー・クラス一覧・課題詳細（説明 / メンバー 40 席）・メンバー詳細を開き、モーダルの外形がビューポート内か・本文と `document.scrollingElement` が `scrollHeight <= clientHeight` かを一覧で出す（先生は本文内のスクロールを許容）。1 つでも超えたら exit 1。`VIEWPORT=WxH` でサイズ変更、`DOCS_SHOTS=1` で `docs/classroom/screenshots/` を撮り直す。スクショは `tmp/` 配下。**後続の Issue の DoD でも走らせる** |
| `verify-classroom-menu-submit.mjs` | メニューバーの「提出する」（#1795）。参加中のメニューバー（1300×600・iPad 横/縦・iPad mini）とスマホのドロワー（844×390・667×375・740×360。44×44px 以上・サイドレールがはみ出さない）で、「提出する」/「提出済み ✓」/「返却済み ✓」が 3 言語で画面内に収まり、ほかの項目と重ならず、ページがはみ出さないかを測る。続けて 1300×600 で 提出確認 → 「提出できました ✓」→ メニューバーが「提出済み ✓」、「やめる」で閉じる、提出済み・返却済みからの再提出、verify-session が遅いときに「提出中...」も見出しも出さず確かめたあとに正しい確認になること、送信中は Escape・外で閉じずメニューバーも押せず提出が 1 回だけのこと、スマホのドロワーから提出確認が開くこと、作品を提出しないレッスンの課題で出ないこと、を確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL を指定）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/` の 0103・0306・0340〜0344 と、提出サムネイルの事前設定の 0310〜0313 を撮り直す |
| `verify-classroom-submit-reminder.mjs` | 「提出しよう」の吹き出し（#1835）。参加して 30 分たった状態（sessionStorage の `smalruby:classroomSubmitReminder` と joinedAt）で開き、メニューバー（1300×600・iPad 横/縦・iPad mini）では「提出する」の下に、スマホ（844×390・667×375・740×360）では ☰ の点とドロワーの「提出する」の下に吹き出しが出て、3 言語で画面内に収まり、ほかの操作（ボタン・タブ・リンク・入力欄）と重ならないか、× で吹き出しと点が消えるかを測る。しっぽの先と「提出する」の下端の距離・横のずれも出す。classroom API は `page.route` のスタブ（`BASE` で URL を指定）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/` の 0346・0347 を撮る |
| `verify-classroom-welcome-auto-open.mjs` | 読み直したあと「おかえりなさい」が自動で出るか。classroom API はスタブ（dev server のみ前提）。PC（1300×600）とスマホ（844×390）で、出した作品がある・スターターがある（未提出）ときに出て主ボタンがすぐ押せる・問い合わせが 2 重にならない・閉じたら同じページでは出ず、読み直すとまた出る・出すものが無い / ブロックを置いた / 通信の失敗 / セッション切れでは出ない、を確かめる |
| `verify-class-ai-settings-viewport.mjs` | 先生のクラス設定「このクラスで使う AI」が 1300×600 でスクロールせずに収まるか（#1439・R6）。AI なし / 生成AI だけ / ルビティーだけ / 両方（＋「その他」・未確認のルビティー）で開き、本文 `[data-testid="classroom-teacher-modal"] main` の `scrollHeight / clientHeight` と［保存］`[data-testid="classroom-class-settings-save"]` の `getBoundingClientRect().bottom` を一覧で出す。1 つでも超えたら exit 1。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE`）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0230` / `0231` / `0232` / `0242` / `0243` を撮り直す |
| `verify-classroom-gradebook.mjs` | 採点簿と課題ごとの採点（EPIC #2421 / #2424）を 1300×600 で通す: 採点簿（新しい課題が左・S/A/B/C の人数・確定前の AI の案は点線）→ 列の見出しで課題の採点 → 提出を読み込む（メンバー全員が並ぶ）→ 基準をつくる → 全員を採点（AI に課題の説明を渡し、採点を PUT /grading に保存）→ 確定（`confirmedAt`）→ コメントを下書き → 採点簿に戻る（列が「確定」・点線が消える）→ セルで課題の採点をその席で開く。各段で、いまの手順のボタンとその下端・画面とページがスクロールしないこと（一覧の枠の中は可）を測り、離れる確認が返却していないコメントだけを言うことも見る。API はスタブ（dev server のみ前提・`BASE`）。`LOCALE=ja-Hira` も可。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0233`・`0234`・`0236〜0238`・`0259`・`0348`・`0349`・`0353〜0357` を撮り直す。1 つでも外れたら exit 1 |
| `verify-classroom-grading.mjs` | 課題ごとの採点（EPIC #2421）のうち、`verify-classroom-gradebook.mjs` が見ていない部分を 1300×600 で通す（42 項目）: 以前の採点結果 CSV の取り込み（採点結果でないファイルを断る・プレビューで課題名の照らし合わせと見つからない課題・［取り込む］で先生の評価として確定で `PUT /grading`・式よけの `'` を外す・採点簿の列が「確定」）→ ［基準］タブ（課題の説明・基準が無いときのつくる画面・ほかの課題から説明と基準をコピー（このクラスのほかの課題だけ・説明も基準も無い課題は「無い」・プレビューに説明と基準 → `rubric` を保存・説明は 2-1 の下書きで `PUT /assignment` はまだしない → ［合っている（課題に保存）］で保存）→ つくり直す: 2-1 に説明の AI の作り直しのボタン・まとまりごとの代表・AI の案（代表だけを採点）・正解と理由・フェアの確認の答え・AI に基準の文（先生の答えとフェアの答えが例として渡る）→ 文を直して［基準を保存］）→ 全員を採点で AI に基準の文と例が渡る → 確定（`confirmedAt`）→ 評価を 1 つ変えると確定を取り消す（`confirmedAt: null` を保存・知らせ）→ 総合評価（確定していない課題の注意とリンク・書き出せない → リンクで課題の採点を開いて確定 → 1 番の平均と総合が既定の点どおり・総合評価の CSV の列と行）→ コメントを返却（`PATCH` で全員・処理中の件数・結果）→ 全員を採点の失敗（赤い地の結果）。各段で、いまの手順のボタンとその下端・画面とページがスクロールしないことを測る。採点簿の並び・セル・提出の読み込み・コメントの下書き・離れる確認は gradebook 側が見る。#2424 より前の画面にあった［作品を開く］・戻る帯・離れる確認の入口ごとの確認は、いまは無い。API はスタブ（dev server のみ前提・`BASE`）。`LOCALE=ja-Hira` も可。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0350〜0352`・`0358〜0362` を撮り直す。1 つでも外れたら exit 1 |
| `verify-classroom-grading-footer.mjs` | 課題の採点の画面のいちばん下の行（［書き出し ▾］と手順のボタン・#5492）を、1300×600・1024×768・1024×600・932×430・844×390・667×320 の ja / ja-Hira / en（`LOCALES`）で測る。読み込む前・手順 1 の処理中（件数の棒つきの帯）・読み込んだあと・確定のあと（667×320 は結果の帯が出ているあいだと、AI が失敗してエラーの文も出たときも）に、全部のボタンが切れずに見えて押せること、人数・分布の棒・タブが下の行に重ならないこと、タブとその中身の下まで届くこと（667×320 は枠が低すぎるので見ない）、下まで送ったまま手順 2 で移った［基準］が先頭から見えること、1300×600 では手順が 1 行のままなことを見る。長い課題名（22・30・49 字と English 67 文字。`NAMES=49字` などで絞れる・#5598）では、932×430・844×390・812×375・740×360・667×320 で、課題名と処理中の帯が 1 行なこと・札［確定］が切れないこと・縮めた課題名の全部をタップで読めることも見る。レッスンの課題（`NAMES=lesson,lesson-49字`。必須の点を使わない理由の文が出る形は `lesson-必須だけ,lesson-必須だけ-49字,lesson-必須なし`・#5609）は、932×430・844×390・812×375・740×360・667×320 で、読む前・点の保存の失敗・処理中・読んだあと・AI の採点中と結果（要確認の帯）・確定のあと・失敗を見る。帯が出ているあいだだけ点の説明の文と理由の文が消えること・点の欄は残って変えられること・見出しの課題名と前後の文の高さがそろうことも見る。まとめて返却で返せなかった席の知らせ（1 席・途中で失敗・12 席・#5680）が出ているあいだも、画面を送る前と下まで送ったあとの両方で同じことを見て、知らせを最後の行まで読めること・下に留めた行の下（枠の余白）に後ろの中身が見えないこと・1024×600 でもタブの中身に届くことも見る。`PARTS=steps`（読み込みから失敗まで）・`PARTS=replaced`（返せなかった席の知らせ）で場面を分けて流せる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。`LABEL=before` などでスクショ（`tmp/classroom-grading-footer-*.png`）の名前を分ける。1 つでも外れたら exit 1 |
| `verify-classroom-tab-offsets.mjs` | 先生のクラスの中のタブ（［ストリーム］［授業］［採点］）と課題のタブ（［メンバー］［説明］）を順に開き、タブの行の上端（紫のヘッダーの下からの距離）・タブの下に使える高さ・成績表（40 席）で全部見えている席の行の数を表で出す（#1988）。クラスの中の 3 つのタブでタブの行の上端が同じでなければ exit 1。API はスタブ（dev server のみ前提・`BASE`）。`LOCALE=ja-Hira`・`VIEWPORT=1920x1080` でも測れる。`LABEL=before` などでスクショ（`tmp/classroom-tabs-*.png`）の名前を分ける |
| `verify-classroom-undoable-actions.mjs` | 取り消せる操作の扱い（#1923）を 1300×600 の ja / ja-Hira（`LOCALES`）で確かめる。クラス設定・課題のアーカイブの確認の［アーカイブする］が主ボタンの青か（C2）、メンバー詳細の「退室させる」が ⋮ の中にあり確認を挟んでから DELETE を出すか（C3）、退室依頼の［承認］が `$error-primary` のオレンジか（C14）と、確定のボタンの下端・本文とページのスクロールを一覧で出す（課題のアーカイブの確認は既存の並びで本文がスクロールするので、本文は問わない）。API はスタブ（dev server のみ前提・`BASE`）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/` の 0208/0215/0223/0258 を撮り直す |
| `verify-classroom-return.mjs` | 先生の返却（#5554）を 1300×600 で通す: 「見ました」「もう一度」を選んで返す → 返したあとに変える → 出し直しで「前のコメント」が出る → 返却と出し直しが重なったときの「新しい提出があります」（下書きは残り「もう一度」は外れる）→ アーカイブの知らせ → 採点のまとめて返却が出し直した席を飛ばす。［返却する］の下端と、返し方の選択が見えることも測る。知らせと前のコメントは、片方だけ・両方・長い前のコメント・長い作品名のどれでも、1 行目が隠れていないことを測る（#5603）。`LOCALE=en` で英語（既定は ja）。`VIEWPORT=1024x600` で幅を変える。`VIEWPORT=1536x730` など 700px より高い窓でも測り、窓を高くしても読める行が減らないことと、知らせの無い席の画像の高さも確かめる（#5625）。API は出し直しと返却の状態を持つスタブ（dev server のみ前提・`BASE`）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0404〜0407` を撮り直す（ja の 1300×600 のときだけ） |
| `verify-classroom-board-classwork.mjs` | クラスの画面の［ストリーム］［授業］タブ（#1301・#1302）を 1300×600 で確かめる。クラス一覧と、クラスの中のヘッダーのいまいる所（「クラス管理 › {クラス名}」）・［⚙ クラスの設定］（［保存］の下端・本文がスクロールしない）・［採点］のタブ（#1958）も測る。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。［＋ 作成 ▾］の下端・ページと本文がスクロールしないこと・課題の一覧の枠だけがスクロールすること、作成メニューの項目、トピックを追加の画面、行を開いたとき（保存期限 7 日以内は赤・それより先は灰色）、［ストリーム］が最初に開くこと・行の並び（自動削除の予定が先頭・ほかは新しい順）・ページと本文がスクロールしないこと・行を押すと［授業］でその課題（アーカイブ済みは［元に戻す］の行）へ行くことを見る。作成メニューの並びは data-testid で比べる。`LOCALE=ja-Hira` でひらがな（既定は ja）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0211 / 0213 / 0224 / 0225 / 0226）を撮り直す（ja のときだけ）。スクショは `tmp/` 配下 |
| `verify-classroom-board-row-tags.mjs` | ［授業］の行の数の札（#5245）を、幅 560〜1300px（20px おき・`STEP`）の ja / en（`LOCALES`）で測る。課題の名前が長く保存期限の札もある行などで、入りきらない札が丸ごと隠れて途中で切れた札が無いこと、名前の短い行の札は見えること、行の高さが 42px のままなこと、名前の全文の `title` が残ることを見る。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。スクショは `tmp/` 配下 |
| `verify-classroom-board-expiry.mjs` | ［授業］の閉じた行の保存期限の札（#3903）を 1300×600 で確かめる。期限が近い札（淡い赤の丸い札と ⚠）と期限の切れた札（灰色の丸い札と砂時計）の地・文字の色と印、期限の切れた行だけが薄くなること、札が 1 行で行の高さがそろうこと、ページがスクロールしないことを見る。期限の切れた行を開いた中（#4043）と、その課題の課題詳細の保存期限（#4059。灰色の地と砂時計の 1 行・［全作品ダウンロード］が残ること）も見る。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。`LOCALE=ja-Hira` / `LOCALE=en`（既定は ja）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0279-board-expiry-marks.png`・`0280-board-expired-open.png`・`0281-detail-expired-retention.png` を撮り直す（ja のときだけ）。スクショは `tmp/` 配下 |
| `capture-classroom-current-assignment-docs.mjs` | 今日の授業日の課題が無い日（#4364・#4629）の、先生の［授業］と生徒の課題の一覧を 1300×600 で撮る。いちばん近い過去の授業日に標準課題の第 1 時・第 2 時がある形で、［授業］では第 1 時が「今日の課題」の札つきでいちばん上に来てその下に第 2 時が並ぶこと、生徒の一覧では帯に第 1 時と「授業日 12/18」のような授業日が出て閉じた「これまでの課題」を開くと先頭が第 2 時になることを確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・第何時は dev server の `/assignments/index.json` で引く・`BASE` で URL 指定）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0282-board-current-past-lesson-date.png`・`0387-student-class-assignments-past-date.png` を撮る（ja のときだけ）。スクショは `tmp/` 配下 |
| `verify-classroom-board-legend-now.mjs` | クラスの画面の［授業］（課題 7 つ）と［いまの様子］（32 席）を 1300×600 で確かめる（#3582）。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。ページと本文（`classroom-board`）がスクロールしないこと、［授業］は主ボタン［＋ 作成 ▾］の下端が 600px 以内で、一覧の枠だけがスクロールし凡例（`classroom-board-legend`）が枠の外で 600px 以内に見えること、［いまの様子］は格子と凡例（`classroom-board-now-legend`）が 600px 以内に収まることを見る。`LOCALE=ja-Hira` でひらがな（既定は ja）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0373 / 0374）を撮る（ja のときだけ）。スクショは `tmp/` 配下 |
| `verify-classroom-presence.mjs` | クラスの［いまの様子］のタブ（#2989・#3581）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。課題の 6 色が座席の状態の色（参加済み・提出済み・返却）と重ならないこと、ページがスクロールしないこと、席を押すとその課題のメンバータブでその席の詳細が開くことを見る。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0247 / 0248）を撮り直す。スクショは `tmp/` 配下 |
| `verify-classroom-standard-description.mjs` | 標準課題から作った課題の［説明］（#3037）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提）。課題にはいまの目録の版を残し、その 1 つ上の版（レッスンを 1 つ足したもの）を `index.json` と `assignment.json` のスタブで出すので、目録の版が変わっても流せる。新しい版の知らせ・標準課題の資料（「先生だけ」の札・版を固定した URL）・生徒のプレビューの一言・［違いを見る］・詳しい設定の id と版・［新しい版の内容にする］で PUT が出ないこと・［課題を保存］で新しい版の `standardSource` が送られ、先生用の資料がページに入らないことを見る。どの場面も［課題を保存］の下端とページ・本文（`[data-testid="classroom-teacher-modal"] main`）がスクロールしないことを測る。`LOCALE=ja-Hira` でひらがな。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0269〜0271 / 0273）を撮る（ja のときだけ） |
| `verify-classroom-standard-assignments.mjs` | 「標準課題から作成」（#3036）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提。標準課題は dev server が出す `/assignments/` を読む）。作成メニューで「標準課題」が「レッスン」の次にあること、主ボタン［作成］／［N 件を作成］の下端・ページと本文（`[data-testid="classroom-teacher-modal"] main`・`classroom-standard-view`）がスクロールしないこと・単元と時間の一覧の枠（`classroom-standard-list`）だけがスクロールすること、単元をまとめて作ると単元のトピック・授業日の順・`standardSource` が送られ、先生用の資料がページに入らず、成功のアラートと「📘 第 N 時」「📘 標準課題から」が出ることを見る。`LOCALE=ja-Hira` でひらがな。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0267 / 0268）を撮る（ja のときだけ）。スクショは `tmp/` 配下 |
| `verify-classroom-standard-empty.mjs` | 課題が無いクラスから標準課題へ進めるか（#3430）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提）。［ストリーム］の記録の空の欄と［授業］の空の文の下に［📘 標準課題から作る］（副ボタン）が出ること・「今日の課題」には出ないこと・ボタンの下端とページと本文（`[data-testid="classroom-teacher-modal"] main`）がスクロールしないこと、押すと「標準課題から作成」が開き、ストリームから開いたときは閉じると［授業］に戻ることを見る。`LOCALE=ja-Hira` / `LOCALE=en`。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0274 / 0275）を撮る（ja のときだけ）。スクショは `tmp/` 配下 |
| `verify-classroom-login-carousel.mjs` | 先生のログインの画面の右のカルーセル（#2364）を 1300×600 で確かめる。5 枚のスライドのどれでも、ログインの画面（`[data-testid="classroom-phase-teacher-login"]`）とページがスクロールしないこと（`scrollHeight <= clientHeight`）・モーダルの中にスクロールする枠が無いこと・［一時停止］の下端、前へ・次へ・← →、7 秒で自動で送ること、マウスを乗せている間と［一時停止］で止まること、`prefers-reduced-motion: reduce` で自動で送らず［一時停止］も出ないこと、幅 400px でカルーセルがはみ出さないことを見る。Google のスクリプトは空にするので、ログインは要らない（dev server のみ前提・`BASE` で URL 指定）。`LOCALE=ja-Hira` でひらがな。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0201-teacher-login.png` を撮り直す（ja のときだけ）。スクショは `tmp/classroom-login-carousel/` |
| `capture-lessons-completed-toast.mjs` | レッスンの「できた！」の画像（`docs/lessons/screenshots/` の 0101・0103〜0108・0532・0704・0710・0714・0720・0724・0736・0737・0902・1002）を 1300×600 で撮る。dev server だけが前提（記録の無い新しいページで、`window.smalruby.lessonGoal` でチャレンジを開いて「できた」にする。クイズは番号で選ぶ。0108 は拡張機能「アーテックロボ」を読み込んで練習用の基板を出す。0532 は「どこでしょう？」に全問正しく答え、0736・0902 はじゅんびチェックに答える。チャットのコースは、スプライトの準備が要るのでレッスン表のカードから始める。0737 は「できた！」ではなく、クラスの API を `page.route` のスタブにして、レッスンの課題から開いたレッスン表（課題の帯・「おさらい（課題の外）」）を撮る）。出力は `tmp/lessons-completed-toast/`、`DOCS_SHOTS=1` で docs も撮り直す。`ONLY=0101,0104` で一部だけ。文言を変えたら流す |
| `capture-classroom-login-carousel.mjs` | 先生のログインの画面のカルーセルの画像 5 枚（`packages/scratch-gui/src/components/classroom-teacher-modal/carousel-*.png`）を作る。`docs/classroom/screenshots/` の 0211 / 0260 / 0220 / 0248 / 0234（架空のクラスの本物の画面）から、スライドが伝えたい所を切り出す。画面が変わったら `RESHOOT=1 BASE=<dev server>` で、その docs のスクリーンショットを撮るスクリプト（`DOCS_SHOTS=1`）を先に流してから切り出す（0220 は撮るスクリプトが無いので、いまの docs のスクリーンショットから切る）。切り出す場所はスクリプトの `SLIDES` |
| `verify-classroom-class-list.mjs` | クラス一覧（#1959）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。8 クラスのカードが 1 画面に入ること・「確認が必要な課題」の帯（`GET /classrooms` の `unreturnedCount` が 1 以上の課題だけ・［開く］で課題の詳細。`unreturnedCount` の無い古い API では帯を出さない）・クラスの色・［＋ クラスを作成］の下端・ページと本文がスクロールしないこと、11 クラスでカードの枠だけがスクロールすること、0 クラス、アーカイブ済みのクラスへの切りかえと ⋮ のアーカイブの確認、長いクラス名の「…」、過ぎた授業日に「前回」が付き 1 行に収まること（#5502）、キーボード（Tab の順・⋮ を Enter で開き Esc で閉じる）を見る。`LOCALE=ja-Hira` でひらがな、`LOCALE=en` で英語（札が要約の下へ折り返すので、8 クラスが 1 画面に入る検査は落ちる）。`DOCS_SHOTS=1` で 0210 / 0216 / 0235 を撮り直す（ja のときだけ）。スクショは `tmp/` 配下 |
| `verify-classroom-assignment-detail.mjs` | 課題詳細（［メンバー］［説明］）と「課題を作成」（#1303）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。各画面の主ボタン（［作成］・「…」・［課題を保存］）の下端と、ページ・本文（`[data-testid="classroom-teacher-modal"] main`）がスクロールしないこと、作成画面にメッシュの人数が無いこと、保存期限が 7 日以内だけ赤いこと、「詳しい設定」を開いても［課題を保存］が見えること、空の説明のプレビューを見る。席の［スモウルビーで開く］のあと戻る帯（#1990）に「出席番号・課題名」と［‹ 課題に戻る］が出て、押すと同じ課題・メンバーのタブ・席と、書いておいたコメントの下書きのまま戻ること、メニューバーの「ログアウト」が下書きを捨てる前に聞くことも見る。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0204 / 0212 / 0214 / 0226 / 0227 / 0228 / 0233）を撮り直す。`PREFIX` で `tmp/` のスクショ名を変える |
| `verify-classroom-detail-single-scroll.mjs` | 課題詳細の［説明］で、スクロールする枠が 1 本だけ（`classroom-detail-two-pane`。ページの欄・右の列・プレビューの本文は中でスクロールしない）で、ページはスクロールせず［課題を保存］が見えることを、1300×600（短いページ・長いページ）と 1920×1080 で確かめる（#3434）。長いページでは枠をいちばん下まで回すと、両方の列の終わりが見えることも見る。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。`PREFIX` で `tmp/` のスクショ名を変える |
| `verify-classroom-archive-confirm.mjs` | 課題詳細の ⋮ →「課題をアーカイブ」の確認の［キャンセル］［アーカイブする］が、1300×600 で押せることを確かめる（#3465）。［説明］（短いページ・長いページ）と［メンバー］で、確認を出した直後に両方のボタンが画面の中にあり、ほかの要素が重なっていない（ボタンの真ん中の要素がボタン）こと、［キャンセル］で閉じること、［アーカイブする］を本物のクリックで押すと `DELETE /classrooms/<id>` が出ることを見る。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。`LOCALE=ja-Hira` でひらがな、`VIEWPORTS=1300x600,1300x900` で大きさを変える。スクショは `tmp/issue-3465-*.png` |
| `verify-classroom-lesson-settings.mjs` | 課題の説明タブの「レッスン」欄（EPIC #1592）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。コース・レッスン・チャレンジ・★・完了の条件（生徒に出る文）・作品の提出・レッスンの点を選び、PUT の `lesson`、「保存していません」、外したチャレンジの注意（注意が出た状態でもパネルが切れないこと）、数の欄が打っている途中で直されないこと、このスモウルビーに無いコースの警告（変えなければ `lesson` を送らない）を見る。［課題を保存］の下端と、ページ・本文（`[data-testid="classroom-teacher-modal"] main`）がスクロールせず、チャレンジの一覧の枠だけがスクロールすることを測る。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0244 / 0245 / 0246）を撮る。欄の上の案内と「参加したとき」が、レッスンの課題では「はじめる」でレッスン表を開くと言うこと・案内が 1 行に収まることを、スターターあり / なし × ja / ja-Hira / en で確かめる（#4685） |
| `verify-classroom-lesson-create.mjs` | ［＋ 作成 ▾］→「レッスン」とページのレッスンの説明文を 1300×600 で確かめる（classroom API は `page.route` のスタブ・`BASE` で URL 指定）。メニューの並び（「課題」のすぐ下）、作るとすぐ課題が開いてレッスン欄が開き最初のレッスンが選ばれること、空のページに説明文が入りレッスンに追従すること、先生が書いたページは閉じたときにページ内で上書きを聞くこと（`confirm()` を出さない・［いいえ］/［はい］）、PUT の `lesson` と `pages`、［課題を保存］の下端と本文がスクロールしないことを測る。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0224 / 0256 / 0257）を撮る |
| `verify-classroom-lesson-progress.mjs` | 先生の進み具合（EPIC #1592）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。メンバータブの座席の色（まだ・とちゅう・課題クリア・未参加）・できた数（条件で止める）・「!」・「クリア N / 参加 N」、「進み具合」タブの表（見出しと「できた人」の行が固定・表の枠だけがスクロール）・並べ方・「…」の CSV・席を押すとメンバーの詳細を見る。ページ・本文（`[data-testid="classroom-teacher-modal"] main`）がスクロールせず、座席グリッド / 表の枠（`[data-testid="classroom-lesson-progress-frame"]`）だけがスクロールすることを測る。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0247 / 0248）を撮る |
| `verify-classroom-lesson-readiness.mjs` | 先生の「進み具合」タブのじゅんび・おさらいの列を 1300×600 で確かめる（classroom API は `page.route` のスタブ・dev server のみ前提・`BASE` で URL 指定）。「じゅんび ✓」「じゅんび △ 名前 ほか N」「おさらい中: チャレンジ」・結果が無い席は何も出さない・ページが横にスクロールしない・CSV に入らないこと。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0264` を撮る |
| `verify-classroom-seat-size.mjs` | 先生のメンバータブの座席のタイルの大きさ（#1925）。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。40 席が全員参加のふつうの課題とレッスンの課題を、1300×600・1024×768・768×1024・820×1180（`VIEWPORTS` で変更）で開き、タイルの幅×高さ（上限 58px・`MAX_TILE` で変更）、10 列、座席の枠 `[data-testid="classroom-members-grid"]` が横にスクロールしないこと、「★ あと N」が提出の印と重ならないこと、タイルの中身がはみ出さないことを見る。1300×600 と iPad の縦（高さ > 幅）では加えて、4 行が枠に収まる（`scrollHeight <= clientHeight`）・本文 `[data-testid="classroom-teacher-modal"] main` とページがスクロールしないことを見る。iPad の縦ではさらに、タイルの幅が 36px 以上で、席を選ぶとメンバー詳細 `[data-testid="classroom-member-detail"]` が座席の枠の下に出ること（#1941）を見る。一覧で出し、1 つでも外れたら exit 1。`LOCALE=ja-Hira` でひらがな（既定は ja）。スクショは `tmp/issue-1925-seats-*.png`（枠だけの 2 倍の画像も） |
| `verify-classroom-lesson-teacher.mjs` | 先生のほかの画面のレッスンの部分（EPIC #1592）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。「課題の状況」パネル（40 席・11 チャレンジの横棒・課題クリア・止まっている・「!」がパネルの中でスクロールせず画面に収まる）、［授業］の行（「レッスン」の印・「課題クリア N」）、席の詳細（チャレンジごとの行。一覧の枠だけがスクロールし［返却］が見える）、採点（採点簿 → 課題の採点の席の一覧のレッスンの点・手順のボタンが見える）。`DOCS_SHOTS=1` で `docs/classroom/screenshots/`（0249 / 0250 / 0251）を撮る |
| `verify-classroom-lesson-scoring.mjs` | 採点の画面のレッスンの点（#1778）を 1300×600 で確かめる。classroom API は `page.route` のスタブ（dev server のみ前提・`BASE` で URL 指定）。作品を出さないレッスンの課題だけを選ぶと AI を使わない 3 つの手順になること、条件 6・必須 6 で必須 6 つが 100 点になること、必須の点を変えると点だけの API（`PATCH /classrooms/{id}/assignment/lesson-scoring`・#1787）で保存し、課題全体の PUT を出さず、表の点がすぐ変わって保存後も残ること、手順のボタンが見えてページがスクロールしないこと。`DOCS_SHOTS=1` で `docs/classroom/screenshots/0252` を撮る |
| `verify-lessons-stage2-e2e.mjs` | 段 2（クラスの課題とレッスン・EPIC #1592）の通し。**stg の classroom API を使う**（ブランチプレビューの URL を `BASE` に渡す。`.env` の `DEV_BYPASS_TOKEN` で先生にログイン）。先生がクラス + 課題 2 つ（レッスンだけ／作品も提出する）を作り、説明タブでコース・チャレンジ・★・「n つ」・作品の提出を選んで保存 → 生徒 A（端末に前の記録あり →「わたしの記録です」で `before` を送る →「はじめる」→ 課題のチャレンジだけのレッスン表と帯 →「押したら話そう」を UI で解く → 課題クリア！ → メニューバーの ✓）・生徒 B（「ちがう」→ 2 つめの確認 →「消す」→ 1 つできた・1/2・★ あと 1）・生徒 C（作品も提出する課題 → 課題クリア！ →［課題を提出する］→ ✓ + 提出の印、ja-Hira / en の画面）→ 先生の座席の色・「クリア N / 参加 N」・「進み具合」タブ・席の詳細・進み具合 CSV・`提出状況.csv`・パネル・［授業］の行・採点のレッスンの列（85 / 15 点）と en / ja-Hira の進み具合タブ。1300×600 で生徒の画面がスクロールしないこと・先生の画面の R6 を測る。最後に作った課題とクラス（と前に失敗した実行で残った「段2検証-」のクラス）をアーカイブする。結果は `tmp/verify-lessons-stage2-e2e/results.json`、スクショと CSV も同じ所 |
| `verify-classroom-student-flow-e2e.mjs` | 段 2.5（生徒の参加から提出まで・EPIC #1790）の通し。**stg の classroom API を使う**（ブランチプレビューの URL を `BASE` に渡す。`.env` の `DEV_BYPASS_TOKEN` で先生にログイン）。先生 1・生徒 3 + 言語・スマホの確認用の生徒を別々のコンテキストで動かす（ブラウザは 1 つ）。課題 1: 参加 → 番号 → はじめる → つくる → メニューバーの「提出する」→ 提出できました ✓ → 提出済み ✓ → 再提出 → 先生が返却 → 入り直し（おかえりなさい・返却済み ✓・先生のコメント）。課題 2（スターターあり）: 前回の番号が光る（自動では選ばない）・前回の作品から続ける / スターターから始める・作品を読み込み直す（この課題・前回・スターター）・クラスから出る（確認・Esc・やめる）・共用の PC で別の生徒・出席番号がちがう（空けた番号を忘れる・空席に戻る）。課題 3: 使われている番号を確かめると待つ画面 → やめると先生のお知らせも消える → ことわられる → 開き直しても待つ → 1 分で「手をあげて、先生を呼んでください」→ 先生が［席を用意する］→ 自動参加、始め方（前回の提出物があれば「前回の作品から続ける」・無ければ「はじめる」。お知らせは出ない）。課題 4（レッスン）: 「はじめる」でレッスン表・条件を満たすまで「提出する」が出ない。en / ja-Hira の番号 → 参加完了 → 提出確認 → 提出できました、スマホ（667×375）のドロワーの「提出する」も見る。帯の段・主ボタンが 1 つ・1300×600 でスクロールしないことを各画面で測る。最後に作った課題とクラス（と前に失敗した実行で残った「段2.5検証-」のクラス）をアーカイブする。結果は `tmp/verify-classroom-student-flow-e2e/results.json`、スクショも同じ所 |
| `verify-classroom-google-mock.mjs` | Google Classroom の取り込みの画面が、モック（`google-classroom-mock.mjs`）で人間のログイン無しに通るか | `BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-google-mock.mjs` |
| `verify-classroom-prepare.mjs` | 授業の準備（`docs/classroom/stories/lesson-prepare.md`）の P1〜P13 のうち、Google Classroom のクラスをまとめて取り込み、続けて標準課題を割り当て、クラスの一覧とクラスの画面から続きをする所を、**stg の classroom API** と本物の画面で確かめる（全部で 6 分ほど。`ONLY=lang`・`ONLY=odd,plain` のように場面を絞れる）。取り込みから続きまでの通し（`through`）、English と「にほんご」の表示（`lang`）、長い名前や 50 人を超えるクラス（`odd`）、アカウントの選び直し（`choose-account`）、「なにもしない」のクラスとあとからの席の断り（`assign-nothing`）も見る。人間のログインは要らない（`google-classroom-mock.mjs`）。通信が切れる場面は、要求を止める・返事だけ捨てる、の両方。1 つのクラスだけがサーバーに断られる場面は `refused`。2 つのタブで同時に作ろうとする場面は `assign-tabs`・`assign-class-tabs`・`import-tabs`（`ONLY=tabs`）。作ったクラスと課題は最後に片づける。`DOCS_SHOTS=1` で docs の 0388〜0395 を撮る | `BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-prepare.mjs` |
| `verify-classroom-lesson-start.mjs` | 授業の開始（`docs/classroom/stories/lesson-start.md`）の受け入れ基準を、先生 1・生徒 3 の本物の画面と **stg の classroom API** で、はじめての週から単元の最後まで通しで確かめる（3 分ほど）。場面は `weeks`・`unposted`・`failures`（`ONLY=weeks` のように絞れる）。基準の番号つきで PASS / FAIL を出す。人間のログインは要らない（`google-classroom-mock.mjs`）。作ったクラスと課題は最後に片づける。使い方は `docs/classroom/testing.md` の「授業の開始の通し」。共通の準備は `classroom-lesson-kit.mjs`（単独では動かさない） | `BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-lesson-start.mjs` |
| `verify-classroom-reflection-e2e.mjs` | 生徒の振り返りと先生の返却（`docs/classroom/stories/reflection.md`）を、先生と生徒の 2 つのブラウザと **stg の classroom API** で通しで確かめる（全部で 5 分ほど）。場面は `lesson`・`stays`・`unit`・`overlap`・`devices`・`nextday`・`halfyear`（`ONLY=unit,overlap` のように絞れる。`halfyear` は速さを測るので単独で流す）。基準・検査の番号つきで PASS / FAIL を出す。人間のログインは要らない。作ったクラスと課題は最後に片づける。使い方は `docs/classroom/testing.md` の「振り返りと返却の通し」。API をスタブにした細かい場面は `verify-classroom-reflection.mjs` | `BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-reflection-e2e.mjs` |
| `verify-classroom-work-name-e2e.mjs` | 提出する作品の名前（`docs/classroom/screens/student-submit.md` の「作品の名前」）を **stg の classroom API** で通しで確かめる（1 分ほど）。前の時間から引きつぐ・読み込み直す・新しく作る・ファイルを開く・ふりかえりから出す・先生が課題名を直す・「みんなの作品」に出ない・共用のパソコン。人間のログインは要らない。作ったクラスと課題は最後に片づける | `BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-work-name-e2e.mjs` |
| `verify-classroom-today.mjs` | 今日の課題を 1 回で決めて Google Classroom に配信する流れ（EPIC #5480 の A1〜A3・A6・A7・A14・A15）を、**stg の classroom API** と本物の画面で確かめる（全部で 3 分ほど。`ONLY=ok,cut` のように場面を絞れる）。提案から配信まで（`ok`）・課題の画面から（`detail`）・配信の失敗（`nopost`・`expired`・`notteacher`）・返事が届かない（`lostpost`・`cut`・`unknown`）・保存の失敗（`save`）・2 つのタブ（`tabs`）・つないでいないクラス（`unlinked`）・共同の先生（`coteacher`）・課題が無いクラス（`empty`）・ログアウト（`logout`）・English とスマホ（横）（`english`）・続きの週の次の時間（`next`・`nextenglish`・`unitend`）とその日の人数（`weekcount`）。人間のログインは要らない。作ったクラスと課題は最後に片づける。`DOCS_SHOTS=1` で docs の 0274・0278・0396〜0403 を撮る | `BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-today.mjs` |
| `verify-classroom-seat-takeover.mjs` | 別の Chromebook で始める（`docs/classroom/stories/seat-takeover.md`）の受け入れ基準 2〜7・10・11 を、**stg の classroom API** と本物の画面で確かめる（2 分ほど）。先生 1・生徒 2。クラスと課題は API で作って最後に消す。`BASE` にブランチプレビューの URL を渡す。8 時間たった席は infra の unit テストが見る |
| `verify-stg-s3-uploads.mjs` | 外への通信の許可の一覧（`.devcontainer/proxy/allowlist.txt`）の stg の S3 の名前を変えて反映したあとの確認。**stg の API を使う**（ブランチプレビューの URL を `BASE` に渡す。`.env` の `DEV_BYPASS_TOKEN`）。一覧にある `*.s3.<region>.amazonaws.com` の名前すべてにブラウザから届くか（プロキシに切られると FAIL）と、不具合の報告の添付（作品・サムネイル・スクリーンショット）を署名付き URL で S3 に置き、管理者の URL で読み戻して同じかを見る。作った報告は `wont_fix` にして TTL で消す。クラス管理の提出は `verify-classroom-student-flow-e2e.mjs` で見る |
| `verify-classroom-status-icons.mjs` | 着席・提出などの状態アイコン（#1196）。スタブ式で stg 不要。先生メンバーグリッドの凡例 + セルの着席系/提出系/退室依頼アイコン、メンバー詳細、生徒の座席選択の「使用中」、メニューバーの提出状態を確認。`DOCS_SHOTS=1` で `docs/classroom/screenshots/` の 0103/0205/0206/0302 を撮り直す |
| `verify-assignment-sharing.mjs` | みんなの課題（EPIC #1066）の通し。クラス+課題作成→説明ページ保存→共有フォーム（CC BY 同意）→カタログ絞り込み→詳細（© クレジット・外部リンク確認 D4）→このクラスに取り込み→ボードに新行→自分の投稿で取り下げ/再公開。stg に S1 API（#1068）が必要。`LOCALE=ja-JP` で日本語スクリーンショット |
| `verify-classroom-reveal-on-expand.mjs` | 開け閉めする部品を開いたら見出しが枠の上に来るか（#3014）。1300×600 でクラス+課題を作り、「この課題を共有」の「詳しい設定」を開く前・開いた後を撮り、見出しの枠の上端からの距離と `scrollTop` を出す。上に来ない・閉じて下へ動いたら exit 1。stg の API が要る（`BASE_URL` にブランチのプレビューを渡してもよい）。`LOCALE=ja-JP` で日本語 |
| `capture-assignment-sharing-docs.mjs` | みんなの課題の docs のスクリーンショット 0101〜0111（`docs/assignment-sharing/screenshots/`）を 1300×600 で撮り、各画面の R6 を測る: 確定のボタン（［共有する］`shared-form-submit`・［このクラスに取り込む］`shared-detail-import`・［全体公開する］・提案の帯の［みんなの課題に公開する］・補足資料の確認の［開く］・通報の［通報を送る］・取り下げの確認の［取り下げる］）の下端、ページと、スクロールできる要素の `scrollHeight` / `clientHeight`、一覧の枠（`div[class*="shared-catalog-list"]`）の `overflow-y` とスクロールの有無。限定公開で共有して撮り、撮ったら取り下げる（全体公開の共有はしない）。詳細・取り込みは stg にもとからある全体公開の投稿を使う。推薦は Admin の操作が要るので、0105・0107 は自分の投稿の一覧と詳細の応答で、作った投稿に `recommended` を付けて見せる。0108・0109 は 0103 と同じ全体公開の投稿で、補足資料が無ければ詳細の応答に見本の URL を足す。通報は送らずにキャンセルする。0108・0109 には自分の投稿（同じ先生のアカウントで前に共有したもの）を使わない。0110・0111 は作った限定公開の投稿を実際に取り下げて撮る（確認のダイアログと、そのあとの自分の投稿の一覧と左下のトースト）。最後に作ったクラス（頭が `共有スクショ-`）をアーカイブする。`BASE_URL=https://preview.smalruby.app/<slug>` でブランチのプレビューにつなぐ。`DOCS_SHOTS=1` で docs を上書き（無ければ `tmp/assignment-sharing-docs/`） |
| `verify-shared-form-viewport.mjs` | 「この課題を共有」の全体公開のフォームを 1300×600 で開き、［共有する］の下端・CC BY の同意の位置・スクロールする本文の `scrollHeight` / `clientHeight` を測る（R6）。表示名を覚えていない状態で、全体公開を選んだ直後（「詳しい設定」は閉じて始まり、同意までスクロール無し）と開いたとき（ボタンの行が下に固定されて見える）を判定し、続けて限定公開で共有した投稿の「みんなの課題に公開する」のフォームも同じく判定する（測ったら取り下げる）。全体公開の共有はしない（クラスと課題は stg に作り、最後に作ったクラス（頭が `共有フォーム検証-`）をアーカイブする）。ローカルの `.env` は stg につながらないので、`BASE_URL=https://preview.smalruby.app/<slug>` でブランチのプレビューを測る。「詳しい設定」を開いたときに、補足資料の URL に `http://…` を入れると欄の下の文・枠・1 行の要約の誤りが赤（`$color-error`）になり `aria-invalid` / `aria-describedby` が付くこと、`https://…` に直すと戻ることも確かめる（`SHOT_URL_ERROR=<path>` で撮る）。`SHOT=<path>` / `SHOT_BROADEN=<path>` で docs のスクリーンショットの置き場を変える |
| `verify-admin.mjs` | 管理 SPA（EPIC #1073）の通し。stg API への `/admin/me` プリフライト（403 = allowlist 未登録を明示）→ 8602 の SPA dev server を自前起動（`REUSE_SERVER=1` で再利用）→ ログインゲート → `?devlogin=` バイパス → みんなの課題キュー → 課題検索 + 期限切れ復元タブ → バグ報告一覧（詳細に書き込み UI が無いこと）。前提: AdminStack-stg デプロイ + `SmalrubyAdmins-stg` に `dev-admin@example.com` 登録（docs/admin/operations.md） |
| `verify-classroom-archive-recovery.mjs` | アーカイブ復旧（EPIC #1049）の通し。クラス+課題作成→保存期限バッジ（`あと{days}日`）→課題詳細の期限バナー+全作品DL CTA→クラス全体一括DL（zip 名 `_全課題.zip`）→課題アーカイブ（確認文言が「アーカイブ」であること）→（S1 API デプロイ後）アーカイブ済み課題の復元→クラスの 2 段階アーカイブ確認→アーカイブ済みクラス一覧→復元。`LOCALE=ja-JP` で日本語スクリーンショット（docs 用） |
| `mesh-v2-classroom-binding.mjs` | クラス管理と Mesh v2 ドメインの連動。教師タブでクラス作成→クラスの一覧から選択、生徒タブで `?classcode=` 経由参加し、両方の `state.scratchGui.meshV2.domain` が参加コードに揃うこと、接続モーダル入力欄が disabled になること、解除時に元のドメインに戻ることをチェック。課題は［授業］タブの［＋ 作成 ▾］→「課題」で作り、行を開いて［課題を開く］。FAIL があれば exit 1、全部通れば `ALL OK`。最後に作ったクラス（頭が `メッシュ連動検証-`）をアーカイブする。8601 以外のポートでは `BASE_URL=http://localhost:<port> DISABLE_WEB_SECURITY=1` |
| `verify-lesson-support-phase3.mjs` | AI 評価（EPIC #974 Phase 3）の通し。生徒提出→評価画面で読み込み（ブラウザ内 sb3 解析）→AI評価実行（実 Claude via stg）→根拠付き S/A/B/C→コメント下書き→返却→生徒側で表示確認。ポート・CORS の注意は phase1 と同じ |
| `verify-lesson-support-phase2.mjs` | 組（EPIC #974 Phase 2）の UI 通し。組作成→組の階層→クラスの組割当→授業複製（のコピー）→アーカイブでクラス名グルーピングへフォールバック。ポート・CORS の注意は phase1 と同じ |
| `verify-lesson-support-phase1.mjs` | 課題配信（EPIC #974 Phase 1）の通し。教師: クラス作成→課題エディタで2ページ+スターター（今開いているプロジェクト）を保存。生徒: `?classcode=` 参加→課題パネル自動表示→ページ送り→スターターボタン→「はじめる！」→ステータスの「課題を見る」で再表示。8601 以外のポートで動かすときは `DISABLE_WEB_SECURITY=1`（stg の CORS が localhost:8601 のみ許可のため） |

## 自動化のキー知見

スクリプトを書く / 拡張するときの留意点。失敗を踏み抜いた後の蓄積です。

### ログインバイパス

`?devlogin=<DEV_BYPASS_TOKEN>` を URL に付けると教師として自動ログインしてダッシュボードまで到達します（`.env` の `DEV_BYPASS_TOKEN` を使用）。Google OAuth 待ちが不要になり、CI 化の道筋ができます。

### Redux store の取り出し

`window.smalruby` は Ruby タブを訪れた後にしか存在しません。Redux store が必要なら React 18 の Fiber Tree から `memoizedProps.store` または `memoizedProps.value.store` を探すヘルパーを使います（各スクリプトの `findStore()` 参照）。掘り出した store は `window.__store` に貼って後続 evaluate で使い回します。

### data-testid の落とし穴

- **`classroom-phase-teacher-dashboard`**: ダッシュボードフェーズの testid は `components/classroom-teacher-modal/classroom-teacher-modal.jsx` のデフォルト分岐に付けた（旧コードでは login と google-courses 以外に testid が無く、フェーズ検知できなかった）
- **クラス作成**: `classroom-name-input` / `classroom-count-input` / `classroom-assignment-name-input` の **3 つすべて** 必須。1 つでも空だと `classroom-create-submit` は disabled
- **作成後の遷移**: `classroom-create-submit` 押下 → `phase==='teacher-dashboard'` に戻る（自動で詳細画面に遷移しない）。新クラスはクラスの一覧に追加されるが selectedClassroom は null のまま — テストで `teacherSelection` を埋めたいなら明示的にクラスの一覧から開く

### 状態の見方

- `state.scratchGui.classroom.role`: student のみ。teacher ログイン中でも null
- `state.scratchGui.classroom.joinCode`: 学生セッションの参加コード
- `state.scratchGui.classroom.teacherSelection.joinCode`: 教師が選んだクラスの参加コード
- `state.scratchGui.meshV2.domain`: Mesh v2 ドメイン（バインディングは小文字化した joinCode を入れる）

### よくある失敗

- **「同じ assignmentName を 2 度使うと前回のクラスが選ばれてしまう」**: `Date.now()` でユニーク化する
- **「全席 taken でテストが進まない」**: 同じクラスに既に上限まで参加している。新規クラスを作成するか、空席を `:not([disabled])` で動的に選ぶ
- **「modal が閉じる」**: persistent context は同じプロファイルを使い回すので、前回のテストで残った state が悪さする場合がある。`rm -rf .profiles` してやり直す

## v2 フロー前提（クラス→課題モデル）

classroom API をスタブにするスクリプトでは、**用意していない口も受ける**（`page.route((url) => /classroom/.test(url.host), (r) => r.fulfill({ json: {} }))` を、ほかの `page.route` より先に書く）。stg を向いた dev server では、用意の無い口（［いまの様子］の `presence` など）に `stub-token` のまま届き、401 でログアウトして途中で落ちる。まだ受けていないスクリプトは、`CLASSROOM_API_ENDPOINT` を届かない宛先（`https://classroom.invalid`）にした dev server で流す。

先生ログイン後の landing は **クラス一覧**（`classroom-phase-teacher-class-list`）。各スクリプトは「クラスを作る」（クラス + 最初の課題の同時作成フォーム `classroom-class-create-*`）でセットアップし、クラス内の課題ボード（`classroom-board`）から課題をひらく。旧フロー（サイドバーの `classroom-create` から作成）は存在しない。
