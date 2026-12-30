# 並列で作業を進めるときの指針

サブエージェントやバックグラウンドのコマンドを並べて動かすときの目安。**決まった上限ではない**。
コンテナのメモリと CPU を見ながら、そのときどきで数を決める。

## なぜ

devcontainer は 8 GB・5 CPU ほどで、人間のホストの Docker の中で動く。重い処理を重ねると、
コンテナのメモリが尽きるだけでなく、ホストの動作ももたつく。実際に、エージェントが jest の
unit テスト全体を 4 ワーカーで流し（約 4.3 GB）、同時に別のエージェントが webpack でビルドして
（約 0.9 GB）、空きメモリが 100 MB を切ったことがある。

## 目安

- **重い処理を含む作業は、同時に 2 本くらいまで。** 重い処理とは、jest のまとまった実行、
  webpack のビルド、ブラウザ（Playwright / Selenium / dev server）を使う確認など。
  docs・Issue の整理・軽いコード読み・GitHub の操作だけの作業は、数に入れなくてよい。
- **始める前に `free -m` を見る。** available が 2〜3 GB を切っていたら、新しい重い作業は
  始めずに、いま動いているものが終わるのを待つ。足りなくなったら、重い作業から止める。
- **テストはローカルでは関係するファイルだけ。** jest は
  `npm exec jest -- --runInBand <file>`（多くても `-w 2`）。`test/unit` 全体はローカルで流さず
  CI に任せる（CLAUDE.md の Testing Strategy）。jest の設定（ワーカー数など）は変えない。
  scratch-vm の tap も関係するファイルだけ。
- **サブエージェントに頼むときは、上の 2 つ（関係するテストだけ・重いものを重ねない）を指示に書く。**
  エージェントは親の状況を知らないので、書かないと全体を流しがち。
- **サブエージェントに worktree を作らせるときは、`bin/autopilot-worktree create --name <名前> ...` を使うよう指示に書く**
  （素の `git worktree add` は node_modules が無く、テストを流せない・`.claude/rules/working-practices.md`）。
  テストを足したら、実装の前に流して落ちることを確かめるよう（RED）も書く。

## 重い処理の一覧

最近の開発で、コンテナを重くしたものと、その代わりにすること。autopilot の worker も同じ。

| 重い処理 | 何が重いか | 代わりにすること |
|---|---|---|
| ルートの `npm run lint` | 秘密の検査・hosting のテスト・scratch-vm と scratch-gui の**全ファイル**の eslint と prettier | `bin/lint-changed`（変えたファイルだけ）。無いあいだは、変えたパッケージのディレクトリで `npx eslint --max-warnings 0 <files>` と `npx prettier --check --ignore-unknown <files>`。全体は CI |
| jest のまとまった実行 | 4 ワーカーで約 4.3 GB。ファイルを指定しても 1 回で 1.8 GB ほど | ファイルを指定して `--runInBand`。ディレクトリ・全体は CI |
| integration テスト（Selenium） | chromedriver と chromium。途中で止めると親を失って何日も残る | 関係するファイルだけ。終わったら下の「後片付け」で残りを確かめる |
| webpack（dev server・`build:dev`） | dev server は 1 つで 2〜3 GB。`npx` のラッパーだけを止めると webpack の子が残る | **画面は CI のブランチのプレビューで確かめる**（`tools/autopilot/bin/preview-status --pr <PR> --wait 9` で待つ。確かめのスクリプトは `tools/playwright-verify/on-preview.mjs --pr <PR> <script>`）。手元で要るときだけ `tools/autopilot/bin/dev-server start`（コンテナで 1 つ・最長 15 分）。使えないと言われたら、待たずにプレビューで |
| scratch-vm の tap の全体 | 全ファイルを流すと長く重い | ファイルを指定し、`--disable-coverage` を付ける |
| `npm install` を 2 か所で同時に | node_modules は named volume で共有しているので、壊れることがある | 同時に走らせない |
| Playwright（headless の確認） | 開いているエディタ 1 枚で約 400 MB と、何もしなくても 0.2〜0.4 コア | **ブラウザはコンテナで 1 つを使い回す**（worker と `on-preview.mjs` では自動。同時にスクリプト 3 本（1 つの作業で 2 本）・画面 5 枚まで）。確かめることを 1 本にまとめ、画面 1 枚を使い回す（幅は `setViewportSize`、やり直しは `reload`）。スクリプトを `&` で並べない。使い終わった画面はすぐ閉じる |

## develop を取りこむとき（コンフリクトを解くとき）

人間・セッションの AI・サブエージェント・autopilot の worker のどれも同じ（人間の決め・2026-12-26）。

- **手元でテストと lint を流さない**（`bin/lint-changed` も）。確かめるのは、コンフリクトの印が残っていないことと、解いたファイルの構文だけ。
  すぐ push して PR の CI に任せる。
- CI が落ちたら、まとめ（`tools/autopilot/bin/ci-failures <PR>`）を読んで直す。**2 回まで**。直らなければ、分かったことを添えて人間に渡す。
- まとめだけで原因が分からないとき、落ちたテスト **1 ファイル**は手元で流してよい。**2 ファイル以上**は中身から重さを判断し、
  問題なければ流す。負荷が高くなるかもしれないときは人間に確かめる。取りこみは一度にたくさんのブランチで起きるので、迷ったら人間に任せる。
- なぜ: 取りこみでは develop から来たファイルも「変えたファイル」に入り、lint とテストの対象が大きくふくらむ。5 つの EPIC への
  取りこみが同時に手元で流し、コンテナが 20 分ほど止まった。

## 後片付け

- 終わったら、自分が起動したプロセスが残っていないか確かめる
  （`ps -eo pid,rss,etime,args --sort=-rss | head`）。ブラウザは
  `pgrep -af 'chromedriver|chromium|headless_shell|webpack'`。
- 止めるのは自分のものだけ。`/proc/<pid>/cwd` が自分の作業場（worktree）かを確かめてから PID で止める
  （`pkill -f` のような広い一致は使わない）。autopilot の worker は `tools/autopilot/bin/cleanup-leftovers` で
  まとめて確かめて止める。
- webpack は自分のコマンド行を `webpack` に書き換えるので、`pgrep -f 'webpack serve'` では見つからない。
  AI（セッション・worker）の dev server は `tools/autopilot/bin/dev-server start` / `stop` で動かし、`npm start` を直接使わない
  （人間が `/app` で動かすのは、これまでどおり `npm start` でよい）。
- 「終わるまで待つ」ループに `pgrep -f <パターン>` を使わない。ループ自身のコマンド行に一致して
  永久に終わらないことがある。待つときは、バックグラウンド実行の通知か `gh pr checks --watch` を使う。

## 臨機応変に

これは目安。メモリに余裕があり、作業が軽いなら 3〜5 本並べてよいし、重いビルドが走っているときは
1 本に絞ってよい。人間がホストのもたつきやメモリを指摘したら、すぐに数を減らす。
