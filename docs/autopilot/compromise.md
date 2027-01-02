# autopilot — 乗っ取られる前提の設計と、毎日の見張り

> **🆕 Smalruby 独自** — 開発運用のために作られた仕組み。upstream（Scratch Foundation）には存在しない。

autopilot は公開リポジトリの文を読んで動くので、**動いているコンテナは乗っ取られる**ものとして設計する。
取られると、autopilot のコードも、その中の確かめも書きかえられる。頼るのは**外の守り**（GitHub の設定・プロキシ・ホスト・人間）で、
中の確かめは足しの守りにする。コンテナとホストの役割と、取られたときの事後対応の正は `.claude/rules/host-handoff.md`。

## 入口: 外の人の文を worker に読ませない

乗っ取りは、外の人が書いた Issue・PR・コメントを worker が読むところから始まる。当たったら見せずに止め、ホストに渡す
（[`outside-text.md`](./outside-text.md)）。

## 任せてよいかの決め方

**取られていても外で止まるなら任せる。止まらないなら人間が行う。**

| 扱い | 作業 |
|---|---|
| 任せる | 公開の情報を調べて原稿・画像・表を作る / 人間が指定したタスクを時間どおりにくり返す / 人間が始めた EPIC の実装と topic へのマージ / 見つけた不具合の Issue を作って PR まで進める / stg とプレビューで試す |
| 人間が認めてから | 新しいタスクを始める・文や予定を変える / ホストへの頼み / develop へのマージ / 守りの設定（CI・プロキシ・権限・AI への決まり）を変える PR。ほかの変更と混ぜず、別の PR にする |
| させない | タスクを自分で作り、自分でゴーサインを出す / X への投稿・社外への連絡 / 生徒の情報・試験・本番のデータを扱う / 管理者・AWS・人間の鍵を持つ |

タスクの Issue は、AI が下書きを見せ、人間が認めたものを、ホストの AI が人間の名義で作る（コンテナの AI は作らない）。
動かす条件は [`learnings-and-tasks.md`](./learnings-and-tasks.md) の「人間の名義だけで動く」。

## worker を人間のメモリに触れさせない

メモリ（`~/.claude/projects/*/memory/`）を書きかえられると、次に読む人間のセッションまで操られる。
**ホストのメモリは、コンテナに置かない。** コンテナのメモリは専用の named volume で、ホストで書ける bind は `/app` だけ
（起動のたびに `bin/devcontainer-verify-egress` が外から確かめる）。公開しない情報は、コンテナのメモリに書かない。

コンテナ専用のメモリにも、worker は触れさせない。worker の起動のたびに、目次を読み込まず（`autoMemoryEnabled: false`）、読み書きを拒否する（`src/worker-memory.js`。開発者の
`settings.json` では緩められない）。worker に要る知識は、メモリではなく、手順書か docs に書く。

**これは足しの守りで、越えられる。** worker は root で動き、人間のセッションと同じコンテナにいる。`Read` や Bash の `cat`・`ls` は
止まるが、`node` で開くと読める（実測）。そのため、コンテナのメモリは worker に書きかえられうるものとして扱う（メモリを通して
操られるのはコンテナの中のセッションまでで、ホストの Claude は読まない）。これも確かに止めるには、worker を別の利用者・別のコンテナで動かす。

## コンテナからホストへの道を作らない

信頼の順は **ホスト ＞ コンテナ ＝ worker**。同じ段どうし（worker と worker）のやりとりはよいが、コンテナからホストへは指示書だけにする。

| 道 | どう無くしたか |
|---|---|
| ホストの Claude のメモリ | コンテナ専用の volume に分けた（上の節） |
| ホストの Claude のセッションへのメッセージ | コンテナの Claude から、送る道具を外した（`.devcontainer/claude-managed-settings.json`。コンテナからは変えられない） |
| ホストの Chrome | トンネルも MCP の登録も作らない。コンテナでは headless でできるところまで確かめ、残りはホストの AI のセッションに引き継ぐ |

ホストで動く「スマホの入口」の中継は、ホスト用の clone のコードだけを動かし、コンテナへ口を出さない（中継からモニターへ聞きに行くだけ）。Mac の中だけの口（`127.0.0.1:8790`）は、コンテナのネットワークがホストに届かないことで守る（[`phone-gate.md`](./phone-gate.md)）。

人間が別の端末から指示する Remote Control は残す。どれも、起動のたびに `bin/devcontainer-verify-egress` が外から確かめる
（Chrome は、ホストの 80 と 8931 のポートに届かないこと。ほかのポートは試していない）。操られた worker が、道具を使わずに Claude のログインを直接使う道は残る。

## 毎日の見張り

GitHub Actions の `autopilot-watch`（`.github/workflows/autopilot-watch.yml`）が毎日 1 回（6:40 JST ごろ。GitHub が遅らせることがある）、
Bot のふだんと違う動きを探す。コンテナの外で、develop のコードとして動くので、コンテナや Bot からは中身を変えられない。
見つけても何も直さず、Issue で人間に知らせる。

| 見るもの | 知らせるとき |
|---|---|
| タスクの Issue（開いていて、本文の行頭に `autopilot-task-…:` があるもの） | 作った人・本文を最後に書いた人・🙋 を外した人が、一覧の人間（`HUMANS`）でない |
| develop に入った commit | 人間がマージも Approve もしていない |
| develop のルールセット | 承認の必須・force push の禁止などがゆるんだ |
| 守りの workflow（`GUARD_WORKFLOWS`） | 無くなった・止められた |
| Bot が 24 時間に作った Issue・PR・コメントの数 | ふだんの忙しい日の 2 倍ほどの上限（`DAILY_LIMITS`）を超えた |

- 守りの設定のファイル（CI・プロキシ・`.claude/`・Bot の道具など）の変更は、人間が Approve したものなので知らせにはせず、
  実行の要約に一覧で出す。
- 知らせは、題が `[autopilot-watch]` で始まる Issue（🙋・担当つき。開いているものがあればコメントを足す）。
  見つけたものはメンションつきのコメントにも書く。担当を付けて作っただけでは、メールに「割り当てられた」としか出ないため。
  見張りが最後まで動かなかったときも、別の題で知らせる。
- 毎回、前に見終えた回の 2 時間前から見る（長くても 14 日）。抜けた日や失敗した日の分も、次の回が見る。
- 手で確かめるとき: ホスト用の clone で `node scripts/autopilot-watch/autopilot-watch.mjs`（読むだけ。知らせは出さない）。
- 開発者が増えたら `HUMANS` に、忙しさが変わったら `DAILY_LIMITS` に手を入れる。

### 知らせが来たら

1. 心当たりがあるかを確かめる（自分やほかの開発者がしたことか）。
2. 無ければ、`bin/devc stop` でコンテナを止め、`.claude/rules/host-handoff.md` の「取られたときの事後対応」を行う。

### 見張りの限り

- **Bot は Actions の書きこみの権限を持つので、見張りの workflow を止めることはできる。** 知らせの Issue を閉じる・書きかえることもできる。
  そのため、鍵を取り替えるとき（`/rotate-credentials`）に、見張りが動きつづけているかを人間の側から確かめる。
- topic ブランチの中身・Issue の文・コメントの中身は見ない。topic の中身は、develop へ入れる前に人間が見る。
- 気づくのは最大で 1 日ほどあと。止める仕組みではなく、気づく仕組み。

## 定期の作り直し

取られていても気づかないことがあるので、**90 日ごとの鍵の取り替えのときに、コンテナを作り直す**（`bin/devc down` → `bin/devc up`）。
コンテナの中（`/root` など）に仕込まれたものは、これで消える。

残るものもある。共有の checkout（`/app`）と、named volume（Claude のメモリの `claude_project`・`node_modules`・`~/.npm`・`~/.cache`）は消えない。
乗っ取りを疑うときは、作り直すだけで済ませず、これらも疑う。メモリの volume は消す（手順は `.claude/rules/host-handoff.md`）。

## 主要ファイル

| ファイル | 中身 |
|---|---|
| `tools/autopilot/src/worker-memory.js` | worker を人間のメモリに触れさせない起動設定 |
| `.github/workflows/autopilot-watch.yml` | 毎日の起動・PR でのテストと試し流し |
| `scripts/autopilot-watch/autopilot-watch.mjs` | 見張りの判断と GitHub の読み取り・知らせ |
| `scripts/autopilot-watch/autopilot-watch.test.mjs` | 判断のテスト（`node --test`） |

## License

このドキュメントは MIT License（`tools/autopilot/LICENSE`）。
