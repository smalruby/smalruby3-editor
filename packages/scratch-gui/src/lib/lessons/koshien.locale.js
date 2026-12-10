// コース「スモウルビー甲子園にちょうせん」（ブロック・#2714・#3326）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// ブロックの名前は公式のマニュアルと同じ表示名（「座標 (0:0) に移動する」「ターンを終了する」など）にそろえる。
// 答えは見せず、ヒントだけ。どのヒントにも、練習ゲームのパネルでのデバッグのしかた（ログ・「じぶん」・マスのツールチップ）を入れる。

const C = 'gui.lessons.challenge.';
const R = `${C}koshien-l0-readiness.`;

export const ja = {
    'gui.lessons.course.koshien-ni-chousen.name': 'スモウルビー甲子園にちょうせん',
    'gui.lessons.course.koshien-ni-chousen.description':
        'スモウルビー甲子園の AI を、練習ゲームで 1 ターンずつ確かめながら作るよ。座標の文字列・変数・リストを使って、ゴールまで進むよ。',
    // レッスン 0: じゅんびチェック
    'gui.lessons.lesson.koshien-l0.name': '始める前に',
    [`${R}name`]: 'じゅんびチェック',
    [`${R}task`]:
        'このコースで使うことを、4 問で確かめよう。ブロックの絵を見て、どう動くかを選んでね。\nまちがえたら、おすすめのチャレンジを教えるよ',
    [`${R}blocks-l1-repeat.question`]: 'ステージのプログラム。1 のキーを押すと、背景は全部で何回かわる？',
    [`${R}blocks-l1-repeat.choice1`]: '3 回',
    [`${R}blocks-l1-repeat.choice2`]: '6 回',
    [`${R}blocks-l1-repeat.choice3`]: '2 回',
    [`${R}blocks-l1-repeat.explanation`]:
        '「3 回繰り返す」の中で、背景を 2 回かえるよ。それを 3 回くり返すので、全部で 6 回かわるよ。',
    [`${R}blocks-l1-if.question`]: '緑の旗を押して、マウスでネコにさわった。ネコは何と言う？',
    [`${R}blocks-l1-if.choice1`]: '何も言わない',
    [`${R}blocks-l1-if.choice2`]: '「さわってみて」と言う',
    [`${R}blocks-l1-if.choice3`]: '「くすぐったい！」と言う',
    [`${R}blocks-l1-if.explanation`]:
        '「ずっと」の中で、マウスにさわっているかを調べ続けるよ。さわっているときは「もし」の中の「くすぐったい！」を言うよ。',
    [`${R}blocks-l1-count.question`]: '緑の旗を押してから、ネコを 3 回押した。ネコは何と言う？',
    [`${R}blocks-l1-count.choice1`]: '3 と言う',
    [`${R}blocks-l1-count.choice2`]: '1 と言う',
    [`${R}blocks-l1-count.choice3`]: '0 と言う',
    [`${R}blocks-l1-count.explanation`]:
        '旗で（回数）を 0 にして、押すたびに 1 ずつふやすよ。3 回押すと 3 になり、3 と言うよ。',
    [`${R}blocks-l1-message-list.question`]: '緑の旗を押した。ネコは何と言う？',
    [`${R}blocks-l1-message-list.choice1`]: '2 と言う',
    [`${R}blocks-l1-message-list.choice2`]: '0 と言う',
    [`${R}blocks-l1-message-list.choice3`]: '「やあ」と言う',
    [`${R}blocks-l1-message-list.explanation`]:
        'リスト「トーク」を空にしてから、2 つ追加するよ。「トークの長さ」は入っている数なので、2 と言うよ。',

    // レッスン 1「ゲームにつなごう」
    'gui.lessons.lesson.koshien-l1.name': 'ゲームにつなごう',
    [`${C}koshien-l1-connect.name`]: 'ゲームにつなごう',
    [`${C}koshien-l1-connect.task`]:
        '「プレイヤー名を (player1) にして、ゲームサーバーへ接続する」の下に「ターンを終了する」をつなぎ、緑の旗で動かそう。\n練習ゲームのパネルが開いて、ターンが 1 つ進むよ',
    [`${C}koshien-l1-connect.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。ゲームに接続したら、ターンを 1 回終わらせるだけのプログラムだよ。',
    [`${C}koshien-l1-connect.step2`]:
        '甲子園の拡張機能は、もう入れてあるよ。自分で入れるときは、左下の「拡張機能を追加」から「スモウルビー甲子園」を選ぶよ。甲子園の AI はスプライトの中では動かないので、使うのは「甲子園」「制御」「演算」「変数」「ブロック定義」のブロックだけ。ブロックの形は、縦につなぐ形・楕円の形（値）・六角形の形（条件）の 3 つだよ。',
    [`${C}koshien-l1-connect.step3`]:
        '「プレイヤー名を (player1) にして、ゲームサーバーへ接続する」をスクリプトエリアに置いて、その下に「ターンを終了する」をつなごう。',
    [`${C}koshien-l1-connect.step4`]:
        'パネルの見方を覚えよう。ログには、すべての行動とエラーが出るよ。「すべて」と「じぶん」で、ゲームの本当のようすと、自分の AI が知っていることを切りかえられるよ。マスにマウスを置くと、座標と中身が出るよ。メニューの「スモウルビー甲子園 > 練習設定」で、マップ・相手 AI・ターン間隔を変えられるよ（このチャレンジは、マップ「そうげん」・相手 AI「停止」・ターン間隔 1 秒）。',
    [`${C}koshien-l1-connect.step5`]:
        '緑の旗を押そう。接続のブロックの下が動き、練習ゲームのパネルの「ターン」が 1 から 2 になるよ。止めるときは停止ボタン。パネルにも緑の旗と停止ボタンがあるよ。',
    [`${C}koshien-l1-connect.debug1`]:
        'パネルが見えないときは、メニューの「スモウルビー甲子園 > 練習ゲームパネル」で開こう。',
    [`${C}koshien-l1-connect.debug2`]:
        'ターンが進まないときは、「ターンを終了する」が接続のブロックの下にくっついているかを確かめ、パネルのログにエラーが出ていないかを見よう。',
    [`${C}koshien-l1-walk.name`]: '決まった道を歩こう',
    [`${C}koshien-l1-walk.task`]:
        '自分（player1）は 3:2 にいて、ゴールは 8:9 だよ。右へ 8:2 まで、そこから下へ 8:9 まで、1 ターンに 1 マスずつ歩いてゴールしよう。\n座標は「x:y」の形で書くよ',
    [`${C}koshien-l1-walk.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。「移動する」と「ターンを終了する」の組を、ゴールまでならべるよ。',
    [`${C}koshien-l1-walk.step2`]:
        'パネルの盤面で、自分とゴールの場所を見よう。マスにマウスを置くと「座標 x:y」が出るよ。右へ行くと x が 1 ふえ、下へ行くと y が 1 ふえるよ。',
    [`${C}koshien-l1-walk.step3`]:
        '「座標 (4:2) に移動する」は、となりのマスへの移動の予約だよ。「ターンを終了する」で、はじめて動くよ。移動は 1 ターンに 1 回だけ。',
    [`${C}koshien-l1-walk.step4`]:
        '組を右クリックで複製して、座標をかえよう。ゴールまで全部で 12 マス。どこまで書いたか、パネルのマスで確かめながら進めよう。',
    [`${C}koshien-l1-walk.step5`]:
        '緑の旗で動かそう。ゴールしたら「できた！」。とちゅうで止まったら、ログの最後の行を見て、どの座標でつまずいたかを探そう。',
    [`${C}koshien-l1-walk.debug1`]:
        'ログに「移動できない座標です」が出たら、その座標がとなりのマスか、壁でないかを、マスにマウスを置いて確かめよう。',
    [`${C}koshien-l1-walk.debug2`]:
        '動きが速くて追えないときは、練習設定でターン間隔を長くしよう。ログの「拡大」で、長いログも読みやすくなるよ。',

    // レッスン 2「手でゴールまで進めよう」
    'gui.lessons.lesson.koshien-l2.name': '手でゴールまで進めよう',
    [`${C}koshien-l2-by-hand.name`]: '手でゴールまで進めよう',
    [`${C}koshien-l2-by-hand.task`]:
        '命令のブロックを 1 つずつ押して、プレイヤーをゴール（8:9）まで進めよう。\n毎ターン「調べる → 移動する → ターンを終了する」の順に押すよ',
    [`${C}koshien-l2-by-hand.step1`]:
        '接続のブロックは、もう置いてあるよ。まず緑の旗を押そう。接続のブロックだけが動いて、ゲームがターン 1 で待つよ。始めからやり直すときも、緑の旗を押すよ。',
    [`${C}koshien-l2-by-hand.step2`]:
        '「座標 (0:0) 付近のマップ情報を取得する」をスクリプトエリアに置き、(0:0) に「(プレイヤー) の (座標)」を入れて、押そう。「じぶん」に切りかえると、自分のまわりの 5×5 マスが見えるようになるよ。',
    [`${C}koshien-l2-by-hand.step3`]:
        '「座標 (4:2) に移動する」を置いて押そう。まだ動かないよ。移動は予約で、ログに予約が出るよ。',
    [`${C}koshien-l2-by-hand.step4`]:
        '「ターンを終了する」を押すと、プレイヤーが動いて、ターンが 1 つ進むよ。座標をかえながら、くり返そう。',
    [`${C}koshien-l2-by-hand.step5`]:
        '1 ターンにできる行動（調べる・移動する）は 2 回まで、移動は 1 回だけ。3 回目を押すと、ログに何が出るかを見よう。「ターンを終了する」で回数がもどるよ。ゴールしたら「できた！」',
    [`${C}koshien-l2-by-hand.debug1`]:
        '押しても何も起きないときは、緑の旗を押して、パネルでゲームが始まっているかを確かめよう。',
    [`${C}koshien-l2-by-hand.debug2`]:
        'ログにエラーが出たら、行動の回数を使い切っていないか、となりのマスかを確かめよう。マスにマウスを置くと座標が分かるよ。',

    // レッスン 3「座標は文字列」
    'gui.lessons.lesson.koshien-l3.name': '座標は文字列',
    [`${C}koshien-l3-join.name`]: '座標をつないで作ろう',
    [`${C}koshien-l3-join.task`]:
        '「(プレイヤー) の (x座標)」に 1 を足して、「:」と y をつなぎ、となりの座標「x:y」を作ろう。右へ 5 マス、下へ 7 マス進んでゴール（8:9）しよう。\n座標は数ではなく文字列だよ',
    [`${C}koshien-l3-join.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。「5 回繰り返す」で右へ、「7 回繰り返す」で下へ、毎回となりの座標を作って移動するよ。',
    [`${C}koshien-l3-join.step2`]:
        '「(プレイヤー) の (座標)」は「3:2」のような文字列、「(プレイヤー) の (x座標)」は 3 のような数だよ。数を「(  ) と (  )」に直につなぐと、本番の Ruby と同じく、練習ゲームも止まるよ。数は「(x座標) と ( )」のように、右を空にした「と」で文字にしてからつなごう（Ruby の .to_s）。',
    [`${C}koshien-l3-join.step3`]:
        '右どなりの座標は、「(x座標) + 1」を文字にして、「:」と「y座標」をつないだもの。3:2 なら「4:2」になるよ。',
    [`${C}koshien-l3-join.step4`]:
        '「座標 ( ) に移動する」と「ターンを終了する」を「5 回繰り返す」に入れよう。下へ進むときは、y に 1 を足すよ。',
    [`${C}koshien-l3-join.step5`]:
        '緑の旗で動かそう。ゴールしたら「できた！」。止まったら、ログの最後のエラーを読もう。「つなぐ: 数（3）に文字（":"）は…」で始まるエラーなら、数を文字にし忘れているよ。',
    [`${C}koshien-l3-join.debug1`]:
        'ログに「つなぐ: … つなげません」が出たら、そのブロックの数を「(数) と ( )」で文字にしよう。',
    [`${C}koshien-l3-join.debug2`]:
        '「移動できない座標です」が出たら、作った座標をマスにマウスを置いて確かめよう。「4:2」でなく「42」になっていたら、「:」をつなぎ忘れているよ。',
    [`${C}koshien-l3-split.name`]: '座標を分けよう',
    [`${C}koshien-l3-split.task`]:
        'ゴールの座標「8:9」の 1 番目の文字が x、3 番目の文字が y だよ。自分の x がゴールの x になるまで右へ、y がゴールの y になるまで下へ進もう。\n座標は 1 けたのときだけ、この分け方でうまくいくよ',
    [`${C}koshien-l3-split.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。「まで繰り返す」を 2 つ使って、右へ進む、下へ進む、の順に進むよ。',
    [`${C}koshien-l3-split.step2`]:
        '「((ゴール) の (座標)) の (1) 番目の文字」で「8」が取れるよ。「の長さ」は 3、「に (:) が含まれる」は「はい」になることも、ブロックを押して確かめよう。',
    [`${C}koshien-l3-split.step3`]:
        '「(x座標) と ( )」で自分の x を文字にして、「=」でゴールの 1 番目の文字とくらべよう。これが「まで繰り返す」の条件だよ。',
    [`${C}koshien-l3-split.step4`]:
        '中は、前のチャレンジと同じ「右どなりへ移動する → ターンを終了する」。下へ進む「まで繰り返す」は、3 番目の文字（y）とくらべるよ。',
    [`${C}koshien-l3-split.step5`]:
        '緑の旗で動かそう。ゴールしたら「できた！」。8:2 で右へ進むのをやめて、下へ曲がるかをパネルで見よう。',
    [`${C}koshien-l3-split.debug1`]:
        '止まらずに右へ進み続けたら、くらべている文字を確かめよう。文字のブロックを押すと、吹き出しで中身が見えるよ。',
    [`${C}koshien-l3-split.debug2`]:
        '「じぶん」に切りかえて、自分の座標とゴールの座標が、くらべている文字と合っているかを見よう。',
    [`${C}koshien-l3-position.name`]: '座標のブロックを使おう',
    [`${C}koshien-l3-position.task`]:
        '「座標 (x) (y)」で座標を作り、「(座標) の (x座標)」で分けて、前と同じようにゴールまで進もう。\nこれなら 10 より大きい座標でも、文字を数えずにすむよ',
    [`${C}koshien-l3-position.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。することは前のチャレンジと同じ。使うブロックが、甲子園の座標のブロックにかわるよ。',
    [`${C}koshien-l3-position.step2`]:
        '「座標 ((x座標) + 1) (y座標)」で右どなりの座標ができるよ。数をそのまま入れてよく、「と」で文字にしなくてよいよ。',
    [`${C}koshien-l3-position.step3`]:
        '「((ゴール) の (座標)) の (x座標)」で、ゴールの x を数で取れるよ。「12:3」のような 2 けたの座標でも正しく分けられるよ。',
    [`${C}koshien-l3-position.step4`]:
        '「(x座標) = ((ゴール) の (座標)) の (x座標)」まで繰り返して右へ。下へも同じように、y をくらべて進もう。',
    [`${C}koshien-l3-position.step5`]: '緑の旗で動かそう。ゴールしたら「できた！」',
    [`${C}koshien-l3-position.debug1`]:
        '座標のブロックを押すと、吹き出しで作った座標が見えるよ。思った座標になっているかを確かめよう。',
    [`${C}koshien-l3-position.debug2`]:
        'ログに「移動できない座標です」が出たら、x と y を入れる場所が逆になっていないかを見よう。',

    // レッスン 4「変数で覚えよう」
    'gui.lessons.lesson.koshien-l4.name': '変数で覚えよう',
    [`${C}koshien-l4-variable.name`]: '変数で覚えよう',
    [`${C}koshien-l4-variable.task`]:
        'ゴールの座標を変数「ゴール」に、次に行くマスの x・y を変数「x」「y」に覚えよう。x がゴールの x より小さいあいだは右へ、それからは下へ、1 マスずつ進んでゴールしよう',
    [`${C}koshien-l4-variable.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。毎ターン、いまの x・y を覚え、どちらかに 1 を足して、その座標へ移動するよ。',
    [`${C}koshien-l4-variable.step2`]:
        '変数を 3 つ作ろう（ゴール・x・y）。「(ゴール) を ((ゴール) の (座標)) にする」で、ゴールの座標を覚えるよ。何度も調べなくてよくなるよ。',
    [`${C}koshien-l4-variable.step3`]:
        '「(x) を ((プレイヤー) の (x座標)) にする」「(y) を ((プレイヤー) の (y座標)) にする」で、いまの場所を覚えよう。「(x) を (1) ずつ変える」で右どなりになるよ。',
    [`${C}koshien-l4-variable.step4`]:
        '「もし (x) < ((ゴール) の (x座標)) なら」x を 1 ずつ変える、「でなければ」y を 1 ずつ変える。そのあと「座標 (x) (y) に移動する」と「ターンを終了する」。これを「(プレイヤー) の (座標) = (ゴール)」まで繰り返そう。',
    [`${C}koshien-l4-variable.step5`]:
        '緑の旗で動かそう。ステージの変数のモニターで、x と y がふえていくのを見よう。ゴールしたら「できた！」',
    [`${C}koshien-l4-variable.debug1`]:
        '変数のモニターの値と、パネルの自分の座標がずれていたら、変数を覚えるブロックが「まで繰り返す」の中の最初にあるかを確かめよう。',
    [`${C}koshien-l4-variable.debug2`]:
        'ゴールの前で止まったり、通りすぎたりしたら、「<」と「=」の向きと、くらべる相手（x座標か y座標か）を見直そう。',

    // レッスン 5「リストで道をたどろう」
    'gui.lessons.lesson.koshien-l5.name': 'リストで道をたどろう',
    [`${C}koshien-l5-route.name`]: 'リストで道をたどろう',
    [`${C}koshien-l5-route.task`]:
        '「ゴールまでの最短経路をリスト (最短経路) に保存する」で、ゴールまでの道をリストに入れよう。リストの 1 番目へ移動して消す、をリストが空になるまでくり返して、ゴールしよう',
    [`${C}koshien-l5-route.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。道を 1 回だけ計算して、リストの最初から順にたどるよ。',
    [`${C}koshien-l5-route.step2`]:
        'リスト「最短経路」を作り、「ゴールまでの最短経路をリスト (最短経路) に保存する」を押そう。ステージのリストのモニターに、座標がならぶよ。1 番目（最初）はいまいるマス、最後（「(最短経路) の長さ」番目）はゴールだよ。',
    [`${C}koshien-l5-route.step3`]:
        '1 番目はいまいるマスなので、「(最短経路) の (1) 番目を削除する」で消そう。すると、1 番目がとなりのマスになるよ。ヒントの絵では (0 + 1) と出るけど、1 のことだよ。',
    [`${C}koshien-l5-route.step4`]:
        '「座標 ((最短経路) の (1) 番目) に移動する」→「(最短経路) の (1) 番目を削除する」→「ターンを終了する」を、「(最短経路) の長さ = 0」まで繰り返そう。',
    [`${C}koshien-l5-route.step5`]:
        '緑の旗で動かそう。リストのモニターの座標が、1 つずつへっていくよ。ゴールしたら「できた！」',
    [`${C}koshien-l5-route.debug1`]:
        'リストが空のままなら、「ゴールまでの最短経路を…保存する」のリストの ▼ で「最短経路」を選んでいるかを確かめよう。',
    [`${C}koshien-l5-route.debug2`]:
        '「移動できない座標です」が出たら、1 番目（いまいるマス）を消してから移動しているかを、リストのモニターで見よう。',

    // レッスン 6「しらべてゴールへ」
    'gui.lessons.lesson.koshien-l6.name': 'しらべてゴールへ',
    [`${C}koshien-l6-search.name`]: 'しらべてゴールへ',
    [`${C}koshien-l6-search.task`]:
        '毎ターン、まわりを調べてから最短経路を作り直し、その 2 番目（となりのマス）へ移動しよう。本番のマップは最初は見えないので、調べるたびに道がかわるよ',
    [`${C}koshien-l6-search.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。「ずっと」の中で、調べる → 経路を作る → 移動する → ターンを終了する、をくり返すよ。',
    [`${C}koshien-l6-search.step2`]:
        '「座標 ((プレイヤー) の (座標)) 付近のマップ情報を取得する」で、自分のまわり 5×5 マスが分かるよ。「じぶん」に切りかえると、分かったマスがふえていくのが見えるよ。',
    [`${C}koshien-l6-search.step3`]:
        '経路の 1 番目はいまいるマス、2 番目がとなりのマスだよ。「座標 ((最短経路) の (2) 番目) に移動する」を使おう。ヒントの絵では (1 + 1) 番目と出るけど、2 番目のこと。ブロックでは 2 と入れてよいよ。',
    [`${C}koshien-l6-search.step4`]:
        '1 ターンにできる行動は 2 回まで（調べる・移動する）、移動は 1 回だけ。「ずっと」の中に、調べる・経路を作る・移動する・ターンを終了するを 1 つずつ入れよう。経路を作るのは行動に数えないよ。',
    [`${C}koshien-l6-search.step5`]:
        '緑の旗で動かそう。ゴールしたら「できた！」。ためしに「調べる」をもう 1 つ足して、ログにどんなエラーが出るかも見てみよう。',
    [`${C}koshien-l6-search.debug1`]:
        'ログに「このターンではもう行動できません」が出たら、1 ターンの中に調べる・移動するが 3 つ以上ないかを確かめよう。「ターンを終了する」で回数がもどるよ。',
    [`${C}koshien-l6-search.debug2`]:
        'ずっと同じマスにいるときは、移動の予約のあとに「ターンを終了する」があるかを見よう。予約は「ターンを終了する」で、はじめて動くよ。',
};

export const jaHira = {
    'gui.lessons.course.koshien-ni-chousen.name': 'スモウルビーこうしえんに ちょうせん',
    'gui.lessons.course.koshien-ni-chousen.description':
        'スモウルビーこうしえんの AI を、れんしゅうゲームで 1 ターンずつ たしかめながら つくるよ。ざひょうの もじれつ・へんすう・リストを つかって、ゴールまで すすむよ。',
    'gui.lessons.lesson.koshien-l0.name': 'はじめる まえに',
    [`${R}name`]: 'じゅんびチェック',
    [`${R}task`]:
        'この コースで つかう ことを、4 もんで たしかめよう。ブロックの えを みて、どう うごくかを えらんでね。\nまちがえたら、おすすめの チャレンジを おしえるよ',
    [`${R}blocks-l1-repeat.question`]:
        'ステージの プログラム。1 の キーを おすと、はいけいは ぜんぶで なんかい かわる？',
    [`${R}blocks-l1-repeat.choice1`]: '3 かい',
    [`${R}blocks-l1-repeat.choice2`]: '6 かい',
    [`${R}blocks-l1-repeat.choice3`]: '2 かい',
    [`${R}blocks-l1-repeat.explanation`]:
        '「3 かい くりかえす」の なかで、はいけいを 2 かい かえるよ。それを 3 かい くりかえすので、ぜんぶで 6 かい かわるよ。',
    [`${R}blocks-l1-if.question`]: 'みどりのはたを おして、マウスで ネコに さわった。ネコは なんと いう？',
    [`${R}blocks-l1-if.choice1`]: 'なにも いわない',
    [`${R}blocks-l1-if.choice2`]: '「さわってみて」と いう',
    [`${R}blocks-l1-if.choice3`]: '「くすぐったい！」と いう',
    [`${R}blocks-l1-if.explanation`]:
        '「ずっと」の なかで、マウスに さわっているかを しらべつづけるよ。さわっている ときは「もし」の なかの「くすぐったい！」を いうよ。',
    [`${R}blocks-l1-count.question`]: 'みどりのはたを おしてから、ネコを 3 かい おした。ネコは なんと いう？',
    [`${R}blocks-l1-count.choice1`]: '3 と いう',
    [`${R}blocks-l1-count.choice2`]: '1 と いう',
    [`${R}blocks-l1-count.choice3`]: '0 と いう',
    [`${R}blocks-l1-count.explanation`]:
        'はたで（かいすう）を 0 に して、おすたびに 1 ずつ ふやすよ。3 かい おすと 3 に なり、3 と いうよ。',
    [`${R}blocks-l1-message-list.question`]: 'みどりのはたを おした。ネコは なんと いう？',
    [`${R}blocks-l1-message-list.choice1`]: '2 と いう',
    [`${R}blocks-l1-message-list.choice2`]: '0 と いう',
    [`${R}blocks-l1-message-list.choice3`]: '「やあ」と いう',
    [`${R}blocks-l1-message-list.explanation`]:
        'リスト「トーク」を からに してから、2 つ ついかするよ。「トークの ながさ」は はいっている かずなので、2 と いうよ。',

    'gui.lessons.lesson.koshien-l1.name': 'ゲームに つなごう',
    [`${C}koshien-l1-connect.name`]: 'ゲームに つなごう',
    [`${C}koshien-l1-connect.task`]:
        '「プレイヤーめいを (player1) に して、ゲームサーバーへ せつぞくする」の したに「ターンを しゅうりょうする」を つなぎ、みどりのはたで うごかそう。\nれんしゅうゲームの パネルが ひらいて、ターンが 1 つ すすむよ',
    [`${C}koshien-l1-connect.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。ゲームに せつぞくしたら、ターンを 1 かい おわらせるだけの プログラムだよ。',
    [`${C}koshien-l1-connect.step2`]:
        'こうしえんの かくちょうきのうは、もう いれて あるよ。じぶんで いれる ときは、ひだりしたの「かくちょうきのうを ついか」から「スモウルビーこうしえん」を えらぶよ。こうしえんの AI は スプライトの なかでは うごかないので、つかうのは「こうしえん」「せいぎょ」「えんざん」「へんすう」「ブロックていぎ」の ブロックだけ。ブロックの かたちは、たてに つなぐ かたち・だえんの かたち（あたい）・ろっかくけいの かたち（じょうけん）の 3 つだよ。',
    [`${C}koshien-l1-connect.step3`]:
        '「プレイヤーめいを (player1) に して、ゲームサーバーへ せつぞくする」を スクリプトエリアに おいて、その したに「ターンを しゅうりょうする」を つなごう。',
    [`${C}koshien-l1-connect.step4`]:
        'パネルの みかたを おぼえよう。ログには、すべての こうどうと エラーが でるよ。「すべて」と「じぶん」で、ゲームの ほんとうの ようすと、じぶんの AI が しっている ことを きりかえられるよ。マスに マウスを おくと、ざひょうと なかみが でるよ。メニューの「スモウルビーこうしえん > れんしゅうせってい」で、マップ・あいての AI・ターンの かんかくを かえられるよ（この チャレンジは、マップ「そうげん」・あいての AI「ていし」・ターンの かんかく 1 びょう）。',
    [`${C}koshien-l1-connect.step5`]:
        'みどりのはたを おそう。せつぞくの ブロックの したが うごき、れんしゅうゲームの パネルの「ターン」が 1 から 2 に なるよ。とめる ときは ていしボタン。パネルにも みどりのはたと ていしボタンが あるよ。',
    [`${C}koshien-l1-connect.debug1`]:
        'パネルが みえない ときは、メニューの「スモウルビーこうしえん > れんしゅうゲームパネル」で ひらこう。',
    [`${C}koshien-l1-connect.debug2`]:
        'ターンが すすまない ときは、「ターンを しゅうりょうする」が せつぞくの ブロックの したに くっついているかを たしかめ、パネルの ログに エラーが でていないかを みよう。',
    [`${C}koshien-l1-walk.name`]: 'きまった みちを あるこう',
    [`${C}koshien-l1-walk.task`]:
        'じぶん（player1）は 3:2 に いて、ゴールは 8:9 だよ。みぎへ 8:2 まで、そこから したへ 8:9 まで、1 ターンに 1 マスずつ あるいて ゴールしよう。\nざひょうは「x:y」の かたちで かくよ',
    [`${C}koshien-l1-walk.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。「いどうする」と「ターンを しゅうりょうする」の くみを、ゴールまで ならべるよ。',
    [`${C}koshien-l1-walk.step2`]:
        'パネルの ばんめんで、じぶんと ゴールの ばしょを みよう。マスに マウスを おくと「ざひょう x:y」が でるよ。みぎへ いくと x が 1 ふえ、したへ いくと y が 1 ふえるよ。',
    [`${C}koshien-l1-walk.step3`]:
        '「ざひょう (4:2) に いどうする」は、となりの マスへの いどうの よやくだよ。「ターンを しゅうりょうする」で、はじめて うごくよ。いどうは 1 ターンに 1 かいだけ。',
    [`${C}koshien-l1-walk.step4`]:
        'くみを みぎクリックで ふくせいして、ざひょうを かえよう。ゴールまで ぜんぶで 12 マス。どこまで かいたか、パネルの マスで たしかめながら すすめよう。',
    [`${C}koshien-l1-walk.step5`]:
        'みどりのはたで うごかそう。ゴールしたら「できた！」。とちゅうで とまったら、ログの さいごの ぎょうを みて、どの ざひょうで つまずいたかを さがそう。',
    [`${C}koshien-l1-walk.debug1`]:
        'ログに「いどうできない ざひょうです」が でたら、その ざひょうが となりの マスか、かべで ないかを、マスに マウスを おいて たしかめよう。',
    [`${C}koshien-l1-walk.debug2`]:
        'うごきが はやくて おえない ときは、れんしゅうせっていで ターンの かんかくを ながく しよう。ログの「かくだい」で、ながい ログも よみやすく なるよ。',

    'gui.lessons.lesson.koshien-l2.name': 'てで ゴールまで すすめよう',
    [`${C}koshien-l2-by-hand.name`]: 'てで ゴールまで すすめよう',
    [`${C}koshien-l2-by-hand.task`]:
        'めいれいの ブロックを 1 つずつ おして、プレイヤーを ゴール（8:9）まで すすめよう。\nまいターン「しらべる → いどうする → ターンを しゅうりょうする」の じゅんに おすよ',
    [`${C}koshien-l2-by-hand.step1`]:
        'せつぞくの ブロックは、もう おいて あるよ。まず みどりのはたを おそう。せつぞくの ブロックだけが うごいて、ゲームが ターン 1 で まつよ。はじめから やりなおす ときも、みどりのはたを おすよ。',
    [`${C}koshien-l2-by-hand.step2`]:
        '「ざひょう (0:0) ふきんの マップじょうほうを しゅとくする」を スクリプトエリアに おき、(0:0) に「(プレイヤー) の (ざひょう)」を いれて、おそう。「じぶん」に きりかえると、じぶんの まわりの 5×5 マスが みえるように なるよ。',
    [`${C}koshien-l2-by-hand.step3`]:
        '「ざひょう (4:2) に いどうする」を おいて おそう。まだ うごかないよ。いどうは よやくで、ログに よやくが でるよ。',
    [`${C}koshien-l2-by-hand.step4`]:
        '「ターンを しゅうりょうする」を おすと、プレイヤーが うごいて、ターンが 1 つ すすむよ。ざひょうを かえながら、くりかえそう。',
    [`${C}koshien-l2-by-hand.step5`]:
        '1 ターンに できる こうどう（しらべる・いどうする）は 2 かいまで、いどうは 1 かいだけ。3 かいめを おすと、ログに なにが でるかを みよう。「ターンを しゅうりょうする」で かいすうが もどるよ。ゴールしたら「できた！」',
    [`${C}koshien-l2-by-hand.debug1`]:
        'おしても なにも おきない ときは、みどりのはたを おして、パネルで ゲームが はじまっているかを たしかめよう。',
    [`${C}koshien-l2-by-hand.debug2`]:
        'ログに エラーが でたら、こうどうの かいすうを つかいきっていないか、となりの マスかを たしかめよう。マスに マウスを おくと ざひょうが わかるよ。',

    'gui.lessons.lesson.koshien-l3.name': 'ざひょうは もじれつ',
    [`${C}koshien-l3-join.name`]: 'ざひょうを つないで つくろう',
    [`${C}koshien-l3-join.task`]:
        '「(プレイヤー) の (xざひょう)」に 1 を たして、「:」と y を つなぎ、となりの ざひょう「x:y」を つくろう。みぎへ 5 マス、したへ 7 マス すすんで ゴール（8:9）しよう。\nざひょうは かずでは なく もじれつだよ',
    [`${C}koshien-l3-join.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。「5 かい くりかえす」で みぎへ、「7 かい くりかえす」で したへ、まいかい となりの ざひょうを つくって いどうするよ。',
    [`${C}koshien-l3-join.step2`]:
        '「(プレイヤー) の (ざひょう)」は「3:2」のような もじれつ、「(プレイヤー) の (xざひょう)」は 3 のような かずだよ。かずを「(  ) と (  )」に じかに つなぐと、ほんばんの Ruby と おなじく、れんしゅうゲームも とまるよ。かずは「(xざひょう) と ( )」のように、みぎを からに した「と」で もじに してから つなごう（Ruby の .to_s）。',
    [`${C}koshien-l3-join.step3`]:
        'みぎどなりの ざひょうは、「(xざひょう) + 1」を もじに して、「:」と「yざひょう」を つないだ もの。3:2 なら「4:2」に なるよ。',
    [`${C}koshien-l3-join.step4`]:
        '「ざひょう ( ) に いどうする」と「ターンを しゅうりょうする」を「5 かい くりかえす」に いれよう。したへ すすむ ときは、y に 1 を たすよ。',
    [`${C}koshien-l3-join.step5`]:
        'みどりのはたで うごかそう。ゴールしたら「できた！」。とまったら、ログの さいごの エラーを よもう。「つなぐ: かず（3）に もじ（":"）は…」で はじまる エラーなら、かずを もじに しわすれて いるよ。',
    [`${C}koshien-l3-join.debug1`]:
        'ログに「つなぐ: … つなげません」が でたら、その ブロックの かずを「(かず) と ( )」で もじに しよう。',
    [`${C}koshien-l3-join.debug2`]:
        '「いどうできない ざひょうです」が でたら、つくった ざひょうを マスに マウスを おいて たしかめよう。「4:2」で なく「42」に なって いたら、「:」を つなぎわすれて いるよ。',
    [`${C}koshien-l3-split.name`]: 'ざひょうを わけよう',
    [`${C}koshien-l3-split.task`]:
        'ゴールの ざひょう「8:9」の 1 ばんめの もじが x、3 ばんめの もじが y だよ。じぶんの x が ゴールの x に なるまで みぎへ、y が ゴールの y に なるまで したへ すすもう。\nざひょうが 1 けたの ときだけ、この わけかたで うまく いくよ',
    [`${C}koshien-l3-split.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。「まで くりかえす」を 2 つ つかって、みぎへ すすむ、したへ すすむ、の じゅんに すすむよ。',
    [`${C}koshien-l3-split.step2`]:
        '「((ゴール) の (ざひょう)) の (1) ばんめの もじ」で「8」が とれるよ。「の ながさ」は 3、「に (:) が ふくまれる」は「はい」に なる ことも、ブロックを おして たしかめよう。',
    [`${C}koshien-l3-split.step3`]:
        '「(xざひょう) と ( )」で じぶんの x を もじに して、「=」で ゴールの 1 ばんめの もじと くらべよう。これが「まで くりかえす」の じょうけんだよ。',
    [`${C}koshien-l3-split.step4`]:
        'なかは、まえの チャレンジと おなじ「みぎどなりへ いどうする → ターンを しゅうりょうする」。したへ すすむ「まで くりかえす」は、3 ばんめの もじ（y）と くらべるよ。',
    [`${C}koshien-l3-split.step5`]:
        'みどりのはたで うごかそう。ゴールしたら「できた！」。8:2 で みぎへ すすむのを やめて、したへ まがるかを パネルで みよう。',
    [`${C}koshien-l3-split.debug1`]:
        'とまらずに みぎへ すすみつづけたら、くらべて いる もじを たしかめよう。もじの ブロックを おすと、ふきだしで なかみが みえるよ。',
    [`${C}koshien-l3-split.debug2`]:
        '「じぶん」に きりかえて、じぶんの ざひょうと ゴールの ざひょうが、くらべて いる もじと あって いるかを みよう。',
    [`${C}koshien-l3-position.name`]: 'ざひょうの ブロックを つかおう',
    [`${C}koshien-l3-position.task`]:
        '「ざひょう (x) (y)」で ざひょうを つくり、「(ざひょう) の (xざひょう)」で わけて、まえと おなじように ゴールまで すすもう。\nこれなら 10 より おおきい ざひょうでも、もじを かぞえずに すむよ',
    [`${C}koshien-l3-position.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。する ことは まえの チャレンジと おなじ。つかう ブロックが、こうしえんの ざひょうの ブロックに かわるよ。',
    [`${C}koshien-l3-position.step2`]:
        '「ざひょう ((xざひょう) + 1) (yざひょう)」で みぎどなりの ざひょうが できるよ。かずを そのまま いれて よく、「と」で もじに しなくて よいよ。',
    [`${C}koshien-l3-position.step3`]:
        '「((ゴール) の (ざひょう)) の (xざひょう)」で、ゴールの x を かずで とれるよ。「12:3」のような 2 けたの ざひょうでも ただしく わけられるよ。',
    [`${C}koshien-l3-position.step4`]:
        '「(xざひょう) = ((ゴール) の (ざひょう)) の (xざひょう)」まで くりかえして みぎへ。したへも おなじように、y を くらべて すすもう。',
    [`${C}koshien-l3-position.step5`]: 'みどりのはたで うごかそう。ゴールしたら「できた！」',
    [`${C}koshien-l3-position.debug1`]:
        'ざひょうの ブロックを おすと、ふきだしで つくった ざひょうが みえるよ。おもった ざひょうに なって いるかを たしかめよう。',
    [`${C}koshien-l3-position.debug2`]:
        'ログに「いどうできない ざひょうです」が でたら、x と y を いれる ばしょが ぎゃくに なって いないかを みよう。',

    'gui.lessons.lesson.koshien-l4.name': 'へんすうで おぼえよう',
    [`${C}koshien-l4-variable.name`]: 'へんすうで おぼえよう',
    [`${C}koshien-l4-variable.task`]:
        'ゴールの ざひょうを へんすう「ゴール」に、つぎに いく マスの x・y を へんすう「x」「y」に おぼえよう。x が ゴールの x より ちいさい あいだは みぎへ、それからは したへ、1 マスずつ すすんで ゴールしよう',
    [`${C}koshien-l4-variable.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。まいターン、いまの x・y を おぼえ、どちらかに 1 を たして、その ざひょうへ いどうするよ。',
    [`${C}koshien-l4-variable.step2`]:
        'へんすうを 3 つ つくろう（ゴール・x・y）。「(ゴール) を ((ゴール) の (ざひょう)) に する」で、ゴールの ざひょうを おぼえるよ。なんども しらべなくて よく なるよ。',
    [`${C}koshien-l4-variable.step3`]:
        '「(x) を ((プレイヤー) の (xざひょう)) に する」「(y) を ((プレイヤー) の (yざひょう)) に する」で、いまの ばしょを おぼえよう。「(x) を (1) ずつ かえる」で みぎどなりに なるよ。',
    [`${C}koshien-l4-variable.step4`]:
        '「もし (x) < ((ゴール) の (xざひょう)) なら」x を 1 ずつ かえる、「でなければ」y を 1 ずつ かえる。その あと「ざひょう (x) (y) に いどうする」と「ターンを しゅうりょうする」。これを「(プレイヤー) の (ざひょう) = (ゴール)」まで くりかえそう。',
    [`${C}koshien-l4-variable.step5`]:
        'みどりのはたで うごかそう。ステージの へんすうの モニターで、x と y が ふえて いくのを みよう。ゴールしたら「できた！」',
    [`${C}koshien-l4-variable.debug1`]:
        'へんすうの モニターの あたいと、パネルの じぶんの ざひょうが ずれて いたら、へんすうを おぼえる ブロックが「まで くりかえす」の なかの さいしょに あるかを たしかめよう。',
    [`${C}koshien-l4-variable.debug2`]:
        'ゴールの まえで とまったり、とおりすぎたり したら、「<」と「=」の むきと、くらべる あいて（xざひょうか yざひょうか）を みなおそう。',

    'gui.lessons.lesson.koshien-l5.name': 'リストで みちを たどろう',
    [`${C}koshien-l5-route.name`]: 'リストで みちを たどろう',
    [`${C}koshien-l5-route.task`]:
        '「ゴールまでの さいたんけいろを リスト (さいたんけいろ) に ほぞんする」で、ゴールまでの みちを リストに いれよう。リストの 1 ばんめへ いどうして けす、を リストが からに なるまで くりかえして、ゴールしよう',
    [`${C}koshien-l5-route.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。みちを 1 かいだけ けいさんして、リストの さいしょから じゅんに たどるよ。',
    [`${C}koshien-l5-route.step2`]:
        'リスト「さいたんけいろ」を つくり、「ゴールまでの さいたんけいろを リスト (さいたんけいろ) に ほぞんする」を おそう。ステージの リストの モニターに、ざひょうが ならぶよ。1 ばんめ（さいしょ）は いま いる マス、さいご（「(さいたんけいろ) の ながさ」ばんめ）は ゴールだよ。',
    [`${C}koshien-l5-route.step3`]:
        '1 ばんめは いま いる マスなので、「(さいたんけいろ) の (1) ばんめを さくじょする」で けそう。すると、1 ばんめが となりの マスに なるよ。ヒントの えでは (0 + 1) と でるけど、1 の ことだよ。',
    [`${C}koshien-l5-route.step4`]:
        '「ざひょう ((さいたんけいろ) の (1) ばんめ) に いどうする」→「(さいたんけいろ) の (1) ばんめを さくじょする」→「ターンを しゅうりょうする」を、「(さいたんけいろ) の ながさ = 0」まで くりかえそう。',
    [`${C}koshien-l5-route.step5`]:
        'みどりのはたで うごかそう。リストの モニターの ざひょうが、1 つずつ へって いくよ。ゴールしたら「できた！」',
    [`${C}koshien-l5-route.debug1`]:
        'リストが からの ままなら、「ゴールまでの さいたんけいろを … ほぞんする」の リストの ▼ で「さいたんけいろ」を えらんで いるかを たしかめよう。',
    [`${C}koshien-l5-route.debug2`]:
        '「いどうできない ざひょうです」が でたら、1 ばんめ（いま いる マス）を けしてから いどうして いるかを、リストの モニターで みよう。',

    'gui.lessons.lesson.koshien-l6.name': 'しらべて ゴールへ',
    [`${C}koshien-l6-search.name`]: 'しらべて ゴールへ',
    [`${C}koshien-l6-search.task`]:
        'まいターン、まわりを しらべてから さいたんけいろを つくりなおし、その 2 ばんめ（となりの マス）へ いどうしよう。ほんばんの マップは さいしょは みえないので、しらべる たびに みちが かわるよ',
    [`${C}koshien-l6-search.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。「ずっと」の なかで、しらべる → けいろを つくる → いどうする → ターンを しゅうりょうする、を くりかえすよ。',
    [`${C}koshien-l6-search.step2`]:
        '「ざひょう ((プレイヤー) の (ざひょう)) ふきんの マップじょうほうを しゅとくする」で、じぶんの まわり 5×5 マスが わかるよ。「じぶん」に きりかえると、わかった マスが ふえて いくのが みえるよ。',
    [`${C}koshien-l6-search.step3`]:
        'けいろの 1 ばんめは いま いる マス、2 ばんめが となりの マスだよ。「ざひょう ((さいたんけいろ) の (2) ばんめ) に いどうする」を つかおう。ヒントの えでは (1 + 1) ばんめと でるけど、2 ばんめの こと。ブロックでは 2 と いれて よいよ。',
    [`${C}koshien-l6-search.step4`]:
        '1 ターンに できる こうどうは 2 かいまで（しらべる・いどうする）、いどうは 1 かいだけ。「ずっと」の なかに、しらべる・けいろを つくる・いどうする・ターンを しゅうりょうするを 1 つずつ いれよう。けいろを つくるのは こうどうに かぞえないよ。',
    [`${C}koshien-l6-search.step5`]:
        'みどりのはたで うごかそう。ゴールしたら「できた！」。ためしに「しらべる」を もう 1 つ たして、ログに どんな エラーが でるかも みて みよう。',
    [`${C}koshien-l6-search.debug1`]:
        'ログに「この ターンでは もう こうどうできません」が でたら、1 ターンの なかに しらべる・いどうするが 3 つ いじょう ないかを たしかめよう。「ターンを しゅうりょうする」で かいすうが もどるよ。',
    [`${C}koshien-l6-search.debug2`]:
        'ずっと おなじ マスに いる ときは、いどうの よやくの あとに「ターンを しゅうりょうする」が あるかを みよう。よやくは「ターンを しゅうりょうする」で、はじめて うごくよ。',
};

export const en = {
    'gui.lessons.course.koshien-ni-chousen.name': 'Take on Smalruby Koshien',
    'gui.lessons.course.koshien-ni-chousen.description':
        'Make an AI for Smalruby Koshien, checking it turn by turn in the practice game. Use coordinate text, variables and lists to reach the goal.',
    'gui.lessons.lesson.koshien-l0.name': 'Before you start',
    [`${R}name`]: 'Readiness check',
    [`${R}task`]:
        'Check what this course uses with 4 questions. Look at the blocks and choose how they work.\nIf you get one wrong, we suggest a challenge to try',
    [`${R}blocks-l1-repeat.question`]:
        'A stage program. When you press the 1 key, how many times does the backdrop change?',
    [`${R}blocks-l1-repeat.choice1`]: '3 times',
    [`${R}blocks-l1-repeat.choice2`]: '6 times',
    [`${R}blocks-l1-repeat.choice3`]: '2 times',
    [`${R}blocks-l1-repeat.explanation`]:
        'Inside "repeat 3", the backdrop changes 2 times. It repeats that 3 times, so it changes 6 times in all.',
    [`${R}blocks-l1-if.question`]:
        'You click the green flag and touch the cat with the mouse. What does the cat say?',
    [`${R}blocks-l1-if.choice1`]: 'Nothing',
    [`${R}blocks-l1-if.choice2`]: '"Touch me"',
    [`${R}blocks-l1-if.choice3`]: '"That tickles!"',
    [`${R}blocks-l1-if.explanation`]:
        'Inside "forever", it keeps checking whether the mouse touches the cat. When it does, the cat says "That tickles!" inside "if".',
    [`${R}blocks-l1-count.question`]: 'You click the green flag, then click the cat 3 times. What does the cat say?',
    [`${R}blocks-l1-count.choice1`]: '3',
    [`${R}blocks-l1-count.choice2`]: '1',
    [`${R}blocks-l1-count.choice3`]: '0',
    [`${R}blocks-l1-count.explanation`]:
        'The flag sets (count) to 0, and each click adds 1. After 3 clicks it is 3, so the cat says 3.',
    [`${R}blocks-l1-message-list.question`]: 'You click the green flag. What does the cat say?',
    [`${R}blocks-l1-message-list.choice1`]: '2',
    [`${R}blocks-l1-message-list.choice2`]: '0',
    [`${R}blocks-l1-message-list.choice3`]: '"Hi"',
    [`${R}blocks-l1-message-list.explanation`]:
        'It empties the list "talk" and adds 2 items. "length of talk" is the number of items, so the cat says 2.',

    'gui.lessons.lesson.koshien-l1.name': 'Connect to the game',
    [`${C}koshien-l1-connect.name`]: 'Connect to the game',
    [`${C}koshien-l1-connect.task`]:
        'Under "set the player name to (player1) and connect to the game server", attach "end the turn" and run it with the green flag.\nThe practice game panel opens and the turn goes up by 1',
    [`${C}koshien-l1-connect.step1`]:
        'Understand the task and the activity diagram. The program connects to the game and ends one turn.',
    [`${C}koshien-l1-connect.step2`]:
        'The Koshien extension is already added. To add it yourself, choose "Smalruby Koshien" from "Add Extension" at the bottom left. The Koshien AI does not run inside a sprite, so you use only the Koshien, Control, Operators, Variables and My Blocks blocks. Blocks have 3 shapes: stack blocks, round blocks (values) and hexagon blocks (conditions).',
    [`${C}koshien-l1-connect.step3`]:
        'Put "set the player name to (player1) and connect to the game server" in the code area, and attach "end the turn" under it.',
    [`${C}koshien-l1-connect.step4`]:
        'Learn to read the panel. The log shows every action and error. "All" and "Mine" switch between the real game and what your AI knows. Put the mouse on a cell to see its coordinate and what is there. In the menu "Smalruby Koshien > Practice settings", you can change the map, the rival AI and the turn interval (this challenge uses the map "meadow", the rival AI "stop" and a turn interval of 1 second).',
    [`${C}koshien-l1-connect.step5`]:
        'Click the green flag. The blocks under the connect block run, and "Turn" on the practice game panel goes from 1 to 2. Use the stop button to stop. The panel also has a green flag and a stop button.',
    [`${C}koshien-l1-connect.debug1`]:
        'If you cannot see the panel, open it from the menu "Smalruby Koshien > Practice game panel".',
    [`${C}koshien-l1-connect.debug2`]:
        'If the turn does not go up, check that "end the turn" is attached under the connect block, and look for errors in the log of the panel.',
    [`${C}koshien-l1-walk.name`]: 'Walk a fixed route',
    [`${C}koshien-l1-walk.task`]:
        'You (player1) are at 3:2 and the goal is at 8:9. Walk right to 8:2 and then down to 8:9, one cell per turn, and reach the goal.\nA coordinate is written like "x:y"',
    [`${C}koshien-l1-walk.step1`]:
        'Understand the task and the activity diagram. Line up pairs of "move" and "end the turn" until the goal.',
    [`${C}koshien-l1-walk.step2`]:
        'Find yourself and the goal on the board of the panel. Put the mouse on a cell to see "coordinate x:y". Going right adds 1 to x, and going down adds 1 to y.',
    [`${C}koshien-l1-walk.step3`]:
        '"move to coordinate (4:2)" books a move to the next cell. You move only when "end the turn" runs. You can move once per turn.',
    [`${C}koshien-l1-walk.step4`]:
        'Duplicate the pair with a right click and change the coordinate. It is 12 cells to the goal. Check the cells on the panel as you go.',
    [`${C}koshien-l1-walk.step5`]:
        'Run it with the green flag. When you reach the goal, you are done! If it stops on the way, read the last line of the log and find the coordinate where it went wrong.',
    [`${C}koshien-l1-walk.debug1`]:
        'If the log says the coordinate cannot be moved to, put the mouse on that cell and check that it is next to you and is not a wall.',
    [`${C}koshien-l1-walk.debug2`]:
        'If it moves too fast to follow, make the turn interval longer in the practice settings. "Expand" on the log makes a long log easier to read.',

    'gui.lessons.lesson.koshien-l2.name': 'Reach the goal by hand',
    [`${C}koshien-l2-by-hand.name`]: 'Reach the goal by hand',
    [`${C}koshien-l2-by-hand.task`]:
        'Click the command blocks one by one and take the player to the goal (8:9).\nEvery turn, click "look around → move → end the turn" in this order',
    [`${C}koshien-l2-by-hand.step1`]:
        'The connect block is already there. First click the green flag. Only the connect block runs, and the game waits at turn 1. Click the green flag again to start over.',
    [`${C}koshien-l2-by-hand.step2`]:
        'Put "get the map information around coordinate (0:0)" in the code area, put "(player) (coordinate)" into (0:0), and click it. Switch to "Mine" and you can see the 5×5 cells around you.',
    [`${C}koshien-l2-by-hand.step3`]:
        'Put "move to coordinate (4:2)" and click it. You do not move yet. A move is booked, and the log shows it.',
    [`${C}koshien-l2-by-hand.step4`]:
        'Click "end the turn". The player moves and the turn goes up by 1. Change the coordinate and repeat.',
    [`${C}koshien-l2-by-hand.step5`]:
        'You can do 2 actions (look around, move) per turn, and move only once. Click a third one and see what the log says. "end the turn" gives the actions back. Reach the goal and you are done!',
    [`${C}koshien-l2-by-hand.debug1`]:
        'If nothing happens when you click, click the green flag and check that the game has started on the panel.',
    [`${C}koshien-l2-by-hand.debug2`]:
        'If the log shows an error, check that you have actions left and that the cell is next to you. Put the mouse on a cell to see its coordinate.',

    'gui.lessons.lesson.koshien-l3.name': 'Coordinates are text',
    [`${C}koshien-l3-join.name`]: 'Join a coordinate',
    [`${C}koshien-l3-join.task`]:
        'Add 1 to "(player) of (x coordinate)", then join ":" and y to make the next coordinate "x:y". Go 5 cells right and 7 cells down to the goal (8:9).\nA coordinate is text, not a number',
    [`${C}koshien-l3-join.step1`]:
        'Understand the task and the activity diagram. "Repeat 5" goes right and "repeat 7" goes down; each time you make the next coordinate and move to it.',
    [`${C}koshien-l3-join.step2`]:
        '"(player) of (position)" is text like "3:2"; "(player) of (x coordinate)" is a number like 3. If you put a number straight into "join", the practice game stops, just like Ruby in the real game. Make the number text first with a "join" whose right side is empty, like "join (x coordinate) ( )" (.to_s in Ruby).',
    [`${C}koshien-l3-join.step3`]:
        'The cell to the right is "(x coordinate) + 1" made into text, joined with ":" and "y coordinate". From 3:2 it is "4:2".',
    [`${C}koshien-l3-join.step4`]:
        'Put "move to position ( )" and "end the turn" in "repeat 5". To go down, add 1 to y instead.',
    [`${C}koshien-l3-join.step5`]:
        'Click the green flag. When you reach the goal, you are done! If it stops, read the last error in the log. "join: a number (3) and text (":") cannot be joined" means you forgot to make the number text.',
    [`${C}koshien-l3-join.debug1`]:
        'If the log says the values cannot be joined, make the number in that block text with "join (number) ( )".',
    [`${C}koshien-l3-join.debug2`]:
        'If the log says the position cannot be moved to, put the mouse on the cell to check the coordinate. If it is "42" instead of "4:2", you forgot to join ":".',
    [`${C}koshien-l3-split.name`]: 'Split a coordinate',
    [`${C}koshien-l3-split.task`]:
        'In the goal coordinate "8:9", letter 1 is x and letter 3 is y. Go right until your x is the goal x, then down until your y is the goal y.\nThis way of splitting works only for one-digit coordinates',
    [`${C}koshien-l3-split.step1`]:
        'Understand the task and the activity diagram. Use two "repeat until" blocks: first go right, then go down.',
    [`${C}koshien-l3-split.step2`]:
        '"letter (1) of ((goal) of (position))" gives "8". Click the blocks to check that "length of" is 3 and that it "contains (:)".',
    [`${C}koshien-l3-split.step3`]:
        'Make your x text with "join (x coordinate) ( )" and compare it with letter 1 of the goal using "=". That is the condition of "repeat until".',
    [`${C}koshien-l3-split.step4`]:
        'Inside, move to the cell on the right and end the turn, as in the last challenge. The "repeat until" for going down compares with letter 3 (y).',
    [`${C}koshien-l3-split.step5`]:
        'Click the green flag. When you reach the goal, you are done! Watch in the panel that the player stops going right at 8:2 and turns down.',
    [`${C}koshien-l3-split.debug1`]:
        'If the player keeps going right, check the letters you compare. Click a text block to see its value in a speech bubble.',
    [`${C}koshien-l3-split.debug2`]:
        'Switch to "mine" and check that your position and the goal position match the letters you compare.',
    [`${C}koshien-l3-position.name`]: 'Use the coordinate blocks',
    [`${C}koshien-l3-position.task`]:
        'Make a coordinate with "position (x) (y)", split it with "(position) of (x coordinate)", and go to the goal as before.\nThis works for coordinates over 10 too, without counting letters',
    [`${C}koshien-l3-position.step1`]:
        'Understand the task and the activity diagram. You do the same as the last challenge, with the coordinate blocks of Koshien.',
    [`${C}koshien-l3-position.step2`]:
        '"position ((x coordinate) + 1) (y coordinate)" makes the cell on the right. You can put numbers in as they are; no need to make them text.',
    [`${C}koshien-l3-position.step3`]:
        '"((goal) of (position)) of (x coordinate)" gives the goal x as a number. It splits two-digit coordinates such as "12:3" correctly too.',
    [`${C}koshien-l3-position.step4`]:
        'Repeat until "(x coordinate) = ((goal) of (position)) of (x coordinate)" to go right. Go down the same way, comparing y.',
    [`${C}koshien-l3-position.step5`]: 'Click the green flag. When you reach the goal, you are done!',
    [`${C}koshien-l3-position.debug1`]:
        'Click a coordinate block to see the coordinate it makes in a speech bubble. Check it is the one you expect.',
    [`${C}koshien-l3-position.debug2`]:
        'If the log says the position cannot be moved to, check that x and y are not swapped.',

    'gui.lessons.lesson.koshien-l4.name': 'Remember with variables',
    [`${C}koshien-l4-variable.name`]: 'Remember with variables',
    [`${C}koshien-l4-variable.task`]:
        'Remember the goal coordinate in the variable "goal", and the x and y of the next cell in "x" and "y". While x is less than the goal x go right, then go down, one cell at a time, to the goal',
    [`${C}koshien-l4-variable.step1`]:
        'Understand the task and the activity diagram. Each turn, remember the current x and y, add 1 to one of them, and move there.',
    [`${C}koshien-l4-variable.step2`]:
        'Make 3 variables (goal, x, y). "set (goal) to ((goal) of (position))" remembers the goal coordinate, so you need not look it up again.',
    [`${C}koshien-l4-variable.step3`]:
        'Remember where you are with "set (x) to ((player) of (x coordinate))" and "set (y) to ((player) of (y coordinate))". "change (x) by (1)" gives the cell on the right.',
    [`${C}koshien-l4-variable.step4`]:
        '"if (x) < ((goal) of (x coordinate)) then" change x by 1, "else" change y by 1. Then "move to position (x) (y)" and "end the turn". Repeat this until "(player) of (position) = (goal)".',
    [`${C}koshien-l4-variable.step5`]:
        'Click the green flag. Watch x and y grow in the variable monitors on the stage. When you reach the goal, you are done!',
    [`${C}koshien-l4-variable.debug1`]:
        'If the variable monitors and your position in the panel differ, check that the blocks that remember x and y come first inside "repeat until".',
    [`${C}koshien-l4-variable.debug2`]:
        'If the player stops before the goal or goes past it, check the direction of "<" and "=" and what you compare (x or y).',

    'gui.lessons.lesson.koshien-l5.name': 'Follow the route with a list',
    [`${C}koshien-l5-route.name`]: 'Follow the route with a list',
    [`${C}koshien-l5-route.task`]:
        'Put the route to the goal in a list with "store shortest goal path to list (route)". Move to item 1 of the list and delete it, until the list is empty, to reach the goal',
    [`${C}koshien-l5-route.step1`]:
        'Understand the task and the activity diagram. Find the route only once, then follow the list from the first item.',
    [`${C}koshien-l5-route.step2`]:
        'Make the list "route" and click "store shortest goal path to list (route)". The list monitor on the stage shows the coordinates. Item 1 (the first) is where you are; the last ("length of (route)") is the goal.',
    [`${C}koshien-l5-route.step3`]:
        'Item 1 is where you are, so delete it with "delete (1) of (route)". Then item 1 is the next cell. The hint picture shows (0 + 1), which means 1.',
    [`${C}koshien-l5-route.step4`]:
        'Repeat "move to position (item (1) of (route))", "delete (1) of (route)" and "end the turn" until "length of (route) = 0".',
    [`${C}koshien-l5-route.step5`]:
        'Click the green flag. The coordinates in the list monitor go away one by one. When you reach the goal, you are done!',
    [`${C}koshien-l5-route.debug1`]:
        'If the list stays empty, check that you chose "route" in the list menu of "store shortest goal path to list".',
    [`${C}koshien-l5-route.debug2`]:
        'If the log says the position cannot be moved to, check in the list monitor that you deleted item 1 (where you are) before moving.',

    'gui.lessons.lesson.koshien-l6.name': 'Look around to the goal',
    [`${C}koshien-l6-search.name`]: 'Look around to the goal',
    [`${C}koshien-l6-search.task`]:
        'Each turn, look around, find the shortest route again, and move to its item 2 (the next cell). In the real game you cannot see the map at first, so the route changes as you look around',
    [`${C}koshien-l6-search.step1`]:
        'Understand the task and the activity diagram. Inside "forever", repeat: look around, find the route, move, end the turn.',
    [`${C}koshien-l6-search.step2`]:
        '"get map area around position ((player) of (position))" shows the 5×5 cells around you. Switch to "mine" to see the known cells grow.',
    [`${C}koshien-l6-search.step3`]:
        'Item 1 of the route is where you are and item 2 is the next cell. Use "move to position (item (2) of (route))". The hint picture shows item (1 + 1), which means item 2; in the block you can type 2.',
    [`${C}koshien-l6-search.step4`]:
        'You can act at most 2 times a turn (look around, move), and move only once. Put look around, find the route, move and end the turn in "forever", one of each. Finding the route is not an action.',
    [`${C}koshien-l6-search.step5`]:
        'Click the green flag. When you reach the goal, you are done! Try adding one more "look around" and see what error the log shows.',
    [`${C}koshien-l6-search.debug1`]:
        'If the log says you cannot act any more this turn, check that one turn does not look around or move 3 times or more. "End the turn" resets the count.',
    [`${C}koshien-l6-search.debug2`]:
        'If the player stays on the same cell, check that "end the turn" comes after the move. A move is only a reservation until "end the turn".',
};
