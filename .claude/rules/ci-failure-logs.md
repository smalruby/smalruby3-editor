# CI が落ちたときのログの取り方（人間への依頼）

CI（GitHub Actions）のジョブが落ちて原因を調べるとき、**コンテナからはジョブのログ本文を取れない**。
推測で直さず、下の手順でログを手に入れてから原因を決める。

## CI は気軽に流し直す

- 公開リポジトリの GitHub Actions は無料。**費用を気にせず流し直してよい**（人間・AI・autopilot の worker 共通）。
- Bot は落ちたジョブを流し直せる（GitHub App の Actions は Read and write）:
  `bin/bot-gh run rerun <run> --failed --repo smalruby/smalruby3-editor`。
- 流し直してよい場面: 一時的な失敗が疑わしいとき、権限や設定を確かめたいとき、最新の結果が欲しいとき。
  「古い run を流すのは無駄」と避けたり、安い run を選んだりしなくてよい。
- ローカルで重いテスト全体を流す前に、まず CI の流し直しと、落ちた段の名前・注釈を見る
  （ローカルの全体実行はコンテナを重くする。`.claude/rules/parallel-work.md`）。

## なぜコンテナから取れないか

- `gh run view --log-failed` / `gh api repos/{owner}/{repo}/actions/jobs/<id>/logs` は、ログの置き場
  （`productionresultssa<N>.blob.core.windows.net`。`<N>` は毎回変わる）へ転送される。
  この置き場は devcontainer の外への通信を絞るプロキシの許可の一覧（`.devcontainer/proxy/allowlist.txt`）に無いので、
  プロキシに接続を切られてつながらない。
- `gh api .../check-runs/<id>/annotations` は、注釈を出すようにした段（下の「まず check-run の注釈を読む」）のほかは
  `Process completed with exit code 1.` しか返さない。
- 読めるのは、ジョブ・段（step）の名前と成否まで:
  `gh run view <run> --json jobs -q '.jobs[]|.name+" "+(.conclusion//"")+" "+([.steps[]|select(.conclusion=="failure")|.name]|join(","))'`

## まず `tools/autopilot/bin/ci-failures <PR>` を流す

落ちた CI の、コンテナから読める情報（check-run の `output`・注釈・落ちた段の名前）を 1 つの Markdown にまとめる道具
（Bot のトークンで読む。セッションの AI も autopilot の worker も同じものを使う）。

```bash
tools/autopilot/bin/ci-failures <PR>                 # 標準出力に出す
tools/autopilot/bin/ci-failures <PR> --out tmp/ci.md # ファイルに書く
```

- check ごとに、結果・URL・流し直しのコマンド（`bin/bot-gh run rerun <run> --failed`）・落ちた段と手元で再現するコマンド・
  `output` の title / summary（CodeQL の「N new alerts」）・注釈（path:line・規則の名前・message）を出す。
- 注釈が `Process completed with exit code 1.` だけのものは「（中身なし）」と印を付ける。そのときは 1 回だけ流し直すか、
  落ちた段のコマンドを手元で、変えたファイルに絞って流して再現する。それでも分からないときだけ、下の手順でログを頼む。
- **CodeQL** は注釈の規則（例 `Bad HTML filtering regexp`）と場所に従って直す。テストの中の誤判定でも dismiss せず、書き方を変えて警告を消す
  （code-scanning の API は Bot では 403 なので、注釈が正）。
- address-review の worker には、daemon が同じまとめを `AUTOPILOT_CI_FAILURES_FILE` で渡す（`docs/autopilot/README.md` の「CI の失敗を読む」）。
- 段の名前 → 手元のコマンドの対応は `tools/autopilot/src/ci-failures.js` の `STEP_REPRO_RULES`（workflow の段を足した・名前を変えたら直す）。

## 注釈を手で読む（どのジョブも）

注釈（annotation）は api.github.com から読めるので、**ログを人間に頼む前に注釈を読む**。

- scratch-gui の unit / integration テストは、jest の `github-actions` reporter で、落ちたテストを注釈に出す（`.github/workflows/ci-cd.yml`）。
- CodeQL は、新しい警告のファイル・行・規則名を注釈に、件数を check-run の `output.summary` に出す
  （code-scanning の API は Bot では 403。注釈を読む）。
- jest 以外の段（lint・scratch-vm の tap・ja-notation・ビルド・ruby・infra の test / build / cdk synth / audit・
  autopilot のテスト・repo-checks）は、`scripts/ci-annotate-failure.mjs` で包んであり、落ちると次の注釈を出す。
  - `<段>: eslint` — eslint の error 1 件ごと（ファイルと行つき・8 件まで。GitHub は 1 つの段で 10 件までしか残さないため）。
  - `<段>: failure lines` — 出力のどこかにある失敗らしい行（`not ok`・`[warn]`（prettier）・`error TS`・`ERROR in`・`npm error`・`Error:`）。
  - `<段>: exit N, last 80 lines` — 出力の最後の 80 行（色を外したもの）。
  - GitHub は job の secrets を注釈でも `***` に伏せる。デプロイの段は包まない。

```bash
# 1. 落ちたジョブ（= check-run）の id
bin/bot-gh run view <run> --repo smalruby/smalruby3-editor --json jobs \
  -q '.jobs[]|select(.conclusion=="failure")|"\(.databaseId) \(.name)"'
# 2. そのジョブの注釈（テストの名前・ファイルと行・期待値と実際の値の差）
bin/bot-gh api repos/smalruby/smalruby3-editor/check-runs/<job id>/annotations \
  -q '.[]|"\(.path):\(.start_line) \(.title)\n\(.message)\n"'
```

- 落ちたテスト 1 件ごとに、`title` にテストの名前（`describe › test`）、`message` に失敗の中身
  （`expect` の差・スタック）が入る。
- GitHub は 1 つの段で error の注釈を 10 件まで（1 つのジョブで 50 件まで）しか残さず、読み込みで
  落ちたテストファイル（構文の誤り・モジュールが無い）には注釈が付かない。そのため、続く段
  「List failed scratch-gui ... Tests」が、落ちたテストとテストファイルを全部並べた注釈を 1 件足す
  （`title` が `jest: N failed (jest-results.json)`。`scripts/jest-failures-annotation.mjs`）。
  11 件目からは名前だけが分かる。
- 注釈が `Process completed with exit code 1.` だけのときは、包んでいない段（依存の取得・デプロイなど）で落ちている。
  まず 1 回流し直し、それでも同じなら下の手順でログを頼む。

## 人間に頼むこと（この順で）

注釈で分からないときだけ頼む。まず段の名前まで自分で絞り、**どのジョブのどの段のログが要るか**を書いて頼む。

### A（既定）: ブラウザでログを取ってファイルで渡してもらう

許可の一覧を変えなくてよいので、これを先に頼む。

1. 落ちたジョブのページの URL を渡す（`https://github.com/<owner>/<repo>/actions/runs/<run>/job/<job>`。
   `gh run view <run> --json jobs -q '.jobs[]|select(.conclusion=="failure")|.url'` で取れる）。
2. 右上の歯車（⚙）→「Download log archive」、または落ちた段を開いて中身をコピーしてもらう。
3. ホストの `tmp/to-ai-files/`（コンテナでは `/app/tmp/to-ai-files/`）に置いてもらう。
4. zip は scratchpad の空のディレクトリで展開して読む（`tmp/to-ai-files/` の中では展開しない）。

### B（A が難しいときだけ）: 許可の一覧に一時的に足してもらう

- ホストのプロキシの拒否のログ（`docker logs <プロキシのコンテナ> 2>&1 | grep TCP_DENIED`）で、弾かれた
  `productionresultssa<N>.blob.core.windows.net` の名前を確かめ、その名前をホストの
  `~/.config/smalruby-devcontainer/proxy/allowlist.local` に足してホスト用の clone の `bin/devc up` で反映する、
  という手順を示す。一覧は完全一致でワイルドカードを書けず、`<N>` は毎回変わるので、確実には通らない。
- 置き場は誰でも書ける Azure の blob なので、開けると外へ持ち出す道が広がる。**用が済んだらすぐ消してもらう**
  よう、終わった時点で人間に知らせる。

## 取れたあと

- 原因の行（エラーのメッセージ）を Issue か PR 本文に数行引用する。秘密（トークン・URL のクエリ）は載せない。
- 同じ型の失敗を繰り返さないよう、分かった原因はこのファイルの下に短く足してよい。

## これまでに分かった原因

- **lock を変えた PR だけ「Install Dependencies」で全ジョブが落ちる**: キャッシュの無い `npm ci` で
  `playwright-chromium` の postinstall がブラウザを落とし、Playwright が runner の OS（ubuntu-26.04）に
  対応していないと `Playwright does not support chromium on ubuntu26.04-x64` で落ちる。
  `.github/actions/install-dependencies` で `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` を付けて回避。
- **apt の取得の一時的な失敗**（libpango など）: 流し直すと通る。apt は node_modules の
  キャッシュが外れたとき（lock を変えた PR など）だけ走る。
- **integration-test-gui の shard が 50 件以上まとめて落ちる（WebGL の案内の画面がクリックをふさぐ）**:
  `ElementClickInterceptedError ... webgl-modal_modal-overlay`。GPU の無い runner で、新しい Chrome が
  SwiftShader へ自動で切り替えず WebGL が使えないため、と見ている。`test/helpers/browser-webgl-args.js` の
  `chromeWebglArgs` で `--enable-unsafe-swiftshader` を渡す。それでも出たときは、`loadUri` かクリックの失敗
  （`enhanceError`）が `WebGL is not available in the test Chrome` と WebGL の様子をエラーに出す。
  `--use-angle=swiftshader` は付けない（画面の合成まで SwiftShader に回って描画が 4 分の 1 ほどに落ち、
  レッスンのテストの時間切れ・配置の読み取りのずれが出た。blocks のテストの `element not interactable` も同じ原因と見ている）。
