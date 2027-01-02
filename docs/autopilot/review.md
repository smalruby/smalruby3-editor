# autopilot — レビュー・DoD・マージのあと

> autopilot の全体は [`README.md`](README.md)。

実装の PR ができてから、Issue が閉じるまで。

## implement→review の自動ディスパッチ（自己レビュー）

`autopilot-implement` が完了すると Status=`In Progress` / AI Status=`Self-Reviewing` / `🙋 HITL`
ラベル無しになる。daemon はこの状態を検知して **`autopilot-review`（敵対的レビュー）を自動ディスパッチ**
し、人間の介入なしに implement→review→（人間レビュー待ちの）Review/HITL まで前進させる。

- 判定は `phases.js` の `phaseForItem`（純粋関数）: `status==='In Progress' && aiStatus==='Self-Reviewing'`
  → `'review'`。`🙋 HITL` ラベルがあるときは人間の番なので渡さない。
- review は **既存 PR ブランチ**で作業する（`PR_BRANCH_PHASES` に含む）。
- 二重起動は daemon の running セットで防止（review 実行中も In Progress / Self-Reviewing のままだが
  `selectActionable` が running の item を除外する）。

### レビューは `.claude/rules` 準拠 + Must/Question/FYI 分類（#921）

`/code-review` 等の動的マルチエージェント Workflow は使わない（#893・トークン浪費）ため、
レビューの深さと視認性を **`.claude/rules` 準拠のインラインレビュー + 指摘の 3 分類**で確保する。

1. 差分の変更ファイルから `touchedRuleAreas`（`phases.js` の純粋関数）で touch する
   `.claude/rules/<area>/` を機械的に導き、それを読んでからレビューする（プロジェクト固有の
   実装規約・マーカー・不変条件の逸脱を見落とさない）。加えて、変更ファイルに `paths:` が合うルールを
   `scopedRuleFilesFor` で選んで読む。paths 付きのルールは Read / Edit したときにしか読み込まれず、
   差分だけを読むレビューでは読み込まれないため（分野のフォルダの外にある `scratch-gui/mesh.md` など）。
2. 各指摘を **Must / Question / FYI** に分類する:

   | 分類 | 定義 | autopilot の対応 |
   |---|---|---|
   | **Must** | セキュリティ問題・考慮漏れ（明確なバグ/退行） | **必ず修正する** |
   | **Question** | 直した方がいいが動作する。稀なコーナーケース | **基本は修正する**（`fix-or-followup`）。よほど大変・効果が小さいときだけ見送り、その場合も **follow-up の sub-issue** を作って番号を残し、結果の `followUps` で daemon に渡す（daemon が人間の操作なしで Project #4 の Sprint Backlog に担当つきで入れ、autopilot が着手する。親が topic 宛てなら同じ topic 宛て。仕様の選択が要るものは 🙋 と質問つき・#3785）。仕様・方針の選択が要るものだけ人間へ（`🙋 HITL` は Review 遷移で既に立つので追加分岐は無い） |
   | **FYI** | 動作・安全性に影響しない改善点（重複・整理の余地） | **簡単なら修正する**（`fix-if-easy`）。ただし振る舞いが変わる・設定値（env / settings / URL パラメータ等）が増える・infra の変更が要るものは見送り、理由を残す |

   各指摘の扱い（`修正済み（<sha>）` / `見送り: <理由>。#<follow-up>` / `人間の判断に委ねる: …`）を必ず書く。まとめコメントでは、
   扱いを**行の頭**に印つきで出す（人間が、見送ったものだけを一目で拾えるように）。印の正は `phases.js` の `FINDING_FLAGS`:

   | 印 | 意味 | 人間が見るか |
   |---|---|---|
   | 🙋 人間の判断 | 人間が選ぶもの | 見る |
   | ⚠️ 要確認 | 扱いが書いていない・知らない書き方・まだ直っていない | 見る |
   | ⏭️ 見送り | 直さなかった。理由つき | 見る |
   | 💬 情報共有 | 直すものが無い | 気になれば |
   | 📤 後続へ | 後続の EPIC へ出した | 気になれば |
   | 👌 合意のとおり | 合意のとおりで、直すものが無い | 気になれば |
   | ✅ 修正済み | 直した | 見なくてよい |

3. **1 回のレビューの全指摘を 1 コメントにまとめて**投稿する（`renderReviewFindingsComment`）。
   先頭に冪等マーカー `<!-- autopilot-review-findings round=N -->`、次の行に件数サマリ
   （「指摘 N 件（Must a / Question b / FYI c）」形式。別のサマリコメントは出さない）、続けて扱いごとの数
   （修正済みのほかは ID も）、以降に Must → Question → FYI の見出しごとに
   `- ✅ 修正済み **[M1]** \`file:line\` 内容 — 説明` を並べる。
   ID は分類ごとの連番（`M1` / `Q1` / `FYI1` …）で、**同じ PR の再レビュー（round 2 以降）は
   前回の続きから採番する**（`nextReviewFindingNumbers`）ので、人間の「Q1」が曖昧にならない。

#### ID での返信（address-review）

人間は `Q1はOK, FYI1は修正して` のように ID で短く返信できる。address-review は
`planAddressReview`（`parseFindingReferences` + `resolveFindingAction`）で各指摘の対応を決める:

| 人間の返信 | 対応 |
|---|---|
| 「OK」「そのままで」「直さなくていい」 | 変更しない（`no-change`） |
| 「修正して」「直して」 | 修正する（`fix`。**FYI でも人間の明示指示が既定方針より優先**） |
| それ以外（質問・代案） | 返信し、必要なら修正（`reply`） |
| 言及なし | review フェーズの扱いのまま（既定方針は review が既に当てているので、address-review は再適用しない） |

ID の表記ゆれ（`Q1` / `q1` / `Question1`、`M1` / `Must1`、`FYI1` / `F1`、全角数字）を受け付ける。
`Q1, Q2は直して` のように ID だけを並べた節は後ろの節の指示を引き継ぐ。引用行（`>`。GitHub の
Quote reply）は bot の指摘本文なので指示として読まない。まとめコメントの行をそのまま貼り付けたときも、頭の印と本文は指示として読まず、
ID だけを読んで、次の行の指示（「これは直して」など）を当てる。
address-review のまとめコメントも ID で 1 行ずつ、同じ印を頭に置いて書く（例: `- ✅ 修正済み FYI1 — <sha>`）。

旧形式（1 コメント 1 指摘で `**[Must]**` 等のマーカーだけ持つコメント）が残る既存 PR も
`countReviewFindings` が合算し、address-review も従来の既定方針で扱う（後方互換）。

分類・件数集計・対応方針テーブル・採番・ID 参照の解釈は `phases.js` の純粋関数
（`parseReviewFindingCategory` / `parseReviewFindings` / `countReviewFindings` /
`renderReviewFindingsSummary` / `renderReviewFindingsComment` / `nextReviewFindingNumbers` /
`parseFindingReferences` / `planAddressReview` / `addressReviewPolicyFor`）でテスト済み。
分類の実行（何が Must/Question/FYI か）自体は LLM の判断で、機械的に検証できるのは
マーカー形式・集計・対応表の整合性のみ。

## 画面をだれが確かめるかで分ける（develop 宛ての PR）

review と address-review が終わるたびに、daemon が PR を「人間が先に見る」「AI が確かめる」「画面の確認なし」に分け、理由と、いつ本番に出るかを
作業机の「PR を見る」の行に出す。「画面の確認なし」では Status の動きは変わらず、あとの 2 つは画面を撮ってから人間に渡す。「人間が先に見る」PR で人間が［気になる］を返すと、address-review が同じ PR で直す。全部［よい］なら「認める」になり、［まだ出さない］の理由も address-review が読む。決まり・残し方・読み書きする所の表は [`small-pr-check.md`](small-pr-check.md)。

## Review 解除後の自動遷移（address-review に一本化・#815）

`Review` の item は人間レビュー待ち（`🙋 HITL` ラベルあり）。人間がレビューを終えてラベルを外すと、
daemon は **構造化シグナル（approve/changes-requested）で機械的に分岐せず、必ず
`autopilot-address-review` を起動する**（`phaseForItem` が Review 解除 → `address-review`）。

approve でも本文に改善依頼が書かれていたり、"changes requested" でも実質 LGTM だったりと、
自由文の意図は構造化シグナルでは判定できない。そこで**判断はプロンプト側に置く**: address-review が
PR の **diff と全コメント（Issue/レビュー本文/インライン）**を読んで分類する。

分類対象は 2 系統（#921）: (A) review フェーズが残した `Must`/`Question`/`FYI` マーカー付き
コメントのうち未対応のもの、(B) 人間の自由文コメント・レビュー。(A) は review フェーズと同じ対応表
（Must=修正 / Question=基本は修正・見送るなら follow-up sub-issue / FYI=簡単なら修正）に従う。(B) は次の表:

| プロンプトの分類（HITL 解除後・人間コメント） | 対応 |
|---|---|
| 質問 | bot で返信（必要ならコード修正）→ 再レビューへ |
| 改善依頼 / 変更要求 | worktree で修正・push → 再レビューへ |
| LGTM / 対応不要 | 何もしない → 人間のマージ待ち |
| 判断がつかない | 論点を整理してコメント + `AUTOPILOT_HITL`（人間に質問） |

- 解除は **2 系統の OR**: (a) Issue / PR いずれかの `🙋 HITL` ラベル除去、(b) ゲート開放中の
  **人間の発言**（レビュー送信・コメント。ラベルを触らなくてよい）。`getGateContext` が
  ラベル 2 面 + 発言アクティビティを集め、`phaseForItem` が `isGateReleased` で判定する。
  daemon が両面を atomic に同期する（後述「PR 側の状態可視化」）ので、人間は目の前の
  PR ラベルを外すだけでも、コメントを返すだけでも差し戻せる。
- address-review は **既存 PR ブランチ**で作業する（daemon が worktree を `--pr` で用意）。
- **base とのコンフリクトは AI が解消する**（#1348）。着手時の base 追従でコンフリクトしたら、
  daemon が先に `autopilot-resolve-conflict` を走らせ、解消できたら address-review を続ける。
  解消できなければ Blocked + 🙋 で人間に渡す（[`worktree.md`](worktree.md) の「base 追従」）。

## DoD — headless 確認と headful 引き継ぎ（#891 / #821）

DoD（Definition of Done）は最終ゲート。確認手段は **UI 種別で分かれる**。

**worker は bundled chromium を headless で動かせる**（#891 で実証）。したがって **一般的な UI 確認は
verify フェーズ（`autopilot-verify`）が headless Playwright で自己完結**する（`tools/autopilot/bin/pw-check`
ヘルパー。Playwright MCP は host Chrome 依存で使わない）:

- **自己完結ページ（autopilot monitor 等）**: dev server 不要。daemon の `http://localhost:8787/` を開くか、
  `MONITOR_HTML` を静的 serve して確認。
- **scratch-gui の UI**: CI のブランチのプレビューで確かめる（`preview-status --pr <PR> --wait 9` で待ち、`pw-check` か
  `tools/playwright-verify/on-preview.mjs` で流す）。手元の dev server は例外（[`worktree.md`](worktree.md) の「手元の dev server は 1 つまで」）。

**音・autoplay など実 Chrome が必須のケースだけ**、従来どおり daemon が「**ホスト側 Claude（headful
Playwright / 実 Chrome）に渡す引き継ぎを生成する**」。LLM は in-container で回さず、**純粋な I/O + 文字列
テンプレート**で完結する（child Claude 不要）。

### 引き継ぎのトリガと生成（daemon の tick ステップ・限定ケース）

「人間が先に見る」と「AI が確かめる」小さな PR は、レビューのあと daemon が DoD へ移して画面を撮る（[`small-pr-check.md`](small-pr-check.md)）。この節の引き継ぎは、人間が手で DoD にしたものだけに書く。

人間がコードレビューを終え「次は DoD 検証」と判断して Status を **Review → DoD** にすると、daemon は
ポーリングのたびに `Status=DoD` の leaf について次を行う（`applyDodHandoffs`、`🙋 HITL` は維持）:

1. 連携 PR と Issue 本文の **DoD チェックリスト**を取得（`extractDodChecklist`）。
2. **プレビュー URL** を PR の CI コメントから拾う（`extractPreviewUrl`。
   stg の API を見る `https://preview.smalruby.app/<slug>/`。旧 GitHub Pages の
   `https://smalruby.jp/smalruby3-editor/<branch>/` は出力を止めて更新されないので拾わない）。
3. **テンプレートで引き継ぎ本文を生成**（`dodHandoffBody`）して `autopilot:dod-handoff` マーカー付き
   コメントを PR に投稿する。本文は「プレビュー URL ＋ Issue の DoD チェックリスト転記 ＋ 定型 headful
   手順（`?no_beforeunload=1`、スクショは `tmp/`→`docs/<feature>/screenshots/`、秘密情報は本文に
   書かずローカル `.env` 参照、本番 Chrome で確認）＋ 報告の出口」。
4. sticky ステータスコメントに「動作の確認」の 1 行ポインタが出る（画面を撮った小さな PR は、モニターで見ると書く）（`renderSticky`。sticky 本体は
   上書きされない別コメント）。

**冪等**: 既に `autopilot:dod-handoff` コメントがあれば再投稿しない（`hasDodHandoffComment` /
`needsDodHandoff`）。判定は `phases.js` の純粋関数、I/O と投稿は `project.js` / daemon の
`applyDodHandoffs`。実行中（run が所有する）item は触らない。

### 報告の出口（ホスト Claude → 人間）

- **OK**: ホスト Claude が PR に「DoD 検証 OK」+ スクショ要約をコメントし、必要なスクショ commit を
  push。人間が merge → 既存 merge-progression が leaf を **Close**（DoD は `MERGE_CHECK_STATUSES`）。
- **NG**: ホスト/人間が PR に NG をコメントし `🙋 HITL` を外す → daemon が **DoD 解除 → address-review**
  を起動（Review と対称。`phaseForItem` が DoD 解除 → `address-review`、OR セマンティクスも同じ）。

> 一般 UI の DoD は `autopilot-verify` プロンプト（`tools/autopilot/prompts/`）が headless Playwright で
> 確認する（#891）。この daemon 生成（`applyDodHandoffs`）の引き継ぎは **音・autoplay 等の実 Chrome 必須
> ケース**向けに限定される（#821）。

## merge は独立した「前進シグナル」

PR が merge されたら、`🙋 HITL` ラベルが残っていても autopilot は前進する。

- **leaf Issue**: ひも付く PR が merge されたら Issue を **Close** へ進める（人間が `🙋 HITL` ラベルを
  別途外す必要はない。daemon が両面のラベルを除去する）。
- **EPIC**: 子 PR の merge では完了しない（[`epic.md`](epic.md)）。

autopilot は **自動 merge しない**。daemon はポーリングのたびに「PR が出た後〜Close 前」の leaf
（Status が In Progress / Blocked / Review / DoD）について、`Closes #<issue>` などで紐付く PR が **人間に
merge 済みか**を GitHub に問い合わせ（`closedByPullRequestsReferences`）、merge 済みなら Status を
**Close**・AI Status をクリアし、両面の `🙋 HITL` ラベルを除去する。close リンクは PR が
**非デフォルト base 宛て**（EPIC サブ Issue を親 epic ブランチに積む等）だと登録されないため、
close リンクで見つからなければ head ブランチ `topic/autopilot-<N>` の merged PR も見て base 非依存に
検知する（#831）。**同じブランチで PR を分けて出す Issue では、open の PR があればマージ済みと
みなさない**（前の PR がマージ済みでも、いま開いている PR が本物で人間のレビュー待ち。close リンクと
head ブランチのどちらでも同じ。head ブランチは `--state all` の 1 回で open と merged を取る・
`phases.js` の `hasMergedHeadPr`）。判定は `phases.js` の
`selectMergeCandidates` / `mergeProgressionIntents`（純粋関数）、問い合わせと書き込みは
`project.hasMergedPullRequest` と daemon の `applyMergeProgression`（ラベル除去は force 同期）。
実行中（run が所有する）item は触らない。

非デフォルト base 宛て PR では GitHub の `Closes #N` 自動 close が効かないため、Status を **Close**
へ進めた leaf は `project.closeIssue`（`gh issue close`・冪等）で **GitHub issue も明示的に閉じる**
（#843 Fix A）。

### closed-issue → Project Close 整合（#843 Fix B）

merge-progression は leaf の連携 PR merge しか見ないため、(A) 非デフォルト base 宛て PR で手動
close した leaf、(B) 統合 PR の `Closes #<epic>` で閉じた EPIC、(C) 人手で閉じた issue が Project に
取り残される。daemon はポーリングのたびに `applyClosedReconcile` で **GitHub 上で closed な issue**
（`project.listClosedIssueNumbers`）のうち Project Status が終端（Close / Done）でないものを
**Status=Close + AI Status クリア**へ整合する。closed という事実だけを根拠にするので **EPIC も対象**。
判定は `phases.js` の `selectClosedToReconcile`（純粋関数・終端は `TERMINAL_STATUSES`）。実行中
（run が所有する）item は触らない。冪等。

閉じた Issue の Status が空（New Item）や In Progress のままだと、拾う判定が reconcile より先に worker を
起こし、running に入った item を reconcile が飛ばしてしまう（triage が閉じた Issue を、また triage する
くり返し）。そのため daemon は次の 2 つを行う。

- **拾う前に外す**: tick は closed 状態の確認を拾う判定より先に行い、閉じた Issue を stalled 復帰と
  `selectActionable` に渡さない（`excludeClosedItems`）。Close へそろえるのは同じ tick の reconcile。
  確認する対象（`selectClosedCheckIssues`）は、非終端で `🤖 autopilot` ラベルの付いた item に加えて、
  **ラベルが付く前の New Item（Status が空）で daemon が担当するもの**。Project に入れたときに Status 無しで
  入った閉じた sub-issue を、triage に拾わせないため。担当の item に限るので、reconcile が担当でない item の
  Status を書くことは無い。
- **フェーズが閉じたら Close**: run が done で終わったとき、その Issue が GitHub で閉じていれば、
  結果の `nextStatus` を問わず Status=Close・AI Status 空にし、🙋 を付けない（`closedRunIntents` /
  `isIssueClosedAfterRun`。1 件のバッチ GraphQL）。プロンプトは `nextStatus` に Close を書かない
  （I4 の静的検査が `"nextStatus":"Close"` を禁じている）。Close にした Issue は reconcile の対象から
  外れるので、worktree の片付け（#1362 と同じ判定）も run の終わりに daemon が行う。hitl / error で
  終えたときは書きかえず、次の tick の reconcile が Close にする。

## PR 側の状態可視化（Issue のみ Project 管理 + PR は投影）

PR を見ただけで連携 Issue の状態が分かるよう、daemon が PR へ状態を投影する（Project が真実、
PR 側は読み取り投影）。実装は daemon の `applyPrProjection`（ポーリングのたびに走る per-tick 同期）
と、フェーズ適用後・merge 前進後の権威的な同期 `syncFacesAfterIntents`（force）。判定は
`phases.js` の純粋関数（`labelActions` / `draftAction` / `renderSticky` / `selectPrSyncCandidates`）、
書き込みは `project.js`（`editLabels` / `setPrDraft` / `upsertStickyComment`）。実行中（run が
所有する）item は触らない（live phase と競合しない）。

| 手段 | 意味 | 同期ルール |
|---|---|---|
| `🤖 autopilot` ラベル | autopilot 管理対象（AI 処理対象） | Issue/PR に常時担保 |
| `🙋 HITL` ラベル | 人間の対応待ち（**HITL の唯一の真実**・#813） | 人間に渡すとき Issue/PR の両面に付与 / release・merge で除去 |
| Draft ⇄ Ready for review | Draft=AI 作業中 / Ready=人間が見る段階 | **Status 基準**（#815）: `Review`/`DoD`/`Close`/`Blocked`→Ready / それ以外（`In Progress` 等）→Draft |
| sticky ステータスコメント | bot が1コメントを編集し続け、連携 Issue の Project 状態を投影 | Status / AI Status / HITL（ラベル由来）/ Size をマーカー付き 1 コメントに upsert。人間待ちなら「いま: 🔬 Spike・回答待ち — …」のように**何待ちか**を 1 行足す（`humanWaitReason`）。本文が変わったときだけ PATCH |

- 対象は連携 PR を持ちうる post-PR ステータス（In Progress / Review / DoD / Blocked）の leaf。
  EPIC は実装 PR を持たないので除外（`selectPrSyncCandidates`）。
- **Review 中の `🙋 HITL` ラベルは人間の「解除ジェスチャ」を兼ねる**ため、steady-state（per-tick）の
  同期では**人間が外したラベルを再付与しない**（解除シグナルを潰さない）。Review への handoff は
  force 同期で明示的に付与する（`hitlLabelAction` の `force` 分岐）。
- 「作業中」専用ラベルは作らない（Draft が兼ねる）。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
