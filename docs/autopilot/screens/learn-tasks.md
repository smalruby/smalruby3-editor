# 学びとタスクの欄（`learn-tasks`）

上の帯の「タスク」を押すと右から出る。ためた学びと、タスクの Issue の予定・結果を見る。

- **部品**: `src/monitor-learn-tasks.js`・`src/monitor-task-issues.js`（`tools/autopilot/`）
- **見た目の決まり**: [`design-system.md`](../design-system.md) の「🗓 タスク」
- **しくみ・決まり**: [`learnings-and-tasks.md`](../learnings-and-tasks.md)（学びの流れ・タスクの Issue の書き方・人間の名義だけで動く理由・`GET /tasks` の値）

## 📚 学び

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 欄・件数・まだ見直さない理由 | — | `learnings-panel` |
| 出どころごとの件数 | 学びがあるとき | `learnings-origins` |
| 次にすることのボタン | 学びの段で文が変わる（見直しを頼む → 答えを送った → PR を開く） | `learnings-action` |
| 見直しの Issue と「ページで答える」 | 見直しの途中 | `learnings-review` |

## 🗓 タスク

人間の番のものを上に出す。順は ゴーサイン待ち・答え待ち → 直すもの → 実行中 → 予定を待つ → ほかを待つ → 予定なし。
タスクは人間の名義だけで動くので、この欄にゴーサインを出す・答えるボタンは無い。どれも GitHub の Issue で行う。

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 欄・件数 | — | `tasks-panel` |
| 1 件 | 札・予定・前回の結果 | 一覧 `task-issues`・行 `task-issue-row` |
| これから行うこと | ゴーサイン待ちのとき | `task-what` |
| GitHub で 🙋 を外す | 人間の番のとき。Issue を別タブで開くだけ（モニターからは外さない） | `task-go` |
| 🔁 確かめ直しを待つ Issue | たたんである | 欄 `rechecks-panel`・行 `recheck-row` |
| ＋ タスクの下書きを作る | たたんである。Issue は作らず、題と本文の下書きと GitHub の「新しい Issue」へのリンクを出す | 欄 `tasks-create-panel`・フォーム `tasks-create-form`・ボタン `tasks-create`・下書き `tasks-draft` |

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
