# スマホ: スマホモードの案内バー（`mobile-mode-notice`）

- **出る条件・全体の並べ方**: [`ui-ux.md`](../ui-ux.md) の「1. 切り替えロジック」「2. MobileGui」
- **部品**: `mobile-mode-notice/mobile-mode-notice.jsx`（`packages/scratch-gui/src/components/`）

スマホモードに入ると、一度きりの案内バー **`MobileModeNotice`** (`mobile-mode-notice`) が出て「いまはスマホ用の画面である / PC とは表示が違う / ここから PC モードへ切り替えられる」ことを伝える。閉じると localStorage (`smalruby:mobileModeNoticeDismissed`) に記録し、そのマシンでは以後出さない。レッスンモード（チャレンジを開いている）に入ったときも閉じて記録する（画面の上に `fixed` で出るので、課題バー・全文パネルに重なるため）。幅の狭い縦向き（500px 以下。横向きは低いので 1 段のまま）では、1 行目を本文と閉じるボタン、2 行目をボタン 2 つにして、本文が縮まないようにする。案内バーが出ているあいだは body に `smalruby-mobile-notice-visible` を付け、バーの下端を CSS の変数 `--smalruby-mobile-notice-bottom` に入れる。画面の上のアラート（保存の知らせなど）はこれを見てバーの下に出る（重ならない）。[`ui-ux.md`](../ui-ux.md) §4「PC 表示が崩れている警告バナーを置かない」原則とは異なり、これは *スマホモード側で* 現在の状態と脱出口を知らせる中立的な案内であり、警告ではない。

| data-testid                    | 要素   | 役割                                              |
| ------------------------------ | ------ | ------------------------------------------------- |
| `mobile-mode-notice`           | div    | 案内バー本体 (dismiss 済みなら DOM に無い)        |
| `mobile-mode-notice-switch`    | button | PC モードに切り替える (desktop に固定 + 閉じる)   |
| `mobile-mode-notice-dismiss`   | button | 案内を閉じる (スマホモードのまま)                 |
| `mobile-mode-notice-close`     | button | × で閉じる (dismiss と同じ)                       |
