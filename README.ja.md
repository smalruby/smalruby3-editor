<div align="center">

<img src="packages/scratch-gui/src/components/menu-bar/hatti.svg" alt="スモウルビーのロゴ" width="96">

# スモウルビー（Smalruby）

**ブロックから Ruby へ。学校で使える、無料でオープンソースのプログラミング環境。**

[**smalruby.app ですぐに試す**](https://smalruby.app) ·
[ドキュメント](docs/README.md) ·
[smalruby.jp](https://smalruby.jp) ·
[English](README.md)

[![GitHub stars](https://img.shields.io/github/stars/smalruby/smalruby3-editor?style=social)](https://github.com/smalruby/smalruby3-editor/stargazers)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

</div>

![Ruby で書き、ブロックに切りかえ、緑の旗で動かす](docs/github-presence/screenshots/0102-ruby-to-blocks-ja-960x600.gif)

スモウルビーは、ブラウザで動くビジュアルプログラミング環境です。
ブロックでプログラミングを始め、慣れたら同じプログラムを **Ruby** で書けます。
ブロックと Ruby は**どちらの向きにも**変換できるので、ブロックで作ったプログラムを Ruby のコードとして読んだり、
Ruby のコードをブロックで確かめたりできます。

日本の小学校から高校までの授業で使われています。

## Scratch への感謝

スモウルビーは、Scratch Foundation の **[Scratch 3.0](https://github.com/scratchfoundation/scratch-editor) の fork** です。
Scratch を作り、オープンソースとして公開している Scratch のチームとコミュニティに、心から感謝します。
スモウルビーは upstream の Scratch に追従しながら、ブロックから文字のプログラミングへ進むために要るものを足しています。

スモウルビーは独立したプロジェクトで、Scratch Foundation とは関係がなく、その推奨を受けたものでもありません。
Scratch は Scratch Foundation の商標です（[TRADEMARK](TRADEMARK)）。

## 特長

| | |
|---|---|
| **ブロック ⇄ Ruby** | 本格的なコードエディター（Monaco）で Ruby を書き、いつでもブロックに切りかえられる。変換はどちらの向きにもできる。 |
| **日本語モード** | プログラムを日本語で読み書きできる。大学入学共通テストで使われる書き方（DNCL）にも対応。 |
| **レッスン** | チャレンジ付きのコースで、先生の説明がなくても一歩ずつ学べる。 |
| **クラス** | 先生がクラスを作り、課題を配り、生徒の作品を見られる。 |
| **メッシュ** | 何台ものコンピューターをリアルタイムにつなぎ、やりとりするプログラムを作れる。 |
| **デバイス** | Scratch の拡張機能に加えて、micro:bit・LEGO・学校向けのロボットに対応。 |
| **AI のヘルパー** | AI のアシスタント「ルビティー」が、生徒のプログラムの別の書き方を見せる。 |
| **デスクトップで実行** | [`smalruby3` gem](ruby/smalruby3/)（SDL2）で、Ruby のプログラムをコンピューターで動かせる。 |

| ルビーのタブ | ふりがな | 日本語モード（DNCL） |
|---|---|---|
| ![ルビーのタブ](docs/ruby-editor/screenshots/0101-ruby-mode-1280x800.png) | ![ふりがな](docs/ruby-editor/screenshots/0102-furigana-mode-1280x800.png) | ![日本語モード](docs/ruby-editor/screenshots/0103-dncl-mode-1280x800.png) |

## 試す

ブラウザで **<https://smalruby.app>** を開くだけです。インストールもアカウントもいりません。

## 気に入ったら star を ⭐

スモウルビーが役に立ったら、このリポジトリに **star** を付けてください。
star は、世界の先生や開発者がスモウルビーを見つける手がかりになります。

## 開発者の方へ

このリポジトリは npm workspaces のモノレポです。

```
packages/
  scratch-gui/            React の画面、Ruby のエディター、日本語モード
  scratch-vm/             作品を動かす VM
  scratch-render/         WebGL のステージの描画
  scratch-svg-renderer/   SVG の前処理
infra/                    AWS CDK（メッシュ・AI のヘルパー・クラス・API）
ruby/smalruby3/           デスクトップで動かす Ruby の gem
docs/                     機能ごとのドキュメント
```

Docker での始め方:

```bash
git clone --recurse-submodules https://github.com/smalruby/smalruby3-editor.git
cd smalruby3-editor
cp .env.example .env
docker compose run --rm app npm install
docker compose run --rm app npm run build:dev
docker compose up app          # http://localhost:8601
```

| 知りたいこと | 読むもの |
|---|---|
| **新しく参加した。何から読めばいい？** | [`CONTRIBUTING.md`](CONTRIBUTING.md) → [`docs/architecture-overview.md`](docs/architecture-overview.md) |
| **○○の機能はどう動いている？** | [`docs/README.md`](docs/README.md)（機能の索引） |
| **VM の中のしくみ** | [`docs/scratch-vm/`](docs/scratch-vm/) |
| **AWS のインフラの全体** | [`docs/infra/`](docs/infra/) |
| **デスクトップで Ruby を動かす（smalruby3 gem）** | [`docs/smalruby3-gem/`](docs/smalruby3-gem/) |
| **スモウルビーの Ruby の言語仕様** | [`docs/smalruby-language-spec.ja.md`](docs/smalruby-language-spec.ja.md) |
| **AI のアシスタント（Claude Code など）への指示** | [`CLAUDE.md`](CLAUDE.md) と [`.claude/rules/`](.claude/rules/) |

Issue と pull request は、日本語でも英語でも歓迎します。

## ライセンス

スモウルビーのライセンスは、upstream の Scratch と同じ [GNU Affero General Public License v3.0](LICENSE) です。
一部は別のライセンスです（たとえば `smalruby3` gem は MIT）。各ディレクトリの LICENSE を見てください。

## 作っている人たち

スモウルビーは、Ruby で子どもたちにプログラミングを教えている
[NPO 法人 Ruby プログラミング少年団](https://smalruby.jp) が開発しています。

## Scratch への寄付

[Scratch](https://scratch.mit.edu) はだれでも無料で使えます。スモウルビーが無料なのも、Scratch があるからです。
[Scratch Foundation への寄付](https://secure.donationpay.org/scratchfoundation/)をご検討ください。
