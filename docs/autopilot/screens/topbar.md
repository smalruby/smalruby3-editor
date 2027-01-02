# 上の帯（`topbar`）

autopilot がいま動いているか、worker・Claude・GitHub API にどれだけ余りがあるかを見て、一時停止・再開・更新をする 1 行。

- **部品**: `monitor.js`・`monitor-topline.js`（`tools/autopilot/src/`）
- **見た目の決まり**: [`design-system.md` の 6 節](../design-system.md)
- **出るものの並び**: [並べ方の表](common.md#並べ方)の「上の 1 行」と「アラートの帯」

![上の帯（1280・ライト）](../screenshots/monitor-topline-1280-light.png)

## 出るもの

| 出るもの | 押すと・出る条件 | data-testid |
|---|---|---|
| 状態（動いている / 一時停止中 など） | — | `monitor-state` |
| 札「worker」 | 並列の上限の窓。全体と重いものの上限を − / + で変える | 札 `monitor-workers`・窓 `limit-pop`・ボタン `schedule-<上限の名前>-up` / `-down`・始めない理由 `schedule-plan-note` |
| 札「Claude」 | 使用率とリセットの時刻の窓 | `monitor-usage` |
| 札「残API」 | 使いかたの窓。窓の中の「何に使ったかの記録を見る」で記録の窓へ | 札 `monitor-github-api`・窓 `api-pop`・記録へ `api-pop-ledger` |
| 新しいアイデアを話す | 書いて AI に渡す窓を開く（キー `n`。[talk.md](talk.md)） | `talk-open` |
| 探す欄 | Issues と作業机を絞りこむ | 欄 `monitor-find`・全体 `monitor-find-wrap` |
| 実行履歴・タスク | 右から欄を開く | `badge-history`・`badge-tasks` |
| 「失敗 N」 | 失敗した操作の一覧。失敗が 1 件以上あるときだけ | `failures-pill`（[操作と失敗](operations.md)） |
| 一時停止 / 再開 | 新しい worker を始めるのを止める（動いている worker は続ける。マージしたものの片づけも進む）/ 再開する | — |
| ⋯ | メニュー: 担当の名前・更新・tick を 1 回走らせる・現在地を作る / 開く・API の使い方 | `global-menu`・担当 `menu-assignee`・API の使い方 `api-usage-open` |
| API の使い方の窓 | GitHub の API を何に使ったかの集計 | 窓 `api-usage-modal`・中身 `api-usage-body`・残りの表 `api-usage-remaining` |
| アラート: レート制限の起動待ち | GitHub API のレート制限で起動を待っているとき | `boot-rate-limit-alert` |
| アラート: Claude 使用量の自動 pause・強制実行中 | 2 段階の強制再開 | `usage-pause-alert`・`usage-forced-alert`・`usage-force-resume` → `usage-force-confirm` / `usage-force-cancel` |

![worker の札から開く並列の上限の窓](../screenshots/monitor-topline-limit-pop-dark.png)

![「残API」の札から開く使いかたの窓](../screenshots/monitor-topline-api-pop-light.png)

## 探す欄

（上の行・`monitor-inbox.js` の `matchesQuery`）

Issue の番号・PR の番号・ブランチ名・題名で、Issues と
「作業机」の両方を絞りこむ。当たった子のあるまとまりは開いて見せる。`/` で欄へ入り、`Esc` で消す。
モニターを `http://localhost:8787/#2513` のように `#番号` 付きで開くと、その番号で探した状態で開く
（AI が人間に PR のレビューなどを頼むときは、このリンクを添える）。閉じたもの（Close / Done）はボードに無いので探せない。

## Claude 使用量

値は worker の status line が書く usage ファイル（`tools/autopilot/bin/usage-statusline.sh` →
`os.tmpdir()/autopilot-claude-usage.json`。`rate_limits` は status line の stdin にしか無い）を daemon が毎 tick・
`GET /board`・`POST /refresh` で読み直したもの（API 予算を使わない）。80% 以上で注意の色。最終更新からの経過を
併記し、90 秒以上更新が無ければ据え置き（stale）の色にする（基準は usage ファイルの mtime）。Claude の印を押す
（Enter / Space）と、セッション / 週間の使用率とリセット日時（JST）のポップオーバー。未取得は「—」。
セッションの値が無く週間の値だけがある（Ultra のプラン）ときは、札に週間の % を「週 42%」の形で出す（`usageChip`）。

## 残API

上の帯の「残API 4666」は、GitHub API の 1 時間の枠 5000 のうち、Bot と読み取り用のトークンの少ないほうの残り
（`/board` の `rate`）。札を押すと、トークンごとの用途と REST / GraphQL の残り・枠・戻る時刻（`/board` の `rateLimits`）、
休む閾値（`rateThresholds`）と、いま低い優先の確認を休んでいるかの窓が開く（`monitor-topline.js` の `apiPopModel`）。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
