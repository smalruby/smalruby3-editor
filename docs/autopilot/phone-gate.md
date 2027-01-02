# autopilot — スマホの入口（家の中の iPhone から開く）

> **🆕 Smalruby 独自** — 開発運用のために作られた仕組み。upstream（Scratch Foundation）には存在しない。

Mac の前を離れて家の中にいるとき、iPhone で autopilot を使うための入口。Mac で動く小さな中継（`tools/autopilot/phone-gate/`）が、
覚えさせた iPhone だけを、暗号の通信（https）で見分ける。

**いまできるのは、iPhone を覚えさせて見分けるところまで。** モニターの画面・データは、まだ 1 つも通さない。

## スマホの画面では、パスワードや秘密の値を聞かない

聞かれたら、にせものと考えて、何も書かずに閉じる。知らせの中のリンクからは開かず、自分のブックマークから開く。

## 使い方（Mac で行う）

1. ホスト用の clone で `bin/devc up` を実行すると、中継も一緒に動く（中継だけなら `bin/devc phone`。使わないなら `DEVC_PHONE=off`）。
2. Mac のブラウザで `http://localhost:8790/`（「スマホの入口」）を開く。
3. はじめての iPhone は、先に証明書を入れる。ページの［証明書を保存する］→ Finder から AirDrop で送る → iPhone の［設定］でインストール →
   ［設定］→［一般］→［情報］→［証明書信頼設定］を**入**にする。入れただけでは、つながらない。
4. ［スマホを足す］を押し、出た QR コードを iPhone のカメラで読む（1 台だけ・5 分だけ）。
5. iPhone と Mac に同じ 4 けたが出たら、Mac で［この iPhone を覚える］を押す。違っていたら［やめる］を押す。
6. iPhone に「この iPhone を覚えました」と出たら、そのページをブックマークする。

| 絵 | 中身 |
|---|---|
| [`phone-gate-pair.png`](./screenshots/phone-gate-pair.png) | Mac: QR コードと 4 けた |
| [`phone-gate-not-trusted.png`](./screenshots/phone-gate-not-trusted.png) | Mac: iPhone が証明書を信じなかったとき |
| [`phone-gate-door.png`](./screenshots/phone-gate-door.png) | Mac: 覚えた iPhone の一覧 |
| [`phone-gate-paired.png`](./screenshots/phone-gate-paired.png) | iPhone: 覚えたあと |

## 決まり

- QR コードは 1 台だけ・5 分だけ。読んだあとは、Mac で押すまで 5 分待つ。ちょうどの時刻は、もう使えない。新しい QR コードを出すと、前のものは使えない。
- 覚えた iPhone は 180 日使え、人間が開くたびに延びる。開いたままの自動の読み直しでは延びない。
- 1 台も覚えていないあいだは、QR コードを出しているあいだだけ iPhone の口が開く。
- 中継を起動し直す・Wi-Fi の番地が替わる・Mac の名前が変わると、QR コードと待ちは取り消す。覚えた iPhone は残る。
- もとの証明書は 5 年、Mac の証明書は 1 年。Mac の証明書は、切れる 30 日前に自動で作り直す（iPhone はそのまま）。
  もとの証明書は、切れる 30 日前・Mac の名前が変わったときに案内を出し、人間が［証明書を作り直す］を押したときだけ作り直す。

## Mac で待つ口

| 口 | だれが使うか | いつ開くか |
|---|---|---|
| `127.0.0.1:8790`（http） | Mac のブラウザ。「スマホの入口」のページ | 中継が動いているあいだ |
| 家の中の番地の `8791`（https だけ） | iPhone | 覚えた iPhone がいる、または QR コードを出しているあいだ |

暗号でない iPhone の口は無い。モニター（`127.0.0.1:8787`）など、ほかの口の開き方は変えていない。VPN・仮想マシンの番地では待たない。

## 守り

| だれが | 何をしようとするか | どこで止まるか |
|---|---|---|
| 同じ Wi-Fi の人 | 通信をのぞく・なりすます | https だけ。証明書は、この Mac の鍵でしか作れない |
| 同じ Wi-Fi の人 | 入口を開いてみる | 署名が無いので「覚えていない iPhone です」とだけ出る。通すものは一覧（`gate.js` の `PHONE_GET`・`phonePost`）に書いたものだけ |
| 同じ Wi-Fi の人 | 前の通信をもう一度送る | 署名に 1 回だけの番号が入っていて、2 回めは通らない |
| QR コードを先に読んだ人 | 自分のスマホを覚えさせる | 1 台しか読めず、人間の iPhone に 4 けたが出ない。Mac で押さなければ覚えない |
| 乗っ取られたコンテナ | 共有の checkout のコードを書きかえて、中継を操る | 中継は、ホスト用の clone のコードだけを動かす |
| 乗っ取られたコンテナ | モニターのページから「スマホの入口」を操作する | 別のポート（別のオリジン）で、合言葉・`Origin`・`Host` を確かめる。枠に入れられず、開いた窓にも触れない |
| 乗っ取られたコンテナ | ブラウザを使わず、Mac の `8790` へじかにつなぐ | コンテナのネットワークは外へ出られない形（internal）で、ホストのどの口にも届かない（起動のたびに `bin/devcontainer-verify-egress` が確かめる）。**合言葉・`Origin`・`Host` は、ブラウザからの操作を止めるもので、じかにつなげる相手は止められない** |
| 乗っ取られたコンテナ | 鍵・証明書・一覧を読む | 置き場（`~/.config/smalruby-phone/`）をコンテナに渡していない |
| もとの証明書の鍵を盗んだ人 | ほかのサイトの、にせの証明書を作る | 名前の制限（`nameConstraints`）で、この Mac の名前のほかと、番地の証明書は信じられない |
| なくした iPhone を拾った人 | 開く | iPhone のロック。いま見えるものは「覚えてあります」だけ。［忘れさせる］は、モニターの画面を通す前に入れる |

Mac の中で動くほかのプログラムは、信じてよいものとして扱う（「スマホの入口」のページを読める）。

### ページのコードを、どこから出すか

- iPhone のページ・Mac の「スマホの入口」は、どちらも中継（ホスト用の clone の `phone-gate/web/`）が出す。コンテナから来るものは、いまは 1 つも無い。
- **モニターから来たものを通すときは、iPhone の鍵と同じオリジンで動かさない。** 同じオリジンのスクリプトは、鍵を取り出せなくても、署名をさせられる。
  別のオリジンにするか、`allow-same-origin` を付けない `sandbox` の枠に入れ、やりとりは中継のページが一覧で選ぶ。
- 覚えさせる操作（QR コードを出す・［この iPhone を覚える］）は、Mac の 127.0.0.1 の口だけにある。iPhone の口には無い。

## 置き場と、読み書きする所

`~/.config/smalruby-phone/`（フォルダ 0700・ファイル 0600）。リポジトリ・コンテナ・GitHub・記録には出さない。

| 状態 | 置き場 | 書く | 読む | いつ消える |
|---|---|---|---|---|
| もとの証明書・Mac の証明書（鍵も） | `certs.json` | 起動したとき・期限が近いとき・［証明書を作り直す］・はじめて信じた iPhone が来たとき（`seen`） | 中継 | 作り直すと置きかわる |
| 覚えた iPhone（公開鍵・覚えた日・最後に開いた時） | `devices.json` | Mac で［この iPhone を覚える］・人間が開いたとき | 中継 | 180 日使わない |
| QR コードの印に使う値 | `devices.json` の `secret` | はじめて起動したとき | 中継 | 消えない |
| QR コード・読んだ iPhone・4 けた | メモリだけ | ［スマホを足す］・iPhone が読んだとき | 中継 | 5 分・やめる・新しい QR コード・番地が替わる・起動し直す |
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
| `adminPort`・`gatePort` | 8790・8791 | 待つポート |

中継は、Mac のスリープ・電源・ファイアウォールの設定を変えない。

## 証明書を、openssl のコマンドを使わずに作る理由

Mac に初めからある `openssl` は LibreSSL で、コンテナの OpenSSL とは別のもの。入れられる項目と既定がちがうので、コンテナで通っても Mac で通るとは
言えない。Node の標準の `crypto` だけで作れば、どちらでも同じ形になり、コンテナのテスト（`openssl verify -x509_strict` と、本物の TLS）の結果を
Mac でも使える。鍵を一時ファイルに出さずに済む。

## 確かめ方

```bash
cd tools/autopilot && node --test test/phone-gate-*.test.js   # 決まり・証明書・署名・QR コード・中継・bin/devc
node tools/playwright-verify/verify-phone-gate.mjs <撮った画面を置くフォルダ>   # コンテナのブラウザで終わりまで通す
```

## 主要ファイル

| ファイル | 中身 |
|---|---|
| `tools/autopilot/phone-gate/main.js` | 起動（`bin/devc` が動かす） |
| `tools/autopilot/phone-gate/gate.js` | 2 つの口と、通すものの一覧 |
| `tools/autopilot/phone-gate/rules.js` | 決まりの純粋関数（時刻・1 台だけ・入口を開けるか・証明書の作り直し） |
| `tools/autopilot/phone-gate/signed.js` | iPhone の署名と、1 回だけの番号 |
| `tools/autopilot/phone-gate/x509.js`・`qr.js` | 証明書・QR コードを作る（依存なし） |
| `tools/autopilot/phone-gate/store.js` | 置き場 |
| `tools/autopilot/phone-gate/web/` | Mac のページ（`admin.*`）と iPhone のページ（`phone.*`） |

## License

このドキュメントは MIT License（`tools/autopilot/LICENSE`）。
