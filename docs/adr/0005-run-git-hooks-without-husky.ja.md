# Run Smalruby's git hooks from .githooks and leave upstream's husky unused

- User Story: smalruby/smalruby3-editor#3073
- Status: accepted（コミットメッセージの検査の部分は superseded by [0009](0009-stop-checking-commit-messages.ja.md)）
- Deciders: takaokouji
- Date: 2026-12-06
- Upstream: `package.json`（`prepare` の `husky install`・`husky`・`@commitlint/*` の依存）・`.husky/commit-msg`・`.husky/.gitattributes`・`commitlint.config.js`

Sorry, this is written in Japanese.

# コミットのフックは `.githooks/` で動かし、upstream の husky は残して使わない

upstream（scratch-editor）は、コミットのフックを husky で動かしている。`npm install` の `prepare` が `husky install` を走らせて
`core.hooksPath` を `.husky` にし、`.husky/commit-msg` が `.husky/_/husky.sh` を読んでから `npx commitlint` を呼ぶ。
Smalruby は、これに `.husky/pre-commit`（秘密の値・試験や採点の教材・`.claude/rules` の読み込みの検査）を足していた。

このしくみでは、`.husky/_/husky.sh`（`npm install` でしか作られない）と `node_modules` が無いと、**検査の前にすべてのコミットが止まる**。
autopilot の軽い worktree は `npm install` をしないので、手当て（main の `.husky/_` へつなぐ）が要り、手当ての無い所では `--no-verify` に逃げて
検査が抜けることがあった。また `husky.sh` は、ホームの `~/.huskyrc` があればフックのたびに読みこんで実行する。

## 判断基準や制限

* コミットのフックの検査は**必須**として残す（人間の判断）。push は公開リポジトリへの公開なので、手元で止めたい。
* husky・`node_modules` が無いことで、コミットが止まらないこと。止まるのは検査に落ちたときと、node が無いときだけ。
* **upstream への追従を軽く保つ**。upstream は husky・commitlint の版をよく上げるので、`package.json` のその行を変えると取りこむたびにぶつかる。
  JSON にはマーカーのコメントを書けない。
* 最後の判定は CI（`commitlint.yml`）に置く。

## 選択肢

* A: husky を全部外す（`prepare`・依存・`.husky/` を消し、`.githooks/` に自前のフックを置く）
* B: upstream の husky 一式は残して使わない。コンテナでは `HUSKY=0` で `husky install` を眠らせ、`core.hooksPath` を `.githooks` にする
* C: いまのまま（husky で動かし、worktree には手当てを続ける）
* D: 手元のフックをやめ、CI と autopilot だけで検査する

## 決定

**採用:** B

* フックは `.githooks/`（Smalruby のファイル）に置き、node の標準の機能だけで動かす。コミットメッセージは `commitlint` のかわりに
  `scripts/check-commit-msg.mjs` で検査し、決まりは `@commitlint/config-conventional` と `commitlint.config.js` に合わせる。
* upstream のファイル（`package.json` の husky の行・`.husky/commit-msg`・`.husky/.gitattributes`）は変えない。
  husky 8 は `HUSKY=0` で `husky install` を飛ばすので、コンテナの環境（`.devcontainer/compose.yml`）に入れ、`npm install` のたびに
  `core.hooksPath` が `.husky` に戻らないようにする。
* どこかで `core.hooksPath` が `.husky` に戻っても検査が抜けないよう、Smalruby の `.husky/pre-commit` は `.githooks/pre-commit` への中継にする
  （commit-msg は upstream の commitlint が動く）。
* `commitlint.config.js` の Smalruby の追加は、マーカーで囲む。upstream を取りこむ人向けに、`.claude/skills/upstream-merge/phase2-conflicts.md` に
  この節の要点を書く。
* 今後の課題: upstream が `commitlint.config.js` や `@commitlint/config-conventional` の版を変えたら、`scripts/check-commit-msg.mjs` の決まりを手で合わせる
  （ずれても CI の commitlint が最後に止める）。
* 最初は A を考えたが、upstream の依存の版上げのたびにぶつかるので B にした。D は、公開リポジトリへの push のあとでしか気づけないので採らなかった。

## 各選択肢の良い点と悪い点

### A: husky を全部外す

* `+` husky に関わるものが手元から無くなり、分かりやすい
* `-` upstream の `package.json`（husky・commitlint の依存の版上げ）を取りこむたびにぶつかる。JSON なのでマーカーも書けない
* `-` upstream の `.husky/` を消すので、upstream がそこを変えたときに消す・変えるのぶつかりになる

### B: upstream の husky は残して使わない（採用）

* `+` upstream のファイルを変えない（`commitlint.config.js` のマーカーの中だけ）。取りこみが楽
* `+` husky・`node_modules` が無くてもコミットできる。`~/.huskyrc` も読まない
* `-` 使わない husky の依存が `node_modules` に残る
* `-` `HUSKY=0` が無い環境で `npm install` すると `core.hooksPath` が `.husky` に戻る（中継で検査は動くが、husky.sh が要る形に戻る）
* `-` コミットメッセージの決まりを、commitlint と自前の検査の 2 か所で持つ

### C: いまのまま

* `+` 手を入れなくてよい
* `-` husky が無い worktree でコミットできず、`--no-verify` で検査が抜ける

### D: 手元のフックをやめる

* `+` 手元のしくみが最も単純になる
* `-` 秘密の値などに気づくのが、公開リポジトリへの push のあとになる
