# モニターの画面カタログ

autopilot のモニター（`http://localhost:8787/`）を、1 つの欄につき 1 つのファイルにまとめる。
**動かして確かめなくても、いまの画面とふるまいが分かる**ようにするため。設計と確認で使う。

| 画面 | ファイル |
|---|---|
| 共通: 並べ方・数字キー・ツールチップ・「時点」の印・データの読み方・色のトークン | [common.md](common.md) |
| 上の帯: 状態・worker・Claude 使用量・残API・探す欄・⋯ | [topbar.md](topbar.md) |
| 左の欄: 作業机（人間がすること） | [desk.md](desk.md) |
| 作業机: 質問に答える・`bin/autopilot-ask` | [desk-questions.md](desk-questions.md) |
| 作業机: 頼まれたことをする（🤝 手伝ってほしい） | [desk-assist.md](desk-assist.md) |
| 作業机: ホストですること（手順の案内） | [host-guide.md](host-guide.md) |
| 作業机と Issues: AI に任せる・AI に始めてもらう・AI に直してもらう | [desk-delegate.md](desk-delegate.md) |
| 作業机: 止まっている worker | [blocked.md](blocked.md) |
| リリース確認: 確認ページ（artifact）・作業机の行・「確認の結果を書く」のダイアログ | [release-page.md](release-page.md) |
| 新しいアイデアを話す（どの画面からでも開く窓） | [talk.md](talk.md) |
| 右の欄: EPIC の流れ（4 つの段の列・表との切りかえ） | [epic-flow.md](epic-flow.md) |
| 右の欄: Issues の表（EPIC ごとの状況） | [issues.md](issues.md) |
| 下の帯: 動作ログ・稼働バージョン・更新の知らせ | [footer.md](footer.md) |
| 押したあとの反応・トースト・失敗した操作の一覧 | [operations.md](operations.md) |
| 右から開く欄: 学び・タスク | [learn-tasks.md](learn-tasks.md) |
| 現在地（artifact）を作る・開く | [current-status.md](current-status.md) |
| スマホの入口: iPhone の番の一覧・質問・画面を確かめる | [phone.md](phone.md) |

## 1 つのファイルに書くこと

- 出るもの（文言・押すと何が起きるか・出る条件・data-testid）・画像・決まりと、その理由。
- 色・密度・動きの決まりは [`../design-system.md`](../design-system.md) が正。ここからはリンクする。
- API の口の一覧は [`../daemon.md`](../daemon.md) の「監視（Web モニタ）」が正。

画面を変えたら、その画面のファイルを同じ PR で直す。画像の一覧は [`../screenshots/README.md`](../screenshots/README.md)。
`bin/screen-catalog` は、いまはクラス管理の画面だけを見る。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
