# 先生: ［⛶ 映す］の画面（プロジェクター）

- **部品**: `teacher-projection-view.jsx`（`document.body` へのポータル）
- **前の画面**: 課題の詳細・クラスの［ストリーム］。閉じると、開いた所へ戻る
- **画像の撮り直し**: `DOCS_SHOTS=1 node tools/playwright-verify/verify-classroom-assignment-detail.mjs`

![映す画面（1300×600）](../screenshots/0260-detail-projection.png)

![映す画面（1920×1080）](../screenshots/0261-detail-projection-1920.png)

タブの行の［⛶ 映す］、参加コードの横の［⛶ 全画面］、ストリームの［⛶ 全画面で映す］は、どれも**この 1 つの画面**を開く（参加コードだけの全画面は無くした。授業のはじめに映すのは「コードを入れて、自分の席が埋まるのを見る」ためで、座席と数が同じ画面にあるほうが参加をうながしやすい）。

- 出すもの: 「クラス名 › 課題名」・**参加コード（大きく）**・「メニューの「クラス」を押して、このコードを入れよう」・数の札（「参加 24 / 40」「提出 12」。レッスンは「クリア N」、作品も出すレッスンは「提出」も）・座席の色の凡例・**座席（10 列）**。
- **「参加」と座席の色は、その日（日本時間）に入った生徒だけ**（`isEnteredToday`）。続きの週は、全部の席が空きから始まる。前に提出・クリアした生徒も、その日に入るまでは空きの色。まだ入っていない番号が、離れた所からも分かるようにするため。どの課題を映しても同じ。「提出 N」「クリア N」は単元を通した数のまま。メンバーのタブ・採点・採点簿も変わらない
- **生徒の名前は出さない**（座席は出席番号だけ）。退室依頼・着席の印も出さない（教室の全員に見えるため）。
- 座席の色は[座席の色](common.md#座席の色)と同じ（色だけに頼らず ✓ / ↩ / ★ を添える）。
- 開いている間も 30 秒ごとの読み込みが続き、座席と数が変わる（説明タブから開いても、下のタブは説明のまま。読み込みだけを映している間は続ける）。
- **［閉じる］で開いたところへ戻る**（開いたときは［閉じる］にフォーカスがある。Esc も［閉じる］と同じで、［⛶ 映す］へフォーカスを戻す）:
  - 課題詳細の［⛶ 映す］・参加コードの［⛶ 全画面］から開いたとき → 課題詳細の**開いていたタブのまま**戻り、押したボタンにフォーカスが戻る。
  - ストリームの「今日の課題」のカードの［⛶ 全画面で映す］から開いたとき → **ストリームに戻る**。この「映す画面で開く」の指示は 1 回使ったら消すので、あとで課題詳細を開き直しても（Google Classroom への投稿から戻ったときなど）勝手には開かない。
- レッスンの課題は、レッスンの凡例と「クリア N」を出す。進み具合をまだ読み込んでいない間は、席を灰色（読み込み中）にして凡例の横に「読み込み中…」、数は「クリア -」。読み込めなかったときは、ふつうの課題の色で出さず、座席の代わりに「進み具合を読み込めませんでした」とだけ出す。
- 文字は「映す」画面の大きさ（`$font-size-projection-*`）。画面の大きさに合わせて縮む: 参加コードは `min(160px, 15vw, 20vh)`、座席の番号と数は 24px 以上（画面の高さに合わせて大きくなる）。1300×600 で参加コード 120px・座席 117×67px（番号 30px）、1920×1080 で参加コード 160px・座席 175×161px（番号 48px）。どちらも 40 席と参加コードが画面に収まり、スクロールしない。

| data-testid | 要素 | 説明 |
|---|---|---|
| `classroom-projection` | div[role=dialog] | 映す画面の全体。［閉じる］・Esc で閉じる |
| `classroom-projection-title` | span | 「クラス名 › 課題名」 |
| `classroom-projection-close` | button | ［閉じる］（開いたときにフォーカスがある） |
| `classroom-projection-code` | span | 参加コード（大きく） |
| `classroom-projection-counts` | div | 数の札のまとまり |
| `classroom-projection-joined` | span | 「参加 N / N」（その日に入った生徒） |
| `classroom-projection-submitted` | span | 「提出 N」（ふつうの課題・作品を出すレッスン） |
| `classroom-projection-cleared` | span | 「クリア N」（レッスンの課題） |
| `classroom-projection-legend` | div | 座席の色の凡例（各項目 `classroom-projection-legend-{kind}`） |
| `classroom-projection-seats` | div | 座席（10 列） |
| `classroom-projection-seat-{n}` | span | 1 席（出席番号だけ。`data-seat-color` = `empty` / `joined` / `submitted` / `returned` / `notStarted` / `inProgress` / `cleared` / `loading`（レッスンの進み具合をまだ読み込んでいない）） |
| `classroom-projection-lesson-loading` | span | レッスンの進み具合を読み込み中の「読み込み中…」（凡例の横） |
| `classroom-projection-lesson-error` | p | レッスンの進み具合を読み込めなかったときの短い表示（座席の代わり） |
