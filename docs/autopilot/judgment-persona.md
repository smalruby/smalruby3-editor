# 人間の判断の手本（AI が迷った判断を、人間ならどう選ぶか）

AI（autopilot の worker）が迷った判断と見送りの判断を台帳にため、たまったら人間に確かめた答えを、ここにまとめる（#4281）。
review・address-review の worker は、判断の前にこの文書を読み、似た場面では人間と同じ判断を選ぶ。

- 仕組み: `docs/autopilot/README.md` の「迷った判断の台帳」。台帳は main checkout の `tmp/autopilot-judgments.jsonl`、
  確かめるのは daemon の組み込みのタスク `judgment-check`（確かめの Issue とモニターの「答える」）。
- 書き方: 確かめの Issue の worker が、人間の答えを鍵（`<分野>/<種類>`）ごとの節に足す。1 つの答えにつき、
  **「次からはこう考える」の 1〜2 行**と、元になった確かめの Issue の番号を書く。具体例の中身（指摘の全文）は写さない。
- 答えが「AI の判断で合っている」でも書く（次から迷わなくてよい場面として）。
- 前の答えと違う答えが出たら、古い行を消さずに直し、見分け方（どの場面ならどちら）を書く。

## 振る舞いを変える直し（人間の決め・2026-12-19）

- 利用者から見える振る舞い（画面の表示・言葉・操作の流れ・既定値・保存されるデータ・出力）を、Issue・docs・設計の承認で
  決まっていない形に変える直しは、AI の判断で入れない。入れる前に人間に聞く（`hitlKind:"behavior"`）。
  例: 教科書と同じ UI に戻した判断と同じく、利用者が慣れている動きは変えない。

## 鍵ごとの手本

（まだありません。確かめの Issue の worker が足していく）

---

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
