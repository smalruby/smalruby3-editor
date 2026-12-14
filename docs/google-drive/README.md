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

### 読み込み

1. メニューバーの「ファイル」→ 「Google Drive から読み込み」を選択
2. Google Picker API のダイアログでファイルを選択
3. 選択した .sb3 / Ruby ファイルが Smalruby に読み込まれる

## 主要ファイル

### scratch-gui

#### コンテナ (HOC)

- `packages/scratch-gui/src/containers/google-drive-loader-hoc.jsx` — Drive からの読み込み HOC
- `packages/scratch-gui/src/containers/google-drive-saver-hoc.jsx` — Drive への保存 HOC

#### コンポーネント

- `packages/scratch-gui/src/components/google-drive-save-dialog/` — 保存先フォルダ選択ダイアログ

#### ライブラリ

- `packages/scratch-gui/src/lib/google-drive-api.js` — Drive API クライアント
- `packages/scratch-gui/src/lib/google-script-loader.js` — Google API JS の動的ロード
- `packages/scratch-gui/src/lib/google-auth-error.js` — Google のログインのエラーの見分けと知らせの文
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

### ログインのエラーの知らせ

Google のエラーの種類で、知らせ（alert）の文を変える（`src/lib/google-auth-error.js`）。

| Google のエラー | 知らせ |
|---|---|
| `admin_policy_enforced` | 学校の管理者に、スモウルビーを許可してもらうよう伝える |
| `access_denied`（許可しなかった）・`popup_closed`（閉じた） | 何も出さずに戻す |
| `popup_failed_to_open` | ブラウザでポップアップを許可してから、もう一度ためすよう伝える |
| そのほか（`invalid_request` など） | Google アカウントの「サードパーティ製のアプリとサービス」（https://myaccount.google.com/connections ）で Smalruby へのアクセスを外してから、もう一度ためすよう伝える |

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
