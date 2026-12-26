# スクリーンショット

デザインシステムの見本の画像を置く。名前は `<番号4桁>-<内容>[-<viewport>].png`（[`../../_screenshot-guidelines.md`](../../_screenshot-guidelines.md)）。

撮るときは、上流の値が見えるように 1366×1024 で開き、スモウルビーの吹き出しなどを隠すか、部品だけを切り抜く。

見本は `tools/playwright-verify/capture-design-system.mjs` で撮る（`DOCS_SHOTS=1` で下の画像を撮り直す。使い方は [`../README.md`](../README.md) の「撮影スクリプトで値と見本を取る」）。ただし `06xx`（ブロック）は撮影スクリプトでは撮らない（色のモードを切りかえて撮る。撮り方は [`../blocks.md`](../blocks.md) の「見本の撮り方」）。`0303`・`0304`・`0508`・`0509`・`0901`・`0902` もまだ撮影スクリプトの `DOC_SHOT_NAMES` に無い（同じ条件の 1366×1024 で撮った。`0303`・`0304`・`0508`・`0901` はスモウルビーの吹き出しを隠して撮った）。撮り直すときは、撮影スクリプトの拡張機能・接続・デバッグの画面に切り抜きを足して撮る。`0103`・`0105`〜`0109` も `DOC_SHOT_NAMES` に無い（`0103` は 1300×600、`0105`・`0106`・`0109` は 844×390、`0107`・`0108` は 1280×800 で開いて撮った。`0107`〜`0109` は、クラスへの参加・レッスンの進み・総合の評価の設定を localStorage に入れてから開いた。`0103`・`0106` はバックパックに中身があるときの画面なので、localStorage の `smalrubyBackpack` に項目を入れてから開く）。

| ファイル | 中身 |
|---|---|
| `0101-menu-bar.png` | メニューバー（「レッスン」「クラス」はスモウルビーの追加。「設定」の中身もスモウルビーで変えている。[`../menu-bar.md`](../menu-bar.md)） |
| `0102-menu-file.png` | ファイルのメニュー（[`../components/menus.md`](../components/menus.md)） |
| `0103-settings-handy-features-locked.png` | 設定のメニュー（バックパックに中身があるあいだ。「便利な機能を使ってみる」と「設定のリセット」の中の 2 つは非活性で、ホバーのツールチップで理由を出す。1300×600 で撮った。[`../textbook-layout.md`](../textbook-layout.md)） |
| `0105-mobile-drawer-handy-features.png` | スマホのドロワーの設定（便利な機能が入。844×390 で撮った。[`../textbook-layout.md`](../textbook-layout.md)） |
| `0106-mobile-drawer-handy-features-locked.png` | スマホのドロワーの設定（バックパックに中身があるあいだ。「便利な機能を使ってみる」と「設定のリセット」の中の 2 つは非活性。844×390 で撮った。[`../textbook-layout.md`](../textbook-layout.md)） |
| `0107-reset-all-dialog-1280x800.png` | 「すべての設定と記録をリセット」の確かめの画面（[`../textbook-layout.md`](../textbook-layout.md) の「困ったとき」） |
| `0108-reset-all-dialog-unsaved-1280x800.png` | 同じ画面（開いている作品に保存していない変更があるとき。決める方は押せず、その場で保存できる） |
| `0109-mobile-reset-all-dialog.png` | 同じ画面（スマホ。画面いっぱいに出る） |
| `0201-code-tab-1366x1024.png` | コードタブの画面全体（Ruby タブはスモウルビーの追加） |
| `0202-stage-header.png` | ステージの上の段（「大」のステージ。大きさのボタンの真ん中「中」はスモウルビーの追加。[`../code-tab.md`](../code-tab.md)） |
| `0203-target-pane.png` | スプライトの情報・スプライトの一覧・ステージの欄（「大」のステージ。[`../code-tab.md`](../code-tab.md)） |
| `0204-category-menu.png` | ブロックのカテゴリの一覧（上流の 9 つ。[`../code-tab.md`](../code-tab.md)） |
| `0205-monitor.png` | モニターのふつうの表示（「大」のステージ。[`../code-tab.md`](../code-tab.md)） |
| `0301-library-header.png` | スプライトのライブラリのヘッダーと絞り込みの帯（「すべて」が選ばれた状態。[`../library.md`](../library.md)） |
| `0302-sound-library-item.png` | 音のライブラリの項目のホバーと再生ボタン（[`../library.md`](../library.md)） |
| `0303-extension-library.png` | 拡張機能のライブラリのヘッダーと 1 行目のカード（右上の「すべての拡張機能を表示」はスモウルビーの追加。[`../extension-modals.md`](../extension-modals.md)） |
| `0304-connection-modal.png` | micro:bit の接続のモーダル（Scratch Link が見つからないとき。「アップデート」のボタンとその上の説明はスモウルビーの追加。枠（白 25%）はオーバーレイが透けて淡い青に写る。[`../extension-modals.md`](../extension-modals.md)） |
| `0401-variable-prompt.png` | 変数を作るモーダル（枠（白 25%）はオーバーレイが透けて淡い青に写る） |
| `0402-delete-sprite-confirm.png` | スプライトを削除するときの確認 |
| `0403-variable-prompt-stage.png` | ステージを選んでいるときの変数を作るモーダル（範囲の選択肢の代わりにお知らせの文。開いたときに入力欄に入るフォーカスの既定の輪も写る。枠（白 25%）はオーバーレイが透けて淡い青に写る。[`../dialogs.md`](../dialogs.md)） |
| `0404-custom-procedures.png` | ブロックを作るモーダル（開いた直後の状態。定義のブロックの名前の欄が選ばれていて、その上に消すためのオレンジのごみ箱が出ている（scratch-blocks の描き方）。枠（白 25%）はオーバーレイが透けて淡い青に写る。[`../dialogs.md`](../dialogs.md)） |
| `0405-confirm-dialog.png` | 共通の確認のモーダル（独自。フィードバックのフォームを開く前。[`../components/confirm.md`](../components/confirm.md)） |
| `0406-reset-display-confirm.png` | 「表示の設定をリセット」の前の確認（共通の確認のモーダル。1300×600 で撮った。[`../textbook-layout.md`](../textbook-layout.md)） |
| `0501-tabs.png` | エディターのタブ（上流の 3 つだけ。[`../components/tabs.md`](../components/tabs.md)） |
| `0502-toggle-buttons.png` | 切り替えボタン（ステージの大きさ。[`../components/buttons.md`](../components/buttons.md)） |
| `0503-input-form.png` | 丸い小さい入力欄（スプライトの情報。[`../components/inputs.md`](../components/inputs.md)） |
| `0504-library-filter-bar.png` | ライブラリの絞り込みとタグボタン（「すべて」が選ばれた状態） |
| `0505-library-item-hover.png` | ライブラリの項目のホバー（[`../components/cards.md`](../components/cards.md)） |
| `0506-context-menu.png` | 右クリックのメニュー（[`../components/menus.md`](../components/menus.md)） |
| `0507-alerts.png` | アラート（注意・成功・お知らせ。[`../components/alerts.md`](../components/alerts.md)） |
| `0508-pager-debug.png` | デバッグのモーダルの「次へ」（モーダルの右の端から外へはみ出す。[`../components/pager.md`](../components/pager.md)） |
| `0509-pager-tutorial.png` | チュートリアルのカードの「次へ」と、後ろののぞき札（上の緑の帯から写る。[`../components/pager.md`](../components/pager.md)） |
| `0510-inner-stepper.png` | 縦のステッパー（独自。2-1 が済み・2-2 がいまここで開いている。[`../components/inner-stepper.md`](../components/inner-stepper.md)） |
| `0511-ask-ai.png` | 「AI に相談」（独自。押せる・一度実行した・動いている。[`../components/ask-ai.md`](../components/ask-ai.md)） |
| `0513-tabs-japanese.png` | エディターの 5 つのタブ（4 つめのルビー・5 つめの日本語はスモウルビーの追加。日本語のタブはルビーのタブの下に重なる。[`../textbook-layout.md`](../textbook-layout.md) の「重なりの順」） |
| `0514-truncated-text.png` | 省略した文字の全体（独自。1300×600 で、甲子園の練習ゲームの下の札の名前をタップしたとき。[`../components/truncated-text.md`](../components/truncated-text.md)） |
| `0601-blocks-default.png` | ブロック: オリジナルの色のモード（カテゴリの欄とブロックパレットの切り抜き。[`../blocks.md`](../blocks.md)） |
| `0602-blocks-high-contrast.png` | ブロック: 高コントラスト |
| `0603-blocks-dark.png` | ブロック: ダーク（画面からは選べない。Redux で切りかえて撮った） |
| `0701-costumes-tab.png` | コスチュームタブ（左の一覧とペイントエディター。[`../paint.md`](../paint.md)） |
| `0702-paint-color-picker.png` | ペイントエディターの色を選ぶ吹き出し（塗りつぶし） |
| `0801-sounds-tab.png` | 音タブ（左の一覧と音のエディター。[`../sound-editor.md`](../sound-editor.md)） |
| `0802-sound-selection.png` | 音のエディターで波形の範囲を選んだところ |
| `0803-record-modal.png` | 録音のモーダル（録音の前） |
| `0804-record-modal-playback.png` | 録音のモーダル（録音のあと。両端の切り落とす部分） |
| `0901-debug-modal.png` | デバッグのモーダル（2 番目の話題。左右の矢印が両方出る。[`../tutorial-debug.md`](../tutorial-debug.md)） |
| `0902-tutorial-card.png` | チュートリアルのカード（上流のチュートリアル「名前を動かしてみよう」の 8 枚のうち 3 枚目。[`../tutorial-debug.md`](../tutorial-debug.md)） |

番号の上 2 桁: 01 = メニューバー、02 = コードタブ、03 = 拡張機能・ライブラリ・機器との接続、04 = ダイアログ、05 = 共通部品の切り抜き、06 = ブロック、07 = コスチュームタブ（ペイントエディター）、08 = 音タブ（音のエディター）、09 = チュートリアル・デバッグ。
