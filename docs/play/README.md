# 作品を動かすスマホのページ（`/play/`）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

生徒が作った作品を、ほかの人がスマホやタブレットで開いて使うページ。QR コードか 8 文字の合言葉で開く。
参加もログインも要らない。ブロックやメニューは出ない。設計の元は Issue #5707。

作品を預かるサーバーの側（設定・期限・開けなくなるとき）は [`docs/classroom/architecture.md`](../classroom/architecture.md) の
「作品をスマホで見せる」。

## 画面

| 画面 | いつ | 画像 |
|---|---|---|
| はじめ | 開けたとき。題と［はじめる］だけ | [0101](screenshots/0101-start-667x320.png) |
| 動かす | ［はじめる］のあと。ステージと［最初から］だけ | [0102](screenshots/0102-run-667x320.png)・[0103（タブレット）](screenshots/0103-run-1024x768.png) |
| 横に向けて | 縦に持っているあいだ（作品は動き続ける） | [0104](screenshots/0104-portrait-320x667.png) |
| 合言葉 | QR コードの値なしで開いたとき（`smalruby.app/play`） | [0201](screenshots/0201-code-667x320.png) |
| いまは、開けません | 期限が切れた・やめた・切にした など（わけは出さない） | [0202](screenshots/0202-unavailable-667x320.png) |

合意した絵と並べたもの: [0901](screenshots/0901-agreed-and-built.png)。

- 通信できないとき（つながらない・混みあっている）は「つながりませんでした」と［もう一度ためす］を出す。出し直してもらう必要が無いので、「いまは、開けません」と分ける。
- 横向きだけ。最低 667×320。ステージは高さいっぱい。左右に 120px ずつ空け、右上に［最初から］を置く（キーのボタンもこの列に入れる）。
  1024×768 では、この列を空けるためにステージが高さいっぱいにならない（784×588）。
- 言葉は、ブラウザが日本語なら日本語、ほかは英語。`?locale=ja` / `?locale=en` で変えられる。訳のキーは `gui.play.*`。

| data-testid | 要素 |
|---|---|
| `play-start` | ［はじめる］ |
| `play-restart` | ［最初から］ |
| `play-code-input` / `play-code-open` | 合言葉の欄 / ［開く］ |
| `play-retry` | ［もう一度ためす］ |

## 開く流れ

1. URL は `/play/#<QR の値>`。`page-setup.js` が、ほかのどのスクリプト（GTM を含む）よりも先に `#` の値を取り、URL から消す。値はそのタブの `history.state` に移すので、再読み込みでも開ける。
2. 題を受け取る（`POST /play/open`。合言葉は `/play/code/open`）のと同時に、動かすもの（VM・ステージ）を取る。両方そろったら［はじめる］を出す。
3. ［はじめる］で作品の URL を受け取り（`/play/start`）、作品を読む。`project.json` を見て、使っている拡張機能だけを取ってから、VM に渡す。
4. 緑の旗を 1 回押したのと同じ動きで始まる。

## 決まり

- **実行のしくみを 2 つ持たない。** VM・`containers/stage.jsx`・storage は、エディタと同じものを使う。`playground/player.jsx` と `containers/gui.jsx` は、エディタを丸ごと読むので使わない。
- **エディタの `gui.js` を変えない。** `webpack.play.config.js` で別にビルドし、同じフォルダ（`build/`・`dist/`）に出す。`<base href="../">` で、JS と `static/` を一つ上のフォルダから読む。
- **エディタの記録に触れない。** `page-setup.js` が、`localStorage` をこのページだけの入れ物に差しかえる。VM や storage の中のログの部品は、読みこんだだけで `localStorage` に書くため、書く所を 1 つずつ避けるのではなく、入り口で止める。
- **カメラの許可の窓を出さない。** ステージより先に renderer をつなぐと、`containers/stage.jsx` は `VideoProvider` をつながない。
  代わりに `no-camera.js` をつなぐ。何もつながないと、読みこんだだけでカメラを待つ拡張機能（顔認識）の作品が開けない。
- **検索に出さない。** `noindex`（`scripts/seo/pages.json` の `exclude`）。

### 拡張機能

VM は拡張機能を同期の `require` で読むので、そのままでは全部が最初の JS に入る。このページのビルドだけ、`require` の先を
`extension-stub.js` に差しかえ、本体は `extension-chunks.js` が作品に合わせて取る。
**VM に拡張機能を足したら `extension-chunks.js` にも足す**（足りないと `extension-chunks.test.js` が落ちる）。
本当に開けるかは、下の画面の確かめが全部の拡張機能で見る。

### 大きさ

最初に受け取る量（圧縮したあと）は **3MB まで**。`scripts/play-size-limit.cjs` がビルドのたびに測り、こえたらビルドを落とす。
数えるのは、ページ・VM とステージ・訳（大きいほうの 1 つ）。拡張機能は数えない。大きいのは、VM の本体と作品の文字のフォント。
`reducers/toolbox` のように、読むだけで `scratch-blocks` を丸ごと持ってくるものに気をつける。

## 設定・データ永続化

| 種類 | 名前 | 中身 |
|---|---|---|
| 環境変数 | `CLASSROOM_API_ENDPOINT` | 作品を開く API（エディタと同じ） |
| `history.state` | `playShare` | `{id}` か `{code}`。タブを閉じると消える |
| localStorage | — | 使わない |

## 主要ファイル（`packages/scratch-gui/`）

| ファイル | 役目 |
|---|---|
| `webpack.play.config.js` | ビルド。`webpack.config.js` のマーカー `phone play page` から呼ぶ |
| `src/play/index.ejs`・`page-setup.js` | ページと、最初に動くスクリプト |
| `src/play/index.jsx`・`play-page.jsx`・`play-page.css` | 入口と画面 |
| `src/play/play-api.js` | 開く API |
| `src/play/player.jsx`・`player-state.js`・`stage-size.js` | VM とステージをつなぐ・ステージが読む分だけの state・大きさ |
| `src/play/extension-*.js` | 拡張機能を、使うときだけ読む |
| `src/play/no-camera.js` | カメラの代わり |
| `src/play/messages.js`・`scripts/play-l10n-loader.cjs` | 訳（scratch-l10n は日本語だけに縮める） |
| `scripts/play-size-limit.cjs` | 大きさの見張り |

## 確かめ方

- 単体テスト: `test/unit/play/`
- 画面: `node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-page.mjs`（API は画面の中でまねる。`--stg` で、stg に作品を出して本物の API で確かめる）
