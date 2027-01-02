# モニター: EPIC・小さなタスクの所で聞く・頼む

作業を止めずに、その EPIC・小さなタスクのことを聞く・頼む窓。答えは同じ所に付く。置き場・受け口・答える worker は [`../talk.md`](../talk.md) の「作業の所で聞く・頼む」。

![答えが付いたところ](../screenshots/monitor-work-answer-light.png)

![暗い色](../screenshots/monitor-work-answer-dark.png)

![作業机の「新しい答え」と、流れのカード](../screenshots/monitor-work-news-light.png)

![めやすを過ぎたとき](../screenshots/monitor-work-late-light.png)

![スマホの幅（ホストに貼る文）](../screenshots/monitor-work-phone-light.png)

![直しました](../screenshots/monitor-work-fixed-light.png)

![合意を変える頼み](../screenshots/monitor-work-changes-light.png)

![道を選んだあとの結果と、入った先の番号](../screenshots/monitor-work-result-light.png)

![設計に戻して、止まった EPIC（暗い色）](../screenshots/monitor-work-returned-dark.png)

![AI が書いたまとめを、本文に足す前](../screenshots/monitor-work-summary-light.png)

![設計に戻した EPIC（スマホの幅）](../screenshots/monitor-work-returned-phone-light.png)

![スマホの幅・暗い色](../screenshots/monitor-work-fix-phone-dark.png)

![設計待ちの EPIC の本文に足す文（暗い色）](../screenshots/monitor-work-add-dark.png)

![小さなタスクのストーリーを変える頼み](../screenshots/monitor-work-small-changes-light.png)

![EPIC にして、止まった小さなタスク（暗い色）](../screenshots/monitor-work-small-returned-dark.png)

![別の小さなタスクにして開いた、新しいアイデア](../screenshots/monitor-work-small-separate-light.png)

![小さなタスクのストーリーを変える頼み（スマホの幅）](../screenshots/monitor-work-small-changes-phone-light.png)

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

「[新しいアイデアを話す](talk.md)」から送られてきた言葉も、ここで話したものと同じに並ぶ。

`Esc`・［閉じる］・窓の外を押すと閉じ、フォーカスは開いた所へ戻る。

## 出るもの

| 場所 | 中身 |
|---|---|
| 題の行 | 番の札（流れ・表と同じもの）・`#番号`・題 |
| アイデアのときに話したこと | その EPIC・小さなタスクを作った（足した）話。［この話を開く］ |
| 話したこと（`work-talk`） | 人間の言葉と画像・AI の答え・「見た所」・「確かめていません」。子の所で聞いたものは「#N のこと」 |
| 待っているあいだ（`work-reading`） | 「読みました。◯時◯分 ごろまでに答えます」。［言い直す］［やめる］ |
| めやすを過ぎた・直せなかった（`work-late`） | わけと、［もう一度頼む］［ホストに貼る文にする］。作業机にも出る |
| 頼み（`work-fixing`） | 「頼みを受け取りました」と、だれに渡すか・めやす。作業は止めず、切れ目で直す |
| 直った（`work-fixed`） | 「直しました: …」と、直した所の番号。同じ話に付き、「新しい答え」になる |
| 合意を変える頼み（`work-changes`） | 「合意した内容を変えます」と、変わること。2 つの道から選ぶまで、確かめには進まない（確かめがこれからある所だけに書く）。作業机にも出る |
| 設計に戻す（`work-return`） | 何が止まり、何が残り、次に何が起きるか・GitHub に出る文・［設計に戻す］。印が残っていても押せる。AI が「変わらない」と見た頼みでは、たたんだ欄（`work-ways`）の中。欄の見出しは、選べる道の名前だけ。済んだ EPIC と、マージずみで［EPIC を閉じる］を待つ EPIC では出ない（「あとの EPIC に入れる」だけが残る） |
| あとの EPIC に入れる（`work-later`） | 作業のいまの様子（動いていれば「いまの作業は続きます」、設計に戻したなら止まったままのこと、済んだなら済んでいること。ほかは書かない）・GitHub に出る文・［あとの EPIC に入れる］。印が残っていれば押せない |
| EPIC にする（小さなタスクの `work-return`） | 「設計に戻す」の代わりに出る。この Issue がそのまま EPIC になること・残しておく PR の番号・GitHub に出る文。印が残っていても押せる |
| 別の小さなタスクにする（小さなタスクの `work-later`） | 「あとの EPIC に入れる」の代わりに出る。新しいアイデアに入る文。押すと「新しいアイデアを話す」の窓が開く。GitHub にはまだ出ないので、印が残っていても押せる。済んだ小さなタスクでは、これだけがたたまずに出て、「もう一度頼む」は出ない |
| 道を選んだあと・済んだあと（`work-result`） | 「前に話したこと」と同じ結果の札（「あとの EPIC に入れました」「設計に戻すのを取り消しました」「本文に足しました」「設計しなおしました」など）と、入った先の番号（あとの EPIC と、その子）。答えと「直しました」は、その文が出ているので重ねない。別の小さなタスクにしたときは［新しいアイデアを開く］も出る |
| 止まった EPIC への頼み（`work-waiting-design`） | 「#N を設計に戻したので、もう一度合意するまで待ってから直します」。めやすの時刻は出さない |
| 止まった EPIC の帯（`work-returned`） | 「#N は設計に戻したので、作業は止まっています」と［続きから動かす］（`work-go-on`）。設計の相談が始まると、ボタンは消える。子の所でも同じものが出る |
| まとめ（`work-summing`・`work-summary`） | AI がまとめを書いているあいだのめやす / できたまとめの全部と［まとめを本文に足す］。作業机にも出る |
| 設計待ちの EPIC への頼み（`work-add`） | 本文に足す文の全部と［この文を #N に足す］。公開しない言葉・画像の選びは「新しいアイデアを話す」と同じ。「設計に戻す」「あとの EPIC に入れる」は出ない |
| 確かめを待たせているわけ（`work-hold`） | 「ここで話したこと N つが済むまで、確かめには進みません」。流れのカードにも出る。確かめがこれからある所だけで、済んだもの・設計待ち・設計に戻したものには出ない |
| 貼る文 | ［文をコピーする］［渡した］ |
| 書く欄（`work-box`）の上（`work-note`） | 「作業は止まりません。答えは、ここに付きます。」いつも同じ文（相手の様子や AI の見分けで変えない） |
| 書く欄の下（`work-stop-note`） | 「止めたいときは、頼みを送ってから［設計に戻す］を選びます。これまでどおり GitHub で止めることもできます（Status と 🙋）。」小さなタスクの所では［EPIC にする］ |

- ［聞く］か ⌘ / Ctrl + Enter で送る。送れなかったときは、言葉が欄に残る。
- 書きかけは所ごとに、言葉は localStorage（`autopilot:workBox`）、画像は IndexedDB（`autopilot-talk`）に残る。5 秒ごとの読み直しで、欄は作り直さない。
- ［言い直す］は、言葉と画像を欄に戻す。［消す］は、もう一度確かめてから消す。
- 「差し戻す」は出さない。小さなタスクの所では、「設計に戻す」「あとの EPIC」という言葉も出さない（止まった帯・様子の札・作業机の行も「EPIC にした」になる）。

## License

This document is part of the Smalruby autopilot and is licensed under the **MIT License** (not the repository's AGPL-3.0). See `tools/autopilot/LICENSE`.
