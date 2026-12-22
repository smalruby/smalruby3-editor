# 発信の候補と文案（awesome リスト・記事・SNS・コミュニティ）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために用意したもの

## 概要

README（[`github-presence/`](../github-presence/README.md)）と LP（smalruby.jp）ができたあと、海外と国内の Ruby・教育のコミュニティに
スモウルビーを紹介するための、**場の候補の一覧**と**決まり**をまとめる。文案（英語と日本語）は [`drafts.md`](drafts.md) にある。

- **投稿は人間が行う**。AI はこの一覧と文案を用意し、直す。どこに出したか・いつ出したかは、下の「投稿の記録」に人間か AI が書き足す。
- 出発点の問題は、smalruby3-editor が GitHub を使う人（開発者・教育関係者・海外の人）に知られていないこと（EPIC #2814）。

## 共通の決まり

どの場に出すときも守る。

1. **Scratch の fork であることと、感謝を書く**。fork 元は Scratch Foundation の Scratch 3.0（`scratchfoundation/scratch-editor`）。
2. **Scratch の名前を宣伝の文句にしない**。題名・1 行目のキャッチコピー・画像の大きな文字に「Scratch」を使わない（「Scratch-style」のような形容も同じ）
   （`TRADEMARK` は、Scratch の名前やロゴを派生物の推奨・宣伝に使うことを許していない）。本文の「fork 元・感謝」としては書く。
   長い文には「Scratch Foundation とは関係がなく、推奨も受けていない」を入れる（README と同じ）。
   **SNS の短い宣伝文（X・Bluesky・Mastodon）には、スモウルビーの説明として Scratch を書かない**（短い文では fork 元の説明でも宣伝に見えるため・人間の決め）。
   fork 元と感謝は、README・紹介の記事・掲示板の紹介文など、説明の長さがある所に書く。
3. **場の決まりを先に読む**。下の表の「載せる条件・投稿の形」は、AI が調べた時点（2026-12）のもの。GitHub の awesome リストは
   CONTRIBUTING を読んで確かめたが、ほかの場（Reddit・Hacker News・ニュースレター・記事の場）はコンテナから開けないので、
   AI がふだん知っている決まりを書いた（表の「確かめ」が「要確認」のもの）。**投稿の前に人間が規約を開いて確かめる**。
4. **宣伝だけの投稿にしない**。記事の場（Qiita・Zenn・dev.to）は、作り方・使い方・学んだことを中心にし、リンクは最後に置く。
   同じ文を多くの場に一度に貼らない（スパムに見える）。1 つの場に 1 回。返信やコメントには人間が答える。
5. **だれに何をしてほしいかを分ける**（[smalruby.jp のペルソナ](https://github.com/smalruby/smalruby.github.com/blob/master/_docs/personas.md)）。
   - 先生・教育の場: 「使ってみてください」「授業で使えます」。**GitHub の ★ を求めない**（先生には ★ を求めない、という決まり）。
   - 開発者・Ruby・OSS の場: 「試してください」と「★ をお願いします」。
6. **数・個人の情報を書かない**。利用者の数・学校名・生徒の作品や名前は書かない。「日本の小学校から高校の授業で使われている」までにする。
7. **AI が書いた文であることを隠さない場では、人間が読んで直してから出す**。翻訳の不自然さが残っていないかも人間が見る。

## 飛び先と計測

| 飛び先 | URL | 使う場 |
|---|---|---|
| エディター（すぐ試せる） | `https://smalruby.app` | どこでも（短い文の 1 つ目のリンク） |
| 英語の LP | `https://smalruby.jp/en/`（**仮**。#3730 で決まったら、この表と [`drafts.md`](drafts.md) を直す） | 海外の先生・教育の場 |
| 日本語の先生向けの LP | `https://smalruby.jp/teachers/` | 国内の先生・教育の場 |
| リポジトリ | `https://github.com/smalruby/smalruby3-editor` | 開発者・Ruby・OSS の場・awesome リスト |
| 紹介のページ（日本語） | `https://smalruby.app/about.html` | 国内の記事の場 |

- **smalruby.jp と smalruby.app へのリンクには UTM を付ける**。GA4 は URL の UTM を自動で読み、どの場から来たかを「参照元 / メディア」で分けて見られる。
  - 形: `?utm_source=<場の名前>&utm_medium=<種類>&utm_campaign=outreach`
  - `<場の名前>` は下の表の「id」（英小文字と `_`）。`<種類>` は `list`（awesome リスト・一覧）・`article`（記事）・`social`（SNS）・`forum`（掲示板・コミュニティ）・`newsletter`。
  - 例: `https://smalruby.jp/en/?utm_source=reddit_ruby&utm_medium=forum&utm_campaign=outreach`
  - 個人を特定する値は入れない。
  - **awesome リストの 1 行と PR の本文には付けない**。一覧は長く残り、保守する人が追跡の値の付いたリンクを嫌うことがあるため。
    awesome リストから来た人は、GA4 の参照元（`github.com`）で見る。
- **GitHub へのリンクには UTM を付けない**（GitHub は読まない）。GitHub の Insights → Traffic の「Referring sites」で見る。
  14 日で消えるので、毎日の記録（[`repo-stats/`](../repo-stats/README.md)）の参照元を見る。
- smalruby.jp の中のボタンを押した数は、`data-ga` の付いたリンクの `cta_click`（`cta` = 名前）で見る（smalruby.jp の `_docs/pages.md` の「計測」）。
  発信から来た人が LP で何を押したかは、GA4 の探索で「参照元」と `cta` を組み合わせて見る。
- 出したら、出した日と場を「投稿の記録」に書く。star の数と訪問の前後を、`repo-stats` の月ごとのまとめで比べる。

## 候補の一覧

「合う度」は、場の読み手とスモウルビーが合うか（◎ とても合う・○ 合う・△ 条件しだい・× 見送り）。
「優先」は出す順の目安（1 が先）。英語の LP ができる前に出せるものは、優先を上げてある（飛び先が README とエディターで足りるもの）。

### GitHub の awesome リスト（英語・PR で足す）

| id | 場 | 読み手 | 載せる条件・投稿の形 | 合う度 | 優先 | 確かめ |
|---|---|---|---|---|---|---|
| `awesome_microbit` | [carlosperate/awesome-microbit](https://github.com/carlosperate/awesome-microbit)（★ 1.2k・更新あり） | micro:bit を使う先生・開発者 | 1 つの PR に 1 件。`[Title](link) - Short description (2 lines or less).` の形で、分類の**いちばん下**に足す。英語の中身があること。`micro:bit` の綴りを正しく。PR の題を分かりやすく | ◎「🆚 Visual Programming」（MakeCode・EduBlocks など、ブロックから Python へ進むものが並ぶ） | 1 | CONTRIBUTING を読んだ |
| `awesome_kids` | [HollyAdele/awesome-programming-for-kids](https://github.com/HollyAdele/awesome-programming-for-kids)（★ 1.2k・更新あり） | 子どもに教える先生・保護者 | 1 つの PR に 1 件。分類の**いちばん下**に足す。題は AP style の title case。「自分で勧められるものだけ」 | ◎「Upper Elementary」（Ruby Warrior・MakeCode・Code Combat が並ぶ） | 1 | CONTRIBUTING を読んだ |
| `awesome_ruby` | [markets/awesome-ruby](https://github.com/markets/awesome-ruby)（★ 14k） | Ruby の開発者 | `[Name](url) - Description.`（ピリオドで終える）。アルファベット順。1 PR に 1 件。**品質の基準: 3 万ダウンロード以上・保守されている・安定・文書・テスト** | △ Ruby の**ライブラリ**の一覧なので、エディター（JavaScript のアプリ）は合わない。`smalruby3` gem（「Game Development and Graphics」）は、ダウンロードが 3 万を超えたら出す | 見送り | CONTRIBUTING を読んだ |
| `awesome_edu_games` | [yrgo/awesome-educational-games](https://github.com/yrgo/awesome-educational-games)（★ 1.2k・2024 年から更新なし） | プログラミングを学ぶ人 | 「Programming」の分類 | △ ゲームの一覧。スモウルビーはゲームではない。更新が止まっている | 見送り | README を読んだ |
| — | awesome-scratch 系 | — | 大きく保守されている一覧が無かった（★ 100 未満・更新なし） | × | 見送り | 検索した |

### 英語の記事・掲示板・ニュースレター

| id | 場 | 読み手 | 載せる条件・投稿の形 | 合う度 | 優先 | 確かめ |
|---|---|---|---|---|---|---|
| `devto` | [dev.to](https://dev.to) の記事 | 開発者 | 記事。タグは 4 つまで（`ruby` `education` `opensource` `showdev`）。宣伝だけでなく中身のある記事にする | ◎ ブロック ⇄ Ruby の変換の作り方（`@ruby/prism`）は開発者に面白い | 2 | 要確認 |
| `reddit_ruby` | Reddit [r/ruby](https://www.reddit.com/r/ruby/) | Ruby の開発者 | 自分のものの紹介は、サブレディットの決まり（サイドバー）に従う。Reddit 全体の目安は「自分のものの宣伝は投稿の一部まで」。コメントに作者が答える | ○ | 3 | 要確認 |
| `reddit_csed` | Reddit [r/CSEducation](https://www.reddit.com/r/CSEducation/) | 情報・CS の先生 | 先生どうしの相談の場。「授業で使えるもの」として紹介し、意見を聞く形にする | ○ | 3 | 要確認 |
| `show_hn` | Hacker News の [Show HN](https://news.ycombinator.com/showhn.html) | 開発者 | 人がその場で試せるもの（エディターは登録なしで動くので合う）。題は `Show HN: ` で始める。作者が来てコメントに答える。宣伝の言い回しをしない。投票を頼まない | ○ 1 回きり。英語の LP ができてから | 4 | 要確認 |
| `ruby_weekly` | [Ruby Weekly](https://rubyweekly.com)（ニュースレター） | Ruby の開発者 | 編集者へ記事やリポジトリを送る（送り方はサイトで確かめる）。載るかは編集者が決める | ○ dev.to の記事を出したあとに、その記事を送る | 5 | 要確認 |
| `rubyflow` | [RubyFlow](https://rubyflow.com) | Ruby の開発者 | 登録して短い紹介とリンクを投稿する | ○ dev.to の記事と組み合わせる | 5 | 要確認 |
| `hour_of_code` | Hour of Code の活動の一覧（Code.org・CSforALL） | 世界の先生 | 活動（チュートリアル）を申し込み、審査がある。英語の、1 時間でできる教材が要る | △ 英語の 1 時間の教材ができてから | 見送り（いまは） | 要確認 |
| — | Lobsters | 開発者 | 招待制。自分のものの投稿は控えめにという決まり | × | 見送り | 要確認 |
| — | Scratch のフォーラム・Scratch のスタジオ | Scratch の利用者 | Scratch のコミュニティの場で、Scratch の派生物を宣伝しない（Scratch の名前の決まり・コミュニティの決まり） | × | 載せない | — |

### 英語の SNS

| id | 場 | 投稿の形 | 合う度 | 優先 |
|---|---|---|---|---|
| `mastodon_ruby` | Mastodon の [ruby.social](https://ruby.social)（Ruby の人が多い） | 500 字まで。ハッシュタグ `#Ruby` `#EdTech` `#OpenSource`。GIF を添える（README の GIF） | ○ | 2 |
| `bluesky` | Bluesky | 300 字まで。GIF か画像を添える | ○ | 2 |
| `x_en` | X（英語） | 短い文 + GIF。スレッドで特長を 3〜4 つに分けてもよい | ○ | 2 |

### 日本語の記事・コミュニティ

| id | 場 | 読み手 | 載せる条件・投稿の形 | 合う度 | 優先 | 確かめ |
|---|---|---|---|---|---|---|
| `zenn` | Zenn の記事 | 開発者 | 技術の記事。宣伝だけの記事は避ける（ガイドラインを確かめる） | ◎ ブロック ⇄ Ruby の変換の作り方・Scratch の fork を続ける工夫 | 2 | 要確認 |
| `qiita` | Qiita の記事 | 開発者 | 技術の知見の記事。宣伝が目的の記事はガイドラインに反することがある | ○ Zenn と中身を変える（例: Qiita は使い方、Zenn は作り方） | 3 | 要確認 |
| `rubima` | [Rubyist Magazine（るびま）](https://magazine.rubyist.net)への寄稿 | Ruby の開発者・Ruby を教える人 | 寄稿の受け付けは編集の窓口で確かめる | ○ Ruby を教える場の話として | 4 | 要確認 |
| `ruby_kaigi` | RubyKaigi・地域 Ruby 会議（松江 Ruby 会議など）の発表の募集（CFP） | Ruby の開発者 | 募集の時期と形は会ごとに違う | ○ 募集が出たときに | 随時 | 要確認 |
| `ruby_jp` | ruby-jp（Ruby の人の Slack） | Ruby の開発者 | 宣伝のチャンネルの決まりに従う | ○ | 3 | 要確認 |
| `x_ja` | X（日本語） | 先生・開発者 | 短い文 + GIF。先生向けと開発者向けで文を分ける | ○ | 2 | — |

### 日本語の教育の場（先生）

| id | 場 | 読み手 | 載せる条件・投稿の形 | 合う度 | 優先 | 確かめ |
|---|---|---|---|---|---|---|
| `edu_conf` | 教育の学会・研究会（日本教育工学協会・情報処理学会の情報教育の研究会・日本産業技術教育学会・全国高等学校情報教育研究会） | 研究する先生・研究者 | 発表の申し込み・大会のブースや資料の配布。会ごとに決まりと時期が違う | ◎ 授業をする先生に直接届く | 随時 | 要確認 |
| `edu_board` | 教育委員会・地域の技術科や情報科の研究会 | 地域の先生 | 研修の案内・資料の配布。人のつながりで頼む | ◎ | 随時 | — |
| `fb_groups` | 先生の Facebook のグループ（プログラミング教育・技術科・情報科） | 先生 | グループの決まり（宣伝の可否）に従う | ○ | 3 | 要確認 |
| `note` | note の記事 | 先生・保護者 | 授業での使い方・教材の紹介の記事 | ○ 先生向けの LP の中身を、読み物にする | 3 | — |

## 出す順（案）

1. **いま出せる**（飛び先が README とエディターで足りる）: `awesome_microbit`・`awesome_kids` の PR、`x_ja`・`x_en`・`mastodon_ruby`・`bluesky` の短い投稿。
2. **記事を書いてから**: `devto`（英語）・`zenn`（日本語）→ その記事を `ruby_weekly`・`rubyflow`・`reddit_ruby` に出す。
3. **英語の LP（#3730）ができてから**: `reddit_csed`・`show_hn`。LP の URL を [`drafts.md`](drafts.md) に入れてから出す。
4. **募集の時期に合わせて**: `ruby_kaigi`・学会と研究会。

同じ週に出しすぎない（1 週間に 1〜2 か所）。出したあとの 2 週間は、コメントに答えられるようにしておく。

## 人間がする投稿の一覧

AI は投稿しない。人間が、上の順で 1 つずつ出す。出したら下の「投稿の記録」に書く。

- [ ] `awesome_microbit`: carlosperate/awesome-microbit に PR（文案は [`drafts.md`](drafts.md) の「awesome リストの 1 行」）
- [ ] `awesome_kids`: HollyAdele/awesome-programming-for-kids に PR（同）
- [ ] `x_ja`・`x_en`・`mastodon_ruby`・`bluesky`: 短い投稿（「SNS の短い文」。README の GIF を添える）
- [ ] `devto`: 英語の記事（「記事の骨子（英語）」を人間が書き上げる）
- [ ] `zenn`（と `qiita`）: 日本語の記事（「記事の骨子（日本語）」）
- [ ] `ruby_weekly`・`rubyflow`・`reddit_ruby`: 記事を出したあとに紹介（「掲示板・ニュースレターの紹介文」）
- [ ] `reddit_csed`・`show_hn`: 英語の LP ができてから（「掲示板・ニュースレターの紹介文」）
- [ ] `ruby_jp`・`fb_groups`・`note`・学会と研究会: 場の決まりを確かめてから

## 投稿の記録

| 日付 | id | URL（投稿・PR） | 結果（載った・返事・数の変化） |
|---|---|---|---|
| （まだない） | | | |

## 主要ファイル

- `docs/outreach/README.md` — 候補の一覧・決まり・投稿の一覧と記録（このファイル）
- `docs/outreach/drafts.md` — 英語と日本語の文案
