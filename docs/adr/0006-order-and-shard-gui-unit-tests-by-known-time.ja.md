# Order and shard the scratch-gui unit tests by their known time on CI

- User Story: smalruby/smalruby3-editor#3407
- Status: accepted
- Deciders: takaokouji
- Date: 2026-12-11
- Upstream: `packages/scratch-gui/package.json`（`test:unit` の script に `--testSequencer` を足す）

Sorry, this is written in Japanese.

# scratch-gui の unit テストは、CI で測った時間で並べ、時間で shard に分ける

upstream（scratch-editor）の `test:unit` は、jest の既定の sequencer で全ファイルを 1 回で流す。CI には jest の
実行時間の記録（キャッシュ）が無いので、既定の sequencer はファイルの大きさの順に配る。

Smalruby のレッスンの判定のテスト（`test/unit/lib/lessons/challenge-goals-*`）は、どの locale でも VM を動かすので、
1 本で 30〜160 秒かかる。中身は `test/helpers/` にあり、ファイル自体は数行しかない。そのため既定の順では最後に回り、
ほかのワーカーが終わったあとも 1 つのワーカーが数分走り続けた。PR の CI の待ち時間は unit-test-gui の 14〜20 分で決まっていた。

## 判断基準や制限

* PR の CI 全体を 5 分前後にしたい。公開リポジトリの Actions は無料なので、ジョブを増やす費用は気にしなくてよい。
* テストの中身・件数は変えない。
* ローカルの `npm run test:unit`（全体を 1 回で流す）はこれまでどおり動くこと。
* upstream のファイルの変更は小さくしたい。

## 選択肢

* A: 既定の sequencer のまま、`--shard` で分ける。
* B: jest のキャッシュ（実行時間の記録）を actions/cache で残す。
* C: Smalruby の sequencer（`test/jest-sequencer.js`）で、CI で測った時間（`SLOW_TESTS`）を重みにして並べ、shard にも分ける。

## 決定

**採用:** C

* `--shard` の既定はパスのハッシュで分けるので、重いファイルが 1 つの shard に固まることがある。C は重みの合計がそろうように分ける（重い順に、いちばん軽い shard へ入れる）。
* B はキャッシュが外れたとき（キーが変わったとき・初めてのブランチ）に効かない。C は記録が無くても毎回同じに分かれる。
* sequencer の指定は `test:unit` の script だけに入れ、`jest` の設定（integration にも効く）には入れない。integration は既定の `--shard` のまま。
* 今後の課題: `SLOW_TESTS` は手で直す。CI の unit-test-gui のログで 5 秒を超えたファイル（`(N s)` の付いたもの）を足す。
  まだ載っていない `challenge-goals-*` は 30 秒とみなす。

## 各選択肢の良い点と悪い点

### A: 既定の sequencer と `--shard`

* `+` upstream のファイルを変えない。
* `-` 重いファイルの分かれ方が運しだいで、重いファイルが最後に回る問題も残る。

### B: jest のキャッシュを残す

* `+` 時間の記録が自動で新しくなる。
* `-` キャッシュが外れると、もとの遅さに戻る。`--shard` の分け方には使われない。

### C: 時間を重みにした sequencer

* `+` 毎回同じに、重さがそろうように分かれる。重いファイルが先に走る。
* `-` `SLOW_TESTS` を手で直す必要がある。
