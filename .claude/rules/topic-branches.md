# EPIC の topic ブランチの進め方

EPIC（sub-issue に分けた大きな作業）は、develop から切った **topic ブランチ**（例: `topic/japanese-mode-1731`、
`topic/studuino-2162`）に sub-issue の PR を集め、まとめて develop へ出す。人間のレビュー待ちで
EPIC が止まらないように、**topic までは AI が進め、人間の確認は topic → develop の前に 1 回にまとめる**。

## EPIC を作るとき（先生と生徒のストーリー）

autopilot の worker も、セッションの AI が手で作るときも同じ。形の正は `docs/autopilot/epic-story.md`。

- 始める前に、ストーリーと受け入れ基準を人間と合意する。進め方は `/epic-design`（`.claude/skills/epic-design/SKILL.md`）。
- **設計の相談は 1 本ずつにし、聞く前と始める直前に、前の決め・進行中の EPIC の設計と照らし合わせる**（人間の決め・2026-12-29）。
  手順の正は `/epic-design` の「設計は 1 本ずつ」。
- 大きな要求は、小さい EPIC に分けて提案する（`.claude/rules/epic-size.md`）。
- EPIC の本文に、必ず「## ストーリー」の節を書く。先生と生徒それぞれの、だれが・いつ・何をする・どう気づく・何がうれしい・
  うまくいかないとき。**AI が先に案を書き**（材料は `docs/personas/README.md` と学び）、人間に聞くのは、そこから決められないことだけにする
  （AI の案とおすすめを付ける）。先生も生徒も使わない EPIC（autopilot・CI・infra の内側だけ）は `だれのため: ...` の 1 行でよい。
- 本文に入れる・確かめるのは `tools/autopilot/bin/epic-story write <EPIC> <ファイル>`・`check <EPIC>`。
  そろっていないと、下の `epic-topic ensure` が理由を出して止まり、子を作れない。
- 子の本文の行頭に `ストーリー: #<EPIC> S1 — <どの部分を作るか>` を書き、`epic-story children <EPIC>` で確かめる。
  どのストーリーにも当たらない子は、要るかどうかを見直す。
- すでにある EPIC は、次に手を付けるとき（子を足す・リリース確認に入る）に、AI が書き足す。

## topic へのマージ（AI が行う）

- sub-issue の PR は topic 宛てに作る。sub-issue の本文の行頭に `autopilot-base: <topic>` を書く（🧱 infra と 🚀 after-release は除く）。
  topic は `tools/autopilot/bin/epic-topic ensure <EPIC>` で決め（無ければ develop から作る）、作ったら
  `tools/autopilot/bin/epic-topic check <EPIC>` で確かめる。書き忘れると develop 宛ての PR になり、人間が 1 つずつマージすることになる。**topic へのマージは AI が行う**（人間の承認を待たない）。
  topic へのマージは時間を問わない。
- マージの前に、AI がインラインでレビューする（正確性・方針の docs への準拠・テストと docs・`.claude/rules` の準拠）。
- **レビューの指摘は、人間に聞かずに決める。** 「受け入れ基準に行を足さないと直せないか」を問い、足さなくてよければいま直す。
  足さないといけないものは入れずに、後続の EPIC（下の「EPIC のフォローアップ」）へ出す。FYI は AI のおすすめのまま進める。
  決め方の正は `docs/autopilot/decision-promises.md`（決め方の約束）。
- 後続へ出したものと直さなかったものは、「記録。人間の判断は要りません」と書いた閉じた折りたたみで、PR と EPIC に残す。
- CI が通ってからマージする。`Closes #N` は topic 宛てでは自動で閉じないので、マージしたら Issue を手で閉じる。
- EPIC の docs も topic に入れる。実装しながら方針が変わるので、docs も topic の中で随時直す。

## 人間がいつでも見られるようにする

- topic に最初の変更が入ったら、**topic → develop の PR を draft で作る**。人間はこの PR で差分をいつでも見られる。
- この PR のブランチのプレビュー（`https://preview.smalruby.app/<slug>/`）で、topic の状態を画面で確かめられる。
  PR の本文にプレビューの URL と、いまどの sub-issue まで入っているかを書き、sub-issue をマージするたびに更新する。

## topic → develop の前に（人間の確認）

- develop へ出す前に、**決定ページ（artifact）を作って人間にまとめて確認する**。載せるのは、
  変えた画面と受け入れ基準の結果。後続へ出したもの・直さなかった指摘は、記録として閉じておく（答えは求めない）。コメント欄を付ける
  （作り方は既存の設計ページにならう）。
- 決定ページの中の Issue / PR の番号は、いつも GitHub へのリンクにする（人間が番号を調べ直さなくて済むように）。
  `#N` は `…/issues/N`、`PR #N` は `…/pull/N`、新しいタブで開く。自分で書いた HTML は `tools/autopilot/bin/linkify-issue-refs` を通す。
- 人間の答えを反映してから、draft を外して develop へマージする。develop へのマージは本番に出るが、
  出す時間はデプロイの側が守るので、マージの時間は問わない（メッシュを除く）。頼むときはリリースの分類を添える
  （`.claude/rules/merge-and-release.md` の「本番へ出す時間」「リリースの分類」）。

## EPIC のフォローアップ（後回しの直しをまとめる）

- リリース確認で**後回し**にした直し（観点は OK だが気になる点を後で直す・スキルの `Rn: ok (a)`）は、EPIC の外の develop 宛ての
  単発の Issue にしない。**「<EPIC> のフォローアップ」の EPIC の子**にする（人間の決め・2026-12-17。手本は #3904）。
  NG（(b)）の直しは、これまでどおり同じ EPIC の sub-issue。
- **NG でも、公開中の画面で前から起きていて、その EPIC の受け入れ基準に要らないもの**（どのレッスンでも使う部品など）は、その EPIC の子にしない。
  **人間に聞かずに、フォローアップの EPIC に入れる**（人間の決め・2026-12-28）。🙋 は付けず Icebox に置く。人間・セッションの AI・autopilot の worker の
  どれも同じ。決め方の正は `docs/autopilot/decision-promises.md` の「公開中の画面も変わる直し」。
  - なぜ: ヒントの置き場所を全コースで直したものが、新しいコースの EPIC の子になっていて、そのコースの公開を待つ形になっていた
    （人間の指摘・2026-12-27）。1 件ずつ聞くと、人間の判断が増える。
- EPIC の子の PR の**レビューで後続へ出した Question も、フォローアップの EPIC に入れる**（人間の決め・2026-12-28）。autopilot では本体が自動で入れる。
  🙋 は付けず Icebox に置き、1 件ずつ人間に確かめない。
- **確かめのスクリプトの手順が古いだけのもの**も、聞かずに入れ、報告に 1 行書く（人間の決め・2027-01-01）。
- **いつ始めるか**（人間の決め・2026-12-30。中身の分け方と手順の正は `/epic-design` の「後続の EPIC」）:
  - **関連する EPIC が全部リリースされてから始める。** 「関連」は、元の EPIC と、**同じ画面を続けて作る EPIC**。広く取らない（いつまでも始まらない）。
  - **いま設計している EPIC に割り込まない。** 終わったら、その次に設計する（あとにするほど、思い出す手間が増える）。
  - ただし、**本来の EPIC 1 つにつき 1 回まで**。同じ画面のフォローアップは、まとめて 1 回で相談する。本来の EPIC の設計に入れられるものは、
    そこで一緒に決める。なぜ: フォローアップは 2 週間で 26 個できた。毎回先にすると、本来の EPIC の番が来ない。
  - `🐞 既存の不具合` は、相談しない。元の EPIC のリリースのあと、AI が直し、人間はリリース確認だけ行う（別の設計に入れるものは除く）。
  - `📐 仕様の変更` は、AI が全部に案（画面が変わるものは絵も）を付けた 1 ページにし、違うものだけ押してもらう。
  - **フォローアップから出た直しでは、もう相談しない。** 不具合だけ直し、仕様の変更は次の設計に入れるか、理由を書いて閉じる。
  - 例外: `🔒 個人情報` と、授業が止まる・作品が消える不具合は、待たずに単独で出す。
  - Priority は P1。期限のある EPIC が後ろに回るなら、そちらも P1 にする。
- フォローアップの EPIC は元の EPIC 1 つにつき 1 つ。**`tools/autopilot/bin/epic-followup add <EPIC> <Issue>`** で、探す・無ければ作る・
  子を足すをまとめて行う（人間・セッションの AI・autopilot の worker のどれも同じ道具を使う。手で作らない）。
  - 題 `feat(<範囲>): <元の題>（#N）のフォローアップ`、本文の印 `<!-- autopilot-followup-epic of=#N -->`。
    元の EPIC の sub-issue にはしない（元の EPIC の完了を止めない）。
  - Kind=EPIC・Status=Backlog・AI Status=EPIC Decomposed・🙋・列「段階」は `⏸ まだ設計できない`・担当は元の EPIC と同じ（worker は結果の `followUps` の `mode:"epic"` で
    daemon に入れさせる。セッションは `.claude/rules/human-wait.md` の表に合わせて入れる）。
  - 子の本文の行頭は `autopilot-base: <フォローアップの topic>` と `autopilot-after: #<元の EPIC>`。元の EPIC が develop に入ってから着手する
    （確認の途中に topic へマージされて、確認中の topic とぶつかる・変わるのを防ぐ）。見た目を変える子は 🙋 のまま（モックアップで同意してから）。
- 子の PR は、ほかの EPIC と同じく topic へ AI がマージし、最後にフォローアップの EPIC のリリース確認で 1 回にまとめて確かめる。

## 例外

- `.claude/` と `docs/` だけを変える PR は、本番へ出ない（リリースの分類 A）。develop は人間の Approve が必須なので、CI が通ったら
  AI は人間に GitHub で Approve してマージするよう頼む（Bot はマージしない・`.claude/rules/merge-and-release.md`）。
  ただし EPIC の docs は topic に入れる（上）。
- 小さな直し（EPIC に属さない不具合の修正など）は、これまでどおり develop 宛ての PR にする。
