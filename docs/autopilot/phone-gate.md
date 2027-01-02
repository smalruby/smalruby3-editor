# autopilot — スマホの入口（家の中の iPhone から開く）

> **🆕 Smalruby 独自** — 開発運用のために作られた仕組み。upstream（Scratch Foundation）には存在しない。

Mac の前を離れて家の中にいるとき、iPhone で autopilot を使うための入口。Mac で動く小さな中継（`tools/autopilot/phone-gate/`）が、
覚えさせた iPhone だけを、暗号の通信（https）で見分ける。

iPhone では、人間の番を見て、質問に答え、画面を確かめるところまでを、1 件ずつ終わりまで進められる（画面は [`screens/phone.md`](./screens/phone.md)）。
書いた答えは、切れても iPhone に残り、つながると 1 回だけ届く。
**まだ無いもの**: 新しいアイデアを話すこと。

## スマホをなくしたとき

1. モニターの［お知らせ］→［スマホの入口］（`http://localhost:8790/`）を開き、なくしたスマホの［忘れさせる］を押す。そのスマホだけが、すぐ開けなくなる。
   開いている途中でも止まる。
2. どのスマホか分からないときは、［入口を閉じる］を押す。全部のスマホが開けなくなり、人間が［入口を開く］を押すまで、起動し直しても閉じたまま。
3. 電波の届かないスマホに見えている画面は、つながるまで消せない。画面の中身はスマホに保存しないので、閉じれば見えなくなる。iPhone の［探す］で
   画面をロックする。

## スマホの画面では、パスワードや秘密の値を聞かない

聞かれたら、にせものと考えて、何も書かずに閉じる。知らせの中のリンクからは開かず、自分のブックマークから開く。

## 使い方（Mac で行う）

1. ホスト用の clone で `bin/devc up` を実行すると、中継も一緒に動く（中継だけなら `bin/devc phone`。使わないなら `DEVC_PHONE=off`）。
2. Mac のブラウザで `http://localhost:8790/`（「スマホの入口」）を開く。
3. はじめての iPhone は、先に証明書を入れる。ページの［証明書を保存する］→ Finder から AirDrop で送る → iPhone の［設定］でインストール →
   ［設定］→［一般］→［情報］→［証明書信頼設定］を**入**にする。入れただけでは、つながらない。
4. ［スマホを足す］を押し、出た QR コードを iPhone のカメラで読む（1 台だけ・5 分だけ）。
5. iPhone と Mac に同じ 4 けたが出たら、Mac で［この iPhone を覚える］を押す。違っていたら［やめる］を押す。
   はじめて覚えさせたときの Wi-Fi を、家とする。
6. iPhone に「この iPhone を覚えました」と出たら、そのページをブックマークする。
7. 次からは、ブックマークを開くと人間の番の一覧が出る。

入口は、家の Wi-Fi につないでいるあいだだけ開く。ほかの Wi-Fi でも使うときは、そこで［この Wi-Fi も家にする］を押す（一覧から外すこともできる）。

| 絵 | 中身 |
|---|---|
| [`phone-gate-pair.png`](./screenshots/phone-gate-pair.png) | Mac: QR コードと 4 けた |
| [`phone-gate-not-trusted.png`](./screenshots/phone-gate-not-trusted.png) | Mac: iPhone が証明書を信じなかったとき |
| [`phone-gate-door.png`](./screenshots/phone-gate-door.png) | Mac: 覚えた iPhone の一覧 |
| [`phone-gate-away.png`](./screenshots/phone-gate-away.png) | Mac: ほかの Wi-Fi で、自動で閉じたとき |
| [`phone-gate-shut.png`](./screenshots/phone-gate-shut.png) | Mac: 人間が閉じたとき |
| [`phone-gate-mistakes.png`](./screenshots/phone-gate-mistakes.png) | Mac: まちがいが続いて閉じたとき |
| [`phone-gate-paired.png`](./screenshots/phone-gate-paired.png) | iPhone: 覚えたあと |
| [`phone-gate-off.png`](./screenshots/phone-gate-off.png) | iPhone: 開いている途中で、入口が閉じたとき |
| [`phone-turns-list.png`](./screenshots/phone-turns-list.png) | iPhone: 人間の番の一覧 |
| [`phone-turns-ask.png`](./screenshots/phone-turns-ask.png) | iPhone: 質問に答える |
| [`phone-turns-look.png`](./screenshots/phone-turns-look.png) | iPhone: 画面を確かめる |

## 決まり

- QR コードは 1 台だけ・5 分だけ。読んだあとは、Mac で押すまで 5 分待つ。ちょうどの時刻は、もう使えない。新しい QR コードを出すと、前のものは使えない。
- 覚えた iPhone は 180 日使え、人間が開くたびに延びる。開いたままの自動の読み直しでは延びない。
- 1 台も覚えていないあいだは、QR コードを出しているあいだだけ iPhone の口が開く。
- 中継を起動し直す・Wi-Fi が替わる・入口を閉じる・Mac の名前が変わると、QR コードと待ちは取り消す。覚えた iPhone は残る。
- 家の Wi-Fi は、名前ではなく、ルーターの機械の番地（MAC）で見分ける。同じ名前のほかの Wi-Fi では開かない。5 秒ごとに確かめる。
- ［この Wi-Fi も家にする］は家に足すだけで、人間が閉じた・まちがいで閉じた入口は開かない。全部のスマホを忘れさせても、家は残る。
- **まちがい**が 10 分に 5 回になると閉じ、人間が［入口を開く］を押すまで開かない。端末をまたいで数え、正しく開いても 0 に戻さない。
  数えるのは、この Mac が出したことの無い QR コードと、QR コードを読んだことの無い鍵・合わない署名。忘れさせた iPhone・期限の切れた QR コードは数えない。
  わざとまちがえ続ける人がいれば入口は閉じる（守りを先にする）。そのあいだは GitHub で答える。
- もとの証明書は 5 年、Mac の証明書は 1 年。Mac の証明書は、切れる 30 日前に自動で作り直す（iPhone はそのまま）。
  もとの証明書は、切れる 30 日前・Mac の名前が変わったときに案内を出し、人間が［証明書を作り直す］を押したときだけ作り直す。
- ［忘れさせる］・［入口を閉じる］は、Mac のファイルに書けなくても、すぐ効く。「スマホの入口」に書けなかったことを出し、書けるまで中継がやり直す。
- iPhone を人間が使ったとき（自動の読み直しは除く）と、「スマホの入口」のページをさわったときは、モニターを「さわった」に数える。

### 閉じているわけと、先に出す順

わけがいくつもあるときは、上のものを 1 つだけ出す（`rules.js` の `gatePlan`。128 通りの組み合わせをテストで見ている）。

| 順 | わけ | 開くには |
|---|---|---|
| 1 | 人間が閉じた | ［入口を開く］。ほかの Wi-Fi で押しても覚えていて、家に戻ると効く |
| 2 | まちがいが続いた | ［入口を開く］ |
| 3 | 証明書が使えない | ［証明書を作り直す］ |
| 4 | Mac が Wi-Fi につながっていない | つなぐと自動で開く |
| 5 | ルーターを確かめられない | 確かめられると自動で開く |
| 6 | 家の Wi-Fi ではない | 家に戻ると自動で開く。または［この Wi-Fi も家にする］ |
| 7 | 1 台も覚えていない・家が 1 つも無い | ［スマホを足す］・［この Wi-Fi も家にする］ |

## 通す口

iPhone からモニターへ届けられるのは、`phone-gate/allow.js` の `DOORS` に書いたものだけ。**口・送る項目・返す項目の 3 つとも、書いてないものは通さない**ので、
モニターに口や項目が増えても、ここに足すまで iPhone からは使えない（`phone-gate-allow.test.js` が、モニターのソースから口を全部拾って確かめる）。

| 口 | 何のため | 返すもの |
|---|---|---|
| `GET /board` | 番の一覧・質問 | 番に要る項目だけ。EPIC の PR（`topicPr`）は、番号・様子・PR の版・コンフリクトの有無だけ。動作ログ・失敗の記録・autopilot の版・使用量・手元の場所は除く |
| `POST /answer` | 質問に答える・書きかけを写す | 結果。**ホストの作業の頼み（`assist.kind` が `host`）への答えは断る** |
| `GET /release-check/page` | 確認の画面 | ページの文字（JSON の中） |
| `GET /release-check/shot` | 確認の画面の絵 | png・jpeg・webp だけ（JSON の中） |
| `POST /release-check/draft` | 確認の書きかけ | 結果 |
| `POST /release-check/review` | 確認の結果を送る・［まだ出さない］ | 結果。画面からの送り方だけ（`results`・`source` をじかに書く形は断る） |

**足さないもの**: 割りこみ・停止・記録・autopilot を止める操作・優先度・マージやリリースを進める口（`/release-check/merge-check`・`/release-check/close` など）・
ホストの作業を認める答え。Approve とマージは GitHub で人間が行う。

iPhone のページからは、署名を付けて `POST /api/monitor` に `{door, query?, data?, use}` を送る。`door` は上の表の名前、`use` は人間が開いた・押したなら
`open`・`act`、自動の読み直し・送り直しなら `auto`。返事は `{state, status, data}`（`status`・`data` はモニターの返事。`state` が `ok` のときだけ）。

| `state` | いつ |
|---|---|
| `ok` | モニターが返事をした |
| `unknown` | 覚えていない。`wipe: true` が付いていれば、人間が忘れさせたので、iPhone の書きかけを消す（期限が切れただけなら付かない） |
| `not-allowed` | 一覧に無い口・項目 |
| `host-only` | ホストの作業の頼み。Mac の前で答える |
| `monitor-off` | モニターにつながらない・返事の形が違う |
| `retry` | 1 回だけの番号が古い。取り直して送る |

### 返事を待つ長さ

Mac が寝た・電波が弱いときは、つながりが切れたと分からないまま、返事だけが来ないことがある。iPhone のページは、待つ長さを決めて、過ぎたら「つながっていません」にする
（数は `phone-gate/web/phone.js` の先頭の 3 つの定数だけにある）。

| 待つもの | 長さ | 訳 |
|---|---|---|
| すぐ返るもの（1 回だけの番号・`GET /board`・開けるか） | 8 秒 | 家の中の通信で、GitHub を待たない。一覧は 10 秒ごとに読むので、長くても 18 秒ほどで分かる |
| Mac が GitHub を読み書きするもの（答え・確認の画面・絵・書きかけ） | 70 秒 | GitHub が遅いだけで「まだ送れていません」と出さない。中継がモニターを待つ 60 秒（`monitor-link.js`）より長くして、中継の返事を先に受け取る |
| 上の長く待つもののあいだ、中継に声をかける間 | 5 秒 | 中継の返事（8 秒まで）も来なければ、つながりが止まっているので、70 秒を待たずにやめる（長くても 13 秒ほど） |

確認の画面の絵は、2 枚ずつ読む（`desk.js` の `SHOTS_AT_ONCE`）。ブラウザは同じ相手に 6 本までしかつながないので、一度に頼むと声かけが順番待ちになり、電波が弱いだけで絵が欠ける。

待つのをやめた答えは、本当は届いていることがある。答えの番号は同じまま送り直すので、2 度は届かない（[`screens/phone.md`](./screens/phone.md) の「答えが届くまで」）。

### 口の足し方

1. 上の「足さないもの」に当たらないことを確かめる。
2. `allow.js` の `DOORS` に、口の名前と、送ってよい項目（`query`・`data`）を書く。返す項目を足すなら `ITEM`・`QUESTION`・`RESULT` などにも書く。
   **記録・合言葉・手元の場所・Mac の情報が混ざらないか**を、その口の返す中身を見て確かめる。
3. 上の表と、`phone-gate-allow.test.js` の名前の一覧を直す。通す場面と、断る場面のテストを足す。

中継は、自分の名前あてか（`Host`・`Origin`）と署名を確かめてから、モニターあての `Host`・`Origin`・合言葉を自分で付けて送る（`monitor-link.js`）。
iPhone から来た頭（ヘッダ）は渡さず、返事に合言葉が入っていれば返さない。モニターの守り（`http-guard.js`）は変えていない。

## 人間の番の画面

- **並びと数は、モニターの作業机と同じ関数で決める**（`deskModel`・`inboxModel`・`forYouModel`）。中継が、ホスト用の clone の `src/` にある関数を
  `/shared.js` にまとめて iPhone のページへ渡す（`turns.js` の `sharedScript`）。iPhone だけの数え方を作らない。
- 学び・タスク・止まっている worker の数に要る材料は、`GET /board` の `desk` で渡す（`src/away-io.js` の `deskInputs`）。中身の文・記録は入れない。
- 行の行き先は `turns.js` の `phoneRow` が `ask`（答える）・`look`（見る）・`link`（GitHub）・`mac`（Mac でします）の 4 つから決める。
  知らない種類の番は `mac` にする（押せるのに動かないボタンを出さないため）。
- 確認の画面は、モニターの中のものと同じページ・同じ窓の動き（`RELEASE_VIEW_CORE`）を使う。

### 確認の画面を入れる枠

確認の画面の中身はコンテナから来る。中継の `/view-frame.html` の枠に文字で渡し、枠の中で書きこむ。

| 守り | 中身 |
|---|---|
| 応答の頭の `sandbox`（`allow-same-origin` なし） | iPhone の鍵とは別のオリジンになり、鍵にも外側のページにも触れない。枠を直に開いても同じ |
| 応答の頭の CSP | 通信の口を 1 つも許さない。絵は `data:` だけ |
| 絵 | 枠が外側に頼み、外側が、いま開いている Issue の絵だけを取って文字で渡す |
| 書きこみ | 外側が、書きかけと答えの 2 つの口だけを選んで送る |

枠の中のスクリプトは、名前を外に残さない（関数で囲む）。残すと、書きこんだ中身の同じ名前とぶつかり、画面が出ない。

### 画面の足し方

1. 番の種類なら `turns.js` の `phoneRow` に行き先を足し、`phone-turns.test.js` に足す。一覧の下の欄なら `web/desk.js` の一覧の画面に足す。
2. 要る口を、上の「口の足し方」で足す。
3. 新しい行き先なら `web/desk.js` の `GO` に部品を足す。**動くものができるまで、ボタンも欄も置かない。**

## Mac で待つ口

| 口 | だれが使うか | いつ開くか |
|---|---|---|
| `127.0.0.1:8790`（http） | Mac のブラウザ。「スマホの入口」のページ | 中継が動いているあいだ |
| 家の中の番地の `8791`（https だけ） | iPhone | 家の Wi-Fi で、覚えた iPhone がいる、または QR コードを出しているあいだ。人間・まちがいで閉じたあいだは待たない |

暗号でない iPhone の口は無い。モニター（`127.0.0.1:8787`）など、ほかの口の開き方は変えていない。VPN・仮想マシンの番地では待たない。

## 守り

| だれが | 何をしようとするか | どこで止まるか |
|---|---|---|
| 同じ Wi-Fi の人 | 通信をのぞく・なりすます | https だけ。証明書は、この Mac の鍵でしか作れない |
| 同じ Wi-Fi の人 | 入口を開いてみる | 署名が無いので「覚えていない iPhone です」とだけ出る。通すものは一覧（`gate.js` の `PHONE_GET`・`phonePost` と、`allow.js`）に書いたものだけ。まちがいが続けば閉じる |
| 同じ Wi-Fi の人 | 前の通信をもう一度送る | 署名に 1 回だけの番号が入っていて、2 回めは通らない |
| QR コードを先に読んだ人 | 自分のスマホを覚えさせる | 1 台しか読めず、人間の iPhone に 4 けたが出ない。Mac で押さなければ覚えない |
| 乗っ取られたコンテナ | 共有の checkout のコードを書きかえて、中継を操る | 中継は、ホスト用の clone のコードだけを動かす |
| 乗っ取られたコンテナ | モニターのページから「スマホの入口」を操作する | 別のポート（別のオリジン）で、合言葉・`Origin`・`Host` を確かめる。枠に入れられず、開いた窓にも触れない |
| 乗っ取られたコンテナ | ブラウザを使わず、Mac の `8790` へじかにつなぐ | コンテナのネットワークは外へ出られない形（internal）で、ホストのどの口にも届かない（起動のたびに `bin/devcontainer-verify-egress` が確かめる）。**合言葉・`Origin`・`Host` は、ブラウザからの操作を止めるもので、じかにつなげる相手は止められない** |
| 乗っ取られたコンテナ | 鍵・証明書・一覧を読む | 置き場（`~/.config/smalruby-phone/`）をコンテナに渡していない |
| もとの証明書の鍵を盗んだ人 | ほかのサイトの、にせの証明書を作る | 名前の制限（`nameConstraints`）で、この Mac の名前のほかと、番地の証明書は信じられない |
| なくした iPhone を拾った人 | 開く | iPhone のロック。［忘れさせる］で、すぐ使えなくする。使えても、通す口は一覧のものだけ（止める・割りこむ・マージはできない） |

Mac の中で動くほかのプログラムは、信じてよいものとして扱う（「スマホの入口」のページを読める）。

### ページのコードを、どこから出すか

- iPhone のページ・Mac の「スマホの入口」は、どちらも中継（ホスト用の clone の `phone-gate/web/`）が出す。コンテナから来たものは、いつも JSON の中の文字として渡し、中継の名前のページとしては出さない。
- **モニターから来たものを通すときは、iPhone の鍵と同じオリジンで動かさない。** 同じオリジンのスクリプトは、鍵を取り出せなくても、署名をさせられる。
  別のオリジンにするか、`allow-same-origin` を付けない `sandbox` の枠に入れ、やりとりは中継のページが一覧で選ぶ。
- 覚えさせる操作（QR コードを出す・［この iPhone を覚える］）は、Mac の 127.0.0.1 の口だけにある。iPhone の口には無い。

## 置き場と、読み書きする所

`~/.config/smalruby-phone/`（フォルダ 0700・ファイル 0600）。リポジトリ・コンテナ・GitHub・記録には出さない。

| 状態 | 置き場 | 書く | 読む | いつ消える |
|---|---|---|---|---|
| もとの証明書・Mac の証明書（鍵も） | `certs.json` | 起動したとき・期限が近いとき・［証明書を作り直す］・はじめて信じた iPhone が来たとき（`seen`） | 中継 | 作り直すと置きかわる |
| 覚えた iPhone（公開鍵・覚えた日・最後に開いた時） | `devices.json` | Mac で［この iPhone を覚える］・人間が開いた / 使ったとき | 中継 | 180 日使わない・［忘れさせる］ |
| QR コードを読んだことのある鍵の番号と、忘れさせた印 | `devices.json` の `past` | iPhone が QR コードを読んだとき・［忘れさせる］・覚え直したとき（印を外す） | 中継（まちがいに数えない・書きかけを消してよいと伝える） | 200 件を超えた古いもの |
| 家の Wi-Fi（ルーターの機械の番地・足した日） | `door.json` の `homes` | はじめて覚えたとき・［この Wi-Fi も家にする］・［家から外す］ | 中継（Mac のページには、番地を出さない） | 人間が外したとき |
| 人間が閉じた時刻・まちがいで閉じた時刻 | `door.json` の `human`・`mistakes` | ［入口を閉じる］・まちがいが続いたとき | 中継・Mac のページ | ［入口を開く］だけ（2 つとも消える） |
| まちがいの時刻 | メモリだけ | まちがいのとき | 中継 | 10 分・［入口を開く］・起動し直す |
| モニターの合言葉 | メモリだけ | はじめて聞くとき・断られたとき（モニターの起動し直し） | 中継 | 起動し直す |
| QR コードの印に使う値 | `devices.json` の `secret` | はじめて起動したとき | 中継 | 消えない |
| 番の一覧（板の写し） | iPhone のページのメモリだけ（iPhone に保存しない） | 開いたとき・10 秒ごと・答えたあと | iPhone のページ | ページを閉じる・つながって、忘れさせたと分かったとき。つながらないあいだは、いつの様子かを付けて出したままにする |
| 質問の書きかけ・まだ送れていない答え | iPhone の Safari の localStorage（`autopilot:answer:<Issue>`） | 選ぶ・書くたびに | iPhone のページ | 届いたと分かったとき・［消す］・言葉が無くて、もう答えられないとき・忘れさせた iPhone が次につながったとき |
| 確認の画面の、まだ送れていない答え | 同じ（`autopilot:look:<Issue>`） | 選ぶ・書く・送るたびに | iPhone のページ | 同じ |
| 質問の答え・書きかけ | モニターの答えの置き場（`monitor-answers.json`。Mac で答えたときと同じ） | `POST /answer` | daemon・モニター・iPhone | Mac で答えたときと同じ |
| 届いた答えの番号と、質問の回 | `monitor-answers-delivered.json` | 答えが届いたとき | daemon（2 度届けない）・iPhone と Mac（届いたと分かる） | 30 日（設定 `answers.keepDeliveredDays`）。言葉は入れない |
| 確認の書きかけ | モニターの書きかけの置き場（Mac と同じもの） | `POST /release-check/draft` | 確認の画面（Mac・iPhone） | Mac で書いたときと同じ |
| QR コード・読んだ iPhone・4 けた | メモリだけ | ［スマホを足す］・iPhone が読んだとき | 中継 | 5 分・やめる・新しい QR コード・Wi-Fi が替わる・入口を閉じる・起動し直す |
| 使った 1 回だけの番号 | メモリだけ | 署名が合ったとき | 中継 | 1 分 |
| 証明書を信じたか（最後に来た iPhone） | メモリだけ | iPhone が来たとき | Mac のページ | 起動し直す |
| iPhone の鍵（取り出せない） | iPhone の Safari の IndexedDB | はじめて QR コードを読んだとき | iPhone のページ | Safari のデータを消したとき |

ファイルがこわれていると、中継は起動しない（空のものとして始めて、覚えた iPhone を消さないため）。記録は
`~/.config/smalruby-devcontainer/state/devc-phone-*.log`。できごとだけを書き、QR コードの文字・4 けた・番地・Mac の名前は書かない。

## 設定

`~/.config/smalruby-phone/settings.json`（無ければ既定）。変えたら `bin/devc phone` で起動し直す。

| 名前 | 既定 | 中身 |
|---|---|---|
| `qrMinutes` | 5 | QR コードが使える分 |
| `approveMinutes` | 5 | 読んでから、Mac で押すまで待つ分 |
| `rememberDays` | 180 | 覚えている日数 |
| `rootWarnDays` | 30 | もとの証明書が切れる何日前から案内するか |
| `mistakeMinutes` | 10 | まちがいを数える分 |
| `askAgainMinutes` | 10 | 書いてからこれより長くたった答えは、自動で送り直す前に、送ってよいかを聞く |
| `adminPort`・`gatePort` | 8790・8791 | 待つポート。`adminPort` を変えると、モニターの［スマホの入口］のリンク（8790）は合わなくなる |
| `monitorPort` | 8787 | モニターのポート |

中継は、Mac のスリープ・電源・ファイアウォールの設定を変えない。

## 証明書を、openssl のコマンドを使わずに作る理由

Mac に初めからある `openssl` は LibreSSL で、コンテナの OpenSSL とは別のもの。入れられる項目と既定がちがうので、コンテナで通っても Mac で通るとは
言えない。Node の標準の `crypto` だけで作れば、どちらでも同じ形になり、コンテナのテスト（`openssl verify -x509_strict` と、本物の TLS）の結果を
Mac でも使える。鍵を一時ファイルに出さずに済む。

## 確かめ方

```bash
cd tools/autopilot && node --test test/phone-*.test.js   # 決まり・証明書・署名・QR コード・中継・bin/devc
node tools/playwright-verify/verify-phone-gate.mjs <撮った画面を置くフォルダ>   # コンテナのブラウザで終わりまで通す
node tools/playwright-verify/verify-phone-turns.mjs <撮った画面を置くフォルダ>   # 番の一覧・質問・画面を確かめる（幅 390）
```

## 主要ファイル

| ファイル | 中身 |
|---|---|
| `tools/autopilot/phone-gate/main.js` | 起動（`bin/devc` が動かす） |
| `tools/autopilot/phone-gate/gate.js` | 2 つの口と、通すものの一覧 |
| `tools/autopilot/phone-gate/rules.js` | 決まりの純粋関数（時刻・1 台だけ・入口を開けるか・まちがい・ルーターの番地・証明書の作り直し） |
| `tools/autopilot/phone-gate/allow.js` | モニターへ通す口・項目の一覧の純粋関数 |
| `tools/autopilot/phone-gate/monitor-link.js` | モニターへの通信（名前と合言葉を付ける） |
| `tools/autopilot/src/monitor-phone.js` | モニターの［スマホの入口］と、なくしたときの手順 |
| `tools/autopilot/phone-gate/signed.js` | iPhone の署名と、1 回だけの番号 |
| `tools/autopilot/phone-gate/x509.js`・`qr.js` | 証明書・QR コードを作る（依存なし） |
| `tools/autopilot/phone-gate/store.js` | 置き場 |
| `tools/autopilot/phone-gate/turns.js` | 人間の番の一覧・行き先・答えの純粋関数と、`/shared.js` |
| `tools/autopilot/phone-gate/web/` | Mac のページ（`admin.*`）・iPhone のページ（`phone.*`）・番の画面（`desk.js`）・確認の画面の枠（`view-frame.html`） |

## License

このドキュメントは MIT License（`tools/autopilot/LICENSE`）。
