---
name: release-check
description: EPIC のリリース確認の人間の回（AI の回は autopilot が人間を待たずに、NG が 0 になるまで・上限 4 回行う）を、人間と一緒に進める。AI が headless の Playwright で画面を動かし、観点ごとに撮った画面を確認ページ（artifact）に載せ、人間がその画面を見て判定する。答えを確認ページに書き、最後に AI に渡す。「リリース確認 #<EPIC>」「release-check <EPIC>」「#<EPIC> のリリース確認を手伝って」などで起動する。
---

# release-check — 人間と AI でいっしょに進めるリリース確認

autopilot が EPIC を Release Check にし、観点のコメント（`<!-- autopilot-release-check round=N -->`）と
確認ページ（artifact）を作ったあとの、**人間の確認の段**を AI が手伝うスキル。
仕組み（観点・確認ページ・答えを渡したあと）の正は `docs/autopilot/release-check.md`。

人間への文は、漢字かな交じりの日本語で書く（`.claude/rules/communication.md`）。

## なぜこの形か

- 観点が 10 件ほどあると、人間だけでは最後まで進める気力が続かない。**3〜5 件のまとまり**にすると、やりきれる。
- AI が確かめたあとに観点と結果をまとめて出すと、AI が画面を動かしているあいだ、人間は何を見ればよいか分からない。
  **画面を動かす前に、何を見るかを短く伝える**。
- 会話が要約されても続けられるよう、**答えは決まるたびに確認ページへ下書きとして書く**。
- 確認ページ・観点・AI の見立てに書く Issue / PR の番号は、いつも GitHub へのリンクにする（人間が番号を調べ直さなくて済むように）。
  テンプレートの確認ページは、本文の `#N`・`PR #N` を自分でリンクにする。テンプレートの外で HTML を書くときは
  `tools/autopilot/bin/linkify-issue-refs <page.html>` を通す。

## 回ごとの進め方（人間の決め・2026-12-13・2026-12-17 #3911）

| 回 | 誰が・どう進めるか | 観点 | 主に見るもの |
|---|---|---|---|
| **AI の回**（round 1 から、AI の NG が 0 になるまで。上限 4 回） | **autopilot が人間を待たずに**行う。release-check の worker が観点をまとめ、headless でプレビューを確かめ、NG と気になる点を topic の直しの sub-issue にする（後回しを作らない）。線引きで後続へ出すものは、人間に聞かずに後続の EPIC に入れる。合意したストーリーが成り立たないものだけ、評価を付けた質問で聞き（結果の `followUps`）、ほかの直しは止めない | 1 回目は通しの観点。2 回目からは前の観点を全部と、直したところとその周りの状態（状態の表の組み合わせを全部） | 1 回目は機能性。2 回目からはペルソナの目での機能性・安全性・操作性 |
| **人間の回**（AI の回が終わった次の round から） | **人間とセッションの AI が組ごとに**進める（このスキルの「1.」〜「3.」）。コンテナの AI が headless でできるところまで確かめ、**観点ごとに画面を撮って確認ページに載せる**。ログインなど、残ったものは**ホストの AI のセッション**が引き継いで確かめる。人間は確認ページで、画面を見ながら観点を判定する | **相談するもの・AI では確かめられないもの・最後の通しの確認**の 3 つだけ。AI が直して確かめたものは仕様として扱い、載せない。上限に届いて終わったときは、残っている NG を冒頭に書く | 人間の目での最終の確認 |

- 「回」は autopilot の round（観点のコメントの `round=N`）と同じ数。AI の回かどうかは `release-check.js` の `isAiReleaseRound`
  （`aiReleaseEndRound` が、AI の結果の NG が 0 の round か上限の round を返す。AI の回からやり直したときは、目印の round から数える・#3944）。
  仕組みの正は `tools/autopilot/prompts/parts/release-check-verify.md`と `docs/autopilot/release-check.md` の「回ごとの進め方」。
  相談するか AI のおすすめで進めるかの線引きの正は `docs/autopilot/consultation.md` の「リリース確認の線引き」。
- 人間の回の 2 回目より後（人間の回で NG が出て直したあと）は、同じ形で進める。ただし、前の回で人間が OK と答え、そのあとの直しが
  画面に触れていない観点は、worker が OK を引き継いでいる（観点の本文の `- 引き継ぎ: round R で OK`・確認ページのカードの
  「↩ round R から引き継ぎ」。答えは初めから OK で埋めてある・#3888）。**引き継いだ観点は組に入れず、確かめ直さない・画面も撮らない**。
  予告の初めに「round R の OK を引き継いだ観点: R1, R4 …（確認ページで初めから OK。変えたいときだけ変えてください）」と伝える。
  直しが画面に触れた観点は変わった条件だけを、NG だった観点は直しが効いたかだけを確かめる（観点のコメントのとおり）。
- 引き継いだ観点（解決済みを含む）は、確認ページの「引き継ぎ・解決済み」の欄に畳んである。前の回で答えた決定待ちは
  答え済みの値で埋まり「↩ round R で答え済み」の札が付く。**組で見せるのは、確かめる観点と「🆕 新しい」決定待ちだけ**にし、
  答え済みのものは「変えたいものだけ言ってください」と一言で済ませる（#4564）。
- 人間が「もう聞かなくてよい」と言った観点は、確認ページで OK にしたうえで「🗂 解決済みにする（次から聞かない）」を押してもらう
  （チャットの答えを AI が写すときは、その観点の答えに `resolved: true` を入れる）。次の round では引き継ぎとして畳まれる。
- **このスキルを使うのは人間の回から**。モニターで EPIC が Release Check・🙋 あり・AI の回が終わったあとの round になったら始める。
  AI の回のあいだに人間から頼まれたら、autopilot の進み具合（トラッカーの観点・AI の結果・作った直し）をまとめて伝えるだけにし、
  AI の回の答えをセッションで書かない（worker と二重になる）。autopilot が止まっている・使えないときだけ、セッションの AI が
  下の「autopilot を使えないとき」の形で AI の回を代わりに行ってよい。
- 人間の回を始める前に、AI の回の結果（トラッカーの「AI（autopilot）がプレビューで確かめた」のコメント）と、観点のコメントの
  冒頭にある「人間に見てほしいこと」「直しきれなかった NG」を読み、組の予告に入れる。
- **AI の回からやり直す**（#3944）: 人間の回に入った EPIC で、AI でも確かめられる観点が多く残っている・古い決まり（後回しあり）で
  AI の回を終えた、などのときは、人間に相談する前に AI の回からやり直させる。セッションの AI は次の手順で行う:
  1. モニターで EPIC が Release Check・🙋 あり・人間の回であることと、worker が走っていないことを確かめる。
  2. `tools/autopilot/bin/release-ai-redo <EPIC>` を流す（daemon の `POST /release-check/ai-redo`。モニターの行の ⋯
     「🔁 AI の回からやり直す」と同じ）。daemon がトラッカーに `<!-- autopilot-release-ai-redo from=N -->` を書いて 🙋 を外す。
     出力の `from` が、やり直しの最初の AI の回の round。
  3. 人間にまだ**送っていない**確認ページの答えがあれば、やり直しでは使わないことを伝える（送った答えは引き継ぐ）。
     送りたい答えがあれば、2. の前に送ってもらう。
  4. あとは autopilot が AI の回を NG が 0 になるまで（上限は N から 4 回）進め、人間の回の観点を 3 つにまとめ直して 🙋 で返す。
     そのあいだ、このスキルで AI の回の答えを書かない。
- 人間の回の NG（AI の回を通った観点を人間が NG にしたもの）と、決定待ちでおすすめと違う答えは、確認ページの答え
  （`bin/release-page-answer.js`）とモニターの「確認の結果を書く」が、理由が無くても下書きの学びとして**自動でためる**（#4512）。
  このスキルで同じ答えを `autopilot-learn` でためない（2 件になる）。
- それ以外で人間の判断が AI のおすすめと違ったもの（組の途中の会話で分かったことなど）は、理由が無くても下書きとしてためる
  （`tools/autopilot/bin/autopilot-learn --root /app --kind persona --draft --origin release-check --ref "#<EPIC>/r<round>/<Rn>-session" ...`。
  理由が分かれば `--reason` に入れる）。たまったら、モニターの「📚 学び」の見直し（#4488）で
  `docs/personas/README.md` の「人間の判断から分かったこと」などに PR で足す（#3911 の Q6）。

### autopilot を使えないとき（AI の回をセッションで行う）

- 1 回目: 0. の準備のあと、1.〜2. の予告・「進めて」待ちを飛ばして、全部の観点を通しで確かめる。観点ごとの判定と作った直しの Issue を、
  確認ページの答えに書いて送り、AI に渡す（3.）。
- 2 回目から: 先に `docs/personas/README.md` を読み、観点ごとにペルソナの問いに沿って機能性・安全性・操作性を `ok` / `ng` / `na` で決める。
  迷うもの・気になる点は NG にして直しの Issue にする（後回しにしない）。NG が無いときは答えを**送らない**（送ると全部 OK で終わり、
  人間の確認が無いまま develop へ進むため）。AI の見立ては画面の文書（`shots/round-N` の `aiNote`）に書き、同じ round のまま人間の回に進む。

### 人間の回（人間と組ごと・画面を確認ページに載せる）

- 1.〜2. の形（全体を伝える → 組ごとに予告 →「進めて」→ 確かめる → 結果）で、人間と一緒に進める。予告と結果には、
  その組の Rn の問いを使う（選び直さなくてよい。組に合わなければ足し引きしてよい）。
- **コンテナでできるところまで確かめ、残りはホストの AI のセッションに引き継ぐ**（人間の決め・2027-01-01）。コンテナで完璧にしようとしない。
  - コンテナの画面は **headless** で動かし（`tools/autopilot/bin/pw-check`・`tools/playwright-verify/on-preview.mjs`・Playwright MCP の
    `playwright`）、撮った画面を確認ページに載せる。画面だけで決められる観点は、人間がそれを見て判定する。
  - 画面だけでは決められない観点（本物のログイン・音・メッシュの 4 分割・触って確かめたいもの など）は、下の「ホストに引き継ぐ」。
  - コンテナから、ホストの Chrome は使わない。
- **観点ごとに、人間が観点を判定できる画面を撮る**（下の「画面を撮って確認ページに載せる」）。1 つの観点に何枚でもよい
  （操作の前と後、先生と生徒の画面、PC とスマホの幅 など）。組を終えるたびに確認ページに載せ、結果の報告に「確認ページに載せた」と書く。
- 人間は確認ページで、画面を見て**観点ごとに OK か「気になる」の 1 つ**を選ぶ（人間の決め・2026-12-28）。機能性・安全性・操作性を
  確かめるのは AI の役目なので、人間に押させない・聞かない。AI の結果を `shots/round-N` の `aspects` に書く（ページは 1 行で見せ、
  くわしい中身は畳む）。**確かめていないものは入れない**。本物のアカウントなどが要る観点では「今回は確かめない」も選べる
  （OK と分けて記録し、リリースは止めない）。AI は答えの文書（`answers/round-N`）を書かない。AI の見立ては `aiNote` に書く。人間がチャットで答えたときだけ、AI がその答えを下書きに写す。
- **確認にかかった時間は自動で残す**（測るために人間に作業を頼まない・人間の決め・2026-12-31）。人間がページのボタンを押せば
  ページが残すので、AI は何もしない。**人間がチャットで進めたときだけ**、AI が db の `timing/round-N` に時刻を足す（下の「時刻の記録」）。
- 人間が「答えた」と言ったら、**セッションの AI がすぐ** 3. の 4（`POST /delegate`）から続け、マージのお願い（3. の 5）まで止まらずに進める
  （人間の決め・2026-12-28。別のセッションに受け渡しを頼んで 25 分空いた）。

### ホストに引き継ぐ（受け入れ確認）

コンテナでできることが済んだら、残りの観点を、**ホストの AI のセッション**が人間といっしょに確かめる。

1. 【コンテナの AI】指示書を書いて人間に渡す（置き場・sha256・引き継ぎのプロンプトは `.claude/rules/host-handoff.md` の「流れ」）。中身:
   - EPIC と PR の番号・プレビューの URL・確かめる版（`version.json` の `commitId`）・確認ページの URL と round。
   - **残りの観点**: Rn ごとに、開く・する・OK の条件と、コンテナで分かったところ・確かめられなかった理由。
   - 要る準備（アカウントの種類・stg に作ったクラスや課題の名前）。秘密の値は書かない。
2. 【ホストの AI】指示書を確かめて人間に見せ、承認を得てから、ホストの headful のブラウザ（`tools/host-playwright-mcp.sh`）で動かす。
   ログインは人間がする。借りるたびに承認を得て、終わったら残さない。
3. 【人間】ホストの画面と、確認ページで判定する。【ホストの AI】撮った画面と見立てを、同じ確認ページの同じ round に足す
   （個人の情報が写った画面は載せない）。見つけた不具合は、この EPIC の直しの Issue にする。
4. 【ホストの AI】`RESULT.md` に、Rn ごとの結果だけを書く。確かめられなかったものは、そう書いて残す（人間は「今回は確かめない」を選べる）。
   人間が「答えた」と言ったら、下の 3. の 4 から続ける。

### 相談を出す前に、セッションの AI が自分で評価する（#5319）

決まりと欄の正は `docs/autopilot/consultation.md` の「相談の評価」。

- **前の AI のおすすめを、そのまま人間に渡さない。** 観点のコメントに書いてある影響・案の評価・根拠を、自分で画面と
  `docs/personas/README.md`・`docs/autopilot/learned/`・関係する `.claude/rules/` に当てて確かめてから出す。違っていたら、
  観点のコメントを直して（PATCH）、確認ページを作り直す。
- **線引きで AI が決めてよいものは相談しない。** 先生と生徒の画面の食い違い、画面のあいだの順や名前の食い違いは、
  相談から外して直しの Issue にする（「(4) 人間の答えを受けて反映する」の NG と同じ形）。
- **相談をまとめて「全部おすすめで」と頼まない。** 相談 1 つごとに、先生と生徒への影響・案ごとの評価・おすすめと根拠を見せて、1 つずつ答えてもらう。
- **「見送り」をそのまま「おすすめ」にしない。** 根拠が作る側の都合（ぶつかりが増える・まれ・範囲の外）だけなら、評価し直す。
- おすすめが全部「このまま」なら、出す前に 1 度だけ評価を見直す。
- 評価の無い相談が残っていないかは、`tools/autopilot/bin/consult-check --points <観点のコメントの本文>` で確かめる。
  残っていると、確認ページの下書き（`release-page-render.js`）も止まる。
- 決定待ち（D1 など）の評価が無くて下書きが止まったら、自分で評価して JSON に書き、`--evaluations <JSON>` で補う（形は README の同じ節）。

## 0. 始める前に（AI だけで行う）

1. 観点を読む: トラッカー（EPIC の Issue）のコメントから、いちばん新しい `<!-- autopilot-release-check round=N -->` を読む。
   ```bash
   bin/bot-gh api repos/smalruby/smalruby3-editor/issues/<EPIC>/comments --paginate \
     --jq '[.[]|select(.body|test("autopilot-release-check round="))]|last|.body'
   ```
   ここから、round・topic → develop の PR・確認ページの URL・共通の準備・各 Rn（開く・する・OK・出どころ）を取る。
   決定待ち（D1 など）があれば一緒に扱う。相談は、上の「相談を出す前に、セッションの AI が自分で評価する」のとおり確かめる。
2. 前提を確かめる:
   - プレビューが topic の先頭の版でできているか: `tools/autopilot/bin/preview-status --pr <PR>`。まだなら、待つか人間に知らせる。
   - 確かめる topic の SHA を覚える（`git fetch -q origin <topic> && git rev-parse origin/<topic>`）。
   - 確認ページの db の `answers/round-N` を読む（`db_get`）。もう `submitted` なら、人間に聞いてから進める。
     `draft` があれば、続きから始める。
   - モニターの行が Release Check の人間待ちか: `curl -s localhost:8787/board`。
3. 手元の進み具合のファイルを作る: `$CLAUDE_JOB_DIR/tmp/release-check-<EPIC>/progress.json`（無ければ `tmp/` の下）。
   round・SHA・まとまりの計画・決まった答えを書く。要約のあとはこれと db の下書きから再開する。
4. 画面の確認の決まりを読む: `.claude/rules/scratch-gui/e2e-test.md`（Playwright MCP・data-testid。はじめての端末での入り方は
   「教科書にそろえた最初の画面での入り方」）。
   ログインが要る画面は `.claude/rules/infra/development.md` の「ブランチプレビューで確かめる（stg の API）」。

## 1. 全体を伝えて、まとまりを決める

人間に、次の形で 1 回だけ伝える:

- **概要は 3 行ほど**: 何の EPIC か・何を確かめるか・人間の手が要るところ（ログインなど）。
- **まとまりの一覧**: 観点を **3〜5 件ずつ**のまとまり（第 1 組・第 2 組…）に分ける。各組は題と Rn の番号だけ。
  - 並べ方は R1 からの順でなくてよい。**準備が同じもの**（同じモード・同じ作品・同じログイン）を同じ組にし、
    **人間の手が要るもの**は同じ組に寄せて、人間を呼ぶ回数を減らす。docs を読むだけのものは最後の組にする。
- プレビュー・確認ページのリンクと、Issue の番号・短い題名・PR の番号・GitHub の URL。

人間が「進めて」と言ったら始める。並べ方を直されたら従う。

## 2. まとまりごとに繰り返す

### (1) 予告（画面を動かす前）

予告は、**それだけの返事**にして出し、**人間の「進めて」を待ってから**画面を動かす。中身は次のとおり:

- その組の Rn ごとに **1〜2 行**: 何をして、どうなれば OK か。
- 人間の手が要るもの（ログイン・感じ方の判断。iPad・スマホの実機での確認は頼まない）。
- 副作用（stg のデータを変える・戻す、通報やメールが送られうる など）と、AI がどう元に戻すか。
- その組で一緒に答えてもらう**決定待ち**（`D1` など）の一覧。人間の判断が要るものを先に書く。
- その組の**相談**は、1 つごとに、先生と生徒への影響・案ごとの評価・おすすめと根拠・人間にしか決められない理由を書く。
- **人間の回**: その組で効くペルソナの問いを、3 つの観点（機能性・安全性・操作性の分かる / 慣れる / 見つける）から
  **2〜4 つ**選んで書く（`docs/personas/README.md` の表から。例:「先生: ボタンの言葉だけで、何が起きるか分かるか」
  「生徒: まちがって本名を書かせる入力欄が無いか」）。全部の問いを並べない。

前の組の後片付け（直しの Issue を作る・下書きを書く）は、予告より**前に**済ませ、予告は返事の**最後**に置く。
人間が「以降は止まらずに」と言ったら、そこからは予告を出してすぐ始めてよい。

- なぜ: 予告を出してすぐ操作を始めると、予告は前の組の報告や操作の記録に埋もれ、人間は何を確かめるかを知らないまま
  見守ることになる（#3218 の第 2 組で、予告が Issue 作りの報告の途中に埋もれ、提示されなかったのと同じになった）。

### (2) AI が確かめる

- headless の Playwright で操作する（上の「人間の回」）。人間は見守らなくてよい。
- 要所でスクリーンショットを撮り、OK の条件に当たる値（文言・状態・ダウンロードの中身など）は画面か `page.evaluate` で確かめる。
- 観点の中の手順がまちがっている（docs の例がそのままでは動かない など）ときは、そのまま押し通さずに、見つけたこととして残す。
- **人間に頼むこと**（AI ではできない・してはいけない操作）は、はっきり止まって頼む:
  マイコンのボードへの書きこみや電池での動作・見た目の感じ方の判断。本物のログイン（Microsoft / Google）と音は「ホストに引き継ぐ」。
  頼むときは、何をして、終わったら何と言えばよいか（「済んだ」など）を書く。
- 秘密の値（`DEV_BYPASS_TOKEN` など）は、会話と画面には出してよいが、GitHub・コミット・確認ページには書かない。

### (3) 組の結果を伝える

組が終わったら、Rn ごとに次をそろえて伝える:

- **AI の判定**（OK / NG）と、根拠（見た値・文言）を 1〜2 行。確かめていない部分は「未確認」と書く。
- **人間の回**: 予告で選んだペルソナの問いへの、AI の見立て（例:「先生ならここで止まる。〜の言葉が分からない」）を
  観点ごとに 1 行。AI のなりきりは実際の先生・生徒の代わりではないので、迷ったものは人間の感覚に判定を任せる。
- **気になった点**と**直しの案**。案があるときは、答え方の選択肢を付ける:
  - `Rn: ok` — そのまま OK
  - `Rn: ng (b)` — NG。この EPIC の topic 宛ての Issue で直す
  - `Rn: ok (a)` — OK。気になった点は後回しの Issue にし、「<EPIC> のフォローアップ」の EPIC の子にする（この EPIC の確認は止めない）。**EPIC の目的の外に広がるものだけに使い、既定のおすすめにしない**
    （#3911。既存の機能の直しは不具合か UI・UX の改善なので、気になる点はこの EPIC で直す）
  - `(c)` — 問題にしない
  - AI のおすすめを 1 つ選び、理由を 1 行で書く。気になる点があるなら、おすすめはふつう `ng (b)`。
- 最後に「`R1: ok` のように答えてください」と答え方を示す。

### (4) 人間の答えを受けて反映する

- 直しの Issue の本文に NG の直し方の案を書くとき、その案がその場で状態を書き換えるもの（移る・切りかえる・行に印を足す）なら、
  影響の範囲（読み書きする所・いつ消えるか・別の経路・受け入れる振る舞い）も書く（`.claude/rules/state-change-impact.md`）。
- 直しの Issue が要るなら、**その場で AI が作る**（`bin/bot-gh issue create`）:
  - **NG（(b)）**: この EPIC の topic 宛て。本文の行頭に `autopilot-base: <topic>`、EPIC の sub-issue にする（GraphQL の `addSubIssue`）。
  - **後回し（(a)）**: 本文に「EPIC #N のリリース確認の Rn で見つけた」と書いて Issue を作り（`autopilot-base:` は書かない）、
    **`tools/autopilot/bin/epic-followup add <EPIC> <Issue>`** で「<EPIC> のフォローアップ」の EPIC の子にする。
    道具は、フォローアップの EPIC を探し（無ければ作る・2 回目からは同じものに足す）、子をその sub-issue にし（親があれば付けかえる）、
    本文の行頭を `autopilot-base: <フォローアップの topic>` と `autopilot-after: #<EPIC>` にする
    （元の EPIC が develop に入ってから着手する。確認中の topic とぶつからない）。
    フォローアップの EPIC は元の EPIC の sub-issue にしない。EPIC の外の develop 宛ての単発の Issue にはしない
    （人間が 1 つずつマージすることになり、確認もまとめられない）。
  - 決定待ち・コメントで「後で」とされたものも、後回し（(a)）と同じにする。
  - 題名は日本語（`.claude/rules/communication.md`）。担当・Project #4（Status・Kind・Size）・🙋 は `.claude/rules/human-wait.md` の表に合わせる
    （NG の直しは Sprint Backlog・🙋 なし。後回しの子は Icebox。フォローアップの EPIC を始めるときに動かす）。
    道具が**フォローアップの EPIC を作ったとき**（出力の `created` が true）は、その EPIC も Project #4 に入れ、
    Kind=EPIC・Status=Backlog・AI Status=EPIC Decomposed・🙋・列「段階」は `⏸ まだ設計できない`・担当は元の EPIC と同じにする（「分解済みの EPIC」の形）。
    **Project #4 には必ず入れる**（入れないと誰も見ずにたまる・#3785）。人間の判断が要るものは 🙋 を付けて、評価 `evaluation` を付けた質問を `bin/autopilot-ask` で出す（`.claude/rules/human-wait.md`）。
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
   全部 OK なら、release-check の worker が確かめ、daemon が topic → develop の PR の draft を外す。AI は結果のコメント
   （`autopilot-release-result` の `allOk=1`）と、PR が draft でないことを確かめてから、人間に GitHub での Approve とマージを頼む
   （マージの時間は問わない。本番へ出す時間はデプロイの側が守る。頼むときはリリースの分類を添える・
   `.claude/rules/merge-and-release.md` の「リリースの分類」）。NG があれば、worker が直しの sub-issue を作るのを待つ。
   Issue の番号・短い題名・PR の番号・GitHub の URL をそろえる（`.claude/rules/communication.md`）。

## 画面を撮って確認ページに載せる（人間の回）

確認ページは db の `shots/round-N` を見張り、観点のカードに画面と「AI の見立て」を並べる（開いたままでも増える）。
形の正は `tools/autopilot/src/release-page.js` の `normalizeReleaseShots`（ページも同じ決まりで読む）。

1. **確認ページに `assets` を宣言する**（1 回だけ）: `read_declaration` で見て、`assets` が無ければ
   `declare_capabilities` で `{"db": {}, "assets": {}}` にする（いまの宣言を全部書く。`db` を落とさない）。
   新しい確認ページは、worker がはじめから両方を宣言して作る。
2. **撮る**: ホストの `browser_take_screenshot` を **`filename` を付けずに**呼ぶ（付けると `/app/<名前>` に解かれて失敗する）。
   画は MCP の出力先（共有の checkout の `tmp/`。コンテナの `/app/tmp/`）に自動の名前で入る。判定に要る所が読めるように、
   要る部分だけを撮る（`ref` で要素を指す）か、窓の大きさを合わせてから撮る。撮った画は Read で開いて、要る所が写っているかを確かめる。
3. **載せる**: `upload_asset` で確認ページに上げる（1 回に 25 枚まで）。返る `opaque_id` を `asset` に使う。
   ページが古いテンプレート（データに `shotsDoc` が無い）なら、画面は出ない。そのときは `node tools/autopilot/bin/release-page-render.js`
   で同じ観点からページを作り直し、同じ artifact に publish する（worker の手順の「確認ページ」と同じ。`lead` だけを足す）。
4. **書く**: `shots/round-N` を `db_get` で読み、観点の画面を足して `db_write`（`ifVersion` は直前の版）。書く前に
   `normalizeReleaseShots(<文書>, N)` が `ok: true` になることを確かめる。

```json
{"schema":1,"round":3,"updatedAt":1796688371442,
 "points":{"R1":{"shots":[{"asset":"600085e4…","caption":"保存したあと。単元1 の課題が先に並ぶ"}],
                  "aiNote":"先生: 見出しの「単元」で迷わない。生徒: 名前の欄が無い",
                  "aspects":{"function":"ok","safety":"ok","usability":"ok"}}}}
```

- 1 つの観点に 12 枚まで。`caption`（200 字まで）は、その画面で何を見ればよいか（「保存したあと。〜が出る」）を書く。
- 画面に秘密の値（`devlogin=` の付いた URL のアドレス欄など）・実在の生徒の名前を写さない。stg のデータは確認用に作ったものだけにする。
- まちがえて上げた画は、`shots/round-N` から外してから `delete_asset` で消す（自分が上げたものだけ）。
- 上げ終えた画は、`/app/tmp/` から消す（画面に stg のデータが写っているため）。

## 時刻の記録（人間の回・チャットで進めたときだけ）

ページのボタンを押さずにチャットで進めた分だけ、AI が `timing/round-N` に書く。人間に時刻を聞かない・ボタンを押すよう頼まない。

| チャットでの出来事 | 足す記録の `type` |
|---|---|
| 最初の「進めて」 | `start` |
| 最初の答え（`R1: ok` など） | `first-answer` |
| 「ちょっと待ってて」など | `pause`（戻ってきたら `resume`） |

```json
{"schema":1,"round":3,"events":[{"type":"start","at":1798695905659}],"memo":"","leftAt":null,"updatedAt":1798695905659}
```

- `db_get` で読み、`events` に**足す**（あるものを消さない・同じ `start` と `first-answer` を二重に書かない）。`at` はそのときの時刻（ミリ秒）。
- AI が答えを `submitted` で書くときは、`submittedAt` と `"timing":{"schema":1,"items":<聞いた件数>,"events":[…]}` も入れる（`events` は上の文書の写し）。
- 時刻が分からないものは書かない（推測で埋めない）。人間の作業の時刻を、公開の Issue・PR に書かない。
- 結果は `tools/autopilot/bin/release-timing.js [--epic N]` で見る（コンテナの状態の置き場にある）。

## 確認ページの答えの形

```json
{"schema":1,"round":1,"status":"draft","results":[{"id":"R1","verdict":"ok","note":"..."}],
 "decisions":[],"comment":"...","updatedAt":1796688371442}
```

- `verdict` は `ok` / `ng`（ページの「気になる」は `ng`）。まだ決まっていない Rn は `results` に入れない。
- 「今回は確かめない」は `"verdict":"ok","unverified":true`。OK と書きかえない。
- 確認ページが書いた下書きには、判定がまだ決まっていない Rn（`verdict: null`。メモと途中の `aspects` だけ）も入る。
  続きから始めるときは読んでよいが、送る前に外す（`normalizeReleaseReviewBody` が断る）。
- 下書きを書くときは `updatedAt` をいまの時刻にする。ページは、自分が最後に保存したものより古い `updatedAt` の下書きを読み込まない。
- `decisions` は決定待ち（D1 など）があるときだけ。形は確認ページのテンプレート（`tools/autopilot/templates/release-check/template.html`）に合わせる。
- `note` には、見た事実・未確認の部分・作った Issue の番号を書く。秘密の値は書かない。

## Playwright のこつ

- **確かめは 1 つのブラウザのセッションで通す**。観点ごとにブラウザを立ち上げ直してログインし直すと、それだけで何分もかかる
  （headless の確認も同じ。言語を変えるときだけ立ち上げ直す）。終わったら閉じ、残ったプロセスが無いかを確かめる。
- `browser_run_code_unsafe` で、まとまった操作を 1 回で行うと速い。エディタは `window.smalruby.vm`・`window.monacoEditor` が使える。Ruby タブにプログラムを入れるときは `.claude/rules/scratch-gui/e2e-test.md` の「Monaco Editor の操作」の手順に従う（`ruby_version=2`・今の書き方・`window.monacoEditor.setValue`・タブを切りかえたら応答を確かめる）。
- **メッシュの確認は、ホストで、4 分割の決まった形で人間に見せる**（`tools/playwright-verify/mesh-host-chrome.js`。手順は `.claude/rules/scratch-gui/mesh.md` の「人間に見せる確認」）。
- 拡張機能を使う確認は、URL に `tab=code` を付ける（日本語のタブで開くと、日本語モードの制限で拡張機能が出ないことがある）。
- ほかの要素がクリックを奪う（`intercepts pointer events`）ときは、それも見つけたこととして残し、確認は `dispatchEvent('click')` で続ける。
- ダウンロードの中身は `page.waitForEvent('download')` → `createReadStream()` で読む。
- **「コンピューターに保存 / から読み込む」は、押す前に `window.showSaveFilePicker` と `window.showOpenFilePicker` を
  `undefined` にする**（ページを読み込み直すたびに）。Playwright MCP のブラウザは `navigator.webdriver` が false なので、エディタが
  OS のファイルの画面を出そうとし、その画面は AI にも人間にも見えず操作できない。消せばダウンロードと「ファイルを選ぶ」の道になる。
  ファイルの画面の道は確かめていないことを、確認ページの見立てに書く（手順の正は `.claude/rules/scratch-gui/e2e-test.md` の
  「『コンピューターに保存 / から読み込む』はファイルの画面を切ってから確かめる」）。
- 終わったら、開いたタブを閉じる。
