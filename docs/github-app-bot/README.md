# GitHub App (Bot) — `smalruby3-editor-bot`

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby の開発運用のために追加した仕組み。

Claude Code が行うコミット・push・PR 作成/マージ・Issue 操作を、人間（リポジトリオーナー）の
アカウントではなく **GitHub App のボット `smalruby3-editor-bot[bot]` 名義**で実行するための仕組み。

## なぜ必要か

- **作業（Bot）とレビュー（人間）の分離**: コミットや PR 作成を Bot 名義にすることで、人間は
  自分自身として PR をレビュー・承認・コメントできる。GitHub 上で「誰が書いて誰が承認したか」が
  明確になる。
- **権限の最小化と監査**: Bot には必要な権限だけを付与し、操作はインストールトークン経由で行う。
  人間の個人 PAT を Claude に渡さずに済む。

## 重要: 人間と Bot の使い分け（共有設定は人間のまま）

同じ devcontainer / checkout を人間と Claude が共有するため、**git の共有設定
（`.git/config`）は人間（`Kouji Takao` / takaokouji）のまま**にする。Bot 名義は
**Claude が操作するときだけ、その実行に限って明示的に注入**する。

| 実行者 | コマンド | identity / 認証 |
|---|---|---|
| **人間（Claude 外）** | 通常の `git` / `gh` | global の `Kouji Takao` + 環境の `GH_TOKEN`（takaokouji） |
| **Claude（自律操作）** | `bin/bot-git` / `bin/bot-gh` | `smalruby3-editor-bot[bot]` + installation token |

> ⚠️ **共有 `.git/config` を Bot に書き換えてはいけない**（`git config user.email` 等を直接
> Bot にすると、人間の手動コミットまで Bot 名義になる）。Bot 名義は必ず `bin/bot-git` の
> `-c` 注入（その実行限り）で行う。

## 構成

```
[人間(ブラウザ)]  App 作成 → 鍵生成 → smalruby3-editor に install
        │ App ID / Installation ID / private-key.pem / app slug
        ▼
[Claude(コンテナ内)]  鍵から JWT(RS256) 署名 → installation token(1時間) を取得
        │ git の author/committer = Bot, push 認証 = token, gh は GH_TOKEN=token
        ▼
   コミット・push・PR・マージ が Bot 名義で実行される
```

### 既知の値（秘密ではない）

| 項目 | 値 |
|---|---|
| App name / slug | `smalruby3-editor-bot` |
| App ID | `4165826` |
| 所有者 | `smalruby`（組織所有） |
| Installation ID | `143094377` |
| Bot コミット email | `<bot-user-id>+smalruby3-editor-bot[bot]@users.noreply.github.com`（user-id は `GET /users/smalruby3-editor-bot[bot]` で取得） |

> private key (`.pem`) **だけ**が秘密。git には絶対に入れない。

## App の権限

Repository permissions:

| 権限 | レベル | 用途 |
|---|---|---|
| Contents | Read and write | コミット push・ブランチ作成 |
| Pull requests | Read and write | PR 作成・マージ・コメント |
| Issues | Read and write | Issue コメント・作成 |
| Commit statuses | Read-only | `gh pr checks` |
| Checks | Read-only | `gh pr checks`（check runs） |
| Actions | Read and write | CI の結果を読む・落ちたジョブを流し直す（`gh run rerun`） |
| Metadata | Read-only | 必須（自動） |

**Workflows の権限は付けない**。コンテナが乗っ取られたときに、Bot の鍵で CI を書きかえられないようにするため。
`.github/workflows/` を変えるコミットは、人間が差分を読んで push する（`.claude/rules/github-app-bot.md` の「workflow のファイルを変える PR」）。
いま付いている権限は `gh api /apps/smalruby3-editor-bot -q .permissions` で確かめられる。

Organization permissions（GitHub Projects v2 を操作する場合のみ）:

| 権限 | レベル | 用途 |
|---|---|---|
| Projects | Read and write | 組織の Projects v2 を GraphQL で操作 |

> ⚠️ **組織権限を後から追加した場合は、組織オーナーが installation の新権限を承認するまで有効に
> ならない**。`Organizations → smalruby → Settings → Installed GitHub Apps → smalruby3-editor-bot →
> Configure` で承認する。
> ⚠️ 現行の GitHub Projects (Projects v2) は **Organization permissions → Projects** で操作する。
> Repository permissions の "Projects" は旧 classic projects 用で効かない。

## セットアップ手順（新しいコンテナ / worktree で再設定するとき）

鍵（`private-key.pem`）と設定（`config`）は、ホストの `~/.config/smalruby-bot/` に置き、
コンテナへは **read-only** でマウントする（rw にしない）。コンテナには AWS の認証は要らない
（`aws sso login` も `bin/setup-aws-sso` もしない）。
`docker compose run --rm app` 等のラッパーは付けず、コンテナ内で直接実行する
（CLAUDE.md「Development Environment」参照）。

1. 秘密の配置（ホストで）:
   ```bash
   mkdir -p ~/.config/smalruby-bot && chmod 700 ~/.config/smalruby-bot
   # private-key.pem を ~/.config/smalruby-bot/private-key.pem に置く（chmod 600）
   cat > ~/.config/smalruby-bot/config <<'EOF'
   APP_ID=4165826
   APP_SLUG=smalruby3-editor-bot
   INSTALLATION_ID=143094377
   EOF
   chmod 600 ~/.config/smalruby-bot/config
   ```
   Installation ID 不明なら App ID + 鍵だけで引ける: `bin/bot-token --installations`
2. 動作確認（共有 git 設定は変更しない）:
   ```bash
   bin/bot-token --whoami        # app=... / installation token ok
   bin/bot-token --bot-email     # name / email
   bin/bot-git config user.name  # → smalruby3-editor-bot[bot]（その実行限りの注入）
   git config user.name          # → Kouji Takao（共有設定は人間のまま）
   ```

> 共有設定を書き換える必要はない。`bin/bot-git` が実行ごとに Bot 名義を注入するため、
> worktree ごとの git 設定作業も不要（`bin/bot-token` の config と鍵だけ用意すればよい）。

## 使い方（Claude の日常操作）

Claude が Bot 名義で操作するときは、必ず `bin/bot-git` か `bin/bot-gh` を使う。
**plain `git` / plain `gh` は人間名義になる**ので Bot 操作には使わない。

- **コミット**: `bin/bot-git commit -m "..."`（author/committer が Bot になる）
- **push**: `bin/bot-git push -u origin <branch>`（Bot トークンで認証）
- **gh コマンド**: `bin/bot-gh` で呼ぶ（Bot のトークンを毎回渡す。Claude の Bash は env を保持しないため）:
  ```bash
  bin/bot-gh pr create ...
  bin/bot-gh pr merge <n> --merge --delete-branch
  bin/bot-gh pr checks <n>
  ```
- **GraphQL / Projects v2**:
  ```bash
  bin/bot-gh api graphql -f query='...'
  ```

トークンは 1 時間で失効するが、`bin/bot-token` が 50 分でキャッシュを自動更新するので運用負担はない。

### トークンが取れないときは止まる

鍵のファイルが無い・GitHub で消した古い鍵のままになっているなどで `bin/bot-token` が失敗したとき、Bot の操作は**個人の名義で続けずに失敗する**。

| コマンド | トークンが取れないとき |
|---|---|
| `bin/bot-gh ...` | gh を呼ばずに非 0 で終わり、直し方を出す |
| `bin/bot-git push` / `fetch` | credential helper が `quit=1` を返し、git が止まる（空のパスワードや別の認証で続けない） |
| `bin/bot-token`（既定のモード） | stderr に理由を出し、stdout に `BOT_TOKEN_UNAVAILABLE` を出して非 0 で終わる |
| daemon（`project.botToken()`） | 例外にして auto-pause（`pausedBy: "auth"`）。空の出力も同じ扱い |

`GH_TOKEN="$(bin/bot-token)" gh ...` の形は使わない。`GH_TOKEN` が空だと、gh は黙ってコンテナの個人のトークン
（`gh auth` の設定）を使い、人間の名義で書き込む。`bin/bot-token` が失敗時に空ではなく `BOT_TOKEN_UNAVAILABLE` を
出すのは、この形が残っていても gh を 401 で失敗させるための保険。

直し方:

```bash
ls -l ~/.config/smalruby-bot/private-key.pem   # 鍵があるか（mode 600）
bin/bot-token --whoami                         # app=... / installation token ok になれば回復
```

鍵が無い・鍵を替えた（古い鍵を GitHub で消した）ときは、人間が下の「鍵のローテーション」の手順で新しい鍵を置く。

## 鍵のローテーション

方針（2026-12-04 に人間と決めた）: Bot の秘密鍵は**ローカルのファイルに置き、取られることがあると受け入れる**。
そのかわり、**すぐに替えられる**ようにしておく。

いつ替えるか:

- 乗っ取りを疑ったら、**すぐに**（`.claude/rules/host-handoff.md` の「取られたときの事後対応」）。
- そうでなくても、**定期的に**（目安は 90 日ごと。コンテナの読むだけの PAT の期限と同じ日にそろえる）。

鍵は開発者ごとに別の 1 本を使う（下の「ほかの開発者に鍵を渡す」）。この節の手順は、App の持ち主が自分の鍵を替えるときのもの。
ほかの開発者の鍵を替えるときは、下の節の手順で新しい鍵を渡してから、古い鍵を消す。

ふだんは、**ホストの Claude のスキル `/rotate-credentials`** で行う（`.claude/skills/rotate-credentials/SKILL.md`）。
自分の鍵とコンテナの読むだけの PAT を同じ日に取り替え、`rotated-at` を書き、コンテナを作り直して daemon を起動し、確かめ、
古い鍵と PAT を消し、admin の PAT の期限（`bin/gh-admin --whoami` の `expires`）も見て、見張りの Issue に結果を書く。
手順の【AI】はホストの Claude が行い、【人間】は AI が案内して人間が行う。鍵と PAT の中身は読まない・会話に出さない。
下の手順は、スキルが鍵について行うことの中身と、スキルを使わないときの手順。

手順（1・2・4 はホストで人間が行う）:

1. GitHub → Settings → Developer settings → GitHub Apps → `smalruby3-editor-bot` → Private keys →
   **Generate a private key**。
2. ダウンロードした `.pem` を、ホストの `~/.config/smalruby-bot/private-key.pem` に置き、`chmod 600` にする。
   取り替えた日を `~/.config/smalruby-bot/rotated-at` に書く（`date +%Y-%m-%d > ~/.config/smalruby-bot/rotated-at`。下の「期限の見張り」）。
3. コンテナで、古いトークンのキャッシュを消して確かめる:
   ```bash
   rm -f ~/.cache/smalruby-bot/token.json && bin/bot-token --whoami
   ```
4. GitHub の同じ画面で、**古い鍵を消す**。

> `bin/bot-token` が読むのは `private-key.pem` だけ。AWS Secrets Manager から読む経路は消した。

### 期限の見張り

- autopilot の組みこみのタスク `credential-expiry`（週 1 回・月曜 8:30 JST）が、Bot の鍵と読むだけの PAT の期限を見張る。
  残りが 14 日を切ると、daemon が人間待ちの Issue（🙋 HITL・担当は `AUTOPILOT_ASSIGNEE`）を作り、7 日・0 日を切ったときに
  コメントを足す。取り替えはホストのスキル `/rotate-credentials` で行う。しくみは `docs/autopilot/learnings-and-tasks.md` の
  「鍵と読むだけの PAT の期限の見張り」。
- Bot の鍵には期限が無く、鍵の一覧の API も無いので、**取り替えた日**から数える。取り替えたら、ホストの
  `~/.config/smalruby-bot/rotated-at` に日付（`YYYY-MM-DD` の 1 行）を書く（ホストのスキルが書く。コンテナには読むだけで渡る）。
  無いときは `private-key.pem` の更新日時で代わりにする。期限は取り替えた日 + 90 日。
- 読むだけの PAT は、API の応答の頭 `github-authentication-token-expiration` から期限を取る。
- 手で確かめるときは、コンテナで `bin/credential-expiry`（`--json` もある）。出すのは対象・期限の日・残りの日数だけで、
  トークンや鍵の中身は読まない・出さない。admin の PAT はコンテナでは扱わない。

### `bin/bot-git` の仕組み

共有設定を変えず、その 1 回の git 実行にだけ `-c` で Bot を注入する:

- `-c user.name` / `-c user.email` → コミット author/committer を Bot に
- `-c credential.helper=`（空でリセット）→ 人間の `gh auth git-credential` ヘルパーを一旦無効化
- `-c credential.https://github.com.helper=...bot-token...` → Bot トークンを供給

これにより、人間の手動 `git`（共有設定）には一切影響を与えずに、Claude の操作だけ Bot 名義になる。

## `bin/bot-token` のサブコマンド

| コマンド | 動作 |
|---|---|
| `bin/bot-token` | 有効な installation token を stdout に出力（キャッシュ・自動更新） |
| `bin/bot-token --installations` | App から見える installation 一覧（Installation ID 確認用、App ID + 鍵のみで可） |
| `bin/bot-token --bot-email` | Bot のコミット用 name / email を算出 |
| `bin/bot-token --whoami` | App 情報とトークン取得可否を表示 |
| `bin/bot-token --print-jwt` | App JWT を出力（デバッグ用） |

> `bin/bot-token` は **共有 git 設定を変更しない**。Bot 名義のコミット/push は `bin/bot-git`
> を使う（その実行限りで Bot を注入。詳細は上記「使い方」）。

## ほかの開発者に鍵を渡す（人ごとに別の鍵）

smalruby3-editor で、App の持ち主のほかの開発者も自分の autopilot を動かすときの決まり（2026-12-05 に人間と決めた）。

### 方針

- **同じ App（`smalruby3-editor-bot`）の鍵を、開発者ごとに 1 本ずつ作る。** 同じ鍵を 2 人以上で使わない。
  GitHub App は鍵を複数持てるので、Bot の名前・App ID・Installation ID はみんな同じで、鍵だけが違う。
- **鍵は、相手の SSH の公開鍵で暗号化して渡す**（[age](https://github.com/FiloSottile/age)）。
  平文の `.pem` を GitHub・チャット・メール・共有ドライブに置かない。
- autopilot を使う開発者には、smalruby3-editor の **write の権限**を付ける。autopilot は write 以上の人の書き込みだけを
  人間の指示として読み、develop のルールセットの Approve も write 以上の人でないと数えられない。
- 各開発者の daemon は、**自分の GitHub の login を担当にして**動かす（`AUTOPILOT_ASSIGNEE`。
  `docs/autopilot/scheduling.md` の「enroll モデル」）。daemon は自分が担当の Issue だけを処理するので、同じ Project で取り合わない。

### なぜ人ごとに別の鍵か

| 案 | 漏れたとき・人が抜けるとき | ほかに |
|---|---|---|
| **人ごとに別の鍵（採用）** | その人の鍵だけを消せばよい。ほかの人の autopilot は止まらない | コードを変えなくてよい |
| 同じ鍵を配る | 全員の鍵を替える。誰の手元から漏れたかも分からない | いちばん簡単 |
| 人ごとに別の App | その人の App を消せばよい | 誰が書いたかが GitHub で分かる。かわりに、autopilot に書きこんである Bot の名前と id（`phases.js` の `AUTOPILOT_BOT_LOGIN`・`bin/bot-git`）を、複数の Bot に対応させる直しが要る。インストールには org の持ち主の承認が要る |

**手放すもの**: GitHub の上では、どの開発者の autopilot が書いたかを区別できない（どれも `smalruby3-editor-bot[bot]` になる）。
GitHub の鍵の一覧には、鍵の指紋（SHA256）と作った日しか出ない。そこで App の持ち主は、**どの指紋を誰に渡したか**の台帳を、
リポジトリの外（ホストのパスワード管理など）に持つ。台帳はこのリポジトリ・Issue・PR に書かない。

### 渡す手順

ふだんは、ホストの Claude のスキルで行う。手順の【AI】は AI がコマンドを実行し、【人間】は AI が案内して人間が行う
（人間の手順が済むまで、AI は先へ進まない）。下の手順は、スキルが行うことの中身と、スキルを使わないときの手順。

| 人 | スキル | 段 |
|---|---|---|
| 開発者 | `/bot-key-receive share` | 1・2（公開鍵の指紋を伝える） |
| 管理者（App の持ち主） | `/bot-key-give give <login>` | 3〜7（確かめる・作る・暗号化する・渡す） |
| 開発者 | `/bot-key-receive install <ファイル>` | 8〜11（復号する・確かめる・置く・コンテナで確かめる） |
| 管理者 | `/bot-key-give rotate <login>` / `revoke <login>` | 下の「替える・止める」 |
| 開発者・管理者（自分の鍵） | `/rotate-credentials` | 上の「鍵のローテーション」（App の持ち主でない開発者は、鍵を `/bot-key-give rotate` で受け取り、PAT をこのスキルで替える） |

どちらのスキルも、鍵の中身を読まない・会話に出さない。鍵と暗号化したファイルはリポジトリの checkout の外にだけ置く。
管理者は、渡すときに **Bot の鍵の指紋**も相手に伝え、開発者は復号した鍵の指紋が同じかを確かめる
（`openssl rsa -in <pem> -pubout -outform DER | openssl dgst -sha256 -binary | openssl base64`。GitHub の画面の指紋と同じ値になる）。

開発者（受け取る人）が、ホストで先にすること:

1. SSH の公開鍵（Ed25519 か RSA）を GitHub に登録しておく（`https://github.com/<login>.keys` に出る）。
2. その公開鍵の指紋を、**GitHub 以外の道**（対面・電話・いつも使うチャット）で App の持ち主に伝える:
   ```bash
   ssh-keygen -lf ~/.ssh/id_ed25519.pub
   ```

App の持ち主が、ホストですること:

3. GitHub の Settings → Collaborators で、開発者に write の権限を付ける。
4. GitHub → Settings → Developer settings → GitHub Apps → `smalruby3-editor-bot` → Private keys → **Generate a private key**。
   画面に出る新しい鍵の指紋・渡す相手・作った日を、台帳に書く。
5. 相手の公開鍵を取り、指紋が 2 で聞いたものと同じかを確かめる（ちがえば渡さない）:
   ```bash
   curl -s https://github.com/<login>.keys > recipient.pub
   ssh-keygen -lf recipient.pub
   ```
6. 暗号化し、平文の鍵を消す（持ち主の手元にも、相手の平文の鍵を残さない）:
   ```bash
   age -R recipient.pub -o bot-key-<login>.pem.age <ダウンロードした .pem>
   rm <ダウンロードした .pem>
   ```
7. `bot-key-<login>.pem.age` を相手に渡す。暗号化してあるので、渡す道は問わない。

開発者が、ホストですること（コンテナの中ではしない。SSH の秘密鍵はホストにだけある）:

8. 復号して置く:
   ```bash
   mkdir -p ~/.config/smalruby-bot && chmod 700 ~/.config/smalruby-bot
   age -d -i ~/.ssh/id_ed25519 -o ~/.config/smalruby-bot/private-key.pem bot-key-<login>.pem.age
   chmod 600 ~/.config/smalruby-bot/private-key.pem && rm bot-key-<login>.pem.age
   ```
9. `~/.config/smalruby-bot/config` を、上の「セットアップ手順」の 1 と同じ値で作る（App ID などは秘密ではない）。
10. このディレクトリを **read-only** でコンテナに渡す行を、ホストの控え `~/.config/smalruby-devcontainer/compose.mounts.yml` に
    `read_only: true` で書く（`devcontainer.json` の `mounts` には書かない。compose の形で `readonly` が捨てられる）。
    ホスト用の clone の `bin/devc up --rebuild` で起動しなおし、コンテナで `bin/bot-token --whoami` を確かめる。
11. autopilot は自分の login を担当にして起動する（`AUTOPILOT_ASSIGNEE=<login>`）。autopilot に任せる Issue は、自分を担当にする。

### 替える・止める

- **定期的に替える**: 鍵ごとに、渡した日から 90 日を目安に替える。持ち主が新しい鍵を作って上の 4〜8 で渡し、
  相手が `bin/bot-token --whoami` で確かめたら、持ち主が古い鍵を消す（台帳の指紋で選ぶ）。
- **漏れた疑いがあるとき**: その人の鍵だけを GitHub ですぐに消す。ほかの人の鍵はそのまま使える。
  誰の鍵か分からないときは、全員の鍵を替える。そのあとは `.claude/rules/host-handoff.md` の「取られたときの事後対応」に従う。
- **人が抜けるとき**: その人の鍵を消し、write の権限を外し、その人が担当の Issue の担当を替える。
  その人の読むだけの PAT と Claude のログインは、本人が消す。

## セキュリティ / 注意

- `~/.config/smalruby-bot/private-key.pem` と `~/.cache/smalruby-bot/token.json` は **絶対に
  コミットしない**（リポジトリ外に置いてあるので通常は問題にならないが、誤って repo 内に
  コピーしないこと）。`.pem` を一時的に `tmp/` 等へ受け取ったら、配置後に必ず削除する。
- `bin/bot-token` 自体は秘密を含まないのでコミット可。
- Bot は **自分の PR を承認できない**（する必要もない）。レビュー・承認・コメントは人間が行う。
- Verified バッジは付かない（通常の git commit のため）。必要なら GitHub の Git Data API 経由で
  サーバ側コミット生成が必要だが、rebase が多い開発では非現実的なので採用していない。

## トラブルシューティング

| 症状 | 原因 / 対処 |
|---|---|
| `bot-token: APP_ID not set` | `~/.config/smalruby-bot/config` が無い/未設定。上記セットアップ参照 |
| `bot-token: private key not found at ...` | 鍵のファイルが無い。ホストの `~/.config/smalruby-bot/private-key.pem` に鍵を置く（上の「鍵のローテーション」） |
| `401` で JWT が通らない | GitHub で消した古い鍵のまま。新しい鍵を置き、`rm -f ~/.cache/smalruby-bot/token.json` してから `bin/bot-token --whoami` |
| `--installations` が空 | App が未 install。`smalruby3-editor` に install する |
| push / commit が人間名義になった | `bin/bot-git` を使わず plain `git` で操作している。Bot 操作は必ず `bin/bot-git` 経由にする |
| 人間の手動 git が Bot 名義になる | 共有 `.git/config` の `user.email` 等が Bot に書き換えられている（やってはいけない）。`git config --local --unset user.name; git config --local --unset user.email` で人間（global）に戻す |
| `403` 系エラー | App の権限不足、または組織権限追加後の未承認。権限を見直し、組織で承認する |

## 関連

- 運用ルール（Claude 向け要約）: `.claude/rules/github-app-bot.md`
- 実装: `bin/bot-token`
- 開発環境（直接実行の前提）: `CLAUDE.md`「Development Environment」/ `.claude/rules/devcontainer-workflow.md`
