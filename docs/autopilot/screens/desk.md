# 作業机（`desk`）

人間がすることを集めた左の欄。答えが要る質問・止まっている worker・学び・人間待ちを、上から順に出す。

- **部品**: `monitor.js`・`monitor-inbox.js`・`human-action.js`・`blocked-panel.js`（`tools/autopilot/src/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md)の「『作業机』は人間がすることで分ける」
- **ほかの所に書いてあること**（まだ移していない）: [質問に答える](../README.md#モニターで答える質問選択肢推奨)・[頼まれたことをする](../README.md#モニターで頼まれる-手伝ってほしい人間のサポート--セッションで一緒に)・[「AI に任せる」と「AI に直してもらう」](../README.md#モニターのai-に任せる人間待ちを-autopilot-に渡す)

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 答えが要る | worker の質問があるとき | 欄 `inbox-questions`・質問 `inbox-question`・前の決め `inbox-question-earlier` |
| 質問のボタン | 「AI に任せる（推奨 X で進める）」/「選んだ答えで進める」/「メモだけ保存」 | `inbox-answer-recommended`・`inbox-answer-chosen`・`inbox-answer-save` |
| 止まっている worker | worker が入力を待っているとき | `blocked-panel` |
| 学び・確かめてほしい | 学びの PR を作る / マージする番のとき | 欄 `inbox-learnings`・行 `inbox-learning` |
| 人間待ち | 人間がすることがあるとき | 全体 `inbox-waits`・見出し `inbox-foryou-head`・することごとの欄 `inbox-section`（`data-kind`） |
| 人間待ちの行 | — | 行 `inbox-wait`（`data-issue`・`data-kind`。EPIC は `data-epic-phase`、答えたのに 🙋 が付いたままは `data-reminder="1"`）・題名 `inbox-wait-title`・番号の行 `inbox-wait-meta` |
| 行のボタン | 行の中で「これを行います」と確かめる | `inbox-action` → `inbox-confirm`（`inbox-confirm-do` / `inbox-confirm-cancel`） |
| 行の 2 つ目のボタン | 確認ページのあるリリース確認の「答えを AI に渡す」。押すとすぐ送る | `inbox-secondary` |
| 人間の作業を AI に渡す確かめ | ⋯ の「AI に始めてもらう」を押したとき | `inbox-handover-confirm`（`inbox-handover-do` / `inbox-handover-cancel`） |
| マージの確かめの結果 | 「GitHub で Approve してマージする」の確かめのあと | 通らない理由 `inbox-merge-refused`・確かめた commit `inbox-merge-sha` |
| 「人間の番ではない」 | たたんである | `inbox-idle` |
| 「AI に始めてもらえる（Backlog）」 | たたんである | `inbox-backlog-start` |
| 開け閉め・閉じた帯・仕切り | 下の「[「作業机」の開け閉めと仕切り](#作業机の開け閉めと仕切り)」 | `inbox-toggle`・`inbox-rail`・`desk-split` |

## することごとの欄

（`human-action.js` の `forYouModel` / `humanAction`）

人間待ちを、人間がすることで分ける。
順は 確かめる → 答える → ゴーサインを出す → 分解を始めるか決める → 人間の作業、欄の中は優先度（P0→P3）→ 番号順。
見出しは「することがある · N」と内訳。人間の番ではないもの（🚀 after-release・⏳ 待ち・AI が作業中・子を進めている EPIC）は
数えず、最後に「人間の番ではない」としてたたむ。決まりの理由は [`design-system.md`](../design-system.md) の
「『作業机』は人間がすることで分ける」。

| 状態 | すること | ボタン | 押すと |
|---|---|---|---|
| 🧭 EPIC の最後の確認（Release Check・子が全部済んだ）で topic → develop の PR が develop とコンフリクト | 確かめる | コンフリクトを解消してもらう | `POST /resolve-conflict`。EPIC の PR は直接 push せず、develop を topic に取り込む PR を作って解く（`resolveEpicTopicConflict` → `runTopicSync`。CI が通れば daemon が topic にマージする）。🙋 と Status はそのまま。済めば行は確認のボタンに戻る。まとめの PR が板に載っていない（本文が `Refs #<EPIC>`）ときも、develop 宛ての open な PR から探す。自律で進んでいる途中の EPIC は AI の番なのでボタンにしない |
| 🧭 EPIC で Release Check（最後の確認） | 確かめる | 確認ページを開く | プレビュー / topic → develop の PR と「確認の結果を書く」のダイアログを開く（確認ページの artifact ができるまでのあいだ）。子に答え待ちの質問があれば一文で示す（子は「答えが要る」の欄に出る） |
| 🧭 EPIC で子が全部済んだ（Release Check の前） | 確かめる | プレビューで確かめる | プレビュー / topic → develop の PR を開く |
| Review / DoD（ほか 🙋 付き）で OPEN の PR が base とコンフリクト（`mergeable=CONFLICTING`・worker なし） | 確かめる | コンフリクトを解消してもらう | `POST /resolve-conflict`。AI が base を取り込んで解消し push する。🙋 と Status はそのまま（済めば daemon が `mergeable` を直し、行はもとのボタン（Review / DoD なら「PR を見る」）に戻る）。分解済み EPIC の途中の相談の子がこの状態なら、EPIC の行も同じボタン |
| 答えたのに 🙋 が付いたまま（最後に 🙋 が付いたあとに人間のコメント・レビューがあり、Issue と PR の両方に 🙋 が残る。`hitlAnswered`） | ゴーサイン | 🙋 を外して再開する | 一文は「答えたあと 🙋 が付いたまま — 外すと再開します」。🙋 を外す（`POST /delegate`）。外せない item（`delegate.ok=false`）は「答えを見る」で答えた場所を開く。下の「[答えたのに 🙋 が付いたまま](#答えたのに--が付いたまま)」 |
| Review / DoD（PR あり） | 確かめる | PR を見る | PR を開く。OK なら 🙋 を外すと AI が先へ進む |
| Blocked | 確かめる | Issue を見る | Issue を開く |
| モニターの質問（worker・`bin/autopilot-ask`。Status・⏳ によらない）・相談中（Discussing / 🔬 spike） | 答える | 答える | 質問の欄を開く / Issue を開く |
| Sprint Backlog + 🙋（Issue） | ゴーサイン | 実装を始めてもらう | 🙋 を外す（`POST /delegate`）。AI が実装して PR を作る |
| 🧭 EPIC で、子に Sprint Backlog + 🙋 がある（任せる前） | ゴーサイン（EPIC にまとめる） | この EPIC を AI に任せる | 子 N 件の 🙋 を外す（子ごとに `POST /delegate`）。AI が順に実装して topic にマージし、最後の確認だけ返す。子の行は重ねない |
| 🧭 EPIC で、子が答え・確認を待つ（途中の相談） | 答える / 確かめる | 子のボタン（答える・Issue を見る など） | 子の質問の欄・Issue を開く。子の行は重ねない |
| 🧭 EPIC で、子を AI が進めている（自律で進行中） | 人間の番ではない | なし | — 進み具合と「決定待ち n 件（最後にまとめて確認）」を一文に出す |
| Awaiting Continuation | ゴーサイン | 続きを始めてもらう | 🙋 を外す |
| In Progress / Decomposing + 🙋（EPIC・分解案の確認待ち） | ゴーサイン | 分解案で進める | 🙋 を外す（`POST /delegate`）。AI が分解案のとおりに sub-issue を作る。「⋯」に「📄 分解案を開く」（分解案のコメントのある Issue）。🧭 tracker に見えても分解済みとは見ない。Issues の行の札は「分解案の確認」（人間の番） |
| Backlog + 🙋（EPIC・未分解） | 分解を始めるか決める | 分解を始めてもらう | Sprint Backlog へ動かす（`POST /delegate`）。札は「分解待ち」（人間の番ではない。人間が時機を決めるまで寝かせておく） |
| Kind=Task + 🙋（どの Status でも） | 人間の作業 | Issue を開く | Issue を開く。Bot のコメントを読み、質問があればコメントで答え、よければ GitHub で 🙋 を外す（やめるなら閉じる）。行に AI に渡すボタンは出さない |
| Backlog + 🙋（Issue） | 人間の作業 | Issue を開く | Issue を開く（閉じない）。済んだら GitHub で閉じる。AI に渡すなら ⋯ の「AI に始めてもらう」（行の中で確かめる） |
| Backlog・🙋 なし（Issue。triage が「いまは進めない」と置いた） | 人間の番ではない（たたんだ「AI に始めてもらえる（Backlog）」） | AI に始めてもらう | Sprint Backlog へ動かす（`POST /delegate`）。AI が実装して PR を作る。件数には入れない |

行は 優先度・題・`#番号`・状態の一文（EPIC の子には札「EPIC #N」）・「押すと: …」・動詞のボタン・「⋯」。
ボタンを押すと行の中で「これを行います: …」と確かめ、「行う」で初めて行う。前の「AI に任せる」「AI に直してもらう」
「確認の結果を書く」は「⋯」のメニューに残す。一文・「押すと」の `#N` は別タブで開くリンク。
`GET /board` の `waitReason`（`humanWaitReason`）も同じ分け方（`continue` / `epic` / `go` / `decompose` / `hand`）にそろえた。

## 答えたのに 🙋 が付いたまま

（#2719）

ゲートは 🙋 を外したときだけ開く（I2）ので、人間がコメントや Request changes で
答えても 🙋 を外し忘れると、AI は動かない。そこで daemon はボードを作るときに、🙋 の付いた item（終端・Icebox・分解済み EPIC・
人間の作業の Backlog を除く）の Issue と open PR の timeline（直近 30 件）を 1 回の GraphQL で読み（`project.getHitlActivity`・
ボードのトークン）、**最後に 🙋 が付いたあとに人間（author が User）のコメントかレビュー（Request changes・コメント・承認）があり、
Issue と PR の両方に 🙋 が残っている**ときだけ、ボードの item に `hitlAnswered`（`{at, kind, face, url, state}`）を載せる
（判定は `phases.js` の `hitlAnsweredAfter`）。片方の面を外していれば解除なので出さない。🙋 を付けた時刻が timeline に
見つからないときも出さない。モニターは行に「答えたあと 🙋 が付いたまま — 外すと再開します」と出し、ボタン「🙋 を外して再開する」
を付ける（行に `data-reminder="1"`）。**自動では外さない**（人間が押したときだけ外す）。

## EPIC を AI に任せる流れ

（`humanAction` の `epicPhase`・#2475）

分解済みの EPIC は、ボードの値（子の Status・AI Status・🙋・
Release Check・決定待ちの件数 = `epicGroups` の `pendingDecisions`）だけで「いま」を 1 つに決め、「作業机」の EPIC の行に出す。

1. **任せる前**（`before-delegate`）: 🙋 の付いた子（Sprint Backlog）が残る。人間は「この EPIC を AI に任せる」を 1 回押す
   （確かめてから、子ごとに `POST /delegate` で 🙋 を外す）。
2. **自律で進行中**（`autonomous`）: AI が子を順に実装し、topic 宛ての PR を自分でマージする。人間の番ではないので数えない。
   途中で AI が決めたことは「決定待ち」にためて、最後にまとめて確かめる。
   子に**入れ子の EPIC**（Kind=EPIC の子）があり、その行が人間の番（リリース確認・質問など）なら、親の行は人間の番の欄に
   出さず（同じ番を 2 回出さない）、一文で「#N（入れ子の EPIC）のリリース確認」のように示す。残りがそれと人間の作業だけなら
   「AI が進めています」と言わない。「topic に自動でマージ」は、topic があると分かるとき（EPIC の topic → develop の PR か、topic 宛ての子の PR）だけ書く。
3. **途中の相談**（`consult`）: 途中で人間に返すのは 2 種類だけ — 方針が 3 案以上に分かれた（`diverge`。子の質問に答える）と、
   環境の問題で止まった（`environment`。Blocked の理由を確かめる）。EPIC の行に子の番号とボタンを出す。
4. **最後の確認**（`final-check`）: 子が全部 topic に入ると Release Check になる。「確認ページを開く」で確かめて答える
   （確認ページの artifact ができるまでは「確認の結果を書く」のダイアログ）。develop へのマージは人間。

![EPIC の「いま」（ライト・人間の番ではない欄の自律で進行中の EPIC）](../screenshots/monitor-for-you-epic-light.png)
![EPIC の「いま」（ダーク）](../screenshots/monitor-for-you-epic-dark.png)
![EPIC の「いま」（スマホの幅）](../screenshots/monitor-for-you-epic-phone.png)

![作業机（ライト・確かめの表示）](../screenshots/monitor-for-you-light.png)
![作業机（ダーク）](../screenshots/monitor-for-you-dark.png)
![作業机（スマホの幅）](../screenshots/monitor-for-you-phone.png)

## 「作業机」の開け閉めと仕切り

（幅 900px 以上）

見出しの左のサイドバーの印か `[` キーで閉じると、細い帯（44px）に
なり、机のアイコンと答え・学び・人間待ちの件数を縦に残す（帯のどこを押しても開く）。数字キー `1` でも開く。
左右のあいだの**仕切り**（`data-testid="desk-split"`）をドラッグすると作業机の幅が変わり、ダブルクリックで既定の幅
（9 : 16）に戻る。左端から 160px 以内まで引くと閉じ、閉じた帯を押すと閉じる前の幅で開く。仕切りにフォーカスがあるときは
← → で 16px、Enter で開け閉め、Home で既定の幅。左は 300px、右は 420px より狭くならない。開け閉めは
`localStorage` の `autopilot:inboxOpen`、幅（作業机の割合）は `autopilot:deskWidth` に覚える。900px 未満（タブ）では出さない。

![仕切りのドラッグ](../screenshots/monitor-desk-dragging.png)
![左端まで引いて閉じた帯](../screenshots/monitor-desk-closed.png)

## 「AI に任せる」

（虹色の輪のボタン）

人間待ちの行では「⋯」のメニューから `POST /delegate`（[モニターの「AI に任せる」](../README.md#モニターのai-に任せる人間待ちを-autopilot-に渡す)）。
Review / DoD で押すと差し戻し（address-review）に進むので、そのときの文言は **「AI に直してもらう」**。
こちらは押すとダイアログを開き、bot の指摘を見ながら直してほしいことを書いて送る（[「AI に直してもらう」で
指摘を見て指示を書く](../README.md#ai-に直してもらうで指摘を見て指示を書くreview--dod)）。
`humanWait[].delegate.ok=false` の行にはボタンを出さない（理由は行の title）。失敗はトーストに出す。
質問では **「AI に任せる（推奨 X で進める）」** で、全部の問いに AI の推奨があるときだけ出し、推奨の選択肢を
`POST /answer`（`proceed:true`）で送る。ほかに「選んだ答えで進める」「メモだけ保存」（`proceed:false`）。
メモを書いている途中は 5 秒ごとの描き直しを止める。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
