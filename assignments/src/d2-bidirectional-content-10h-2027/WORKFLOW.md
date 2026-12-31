# ワークシートの直し方（双方向性のあるコンテンツ・2027年度版（chat-2027））

**`worksheet.html` が原本**。PDF と PowerPoint（`.pptx`）は HTML から作る（PDF・PowerPoint・PNG は `out/` にでき、git に入れない。公開の置き場へは公開スクリプトが写す）。
全体の決まり（公開してよいもの・版の上げ方）は [`../README.md`](../README.md)。HTML の構造・ブロック画像の扱い・気をつけることは、
8 時間の 2026年度版（[`../d2-bidirectional-content-8h/WORKFLOW.md`](../d2-bidirectional-content-8h/WORKFLOW.md) の 2〜4）と同じ。**8 時間の原本はここから直さない**（別の単元 `chat` のもの）。

紙面の文と割り付けは人間と同意したもの。直すときは、先に人間と相談する。

## 1. 授業で使うページ

ワークシートは 14 枚（印刷した番号は 0・1・カード・2〜12）。課題ごとに次のページを PDF にする（`render-assignments.mjs` の `HOURS`）。
スクリプトと `assignment.json` の `worksheetPages` は紙面の位置（0〜13）で書く。番号の無い「困りごとカード」が 2 なので、印刷した 2〜12 ページは 1 つずつずれる。

| 時 | 課題 | 印刷した番号 | 紙面の位置 | レッスン（★ = 必ずやる） |
| -- | ---- | ------------ | ---------- | ------------------------ |
| 1 | `chat-2027-find-someone` | 0・1・カード | 0・1・2 | |
| 2 | `chat-2027-first-lessons` | 2 | 3 | きょうからプログラマー ★1-3・★2-2・★2-3・★3-1・★3-2 ／ 早い人 1-4・2-4・3-3・3-4・3-5 |
| 3 | `chat-2027-input-message` | 3・4 | 4・5 | チャットをつくろう ★1-1・★3-1 ／ 早い人 1-2・1-3 |
| 4 | `chat-2027-mesh-connect` | 5 | 6 | チャットをつくろう 3-2・3-3・4-1 |
| 5 | `chat-2027-mesh-chat` | 5（続き）・6 | 6・7 | チャットをつくろう 4-2・4-3・1-4 |
| 6 | `chat-2027-design` | 7・8 | 8・9 | |
| 7 | `chat-2027-build` | 9 | 10 | |
| 8 | `chat-2027-debug` | 9（続き） | 10 | |
| 9 | `chat-2027-evaluate` | 10・11 | 11・12 | |
| 10 | `chat-2027-improve` | 11（続き）・12 | 12・13 | |

- 前の時間の続きを使う時間（第 5・8・10 時）にも、同じページを入れる。その時間の資料だけで授業ができるようにするため。
- 「早い人」のレッスンも課題に付けるが、必須にしない（`publish-assignments.py` の `required` に書いたものだけが必須）。全部を必須にすると、早い人向けのものまでやらないと作品を提出できない。
- レッスン 5 は課題に付けない。作るものの例になるので課題の文が書けるまで見せず、付けると 1 つできるまで作品を提出できなくなるため。
- 時間ごとの流れと、困ったときのこと（困っている人が見つからない・時間が足りない など）は、先生用の単元のページに出す（[`../pages/site.json`](../pages/site.json) の `plans`）。

評価規準とルーブリックは `rubric.html`（単元の `rubric.pdf`）。

## 2. 直して確かめる

1. `worksheet.html` を直す。
2. 見た目を確かめる（`out/preview/` に PDF とページごとの PNG ができる）。A4 を超えたページがあれば、終了コード 1 で終わる:
    ```bash
    node assignments/src/d2-bidirectional-content-10h-2027/render-preview.mjs
    ```
3. PDF・PowerPoint・`rubric.pdf` を作り、新しい版で置く。**2 つのコマンドの間に、紙面が変わっていない資料を前の版から写す**（写さないと、変わっていない時間にも「新しい版」が知らされる。[`../README.md`](../README.md) の「公開する（版を上げる）」）:
    ```bash
    node assignments/src/d2-bidirectional-content-10h-2027/render-assignments.mjs
    python3 assignments/src/d2-bidirectional-content-10h-2027/publish-assignments.py assignments <新しい版>
    ```

- **先生用の 0 ページと 9 ページ**は、指導メモの分だけ A4 より高い（0 ページは 12px、9 ページは 1.5px）。描画のときだけ [`fit-css.mjs`](fit-css.mjs) が表の行の余白を 0.1mm ずつ詰めて 1 枚に収める（原本は変えない）。
  ブラウザで `worksheet.html` を開いて先生用を直接印刷すると、このページが次のページへあふれる。公開した PDF を使う。
- この紙面だけの記入欄（困りごとの枠・なぜなぜ図・出た考え・課題の文・カード）は、`render-assignments.mjs` の `FIELDS` が PowerPoint の欄にする。
  書く所の形を足したら、ここにも足す。
