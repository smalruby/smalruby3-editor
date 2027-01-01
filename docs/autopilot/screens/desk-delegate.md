# AI に任せる・AI に直してもらう（`desk-delegate`）

人間待ちの行から、続きを AI に渡す操作。Issue の状態ごとに、押すと何が起きるかをここに書く。

- **部品**: `src/monitor.js`・`src/phases.js`・`src/monitor-answers.js`（`tools/autopilot/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md)

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| ⋯ のメニュー | 作業机と Issues の行 | `row-menu` |
| AI に始めてもらえる（Backlog） | たたんだ欄 | `inbox-backlog-start` |
| 人間の作業を AI に渡す確かめ | ⋯ の「AI に始めてもらう」を押したとき | `inbox-handover-confirm`（`inbox-handover-do` / `inbox-handover-cancel`） |
| 「AI に直してもらう」のダイアログ | 次の段が address-review の行 | `fix-modal` |
| bot の指摘 | ダイアログを開いたときに読む | 欄 `fix-findings`・本文 `fix-findings-body` |
| 直してほしいこと | 空のままでは送れない | `fix-note` |
| 送って AI に直してもらう・やめる | — | `fix-send`・`fix-cancel` |

## 状態ごとの動き

モニターの「作業机」には、🙋 HITL の付いた Issue（人間待ち）が並ぶ（`GET /board` の `humanWait`）。
各行の「AI に任せる」（`POST /delegate` body `{issue}`）は、人間が GitHub で 🙋 を外す・Status を動かすのと
同じ意味の操作をする（`.claude/rules/human-wait.md` の表）。押せるかどうかは `humanWait[].delegate` に出る。

| item | 「AI に任せる」ですること | 次の段 |
|---|---|---|
| Sprint Backlog（Kind=Issue） | 🙋 を外す | implement |
| まだ分解していない EPIC（Backlog・Kind=EPIC） | Status を Sprint Backlog にしてから 🙋 を外す。**🙋 が無くても受ける**（モニターで質問に答えると 🙋 は外れて Backlog に残るため）。🧭 が付いていると受けない（409 `tracker`。作業机は「Issue を開く」にする） | decompose |
| 人間ゲート（Review / DoD / Blocked / Discussing / Awaiting Continuation / Decomposing / Triaging）・New Item | 🙋 を外す | 🙋 を外したときと同じ（address-review・triage・discuss など） |
| 分解済みの EPIC（🧭・In Progress / EPIC Decomposed） | 受けない（409 `tracker`）。子が全部済んだら人間が閉じる | — |
| リリース確認の EPIC（🧭・In Progress / Release Check） | 🙋 を外す（ボタンは「確認の結果を書く」。[リリース確認の確認ページとダイアログ](release-page.md)） | release-check |
| Backlog の Issue（Kind=EPIC・Task 以外・Discussing でない・🙋 なし。triage が「いまは進めない」と置いたもの） | Status を Sprint Backlog にする（action `start`。🙋 が無くても受ける）。ボタンは「AI に始めてもらう」（下の「[AI に始めてもらう](#ai-に始めてもらうbacklog-の-issue-を-sprint-backlog-へ)」） | implement |
| 人間がする作業（Backlog・Kind=Issue・🙋 付き） | ふだんは受けない（409 `human-work`）。人間が ⋯ の「AI に始めてもらう」で確かめたとき（body `{issue, confirmHumanWork: true}`）だけ、Status を Sprint Backlog にして 🙋 を外す（`start`） | implement |
| タスク（Kind=Task。どの Status でも） | 受けない（409 `task`）。モニターの答え・🙋 を外す操作も断る。人間が GitHub で 🙋 を外すと、予定どおりに AI が行う | — |
| 答え待ちの質問がある Issue | 受けない（409 `open-questions`）。「AI の推奨で進める」は `POST /answer` で推奨の選択肢を送る | — |
| 外しても進める段が無い（例: セッションの作業の In Progress・AI Status 空）・Icebox / Close / Done | 受けない（409 `no-ai-phase` / `resting`） | — |

🙋 を外す流れ（Project のフィールド → Issue / PR の 🙋 → `state.monitorReleases`）は「答えて先へ進める」と同じ
（`monitor-answers.js` の `releaseHumanGate`）。通ったら pause 中でなければすぐ 1 tick 回す（pause 中は外して覚えるだけ）。
判断は `phases.js` の `planDelegate` / `humanWaitRows`。`humanWait` には、🙋 の付いた Issue に加えて、
🙋 の外れたまだ分解していない EPIC（Backlog・Kind=EPIC・Discussing でない）も入る（人間の番のため）。
🙋 の無い Backlog の Issue は人間の番ではないので `humanWait` に入れない（作業机は items から拾う。次の節）。

## 設計がまだの EPIC は始めない

EPIC の本文に `合意:` の行が無いあいだは、その EPIC と子を、モニターから始められない。設計を飛ばして分解・実装が始まるのを防ぐ。

- **見分け方**: daemon が板の 1 件ごとに `designBlock`（設計がまだの EPIC の番号）を載せる。子は、いちばん近い親の EPIC で決める。
  本文を読めていない EPIC も、始めさせない側に倒す（`epic-design-gate.js` の `designBlocks`）。
- **画面**: 作業机・EPIC の流れ・Issues の表・⋯ のメニューのどこにも、始めるボタンを出さない。
- **口**: 押したときに GitHub の本文を読み直して決める（板が古くても、いまの本文に従う）。

  | 口 | 設計がまだのとき |
  |---|---|
  | `POST /delegate` | 409 `undesigned`。何も書かない |
  | `POST /answer`（先へ進める） | 答えは Issue に書く。🙋 は外さず、始めない（応答の `held`） |
  | `POST /inject` | 始める段（triage・discuss・understand・decompose・implement）は 409 `undesigned`。本文を読めなければ 502 |

- 相談中（Discussing）の EPIC も始めない。承認されると、そのまま分解・実装が始まるため。
- もう始まっている子の続き（レビューの直しなど）は止めない。
- **閉じた EPIC の残りの子**は止めない（閉じた EPIC は、設計を待っていない）。その上に設計がまだの EPIC があれば、そちらで止める。
- **合意ずみで、もう進んでいる EPIC** に `POST /delegate` で頼んだときは、何も変えずに 200（`unchanged: true`）で知らせる。
- 人間が GitHub で Status や 🙋 を動かして始める道は変えていない。

## AI に始めてもらう（Backlog の Issue を Sprint Backlog へ）

triage が「いまは進めない（Scope: Backlog）」と判断した Issue は、🙋 の無い Backlog に置かれる。人間が「始めてよい」と
決めたら、モニターから Sprint Backlog へ動かして autopilot に渡せる（`planDelegate` の action `start`。Status を
Sprint Backlog にしてから 🙋 を外す。動かした先はふつうの実装の流れ = 状態遷移表の #7）。

- **作業机**: 🙋 の無い Backlog の Issue（EPIC・相談中・🧭・依存待ち・作業中のものを除く）を、たたんだ欄
  「**AI に始めてもらえる（Backlog） · N**」（`data-testid="inbox-backlog-start"`）に出す。人間の番ではないので、
  見出しの件数・内訳には入れない。行のボタンは「**AI に始めてもらう**」（押すと: Sprint Backlog へ動かす。AI が実装して
  develop 宛て（EPIC の子なら topic 宛て）の PR を作る）。ほかの行と同じく「これを行います」で確かめてから送る
  （`forYouModel` の `start`）。
- **行の ⋯**（Issues の一覧・作業机）: Backlog の Issue（Kind=EPIC・Task 以外・Discussing でない・🧭 でない・作業中でない）には
  「**✨ AI に始めてもらう（Sprint Backlog へ）**」を出す。🙋 の有無は問わない。
- **人間の作業の見分け**: 🙋 の付いた Backlog の Issue（【人間の作業】など）は、作業机に札「人間の作業」の行で
  「Issue を開く」で出す。⋯ の「AI に始めてもらう」を押すと、すぐには送らず、作業机のその行に「これを行います: 人間が行う作業
  #N を AI に渡す…」と出して確かめ、「AI に渡す」を押したときだけ `confirmHumanWork: true` を付けて送る
  （`data-testid="inbox-handover-confirm"`。ブラウザの confirm は使わない）。確かめの無い送信は daemon が 409 `human-work` で断る。

断ったときは、daemon のログに `#N: delegate refused (<code>): <理由>` を 1 行残し、応答の `message` に
何をすればよいかを日本語で返す（`phases.js` の `delegateRefusalMessage`）。モニターのトーストはこの文を出す
（例:「🙋 が付いていないので任せられません（もう AI の番か、人間の番ではありません）。モニターを更新して、状態を確かめてください」）。
押したときは、先に GitHub のその 1 件を読み直す。人間が GitHub でもう閉じた・🙋 を外したものなら、頼まずに、そう伝えて行を直す
（`delegateStaleCode`。失敗の一覧には載せない）。

## 「AI に直してもらう」で指摘を見て指示を書く（Review / DoD）

次の段が address-review になる行（Review / DoD など）は、「⋯」の中の項目が **「AI に直してもらう」** で、押してもすぐには
🙋 を外さない。ダイアログを開いて、その PR の bot の指摘を見せ、直してほしいことを書いてもらう
（GitHub で Request changes を書く手間をなくすため）。

1. ダイアログを開くと `GET /delegate/findings?issue=N` で、PR の会話コメントを 1 回だけ読む（REST の
   `issues/<pr>/comments`。押したときだけで、定期では取らない）。いちばん新しい round の指摘のまとめコメント
   （`<!-- autopilot-review-findings round=N -->`）を、markdown を軽く整形して見せる（`monitor-inbox.js` の
   `renderMiniMarkdown`。本文を先にエスケープする・外部のライブラリは読まない）。M1 / FYI1 を個別に選ぶ
   ボタンは作らない。まだ対応されていない前の指示があれば、その件数も出す。
2. 下のコメント欄に、GitHub にコメントを書くように指示を書く（例: 「FYI1 と FYI3 は直して。FYI2 はそのままで」）。
   空のままでは送れない。
3. 「送って AI に直してもらう」で `POST /delegate` body `{issue, instruction}`。daemon は、指示を目印付きの
   コメント（先頭 `<!-- autopilot-monitor-instruction -->`、本文に「モニターから <login> の指示」）として Bot で
   PR に残してから、ふつうの「AI に任せる」と同じく 🙋 を外す。押し直しで同じ指示を二重に書かない
   （まだ対応していない指示に同じ文があれば書かない・`planMonitorInstructionPost`）。
4. address-review は、まだ対応していない Request changes に加えて、まだ対応していない指示コメント
   （`selectMonitorInstructions`）も指示として扱う。指示の中の ID は `planAddressReview` で読む。
   対応した指示コメントの ID は、まとめコメントのマーカーの `handled-instructions=` に残す。

指示を受けるのは次の段が address-review の行だけ（ほかは 409 `no-instruction-phase`）。開いている PR が
無ければ 409 `no-pr`。判断は `phases.js` の `normalizeDelegateInstruction` / `renderMonitorInstructionComment` /
`selectMonitorInstructions` / `reviewFindingsView`。

![「AI に直してもらう」のダイアログ](../screenshots/monitor-fix-instruction-light.png)

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
