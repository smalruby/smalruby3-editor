// コース「スモウルビー甲子園にちょうせん（Ruby）」（#2714・#3328）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// ブロックのコース（koshien.locale.js）と同じレッスンを、ルビータブで `koshien.*` を書いて進める。答えは見せず、ヒントだけ。
// Ruby だけの書き方（文字列と数・to_s / to_i・0 から数える配列・length / push / delete_at / each）をヒントで説明する。
// 式展開（"#{x}:#{y}"）と split もルビータブでブロックになる（#4461）ので、座標を作る・分けるのに使って教える。

const C = 'gui.lessons.challenge.';
const R = `${C}koshien-ruby-l0-readiness.`;

export const ja = {
    'gui.lessons.course.koshien-ni-chousen-ruby.name': 'スモウルビー甲子園にちょうせん（Ruby）',
    'gui.lessons.course.koshien-ni-chousen-ruby.description':
        'ブロックで作った甲子園の AI を、Ruby で書くよ。文字列と数のちがいや、0 番目から数える配列など、Ruby だけの書き方も覚えよう。',
    // レッスン 0: じゅんびチェック
    'gui.lessons.lesson.koshien-ruby-l0.name': '始める前に',
    [`${R}name`]: 'じゅんびチェック',
    [`${R}task`]:
        'ブロックのコース「スモウルビー甲子園にちょうせん」で作ったことを、4 問で確かめよう。ブロックの絵を見て、どう動くかを選んでね。\nまちがえたら、おすすめのチャレンジを教えるよ',
    [`${R}koshien-l1-walk.question`]: '自分（player1）は 3:2 にいる。2 ターンが終わると、自分はどこにいる？',
    [`${R}koshien-l1-walk.choice1`]: '4:2',
    [`${R}koshien-l1-walk.choice2`]: '5:2',
    [`${R}koshien-l1-walk.choice3`]: '3:4',
    [`${R}koshien-l1-walk.explanation`]:
        '「移動する」は予約で、「ターンを終了する」で 1 マス動くよ。4:2、5:2 と 2 マス右へ動くので、5:2 にいるよ。',
    [`${R}koshien-l3-join.question`]: '自分は 3:2 にいる。このプログラムで、自分はどこへ動く？',
    [`${R}koshien-l3-join.choice1`]: '3:3',
    [`${R}koshien-l3-join.choice2`]: '4:2',
    [`${R}koshien-l3-join.choice3`]: '31:2',
    [`${R}koshien-l3-join.explanation`]: 'x の 3 に 1 を足した 4 と、「:」と、y の 2 をつなぐので、「4:2」になるよ。',
    [`${R}koshien-l5-route.question`]: '自分は 3:2 にいる。このプログラムで、自分はどこへ動く？',
    [`${R}koshien-l5-route.choice1`]: 'ゴールの 8:9 へ動く',
    [`${R}koshien-l5-route.choice2`]: 'となりの 4:2 へ動く',
    [`${R}koshien-l5-route.choice3`]: '動かない（3:2 のまま）',
    [`${R}koshien-l5-route.explanation`]:
        '最短経路の 1 番目は、いまいるマスだよ。1 番目へ移動しても、動かないよ。となりのマスは 2 番目だよ。',
    [`${R}koshien-l6-search.question`]: 'このプログラムの 1 ターンの行動は、何回？',
    [`${R}koshien-l6-search.choice1`]: '3 回',
    [`${R}koshien-l6-search.choice2`]: '2 回',
    [`${R}koshien-l6-search.choice3`]: '1 回',
    [`${R}koshien-l6-search.explanation`]:
        '行動に数えるのは、マップ情報を取得する（調べる）と、移動するの 2 回だよ。最短経路を作るのは、行動に数えないよ。',

    // レッスン 1「ゲームにつなごう」
    'gui.lessons.lesson.koshien-ruby-l1.name': 'ゲームにつなごう',
    [`${C}koshien-ruby-l1-connect.name`]: 'ゲームにつなごう',
    [`${C}koshien-ruby-l1-connect.task`]:
        'ルビータブで、ゲームサーバへ接続するプログラムを書き、その中でターンを 1 回終わらせよう。緑の旗で動かすと、練習ゲームのターンが 1 つ進むよ',
    [`${C}koshien-ruby-l1-connect.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。ブロックのコースのレッスン 1 と同じプログラムを、Ruby で書くよ。',
    [`${C}koshien-ruby-l1-connect.step2`]:
        '甲子園の命令は、どれも「koshien.」で始まるよ。「プレイヤー名を (player1) にして、ゲームサーバへ接続する」は koshien.when_connect_game(name: "player1") do 〜 end。AI のプログラムは、この do と end のあいだに書くよ。',
    [`${C}koshien-ruby-l1-connect.step3`]:
        '「ターンを終了する」は koshien.turn_over。do と end のあいだの行に、2 文字下げて書こう。',
    [`${C}koshien-ruby-l1-connect.step4`]:
        '練習ゲームの見方は、ブロックのコースと同じ。ログ・「すべて」と「じぶん」・マスのツールチップ・メニューの「スモウルビー甲子園 > 練習設定」を使うよ。',
    [`${C}koshien-ruby-l1-connect.step5`]:
        '緑の旗を押そう。ルビータブの Ruby がブロックになってから動き、練習ゲームの「ターン」が 1 から 2 になるよ。',
    [`${C}koshien-ruby-l1-connect.debug1`]:
        '赤い波線やエラーが出たら、do と end の数がそろっているか、「"player1"」の " が半角かを確かめよう。',
    [`${C}koshien-ruby-l1-connect.debug2`]:
        'ターンが進まないときは、koshien.turn_over が do と end のあいだにあるかと、練習ゲームのログにエラーが出ていないかを見よう。',
    [`${C}koshien-ruby-l1-walk.name`]: '決まった道を歩こう',
    [`${C}koshien-ruby-l1-walk.task`]:
        '自分（player1）は 3:2 にいて、ゴールは 8:9 だよ。右へ 8:2 まで、そこから下へ 8:9 まで、1 ターンに 1 マスずつ歩いてゴールしよう。\n座標は "4:2" のように、" でかこんだ文字列で書くよ',
    [`${C}koshien-ruby-l1-walk.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。koshien.move_to と koshien.turn_over の組を、ゴールまでならべるよ。',
    [`${C}koshien-ruby-l1-walk.step2`]:
        '練習ゲームの盤面で、自分とゴールの場所を見よう。右へ行くと x が 1 ふえ、下へ行くと y が 1 ふえるよ。',
    [`${C}koshien-ruby-l1-walk.step3`]:
        '「座標 (4:2) に移動する」は koshien.move_to("4:2")。移動の予約で、koshien.turn_over で、はじめて動くよ。',
    [`${C}koshien-ruby-l1-walk.step4`]: '2 行の組をコピーして貼りつけ、座標をかえよう。ゴールまで全部で 12 マス。',
    [`${C}koshien-ruby-l1-walk.step5`]:
        '緑の旗で動かそう。ゴールしたら「できた！」。とちゅうで止まったら、ログの最後の行を見て、どの座標でつまずいたかを探そう。',
    [`${C}koshien-ruby-l1-walk.debug1`]:
        'ログに「移動できない座標です」が出たら、その行の座標がとなりのマスかを確かめよう。"4:2" の : が半角かも見よう。',
    [`${C}koshien-ruby-l1-walk.debug2`]:
        'コードタブを開くと、書いた Ruby がブロックになっているよ。ブロックのコースのプログラムと見比べよう。',

    // レッスン 2「手でゴールまで進めよう」
    'gui.lessons.lesson.koshien-ruby-l2.name': '手でゴールまで進めよう',
    [`${C}koshien-ruby-l2-by-hand.name`]: '手でゴールまで進めよう',
    [`${C}koshien-ruby-l2-by-hand.task`]:
        'ルビータブのツールバーの ▶ で、命令を 1 つずつ動かして確かめよう。慣れたら、1 ターンずつ動かしてゴールまで進もう。調べる → 移動の予約 → ターンを終了する、の順だよ',
    [`${C}koshien-ruby-l2-by-hand.step1`]: '接続のプログラムが入っているよ。まず、ゲームにつなごう。',
    [`${C}koshien-ruby-l2-by-hand.step2`]:
        '接続のプログラムの行にカーソルを置いて、ツールバーの ▶ を押そう。▶ は、カーソルのある行のスクリプトを動かすよ。',
    [`${C}koshien-ruby-l2-by-hand.step3`]:
        'end の下に、まず調べる命令を 1 行だけ書いて、その行で ▶ を押そう。動いたら、その行を koshien.move_to("4:2")（移動の予約）、koshien.turn_over（ターンを終了する）に書きかえて、1 つずつ ▶ で確かめるよ。',
    [`${C}koshien-ruby-l2-by-hand.step4`]:
        '慣れたら、1 ターン分の 3 行をならべよう。続けて書いた命令は 1 つのスクリプト（ブロックの固まり）になって、どの行で ▶ を押しても、上から順に全部動くよ。',
    [`${C}koshien-ruby-l2-by-hand.step5`]:
        'koshien.move_to の座標をとなりのマスに書きかえて ▶。1 回押すと 1 ターン進むよ。ゴールの 8:9 まで、全部で 12 ターン。',
    [`${C}koshien-ruby-l2-by-hand.debug1`]:
        '▶ を押しても動かないときは、カーソルが命令の行にあるかを見よう。動いているあいだに押すと止まるので、ターンが進んでから押そう。1 つだけ動かしたいときは、命令を 1 行だけにするよ。',
    [`${C}koshien-ruby-l2-by-hand.debug2`]:
        'ログに「このターンではもう行動できません」が出たら、命令を koshien.turn_over の 1 行だけにして ▶ を押し、ターンを終えよう。',

    // レッスン 3「座標は文字列」
    'gui.lessons.lesson.koshien-ruby-l3.name': '座標は文字列',
    [`${C}koshien-ruby-l3-join.name`]: '座標をつないで作ろう',
    [`${C}koshien-ruby-l3-join.task`]:
        'いまの x に 1 を足して文字列にし、":" と y をつないで、となりの座標を作ろう。それを使って 5 マス右へ、そこから 7 マス下へ進んでゴールしよう',
    [`${C}koshien-ruby-l3-join.step1`]: '課題の説明と、アクティビティ図を理解しよう。座標 "x:y" を、数から作るよ。',
    [`${C}koshien-ruby-l3-join.step2`]:
        '" でかこむと文字列、かこまないと数だよ。"3" + "4" は文字列を並べて "34"、3 + 4 は足し算で 7。# から後ろはメモ（コメント）で、動かないよ。',
    [`${C}koshien-ruby-l3-join.step3`]:
        'koshien.player_x は数。数と文字列は + でつなげないので、to_s で文字列にしてからつなぐよ。(koshien.player_x + 1).to_s は、足してから文字列にするよ。',
    [`${C}koshien-ruby-l3-join.step4`]:
        '"#{x}:#{y}" と書くと、#{ } の中の値を文字列にして埋めこめるよ（式展開）。to_s も + もいらないよ。5.times do 〜 end で 5 回くり返そう。下へ進むほうは、y に 1 を足すよ。',
    [`${C}koshien-ruby-l3-join.step5`]: '緑の旗で動かそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l3-join.debug1`]:
        '式展開は、ブロックでは「つなぐ」のブロックになるよ。" で始まって " で終わっているか、#{ と } が組になっているかを確かめよう。',
    [`${C}koshien-ruby-l3-join.debug2`]:
        '練習ゲームのログに、移動しようとした座標が出るよ。"41:2" のようになっていたら、+ 1 を文字列にしたあとで足していないかを見よう。',
    [`${C}koshien-ruby-l3-split.name`]: '座標を分けよう',
    [`${C}koshien-ruby-l3-split.task`]:
        'ゴールの座標 "8:9" を split(":") で分けて x と y を取り出し、x がゴールの x になるまで右へ、y がゴールの y になるまで下へ進んでゴールしよう',
    [`${C}koshien-ruby-l3-split.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。until 〜 end は「〜まで繰り返す」だよ。',
    [`${C}koshien-ruby-l3-split.step2`]:
        'koshien.goal.split(":") は、座標の文字列を ":" で分けて ["8", "9"] にするよ。Ruby は 0 から数えるので、x は [0]、y は [1] だよ。',
    [`${C}koshien-ruby-l3-split.step3`]:
        'koshien.goal.split(":")[0] は文字列の "8"。to_i で数の 8 にすると、数の koshien.player_x とくらべられるよ。"8" == 8 は、文字列と数なので同じにならないよ。',
    [`${C}koshien-ruby-l3-split.step4`]:
        'until の条件に、x とゴールの x をくらべる式を書こう。下へ進むほうは y と [1] をくらべるよ。',
    [`${C}koshien-ruby-l3-split.step5`]:
        '緑の旗で動かそう。split(":") で分けた x と y を使ってゴールしたら「できた！」',
    [`${C}koshien-ruby-l3-split.debug1`]:
        'koshien.goal[0] だと 1 文字目なので、"10:3" の x が "1" になってしまうよ。split(":") で分けよう。分けたものは配列（リスト）だよ。split(":")[0] のように続けて書いても、$pos = koshien.goal.split(":") と変数に入れてから $pos[0] と書いてもよいよ。',
    [`${C}koshien-ruby-l3-split.debug2`]:
        'くらべる両方が数かを確かめよう。ルビータブの練習ゲームでは to_i が無くても進むことがあるけど、本物の甲子園（「AIを試す」「AIを保存」）の Ruby では "8" と 8 が同じにならず、ゴールを通りすぎて止まらないよ。',
    [`${C}koshien-ruby-l3-position.name`]: '座標の命令を使おう',
    [`${C}koshien-ruby-l3-position.task`]:
        'koshien.position(x, y) で座標を作り、koshien.position_of_x(座標) で x を取り出そう。2 けたの座標でも、文字を数えずに使えるよ。これでゴールしよう',
    [`${C}koshien-ruby-l3-position.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。レッスン 3 の 2 と同じ動きを、座標の命令で書くよ。',
    [`${C}koshien-ruby-l3-position.step2`]:
        'koshien.position(x, y) は、数の x と y から座標の文字列を作るよ（「座標 (x) (y)」のブロック）。',
    [`${C}koshien-ruby-l3-position.step3`]:
        'koshien.position_of_x(座標) は、座標の文字列から x を数で取り出すよ。y は koshien.position_of_y。',
    [`${C}koshien-ruby-l3-position.step4`]: 'until の条件と移動先に、座標の命令を使おう。下へ進むほうも書こう。',
    [`${C}koshien-ruby-l3-position.step5`]: '緑の旗で動かそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l3-position.debug1`]:
        'koshien.position の ( ) の中は、x、y の順だよ。逆にすると、ちがうマスへ行こうとするよ。',
    [`${C}koshien-ruby-l3-position.debug2`]:
        'ログに「移動できない座標です」が出たら、その座標を練習ゲームのマスで探そう。',

    // レッスン 4「変数で覚えよう」
    'gui.lessons.lesson.koshien-ruby-l4.name': '変数で覚えよう',
    [`${C}koshien-ruby-l4-variable.name`]: '変数で覚えよう',
    [`${C}koshien-ruby-l4-variable.task`]:
        'ゴールの座標を変数 $ゴール に、次に行くマスの x・y を $x・$y に覚えよう。x がゴールの x より小さいあいだは右へ、それからは下へ、1 マスずつ進んでゴールしよう',
    [`${C}koshien-ruby-l4-variable.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。毎ターン、いまの x・y を覚え、どちらかに 1 を足して、その座標へ移動するよ。',
    [`${C}koshien-ruby-l4-variable.step2`]:
        '$ で始まる名前が変数だよ（ブロックの「すべてのスプライト用」の変数）。= で値を入れるよ。',
    [`${C}koshien-ruby-l4-variable.step3`]:
        '$x += 1 は $x = $x + 1 と同じで、1 ふやすよ（「(x) を (1) ずつ変える」）。',
    [`${C}koshien-ruby-l4-variable.step4`]:
        'if 〜 else 〜 end で、右か下かを選ぼう。そのあと koshien.position($x, $y) へ移動して、ターンを終えるよ。これを自分がゴールにつくまでくり返そう。',
    [`${C}koshien-ruby-l4-variable.step5`]: '緑の旗で動かそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l4-variable.debug1`]:
        'コードタブの「変数」で $x と $y にチェックを付け、練習ゲームの下の「スプライトと背景を見る」を押そう。ステージの変数のモニターで、$x と $y がふえていくかを見よう。盤面に戻すときは、緑の旗の並びの「練習ゲームを出す」のボタン（マス目の絵）を押そう。ふえないときは、覚える行がくり返しの中の最初にあるかを確かめよう。',
    [`${C}koshien-ruby-l4-variable.debug2`]:
        '$ を忘れると、ルビータブではエラーになるか、別のものになるよ。変数の名前の前の $ を確かめよう。',

    // レッスン 5「リストで道をたどろう」
    'gui.lessons.lesson.koshien-ruby-l5.name': 'リストで道をたどろう',
    [`${C}koshien-ruby-l5-route.name`]: 'リストで道をたどろう',
    [`${C}koshien-ruby-l5-route.task`]:
        'ゴールまでの最短経路を配列（リスト）$最短経路 に入れよう。最初の座標 [0] へ移動して消す、を配列が空になるまでくり返して、ゴールしよう',
    [`${C}koshien-ruby-l5-route.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。道を 1 回だけ計算して、配列の最初から順にたどるよ。',
    [`${C}koshien-ruby-l5-route.step2`]:
        'koshien.calc_route(result: $最短経路) で、ゴールまでの道が配列に入るよ。ステージのリストのモニターで中身を見よう（コードタブの「変数」でチェックを付け、練習ゲームの下の「スプライトと背景を見る」を押すと出るよ）。',
    [`${C}koshien-ruby-l5-route.step3`]:
        '配列は 0 番目から数えるよ。[0] がブロックの「1 番目」で、いまいるマス。length は入っている数（「長さ」）。delete_at(0) で最初を消すよ。足すときは push を使うよ。',
    [`${C}koshien-ruby-l5-route.step4`]:
        '最初を消したら、[0] がとなりのマスになるよ。[0] へ移動 → [0] を消す → ターンを終える、を length が 0 になるまでくり返そう。',
    [`${C}koshien-ruby-l5-route.step5`]: '緑の旗で動かそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l5-route.debug1`]:
        '「移動できない座標です」が出たら、[1] と書いていないかを見よう。ブロックの「1 番目」は、Ruby では [0] だよ。',
    [`${C}koshien-ruby-l5-route.debug2`]:
        'リストのモニターに何も出ないときは、result: のあとの変数の名前が、使っている名前と同じかを確かめよう。',

    // レッスン 6「しらべてゴールへ」
    'gui.lessons.lesson.koshien-ruby-l6.name': 'しらべてゴールへ',
    [`${C}koshien-ruby-l6-search.name`]: 'しらべてゴールへ',
    [`${C}koshien-ruby-l6-search.task`]:
        '毎ターン、まわりを調べてから最短経路を作り直し、その 2 番目（となりのマス）へ移動しよう',
    [`${C}koshien-ruby-l6-search.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。loop do 〜 end（「ずっと」）の中で、調べる → 経路を作る → 移動する → ターンを終える、をくり返すよ。',
    [`${C}koshien-ruby-l6-search.step2`]:
        'koshien.get_map_area(koshien.player) で、自分のまわり 5×5 マスを調べるよ。',
    [`${C}koshien-ruby-l6-search.step3`]: '経路の 2 番目（となりのマス）は、Ruby では [1] だよ（0 から数えるので）。',
    [`${C}koshien-ruby-l6-search.step4`]:
        'loop do の中に、調べる・経路を作る・移動する・ターンを終えるを 1 行ずつ書こう。1 ターンの行動は 2 回まで（調べる・移動する）。経路を作るのは数えないよ。',
    [`${C}koshien-ruby-l6-search.step5`]: '緑の旗で動かそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l6-search.debug1`]:
        'ログに「このターンではもう行動できません」が出たら、1 ターンの中に調べる・移動するが 3 つ以上ないかを確かめよう。',
    [`${C}koshien-ruby-l6-search.debug2`]:
        'ずっと同じマスにいるときは、[0]（いまいるマス）へ移動していないか、koshien.turn_over があるかを見よう。',

    // レッスン 7「近いアイテムを取りながら」
    'gui.lessons.lesson.koshien-ruby-l7.name': '近いアイテムを取りながら',
    [`${C}koshien-ruby-l7-nearest.name`]: '近いアイテムを取りながら',
    [`${C}koshien-ruby-l7-nearest.task`]:
        '毎ターン、まわりを調べて、見つけた加点アイテムの中で一番近いものへ進もう。アイテムが見つからないときはゴールへ。アイテムを 1 つ以上取ってゴールしよう。\n近さは「x の差」と「y の差」の大きさを abs で求め、足して比べるよ',
    [`${C}koshien-ruby-l7-nearest.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。ブロックのコースのレッスン 7 と同じ考え方を、Ruby で書くよ。',
    [`${C}koshien-ruby-l7-nearest.step2`]:
        'koshien.locate_objects で、まわりのアイテム（a〜e）の座標を配列 $アイテム に入れるよ。',
    [`${C}koshien-ruby-l7-nearest.step3`]:
        '近さは、x の差と y の差の大きさ（abs は絶対値）を足したもの。$番号 は 1 から数えているので、配列から取り出すときは [$番号 - 1] にするよ。',
    [`${C}koshien-ruby-l7-nearest.step4`]:
        '$一番近い距離 を 100 にしてから、$アイテム.length.times do 〜 end で 1 つずつくらべよう。$アイテム.each do |item| 〜 end と書くと、item に 1 つずつ入れてくり返せるよ。',
    [`${C}koshien-ruby-l7-nearest.step5`]:
        'koshien.calc_route の src:・dst:・except_cells: で、始点・終点・通らない座標を決めて道を作ろう。$通らない座標 は、loop do の前で clear しておくよ（次のレッスンで使うよ）。',
    [`${C}koshien-ruby-l7-nearest.step6`]:
        '緑の旗で動かそう。abs で近さを比べ、アイテムを 1 つ以上取ってゴールしたら「できた！」。スコアをレッスン 6 のときと比べてみよう。',
    [`${C}koshien-ruby-l7-nearest.debug1`]:
        'アイテムの方へ行かないときは、変数のモニターで $目指す座標 と $一番近い距離 を見よう。モニターは、コードタブの「変数」でチェックを付け、練習ゲームの下の「スプライトと背景を見る」を押すと出るよ。',
    [`${C}koshien-ruby-l7-nearest.debug2`]:
        '「移動できない座標です」が出たら、$アイテム[$番号] と書いていないかを見よう。$番号 が 1 から始まるなら、- 1 がいるよ。',

    // レッスン 8「減点アイテムをよけよう」
    'gui.lessons.lesson.koshien-ruby-l8.name': '減点アイテムをよけよう',
    [`${C}koshien-ruby-l8-avoid.name`]: '減点アイテムをよけよう',
    [`${C}koshien-ruby-l8-avoid.task`]:
        'マップ「めいろ」では、ゴールまでの最短の道に減点アイテムがあるよ。減点アイテムの座標を配列 $通らない座標 に集め、そこを通らない道でゴールしよう。\n減点アイテムを 1 つも取らずにゴールすると「できた！」',
    [`${C}koshien-ruby-l8-avoid.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。毎ターン、調べる → 減点アイテムを集める → それを通らない道を作る → 1 マス進む、をくり返すよ。',
    [`${C}koshien-ruby-l8-avoid.step2`]:
        'チャレンジは接続のプログラムだけで始まるよ。まず、レッスン 6 と同じプログラムを書いて「めいろ」で動かし、練習ゲームの「すべて」で減点アイテム（A〜D）を通るかを見よう。',
    [`${C}koshien-ruby-l8-avoid.step3`]:
        'objects: "ABCD" で減点アイテムを、中心 "8:8"・範囲 17 でマップ全体から集めるよ。',
    [`${C}koshien-ruby-l8-avoid.step4`]: 'except_cells: $通らない座標 で、そのマスを壁と同じにして道を作ろう。',
    [`${C}koshien-ruby-l8-avoid.step5`]: '緑の旗で動かそう。減点アイテムをよけてゴールしたら「できた！」',
    [`${C}koshien-ruby-l8-avoid.debug1`]:
        '減点アイテムを取ってしまったら、$通らない座標 のリストのモニターに、その座標が入っていたかを見よう。モニターは、コードタブの「変数」でチェックを付け、練習ゲームの下の「スプライトと背景を見る」を押すと出るよ。調べるのが、集めるより先かも確かめよう。',
    [`${C}koshien-ruby-l8-avoid.debug2`]:
        '"ABCD" は大文字、"abcde" は小文字だよ。大文字と小文字がちがうと、ちがうアイテムになるよ。',

    // レッスン 9「ターンを数えよう」
    'gui.lessons.lesson.koshien-ruby-l9.name': 'ターンを数えよう',
    [`${C}koshien-ruby-l9-count.name`]: 'ターンを数えよう',
    [`${C}koshien-ruby-l9-count.task`]:
        '変数 $ターン でターンを数え、20 ターンより前は近いアイテム、20 ターンからはゴールを目指そう。減点アイテムはよけるよ。\nマップ「くら」で、アイテムを 2 つ以上取って、45 ターンまでにゴールすると「できた！」',
    [`${C}koshien-ruby-l9-count.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。レッスン 7 と 8 のプログラムを合わせ、if でアイテムを探すかどうかを決めるよ。',
    [`${C}koshien-ruby-l9-count.step2`]:
        'まず、レッスン 7 と同じプログラムを書いて「くら」で動かしてみよう。アイテムを取り続けると、ゴールが 49 ターン目になるよ。',
    [`${C}koshien-ruby-l9-count.step3`]: 'loop do の前で $ターン = 0、loop do の中の最初で $ターン += 1 にしよう。',
    [`${C}koshien-ruby-l9-count.step4`]:
        '$目指す座標 をまずゴールにして、if $ターン < 20 の中でだけ、近いアイテムを探して書きかえよう。',
    [`${C}koshien-ruby-l9-count.step5`]:
        '緑の旗で動かそう。45 ターンまでにゴールしたら「できた！」。20 を 15 や 30 にかえて、スコアを比べてみよう。',
    [`${C}koshien-ruby-l9-count.debug1`]:
        '20 ターンをすぎてもアイテムの方へ行くときは、$目指す座標 をゴールにする行が if の前にあるかを確かめよう。',
    [`${C}koshien-ruby-l9-count.debug2`]:
        '$ターン がふえないときは、+= 1 が loop do の中にあり、= 0 が外にあるかを見よう。',

    // レッスン 10「かわりばんこに調べよう」
    'gui.lessons.lesson.koshien-ruby-l10.name': 'かわりばんこに調べよう',
    [`${C}koshien-ruby-l10-alternate.name`]: 'かわりばんこに調べよう',
    [`${C}koshien-ruby-l10-alternate.task`]:
        '相手のAIが「アイテム優先」でアイテムを取りに来るよ。奇数ターンは目指す座標のまわり、偶数ターンは自分のまわりを調べよう。アイテムを 1 つ以上取ってゴールすると「できた！」\nマップは「すいろ」',
    [`${C}koshien-ruby-l10-alternate.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。レッスン 9 と同じプログラムを書き、調べる場所をターンで変えるよ。',
    [`${C}koshien-ruby-l10-alternate.step2`]:
        '練習ゲームの「すべて」と「じぶん」を見比べよう。相手が取ったアイテムが、「じぶん」ではまだ残って見えることがあるよ。',
    [`${C}koshien-ruby-l10-alternate.step3`]:
        '% は割った余りだよ。$ターン % 2 == 1 なら奇数のターン。== は「同じか」、= は「入れる」で、ちがうものだよ。',
    [`${C}koshien-ruby-l10-alternate.step4`]:
        'if 〜 else 〜 end で、奇数ターンは koshien.get_map_area($目指す座標)、偶数ターンは自分のまわりを調べよう。$目指す座標 は loop do の前でゴールにしておこう。',
    [`${C}koshien-ruby-l10-alternate.step5`]: '緑の旗で動かそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l10-alternate.debug1`]:
        'もうアイテムが無い場所へ向かい続けるときは、ログの「マップ取得」の座標で、奇数ターンに目指す座標を調べているかを見よう。',
    [`${C}koshien-ruby-l10-alternate.debug2`]:
        'if の条件に = を 1 つだけ書くと、くらべずに入れてしまうよ。== になっているかを確かめよう。',

    // レッスン 11「まとめ」
    'gui.lessons.lesson.koshien-ruby-l11.name': 'まとめ',
    [`${C}koshien-ruby-l11-final.name`]: '甲子園の AI を仕上げよう',
    [`${C}koshien-ruby-l11-final.task`]:
        'マップ「めいろ」・相手のAI「アイテム優先」で、減点アイテムをよけ、アイテムを取りながらゴールしよう。減点アイテムを取らずに、アイテムを 2 つ以上取ってゴールすると「できた！」\nできたら「AIを保存」で、本物の甲子園に出られるよ',
    [`${C}koshien-ruby-l11-final.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。これまでのレッスンで書いたものを、全部合わせた AI だよ。',
    [`${C}koshien-ruby-l11-final.step2`]:
        '作戦を考えよう。早くゴールするとゴールの点が多いよ。遠くの高い点のアイテムと、近くの低い点のアイテムのどちらがよいかは、かかるターンで比べるよ。',
    [`${C}koshien-ruby-l11-final.step3`]:
        '減点アイテムを集めるのはレッスン 8 と同じ。範囲（sq_size:）や、アイテムをやめるターンを変えて、スコアを比べよう。',
    [`${C}koshien-ruby-l11-final.step4`]: '調べる場所をかわりばんこにするのはレッスン 10 と同じ。',
    [`${C}koshien-ruby-l11-final.step5`]:
        'できたら、メニューの「スモウルビー甲子園」の「AIを試す」で、本物のゲームの画面で動かそう。「AIを保存」で .rb のファイルにすると、本物の甲子園に出せるよ。',
    [`${C}koshien-ruby-l11-final.debug1`]:
        'うまくいかないときは、練習設定でターン間隔を長くして、ログと変数・リストのモニターを、練習ゲームの盤面と見比べよう。モニターは、コードタブの「変数」でチェックを付け、練習ゲームの下の「スプライトと背景を見る」を押すと出るよ。',
    [`${C}koshien-ruby-l11-final.debug2`]:
        '保存した .rb のファイルは、ルビータブの Ruby と同じ形だよ。本物の Ruby でそのまま動くよ。',
};

export const jaHira = {
    'gui.lessons.course.koshien-ni-chousen-ruby.name': 'スモウルビーこうしえんに ちょうせん（Ruby）',
    'gui.lessons.course.koshien-ni-chousen-ruby.description':
        'ブロックで つくった こうしえんの AI を、Ruby で かくよ。もじれつと かずの ちがいや、0 ばんめから かぞえる はいれつなど、Ruby だけの かきかたも おぼえよう。',
    'gui.lessons.lesson.koshien-ruby-l0.name': 'はじめる まえに',
    [`${R}name`]: 'じゅんびチェック',
    [`${R}task`]:
        'ブロックの コース「スモウルビーこうしえんに ちょうせん」で つくった ことを、4 もんで たしかめよう。ブロックの えを みて、どう うごくかを えらんでね。\nまちがえたら、おすすめの チャレンジを おしえるよ',
    [`${R}koshien-l1-walk.question`]: 'じぶん（player1）は 3:2 に いる。2 ターンが おわると、じぶんは どこに いる？',
    [`${R}koshien-l1-walk.choice1`]: '4:2',
    [`${R}koshien-l1-walk.choice2`]: '5:2',
    [`${R}koshien-l1-walk.choice3`]: '3:4',
    [`${R}koshien-l1-walk.explanation`]:
        '「いどうする」は よやくで、「ターンを しゅうりょうする」で 1 マス うごくよ。4:2、5:2 と 2 マス みぎへ うごくので、5:2 に いるよ。',
    [`${R}koshien-l3-join.question`]: 'じぶんは 3:2 に いる。この プログラムで、じぶんは どこへ うごく？',
    [`${R}koshien-l3-join.choice1`]: '3:3',
    [`${R}koshien-l3-join.choice2`]: '4:2',
    [`${R}koshien-l3-join.choice3`]: '31:2',
    [`${R}koshien-l3-join.explanation`]:
        'x の 3 に 1 を たした 4 と、「:」と、y の 2 を つなぐので、「4:2」に なるよ。',
    [`${R}koshien-l5-route.question`]: 'じぶんは 3:2 に いる。この プログラムで、じぶんは どこへ うごく？',
    [`${R}koshien-l5-route.choice1`]: 'ゴールの 8:9 へ うごく',
    [`${R}koshien-l5-route.choice2`]: 'となりの 4:2 へ うごく',
    [`${R}koshien-l5-route.choice3`]: 'うごかない（3:2 の まま）',
    [`${R}koshien-l5-route.explanation`]:
        'さいたんけいろの 1 ばんめは、いま いる マスだよ。1 ばんめへ いどうしても、うごかないよ。となりの マスは 2 ばんめだよ。',
    [`${R}koshien-l6-search.question`]: 'この プログラムの 1 ターンの こうどうは、なんかい？',
    [`${R}koshien-l6-search.choice1`]: '3 かい',
    [`${R}koshien-l6-search.choice2`]: '2 かい',
    [`${R}koshien-l6-search.choice3`]: '1 かい',
    [`${R}koshien-l6-search.explanation`]:
        'こうどうに かぞえるのは、マップじょうほうを しゅとくする（しらべる）と、いどうするの 2 かいだよ。さいたんけいろを つくるのは、こうどうに かぞえないよ。',

    'gui.lessons.lesson.koshien-ruby-l1.name': 'ゲームに つなごう',
    [`${C}koshien-ruby-l1-connect.name`]: 'ゲームに つなごう',
    [`${C}koshien-ruby-l1-connect.task`]:
        'ルビータブで、ゲームサーバへ せつぞくする プログラムを かき、その なかで ターンを 1 かい おわらせよう。みどりのはたで うごかすと、れんしゅうゲームの ターンが 1 つ すすむよ',
    [`${C}koshien-ruby-l1-connect.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。ブロックの コースの レッスン 1 と おなじ プログラムを、Ruby で かくよ。',
    [`${C}koshien-ruby-l1-connect.step2`]:
        'こうしえんの めいれいは、どれも「koshien.」で はじまるよ。「プレイヤーめいを (player1) にして、ゲームサーバへ せつぞくする」は koshien.when_connect_game(name: "player1") do 〜 end。AI の プログラムは、この do と end の あいだに かくよ。',
    [`${C}koshien-ruby-l1-connect.step3`]:
        '「ターンを しゅうりょうする」は koshien.turn_over。do と end の あいだの ぎょうに、2 もじ さげて かこう。',
    [`${C}koshien-ruby-l1-connect.step4`]:
        'れんしゅうゲームの みかたは、ブロックの コースと おなじ。ログ・「すべて」と「じぶん」・マスの ツールチップ・メニューの「スモウルビーこうしえん > れんしゅうせってい」を つかうよ。',
    [`${C}koshien-ruby-l1-connect.step5`]:
        'みどりのはたを おそう。ルビータブの Ruby が ブロックに なってから うごき、れんしゅうゲームの「ターン」が 1 から 2 に なるよ。',
    [`${C}koshien-ruby-l1-connect.debug1`]:
        'あかい なみせんや エラーが でたら、do と end の かずが そろって いるか、「"player1"」の " が はんかくかを たしかめよう。',
    [`${C}koshien-ruby-l1-connect.debug2`]:
        'ターンが すすまない ときは、koshien.turn_over が do と end の あいだに あるかと、れんしゅうゲームの ログに エラーが でて いないかを みよう。',
    [`${C}koshien-ruby-l1-walk.name`]: 'きまった みちを あるこう',
    [`${C}koshien-ruby-l1-walk.task`]:
        'じぶん（player1）は 3:2 に いて、ゴールは 8:9 だよ。みぎへ 8:2 まで、そこから したへ 8:9 まで、1 ターンに 1 マスずつ あるいて ゴールしよう。\nざひょうは "4:2" のように、" で かこんだ もじれつで かくよ',
    [`${C}koshien-ruby-l1-walk.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。koshien.move_to と koshien.turn_over の くみを、ゴールまで ならべるよ。',
    [`${C}koshien-ruby-l1-walk.step2`]:
        'れんしゅうゲームの ばんめんで、じぶんと ゴールの ばしょを みよう。みぎへ いくと x が 1 ふえ、したへ いくと y が 1 ふえるよ。',
    [`${C}koshien-ruby-l1-walk.step3`]:
        '「ざひょう (4:2) に いどうする」は koshien.move_to("4:2")。いどうの よやくで、koshien.turn_over で、はじめて うごくよ。',
    [`${C}koshien-ruby-l1-walk.step4`]:
        '2 ぎょうの くみを コピーして はりつけ、ざひょうを かえよう。ゴールまで ぜんぶで 12 マス。',
    [`${C}koshien-ruby-l1-walk.step5`]:
        'みどりのはたで うごかそう。ゴールしたら「できた！」。とちゅうで とまったら、ログの さいごの ぎょうを みて、どの ざひょうで つまずいたかを さがそう。',
    [`${C}koshien-ruby-l1-walk.debug1`]:
        'ログに「いどうできない ざひょうです」が でたら、その ぎょうの ざひょうが となりの マスかを たしかめよう。"4:2" の : が はんかくかも みよう。',
    [`${C}koshien-ruby-l1-walk.debug2`]:
        'コードタブを ひらくと、かいた Ruby が ブロックに なって いるよ。ブロックの コースの プログラムと みくらべよう。',

    'gui.lessons.lesson.koshien-ruby-l2.name': 'てで ゴールまで すすめよう',
    [`${C}koshien-ruby-l2-by-hand.name`]: 'てで ゴールまで すすめよう',
    [`${C}koshien-ruby-l2-by-hand.task`]:
        'ルビータブの ツールバーの ▶ で、めいれいを 1 つずつ うごかして たしかめよう。なれたら、1 ターンずつ うごかして ゴールまで すすもう。しらべる → いどうの よやく → ターンを しゅうりょうする、の じゅんだよ',
    [`${C}koshien-ruby-l2-by-hand.step1`]: 'せつぞくの プログラムが はいって いるよ。まず、ゲームに つなごう。',
    [`${C}koshien-ruby-l2-by-hand.step2`]:
        'せつぞくの プログラムの ぎょうに カーソルを おいて、ツールバーの ▶ を おそう。▶ は、カーソルの ある ぎょうの スクリプトを うごかすよ。',
    [`${C}koshien-ruby-l2-by-hand.step3`]:
        'end の したに、まず しらべる めいれいを 1 ぎょうだけ かいて、その ぎょうで ▶ を おそう。うごいたら、その ぎょうを koshien.move_to("4:2")（いどうの よやく）、koshien.turn_over（ターンを しゅうりょうする）に かきかえて、1 つずつ ▶ で たしかめるよ。',
    [`${C}koshien-ruby-l2-by-hand.step4`]:
        'なれたら、1 ターンぶんの 3 ぎょうを ならべよう。つづけて かいた めいれいは 1 つの スクリプト（ブロックの かたまり）に なって、どの ぎょうで ▶ を おしても、うえから じゅんに ぜんぶ うごくよ。',
    [`${C}koshien-ruby-l2-by-hand.step5`]:
        'koshien.move_to の ざひょうを となりの マスに かきかえて ▶。1 かい おすと 1 ターン すすむよ。ゴールの 8:9 まで、ぜんぶで 12 ターン。',
    [`${C}koshien-ruby-l2-by-hand.debug1`]:
        '▶ を おしても うごかない ときは、カーソルが めいれいの ぎょうに あるかを みよう。うごいて いる あいだに おすと とまるので、ターンが すすんでから おそう。1 つだけ うごかしたい ときは、めいれいを 1 ぎょうだけに するよ。',
    [`${C}koshien-ruby-l2-by-hand.debug2`]:
        'ログに「この ターンでは もう こうどうできません」が でたら、めいれいを koshien.turn_over の 1 ぎょうだけに して ▶ を おし、ターンを おえよう。',

    'gui.lessons.lesson.koshien-ruby-l3.name': 'ざひょうは もじれつ',
    [`${C}koshien-ruby-l3-join.name`]: 'ざひょうを つないで つくろう',
    [`${C}koshien-ruby-l3-join.task`]:
        'いまの x に 1 を たして もじれつに し、":" と y を つないで、となりの ざひょうを つくろう。それを つかって 5 マス みぎへ、そこから 7 マス したへ すすんで ゴールしよう',
    [`${C}koshien-ruby-l3-join.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。ざひょう "x:y" を、かずから つくるよ。',
    [`${C}koshien-ruby-l3-join.step2`]:
        '" で かこむと もじれつ、かこまないと かずだよ。"3" + "4" は もじれつを ならべて "34"、3 + 4 は たしざんで 7。# から うしろは メモ（コメント）で、うごかないよ。',
    [`${C}koshien-ruby-l3-join.step3`]:
        'koshien.player_x は かず。かずと もじれつは + で つなげないので、to_s で もじれつに してから つなぐよ。(koshien.player_x + 1).to_s は、たしてから もじれつに するよ。',
    [`${C}koshien-ruby-l3-join.step4`]:
        '"#{x}:#{y}" と かくと、#{ } の なかの あたいを もじれつに して うめこめるよ（しきてんかい）。to_s も + も いらないよ。5.times do 〜 end で 5 かい くりかえそう。したへ すすむ ほうは、y に 1 を たすよ。',
    [`${C}koshien-ruby-l3-join.step5`]: 'みどりのはたで うごかそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l3-join.debug1`]:
        'しきてんかいは、ブロックでは「つなぐ」の ブロックに なるよ。" で はじまって " で おわって いるか、#{ と } が くみに なって いるかを たしかめよう。',
    [`${C}koshien-ruby-l3-join.debug2`]:
        'れんしゅうゲームの ログに、いどうしようと した ざひょうが でるよ。"41:2" のように なって いたら、+ 1 を もじれつに した あとで たして いないかを みよう。',
    [`${C}koshien-ruby-l3-split.name`]: 'ざひょうを わけよう',
    [`${C}koshien-ruby-l3-split.task`]:
        'ゴールの ざひょう "8:9" を split(":") で わけて x と y を とりだし、x が ゴールの x に なるまで みぎへ、y が ゴールの y に なるまで したへ すすんで ゴールしよう',
    [`${C}koshien-ruby-l3-split.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。until 〜 end は「〜まで くりかえす」だよ。',
    [`${C}koshien-ruby-l3-split.step2`]:
        'koshien.goal.split(":") は、ざひょうの もじれつを ":" で わけて ["8", "9"] に するよ。Ruby は 0 から かぞえるので、x は [0]、y は [1] だよ。',
    [`${C}koshien-ruby-l3-split.step3`]:
        'koshien.goal.split(":")[0] は もじれつの "8"。to_i で かずの 8 に すると、かずの koshien.player_x と くらべられるよ。"8" == 8 は、もじれつと かずなので おなじに ならないよ。',
    [`${C}koshien-ruby-l3-split.step4`]:
        'until の じょうけんに、x と ゴールの x を くらべる しきを かこう。したへ すすむ ほうは y と [1] を くらべるよ。',
    [`${C}koshien-ruby-l3-split.step5`]:
        'みどりのはたで うごかそう。split(":") で わけた x と y を つかって ゴールしたら「できた！」',
    [`${C}koshien-ruby-l3-split.debug1`]:
        'koshien.goal[0] だと 1 もじめなので、"10:3" の x が "1" に なって しまうよ。split(":") で わけよう。わけた ものは はいれつ（リスト）だよ。split(":")[0] のように つづけて かいても、$pos = koshien.goal.split(":") と へんすうに いれてから $pos[0] と かいても よいよ。',
    [`${C}koshien-ruby-l3-split.debug2`]:
        'くらべる りょうほうが かずかを たしかめよう。ルビータブの れんしゅうゲームでは to_i が なくても すすむ ことが あるけど、ほんものの こうしえん（「AIをためす」「AIをほぞん」）の Ruby では "8" と 8 が おなじに ならず、ゴールを とおりすぎて とまらないよ。',
    [`${C}koshien-ruby-l3-position.name`]: 'ざひょうの めいれいを つかおう',
    [`${C}koshien-ruby-l3-position.task`]:
        'koshien.position(x, y) で ざひょうを つくり、koshien.position_of_x(ざひょう) で x を とりだそう。2 けたの ざひょうでも、もじを かぞえずに つかえるよ。これで ゴールしよう',
    [`${C}koshien-ruby-l3-position.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。レッスン 3 の 2 と おなじ うごきを、ざひょうの めいれいで かくよ。',
    [`${C}koshien-ruby-l3-position.step2`]:
        'koshien.position(x, y) は、かずの x と y から ざひょうの もじれつを つくるよ（「ざひょう (x) (y)」の ブロック）。',
    [`${C}koshien-ruby-l3-position.step3`]:
        'koshien.position_of_x(ざひょう) は、ざひょうの もじれつから x を かずで とりだすよ。y は koshien.position_of_y。',
    [`${C}koshien-ruby-l3-position.step4`]:
        'until の じょうけんと いどうさきに、ざひょうの めいれいを つかおう。したへ すすむ ほうも かこう。',
    [`${C}koshien-ruby-l3-position.step5`]: 'みどりのはたで うごかそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l3-position.debug1`]:
        'koshien.position の ( ) の なかは、x、y の じゅんだよ。ぎゃくに すると、ちがう マスへ いこうと するよ。',
    [`${C}koshien-ruby-l3-position.debug2`]:
        'ログに「いどうできない ざひょうです」が でたら、その ざひょうを れんしゅうゲームの マスで さがそう。',

    'gui.lessons.lesson.koshien-ruby-l4.name': 'へんすうで おぼえよう',
    [`${C}koshien-ruby-l4-variable.name`]: 'へんすうで おぼえよう',
    [`${C}koshien-ruby-l4-variable.task`]:
        'ゴールの ざひょうを へんすう $ゴール に、つぎに いく マスの x・y を $x・$y に おぼえよう。x が ゴールの x より ちいさい あいだは みぎへ、それからは したへ、1 マスずつ すすんで ゴールしよう',
    [`${C}koshien-ruby-l4-variable.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。まいターン、いまの x・y を おぼえ、どちらかに 1 を たして、その ざひょうへ いどうするよ。',
    [`${C}koshien-ruby-l4-variable.step2`]:
        '$ で はじまる なまえが へんすうだよ（ブロックの「すべての スプライトよう」の へんすう）。= で あたいを いれるよ。',
    [`${C}koshien-ruby-l4-variable.step3`]:
        '$x += 1 は $x = $x + 1 と おなじで、1 ふやすよ（「(x) を (1) ずつ かえる」）。',
    [`${C}koshien-ruby-l4-variable.step4`]:
        'if 〜 else 〜 end で、みぎか したかを えらぼう。その あと koshien.position($x, $y) へ いどうして、ターンを おえるよ。これを じぶんが ゴールに つくまで くりかえそう。',
    [`${C}koshien-ruby-l4-variable.step5`]: 'みどりのはたで うごかそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l4-variable.debug1`]:
        'コードタブの「へんすう」で $x と $y に チェックを つけ、れんしゅうゲームの したの「スプライトとはいけいをみる」を おそう。ステージの へんすうの モニターで、$x と $y が ふえて いくかを みよう。ばんめんに もどす ときは、みどりのはたの ならびの 「れんしゅうゲームをだす」の ボタン（マスめの え）を おそう。ふえない ときは、おぼえる ぎょうが くりかえしの なかの さいしょに あるかを たしかめよう。',
    [`${C}koshien-ruby-l4-variable.debug2`]:
        '$ を わすれると、ルビータブでは エラーに なるか、べつの ものに なるよ。へんすうの なまえの まえの $ を たしかめよう。',

    'gui.lessons.lesson.koshien-ruby-l5.name': 'リストで みちを たどろう',
    [`${C}koshien-ruby-l5-route.name`]: 'リストで みちを たどろう',
    [`${C}koshien-ruby-l5-route.task`]:
        'ゴールまでの さいたんけいろを はいれつ（リスト）$さいたんけいろ に いれよう。さいしょの ざひょう [0] へ いどうして けす、を はいれつが からに なるまで くりかえして、ゴールしよう',
    [`${C}koshien-ruby-l5-route.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。みちを 1 かいだけ けいさんして、はいれつの さいしょから じゅんに たどるよ。',
    [`${C}koshien-ruby-l5-route.step2`]:
        'koshien.calc_route(result: $さいたんけいろ) で、ゴールまでの みちが はいれつに はいるよ。ステージの リストの モニターで なかみを みよう（コードタブの「へんすう」で チェックを つけ、れんしゅうゲームの したの「スプライトとはいけいをみる」を おすと でるよ）。',
    [`${C}koshien-ruby-l5-route.step3`]:
        'はいれつは 0 ばんめから かぞえるよ。[0] が ブロックの「1 ばんめ」で、いま いる マス。length は はいって いる かず（「ながさ」）。delete_at(0) で さいしょを けすよ。たす ときは push を つかうよ。',
    [`${C}koshien-ruby-l5-route.step4`]:
        'さいしょを けしたら、[0] が となりの マスに なるよ。[0] へ いどう → [0] を けす → ターンを おえる、を length が 0 に なるまで くりかえそう。',
    [`${C}koshien-ruby-l5-route.step5`]: 'みどりのはたで うごかそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l5-route.debug1`]:
        '「いどうできない ざひょうです」が でたら、[1] と かいて いないかを みよう。ブロックの「1 ばんめ」は、Ruby では [0] だよ。',
    [`${C}koshien-ruby-l5-route.debug2`]:
        'リストの モニターに なにも でない ときは、result: の あとの へんすうの なまえが、つかって いる なまえと おなじかを たしかめよう。',

    'gui.lessons.lesson.koshien-ruby-l6.name': 'しらべて ゴールへ',
    [`${C}koshien-ruby-l6-search.name`]: 'しらべて ゴールへ',
    [`${C}koshien-ruby-l6-search.task`]:
        'まいターン、まわりを しらべてから さいたんけいろを つくりなおし、その 2 ばんめ（となりの マス）へ いどうしよう',
    [`${C}koshien-ruby-l6-search.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。loop do 〜 end（「ずっと」）の なかで、しらべる → けいろを つくる → いどうする → ターンを おえる、を くりかえすよ。',
    [`${C}koshien-ruby-l6-search.step2`]:
        'koshien.get_map_area(koshien.player) で、じぶんの まわり 5×5 マスを しらべるよ。',
    [`${C}koshien-ruby-l6-search.step3`]:
        'けいろの 2 ばんめ（となりの マス）は、Ruby では [1] だよ（0 から かぞえるので）。',
    [`${C}koshien-ruby-l6-search.step4`]:
        'loop do の なかに、しらべる・けいろを つくる・いどうする・ターンを おえるを 1 ぎょうずつ かこう。1 ターンの こうどうは 2 かいまで（しらべる・いどうする）。けいろを つくるのは かぞえないよ。',
    [`${C}koshien-ruby-l6-search.step5`]: 'みどりのはたで うごかそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l6-search.debug1`]:
        'ログに「この ターンでは もう こうどうできません」が でたら、1 ターンの なかに しらべる・いどうするが 3 つ いじょう ないかを たしかめよう。',
    [`${C}koshien-ruby-l6-search.debug2`]:
        'ずっと おなじ マスに いる ときは、[0]（いま いる マス）へ いどうして いないか、koshien.turn_over が あるかを みよう。',

    'gui.lessons.lesson.koshien-ruby-l7.name': 'ちかい アイテムを とりながら',
    [`${C}koshien-ruby-l7-nearest.name`]: 'ちかい アイテムを とりながら',
    [`${C}koshien-ruby-l7-nearest.task`]:
        'まいターン、まわりを しらべて、みつけた かてんアイテムの なかで いちばん ちかい ものへ すすもう。アイテムが みつからない ときは ゴールへ。アイテムを 1 つ いじょう とって ゴールしよう。\nちかさは「x の さ」と「y の さ」の おおきさを abs で もとめ、たして くらべるよ',
    [`${C}koshien-ruby-l7-nearest.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。ブロックの コースの レッスン 7 と おなじ かんがえかたを、Ruby で かくよ。',
    [`${C}koshien-ruby-l7-nearest.step2`]:
        'koshien.locate_objects で、まわりの アイテム（a〜e）の ざひょうを はいれつ $アイテム に いれるよ。',
    [`${C}koshien-ruby-l7-nearest.step3`]:
        'ちかさは、x の さと y の さの おおきさ（abs は ぜったいち）を たした もの。$ばんごう は 1 から かぞえて いるので、はいれつから とりだす ときは [$ばんごう - 1] に するよ。',
    [`${C}koshien-ruby-l7-nearest.step4`]:
        '$いちばんちかいきょり を 100 に してから、$アイテム.length.times do 〜 end で 1 つずつ くらべよう。$アイテム.each do |item| 〜 end と かくと、item に 1 つずつ いれて くりかえせるよ。',
    [`${C}koshien-ruby-l7-nearest.step5`]:
        'koshien.calc_route の src:・dst:・except_cells: で、してん・しゅうてん・とおらない ざひょうを きめて みちを つくろう。$とおらないざひょう は、loop do の まえで clear して おくよ（つぎの レッスンで つかうよ）。',
    [`${C}koshien-ruby-l7-nearest.step6`]:
        'みどりのはたで うごかそう。abs で ちかさを くらべ、アイテムを 1 つ いじょう とって ゴールしたら「できた！」。スコアを レッスン 6 の ときと くらべて みよう。',
    [`${C}koshien-ruby-l7-nearest.debug1`]:
        'アイテムの ほうへ いかない ときは、へんすうの モニターで $めざすざひょう と $いちばんちかいきょり を みよう。モニターは、コードタブの「へんすう」で チェックを つけ、れんしゅうゲームの したの「スプライトとはいけいをみる」を おすと でるよ。',
    [`${C}koshien-ruby-l7-nearest.debug2`]:
        '「いどうできない ざひょうです」が でたら、$アイテム[$ばんごう] と かいて いないかを みよう。$ばんごう が 1 から はじまるなら、- 1 が いるよ。',

    'gui.lessons.lesson.koshien-ruby-l8.name': 'げんてんアイテムを よけよう',
    [`${C}koshien-ruby-l8-avoid.name`]: 'げんてんアイテムを よけよう',
    [`${C}koshien-ruby-l8-avoid.task`]:
        'マップ「めいろ」では、ゴールまでの さいたんの みちに げんてんアイテムが あるよ。げんてんアイテムの ざひょうを はいれつ $とおらないざひょう に あつめ、そこを とおらない みちで ゴールしよう。\nげんてんアイテムを 1 つも とらずに ゴールすると「できた！」',
    [`${C}koshien-ruby-l8-avoid.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。まいターン、しらべる → げんてんアイテムを あつめる → それを とおらない みちを つくる → 1 マス すすむ、を くりかえすよ。',
    [`${C}koshien-ruby-l8-avoid.step2`]:
        'チャレンジは せつぞくの プログラムだけで はじまるよ。まず、レッスン 6 と おなじ プログラムを かいて「めいろ」で うごかし、れんしゅうゲームの「すべて」で げんてんアイテム（A〜D）を とおるかを みよう。',
    [`${C}koshien-ruby-l8-avoid.step3`]:
        'objects: "ABCD" で げんてんアイテムを、ちゅうしん "8:8"・はんい 17 で マップ ぜんたいから あつめるよ。',
    [`${C}koshien-ruby-l8-avoid.step4`]:
        'except_cells: $とおらないざひょう で、その マスを かべと おなじに して みちを つくろう。',
    [`${C}koshien-ruby-l8-avoid.step5`]:
        'みどりのはたで うごかそう。げんてんアイテムを よけて ゴールしたら「できた！」',
    [`${C}koshien-ruby-l8-avoid.debug1`]:
        'げんてんアイテムを とって しまったら、$とおらないざひょう の リストの モニターに、その ざひょうが はいって いたかを みよう。モニターは、コードタブの「へんすう」で チェックを つけ、れんしゅうゲームの したの「スプライトとはいけいをみる」を おすと でるよ。しらべるのが、あつめるより さきかも たしかめよう。',
    [`${C}koshien-ruby-l8-avoid.debug2`]:
        '"ABCD" は おおもじ、"abcde" は こもじだよ。おおもじと こもじが ちがうと、ちがう アイテムに なるよ。',

    'gui.lessons.lesson.koshien-ruby-l9.name': 'ターンを かぞえよう',
    [`${C}koshien-ruby-l9-count.name`]: 'ターンを かぞえよう',
    [`${C}koshien-ruby-l9-count.task`]:
        'へんすう $ターン で ターンを かぞえ、20 ターンより まえは ちかい アイテム、20 ターンからは ゴールを めざそう。げんてんアイテムは よけるよ。\nマップ「くら」で、アイテムを 2 つ いじょう とって、45 ターンまでに ゴールすると「できた！」',
    [`${C}koshien-ruby-l9-count.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。レッスン 7 と 8 の プログラムを あわせ、if で アイテムを さがすか どうかを きめるよ。',
    [`${C}koshien-ruby-l9-count.step2`]:
        'まず、レッスン 7 と おなじ プログラムを かいて「くら」で うごかして みよう。アイテムを とりつづけると、ゴールが 49 ターンめに なるよ。',
    [`${C}koshien-ruby-l9-count.step3`]:
        'loop do の まえで $ターン = 0、loop do の なかの さいしょで $ターン += 1 に しよう。',
    [`${C}koshien-ruby-l9-count.step4`]:
        '$めざすざひょう を まず ゴールに して、if $ターン < 20 の なかでだけ、ちかい アイテムを さがして かきかえよう。',
    [`${C}koshien-ruby-l9-count.step5`]:
        'みどりのはたで うごかそう。45 ターンまでに ゴールしたら「できた！」。20 を 15 や 30 に かえて、スコアを くらべて みよう。',
    [`${C}koshien-ruby-l9-count.debug1`]:
        '20 ターンを すぎても アイテムの ほうへ いく ときは、$めざすざひょう を ゴールに する ぎょうが if の まえに あるかを たしかめよう。',
    [`${C}koshien-ruby-l9-count.debug2`]:
        '$ターン が ふえない ときは、+= 1 が loop do の なかに あり、= 0 が そとに あるかを みよう。',

    'gui.lessons.lesson.koshien-ruby-l10.name': 'かわりばんこに しらべよう',
    [`${C}koshien-ruby-l10-alternate.name`]: 'かわりばんこに しらべよう',
    [`${C}koshien-ruby-l10-alternate.task`]:
        'あいての AI が「アイテムゆうせん」で アイテムを とりに くるよ。きすうターンは めざす ざひょうの まわり、ぐうすうターンは じぶんの まわりを しらべよう。アイテムを 1 つ いじょう とって ゴールすると「できた！」\nマップは「すいろ」',
    [`${C}koshien-ruby-l10-alternate.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。レッスン 9 と おなじ プログラムを かき、しらべる ばしょを ターンで かえるよ。',
    [`${C}koshien-ruby-l10-alternate.step2`]:
        'れんしゅうゲームの「すべて」と「じぶん」を みくらべよう。あいてが とった アイテムが、「じぶん」では まだ のこって みえる ことが あるよ。',
    [`${C}koshien-ruby-l10-alternate.step3`]:
        '% は わった あまりだよ。$ターン % 2 == 1 なら きすうの ターン。== は「おなじか」、= は「いれる」で、ちがう ものだよ。',
    [`${C}koshien-ruby-l10-alternate.step4`]:
        'if 〜 else 〜 end で、きすうターンは koshien.get_map_area($めざすざひょう)、ぐうすうターンは じぶんの まわりを しらべよう。$めざすざひょう は loop do の まえで ゴールに して おこう。',
    [`${C}koshien-ruby-l10-alternate.step5`]: 'みどりのはたで うごかそう。ゴールしたら「できた！」',
    [`${C}koshien-ruby-l10-alternate.debug1`]:
        'もう アイテムが ない ばしょへ むかいつづける ときは、ログの「マップしゅとく」の ざひょうで、きすうターンに めざす ざひょうを しらべて いるかを みよう。',
    [`${C}koshien-ruby-l10-alternate.debug2`]:
        'if の じょうけんに = を 1 つだけ かくと、くらべずに いれて しまうよ。== に なって いるかを たしかめよう。',

    'gui.lessons.lesson.koshien-ruby-l11.name': 'まとめ',
    [`${C}koshien-ruby-l11-final.name`]: 'こうしえんの AI を しあげよう',
    [`${C}koshien-ruby-l11-final.task`]:
        'マップ「めいろ」・あいての AI「アイテムゆうせん」で、げんてんアイテムを よけ、アイテムを とりながら ゴールしよう。げんてんアイテムを とらずに、アイテムを 2 つ いじょう とって ゴールすると「できた！」\nできたら「AIをほぞん」で、ほんものの こうしえんに でられるよ',
    [`${C}koshien-ruby-l11-final.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。これまでの レッスンで かいた ものを、ぜんぶ あわせた AI だよ。',
    [`${C}koshien-ruby-l11-final.step2`]:
        'さくせんを かんがえよう。はやく ゴールすると ゴールの てんが おおいよ。とおくの たかい てんの アイテムと、ちかくの ひくい てんの アイテムの どちらが よいかは、かかる ターンで くらべるよ。',
    [`${C}koshien-ruby-l11-final.step3`]:
        'げんてんアイテムを あつめるのは レッスン 8 と おなじ。はんい（sq_size:）や、アイテムを やめる ターンを かえて、スコアを くらべよう。',
    [`${C}koshien-ruby-l11-final.step4`]: 'しらべる ばしょを かわりばんこに するのは レッスン 10 と おなじ。',
    [`${C}koshien-ruby-l11-final.step5`]:
        'できたら、メニューの「スモウルビーこうしえん」の「AIをためす」で、ほんものの ゲームの がめんで うごかそう。「AIをほぞん」で .rb の ファイルに すると、ほんものの こうしえんに だせるよ。',
    [`${C}koshien-ruby-l11-final.debug1`]:
        'うまく いかない ときは、れんしゅうせっていで ターンかんかくを ながく して、ログと へんすう・リストの モニターを、れんしゅうゲームの ばんめんと みくらべよう。モニターは、コードタブの「へんすう」で チェックを つけ、れんしゅうゲームの したの「スプライトとはいけいをみる」を おすと でるよ。',
    [`${C}koshien-ruby-l11-final.debug2`]:
        'ほぞんした .rb の ファイルは、ルビータブの Ruby と おなじ かただよ。ほんものの Ruby で そのまま うごくよ。',
};

export const en = {
    'gui.lessons.course.koshien-ni-chousen-ruby.name': 'Take on Smalruby Koshien (Ruby)',
    'gui.lessons.course.koshien-ni-chousen-ruby.description':
        'Write the Koshien AI you made with blocks in Ruby. Learn the ways only Ruby has, like text and numbers, and arrays that count from 0.',
    'gui.lessons.lesson.koshien-ruby-l0.name': 'Before you start',
    [`${R}name`]: 'Readiness check',
    [`${R}task`]:
        'Check what you made in the blocks course "Take on Smalruby Koshien" with 4 questions. Look at the blocks and choose what happens.\nIf you miss one, we suggest a challenge to try',
    [`${R}koshien-l1-walk.question`]: 'You (player1) are at 3:2. Where are you after 2 turns?',
    [`${R}koshien-l1-walk.choice1`]: '4:2',
    [`${R}koshien-l1-walk.choice2`]: '5:2',
    [`${R}koshien-l1-walk.choice3`]: '3:4',
    [`${R}koshien-l1-walk.explanation`]:
        '"move to" books a move, and "turn over" moves 1 cell. You move right to 4:2, then 5:2, so you are at 5:2.',
    [`${R}koshien-l3-join.question`]: 'You are at 3:2. Where does this program move you?',
    [`${R}koshien-l3-join.choice1`]: '3:3',
    [`${R}koshien-l3-join.choice2`]: '4:2',
    [`${R}koshien-l3-join.choice3`]: '31:2',
    [`${R}koshien-l3-join.explanation`]: 'It joins 4 (x 3 plus 1), ":" and y 2, so it makes "4:2".',
    [`${R}koshien-l5-route.question`]: 'You are at 3:2. Where does this program move you?',
    [`${R}koshien-l5-route.choice1`]: 'To the goal 8:9',
    [`${R}koshien-l5-route.choice2`]: 'To the next cell 4:2',
    [`${R}koshien-l5-route.choice3`]: 'Nowhere (it stays at 3:2)',
    [`${R}koshien-l5-route.explanation`]:
        'Item 1 of the route is the cell you are on, so moving there does not move you. The next cell is item 2.',
    [`${R}koshien-l6-search.question`]: 'How many actions does this program take in 1 turn?',
    [`${R}koshien-l6-search.choice1`]: '3',
    [`${R}koshien-l6-search.choice2`]: '2',
    [`${R}koshien-l6-search.choice3`]: '1',
    [`${R}koshien-l6-search.explanation`]:
        'Getting the map (looking around) and moving are the 2 actions. Making the route is not an action.',

    'gui.lessons.lesson.koshien-ruby-l1.name': 'Connect to the game',
    [`${C}koshien-ruby-l1-connect.name`]: 'Connect to the game',
    [`${C}koshien-ruby-l1-connect.task`]:
        'In the Ruby tab, write a program that connects to the game server and ends the turn once in it. Run it with the green flag, and the turn in the practice game goes up by 1',
    [`${C}koshien-ruby-l1-connect.step1`]:
        'Read the task and the activity diagram. You write the program of lesson 1 of the blocks course in Ruby.',
    [`${C}koshien-ruby-l1-connect.step2`]:
        'Every Koshien command starts with "koshien.". "connect game server with the player name (player1)" is koshien.when_connect_game(name: "player1") do ... end. Write the AI between do and end.',
    [`${C}koshien-ruby-l1-connect.step3`]:
        '"turn over" is koshien.turn_over. Write it on a line between do and end, indented by 2 spaces.',
    [`${C}koshien-ruby-l1-connect.step4`]:
        'Read the practice game the same way as in the blocks course: the log, "All" and "My AI", the cell tooltips, and the menu "Smalruby Koshien > Practice settings".',
    [`${C}koshien-ruby-l1-connect.step5`]:
        'Click the green flag. The Ruby becomes blocks and runs, and "Turn" in the practice game goes from 1 to 2.',
    [`${C}koshien-ruby-l1-connect.debug1`]:
        'If you see a red wavy line or an error, check that every do has an end, and that the " around "player1" are half-width.',
    [`${C}koshien-ruby-l1-connect.debug2`]:
        'If the turn does not go up, check that koshien.turn_over is between do and end, and look for errors in the log of the practice game.',
    [`${C}koshien-ruby-l1-walk.name`]: 'Walk the fixed route',
    [`${C}koshien-ruby-l1-walk.task`]:
        'You (player1) are at 3:2 and the goal is 8:9. Walk right to 8:2, then down to 8:9, 1 cell a turn, and reach the goal.\nWrite a position as text in ", like "4:2"',
    [`${C}koshien-ruby-l1-walk.step1`]:
        'Read the task and the activity diagram. You line up pairs of koshien.move_to and koshien.turn_over to the goal.',
    [`${C}koshien-ruby-l1-walk.step2`]:
        'Find yourself and the goal on the board of the practice game. Going right adds 1 to x, going down adds 1 to y.',
    [`${C}koshien-ruby-l1-walk.step3`]:
        '"move to (4:2)" is koshien.move_to("4:2"). It books the move, and koshien.turn_over moves you.',
    [`${C}koshien-ruby-l1-walk.step4`]:
        'Copy and paste the 2 lines and change the position. It is 12 cells to the goal.',
    [`${C}koshien-ruby-l1-walk.step5`]:
        'Run it with the green flag. Reach the goal and it is done! If you stop on the way, read the last line of the log to find the position.',
    [`${C}koshien-ruby-l1-walk.debug1`]:
        'If the log says the position cannot be moved to, check that the position on that line is the next cell, and that the : in "4:2" is half-width.',
    [`${C}koshien-ruby-l1-walk.debug2`]:
        'Open the Code tab and your Ruby is blocks. Compare it with your program of the blocks course.',

    'gui.lessons.lesson.koshien-ruby-l2.name': 'Reach the goal by hand',
    [`${C}koshien-ruby-l2-by-hand.name`]: 'Reach the goal by hand',
    [`${C}koshien-ruby-l2-by-hand.task`]:
        'Run the commands one at a time with ▶ in the toolbar of the Ruby tab to see what each one does. Once you are used to it, run one turn at a time and reach the goal. Look around, book a move, then end the turn',
    [`${C}koshien-ruby-l2-by-hand.step1`]: 'The connect program is there. First, connect to the game.',
    [`${C}koshien-ruby-l2-by-hand.step2`]:
        'Put the cursor on the line of the connect program and click ▶ in the toolbar. ▶ runs the script on the line of the cursor.',
    [`${C}koshien-ruby-l2-by-hand.step3`]:
        'Below end, write only the command to look around and click ▶ on that line. When it works, change the line to koshien.move_to("4:2") (book a move), then to koshien.turn_over (end the turn), and check each one with ▶.',
    [`${C}koshien-ruby-l2-by-hand.step4`]:
        'Then line up the 3 lines of a turn. Commands written one after another make one script (a stack of blocks): click ▶ on any of the lines and all of them run from the top.',
    [`${C}koshien-ruby-l2-by-hand.step5`]:
        'Change the position of koshien.move_to to the next cell and click ▶. One click is one turn. It is 12 turns in all to the goal at 8:9.',
    [`${C}koshien-ruby-l2-by-hand.debug1`]:
        'If ▶ does nothing, check that the cursor is on a command. A click while it is running stops it, so wait for the turn to go on. To run only one command, leave only that line.',
    [`${C}koshien-ruby-l2-by-hand.debug2`]:
        'If the log says you cannot act this turn, leave only the line koshien.turn_over and click ▶ to end the turn.',

    'gui.lessons.lesson.koshien-ruby-l3.name': 'A position is text',
    [`${C}koshien-ruby-l3-join.name`]: 'Join a position',
    [`${C}koshien-ruby-l3-join.task`]:
        'Add 1 to your x, make it text, and join ":" and y to make the next position. Use it to go 5 cells right, then 7 cells down to the goal',
    [`${C}koshien-ruby-l3-join.step1`]:
        'Read the task and the activity diagram. You make a position "x:y" from numbers.',
    [`${C}koshien-ruby-l3-join.step2`]:
        'In " it is text, without " it is a number. "3" + "4" joins text into "34", and 3 + 4 adds to 7. After # is a note (a comment) that does not run.',
    [`${C}koshien-ruby-l3-join.step3`]:
        'koshien.player_x is a number. + cannot join a number and text, so make it text with to_s first. (koshien.player_x + 1).to_s adds, then makes text.',
    [`${C}koshien-ruby-l3-join.step4`]:
        // { } は ICU の引数の印なので、' で囲んで文字にする（画面には ' は出ない）
        "\"#'{x}':#'{y}'\" puts the values in #'{ }' into the text (interpolation): no to_s or + needed. Repeat 5 times with 5.times do ... end. Going down adds 1 to y.",
    [`${C}koshien-ruby-l3-join.step5`]: 'Run it with the green flag. Reach the goal and it is done!',
    [`${C}koshien-ruby-l3-join.debug1`]:
        'Interpolation becomes the "join" blocks. Check that the text starts and ends with ", and that each #\'{ has its }\'.',
    [`${C}koshien-ruby-l3-join.debug2`]:
        'The log shows the position you tried to move to. If it is like "41:2", check that you add 1 before making it text.',
    [`${C}koshien-ruby-l3-split.name`]: 'Split a position',
    [`${C}koshien-ruby-l3-split.task`]:
        'Split the goal "8:9" with split(":") to take out x and y. Go right until your x is the x of the goal, then down until your y is the y of the goal',
    [`${C}koshien-ruby-l3-split.step1`]: 'Read the task and the activity diagram. until ... end is "repeat until".',
    [`${C}koshien-ruby-l3-split.step2`]:
        'koshien.goal.split(":") splits the position at ":" into ["8", "9"]. Ruby counts from 0, so x is [0] and y is [1].',
    [`${C}koshien-ruby-l3-split.step3`]:
        'koshien.goal.split(":")[0] is the text "8". to_i makes it the number 8, so you can compare it with the number koshien.player_x. "8" == 8 is not true: one is text, one is a number.',
    [`${C}koshien-ruby-l3-split.step4`]:
        'Write the comparison of your x and the x of the goal in until. Going down compares y and [1].',
    [`${C}koshien-ruby-l3-split.step5`]:
        'Run it with the green flag. Reach the goal with the x and y from split(":") and it is done!',
    [`${C}koshien-ruby-l3-split.debug1`]:
        'koshien.goal[0] is the 1st letter, so x of "10:3" would be "1". Use split(":"), which gives an array (a list). You can write [0] right after it, like split(":")[0], or put it in a variable first, $pos = koshien.goal.split(":"), and write $pos[0].',
    [`${C}koshien-ruby-l3-split.debug2`]:
        'Check that both sides are numbers. The practice game in the Ruby tab may go on without to_i, but in the Ruby of the real Koshien ("Test AI" and "Save AI") "8" and 8 are never the same, and you pass the goal and do not stop.',
    [`${C}koshien-ruby-l3-position.name`]: 'Use the position commands',
    [`${C}koshien-ruby-l3-position.task`]:
        'Make a position with koshien.position(x, y) and take x out with koshien.position_of_x(position). They work with 2-digit positions too, without counting letters. Reach the goal with them',
    [`${C}koshien-ruby-l3-position.step1`]:
        'Read the task and the activity diagram. You write the moves of lesson 3-2 with the position commands.',
    [`${C}koshien-ruby-l3-position.step2`]:
        'koshien.position(x, y) makes the text of a position from the numbers x and y (the block "position (x) (y)").',
    [`${C}koshien-ruby-l3-position.step3`]:
        'koshien.position_of_x(position) takes x out of the text as a number. For y, use koshien.position_of_y.',
    [`${C}koshien-ruby-l3-position.step4`]:
        'Use the position commands in until and in the move. Write the way down too.',
    [`${C}koshien-ruby-l3-position.step5`]: 'Run it with the green flag. Reach the goal and it is done!',
    [`${C}koshien-ruby-l3-position.debug1`]:
        'koshien.position takes x, then y. If you swap them, you try to go to another cell.',
    [`${C}koshien-ruby-l3-position.debug2`]:
        'If the log says the position cannot be moved to, find that position on the board of the practice game.',

    'gui.lessons.lesson.koshien-ruby-l4.name': 'Remember with variables',
    [`${C}koshien-ruby-l4-variable.name`]: 'Remember with variables',
    [`${C}koshien-ruby-l4-variable.task`]:
        'Remember the goal in the variable $goal, and x and y of the next cell in $x and $y. Go right while x is less than the x of the goal, then down, 1 cell at a time, to the goal',
    [`${C}koshien-ruby-l4-variable.step1`]:
        'Read the task and the activity diagram. Each turn, remember your x and y, add 1 to one of them, and move there.',
    [`${C}koshien-ruby-l4-variable.step2`]:
        'A name that starts with $ is a variable (a variable "for all sprites" of the blocks). = puts a value in it.',
    [`${C}koshien-ruby-l4-variable.step3`]: '$x += 1 is the same as $x = $x + 1: it adds 1 ("change (x) by (1)").',
    [`${C}koshien-ruby-l4-variable.step4`]:
        'Choose right or down with if ... else ... end. Then move to koshien.position($x, $y) and end the turn. Repeat until you are at the goal.',
    [`${C}koshien-ruby-l4-variable.step5`]: 'Run it with the green flag. Reach the goal and it is done!',
    [`${C}koshien-ruby-l4-variable.debug1`]:
        'Tick $x and $y in "Variables" of the Code tab, press "See the sprites and backdrops" under the practice game, and watch $x and $y go up in the variable monitors on the stage. To go back to the board, press the "Show the practice game" button (a picture of a grid) next to the green flag. If they do not, check that the lines that remember them are first in the loop.',
    [`${C}koshien-ruby-l4-variable.debug2`]:
        'Without $, the Ruby tab shows an error or reads something else. Check the $ before each variable.',

    'gui.lessons.lesson.koshien-ruby-l5.name': 'Follow the route in a list',
    [`${C}koshien-ruby-l5-route.name`]: 'Follow the route in a list',
    [`${C}koshien-ruby-l5-route.task`]:
        'Put the shortest route to the goal in the array (list) $route. Move to the first position [0] and delete it, until the array is empty, to reach the goal',
    [`${C}koshien-ruby-l5-route.step1`]:
        'Read the task and the activity diagram. You make the route once and follow it from the start of the array.',
    [`${C}koshien-ruby-l5-route.step2`]:
        'koshien.calc_route(result: $route) puts the route to the goal in the array. See it in the list monitor on the stage (tick it in "Variables" of the Code tab and press "See the sprites and backdrops" under the practice game).',
    [`${C}koshien-ruby-l5-route.step3`]:
        'An array counts from 0. [0] is "item 1" of the blocks, the cell you are on. length is how many there are. delete_at(0) deletes the first. To add, use push.',
    [`${C}koshien-ruby-l5-route.step4`]:
        'After you delete the first, [0] is the next cell. Move to [0], delete [0], end the turn, until length is 0.',
    [`${C}koshien-ruby-l5-route.step5`]: 'Run it with the green flag. Reach the goal and it is done!',
    [`${C}koshien-ruby-l5-route.debug1`]:
        'If the log says the position cannot be moved to, check that you did not write [1]. "Item 1" of the blocks is [0] in Ruby.',
    [`${C}koshien-ruby-l5-route.debug2`]:
        'If the list monitor shows nothing, check that the variable after result: is the name you use.',

    'gui.lessons.lesson.koshien-ruby-l6.name': 'Look around to the goal',
    [`${C}koshien-ruby-l6-search.name`]: 'Look around to the goal',
    [`${C}koshien-ruby-l6-search.task`]:
        'Each turn, look around, make the shortest route again, and move to its 2nd cell (the next cell)',
    [`${C}koshien-ruby-l6-search.step1`]:
        'Read the task and the activity diagram. In loop do ... end ("forever"), look around, make the route, move, and end the turn.',
    [`${C}koshien-ruby-l6-search.step2`]: 'koshien.get_map_area(koshien.player) looks at the 5×5 cells around you.',
    [`${C}koshien-ruby-l6-search.step3`]:
        'The 2nd cell of the route (the next cell) is [1] in Ruby (it counts from 0).',
    [`${C}koshien-ruby-l6-search.step4`]:
        'In loop do, write a line each to look around, make the route, move, and end the turn. You take up to 2 actions a turn (look and move). Making the route is not an action.',
    [`${C}koshien-ruby-l6-search.step5`]: 'Run it with the green flag. Reach the goal and it is done!',
    [`${C}koshien-ruby-l6-search.debug1`]:
        'If the log says you cannot act this turn, check that you do not look or move 3 or more times in a turn.',
    [`${C}koshien-ruby-l6-search.debug2`]:
        'If you stay on the same cell, check that you do not move to [0] (where you are), and that koshien.turn_over is there.',

    'gui.lessons.lesson.koshien-ruby-l7.name': 'Take the nearest items',
    [`${C}koshien-ruby-l7-nearest.name`]: 'Take the nearest items',
    [`${C}koshien-ruby-l7-nearest.task`]:
        'Each turn, look around and go to the nearest bonus item you found. If you find none, go to the goal. Take 1 or more items and reach the goal.\nCompare how near they are by adding the sizes of the x and y differences, made with abs',
    [`${C}koshien-ruby-l7-nearest.step1`]:
        'Read the task and the activity diagram. You write the idea of lesson 7 of the blocks course in Ruby.',
    [`${C}koshien-ruby-l7-nearest.step2`]:
        'koshien.locate_objects puts the positions of the items (a to e) around you in the array $items.',
    [`${C}koshien-ruby-l7-nearest.step3`]:
        'The distance is the size of the x difference plus the y difference (abs is the absolute value). $number counts from 1, so take an item out with [$number - 1].',
    [`${C}koshien-ruby-l7-nearest.step4`]:
        'Set $best to 100, then compare one by one in $items.length.times do ... end. You can also write $items.each do |item| ... end to repeat with each item in item.',
    [`${C}koshien-ruby-l7-nearest.step5`]:
        'Make the route with src:, dst: and except_cells: of koshien.calc_route (start, end, and cells to avoid). Clear $avoid before loop do (you use it in the next lesson).',
    [`${C}koshien-ruby-l7-nearest.step6`]:
        'Run it with the green flag. Compare the distances with abs, take 1 or more items, reach the goal, and it is done! Compare the score with the one of lesson 6.',
    [`${C}koshien-ruby-l7-nearest.debug1`]:
        'If you do not go to the items, watch $target and $best in the variable monitors. To see the monitors, tick them in "Variables" of the Code tab and press "See the sprites and backdrops" under the practice game.',
    [`${C}koshien-ruby-l7-nearest.debug2`]:
        'If the log says the position cannot be moved to, check that you did not write $items[$number]. If $number starts at 1, you need - 1.',

    'gui.lessons.lesson.koshien-ruby-l8.name': 'Avoid the penalty items',
    [`${C}koshien-ruby-l8-avoid.name`]: 'Avoid the penalty items',
    [`${C}koshien-ruby-l8-avoid.task`]:
        'On the map "maze", a penalty item is on the shortest route to the goal. Collect the positions of the penalty items in the array $avoid and reach the goal by a route that does not pass them.\nReach the goal without taking a penalty item and it is done!',
    [`${C}koshien-ruby-l8-avoid.step1`]:
        'Read the task and the activity diagram. Each turn, look around, collect the penalty items, make a route that avoids them, and move 1 cell.',
    [`${C}koshien-ruby-l8-avoid.step2`]:
        'The challenge starts with the connect program only. First write the program of lesson 6, run it on "maze", and see with "All" in the practice game whether you pass a penalty item (A to D).',
    [`${C}koshien-ruby-l8-avoid.step3`]:
        'objects: "ABCD" collects the penalty items, and the center "8:8" with the size 17 covers the whole map.',
    [`${C}koshien-ruby-l8-avoid.step4`]: 'except_cells: $avoid makes those cells like walls when you make the route.',
    [`${C}koshien-ruby-l8-avoid.step5`]:
        'Run it with the green flag. Avoid the penalty items, reach the goal, and it is done!',
    [`${C}koshien-ruby-l8-avoid.debug1`]:
        'If you took a penalty item, check whether its position was in the list monitor of $avoid. To see the monitors, tick them in "Variables" of the Code tab and press "See the sprites and backdrops" under the practice game. Also check that you look around before you collect.',
    [`${C}koshien-ruby-l8-avoid.debug2`]:
        '"ABCD" is upper case and "abcde" is lower case. Upper and lower case are different items.',

    'gui.lessons.lesson.koshien-ruby-l9.name': 'Count the turns',
    [`${C}koshien-ruby-l9-count.name`]: 'Count the turns',
    [`${C}koshien-ruby-l9-count.task`]:
        'Count the turns in the variable $turn. Before turn 20, go for the nearest items; from turn 20, go for the goal. Avoid the penalty items.\nOn the map "vault", take 2 or more items and reach the goal by turn 45 and it is done!',
    [`${C}koshien-ruby-l9-count.step1`]:
        'Read the task and the activity diagram. You put lessons 7 and 8 together, and if decides whether to look for items.',
    [`${C}koshien-ruby-l9-count.step2`]:
        'First write the program of lesson 7 and run it on "vault". If you keep taking items, you reach the goal on turn 49.',
    [`${C}koshien-ruby-l9-count.step3`]: 'Write $turn = 0 before loop do, and $turn += 1 first in loop do.',
    [`${C}koshien-ruby-l9-count.step4`]:
        'Set $target to the goal first, and look for the nearest item and change $target only in if $turn < 20.',
    [`${C}koshien-ruby-l9-count.step5`]:
        'Run it with the green flag. Reach the goal by turn 45 and it is done! Change 20 to 15 or 30 and compare the scores.',
    [`${C}koshien-ruby-l9-count.debug1`]:
        'If you still go to items after turn 20, check that the line that sets $target to the goal is before if.',
    [`${C}koshien-ruby-l9-count.debug2`]:
        'If $turn does not go up, check that += 1 is in loop do and = 0 is outside.',

    'gui.lessons.lesson.koshien-ruby-l10.name': 'Take turns looking',
    [`${C}koshien-ruby-l10-alternate.name`]: 'Take turns looking',
    [`${C}koshien-ruby-l10-alternate.task`]:
        'The rival AI is "Hunts for items" and comes for the items. On odd turns, look around your target; on even turns, look around you. Take 1 or more items and reach the goal and it is done!\nThe map is "canal"',
    [`${C}koshien-ruby-l10-alternate.step1`]:
        'Read the task and the activity diagram. Write the program of lesson 9 and change where you look by the turn.',
    [`${C}koshien-ruby-l10-alternate.step2`]:
        'Compare "All" and "My AI" in the practice game. An item the rival took can still be there in "My AI".',
    [`${C}koshien-ruby-l10-alternate.step3`]:
        '% is the remainder. If $turn % 2 == 1, it is an odd turn. == asks "is it the same", and = puts a value in: they are different.',
    [`${C}koshien-ruby-l10-alternate.step4`]:
        'With if ... else ... end, look with koshien.get_map_area($target) on odd turns and around you on even turns. Set $target to the goal before loop do.',
    [`${C}koshien-ruby-l10-alternate.step5`]: 'Run it with the green flag. Reach the goal and it is done!',
    [`${C}koshien-ruby-l10-alternate.debug1`]:
        'If you keep going to a place with no item, check with the positions of "get map" in the log that you look at your target on odd turns.',
    [`${C}koshien-ruby-l10-alternate.debug2`]:
        'With only one = in if, you put a value in instead of comparing. Check that it is ==.',

    'gui.lessons.lesson.koshien-ruby-l11.name': 'Wrap-up',
    [`${C}koshien-ruby-l11-final.name`]: 'Finish your Koshien AI',
    [`${C}koshien-ruby-l11-final.task`]:
        'On the map "maze" with the rival AI "Hunts for items", avoid the penalty items, take items, and reach the goal. Take 2 or more items without a penalty item and it is done!\nThen "Save AI" lets you enter the real Koshien',
    [`${C}koshien-ruby-l11-final.step1`]:
        'Read the task and the activity diagram. It is the AI of all the lessons put together.',
    [`${C}koshien-ruby-l11-final.step2`]:
        'Think of a plan. The sooner you reach the goal, the more points. Whether a far item with many points or a near item with few points is better depends on the turns it takes.',
    [`${C}koshien-ruby-l11-final.step3`]:
        'Collecting the penalty items is the same as lesson 8. Change the size (sq_size:) and the turn to stop taking items, and compare the scores.',
    [`${C}koshien-ruby-l11-final.step4`]: 'Taking turns looking is the same as lesson 10.',
    [`${C}koshien-ruby-l11-final.step5`]:
        'Then run it in the real game screen with "Test AI" in the menu "Smalruby Koshien". "Save AI" makes a .rb file you can enter in the real Koshien.',
    [`${C}koshien-ruby-l11-final.debug1`]:
        'If it does not work, make the turn interval longer in the practice settings and compare the log and the monitors with the board of the practice game. To see the monitors, tick them in "Variables" of the Code tab and press "See the sprites and backdrops" under the practice game.',
    [`${C}koshien-ruby-l11-final.debug2`]:
        'The saved .rb file is the same Ruby as the Ruby tab. Real Ruby runs it as it is.',
};
