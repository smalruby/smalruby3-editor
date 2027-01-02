# 人間待ち（🙋 HITL）を Claude のセッションでも守る

autopilot の Project（GitHub Projects #4）は、開いている Issue の状態の正です。autopilot の daemon と
Claude のセッション（人間と対話して作業するもの）の**どちらが作業しても、同じ人間待ちが保たれる**ように、
セッションも次の決まりに従う。状態の正準表は `docs/autopilot/state-machine.md`。

## 人間待ちの表し方

**`🙋 HITL` ラベルが付いている Issue は、人間の番**。人間が 🙋 を外すか Status を動かすまで、
daemon は手をつけない。セッションも同じで、**人間に言われるまで着手しない**。

| 種類 | Status / AI Status | 🙋 | 出口（人間の操作） |
|---|---|---|---|
| 分解済みの EPIC | In Progress / EPIC Decomposed（Kind=EPIC） | あり | 子が全部済んだら Issue を閉じる |
| まだ分解していない EPIC | Backlog（Kind=EPIC） | あり | Sprint Backlog へ動かす → 分解 |
| 止めた分解済みの EPIC | Backlog / EPIC Decomposed・Release Check（Kind=EPIC） | あり | 設計し直して、In Progress へ戻す |
| AI がいずれ進める Issue | Sprint Backlog（Kind=Issue） | あり | 🙋 を外す → autopilot が着手 |
| 人間がする作業 | Backlog（Kind=Issue） | あり | 人間が済ませて閉じる |
| ずっと先のもの | Icebox | なし | 人間が Status を戻す |

担当（assignee）は、その Issue を進める daemon の担当（`AUTOPILOT_ASSIGNEE`。App の持ち主の daemon は `takaokouji`）にする。
担当が違うと daemon は見ない（開発者ごとの daemon は `docs/autopilot/scheduling.md` の「enroll モデル」）。

## EPIC を「段階」で見せる（人間の決め・2026-12-30）

開いている EPIC（Kind=EPIC）には、Project の列「**段階**」を必ず 1 つ入れる。人間が次に何をするかで分ける。

| 段階 | 入れるもの | Status |
|---|---|---|
| `🛠 作っている` | 人間との相談が済み、作っているか、リリース確認まで来ている | In Progress |
| `⏩ 設計ずみ・自動で始まる` | 合意ずみで、`autopilot-after:` の相手が済むと始まる | Sprint Backlog |
| `✏️ 設計の順番を決める` | **いますぐ設計（やり直しを含む）を始められる**もの | Backlog・🙋 |
| `⏸ まだ設計できない` | ほかの EPIC・結果・時期を待つもの。フォローアップは、元の EPIC が本番に出るまでここ | Backlog・🙋 |
| `🔗 ほかの設計に入れる` | 別の EPIC と一緒に設計するもの（フォローアップなど） | Backlog・🙋 |
| `💤 あとで` | 順番を決めずに置くもの。ラベル `💤 later` も付ける（モニターの一覧の分けに使う） | Backlog・🙋 |
| `⏰ 日や返事を待つ` | **EPIC でない Issue も入れる。** 日が決まっているもの・外の返事や新しい版を待つもの・定期のタスク。列「次に見る日」に日付、「EPIC なに待ち」に「だれ: 何をする」を書く | Backlog / Icebox |

- 列「EPIC なに待ち」に 1 行で補う: 待つ相手・一緒に設計する EPIC（`＋#5580 も一緒`・`→ #5545 の設計に入れる`）の番号。
- **ビューは 4 つ**: [① 設計の順番](https://github.com/orgs/smalruby/projects/4/views/5)・[② 進み具合](https://github.com/orgs/smalruby/projects/4/views/7)・[③ 人間の番](https://github.com/orgs/smalruby/projects/4/views/6)・
  [④ 日や返事を待つもの](https://github.com/orgs/smalruby/projects/4/views/8)（「次に見る日」の順）。
- **設計の順番は、①の `✏️ 設計の順番を決める` の並びが正**。上から順に相談する。
  - 人間が並べかえる。AI は、次に相談する EPIC を決める前に**毎回読み直す**。会話・控え・メモリの順番と違えば、ビューに合わせる。順番を決めるためだけの artifact は作らない。
  - AI は、人間に頼まれないかぎり並べかえない。人間が変えた段階も戻さない。食い違いは、直さずに人間に伝える。
- **待つ相手が済んだら、`⏸` を `✏️` に替え、いちばん下に足して、人間に伝える。** 次に相談する EPIC を決める前と、EPIC が閉じたときに、
  `⏸` と `🔗` の待つ相手がもう閉じていないかを見る（閉じた相手を待つ印が残り、設計できる EPIC が見えなくなっていた）。
- **`🛠` と `⏩` に置くのは、人間との相談が済んだ EPIC だけ**（人間の決め・2026-12-29）。相談が済んだとは、本文に `合意:` の行があるか、
  不具合だけのフォローアップで分け方を合意していること。いまの進め方（`/epic-design`）の前に作った EPIC は、作り終わっていても
  `✏️`（Backlog）に置き、受け入れ基準を合意してからリリース確認に進む。フォローアップの EPIC が In Progress に作られていたら、Backlog に移す。
- **EPIC を作った・止めた・再開した・合意したセッション**は、その場で、段階・列・Status を一緒に直す。
- 段階と列は、人間に見せるためのもの。autopilot が読むのは①の並び（モニターの設計の順番）と「EPIC なに待ち」（設計を頼む前の知らせ）だけ。始めてよいかは本文の `合意:` の行で決める。
  前に使っていたラベル（`▶️ いまやる`・`⏭️ つぎにやる`・`AIが作業中`・`待ち: …`）は使わない。
- **EPIC でも EPIC の子でもない Issue も、どれかのビューに出す**（人間の決め・2026-12-30。Icebox に置いたまま、設計も着手もされないものがあった）。
  設計が要るなら `✏️`、ほかの設計で決めるなら `🔗`、日や返事を待つなら `⏰`、そのまま直せるなら Sprint Backlog（②に出る）。
  始めていない EPIC の子は Icebox に置く（Sprint Backlog に置くと、②に動いていないものが混ざる）。
- `⏰` のものは、その日にしたら「次に見る日」を次の日に替える。外の新しい版を待つものには、本文に `autopilot-recheck:` も書く。
- ③に出るのは、🙋 の付いた Issue だけ。Issue を持たない PR のレビュー待ちは出ないので、AI が報告で伝える。
- **分解済みの EPIC（`🧭 tracking`）を Backlog に置くと、autopilot のリリース確認などは止まる。AI Status は消さない。
  再開するときは In Progress に戻す**（Sprint Backlog に置いても、autopilot は何も始めない）。止めた EPIC の子が、
  別の `autopilot-after:` の相手が閉じて動き出さないかも見て、動くなら子に 🙋 を付ける。

## セッションで作業するとき

- 人間に「進めて」と言われて**セッションで**作業する Issue は、着手時に 🙋 を外し、
  Status を **In Progress・AI Status は空**にする（daemon は持ち主にならない・state-machine の #19）。
- セッションの作業が済んで、また人間の判断を待つときは、上の表の形に戻して 🙋 を付け直す
  （例: topic の draft PR の確認待ち、決定ページの回答待ち）。
- **autopilot に任せる**ときは、セッションでは作業せず、Status を Sprint Backlog にして 🙋 を外すだけにする。
- **人間の判断が要る Issue を作るとき**（案を選んでほしい・方針を決めてほしい）は、本文に案を書くだけにせず、
  **`bin/autopilot-ask <issue> <questions.json>` で質問を出す**。モニターは決まった形の質問のコメントしか読まないので、
  本文だけだと「答える」に出ず、「返事」の行になって、押すと答えないまま 🙋 が外れて実装が始まる。
  形と手順は `docs/autopilot/README.md` の「モニターで答える」（Bot のトークンが取れないときは書かずに止まる）。
  質問には 1 つごとに**相談の評価**（先生と生徒への影響・案ごとの評価・おすすめの根拠・当たる学びと決まり・人間にしか決められない理由）を
  書く。無いと道具が止まる。欄と決まりは `docs/autopilot/consultation.md` の「相談の評価」。
  **前の決めを探し、質問の文に `前の決め: …（日付・番号）` か `前の決め: 無かった（探した言葉: …）` を書く**（人間の決め・2026-12-29。
  探す所は `/epic-design` の「設計は 1 本ずつ」）。
- **新しく Issue を作ったら**、Project #4 に入れて上の表の形にする。Project に入れると
  **閉じた sub-issue が Status 無しで自動で入る**ことがある。Status 無しは autopilot では起票直後（triage の対象）
  なので、閉じたものは Close にそろえる。
- Project のフィールドを変える・🙋 を付け外しするのは、人間の代わりにセッションが行う操作として扱う
  （daemon の単一ライターの決まりは、daemon と worker の間の決まり。`.claude/rules/autopilot/state-and-labels.md`）。
- **分解の前の EPIC に、sub-issue を付けない。** 子が 1 つでもあると、daemon は分解済みと見て `🧭 tracking` を付け、分解を始めない（#5514 で起きた）。
  一緒にやりたい Issue は、EPIC の本文に番号で書き、分解のあとで子にする。
- daemon を止めずに一度にたくさんの Issue を Project に入れない。入れる前に `POST /pause` で一時停止する。
