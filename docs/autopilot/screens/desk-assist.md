# 頼まれたことをする（`desk-assist`）

作業机の、札「🤝 人間の手が要る」などの行。worker が自分だけでは進められないことを人間に頼む。

- **部品**: `src/monitor.js`・`src/monitor-inbox.js`・`src/monitor-assist.js`（`tools/autopilot/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md) の「🤝 手伝ってほしい」

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 行 | 頼みがあるとき。「次の 1 件」のときだけ中身を開く | `inbox-assist`（`data-issue`・`data-assist-kind`）・札 `desk-tag` |
| 先に進めたこと・頼みの中身 | 「先に進めたこと」は worker が `aheadDone` を書いたとき | `inbox-assist-ahead`・`inbox-assist-detail` |
| 済んだ | 行の中で「これを行います」と確かめる | `inbox-assist-done` → `inbox-assist-confirm`（`inbox-assist-do` / `inbox-assist-cancel`） |
| AI のおすすめで進めて | worker が `fallback` を書いたとき。同じ確かめが出る | `inbox-assist-fallback` |
| セッションで一緒にやる・（ホストの案内の）引き継ぎの文の全部を見る | 渡す文をその場に見せる | `inbox-assist-session`・`inbox-assist-host` → `inbox-assist-handoff`（`inbox-assist-copy` / `inbox-assist-close`） |

## 頼みの種類と、済んだあと

worker が自分だけでは進められないもの（Google Cloud のコンソールの操作・ログイン・権限の付与、セッションの AI と
一緒に調べる・人間のログインを借りて確かめる）は、ただ止まらずに**頼み**として返す（`signal=hitl` + `hitlKind:"assist"` + `assist`。
形は `autonomous-contract.md` §2.3.1）。頼む前に、AI のおすすめで進められる部分は先に進め（`aheadDone`）、残りだけを頼む。

- 状態は増やさない。Status は Blocked + 🙋（いまの人間待ちと同じ）。新しい AI Status も、GitHub Projects の選択肢を足す作業も要らない。
- daemon は頼みを質問の置き場に 1 問の質問（ID `assist`）として載せ、Issue に質問と同じマーカーのコメント（「🤝 autopilot から手伝いの頼み」）で書く。
- モニターの作業机の 1 列に、ほかの行と同じ順で出る。行に、何を頼んでいるか・見積もり・誰向け（人間 / セッション）、
  「先に進めたこと」を出し、「次の 1 件」のときだけ頼みの中身（してほしいこと・確かめ方・済んだら）を開く。
  - **済んだ**（人間の手が要る・黄土の札）: 行の中で「これを行います」と確かめてから、済んだことを Issue に書き、🙋 を外す。
    次の worker は `AUTOPILOT_ANSWERS_FILE` で「人間が頼みを済ませました」を受け取り、済んでいるかを確かめてから続きを進める。
  - **セッションで一緒にやる**（セッションで一緒に・青緑の札）: GitHub に何も書かず、引き継ぎの文（Issue・頼み・ここまで・してほしいこと・
    確かめ方・autopilot に戻す方法）を行の中に見せ、「コピーする」で写す。Claude のセッションに貼ると、セッションの AI が
    `.claude/rules/human-wait.md` の「セッションで作業するとき」の形（In Progress・AI Status 空・🙋 を外す）で引き取り、
    済んだら Sprint Backlog・🙋 なしに戻して autopilot に返す。
  - **✨ AI のおすすめで進めて**（worker が `fallback` を書いたときだけ）: 頼みを取り下げ、代わりの案を答えとして渡して 🙋 を外す。
  - **ホストへの頼み**（`kind:"host"`・#4239）: 行は「🖥 ホストですること」で出て、中身とボタンは[手順の案内](host-guide.md)の中にある。 コンテナだけではやらないほうがよい作業を、
    指示書（`notes/host-handoff/<名前>/INSTRUCTIONS.md`）でホストの Claude に頼む。Issue のコメントに指示書のパスと sha256 が出る。
    貼る 1 行か、引き継ぎの文の全部（sha256 を照らす・指示書の全文と行うコマンドを先に人間に見せる）をコピーしてホストの Claude に貼り、
    ホストで `RESULT.md` ができたら「済んだ」を押す。それまでその Issue は止まる。手順の正は `.claude/rules/host-handoff.md` の「autopilot の worker から頼む」。
- 判断は `contract.js`（`validateAssist`）・`phases.js`（`assistToQuestions` / `renderAssistComment` / `assistAnswerLines`）・
  `monitor-inbox.js`（`inboxModel` の `assists`）・`monitor-assist.js`（札と引き継ぎの文）。見た目は `design-system.md` の「🤝 手伝ってほしい」。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
