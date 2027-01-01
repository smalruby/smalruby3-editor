# ホストで作業するときの手引き

> **🆕 Smalruby 独自** — 開発の運用のための文書。upstream には存在しない。

開発とテストはコンテナで行い、ホスト（人間の Mac）では、最終チェック・管理の操作・本番のデータの確認だけを行う。
役割の正は [`.claude/rules/host-handoff.md`](../../.claude/rules/host-handoff.md)、コンテナの起動の正は
[`.devcontainer/README.md`](../../.devcontainer/README.md)。ここには、ホストでつまずいたことと、その直し方をためる。

## 道具の版

- **node は、リポジトリの `.node-version` の版にそろえる**（コンテナ・Lambda と同じ）。ほかの版を既定にしても、ホスト用の clone の中では `.node-version` が優先される。
- **node の版を替えたら、`@devcontainers/cli` を入れ直す。** 道具は node の版ごとに入るため。入っていないと `bin/devc` が
  「devcontainer CLI が無いか古い（）」と言って止まる（かっこの中が空なら、古いのではなく見つかっていない）。

  ```bash
  npm install -g @devcontainers/cli --before "$(date -v-3d +%Y-%m-%d)"
  nodenv rehash   # nodenv を使っているとき
  devcontainer --version
  ```

## 重いと感じたとき

推測で直さず、次の順で見る。**スワップは、使っている量ではなく、出し入れの速さ**（`vm_stat -c 6 1` の swapins・swapouts）で判断する。

| 症状 | 見る所 | これまでの原因と直し方 |
|---|---|---|
| 全体がもたつく | アクティビティモニタのメモリ・CPU | macOS の写真の解析（`mediaanalysisd`）が 9 GB 使っていた。終了してよい |
| コンテナの git・テストが遅い | `git status` の時間。`/app` の中だけ遅ければ、共有フォルダの問題 | ウイルス対策ソフトがファイルを読むたびに検査していた。**共有の checkout と Docker のデータ**を検査の例外に入れると、worktree 1 個の `git status` が 1 分以上から 1 秒以下になった |
| 端末のスクロールが遅い・マウスが効かない | スクロール中の iTerm2 の CPU（`sample <pid> 6`） | iTerm2 3.7 の「Automatically detect when mouse reporting got stuck on?」（Settings → Advanced）が、ホイールのたびに画面を止めていた。No にする |

16 GB の Mac では、Docker に 6 GB・CPU 4 個を割り当てる。autopilot はコンテナの中の空きだけを見て並列の数を決めるので、
割り当てを増やすと、Mac の側が足りなくなる。

## ディスクの片づけ

- 終わった worktree は `bin/autopilot-worktree remove` で消す。コンテナの側のものは、コンテナの中から消す。消す前に、取り込み済みか・変更が残っていないか・git の外のファイルが無いかを見る。
- Docker のビルドのキャッシュは `docker buildx du` で見て、`docker buildx prune` で消す（次の作り直しに時間がかかる）。
- 消しても空きがすぐ増えないのは、Time Machine のローカルのスナップショットが抱えているため。ふつうは 1 日ほどで抜ける。

## 最終チェック

進め方と、NG が出たときの直し方の正は、`/release-check` のスキル（`.claude/skills/release-check/SKILL.md`）の「人間の回」。
