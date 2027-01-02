# autopilot — EPIC の分解・topic・まとめての確認

> autopilot の全体は [`README.md`](README.md)。

EPIC を子に分けてから、topic ブランチに集めるまで。

## decompose の分割戦略（PR 数最小化）

decompose は EPIC を leaf に分割する前に、**「① 1 PR で完結 / ② 数個にまとめる /
③ 細かく分割」の 3 案を明示的に比較**して選ぶ（素直に最大分割しない）。基準は
**各 leaf が 1 実装バジェット（1 run のタイムアウト。checkpoint 導入後は複数ラン跨ぎ可）
に収まる範囲で、「最少かつレビュー単位として一貫した」leaf 群**になること。

分割するのは次のいずれかの理由があるときのみ:

1. 独立して価値がある / 独立してレビューしたい
2. 共有ファイルの衝突を避けたい（並列着手での衝突防止）
3. 1 実装バジェットに収まらない（重い実装・Playwright スクショ多数等）
4. レビュースコープを分けたい

当たらない関連コンポーネントは、別ファイルで衝突しない限り 1 leaf に束ねてよい。
直列依存が残る場合は `autopilot-after`（[`scheduling.md`](scheduling.md#本文ディレクティブ行頭のみ反応)）で順序付ける。分解案コメントには
**なぜこの粒度か（PR 数の根拠）を 1 行**添える。詳細な判断手順は
[`tools/autopilot/prompts/autopilot-decompose.md`](../../tools/autopilot/prompts/autopilot-decompose.md) の A-1 を参照。

## EPIC の扱い

EPIC は「作業項目」ではなく「**トラッカー**」。

1. daemon は **leaf（Kind=Issue）だけ**をキューから拾う。EPIC は分解後キューに入れない。
2. EPIC の Status: `Backlog`(未分解) → `In Progress`(子を追っている) → `Done`(子が全部完了)。
   一時停止は `Icebox`。AI Status は分解完了で `EPIC Decomposed`。進捗は標準の
   「Sub-issues progress」で見る。
3. 「もう十分」のときは **納品スライスを Done + 残りをフォローアップ EPIC** に切り出す
   （半分終わった EPIC を滞留させない）。
4. EPIC を Done にする遷移は **HITL**（未クローズの子がある EPIC を勝手に閉じない）。
5. **分解済み EPIC の Issue 本体には、daemon が sub-issue 進捗 + 人間アクションの sticky
   コメント（`<!-- autopilot-tracker-status -->`）を維持する**（#934）。トラッカー
   （Kind=EPIC または `🧭 tracking`）で非終端・sub-issue が 1 件以上のときだけ出る（分解の前に子が付いていただけの EPIC には出さない）:
   - 未完了時: 完了数/全体数と割合、「すべて閉じたらこの EPIC を Close してください」を表示。
   - 全 sub-issue 完了時: 「この EPIC を Close してください」に文言を切り替える
     （**autopilot は EPIC を自動 Close しない**ので、人間が Close するか Project の
     Status を Close/Done に変更する必要がある。closed にすれば closed-reconcile が
     Project を整合する）。
   sub-issue 進捗は俯瞰ボードの enrichment（`refreshBoard` が既に取得済みの board キャッシュ）を
   再利用するため追加の GraphQL は発生しない。書き込みは本文が変わった tick だけ（冪等 upsert）。

### 人間の確認は EPIC ごとにまとめる（topic への自動マージ・決定待ち）

人間が決めるのは**最初の EPIC の設計**（triage / discuss の方針と decompose の分解案）だけ。そのあと
sub-issue（本文に `autopilot-base: topic/...`）は、topic へのマージまで AI のおすすめで進める。
develop へのマージ（EPIC の draft PR）はこれまでどおり人間。判断は `src/epic-flow.js`（純粋関数）、
daemon 側の実行は `src/epic-merge.js`。

- **分解の前に、先生と生徒のストーリーをはっきりさせる**: EPIC の本文の「## ストーリー」がそろっていないと、`epic-topic ensure` が
  理由を出して止まり、子を作れない。子の本文には、どのストーリーのどの部分を作るかを書く。書き方・道具・検査の正は
  [`epic-story.md`](epic-story.md)。
- **EPIC の子はいつも topic 宛て**: decompose は sub-issue を作る前に `tools/autopilot/bin/epic-topic ensure <EPIC>` で
  topic を決め（EPIC の本文の topic を継ぐ → 子の本文の topic → リモートの `topic/<scope>-<EPIC>` → 無ければ develop から作る。
  判断は `release-check.js` の `decomposeTopicPlan`）、🧱 infra と 🚀 after-release 以外のすべての子の本文に
  `autopilot-base: <topic>` を書く。作ったあとは `epic-topic check <EPIC>`（`childrenMissingTopicBase`）で確かめる。
  EPIC の本文に `autopilot-base:` が無いと子が develop 宛てになり、人間が sub-issue ごとに develop へのマージを頼まれていたため。
  セッションの AI・人間が EPIC の子を手で作ったときも、`epic-topic check` で確かめられる。

- **途中の 🙋 は 3 つだけ**: ① 3 案以上に分かれる判断 ② 直しを 3 回しても Must が残る ③ エラーで続けられない
  （認証・使用量・壊れた環境）。それ以外は worker が結果ファイルの `decisions` に書いて先へ進む
  （契約は `autonomous-contract.md` §2.6）。checkpoint も 🙋 を付けずに続きを再開する。
- **Must の直し**: review が残った Must の数（`mustCount`）を返す。0 なら Review + 🙋 なし（自動マージ待ち）、
  あれば In Progress + Addressing Comments にして address-review が直し、もう一度 review。直した回数は
  review のまとめコメントの round で数え、3 回直しても残ったらその sub-issue だけ Blocked + 🙋 にする。
- **topic への自動マージ**（tick ステップ `applyEpicAutoMerge`）: Review + 🙋 なしで PR の base が `topic/...` のものを、
  CI が通った・コンフリクトが無い・まだ対応していない Request changes が
  無いときにマージする（merge commit）。直後の merge-progression が Project を Close にし、GitHub の Issue を閉じる。
  - **CI のチェックが 0 件の PR はマージしない**。repo-checks（`Secrets, education content and rule paths`）はパスで絞らずどの PR にも付くので、0 件なのは
    Actions が起動していない（GitHub の障害など）ときだけ。チェックが付くまで待つ（理由「CI がまだ起動していません」）。
    30 分続いたら、モニターの daemon のログに「Actions が起動していないかもしれない。GitHub の状態を見る」と
    PR ごとに 1 回出す。CI が動き出せば、ふだんどおり結果を見てマージする。develop を topic に取り込む PR も同じ。
    判断は `epic-flow.js` の `autoMergePlan` と `epic-pr.js` の `topicSyncPlan`。
  コンフリクトは resolve-conflict、CI の失敗と Request changes は Must の直しと同じ流れに回す。
  - **同じ check の run が複数あれば、いちばん新しいものだけで判定する**。流し直しや PR の開き直しで、同じ head に
    同じ check の run が 2 つ付くことがあり、古い失敗を数えると、通っても「CI が落ちています」のままになるため。
    CheckRun は workflow 名 + check 名、StatusContext は context 名でまとめ、開始の時刻（無ければ終わりの時刻）で比べる。
    待ち行列にいる流し直し（時刻が無い・gh のゼロの時刻 `0001-01-01T00:00:00Z`）は、いちばん新しいとみなして待つ
    （判断は `epic-flow.js` の `latestChecks`。`ciStateFromRollup`・`failedCheckNames`・`epic-pr.js` の `previewStatus` が通す）。
  CI の失敗だけで直しが上限に来たとき（Must は 0）は、止めた理由を「Must が残った」とは書かず、
  「直しを 3 回しても CI が落ちたままです（`<落ちた check の名前>`）。レビューの指摘は残っていません」と書く
  （sub-issue の `<!-- autopilot-must-exhausted -->` のコメントと決定待ちの両方。判断は `fixExhaustedEscalation`・
  `failedCheckNames`）。人間が見る所が、レビューのまとめではなく CI になるため。
  🙋 は Issue と PR のどちらかを外せば外れた扱い（PR の 🙋 だけを外しても自動マージの候補になる）。
  - **CI の失敗を読む**（#4258）: worker はジョブのログの本文を取れない（`.claude/rules/ci-failure-logs.md`）。そこで daemon は
    address-review を起こす前に、PR の head の落ちた check-run の `output`（CodeQL の「N new alerts」など）・注釈（path:line・規則・message）・
    落ちた段の名前を集め、worktree の `tmp/autopilot-ci-failures-<issue>.md` に書いて `AUTOPILOT_CI_FAILURES_FILE` で渡す
    （落ちたものが無ければ空。集めるのに失敗しても worker は起こす）。注釈が `Process completed with exit code N.` だけのものは
    「中身なし」と印を付け、流し直しのコマンドと、落ちた段 → 手元で再現するコマンド（`ci-failures.js` の `STEP_REPRO_RULES`。
    `Lint` → `bin/lint-changed` など）を添える。worker は CodeQL を注釈の規則に従って直し（dismiss しない）、中身なしは 1 回だけ流し直すか
    手元で再現してから、それでも分からないときだけ `hitlKind:"environment"` で人間に渡す。
    同じまとめは **`tools/autopilot/bin/ci-failures <PR>`**（Bot のトークンで読む。`--out <file>` で書き出す）で、セッションの AI も出せる。
    判断と整形は `src/ci-failures.js`、集めるのは `src/ci-failures-io.js`。段を足した・名前を変えたときは `STEP_REPRO_RULES` も直す。
- **人間が 🙋 を外したら直しの回数を数え直す**（tick ステップ `applyEpicHumanReleases`）: CI のログ待ちや直しの上限で
  止めた sub-issue の 🙋 を人間が外すと、daemon が PR に `<!-- autopilot-fix-reset round=N -->` のコメントを書く。
  直した回数は印の round を 1 回目として数え直す（直せる回数は最初と同じ 3 回）ので、人間の答えのあとにもう一度直せる
  （まだ対応していない Request changes も、自動マージを待たずに Must の直しの流れで address-review が対応する）。
  🙋 を Issue と PR の両方から外した解除は、自動マージ待ちと同じ形で見分けられないので、CI の失敗や Request changes で
  直しの回数が尽きたときだけ、Issue と PR の timeline の「🙋 を外した」を読む（`getHitlUnlabels`）。いちばん新しい印より後に
  人間が外していれば、外したときの round で印を書き、止めずに直しへ進む（判断は `fixResetRoundFromUnlabels`）。
- **決定待ち**: `decisions`（review の Question・採用しなかった指摘・AI が決めたこと・2 案・3 案以上）と、daemon が
  止めた理由（Must が残った・CI が落ちたまま・想定外の 🙋）を、daemon が EPIC の Issue の「決定待ち」まとめコメント
  （`<!-- autopilot-epic-decisions count=N -->`・1 つ。中に機械用の JSON を base64 で埋める）に書き足す。**書くのは daemon だけ**。
  親の EPIC は REST の `issues/<n>/parent` で引く。指揮役は EPIC を develop へ出す前に、これを決定ページにまとめて確認する。
  - **長さの上限**: 本文が GitHub のコメントの上限（262,144 バイトと見ている）に近づいたら、`renderEpicDecisionsComment` が順に短くする
    （データを brotli で縮めて `br:` を付ける → 「AI が決めたこと」を題だけにする → 止めているもののほかを題だけにする →
    止めているものだけを並べる → その題だけにする → 件数だけにする）。埋めたデータには、いつも全部が同じ並びで残る。読むときは `parseEpicDecisionsData` を使う
    （縮めたものも、縮めていないものも読める）。
    縮めたデータだけで上限を超えると書けない。評価を上限の字数まで書いた決定待ちで、300 件くらいまでが目安。
  - **書けなかったとき**（短くしても入らない・GitHub の失敗・前のデータを読めない）は、書けなかった分を EPIC の別のコメント
    （`<!-- autopilot-decisions-unsaved -->`）に残す。これは確認ページの下書きには入らないので、EPIC を確かめる人が読む。
- **2 案**: おすすめを Issue のブランチで topic へ、もう 1 案を `topic/<epic のブランチ>-alt-<番号>` の draft PR にする
  （`Closes` を書かないので daemon はマージしない）。決定待ちに両方の PR とプレビューを書く。
- **3 案以上**: その sub-issue だけ止め（`hitlKind:"diverge"`）、決定待ちに足す。`autopilot-after` で待つものも止まる。

## topic → develop の draft PR（daemon が作る）

EPIC の子の PR は topic ブランチ宛てで、daemon が CI 通過後に topic へ自動でマージする（`src/epic-merge.js`）。
子を topic にマージしたあと、daemon は **topic → develop の open な PR が無ければ draft で作る**（Bot 名義）。
判断は `src/epic-pr.js`（純粋関数 `epicPrPlan`）、GitHub の読み書きは `project.js`（`getEpicPrFacts` は GraphQL 1 回）。

- 題は `epic: <EPIC の題>`（EPIC の題が `EPIC:` / `epic(scope):` で始まるときは重ねない）。本文の 1 行目は目印 `<!-- autopilot-epic-pr epic=N -->`。
  **本文は daemon だけが書く**（単一ライター。手で直しても次の更新で上書きされる）。
- 本文: EPIC への `Refs #N`（topic → develop のマージで EPIC を閉じるかは人間が決めるので `Closes` にしない）、
  プレビューの URL（`scripts/preview-slug.mjs` と同じ規則の slug。`previewSlug` は同じ値になることをテストで確かめる）、
  sub-issue の一覧と状態（✅ topic に入った / 🚧 作業中 / ⏳ 待ち / ⛔ 閉じた）とそれぞれの PR、
  「develop へのマージは人間がリリース確認のあとで行う」の一文。
- 子を topic にマージするたびに本文を作り直し、**変わったときだけ** PATCH する。
- **人間が作った topic → develop の PR**（目印なし）があれば新しく作らず、本文も書きかえない。代わりに
  目印 `<!-- autopilot-epic-pr-status epic=N -->` のコメント 1 つで進み具合を出す（`upsertMarkedComment`）。
- 子がまだ topic に入っていない・EPIC が閉じている・topic ブランチが無いときは何もしない。
- **起動時に 1 回**（人間の一時停止中は行わない）、最近マージされた PR 100 件から topic 宛ての子を見つけ、
  既に子が topic に入っている EPIC の PR もそろえる（`bootEpicTopicPrs`）。人間が手で topic にマージしたときは、
  次の自動マージか daemon の起動でそろう。
- daemon は develop へのマージをしない（[`release-check.md`](release-check.md) の 5.）。
- 本文のプレビューの節に、**develop と競合していてプレビューが作られないときはそう**書く（`previewStatus` / `previewStatusText`。
  「⚠️ develop と競合しています。プレビューはまだありません」）。CI を待つあいだの状態は、本文を次に直すまで
  古い文として残るので書かない（リリース確認の前の確かめは[`release-check.md`](release-check.md) の `preview-status`）。`getEpicPrFacts` が同じ GraphQL 1 回で
  topic → develop の PR の `mergeable` と CI（`preview-deploy` のジョブ）を読む。

## topic を develop に追従させる（競合したら develop を取り込む）

GitHub は base と競合している PR では `pull_request` の workflow を動かさない。topic → develop の PR が develop と
競合すると CI が 1 つも付かず、**プレビューが一度も作られない**（人間が開くと S3 の AccessDenied になる）。
そこで daemon は、子を topic にマージしたあと（と起動時）に topic → develop の PR の `mergeable` を見て、
競合していたら develop を topic に取り込む（判断は `epic-pr.js` の `topicSyncPlan`、I/O は `epic-merge.js` の
`applyEpicTopicSync` / `runTopicSync`）。

子のマージが起きない EPIC（子が全部済んで**リリース確認**（Release Check）で待つもの・**EPIC Decomposed** のもの）は、
これだけでは見られず、develop が進んで競合しても取りこみが始まらない。そこで、ボードを取り直したあと
（`refreshBoardAndProjectTrackers`）に `applyEpicTopicConflictWatch` が次を行う（一時停止中はしない）。

- ボードを取り直したとき（`POST /refresh`・モニターを見ているあいだの定期の追従・見ていなければ 30 分ごとのアップキープ。
  残量が少なく低い優先の処理を止めているときはしない）に、最短 10 分の間をあけて（`shouldWatchTopicConflicts`）、
  develop 宛ての open な PR の一覧を 1 回だけ読む（`listOpenTopicPrs`）。
- 見る EPIC（`selectTopicConflictWatch`）ごとに、その一覧から topic → develop の PR を選ぶ（`topicPrForEpic`）。
  選ぶ順は、daemon の目印（`<!-- autopilot-epic-pr epic=N -->`）→ 子の `autopilot-base:` から分かる topic →
  本文の `Refs #N` → ブランチ名の末尾の `-N`。リリース確認で待つ EPIC は子が閉じていてボードに載らないので、PR の側から探す。
- `CONFLICTING` なら、取り込む PR（`<topic>-sync-develop`）がもうあるかを 1 回だけ読み、取り込みの対象にする
  （`topicConflictSyncTarget`）。あとは下の 1.〜6. と同じ。
- 追跡中の EPIC は見ない。取り込みに失敗した EPIC と、人間が取り込む PR をマージせずに閉じた EPIC は、そこから 1 日は
  自動では始め直さない（`state.topicSyncFailed`。同じ worker とコメントを繰り返さない・閉じた PR をすぐ作り直さない）。モニターの「コンフリクトを解消してもらう」で始め直せば、失敗の覚えは消える。

1. 取り込むブランチ `<topic>-sync-develop`（`topicSyncBranch`。子の `topic/autopilot-<N>` と取り違えない形）を
   topic の先頭から作り、専用の worktree（`.autopilot-worktrees/issue-sync-<EPIC>`）で develop を **merge** する
   （rebase しない）。競合したら `autopilot-resolve-conflict` の worker に解かせる（子の PR の解消と同じ確かめ方）。
   この worktree に中断したマージ（`MERGE_HEAD`）が残っていて、解消の worker が生きていなければ、先にマージの前へ戻す
   （`abortMerge`。解消の途中の変更は捨てる）。マージの途中ではない未コミットの変更は触らずに断る。
2. push して、topic 宛ての PR（draft にしない・本文は `Refs #<EPIC>`）を作る。topic も develop も取り込み済みでも、
   取り込むブランチが topic より進んでいて PR が無ければ（前に push のあとで PR 作りに失敗した跡）、PR を作る。
   その跡のブランチと topic が競合していれば、topic との競合から worker に解かせる。
   Bot のトークンは寿命が 1 時間で、worker を待つあいだに切れるので、書きこみの直前に毎回取り直す。
   始めのトークンが取れなければ、失敗に数えず（1 日止めず）、次の tick で始め直す。
3. 次の tick から、その PR の CI を見る。通ったら daemon が topic にマージし、topic → develop の PR の本文を直す。
   worker は手元でテストと lint を流さない（コンフリクトの印と構文だけを確かめる。テストと lint は CI）。
   CI が落ちたら、結果が出そろってから、AI が CI のまとめを読んで直し push する。**2 回まで**（`MAX_TOPIC_SYNC_FIXES`・
   `runTopicSyncFix`）。回数は取り込む PR のコメントの目印 `<!-- autopilot-topic-sync-fix pr=<N> round=<R> -->` で数えるので、
   再起動しても数え直さない。手元で流してよいテストは落ちた 1 ファイル。2 ファイル以上は AI が軽いと判断できるときだけで、
   迷ったら人間に確かめる。
4. 解けない・取り込む PR の CI を AI が直せない（2 回直しても落ちる・途中で人間に確かめたい）・また競合したときは、EPIC の Issue に 🙋 のコメントを書いて人間に任せる。
   CI のときは、AI が直そうとして分かったことを添える。コメントですべきことは理由に合わせる。CI が落ちたときは「落ちたテストを直してください。CI が通れば daemon が
   topic にマージします」、競合したときは「競合を解いてください」。
   コメントが書けなかったときは、書けるまで次の tick で書き直す（取り込みの失敗は `state.topicSyncNotices` に本文を覚え、
   取り込みを始め直したら捨てる。取り込む PR の失敗は追跡を残す）。書き直すだけで、取り込みは始め直さない。
5. 人間に渡したあとも、取り込む PR が open のあいだは追跡を消さず（`state.topicSyncs` の `handedOff`）、毎 tick
   PR 1 本ぶんだけ読んで見続ける。人間が直して CI が通り `MERGEABLE` になったら、3. と同じく daemon が topic にマージする。
   人間が自分でマージ・クローズしたら追跡をやめる（覚えている topic → develop の PR の mergeable は古いことがあるので、
   それで取り込みを始め直さない。マージしたときは topic → develop の PR の本文を直す）。
6. コメントは同じ取り込む PR・同じ理由で 1 回だけ（`shouldPostTopicSyncHandoff`）。理由が変わった（CI を直したら
   競合した など）ときだけもう 1 回書く。コメントには目印 `<!-- autopilot-topic-sync-handoff pr=<N> cause=<ci|conflict> -->`
   （`topicSyncHandoffMarker`）を付け、再起動で追跡を失っても、Bot の目印があれば書き直さない（`hasTopicSyncHandoffComment`。
   EPIC のコメントを読むのは、メモリに印が無いときの 1 回だけ）。
7. 競合で人間に渡した取り込む PR は、モニターの EPIC の行の「解消」ボタンでも解ける（`topicConflictButtonPlan`）。
   PR を作り直さず、同じブランチ `<topic>-sync-develop` を origin のブランチに追いつかせて（人間が push していても断られない）から
   topic と develop をそれぞれ merge し、競合を
   `autopilot-resolve-conflict` の worker に解かせて push だけする。そのあとは 3. と同じく CI を待って daemon がマージする。
   解けなければ追跡を人間に渡したまま残す。再起動で追跡を失っていても、取り込む PR が開いていれば（ボタンのときに 1 回だけ
   読む）それを使う。取り込み中・CI 待ち・CI の失敗で人間に渡しているときは何もせず、何を待っているかをモニターに返す。

read は、子を topic にマージしたときに読む `getEpicPrFacts`（もとからある 1 回）に相乗りし、追加は取り込み中の
PR の数だけ（`getPrMergeFacts`）と、子のマージが起きない EPIC の見張りの 10 分ごとの一覧 1 回（見る EPIC が無ければ読まない）。取り込みの追跡は daemon のメモリ（`state.topicSyncs`）に持ち、再起動したら
起動時の `bootEpicTopicPrs` で見つけ直す。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
