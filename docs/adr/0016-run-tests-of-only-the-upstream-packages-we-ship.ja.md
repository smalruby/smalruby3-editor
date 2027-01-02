# Run the unit tests of only the upstream packages that we ship

- Status: accepted
- Deciders: 人間（メンテナー）
- Date: 2027-01-02
- Upstream: .github/workflows/test-packages.yml

Sorry, this is written in Japanese.

# upstream のまま使うパッケージは、製品に入る 2 つだけ、単体テストを CI で流す

`packages/` のうち次の 4 つは、upstream のものをほぼそのまま使っている。テストがあるのに CI で流していなかった。
upstream は、変えたパッケージのテストを自分の CI（`test-packages.yml`）で流している。

| パッケージ | 中身の違い（最後に取りこんだ `352a334b4a` と比べた） | 製品で使うか |
|---|---|---|
| `scratch-render` | `src` は、読み込む部品の名前（`@scratch/` → `@smalruby/`）の 1 行だけ | 使う（ステージの描画） |
| `scratch-svg-renderer` | `src`・`test` とも同じ | 使う（絵の読みこみ） |
| `task-herder` | `src`・`test` とも同じ | 使っていない |
| `scratch-media-lib-scripts` | `src`・`test` とも同じ | 使っていない |

## 判断基準や制限

* upstream でテスト済みのものを、もう一度テストしない。
* スモウルビーで違っている所・壊れても気づけない所は、確かめる。
* CI の待ち時間を増やさない。

## 選択肢

* 4 つとも流さない（upstream で確かめ済み。組み込んだ状態で scratch-vm と scratch-gui をテストしている）
* 4 つとも流す
* 製品に入る 2 つだけ流す

## 決定

選択したのは「製品に入る 2 つ（`scratch-render`・`scratch-svg-renderer`）だけ流す」。

はじめは「4 つとも流さない」だった。upstream でテスト済みのものを、そのまま持ってきているため。見直したのは、node のバージョンアップなどを、スモウルビーが upstream と別に
進めると決めたため。「組み込んだ状態でテストしているから要らないのでは」も確かめ、2 つについては足りないと分かった。

- scratch-vm のテストは、描画を偽物（`FakeRenderer`）に差しかえている。
- scratch-gui のブラウザのテストは本物の描画で動くが、見ているのはボタンや画面の流れ。「触れた」の判定や絵の正しさを見るテストは見つからなかった。
- そのため、次が壊れても気づけない。
  - 「触れた」を決める輪郭の計算（`scratch-render`）。使う `hull.js` は、脆弱性をさけるために upstream（0.2.10）と違う 0.2.1 に固定している。
    固定を見張るテスト（`test/unit/HullTests.js`）をスモウルビーで足したのに、流れていなかった。
  - 作品の絵から危ないものを取りのぞく処理（`scratch-svg-renderer` の `sanitize-svg`）。

`task-herder` と `scratch-media-lib-scripts` は、製品のどこからも使っていないので、壊れても利用者に影響しない。流さない。

### 結果

* `ci-cd.yml` の `unit-test-packages`（`packages/admin` の単体テストと同じジョブ）で流す。2 つで 10 数秒。
* `scratch-render` の統合テスト（ブラウザが要る）は流さない。描画を変えるときに、手元で流すか、足すかを決める。
* `task-herder`・`scratch-media-lib-scripts` を製品で使い始めたら、同じジョブに足す。
* upstream を取りこむときは、`test-packages.yml` を取りこまないのは意図したもの。
