# Deploy to production only outside class hours, judged at the time of the deploy

- User Story: smalruby/smalruby3-editor#4296（EPIC #3886）
- Status: accepted
- Deciders: takaokouji
- Date: 2026-12-19
- Upstream: .github/workflows/ci-cd.yml

Sorry, this is written in Japanese.

# 本番へは授業の時間の外にだけ出す。決めるのはデプロイの時刻

smalruby.app は授業で使われている。授業の最中に画面が変わると、先生も生徒も困る。
これまでは「平日の授業の時間には develop へマージしない」という人の決まり（`.claude/rules/merge-and-release.md`）
だけで守っていた。人と autopilot の数が増えると、決まりだけでは漏れる。そこで、本番へ出す側（CI/CD と Deploy Infra）で守る。

upstream の `ci-cd.yml` は、develop への push でそのまま本番へ出す。Smalruby ではそれを変え、授業の時間には出さずに後で出す。

## 判断基準や制限

* 授業の時間に本番を変えない。エディタ（smalruby.app）と、授業で使うメッシュ（`infra/smalruby-mesh-v2`）・配信（`infra/smalruby-web-hosting`）が対象。
* 本番へ出す口を減らすだけで、増やさない。デプロイの中身（S3・CloudFront・キャッシュの方針）は変えない。
* 授業の時間は 1 か所で決める（エディタのお知らせを止める時間と同じ `CLASS_HOURS`）。
* 急ぎの直しは、人間が授業の時間でも出せる。

## 選択肢

* A: マージの時刻を見る（必須のチェックで、授業の時間にはマージできなくする）
* B: デプロイの時刻を見る（マージはいつでもよい。本番へ上げる直前に時刻を見て、授業の時間なら出さずに後で出す）
* C: お昼の休み（12:50〜13:15）にも出す窓を開ける

## 決定

**B を採り、C は採らない。** 授業の時間は repo の Variables の `CLASS_HOURS`（既定 `mon-fri 08:00-17:00`・日本時間）だけで決める。

* A は守れない。必須のチェックの結果は、PR に push した時刻で決まり、あとでマージする時刻を見ない。
  朝に通ったチェックのまま、授業の時間にマージできてしまう。
* B では、本番へ上げる段の直前で `scripts/release-gate.mjs --window` を流す。ビルドに 10 分以上かかるので、
  ジョブの始めではなく上げる直前の時刻で決める（7:55 に始まり 8:10 に上がる、を防ぐ）。
  * エディタ（`ci-cd.yml` の `build-and-deploy`）: 授業の時間にはビルドだけして上げず、要約に「マージしたが、まだ出していない」と書く。
    毎時の定期実行が、授業の時間の外で、本番の `version.json` の `commitId` と develop の最新の差を
    `release-gate.mjs` で分け、エディタが変わる（C）ときだけ develop の最新を出す。
  * infra（Deploy Infra の prod の段）: 授業の時間にはメッシュと配信を出さず、PR に `⏳ prod-after-school` を付けて
    🧱 infra の Issue を閉じない。毎時の定期実行が、授業の時間の外にそのラベルの PR のメッシュ・配信を出し、Issue を閉じる。
    定期実行は stg を通さずに develop の先頭を出すので、PR のマージのあとに同じプロジェクトが develop で変わっていたら出さない
    （stg で失敗した・stg の承認待ちの変更を、メッシュの prod へ混ぜないため）。あとの変更の Deploy Infra に任せる。
  * 定期実行を毎時にしたのは、`CLASS_HOURS` を変えても cron を直さずに済むようにするため（cron は決まった時刻にしか動かない）。
    授業の時間の中や、出すものが無いときは、軽い判定だけで終わる。
* C は採らない。20 分ほどの休みに無理に出すと、出したあとに不具合が見つかっても、直す前に午後の授業が始まる（人間の決定・2026-12-19）。
* 急ぎの口: エディタは `CI/CD` を手動で起動し `deploy_during_class_hours` を付ける。infra は既にある手動の起動
  （`allow_risky_prod`。人間が差分を読んで承認する）を使う。どちらも人間だけが起動できる（Bot は workflow_dispatch ができない）。

## 結果

* 授業の時間にマージしても、本番は変わらない。マージの時間の決まりは無くす。
  はじめはメッシュの平日の日中（8:00〜19:00）の決まりだけを残したが、2026-12-24 にそれも無くした（人間の決定）。メッシュもゲートが
  授業の時間に出さない。授業の直前の早朝や夜のマージは元から許していたので、「授業の前に気づいて直す」ためにはなっていなかった。
* 授業の時間にマージした変更は、授業の時間が明けてから最大 1 時間ほど遅れて出る。
* 祝日も平日として扱う（出さない側に倒す）。
* 定期実行とマージの push が重なると、同じ develop を 2 回上げることがある。ビルドの id が同じなので、利用者へのお知らせは出ない。
