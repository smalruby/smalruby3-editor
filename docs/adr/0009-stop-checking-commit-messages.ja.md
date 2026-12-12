# Stop checking the form of commit messages (drop commitlint in CI and the commit-msg hook)

- User Story: smalruby/smalruby3-editor#3523
- Status: accepted
- Deciders: takaokouji
- Date: 2026-12-13
- Upstream: `.github/workflows/commitlint.yml`（消す）・`commitlint.config.js`（upstream の形に戻して使わない）・`.husky/commit-msg`（残して使わない）・`package.json` の `@commitlint/*` の依存（残して使わない）

Sorry, this is written in Japanese.

# コミットメッセージの形の検査（CI の commitlint とコミットのフック）をやめる

upstream（Scratch）は、CI の `commitlint.yml` と husky の `commit-msg` のフックで、コミットメッセージが
Conventional Commits の形かを検査している。Smalruby はこれを引きついで、CI の commitlint と、
`.githooks/commit-msg`（`scripts/check-commit-msg.mjs`。commitlint と同じ決まりを node だけで検査する）の 2 か所で検査していた。

この検査が調べるのは形（型の名前・小文字始まり・行の長さなど）だけで、秘密の値や脆弱性は調べない。
Smalruby はコミットメッセージの形にこだわりが無く（人間の判断）、upstream から引きついだから残していただけだった。
そのうえ、CI の commitlint と手元のスクリプトの決まりがずれると「手元で通って CI で落ちる」ことがあり、
版を合わせる手間（commitlint の設定ファイルの探し方・版の違い）がかかっていた。

## 判断基準や制限

* 検査が守っているものに見合う手間か。
* upstream を取りこむときにぶつからないか（`package.json` の依存・`.husky/commit-msg` は upstream のファイル）。
* 秘密の値・試験と採点のファイル・`.claude/rules` の paths の検査（`.githooks/pre-commit` と CI の `repo-checks.yml`）は残す。

## 選択肢

* A: いまのまま（CI の commitlint とコミットのフックの両方で検査する）
* B: CI の commitlint だけ残す
* C: CI とフックの両方で検査をやめる

## 決定

**採用:** C

* `.github/workflows/commitlint.yml`・`.githooks/commit-msg`・`scripts/check-commit-msg.mjs` とそのテスト・`commitlint.config.mjs`（CI の commitlint に設定を読ませるために Smalruby が足したもの）を消す。
* `commitlint.config.js` は upstream の形に戻す（Smalruby の Dependabot の除外を外す）。読むものは無いが、upstream を取りこむときにぶつからないよう残す。
* `package.json` の `@commitlint/*`・`husky` と `.husky/commit-msg` は upstream のまま残して使わない（ADR 0005 と同じ扱い）。
* Conventional Commits の形は、読みやすさのための決まりとして残す（`.claude/rules/git-workflow.md`）。守らなくても止めない。
* upstream を取りこんで `commitlint.yml` が戻ってきたら、消したままにする（`.claude/skills/upstream-merge/phase2-conflicts.md` の「コミットのフック」）。
* どの PR にも付くチェックは、`repo-checks.yml`（`Secrets, education content and rule paths`）が担う。autopilot の「CI のチェックが 0 件の PR はマージしない」はこれを前提にする。

## 各選択肢の良い点と悪い点

### A: いまのまま

* `+` コミットメッセージの形がそろう
* `-` 形しか調べないのに、決まりを 2 か所で持ち、版を合わせる手間がかかる
* `-` ずれると「手元で通って CI で落ちる」

### B: CI の commitlint だけ残す

* `+` 手元のスクリプトの保守は無くなる
* `-` 形のためだけに PR が落ちる。直すには履歴を書きかえる（force push）ことになり、手間に見合わない

### C: CI とフックの両方でやめる

* `+` 保守の手間と、形だけで止まることが無くなる
* `+` upstream のファイルは `commitlint.config.js` を upstream の形に戻すだけで、ほかは変えない（取りこみが楽）
* `-` 形のそろわないコミットが入りうる（こだわりが無いので受け入れる）
