# Close the "connection lost" alerts when the extension is connected again

- User Story: smalruby/smalruby3-editor#5511
- Status: accepted
- Date: 2026-12-30
- Upstream: packages/scratch-gui/src/lib/vm-listener-hoc.jsx, packages/scratch-gui/src/reducers/alerts.js, packages/scratch-gui/src/containers/alert.jsx, packages/scratch-gui/test/unit/util/vm-listener-hoc.test.jsx, packages/scratch-gui/test/unit/reducers/alerts-reducer.test.js

Sorry, this is written in Japanese.

# つなぎ直したら「接続が失われました」の知らせを閉じる

upstream は、接続が切れるたびに知らせを 1 つ足し、［再接続］を押したときに、その 1 つだけを閉じる。
パレットの「！」からつなぎ直すと知らせが残り、切れるたびに増える。反対に、［再接続］からつなぎ直すのに失敗すると、
切れたままなのに知らせが消える。メッシュを使う授業で、つながっているのかどうかが分からなくなる。

## 判断基準や制限

* 知らせは、いまの接続の様子と合っていること。
* `PERIPHERAL_CONNECTED` には、どの拡張機能がつながったかが入っていない。別の拡張機能の、まだ切れている知らせは閉じない。
* upstream のファイルの変更を少なくする。

## 選択肢

* `PERIPHERAL_CONNECTED` が来たら、つながっている拡張機能の知らせを閉じる
* つなぐ画面（「！」・［再接続］・出席番号でつながる など）のそれぞれで知らせを閉じる

## 決定

**採用:** `PERIPHERAL_CONNECTED` が来たら、つながっている拡張機能の知らせを閉じる

* どの拡張機能がつながっているかは、`vm.getPeripheralIsConnected()` を拡張機能ごとに見て決める。
  つないで使うどの拡張機能も、このイベントを出す時点で接続済みになっている。
* 同じ拡張機能の知らせは 1 つだけにする。
* ［再接続］を押しただけでは閉じない。つながったら閉じ、つなぎ直せなかったら残る。閉じるボタン（×）は、これまでどおり使える。
* 知らせはモーダルの上に出るので、残したままだと、つなぐ画面の見出しと閉じるボタンにかぶる。その拡張機能をつなぐ画面が
  開いているあいだは描かず、つながらないまま画面を閉じたら、また出す。
* つなぐ画面を開いたまま接続が切れたときは、知らせを画面の上に描く（upstream と同じ）。つなぐ画面は「接続されました」のまま
  変わらないので、隠すと切れたことが分からない。隠すのは、画面を開いたときにもう出ていた知らせだけ（`behindConnectionModal`）。
* つなぐ画面ごとに閉じる案は、画面を足すたびに忘れやすいので選ばなかった。
* upstream が同じ直しを入れたら、この差を外す。
