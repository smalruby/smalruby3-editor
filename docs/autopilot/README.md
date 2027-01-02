# autopilot — Claude による Issue ライフサイクル自律オーケストレーター

> **🆕 Smalruby 独自** — 開発運用のために作られた仕組み。upstream（Scratch Foundation）には存在しない。

autopilot は、複数の GitHub Issue を Claude が**並行**して

> 起票 → トリアージ → 実装 PR → 敵対的レビュー → 人間レビュー → DoD → マージ

まで自律的に進めるための常駐プログラム群と運用規約。状態は smalruby organization の
専用 **GitHub Projects v2「Autopilot」** のフィールドで一元管理する。

設計の出発点となった課題と意思決定の経緯は Issue #760（EPIC）に集約されている。
プロンプト/Runner が従う詳細な契約は [`autonomous-contract.md`](./autonomous-contract.md)、
**状態遷移とそのトリガーの正準表**は [`state-machine.md`](./state-machine.md) を参照
（全状態の「出口」= 固着が無いことは `tools/autopilot/test/state-machine.test.js` が機械的に担保する）。
モニターの見た目の決まり（デザインシステム）は [`design-system.md`](./design-system.md)。
乗っ取られる前提の設計（何を任せ、何を人間が行うか）と毎日の見張りは [`compromise.md`](./compromise.md)。

---

## 話題ごとのファイル

手順書（`tools/autopilot/prompts/`）・決まり・コードのコメントが、この README の章として名前を挙げているものは、次のファイルにある。

| ファイル | 中の見出し |
|---|---|
| [`scheduling.md`](scheduling.md) | enroll モデル — 開発者個人ごとの daemon と担当者ベースの取り分け ／ 投入順は 優先度 → 続きの作業か → Project Board view の見た目 ／ 並列の計画と優先度 ／ 本文ディレクティブ（行頭のみ反応） ／ 🧭 tracking ラベル（分解済み親のトラッカー化） ／ ⏳ waiting ラベル（先行 Issue 待ちの可視化） ／ 🔬 spike ラベル（要件の相談中の可視化） ／ 🧱 infra ラベル（infra を先に出す・infra-first） ／ 💤 later ラベル（「あとでやる」一覧の分離） ／ 外のものを待つ Issue の確かめ直し（#4287） |
| [`hitl.md`](hitl.md) | 実装前ディスカッション（discuss フェーズ） ／ HITL（Human In The Loop）— `🙋 HITL` ラベルに一本化（#813） ／ 信用する書き手（コメント・レビュー・目印を読む相手・#2900） ／ 外部の人が書いた Issue を任せるとき（#2901） ／ 人間レビューの流れ（Request changes で指定して 🙋 を外す） ／ worker を止めてセッションで引き取る（`takeover-worker` スキル） |
| [`outside-text.md`](outside-text.md) | 外の人の文に当たったら、worker に見せずに止めてホストに渡す（関所・始める前と終わりの確かめ・止めたあと） |
| [`epic.md`](epic.md) | decompose の分割戦略（PR 数最小化） ／ EPIC の扱い ／ 人間の確認は EPIC ごとにまとめる（topic への自動マージ・決定待ち） ／ topic → develop の draft PR（daemon が作る） ／ topic を develop に追従させる（競合したら develop を取り込む） |
| [`review.md`](review.md) | implement→review の自動ディスパッチ（自己レビュー） ／ レビューは `.claude/rules` 準拠 + Must/Question/FYI 分類（#921） ／ Review 解除後の自動遷移（address-review に一本化・#815） ／ DoD — headless 確認と headful 引き継ぎ（#891 / #821） ／ 引き継ぎのトリガと生成（daemon の tick ステップ・限定ケース） ／ 報告の出口（ホスト Claude → 人間） ／ merge は独立した「前進シグナル」 ／ closed-issue → Project Close 整合（#843 Fix B） ／ PR 側の状態可視化（Issue のみ Project 管理 + PR は投影） |
| [`small-pr-check.md`](small-pr-check.md) | 小さな PR の画面の確認の分け（人間が先に見る・AI が確かめる・画面の確認なし）と、Status・🙋・分けた結果を読み書きする所 |
| [`worker.md`](worker.md) | worker 設定（フェーズ別 model / effort・追加ディレクトリ）と起動時スナップショット ／ 許可プロンプトで停止しない — `auto` モード + プロンプトを読んで答える ／ Claude runner の堅牢性 ／ worker の端末（herdr / tmux）と、止まった worker の扱い ／ しくみ ／ 送り直しの決まり ／ blocked のとき（止めずに続ける） ／ 設定（settings.json） ／ herdr の入れ方（devcontainer） ／ 調べたこと（herdr 0.9.5） ／ Bot 権限外パス（workflows 等）は push しない（人間へ返す） ／ 手元の lint は変えたファイルだけ（`bin/lint-changed`） |
| [`github-api.md`](github-api.md) | GitHub API レート制限対策 ／ Project の項目を REST＋ETag で読む（#2698） ／ Project の一覧を短い間にくり返し取らない（#2705） ／ 終わった項目を Project でアーカイブする（#2706） ／ API の呼び出しの記録（#2697） ／ tick が遅いとき（調べ方と対処） |
| [`prompts.md`](prompts.md) | 手順書・決まり・スキルの地図 ／ worker が起動時に読み込むもの ／ トークンの測り方 ／ ブラッシュアップの手順 |
| [`worktree.md`](worktree.md) | worktree（Issue ごとの隔離作業場） |
| [`daemon.md`](daemon.md) | daemon（常駐・本番運用） ／ 起動 ／ 監視（Web モニタ） ／ 書き込みの守り（127.0.0.1・合言葉・Origin / Host） ／ 停止 ／ 認証の無人運用（auto-pause と回復） ／ 人間の一時停止は再起動をまたいで残る ／ Claude 使用量の auto-pause と強制再開 ／ CLI（単発フェーズ実行・動作確認） ／ テスト |

見出しではない名前は、次の所にある。

| 名前 | 読む所 |
|---|---|
| セッションの worktree・base 追従・コンフリクトの解消・手元の dev server | [`worktree.md`](worktree.md) |
| CI の失敗を読む | [`epic.md`](epic.md) |
| 俯瞰ボード・探す欄・モニターの画面 | [`screens/README.md`](screens/README.md) |
| 期限の見張り（`credential-expiry`） | [下の「学びとタスク」](#学びとタスク) |

---

## 全体像

```
            GitHub Projects v2「Autopilot」 = 状態の単一の真実（Issue のみ管理）
                    ▲  poll / 更新 (gh GraphQL, GitHub App bot)
                    │
        ┌───────────┴────────────────────────────────────────────┐
        │  autopilot daemon（常駐・単独プロセス）                    │
        │   - Project をポーリングし着手可能 item を並行数上限内で処理  │
        │   - フェーズ state machine 駆動                            │
        │   - pause / resume / force-stop、CLI からの割り込み投入(HTTP) │
        └───┬───────────────────┬────────────────────┬────────────┘
            │                   │                    │
     Claude runner        Web ステータスモニタ        CLI（単発検証）
   tmux send-keys +       一覧 / 状態 / ログ /        例: あるフェーズだけ
   watchdog, worktree隔離  手動 操作                   1 Issue で試す
```

### コンポーネント

| 要素 | 役割 | 実装 |
|---|---|---|
| **状態モデル** | フェーズの単一の真実 | GitHub Projects v2「Autopilot」 |
| **daemon** | Project をポーリングし着手可能 item を処理。並行制御・pause/resume/force-stop・HTTP 割り込み | `tools/autopilot/src/daemon.js` |
| **Claude runner** | 対話 Claude Code を端末（既定 herdr・tmux に切りかえ可）で起動して駆動、watchdog で監視。プロンプトで止まったら読んで答える | `tools/autopilot/src/runner.js` / `terminal.js` / `blocked*.js` |
| **Web モニタ** | item 一覧・状態・ログ閲覧・手動操作（daemon が `GET /` で配信） | `tools/autopilot/src/monitor.js` |
| **CLI** | 単一フェーズを単一 Issue で実行（動作確認・ドライラン） | `tools/autopilot/bin/autopilot` |
| **フェーズ・プロンプト** | 各フェーズの「頭脳」。非対話で1フェーズを遂行 | `tools/autopilot/prompts/autopilot-*` |
| **worktree** | Issue ごとの隔離作業場（軽量・即作成） | `bin/autopilot-worktree` |
| **UI 確認ヘルパー** | worker が headless bundled chromium で UI を確認（スクショ `tmp/`・Playwright MCP は使わない・#891） | `tools/autopilot/bin/pw-check` |
| **後片付け** | worker が終わる前に、自分の worktree に残した dev server・ブラウザを止める（#2463） | `tools/autopilot/bin/cleanup-leftovers` |

> daemon は常駐の単独プロセスとして起動する。並行数は設定可能（既定 2、必要に応じて増やす）。

---

## 状態モデル（GitHub Projects v2）

状態は **Issue のみ**を Project で管理する（PR を Project に入れると二重管理になる）。

### Status — 人間の Scrum ボード列（人間にとってのフェーズ）

```
No Status(未設定) → Backlog / Icebox → Sprint Backlog(autopilot キュー)
  → In Progress → Review → DoD → Close
```

| Status | 意味 |
|---|---|
| No Status | 起票直後・未トリアージ（Status 未設定の列。Projects v2 UI では「No Status」列に並ぶ） |
| Backlog | やると決めた |
| Icebox | やらないと決めた（保留） |
| Sprint Backlog | autopilot のキュー（着手対象） |
| In Progress | 実装〜PR〜敵対的レビュー |
| Review | 人間レビュー待ち |
| DoD | approve 後の DoD 検証（一般 UI は verify が headless で自己完結・#891 / 音・autoplay 等の実 Chrome 必須ケースのみ daemon がホスト引き継ぎ生成・#821） |
| Close | 完了（merge 後） |

> 実装メモ: Status 未設定（UI の「No Status」列）は内部的に `'New Item'` という sentinel で
> 正規化して扱う（`tools/autopilot/src/phases.js` の `status || 'New Item'`）。本ドキュメントの
> 表記は UI に合わせて「No Status」で統一する。

### AI Status — AI 専用の細フェーズ（各値 ≈ 1 プロンプト）

人間は Status を見れば十分。AI Status は daemon が「次に呼ぶプロンプト」を引くための内部状態で、
Issue を状態の正とすることで daemon が落ちても現在地が分かる。

| AI Status | 対応プロンプト | 主な Status |
|---|---|---|
| Triaging | autopilot-triage | No Status |
| Discussing | autopilot-discuss（実装前ディスカッション） | No Status / Backlog |
| Understanding | autopilot-understand | No Status / Backlog（EPIC） |
| Decomposing | autopilot-decompose | Backlog（EPIC→sub-issue） |
| EPIC Decomposed | —（親トラッカー化） | In Progress（EPIC） |
| Release Check | autopilot-release-check（分解済み EPIC のリリース確認。子が全部済むと daemon がこの値にする。🙋 なしで観点をまとめる / 人間の確認の結果を受けて NG ごとに sub-issue を作る） | In Progress（🧭 EPIC） |
| Implementing / Creating PR | autopilot-implement | In Progress |
| Self-Reviewing | autopilot-review | In Progress |
| Addressing Comments | autopilot-address-review | Review / DoD（NG 差し戻し） |
| Resolving Conflicts | autopilot-resolve-conflict（base とのコンフリクトを AI が解消。Status は動かさず、解消中だけこの値にして終わったら元に戻す） | 変えない（Review / DoD / Blocked / In Progress のまま） |
| Running DoD | autopilot-verify（一般 UI は headless Playwright で自己完結・#891）／ 音・autoplay 等は daemon `applyDodHandoffs`（ホスト引き継ぎ生成） | DoD |
| Awaiting Continuation | 元フェーズ（例 implement）を再 dispatch（協調的チェックポイント・EPIC #906。soft-limit で worker が安全に中断し、HITL で継続確認してから再開。EPIC の流れの子と 🧭 トラッカーのリリース確認は 🙋 なしで続きから再開する・#4353） | In Progress |

### その他フィールド

- **Size**（small / middle / large）— leaf Issue の重み付け（EPIC は付けない）
- **Kind**（EPIC / Issue / Task）
  - EPIC: 1 つの PR では終わらない大きな作業。sub-issue に分け、topic ブランチにまとめてから develop へ出す
  - Issue: 1 つの PR で終わる作業。実装から PR・レビューまで進める
  - Task: PR を作らず、決まった時刻に行う仕事（一度きり・定期）。フェーズには回さず、作ったときと本文を変えたときに 🙋 を付けて聞き、
    人間が GitHub で 🙋 を外したら、予定が来るたびに worker が本文のとおりに行う。人間の名義で作ったものだけが動く（書き方は [`learnings-and-tasks.md`](learnings-and-tasks.md) の「タスクの Issue」、
    状態は [`state-machine.md`](./state-machine.md) の #25）
- Project の自前の項目は、このほかに Status・AI Status・Priority だけ。人間待ちは `🙋 HITL` のラベル、作業の様子はモニターと AI Status で見る
  （Project に HITL の項目や、作業の様子を書く文字の項目は持たない）

---

## 学びとタスク

- **学び**: 決定ページで人間の答えが AI のおすすめと違ったときの意図と、人間との確認で分かったレビューの観点を
  `tmp/autopilot-learnings/` にためる。たまったらモニターの操作で `docs/autopilot/learned/<area>.md` にまとめる
  PR を作り、CI が通ったらモニターの操作でマージする。worker は触る分野のものだけ読む。
- **タスクの Issue**（Kind=Task）: 1 回・定期の仕事を Issue の本文に書く。人間が作り、GitHub で 🙋 を外したものだけを、予定どおりに worker が行う（Bot の名義のものは動かさない）。
  モニターの「🗓 タスク」で一覧を見る・下書きを作ることができる。
- **組みこみのタスク**（本文に `autopilot-task-builtin:`。worker に文を渡さず daemon が行う。`recheck` だけは軽い worker も起こす）: ゴーサインの決まりは上と同じ。
  Issue の下書きは `tools/autopilot/bin/autopilot-tasks-to-issues` で出し、人間の名義で作る。
  - `credential-expiry`: Bot の鍵と読むだけの PAT の期限が近づいたら、人間待ちの Issue を作る（週 1 回）。
  - `seo-monthly`: 毎月 1 日 9:00（JST）に「SEO の月次」の人間待ちの Issue（題 `chore(seo): SEO の月次（YYYY-MM）`）を作る。
    Project #4 で Status=Backlog・Kind=Issue・🙋 HITL・担当は `AUTOPILOT_ASSIGNEE`。同じ月の Issue があれば作らない。
  - `recheck`: 毎時 20 分に、確かめ直す日が来た Icebox / Backlog の Issue を確かめる（[`scheduling.md` の「外のものを待つ Issue の確かめ直し」](scheduling.md#外のものを待つ-issue-の確かめ直し4287)）。
    条件を調べるのは Issue ごとの軽い worker（`autopilot-recheck`）で、書くのは daemon。
    本文は smalruby.jp と smalruby.app の「測る（ホストの Claude が Search Console と GA4 を読む）→ 読む（先月の月次へのリンク）→
    決める（案を 1〜3 個・人間は採否だけ）→ 直す」のチェックリスト。

詳しくは [`learnings-and-tasks.md`](learnings-and-tasks.md)。

---

## 人間の番（🙋 HITL）

人間に渡す・戻すときのふるまいと、信用する書き手は [`hitl.md`](hitl.md)。ここには、モニターの画面と、相談・リリース確認の行き先だけを置く。

### モニターで答える（質問・選択肢・推奨）

[`screens/desk-questions.md`](screens/desk-questions.md) にある（質問の出し方・置き場・画面での見せ方・`bin/autopilot-ask`）。質問の JSON の形は
[`autonomous-contract.md`](autonomous-contract.md) §2.3、質問ごとに要る評価は [`consultation.md` の「相談の評価」](consultation.md#相談の評価)。

### モニターで頼まれる（🤝 手伝ってほしい・人間のサポート / セッションで一緒に）

[`screens/desk-assist.md`](screens/desk-assist.md) にある。結果の形は [`autonomous-contract.md`](autonomous-contract.md) §2.3.1。

### モニターの「AI に任せる」（人間待ちを autopilot に渡す）

[`screens/desk-delegate.md`](screens/desk-delegate.md) にある（Issue の状態ごとの動き・「AI に始めてもらう」・「AI に直してもらう」のダイアログ）。

### リリース確認（分解済み EPIC の最後の確認）

子が全部済んだ EPIC を、AI の回・人間の回の順に確かめ、人間が develop へマージするまでの流れ。中身は 2 つのファイルにある。
手順書（`tools/autopilot/prompts/`）や決まりが、この README の章として名前を挙げているものは、次の所を読む。

| 名前 | 読む所 |
|---|---|
| 入る条件・観点・結果の受け方・フォローアップの EPIC・develop へのマージ | [`release-check.md`](release-check.md) |
| 回ごとの進め方・AI の回からのやり直し・状態の表・見送った FYI の台帳 | [`release-check.md`](release-check.md) |
| **リリース確認の線引き**（相談するか、AI が決めるか） | [`consultation.md`](consultation.md#リリース確認の線引き) |
| **相談の評価**（`evaluation` の欄と決まり） | [`consultation.md`](consultation.md#相談の評価) |
| **前の決め**（聞く前に探す所） | [`consultation.md`](consultation.md#前の決め) |
| 確認ページ（artifact）・作業机の行とダイアログ | [`screens/release-page.md`](screens/release-page.md) |

---

## Web モニタ（作業机＋表）

daemon の `GET /`（既定 `http://localhost:8787/`）は、人間と同意した並べ方 **D「作業机＋表」** の画面を出す。
左に**人間がすること**（作業机）、右に**全体の状況**（Issues）を並べる。

画面の説明は、欄ごとに 1 つのファイルに分けてある（一覧は [`screens/README.md`](./screens/README.md)）。
見た目の決まりは [`design-system.md`](./design-system.md)。

| 知りたいこと | ファイル |
|---|---|
| 並べ方・数字キー・ツールチップ・「時点」の印・データの読み方・色のトークン | [`screens/common.md`](./screens/common.md) |
| 上の帯（探す欄・Claude 使用量・残API） | [`screens/topbar.md`](./screens/topbar.md) |
| 作業机（次の 1 件とそのあと・読めないとき・答えたのに 🙋 が付いたまま・EPIC を AI に任せる流れ） | [`screens/desk.md`](./screens/desk.md) |
| Issues（列・絞り込み・EPIC ごとの進み具合・あとでやる） | [`screens/issues.md`](./screens/issues.md) |
| 下の帯（動作ログ・稼働バージョンと更新検知） | [`screens/footer.md`](./screens/footer.md) |
| 操作の反応・トースト・失敗の一覧・「AI に調べてもらう」・後ろで続ける操作 | [`screens/operations.md`](./screens/operations.md) |
| 現在地（artifact） | [`screens/current-status.md`](./screens/current-status.md) |

---

## 自律コントラクト

すべての `autopilot-*` プロンプトは [`autonomous-contract.md`](./autonomous-contract.md) に従う。要点:

- **対話的に人間へ質問しない**。判断が要れば bot で Issue/PR にコメントし `AUTOPILOT_HITL` で終了。
- 終了直前に `AUTOPILOT_RESULT_FILE` へ JSON を書き、pane に signal トークン（`AUTOPILOT_DONE` /
  `AUTOPILOT_HITL` / `AUTOPILOT_ERROR`）を出す。
- Project フィールドは直接書かない（意図は結果ファイルで伝え、daemon が書く＝単一ライター）。
- 冪等・再入可能。bot identity（`bin/bot-git` / `bin/bot-token`）で作業。
- 非対話権限で動く（権限プロンプトで止めない）。

---

## 使い方

- 作業場を作る・消す: [`worktree.md`](worktree.md)
- daemon を起動する・止める・HTTP の口（`GET /board` など）・CLI・テスト: [`daemon.md`](daemon.md)
- 遅いとき: [`github-api.md` の「tick が遅いとき」](github-api.md#tick-が遅いとき調べ方と対処)

## ファイル構成

| パス | 内容 |
|---|---|
| `docs/autopilot/README.md` | 本ドキュメント（機能全体の入口） |
| `docs/autopilot/` の `scheduling.md`・`hitl.md`・`epic.md`・`review.md`・`worker.md`・`github-api.md`・`worktree.md`・`daemon.md` | 話題ごとの説明（上の「話題ごとのファイル」） |
| `docs/autopilot/autonomous-contract.md` | プロンプト/Runner の契約 |
| `docs/autopilot/state-machine.md` | 状態遷移とトリガーの正準表（固着防止の不変条件） |
| `docs/autopilot/release-check.md` | リリース確認の流れ（回ごとの進め方・フォローアップの EPIC・develop へのマージ） |
| `docs/autopilot/consultation.md` | 人間への相談（線引き・評価の欄・前の決めの探し方） |
| `tools/autopilot/prompts/autopilot-*/` | 各フェーズのプロンプト |
| `bin/autopilot-worktree` | 軽量 worktree スクリプト |
| `bin/autopilot-push` | worker の push（Bot 名義。権限外パスを含む変更は断る） |
| `bin/autopilot-ask` | セッションの AI や人間が、worker と同じ形の質問を Bot 名義で Issue に書き、モニターの「答える」に出す（中身は `tools/autopilot/src/ask.js`） |
| `bin/lint-changed`, `tools/autopilot/src/lint-changed.js` | 変えたファイルだけの lint（全体は CI） |
| `tools/autopilot/src/contract.js` | 番兵/結果ファイルの検証（純粋） |
| `tools/autopilot/src/phases.js` | フェーズ↔プロンプト、結果→フィールド意図、watchdog 判断、ゲート解除、merge-progression、PR 投影、enroll/並び順、ディレクティブ、サニタイズ（純粋） |
| `tools/autopilot/src/epic-flow.js` | EPIC の流れの判断（review の Must の数→次の状態、自動マージの計画、決定待ちのまとめコメント）（純粋） |
| `tools/autopilot/src/epic-merge.js` | EPIC の流れの daemon 側の実行（topic への自動マージ・決定待ちの書き込み） |
| `tools/autopilot/src/scheduler.js` | 並列の計画（重さの推定・上限と空きメモリ・CPU）と優先度（Priority・EPIC からの継承・続きの作業か・並べ替え）（純粋） |
| `tools/autopilot/src/settings.js` | worker 設定（フェーズ別 model/effort・addDirs）+ スナップショット |
| `tools/autopilot/src/project.js` | GitHub Projects v2 + Issue/PR ラベル・Draft・sticky への gh ラッパ（非同期） |
| `tools/autopilot/src/runner.js` | runner + watchdog（端末は terminal.js） |
| `tools/autopilot/src/terminal.js` | worker の端末（herdr / tmux）の backend |
| `tools/autopilot/src/blocked.js` | blocked の画面の判定・AI の判定の読み取り・人間の答えの確認（純粋） |
| `tools/autopilot/src/blocked-handler.js` | 1 worker の blocked の扱い（答える・一時停止・待った時間） |
| `tools/autopilot/src/blocked-hub.js` | 止まっている worker の置き場と `/blocked` の HTTP |
| `tools/autopilot/src/http-guard.js` | HTTP の受け付けの守りの判断（Host / Origin の許可・合言葉の時間一定の照合。純粋関数） |
| `tools/autopilot/src/blocked-panel.js` | モニターの「止まっている worker」の欄 |
| `tools/autopilot/src/monitor-answers.js` | モニターで答える質問の置き場・`POST /answer`・`POST /questions`（`bin/autopilot-ask` の質問を載せる）・`POST /delegate`（AI に任せる・指示つき）と `GET /delegate/findings` の受け口・Issue への記録と 🙋 の解除・worker への受け渡し |
| `tools/autopilot/src/monitor-flow.js`・`monitor-flow-view.js` | モニターの「EPIC の流れ」の判断（純粋）と見た目（[`screens/epic-flow.md`](screens/epic-flow.md)） |
| `tools/autopilot/src/finished.js`・`finished-io.js`・`monitor-finished.js` | マージしたものが本番に出たかの判断（純粋）・GitHub の読み取りと記録・画面の言葉（純粋）（[`screens/epic-flow.md`](screens/epic-flow.md#マージから本番まで)） |
| `tools/autopilot/src/epic-design-gate.js` | 設計がまだの EPIC（合意の行が無い）を、モニターから始めさせない判断（純粋） |
| `tools/autopilot/src/monitor-actions.js` | モニターの操作（POST）の失敗の記録（`GET /board` の `actions.failures`・再起動しても残す・片づける）と、`?async=1` の時間のかかる操作を 202 で先に返して後ろで続ける仕組み（`actions.jobs`）・#2873 |
| `tools/autopilot/src/monitor-failures.js` | 失敗の一覧と「AI に調べてもらう」の判断の純粋関数（ログの行の選び方・ページだけの失敗・合わせ方・依頼文）・#2875 |
| `tools/autopilot/src/monitor-ops.js` | モニターの操作の一覧（`MONITOR_OPERATIONS`）と、押したらすぐ反応してトーストで知らせる部品（`runOp`）の判断の純粋関数（鍵・URL・後ろの処理の突き合わせ・「処理中」の札）・#2874 |
| `tools/autopilot/src/release-check.js` | リリース確認の判断（入る条件・目印・どちらの段か・観点の解析・結果のコメント・sub-issue の計画。純粋） |
| `tools/autopilot/src/release-check-http.js` | リリース確認の daemon 側（入る意図の適用・`GET /release-check`・`POST /release-check/review`・プレビューと確認ページの URL を覚える・確認ページの答えを結果のコメントにする） |
| `tools/autopilot/src/epic-verify.js`・`tools/autopilot/bin/epic-verify` | 合意した受け入れ基準を試作で検証する道具と、結果の無い EPIC を分解の前で止める検査（手順は `.claude/skills/epic-design/verify.md`） |
| `tools/autopilot/src/epic-story.js`・`tools/autopilot/bin/epic-story` | EPIC の本文のストーリーの検査・書き込みと、子からたどれるかの確かめ（[`epic-story.md`](epic-story.md)） |
| `tools/autopilot/src/release-page.js` | リリース確認の確認ページ（artifact）のデータの下書き・描画・答えの読み取り・URL の状態（純粋） |
| `tools/autopilot/src/release-approve.js`・`release-approve-io.js`・`release-left.js`・`tools/autopilot/bin/release-plan` | 「認める」と［まだ出さない］（#6080）。判断（純粋）・版合わせと理由の受け口・残った気になる所をフォローアップへ移す・代わりの案を書く道具 |
| `tools/autopilot/src/release-view.js`・`release-view-http.js`・`release-shots-io.js`・`monitor-release-view.js`・`tools/autopilot/bin/release-shots` | モニターの中で開く確認の画面（合意した絵といまの画面を並べる・#6075）。判断（純粋）・HTTP の口・絵の置き場・窓の見た目・撮った画面を置く道具 |
| `tools/autopilot/src/release-marks.js` | 確認の画面で絵に付けた印の検査・場所の言葉・コメントの行（純粋） |
| `tools/autopilot/src/release-version.js`・`release-version-io.js`・`bin/release-related` | 確認のあいだに版が変わったとき、どの観点を見直すか（純粋）・git での比べと、見た版の覚え・手順書から使う道具 |
| `tools/autopilot/src/release-reply.js`・`release-reply-io.js`・`bin/release-reply` | 確認の画面の［気になる］と気づきへの、AI の返事（そろったか・やりとり・もう一度出す観点） |
| `tools/autopilot/src/release-turn.js`・`release-draft.js`・`release-draft-io.js`・`release-review-http.js` | 確認の画面の答え。だれの番か（純粋）・書きかけ（純粋）・書きかけの置き場と保存の口・答えを受ける口 |
| `tools/autopilot/src/release-timing.js`・`tools/autopilot/src/release-timing-io.js`・`tools/autopilot/bin/release-timing.js` | リリース確認の人間の回にかかった時間の記録・めやす・EPIC ごとの表（公開の Issue には書かない） |
| `tools/autopilot/templates/release-check/` | 確認ページのテンプレート（`template.html`。形の正） |
| `tools/autopilot/bin/release-page-render.js` | トラッカーのコメント → 確認ページのデータの下書き（評価の無い相談・決定待ちがあれば止まる。`--evaluations` で決定待ちの評価を補う）、下書き → HTML |
| `tools/autopilot/bin/release-page-answer.js` | 確認ページで送られた答え（db の文書）→ トラッカーの結果のコメント（Bot） |
| `tools/autopilot/src/api-ledger.js` | API の呼び出しの記録の判断（gh の引数の書きかえ・応答の頭の読み取り・記録の 1 行・集計・モニターの表。純粋） |
| `tools/autopilot/src/api-ledger-io.js` | API の呼び出しの記録の I/O（gh を走らせて追記・呼び出し元の文脈 `withApiScope`・`GET /api-usage` の読み取り） |
| `tools/autopilot/src/daemon.js` | 常駐 daemon（ポーリング・ディスパッチ・HTTP 制御・認証ヘルスチェック・俯瞰ボード） |
| `tools/autopilot/src/monitor.js` | Web モニタ（作業机＋表・自己完結 HTML） |
| `tools/autopilot/src/icon-data.js` | モニターのアイコン（favicon・見出し）の data URI。`tools/autopilot/assets/make-icon.py` が作る |
| `tools/autopilot/assets/` | アイコンの元（`autopilot-icon-512.png`）と作り方（`make-icon.py`） |
| `tools/autopilot/src/human-action.js` | 「作業机」で人間がすること（確かめる / 答える / 返事 / 分解 / 人間の作業 / 人間の番ではない）と、動詞のボタン・「押すと」・状態の一文、`#N` のリンク（純粋）。ページへ `fn.toString()` で埋め込む |
| `tools/autopilot/src/monitor-desk.js` | 作業机の「次の 1 件」と「そのあと」の判断の純粋関数（順・数・札・いつ出るか・読めないときの文）。ページへ `fn.toString()` で埋め込む |
| `tools/autopilot/src/screen-sort.js` / `screen-sort-io.js` | 小さな PR の画面の確認の分けの判断 / PR への目印と、板への重ね方 |
| `tools/autopilot/src/screen-switch-io.js` | 「PR を見る」の行を、人間が画面の確認に替える口（`POST /screen-check/switch`） |
| `tools/autopilot/src/screen-view.js` / `screen-view-http.js` | 小さな PR の確認の画面に並べる前とあとの画面の判断 / 画面のデータと `POST /screen-check/open` |
| `tools/autopilot/src/screen-approve.js` / `screen-approve-io.js` / `screen-fix-io.js` | 小さな PR の「認める」と［まだ出さない］の判断（#6120） / 確かめと受け口 / CI の失敗とコンフリクトの直しの始め方 |
| `tools/autopilot/src/monitor-desk-view.js` | 作業机の見た目（monitor.js に差しこむ CSS とスクリプトの断片） |
| `tools/autopilot/src/monitor-split.js` | 作業机と Issues の仕切りの幅（割合のはみ出しの抑え・左端で閉じる判定・キー）と見出しの「時点」の文（純粋）。ページへ `fn.toString()` で埋め込む |
| `tools/autopilot/src/monitor-inbox.js` | モニターの判断の純粋関数（意味の色・作業机・人間待ちの札とまとまり・Issues の行・答えの組み立て・数字キー）。ページへ `fn.toString()` で埋め込む |
| `tools/autopilot/src/epic-summary.js` | EPIC ごとのまとめ・次の確認の見込み・現在地の材料・モニタの EPIC 欄の HTML（純粋） |
| `tools/autopilot/src/current-status.js` | 現在地の job の結果の解釈・テンプレートの下書きと描画（純粋） |
| `tools/autopilot/src/current-status-job.js` | 現在地の job の起動と状態ファイル（URL・最終更新・改善メモ） |
| `tools/autopilot/templates/current-status/` | 現在地のテンプレート（`template.html`）と改善メモの置き場（`IMPROVEMENTS.md`） |
| `tools/autopilot/bin/current-status-render.js` | 材料 → 下書き、下書き → HTML |
| `tools/autopilot/src/release-answer-job.js` / `prompts/autopilot-release-answer.md` | 確認ページの答えをすぐ読んで Issue に書く job（#5614） |
| `tools/autopilot/src/talk.js`・`talk-io.js`・`talk-sort-job.js`・`talk-tools.js`・`talk-public.js`・`talk-make.js`・`talk-similar.js`・`talk-add.js`・`talk-task.js`・`talk-task-io.js`・`talk-host.js`・`talk-split.js`・`talk-propose.js` / `prompts/autopilot-talk-sort.md`・`prompts/autopilot-talk-propose.md` | 人間が話したことの置き場と、行き先を見分ける読むだけの worker・公開される文を確かめて EPIC か小さなタスクを作る・似た EPIC に足す・定期タスクを作る画面を開く・ホストの Claude に貼る文を出す所（[`talk.md`](talk.md)） |
| `tools/autopilot/src/talk-fix.js`・`talk-fix-io.js` | 作業の所で頼まれたことを、作っている AI が作業の切れ目で直す（[`talk.md`](talk.md) の「頼んだことを、切れ目で直す」） |
| `tools/autopilot/src/small-epic.js` | 小さなタスクを EPIC にする・別の小さなタスクにする（[`talk.md`](talk.md) の「小さなタスクのストーリーを変える頼み」） |
| `tools/autopilot/src/epic-return.js`・`epic-return-io.js`・`epic-return-write.js`・`talk-way.js`・`talk-summary.js` | 合意を変える頼みで、作っている途中の EPIC を設計に戻す・あとの EPIC に入れる（[`talk.md`](talk.md) の「合意を変える頼み」） |
| `tools/autopilot/src/monitor-work.js`・`talk-work.js`・`talk-work-io.js`・`monitor-work-view.js` | EPIC・小さなタスクの所で、作業を止めずに聞く・頼む（[`talk.md`](talk.md) の「作業の所で聞く・頼む」） |
| `tools/autopilot/src/design.js`・`design-io.js` / `prompts/autopilot-design.md` | モニターから頼む EPIC の設計の段と番・記録・worker（#6126） |
| `tools/autopilot/src/design-verify.js`・`design-verify-io.js`・`design-check.js` / `prompts/autopilot-design-scenes.md` | 設計の検証の区切り・合意した内容・変わる所の判断（純粋） / ファイルの置き場と流し方 / 案と結果の欄の検査（純粋） / 場面だけを書く別の worker（#6131） |
| `tools/autopilot/src/design-handoff.js`・`design-handoff-io.js` | 検証に合格した設計を autopilot に渡す判断（純粋。公開しないこと・食い違い・書く本文） / GitHub への書きこみ（#6136） |
| `tools/autopilot/src/design-host.js`・`design-host-io.js` | 相談のページからホストへの頼みの判断と指示書の文（純粋） / 指示書と結果のファイルの受け渡し（#6139） |
| `tools/autopilot/src/design-back.js` | 設計を前の答えまで戻す・やめる・閉じられて休む・止まった回数の判断（純粋・#6137） |
| `tools/autopilot/src/design-answer.js`・`design-page.js`・`frame-page.js` | 相談の答えの判断（純粋）・枠の中のページの HTML（純粋）・枠の守り（#6128） |
| `tools/autopilot/prompts/autopilot-current-status.md` | 現在地を作る worker のプロンプト |
| `tools/autopilot/src/usage.js` | usage ファイルから Claude 使用率（session/weekly）を読む純粋関数 |
| `tools/autopilot/bin/usage-statusline.sh` | worker の status line。stdin JSON の `rate_limits` を usage ファイルへ書き出す |
| `tools/autopilot/bin/cleanup-leftovers` | worker が終わる前に、自分の worktree に残した dev server・ブラウザを止める（判定は `phases.js` の `selectLeftoversToStop`） |
| `tools/autopilot/bin/consult-check` | 人間に出す相談に AI の評価がそろっているかを、出す前に確かめる（[`consultation.md`](consultation.md)。判断は `tools/autopilot/src/consultation.js`） |
| `tools/autopilot/bin/shared-browser` | 画面の確かめのブラウザを、コンテナで 1 つだけ動かす番人（ふだんは自動で起動。`status` で使っている人と画面の数） |
| `tools/autopilot/bin/dev-server` | 手元の dev server を、コンテナで 1 つだけ・最長 15 分で動かす（`start` / `stop` / `status`。判断は `dev-server.js`、番人は `dev-server-io.js`） |
| `tools/autopilot/bin/preview-status` | PR のプレビューができているかを 1 行の JSON で出す（画面の確かめ・リリース確認の観点を書く前に使う。`--wait <分>` で CI が作り終えるまで待つ。判断は `epic-pr.js` の `previewStatus`） |
| `tools/autopilot/bin/release-verify-blocked` | リリース確認の AI の回でプレビューが無くて 🙋 で返す前に、トラッカーへ理由と次にすることを 1 回だけ書く（Bot。判断は `release-check.js` の `planReleaseVerifyBlockedPost`） |
| `tools/autopilot/src/cli.js`, `bin/autopilot` | CLI（単発フェーズ + `daemon` サブコマンド） |
| `tools/autopilot/test/` | unit テスト（状態遷移網羅 `state-machine.test.js` を含む） |
| `.claude/skills/autopilot/` | 総合サポートスキル（初期化インタビュー→`tmp/autopilot_up.sh` 生成・enroll ショートカット・運用支援。`init autopilot` / `autopilot開始` / `go autopilot` 等で起動） |
| `.claude/skills/check-autopilot/` | モニタのショートカットに対応する診断・復旧支援スキル |
| `.claude/skills/takeover-worker/` | worker を止めてセッションで引き取り、人間のレビュー待ち（Review・🙋）まで進めるスキル |

---

## 認証

コミット/PR/Project 操作は GitHub App bot **`smalruby3-editor-bot`** 名義で行う
（`bin/bot-git` / `bin/bot-gh ...`）。詳細は
[`docs/github-app-bot/README.md`](../github-app-bot/README.md)。

**worker には人間の個人のトークンを渡さない**（脅威 T6）。daemon は読み取りに個人のトークン
（`AUTOPILOT_READ_TOKEN` / `GH_TOKEN`）を使うが、worker（子の claude）は書きこみも読み取りも `bin/bot-gh`
（Bot のトークン）で足りる。worker は公開リポジトリの文を読んで動くので、操られたときに人間の権限
（private のリポジトリなど）へ届かないようにする。

- runner は worker を起こすとき、端末へ渡す環境から `GH_TOKEN`・`GITHUB_TOKEN`・`AUTOPILOT_READ_TOKEN` を落とし、
  起動の行を `env -u GH_TOKEN -u GITHUB_TOKEN -u AUTOPILOT_READ_TOKEN <claude ...>` で包む（tmux / herdr の server が
  daemon の環境を受け継いでいても、pane には入らない）。判断は `phases.js` の `workerLaunchEnv` / `workerLaunchCommand`。
- プロンプトの gh はすべて `bin/bot-gh`。素の `gh` を書かない（個人のトークンが無いので失敗するか、
  gh の保存済みの認証で人間の名義になる）。`tools/autopilot/bin/preview-status` も中で `bin/bot-gh` を使う。
- これで守れるのは「worker がうっかり個人のトークンを使わない」ところまで。worker は root で動くので、daemon の
  `/proc/<pid>/environ` などからは読める。そこで、コンテナの `GH_TOKEN` そのものを**公開リポジトリを読むだけの PAT**にし、
  `~/.config/gh` もマウントしない（`.devcontainer/README.md`）。読まれても、公開の情報しか読めない。
- コンテナの中は取られる前提で扱う（`.claude/rules/host-handoff.md` の「方針」）。外への規則はコンテナの外のプロキシにあるので worker には消せないが、
  許可した宛先を使って中のデータを持ち出すことは許容し、鍵・トークンは事後にローテーションする。

---

## 運用上の注意（実地で得た知見）

- **worktree のプロンプト可用性**: `autopilot-*` プロンプトが対象ブランチに存在する必要がある（develop に
  マージ済みなら worktree でも解決可能）。
- **非対話権限**: runner は権限プロンプトで止まらない設定（許可ツール指定など）で claude を起動する。

---

## ライセンス

autopilot のツール群（`tools/autopilot/**`）と autopilot プロンプト（`tools/autopilot/prompts/autopilot-*/**`）、
autopilot が使うコマンド（`bin/autopilot-worktree` / `bin/autopilot-push` / `bin/autopilot-ask` / `bin/bot-token` / `bin/bot-git`）は、
リポジトリ全体の AGPL-3.0 ではなく **MIT ライセンス**とする。詳細は `tools/autopilot/LICENSE` を参照。
