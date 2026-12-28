# Smalruby Marker Blocks (scratch-vm)

scratch-vm の **upstream ファイルに埋め込んだ Smalruby マーカー**の一覧。マーカーの書式・ルールは
`.claude/rules/code-style.md` の「Smalruby Marker Comments」を参照。

> このファイルは `.claude/` の外（`docs/maintenance/`）に置く。実装中に頻繁に編集するため、
> Claude Code の「設定ファイル編集」確認プロンプトで自動実行が止まらないようにするのが目的。

**重要**: Smalruby 固有ファイル（`packages/scratch-vm/.prettierignore` のホワイトリストに含まれるファイル）には
マーカー不要。このファイルに記載するのは **upstream ファイルに埋め込んだマーカーのみ**。

## 現在のマーカー一覧

| ファイル | 機能名 | 説明 |
|----------|--------|------|
| `src/extension-support/extension-manager.js` | extension registration | Smalruby 拡張機能の登録 |
| `src/blocks/scratch3_operators.js` | regex support | operator_contains で正規表現マッチングをサポート |
| `src/engine/comment.js` | toXML modernization | Blockly v12 対応: `pinned="${!minimized}"` + `collapsed="${minimized}"` (v2.1.19 deserializer が読む属性、v13.7.2 整合 #751) + (0,0) 時の x/y 属性省略 (Smalruby 独自) |
| `src/engine/runtime.js` | toolboxitemid for extension categories | Blockly v12 対応: 拡張機能のカテゴリ XML に `toolboxitemid` 属性を追加。Blockly v12 の ContinuousToolbox は `toolboxitemid` から id を読むため、未指定だと `blockly-XXX` の auto-id が StatusIndicatorLabel.extensionId に伝搬し、`!` 接続モーダルが拡張機能を見つけられず scanning で固まる |
| `src/engine/runtime.js` | BEFORE_STEP event | upstream v13.7.2 が削除した `BEFORE_STEP` イベント（getter + `_step` での emit）を維持。Mesh v2 (broadcast-receiver.js / mesh-service.js) が毎フレーム queued remote events を流すために購読している |
| `src/engine/runtime.js` | broadcast argument type | `ArgumentTypeMap` に引数の型 `broadcast` を足す（影は `event_broadcast_menu`）。拡張機能のブロックが標準の「送る」と同じメッセージのドロップダウンを使えるようにする。Mesh v2 の「(メッセージ1 ▼) といっしょに ( ) を送る」が使う。引数名を `BROADCAST_INPUT` にすると execute.js が `args.BROADCAST_OPTION = {id, name}` を渡す |
| `src/engine/runtime.js` | extension monitor label arguments | 拡張機能のモニターの名前の `[引数]` を、モニターの値（メニューなら項目の文字）に置き換える `labelFn` を `getLabelForOpcode` が返す（`_fillMonitorLabelArguments`）。upstream のままだと「[POSITION] のDCモーター…」のように引数の名前が出る。値の入らない引数は `[引数]` のまま。scratch-gui の `monitor-adapter.js` は `labelFn` があれば使う |
| `src/engine/blocks.js` | XML coords guard | `blockToXML` で x/y が finite number のときだけ XML 属性を出力。Ruby → blocks 変換の x/y 未指定 (undefined) を scratch-blocks v2 に正しく伝え、`fromRuby` 再レイアウト経路を維持する |
| `src/engine/blocks.js` | orphaned-parent guard | `getTopLevelScript` で `block.parent` が this._blocks に存在しない場合に停止。Ruby → blocks 変換中の孤立 parent id で `undefined.parent` 参照クラッシュを防ぐ |
| `src/engine/blocks.js` | unchanged comment events | `blocklyListen` のコメントの move・collapse・resize・change で、VM の値が変わったときだけ `PROJECT_CHANGED` を出す（**同名マーカー 4 ペア**。位置は 1px 未満の差を数えない）。スプライトの切りかえ・コードのタブへ戻るときの scratch-blocks の描きなおしで「変更あり」にならないようにする（ADR 0011）。`test/unit/project_changed_state_blocks.js` にも同名のマーカーでテストを足した |
| `src/extensions/scratch3_translate/index.js` | translate CORS proxy | 翻訳 URL を Smalruby の**汎用** CORS プロキシ (`<SCRATCH_API_PROXY_ENDPOINT>/cors-proxy?url=<encoded 翻訳URL>`。既定 `https://api.smalruby.app`) で包む。プロキシの URL は `src/util/cors-proxy-url.js` の `getCorsProxyHost()` で組み立てる。Scratch の翻訳サービスは CORS を scratch.mit.edu 限定にしたため smalruby.app からの直叩きが失敗する。汎用 cors-proxy はテキスト応答をそのまま返すので専用 Lambda (`/scratch-api-proxy/translate`) は不要 (obsolete)。`serverURL` は upstream の値 (`https://translate-service.scratch.mit.edu/`) のまま維持し、URL 組み立て箇所だけラップするので upstream 差分が最小。text2speech (#859) と同じ方式に統一 (#862)。過去にマーカー無しで上書きした版が v13.7.2 upstream マージで静かに revert された (#857) ため、マーカーで囲んで次回以降のマージで検知できるようにする |
| `src/extensions/scratch3_text2speech/index.js` | synthesis CORS proxy | 音声合成 URL を Smalruby の**汎用** CORS プロキシ (`<SCRATCH_API_PROXY_ENDPOINT>/cors-proxy?url=<encoded 合成URL>`。既定 `https://api.smalruby.app`) で包む。プロキシの URL は `src/util/cors-proxy-url.js` の `getCorsProxyHost()` で組み立てる。Scratch の音声合成サービスは CORS を scratch.mit.edu 限定にしたため smalruby.app からの直叩きが失敗する。汎用 cors-proxy はバイナリ音声を Base64 で返却する (API Gateway がバイト列にデコード) ので専用 Lambda は不要。`SERVER_HOST` は upstream の値のまま維持し、URL 組み立て箇所だけラップするので upstream 差分が最小。translate (#857) と同じ根本原因 (#859) |
| `src/extensions/scratch3_translate/index.js` / `src/extensions/scratch3_text2speech/index.js` | CORS proxy url | `src/util/cors-proxy-url.js` の `getCorsProxyHost` の require（各ファイル 1 ペア）。上の translate / synthesis CORS proxy マーカー内の `CORS_PROXY_HOST` が使う |
| `webpack.config.js` | scratch api proxy endpoint | `DefinePlugin` に `process.env.SCRATCH_API_PROXY_ENDPOINT` を追加。scratch-vm 単体ビルド（`dist/web`・playground）で `process` が未定義にならないようにする。scratch-gui は scratch-vm を `src` からバンドルし、自前の `DefinePlugin`（同名キー・既定 `https://api.smalruby.app`）で置き換える |
| `src/virtual-machine.js` | mesh v1 to v2 migration | mesh v1→v2 移行の統合（**同名マーカー 4 ペア**）: ① `serialization/smalruby-migration.js` からの import、② プロジェクトロード時の `options.migrateMeshV1ToV2` 分岐、③ `hasMeshV1Project` / `hasKoshienProject` / `migrateMeshV1InBackpackBlocks` / `migrateMeshV1InBackpackSprite` メソッド群、④ `shareBlocksToTarget` での stray v1 opcode 書き換え。mesh v1 サービス廃止後もプロジェクト/バックパックを壊さないための後方互換 |
| `src/virtual-machine.js` | mesh v1 to v2 migration on install | `installTargets` の先頭で、読み込んだターゲットの v1 opcode と拡張 ID `mesh` を v2 に書き換える（`migrateMeshV1InTargets`）。v1 の拡張機能本体を削除したので、`migrateMeshV1ToV2` を付けない読み込み（初期プロジェクト・スプライト追加など）でも `mesh` をロードしに行かないようにする |
| `src/engine/runtime.js` | extensionStorage / extensionStorage reset | 作品全体の拡張機能の設定 `runtime.extensionStorage`（拡張機能の ID → 値。TurboWarp と同じ形）を constructor で用意し、`dispose()` で空にする（前の作品の設定を持ちこさない）。Studuino モードの状態とポートの設定（`smalrubotS1`）が使う |
| `src/serialization/sb3.js` | extensionStorage | `serialize` で `runtime.extensionStorage` が空でなければ project.json のトップレベル `extensionStorage` に書き、`deserialize` で作品全体を読むとき（スプライトでないとき）に戻す（無ければ `{}`）。空なら書かないので、通常の作品の project.json は変わらない。本家 Scratch は知らないキーを無視して読む |
| `src/extension-support/extension-manager.js` | builtin extension entries | `builtinExtensions` オブジェクトリテラル内の直書き 2 行（`meshV2` / `smalrubotS1`）。新規拡張はこの形式ではなく `smalruby-extensions.js` 経由で登録する（`.claude/rules/scratch-vm/development.md`） |
| `src/engine/sequencer.js` | step run | `stepThread` の各ブロックの前で、ルビータブの「1 行ずつ」（`src/smalruby/step-run/`）が `runtime._smalrubyStepRun.beforeBlock` で止めるかを聞く。止めるときはブロックを動かさずに `STATUS_YIELD_TICK` で譲る。1 行ずつを使っていないあいだは `active` が false で、何もしない |
| `src/engine/sequencer.js` | ran blocks | `stepThread` で各ブロックを動かす前（step run が止めなかったとき）に、`runtime._smalrubyRanBlock(thread, blockId)` があれば呼ぶ。ルビータブの「動いている行」（scratch-gui の `ruby-running-lines.js`）が、そのフレームで動いたブロック（速いループの中の行）を光らせるのに使う。ルビーの行を光らせているあいだだけ付き、無ければ何もしない |
| `src/engine/blocks.js` | block click threads | ブロックのクリックの `toggleScript` に `blockClick: true` を足す。ルビー・日本語のタブの実行も `stackClick: true` で始めるので、それだけではクリックと見分けられない |
| `src/engine/runtime.js` | block click threads | `_pushThread` と `_restartThread` で、スレッドに `startedByBlockClick`（クリックで始めたか、クリックで始めたスクリプトが始めたか）を付ける（import と合わせて**同名マーカー 3 ペア**）。ルビー・日本語のタブで始めた実行の違反で止める決まり（`src/smalruby/runtime-checks/`）が、コードのタブで押したブロックを除くのに使う |

## 関連ファイル

マーカーで囲まれたコードが参照するファイル:
- `src/extension-support/smalruby-extensions.js` — extension-manager.js のマーカーから参照
- `src/serialization/smalruby-migration.js` — virtual-machine.js のマーカーから参照（mesh v1→v2 移行・koshien 検出）
- `test/unit/blocks_operators_regex.js` — scratch3_operators.js の regex support のテスト
- `test/unit/extension_translate_proxy.js` — scratch3_translate/index.js の translate CORS proxy のテスト
- `test/unit/extension_text2speech_proxy.js` — scratch3_text2speech/index.js の synthesis CORS proxy のテスト
- `src/util/cors-proxy-url.js` — translate / text2speech の CORS proxy url マーカーから参照（`SCRATCH_API_PROXY_ENDPOINT` から `<endpoint>/cors-proxy` を組み立てる）
- `test/unit/util_cors-proxy-url.js` — cors-proxy-url.js のテスト
- `src/smalruby/step-run/index.js` — sequencer.js の step run マーカーから参照（止める・1 行進める・つづける）
- `test/unit/smalruby_step_run.js` — step run のテスト
- `src/smalruby/block-click-threads.js` — runtime.js の block click threads マーカーから参照
- `test/unit/smalruby_block_click_threads.js` — block click threads のテスト
- `test/unit/smalruby_ran_blocks.js` — ran blocks のテスト
