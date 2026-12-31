# 作品を動かすスマホのページ（`/play/`）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

生徒が作った作品を、ほかの人がスマホやタブレットで開いて使うページと、作品を出すエディタの側（下の「[見せる](#見せるエディタの側)」）。
QR コードか 8 文字の合言葉で開く。
参加もログインも要らない。ブロックやメニューは出ない。設計の元は Issue #5707。

作品を預かるサーバーの側（設定・期限・開けなくなるとき）は [`docs/classroom/architecture.md`](../classroom/architecture.md) の
「作品をスマホで見せる」。先生に渡す説明は [`docs/classroom/teacher-guide.md`](../classroom/teacher-guide.md#作品をスマホで見せる)。
見せる時間（1 時間）の変え方は [`docs/classroom/operations.md`](../classroom/operations.md#作品をスマホで見せる時間を変える)。

## 画面

| 画面 | いつ | 画像 |
|---|---|---|
| はじめ | 開けたとき。題と［はじめる］だけ。スマホで動かない所がある作品では、そのあいだに知らせも出る | [0101](screenshots/0101-start-667x320.png)・[0105（知らせ）](screenshots/0105-notice-667x320.png) |
| 動かす | ［はじめる］のあと。ステージ・［最初から］と、作品が使うキーのボタンだけ | [0102](screenshots/0102-run-667x320.png)・[0103（タブレット）](screenshots/0103-run-1024x768.png) |
| 答える | 作品が質問しているとき。ステージの下のボタン（0102）を押すと、質問の文と欄が画面の上に並ぶ | [0106](screenshots/0106-answer-667x150.png)・[0107（コンソール）](screenshots/0107-console-667x320.png) |
| キー | キーで動かす作品 | [0108](screenshots/0108-keys-667x320.png)・[0109（文字盤）](screenshots/0109-keyboard-667x320.png)・[0110（多いとき）](screenshots/0110-many-keys-667x320.png) |
| 横に向けて | 縦に持っているあいだ（作品は動き続ける） | [0104](screenshots/0104-portrait-320x667.png) |
| 合言葉 | QR コードの値なしで開いたとき（`smalruby.app/play`） | [0201](screenshots/0201-code-667x320.png) |
| いまは、開けません | 期限が切れた・やめた・切にした など（わけは出さない） | [0202](screenshots/0202-unavailable-667x320.png) |

合意した絵と並べたもの: [0901](screenshots/0901-agreed-and-built.png)・[0902（キー）](screenshots/0902-agreed-and-built-keys.png)。

- 合言葉は、`i`・`I`・`1` を `l` として送る（全角も同じ。`play-api.js`）。欄は大文字で見せるので、`l` を `I` と打っても見分けられないため。
  `i` と `1` は合言葉に使わない文字なので、別の合言葉とぶつからない。サーバーの `normalizePlayCode` は `i` と `1` を断るだけなので、
  合言葉に使う文字を変えるときは、両方を見直す。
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
| `play-notices` | 動かない所の知らせ |
| `play-answer-open` / `play-answer` | ［おして こたえる］ / 質問の文と欄 |
| `play-answer-input` / `play-answer-submit` | 答える欄 / ［送る］ |
| `play-key-<キー>` | キーのボタン（`play-key-space`・`play-key-left-arrow`・`play-key-A` など） |
| `play-keyboard-open` / `play-keyboard` / `play-keyboard-close` | ［文字盤］ / 文字盤 / ［とじる］ |

## 開く流れ

1. URL は `/play/#<QR の値>`。`page-setup.js` が、ほかのどのスクリプト（GTM を含む）よりも先に `#` の値を取り、URL から消す。値はそのタブの `history.state` に移すので、再読み込みでも開ける。
   開いたままのタブで別の QR コードを読んだときも、`popstate` と `hashchange` のどちらでも、GTM より先に取る。
2. 題と作品の URL を受け取り（`POST /play/start`。合言葉は `/play/code/start`）、作品のファイルを取る。同時に、動かすもの（VM・ステージ）を取る。
   `project.json` を見て、動かない所の知らせと、使うキーを決める。そろったら［はじめる］を出す。
3. ［はじめる］で、まだ開けるか（期限・やめた など）を確かめ直し（`/play/open`）、使っている拡張機能だけを取ってから、作品を VM に渡す。
   作品を先に取るのは、動かない所を［はじめる］の前に知らせるため。
4. 緑の旗を 1 回押したのと同じ動きで始まる。

## 見せる（エディタの側）

「ファイル」メニューの［作品をスマホで見せる…］から開く。

| 画面 | 中身 | 画像 |
|---|---|---|
| 「ファイル」メニュー | いちばん下に［作品をスマホで見せる…］ | [0301](screenshots/0301-file-menu-1300x600.png) |
| 確かめ | いまのステージの画像と「名前や顔の写真、ほかの人の絵は、入っていませんか?」。押すと預ける | [0302](screenshots/0302-check-1300x600.png) |
| QR コード | QR コード・8 文字の合言葉・使える時刻・［見せるのをやめる］・［閉じる］ | [0303](screenshots/0303-qr-1300x600.png)・[0306（先生）](screenshots/0306-teacher-qr-1300x600.png) |
| 開きなおしたとき | 同じ QR コードと、どの作品を見せているか | [0304](screenshots/0304-qr-again-1300x600.png) |
| やめられなかったとき | わけと、まだ開ける QR コード | [0307](screenshots/0307-still-open-1300x600.png) |

合意した絵と並べたもの: [0903](screenshots/0903-agreed-and-built-share.png)。

| だれ | メニューに出るとき | 作品の題 |
|---|---|---|
| 生徒 | 設定が入のクラスに参加している。提出していなくてもよい | 提出する名前と同じ（書いた名前。無ければ課題名） |
| 先生 | クラス管理から生徒の作品を開いていて（メンバー・採点のどちらからでも）、そのクラスの設定が入。別の作品を読みこむと消える | 生徒が書いた名前。無ければ課題名 |

先生が別の生徒の作品を開くと、前の生徒の QR コードではなく、その作品の確かめが出る（題は課題名のままのことが多く、見分けられないため）。
出すと、前の生徒のものは使えなくなる（1 人が同時に見せられるのは 1 つ）。出さずに前のものだけをやめるときは、前の生徒の作品を開きなおす。

生徒の作品を開いているあいだは、同じブラウザで参加している生徒の席からは出さない。スマホの画面（ドロワー）には入口が無い。

- **設定**: クラスの設定の［作品をスマホで見せる］（[クラスの設定](../classroom/screens/teacher-class-settings.md)）。はじめは切。
  生徒には、「このクラスで使う AI」と同じく、参加したとき・課題を移ったとき・ページを開いたとき・クラスの画面を開いたとき・日をまたいで画面に戻ったときに届く。
  そのため、入・切のあとも、開いたままの画面では、メニューは次に読みこむまで変わらない。切にしたら、出ている QR コードはすぐ開けなくなり、
  古い画面から出そうとしても、サーバーが断る（窓にわけが出て、閉じるとメニューからも消える）。
- **QR コードの中身**は、いま開いている場所の `play/#<値>` だけ。プレビューで出すと、同じプレビューが開く。参加コード・クラス名・出席番号は入れない。
- 預けるのは、押したときの作品。あとから直した所は入らない。直した作品は、［見せるのをやめる］のあと、その場で出しなおす。
- 預けている途中で窓を × で閉じても続き、開きなおすと QR コードが見える。閉じているあいだに失敗したら、開きなおしたときにわけが出る。
- 預けている途中に［やめて、作品を直す］を押すと、預けるのもやめ、その作品は開けない。確定（`completePlayShare`）を頼む前なら頼まず、
  頼んだあとなら、返事を待たずに取り消す（`stopPlayShare`）。取り消しの返事が来るまでは、出しなおせない
  （取り消しは「その人が見せているもの」を消すので、出しなおしたものまで消さないため）。
  取り消せなかったときは、開きなおすと、わけと、まだ開ける QR コードが見える（確定の返事も届いていなければ、わけだけ）。
- 開きなおすたびに、まだ使えるかを `/play/open` で確かめる。使えなくなっていたら、確かめの画面に戻って知らせる。つながらないだけなら、そのまま見せる。
- 提出・保存・作品の題は変えない。10MB を超える作品は、預ける前に断る。

出せなかった・やめられなかったときの文（`playShareErrorKind`）。同じ 404 でも、どこで断られたかで文を分ける:

| 起きたこと | 文 |
|---|---|
| 10MB を超えている | 作品が大きすぎます（10MB まで）。コスチュームや音を減らしてください。 |
| つながらない | つながりませんでした。インターネットにつながっているか確かめて、もう一度押してください。 |
| クラスの設定が切になっていた | いまは、クラスの設定で切になっています。 |
| 生徒が、クラスに参加していないことになっていた | クラスに参加しなおしてから、出してください。 |
| 先生のログインが切れた（自動で入り直せなかった） | 先生のログインが切れました。クラス管理でログインし直してから、もう一度ためしてください。 |
| 置き場所をもらうときの 404: 課題が終わっている | この課題は終わっているので、出せません。 |
| 確定のときの 404: 預けている途中に、同じ人がほかの画面で出しなおした・やめた（課題が終わったときも。もう一度押すと、上の文になる） | QR コードを出せませんでした。ほかの画面で出しなおしていないか確かめて、もう一度押してください。 |
| ［やめて、作品を直す］の取り消しに失敗し、まだ開ける QR コードが残っている | 見せるのをやめられませんでした。この作品は、まだ開けます。下の［見せるのをやめる］を押してください。 |
| そのほか（サーバーの不具合・混みあっている など） | うまくいきませんでした。少し待って、もう一度押してください。 |

| data-testid | 要素 |
|---|---|
| `file-menu-play-share` | ［作品をスマホで見せる…］ |
| `play-share-modal` / `play-share-confirm` | 窓の本文 / 出す前の確かめ |
| `play-share-issue` / `play-share-cancel` | ［入っていない。QR コードを出す］ / ［やめて、作品を直す］（預けている途中なら、それもやめる） |
| `play-share-qr` / `play-share-code` | QR コード / 合言葉 |
| `play-share-address` / `play-share-until` | 合言葉のページ / 使える時刻 |
| `play-share-reopened` | 見せている作品の題（開きなおしたとき） |
| `play-share-stop` / `play-share-close` | ［見せるのをやめる］ / ［閉じる］ |

## 質問に答える

「聞いて待つ」と、コンソールの「入力する」は、どちらもこのページの欄（`answer-bar.jsx`）で答える。
ステージとコンソールの欄は、出たとたんに文字盤を開き、文字盤に隠れるので使わない。`questions.js` が、ステージの聞き手を外して質問を受け取る。

- はじめは［おして こたえる］のボタンだけ。押すと欄が画面の上に出て、文字盤が開く。高さ 150px でも、質問の文（3 行まで。こえると送る）と欄の両方が見える。
- 質問の文は、次の順で決める: 質問の文・スプライトのふきだしに出た質問・コンソールのいちばん下の行（表示した行のとき）。どれも無ければ、文を出さない。
- 欄の外に触ると、書きかけを残してボタンに戻る（ステージを見直せる）。
- コンソールに表示する作品では、最初に表示したときにコンソールをステージに重ねる。文の無い入力から始まる作品も同じ。
  ［ステージにもどる］を押したら、［最初から］を押すまでコンソールを出さない。

## キーのボタン

`project-keys.js` が、全部のスプライトとステージから使うキーを洗い出し、使うものだけを出す。
「〜とき」につながっていない、置いてあるだけのブロックのキーは数えない。

| 作品 | 出すボタン |
|---|---|
| 決まったキー | 矢印は左、スペース・Enter・文字は右。右に入りきらず、矢印を使わなければ、左にも置く |
| 「どれかのキー」だけ | スペース |
| 変数やほかのブロックで決まるキーがある | 矢印・スペース・［文字盤］ |
| 文字のキーが多くて入りきらない | 文字のかわりに［文字盤］ |
| makey makey | 上と同じ（ブロックが使うキー） |

- ［文字盤］は、スマホの文字盤ではなく、このページの中の数字・英字・スペース・Enter のボタンを出す。スマホの文字盤では、押し続けることができず、日本語の変換も入るため。
  左右のボタンに重なるので、開いているあいだは文字盤だけを出す。質問が来たら、［おして こたえる］を隠さないように閉じる。
- 押し続けると、キーボードと同じようにくり返す。指がボタンの外へ出た・`touchcancel`・画面を隠した・ボタンが消えたときは、キーを離す（`key-presses.js`・`key-pad.jsx`）。
- 本物のキーボードも使える（同じ Chromebook の別のタブで試すとき）。
- `containers/stage.jsx` は `document` に届く指を全部見るので、`split-fingers.js` が、ボタンの指とステージの指を分ける。本物のマウスは、エディタと同じくステージの外の動きも渡す。`stage.jsx` は変えない。

## 動かないものの知らせ

`project-notices.js` が決め、［はじめる］の上に出す。作品は、動く所だけを動かす。

| 知らせ | 作品 |
|---|---|
| この作品の一部は、スマホでは動きません | カメラ（ビデオモーションセンサー・TM2Scratch・顔認識）・マイク（音量）・マイコンのボード・スモウルビー甲子園（練習ゲームの盤面を出す場所が無い） |
| メッシュは、まだつながりません | メッシュ |

拡張機能を足したら、スマホで動くかを決めて `project-notices.js` か、そのテストの「動くもの」に足す（どちらにも無いとテストが落ちる）。

## 決まり

- **実行のしくみを 2 つ持たない。** VM・`containers/stage.jsx`・storage は、エディタと同じものを使う。`playground/player.jsx` と `containers/gui.jsx` は、エディタを丸ごと読むので使わない。
- **エディタの `gui.js` を変えない。** `webpack.play.config.js` で別にビルドし、同じフォルダ（`build/`・`dist/`）に出す。`<base href="../">` で、JS と `static/` を一つ上のフォルダから読む。
- **エディタの記録に触れない。** `page-setup.js` が、`localStorage` をこのページだけの入れ物に差しかえる。VM や storage の中のログの部品は、読みこんだだけで `localStorage` に書くため、書く所を 1 つずつ避けるのではなく、入り口で止める。
- **カメラの許可の窓を出さない。** ステージより先に renderer をつなぐと、`containers/stage.jsx` は `VideoProvider` をつながない。
  音量や音の機械学習は、カメラの部品を通らずにマイクを頼むので、`no-camera.js` の `refuseMedia` が `getUserMedia` も差しかえる。
  カメラの代わりには `no-camera.js` をつなぐ。何もつながないと、読みこんだだけでカメラを待つ拡張機能（顔認識）の作品が開けない。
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

## GA の計測

category は `play_share`。使われた数だけを数え、`action` のほかは何も送らない（クラス・課題・席・合言葉・作品の題・QR コードの値・開けなかったわけは送らない）。

| `action` | いつ送るか |
|---|---|
| `issued`（出した） | 作品を預け終わり、QR コードを出せたとき（預けているあいだに窓を × で閉じていても数える）。［やめて、作品を直す］でやめたものは数えない（取り消せずに QR コードが残ったときは数える）。生徒も先生も数える。出しなおしも 1 回。開きなおして同じ QR コードを見ただけなら数えない |
| `opened`（開けた） | ［はじめる］を押して、作品が動き始めたとき。［最初から］では数えない |
| `not_opened`（開けなかった） | 「いまは、開けません」「つながりませんでした」が出たとき。まちがえた合言葉と、もう一度ためして開けなかったときも、そのつど数える |

- 開いた人の数ではなく、開いた回数。［はじめる］を押さずに閉じた人は、どちらにも入らない。
- 先生が出したものも数える（授業の準備ではなく、作品を見せるのに使った数のため）。
- GTM と GA4 の設定は [`docs/analytics/README.md`](../analytics/README.md)。

## 設定・データ永続化

| 種類 | 名前 | 中身 |
|---|---|---|
| 環境変数 | `CLASSROOM_API_ENDPOINT` | 作品を開く API（エディタと同じ） |
| `history.state` | `playShare` | `{id}` か `{code}`。タブを閉じると消える |
| localStorage | — | 使わない（開く側） |
| localStorage | `smalruby:classroom` の `playShareEnabled`・`studentPlayShare` | 出す側（生徒）: 設定と、見せているもの（値・合言葉・題・期限）。クラスから出る・参加しなおすと消える。課題を移っただけなら残る |

先生が見せているものは画面のあいだだけ覚え（redux の `teacherPlayShare`）、ログアウトで消える。読みこみなおすと忘れるので、出しなおすと前のものは使えなくなる。

## 主要ファイル（`packages/scratch-gui/`）

| ファイル | 役目 |
|---|---|
| `webpack.play.config.js` | ビルド。`webpack.config.js` のマーカー `phone play page` から呼ぶ |
| `src/components/play-share-modal/`・`src/containers/play-share-modal.jsx` | 見せる窓と、その動き |
| `src/lib/play-share.js` | QR コードの中身・預ける流れ・失敗のわけ。QR コードは `assignments/src/pages/qrcode.mjs` で描く |
| `src/lib/play-share-analytics.js` | 使われた数を数える |
| `src/reducers/classroom.js` | 設定と見せているもの。だれが出せるかは `selectPlaySource` |
| `src/components/classroom-modal/class-play-share-setting.jsx` | クラスの設定のスイッチ |
| `src/play/index.ejs`・`page-setup.js` | ページと、最初に動くスクリプト |
| `src/play/index.jsx`・`play-page.jsx`・`play-page.css` | 入口と画面 |
| `src/play/play-api.js` | 開く API |
| `src/play/player.jsx`・`player-state.js`・`stage-size.js` | VM とステージをつなぐ・ステージが読む分だけの state・大きさ |
| `src/play/extension-*.js` | 拡張機能を、使うときだけ読む |
| `src/play/no-camera.js` | カメラとマイクの代わり |
| `src/play/answer-bar.jsx`・`questions.js` | 質問に答える欄・質問の受け取り |
| `src/play/key-pad.jsx`・`key-presses.js`・`project-keys.js` | キーのボタン・押したキーの記録・使うキーの洗い出し |
| `src/play/split-fingers.js` | ボタンの指とステージの指を分ける |
| `src/play/project-notices.js` | 動かないものの知らせ |
| `src/play/controls.css`・`player.css` | 欄とキーのボタン・ステージのまわりの見た目 |
| `src/play/messages.js`・`scripts/play-l10n-loader.cjs` | 訳（scratch-l10n は日本語だけに縮める） |
| `scripts/play-size-limit.cjs` | 大きさの見張り |

## 確かめ方

- 見せる側の通し（stg の API。生徒・先生・スマホのページまで）: `node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-share-e2e.mjs`（`DOCS_SHOTS=1` で 03xx の画像を撮り直す）
- 見せる側の単体テスト: `test/unit/lib/play-share.test.js`・`test/unit/containers/play-share-modal.test.jsx`・`test/unit/reducers/classroom-play-share.test.js`
- 単体テスト: `test/unit/play/`・`test/unit/lib/play-share-analytics.test.js`
- 計測: `node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-analytics.mjs`（本物の GTM を読ませ、GA4 へ送ろうとした中身に QR コードの値・合言葉・題が無いことを見る。GA4 には送らない）
- 画面: `node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-page.mjs`（API は画面の中でまねる。`--stg` で、stg に作品を出して本物の API で確かめる）
