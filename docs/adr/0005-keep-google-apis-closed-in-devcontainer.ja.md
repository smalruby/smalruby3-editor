# Keep the Google APIs closed in the devcontainer proxy

- Status: accepted
- Deciders: takaokouji
- Date: 2026-12-06

Sorry, this is written in Japanese.

# 開発用のコンテナのプロキシで、Google の API（content.googleapis.com）を開けない

開発用のコンテナは外へ出られないネットワークにいて、コンテナの外のプロキシが、許可の一覧
（`.devcontainer/proxy/allowlist.txt`）に完全一致で載っている名前だけを通す。

コンテナの中のブラウザで画面を確かめたとき、`content.googleapis.com` への接続が拒まれていた。
エディタの Google Drive の読み込み・保存と、クラス管理の Google Classroom の連携は、`apis.google.com` の
gapi がこの名前を通して API を呼ぶ。Google のログイン（`accounts.google.com`・`apis.google.com`）は通るので、
ログインまでは進み、その先の API で止まる。

この名前を全員の一覧に足すかを決めた。同じときに拒まれていた `www.google.com` と、stg の「みんなの課題」の
S3 のバケットの名前は、全員の一覧に足すことにした（下の「決定」）。

## 判断基準や制限

* コンテナ（autopilot の worker が root で動く）は乗っ取られる前提で考える（`.claude/rules/host-handoff.md` の「方針」）。
* 許可した宛先を使った持ち出しは受け入れる。ただし、生徒の情報・授業の資料・admin・本番のデータに届くことは受け入れない。
* 生徒の個人情報を、コンテナの中に置かない・コンテナから届くようにしない（`.claude/rules/education-content.md`）。
* 決まりを人が守ることに頼る守りより、仕組みで届かない守りを選ぶ。
* ふだんの開発で Google の API を使う場面は少ない（拒否は画面の確認の数回分だけだった）。

## 選択肢

* A. 開けない（いまのまま）
* B. 試し用の Google のアカウントでだけログインする決まりにして、全員の一覧で開ける
* C. 確かめる日だけ、個人の一覧（ホストの `allowlist.local`）に足して開け、済んだら消す
* D. テストでは Google の API の応答を偽物に差しかえる

## 決定

**採用:** A. 開けない（いまのまま）

* 開けると、コンテナの中で Google にログインしたアカウントの Drive・Classroom を、コンテナの中の root が読める。
  人間のふだんのアカウントには授業の資料や生徒の情報がある。まちがえてそのアカウントでログインしたときの被害が大きすぎる。
* B は、安全が「試し用のアカウントだけを使う」という人の決まりに頼る。乗っ取られる前提なので、安全側に倒した。
* Google Drive・Classroom の連携を確かめるときは、ホストのブラウザでブランチのプレビュー（`preview.smalruby.app`）を開いて人間が行う。
  この確認だけは autopilot に任せられない。
* 同じときに、次の 2 つは全員の一覧に足すことにした。
  * `smalruby-shared-assignments-stg.s3.ap-northeast-1.amazonaws.com`: stg の「みんなの課題」の S3。名前がバケット 1 つに限られ、
    書くには stg の API が出す署名付き URL が要る。中身は stg の試しのデータ。
  * `www.google.com`: Google のログイン・画面の部品。誰でも書ける置き場がほとんど無く、持ち出しの道として弱い。
* テストのダミーの名前 `classroom.invalid` は、拒んだままでよい。
* 今後の開発で困るようになったら、選び直す（まず C、次に D を考える）。

## 各選択肢の良い点と悪い点

### A. 開けない（いまのまま）

* `+` コンテナから Google のアカウントの中身に、仕組みとして届かない
* `+` 何も変えなくてよい
* `-` Google Drive・Classroom の連携の確認を、autopilot の worker に任せられない（人間がプレビューで行う）

### B. 試し用のアカウントに限って、全員の一覧で開ける

* `+` worker が、Google Drive・Classroom の確認まで進める
* `-` 守りが人の決まりに頼る。ふだんのアカウントでログインすると、Drive・Classroom の中身に届く
* `-` 持ち出しの道が 1 つ増える（攻撃者のトークンで攻撃者の Drive に書ける）。ただし GitHub など同じ性質の道は、もう開いている

### C. 確かめる日だけ開ける

* `+` 開いている時間が短い
* `-` 開け閉めのたびに、プロキシの起動し直し（`devpod stop` → `bin/devpod-up-checked`）が要る
* `-` 開いているあいだは B と同じ危なさがある

### D. テストでは Google の API を偽物にする

* `+` 外へ出ない
* `-` 本物の Google との組み合わせは確かめられない
* `-` 偽物を作り、保つ手間がかかる
