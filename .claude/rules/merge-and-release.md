# develop へのマージと本番

develop へのマージは、CI/CD（`.github/workflows/ci-cd.yml` の `build-and-deploy`）で smalruby.app に出る。
授業で使っている最中に画面が変わると困るので、次を守る。

## develop へマージしてよい時間（本番に出してよい時間）

- **平日**は、授業で使っていない次の時間だけ。
  - **12:50〜13:15**（昼休み）
  - **16:15〜翌 8:00**（放課後から翌朝まで）
- **休日**（土日・祝日）は、いつでもよい。
- 平日の 8:00〜12:50 と 13:15〜16:15 は、授業で使っている。人間が承認した PR でも、上の時間まで待ってからマージし、
  待っていることを報告に書く。
- topic ブランチへのマージは時間を問わない（`.claude/rules/topic-branches.md`）。

## メッシュ

- メッシュ（scratch-vm の `scratch3_mesh_v2`・GUI のメッシュの画面）に関わるものは、優先度を高くする。
- 直しは慎重に行い、デグレが 0 であることと実際に動くことを確かめる（`.claude/rules/scratch-gui/mesh.md` のデグレ確認手順）。
- **平日の日中は develop へマージしない**。休日か、平日の 16:15〜翌 8:00 にする（昼休みの 12:50〜13:15 も使わない）。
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
