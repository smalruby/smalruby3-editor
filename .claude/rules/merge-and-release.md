# develop へのマージと本番

develop へのマージは、CI/CD（`.github/workflows/ci-cd.yml` の `build-and-deploy`）で smalruby.app に出る。
授業で使っている最中に画面が変わると困るので、**本番へ出す時間はデプロイの側（Release Gate）が守る**。
人間と AI がマージの時間を覚えて守る形はやめた（`docs/adr/0011-deploy-to-production-outside-class-hours.ja.md`）。

## 本番へ出す時間（デプロイの側の Gate）

- 授業の時間は repo の Variables の **`CLASS_HOURS`**（既定 `mon-fri 08:00-17:00`・日本時間）の 1 か所だけで決める。
  祝日も平日として扱う（出さない側）。お昼の休みに出す窓は無い。
- エディタ（`build-and-deploy`）は、本番へ上げる直前に時刻を見て、授業の時間なら上げない。定期実行が、
  授業の時間の外に develop の最新を出す（1 時間に 4 回頼んでいるが、GitHub が間引くので、17:00 から数時間遅れることがある。
  急ぐときは、人間が `CI/CD` を develop で手動で起動し、`preview_only` を外す）。
- 授業で使う infra（`smalruby-mesh-v2`・`smalruby-web-hosting`・`smalruby-classroom`・`smalruby-api`・`smalruby-rubytee-relay`。
  正は `scripts/release-gate.mjs` の `PROTECTED_INFRA_DIRS`）の prod も、授業の時間には出さない
  （Deploy Infra。PR に `⏳ prod-after-school` が付き、🧱 infra の Issue は出るまで閉じない）。
- 急ぎの直しは、人間が手動の起動で授業の時間でも出せる（エディタは `CI/CD` の `deploy_during_class_hours`、
  infra は `allow_risky_prod`）。Bot は workflow_dispatch ができないので、AI は頼むだけ。
- そのため、**develop へのマージはいつでもよい**（メッシュも同じ）。topic ブランチへのマージも時間を問わない
  （`.claude/rules/topic-branches.md`）。

## リリースの分類（頼むときに添える）

PR の「Release Gate」のチェック（`.github/workflows/release-gate.yml`。判断の正は `scripts/release-gate.mjs`）が、
変えたファイルから分類を要約に出し、ラベルを付ける。

| 分類 | 中身 | ラベル | 本番へ出る時 |
|---|---|---|---|
| A いつでも可 | 本番へ出ない（`ci-cd.yml` の `paths-ignore` だけ） | `🕘 release: anytime` | 出ない |
| B infra だけ | 授業で使う infra を含まない（`smalruby-bug-report`・`smalruby-admin` など） | `🕘 release: anytime` | マージのあとすぐ（Deploy Infra） |
| B infra だけ（授業で使う infra） | 上の 5 つのどれかを含む | `🏫 release: after-school` | 授業の時間の外 |
| C エディタが変わる | 上のどれでもない（利用者に「新しいスモウルビーがあります」が出る） | `🏫 release: after-school` | 授業の時間の外 |

- セッションの AI・autopilot が人間に develop へのマージを頼むときは、**分類（A / B / C）と、授業の時間に出さないもの
  （`🏫`）かを添える**。例: 「#N fix(gui): …（PR #M）— https://github.com/smalruby/smalruby3-editor/pull/M 。
  分類 C（🏫 授業の時間には出さない）。いまマージしても、本番へは授業の時間の外に出ます」。
- PR のファイルが多すぎて（GitHub は 3000 まで）全部を読めなかったときは、読めた分の分類によらず `🏫 release: after-school` にし、
  要約にそう書く（読めなかった先にエディタのファイルがあるかもしれないため）。
- ラベルがまだ無い（チェックが終わっていない）ときは、終わるのを待ってから頼む。
- autopilot は、リリース確認が全部 OK の EPIC の「GitHub で Approve してマージする」の確かめで、PR のラベルから分類を添える
  （`tools/autopilot/src/release-merge.js` の `releaseCategoryNote`）。

## マージしたのに、まだ出ていないとき

授業の時間にマージすると、しばらく本番に出ない状態ができる。次で見分ける。

- **ジョブの要約**: develop への push の `CI/CD` の run の要約の「本番へ出す時間」に、「マージしたが、まだ出していない。
  授業の時間（…）なので本番へ出さなかった。… すぎの定期実行で develop の最新を出す。」と出る。
  定期実行（`schedule`）の run の要約の「本番へ出す時間（定期実行）」に、出したか・出すものが無かったかが出る。
- **本番の `version.json`**: `https://smalruby.app/version.json` の `commitId` が、出ている develop の commit。
  develop の最新（`git rev-parse origin/develop`）と違えば、まだ出ていない（A の変更だけなら、違っていても出す必要は無い）。
- **infra**: マージした PR に `⏳ prod-after-school` が付き、PR と 🧱 infra の Issue に「まだ出していない」とコメントが付く。
  出ればラベルが外れ、Issue が閉じる。
- 報告では、マージ済みでも出ていないものは「マージ済み・本番へは <時刻> すぎに出る予定」と書く。

## メッシュ

- メッシュ（scratch-vm の `scratch3_mesh_v2`・GUI のメッシュの画面）に関わるものは、優先度を高くする。
- 直しは慎重に行い、デグレが 0 であることと実際に動くことを確かめる（`.claude/rules/scratch-gui/mesh.md` のデグレ確認手順）。
- マージの時間の決まりは無い。ほかの変更と同じく、デプロイの側の Gate が授業の時間には出さない。
- なぜ: メッシュは授業で使う最も大事な機能。

## EPIC は人間のレビューのあとで

- EPIC の機能（topic → develop、EPIC の sub-issue の PR）は、**必ず人間がレビューしてから** develop へマージする。
  AI のレビューだけではマージしない。
- CI と AI のレビューまで済んだら「人間のレビュー待ち」として止め、プレビューの URL と見てほしい点を渡す。
- 例外: 変換器（`ruby-to-blocks-converter` / `ruby-generator` まわり）は授業で使っていないので、AI のレビューでマージしてよい。
- 単発の小さな不具合の直しは、これまでどおり。

## autopilot の改良は AI が評価し、人間が GitHub で Approve してマージする

autopilot（`tools/autopilot/`）の改良は、速いサイクルで回したい。そこで、autopilot の PR が
人間のレビュー待ち（Status=Review・🙋）になったら、**人間がレビューを始める前に、セッションの AI が評価を済ませる**。
develop のルールセットは人間の Approve を 1 つ必須にしている（2026-12-04 から）ので、Bot は develop 宛ての PR をマージできない。
**AI は評価まで行い、通ったら人間に「Approve してマージしてください」と頼む**。人間は AI の評価を読んで、GitHub で Approve してマージする。
`tools/**`・`bin/**`・`docs/**`・`.claude/**` は CI/CD の `paths-ignore` にあり、マージしても smalruby.app には出ないので、
**時間帯の決まりはない**。

- **対象**: 変えたファイルが次だけの、develop 宛ての PR。
  - `tools/autopilot/**`
  - `bin/autopilot-*`
  - `docs/autopilot/**`
  - `.claude/rules/autopilot/**`
  - `.claude/skills/autopilot/**`・`.claude/skills/check-autopilot/**`
  - autopilot のために変えた `bin/bot-*`（Bot のトークン・コミットの道具）と、`.claude/` のほかの決まり（`.claude/` だけの変更も、develop 宛てなら人間の Approve が要る）
- **対象外**（これまでどおり人間がレビューする）:
  - ほかのパスが 1 つでも入っている PR。`.github/**`・`packages/**`・`infra/**` など。
  - `👥 human-review-required` の付いた PR。
  - topic 宛ての PR。topic の決まりに従う（`.claude/rules/topic-branches.md`）。
- **人間にマージを頼んでよいのは、次を全部満たすとき**:
  1. CI（`Test autopilot` など、PR に付いたチェック）がすべて通っている。コンフリクトが無い。
  2. autopilot のレビューのまとめコメント（`<!-- autopilot-review-findings round=N -->`）を読み、
     **Must がすべて直っている**。Question・FYI には、扱い（直した・見送りの理由・follow-up の Issue）が書いてある。
  3. AI が差分を自分でも読み、レビューに漏れが無いかを確かめる。見る点は次の 3 つ。
     - 正確性。
     - `.claude/rules/autopilot/` への準拠。レイヤリング・単一ライター・状態を変えたときの 3 点セット・依存を足さないこと。
     - テストと docs の更新。
  4. 人間の判断に委ねられた点（レビューの「人間の判断に委ねる」・仕様の選択）は、**AI のおすすめを採ってよい**。
     どれを採ったかを PR にコメントで残す。人間は、入ったものを実際に触って評価し、問題があれば改めて Issue にする。
     ただし、人間が未回答の質問・人間の未対応の Request changes が残っているときは、頼まない（人間がすでに口を出しているため）。
  5. AI が評価して**少しでも不安な点**（もしかすると壊れるかもしれない・意図が読み切れない・影響の範囲が広い）が残るときは、
     マージを頼まずに人間に相談する。何が不安か・AI の案を PR にコメントし、報告にも書く。
- **なぜ**: autopilot の改良は、人間が一から読むより、AI の評価を読んで入れて触るほうが速く良くなる（人間の方針）。
  本番の smalruby.app には出ないので、まちがっても直す Issue を作れば済む。
- **満たさないとき**は、理由を PR にコメントして人間のレビューに残す。直せば済むものは、address-review に回してよい。
- **頼み方**: 評価の要点（Must の数と直したこと、見送ったもの、AI のおすすめで決めたこと）を PR にコメントし、人間への報告に
  Issue の番号・短い題名・PR の番号・GitHub の URL をそろえて「Approve してマージしてください」と書く（`.claude/rules/communication.md`）。
  Bot で `gh pr merge` を呼ばない（ルールセットで断られる）。Issue は daemon がマージを見て閉じる。
- **人間がマージしたあとは daemon を再起動する**。そうしないと変更が効かない（`.claude/rules/autopilot/development.md`）。
  - worker が走っていなければ、すぐ再起動する。
  - 走っていれば、終わるのを待つ。または、中断してよいかを人間に聞く。

## マージのあと

- このリポジトリは「マージしたら head ブランチを自動で消す」が有効。topic ブランチも develop へのマージで消える。
  残すか消すかを人間に聞かない。続きの作業は develop から新しく切る。

## Bot ができないこと

- Bot（GitHub App）は `gh workflow run`（workflow_dispatch）ができない（`HTTP 403: Resource not accessible by integration`）。
  `Deploy Infra` などを手で起動するときは、人間に plain `gh workflow run ...` かブラウザの Actions → Run workflow を頼む。
  AI は起動のあとの見守り（`gh run watch`）だけを行う。
