# tools/forms

Google フォームの中身をリポジトリで持ち、AI が変えて人間がレビューしてから当てる道具。
使い方・決まり・分かっている制約は `docs/forms/README.md`。

- `definitions/<name>.json` — フォームの中身の正（フォームの ID は書かない）
- `bin/forms-build` — 定義を検査し、`apps-script/definitions.gen.js` を作る
- `apps-script/` — フォームに当てる Google Apps Script（ホストから `clasp push`。`config.js` に ID）
- `test/` — `node --test tools/forms/test/definition.test.mjs`
