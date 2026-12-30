# モニターの画面カタログ

autopilot のモニター（`http://localhost:8787/`）を、1 つの欄につき 1 つのファイルにまとめる。
**動かして確かめなくても、いまの画面とふるまいが分かる**ようにするため。設計と確認で使う。

| 画面 | ファイル |
|---|---|
| 共通: 並べ方・数字キー・ツールチップ・「時点」の印・データの読み方・色のトークン | [common.md](common.md) |
| 上の帯: 状態・worker・Claude 使用量・残API・探す欄・⋯ | [topbar.md](topbar.md) |
| 左の欄: 作業机（人間がすること） | [desk.md](desk.md) |
| 右の欄: Issues（EPIC ごとの状況） | [issues.md](issues.md) |
| 下の帯: 動作ログ・稼働バージョン・更新の知らせ | [footer.md](footer.md) |
| 押したあとの反応・トースト・失敗した操作の一覧 | [operations.md](operations.md) |
| 現在地（artifact）を作る・開く | [current-status.md](current-status.md) |

## まだ移していないもの

| 画面 | いまの置き場 |
|---|---|
| 作業机で質問に答える・頼まれたことをする | [`../README.md` の「モニターで答える」](../README.md#モニターで答える質問選択肢推奨)から続く節 |
| 「AI に任せる」・「AI に直してもらう」のダイアログ | [`../README.md` の「モニターの『AI に任せる』」](../README.md#モニターのai-に任せる人間待ちを-autopilot-に渡す) |
| 確認の結果を書くダイアログ・確認ページ | [`../README.md`](../README.md) の「HITL」の章のリリース確認の節 |
| 止まっている worker | [`../README.md` の「worker の端末」](../README.md#worker-の端末herdr--tmuxと止まった-worker-の扱い) |
| 学び・タスク | [`../learnings-and-tasks.md`](../learnings-and-tasks.md) |

## 1 つのファイルに書くこと

- 出るもの（文言・押すと何が起きるか・出る条件・data-testid）・画像・決まりと、その理由。
- 色・密度・動きの決まりは [`../design-system.md`](../design-system.md) が正。ここからはリンクする。
- API の口の一覧は [`../README.md`](../README.md) の「使い方」が正。

画面を変えたら、その画面のファイルを同じ PR で直す。画像の一覧は [`../screenshots/README.md`](../screenshots/README.md)。
`bin/screen-catalog` は、いまはクラス管理の画面だけを見る。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
