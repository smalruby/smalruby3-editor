# 拡張機能のモーダルと機器との接続

上流の値は tag `v13.7.2`。ファイルは `packages/scratch-gui/src/components/` から。

- **値の正は上流の CSS**（`git show v13.7.2:packages/scratch-gui/src/components/<部品>/<部品>.css`）。
- 「実測」は 1366×1024 の画面で開いて取った計算済みの値。上流の CSS と同じなら「一致」と書く。
- 「色」の列は `hsla(...)` から計算した 16 進（ブラウザが描く色で、実測と同じ）。
- 共通部品の値はほかのページにある。ここでは並びと、その画面だけの値を書く。
  - フルスクリーンのモーダル・ふつうのモーダル・閉じるボタン → [`components/modal.md`](components/modal.md)
  - 項目のカード → [`components/cards.md`](components/cards.md) の「ライブラリの項目」
  - ほかのモーダル（ライブラリ・ダイアログ・チュートリアル・デバッグ）との色の比較 → [`components/modal.md`](components/modal.md) の「モーダルの色の比較」
- 見本: [`0303-extension-library.png`](screenshots/0303-extension-library.png)（拡張機能のライブラリ）、[`0304-connection-modal.png`](screenshots/0304-connection-modal.png)（micro:bit の接続。Scratch Link が見つからないときの画面）

## 一覧

| 画面 | 開く場所 | 部品 | 形 | 見本 |
|---|---|---|---|---|
| 拡張機能を選ぶ | コードタブの左下の「拡張機能を追加」 | `library/library.jsx`（`containers/extension-library.jsx`）+ `library-item/library-item.jsx` の `featured` | フルスクリーンのモーダル（ライブラリと同じ部品） | `0303` |
| 機器との接続 | 機器を使う拡張機能（micro:bit など）のブロックのパレットの見出しの横の、つながり具合のボタン | `connection-modal/connection-modal.jsx`（`containers/connection-modal.jsx`） | ふつうのモーダル（幅 480px）。ヘッダーだけ緑 | `0304` |

## 拡張機能を選ぶ

並びは [`library.md`](library.md) のライブラリと同じ（ヘッダー → 項目の並び）。違うのは次の 3 つ。

- **絞り込みの帯が無い**（入力欄もタグも無い）。ヘッダーのすぐ下から項目が並ぶ。
- 項目が**大きいカード**（`.featured-item`。幅 300px）。上に絵、左下に拡張機能のアイコン、下に名前と説明。機器やネットにつなぐものは、さらに下に「必要なもの」（Bluetooth・インターネットのアイコン）と「協力」の欄が付く。
- まだ使えない拡張機能は、押せないカード（`.disabled`）になり、絵の上に「近日公開」の札が出る。

### 色

| 部分 | 上流の CSS（ファイル・セレクター） | 上流のトークン（値） | 色 | 別名 | 実測 |
|---|---|---|---|---|---|
| オーバーレイ | `modal/modal.css` `.modal-overlay` | `$ui-modal-overlay` | `#4D97FF` × 0.9 | `$color-overlay` | 一致。フルスクリーンでは見えない |
| 地（モーダル全体・項目の並び） | `modal/modal.css` `.modal-content.full-screen`・`library/library.css` `.library-scroll-grid` | `$ui-secondary` | `#E9F1FC` | 別名なし | 一致（`rgb(233, 241, 252)`） |
| ヘッダーの地 | `modal/modal.css` `.header` | `$looks-secondary` | `#855CD6` | `$color-primary` | 一致 |
| ヘッダーの文字（題・戻る） | `modal/modal.css` `.header-item` | `$ui-white` | `#FFFFFF` | `$color-surface` | 一致 |
| カードの地・枠・文字 | `library-item/library-item.css` `.library-item` | `white`・`2px solid $ui-black-transparent`・`$text-primary` | `#FFFFFF`・`#000000` × 0.15・`#575E75` | `$color-surface`・`$color-border`・`$color-text` | 一致 |
| カードのホバー | `library-item/library-item.css` `.library-item:hover` | 枠 `$looks-secondary` | `#855CD6` | `$color-primary` | 一致（枠の色だけ変わる） |
| 左下のアイコンの台（`.library-item-inset-image-container`） | `library-item/library-item.css` `.library-item-inset-image-container` | 地 `$pen-primary`・枠 `0.25rem solid $ui-white` | `#0FBD8C`・`#FFFFFF` | 別名なし | 一致（音楽・ペンなどのカードの左下の緑の四角） |
| 必要なもの・協力の文字 | `library-item/library-item.css` `.featured-extension-metadata` | `$text-primary` に不透明度 0.75 | `#575E75` × 0.75 | `$color-text` | 一致 |
| 「近日公開」の札 | `library-item/library-item.css` `.coming-soon-text` | 地 `$data-primary`・文字 `$ui-white`・影 `0 0 .5rem hsla(0, 0%, 0%, .25)` | `#FF8C1A` | 影は `$shadow-raised` | （スモウルビーの一覧には近日公開の拡張機能が無いので出ない） |
| 押せないカード | `library-item/library-item.css` `.library-item.disabled` | 不透明度 0.5・ホバーで枠が変わらない | | | （同上） |
| 選ばれた | —（選ぶとモーダルが閉じる） | | | | |

色はライブラリと同じ（紫のヘッダー・淡い青の地・白いカード）。**モーダルの枠・ヘッダー・地には緑を使っていない**。緑は、ブロックのカテゴリと、カードの左下のアイコンの台（`$pen-primary`）に出る。

### 大きさと形

| 部分 | 値（上流） | トークン | 実測 |
|---|---|---|---|
| ヘッダー | ライブラリと同じ（高さ 3.125rem・題は中央・左に「戻る」） | | 一致（50px） |
| 項目の並び | 余白 0.5rem・左から折り返す | `$space-medium` | 一致（8px） |
| カード（`.featured-item`） | 幅 300px（`flex-basis` と `max-width`）・高さは中身で決まる・余白なし。まわり・枠・角丸は `.library-item` と同じ（`$space`・2px・`$space`） | `$radius-medium` | 一致（300px・2px・8px。音楽のカードは高さ 276px） |
| 名前（`.featured-text`） | 太字・余白 10px（拡張機能は左 1.25rem・左ぞろえ）。文字の大きさは決めていない（`<button>` の既定の 13.33px） | | 一致（13.33px・700） |
| 説明（`.featured-description`） | 太さふつう・行の高さ 1.375rem・上 .3125rem・下 .25rem | | 一致（22px） |
| 必要なもの・協力（`.featured-extension-metadata`） | 12px・不透明度 0.75・余白 `0 1.25rem 1rem`。見出しの下の値は太字（`.featured-extension-metadata-detail`） | | 一致 |
| 左下のアイコンの台 | 3.5rem の四角・角丸 0.5rem・白い枠 0.25rem・絵の下に 2.5rem 重ねる・左 1rem。中のアイコンは 2.5rem | `$radius-medium` | 一致 |
| 「近日公開」の札 | 角丸 1rem・余白 `.5rem 1rem`・`.875rem` 太字・絵の左上から `2 * $space` ずらす | `$font-size-medium` | （出ない） |

### 状態

| 部品 | ふつう | ホバー | 押した | 選ばれた | 押せない | フォーカス |
|---|---|---|---|---|---|---|
| カード | 白い地・黒 15% の枠 | 枠が紫 | — | —（選ぶと閉じる） | 不透明度 0.5・「近日公開」の札 | —（ブラウザの既定の輪） |
| 戻るボタン | [`library.md`](library.md) と同じ | — | — | — | — | — |

## 機器との接続

共有の `Modal` を使い、`headerClassName` で**ヘッダーの地だけ緑に変えている**（`connection-modal.css` の `.header`）。題は機器の名前で、その左に機器のアイコン（`headerImage`）、ヘッダーの左に「ヘルプ」（`.help-button`）、右に閉じるボタン。

本文は**上の帯**（`.activityArea`。高さ 165px の淡い紫の帯。絵・手順・見つかった機器の並び）と**下の欄**（`.bottom-area`。白い地に、進み具合の点・説明・ボタンの並び）の 2 段。手順（`PHASES`）ごとに中身が替わる。

| 手順 | 上の帯 | 下の欄 |
|---|---|---|
| 探す（`scanning`） | 見つかった機器のタイル（`.peripheral-tile`）の並び。無い間は回るレーダー | 点 1 つ目・「もう一度探す」 |
| 見つからない（`unavailable`） | 番号の丸（`.help-step-number`）付きの確かめる手順 2 つ | 点（オレンジ）・「もう一度試す」「ヘルプ」 |
| つないでいる（`connecting`） | 機器の絵と、揺れる Bluetooth の丸 | 点 2 つ目・「やめる」 |
| つながった（`connected`） | 機器の絵と、緑の Bluetooth の丸 | 点（緑）・「切断する」（赤）「エディターに戻る」 |
| うまくいかない（`error`） | 機器の絵と注意のアイコン | 点（オレンジ）・「もう一度つなぐ」「ヘルプ」 |
| 機器を更新する（`updatePeripheral`） | 機器の絵 | 説明・「更新する」 |

### 色

| 部分 | 上流の CSS（ファイル・セレクター） | 上流のトークン（値） | 色 | 別名 | 実測 |
|---|---|---|---|---|---|
| オーバーレイ | `modal/modal.css` `.modal-overlay` | `$ui-modal-overlay` | `#4D97FF` × 0.9 | `$color-overlay` | 一致（`rgba(77, 151, 255, 0.9)`） |
| 枠 | `modal/modal.css` `.modal-content` | `$ui-white-transparent` の 4px | `#FFFFFF` × 0.25 | 別名なし | 一致（オーバーレイが透けて淡い青。[`components/modal.md`](components/modal.md)） |
| **ヘッダーの地** | `connection-modal/connection-modal.css` `.header` | **`$pen-tertiary`**（`hsla(163, 86%, 30%, 1)`） | `#0B8E69` | 別名なし（`$extensions-tertiary` とほぼ同じ値。下の注） | 一致（`rgb(11, 142, 105)`） |
| ヘッダーの文字（題・ヘルプ） | `modal/modal.css` `.header-item` | `$ui-white` | `#FFFFFF` | `$color-surface` | 一致。濃い緑の上の白は **4.1:1** で、WCAG の AA（ふつうの文字 4.5:1）に届かない。題は 1rem の太さふつう、ヘルプは 0.75rem で、どちらもWCAG の「大きい文字」（太字 14pt＝約 1.17rem 以上・ふつう 18pt＝1.5rem 以上。3:1 でよい）にも当たらない |
| 閉じるボタン | `close-button/close-button.css` `.close-button.large` | 地と輪 `$ui-black-transparent` | `#000000` × 0.15 | `$color-border` | 一致（28px・輪 2px） |
| 本文の地 | `connection-modal.css` `.body`・`.bottom-area` | `$ui-white` | `#FFFFFF` | `$color-surface` | 一致 |
| 上の帯の地 | `connection-modal.css` `.activityArea` | `$looks-light-transparent`（`hsla(260, 60%, 60%, 0.15)`） | `#855CD6` × 0.15 | 別名なし | 一致（`rgba(133, 92, 214, 0.15)`） |
| 本文の文字 | `modal/modal.css` `.modal-content` | `$text-primary` | `#575E75` | `$color-text` | 一致 |
| 主ボタン（`.connection-button`） | `connection-modal.css` `.connection-button` | 地 `$looks-secondary`・文字 `white` | `#855CD6` | `$color-primary` | 一致 |
| 主ボタンの押せない | `connection-modal.css` `.connection-button:disabled` | 地 `$looks-transparent` | `#855CD6` × 0.35 | `$color-primary-transparent` | （撮っていない） |
| 切断のボタン（`.red-button`） | `connection-modal.css` `.red-button` | 地 `$red-primary` | `#FF661A` | 別名なし | （撮っていない） |
| 機器のタイル | `connection-modal.css` `.peripheral-tile` | 地 `$ui-white`・ボタンは主ボタンと同じ紫 | `#FFFFFF`・`#855CD6` | `$color-surface`・`$color-primary` | （機器が無いので撮っていない） |
| 電波の強さ | `connection-modal.css` `.signal-bar`・`.green-bar` | `#DBDBDB`（直書き）・`$pen-primary` | `#DBDBDB`・`#0FBD8C` | 別名なし | （同上） |
| 番号の丸 | `connection-modal.css` `.help-step-number` | 地 `$pen-tertiary`・文字 `$ui-white` | `#0B8E69` | 別名なし | 一致（32px・太字） |
| つないでいる丸 | `connection-modal.css` `.bluetooth-connecting-icon` | 地 `$looks-secondary`・輪 4px `$looks-transparent` | `#855CD6` | `$color-primary`・`$color-primary-transparent` | （撮っていない） |
| つながった丸 | `connection-modal.css` `.bluetooth-connected-icon` | 地 `$pen-primary`・輪 4px `$pen-transparent` | `#0FBD8C` | 別名なし | （撮っていない） |
| 進み具合の点（進行中） | `connection-modal.css` `.dots-holder`・`.active-step-dot`・`.inactive-step-dot` | 入れ物 `$looks-light-transparent`・今 `$looks-secondary`・まだ `$looks-transparent` | 紫 15%・`#855CD6`・紫 35% | `$color-primary`・`$color-primary-transparent` | （撮っていない） |
| 進み具合の点（成功） | `.dots-holder-success`・`.success-dot` | `$pen-transparent`・`$pen-primary` | `#0FBD8C` × 0.25・`#0FBD8C` | 別名なし | （撮っていない） |
| 進み具合の点（失敗） | `.dots-holder-error`・`.error-dot` | `$error-transparent`・`$error-primary` | `#FF8C1A` × 0.25・`#FF8C1A` | 別名なし | 一致（見つからないとき。`rgba(255, 140, 26, 0.25)`） |

注: 接続のモーダルの緑は 3 つのトークン名で書かれている。`$pen-tertiary`（`hsla(163, 86%, 30%, 1)`）と `$extensions-tertiary`（`hsla(163, 85%, 30%, 1)`）は彩度が 1% 違うだけで、どちらも `#0B8E69` に描かれる。`$pen-primary` と `$extensions-primary` は同じ値（`#0FBD8C`）。上流はペンの拡張の色の名前を、拡張機能の色の名前に置きかえる途中で両方を残している。

まとめると、接続のモーダルは**ヘッダーと番号の丸と「つながった」の印だけ緑**で、ボタン・上の帯・進行中の点は、ほかのモーダルと同じ**紫**。緑は「拡張機能・機器」のしるしとして、紫は「操作」のしるしとして使い分けている。

### 大きさと形

| 部分 | 値（上流） | トークン | 実測 |
|---|---|---|---|
| 枠（`.modal-content`） | 幅 480px・行の高さ 1.75 | | 一致（480px・28px） |
| ヘッダー | ふつうのモーダルと同じ（高さ 3.125rem）。ヘルプは 0.75rem の太さふつう | `$font-size-small` | 一致（50px・12px） |
| 上の帯 | 高さ 165px・余白 .5rem・中身は中央 | `$space-medium` | 一致（165px・8px） |
| 下の欄 | 余白 `1rem .75rem .75rem`・中央ぞろえ・部品の間 1rem | `$space-large` | 一致（16px 12px 12px） |
| 主ボタン（`.connection-button`） | 余白 `0.6rem 0.75rem`・角丸 0.5rem・`0.85rem` の太さ 600・枠なし・まわり 0.25rem・アイコンとの間 0.5rem | `$radius-medium`・`$font-size-dialog` | 一致（9.6px 12px・8px・13.6px・600） |
| 並んだボタン（`.segmented-button`） | となりとの間 1px・内側の角丸を 0 に | | （撮っていない） |
| 機器のタイル | 高さ 55px・余白 10px・角丸 0.25rem・下に 0.5rem。名前のラベル 0.625rem 太字・名前 0.875rem | `$radius-small`・`$font-size-xsmall`・`$font-size-medium` | （撮っていない） |
| 番号の丸 | 2rem の丸・太字 | `$radius-round` | 一致（32px） |
| 進み具合の点 | 0.5rem の丸・間 0.3rem・入れ物は角丸 1rem・余白 `0.25rem 0.1rem` | | 一致（入れ物 16px の角丸） |
| レーダー | 小 40px・大 120px・4 秒で 1 回転 | | （撮っていない） |

### 状態

| 部品 | ふつう | ホバー | 押した | 選ばれた | 押せない | フォーカス |
|---|---|---|---|---|---|---|
| 主ボタン | 紫の塗り・白い文字 | —（変化なし） | — | — | 地が紫 35% | —（ブラウザの既定の輪） |
| 機器のタイルの「接続」 | 紫の塗り | — | — | — | — | — |
| 閉じるボタン | [`components/buttons.md`](components/buttons.md) の「閉じるボタン」 | `scale(1.1)`・輪 4px | — | — | — | — |

## スモウルビーの追加

上流と違うところ。上の表の値には入れていない。

| 場所 | 中身 | 見た目への影響 |
|---|---|---|
| `library/library.jsx`・`containers/extension-library.jsx` | 拡張機能のライブラリのヘッダーの右に「すべての拡張機能を表示」のチェック（`headerActions`。スモウルビーの拡張機能の絞り込み） | ヘッダーの右に白い文字のチェックが出る（見本 `0303` にも写る） |
| `library/library.jsx`・`containers/extension-library.jsx`・`containers/extension-library.css` | 幅 743px までは、見出し（`headerTitle`・0.875rem）とチェックの言葉を語の区切りで折り返す | 縦のスマホで「戻る」・見出し・チェックが重ならない。744px からは上流と同じ 1 行 |
| `mobile-gui/mobile-gui.css` | 幅 743px までのスマホの画面では、×の透明な箱（`.header-item-close`・20rem）がタップを受けず、×だけが受ける。見出し（機器の画像と名前）は「ヘルプ」と×のあいだに置き、長い名前（LEGO MINDSTORMS EV3 など）は折り返す。幅 359px までは 0.875rem にして、3 行でもヘッダー（50px）に収める | 縦のスマホで、見出しが「ヘルプ」と×に重ならず、「ヘルプ」が押せる。744px からは上流と同じ 1 行 |
| `lib/libraries/extensions/` | スモウルビーの拡張機能（甲子園・micro:bit More・メッシュ・smalrubot など）のカード | カードの中身だけ。部品の値は変わらない |
| `connection-modal/*.jsx`（マーカー付き） | メッシュの接続（`mesh-v2-*`）・smalrubot S1 の接続（`smalrubot-s1-*`）の手順、ネットワークの制限の見つけ方、機器の名前のラベル | 独自の手順の画面。上流の手順の値は変わらない |
| `connection-modal/connection-modal.css`（マーカー付き） | ネットワークの制限の表示（`.network-info`・`.copy-button` の紫の主ボタン）、メッシュのひらがなの名前さがし（`.hiragana-*`）、メッシュのヘッダーの題（太字 1.2rem） | 独自の手順だけ |
| `connection-modal/connection-modal.jsx`（マーカー付き） | メッシュの接続のモーダルだけ、題を太字 1.2rem にし、ヘルプをヘッダーから本文の下（どの画面でも。`mesh-v2-help-row.jsx`）へ移す | 上流の機器の接続のモーダルは変えない |
| `connection-modal/connection-modal.css`（**マーカー無し**） | `.important-instruction`（太字・`$ui-red`） | micro:bit More のファームウェア更新の説明だけ |
| `connection-modal/unavailable-step.jsx`・`update-peripheral-step.jsx`（**マーカー無し**） | 見つからないときの「機器を更新する」の説明とボタン、更新の手順の変更 | 見本 `0304` の「アップデート」のボタンと、その上の説明の文はスモウルビーの追加 |
| `modal/modal.css`（マーカー付き） | 本文の既定の白い地（枠の内側だけ） | 見た目は変わらない（枠は上流と同じ淡い青） |

## 独自の画面で使うとき

- 拡張機能・機器・ネットワーク（メッシュなど）と**つなぐ**画面は、この接続のモーダルの色と並び（濃い緑のヘッダー・淡い紫の帯・白い下の欄・紫のボタン）にする。ただし**ヘッダーの文字は上流と変える**: 題は太字 1.2rem 以上にし、ヘルプのような小さい文字はヘッダーに置かず本文へ移す（上流の形のままだと白い文字が AA に届かない）。くわしくは [`components/modal.md`](components/modal.md) の「独自の画面での色の使い分け」。
- 進み具合を点で見せるとき（ほかに進み具合を示すものが無いときだけ）は、接続のモーダルの点（`.dots-holder`）の色にそろえる（進行中は紫、成功は緑、失敗はオレンジ）。
- 一覧から拡張機能のようなものを選ぶ画面は、ライブラリの形（[`library.md`](library.md)）を使う。

## 入出力の設定（アーテックロボの Studuino モード）

スモウルビーだけの画面（`studuino-port-settings-modal/`）。ふつうのモーダルの形で、授業 PC（1300×600）に収めるための値を決めた。
動きと data-testid は [`../studuino-mode/ports.md`](../studuino-mode/ports.md) の「入出力の設定のモーダル（実装）」。

| 部分 | 値 | 理由 |
|---|---|---|
| モーダルの幅 | 1000px（`max-width: calc(100vw - 2rem)`） | 1300 の幅に収まり、左右のポートを 2 列ずつ並べても部品の名前が読める |
| 本文の高さ | `max-height: calc(100vh - 160px)` でスクロール。ボタンの段は下に貼りつく | 600 の高さでも［決定］が見える |
| ポートの枠・タイル・ボタン | 高さ 44px（2.75rem）以上 | 押せるものは 44px 以上 |
| 部品の絵 | 10 種類とも線の絵（写真は使わない）。`viewBox 0 0 40 36`・線の太さ 2・角は丸く（`stroke-linecap` / `stroke-linejoin: round`）・色は `$text-primary`。面は同じ色の 15% で淡く塗る。地は `$ui-primary`（#E5F0FF）のタイル。枠の中は 2.75rem × 2.0625rem、タイルは 4.5rem × 3.375rem | 写真は質がそろわず小さいと見分けにくい。線をそろえた絵のほうが部品の違いが分かる（リリースの確認での人間の判断） |
| DC モーターとサーボモーター | 動き方で描き分ける。DC モーター = 箱と、軸のまわりを回り続ける矢印。サーボモーター = 箱と、角度の弧（点線）と腕（ここまで回って止まる） | 形が似た 2 つを、何をする部品かで見分けられる（モックアップの案 A） |
| 本体の絵 | 線の絵（`board-picture.jsx`・`viewBox 0 0 200 200`）。幅 170px（10.625rem）。地 `#F7F8FB`・線と文字 `#3C4152`・D のポートの側 `#F9D6D3`・A のポートの側 `#D7E6F8`・電池のつなぎ口 `#F5D63D`（`studuino-port-settings-modal.css` の `$studuino-board-*`） | 写真のように細かくせず、ポートの差しこむ場所が分かることだけを目指す |
| 示すポート | 差しこむ場所を `$looks-secondary` の枠（2.2）と `$looks-transparent` の塗りで光らせる。点滅しない。A0〜A3 にボタンを割り当てたときは本体の十字のボタンも光らせる | 色だけでなく枠でも示す。動きで気を散らさない |
| 練習用の基板のパネル | センサーの名前の前に同じ部品の絵（16 × 14px・`$color-text-muted`）。LED・ブザーの印も同じ絵（20 × 18px）で、点いている LED は `$color-warning`・鳴っているブザーは `$color-success`。DC モーター（回る矢印・停止は四角）とサーボ（弧と針）の印は、状態を示すのでそのまま | 入出力の設定と練習用の基板で、同じ部品は同じ絵にする |
| 選んでいる枠・タイル | 枠 `$looks-secondary` + `0 0 0 2px $looks-transparent` の輪 | 色だけでなく輪と太字で示す |
| ボタン | ［決定］（主・紫）・［やめる］（副）・左に目立たないリンク「すべて「つながない」にする」 | 主ボタンは 1 つ。まとめて消す操作は目立たせない |
| 変えたまま閉じるときの確認 | ボタンの段を紫の地の確認に置きかえる（決める方は白い地・紫の文字、やめる方は白い枠。[`components/confirm.md`](components/confirm.md) の形） | 黙って捨てない |
| ライト・ダーク | 1 組の色だけ（エディターの枠は色のモードで変わらない。[`README.md`](README.md) の「ダーク・高コントラスト」） | モックアップではダークの色も試したが、GUI の枠にダークは無い |
| 通常モード | 題「入出力を確かめる」・読むだけの枠・［閉じる］1 つ・`$ui-primary` の地の一言 | 通常モードはまだこの設定を使わないので、変えられる形にしない |

## 書きこみと切り替えの確認（アーテックロボの Studuino モード）

スモウルビーだけの画面（`studuino-write-modal/`・`studuino-mode-switch-dialog/`）。どちらもふつうのモーダルの形で、
機器との接続の画面の部品を使う。動きと data-testid は [`../studuino-mode/write.md`](../studuino-mode/write.md) の「書きこむ」と、
[`../studuino-mode/mode.md`](../studuino-mode/mode.md) の「モード切替の条件と確認のダイアログ」。

| 部分 | 値 | 理由 |
|---|---|---|
| モーダルの幅 | 480px（`max-width: calc(100vw - 2rem)`） | 機器との接続の画面と同じ。画面いっぱいに広げると、文が左に寄りボタンが右端に離れる |
| 書きこみのモーダルの本文の高さ | `max-height: calc(100vh - 160px)`・`overflow-y: auto`（入出力の設定と同じ） | 480px にすると縦に長くなる。授業 PC（1300×600）で知らせの一覧が出ても、下のボタンとライセンスの表記までスクロールで届く |
| 書きこみの段階の印 | 番号の丸（`.help-step-number` と同じ 2rem・太字・`$pen-tertiary` に白）。まだは `$looks-light-transparent` の地に本文の色（`$color-text`）の番号（白い番号は薄い地で 1.6:1 になり読めない）、終わったら `$pen-primary` に ✓、失敗は `$error-primary` に !、いまは `$looks-secondary` の輪が回る | 本体の接続の画面の部品にそろえる（クラス管理の縦のステッパーは使わない） |
| 書きこみの進み具合 | 段階の印だけで見せる。進み具合の点（`.dots-holder`）は置かない | 段階の一覧が進み具合を示すので、点は同じことの繰り返しになる。接続の画面の点は、段階の一覧が無く、待っている間の動きを伝えるためのもの |
| 失敗の色 | `$error-primary`（オレンジ）。止めた理由の一覧の左の線も同じ | 赤は急ぎのときだけ |
| 2 回目の［書きこむ］ | 3 段目の中（知らせの下） | 上から順に読めば押す場所が分かる |
| 切り替えの確認のボタン | 主は［使えないブロックを見る］1 つ・［やめる］・左に目立たないリンク「すべて消して切り替える…」 | 主ボタンは 1 つ。取り消せない操作は目立たせない |
| 消す前の確認 | ボタンの段を紫の地の確認に置きかえる（[`components/confirm.md`](components/confirm.md) の形・入出力の設定と同じ）。出したらフォーカスを［やめる］へ移す | 押しまちがいで作品を消さない。押したリンクが消えてもキーボードで続けられる |
| ボタン | 高さ 44px（2.75rem）以上 | 押せるものは 44px 以上 |

### Studuino モードの言葉

アーテックロボ（Studuino モード・ファームウェア・練習用の基板）の画面の文言の決まり。
検査は `packages/scratch-gui/test/unit/lib/studuino-wording.test.js`。

| 決まり | 例 | 理由 |
|---|---|---|
| 「書き込み」ではなく **「書きこみ」**（「書きこむ」「書きこまれた」も同じ） | 「ファームウェアを書きこむ（先生用）」・「Studuino に書きこむ」 | モードの名前「書きこんで動かす」とそろえる。1 つの画面に 2 つの書き方が混ざると、別のことに見える |
| ひらがなの表示（ja-Hira）では Studuino を **「スタディーノ」** と書く（「スタディーノモード」も同じ） | 「スタディーノにかきこむ」 | ローマ字を読めない生徒にも読める。拡張機能の説明の決まりと同じ |
| ひらがなの表示でも、商標の表記と Ruby のコードは **そのまま**（`Studuino®`・`studuino do`・`studuino.xxx`） | 「Studuino®（スタディーノ）は…登録商標です」 | 商標の表記は形を変えない。コードは書いたとおりに打つため |
| 入出力の設定のボタンは名詞の「割り当て」ではなく **［決定］**。部品は「割り当てる」ではなく **「選ぶ」** | ［決定］・「入出力の設定で部品を選ぶと、ここに出ます。」 | 押すと何が起きるかが分かる言葉にする。設定の画面の「つないだ部品を選びます」とそろえる |
| 練習用の基板の題は、どちらのモードでも **「練習用の基板」**。説明は 1 行 | 「入出力の設定で部品を選ぶと、ここに出ます。」 | 同じものを別の名前で呼ばない。長い説明は読まれず、パネルがスクリプトを隠す |

