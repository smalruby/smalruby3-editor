# 現在地（`current-status`）

autopilot 全体のいまを 1 枚にまとめた artifact。モニターには、作るボタンとリンクだけを出す。

- **入口**: [上の帯](topbar.md)の ⋯
- **部品**: `current-status.js`・`current-status-job.js`（`tools/autopilot/src/`）・`tools/autopilot/templates/current-status/`
- **data-testid**: 「現在地を作る」`current-status-make`・「現在地を開く」`current-status-link`・最終更新 `current-status-updated`

**現在地**は Claude に作らせる artifact（claude.ai のページ）で、モニタにはリンクと最終更新の時刻だけを出す。
トークンを使うので、**人間が上の行の ⋯ の「現在地を作る」を押したときだけ**作り直す（`POST /current-status`）。

1. daemon が材料（`GET /status.json` と同じ JSON）をファイルに書き、`autopilot-current-status` の worker を 1 つ起動する
   （Issue に属さない job。Status / AI Status は動かさず、並行上限の外。走っている間は 409）。
2. worker はテンプレート（`tools/autopilot/templates/current-status/template.html`）の下書きを
   `bin/current-status-render.js --material … --draft …` で作り、ことば（冒頭の説明・人間にしてほしいこと・EPIC の一言・入れたもの）を
   足して HTML にし、Artifact ツールで publish する。**2 回目からは同じ URL を更新する**。
3. 結果ファイルの `artifactUrl` を daemon が `tmp/autopilot-state/current-status.json`（`AUTOPILOT_STATE_DIR` で場所を変えられる）に
   残し、次回の `AUTOPILOT_ARTIFACT_URL` にする。最初の URL を決めておきたいときは settings の `currentStatus.artifactUrl`。
4. worker がテンプレートの改善の案を `templateNotes` に書くと、daemon が `current-status-notes.jsonl` にためる（モニタに数が出る）。
   採り方は `tools/autopilot/templates/current-status/IMPROVEMENTS.md`。形が決まったら、下書き（`draftDataFromMaterial`）だけで
   Claude なしに作れるようにする。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
