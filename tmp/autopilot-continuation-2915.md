# autopilot continuation — #2915

iteration: 1

## 完了済み
- 実行時のチェックを入れる・切る（`rubyRunWatched`・実行ボタン・ルビータブの緑の旗・ほかのタブ/日本語モードで切る）
- 警告の欄 `src/components/ruby-runtime-warnings/`、まとめ・回数・スプライトの札・行へ移る・光らせる・波線
- 行の求め方 `src/lib/ruby-runtime-warning-lines.js`（pairBlocks / relocateRubyLine / originalTargetOf）
- unit テスト 3 ファイル（通過）、翻訳 3 言語、トークン、docs（ruby-editor/README・tokens.md）
- Draft PR #2939（base: topic/ruby-runtime-warnings-2859）

## 残タスク
1. integration テスト（`test/integration/ruby-tab/` に 1 ファイル）: ルビータブで `when_flag_clicked do; say(7 / 0); end` を実行ボタン → `ruby-runtime-warnings` の行が出る・`data-line` が合う。2 つ目のスプライトの警告の札を押すとそのスプライトに切りかわる。コードタブの緑の旗では欄に行が増えない。
2. スクリーンショット: `docs/ruby-editor/screenshots/` に警告の欄（例 `0110-runtime-warnings.png`）を撮り、README の「実行時の警告」に貼る。PR 本文にモックアップ（https://claude.ai/artifact/VkZc7azHA6M39jEP4S9ymo）と実装を並べる。
3. 実機（dev server）で、緑の旗・クローン・ほかのスプライトの行が正しいかを確かめる（`pairBlocks` が組にできないスクリプトは行なしで出る）。

## 次の一手
`npm run build:dev`（scratch-gui）→ integration テストを書いて流す → dev server でスクリーンショット。

## 継続して安全か
安全。ブランチ topic/autopilot-2915 は push 済みで、unit テストと lint は通っている。
