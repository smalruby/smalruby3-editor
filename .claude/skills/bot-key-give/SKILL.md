---
name: bot-key-give
description: Bot（GitHub App smalruby3-editor-bot）の秘密鍵を、ほかの開発者に 1 本ずつ作って暗号化して渡す（管理者が使う）。替える・止めるも扱う。ホストの Claude で動かす。「Bot の鍵を渡す」「鍵を発行して」「bot-key-give」「開発者の鍵を替える」「開発者の鍵を止める」などで起動する。
argument-hint: "give <GitHub login> | rotate <GitHub login> | revoke <GitHub login>"
---

# /bot-key-give — 開発者に Bot の鍵を渡す（管理者用）

> **ホストの Claude で動かす。devcontainer（autopilot が動く場所）では動かさない。**
> ホスト用の clone（`path/to/smalruby3-editor-host`）で起動する。方針と手順の正は
> `docs/github-app-bot/README.md` の「ほかの開発者に鍵を渡す」。受け取る側は `/bot-key-receive` を使う。

## だれが何をするか

手順の頭に、行う人を付ける。**【人間】の手順は、AI が案内して、人間が行う。AI は終わったと言われるまで次へ進まない。**

| 印 | 意味 | 例 |
|---|---|---|
| 【AI】 | AI がコマンドを実行し、結果を人間に見せる | 指紋を比べる・暗号化する・平文を消す |
| 【人間】 | 人間（管理者）がブラウザや別の道で行う。AI は手順と URL を示して待つ | 鍵を作る・write を付ける・ファイルを渡す・台帳に書く |
| 【相手】 | 鍵を受け取る開発者が行う（`/bot-key-receive`） | 公開鍵の指紋を伝える・復号する |

## AI が守ること

- **鍵の中身を読まない・出さない。** `.pem` を Read・`cat`・`head`・`less` しない。出力が指紋・パス・成否だけのコマンドだけを使う。
  鍵の中身が会話に出ると、外のサービスへ送られてしまう。
- 鍵と暗号化したファイルを、**リポジトリの checkout の中に置かない**（共有の checkout はコンテナから読める）。
  作業場所は `mktemp -d` で作った一時ディレクトリにし、終わったら消す。
- 鍵の指紋・相手の login の台帳を、リポジトリ・Issue・PR・memory に書かない（台帳は人間がリポジトリの外に持つ）。
- 確かめが合わなければ（指紋が違う・相手の公開鍵が GitHub に無い）、**その場で止まり、渡さない**。推測で先へ進めない。

## 0. 前提を確かめる【AI】

```bash
if [ -f /.dockerenv ] || [ -n "$DEVPOD_COMPOSE_PROJECT_NAME" ]; then echo "コンテナの中です。ここでは動かしません"; exit 1; fi
for c in age ssh-keygen openssl curl; do command -v "$c" >/dev/null || echo "無い: $c"; done
WORK=$(mktemp -d) && chmod 700 "$WORK" && echo "$WORK"
```

- コンテナの中なら止まる。`age` が無ければ【人間】に `brew install age` を頼む。
- 引数の GitHub login が無ければ人間に聞く。

## give — 新しく渡す

### 1. 相手の公開鍵の指紋を受け取る【相手】→【人間】→【AI】

- 【相手】が `/bot-key-receive share` で出した SSH の公開鍵の指紋（`SHA256:...`）を、**GitHub 以外の道**（対面・電話・いつものチャット）で人間が受け取っている。
  まだなら、相手にそれを頼むよう人間に伝えて止まる。
- 【AI】人間に、受け取った指紋を貼ってもらう（指紋は秘密ではない）。

### 2. GitHub の公開鍵と比べる【AI】

```bash
curl -fsS "https://github.com/<login>.keys" > "$WORK/all.pub"
while read -r line; do printf '%s\n' "$line" > "$WORK/one.pub"; ssh-keygen -lf "$WORK/one.pub"; done < "$WORK/all.pub"
```

- 1 で受け取った指紋と同じ行だけを `$WORK/recipient.pub` に残す。**同じものが無ければ止まる**（GitHub の鍵が本人のものと確かめられない）。
- 種類が `ssh-ed25519` か `ssh-rsa` でなければ止まる（age が使えない）。相手に Ed25519 の鍵を足してもらう。

### 3. write の権限を確かめる【AI】→【人間】

```bash
gh api repos/smalruby/smalruby3-editor/collaborators/<login>/permission -q .permission
```

- `admin`・`maintain`・`write` なら次へ。
- それ以外・エラーなら【人間】がリポジトリの Settings → Collaborators で write を付け、【相手】が招待を受ける。済んだら AI がもう一度確かめる。

### 4. 鍵を作る【人間】

- GitHub → Settings → Developer settings → GitHub Apps → `smalruby3-editor-bot` → Private keys → **Generate a private key**。
- ブラウザが `.pem`（名前は `smalruby3-editor-bot.<日付>.private-key.pem`）をダウンロードする。画面に出る**新しい鍵の指紋**を控える。

### 5. ダウンロードした鍵を確かめる【AI】

```bash
ls -t ~/Downloads/smalruby3-editor-bot.*.private-key.pem | head -1   # 見つからなければ人間に置き場を聞く
openssl rsa -in "<pem>" -pubout -outform DER 2>/dev/null | openssl dgst -sha256 -binary | openssl base64
```

- 出た値を人間に見せ、4 で控えた画面の指紋（`SHA256:` の後ろ）と同じかを【人間】に確かめてもらう。違えば止まる。

### 6. 暗号化して、平文を消す【AI】

```bash
age -R "$WORK/recipient.pub" -o "$WORK/bot-key-<login>.pem.age" "<pem>"
head -c 21 "$WORK/bot-key-<login>.pem.age"; echo    # age-encryption.org/v1 なら暗号化できている
rm "<pem>"                                            # 平文は管理者の手元にも残さない
```

- 暗号化に失敗したら、平文を消さずに止まる。
- 平文を消したあとで渡すのに失敗したら、やり直さずに【人間】が GitHub でその鍵を消し、4 から作り直す。

### 7. 台帳に書く【人間】

AI は次の 1 行を示し、人間がリポジトリの外（パスワード管理など）の台帳に書く。

```
<今日の日付>  <login>  SHA256:<5 の値>  次に替える目安: <90 日後の日付>
```

### 8. 相手に渡す【人間】

- `$WORK/bot-key-<login>.pem.age` を相手に渡す（暗号化してあるので、渡す道は問わない）。
- 渡すときに、**Bot の鍵の指紋**（5 の値）も伝える。相手は復号したあとで同じかを確かめる。AI は伝える文の例を示す。

```
Bot の鍵を暗号化して送ります（bot-key-<login>.pem.age）。
/bot-key-receive install で受け取ってください。復号した鍵の指紋が SHA256:<5 の値> と同じかを確かめてください。
```

### 9. 片づける【AI】

- 相手が受け取ったと人間が言ったら、`rm -r "$WORK"` で一時ディレクトリを消す。
- 最後に、人間に済んだことと、まだのこと（相手のコンテナでの `bin/bot-token --whoami`）を短くまとめる。

## rotate — 替える（目安は 90 日ごと）

1. give の 0〜9 を、同じ相手に行う（新しい鍵を渡す）。
2. 【相手】がコンテナで `bin/bot-token --whoami` が通ったと伝えてきたら、【人間】が GitHub の Private keys で**古い鍵を消す**。
   AI は台帳の古い指紋を人間に思い出してもらい、どれを消すかを示す。管理者自身の鍵は `docs/github-app-bot/README.md` の「鍵のローテーション」。

## revoke — 止める（漏れた疑い・人が抜ける）

1. 【人間】GitHub の Private keys で、その人の鍵（台帳の指紋）を**すぐに消す**。誰の鍵か分からなければ、全員の鍵を替える（全員に rotate）。
2. 抜けるときは【人間】が Collaborators で write を外す。
3. 【AI】その人が担当の開いた Issue を並べ、担当を替える先を人間に聞いてから替える:
   `gh issue list --repo smalruby/smalruby3-editor --assignee <login> --state open`
4. 【人間】台帳に、止めた日を書く。漏れた疑いなら `.claude/rules/host-handoff.md` の「取られたときの事後対応」へ進む。
