# スマホ: 縦持ち警告オーバーレイ（`mobile-orientation-gate`）

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」
- **部品**: `mobile-orientation-gate/mobile-orientation-gate.jsx`（`packages/scratch-gui/src/components/`）
- **Playwright での操作**: [`playwright.md`](../playwright.md) の「4.4」

![portrait gate](../screenshots/11-portrait-gate.png)

`(orientation: portrait)` を `matchMedia` で検知して全画面オーバーレイを Portal で表示。横向きにすると消える。

| パーツ              | data-testid                  | 役割                                                                    |
| ------------------- | ---------------------------- | ----------------------------------------------------------------------- |
| オーバーレイ全体    | `mobile-orientation-gate`    | 縦向き時のみ表示                                                        |
| メッセージ          | (テキストのみ)               | 「横向きにしてください」 + iOS の画面の向きロック注意書き               |
| 「このまま使う」    | `mobile-orientation-gate-dismiss` | 押すと、そのタブのあいだ（sessionStorage）は出さない。PC のウィンドウを縦長にしたときの逃げ道。縦向きのまま MobileGui を使う |

**設計意図**: SP 縦持ちは MobileGui の前提 (横レイアウト) と合わない。MobileGui の中で頑張るより、**「横にしてください」と明示的に止める** ほうが操作迷子を減らせる。iPad には出さない (iPad は portrait でも desktop GUI で見られる)。
