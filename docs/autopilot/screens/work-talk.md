# モニター: EPIC・小さなタスクの所で聞く・頼む

作業を止めずに、その EPIC・小さなタスクのことを聞く・頼む窓。答えは同じ所に付く。置き場・受け口・答える worker は [`../talk.md`](../talk.md) の「作業の所で聞く・頼む」。

![答えが付いたところ](../screenshots/monitor-work-answer-light.png)

![暗い色](../screenshots/monitor-work-answer-dark.png)

![作業机の「新しい答え」と、流れのカード](../screenshots/monitor-work-news-light.png)

![めやすを過ぎたとき](../screenshots/monitor-work-late-light.png)

![スマホの幅（ホストに貼る文）](../screenshots/monitor-work-phone-light.png)

## 開く・閉じる

どこから開いても、同じ 1 つの窓・同じ 1 つの話になる。子の所から開くと、親の EPIC の話が開く。

| 入口 | いつ |
|---|---|
| 流れのカードの［聞く・頼む］（`work-open`） | いつも |
| 行の ⋯ の「💬 聞く・頼む」（作業机・表） | いつも。定期タスクでは押せず「定期タスクは GitHub で直す」と出る |
| 「新しい答え」の印（`work-new`）と、作業机の「新しい答え」の欄（`desk-news`） | まだ見ていない答えがあるとき |
| 確認の画面の上の行の［聞く・頼む］（`release-view-ask`） | いつも |
| 探す欄に番号だけを入れる（`desk-work-find`） | 済んで板から外れた EPIC・小さなタスクを開くとき |
| 「前に話したこと」の［開く］ | ここで話したものを探したとき |

`Esc`・［閉じる］・窓の外を押すと閉じ、フォーカスは開いた所へ戻る。

## 出るもの

| 場所 | 中身 |
|---|---|
| 題の行 | 番の札（流れ・表と同じもの）・`#番号`・題 |
| アイデアのときに話したこと | その EPIC・小さなタスクを作った（足した）話。［この話を開く］ |
| 話したこと（`work-talk`） | 人間の言葉と画像・AI の答え・「見た所」・「確かめていません」。子の所で聞いたものは「#N のこと」 |
| 待っているあいだ（`work-reading`） | 「読みました。◯時◯分 ごろまでに答えます」。［言い直す］［やめる］ |
| めやすを過ぎた（`work-late`） | ［もう一度頼む］［ホストに貼る文にする］。作業机にも出る |
| 頼み | 「頼みを受け取りました」。AI がここから直すことはまだできない、と添える |
| 貼る文 | ［文をコピーする］［渡した］ |
| 書く欄（`work-box`）の上（`work-note`） | 「作業は止まりません。答えは、ここに付きます。」いつも同じ文（相手の様子や AI の見分けで変えない） |
| 書く欄の下（`work-stop-note`） | 「止めたいときは、これまでどおり GitHub で止めます（Status と 🙋）。」 |

- ［聞く］か ⌘ / Ctrl + Enter で送る。送れなかったときは、言葉が欄に残る。
- 書きかけは所ごとに、言葉は localStorage（`autopilot:workBox`）、画像は IndexedDB（`autopilot-talk`）に残る。5 秒ごとの読み直しで、欄は作り直さない。
- ［言い直す］は、言葉と画像を欄に戻す。［消す］は、もう一度確かめてから消す。
- 「差し戻す」「設計に戻す」「EPIC にする」は出さない。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
