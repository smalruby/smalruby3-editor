<div align="center">

<img src="packages/scratch-gui/src/components/menu-bar/hatti.svg" alt="Smalruby logo" width="96">

# Smalruby

**From blocks to Ruby code — free, open-source programming for schools.**

[**Try it now at smalruby.app**](https://smalruby.app) ·
[Docs](docs/README.md) ·
[smalruby.jp](https://smalruby.jp) ·
[日本語](README.ja.md)

[![GitHub stars](https://img.shields.io/github/stars/smalruby/smalruby3-editor?style=social)](https://github.com/smalruby/smalruby3-editor/stargazers)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

</div>

![Write Ruby, switch to blocks, and run it with the green flag](docs/github-presence/screenshots/0101-ruby-to-blocks-en-960x600.gif)

Smalruby is a visual programming environment that runs in the browser.
Students start with blocks, and when they are ready, they write the same program in **Ruby**.
Blocks and Ruby are converted **both ways**, so a program made with blocks can be read as Ruby code,
and Ruby code can be checked as blocks.

Smalruby is used in classrooms in Japan, from elementary school to high school.

## Built on Scratch, with thanks

Smalruby is a **fork of [Scratch 3.0](https://github.com/scratchfoundation/scratch-editor)** by the Scratch Foundation.
We are deeply grateful to the Scratch team and the Scratch community for creating and sharing Scratch as open source.
Smalruby keeps following upstream Scratch and adds what students need to move on from blocks to text programming.

Smalruby is an independent project. It is not affiliated with or endorsed by the Scratch Foundation.
Scratch is a trademark of the Scratch Foundation (see [TRADEMARK](TRADEMARK)).

## Features

| | |
|---|---|
| **Blocks ⇄ Ruby** | Write Ruby in a full code editor (Monaco) and switch to blocks at any time. The conversion goes both ways. |
| **Japanese mode** | Read and write programs in Japanese, including the notation used in Japan's university entrance exam (DNCL). |
| **Lessons** | Step-by-step courses with challenges, so students can learn without a teacher's explanation. |
| **Classroom** | Teachers can create a class, share assignments, and see students' work. |
| **Mesh** | Connect several computers in real time and make programs that talk to each other. |
| **Devices** | micro:bit, LEGO, and robots for schools, in addition to the Scratch extensions. |
| **AI helper** | Rubytee, an AI assistant that rewrites a student's program to show another way to write it. |
| **Desktop runtime** | Run Ruby programs on your computer with the [`smalruby3` gem](ruby/smalruby3/) (SDL2). |

| Ruby tab | Code (blocks) tab |
|---|---|
| ![Ruby tab](docs/github-presence/screenshots/0103-ruby-tab-en-1280x800.png) | ![Code tab](docs/github-presence/screenshots/0104-code-tab-en-1280x800.png) |

## Try it

Open **<https://smalruby.app>** in your browser. No installation and no account are needed.

## Like it? Give us a star ⭐

If you find Smalruby useful, please **star this repository**.
Stars help teachers and developers around the world find Smalruby.

## For developers

This repository is a monorepo (npm workspaces).

```
packages/
  scratch-gui/            React UI, Ruby editor, Japanese mode
  scratch-vm/             Virtual machine that runs projects
  scratch-render/         WebGL stage renderer
  scratch-svg-renderer/   SVG processing
infra/                    AWS CDK projects (Mesh, AI helper, Classroom, API)
ruby/smalruby3/           Desktop runtime (Ruby gem)
docs/                     Documentation for each feature
```

Quick start with Docker:

```bash
git clone --recurse-submodules https://github.com/smalruby/smalruby3-editor.git
cd smalruby3-editor
cp .env.example .env
docker compose run --rm app npm install
docker compose run --rm app npm run build:dev
docker compose up app          # http://localhost:8601
```

- [CONTRIBUTING.md](CONTRIBUTING.md) — how to develop, test, and send a pull request (in Japanese)
- [docs/README.md](docs/README.md) — documentation for each feature (in Japanese)
- [docs/architecture-overview.md](docs/architecture-overview.md) — how the packages fit together
- [Smalruby language specification](docs/smalruby-language-spec.md) — the Ruby that Smalruby understands

Issues and pull requests are welcome, in English or Japanese.

## License

Smalruby is licensed under the [GNU Affero General Public License v3.0](LICENSE), the same as upstream Scratch.
Some parts have their own license (for example, the `smalruby3` gem is MIT). See the LICENSE file in each directory.

## Who makes Smalruby

Smalruby is developed by [Ruby Programming Shounendan](https://smalruby.jp), a non-profit organization in Japan
that teaches programming to children with Ruby.

## Donate to Scratch

[Scratch](https://scratch.mit.edu) is free for everyone, and so is Smalruby, because Scratch is.
Please consider [donating to the Scratch Foundation](https://secure.donationpay.org/scratchfoundation/).
