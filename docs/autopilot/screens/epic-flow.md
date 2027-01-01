# EPIC の流れ（`epic-flow`）

どの EPIC がどこにいて、いまだれの番かを見る右の欄。4 つの段の列に、EPIC を 1 枚ずつのカードで並べる。
見出しの右の［流れ｜表］で、[Issues の表](issues.md) に切りかえる。

- **部品**: `monitor-flow.js`（段・番・言葉・順番の判断）・`monitor-flow-view.js`（見た目）・`epic-design-gate.js`（設計がまだかの判断）（`tools/autopilot/src/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md) の「右は EPIC の流れを先に見せ、表は切りかえて見る」

![EPIC の流れ（ライト）](../screenshots/monitor-flow-light.png)
![EPIC の流れ（ダーク）](../screenshots/monitor-flow-dark.png)
![EPIC の流れ（スマホの幅）](../screenshots/monitor-flow-phone.png)
![表に切りかえたとき](../screenshots/monitor-flow-table.png)

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| ［流れ｜表］ | 右に出すものを替える。`localStorage` の `autopilot:rightView` に覚える（はじめは流れ）。探す欄に文字があるあいだは、いつも表を出す（小さなタスクや子も探せるように）。［流れ］を押すと、探す文字を消して流れに戻る | `right-view` |
| 段の列 | 設計・作る・受け入れ確認・リリース。見出しの右は、その段の EPIC の数 | `flow-stage`（`data-stage` 0〜3） |
| カード | 札（人間の番・AI の番・待ち）・`#番号`（GitHub を開く）・題名（2 行まで。全文はツールチップ）・いまの様子 1 行。**ボタンは置かない**（人間がすることは作業机で押す） | `flow-card`（`data-issue`・`data-who`） |
| 「設計を待っている（ビューの順）」「待っている」 | 待ちの EPIC をたたむ。設計の列だけは、はじめから開いておく | `flow-wait` |
| 設計の順番を読めていません | GitHub のビューを読めないとき。前に読めた順があれば、それで出す | `flow-order-note` |

## 段の決め方

（`flowStage`）

| 段 | 条件（上から見る） |
|---|---|
| 設計 | EPIC の本文に `合意:` の行が無い。作り終わっていても同じ（合意の行が正）。本文を読めていないときだけ、分解済みなら次へ進める |
| リリース | 確認が全部 OK でマージ待ち・マージ済みで EPIC を閉じるのを待っている |
| 受け入れ確認 | AI Status が Release Check・子が全部済んだ |
| 作る | そのほか |

## だれの番か

（`flowModel`。上から見て、最初に当たったもの）

1. 止まっている worker・作業机に出ている EPIC 自身の行 → **人間の番**。
2. 子が人間の番 → **人間の番**。「子の #N が Approve 待ち（1 / 4）」。2 つ以上あれば、作業机でいちばん上の 1 つ。
3. worker が走っている → **AI の番**。
4. 設計の段 → **待ち**。「設計の順番 N 番め」。
5. ほかの Issue を待っている・Backlog・Icebox・リリースのあと・残りが人間の作業だけ → **待ち**。
6. そのほか → **AI の番**。「AI が作っています（1 / 4）」など。

人間の番かどうかは作業机の行（`deskModel`）をそのまま使う。左と右で言うことが食い違わない。

## 設計の順番

GitHub Projects のビュー「① 設計の順番」の並び。どのビューかは、設定 `designView`（ビューの番号。`tools/autopilot/settings.json`）で替える。

- ビューに無い EPIC は、終わりに番号の順で足し、「設計の順番待ち（ビューに無い）」と出す。
- **手で並べるビューを指す**。GitHub の API は、列でのソートを返さない（手の並びのまま返る）。
- 板を読み直すときに一緒に読む（`getViewOrder`。REST と ETag。変わっていなければ API の残りは減らない）。
- 読めないときは、ほかの順に置きかえず、読めていないと出す。

## 設計がまだの EPIC を始めさせない

本文に `合意:` の行が無い EPIC と、その子には、始めるボタンをどこにも出さない。daemon の口（`POST /delegate`・`POST /answer`・
`POST /inject`）に頼んでも始めない。くわしくは [AI に任せる](desk-delegate.md#設計がまだの-epic-は始めない)。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
