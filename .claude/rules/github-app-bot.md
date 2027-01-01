# GitHub App (Bot) — コミット/PR を Bot 名義で行う

Claude が行う **コミット・push・PR 作成/マージ・Issue/PR コメント・Projects 操作** は、人間の
個人アカウントではなく **GitHub App ボット `smalruby3-editor-bot[bot]` 名義**で実行する。
これにより、人間は自分自身として PR をレビュー・承認・コメントできる。

詳細・背景・権限一覧・トラブルシューティングは **`docs/github-app-bot/README.md`** を参照。
本ファイルは Claude が日々従う最小ルール。

## 前提（コンテナ内・直接実行・人間と共有）

devcontainer 内で作業しているので、コマンドは `docker compose run` / `bin/dx` で包まず
直接実行する（`CLAUDE.md`「Development Environment」参照）。秘密は `~/.config/smalruby-bot/`
に置く（`private-key.pem` + `config`。ホストのファイルを read-only でマウント）。`bin/bot-token` がトークンを発行・キャッシュする。

**同じ checkout を人間と共有する。** 人間が Claude 外で叩く plain `git` / `gh` は人間名義
（`Kouji Takao` / takaokouji）でなければならない。だから **共有 git 設定（`.git/config`）は
絶対に Bot に書き換えない**。Bot 名義は Claude の操作時だけ `bin/bot-git` で注入する。

## 毎回の操作ルール

1. **コミット/push は `bin/bot-git` を使う**（plain `git` は人間名義なので Bot 操作に使わない）:
   ```bash
   bin/bot-git commit -m "..."          # author/committer = Bot（-c 注入、共有設定は不変）
   bin/bot-git push -u origin <branch>  # Bot トークンで認証
   ```
   コミットメッセージ末尾の `Co-Authored-By: Claude ...` フッターは従来どおり残す。
   `git log` / `git diff` / `git status` 等の読み取りは plain `git` で構わない。
2. **gh コマンドは必ず `bin/bot-gh` で呼ぶ**（Bot のトークンを毎回渡す。Claude の Bash は env を保持しない）:
   ```bash
   bin/bot-gh pr create --repo smalruby/smalruby3-editor --base develop ...
   bin/bot-gh pr merge <n> --repo smalruby/smalruby3-editor --merge --delete-branch
   bin/bot-gh pr checks <n> --repo smalruby/smalruby3-editor
   bin/bot-gh api graphql -f query='...'   # Projects v2 等
   ```
   > 読み取り専用の確認（`gh pr view` 等）も Bot トークンで行ってよい。
3. **確認**: コミット後に `git log -1 --format='%an <%ae>'` が `smalruby3-editor-bot[bot]` か見る。

## トークンは 3 経路。用途で使い分ける (#1164)

| 用途 | トークン | 使い方 |
|---|---|---|
| **名義が見える書き込み** (commit / PR / コメント / ラベル / Projects) | Bot (GitHub App) | `bin/bot-git` / `bin/bot-gh ...` |
| **読み取り** (一覧・PR/Issue 情報。レート予算の分散) | 個人の**公開リポジトリを読むだけ**の PAT（コンテナの `GH_TOKEN`） | autopilot が `AUTOPILOT_READ_TOKEN` → `GH_TOKEN` → `gh auth token` の順で解決。人間の普段のトークンはコンテナに置かない（`.claude/rules/devcontainer-workflow.md`） |
| **repo 設定の変更** (Actions の Variables / Secrets / Environments) | 個人 (admin) | **`bin/gh-admin` 経由のみ** |

**なぜ admin を分けるか**: bot トークンでは repo 設定を変更できない
(`Resource not accessible by integration`)。かといって個人 PAT を `GH_TOKEN` に置くと、
`gh` が無条件に拾い、autopilot の読み取り解決も `GH_TOKEN` を経由するため
**daemon の全読み取りが admin 権限で走る**。名義も権限も混ざり、事故時の被害が最大になる。

```bash
bin/gh-admin --whoami                    # 持ち主・期限 (expires)・権限 (variables / secrets / environments)
bin/gh-admin variable set KEY --body V   # --repo は既定で smalruby/smalruby3-editor
bin/gh-admin secret set NAME < infra/<project>/.env.stg
bin/gh-admin api --method PUT repos/{owner}/{repo}/environments/stg
```

- トークンは `~/.config/smalruby-gh/admin-token` (repo 外・0600)。devcontainer では
  host の同じパスを **read-only** マウントする (`.devcontainer/README.md`)。
- ラッパは **repo 設定の API 以外を実行前に拒否**する。merge / branch protection などは
  通らない (通す必要があるものは bot トークンで実行する)。
- **`export GH_TOKEN=<admin>` は禁止**。`gh auth login` で admin を既定にするのも禁止。
- **secret 名にハイフンは使えない** (英数字と `_` のみ)。`smalruby-admin` のような
  プロジェクト名から作るときは `INFRA_STG_DOTENV_SMALRUBY_ADMIN` のように変換する。
- **Environment の作成は API でやらない**。`PUT .../environments/<name>` は
  **`administration=write`** を要求する (`X-Accepted-Github-Permissions` で確認。Environments
  権限では 403)。これはブランチ保護・リポジトリ設定まで及ぶ強い権限なので admin PAT には
  付けず、**ブラウザで一度だけ作る**。困ったら `X-Accepted-Github-Permissions` ヘッダを見ると
  「どの権限があれば通るか」が分かる (`gh api -i <path>`)。

## トークンが取れないときは止まる

鍵のファイルが無い・古い鍵のままなどで `bin/bot-token` が失敗したら、`bin/bot-gh` は gh を呼ばずに、`bin/bot-git push` は
credential helper の `quit=1` で失敗する。**個人の名義で代わりに書き込まない**。
まず `~/.config/smalruby-bot/private-key.pem` があるかと `bin/bot-token --whoami` を確かめる。
鍵が無い・替えた（古い鍵を GitHub で消した）ときは、人間に新しい鍵を置いてもらう
（手順の正は `docs/github-app-bot/README.md` の「鍵のローテーション」）。
回復するまで、plain `gh` / plain `git push` で代わりに済ませない。

コンテナには AWS の認証は要らない（`aws sso login` も `bin/setup-aws-sso` もしない）。
Bot の鍵は、ホストのファイルを read-only でマウントしたもの（取られることは受け入れ、すぐに替えられるようにする）。

## 鍵は人ごとに別（ほかの開発者と分けるとき）

- 同じ App の鍵を、開発者ごとに 1 本ずつ作る。同じ鍵を 2 人以上で使わない。
- 鍵は相手の SSH の公開鍵で暗号化して（age）、ホストからホストへ渡す。平文の `.pem` を GitHub・チャット・メールに置かない。
- 渡す・受け取るは、**ホストの Claude のスキル**で行う。管理者は `/bot-key-give`、開発者は `/bot-key-receive`。
  スキルの手順には【AI】（AI がコマンドを実行する）と【人間】（AI が案内し、人間が行う）の印があり、人間の手順が済むまで AI は先へ進まない。
- 自分の鍵とコンテナの読むだけの PAT の取り替え（目安は 90 日ごと・期限の見張りの Issue が出たとき）は、ホストの Claude の `/rotate-credentials` で行う。
- **コンテナの AI は鍵を扱わない**（作る・暗号化・復号・置くはホストで行う）。コンテナの AI がするのは `bin/bot-token --whoami` での確かめだけ。
- **ホストの Claude も、鍵の中身を読まない・出さない**（`.pem` を Read・`cat` しない。出力が指紋・パス・成否だけのコマンドだけを使う）。
- 手順の正は `docs/github-app-bot/README.md` の「ほかの開発者に鍵を渡す」。

## workflow のファイルを変える PR（develop は人間の承認が必須）

develop のルールセットは、人間の Approve を 1 つ必須にしている（2026-12-04・autopilot の脅威の洗い出しの T13）。
人間は自分が作った PR を Approve できないので、**PR はいつも Bot の名義で開く**。

- Bot（GitHub App）は `.github/workflows/`・`.github/actions/` を含む**コミットを push できない**。コンテナには人間の書きこみの
  トークンが無いので、セッションの AI はブランチをコミットまで作り、**ホスト用の clone で人間が差分を読んで push する**
  （手順は `.claude/rules/host-handoff.md` の「ホスト用の clone」。`bin/autopilot-push` は worker には断る）。
  **ホストの AI が自分で作った変更は、push まで AI が行ってから人間に確認を頼む**（人間の決め・2027-01-01）。コンテナから取りこんだものは、これまでどおり。
- **PR は Bot で開く**（`bin/bot-gh pr create --head <ブランチ>`）。PR を開くのに workflow の権限は要らない。人間の名義で PR を作ると、
  人間が Approve できずに止まる（#2929 で実際に起きた）。
- workflow の変更を含む PR は、Bot の権限ではマージできないので、**人間が Approve してマージする**。

## やってはいけないこと

- **共有 `.git/config` を Bot に書き換えない**（`git config user.email '...bot...'` 等）。人間の
  手動コミットまで Bot 名義になる。Bot 名義は必ず `bin/bot-git` の `-c` 注入で行う。
- `~/.config/smalruby-bot/private-key.pem` や `~/.cache/smalruby-bot/token.json` を **コミットしない**。
  `.pem` を一時的に repo 内（`tmp/` 等）で受け取ったら、`~/.config/smalruby-bot/` へ移動した後
  **必ず repo 内から削除**する。
- Bot で **自分の PR を承認しない**（レビュー・承認・コメントは人間の役割）。
- Bot 操作に plain `git` / plain `gh` を使わない（人間名義になる）。
- `GH_TOKEN="$(bin/bot-token)" gh ...` を使わない。`bin/bot-token` が失敗して `GH_TOKEN` が空になると、
  gh は黙って個人のトークンを使い、人間の名義で書き込む（#2534）。`bin/bot-gh` を使う。

## 確認コマンド

```bash
bin/bot-token --whoami            # App 情報 + トークン取得可否
bin/bot-token --bot-email         # Bot の name / email
bin/bot-git config user.name      # → smalruby3-editor-bot[bot]（注入の確認）
git config user.name              # → Kouji Takao（共有設定が人間のままか確認）
git log -1 --format='%an <%ae>'   # 直近コミットが Bot 名義か
```
