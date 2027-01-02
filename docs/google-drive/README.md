# Google Drive 連携

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能
> upstream の Scratch は scratch.mit.edu のクラウドサーバへの保存。Smalruby はサーバを持たないため、ユーザー自身の Google Drive に保存する仕組みを独自実装している。

## 概要

Smalruby のプロジェクト (.sb3 / Ruby スクリプト) を **ユーザー自身の Google Drive** に保存・読み込みできる機能。Google アカウントでログインし、OAuth 2.0 + Google Picker API を使って Drive 内のファイルにアクセスする。

## ユーザーストーリー

- **小学生**として、家のデバイスと学校のデバイスで作品を持ち歩きたいので、Google アカウントでログインして自分の Drive に保存したい
- **教師**として、生徒が作品を提出する際にメール添付ではなく Google Drive のリンクで共有してほしい
- **保護者**として、子どもの作品が消えないように、ローカル保存ではなくクラウドに自動保存される選択肢が欲しい
- **複数台のデバイスを使う子**として、自分のアカウントでログインすればどこでも自分の作品にアクセスできるようにしたい

## UI / 操作フロー

### 保存

1. メニューバーの「ファイル」→ 「Google Drive に保存」を選択
2. 初回はGoogle アカウント認証ダイアログ（OAuth 2.0）
3. 保存先フォルダの選択ダイアログ (`google-drive-save-dialog`)
4. ファイル名を入力して保存

#### 保存のあとの「変更あり」と自動保存

- Google ドライブのファイルを開いている（またはコピーを保存した）ときは、作品を変えてから 30 秒後に、そのファイルへ自動で上書きする。
- 保存は、作品のデータを作る直前の「変更の数」（`lib/save-target.js` のコントローラーが、VM の `PROJECT_CHANGED` と
  Ruby タブ・日本語タブの編集を数える）を覚えておき、アップロードが終わったときに数が増えていなければ「変更なし」にする。
  アップロードの途中で作品を変えたときは、その変更は保存したデータに入っていないので「変更あり」のまま残し、自動保存をもう一度予約する
  （タブを閉じるときの「保存していない変更があります」の確認も出る）。
- コピーを保存しているあいだは、元のファイルへの自動保存を止める（待っている自動保存の予約を外し、途中で時間が来ても書かない）。
  コピーの保存が終わったら、残った変更をコピーのファイルへ自動保存する。
- コピーのアップロードの途中でほかの作品を読み込んだときは、読み込んだ作品をコピーのファイルにつながない
  （コピーに入っているのは前の作品なので、自動保存がコピーを読み込んだ作品で上書きしないように）。
- 自動保存をするのは、いつも 1 か所だけ。スマホの画面（MobileGui）には、CSS で隠れたメニューバーとドロワーの 2 つに
  保存の HOC（`google-drive-saver-hoc.jsx`）がある。同じファイルに 2 回書かないように、`textbookLayout.mobileGui` を見て、
  スマホの画面ではドロワー（`forMobileGui: true` を渡した方）だけ、PC の画面ではメニューバーだけが自動保存を予約する。
  スマホと PC の画面が切りかわると GUI が作り直され、待っていた予約は消える。まだ保存していない変更があれば、
  新しく受け持つ方が予約し直す（切りかわってから 30 秒後に保存する）。

#### 保存を止めるとき・再開するとき

ファイルに、画面の作品と違う中身を書かないこと・自動保存を止めたままにしないことの決まり。

| いつ | どうする |
|---|---|
| ほかの作品を読み込んでいるあいだ（ドライブ・URL・課題・提出された作品・サンプルなど、どの入口でも） | 自動保存も［直ちに保存］も書かない。VM は読み込みの始めに空になるが、つながりが外れるのは読み込みの終わりなので、そのあいだに書くと前のファイルが空になる。読み込みは必ず `lib/project-loader-utils.js` の `holdSavingWhile` を通す |
| 読み込みの途中で自動保存の時間が来た | 30 秒あとに見なおす。読み込みに失敗して前の作品に戻っていれば、前の作品を元のファイルへ保存する |
| 保存を決めたあと（Ruby の変換・データ作り・ログインのやり直しを待つあいだ）に、作品が替わった・読み込みが始まった | 書かずにやめる |
| 自動保存に失敗した（401・500 など）・読めない行があって見送った | くり返し送らない。次に作品を変えてから 30 秒で、もう一度ためす（失敗した保存の途中で変えていたら、そこから 30 秒）。401 でログインの画面は出さない。保存できなかったお知らせは、直るまで 1 回だけ出す（下の「失敗の知らせ」）。読めない行は、作品ごとに 1 回だけお知らせで伝える（直すまでは静かに見送る）。書いている人のカーソルを動かさないように、自動保存ではタブも誤りの行も開かない（「直ちに保存」では開く） |
| レッスンの中で次のチャレンジへ移る（［次のチャレンジへ］・［ほかのチャレンジへ］・レッスン表） | 確認を出さずに、保存していない変更を、つながったファイルへ保存してから移る（`lib/save-before-replace.js`）。待つのは中身を取るまで（長くても 5 秒）で、送るのは裏で続く。コピーのアップロードの途中なら、続きの変更はコピーへ入れる。保存できなければ `googleDriveSaveFailed` を出す。読めない行があれば、いまのブロックを保存し、変換できなかったことを知らせる |

### 読み込み

1. メニューバーの「ファイル」→ 「Google Drive から読み込み」を選択
2. Google Picker API のダイアログでファイルを選択
3. 選択した .sb3 / Ruby ファイルが Smalruby に読み込まれる

## 主要ファイル

### scratch-gui

#### コンテナ (HOC)

- `packages/scratch-gui/src/containers/google-drive-loader-hoc.jsx` — Drive からの読み込み HOC
- `packages/scratch-gui/src/containers/google-drive-saver-hoc.jsx` — Drive への保存 HOC
- `packages/scratch-gui/src/containers/google-admin-policy-notice.jsx` — 先生への案内の画面の受け手（`gui.jsx` にいつも置く）

#### コンポーネント

- `packages/scratch-gui/src/components/google-admin-policy-notice/` — 学校の管理者に止められたときの、先生への案内の画面
- `packages/scratch-gui/src/components/google-drive-save-dialog/` — 保存先フォルダ選択ダイアログ

#### ライブラリ

- `packages/scratch-gui/src/lib/google-drive-api.js` — Drive API クライアント
- `packages/scratch-gui/src/lib/save-before-replace.js` — 作品が差しかわる前の保存（パソコンのファイルと共通）
- `packages/scratch-gui/src/lib/project-loader-utils.js` — 作品の読み込み。読み込みのあいだ保存を止める `holdSavingWhile`
- `packages/scratch-gui/src/lib/google-script-loader.js` — Google API JS の動的ロード
- `packages/scratch-gui/src/lib/google-auth-error.js` — Google のログインのエラーの見分けと知らせの文
- `packages/scratch-gui/src/lib/error-notices.js` — 同じエラーのお知らせを、直るまで 1 回だけにするしくみ（ほかの機能でも使う）
- `packages/scratch-gui/src/lib/google-drive-alerts.js` — 読み込み・保存の失敗のアラートの id と文、エラーからアラートを選ぶ関数
- `packages/scratch-gui/src/lib/google-admin-policy-notice.js` — 先生への案内の画面を開く入口
- `packages/scratch-gui/src/lib/google-admin-request.js` — 管理者に渡す文
- `packages/scratch-gui/src/lib/google-classroom-auth.js` — Google アカウント認証（Classroom 機能と共有）

#### Redux 状態管理

- `packages/scratch-gui/src/reducers/google-drive-file.js` — 現在開いている Drive ファイルの state（ファイル ID、名前、フォルダ ID）

### scratch-vm

なし（GUI のみ）。

### infra

なし（クライアント側で直接 Google API と通信）。

## 設定・データ永続化

### 環境変数（`.env`）

- `GOOGLE_CLIENT_ID` — OAuth 2.0 クライアント ID
- `GOOGLE_API_KEY` — Google Picker API 用 API キー

### Google Cloud 設定

セットアップ手順の詳細（GCP プロジェクト作成、API 有効化、OAuth 同意画面、認証情報作成）は **[`google-api-setup.md`](google-api-setup.md)** を参照。

必要な GCP API:
- Google Drive API
- Google Picker API

### OAuth スコープ

- `https://www.googleapis.com/auth/drive.file` — Smalruby が作成・開いたファイルのみアクセス可能

求めるスコープは `drive.file` だけ。Classroom の連携（`google-classroom-auth.js`）は、別のトークンで Classroom のスコープを求める。

### ログインのしかた（Google Identity Services）

- `google.accounts.oauth2.initTokenClient` に **`include_granted_scopes: false`** を渡す（ドライブ・Classroom の両方）。
  既定の `true` では、そのアカウントが以前スモウルビーに許可したスコープも一緒に求める。
- **`error_callback`** を渡す。ポップアップを閉じた（`popup_closed`）・開けなかった（`popup_failed_to_open`）ときに、
  待ったまま止まらずにエラーにする。
- Picker には **`setAppId`** でプロジェクト番号（OAuth のクライアント ID の頭の数字）を渡す。`drive.file` では、
  スモウルビー以外で作った .sb3 やフォルダを Picker で選んだときに、読み書きできるようにするため。

### 失敗の知らせ

読み込み・保存の失敗は、ブラウザの `alert` ではなく、画面の上のアラート（注意・オレンジ）で出す
（`src/lib/google-drive-alerts.js`・`src/lib/alerts/index.jsx`。形は [`../design-system/components/alerts.md`](../design-system/components/alerts.md)）。

![保存できなかったときのアラート](screenshots/0102-save-failed-alert-1300x600.png)

| アラートの id | いつ |
|---|---|
| `googleDriveNotConfigured` | Google の設定（`.env` のキー）が無い |
| `googleDriveOpenFailed` | ファイル・フォルダを選ぶ画面を開けない |
| `googleDriveDownloadFailed` | 選んだファイルをダウンロードできない |
| `googleDriveInvalidFile` | `.sb3` でないファイルを選んだ・作品として読み込めない |
| `googleDriveSaveFailed` | 保存（自動保存も）ができない |
| `googleDriveSignInExpired` | スマホの画面で、自動保存がログイン切れ（401 など）で止まった |
| `googleDriveFilenameRequired` | 「Googleドライブにコピーを保存」でファイル名が空 |

- 文は「何が起きたか → どうすればよいか」。Google やブラウザの英語のエラーの文は画面に出さず、コンソールとログにだけ残す。
- 読む前に消えないよう、時間では消さない（閉じるボタンで閉じる）。新しい知らせは前のものと置きかわる。
  保存できたら保存とログインの知らせを、読み込めたら Google ドライブの知らせをすべて閉じる。
- **自動保存の失敗（`googleDriveSaveFailed`・`googleDriveSignInExpired`）は、直るまで 1 回だけ知らせる**。通信が切れたまま作り続けると、約 30 秒ごとに同じ知らせが出て
  じゃまになるため。試し直しは続ける。知らせを閉じても、直るまでは出さない（しくみは `src/lib/error-notices.js`。決まりは
  [`../design-system/components/alerts.md`](../design-system/components/alerts.md) の「同じエラーは、直るまで 1 回だけ」）。
  - 「直った」とみなすのは、Google ドライブに保存できたとき。そのあとの失敗は、また 1 回知らせる。前の作品の保存が遅れて終わったときも同じ
    （保存できると、出ている知らせを閉じるため）。
  - 作品か保存先のファイルが替わったら、覚えたことを忘れる。スマホと PC の画面が切りかわっても忘れない。
  - 「直ちに保存」・Ctrl+S・「コピーを保存」・次のチャレンジへ移る前の保存の失敗は、毎回知らせる。
  - 自動保存のログイン切れ（401 など）は、画面によって伝え方を変える。どちらでも、自動保存からログインの画面は開かない。
    - PC の画面: お知らせは出さず、メニューバーの「直ちに保存」が「再認証して保存」に変わる。
    - スマホの画面: このボタンが無いので、お知らせ `googleDriveSignInExpired` を出す。メニュー（ドロワー）の「保存」を押すと、
      ログインし直して保存し、お知らせを閉じる。`googleDriveSaveFailed` とは id が違うので、通信の失敗を知らせたあとでも知らせる。
- 選んだファイルをダウンロードできない・作品として読み込めないときは、作品と同じく、題名も選ぶ前のものに戻す。
- 「Googleドライブにコピーを保存」のダイアログの知らせ（`googleDriveFilenameRequired`・`googleDriveOpenFailed`）は、ダイアログを閉じたら
  （保存・キャンセル）閉じる。`googleDriveFilenameRequired` は、ファイル名を入力し始めたときにも閉じる（スマホでは入力欄に重なるため）。
- 「Googleドライブにコピーを保存」のダイアログは、幅が 500px より狭い画面（スマホの縦向き）では画面の幅に合わせる。保存と × が画面の外に出ないようにするため。
- スマホでは、ダイアログを開いたまま出る知らせがダイアログの下に隠れないよう、アラートをモーダルの上に出す（`$z-index-mobile-alerts`）。

![スマホで、ダイアログの上に出るアラート](screenshots/0103-open-failed-alert-844x390.png)

![スマホで、自動保存がログイン切れで止まったときのアラート](screenshots/0104-sign-in-expired-alert-844x390.png)

### ログインのエラーの知らせ

Google のエラーの種類で、知らせを変える（`src/lib/google-auth-error.js`）。`admin_policy_enforced` は案内の画面、ほかはアラート
（id は `googleAuthPopupBlocked`・`googleAuthOther`。案内の画面を出せないときは `googleAuthAdminPolicy`）。

| Google のエラー | 知らせ |
|---|---|
| `admin_policy_enforced`（学校の管理者が止めている） | 先生への案内の画面を出す（下の「学校の管理者に止められたときの案内」） |
| `access_denied`（許可しなかった）・`popup_closed`（閉じた） | 何も出さずに戻す |
| `popup_failed_to_open` | ブラウザでポップアップを許可してから、もう一度ためすよう伝える |
| そのほか（`invalid_request` など） | Google アカウントの「サードパーティ製のアプリとサービス」（https://myaccount.google.com/connections ）で Smalruby へのアクセスを外してから、もう一度ためすよう伝える |

### 学校の管理者に止められたときの案内

![学校の先生への案内](screenshots/0101-admin-policy-notice.png)

学校の Google Workspace の管理者がスモウルビーを許可していないと、Google が `admin_policy_enforced` で止める。
先生が管理者に何を頼めばよいかが分かるよう、案内の画面（「学校の先生へ」）を出し、管理者に渡す文を［コピー］で渡す。

- 出るとき: 読み込み・保存（コピーを保存・直ちに保存）・保存先のフォルダの選択と、クラス管理の Google Classroom の連携。
  自動保存では出さない（作品を作っている途中にじゃまをしない。ログイン切れと同じ伝え方にする。上の「失敗の知らせ」）。
- 渡す文: アプリの名前・URL・クライアント ID（ビルドの `GOOGLE_CLIENT_ID`）・求めるスコープ・管理コンソールの手順。
  スコープは、コードで求めている一覧（`DRIVE_SCOPE_LIST` と `CLASSROOM_SCOPE_LIST`）から作るので、スコープを変えても直さなくてよい。
  **学校の名前・アカウントのメールアドレスなど、個人・学校を特定する値は入れない**。
- 画面に見えている文と、コピーされる文は同じ。ブラウザがコピーを断ったときは、文を選んだ形にして、手でコピーするよう伝える。
- ログインが失敗する場所には redux を持たないもの（保存のダイアログ・Classroom のフック）もあるので、
  `gui.jsx` に置いた受け手が `lib/google-admin-policy-notice.js` に名乗り出て、そこから開く。受け手がいなければアラート（`googleAuthAdminPolicy`）を出す。

### ログインが invalid_request で止まる

- 症状: 「Google ドライブにコピーを保存」などを押すと、Google の画面に「アクセスをブロック: 認証エラーです」
  （エラー 400: `invalid_request`）と出る。文は `This request contains scopes that cannot be requested together :
  [https://www.googleapis.com/auth/drive.file, https://www.googleapis.com/auth/generative-language.peruserquota]`。
- 原因: 以前、ドライブのログインで `generative-language.peruserquota` も求めていた時期があり、そのときに許可した
  アカウントには許可が残っている。`include_granted_scopes` が `true`（既定）だと、その許可も一緒に求めるが、
  `drive.file` とは一緒に求められないので Google が止める。学校の管理者の設定や GCP の設定は原因ではない。
- 対策: `include_granted_scopes: false` にして、いま要るスコープだけを求める。
- 利用者の回避: https://myaccount.google.com/connections で Smalruby へのアクセスを外すと、許可の画面が出て使えるようになる。
  ほかの `invalid_request` の知らせも、この回避を案内する。

### Redux state

`google-drive-file` reducer で現在の Drive ファイル情報を保持：

```js
{
    fileId: string | null,
    fileName: string | null,
    folderId: string | null
}
```

## 関連ドキュメント

- **[`google-api-setup.md`](google-api-setup.md)** — GCP プロジェクト作成から認証情報発行までの完全手順
- [`docs/classroom/`](../classroom/) — Google Classroom 連携（同じ Google 認証基盤を共有）
- [`docs/project-management/`](../project-management/) — プロジェクト保存・読込全般 (準備中)

## 関連 Issue / PR

該当 PR はリポジトリの `feat: implement Google Drive` 系のコミット履歴を参照。
