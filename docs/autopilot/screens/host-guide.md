# ホストですること（`host-guide`）

ホストの手が要るもの（外の人の文で止まった・ホストへの頼み・workflow のファイルの push・人間の作業の、ホストがする予定）で、人間が何をするかを 1 つの画面で順番に見せる窓。
作業机の札「🖥 ホストですること」の行の［手順を見て進める］で開く。

- **部品**: `host-turn.js`（だれの番かの判断）・`host-turn-http.js`（GitHub の読み取りと `POST /host-turn/check`）・`monitor-host.js`（手順の判断）・
  `monitor-host-view.js`（見た目）（`tools/autopilot/src/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md) の「ホストですることの手順の案内」
- **画像**: `monitor-host-guide-light.png`・`monitor-host-guide-dark.png`・`monitor-host-guide-phone.png`・`monitor-host-guide-done.png`・
  `monitor-host-guide-ask.png`・`monitor-host-working.png`（[`../screenshots/`](../screenshots/README.md)）

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid など |
|---|---|---|
| 窓 | 止まった理由・番号と題名・手順・このあと | `host-guide` |
| 1 原文を読む | だれが・どこに書いたか（文は出さない）。［PR #N を GitHub で開く］で GitHub を開き、済みにする | `data-step="read"`・`hg-read` |
| 2 続けるかを決める | ［続けない（Issue を閉じに行く）］は Issue を開くだけ。閉じるのは人間 | `data-step="decide"`・`hg-stop` |
| 3 してほしいことを、自分の言葉で書く | ［コピーして、#N のコメント欄を開く］は、書いたとおりの文をコピーして GitHub のコメント欄を開くだけ。送るのは人間。空では押せない | `data-step="write"`・`host-note`・`hg-example`・`hg-comment`・`hg-check` |
| 送ったコメント | 3 が済んだあと。［足して書く］で、もう一度書ける | `hg-rewrite` |
| 4 ホストの Claude に貼る | 1 行をコピーする。3 が済むまで押せない | `data-step="paste"`・`hg-paste` |
| 知らせ | 新しい書きこみがある・ホストで止まっているかもしれない・済んだ・GitHub を読み直せない | `host-notice` |
| あとで続ける | 閉じる（Esc・窓の外を押しても同じ）。書いた文と済んだ印は残る | `host-guide-close` |

済んだ手順は、番号が ✓ に変わり「済み」と出る（`data-done="1"`）。

- **ホストへの頼み・定期のタスクの頼み・workflow の push** は「中身を見る → ホストの Claude に貼る」の 2 つ。見なくても貼れる。
  ホストへの頼みの窓には、頼みの中身（指示書のパス・sha256 など）と、［引き継ぎの文の全部を見る］［済んだ］［AI のおすすめで進めて］も出る
  （[頼まれたことをする](desk-assist.md)と同じ動き）。タスクの頼みと push は、済んだら GitHub で 🙋 を外す。

- **人間の作業の、ホストがする予定**（[人間の作業の予定](desk.md#人間の作業の予定)）も 2 つ。「中身を見る」に、きょうまでに来ているホストの作業の一覧
  （`host-plan-list`）が出て、貼る 1 行で全部を頼める。頼む分が変わったら、もう一度貼れる形に戻る。開いても GitHub は読み直さない。
  済んだら、作業机の行の［今回の分は済んだ］を Issue ごとに押す。

![人間の作業の案内（ライト）](../screenshots/monitor-human-plan-guide-light.png)
![人間の作業の案内（ダーク）](../screenshots/monitor-human-plan-guide-dark.png)
![人間の作業の案内（スマホの幅）](../screenshots/monitor-human-plan-guide-phone.png)

## 相談のページからの頼み

設計の[相談のページ](desk.md#相談のページ)の［手順を見る］でも、同じ窓が「中身を見る → ホストの Claude に貼る」の形で開く（#6139。中身は `monitor-host-view.js` の `hostAskHtml`）。

| 出るもの | 押すと・出る条件 | data-testid など |
|---|---|---|
| 1 頼みの中身を見る | 何を・なぜ・どう確かめるか。［指示書を全部見る］で、ホストの Claude が読む文の全部をその場に出す | `hg-read`・`host-doc` |
| 2 ホストの Claude に貼る | 指示書の場所と sha256 の入った文をコピーする。**押しても、ホストの作業を認めたことにはならない**（窓にもそう出す）。認めるのは、ホストの Claude が、することとコマンドを見せたとき | `hg-paste` |
| ［この頼みを取り下げる］ | 確かめてから取り下げる。指示書が消えるので、まだ始めていないホストの Claude は止まる | `host-drop`・`host-drop-confirm` |
| 戻った結果・断り | 開いているあいだに戻ると、閉じずに中身を見せる。送るのは相談のページから | |

GitHub には何も書かないので、「だれの番か」の目印・見直し（`POST /host-turn/check`）は使わない。

![相談のページからの案内](../screenshots/monitor-design-host-guide-light.png)

## だれの番か

| 様子（`host.state`） | いつ | 出方 |
|---|---|---|
| `stopped` | 止まったまま | 作業机の「🖥 ホストですること」。人間の番 |
| `working` | 引き取ったあと | 作業机の「ホストで進めています」。数に入れない。EPIC の流れでは AI の番。「小さなタスクのいま」には出さない |
| `stale` | 引き取ったあと `hostStaleMinutes`（既定 1440 分 = 24 時間）動きが無い | 「ホストで止まっているかもしれません」。同じ札で、貼る 1 行をもう一度出す |
| `review` | 外の人の文で止まったものの PR が、引き取ったあとに Approve 待ちになった（または 🙋 が付いた） | 札「確かめる」・［PR を見る］ |
| `done` | 頼み・push で、ホストの AI が済んだと知らせた | 「🖥 ホストですること」。［済んだ］を押す・🙋 を外す |

- **引き取り**: 外の人の文で止まったものは、ホストの AI が Status を In Progress にしたとき。頼みと push は 🙋 を外すと autopilot が動き出すので、
  Status では引き取れない。ホストの AI が Bot の名義でコメントに目印 `<!-- autopilot-host-turn state=working -->` を書く（済んだら `state=done`）。
  人間のコメントが無くても、引き取れば `working` になる。
- **動き**: 引き取ったあとの、信じてよい人のコメント・push・Status の変更。外の人の書きこみと、daemon の目印のコメントは数えない。
- **してほしいことのコメント**: 止まったあとに人間が書いたものだけ。GitHub で直接書いても同じ。あれば「読む」「決める」も済みにする。
  そのあとで外の人がまた書いたら「読む」だけを戻し、「新しい書きこみがあります」と出す（貼る 1 行は押せるまま）。
- **GitHub を読めないとき**: 前の様子を残す。時計だけで「止まっているかもしれない」にしない。

## ホストの AI がすること

守ることの正は [`host-handoff.md`](../../../.claude/rules/host-handoff.md)。貼られた 1 行で分かれる。

- **「#N を引き継いでください」**（外の人の文で止まった）: 止めたあとに書きこみの権限がある人間が書いたコメントだけを頼りにする。
  **`tools/autopilot/bin/host-request <N>` で読む。** それだけを出し、ほかの人の文は出さない（`safe-gh` は、同じ Issue に外の人のコメントがあると
  人間のコメントも出さない）。無ければ始めずに人間に聞く。引き取ったら Status を In Progress にする（目印は要らない）。
- **「#N のホストへの頼みを引き継いでください」**: Bot の「🖥 autopilot からホストへの頼み」のコメントから指示書のパスと sha256 を読み、sha256 を確かめ、
  指示書の全文と行うコマンドの一覧を人間に見せて承認を得てから行う。
- **「#N の workflow のファイルの変更を引き継いで、push してください」**: Bot のコメント（`<!-- autopilot-protected-diff -->`）の差分を人間に見せて承認を得る。
  ホスト用の clone に取りこみ、人間の名義で push する。済んだら人間が 🙋 を外す。
- **「コンテナの Claude からの作業の依頼です（#N の設計の、ホストへの頼み M）」**: 貼られた文の sha256 を確かめ、指示書の全文と行うコマンドの一覧を人間に見せて承認を得てから行う。
  GitHub には書かず（目印も要らない）、断るときも `RESULT.md` を書く。1 行目は `結果: 済んだ` か `結果: 断った`。公開しないことの中身・秘密の値は書かない。

あとの 2 つは、🙋 を外したり Status を変えたりすると autopilot が動き出すので、変えずに目印で知らせる。

```bash
bin/bot-gh issue comment <N> --body '<!-- autopilot-host-turn state=working -->
ホストの AI が引き取りました。'
```

済んだら `state=done` で同じように書く（`RESULT.md` を書いたあと）。長くかかるときは `state=working` をもう一度書く（動きとして数える）。

## 決まりと理由

- **外の人の文は出さない。** だれが・どこに書いたかだけを出す。AI に読ませない守りは [`outside-text.md`](../outside-text.md)。
- **開いている案内は閉じない。** 途中で番が変わったら、窓の中でいまの様子を伝える。
- **途中の記録はこのブラウザだけに残す**（`localStorage` の `autopilot:hostGuide`。止め直したら使わない。GitHub を読めないあいだに書いた文も残る）。送る前なら何度でもコピーし直せる。
- **見直し**: 窓を開いたとき・GitHub の画面から戻ってきたとき・［送ったか確かめる］で、その 1 件だけを読み直す（`POST /host-turn/check`。GitHub には書かない）。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
