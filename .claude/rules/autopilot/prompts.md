---
paths:
  - "tools/autopilot/prompts/**"
  - "tools/autopilot/templates/**"
  - "tools/autopilot/src/phases.js"
  - "tools/autopilot/src/runner.js"
  - "tools/autopilot/src/settings.js"
  - "tools/autopilot/src/worker-rules.js"
  - "tools/autopilot/src/contract.js"
  - "tools/autopilot/src/pw-check.js"
  - "tools/autopilot/src/current-status*.js"
  - "tools/autopilot/src/release-answer-job.js"
  - "tools/autopilot/src/talk-*.js"
  - "bin/autopilot-*"
  - "docs/autopilot/autonomous-contract.md"
  - "docs/autopilot/prompts.md"
  - "docs/autopilot/worktree.md"
  - ".claude/skills/autopilot/**"
  - ".claude/skills/check-autopilot/**"
---

# autopilot — フェーズプロンプト・ディレクティブ・worktree の規約

## プロンプトは Skill ではない

- フェーズプロンプトは **`tools/autopilot/prompts/autopilot-<phase>.md`** に置く。
  **`.claude/skills/` に置かない**（開発者が `/autopilot-*` とスラッシュ起動すると
  期待どおり動かないため。Runner が `phasePromptCommand` でファイルを Read させて実行する）。
- **条件つきでしか使わない節は `prompts/parts/<名前>.md` に分け**、本体には「いつ読むか」と、読まなくても守ることだけを書く
  （読むきっかけは、目印の有無・終了コードのように迷わない形にする）。複数の手順書で同じ文も `parts/` に 1 つだけ置く。
  全体の地図・大きさの測り方・直し方は `docs/autopilot/prompts.md`。
- フェーズ名 ↔ ファイル名の対応は `phases.js` の `PHASE_BY_COMMAND`（`skill` = basename）。
- daemon 経由の run は**起動時スナップショット**のプロンプトを読む。プロンプト編集は
  daemon 再起動まで反映されない。
- プロンプトから道具を呼ぶときは **`"${AUTOPILOT_TOOLS:-tools/autopilot}"/bin/<道具>`**、`node -e` では
  `require((process.env.AUTOPILOT_TOOLS || "./tools/autopilot") + "/src/<ファイル>")` と書く（`AUTOPILOT_TOOLS` は daemon の checkout の絶対パス）。
  `tools/autopilot/…` と相対パスで書くと、develop を取りこんでいない topic の worktree の**古い版**が動き、プロンプトと合わない
  （`test/worker-tools-dir.test.js` が見張る）。変更中の画面そのものを見るとき（verify の `MONITOR_HTML`）だけ worktree のものを使う。

## プロンプト本文の必須要素（コントラクト準拠）

正準は `docs/autopilot/autonomous-contract.md`（§8 にチェックリスト）。要点:

- 冒頭に **「Follow the autopilot autonomous contract: `docs/autopilot/autonomous-contract.md`」**
  を宣言する（全 8 プロンプトが持つ形）。
- **対話禁止**: `AskUserQuestion` を使わない・確認待ちで停止しない。判断が要るときは
  bot コメント + `AUTOPILOT_HITL` で終了。
- 終了直前に `AUTOPILOT_RESULT_FILE` へ JSON（スキーマは contract.js の `validateResult` が
  検証）→ pane に signal トークン（`AUTOPILOT_DONE` / `AUTOPILOT_HITL` / `AUTOPILOT_ERROR`）
  を単独行で出す。
- **冪等**: 副作用（コメント・PR・sub-issue）の前に既存の同種副作用を確認する。
- **Project フィールド・🙋 ラベルを直接書かない**（単一ライター。
  `.claude/rules/autopilot/state-and-labels.md`）。
- `signal=hitl` の `nextStatus` に **Icebox / Close / Done を提案しない**（不変条件 I4）。
- 作業は割り当てられた worktree（cwd）内・割り当てられた 1 Issue/PR のみ。例外は、ホストへの頼み（`assist.kind:"host"`）の
  指示書を共有の checkout の `notes/host-handoff/<名前>/` に書く・読む・消すことだけ（`.claude/rules/host-handoff.md` の「autopilot の worker から頼む」）。
- 末尾に MIT License セクションを踏襲する。

## 動的 Workflow / Skill を起動しない（#893）

review / verify などのプロンプトから **`/code-review` / `/security-review` 等の
マルチエージェント Workflow・Skill を起動しない**。worker は root で動き
`bypassPermissions` が使えず、Workflow の許可プロンプトで停止する上にトークンを大量消費
する。レビューは**インラインの軽量敵対的レビュー**（`autopilot-review.md` の観点リスト:
正確性・セキュリティ・再利用/簡潔性/効率・`.claude/rules` 準拠・テスト/DoD 整合）で行う。

`.claude/rules` 準拠は「読んだつもり」にならないよう、変更ファイルから `phases.js` の
`touchedRuleAreas`（純粋関数）で touch する `.claude/rules/<area>/` を機械的に導き、さらに
`scopedRuleFilesFor` で変更ファイルに `paths:` が合うルールも選んでから読む（#921。paths 付きのルールは
差分を読むだけでは読み込まれない）。指摘は Must / Question / FYI に 3 分類し、**1 回のレビューの全指摘を 1 コメントに
まとめる**（`renderReviewFindingsComment`。先頭マーカー `<!-- autopilot-review-findings round=N -->`・
2 行目に件数サマリ・次に扱いごとの数・各指摘の行の頭に扱いの印（`✅ 修正済み`・`⏭️ 見送り` など。`FINDING_FLAGS`）と `**[M1]**` / `**[Q1]**` / `**[FYI1]**` の連番 ID。再レビューは
`nextReviewFindingNumbers` で連番を継続・#1248）。指摘ごとの別コメントや別のサマリコメントを
出すのは逸脱。対応方針は Must=修正 / Question=基本は修正・見送るときも follow-up の sub-issue を
作り、結果の `followUps` で daemon に渡して autopilot に乗せる（仕様の選択だけ人間へ・#3785。EPIC の子では「いま直す」か `decisions` の `follow-up`・`docs/autopilot/decision-promises.md`）/ FYI=簡単なら修正（振る舞いが変わる・設定値が増える・infra の変更が
要るものは見送って理由を残す）（`addressReviewPolicyFor` が既定方針の唯一の真実）。指摘を
「載せるだけ」で終わらせ、扱い（修正済み / 見送り理由 / follow-up 番号）の無い行を残すのは逸脱。`autopilot-address-review.md` は人間の ID 返信
（「Q1はOK, FYI1は修正して」）を `planAddressReview` で解釈し、**人間の明示指示を既定方針より優先**
する（FYI でも「直して」なら直す）。旧形式（1 コメント 1 マーカーの `**[Must]**` 等）も
`countReviewFindings` が合算する（後方互換）。

## EPIC の流れでは 🙋 を決まった理由に限る

`AUTOPILOT_EPIC_FLOW=1`（PR の base が `topic/...`）のとき、プロンプトは 🙋（`signal:"hitl"`）を
`hitlKind` の `story`（合意したストーリーが成り立たない）/ `environment` / `assist`（人間の手が無いと続けられない）に限り（implement までは `diverge` も）、ほかの判断は AI のおすすめで決めて結果の `decisions` に書く
（`autonomous-contract.md` §2.6）。review は `mustCount` と `round` を必ず書く。EPIC の「決定待ち」まとめコメントを
プロンプトが直接書くのは逸脱（daemon だけが書く）。

## コミット・push の規約

- コミット = `bin/bot-git commit`（Bot 名義の `-c` 注入。共有 `.git/config` は不変）。
  メッセージは Conventional Commits の形にそろえる（読みやすさのため。形の検査は無い・ADR 0009）。
- push = **`bin/autopilot-push`**。変更に Bot 権限外パスが含まれると **push しない**
  （`route=refused`・終了コード 3）。worker は差分を Issue にコメントして HITL で人間に返す。
  **個人のトークンで push・PR 作成をする経路を足さない**（ラベルは CI を止めないので、書きかえた
  workflow がレビュー前に secrets を使って動く・脅威 T11・#2902）。
- **対規約**: Bot 権限外パスのパターンは 2 箇所で二重定義されている —
  `bin/autopilot-push` の `PROTECTED_RE` と `phases.js` の `PROTECTED_PATH_PATTERNS`
  （現在 `^.github/workflows/` と `^.github/actions/`）。**変更時は必ず両方を更新**する。

## コンフリクトの解消は resolve-conflict だけが行う（#1348）

- base とのコンフリクトを解消するのは **`autopilot-resolve-conflict`** だけ。ほかのフェーズのプロンプトに
  解消手順を書かない（着手時の base 追従でコンフリクトしたら、daemon が先に resolve-conflict を走らせて
  から本来のフェーズを起動する）。
- resolve-conflict は **Status を動かさない割り込み**。結果の `nextStatus` / `nextAiStatus` は null にし、
  daemon も `applyResult` を通さない（AI Status は daemon が解消前の値に戻す）。新しい割り込み型の
  フェーズを足すときも、`phaseForItem` に遷移を足さず、同じ形（daemon の専用 dispatch）にする。
- 解消の worker は**手元でテストと lint を流さない**（コンフリクトの印と構文だけ。テストと lint は CI・#5086）。取り込む PR の
  CI の直し（`AUTOPILOT_CONFLICT_MODE=ci-fix`）も同じプロンプトが行い、push は daemon がする。手元のテストの決まりは
  `.claude/rules/parallel-work.md` の「develop を取りこむとき」。
- 解消は **merge で行う**（rebase・force push をしない）。lock ファイルは手で編集せず、PR 側を採って
  `npm install --package-lock-only --before <3日前>` で作り直す。
- daemon は worker の申告を信じきらず、merge の完了・base の取り込み・PR ブランチへの push を git で
  確かめる（`runConflictResolver`）。確かめられなければ merge を中断して人間へ渡す。
  base の取り込みは、始めたときの `MERGE_HEAD` の commit で確かめる（終わったときの `origin/<base>` で見ると、
  解いているあいだに base が進んだだけで結果を捨ててしまう）。

## 確認ページの答えを読む job（release-answer）

- `autopilot-release-answer` も Issue に属さない割り込み型の job（`AUTOPILOT_ISSUE=0`）。`phaseForItem` に足さない。答えをファイルに写すだけにし、
  検証・コメント・ラベルは daemon が行う（`release-answer-job.js`）。
- 作業フォルダは repo の `tmp/` の中にする。OS の一時フォルダでは、Claude が信用の確認を出して終わる。

## 話したことを見分ける job（talk-sort）

- `autopilot-talk-propose`（作る前の案）も同じ形の job。道具は同じで、`submit` の形だけが違う（`AUTOPILOT_TALK_JOB=propose`）。
- `autopilot-talk-answer`（作業の所で聞かれたことに答える・#6273）も同じ形の job（`AUTOPILOT_TALK_JOB=answer`）。途中の「分かった所」を置く `note` が増える。「新しいアイデアを話す」で聞かれたこと（#6275）も同じ手順書で、`AUTOPILOT_TALK_JOB=question`（`place` が `null`・返せるのは `answer` と `host` だけ）。作業を止める・直す手順を足さない。
- `autopilot-talk-sort` も Issue に属さない job（`AUTOPILOT_ISSUE=0`）。`phaseForItem` に足さない。Bash も書きこみも使えないので、結果のファイルは
  道具の `submit` が書く。手順書に、コマンドやファイルの書きこみが要る手順を足さない。
- 見分けの決まりと手本は `prompts/parts/talk-sorting.md` だけに置く。直したら、本物の worker で手本を見分けさせて確かめる。全体は `docs/autopilot/talk.md`。

## モニターから頼む設計の job（design）

- `autopilot-design` も Issue に属さない job（`AUTOPILOT_ISSUE=0`）。`PHASE_BY_COMMAND`・`phaseForItem` に足さない（AI Status の選択肢が要らない形を保つ）。
- 設計の決まりを手順書に写さず、`.claude/skills/epic-design/` を指す。段を足すときは、契約 §2.7・`design.js` の `DRAFT_KEYS`・手順書を対で直す。
- 検証の場面を書く `autopilot-design-scenes` に、EPIC の番号・答え・試作・流した結果を渡さない（環境変数・材料・worktree・手順書のどれにも。`design-verify-io.test.js` が見張る）。

## 現在地を作る job（current-status）

- `autopilot-current-status` は **Issue に属さない割り込み型の job**（`AUTOPILOT_ISSUE=0`）。`PHASE_BY_COMMAND` に
  入れず、`phaseForItem` にも足さない（Status / AI Status を持たない）。起動はモニタのボタン（`POST /current-status`）だけ。
- artifact は**同じ URL を更新する**。URL は daemon が状態ファイルに持ち、`AUTOPILOT_ARTIFACT_URL` で渡す。プロンプトに
  新しい artifact を作らせる分岐は「URL が空のとき」だけにする。
- ページの形はテンプレート（`tools/autopilot/templates/current-status/`）が正。worker はデータ（ことば）だけを足し、形の
  改善は `templateNotes` に出す（テンプレートを直すのは人間か指揮役の PR）。データの形を変えたら
  `TEMPLATE_DATA_SCHEMA`・`draftDataFromMaterial`・`template.html` を対で直す。
- リリース確認の確認ページ（#2474）も同じ形: URL は daemon が EPIC ごとに状態ファイルに持ち `AUTOPILOT_ARTIFACT_URL` で渡す、
  形はテンプレート（`tools/autopilot/templates/release-check/`）が正。データの形を変えたら `RELEASE_PAGE_SCHEMA`・
  `draftReleasePageData`・`template.html` を対で直す。ページの db の答えは worker が ArtifactData で読み、必ず
  `bin/release-page-answer.js`（検証つき）を通してコメントにする（daemon は db を読めない）。

## 本文ディレクティブの記法（行頭マーカー）

Issue 本文のディレクティブは **行頭のみ**で発火する（`phases.js` の `parseBaseBranch` /
`parseAfterIssues`。正規表現は `^(?:<!--\s*)?ディレクティブ名:` + `im` フラグ）:

- `autopilot-base: <branch>` — PR 先・worktree 分岐元。バッククォート囲み可・
  行頭 HTML コメント内も可。`topic/...` がもう無ければ、着手のときに daemon が develop に読みかえて行を消す。
- `autopilot-after: #N [#M ...]` — 依存宣言。カンマ/空白区切り・複数行合算・`#` 省略可・
  重複除去。未完了判定は `unresolvedAfterIssues`（closed でも Project 終端でもないものは
  保守的に「未完了」扱い — 番号 typo に人間が気付けるように）。
- `autopilot-assignee: <login>`（`@login` も可）— 複数 assignee の Issue でオーナー
  （駆動する担当）を明示指定する（#938）。**Issue の説明（本文＝最初のコメント）のみ**から
  探索する（コメント・PR は見ない）。指定 login が Assignees に含まれていなければ無視して
  従来どおり辞書順先頭（`resolveOwner`）。0/1 人の Issue はディレクティブが無意味なので
  本文 fetch 自体を行わない（`populateAssigneeDirectives`・API 予算規約）。
- `autopilot-weight: heavy|light` — 作業の重さの明示（並列の計画・`scheduler.js` の
  `parseWeightDirective`）。中身からの推測とフェーズの既定より優先する。
- **誤マッチ回避**: 本文や docs でディレクティブを**説明**するときは行頭に置かない
  （箇条書き `- \`autopilot-after: ...\`` やインラインコードにする）。行頭に生で書くと
  実際に発火する。
- 新ディレクティブを追加するときも「行頭のみ・HTML コメント許容・純粋関数 + テスト」の
  同じ形式に従い、`docs/autopilot/scheduling.md` の「本文ディレクティブ」の表へ追記する。

## worktree・ブランチ規約

- Issue ごとの隔離作業場は **`bin/autopilot-worktree create <issue>`**。
  置き場所は `<main checkout>/.autopilot-worktrees/issue-<N>`（gitignore 済み・
  devcontainer では /app 配下 = bind mount で rebuild 後も永続。`$HOME` 配下は ephemeral で
  stale 登録事故を起こした旧仕様なので戻さない）。
- ブランチ名は **`topic/autopilot-<issue>`**。この接頭辞は
  `bin/autopilot-worktree`（`AUTOPILOT_BRANCH_PREFIX`）と `phases.js`
  （`AUTOPILOT_BRANCH_PREFIX` / `autopilotHeadBranch`）の**二重定義**で、head ブランチ名
  から PR を base 非依存に特定する検知（#831）が依存している。**変更時は両方を更新**する。
- 軽量モード（既定）は `.env.*` を**コピー**（symlink 禁止 —
  `.claude/rules/env-file.md`）、`node_modules` / 各 package の `node_modules` を main へ
  **symlink** する。→ `@smalruby/*` は **main checkout の dist に解決される**ため、
  worktree 側でのクロスパッケージのソース編集は反映されない。クロスパッケージ編集は
  `--full`（実 npm install + build:dev）。
- 軽量モードは scratch-gui の **prepare 生成物**（`src/generated` の microbit hex URL
  モジュールと `static/microbit` / `static/microbitMore` の hex 本体・すべて gitignored）も
  main へ **symlink** する（#1001）。npm install（=prepare の DL 生成）を走らせないため、
  これが無いと webpack dev server が `Module not found: microbit-*-hex-url` で起動しない。
  `--full` は npm install で実ファイルが生成されるため対象外。
- コミットのフックは **`.githooks/`**（node だけで動く。husky も node_modules も要らない）。worktree を作るとき、
  共有の `core.hooksPath` が `.githooks` でなければ合わせる（`ensure_hooks_path`・#3073）。以前の `.husky/_` の
  symlink（#1137）は要らない。
- 軽量モードの **`infra/<project>/node_modules`** は、main の入っている版
  （`node_modules/.package-lock.json`）が worktree の `package-lock.json` と同じときだけ main へ
  **symlink** し、違う・main に無いときは lock の sha256 でキーにした共有の置き場
  （`.autopilot-worktrees/.infra-node-modules/`）で 1 回だけ **`npm ci`** してそこへ symlink する
  （#1454 / #1456）。main checkout は
  develop より古いことがあり、古い依存でテストが走る（lock に足された依存が `Cannot find module`）
  のを防ぐため。比較は `tools/autopilot/src/lockfile.js`（版の集合で見る。ファイルの完全一致に
  しない）。worker が infra の `node_modules` を手で main へ symlink しない。`--full` は対象外。
- 軽量モードは、**ブランチにだけある新しいワークスペースのパッケージ**（main の `node_modules/<name>` が無いもの）を
  worktree の `packages/node_modules/<name>` へ**相対 symlink** する（#2610）。npm workspaces のリンクは main で
  npm install したパッケージにしか無く、無いと `Cannot find module '@smalruby/<new-pkg>'` になるため。
  共有の node_modules（named volume）には書かない。`--full` は対象外。
- **Bot 名義のコマンドのうちブランチにまだ無いもの（`bin/bot-gh`）** は、`--full` でも main へ
  **symlink** する（#2534）。プロンプトは daemon の checkout（main）のものなので `bin/bot-gh` を使うが、
  develop を取り込んでいない topic ブランチの worktree には無く、worker の gh がすべて失敗するため。
  ブランチが追跡しているときは触らない。追跡されたファイルが merge で来ると、無視している symlink は上書きされる。
- 既存 PR ブランチでの作業（review / address-review）は `--pr <number>`（daemon の
  `ensureWorktree` が使う経路）。
- セッション（人間と対話する AI・サブエージェント）の worktree は `create --name <名前>`（#4084）。置き場は
  `.autopilot-worktrees/<名前>`、用意するものは worker と同じ。名前に `issue-<N>` を許さない（worker の置き場と取り合う）。
  worker の `create <issue>` とセッションの `create --name` は、用意の手順を `prepare_worktree` 1 つで共有する（片方にだけ足さない）。
- 軽量モードは作るとき、root の `node_modules/.package-lock.json`（main）と worktree の `package-lock.json` を
  `lockfile.js` で比べ、ずれていれば warn を出す（`check_root_deps`・#4084。作業は止めない。`check-deps` でも確かめられる）。
- worktree 内では node_modules（`infra/*/node_modules`・`packages/node_modules` を含む）/ prepare 生成物 / `bin/bot-gh` symlink の
  誤ステージ防止を `git-common-dir` の `info/exclude` で担保している（Issue #801 / #1001 / #1454 / #2534 / #2610）。
  この保険を外さない。

## infra のデプロイは worker が行わない

worker は **`cdk deploy` を実行しない**（stg / prod とも）。stg は共有資源で、複数の worker が
同時に撃つと CloudFormation の更新が中断する。stg に自分の変更を載せたいときは:

1. PR に **`deploy-stg` ラベル**を付ける（`bin/bot-gh pr edit <n> --add-label "deploy-stg"`）
2. `.github/workflows/deploy-infra-stg.yml` の完了を待つ（`bin/bot-gh run watch` / `bin/bot-gh pr checks`）
3. workflow が PR に残すコメントで「いまの stg が自分の SHA か」を確認してから DoD を行う

ラベルは **1 回きりの操作**で、run の完了時に workflow が自動で外す。**外す処理を自分で書かない**
（二重に外そうとして 404 になる）。再度載せたいときは付け直す。

prod へは **develop へのマージで workflow が自動で出す**（削除・置き換えを含む差分は止まり、
人間が出す）。worker は prod について何もしない（`.claude/rules/infra/development.md`）。

## infra と GUI を分ける（infra-first）

ブランチプレビュー（`preview.smalruby.app`）は stg の API を見るので、infra と GUI を同じ PR に
入れると新しい API を使う GUI をプレビューで確認できない。手順の正準は `.claude/rules/infra/development.md` の
「infra は別 Issue に分けて先に出す」。プロンプト側の規約は次のとおり（定数は `phases.js` の
`INFRA_LABEL` = `🧱 infra`）:

- **triage / understand**: `infra/**` とそれ以外の両方に変更が要る Issue は、1 PR の大きさでも
  **Kind=EPIC** にして decompose へ回す（分割理由の 1 つ）。
- **decompose**: infra の sub-issue を 1 つ作り、`🧱 infra` ラベルを付け、**`autopilot-base:` を
  書かない**（develop 宛て）。GUI など残りの sub-issue には `autopilot-after: #<infra>` を付ける。
  infra の sub-issue の本文に「後方互換な変更だけ」「PR は `Refs #N`」を明記する。
- **implement（🧱 infra の Issue）**: 変更は `infra/**`（と関連 docs）だけ。**後方互換な変更だけ**
  （追加・既存挙動を変えない修正）。PR は develop 宛て、本文は **`Refs #N`**（`Closes` /
  `Fixes` を書かない。マージ時点ではまだ prod に無いので、prod デプロイの成功で workflow が閉じる）。
- **implement（🧱 infra でない Issue）**: `infra/**` を変えない。infra の変更が要ると分かったら
  実装せず、何が要るかをコメントして HITL で人間に返す（infra の sub-issue を作るかは人間が決める）。
- **review**: 上の 2 つに反する PR は **[Must]**（infra の PR に `Closes #N`・非互換な変更、
  非 infra の PR に `infra/**` の変更）。
- **verify**: 🧱 infra を待っていた GUI の Issue は、**ブランチプレビュー**（stg API）で確認する。
  確かめる前に stg が develop（または自分の PR）の状態かを確認し、ログインが要るなら
  `?devlogin=<DEV_BYPASS_TOKEN>` を使う（手順は `.claude/rules/infra/development.md` の
  「ブランチプレビューで確かめる（stg の API）」。トークンを GitHub に書かない）。

daemon 側: 🧱 infra の Issue は、PR の merge で Project は Close に進めるが **GitHub の Issue は
閉じない**（`shouldCloseIssueOnMerge`）。`autopilot-after` の相手が 🧱 infra のときは、
**GitHub で closed になるまで未完了**とみなす（`unresolvedAfterIssues` の `closedOnly`）。

## UI 確認（pw-check）

- worker の UI 確認は **`tools/autopilot/bin/pw-check`（playwright パッケージの bundled
  chromium・headless）**。**Playwright MCP は使わない**（host Chrome 依存でコンテナ内では
  失敗する）。スクショは `tmp/` 配下に保存。
- scratch-gui の画面は **CI のプレビュー**で確かめる（`preview-status --pr <PR> --wait 9`）。プロンプトに `npm start` を書かない。
  手元の dev server は例外で、`bin/dev-server start` / `stop` だけで動かす（コンテナで 1 つ・最長 15 分・#5567）。
- 音 / autoplay 依存の確認は headless では信用できない → daemon の DoD headful 引き継ぎ
  （`applyDodHandoffs`）で人間/ホスト Claude に渡す（`docs/autopilot/review.md`）。
