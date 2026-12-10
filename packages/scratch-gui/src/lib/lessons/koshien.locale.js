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
        '課題の説明と、アクティビティ図を理解しよう。ゲームにつないだら、ターンを 1 回終わらせるだけのプログラムだよ。',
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
        'かだいの せつめいと、アクティビティずを りかいしよう。ゲームに つないだら、ターンを 1 かい おわらせるだけの プログラムだよ。',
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
};
