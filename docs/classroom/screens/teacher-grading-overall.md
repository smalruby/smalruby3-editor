# 先生: 総合評価（採点簿の上の［採点簿｜総合評価］）

- **前の画面**: [採点簿](teacher-gradebook.md)の上の［総合評価］
- **次の画面**: ［採点簿］で戻る。確定していない課題の名前を押すと、その[課題の採点](teacher-grading.md)
- **部品**: `teacher-overall-grade.jsx`・`teacher-overall-chart.jsx`（`packages/scratch-gui/src/components/classroom-modal/`）
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-gradebook.mjs`

課題ごとの採点が終わったあと、学期の成績にまとめる画面。計算は純粋関数（`lib/classroom-evaluation/overall-view.js` → `overall-grade.js` の `computeOverall`）。

画面全体の data-testid は `classroom-gradebook-overall`。

![総合評価（分布のグラフ）](../screenshots/0357-teacher-grading-overall.png)

## 左: 設定

- **左: 設定**（どれも、いつも見えるラベルつき・R1）
  - **入れる課題と重み**: 課題ごとのチェックと「重み」（既定 1）。課題名の下に状態（未採点 / AI の案・未確定 / 確定）。既定では、採点が 1 つでもある課題が入る。
  - **評価を点に換える**: S=4・A=3・B=2・C=1・未提出=0（既定）。採点の無い席は「未提出」の点で数える（0 点で平均が下がる。点は先生が変えられる）。
  - **総合の区切り（重みつき平均）**: S ≥ 3.5・A ≥ 2.5・B ≥ 1.5、それ未満は C（既定）。
  - 設定は**このブラウザに、クラスごとに残る**（localStorage `smalruby:classroomOverallGrade:<groupId>`）。サーバーには保存しない（元になる採点はサーバーにあり、設定は数か所だけなので）。［既定に戻す］で戻る。

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-overall-settings` | div | 左の設定（入れる課題と重み・点・区切り） |
| `classroom-overall-include-{classroomId}` / `classroom-overall-weight-{classroomId}` | input | 課題を入れるチェック / 重み |
| `classroom-overall-point-{S\|A\|B\|C\|none}` / `classroom-overall-cut-{S\|A\|B}` | input | 評価の点（none = 未提出）/ 総合の区切り |
| `classroom-overall-reset` | button | 設定を既定に戻す |

## 右: 結果の表と書き出し

- **右: 結果の表**: 出席番号・入れた課題ごとの評価（新しい課題が左。AI の案のまま確定していない評価は点線で淡く）・平均（小数 2 桁）・総合。表は枠の中だけでスクロールする（R6）。行は、どれかの課題に採点がある席。
- **書き出し**: 右上の［総合評価の CSV を書き出す］（主ボタン）。CSV は「出席番号・課題ごとの評価・平均・総合」（BOM つき UTF-8・CRLF）。ファイル名は `{クラス名}_総合評価.csv`。
  - **確定した課題だけ**を書き出せる。入れた課題に確定していないもの（採点の無いものを含む）があると、表の上に「確定していない課題があります: {課題名のリンク}。確定するまで、総合評価の書き出しはできません（下は仮の結果）。」と出し、ボタンは押せない。課題名を押すと、その課題の採点を開く。外すか確定すれば書き出せる。
  - 採点を読み込み中の課題があるとき、課題が 1 つも入っていないとき、重みがすべて 0 のときも押せない。

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-overall-table` | table | 結果の表（`classroom-overall-row-{seat}`・`classroom-overall-average-{seat}`・`classroom-overall-grade-{seat}`） |
| `classroom-overall-export` | button | ［総合評価の CSV を書き出す］（確定していない課題が入っていると disabled） |
| `classroom-overall-unconfirmed` | p | 確定していない課題の注意（`role="status"`） |
| `classroom-overall-open-{classroomId}` | button | 確定していない課題へのリンク（その課題の採点を開く） |
| `classroom-overall-loading` / `classroom-overall-no-columns` / `classroom-overall-no-seats` | p | 読み込み中 / 課題が入っていない / 採点した席が無い |

## 表の上: 分布のグラフ

- **表の上: 分布のグラフ**。課題が入っていて、総合のついた席があるときだけ出す。
  - **S+A+B の人数と %**（「S+A+B 31 人（86%）目標 75% 以上」）と「総合のついた 36 人のうち」。% の分母は総合のついた席。75% 未満は注意の色（`$color-confirm-*`。赤は使わない・R4）と「!」（色だけに頼らない・R5）。目標の数字は `GRADE_TARGETS.sabMin`（課題ごとの分布と同じ定数）。
  - **100% の積み上げ帯**: 「いま」の S/A/B/C の帯（中に「S 3」のように評価と人数）と、その下に**「開いたとき」の薄い帯**（この画面を開いたときの設定で、いまの採点を数えたもの）。設定を変えると「いま」だけがすぐ変わり、変える前と見比べられる。
  - **平均の点の分布**: 席ごとの重みつき平均の位置に点を 1 つ（色は総合の評価。同じ所に重なる点は上に積む）。横の軸は点のいちばん小さい値から大きい値まで（既定 0〜4。目盛りは整数で、点が大きいときは重ならないよう 10 個くらいに間引く）。点にマウスを乗せると「01 番: 3.50（S）」。
  - **区切りの線**: S・A・B の区切りに縦の線と名札（「B ≥ 1.5」。同じ値に重なっても読めるよう段を変える）。**線をドラッグすると区切りが動き**、左の「総合の区切り」の数字・表・帯がすぐ変わる。0.1 きざみで、ほかの区切りを越えない（S ≥ A ≥ B）。線にフォーカスして矢印のキーでも 0.1 ずつ動かせる（`role="slider"`）。
  - 1300×600 でページと画面はスクロールしない（表は枠の中だけスクロール）。

![総合評価（B の区切りの線を右へドラッグしたあと）](../screenshots/0363-teacher-grading-overall-dragged.png)

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-overall-chart` | div | 表の上の分布のグラフ |
| `classroom-overall-chart-sab` | span | S+A+B の人数と %（`data-ok`。75% 未満で `false`） |
| `classroom-overall-chart-band` / `classroom-overall-chart-band-before` | div | 100% の積み上げ帯（いま / 開いたときの薄い帯）。中の `-{S\|A\|B\|C}` が評価ごとの部分（`data-count`・人数 0 の評価は出さない） |
| `classroom-overall-chart-dots` / `classroom-overall-chart-dot-{seat}` | div / span | 平均の点の分布の枠 / 席ごとの点 |
| `classroom-overall-chart-cut-{S\|A\|B}` | div | 区切りの線（`role="slider"`・ドラッグか矢印のキーで動かす） |
