# スモウルビー標準課題（assignments/）

クラス管理で使う「標準課題」の成果物です。エディタと一緒に `https://smalruby.app/assignments/` で公開します。
説明・決まりごとは [`docs/standard-assignments/README.md`](../docs/standard-assignments/README.md) を見てください。

- ライセンス: CC0 1.0（[`LICENSE`](LICENSE)）。リポジトリのほかの部分のライセンスとは別です。
- 公開するのは成果物（目録と課題の説明の JSON・PDF・sb3）です。ワークシートの原本と PDF を作るスクリプトは [`src/`](src/README.md) にあり、サイトには出しません。
- 小学生向けの標準課題は、ワークシートではなく**指導案**（先生が読む資料）です。原本と雛形は [`src/es-lesson-plan/`](src/es-lesson-plan/) にあります。
- 置き場は「単元・時間・版」の形です: `<単元>/<時間>/`（最新）と `<単元>/v<版>/<時間>/`（版を固定）。生徒用の資料は `student/`、先生用の資料は `teacher/` に置きます。目録は `index.json` です。
- 先生用の資料は、生徒の画面には出しませんが、公開の資料です。
- 先生向けのページ（`index.html`・`es/`・`jhs/`・`hs/`・`<単元>/teacher/index.html`）は、`src/pages/build.mjs` が目録から作ります。手で直さないでください。
- `<単元>/v<版>/` は一度置いたら変えません。直すときは単元の版を上げて新しい版のディレクトリを足し、`<単元>/`（最新）をその版と同じ中身にします（単元の公開スクリプトが行います）。
