---
name: bot-key-receive
description: Bot（GitHub App smalruby3-editor-bot）の秘密鍵を受け取って設定する（autopilot を使う開発者が使う）。SSH の公開鍵の指紋を管理者に伝える段と、暗号化された鍵を復号してホストに置き、devcontainer に読むだけで渡す段がある。ホストの Claude で動かす。「Bot の鍵を受け取る」「鍵を設定して」「bot-key-receive」などで起動する。
argument-hint: "share | install <bot-key-<login>.pem.age のパス>"
---

# /bot-key-receive — Bot の鍵を受け取って設定する（開発者用）

> **ホストの Claude で動かす。devcontainer（autopilot が動く場所）では動かさない。**
> SSH の秘密鍵はホストにだけあり、復号はホストで行う。ホスト用の clone（`path/to/smalruby3-editor-host`）で起動する。
> 方針と手順の正は `docs/github-app-bot/README.md` の「ほかの開発者に鍵を渡す」。渡す側（管理者）は `/bot-key-give` を使う。

## 流れ

1. `share` — SSH の公開鍵の指紋を、管理者に伝える。
2. （管理者が `/bot-key-give` で鍵を作り、暗号化したファイルと **Bot の鍵の指紋**を送ってくる。）
3. `install <ファイル>` — 復号してホストに置き、コンテナに読むだけで渡し、動くことを確かめる。

## だれが何をするか

手順の頭に、行う人を付ける。**【人間】の手順は、AI が案内して、人間が行う。AI は終わったと言われるまで次へ進まない。**

| 印 | 意味 | 例 |
|---|---|---|
| 【AI】 | AI がコマンドを実行し、結果を人間に見せる | 指紋を出す・復号する・指紋を比べる・設定を書く |
| 【人間】 | 人間（開発者）が行う。AI は手順と文の例を示して待つ | 指紋を管理者に伝える・パスフレーズを打つ・コンテナで確かめる |
| 【管理者】 | 鍵を渡す管理者が行う（`/bot-key-give`） | 鍵を作る・暗号化して送る |

## AI が守ること

- **鍵の中身を読まない・出さない。** `private-key.pem`・SSH の秘密鍵を Read・`cat`・`head` しない。出力が指紋・パス・成否だけのコマンドだけを使う。
  鍵の中身が会話に出ると、外のサービスへ送られてしまう。
- 復号した鍵は `~/.config/smalruby-bot/` にだけ置く。**リポジトリの checkout の中に置かない**。
- パスフレーズを聞かない・打たない。パスフレーズの要る復号は【人間】が自分の端末で行う。
- 確かめが合わなければ（指紋が違う・形が違う）、**その場で止まる**。推測で先へ進めない。

## 0. 前提を確かめる【AI】

```bash
if [ -f /.dockerenv ] || [ -n "$DEVPOD_COMPOSE_PROJECT_NAME" ]; then echo "コンテナの中です。ここでは動かしません"; exit 1; fi
for c in age ssh-keygen openssl curl; do command -v "$c" >/dev/null || echo "無い: $c"; done
```

- コンテナの中なら止まる。`age` が無ければ【人間】に `brew install age` を頼む。
- devcontainer の準備（`.devcontainer/README.md`・`bin/devc up` で起動できること）が済んでいない人は、先にそちらを済ませてもらう。
- 自分の GitHub の login を人間に聞く。

## share — 公開鍵の指紋を伝える

### 1. SSH の鍵を確かめる【AI】→ 無ければ【人間】

```bash
ls ~/.ssh/*.pub
curl -fsS "https://github.com/<login>.keys"
```

- `~/.ssh/id_ed25519.pub`（無ければ `id_rsa.pub`）の中身が、GitHub の公開鍵の一覧（上の curl）に**同じ行で**あるかを AI が比べる。公開鍵は秘密ではない。
- 鍵が無い: 【人間】が `ssh-keygen -t ed25519` で作る（パスフレーズを付けるのがおすすめ。打つのは人間）。
- GitHub に無い: 【人間】が https://github.com/settings/keys の **New SSH key**（種類は Authentication Key）で登録する。済んだら AI がもう一度比べる。
- `ssh-ed25519` か `ssh-rsa` でなければ、Ed25519 の鍵を足してもらう（age が使えない）。

### 2. 指紋を出す【AI】

```bash
ssh-keygen -lf ~/.ssh/id_ed25519.pub
```

### 3. 管理者に伝える【人間】

GitHub 以外の道（対面・電話・いつものチャット）で、指紋を管理者に伝える。AI は文の例を示す。

```
autopilot を使うので、Bot の鍵をお願いします。GitHub の login は <login> です。
GitHub に登録した SSH の公開鍵の指紋は SHA256:<2 の値> です。
```

ここで止まり、管理者から暗号化したファイルが届いたら `/bot-key-receive install <ファイル>` を使うよう伝える。

## install — 鍵を受け取って設定する

### 4. 届いたファイルと、Bot の鍵の指紋を確かめる【AI】

```bash
head -c 21 "<ファイル>"; echo    # age-encryption.org/v1 であること
```

- 管理者から聞いた **Bot の鍵の指紋**（`SHA256:...`）を人間に貼ってもらう。無ければ、管理者に聞くよう伝えて止まる。

### 5. 置き場を用意する【AI】

```bash
mkdir -p ~/.config/smalruby-bot && chmod 700 ~/.config/smalruby-bot
ls -l ~/.config/smalruby-bot/
```

- すでに `private-key.pem` があれば（替えるとき）、人間に確かめてから `private-key.pem.prev` に名前を替える。12 で確かめが通ったら消す。

### 6. 復号する【AI】または【人間】

SSH の秘密鍵にパスフレーズがあるかを確かめる（出力は捨てる）:

```bash
ssh-keygen -y -P "" -f ~/.ssh/id_ed25519 >/dev/null 2>&1 && echo "パスフレーズ無し" || echo "パスフレーズあり"
```

- パスフレーズ無し: 【AI】が復号する。
- パスフレーズあり: 【人間】が**自分の端末で**次をそのまま実行する（AI はコマンドを示して待つ）。

```bash
(umask 077 && age -d -i ~/.ssh/id_ed25519 -o ~/.config/smalruby-bot/private-key.pem "<ファイル>")
```

### 7. 復号した鍵を確かめる【AI】

```bash
chmod 600 ~/.config/smalruby-bot/private-key.pem
openssl rsa -in ~/.config/smalruby-bot/private-key.pem -pubout -outform DER 2>/dev/null | openssl dgst -sha256 -binary | openssl base64
```

- 出た値が、4 で聞いた Bot の鍵の指紋（`SHA256:` の後ろ）と同じかを比べる。**違えば鍵を消して止まり**、管理者に知らせるよう伝える。

### 8. 設定のファイルを書く【AI】

`~/.config/smalruby-bot/config` を、`docs/github-app-bot/README.md` の「セットアップ手順」の 1 と同じ値（`APP_ID`・`APP_SLUG`・`INSTALLATION_ID`。秘密ではない）で書き、`chmod 600` にする。すでにあれば、値が同じかだけを確かめる。

### 9. コンテナに読むだけで渡す【AI】→【人間】が承認

読むだけのマウントは、ホストの控え `~/.config/smalruby-devcontainer/compose.mounts.yml` に書く（`devcontainer.json` の `mounts` には書かない。
devcontainer CLI は compose の形で `readonly` を黙って捨てる）。

1. 【AI】`compose.mounts.yml` に、`~/.config/smalruby-bot` を read-only で渡す行があるかを見る。無い・コメントのままなら、次の行を
   `services.app.volumes` に足す（コメントを外す）差分を人間に見せる。
   ```
   - {type: bind, source: "${HOME}/.config/smalruby-bot", target: /root/.config/smalruby-bot, read_only: true}
   ```
2. 【人間】が差分を承認したら、【AI】が `compose.mounts.yml` を直す。
   - `read_only: true` が付いていることを必ず確かめる。書けるマウントにしない（コンテナから鍵を書きかえられる）。
   - 控えが無い人は devcontainer の準備が済んでいないので、止まって `.devcontainer/README.md` の「初回セットアップ」を案内する。

### 10. 届いたファイルを消す【AI】

```bash
rm "<ファイル>"
```

### 11. コンテナを起動しなおす【AI】→【人間】が承認

コンテナで作業中のもの（autopilot の worker など）が止まるので、**起動しなおしてよいかを人間に聞いてから**行う。

```bash
bin/devc up --rebuild          # ホスト用の clone で（compose.mounts.yml を変えたので作り直す）。入るときは人間が bin/devc enter
```

### 12. コンテナで確かめる【人間】

コンテナに入り、次を実行する（コンテナの Claude に頼んでもよい）。

```bash
ls -l ~/.config/smalruby-bot/                       # 読むだけで見えている
touch ~/.config/smalruby-bot/x 2>&1 | head -1       # Read-only file system と出る
rm -f ~/.cache/smalruby-bot/token.json && bin/bot-token --whoami
```

- `installation token ok` が出れば済み。【AI】は 5 で残した `private-key.pem.prev` を消す。
- 出なければ、`docs/github-app-bot/README.md` の「トラブルシューティング」を見る。古い鍵のままなら `401` になる。

### 13. 管理者に知らせる・autopilot を始める【人間】

- 管理者に「受け取って、`bin/bot-token --whoami` が通った」と伝える（替えるときは、管理者がここで古い鍵を消す）。
- autopilot は、自分の login を担当にして始める（コンテナで `/autopilot`。担当を聞かれたら自分の login）。
  autopilot に任せる Issue は、自分を担当にする（`docs/autopilot/README.md` の「enroll モデル」）。

AI は最後に、済んだことと、残っている【人間】の手順を短くまとめる。
