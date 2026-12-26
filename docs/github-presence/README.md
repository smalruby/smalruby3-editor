# GitHub のリポジトリの見た目（README・説明・topics・social preview）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために用意したもの

## 概要

GitHub を使う人（開発者・教育関係者・海外の人）に smalruby3-editor を見つけてもらい、star を付けたくなる形にするための
README とリポジトリの設定をまとめる。

- README は英語（`README.md`）を先頭にし、日本語（`README.ja.md`）と互いにリンクする。
- **Scratch（scratchfoundation/scratch-editor）の fork であることと感謝を、はっきり書く**。fork は外さない。
- Scratch の名前は「fork 元・感謝」として書き、宣伝の文句（題名・キャッチコピー・画像の大きな文字）には使わない。
  `TRADEMARK` は、Scratch の名前やロゴを派生物の推奨・宣伝に使うことを許していない。
  README には「Scratch Foundation とは関係がなく、推奨も受けていない」と書く。

## リポジトリの設定（人間がする）

説明・homepage・topics は repo の administration の権限が要り、Bot と `bin/gh-admin` では変えられない。
social preview の画像は API が無く、ブラウザでしか設定できない。どれも人間が Settings で行う。

| 項目 | 値 |
|---|---|
| Description | `Smalruby: from blocks to Ruby code. A free, open-source visual programming environment for schools — a fork of Scratch 3.0 with two-way blocks ⇄ Ruby conversion, a Japanese mode, lessons, and classroom tools.` |
| Website（homepage） | `https://smalruby.app` |
| Topics | `education` `ruby` `scratch` `programming-education` `japanese` `visual-programming` `block-programming` `scratch3` `computer-science-education` `kids` `stem` `classroom` `microbit` `dncl` |
| Social preview | [`social-preview-1280x640.png`](social-preview-1280x640.png)（Settings → General → Social preview → Edit → Upload an image） |

topics は 20 個まで。上の 14 個はどれも小文字・ハイフンだけで、GitHub の決まりに合う。

## 画像

| ファイル | 中身 | 使う場所 |
|---|---|---|
| [`screenshots/0101-ruby-to-blocks-en-960x600.gif`](screenshots/0101-ruby-to-blocks-en-960x600.gif) | Ruby で書く → ブロックに切りかえる → 緑の旗で動かす（英語の画面） | `README.md` |
| [`screenshots/0102-ruby-to-blocks-ja-960x600.gif`](screenshots/0102-ruby-to-blocks-ja-960x600.gif) | 同じ流れ（日本語の画面） | `README.ja.md` |
| [`screenshots/0103-ruby-tab-en-1280x800.png`](screenshots/0103-ruby-tab-en-1280x800.png) | ルビーのタブ（英語の画面） | `README.md`・social preview |
| [`screenshots/0104-code-tab-en-1280x800.png`](screenshots/0104-code-tab-en-1280x800.png) | コードのタブ（英語の画面） | `README.md`・social preview |
| [`social-preview-1280x640.png`](social-preview-1280x640.png) | リンクを貼ったときに出る画像（GitHub の推奨は 1280×640） | リポジトリの設定 |

`README.ja.md` の静止画は、`docs/ruby-editor/screenshots/` のもの（ルビー・ふりがな・日本語モード）を使う。

### 撮り直す

画面が変わったら、develop のプレビュー（`https://preview.smalruby.app/develop/`）で撮り直す。
道具は `tools/` にあり、リポジトリの直下の `node_modules`（playwright・jimp・omggif）で動く。

```bash
mkdir -p tmp/readme-en tmp/readme-ja
node docs/github-presence/tools/capture-demo.cjs tmp/readme-en en
node docs/github-presence/tools/capture-demo.cjs tmp/readme-ja ja
node docs/github-presence/tools/make-gif.cjs tmp/readme-en docs/github-presence/screenshots/0101-ruby-to-blocks-en-960x600.gif 960 600
node docs/github-presence/tools/make-gif.cjs tmp/readme-ja docs/github-presence/screenshots/0102-ruby-to-blocks-ja-960x600.gif 960 600
cp tmp/readme-en/still-ruby.png docs/github-presence/screenshots/0103-ruby-tab-en-1280x800.png
cp tmp/readme-en/still-blocks.png docs/github-presence/screenshots/0104-code-tab-en-1280x800.png
node docs/github-presence/tools/render-social-preview.cjs "$PWD/docs/github-presence/social-preview.html" docs/github-presence/social-preview-1280x640.png
```

- `capture-demo.cjs` は、Ruby のコードを 1 行ずつ入れ（Monaco の `setValue`。自動のインデントと閉じ括弧を避ける）、
  コードのタブへ切りかえ、緑の旗で動かしたコマを `f000.png` から順に撮る。ようこその吹き出しは CSS で隠す。
- `make-gif.cjs` は、コマを縮めて 255 色にし、前のコマと同じ画素を透明にして GIF を小さくする（1 つ 250 KB ほど）。
- social preview は `social-preview.html` を描いたもの。文や切り抜きを変えるときは HTML を直して描き直す。
  - 切り抜きは、ステージ・コード・ブロックが途中で切れない所で切る（コードのタブはステージの右端まで、ルビーのタブは空の行の手前まで）。
    0103・0104 を撮り直して配置が変わったら、`.s1`・`.s2` の幅と `margin` も合わせる。
  - 描いたら、幅 600px ほどに縮めても見て、不自然な切れ目が無いことを確かめる。
- コンテナの中では、外への通信がプロキシを通るので、`capture-demo.cjs` は `HTTPS_PROXY` を chromium に渡す。

## 主要ファイル

- `README.md` / `README.ja.md` — リポジトリの README（英語・日本語）
- `docs/github-presence/social-preview.html` — social preview の原本
- `docs/github-presence/tools/` — 画像を撮り直す道具
