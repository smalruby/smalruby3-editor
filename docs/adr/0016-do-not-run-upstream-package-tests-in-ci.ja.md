# Do not run the tests of the packages that come from upstream as they are

- Status: accepted（見直して、あとで流すことにした。下の「見直し」）
- Deciders: 人間（メンテナー）
- Date: 2027-01-02
- Upstream: .github/workflows/test-packages.yml

Sorry, this is written in Japanese.

# upstream のまま使うパッケージのテストを、CI で流さない

`packages/` のうち次の 4 つは、テストがあるのに CI で流れていない。見落としに見えるので、そう決めた理由を残す。

| パッケージ | upstream | 中身の違い（最後に取りこんだ `352a334b4a` と比べた） |
|---|---|---|
| `scratch-render` | あり（13.7.2） | `src` は、読み込む部品の名前（`@scratch/` → `@smalruby/`）の 1 行だけ |
| `scratch-svg-renderer` | あり（13.7.2） | `src`・`test` とも同じ |
| `task-herder` | あり（13.7.2） | `src`・`test` とも同じ |
| `scratch-media-lib-scripts` | あり（13.7.2） | `src`・`test` とも同じ |

upstream は、変えたパッケージのテストを自分の CI（`test-packages.yml`）で流している。

## 判断基準や制限

* CI の時間と、落ちたときに調べる手間を増やさない。
* スモウルビーで変えた所は、確かめる。

## 選択肢

* 流さない（upstream で確かめ済みとして使う）
* 流す

## 決定

選択したのは「流さない」。なぜなら、upstream でテスト済みのものを、そのまま持ってきているため。

## 見直し（2027-01-02）

人間が見直し、**テストを流すほうがよい**とした。node のバージョンアップなどを、スモウルビーが upstream と別に進めると決めたため。中身が同じでも、
動かす土台が違えば、upstream のテストの合格はスモウルビーでの合格にならない。流すようにする変更は、あとで小さなタスクとして行う。それまでは流さないまま。

この見直しのときに、すでに upstream と違っている所が 3 つ見つかった。どれも、いまの CI では確かめていない。

| 違い | スモウルビー | upstream |
|---|---|---|
| node | 24.22.1 | 24.15.0 |
| `scratch-render` の `hull.js`（脆弱性をさけるために固定した） | 0.2.1 | 0.2.10 |
| `scratch-svg-renderer` の `jsdom`（テストで使う） | 30.1.3 | 13.2.0 |

`scratch-render/test/unit/HullTests.js` は、`hull.js` を固定したときにスモウルビーが足したテストで、これも流れていない。

### 結果

* 流すようにしたら、この ADR の Status を「superseded」にし、`- Upstream:` の行の扱いを見直す（upstream と同じ方針に戻るため）。
* upstream を取りこむときは、`test-packages.yml` を取りこまないのは意図したもの。流し方は `ci-cd.yml` に書く。
