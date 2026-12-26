# 学校で導入するときの設定

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

学校がスモウルビー（`https://smalruby.app`）を使うときに、学校の管理者（情報担当の先生・管理業者）に伝える設定の一覧。
smalruby.app の「学校で導入する」ページの**元になる表**で、ページの文はここから作る。

- 宛先は、記憶や推測ではなく**コードと infra から洗い出した**。それぞれの行に根拠（コードの場所）を書く。
- 機能ごとに「**必須**」（エディタを開いて作品を作るのに要る）と「**使うときだけ**」（その機能を使う学校だけが要る）に分ける。
- 「要確認」と書いたものは、AI がコードからは確かめきれなかったもの。下の「人間に確かめてほしいこと」に並べる。
- 洗い出しのやり方は、いちばん下の「洗い出しのやり方（表を直すとき）」。宛先を足す・変えるときは、この表も直す。

## 1. ネットワーク（通信を許可する宛先）

### 共通のこと

- 外への通信は、**どれも TCP の 443 番**（HTTPS、または WebSocket の `wss://`）。80 番や、ほかのポートは使わない
  （例外は「Scratch Link」の行。パソコンの中の通信だけで、外へは出ない）。
- WebSocket（`wss://`）は、HTTPS と同じ 443 番の上で `Upgrade` する通信。フィルタやプロキシが WebSocket を通さないと、
  メッシュはつながるが遅い方式（2 秒ごとに問い合わせる方式）に切りかわる（`docs/mesh-v2/README.md` の「通信モード」）。
- 宛先は、ワイルドカード（`*.smalruby.app` など）で許可できるなら、それがいちばん漏れが少ない。名前を 1 つずつ書くときは、下の表をすべて入れる。
- 下の「`*.s3.ap-northeast-1.amazonaws.com`」の 3 つは、Amazon S3 の名前。ここへ直接アップロード・ダウンロードする（API のサーバーを通さない）。

### 必須（エディタを使うのに要る）

| 宛先 | プロトコル | 何に使うか | 根拠 |
|---|---|---|---|
| `smalruby.app` | HTTPS | エディタそのもの（HTML・JS・Monaco・Ruby の解析器・スモウルビーのスプライトの画像・拡張機能の素材）。同じ場所から配る | `docs/hosting/README.md`（代替ドメインは `smalruby.app` だけ）、`packages/scratch-gui/src/lib/legacy-storage.ts`（`static/smalruby-assets/`） |
| `api.smalruby.app` | HTTPS | 共通の API。メッシュのドメインの決定（`/mesh-domain`）、翻訳・音声合成・Google ドライブの URL の読み込みの中継（`/cors-proxy`）、Scratch の作品の URL での読み込み（`/scratch-api-proxy`）、Studuino の書きこみ（`/studuino`） | `docs/infra/smalruby-api.md`、`packages/scratch-gui/webpack.config.js`（`SCRATCH_API_PROXY_ENDPOINT` の既定値）、`packages/scratch-vm/src/util/cors-proxy-url.js` |
| `assets.scratch.mit.edu` | HTTPS | Scratch のライブラリ（コスチューム・背景・音・スプライト）を作品に入れるとき、その画像と音を取る | `packages/scratch-gui/src/lib/project-fetcher-hoc.jsx`（`assetHost`）、`packages/scratch-gui/src/lib/legacy-storage.ts`（`getAssetGetConfig`） |
| `cdn.assets.scratch.mit.edu` | HTTPS | Scratch のライブラリの一覧に出る小さな画像 | `packages/scratch-gui/src/components/library/library.jsx`（`assetServiceUri`） |

### 使うときだけ（機能ごと）

| 機能 | 宛先 | プロトコル | 何に使うか | 根拠 |
|---|---|---|---|---|
| メッシュ | `api.smalruby.app`（必須に含む） | HTTPS | 学校のネットワークから同じドメイン（合言葉の範囲）を決める | `docs/infra/smalruby-api.md`（`GET /mesh-domain`） |
| メッシュ | `graphql.api.smalruby.app` | HTTPS・**WebSocket（wss）** | メッシュの通信（GraphQL と、`wss://graphql.api.smalruby.app/graphql/realtime` の購読） | `docs/infra/README.md`（mesh-v2 のカスタムドメイン）、`packages/scratch-vm/src/extensions/scratch3_mesh_v2/network-filter.js`（`/graphql/realtime`）、`packages/scratch-gui/src/components/connection-modal/mesh-v2-network-filtered-step.jsx` |
| Google ドライブに保存・読み込み | `accounts.google.com` | HTTPS | Google のログイン（Google Identity Services） | `packages/scratch-gui/src/lib/google-script-loader.js`（`accounts.google.com/gsi/client`） |
| Google ドライブに保存・読み込み | `apis.google.com` | HTTPS | Google の API の読み込み（`gapi`） | `packages/scratch-gui/src/lib/google-script-loader.js`（`apis.google.com/js/api.js`） |
| Google ドライブに保存・読み込み | `www.googleapis.com` | HTTPS | Drive API（ファイルの保存・読み込み） | `packages/scratch-gui/src/lib/google-drive-api.js`（`drive/v3`） |
| Google ドライブに保存・読み込み | `docs.google.com`（要確認） | HTTPS | ファイルを選ぶ画面（Google Picker） | `packages/scratch-gui/src/lib/google-drive-api.js`（`gapi.load('client:picker')`）。Picker の画面の名前はコードに無い |
| Google ドライブに保存・読み込み | `content.googleapis.com`・`*.gstatic.com`（要確認） | HTTPS | `gapi` とログインのボタンが裏で読むもの | Google のライブラリの中の動き。コードに名前は無い |
| クラス管理（先生・生徒） | `classroom.api.smalruby.app` | HTTPS | クラス管理の API（クラス・課題・提出・返却） | `docs/infra/README.md`、`docs/classroom/architecture.md`（prod のドメイン） |
| クラス管理（先生・生徒） | `smalruby-classroom-submissions.s3.ap-northeast-1.amazonaws.com` | HTTPS | 提出した作品・画面の画像のアップロードと、先生の画面でのダウンロード。先生が付けた課題の最初の作品の置き場（S3 の署名付き URL） | `infra/smalruby-classroom/lib/classroom-stack.ts`（`smalruby-classroom-submissions`）、`infra/smalruby-classroom/lambda/handler.ts`（`getSignedUrl`）、`packages/scratch-gui/src/lib/classroom-api.js` |
| クラス管理（みんなの課題） | `smalruby-shared-assignments.s3.ap-northeast-1.amazonaws.com` | HTTPS | 先生どうしで共有する課題の画像と、課題の最初の作品（S3 の署名付き URL） | `infra/smalruby-classroom/lib/classroom-stack.ts`（`smalruby-shared-assignments`）、`.devcontainer/proxy/allowlist.txt`（stg の同じ形の名前） |
| クラス管理（先生の Google ログイン） | `accounts.google.com` | HTTPS | 先生のログイン | `packages/scratch-gui/src/lib/teacher-auth.js`（`google.accounts.id`） |
| クラス管理（先生の Microsoft ログイン） | `login.microsoftonline.com` | HTTPS | 先生のログイン（ポップアップ） | `packages/scratch-gui/src/lib/microsoft-auth.js`（`authority`）、`docs/classroom/microsoft-authentication.md` |
| クラス管理（Google Classroom に課題を出す） | `accounts.google.com` | HTTPS | Classroom の許可を先生から取る。Classroom への書きこみはスモウルビーのサーバーが行うので、学校から `classroom.googleapis.com` への通信は要らない | `packages/scratch-gui/src/lib/google-classroom-auth.js`、`infra/smalruby-classroom/lambda/handler.ts`（`classroom.googleapis.com` はサーバー側） |
| ルビティー（AI に相談） | `rubytee.api.smalruby.app` | HTTPS | AI の相談の中継 | `docs/infra/README.md`（rubytee-relay のカスタムドメイン） |
| プログラムの不具合の報告 | `bug-report.api.smalruby.app` | HTTPS | 報告の受け付け | `infra/smalruby-bug-report/lib/smalruby-bug-report-stack.ts`（`bug-report.<API_BASE_DOMAIN>`） |
| プログラムの不具合の報告 | `smalruby-bug-report.s3.ap-northeast-1.amazonaws.com` | HTTPS | 報告に付ける作品・画像のアップロード（S3 の署名付き URL） | `infra/smalruby-bug-report/lib/smalruby-bug-report-stack.ts`（`smalruby-bug-report`）、`packages/scratch-gui/src/lib/bug-report-api.js` |
| 翻訳・音声合成の拡張機能 | `api.smalruby.app`（必須に含む） | HTTPS | Scratch の翻訳・音声合成のサービスへの中継。学校から `*.scratch.mit.edu` のサービスへ直接は通信しない | `packages/scratch-vm/src/extensions/scratch3_translate/index.js`・`scratch3_text2speech/index.js`（Smalruby のマーカー）、`docs/extension-translate/README.md` |
| Scratch の作品を URL で読みこむ | `api.smalruby.app`（必須に含む）・`projects.scratch.mit.edu`・`assets.scratch.mit.edu` | HTTPS | 作品の情報は中継で取り、作品の本体と素材は Scratch から直接取る | `packages/scratch-gui/src/lib/url-loader-hoc.jsx`、`packages/scratch-gui/src/lib/project-fetcher-hoc.jsx`（`projectHost`） |
| Studuino モードの書きこみ | `api.smalruby.app`（必須に含む。`/studuino`） | HTTPS | プログラムを hex に変える | `docs/infra/smalruby-studuino-hex.md`（`https://api.smalruby.app/studuino`） |
| 顔認識の拡張機能 | `cdn.jsdelivr.net` | HTTPS | 顔認識のモデル。ふつうは `smalruby.app` から読み、読めなかったときだけここから読む | `packages/scratch-vm/src/extensions/scratch3_face_sensing/index.js`（`fallbackConfig`） |
| Teachable Machine（tm2scratch） | `teachablemachine.withgoogle.com`・`storage.googleapis.com`（要確認） | HTTPS | 先生・生徒が作ったモデルの読み込み | `packages/scratch-vm/src/extensions/scratch3_tm2scratch/index.js`（`metadata.json`・`model.json`） |
| スモウルビー甲子園 | `smalruby-koshien-web.netlab.jp` | HTTPS | 甲子園のテストのページ（別のタブで開く） | `packages/scratch-gui/src/lib/koshien-test-url.js` |
| 学校の生成 AI に相談（クラス管理の設定） | `gemini.google.com`・`chatgpt.com`・または先生が決めた URL | HTTPS | 生徒が別のタブで開く。先生が「使わない」にすれば要らない | `docs/classroom/ui-ux.md`（学校の生成 AI に相談） |
| チュートリアル（「?」メニュー） | `fast.wistia.com`（ほかの `*.wistia.com`・`*.wistia.net` は要確認） | HTTPS | チュートリアルのカードの動画（Wistia の動画の再生と、その API） | `packages/scratch-gui/src/components/cards/cards.jsx`（`VideoStep`）、`docs/tutorial/README.md` |
| 導入の問い合わせ・意見 | `docs.google.com` | HTTPS | Google フォームを開く | `packages/scratch-gui/src/lib/feedback-form.js` |
| 利用の計測 | `www.googletagmanager.com`・`www.google-analytics.com`・`*.google-analytics.com`（要確認） | HTTPS | 使われ方の計測（Google Tag Manager・GA4）。止めてもエディタは動く | `packages/scratch-gui/src/playground/index.ejs`、`docs/analytics/README.md` |
| micro:bit（標準）・EV3・BOOST・WeDo 2.0・Go Direct（Scratch Link を使うもの） | `127.0.0.1:20111`（ws）・`device-manager.scratch.mit.edu:20110`（wss。名前は `127.0.0.1` を指す） | WebSocket（パソコンの中だけ） | パソコンに入れた Scratch Link との通信。外へは出ないが、プロキシの設定で `127.0.0.1` と `device-manager.scratch.mit.edu` を**プロキシを通さない**（例外）にし、DNS でこの名前が引けるようにする | `packages/scratch-vm/src/util/scratch-link-websocket.js` |

### 要らないもの（学校からは通信しない）

- `classroom.googleapis.com`（Google Classroom API）: スモウルビーのサーバーが呼ぶ。
- `synthesis-service.scratch.mit.edu`・`translate-service.scratch.mit.edu`: `api.smalruby.app` が中継する。
- `*.appsync-api.ap-northeast-1.amazonaws.com`: メッシュは `graphql.api.smalruby.app` だけを使う
  （`mesh-client.js` にある AppSync の名前は、ビルドに値が無いときの予備）。
- `speech.scratch.mit.edu`（音声認識）: 拡張機能の一覧に出していないので使わない（`docs/extension-speech2text/README.md`）。

## 2. Google の管理コンソール（Google Workspace for Education）

学校の Google アカウントでログインする機能（Google ドライブへの保存・読み込み、クラス管理の先生の Google ログイン、
Google Classroom への課題の配信）は、管理コンソールで許可されていないと `admin_policy_enforced` のエラーになる
（エディタは、管理者に渡す文をコピーできる「学校の先生へ」の案内を出す。`packages/scratch-gui/src/lib/google-auth-error.js`、
`docs/google-drive/README.md`）。

スモウルビーが求める権限（OAuth のスコープ）:

| 機能 | スコープ | 根拠 |
|---|---|---|
| Google ドライブに保存・読み込み | `https://www.googleapis.com/auth/drive.file`（スモウルビーで作った・開いたファイルだけ） | `packages/scratch-gui/src/lib/google-drive-api.js` |
| クラス管理の先生の Google ログイン | ログインだけ（Google でログイン。ID トークン） | `packages/scratch-gui/src/lib/teacher-auth.js` |
| Google Classroom に課題を出す（先生） | `classroom.courses.readonly`・`classroom.rosters.readonly`・`classroom.coursework.students`・`classroom.topics`（単元のトピックに入れるときだけ。許可しなくても、トピックなしで投稿できる） | `packages/scratch-gui/src/lib/google-classroom-auth.js`（`CLASSROOM_SCOPE_LIST`） |

設定（名前と場所は **要確認**。Google の管理者向けのヘルプで確かめてからページに書く）:

| 設定 | 場所（管理コンソール） | 要るとき | 公式のヘルプ（名前） |
|---|---|---|---|
| スモウルビーの OAuth のクライアントを「信頼できる」（または「制限付き」で必要なスコープを許可）にする | セキュリティ > アクセスとデータ管理 > API の制御 > アプリのアクセス制御 > サードパーティ製アプリのアクセスを管理 | Google のログインを使う機能のどれか。特に **18 歳未満に指定したユーザー（生徒）** は、管理者が設定していないサードパーティのアプリにログインできない | 「Google Workspace のデータにアクセスできるサードパーティ製アプリと内部アプリを管理する」・「18 歳未満のユーザーに対するサードパーティ製アプリへのアクセスを管理する」（Google Workspace for Education） |
| Drive SDK（Drive API）を使えるようにする | アプリ > Google Workspace > ドライブとドキュメント > 機能とアプリケーション > Drive SDK | Google ドライブに保存・読み込み | 「Drive SDK の使用を許可する」 |
| Classroom API を使えるようにする | アプリ > Google Workspace > Classroom > データアクセス > Classroom API | Google Classroom に課題を出す（先生だけ） | 「Classroom API へのアクセスを管理する」 |

- OAuth のクライアント ID は、学校の管理者が「信頼できる」に入れるときに要る。値はリポジトリに書かず（GitHub の secrets の
  `GOOGLE_CLIENT_ID`）、ページには人間が値を確かめて載せる。
- Google ドライブとクラス管理の Google Classroom 連携は、同じクライアント ID で、スコープを別々に求める
  （`packages/scratch-gui/src/lib/google-classroom-auth.js` の冒頭のコメント）。

## 3. Chromebook・Chrome のポリシー

| 機能 | ブラウザの機能 | Chrome のポリシー（名前は Chrome Enterprise のポリシー一覧のもの） | 根拠 |
|---|---|---|---|
| クラス管理・Google ドライブのログイン | ポップアップ（Microsoft のログインはポップアップで開く。Google のログインもポップアップを開く） | `PopupsAllowedForUrls` に `https://smalruby.app` を入れる（ポップアップを止めているとき） | `packages/scratch-gui/src/lib/microsoft-auth.js`（`loginPopup`）、`packages/scratch-gui/src/locales/ja.js`（`gui.googleAuthError.popupBlocked`） |
| micro:bit More（Bluetooth でつなぐ） | Web Bluetooth | `DefaultWebBluetoothGuardSetting`（止めていないこと） | `packages/scratch-vm/src/extensions/microbitMore/ble-web.js` |
| micro:bit More（USB ケーブルでつなぐ）・スモウルボット S1・Studuino モード・G2S（アカダコ） | Web Serial | `DefaultSerialGuardSetting`・`SerialAskForUrls` | `packages/scratch-vm/src/extensions/microbitMore/serial-web.js`、`packages/scratch-gui/src/lib/smalrubot-firmware-flasher.js`、`packages/scratch-vm/src/extensions/scratch3_g2s/akadako-board.js`、`docs/studuino-mode/README.md` |
| micro:bit・micro:bit More のプログラムの書きこみ（更新） | WebUSB | `DefaultWebUsbGuardSetting`・`WebUsbAskForUrls` | `packages/scratch-gui/src/lib/microbit-update.js`・`microbit-more-update.js`（`navigator.usb`） |
| ビデオモーション・顔認識・Teachable Machine（画像） | カメラ | `VideoCaptureAllowed`・`VideoCaptureAllowedUrls` | `packages/scratch-gui/src/lib/video/camera.js`、`packages/scratch-vm/src/extensions/scratch3_tm2scratch/index.js` |
| 音の録音・Teachable Machine（音） | マイク | `AudioCaptureAllowed`・`AudioCaptureAllowedUrls` | `packages/scratch-gui/src/lib/audio/audio-recorder.js`、`packages/scratch-vm/src/extensions/scratch3_tm2scratch/index.js` |
| Ruby タブ・日本語タブの右クリックのメニューの「貼り付け」 | クリップボードの読み取り | `DefaultClipboardSetting`・`ClipboardAllowedForUrls`（止めているとき。キーボードの Ctrl+V は止めても使える） | `packages/scratch-gui/src/containers/ruby-tab/editor-setup.js`（`navigator.clipboard.readText`） |
| micro:bit（標準）・EV3・BOOST・WeDo 2.0・Go Direct | Scratch Link（パソコンに入れるアプリ） | Chromebook では使えない（Scratch Link は Windows・macOS のアプリ。要確認）。Chromebook では micro:bit More を使う | `packages/scratch-vm/src/util/scratch-link-websocket.js` |

- 管理コンソールでの場所は、デバイス > Chrome > 設定 > ユーザーとブラウザ（**要確認**）。どのポリシーも、既定では「使うたびに聞く」なので、
  学校が止めていなければ設定は要らない。止めている学校だけが、`https://smalruby.app` を許可の一覧に入れる。

## 4. Microsoft のアカウント（クラス管理の先生のログイン）

- スモウルビーは、Microsoft のログインで **`openid`・`profile`・`email`** だけを求める（`openid`・`profile` は `packages/scratch-gui/src/lib/microsoft-auth.js`、`email` はアプリの登録）。
  権限は「サインインと、プロフィール・メールアドレスの読み取り」だけ。`email` は共同管理者の照合に使う。メールの本文・ファイル・予定表などには触らない。
- 機関は `common`（学校・職場のアカウントと個人のアカウントのどちらでも入れる）。
- 学校の Microsoft Entra ID で「ユーザーがアプリに同意できない」設定になっているときは、管理者がスモウルビーに**管理者の同意**を与える。
  場所（**要確認**）: Microsoft Entra 管理センター > エンタープライズ アプリケーション > 同意とアクセス許可 > ユーザーの同意設定、
  または アプリケーションの「アクセス許可」で「管理者の同意を与えます」。公式のヘルプ（名前）: 「エンド ユーザーがアプリケーションに同意する方法を構成する」・「アプリケーションへのテナント全体の管理者の同意を付与する」。
- アプリケーション（クライアント）ID は、GitHub の secrets の `MICROSOFT_CLIENT_ID`。ページには人間が値を確かめて載せる。

## ページの作り（モックアップで人間と同意したこと）

「学校で導入する」ページとメッシュの説明のページは、実装の前に動くモックアップで人間と同意した
（`.claude/rules/ui-mockup-first.md`）。モックアップ: https://claude.ai/artifact/6k8MP6FJF1qGLixBsAFwyN

### 決まったこと

| 項目 | 決まった値 | 理由 |
|---|---|---|
| URL（一度出したら変えない） | 導入のページは `/school/`、メッシュの説明は `/school/mesh/` | メッシュは学校が導入する一番の理由なので、導入のページの下に置く。パンくずは「学校で導入する › メッシュ」 |
| 見た目 | 標準課題の先生向けのページ（`assignments/src/pages/build.mjs`）の CSS をそのまま使う。紫のヘッダー・パンくず・白いカード・確認の知らせの色 | 先生が同じサイトのページとして読める。クラス管理の画面のデザインは使わない |
| 管理者へのメール | 先生が**使う機能を選ぶ**と、宛先の表とメールの本文が選んだ機能の分だけになる。「本文をコピー」（Clipboard API）と「メールを開く」（`mailto:` に件名と本文）を置く。「メールを開く」を押したら、「メールの本文が最後（「よろしくお願いいたします。」）まで入っているかを確かめてください。開かないとき・途中で切れているときは、「本文をコピー」を押して、メールに貼りつけてください。」と出す（メールのアプリが無い端末や、`mailto:` の長さの上限で本文が切れる環境があるため。日本語は 1 字が 9 字になり、全部の機能を選ぶと URL は 1 万字を超える。本文の最後の行が、切れていないかの目じるし。主のボタンは「本文をコピー」）。ボタンの下の知らせは、成功（「コピーしました」）だけ緑の太字にし、失敗（「コピーできませんでした…」）と「メールを開く」の案内は標準課題のページの注意（`.note`）と同じ色（地 `#FEF3E5`・文字 `#7A4D1F`）で出す（`noticeClass`。緑は「できた」の色なので、注意まで緑にすると読み飛ばされる） | 管理者に、要らない宛先まで許可を頼まない |
| メッシュ事例（旧 wiki） | 標準課題の `chat` の単元（中学校 技術 D(2)）へ案内する。旧 wiki の資料の一覧は残さない | 同じ授業の内容で、標準課題のほうがワークシート・記入例・評価規準までそろっている |
| メッシュのページから導入のページへの入り口 | ページの上（説明の直後）に帯「学校で使うときの設定 › 詳しくはこちら」を出す。「通信の要件」の節の最後にも、導入のページへの一文のリンクを置く | メッシュのページを開いた先生が、まず設定のページへ進めるようにする |
| 問い合わせ | 導入のページの最後に「導入について問い合わせる」として、`packages/scratch-gui/src/lib/feedback-form.js` と同じ Google フォームへのリンク | 人間が決めた（2026-12-13） |

### 新しく足す形

導入のページで、標準課題のページにない形は次の 2 つだけ。どちらも既存のボタンの寸法（高さ 36px・角丸 4px・太字）と色から作る。
メッシュのページは、これとは別に、導入のページへの入り口の帯・節の目次・ブロックの絵・接続の画面の絵・宛先の表を足す（どれもモックアップにある形。`school/src/build.mjs` の `SCHOOL_STYLE`）。

- **使う機能のチェックの札**: 選んでいないときは枠だけ、選んだときは地 `#E9F1FC`・枠 `#2F6ABC`。「エディター」は必須なので外せない。
- **メールの本文の枠**: 上の帯に件名と「本文をコピー」（primary）・「メールを開く」（secondary）、下に等幅の本文。

### メッシュのページのブロックの絵

ブロックの絵は、**エディターの実際のブロックと同じ色**にする（モックアップで人間が指摘した）。

- メッシュの拡張機能のブロック（「(名前 ▾) センサーの値」「(メッセージ1 ▾) といっしょに (こんにちは) を送る」「メッセージの値」）は、
  拡張機能の既定の緑（地 `#0FBD8C`・ドロップダウン `#0DA57A`・縁 `#0B8E69`）で、左にメッシュのアイコン。
- メッセージの「(メッセージ1 ▾) を送る」「を送って待つ」「を受け取ったとき」は、**イベントのブロック**（地 `#FFBF00`・ドロップダウン `#E6AC00`・縁 `#CC9900`）。
  メッシュにつなぐと、いつもの「送る」がほかのスモウルビーにも届く。
- 色の正は `docs/design-system/blocks.md`。実装では、いまの画面で撮ったブロックの画像を使う（手で描いた絵にしない）。

## ページの置き場とビルド

ページの原本はリポジトリ直下の `school/` に置き、エディタのビルド（webpack の CopyWebpackPlugin。マーカー `school pages`）が
`smalruby.app/school/` へそのままコピーする（`school/src/` と `README.md` は出さない）。標準課題の `assignments/` と同じ形。

| URL | ファイル | 中身 |
|---|---|---|
| `/school/` | `school/index.html` | 学校で導入する（使う機能を選ぶ・宛先・Google の管理コンソール・Chrome のポリシー・Microsoft・管理者へのメール・問い合わせ） |
| `/school/mesh/` | `school/mesh/index.html` | メッシュの説明。エディタのメッシュの拡張機能の「ヘルプ」（`helpLink`）が開く |

### 主要ファイル

| ファイル | 役割 |
|---|---|
| `school/src/build.mjs` | ページを作る。`node school/src/build.mjs` で書き出し、`--check` でディスクのページが原本とずれていないかを見る。CSS と部品（`STYLE`・`esc`・`extLink`）は標準課題の `assignments/src/pages/build.mjs` から読み、足りない形（入り口の帯・目次・ブロックの絵・宛先の表）だけを足す |
| `school/src/client-ids.cjs` | 導入のページの OAuth のクライアント ID の置き場（`__SMALRUBY_GOOGLE_CLIENT_ID__`・`__SMALRUBY_MICROSOFT_CLIENT_ID__`）を、ビルドの環境変数の値に置きかえる。webpack のコピー（マーカー `school pages`）が呼ぶ。値はリポジトリに書かない（ID は英数字・`.`・`-` だけを通す。無いときは空になり、ページは「問い合わせからお尋ねください」と出す） |
| `school/src/gtm.cjs` | ページの `<head>` の先頭の GTM の置き場（`<!--__SMALRUBY_GTM__-->`）を、ビルドの `GTM_ID`（`GTM_ENV_AUTH`）の GTM のスニペットに置きかえる。webpack のコピー（マーカー `school pages`）が呼ぶ。`GTM_ID` は develop のビルドにだけあるので、ブランチのプレビューと dev server のページには GTM が入らない（エディタと同じ） |
| `school/src/capture-mesh-images.mjs` | メッシュのページの画像（`school/mesh/images/`）を、dev server のエディタから headless で撮る。ブロックは VM で作業場に並べて 1 つずつ撮るので、エディタと同じ色になる。撮り直したら `build.mjs` でページを作り直す（画像の大きさを読む） |
| `school/mesh/images/*.png` | ブロック（センサーの値・といっしょに送る・メッセージの値・イベントの送る / 送って待つ / 受け取ったとき）と、メッシュの接続の画面（ドメインの欄）。2 倍の大きさで撮り、半分の大きさで出す |
| `packages/scratch-gui/test/unit/school-pages.test.js` | ページが原本から作られていること・節・入り口・宛先・画像・`helpLink`・GA のイベント（`gaEvent` とページのリンクの印）・GTM とクライアント ID の差しこみを確かめる |

### 導入のページの中身と、選んだ機能で変わる決まり

導入のページ（`/school/`）は、上の 1〜4 の表を元に、次の順で並べる。表のデータは `school/src/build.mjs` の
`FEATURES`・`HOSTS`・`GOOGLE`・`SCOPES`・`CHROME`・`MICROSOFT`。

1. **使う機能を選ぶ**: エディター（必須・外せない）・メッシュ・Google ドライブに保存・クラス管理・ルビティー・micro:bit などの機器・カメラ・マイク・そのほか（チュートリアルの動画・不具合の報告・Scratch の作品の読み込み・甲子園・意見と問い合わせの Google フォーム）。
   開いたときは、エディターとメッシュを選んでいる（メッシュが、学校が導入する一番の理由のため）。
2. **ネットワーク**: 宛先・方式・ポート・何に使うか・要るとき（「必須」か機能の名前の札。「そのほか（…）」は札では「そのほか」とだけ書く）。計測（GTM・GA4）は表に入れず、止めても動くことだけを書く。
3. **Google の管理コンソール**: OAuth のクライアントを信頼する（クライアント ID と求める権限を添える）・Drive SDK・Classroom API。
4. **Chromebook・Chrome のポリシー**: 止めているときだけ `https://smalruby.app` を許可する。クリップボードはエディターの行なので、いつも出る。
5. **Microsoft のアカウント**: クラス管理を選んだときだけ。
6. **管理者へ伝える**: 件名と、メールの本文。「本文をコピー」（主）と「メールを開く」（`mailto:`）。
7. **導入について問い合わせる**: `feedback-form.js` と同じ Google フォーム。

決まり:

- どの行にも、要る機能（`f`）がある。**選んだ機能のどれかが要る行だけ**を、表・設定・メールの本文に出す。選んだ機能で設定が 1 つも無い節は「選んだ機能では、設定は要りません。」と出す。
- メールの本文は `mailBody(選んだ機能, クライアント ID)` が作る。ページのスクリプトにも同じ関数をそのまま埋めこむので、ページとテストで同じ文になる。2 つの機能が同じ宛先を要るときも、宛先は 1 回だけ書く。
- 機能を選び直すと、「コピーしました」などの知らせを消す（前の本文をコピーしたままだと思わせない）。
- JavaScript が動かないときは、開いたときの選択（エディターとメッシュ）の表と本文がそのまま見える。印刷すると、選んだ機能と、その表と本文が出る。紙では押せないので、ボタン（`button` とボタンの形のリンク `a.btn`）は出さない。ほかのページへの案内だけの帯（メッシュのページの上の「学校で使うときの設定」の帯 `.entry`、カードの下の `.card-foot`）も帯ごと出さない。問い合わせの節は「フォームから問い合わせてください」の文が残る。

### 直すとき

- 宛先・設定を足す・変えるときは、上の 1〜4 の表と、`build.mjs` の表のデータを両方直す。
- ページの文は `school/src/build.mjs` を直し、`node school/src/build.mjs` で作り直す（`school/mesh/index.html` を手で直さない）。
- メッシュの画面やブロックが変わったら、dev server を立てて `node school/src/capture-mesh-images.mjs` で撮り直す。
- メッシュの仕組み（更新の間隔・ドメイン・つながっていられる時間・宛先）が変わったら、ページの文も直す。仕組みの正は `docs/mesh-v2/` と `docs/extension-mesh-v2/`。
- スマホの幅（390px）で横にはみ出さないこと（横に動く表と、メッシュのページの目次だけは、その中で横にスクロールする）と、印刷で崩れないことを確かめる。
- 横に動く表（`.hosts`。`/school/` の宛先の表・Google の権限の表・Chrome のポリシーの表、`/school/mesh/` の通信の要件の表）の上には、表が枠より広くて横に動くときだけ「表は横に動かせます →」の案内（`.lbl.swipe`）を出す。表の右の端が列の境目で切れて、続きの列があることに気づけないため。出し分けは画面の幅の決め打ちではなく、ページのスクリプト（`build.mjs` の `SWIPE_SCRIPT`）が表の幅を測って行う（宛先の表は 780px あるので、スマホだけでなく iPad の縦向きでも横に動く）。印刷では出さない。表を足すときは `build.mjs` の `SWIPE_HINT` を表（`.scroll`）のすぐ上に置く。
- `.hosts` の見出し（`th`）は折り返さない（1300×600 で「ポート」が 2 行に割れないように）。Google の権限の表（`.hosts.scopes`）も横に動く表にし、見出しと 1 列目（`td.nowrap`）を折り返さない（390px で「スモウルビーが求め／る権限」「読み込／み」と割れないように）。スコープの列は「・」の後ろで折り返す。
- 横に動く表は、短い語を 1 語の途中で割らない。「方式」「ポート」の列（`td.nowrap`。印刷のときは下の例外）と「要るとき」の札（`.pill`）は折り返さず、札が 2 つ以上あるときは札と札のあいだで次の行へ送る。折り返すのは「何に使うか」の列（`td.use`。読める幅として `min-width:12em`）と、長いホスト名だけ。
- ホスト名は `build.mjs` の `hostCode` で出す。40 字より長いホスト名（S3 のバケットの名前）だけを、ドットの後ろでだけ折り返せる形（`<code class="host wrap"><span>a.</span><wbr><span>b</span></code>`）にする。ハイフンの後ろでは割らない。短いホスト名（`assets.scratch.mit.edu`・`graphql.api.smalruby.app` など）は区切らず、折り返さない（`<code class="host">`）。すべてを区切ると、宛先の列が区切りのいちばん長い部分の幅まで細くなり、開いたときの選択で「assets.scratch.mit.」／「edu」と割れて、続きが別のホストの札に見えた。タグは文字を持たないので、ページからコピーしても、メールの本文（`mailBody`）も、ホスト名の文字は変わらない。
- 折り返したホスト名（`.hosts code.wrap`）は、地を 1 つの箱（`display:inline-block`）にし、2 行目から字下げする（`padding-left` と負の `text-indent` のぶら下げ）。行ごとに地を付けると（`box-decoration-break:clone`）、2 行目の「ap-northeast-1.amazonaws.com」が 1 つの札に見え、1 つのセルに 2 つのホストを `<br>` で並べた行（「gemini.google.com」／「chatgpt.com」など。左端がそろう）と見分けられず、広すぎる宛先を許可すると読みちがえるおそれがあった。
- 札は折り返さないので、長い名前は表を広げる。札の名前は短くする（「そのほか（チュートリアルの動画・不具合の報告など）」は `FEATURES` の `label` で「そのほか」とだけ出す。機能を選ぶチェックは長い名前のまま）。1300×600 では、8 つの機能を全部選んでも宛先の表が枠に収まる。
- 確かめるときは、1300×600・1024px・768px・390px で、開いたときの選択（エディターとメッシュ）と全部を選んだときの両方を見る。
- 印刷では表を横に動かせないので、横に動く表（`.hosts`）を紙の幅（A4 縦・既定の余白で本文が約 620px）に収める。印刷のときだけ（`@media print`）、枠のスクロールをやめ（`.scroll{overflow:visible}`）、表の最小の幅を外し（`table.net,.hosts{min-width:0}`）、表の文字・ホスト名・札を小さくし、セルの余白を詰める。横向き（`@page{size:A4 landscape}`）にはしない（ページ全体が横向きになるため）。
- 印刷のときだけ、「方式」「ポート」の列（`td.nowrap`）は「・」の後ろと「（」の前で折り返してよい（「HTTPS・」／「WebSocket」／「（wss）」、「20110・」／「20111」）。それぞれの語は `build.mjs` の `wordsHtml` が `<span class="word">` で包み、印刷でも折り返さない（`.hosts .word{white-space:nowrap}`）ので、1 語の途中では割れない。画面では `td.nowrap` のまま 1 行に出す。Chromium は `white-space:nowrap` の中でも `<wbr>` で折り返すので、画面では「方式」「ポート」のセルの `<wbr>` を消している（`@media screen{.hosts td.nowrap wbr{display:none}}`。長いホスト名の `<wbr>` は画面でも効かせるので、`td.nowrap` の中だけ）。折り返しを許すのは語を包んだセルだけ（`.hosts td.nowrap:has(.word)`）で、Google の権限の表の 1 列目（`td.nowrap`）は印刷でも折り返さない（「（先生だ／け）」と割れないように）。タグは文字を持たないので、ページからコピーしても文字は変わらない。
- 印刷を確かめるときは、headless chromium で `emulateMedia({media:'print'})`・幅 718px にし、全部の機能を選んだ宛先の表と、メッシュのページの通信の要件の表が枠（約 620px）を超えないこと、語の途中で割れないことを見る（全部を選んだ宛先の表の最小の幅は約 590px）。

## 人間に確かめてほしいこと

AI がコードからは確かめきれなかったもの。ページに書く前に、人間が確かめる。

1. **本番の API の名前**: 本番のビルドの値（`MESH_GRAPHQL_ENDPOINT`・`RUBYTEE_RELAY_ENDPOINT`・`CLASSROOM_API_ENDPOINT`・
   `BUG_REPORT_API_ENDPOINT`）は GitHub の secrets にあり、AI は読めない。stg のビルド（ブランチのプレビュー）では、どれも
   `stg.<サービス>.api.smalruby.app` のカスタムドメインになっていることを確かめた。本番も `<サービス>.api.smalruby.app`
   （`graphql`・`rubytee`・`classroom`・`bug-report`）で、`*.execute-api.amazonaws.com` を使っていないか。
   `STUDUINO_COMPILE_ENDPOINT`（repo の Variables）が `https://api.smalruby.app/studuino` か。
2. **Scratch のライブラリの素材を「必須」に入れてよいか**: ライブラリからコスチューム・背景・音を足すと `assets.scratch.mit.edu`・
   `cdn.assets.scratch.mit.edu` へ通信する。ふつうの授業で使うので必須にしたが、学校のフィルタで Scratch を止めている学校があるか。
3. **ライブラリの中の動きで決まる宛先**: `content.googleapis.com`・`*.gstatic.com`（ログインのボタン）・`docs.google.com`（Picker の画面）・
   Teachable Machine のモデルの置き場（`storage.googleapis.com`）・チュートリアルの動画（`fast.wistia.com` のほかの Wistia の名前）は、
   Google・Wistia のライブラリの中の動きで、コードに名前が無い。実際の通信（ブラウザの開発者ツールのネットワーク）で確かめる。
4. **Google の管理コンソールの設定の名前と場所**: 上の表の場所・ヘルプの名前は、AI の知識で書いた。いまの管理コンソールの表記と合っているか。
   特に、18 歳未満のユーザーの設定で、スモウルビーを「信頼できる」にするのか「制限付き」でよいのか。
5. **Microsoft Entra ID の設定の名前と場所**と、管理者の同意が実際に要る学校があるか（`openid`・`profile`・`email` だけなら、多くの学校では要らないはず）。
6. **Chrome のポリシー**: 管理コンソールでの場所と、Scratch Link が Chromebook で使えないこと。
7. **計測の宛先**（GTM・GA4）を表に載せるか。載せないなら、止めても動くことだけ書く。
8. **`smalruby.app` 以外の入り口**: 学校が `www.smalruby.app` や `smalruby.jp` で開くことは無いか（いまの配信の代替ドメインは `smalruby.app` だけ）。

## 洗い出しのやり方（表を直すとき）

宛先を足す・変えたときは、次で洗い出しなおして、表と見比べる。

1. ビルドに埋め込む API の場所: `packages/scratch-gui/webpack.config.js` の `DefinePlugin`（`*_ENDPOINT`）と、
   `.github/workflows/ci-cd.yml` の `build-and-deploy`、`.env.example`。
2. API のカスタムドメイン: `docs/infra/README.md` の「プロジェクト一覧」と、`infra/*/lib/*-stack.ts` の `defaultCustomDomain`。
3. S3 へ直接の通信: `infra/*/lambda` の `getSignedUrl` と、`infra/*/lib/*-stack.ts` の `bucketName`。名前は
   `<バケット>.s3.ap-northeast-1.amazonaws.com`。
4. コードに書かれた外の宛先: `packages/scratch-gui/src`・`packages/scratch-vm/src` の `https://`・`wss://`
   （リンク・ヘルプ・説明の URL は除く。`fetch`・`WebSocket`・`<script>`・`assetHost` などで実際に通信するものだけ）。
5. 実際のビルド: ブランチのプレビュー（`https://preview.smalruby.app/<slug>/gui.js`）の中の `https://`・`wss://` を数えて、漏れが無いかを見る。
6. ブラウザの機能: `navigator.bluetooth`・`navigator.serial`・`navigator.usb`・`getUserMedia` の使用箇所。

## GA の計測

2 つのページで、先生の操作を GA4 に送る（category `school_setup`。設定の側の正は `docs/analytics/README.md`）。
ページは静的な HTML なので、`analytics.js` を通らず、ページのスクリプトが `window.dataLayer` に直接 push する。
GTM は、ビルドのコピーでページに入れる（上の `school/src/gtm.cjs`）。

- イベントの形は `school/src/build.mjs` の `gaEvent`（純粋関数。ページのスクリプトにそのまま埋めこむので、ページとテストで同じ）。
- **いつも同じ項目を全部入れる**（`action`・`school_page`・`depth`・`feature`・`checked`・`features`・`from`・`result`。使わない項目は `undefined`）。
- **決めた値だけを通す**（下の表の値のほかは `undefined` にする）。メールの本文・学校の名前・クライアント ID は送らない。
- 計測の失敗は握りつぶし、ページの動きを止めない。

| `action` | いつ送るか | ほかの項目 |
|---|---|---|
| `open` | ページを開いたとき | — |
| `scroll` | ページのどこまでが画面に入ったか。25・50・75・100 % を超えたとき、ページを開くたびに 1 回ずつ（開いたときに見えている分も数える） | `depth`（`25` / `50` / `75` / `100`） |
| `feature` | 導入のページで、使う機能のチェックを付けた・外したとき | `feature`（機能の id: `mesh` / `drive` / `classroom` / `rubytee` / `device` / `camera` / `other`）・`checked`（付けたら `true`） |
| `copy` | 「本文をコピー」を押したとき（コピーの成否が分かったあと） | `features`・`result`（`ok` / `error`） |
| `mailto` | 「メールを開く」を押したとき | `features` |
| `ask` | 「導入について問い合わせる」（Google フォーム）を押したとき | — |
| `to_setup` | メッシュのページから導入のページへのリンクを押したとき | `from`（`entry` = 上の帯の「詳しくはこちら」 / `network` = 通信の要件の一文 / `crumb` = パンくず） |

- `school_page` は、どのイベントにも入る（`setup` = `/school/`・`mesh` = `/school/mesh/`）。
- `features` は、そのとき選んでいた機能の id を、ページの並び順に `-` でつないだもの（エディターは外す。ほかに何も選んでいなければ `base`）。例: `mesh-classroom`。値は決まった 7 つの id の組み合わせだけ。
