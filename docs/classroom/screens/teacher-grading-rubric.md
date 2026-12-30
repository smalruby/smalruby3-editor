# 先生: 基準づくり（課題の採点の［基準］のタブ）

S/A/B/C の基準の文を、代表の作品に先生が付けた正解からつくる。[課題の採点](teacher-grading.md)の手順 2 と、右の［基準］のタブ。

- **前の画面**: 手順 2「基準をつくる」か、［基準］のタブ
- **次の画面**: 基準を保存すると、［形］のタブへ自動で移る
- **部品**: `teacher-grading-rubric.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-grading.mjs`

課題の採点の右の列の［基準］。基準（S/A/B/C の文）を、代表の作品に先生が付けた正解からつくる。

| data-testid | 要素 | 説明 |
|---|---|---|
| `grading-rubric` | div | ［基準］のタブの中身 |
| `classroom-eval-rubric-pane` | div | ［基準］の中身（課題の説明・基準） |
| `classroom-eval-description` | p | 課題の説明（AI に渡す。無ければその旨） |
| `classroom-eval-no-rubric` | p | 基準がまだ無いときの文 |
| `classroom-eval-rubric-levels` | table | 課題の基準（S/A/B/C の文） |
| `classroom-eval-rubric-levels-no-example-<S\|A\|B\|C>` | span | 保存した基準で、正解の例に無い段の「正解の例が無い（AI の推測）」 |

## 縦のステッパー

基準づくりは外の手順（フッターの横の帯）の「2 基準をつくる」の中の手順なので、**縦のステッパー**（[`docs/design-system/components/inner-stepper.md`](../../design-system/components/inner-stepper.md)）で見せる。題は「手順 2　基準をつくる（2-1 → 2-4 の順に）」。**いまの小手順だけを開き**、済んだ小手順は 1 行（「説明: …」「正解を付けた: 3/3 件」など）にたたむ。見出しを押すと、その小手順を開いて見返せる。小手順が済んだかは、作ったもので決める（順番どおりでなくても済みのまま。`rubricStepStates`）。開いている小手順が済むと、すぐには閉じず、「済み」の印を見せる間（約 0.8 秒）を置いてからゆっくり閉じ、次の小手順を開いてそこまで見せる（何が起きたかが分かるように）。

AI は、各小手順の**上部の「AI に相談」**（[`docs/design-system/components/ask-ai.md`](../../design-system/components/ask-ai.md)。紫の囲みに「ここで AI がすること」の 1 文と「AI」の印つきのボタン）から使う。AI は押したときだけ動き、**一度実行したボタンはもう押せない**（費用のため。失敗したときはもう一度押せる）。AI が動いている間は、そのボタンが「AI が考えています…」になる。

| data-testid | 要素 | 説明 |
|---|---|---|
| `grading-rubric-steps` | section | 基準づくりの縦のステッパー（手順 2 の中の 2-1〜2-4・#2455）。小手順は `grading-rubric-steps-step-<describe\|examples\|fairness\|sentences>`（`data-state` = `done` / `now` / `todo`）、見出しは `grading-rubric-steps-head-<id>`（押すと開く）、たたんだ 1 行は `grading-rubric-steps-summary-<id>` |
| `grading-rubric-running` | p | 保存・コピー・スターターの読み込みの間の表示（AI が動いている間は、その「AI に相談」のボタンが `aria-busy="true"`） |

![基準づくりの縦のステッパー — 2-1 は済みの 1 行、2-2 の上の「AI に相談」で代表すべての AI の案を出したところ（ボタンはもう押せない）](../screenshots/0358-teacher-grading-rubric-steps.png)

1. **2-1 課題の説明**（済み = 説明がある）: 説明があればそのまま出す。空なら「AI に相談」の［AI に説明の案を書いてもらう］を押すと、AI（`describe`）がスターターと代表の作品から案を出し「スターターといくつかの作品から、この課題は次のようなものだと思いますが、合っていますか？」と聞く。案は直せる。答えは［合っている（課題に保存）］［直して保存］（直したときだけ押せる）［保存せず、この採点だけで使う］。保存すると課題の最初のページの文になり、生徒の画面にも出る（ほかのページの文は消し、画像とスターターはそのまま。説明はすべてのページの文を合わせたものなので、保存した文がそのまま説明になる）。説明がすでにある課題でも、先生が望めば「AI に相談」の［AI に説明を作り直してもらう］で AI に案を書き直してもらえる（「保存すると、いまの説明を上書きします」と書き添える）。答え方は同じで、［合っている（課題に保存）］か［直して保存］を押したときだけ上書きする。AI の案や、ほかの課題からコピーした説明（下書き）があるあいだは、説明があっても 2-1 はいまの小手順のまま開いておく。
2. **2-2 代表の作品に正解を付ける**（済み = 代表すべてに正解）: 上の「AI に相談」の［AI に代表 N 件の案を出してもらう］1 つで、代表**すべて**を AI がまとめて採点する（代表ごとのボタンは置かない）。提出を読み込むと、作品を**形の札**（［形］のタブと同じ札）でまとめ（画面の側の決まった計算。毎回同じ）、形ごとに 1 件・最大 8 件を一覧にする。選ぶ順は、いちばん多い形 → 2 件以下の少ない形（少ない順）→ ほかの形（多い順）→「スターターのまま」。札の無い作品が 1 件でもあれば、これまでどおりスターターから足した台本の形の「まとまり」で選ぶ。行には 形の札をつないだ名前（「明るさで LED を切りかえ / モーター」。札が無いときは まとまりの名前）・件数・代表の席・AI の案・正解（AI とちがうと「ちがう」）。押した行だけ開き、足した台本・S/A/B/C・理由・［作品を開く］が出る。AI の案が出終わると、一覧の上に「AI の案が出ました。正解を選んでください。」と出し（代表すべてに正解が付くまで）、まだ正解の無い最初の代表の行を開いて、正解のボタンのそばに「正解を選ぶ」の吹き出しを約 4 秒出す（AI が終わったことと、次にすることが分かるように）。正解・フェアの確認の答えのボタンは、選んだものを色と `aria-pressed` で示す。正解の例に保存する「まとまり」（`group`）は、形の札ではなく席のまとまりの名前のまま（評価に保存する まとまり・CSV と同じ）。

### 2-1・2-2 の data-testid

| data-testid | 要素 | 説明 |
|---|---|---|
| `grading-rubric-description` / `grading-rubric-description-text` | div / p | 2-1 課題の説明 |
| `grading-rubric-describe-ai` / `grading-rubric-describe-ai-button` | div / button | 2-1 の「AI に相談」／［AI に説明の案を書いてもらう］（説明があるときは［AI に説明を作り直してもらう］。一度実行したら押せない） |
| `grading-rubric-describe-proposal` / `grading-rubric-describe-text` | div / textarea | AI の説明の案（直せる）／下書きの文（AI の案・コピーした説明） |
| `grading-rubric-describe-copied` | div | ほかの課題からコピーした説明の下書き（答えのボタンは AI の案と同じ `grading-rubric-describe-ok` など） |
| `grading-rubric-describe-ok` / `grading-rubric-describe-fix` / `grading-rubric-describe-only-here` | button | ［合っている（課題に保存）］／［直して保存］／［保存せず、この採点だけで使う］ |
| `grading-rubric-reps` | div | 2-2 代表の作品の一覧 |
| `grading-rubric-propose-ai` / `grading-rubric-propose-ai-button` | div / button | 2-2 の上の「AI に相談」／［AI に代表 N 件の案を出してもらう］（代表すべてをまとめて。一度実行したら押せない） |
| `grading-rubric-rep-<席>` / `grading-rubric-rep-body-<席>` | button / div | 代表の行（押すと開く）／開いた中身 |
| `grading-rubric-rep-grade-<席>-<S\|A\|B\|C>` / `grading-rubric-rep-reason-<席>` / `grading-rubric-rep-open-<席>` | button / input / button | 正解・理由・［作品を開く］ |
| `grading-rubric-proposed-notice` | p (status) | 2-2 の AI の案が出終わったときの知らせ「AI の案が出ました。正解を選んでください。」（代表すべてに正解が付くまで） |
| `grading-rubric-rep-hint-<席>` | span (tooltip) | AI の案が出終わったとき、開いた代表の正解のボタンのそばに約 4 秒だけ出る「正解を選ぶ」 |

3. **2-3 フェアの確認**（済み = 質問にすべて答えた。質問が無いときは［次へ］を押した）: 「AI に相談」の［AI にフェアか確かめてもらう］で、AI（`fairness`）が正解を同じまとまりのほかの作品と比べ、気になるところを質問にする。選択肢で答える。［作品を並べて見る］で質問の作品の台本を横に並べる。1 席についての質問に 1 つの評価を名ざす選択肢（「20 番は A」）で答えると、その席も正解の例になる。答えは基準の文をつくるときに AI に渡す。正解が 1 つも無いと押せない。聞くことが無いときは「聞くことはありません。似た作品は同じ評価になっています。」、くらべる作品が無いときは「フェアの確認をする作品はありません。」と出し、すぐには 2-4 へ移らず、先生の［次へ］で移る。
4. **2-4 基準の文**（済み = 保存した）: 「AI に相談」の［AI に基準の文の案を書いてもらう］（`rubric`）で S/A/B/C の文の案が入る。直して［基準を保存］。正解の例も一緒に保存し（`grading.rubric`）、全員の採点のときに AI に渡す。課題の再利用でも基準は付いていく（サーバーがコピーする）。正解が 1 件以上あって S が 1 件も無いときは、文の欄の上に「S の正解の例がありません。…」の注意を出す（下）。

![2-3 フェアの確認 — 「AI に相談」で出た質問に選択肢で答える](../screenshots/0359-teacher-grading-rubric-fairness.png)

![2-4 基準の文 — AI の案が入ったところ。直して［基準を保存］](../screenshots/0360-teacher-grading-rubric-sentences.png)

### 2-3・2-4 の data-testid

| data-testid | 要素 | 説明 |
|---|---|---|
| `grading-rubric-fairness` | div | 2-3 フェアの確認 |
| `grading-rubric-fairness-ai` / `grading-rubric-fairness-ai-button` | div / button | 2-3 の「AI に相談」／［AI にフェアか確かめてもらう］（一度実行したら押せない） |
| `grading-rubric-fairness-next` | button | 2-3 で聞くことが無い（くらべる作品が無い）ときの［次へ］。押すと 2-3 が済みになり 2-4 へ移る |
| `grading-rubric-check-<i>` / `grading-rubric-check-<i>-option-<j>` / `grading-rubric-check-<i>-compare` | li / button / button | 質問・選択肢・［作品を並べて見る］ |
| `grading-rubric-sentences` / `grading-rubric-level-<S\|A\|B\|C>` / `grading-rubric-save` | div / input / button | 2-4 基準の文・文の欄・［基準を保存］ |
| `grading-rubric-draft-ai` / `grading-rubric-draft-ai-button` | div / button | 2-4 の「AI に相談」／［AI に基準の文の案を書いてもらう］（一度実行したら押せない） |

## 説明と基準をコピー

- **説明と基準をコピー…**: クラスと課題を選ぶと、その課題の**説明**と基準・正解の例の数を見せる（基準だけコピーすると説明がずれ、クラスによって評価に差が出るため、説明も一緒にコピーする）。どちらかが無い課題は「説明がありません。基準だけコピーします。」のように書き、両方無いと「この課題には説明も基準もありません。」。［コピーする］で、基準はこの課題の基準を置きかえて保存する。説明は**下書き**として 2-1 に入り、「ほかの課題からコピーした説明です（下書き）。生徒に見せている課題の説明に反映するかを選んでください。」と、AI の案と同じ 3 つの答え（［合っている（課題に保存）］［直して保存］［保存せず、この採点だけで使う］）を出す。決めるまで生徒の画面の説明は変わらない。下書きは 1 ページに入る長さ（500 文字）までにし、この課題の説明と同じなら下書きにしない（課題を再利用した課題どうしなど、決めることが無いため）。基準がある課題の画面（基準づくりを閉じているとき）でも、下書きは基準の上に出る。選んだ基準に S の例が無ければ、同じ注意を出す。

![説明と基準をコピー — コピー元の説明と基準の文を見てから［コピーする］](../screenshots/0361-teacher-grading-rubric-copy.png)

![コピーした説明は下書き — 生徒に見せる説明に反映するかを先生が選ぶ](../screenshots/0362-teacher-grading-rubric-copied-description.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `grading-rubric-copy` / `grading-rubric-copy-dialog` | button / div | ［説明と基準をコピー…］／コピーの小さな画面 |
| `grading-rubric-copy-class` / `grading-rubric-copy-assignment` | select | コピー元のクラス・課題 |
| `grading-rubric-copy-preview` / `grading-rubric-copy-description` / `grading-rubric-copy-levels` / `grading-rubric-copy-none` | div / p / table / p | コピー元の中身／その説明／その基準／説明も基準も無い |
| `grading-rubric-copy-levels-no-example-<S\|A\|B\|C>` | span | コピー元の基準で、正解の例に無い段の「正解の例が無い（AI の推測）」 |
| `grading-rubric-copy-do` / `grading-rubric-copy-cancel` | button | ［コピーする］／［やめる］ |

## 基準があるとき・S の例が無いとき

- **基準がある課題**は、基準の文を見せて「このまま全員を採点できます」と出し、基準づくりは［基準をつくり直す］を押したときだけ開く（手順 2 は飛ばせる）。
- **正解の例が無い段**: 保存した基準（とコピーのダイアログの中身）で、正解の例に無い評価の段は、文の横に小さく「正解の例が無い（AI の推測）」と出す（注意の色の小さな札。「ちがう」と同じ見た目）。その段の文は AI が例を見ずに推測で書いたもので、全員の採点でぶれやすい。
- **S の例が無いときの注意**: 保存した基準・コピーで選んだ基準・基準づくりの途中の先生の正解のどれかに S が 1 件も無いと、基準の上に「S の正解の例がありません。このままでは S と A の基準がぶれます。別のクラスに同じ課題があれば、S の作品があるクラスを先に採点して基準をつくり、それをコピーしてください。」と出す（注意の色の小さな文字）。例が 10 件ともに B か C で、S と A の文が推測になり、全員の採点のまとまりごとに S と A の線が動いた授業があったため。

![［基準］— S の正解の例が無い基準（注意の文と「正解の例が無い（AI の推測）」）](../screenshots/0364-teacher-grading-rubric-no-s-example.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `grading-rubric-saved` / `grading-rubric-edit` | div / button | 保存した基準／［基準をつくり直す］ |
| `grading-rubric-no-s-example` / `grading-rubric-draft-no-s-example` / `grading-rubric-copy-no-s-example` | p | S の正解の例が無いときの注意（保存した基準／基準づくりの途中／コピーで選んだ基準） |

## 全員の採点に渡すもの

- **全員の採点**（手順 3）は、基準と正解の例に加えてスターターも AI に渡し、点にまとまり（`grades.<席>.group`）を付けて保存する。
- **まとまり（10 人ずつ）の間のぶれを防ぐ**: AI への 10 人ずつの呼び出しはそれぞれ別なので、同じ形の作品が前のまとまりで B、後のまとまりで S になることがある。そこで:
  - **形**は、スターターから足した・変えた台本から**数を取り除いた**もの（`grade-consistency.js` の `shapeSignature`）。「サーボを 90 度」と「120 度」は同じ形、「もし」が足されていれば違う形。まとまり分け（`grouping.js`）より細かい（条件や入れ子も見る）。
  - **引き継ぎ**: 1 つのまとまりを採点したら、その結果から**まだ例に無い形**の作品を 1 形 1 件（1 回に 3 件まで）選び、AI の評価と理由を付けて、次からのまとまりの正解の例の**後ろ**に足す（先生の例は押し出さない。例は 20 件まで）。AI が「要確認」にした作品は使わない。保存する基準の例には入れない（この採点の中だけ）。
  - **仕上げの照合**: 全部のまとまりが終わったら、同じ形（形の札。札の無い作品は数を除いた台本）なのに評価が違う作品を「要確認」にし、結果に「AI が {n} 件を採点しました。同じ形なのに評価が違う作品が {m} 件あります（要確認）」を出す。評価は書きかえない（先生が［生徒］で見て決める）。先生が手で付けた評価は物差しなので要確認にしない。この結果は、失敗と同じく次の操作まで消えない。

![全員を採点したあと — 同じ形なのに評価が違う作品を要確認にした結果](../screenshots/0365-teacher-grading-inconsistent-result.png)
