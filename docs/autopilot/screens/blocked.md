# 止まっている worker（`blocked`）

worker が許可や確認の画面で止まり、AI が自動で答えないと決めたとき、人間が答える欄。

- **部品**: `src/blocked-panel.js`・`src/blocked-hub.js`（`tools/autopilot/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md)
- **自動で答えるもの・人間を待つもの**: [`../worker.md` の「blocked のとき」](../worker.md#blocked-のとき止めずに続ける)

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 欄「⏸ 止まっている worker（N）」 | 止まっている worker があるとき | `blocked-panel` |
| 選択肢のボタン | 画面に番号つきの選択肢があるとき。その番号を送る | `blocked-option` |
| キーを送る | 空白で区切って書く（例: `down enter`） | `blocked-keys`・`blocked-send-keys` |
| 文を送る | — | `blocked-text`・`blocked-send-text` |

## 決まり

**一時停止したら**、作業机のいちばん上（「次の 1 件」より上）に「⏸ 止まっている worker」が出る（画面・理由・選択肢）。欄の高さには上限があり、
何件止まっていても「次の 1 件」が見える（中でスクロールする）。作業机の件数に入れ、同じ Issue の行は重ねない。人間は
選択肢のボタン・キー（`down enter` など）・文で答える（`POST /blocked/answer`）。herdr に attach して直接
答えてもよい（画面が進めば待つのをやめる）。Issue に結びつかない worker（現在地の job・学びの見直しと PR）と、
タスクの worker（Kind=Task の Issue。worker の `AUTOPILOT_ISSUE` は 0）も同じ欄に出る（worker の名前で区別し、
`POST /blocked/answer` は `{key: "<worker の名前>", ...}`）。resolve-conflict の worker は
この欄に出さず、従来どおり人間へ渡す（HITL）。**待っているあいだは 60 分の上限（`tMax`）と checkpoint の時計を
止め、いつまでも待つ**。止まっている worker はモニターだけに出す（現在地には出さない）。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
