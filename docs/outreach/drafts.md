# 発信の文案（英語と日本語）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために用意したもの

[`README.md`](README.md) の候補の一覧で使う文案。人間が読んで直してから出す（決まりは README の「共通の決まり」）。

- `<EN_LP>` は英語の LP。**いまは仮**で `https://smalruby.jp/en/`。#3730 で URL が決まったら、ここを直す。
- `<UTM>` は、場の id を入れた `?utm_source=<id>&utm_medium=<種類>&utm_campaign=outreach`（README の「飛び先と計測」）。
  GitHub のリンクには付けない。
- 画像は README の GIF（`docs/github-presence/screenshots/0101-ruby-to-blocks-en-960x600.gif`・日本語は `0102-...-ja-...`）と、
  social preview（`docs/github-presence/social-preview-1280x640.png`）を使う。
- 文の中の事実は README（`README.md`・`README.ja.md`）とそろえる。特長を足したら、ここも直す。

## 英語

### awesome リストの 1 行

各リストの形に合わせる（題は title case、説明は 2 行まで、ピリオドで終える）。

**carlosperate/awesome-microbit**（「🆚 Visual Programming」のいちばん下）

```markdown
- [Smalruby](https://smalruby.app) - Free in-browser block editor for schools that converts blocks to Ruby and back, with micro:bit support (including micro:bit More). Built on Scratch 3.0.
```

**HollyAdele/awesome-programming-for-kids**（「Upper Elementary」のいちばん下）

```markdown
* [Smalruby](https://smalruby.app) - A free, open-source block editor that runs in the browser. Kids start with blocks and move on to writing the same program in Ruby, with blocks and code converted both ways.
```

PR の題: `Add Smalruby`。PR の本文:

```text
Smalruby (https://smalruby.app) is a free, open-source visual programming environment
used in schools in Japan, from elementary school to high school.
It is a fork of Scratch 3.0, and it converts blocks to Ruby code and back,
so students can move from blocks to text programming at their own pace.
No installation or account is needed. Source: https://github.com/smalruby/smalruby3-editor
Smalruby is not affiliated with or endorsed by the Scratch Foundation.

I am one of the maintainers. Thank you for maintaining this list!
```

### SNS の短い文

**X / Bluesky（280 字・300 字まで）**

```text
Smalruby: from blocks to Ruby code.

A free, open-source programming environment for schools. Write a program with blocks, switch to Ruby, and back again — it runs in the browser, no account needed.

Try it: https://smalruby.app<UTM>
⭐ https://github.com/smalruby/smalruby3-editor
```

**Mastodon（ruby.social。500 字まで）**

```text
Smalruby is a free, open-source visual programming environment for schools in Japan.
Students start with blocks, then write the same program in #Ruby. Blocks and Ruby are converted both ways (we parse Ruby with Prism compiled to WebAssembly).

It is a fork of Scratch 3.0 — many thanks to the Scratch team for sharing it as open source.

Try it in your browser: https://smalruby.app<UTM>
Source (a ⭐ helps us a lot): https://github.com/smalruby/smalruby3-editor

#EdTech #OpenSource #CSEd
```

**X のスレッド（特長を分けるとき）**

```text
1/ Smalruby: from blocks to Ruby code. A free, open-source programming environment for schools 🧵
2/ Blocks ⇄ Ruby: write Ruby in a full code editor and switch to blocks at any time. The conversion goes both ways.
3/ For classrooms: lessons with challenges, a class tool for teachers, and Mesh to connect several computers in real time.
4/ Devices: micro:bit, LEGO, and school robots.
5/ Built on Scratch 3.0, with thanks to the Scratch team. Try it: https://smalruby.app<UTM>
```

### 掲示板・ニュースレターの紹介文

**Reddit r/ruby**（題と本文）

```text
Title: Smalruby – a block editor for schools that converts blocks to Ruby and back

We maintain Smalruby, a free and open-source visual programming environment used in schools in Japan.
Students begin with blocks, and when they are ready they write the same program in Ruby.
The two views are converted both ways:

- Ruby → blocks: Ruby is parsed with Prism (the WebAssembly build of @ruby/prism) in the browser.
- Blocks → Ruby: a generator writes readable Ruby from the block data.
- There is also a desktop runtime gem (smalruby3, SDL2) to run the same programs outside the browser.

It is a fork of Scratch 3.0 (we keep following upstream). Not affiliated with the Scratch Foundation.

Try it (no account): https://smalruby.app<UTM>
Source: https://github.com/smalruby/smalruby3-editor

We would love feedback from Rubyists — especially on which Ruby idioms are worth teaching first.
```

**Reddit r/CSEducation**（英語の LP ができてから）

```text
Title: Free tool for moving students from block coding to text coding (Ruby)

I'd like to share a free tool we use in Japanese schools and ask for your opinions.
Smalruby lets students build a program with blocks and then see and edit the same program as Ruby code.
The conversion goes both ways, so students can check their typed code as blocks.

It runs in the browser (Chromebooks are fine), needs no account, and includes step-by-step lessons
and a class tool for teachers. It is open source and a fork of Scratch 3.0
(not affiliated with or endorsed by the Scratch Foundation).

Overview for teachers: <EN_LP><UTM>
Editor: https://smalruby.app<UTM>

How do you handle the step from blocks to text in your classes?
```

**Show HN**（英語の LP ができてから・1 回きり）

```text
Title: Show HN: Smalruby – Blocks and Ruby, converted both ways, in the browser

Smalruby is an open-source programming environment for schools in Japan. It is a fork of Scratch 3.0.
You can write a program with blocks, switch to a code editor and see it as Ruby, edit the Ruby, and switch back.
Ruby is parsed in the browser with Prism compiled to WebAssembly. Not affiliated with the Scratch Foundation.

Try it without an account: https://smalruby.app<UTM>
Code: https://github.com/smalruby/smalruby3-editor

Happy to answer questions about keeping a long-lived fork in sync with upstream, and about round-tripping code and blocks.
```

**Ruby Weekly・RubyFlow**（dev.to の記事を出したあと）

```text
Smalruby: converting visual programming blocks to Ruby and back in the browser
How a school programming environment in Japan uses Prism (WebAssembly) to turn students' Ruby into blocks,
and generates Ruby from blocks. <dev.to の記事の URL>
```

### 記事の骨子（英語・dev.to）

題の案: **"Round-tripping blocks and Ruby in the browser with Prism"**

1. どんな道具か（3〜4 行）。日本の学校で、ブロックから Ruby へ進むために使っている。GIF を 1 つ。
2. なぜ両方向か: 生徒が打った Ruby をブロックで確かめられると、文法の誤りに気づきやすい。
3. Ruby → ブロック: `@ruby/prism`（WebAssembly）で構文木を作り、ノードごとにブロックへ変える。変えられない書き方の扱い。
4. ブロック → Ruby: 生成器。読みやすい Ruby にする工夫（名前・インデント・コメント）。
5. upstream の Scratch に追従し続ける fork の作り方（マーカーで囲む・ADR に残す）。
6. Scratch への感謝と、関係がないこと。
7. 試す・★ のお願い・意見を聞かせてほしいこと。

タグ: `ruby` `education` `opensource` `showdev`。最後のリンクは `https://smalruby.app<UTM>` とリポジトリ。

## 日本語

### SNS の短い文

**X（先生向け。140 字ほど）**

```text
スモウルビーは、ブロックで作ったプログラムを Ruby のコードでも読み書きできる、無料のプログラミング環境です。ブラウザーで動き、登録はいりません。授業で使える教材と、学校で導入するための準備はこちら👇
https://smalruby.jp/teachers/<UTM>
```

**X（開発者向け）**

```text
ブロック ⇄ Ruby を、ブラウザーの中で両方向に変換するプログラミング環境「スモウルビー」を作っています。Ruby の構文解析は Prism（WebAssembly）。Scratch 3.0 の fork です。
試す: https://smalruby.app<UTM>
★ をいただけるとうれしいです: https://github.com/smalruby/smalruby3-editor
```

### 先生の場（グループ・研究会・メール）の紹介文

```text
スモウルビーのご紹介

スモウルビーは、小学校から高校までの授業で使える、無料のプログラミング環境です。
ブロックで作ったプログラムを、そのまま Ruby のコードとして読み書きできます。
ブロックから文字のプログラミングへ、生徒が自分のペースで進めます。

- ブラウザーで動きます（Chromebook でも使えます）。インストールも登録もいりません。
- プログラムを日本語で読み書きできるモードがあり、大学入学共通テストで使われる書き方（DNCL）にも対応しています。
- 技術科の D(2)・D(3)、情報I の授業で使える標準課題（ワークシート・先生用の記入例）を配っています。
- micro:bit や学校のロボットにもつなげます。

授業で使える教材と、学校で導入するための準備: https://smalruby.jp/teachers/<UTM>
すぐに試す: https://smalruby.app<UTM>

スモウルビーは、Scratch Foundation の Scratch 3.0 の fork です。Scratch を公開している Scratch のチームに感謝しています（Scratch Foundation とは関係がなく、推奨も受けていません）。
開発: NPO 法人 Ruby プログラミング少年団
```

### 記事の骨子（日本語）

**Zenn（開発者向け）** 題の案: 「ブロックと Ruby をブラウザーの中で両方向に変換する — スモウルビーの作り方」

1. スモウルビーとは（3〜4 行・GIF）。
2. Ruby → ブロック: Prism（WebAssembly）で構文木を作り、ブロックへ変える。変えられない書き方の扱い。
3. ブロック → Ruby: 生成器の工夫。
4. Scratch 3.0 の fork を続ける工夫（upstream の取り込み・マーカー・ADR）。
5. Scratch への感謝。
6. 試す・★ のお願い。

**Qiita（使う人向け）** 題の案: 「ブロックから Ruby へ — スモウルビーで同じプログラムを両方で書いてみる」

1. ブロックで簡単なゲームを作る。
2. ルビーのタブで、同じプログラムを Ruby で見る・直す。
3. 直した Ruby をブロックに戻して確かめる。
4. 授業での使いどころ（標準課題の紹介）。

**note（先生・保護者向け）** 題の案: 「ブロックから文字のプログラミングへ、つまずかずに進むには」
先生向けの LP（`https://smalruby.jp/teachers/`）の中身を、授業の場面の話として書く。リンクは最後に 1 つ。
