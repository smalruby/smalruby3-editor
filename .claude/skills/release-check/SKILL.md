---
name: release-check
description: EPIC のリリース確認を、AI が Playwright（ホストの Chrome・headful）で画面を動かし、人間が見守って判定する形で進める。観点を 3〜5 件のまとまりに分けて順に確かめ、答えを確認ページ（artifact）に書き、最後にモニターの操作を頼む。「リリース確認 #<EPIC>」「release-check <EPIC>」「#<EPIC> のリリース確認を手伝って」などで起動する。
---

# release-check — 人間と AI でいっしょに進めるリリース確認

autopilot が EPIC を Release Check にし、観点のコメント（`<!-- autopilot-release-check round=N -->`）と
確認ページ（artifact）を作ったあとの、**人間の確認の段**を AI が手伝うスキル。
仕組み（観点・確認ページ・答えを渡したあと）の正は `docs/autopilot/README.md` の「リリース確認」。

人間への文は、漢字かな交じりの日本語で書く（`.claude/rules/communication.md`）。

## なぜこの形か

- 観点が 10 件ほどあると、人間だけでは最後まで進める気力が続かない。**3〜5 件のまとまり**にすると、やりきれる。
- AI が確かめたあとに観点と結果をまとめて出すと、AI が画面を動かしているあいだ、人間は何を見ればよいか分からない。
  **画面を動かす前に、何を見るかを短く伝える**。
- 会話が要約されても続けられるよう、**答えは決まるたびに確認ページへ下書きとして書く**。

## 1 回目と 2 回目（人間の決め・2026-12-10）

| 回 | 進め方 | 主に見るもの |
|---|---|---|
| **1 回目** | AI が**全部の観点を止まらずに**確かめる（まとまりごとの予告と「進めて」待ちはしない）。見つけたものは、AI のおすすめで topic の直しの Issue にする。**画面を大きく変える直しだけ**、人間に聞く | 機能性（観点のとおりに動くか） |
| **2 回目** | この手順（まとまり → 予告 → 「進めて」→ 確かめる → 結果）で、人間と一緒に進める。予告と結果に**ペルソナの問い**を付ける | 機能性に加えて、ペルソナの目での安全性・操作性 |

- 2 回目は、先に `docs/personas/README.md`（技術の先生（55 歳）・中 2 の生徒・副ペルソナ・3 つの観点の表）を読む。
- 2 回目から、release-check の worker は観点 Rn ごとに問いの行（`- 問い（先生・操作性・分かる）: …`）を書いておく。
  予告では、組の Rn の問いをまとめて使う（選び直さなくてよい。組に合わなければ足し引きしてよい）。確認ページは Rn ごとに
  機能性・安全性・操作性の判定（`aspects`）を持つので、人間の判定はそこに書く（docs/autopilot の「確認ページ」）。
- 3 回目より後は 2 回目と同じ形で進める。

## 0. 始める前に（AI だけで行う）

1. 観点を読む: トラッカー（EPIC の Issue）のコメントから、いちばん新しい `<!-- autopilot-release-check round=N -->` を読む。
   ```bash
   bin/bot-gh api repos/smalruby/smalruby3-editor/issues/<EPIC>/comments --paginate \
     --jq '[.[]|select(.body|test("autopilot-release-check round="))]|last|.body'
   ```
   ここから、round・topic → develop の PR・確認ページの URL・共通の準備・各 Rn（開く・する・OK・出どころ）を取る。
   決定待ち（D1 など）があれば一緒に扱う。
2. 前提を確かめる:
   - プレビューが topic の先頭の版でできているか: `tools/autopilot/bin/preview-status --pr <PR>`。まだなら、待つか人間に知らせる。
   - 確かめる topic の SHA を覚える（`git fetch -q origin <topic> && git rev-parse origin/<topic>`）。
   - 確認ページの db の `answers/round-N` を読む（`db_get`）。もう `submitted` なら、人間に聞いてから進める。
     `draft` があれば、続きから始める。
   - モニターの行が Release Check の人間待ちか: `curl -s localhost:8787/board`。
3. 手元の進み具合のファイルを作る: `$CLAUDE_JOB_DIR/tmp/release-check-<EPIC>/progress.json`（無ければ `tmp/` の下）。
   round・SHA・まとまりの計画・決まった答えを書く。要約のあとはこれと db の下書きから再開する。
4. 画面の確認の決まりを読む: `.claude/rules/scratch-gui/e2e-test.md`（Playwright MCP・data-testid）。
   ログインが要る画面は `.claude/rules/infra/development.md` の「ブランチプレビューで確かめる（stg の API）」。

## 1. 全体を伝えて、まとまりを決める

人間に、次の形で 1 回だけ伝える:

- **概要は 3 行ほど**: 何の EPIC か・何を確かめるか・人間の手が要るところ（ログイン・実機など）。
- **まとまりの一覧**: 観点を **3〜5 件ずつ**のまとまり（第 1 組・第 2 組…）に分ける。各組は題と Rn の番号だけ。
  - 並べ方は R1 からの順でなくてよい。**準備が同じもの**（同じモード・同じ作品・同じログイン）を同じ組にし、
    **人間の手が要るもの**は同じ組に寄せて、人間を呼ぶ回数を減らす。docs を読むだけのものは最後の組にする。
- プレビュー・確認ページのリンクと、Issue の番号・短い題名・PR の番号・GitHub の URL。

人間が「進めて」と言ったら始める。並べ方を直されたら従う。

## 2. まとまりごとに繰り返す

### (1) 予告（画面を動かす前）

予告は、**それだけの返事**にして出し、**人間の「進めて」を待ってから**画面を動かす。中身は次のとおり:

- その組の Rn ごとに **1〜2 行**: 何をして、どうなれば OK か。
- 人間の手が要るもの（ログイン・実機・感じ方の判断）。
- 副作用（stg のデータを変える・戻す、通報やメールが送られうる など）と、AI がどう元に戻すか。
- その組で一緒に答えてもらう**決定待ち**（`D1` など）の一覧。人間の判断が要るものを先に書く。
- **2 回目から**: その組で効くペルソナの問いを、3 つの観点（機能性・安全性・操作性の分かる / 慣れる / 見つける）から
  **2〜4 つ**選んで書く（`docs/personas/README.md` の表から。例:「先生: ボタンの言葉だけで、何が起きるか分かるか」
  「生徒: まちがって本名を書かせる入力欄が無いか」）。全部の問いを並べない。

前の組の後片付け（直しの Issue を作る・下書きを書く）は、予告より**前に**済ませ、予告は返事の**最後**に置く。
人間が「以降は止まらずに」と言ったら、そこからは予告を出してすぐ始めてよい。

- なぜ: 予告を出してすぐ操作を始めると、予告は前の組の報告や操作の記録に埋もれ、人間は何を確かめるかを知らないまま
  見守ることになる（#3218 の第 2 組で、予告が Issue 作りの報告の途中に埋もれ、提示されなかったのと同じになった）。

### (2) AI が確かめる（人間は見守る）

- **Playwright MCP（`mcp__playwright-host__*`・ホストの Chrome・headful）**で操作する。人間はホストの画面で見守る。
- 要所でスクリーンショットを撮り、OK の条件に当たる値（文言・状態・ダウンロードの中身など）は画面か `page.evaluate` で確かめる。
- 観点の中の手順がまちがっている（docs の例がそのままでは動かない など）ときは、そのまま押し通さずに、見つけたこととして残す。
- **人間に頼むこと**（AI ではできない・してはいけない操作）は、はっきり止まって頼む:
  ログイン（Microsoft / Google）・実機への書きこみや電池での動作・音や見た目の感じ方の判断。
  頼むときは、何をして、終わったら何と言えばよいか（「済んだ」など）を書く。
- 秘密の値（`DEV_BYPASS_TOKEN` など）は、会話と画面には出してよいが、GitHub・コミット・確認ページには書かない。

### (3) 組の結果を伝える

組が終わったら、Rn ごとに次をそろえて伝える:

- **AI の判定**（OK / NG）と、根拠（見た値・文言）を 1〜2 行。確かめていない部分は「未確認」と書く。
- **2 回目から**: 予告で選んだペルソナの問いへの、AI の見立て（例:「先生ならここで止まる。〜の言葉が分からない」）を
  観点ごとに 1 行。AI のなりきりは実際の先生・生徒の代わりではないので、迷ったものは人間の感覚に判定を任せる。
- **気になった点**と**直しの案**。案があるときは、答え方の選択肢を付ける:
  - `Rn: ok` — そのまま OK
  - `Rn: ok (a)` — OK。気になった点は後回しの Issue にする（EPIC の外の不具合は develop 宛て。後回しの EPIC があればその sub-issue）
  - `Rn: ng (b)` — NG。この EPIC の topic 宛ての Issue で直す
  - `(c)` — 問題にしない
  - AI のおすすめを 1 つ選び、理由を 1 行で書く。
- 最後に「`R1: ok` のように答えてください」と答え方を示す。

### (4) 人間の答えを受けて反映する

- 直しの Issue が要るなら、**その場で AI が作る**（`bin/bot-gh issue create`）:
  - topic 宛て: 本文の行頭に `autopilot-base: <topic>`、EPIC の sub-issue にする（GraphQL の `addSubIssue`）。
  - develop 宛て: `autopilot-base:` を書かない。本文に「EPIC #N のリリース確認の Rn で見つけた」と書く。
  - 題名は日本語（`.claude/rules/communication.md`）。担当・Project #4（Status・Kind・Size）・🙋 は `.claude/rules/human-wait.md` の表に合わせる
    （すぐ autopilot に任せるなら Sprint Backlog・🙋 なし。後回しなら 🙋 あり）。
  - 本文の小さな直し（docs の例など）は、人間が「この topic で」と言えば、AI が topic 宛ての PR を作り、CI のあとマージしてよい（`.claude/rules/topic-branches.md`）。
- 答えを **確認ページの db に下書きで書く**（`answers/round-N`・`status: "draft"`・下の形）。progress.json も更新する。

## 3. 全部終わったら

1. 答えをまとめて、検査を通す:
   ```bash
   node -e 'const {normalizeReleaseReviewBody}=require("./tools/autopilot/src/release-check.js");
   const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
   console.log(JSON.stringify(normalizeReleaseReviewBody({...d,issue:<EPIC>,source:"page"})).slice(0,200))' <answer.json>
   ```
   `ok: true` を確かめてから、確認ページの db に `status: "submitted"` で書く（`db_write`・`ifVersion` は直前の `db_get` の版）。
2. `comment` には「AI と人間がいっしょに確かめた答え」「作った Issue の番号（二重に作らないでください）」「topic に入れた直しの PR」を書く。
3. 確かめているあいだに topic が進んだ（SHA が変わった）ときは、そのことと、変わった中身が確認に響くかを人間に伝える。
4. **セッションの AI が daemon に「AI に渡す」を頼む**（モニターの行の「答えを AI に渡す」と同じ呼び先の `POST /delegate`）。
   合言葉は daemon が書いたファイルから読んでヘッダに付け、**値を出力しない**（`echo` しない・ログに出さない）:
   ```bash
   PORT=8787
   curl -sS -X POST -H "X-Autopilot-Token: $(cat /tmp/autopilot-http-token-$PORT)" \
     -H 'content-type: application/json' -d '{"issue":<EPIC>}' -w '\nHTTP %{http_code}\n' "localhost:$PORT/delegate"
   ```
   - HTTP 200 で返事が `ok: true`（`nextPhase` は `release-check`）なら渡せた。daemon が 🙋 を外し、release-check の worker が確認ページの答えを読む。
   - daemon が動いていない（合言葉のファイルが無い・つながらない）・断られた（`ok: false`・HTTP 4xx / 5xx）ときは、
     これまでどおり人間に頼む: 「#<EPIC> の行の『答えを AI に渡す』（主ボタン『確認ページを開く』の右）を押してください」。
     断られた理由（`error` の文）を添える。
5. 人間に報告する。渡せたときは「答えを AI に渡しました」と書き、次の人間の操作を添える:
   全部 OK なら、release-check の worker が確かめたあと、topic → develop の PR を人間が GitHub で Approve してマージする
   （`.claude/rules/merge-and-release.md` の時間に注意）。NG があれば、worker が直しの sub-issue を作るのを待つ。
   Issue の番号・短い題名・PR の番号・GitHub の URL をそろえる（`.claude/rules/communication.md`）。

## 確認ページの答えの形

```json
{"schema":1,"round":1,"status":"draft","results":[{"id":"R1","verdict":"ok","note":"..."}],
 "decisions":[],"comment":"...","updatedAt":1796688371442}
```

- `verdict` は `ok` / `ng`。まだ決まっていない Rn は `results` に入れない。
- `decisions` は決定待ち（D1 など）があるときだけ。形は確認ページのテンプレート（`tools/autopilot/templates/release-check/template.html`）に合わせる。
- `note` には、見た事実・未確認の部分・作った Issue の番号を書く。秘密の値は書かない。

## Playwright のこつ

- **確かめは 1 つのブラウザのセッションで通す**。観点ごとにブラウザを立ち上げ直してログインし直すと、それだけで何分もかかる
  （headless の確認も同じ。言語を変えるときだけ立ち上げ直す）。終わったら閉じ、残ったプロセスが無いかを確かめる。
- `browser_run_code_unsafe` で、まとまった操作を 1 回で行うと速い。エディタは `window.smalruby.vm`・`monaco.editor.getEditors()[0]` が使える（`CLAUDE.md` の Debug Globals）。
- 拡張機能を使う確認は、URL に `tab=code` を付ける（日本語のタブで開くと、日本語モードの制限で拡張機能が出ないことがある）。
- ほかの要素がクリックを奪う（`intercepts pointer events`）ときは、それも見つけたこととして残し、確認は `dispatchEvent('click')` で続ける。
- ダウンロードの中身は `page.waitForEvent('download')` → `createReadStream()` で読む。
- 終わったら、開いたタブを閉じる。
