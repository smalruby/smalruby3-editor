# Smalruby SP/iPad 対応 UI/UX

> **対象**: スマホ (横向き) と iPad (portrait/landscape)。一般 PC ブラウザでも viewport を縮めれば同じ条件で発火する
> **検証 viewport**:
> - スマホ横向き: 844×390 (iPhone 14)
> - iPad landscape: 1024×768 (iPad は横で使う想定。こちらを基準にする)
> - iPad portrait: 768×1024、iPad mini portrait: 744×1133 (操作が続けられることだけを見る。見た目の崩れは直さない)
> - desktop reference: 1280×800

このドキュメントは、Smalruby を **スマホ・タブレット (iPad) で操作可能にする一連の対応** の設計意図をまとめたもの。スマホの画面ごとの説明と data-testid は [`screens/`](#画面ごとのファイル) にある。タイトルどおり SP (smartphone) を主目的とするが、**iPad の調整も SP 対応の一部として同じドキュメント内で扱う**（フォーム要因が同根のため）。

---

## 1. 切り替えロジック (どのモードがいつ出るか)

切り替えは **viewport ベースで自動**。URL パラメータでのオプトインは設けない。`useIsNarrowScreen` の `matchMedia` がリアルタイムに反応するので、ブラウザリサイズ・端末回転に追従する。ただし、ユーザーが表示モードを明示指定した場合はそれを優先する (下記「ユーザーによる表示モードの固定」)。

### 切り替え式

`packages/scratch-gui/src/lib/use-is-narrow-screen.js`:

```js
const NARROW_SCREEN_QUERY = '(max-width: 743px), (max-width: 950px) and (max-height: 500px)';
```

`packages/scratch-gui/src/lib/responsive-gui.jsx` がこの hook の結果で `<MobileGui>` と `<GUI>` (upstream desktop) を出し分ける。

### 結果の対応表

| Viewport (例)             | 短辺幅   | 高さ    | 出るモード                      | スクリーンショット |
| ------------------------- | -------- | ------- | ------------------------------- | ------------------ |
| iPhone 14 横 (844×390)    | 844      | 390     | **MobileGui** (幅 ≤ 950 かつ 高さ ≤ 500 で発火) | 02〜11             |
| iPhone 14 縦 (390×844)    | 390      | 844     | **MobileGui** + 縦持ち警告       | 11                 |
| Chromebook ズーム (1380×480) | 1380 | 480     | **desktop GUI** (幅 > 950 なので高さ条件は無効) | —                  |
| iPad mini portrait (744×1133) | 744 | 1133    | desktop GUI (iPad 調整)         | 23                 |
| iPad portrait (768×1024)  | 768      | 1024    | desktop GUI (iPad 調整)         | 20                 |
| iPad landscape (1024×768) | 1024     | 768     | desktop GUI (高さ調整あり)       | 21、22             |
| Desktop (1280×800)        | 1280     | 800     | desktop GUI (upstream 通常)     | 24                 |

### しきい値の根拠

- **幅 743px** は iPad mini portrait (744) を **MobileGui に落とさない** ための境界。MobileGui は横向き専用 UI なので、iPad portrait のような縦長を強制的に MobileGui で見せると逆に使いにくい。iPhone 縦持ちのように横が極端に狭い端末をスマホモードにする主条件。
- **高さ 500px は幅 950px 以下に限定する**。スマホ横持ち (390 高さ) を確実に拾いつつ、**Chromebook をズームして高さだけ縮んだ広い画面 (例 1380×480) を誤ってスマホモードにしない** ため (Issue #865)。以前は `(max-height: 500px)` を無条件で OR していたため、Chromebook のズームで高さが 500px 以下になると意図せずスマホモードに入る不具合があった。950px はスマホ横持ちの最大級 (iPhone Pro Max 系 ~932px) を含み、Chromebook / ノート PC の一般的な幅 (≥1280px) を確実に除外する。

### iPad モードでの追加調整 (744〜1023px の desktop GUI)

「desktop GUI に分岐したけど 1024px 未満」のレンジ (= iPad mini/iPad portrait と縦が低めの iPad landscape) には、upstream の固定 1024px 前提を緩めるための **CSS メディアクエリ** が当たる。これらは Smalruby マーカー付きで upstream ファイル内に置いてある。

| 場所                                            | 機能                                          | 効果                                                                     |
| ----------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------ |
| `src/playground/index.css`                      | iPad portrait min-width relax                | `body` の `min-width: 1024px` を 744〜1023px で解除し、横スクロールを抑止 |
| `src/components/gui/gui.css`                    | iPad portrait narrow desktop layout          | `editor-wrapper` の `flex-basis` を緩めて、stage 列が 250px 程度に収まるようにする |
| `src/components/gui/gui.css`                    | iPad portrait legal links cleanup            | コードの上のリンク（いまは「不具合を報告」だけ）を非表示にして上部メニューの幅を確保 |
| `src/components/gui/gui.jsx`                    | iPad portrait narrow desktop stage size      | `stageSize` を `'small'` に強制                                          |
| `src/components/gui/gui.css`                    | narrow-height vertical chrome compression    | `max-height: 800px` (= iPad landscape など) で `body-wrapper` を 2.5rem 圧縮、`tab-list` を 36px に下げる |
| `src/components/menu-bar/menu-bar.css`          | narrow-height menu bar compression           | `max-height: 800px` で menu-bar を 48→40px に圧縮                        |
| `src/playground/index.css`                      | narrow viewport vertical scroll lock         | 狭幅で `overflow-y: clip`、ピンチ拡大などの縦スクロール暴発を抑止        |

詳細マーカーは `docs/maintenance/smalruby-markers-gui.md` を参照。

### なぜこういう構造にしたか (設計意図)

- **upstream は 1 行も削らない**: SP/iPad 対応はすべてマーカー付きの加筆で実装。upstream 取り込み時の merge コストを最小化するため (`MEMORY.md` の feedback「upstream Scratch 追従コスト最小化」)。
- **オプトインフラグを増やさない**: ユーザーが flag を知らないと SP で見られないため、viewport 自動判定で完結させる。同様に「PC 表示が崩れている」警告バナーも置かない (リサイズ可能な PC ブラウザでの誤検知が多いため)。
- **MobileGui は別コンポーネントに分離**: desktop GUI の一部だけを CSS で隠すアプローチでは「右ペインも見えないのに React tree には残る → 余計なリスナーや HMR コスト」が累積するため、MobileGui を独立したコンポーネントにして一度差し替える方式にした。
- **iPad は desktop GUI のまま**: iPad は横幅 768〜1024px 程度あり、MobileGui の縦タブ集約より desktop の従来 UI のほうが学習コストが低い。なので iPad は desktop GUI に CSS/レイアウト調整を当てる方針。

### 画面が入れかわっても残すもの: 作品の名前

PC の画面とスマホの画面が入れかわると、GUI の部品は作り直される。`lib/titled-hoc.jsx` は作り直しのときに、
Redux の名前が利用者の付けた名前なら残し、空か既定の名前（「スモウルビーのプロジェクト」）なら、いまの言葉の既定の名前を入れる。
言葉の切りかえでも GUI は作り直される。このときも、利用者の付けた名前は残し、既定の名前だけを新しい言葉の既定の名前に変える。
そのため、既定の名前かどうかは、いまの言葉だけでなく全部の言葉の既定の名前と比べて決める（`lib/user-project-title.js`）。

### ユーザーによる表示モードの固定 (Issue #865)

viewport 自動判定に加えて、**ユーザーが表示モードを明示指定して固定できる**。Chromebook のズーム等で意図せずスマホモードに入ってしまったユーザーが、自力で PC モードへ抜け出すための逃げ道。

| モード | 値 | 挙動 |
| ------ | -- | ---- |
| 自動 | `auto` (既定) | viewport 自動判定 (上記の切り替え式) |
| PC モード | `desktop` | viewport に関係なく常に desktop GUI |
| スマホモード | `mobile` | viewport に関係なく常に MobileGui |

- 設定は **localStorage `smalruby:displayMode`** に保存され、そのマシンでは以後ずっと維持される (`auto` はキー削除 = 未設定と等価)。
- `persistDisplayMode()` が `smalruby:displayModeChanged` イベントを発火し、`useDisplayMode` hook 経由で `ResponsiveGui` がリアルタイムに切り替える (リロード不要)。
- **切り替え口**:
  - スマホモード中: モバイルドロワー (☰) の目立つ「PCモードに切り替える」ボタン (`mobile-drawer-switch-to-desktop`)。
  - どちらのモードでも: 設定メニュー → 「表示モード」。テーマ / Ruby バージョンと同じ **`PreferenceMenu` サブメニュー**形式で、専用アイコン付き。クリックすると 自動 / PCモード / スマホモード のサブメニューが開き、現在値にチェックが付く。
- **スマホモードの気付き**: スマホモードに入ると、一度きりの案内バーが出る（[`screens/mode-notice.md`](screens/mode-notice.md)）。
- **スマホの画面かどうかの判定は `src/lib/use-is-mobile-gui.js` の 1 か所**（`isMobileGuiShown`）。`ResponsiveGui` も、画面のメニューの名前で案内する文（スマホの画面のメニューには［コンピューターに保存する］が無く、［名前をつけて保存...］で案内する）も、これを使う。幅の式（`NARROW_SCREEN_QUERY`）だけで判定すると、PC モード・スマホモードに固定したときに、出ている画面とメニューの名前が食い違う。
- 関連ファイル: `src/lib/settings/display-mode/`、`src/lib/use-display-mode.js`、`src/lib/use-is-mobile-gui.js`、`src/lib/responsive-gui.jsx`、`src/components/mobile-drawer/mobile-drawer.jsx`、`src/components/mobile-mode-notice/mobile-mode-notice.jsx`、`src/components/menu-bar/settings-menu.jsx`、`src/reducers/menus.js`。

> **設計原則との関係**: これは「URL オプトインフラグ」ではなく **UI から操作する永続ユーザー設定** であり、§4「オプトインフラグを増やさない」に反しない。既定はあくまで viewport 自動判定で、明示指定したユーザーだけが固定される。

---

## 2. MobileGui (スマホ横向き)

### 全体レイアウト

```
┌────┬────────────────────────────────────────┐
│ ☰  │                                        │
│ ▶  │                                        │
│ ── │                                        │
│Cd  │      Editor area                       │
│Cm  │      (full height = 100vh)             │
│Sn  │                                        │
│Rb  │                                        │
│Sp  │                                        │
└────┴────────────────────────────────────────┘
```

- **左 56px**: `MobileSideRail` (ハンバーガー + 実行/停止 + 5 タブ)
- **右側**: 各タブの編集エリア (viewport 縦 100% / 横 100vw - 56px)

`MobileGui` 自体は upstream の `<GUI>` を呼ばず、必要な機能だけを再構成して並べる薄いシェル。

### 画面ごとのファイル

出るもの・押したときの動き・data-testid・決めた理由は、画面ごとのファイルにある。画面を 1 つ変えたら、そのファイルを直す。

| 画面 | ファイル | スクリーンショット |
| --- | --- | --- |
| サイドレール | [`screens/side-rail.md`](screens/side-rail.md) | 02 |
| コードタブ（パレットの開け閉め・全画面ステージ） | [`screens/code.md`](screens/code.md) | 02〜04 |
| コスチュームタブ | [`screens/costume.md`](screens/costume.md) | 05・06 |
| 音タブ | [`screens/sound.md`](screens/sound.md) | 07 |
| ルビータブ（日本語タブも） | [`screens/ruby.md`](screens/ruby.md) | 08 |
| スプライトタブ | [`screens/sprite-panel.md`](screens/sprite-panel.md) | 09 |
| ハンバーガードロワー | [`screens/drawer.md`](screens/drawer.md) | 10 |
| 縦持ち警告オーバーレイ | [`screens/orientation-gate.md`](screens/orientation-gate.md) | 11 |
| スマホモードの案内バー | [`screens/mode-notice.md`](screens/mode-notice.md) | — |

---

## 3. iPad / 中サイズ desktop GUI

iPad は `useIsNarrowScreen` の閾値超え (短辺 ≥ 744 かつ高さ > 500) なので **upstream desktop GUI が出る**。ただし viewport が狭い (744〜1023px 幅 / もしくは 800px 以下の高さ) ので、上記 §1 の **iPad モード調整** が当たる。MobileGui には行かない。

iPad は**横で使う想定**にする。縦 (幅 744〜1023px の縦長の画面) は、いまある調整のまま使えるようにしておくが、**見た目の崩れは直さない**。対応するのは、縦では操作ができず作業が続けられないときだけ。縦を使えなくする変更 (縦持ちの画面で止める など) はしない。

### 3.1 iPad portrait (768×1024)

![iPad portrait](screenshots/20-ipad-portrait-768x1024.png)

- `min-width: 1024px` の制約を解除し、横スクロール禁止
- `editor-wrapper` の flex を緩めて stage 列 (~250px) に収める
- コードの上の付帯リンク（いまは「不具合を報告」だけ。フィードバックとプライバシーポリシーは「?」メニュー）は狭幅で破綻するので隠す
- `stageSize` は `'small'` 強制 (gui.jsx 内の Smalruby マーカー)
- ルビータブ・日本語タブのツールバーはエディタの欄を押し広げない。入りきらないときは真ん中の部品（ルビータブはスプライト切替、日本語タブは問題の約束）を外す（`docs/ruby-editor/README.md` の「ruby-toolbar の操作」）。768×1024 の日本語タブは、それでも入りきらないので「行番号と罫線」のスイッチも `⋯` メニューへ移す（`docs/dncl/tab.md`）。レッスン中のルビータブは、同じ理由で「自動置換」のスイッチを `⋯` メニューへ移す

→ ブロック編集 + スプライト + ステージの三分割が、横スクロールなしで成立する。

ルビータブ（日本語の表示）。ツールバーが入りきらないので、スプライト切替を外し、舞台の欄を画面の中に収めている:

![iPad portrait のルビータブ](screenshots/24-ipad-portrait-ruby-768x1024.png)

### 3.2 iPad landscape (1024×768)

![iPad landscape](screenshots/21-ipad-landscape-1024x768.png)

- 高さが 800px 以下なので `narrow-height vertical chrome compression` が当たる
- menu-bar 48→40px、tab-list 44→36px に圧縮
- 縦のワークスペース有効領域が +16px 増える

### 3.3 iPad landscape: ルビータブ

![iPad landscape ruby](screenshots/22-ipad-landscape-ruby.png)

ルビータブも同じ chrome 圧縮が効く。Monaco エディタの縦が伸びる。

### 3.4 iPad mini portrait (744×1133)

![iPad mini portrait](screenshots/23-ipad-mini-portrait-744.png)

「744〜1023」レンジに iPad mini portrait (744) も含むよう閾値を引き下げてある。`min-width: 1024px` 解除と stage 列縮小がそのまま効く。

### 3.5 Desktop reference (1280×800)

![desktop](screenshots/24-desktop-1280x800.png)

参考。1024px 以上は upstream のまま。Smalruby の追加 CSS は当たらず、見た目は通常の Smalruby/Scratch エディタと完全に一致する。

---

## 4. 設計原則 (今後の SP 関連 PR で守るべきこと)

SP/iPad 対応で確立した運用ルール。今後の改善も以下を踏襲する。

1. **upstream は触らない、加筆だけする**
   `=== Smalruby: Start of <feature> === / End ===` のマーカーで囲む。一覧は `docs/maintenance/smalruby-markers-gui.md`。SP 対応のために upstream のロジックを書き換えると後の merge で衝突する。
2. **URL パラメータでのオプトインを増やさない**
   viewport で自動判定する。flag を知らないと UI が出ない構造を作らない。
3. **「PC が崩れている」警告バナーを置かない**
   リサイズ可能な PC ブラウザでの誤検知が多い。viewport で MobileGui に切り替わるならバナー不要。
4. **MobileGui は横向き専用**
   縦は orientation gate で止める。MobileGui 内に縦レイアウトを抱え込まない。
5. **隠すより「再構成」を優先**
   `display: none` で誤魔化すと React tree が無駄に肥大する。専用コンポーネント (MobileSideRail / MobileDrawer など) に分離して、必要な機能だけ並べ直すこと。
6. **iPad は desktop GUI のまま、CSS で詰める**
   iPad ユーザーは PC 由来の操作慣れがあるので、独自 UI に変えるよりも desktop GUI を縮める方が学習コストが低い。横で使う想定にし、縦だけの見た目の崩れは直さない (§3)。
7. **タッチ操作のフィッツの法則を意識**
   SP/iPad のタップ要素は最低 44px × 44px を確保する。Blockly 内のような触れない要素を除き、新規追加要素は data-testid + 44px 以上で作る。
8. **`data-testid` は必ず付ける**
   Playwright 確認手順で参照される。`<component>-<element>` のケバブケース。新規要素には漏れなく付与する (`.claude/rules/scratch-gui/e2e-test.md`)。

---

## 5. 関連ドキュメント

- [`docs/mobile-ui/playwright.md`](playwright.md) — Playwright での確認手順
- `.claude/rules/scratch-gui/mobile-ui.md` — SP / iPad 関連 PR のレビュー観点と影響範囲
- `docs/maintenance/smalruby-markers-gui.md` — upstream ファイルへのマーカー一覧
- `.claude/rules/scratch-gui/e2e-test.md` — data-testid 命名規則と URL parameter 一覧
- `.claude/rules/scratch-gui/development.md` — scratch-gui の開発フロー全般
