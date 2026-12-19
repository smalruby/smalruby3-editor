# Read the repository traffic with a read-only fine-grained PAT that expires in a year

- User Story: smalruby/smalruby3-editor#3722
- Status: accepted
- Deciders: takaokouji
- Date: 2026-12-16

Sorry, this is written in Japanese.

# リポジトリの訪問の数を、1 年で切れる読むだけの fine-grained PAT で読む

star を増やす取り組みの前後を比べるため、smalruby3-editor の star と訪問（views・clones・参照元・よく見られるページ）を
毎日記録する（`docs/repo-stats/README.md`）。訪問の数を返す GitHub の traffic の API は、直近の 14 日分しか返さず、
**Administration: read** の権限を要る。

- `GITHUB_TOKEN` は Administration の権限を持てない。
- Bot（GitHub App）にも Administration の権限を付けていない。付けると、Bot の鍵が取られたときに届く範囲が、
  リポジトリの設定まで広がる（Bot の鍵はコンテナから読めるので、取られる前提で扱っている・`.claude/rules/host-handoff.md`）。

そのため、traffic を読むためだけのトークンを、別に用意する必要があった。あわせて、そのトークンの期限を決めた。

## 判断基準や制限

* 届く範囲を、smalruby3-editor の traffic を読むことに、できるだけ近づける。
* コンテナ（autopilot の worker）から読める場所に置かない。
* 期限が切れたときの損と、漏れたときの損を比べる。
  * 切れたとき: star はそのまま記録され、workflow が失敗して知らせの Issue ができる。traffic は 14 日分さかのぼれるので、
    14 日以内に作り直せば記録は抜けない。GitHub も期限の 7 日前にメールで知らせる。損は小さく、しかも目に見える。
  * 漏れたとき: 書きこみはできない。読めるのは traffic とリポジトリの設定（ルールセット・ブランチの保護・共同作業者など）で、
    守りの穴を探す手がかりになる。読むだけのトークンは使われても何も変わらないので、**漏れても気づきにくい**。

## 選択肢

* A: Bot（GitHub App）に Administration: read を足す
* B: 人間の fine-grained PAT（smalruby3-editor だけ・Administration: Read-only だけ）を Actions の secret に置き、期限を付けない
* C: B と同じトークンに、1 年の期限を付ける
* D: B と同じトークンに、90 日の期限を付ける（コンテナの読むだけの PAT と Bot の鍵の取り替えにそろえる）

## 決定

**採用:** C（1 年の期限の fine-grained PAT。Actions の secret `REPO_STATS_TOKEN`）

* B（期限なし）は、「secret が漏れるのは、すでに乗っ取られているとき。乗っ取りが分かったら作り直せばよい」という考えで、
  最後まで迷った。退けた理由は、読むだけのトークンは漏れても気づく手がかりがほとんど無く、「分かったら」が成り立たないこと。
  期限は「気づかなかったときに使われ続ける長さの上限」になり、その代わりになるものが無い。期限を付けたときの損は上のとおり小さい。
  また、secret が漏れる道は乗っ取りだけではない（作って貼るまでの人間の手元、workflow の書きかえ、ログへの出しかた）。
* D（90 日）は、届く範囲が読むだけで狭いので、取り替えの手間に見合わない。
* A は、Bot の鍵が取られたときの被害を、すべてのリポジトリの設定を読むところまで広げるので採らない。

### 今後の運用

* トークンの名前は `smalruby3-editor repo-stats`。説明に、使う場所（repo-stats の workflow・secret `REPO_STATS_TOKEN`）と、
  作り直しの手順の場所（`docs/repo-stats/README.md` の「トークン」）を書く。何年かたっても、何のトークンか分かるようにする。
* 期限は 1 年（2026-12-16 に作った）。GitHub の期限の知らせのメールか、workflow の失敗の Issue
  （「[repo-stats] star と訪問の記録に失敗した」）を見たら、**14 日以内に**同じ権限で作り直し、
  `bin/gh-admin secret set REPO_STATS_TOKEN` で入れ替える。作り直したら、古いトークンを消す。
* autopilot の期限の見張り（`credential-expiry`）には入れない。値はホストと GitHub の secret にだけあり、コンテナからは期限を読めないため。
  上の 2 つの知らせで足りる。
* 乗っ取り・漏れを疑ったときは、ほかの鍵と一緒に、このトークンも消して作り直す（`.claude/rules/host-handoff.md` の「取られたときの事後対応」）。
* 権限を足さない。traffic のほかのものを読む必要ができたら、別のトークンにするか、この ADR を見直す。

## 各選択肢の良い点と悪い点

### A: Bot に Administration: read を足す

* `+` トークンが 1 つ減り、期限の管理も要らない（Bot のトークンは 1 時間ごとに作られる）。
* `-` Bot の鍵はコンテナから読めるので、取られたときに、App を入れたすべてのリポジトリの設定が読まれる。
* `-` Bot の権限が、記録のためだけに広がる。

### B: 期限なしの PAT

* `+` 切れて止まることがなく、作り直しの手間が無い。
* `+` 届く範囲が狭く、漏れても致命的ではない。
* `-` 漏れても気づきにくく、気づかなければずっと使われる。
* `-` 何のトークンか忘れられやすい。持ち主のアカウントが組織を離れた日に、黙って止まる。

### C: 1 年の期限の PAT

* `+` 気づかなかったときの被害を、最長 1 年で止める。
* `+` 切れたときは、メールと失敗の Issue で分かり、14 日の猶予のあいだに作り直せば記録は抜けない。
* `-` 年に 1 回、人間が作り直す。

### D: 90 日の期限の PAT

* `+` 気づかなかったときの被害が、さらに短くなる。
* `+` ほかの取り替えと同じ日にまとめられる。
* `-` 読むだけで届く範囲が狭いトークンにしては、取り替えが多い。
