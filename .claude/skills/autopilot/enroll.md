# autopilot スキル — B: Issue enroll ショートカット

> `autopilot` スキルの一部。`SKILL.md` のモード判定で、このモードになったときに読む。

ユーザーのメッセージ（Issue の下書きや依頼文）の本文・末尾に **`enroll autopilot`** が
含まれていたら、その内容から **autopilot に最適化した Issue を作成して enroll まで行う**。

1. **本文整形**: `enroll autopilot` の行/語は Issue 本文から**取り除く**。タイトルは
   Conventional Commits 風（`feat(scope): ...` / `fix(scope): ...`）に整え、`:` の後ろは**日本語**で書く
   （`.claude/rules/communication.md`）。必要に応じて
   受け入れ条件（`## DoD` チェックリスト）を補い、ベースブランチ指定があれば行頭に
   `autopilot-base: <branch>`、依存があれば `autopilot-after: #N` を入れる。
2. **作成 + enroll**（すべて bot 名義 `bin/bot-gh`）:
   ```bash
   # 1) Issue 作成（body は Write ツールで tmp/issue-body.md に書いてから）
   bin/bot-gh issue create --repo smalruby/smalruby3-editor \
     --title "<title>" --body-file tmp/issue-body.md --assignee <LOGIN>
   # 2) Project #4 に追加
   bin/bot-gh project item-add 4 --owner smalruby --url <issue-url>
   # 3) フィールド設定（item-edit）: Status / Kind / Size
   #    フィールド/オプション ID は gh project field-list 4 --owner smalruby --format json で都度取得
   ```
3. **最適な値の判断**:
   - **担当者** = 起動中 daemon の assignee（`curl -s localhost:8787/status` の `assignee`。
     取れなければユーザーの login を確認して assign）。未 assign のままだと誰も拾わない。
   - **Kind** = 1 PR で終わる粒度なら `Issue`、分割が要る規模なら `EPIC`
   - **Size**（leaf のみ）= small / middle / large
   - **Status** = 既定 `Sprint Backlog`（即着手）。設計相談から始めたい内容なら
     `New Item`（triage → 必要ならディスカッション）を提案して確認する
   - ラベルは付けない（`🤖 autopilot` は daemon が付与する）
4. **人間の判断が要る Issue なら、質問として出す**（#2565）: 案と AI のおすすめを本文に書くだけにしない。
   本文だけだとモニターの「答える」に出ず、「実装を始めてもらう」（ゴーサイン）の行になり、押すと答えないまま
   🙋 が外れて実装が始まる。🙋 を付けたうえで、案を質問の JSON（形は `docs/autopilot/autonomous-contract.md`
   §2.3 の「worker 以外が質問を出す」）に書き、道具で出す:
   ```bash
   # tmp/questions-<N>.json は Write ツールで書く（選択肢・一行の説明・recommended・相談の評価 evaluation を必ず入れる）
   tools/autopilot/bin/consult-check --questions tmp/questions-<N>.json   # 評価が足りなければ理由が出る
   bin/autopilot-ask <N> tmp/questions-<N>.json
   ```
   評価の欄は `docs/autopilot/consultation.md` の「相談の評価」。AI が決めてよいものは、質問にせず AI が決める。
   終了コード 2 は「コメントは書けたが daemon に届かなかった」。daemon を起こしてからもう一度流す（二重には書かない）。
   案がその場で状態を書き換えるもの（移る・切りかえる・行に印を足す）なら、出す前に影響の範囲を調べ、本文に表を、
   選択肢の `desc` に要約を入れる（`.claude/rules/state-change-impact.md`）。
5. 作成した Issue 番号・URL・設定値（Status/Kind/Size/担当）と、質問を出したかを報告する。

`enroll autopilot` が**複数案件**を含むときは、1 案件 = 1 Issue に分けてから同じ手順を繰り返す。

**infra（`infra/**`）とそれ以外の両方に変更が要る内容なら、必ず分ける**（infra-first・
`.claude/rules/infra/development.md`）。ブランチプレビュー（`preview.smalruby.app`）は stg の API を見るので、まとめると
GUI をプレビューで確認できない:

- 親 Issue（Kind=EPIC）の下に、**infra の sub-issue** と **それ以外の sub-issue** を作る
  （decompose に任せるなら親を EPIC で enroll するだけでよい）。
- infra の sub-issue: **`🧱 infra` ラベル**を付け、`autopilot-base:` は書かない（develop 宛て）。
  本文に「`infra/**` だけ・**後方互換な変更だけ**」「PR は `Refs #N`（prod デプロイ後に workflow が閉じる）」。
- それ以外の sub-issue: 本文の行頭に `autopilot-after: #<infra の sub-issue>` と `autopilot-base: <topic>`
  （topic は `tools/autopilot/bin/epic-topic ensure <EPIC>` で決める・無ければ作る）。
- EPIC の本文には「## ストーリー」（先生と生徒）を、子の本文には `ストーリー: #<EPIC> S1 — …` の行を書く
  （`docs/autopilot/epic-story.md`。`tools/autopilot/bin/epic-story` で書く・確かめる。無いと `epic-topic ensure` が止まる）。
- EPIC の子を手で作ったら、`tools/autopilot/bin/epic-topic check <EPIC>` で全部が topic 宛てかを確かめる
  （🧱 infra・🚀 after-release は除かれる）。EPIC 自身の本文には `autopilot-base:` を書かない
  （書くと分解案の承認を待たなくなる）。
