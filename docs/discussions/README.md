# GitHub Discussions（フィードバック・お知らせ・ADR）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby の運用のための仕組み

スモウルビーの利用者とのやり取り（フィードバックと回答）・お知らせ・設計の記録は、
**smalruby/smalruby3-editor の GitHub Discussions だけ**で行う。

- 置き場: https://github.com/smalruby/smalruby3-editor/discussions
- 旧リポジトリ smalruby3-develop の Discussions は、全部（コメントを含む）を smalruby3-editor へ写し終えた。
  旧の各 Discussion の最後に、移転先のリンクのコメントがある。旧には新しく投稿しない。
- なぜ 1 か所に集めるか: GitHub の star と訪問を smalruby3-editor に集めるため（人間の方針）。

## カテゴリ

| カテゴリ | 使いかた | 投稿する人・道具 |
|---|---|---|
| Feedback | エディタの「フィードバックを送信」（Google フォーム）の回答を転記し、開発チームが回答する | 人間が `/feedback` スキル（`.claude/skills/feedback/SKILL.md`） |
| Announcements | リリースのお知らせ | 人間。文は `/announcement` スキル（`.claude/skills/announcement/SKILL.md`）で作る |
| ADR (Any Decision Record) | 運用や方針の決定の記録（コードの ADR は `docs/adr/`） | 人間 |
| General | そのほかの話題 | だれでも |

Discussions を有効にしたときに既定でできた Ideas・Polls・Q&A・Show and tell のカテゴリもあるが、運用では使っていない。

GraphQL で使う id（スキルが使う）:

| もの | id |
|---|---|
| repository（smalruby3-editor） | `R_kgDOQ6YjUw` |
| Feedback | `DIC_kwDOQ6YjU84DNuMT` |
| Announcements | `DIC_kwDOQ6YjU84DNuK4` |
| ADR (Any Decision Record) | `DIC_kwDOQ6YjU84DNuMU` |
| General | `DIC_kwDOQ6YjU84DNuK5` |

## ラベル

| ラベル | 意味 |
|---|---|
| `close` | Feedback の回答・対応が済んだ（題の先頭に「【回答済み】」か「【修正済み】」を付ける。`/feedback` スキル） |
| `bug`・`help wanted` | Issue と同じ意味 |
| `ADR-proposed`・`ADR-accepted`・`ADR-deprecated`・`ADR-rejected`・`ADR-superseded` | ADR の Discussion の状態 |

## 権限

- Bot（GitHub App）は Discussions に書けない（`Resource not accessible by integration`）。
  Discussion の作成・コメント・ラベルの付け外しは、人間がホストで（人間の名義の `gh` で）行う。
- ラベルそのものの作成は Bot でもできる（Issue と共通のラベル）。

## リンクの置き場

Discussions を指すリンクは次にある。置き場を変えるときは、全部をそろえる。

- Google フォーム「フィードバックを送信」の説明と送信後の文: `tools/forms/definitions/feedback.json`（当てかたは `docs/forms/README.md`）
- `CONTRIBUTING.md` の「Need help?」
- `.claude/skills/feedback/SKILL.md`・`.claude/skills/announcement/SKILL.md`
