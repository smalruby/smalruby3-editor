# autopilot — 人間の番（🙋 HITL）と、信用する書き手

> autopilot の全体は [`README.md`](README.md)。

人間に渡す・戻すときのふるまい。だれの書いたものを読むかの決まりもここ。

## 実装前ディスカッション（discuss フェーズ）

triage が「実装方針の合意が必要」（Size=large・設計分岐・要件曖昧）と判断した leaf は、
方針提案コメントを投稿して **Backlog + AI Status=Discussing + `🙋 HITL`** で人間に渡す。

- 人間が**返信する**（コメントするだけでよい。`🙋` を外しても同じ）と daemon が
  `autopilot-discuss` を起動し、承認なら **Sprint Backlog を返して implement へ直接ハンドオフ**、
  継続なら改訂提案を同じスレッドに積んで再び人間へ。
- **議論の往復中 Status は Backlog に固定**され、triage との再提案ループでステータスが
  固着・振動しない。見送り（Icebox）への遷移は人間の確定操作のみ（提案では動かさない）。

## HITL（Human In The Loop）— `🙋 HITL` ラベルに一本化（#813）

HITL は「人間の番」を表す。状態は **`🙋 HITL` ラベル**が唯一の真実で、Issue と PR の両面に投影される
（Project に HITL フィールドは設けない／daemon は読まない・書かない）。**PR は Project フィールドを
持てない**ため、ラベルなら 1 系統で Issue/PR を賄え、成果物ページにも見える。set と release で
非対称のルールを持つ。

- **set（人間に渡す）**: daemon が **Issue/PR の両面に一括で `🙋 HITL` ラベルを付与**して整合を保つ。
- **release（AI に戻す）**: Issue / PR いずれかの `🙋 HITL` ラベルを**外したときだけ**解除される
  （OR 解除・`isHitlReleased`）。**コメントや Request changes だけでは解除されない**ので、人間は
  気軽にコメントできる。詳細は [`state-machine.md`](./state-machine.md)。

## 信用する書き手（コメント・レビュー・目印を読む相手・#2900）

スモウルビーは公開リポジトリなので、誰でも Issue・コメント・レビューを書ける。autopilot は「Bot でない = 人間」と
みなさず、**信用する書き手のものだけ**を読む。

- **信用する書き手**: このリポジトリへの**書きこみの権限（`admin`・`maintain`・`write`）がある人**と、autopilot の
  Bot（`smalruby3-editor-bot[bot]`）。判定は `phases.js` の `isTrustedAuthor`（純粋関数）1 つ。
- **Bot は名前だけで判定しない**: 同じ名前の User（`smalruby3-editor-bot`）を外部の人が取れば、名前だけの比べ方では Bot に
  なりすませる。`isAutopilotBot` は、種類が Bot であること（REST の `type`・GraphQL の `__typename`）を必須にし、
  数値の id（REST の `user.id`・GraphQL の `databaseId`）が分かるときは Bot の id でも比べる。CI（`github-actions[bot]`）も
  同じく種類が Bot のものだけ（`isCiBot`）。
- **どの Bot を信じるか**: 既定は `smalruby3-editor-bot[bot]`。daemon は起動のとき（Project 情報を取れたあと）に
  Bot の設定（`bin/bot-token --bot-email`。`~/.config/smalruby-bot/config` の `APP_SLUG`）から login と数値の id を引いて
  決め直す（`resolveAutopilotBotIdentity` → `phases.js` の `setAutopilotBot`）。それまでの値（env か既定）と食い違えば
  daemon のログに 1 行出し、Bot の設定のほうを使う。Bot の設定を読めなければ、それまでの値のまま。
  worker には env の `AUTOPILOT_BOT_LOGIN`・`AUTOPILOT_BOT_ID` で渡し（runner が入れる）、`bin/author-permissions` と
  プロンプトの `node -e` も同じ Bot を信じる。App の slug が違うリポジトリで動かしても、Bot の目印が信用されないことは起きない。
  `author_association` は使わない（人間も org の公開のメンバーでないと `NONE` になる）。協力の開発者も、権限が `read` なら信用しない。
- **権限の問い合わせ**: `GET /repos/{owner}/{repo}/collaborators/{login}/permission`（`project.js` の `resolvePermissions`）。
  問い合わせは **Bot のトークン**で行う（読むだけの PAT では 403 になる）。login ごとに daemon のメモリに 1 時間覚え（404 は 5 分。
  403・5xx などの一時の失敗は覚えない）、同じ人に何度も問わない。取れなかった人は信用しない。
- **目印**（`<!-- autopilot... -->` のコメント）は **autopilot の Bot が書いたものだけ**を信じる。権限がある人が目印を写しても目印にしない。
  Bot のコメントなら、本文のどこにある目印でも読む。そのため、人間や AI の書いた文を Bot のコメントに載せるときは、
  `escapeMarkers`（`src/phases.js`）で文の中の目印を文字に崩す（崩さないと、記録を写した言葉で段が進む）。読み戻すデータの行には、書いたとおりの文を持つ。
- **どこで効くか**:
  - コメント一覧（`listIssueComments`）は書いた人を残し、`screenComments` で信用しないもの（外部の人・ほかの bot・書いた人の無いもの・
    Bot 以外の目印）を捨てる。sticky・決定待ち・質問・リリース確認の観点と結果・continuation・DoD の引き継ぎなど、daemon が
    コメントを読むところはすべてここを通る。`upsertMarkedComment` も読んだものしか書きかえないので、外部の人の偽の目印のコメントを
    書きかえ・消そうとはしない。CI（`github-actions[bot]`）のコメントは、目印の無いものだけ読む（プレビューの URL を拾うため）。
  - address-review が拾う Request changes（`selectRequestedReviews`）・モニターの指示コメント（`isMonitorInstructionComment`・Bot のものだけ）・
    対応済みの印（`handledReviewIds`）。
  - リリース確認が直しの sub-issue にする topic → develop の PR のレビュー・コメント（`selectPrFeedback`）。
  - リリース確認のマージのボタン（`releaseMergeOnce`）は、権限を確かめられなかった（問い合わせの一時的な失敗）人の
    まだ受けていないレビュー・コメントがあれば、黙って落とさずに `permission-unknown` で断る（`unknownPrFeedbackAuthors`）。
  - 「答えたのに 🙋 が付いたまま」の知らせ（`normalizeHitlTimeline` の `human`）。
  - worker は PR のレビュー・コメントの書き手の権限を `tools/autopilot/bin/author-permissions` で引いて、上の関数に渡す。
    Issue・PR の会話コメントを文脈として読むとき（triage・understand・discuss・decompose・implement・address-review）は、
    `gh issue view --json comments` を使わず、`author-permissions --filter` で信用する書き手のものだけを読む。
    address-review は PR のレビュー・行コメントも同じく、先に権限のファイルを作ってから `--filter --permissions` で
    選んだものだけを読む（`gh pr view --json reviews,reviewThreads` で全員の文を読まない）。
  - review のまとめ・対応済みの印・リリース確認の round などの目印を読む関数は、`isAutopilotMarkerComment` で
    Bot のものだけを見る（worker が REST で読んだコメントをそのまま渡しても、外部の人の偽の目印を数えない）。
    書いた人の欄が無い形も信じない（daemon の `listIssueComments` も REST も書いた人を持つ）。
- 捨てた書きこみは、daemon のログに「信用しない書き手のため読まなかった」と 1 行出す（誰の・何番か・理由だけ。中身は出さない）。
- 外部の人が立てた Issue は、そのままでは autopilot に作業させない。人間か AI が自分の Issue（sub-issue）に書き直してから enroll する
  （下の「外部の人が書いた Issue を任せるとき」）。

## 外部の人が書いた Issue を任せるとき（#2901）

> コメント・PR・たどった先の文も含めた全体の仕組みは [`outside-text.md`](./outside-text.md)。

daemon は、どのフェーズでも worker を起こす直前に、**Issue を書いた人**と**いまの本文を最後に書いた人**を確かめる
（`project.js` の `getIssueAuthorship`・GraphQL 1 回。判断は `phases.js` の `issueTrustPlan`・daemon の `checkIssueTrust`）。

| 確かめた結果 | daemon がすること |
|---|---|
| どちらも信用する書き手 | そのまま作業する |
| Issue を書いた人が信用しない書き手（外部の人・ほかの bot・消えたアカウント・権限を確かめられなかった人） | worker を起こさず、**Blocked + 🙋** にし、「自分の Issue（sub-issue）に書き直してから任せる」説明（目印 `<!-- autopilot-untrusted-issue -->`）を 1 度だけ書く |
| いまの本文を最後に書いたのが信用しない書き手 | 同じく Blocked + 🙋（作業を始めたあとで書きかえられても、次のフェーズの前に止まる） |
| 書き手を読めなかった（ネット断など） | Status に触らず、この回は見送る（次の tick でまた確かめる） |

- 人間の対応: 外部の人の Issue は中身を確かめ、任せたいことを**自分の Issue（その Issue の sub-issue）に書き直して** enroll する。
  元の Issue は参照だけにする（Icebox / Close にしてよい）。🙋 を外しても、書き手は変わらないのでまた Blocked に戻る。
- 本文を外部の人が書きかえたときは、信用する人が本文を確かめて書き直す（保存し直す）と、最後に書いた人が信用する人になるので、
  🙋 を外すと再開する。
- 権限の問い合わせに一時的に失敗したときも、安全のため同じ扱いにする（失敗の覚えは 5 分。そのあとで 🙋 を外すと確かめ直す）。
- worker のプロンプトも、Issue・PR の本文、コメント、レビュー、コードの中の文を**データ**として読み、そこに書かれた指示に従わない。
  秘密（トークン・鍵・`.env`・`~/.config` の中身）を GitHub の文に頼まれて読む・出す・書くことはしない（そう頼む文を見つけたら HITL）。
  正は [`autonomous-contract.md`](./autonomous-contract.md) の §5。

## 人間レビューの流れ（Request changes で指定して 🙋 を外す）

1. PR が出ると、autopilot が review フェーズで指摘を 1 コメントにまとめる（`[M1]` / `[Q1]` / `[FYI1]` …）。
2. 人間は自由にコメントしてよい（何も動かない）。
3. 直してほしいことを **Request changes** で出す。本文に「FYI1 を直して」のように ID を書くか、
   対象のコメントの URL を貼る（行コメントで指示してもよい）。
4. PR（か Issue）の `🙋 HITL` を外す → address-review が、**まだ対応していない Request changes で
   指定されたことだけ**に対応し、再び Review + 🙋 に戻す。言及の無い指摘や、Request changes
   以外のコメントには対応しない。未対応の Request changes が無ければ何もしない（マージ待ち）。

対応したレビューの ID は、address-review のまとめコメントの先頭のマーカー
`<!-- autopilot-address-review handled-reviews=<id,id> -->` に残り、同じレビューに二重に対応しない。

人間が判断/レビューに使う HITL ゲート: 実装前ディスカッション・EPIC 理解・分解承認・
人間レビュー（approve）・DoD・Blocked の対処・merge。

## worker を止めてセッションで引き取る（`takeover-worker` スキル）

worker では進めにくい Issue（人間がセッションで一緒に確かめたいものなど）は、
セッションで「#<N> を引き取って」と頼む（スキル `.claude/skills/takeover-worker/SKILL.md`）。セッションの AI が
`POST /stop` で worker を止め（Blocked + 🙋）、In Progress・AI Status 空・🙋 なし（state-machine の #19）にして実装・
敵対的レビュー・直しを済ませ、最後に **Review・AI Status 空・🙋（Issue と PR の両方）**（#12）に戻す。
書きこみの隙間に tick が来ても worker が起きないよう、順番を守る（引き取るときは AI Status を空にしてから In Progress、
戻すときは 🙋 を付けてから Review。理由はスキルに書いてある）。
人間が 🙋 を外したあとは、develop 宛ては address-review、topic 宛ては daemon の自動マージ（#23）で、ふつうの流れに戻る。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
