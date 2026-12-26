# ADR（Architecture Decision Records）

> **🆕 Smalruby 独自** — Smalruby の設計の判断の記録。

なぜそうしたのかを、あとで人間と AI が読めるように残す。ファイルの名前は `NNNN-<英語の短い名前>.ja.md`（番号は続き）。
書き方は `template.ja.md`。何を書くかは `0002-what-to-describe-as-adr.md`（10 分で書ける程度）と、下の「upstream からの方針変更」。

## upstream からの方針変更は、必ず書く

upstream（scratch-editor）にあるしくみ・ファイル・依存・設定を、Smalruby で**替える・外す・使わなくする・振る舞いを変える**と決めたときは、
大きさによらず ADR を書く。upstream を取りこむとき、その差が「意図した乖離」か「取りこみ漏れ」かを見分けるため。

- 例: ビルド・テスト・lint・コミットのフック・CI・依存の扱いを upstream と変える。upstream のファイルの中身を、upstream と違う方針で書きかえる。
- 書かなくてよいもの: マーカーで囲んで Smalruby の機能を足すだけのもの（Ruby のタブ・独自の拡張など）。upstream の方針は変えていない。
- ファイルが upstream にあるかは、最後に取りこんだ upstream のコミット（`.upstream-merge-history.json` の `lastMerge.upstreamCommit`）で確かめる:
  `git cat-file -e <commit>:<path> && echo upstream`
- ADR の頭に **`- Upstream:` の行**を書き、変える upstream のファイルを並べる。upstream を取りこむ人は、この行で意図した乖離を探す
  （`grep -l '^- Upstream:' docs/adr/*.md`）。
- ADR は、その変更の PR に一緒に入れる（実装より先に決めたときは、ADR だけの PR でもよい）。

## 学びを変えた・捨てた理由（学びの見直し）

autopilot の学びの見直し（`docs/autopilot/learnings-and-tasks.md`）は、すでにある決まりを**変えた・消した**学びと、**捨てた・「書かない」にした**学びの理由を、
見直し 1 回につき 1 つの ADR に残す（名前は `NNNN-learnings-review-<見直しの Issue>.ja.md`）。書くのは autopilot の worker。どちらも無い回は書かない。

- 学びごとに、前の文（変えた・消したとき）・決めたこと・理由・もとの場面（Issue の番号）を短く書く。選択肢の節は省いてよい。
- 理由は人間が書いたものだけを書く。聞いていなければ「理由は聞いていない」と書き、AI の見立ては推測と分かるように書く。
- 秘密・個人の名前（GitHub の login を含む）・本番のデータを書かない。`Deciders:` は「人間（メンテナー）」にする。
- 次の見直しは、この ADR を `grep` で探して読む。学びに出てくる語をそのまま残す。
