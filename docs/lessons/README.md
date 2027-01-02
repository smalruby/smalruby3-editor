# レッスン（コース › レッスン › チャレンジ）

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された機能

## 概要

スモウルビーの独自のチュートリアル（いまは上流のチュートリアルに戻した。`docs/tutorial/`）の役目を、**コース › レッスン › チャレンジ** の形に作り直した機能。
探すための一覧ではなく、「何をやって、何ができるようになったか」が見えるレッスンにして、先生の
説明がなくてもスモウルビーでのプログラミングのやり方が身につくようにする。

**設計の方針（決まったこと・入れないと決めたこと・その理由）は [`design.md`](design.md)**。コースやチャレンジを足す・画面を直すときは、先にそちらを読む。

このドキュメントは仕組みの全体像の入口。データの形・記録の形・状態・レッスン表・レッスンモード・主要ファイルなどは、下の「話題ごとのファイル」に分けてある。
ヒントの吹き出しと判定は、それぞれの実装に合わせて追記する。

Ruby のコース（ルビータブのレッスン）は、R1「きょうからプログラマー（Ruby）」のレッスン 0〜4 と、R2「正多角形をかこう（Ruby）」のレッスン 1〜3 と、R3「ちほうクイズをつくろう（Ruby）」のレッスン 1〜2 と、R4「リズムをつくろう（Ruby）」のレッスン 1〜2 と、R5「キャッチゲームをつくろう（Ruby）」のレッスン 1〜2 がある（順に [`course-programmer.md`](course-programmer.md)・[`course-polygon.md`](course-polygon.md)・[`course-quiz.md`](course-quiz.md)・[`course-rhythm.md`](course-rhythm.md)・[`course-catch.md`](course-catch.md)）。画面の案と人間と決めたことは [`design.md`](design.md) の
「Ruby のコース（ルビータブのレッスン）」。レッスンのあいだは、ルビータブに命令一覧（チャレンジの `allowedBlocks` で絞った Ruby の命令）が出る
（同じ節の「ルビータブの命令一覧（レッスンのあいだ）」）。
Ruby を書きはじめた子のための手がかり（全角の「、」「。」の自動置換・`end` の無い `do` / `if` の行を指すエラー）は、
レッスンのあいだに限らずルビータブでいつも効く（同じ節の「子ども向けのまちがいの手がかり」）。

## ユーザーストーリー

- **はじめてスモウルビーを使う子**として、先生がいなくても、順番にやれば基本の操作が身につくようにしたい
- **学習者**として、どのチャレンジができたか・何ができるようになったかを見たい
- **先生**として、授業の前に生徒がやっていた分も、あとでクラスの課題に引き継ぎたい

## 階層

| 階層 | 説明 | 例 |
|------|------|----|
| 言語 | ブロック／Ruby／日本語（DNCL）。言語の中にコースが並ぶ | `blocks` |
| コース | レッスンの並び。コースのチャレンジが全部できると、レッスン表のコース名の前に ✓ が付く | 「きょうからプログラマー」 |
| レッスン | チャレンジの並び | レッスン 1「うごかしてみよう」（4 個）・2「えらんで たずねよう」（3 個）・3「おぼえて つたえよう」（4 個） |
| チャレンジ | いまの deck 1 本に当たる。毎回、新しい作品から始める | 「押したら話そう」 |

段 1 には**「できること」が無い**。レッスンやコースの「全部できた」（✓・「できた！」の場面）は、そのレッスンの
**必須のチャレンジ**が全部できたとき（テーマを選ぶレッスンだけは、決めた数できたとき。[`data.md`](data.md) の「レッスン」の `checkCount`）。
チャレンジは既定では必須で、新しいコースは一部を**発展**（`advanced: true`）にする（[`data.md`](data.md) の「必須と発展」）。
先生が課題で必須（★）にするチャレンジは、段 2 でクラス管理の「レッスンの課題」の側に持つ。
「できること」はバッジなどを考えるときにあらためて作る。

## 話題ごとのファイル

コードのコメントやほかの docs が、この README の節として名前を挙げているものは、次のファイルにある。

| ファイル | 中の見出し |
|---|---|
| [`data.md`](data.md) | データの形 ／ コース ／ Ruby のコースはふりがなモードを前提にする ／ レッスン ／ 必須と発展 ／ 日本語タブ（`allowDnclMode`） ／ チャレンジ ／ 飛ばすページ（`kind`） ／ 答えを見せないコース（`hideAnswer`） ／ 英語の UI でも使う（locale ごとの `code`） ／ 小学生向けのコースの標準課題（指導案） |
| [`answer-problems.md`](answer-problems.md) | 答えを書く問題（`answer-problems/`） ／ 問題のデータ ／ 途中の値の問い（`of: 'value'`） ／ 使えるタブと命令一覧（`limits`） ／ 英語などの表示 ／ 画面 ／ 空欄と書きかえ ／ 途中の保存と提出 ／ おえたとき ／ スマホ ／ 図や道具を足す（`panels`） ／ 時間の帯の図（`timeBands`） ／ 新しいレッスン・コースを足す ／ VM での記録 ／ 行番号 ／ 書きかえの判定 |
| [`course-programmer.md`](course-programmer.md) | コース「きょうからプログラマー」のチャレンジ ／ レッスン 0 のチャレンジ ／ コース「きょうからプログラマー（Ruby）」のチャレンジ ／ チャレンジ 9〜11 のメモ |
| [`course-chat.md`](course-chat.md) | コース「チャットをつくろう」のチャレンジ |
| [`course-control.md`](course-control.md) | コース「自動でセンサーとモーターでうごかそう」のチャレンジ |
| [`course-rhythm.md`](course-rhythm.md) | コース「リズムをつくろう」のチャレンジ ／ コース「リズムをつくろう（Ruby）」のチャレンジ |
| [`course-polygon.md`](course-polygon.md) | コース「正多角形をかこう」のチャレンジ ／ コース「正多角形をかこう（Ruby）」のチャレンジ |
| [`course-pedometer.md`](course-pedometer.md) | コース「マイクロビットで万歩計をつくろう」のチャレンジ |
| [`course-quiz.md`](course-quiz.md) | コース「ちほうクイズをつくろう」のチャレンジ ／ コース「ちほうクイズをつくろう（Ruby）」のチャレンジ |
| [`course-catch.md`](course-catch.md) | コース「キャッチゲームをつくろう」のチャレンジ ／ コース「キャッチゲームをつくろう（Ruby）」のチャレンジ |
| [`course-koshien.md`](course-koshien.md) | コース「スモウルビー甲子園にちょうせん」のチャレンジ ／ コース「スモウルビー甲子園にちょうせん（Ruby）」のチャレンジ |
| [`goal.md`](goal.md) | できた の判定（`goal`） ／ `goal` の形 ／ 課題の文の言葉ごとの、できた・まだ（`taskParts`） ／ `goal` の書き方の例 ／ VM の見張り方（scratch-vm は変えない） |
| [`done.md`](done.md) | 「できた！」の表示 ／ ふりかえりのクイズ |
| [`practice-partner.md`](practice-partner.md) | メッシュの練習相手 ／ 動き方（ブラウザの中で折り返す・scratch-vm は変えない） ／ data-testid（練習相手） ／ スクリーンショット（練習相手） ／ ペアの役（シマラビの役 / シマネコの役） |
| [`lesson-table.md`](lesson-table.md) | レッスン表 ／ 関連する教材（1 行のカルーセル） ／ data-testid（レッスン表） |
| [`lesson-mode.md`](lesson-mode.md) | レッスンモード ／ 名前の札（「ガイド」） ／ data-testid ／ スクリーンショット |
| [`hints.md`](hints.md) | ヒントの吹き出し ／ 吹き出しの共通の土台 |
| [`activity-diagram.md`](activity-diagram.md) | 読んで作るチャレンジ（`mode: 'readDiagram'`） ／ アクティビティ図（答えから描く） ／ アクティビティ図（ブロックを右クリックして描く） |
| [`quizzes.md`](quizzes.md) | どこでしょう？のクイズ（`partQuiz`） ／ じゅんびチェック（`readinessCheck`） ／ 課題の「おさらい（課題の外）」 |
| [`lesson-url.md`](lesson-url.md) | レッスンを URL で開く ／ id の決まり |
| [`analytics.md`](analytics.md) | GA の計測 ／ ヒントを直した版が本番に出た日 |
| [`state.md`](state.md) | 記録の形（端末） ／ 状態（Redux） ／ 設定・データ永続化 |
| [`source-files.md`](source-files.md) | 主要ファイル |

見出しではない名前は、次の所にある。

| 名前 | 読む所 |
|---|---|
| カードの色 | [`lesson-table.md`](lesson-table.md) |
| お知らせ（いちばん下のカード） | [`lesson-table.md`](lesson-table.md) |
| パレットのブロックの初期値 | [`lesson-mode.md`](lesson-mode.md) |
| パレットを絞る | [`lesson-mode.md`](lesson-mode.md) |
| 課題の全文 | [`lesson-mode.md`](lesson-mode.md) |
| はじめての人向けの表示と重ねない | [`lesson-mode.md`](lesson-mode.md) |
| 最後の手段 | [`hints.md`](hints.md) |
| グループで決めた置き場所 | [`hints.md`](hints.md) |
| ドラッグで動かす | [`hints.md`](hints.md) |
| 指す場所 | [`hints.md`](hints.md) |
| 本物のブロックを描く | [`hints.md`](hints.md) |
| 何行目でしょう？ | [`quizzes.md`](quizzes.md) |
| 何行目でしょう？のスマホの画面 | [`quizzes.md`](quizzes.md) |
| Ruby のコースの判定 | [`goal.md`](goal.md) |
| ヒントの滞在時間 | [`analytics.md`](analytics.md) |
| ヒントのページの番号 | [`analytics.md`](analytics.md) |

## いまのチュートリアルの入口

学ぶ入口はレッスン（メニューバーの「レッスン」）。チュートリアルは上流（Scratch）のものをそのまま使い、**「チュートリアル」「デバッグ」のボタンはメニューバーに置かず、右上の「?」メニューの項目**にした（ふだんは目に入らないようにする）。

- 「?」メニュー › チュートリアル → 上流のチュートリアル一覧（`tips-library`）
- 「?」メニュー › デバッグ → デバッグ画面（`debug-modal`）
- `?tutorial=<urlId>` で直接開く経路は上流のまま動く。前にスモウルビーにあったチュートリアルの `urlId`（`chat1Basic1` など）はもう開かず、開かれた数を GA で数える（[`docs/tutorial/`](../tutorial/) の「GA の計測」）
- はじめての人向けの吹き出し（旧 `tutorial-tooltip`）は出さない。代わりに「レッスン」ボタンの下に吹き出しを出す（[`lesson-table.md`](lesson-table.md) の「レッスン表」）

詳細は [`docs/menu-bar/`](../menu-bar/) の「「?」メニュー（ヘルプ）」と [`docs/tutorial/`](../tutorial/) を参照。
