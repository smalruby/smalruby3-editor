# 作業のしかた

## 共有の /app のブランチを切りかえない

- `/app`（人間と共有の main checkout）のブランチを `git checkout` / `git switch` で切りかえない。
- ブランチが要る作業（docs の PR・調べもの用のブランチを含む）は、worktree で行う（`bin/autopilot-worktree create --name <名前>`。下の節）。
- `/app` では、読み取り（`git fetch` / `git show origin/...` / `git log`）と `bin/` のスクリプトの実行だけにする。
  サブエージェントにも同じことを伝える。
- なぜ: 同じ checkout で動くほかのセッションや人間の作業ツリーが、知らないうちに別のブランチに乗ってしまう。

## worktree は `.autopilot-worktrees/` に作る（`.claude/worktrees/` に作らない）

- セッションの worktree は **`bin/autopilot-worktree create --name <名前>`** で `.autopilot-worktrees/<名前>` に作る
  （新しいブランチは `-b <branch> [<base>]`、既存ブランチは `--branch <branch>`、ある commit を見るだけなら `--detach <ref>`）。
  node_modules・prepare の生成物・`.env` を main から用意するので、`npm install` なしで関係するテストを流せる。
  **素の `git worktree add` を使わない**（node_modules が無く、テストを先に流して落ちるのを確かめられない）。
  消すときは `bin/autopilot-worktree remove --name <名前> [--delete-branch]`。使い方の正は `docs/autopilot/worktree.md` の「セッションの worktree」。
- 作るときに「共有の node_modules が lock と違う」と warn が出たら、そのままテストの結果を信用しない。
  ほかで install が走っていないことを確かめてから main で `npm ci` を 1 回流す（`bin/autopilot-worktree check-deps .` で確かめなおせる）。
- サブエージェントに `isolation: "worktree"` を付けない。`EnterWorktree` も使わない。どちらも `.claude/worktrees/` に worktree を作る。
- なぜ: `.claude/worktrees/` の中の古い checkout には、古い `.claude/rules` と docs が残る。grep が古い決まりに当たって、AI がまちがえる。
  また、片づけの目が届かず、何百 MB の checkout が残り続ける。
- 終わった worktree は `bin/autopilot-worktree remove --name <名前>` で消し、取り込み済みのブランチも消す（`--delete-branch`）。

## 確認中に infra の不具合を見つけたら

- プレビューや stg での確認（DoD）の途中で `infra/**` の不具合を見つけたら、報告だけで止めない。
  **🧱 infra の sub-issue を作り、AI が直して develop 宛ての PR（本文は `Refs #N`）まで出す**。
- 後方互換な変更だけにする。`cdk deploy` は AI が行わない（stg は `deploy-stg` ラベル、prod は develop へのマージで出る）。
- GUI の Issue が infra の直しを待つなら、`autopilot-after: #<infra>` を足す。手順の正は `.claude/rules/infra/development.md`。

## 落ちたテストを、例外で黙らせない

- テストが落ちたら実装を直す。例外（対象から外す・`skip` など）は足さず、先に人間に聞く。後回しにもしない（ `docs/autopilot/decision-promises.md`）。

## 本番ビルドだけで起きる不具合

- terser の名前の縮め（`node.constructor.name` が使えないなど）のように、本番ビルドだけで起きる不具合は、
  PR の CI が出すブランチのプレビュー `https://preview.smalruby.app/<slug>/` で確かめる。
- unit テストでは見つからない疑いがあるときは、headless でプレビューを開いて確かめる。

## 「Simulate した」モバイルの不具合報告

- 再現の手順に「Simulate a iPad mini」のようなシミュレータや devtools のエミュレーションが出てくる報告は、
  コードを調べる前に次を確かめる。
    1. 実機で再現するか（できなければ、報告者に端末・OS の版・実機かシミュレータかを聞く）。
    2. upstream（scratch.mit.edu）でも同じ症状が出るか。出るなら Smalruby だけの問題ではない。
- headless のスクリーンショットは、描画の合成で起きる劣化を写せない。実機の様子は報告者に聞く。

## iPad・スマホの実機での確認を、人間に頼まない

- iPad・スマホの実機での確認は、人間に頼まない。レビュー・リリース確認の観点にも、「まだ確かめていないこと」にも書かない（人間の決め）。
- 画面の大きさ（iPad の横・スマホ）とタッチを替えたブラウザか、シミュレーターで AI が確かめる。それで足りるとする。
- 例外は、音・カメラのように、ブラウザの動きをまねても確かめられないもの。AI で確かめられる所まで確かめてから、何が残るかを 1 行で書く。
- マイコンのボード（micro:bit など）への書きこみは、ここでいう実機ではない。いままでどおり人間に頼んでよい。

## iPad は横で使う想定にする（縦の見た目の崩れは NG にしない）

- iPad の縦（幅 744〜1023px の縦長の画面）の**見た目だけの崩れ**は、レビュー・リリース確認で NG（Must）にせず、観点にも直しの Issue にもしない。
  縦では操作ができず作業が続けられないときだけ対応する。決まりの正は `.claude/rules/scratch-gui/mobile-ui.md` の「iPad は横で使う想定にする」。

## 最低の画面の大きさより小さい画面は、対象外

- スマホは横だけで 667 × 320、パソコン・タブレットは 1024 × 600（ブラウザの枠を除く）。これより小さい画面は、確かめず、崩れも直さず、NG にもしない
  （人間の決め・2026-12-29）。決まりの正は `.claude/rules/scratch-gui/mobile-ui.md` の「最低の画面の大きさ」。

## upstream への追従を軽く保つ

- upstream を定期的に取り込むので、同じ使い心地にできる道がいくつかあるときは、**upstream のファイルの変更が少ない道**を選ぶ。
- upstream のファイルに大きく手を入れる前に、Smalruby マーカーで囲んだ独立の部品に切り出せないかを考える。
- マーカーの決まりは `.claude/rules/code-style.md`。

## upstream からの方針変更は、必ず ADR に残す

- upstream にあるしくみ・ファイル・依存・設定を **替える・外す・使わなくする・振る舞いを変える**変更は、大きさによらず、
  **同じ PR に ADR（`docs/adr/NNNN-<名前>.ja.md`）を入れる**。人間に言われなくても、AI（セッション・autopilot の worker）が書く。
  - 例: ビルド・テスト・lint・コミットのフック・CI・依存の扱いを upstream と変える。upstream のしくみを眠らせて Smalruby のしくみに置きかえる。
  - 要らないもの: マーカーで囲んで Smalruby の機能を足すだけの変更（upstream の方針は変えていない）。
- upstream のファイルかは `git cat-file -e <lastMerge.upstreamCommit>:<path>` で確かめる（commit は `.upstream-merge-history.json`）。
- ADR の頭に `- Upstream:` の行を書き、変える upstream のファイルを並べる。upstream を取りこむときは、この行の付いた ADR を
  「意図した乖離」として読む（`.claude/skills/upstream-merge/phase2-conflicts.md`）。
- 書き方は `docs/adr/README.md` と `docs/adr/template.ja.md`。
- なぜ: 理由が残っていないと、upstream を取りこむ人（AI を含む）が、乖離を取りこみ漏れと思って元に戻してしまう。
