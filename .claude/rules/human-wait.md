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

## EPIC の進み具合を、ラベルで見えるようにする（人間の決め・2026-12-29）

開いている EPIC（Kind=EPIC）には、**いつやるか**と**なに待ちか**のラベルを 1 つずつ付ける。Project の「EPIC」のビューと、
Issue の一覧の絞り込みで、いまの様子が分かるようにするため。

| いつやるか | 意味 |
|---|---|
| `▶️ いまやる` | いま進めている |
| `⏭️ つぎにやる` | 順番が決まっていて、いまのものが済んだら始める |
| `💤 later` | あとでやる。順番を決めずに置いてある |

| なに待ちか | 意味 | Status |
|---|---|---|
| `AIが作業中` | 何も待っていない | Sprint Backlog / In Progress |
| `待ち: リリース確認` | 相談が済んでいて、ほとんど出来ている。確認か、その前の develop の取りこみを待つ | In Progress |
| `待ち: 設計の相談` | 始める前に、人間と設計を相談する | Backlog・🙋（相談しているあいだも） |
| `待ち: 設計のし直し` | 途中まで作って止めた。設計からやり直す | Backlog・🙋 |
| `待ち: 先のEPIC` | ほかの EPIC が済むのを待つ | Backlog・🙋 |
| `待ち: 様子見` | 結果や時期を見てから決める | Backlog・🙋 |

- **In Progress に置くのは、人間との相談が済んだ EPIC だけ**（人間の決め・2026-12-29）。相談が済んだとは、本文に `合意:` の行があるか、
  不具合だけのフォローアップで分け方を合意していること。いまの進め方（`/epic-design`）の前に作った EPIC は、作り終わっていても Backlog に置き、
  受け入れ基準を合意してからリリース確認に進む。フォローアップの EPIC は、道具が In Progress に作るので、分け方の相談がまだなら Backlog に移す。
- 待っている中身は、Project の「EPIC なに待ち」の列に 1 行で書く。待つ相手の Issue の番号を入れる。
- **EPIC の順番は、Project の「EPIC」のビュー（https://github.com/orgs/smalruby/projects/4/views/4 ）の並びが正**（人間の決め・2026-12-29）。上ほど優先。
  - 人間が並べかえ、ラベルも適宜変える。AI は、次に相談する EPIC を決める前に**毎回ビューを読み直し**、その順に進める。
    会話・控え・メモリの順番と違えば、ビューに合わせる。順番を決めるためだけの artifact は作らない。
  - AI は、人間に頼まれないかぎり並べかえない。人間が変えたラベルも戻さない。並びと待ち（`待ち: 先のEPIC` など）が食い違うときは、直さずに人間に伝える。
  - 新しい EPIC を足したときだけ、入れる場所を AI が選び、どこに入れたかを人間に伝える。
- **EPIC を作った・止めた・再開した・合意したセッション**は、その場で、ラベル・列・Status を一緒に直す。
- これらのラベルと列は、人間に見せるためのもの。autopilot は読まない・付け外ししない（`💤 later` はモニターの一覧の分けだけに使う）。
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
  本文だけだと「答える」に出ず、ゴーサインの行になって、押すと答えないまま 🙋 が外れて実装が始まる。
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
