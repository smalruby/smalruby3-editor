# クラス管理 運用手順書（復旧対応）

> **🆕 Smalruby 独自** — クラス管理の「消えた課題を復旧してほしい」問い合わせに対応する運用者向け手順。「[作品をスマホで見せる時間を変える](#作品をスマホで見せる時間を変える)」もここ。

対象読者: AWS クレデンシャル（SSO）を持つ運用者。仕組みの背景は [architecture.md](architecture.md) の「削除スナップショットと長期保持」を参照。

## 問い合わせ対応フロー

「クラス（課題）が消えた / 誤ってアーカイブしたので復旧してほしい」と連絡が来たら:

```text
1. まず「アーカイブか、期限切れか」を判別する
   ├─ 先生の UI で確認してもらう:
   │    クラス一覧 →「アーカイブ済みのクラス」/ 課題ボード →「アーカイブ済みの課題」
   │    → ここに見えていれば【誤アーカイブ】→ 先生自身が「元に戻す」で復元完了（運用者対応不要）
   │      先生が UI に到達できない場合は、Admin の「クラス・課題 →クラス（学級）検索」から
   │      運用者がクラスのアーカイブを解除できる（docs/admin/README.md。中の課題の状態は変わらない）
   └─ アーカイブ済み一覧にも無い → 【期限切れ（TTL 削除）の可能性】→ 2 へ

2. スナップショットを検索する（運用者、下記「復元スクリプト」）
   ├─ 見つかった → dry-run でプラン確認 → --apply で復元 → 3 へ
   └─ 見つからない → 期限のあと AFTER_EXPIRY_RETENTION_DAYS（90日）超過。復元不可能。
        その旨を丁寧に回答する（提出物のダウンロード習慣と期限アラートを案内）

3. 復元後の確認と連絡
   - 先生に「クラス一覧を再読み込みして確認してください」と連絡
   - 参加コード・席番号・提出物・（TTL が残っていれば）生徒セッションは元のまま有効
   - 復元後の保存期限は復元時点から 90 日（--ttl-days で変更可）であることを伝える
```

## 前提条件

```bash
cd infra/smalruby-classroom

# ステージを .env symlink で選択（deploy と同じ流儀。コマンドラインで env 上書きしない）
ls -la .env            # -> .env.stg または .env.prod

# AWS クレデンシャル（ホストで SSO。本番のデータはホストで扱い、コンテナでは AWS にログインしない）
aws sso login --sso-session admin --use-device-code   # 失効時のみ
export AWS_PROFILE=admin
eval "$(aws configure export-credentials --profile admin --format env)"
```

## 復元スクリプト `bin/restore-classroom.ts`

**デフォルトは dry-run**（何も書き込まない）。プランを確認してから `--apply` を付けて実行する。

```bash
# 参加コードで検索（先生に聞くのが最速。大文字小文字は不問）
npx ts-node bin/restore-classroom.ts --join-code abc234

# クラス（学級）名（`Classrooms.className`・部分一致）で検索。複数一致時は候補一覧が出るので --classroom-id で特定
npx ts-node bin/restore-classroom.ts --class-name "2年1組"

# classroomId 直接指定
npx ts-node bin/restore-classroom.ts --classroom-id <uuid>

# プラン確認後、実行
npx ts-node bin/restore-classroom.ts --classroom-id <uuid> --apply
```

| フラグ | 意味 | 既定 |
|--------|------|------|
| `--classroom-id` / `--join-code` / `--class-name` | 復元対象の課題の指定（いずれか必須） | — |
| `--apply` | 実際に書き込む | dry-run |
| `--ttl-days` | 復元データの新しい保存期限 | 90 |
| `--group-ttl-days` | 復元するクラス（学級）の保存期限 | 400 |

### スクリプトの挙動

- **対象がまだ DynamoDB に生きている場合は no-op**: 「UI から復元してください」と案内して終了（誤アーカイブは運用者の出番ではない）
- 復元内容: 課題本体（`status: active` + `restoredAt` スタンプ）+ メンバー + 提出メタ + レッスンの進み具合 + （消えていれば）所属クラス（group）。**TTL はすべて実行時点から再設定**（過去の TTL のまま書くと即再削除されるため）
- 提出ファイル（S3 実体）の存在確認を行い、欠落があれば dry-run 時に警告表示
- 課題本体の書き込みは `attribute_not_exists` 条件付き（復元の競合で生きているデータを上書きしない）

## 返却していない提出の数のバックフィル `bin/backfill-unreturned-count.ts`

`GET /classrooms` の `unreturnedCount`（`docs/classroom/architecture.md` の「返却していない提出の数」）は、
**数を持っている課題だけ**を Lambda が増減する。この項目より前に作った課題は数を持たず、一覧に項目が
出ない（GUI は「確認が必要な課題」の帯を出さない）。埋めるときにこのスクリプトを流す（**人間の指示で**）。
埋めなくても壊れはしない（古い課題の帯が出ないだけで、新しい課題は 0 から数える）。

```bash
# デフォルトは dry-run（課題ごとの数を表示するだけ）
npx ts-node bin/backfill-unreturned-count.ts

# 数を持っていない課題に書く（その間に Lambda が数を作った課題は上書きしない）
npx ts-node bin/backfill-unreturned-count.ts --apply

# 数を持っている課題も数え直して上書きする（ずれを直したいとき）
npx ts-node bin/backfill-unreturned-count.ts --apply --recount

# 書いたあとに確かめる（書かない。持っている数と数え直した数が食い違う課題だけを表示）
npx ts-node bin/backfill-unreturned-count.ts --verify
```

- 対象は active / archived の課題。数え方は Lambda と同じ（`lambda/unreturned-count-lib.ts`）。
- 読み込み: Classrooms の Scan 1 回 + 対象の課題ごとに Memberships・Submissions の Query 1 回ずつ。
- **どのモードも授業の無い時間に流す**。数えてから書くまでの間に提出・返却・退室があると、そのぶんずれた数を書きうる（既定のモードでも、数えている間の提出は数に入らない）。`--apply` のあとに `--verify` を流し、食い違いが出たら `--apply --recount` で直す。
- Lambda を反映（deploy）したあとに流す。前に流すと、deploy までの間の提出が数に入らない。
- ステージは `.env` の symlink で切り替える（`.claude/rules/infra/development.md`）。

## 共同管理者の逆引き索引バックフィル `bin/backfill-coteacher-index.ts`

`GET /classrooms` は共同管理の課題・クラスを **逆引き索引** `ClassroomCoTeacherIndex{suffix}`
（PK `coTeacherEmail` / SK `resourceKey`）から集める。索引は後付けなので、**それ以前に登録された
共同管理者の行は存在しない** — 流し込まないまま読み取りを索引に切り替えると、既存の共同管理者から
課題・クラスが**一覧に出なくなる**（権限そのものは item 上の `coTeacherEmails` で判定しているので
落ちない。直リンクなら操作できてしまうぶん気付きにくい）。

**デプロイ順（守る）:**

1. `npx cdk deploy` — 索引テーブルと `groupId-index` GSI を作る
2. **`groupId-index` が `ACTIVE` になるまで待つ**（下記）
3. **バックフィルを `--apply` で実行**（下記）
4. 読み取りを索引に切り替えた Lambda を反映する `npx cdk deploy`

1 と 4 が同じ deploy に乗る場合（=通常のリリース）は、**deploy 直後に速やかに 2→3 を実行する**。
その間だけ共同管理の資源が一覧に出ない。

**GSI の待ちを飛ばさないこと。** GSI は作成直後 `CREATING`（`Backfilling: true`）で、この間は
その索引への Query が失敗しうる。**項目が 100 件程度の stg でも ACTIVE まで約 5 分かかった**実績が
あるので、本番ではもう少し見ておく。

```bash
# ACTIVE になるまで待つ
until [ "$(aws dynamodb describe-table --table-name Classrooms<suffix> \
  --query 'Table.GlobalSecondaryIndexes[?IndexName==`groupId-index`].IndexStatus' --output text)" = ACTIVE ]; do
  sleep 20
done
```

```bash
# デフォルトは dry-run（何件・どの行を作るかだけ表示）
npx ts-node bin/backfill-coteacher-index.ts

# 確認後に実行
npx ts-node bin/backfill-coteacher-index.ts --apply
```

**dry-run は索引テーブルが無くても動く**（既存テーブルを読むだけ）。デプロイ前に流して
「何行できるはずか」を先に確認しておくと、`--apply` の結果と突き合わせられるうえ、
一覧に出ない窓を短くできる。ステージは `.env` の symlink で切り替える
（`ln -sfn .env.prod .env`。`.claude/rules/infra/development.md`）。

- **冪等**。行のキーは `(coTeacherEmail, resourceKey)` なので、何度実行しても同じ行を上書きするだけ。
  取りこぼしが疑われるときは再実行して差分を埋めてよい
- 対象は Classrooms / ClassroomGroups の**全件**（アーカイブ済みも含む。`?includeArchived=1` の
  一覧からも共同管理者に見えるべきで、消えるのは TTL に任せる）
- 索引行は資源の `ttl` を写すので、資源と一緒に自然消滅する
- email は保存時と同じ正規化（trim + 小文字）でキーにする。**手で書き換えた項目**が正規化されて
  いないと索引に載らない（一覧に出ない）ので、その場合は項目側を直してから再実行する

## 保存期限を延ばす `bin/extend-classroom-ttl.ts`

`CLASSROOM_TTL_DAYS` を長くしたとき、すでにある課題は古い期限のままになる。このスクリプトで、
まだ消えていない課題を「作った日 + 日数」（既定 365）まで延ばす。課題にぶら下がる席・提出・
レッスンの進み・共同の先生の索引も、課題と同じ期限まで延ばす。

- 延ばすだけ。縮めない・期限が過ぎたものは戻さない・退室させた席（短い期限の印）は延ばさない。
- 書くときも「いまの期限が新しい値より短いとき」の条件を付けるので、その間に Lambda が書いた値を縮めない。
- 何度流してもよい。2 回目の dry-run で件数が 0 になれば済んでいる。
- Lambda を新しい日数で出す前に流したときは、出したあとにもう一度流す（その間に、席の更新や新しい提出が古い日数の期限を書くため）。
- 出すのは件数だけ（名前・参加コードを出さない）。

```bash
npx ts-node bin/extend-classroom-ttl.ts            # dry-run（既定）。延ばす件数を表ごとに出す
npx ts-node bin/extend-classroom-ttl.ts --apply    # 書く
npx ts-node bin/extend-classroom-ttl.ts --days 400 # 日数を変える
```

## 作品をスマホで見せる時間を変える

QR コードと合言葉で作品を開ける時間は、1 時間（60 分）。GitHub の Variables の `PLAY_SHARE_MINUTES`（分）で変えられる。
無い・空・数でない・0 以下のときは 60 分、1 日より長い数は 1 日になる。

> Variables の値を Lambda に渡す行は、`.github/workflows/deploy-infra-stg.yml` に Issue #5783 で足す。
> この workflow に `PLAY_SHARE_MINUTES` が無いあいだは、Variables を変えても 60 分のまま。

1. 人間が、値を入れる（stg と prod で同じ値になる）:
   ```bash
   bin/gh-admin variable set PLAY_SHARE_MINUTES --repo smalruby/smalruby3-editor --body 30
   ```
2. **出し直す。** Variables を変えただけでは、Lambda に届かない。次に `infra/smalruby-classroom` の変更を出すときに一緒に届く。
   すぐに変えるときは、人間が GitHub Actions の **Deploy Infra** を手で起動する。prod にも出すので、`allow_risky_prod` を付け、差分を読んで承認する（差分は `PLAY_SHARE_MINUTES` だけのはず）:
   ```bash
   gh workflow run deploy-infra-stg.yml --repo smalruby/smalruby3-editor --ref develop -f projects=smalruby-classroom -f allow_risky_prod=true
   ```
3. **「1 時間」と書いてある文を直す。** 時間は画面の文に直接書いてあり、Variables では変わらない: `gui.playShare.explanation`（出す前の確かめ）・
   `gui.classroom.classPlayShare.note`（クラスの設定）・[先生向けの手引き](teacher-guide.md#作品をスマホで見せる)。QR コードの画面の「○:○ まで使えます」は、自動で合う。
4. 作品を 1 つ出して、「○:○ まで使えます」が新しい時間になったことを確かめる。

変える前に出した QR コードは、出したときの時間のまま。元に戻すときは、Variables の `PLAY_SHARE_MINUTES` を消して、2 と 3 を行う。

## よくあるケース

| 状況 | 対応 |
|------|------|
| アーカイブ済み一覧に見えている | 先生自身が UI で「元に戻す」（運用者対応不要） |
| 課題は生きているがクラス（学級）をアーカイブして見つけられない | クラス一覧の「アーカイブ済みのクラス」を案内 |
| TTL 切れ・スナップショットあり | スクリプトで復元 |
| TTL 切れ・スナップショット無し（行が消えてから 90 日超過） | 復元不可。期限アラート（保存期限バッジ・バナー）と「全課題の提出物をダウンロード」機能を案内し、再発を防ぐ |
| 復元したが提出ファイルが一部欠落 | S3 lifecycle（行が消えてから 90 日・置いた日から 455 日の上限）を過ぎた分は実体が無い。メタデータと残存分のみ復元される |

## 返信テンプレート

**復元できた場合:**

> ご連絡ありがとうございます。ご指定のクラス（課題）を復元しました。クラス管理画面を再読み込みしてご確認ください。参加コード・出席番号・提出物はそのままお使いいただけます。なお、復元したデータの保存期限は本日から 90 日です。期限が近づくと課題ボードに残り日数が表示されますので、「全課題の提出物をダウンロード」で保存されることをおすすめします。

**復元できない場合（保持期間超過）:**

> ご連絡ありがとうございます。恐れ入りますが、ご指定の課題はデータの保持期間（削除から 1 年）を過ぎており、復元することができませんでした。今後は、課題ボードの保存期限表示をご確認のうえ、「全課題の提出物をダウンロード」機能でお手元に保存いただけますようお願いいたします。
