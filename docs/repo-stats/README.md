# GitHub の star と訪問の記録

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

smalruby3-editor の GitHub の star の数と、リポジトリの訪問（views・clones・参照元・よく見られるページ）を
毎日取って貯め、月ごとのまとめを出す。star を増やす取り組み（README・LP・発信）の前後で、数がどう変わったかを見るため。

## なぜ貯めるか

GitHub の Insights → Traffic（traffic の API）は、**直近の 14 日分しか残らない**。そのままでは、
先月との比べ・取り組みの前の基準が見られない。毎日取って、14 日より古い分も残す。

## しくみ

| 部品 | 役目 |
|---|---|
| `.github/workflows/repo-stats.yml` | 毎日 05:30（JST）に動く（手でも `workflow_dispatch` で動かせる）。取った値を `repo-stats` ブランチに commit して push する。失敗したら「[repo-stats] star と訪問の記録に失敗した」の Issue を作る（開いていればコメントを足す） |
| `scripts/repo-stats/repo-stats.mjs` | 取る（`collect`）・月ごとのまとめを作る（`summary`）。node だけで動く（依存なし） |
| `scripts/repo-stats/repo-stats.test.mjs` | `node --test` のテスト。`scripts/repo-stats/**` を変えた PR で、同じ workflow の `test` のジョブが流す |
| `repo-stats` ブランチ | データの置き場。develop と履歴を共有しない。`stats.json`（貯めた値）と `README.md`（月ごとのまとめ。毎回作り直す） |

- データを develop に置かないのは、毎日の commit で develop の履歴を汚さないため・develop のルールセット（PR と人間の Approve が必須）に
  掛からないようにするため。`repo-stats` ブランチは push のたびに CI を動かさない（`ci-cd.yml` などは develop などにだけ反応する）。
- 参照元とよく見られるページは、API が「直近 14 日の合計」しか返さないので、**週に 1 回**、その時点の上位（最大 10 件）を残す。
  週に 1 回なら、14 日の範囲が重なって切れ目ができない。

## 貯める値（公開してよいものだけ）

`repo-stats` ブランチは公開リポジトリにあるので、誰でも読める。**個人を特定する値は貯めない**。

| 区分 | 値 | 日付 |
|---|---|---|
| `stars` | star・fork・watch の数 | 取った日（UTC） |
| `traffic` | 日ごとの views と訪問者の数、clones と clone した人の数 | その日（UTC） |
| `referrers` | 参照元のドメイン（`google.com` など）と、その訪問と訪問者の数 | 取った日（週に 1 回） |
| `paths` | よく見られるページ（リポジトリの中のパスと題名）と、その訪問と訪問者の数 | 取った日（週に 1 回） |

- star を付けた人の名前（stargazers の一覧）は取らない。訪問した人の情報は API にも無い。
- views と clones は、API が返した日はその値で上書きする（当日の値は途中なので、翌日に正しい値で上書きされる）。
  14 日の範囲にあって API が返さなかった日は、訪問が無かった日として 0 を入れる（すでに値があれば消さない）。

## 月ごとのまとめを見る

いちばん手軽なのは、GitHub で `repo-stats` ブランチの `README.md` を開くこと（workflow が毎日作り直す）。

手元で作るとき（特定の月だけを出すときなど）:

```bash
git fetch origin repo-stats
git show origin/repo-stats:stats.json > /tmp/stats.json
node scripts/repo-stats/repo-stats.mjs summary /tmp/stats.json            # すべての月（新しい月が先）
node scripts/repo-stats/repo-stats.mjs summary /tmp/stats.json 2026-12    # その月だけ
```

まとめの各月の中身:

| 項目 | 意味 |
|---|---|
| star | その月の最後に記録した star の数と、前の月の最後の記録からの増減（前の月の記録が無い月は増減を出さない） |
| fork | その月の最後に記録した fork の数 |
| 訪問（views） | その月の日ごとの views の合計と、日ごとの訪問者の数の合計（同じ人が 2 日来ると 2 と数える。GitHub は月の訪問者の数を出さない） |
| clone | views と同じ数え方 |
| 訪問を記録した日 | 記録のある日の数 / その月の日の数。少なければ、記録が抜けた日がある（トークンの期限切れなど） |
| 参照元・よく見られるページ | その月の最後のスナップショット（その日までの 14 日の上位） |

## トークン（人間の作業）

traffic の API は **Administration: read** の権限が要る（`X-Accepted-Github-Permissions: administration=read`）。
`GITHUB_TOKEN` と Bot（GitHub App）では読めない（Bot には Administration の権限を付けていない）。
そこで、読むだけの fine-grained PAT を Actions の secret に置く。
トークンを分けた理由・期限を 1 年にした理由・切れたときの運用は ADR `docs/adr/0010-read-repo-traffic-with-a-fine-grained-pat.ja.md`。

1. GitHub の Settings → Developer settings → Fine-grained tokens で作る。
   - Resource owner: smalruby、Repository access: **smalruby/smalruby3-editor だけ**。
   - Repository permissions: **Administration: Read-only** だけ（Metadata: Read-only は自動で付く）。書きこみの権限は付けない。
   - Token name: `smalruby3-editor repo-stats`。Description に、使う場所（repo-stats の workflow・secret `REPO_STATS_TOKEN`）とこの節の場所を書く。
   - 期限: 1 年。期限の日を控える。
2. smalruby3-editor の Settings → Secrets and variables → Actions → Secrets に `REPO_STATS_TOKEN` として登録する
   （`bin/gh-admin secret set REPO_STATS_TOKEN` でもよい・`.claude/rules/github-app-bot.md`）。
3. Actions の repo-stats を `Run workflow` で動かし、`repo-stats` ブランチの `stats.json` に `traffic` が入ったことを確かめる。

- トークンが無いあいだは、star だけを記録する（workflow は警告を出して成功する）。
- トークンが切れた・権限が足りないときは、workflow が失敗し、上の Issue ができる。star はそのときも記録する。
  traffic は 14 日しか残らないので、**14 日以内に**トークンを作り直せば記録は抜けない。

## 注意

- 定期実行の workflow は、develop（既定のブランチ）にある版だけが動く。
- 公開リポジトリで 60 日のあいだ何の活動も無いと、GitHub は定期実行を止める（このリポジトリでは起きにくい）。
- 日付は UTC。日本時間の 0:00〜9:00 の訪問は前の日に入る。
