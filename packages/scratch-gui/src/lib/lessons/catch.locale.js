// コース「キャッチゲームをつくろう」（学級活動・総合・小学 5 年生〜・書籍の第 4 章への入り口・#2798）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// ブロックの名前は日本語の UI の表示（「x座標を 10 ずつ変える」「〜まで繰り返す」「端に触れた」）にそろえる。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.catch-game-wo-tsukurou.name': 'キャッチゲームをつくろう',
    'gui.lessons.course.catch-game-wo-tsukurou.description':
        '上から落ちるリンゴを、矢印キーで動かすボウルで受けるゲームを作るよ。座標・くり返し・当たり判定・得点を使うよ。',
    'gui.lessons.lesson.catch-l1.name': 'リンゴをキャッチ',
    // 関連する教材（#2795）: 書籍の第 4 章
    'gui.lessons.material.kirakira-ruby-ch4.title': '『小学生から楽しむ きらきら Ruby プログラミング』第 4 章',
    'gui.lessons.material.kirakira-ruby-ch4.note':
        'このあと本の第 4 章で、タマを撃って、次々に現れる敵をやっつけるシューティングゲームを作れるよ',
    'gui.lessons.material.kirakira-ruby-ch4.shortTitle': '『きらきらRuby』第4章',
    'gui.lessons.material.kirakira-ruby-ch4.shortNote': 'シューティングゲームを作れるよ',

    [`${C}catch-l1-bowl.name`]: 'ボウルを左右に動かそう',
    [`${C}catch-l1-bowl.task`]:
        '右向きの矢印キーでボウルが右へ、左向きの矢印キーで左へ動くようにしよう。\nボウルを下に置くプログラムは、はじめから入っているよ',
    [`${C}catch-l1-bowl.step1`]:
        'ボウルのプログラムを見よう。緑の旗を押すと、ボウルがステージの下（y座標が -130）へ行くよ。',
    [`${C}catch-l1-bowl.step2`]: '「イベント」の「右向き矢印キーが押されたとき」をスクリプトエリアへドラッグしよう。',
    [`${C}catch-l1-bowl.step3`]:
        'その下に、「動き」の「x座標を 10 ずつ変える」をつなげよう。x座標がふえると、右へ動くよ。',
    [`${C}catch-l1-bowl.step4`]:
        'もう 1 組作って、キーを「左向き矢印」に、10 を -10 にかえよう。x座標がへると、左へ動くよ。',
    [`${C}catch-l1-bowl.step5`]: 'ステージをクリックしてから、右と左の矢印キーを押して、ボウルが動くか確かめよう。',
    [`${C}catch-l1-bowl.debug1`]:
        'キーを押しても動かないときは、ステージを一度クリックしてから押そう。キーの名前も確かめよう。',
    [`${C}catch-l1-bowl.debug2`]: '左のキーで右へ動くときは、「-10」のマイナスが付いているか見よう。',

    [`${C}catch-l1-fall.name`]: 'リンゴを落とそう',
    [`${C}catch-l1-fall.task`]:
        '緑の旗を押したら、リンゴが上から落ちて、下の端まで来たら消えるようにしよう。\n「〜まで繰り返す」を使おう',
    [`${C}catch-l1-fall.step1`]:
        'スプライトリストで、リンゴ（Apple）がえらばれているか見よう。ここからはリンゴのプログラムを作るよ。',
    [`${C}catch-l1-fall.step2`]:
        '「旗が押されたとき」の下に、「x座標を 0、y座標を 140 にする」と「表示する」をつなげよう。リンゴがステージの上に出るよ。',
    [`${C}catch-l1-fall.step3`]:
        'その下に「制御」の「〜まで繰り返す」をつなげ、条件に「調べる」の「端に触れた」を入れよう。中には「y座標を -5 ずつ変える」を入れるよ。',
    [`${C}catch-l1-fall.step4`]: '「〜まで繰り返す」の下に「隠す」をつなげよう。下の端まで来たら、リンゴが消えるよ。',
    [`${C}catch-l1-fall.step5`]: '緑の旗を押して、リンゴが落ちて消えるか確かめよう。',
    [`${C}catch-l1-fall.debug1`]:
        'リンゴがすぐに消えるときは、はじめの y座標が大きすぎて、もう端に触れているかもしれない。140 にしよう。',
    [`${C}catch-l1-fall.debug2`]:
        'リンゴが消えたまま出てこないときは、「表示する」が「〜まで繰り返す」の上にあるか見よう。',
    [`${C}catch-l1-fall.quiz.question`]: '「端に触れたまで繰り返す」は、いつくり返しをやめる？',
    [`${C}catch-l1-fall.quiz.choice1`]: '10 回くり返したとき',
    [`${C}catch-l1-fall.quiz.choice2`]: 'リンゴがステージの端に触れたとき',
    [`${C}catch-l1-fall.quiz.choice3`]: 'ずっとやめない',
    [`${C}catch-l1-fall.quiz.explanation`]:
        '「〜まで繰り返す」は、条件が「はい」になるまでくり返すよ。リンゴが下の端に触れたら、くり返しをやめて「隠す」に進むね。',

    [`${C}catch-l1-catch.name`]: 'キャッチしよう',
    [`${C}catch-l1-catch.task`]:
        '落ちているリンゴがボウルに触れたら、「キャッチ！」と言って消えるようにしよう。\n矢印キーでボウルを動かして、リンゴを受けよう',
    [`${C}catch-l1-catch.step1`]:
        '「制御」の「もし〜なら」を「〜まで繰り返す」の中の「y座標を -5 ずつ変える」の下に入れよう。条件は「Bowl に触れた」、中は「キャッチ！と 1 秒言う」と「隠す」だよ。',
    [`${C}catch-l1-catch.step2`]:
        'できあがりはこの形。落ちるたびに、ボウルに触れたかを調べるよ。これが「当たり判定」だよ。',
    [`${C}catch-l1-catch.step3`]:
        '緑の旗を押して、矢印キーでボウルを動かし、リンゴを受けよう。「キャッチ！」と言うかな？',
    [`${C}catch-l1-catch.debug1`]:
        'ボウルに触れても言わないときは、「もし」が「〜まで繰り返す」の中にあるか見よう。外にあると 1 回しか調べないよ。',
    [`${C}catch-l1-catch.debug2`]: '「触れた」の ▼ で、「Bowl」がえらばれているか見よう。',
    [`${C}catch-l1-catch.quiz.question`]: 'ボウルに触れたかを、落ちるたびに調べるには、「もし」をどこに入れる？',
    [`${C}catch-l1-catch.quiz.choice1`]: '「〜まで繰り返す」の中',
    [`${C}catch-l1-catch.quiz.choice2`]: '「〜まで繰り返す」の下',
    [`${C}catch-l1-catch.quiz.choice3`]: '「旗が押されたとき」のすぐ下',
    [`${C}catch-l1-catch.quiz.explanation`]:
        'くり返しの中に入れると、少し落ちるたびに調べるよ。くり返しの外だと、1 回しか調べないね。',

    [`${C}catch-l1-score.name`]: '点数をつけよう',
    [`${C}catch-l1-score.task`]:
        'キャッチしたら変数「得点」を 1 ふやし、リンゴがまた上から落ちてくるようにしよう。\n落ちてくる場所（x座標）は、乱数で毎回かえよう。3 点取れるかな？',
    [`${C}catch-l1-score.step1`]:
        '「変数」で「得点」という変数を作ろう。「もし」の中の「キャッチ！と 1 秒言う」を、「得点を 1 ずつ変える」にかえよう（言っているあいだは、リンゴが止まってしまうよ）。',
    [`${C}catch-l1-score.step2`]:
        '「x座標を 0、y座標を 140 にする」の 0 に、「演算」の「-200 から 200 までの乱数」を入れよう。毎回ちがう場所から落ちるよ。',
    [`${C}catch-l1-score.step3`]:
        '旗のすぐ下で得点を 0 にし、「x座標を〜にする」から最後の「隠す」までを「ずっと」で囲もう。リンゴが何度も落ちてくるよ。',
    [`${C}catch-l1-score.step4`]: '緑の旗を押して、3 点取ろう。ステージの「得点」の数がふえるかな？',
    [`${C}catch-l1-score.debug1`]: '得点がふえないときは、「得点を 1 ずつ変える」が「もし」の中にあるか見よう。',
    [`${C}catch-l1-score.debug2`]:
        '一度しか落ちてこないときは、「ずっと」が「x座標を〜にする」から「隠す」までを囲んでいるか見よう。',

    [`${C}catch-l1-clone.name`]: 'たくさん落とそう',
    [`${C}catch-l1-clone.task`]:
        'もとのリンゴは隠れて、1 秒ごとに自分のクローン（分身）を作ろう。\nクローンが上から落ちて、下の端で消えるようにしよう',
    [`${C}catch-l1-clone.step1`]:
        '旗のスクリプトを、得点を 0 にして「隠す」、そのあと「ずっと」の中で「自分自身のクローンを作る」と「1 秒待つ」にしよう。',
    [`${C}catch-l1-clone.step2`]:
        '落ちるプログラムは「クローンされたとき」の下へ動かし、最後に「このクローンを削除する」をつなげよう。クローンが 1 つずつ落ちて消えるよ。',
    [`${C}catch-l1-clone.step3`]: '緑の旗を押して、リンゴがいくつも落ちてくるか確かめよう。何点取れるかな？',
    [`${C}catch-l1-clone.debug1`]:
        'リンゴが 1 つも見えないときは、「クローンされたとき」の下に「表示する」があるか見よう。',
    [`${C}catch-l1-clone.debug2`]:
        'だんだん重くなるときは、「このクローンを削除する」がいちばん下にあるか見よう。消さないとクローンがたまっていくよ。',
};

export const jaHira = {
    'gui.lessons.course.catch-game-wo-tsukurou.name': 'キャッチゲームを つくろう',
    'gui.lessons.course.catch-game-wo-tsukurou.description':
        'うえから おちる リンゴを、やじるしキーで うごかす ボウルで うける ゲームを つくるよ。ざひょう・くりかえし・あたりはんてい・とくてんを つかうよ。',
    'gui.lessons.lesson.catch-l1.name': 'リンゴを キャッチ',
    'gui.lessons.material.kirakira-ruby-ch4.title':
        '『しょうがくせいから たのしむ きらきら Ruby プログラミング』だい 4 しょう',
    'gui.lessons.material.kirakira-ruby-ch4.note':
        'この あと ほんの だい 4 しょうで、タマを うって、つぎつぎに あらわれる てきを やっつける シューティングゲームを つくれるよ',
    'gui.lessons.material.kirakira-ruby-ch4.shortTitle': '『きらきらRuby』だい4しょう',
    'gui.lessons.material.kirakira-ruby-ch4.shortNote': 'シューティングゲームを つくれるよ',

    [`${C}catch-l1-bowl.name`]: 'ボウルを さゆうに うごかそう',
    [`${C}catch-l1-bowl.task`]:
        'みぎむきの やじるしキーで ボウルが みぎへ、ひだりむきの やじるしキーで ひだりへ うごくように しよう。\nボウルを したに おく プログラムは、はじめから はいって いるよ',
    [`${C}catch-l1-bowl.step1`]:
        'ボウルの プログラムを みよう。みどりの はたを おすと、ボウルが ステージの した（yざひょうが -130）へ いくよ。',
    [`${C}catch-l1-bowl.step2`]:
        '「イベント」の「みぎむきやじるしキーが おされたとき」を スクリプトエリアへ ドラッグしよう。',
    [`${C}catch-l1-bowl.step3`]:
        'その したに、「うごき」の「xざひょうを 10 ずつ かえる」を つなげよう。xざひょうが ふえると、みぎへ うごくよ。',
    [`${C}catch-l1-bowl.step4`]:
        'もう 1 くみ つくって、キーを「ひだりむきやじるし」に、10 を -10 に かえよう。xざひょうが へると、ひだりへ うごくよ。',
    [`${C}catch-l1-bowl.step5`]:
        'ステージを クリックしてから、みぎと ひだりの やじるしキーを おして、ボウルが うごくか たしかめよう。',
    [`${C}catch-l1-bowl.debug1`]:
        'キーを おしても うごかない ときは、ステージを いちど クリックしてから おそう。キーの なまえも たしかめよう。',
    [`${C}catch-l1-bowl.debug2`]: 'ひだりの キーで みぎへ うごく ときは、「-10」の マイナスが ついて いるか みよう。',

    [`${C}catch-l1-fall.name`]: 'リンゴを おとそう',
    [`${C}catch-l1-fall.task`]:
        'みどりの はたを おしたら、リンゴが うえから おちて、したの はしまで きたら きえるように しよう。\n「〜まで くりかえす」を つかおう',
    [`${C}catch-l1-fall.step1`]:
        'スプライトリストで、リンゴ（Apple）が えらばれて いるか みよう。ここからは リンゴの プログラムを つくるよ。',
    [`${C}catch-l1-fall.step2`]:
        '「はたが おされたとき」の したに、「xざひょうを 0、yざひょうを 140 に する」と「ひょうじする」を つなげよう。リンゴが ステージの うえに でるよ。',
    [`${C}catch-l1-fall.step3`]:
        'その したに「せいぎょ」の「〜まで くりかえす」を つなげ、じょうけんに「しらべる」の「はしに ふれた」を いれよう。なかには「yざひょうを -5 ずつ かえる」を いれるよ。',
    [`${C}catch-l1-fall.step4`]:
        '「〜まで くりかえす」の したに「かくす」を つなげよう。したの はしまで きたら、リンゴが きえるよ。',
    [`${C}catch-l1-fall.step5`]: 'みどりの はたを おして、リンゴが おちて きえるか たしかめよう。',
    [`${C}catch-l1-fall.debug1`]:
        'リンゴが すぐに きえる ときは、はじめの yざひょうが おおきすぎて、もう はしに ふれて いるかも しれない。140 に しよう。',
    [`${C}catch-l1-fall.debug2`]:
        'リンゴが きえた まま でて こない ときは、「ひょうじする」が「〜まで くりかえす」の うえに あるか みよう。',
    [`${C}catch-l1-fall.quiz.question`]: '「はしに ふれたまで くりかえす」は、いつ くりかえしを やめる？',
    [`${C}catch-l1-fall.quiz.choice1`]: '10 かい くりかえした とき',
    [`${C}catch-l1-fall.quiz.choice2`]: 'リンゴが ステージの はしに ふれた とき',
    [`${C}catch-l1-fall.quiz.choice3`]: 'ずっと やめない',
    [`${C}catch-l1-fall.quiz.explanation`]:
        '「〜まで くりかえす」は、じょうけんが「はい」に なるまで くりかえすよ。リンゴが したの はしに ふれたら、くりかえしを やめて「かくす」に すすむね。',

    [`${C}catch-l1-catch.name`]: 'キャッチしよう',
    [`${C}catch-l1-catch.task`]:
        'おちて いる リンゴが ボウルに ふれたら、「キャッチ！」と いって きえるように しよう。\nやじるしキーで ボウルを うごかして、リンゴを うけよう',
    [`${C}catch-l1-catch.step1`]:
        '「せいぎょ」の「もし〜なら」を「〜まで くりかえす」の なかの「yざひょうを -5 ずつ かえる」の したに いれよう。じょうけんは「Bowl に ふれた」、なかは「キャッチ！と 1 びょう いう」と「かくす」だよ。',
    [`${C}catch-l1-catch.step2`]:
        'できあがりは この かたち。おちる たびに、ボウルに ふれたかを しらべるよ。これが「あたりはんてい」だよ。',
    [`${C}catch-l1-catch.step3`]:
        'みどりの はたを おして、やじるしキーで ボウルを うごかし、リンゴを うけよう。「キャッチ！」と いうかな？',
    [`${C}catch-l1-catch.debug1`]:
        'ボウルに ふれても いわない ときは、「もし」が「〜まで くりかえす」の なかに あるか みよう。そとに あると 1 かいしか しらべないよ。',
    [`${C}catch-l1-catch.debug2`]: '「ふれた」の ▼ で、「Bowl」が えらばれて いるか みよう。',
    [`${C}catch-l1-catch.quiz.question`]:
        'ボウルに ふれたかを、おちる たびに しらべるには、「もし」を どこに いれる？',
    [`${C}catch-l1-catch.quiz.choice1`]: '「〜まで くりかえす」の なか',
    [`${C}catch-l1-catch.quiz.choice2`]: '「〜まで くりかえす」の した',
    [`${C}catch-l1-catch.quiz.choice3`]: '「はたが おされたとき」の すぐ した',
    [`${C}catch-l1-catch.quiz.explanation`]:
        'くりかえしの なかに いれると、すこし おちる たびに しらべるよ。くりかえしの そとだと、1 かいしか しらべないね。',

    [`${C}catch-l1-score.name`]: 'てんすうを つけよう',
    [`${C}catch-l1-score.task`]:
        'キャッチしたら へんすう「とくてん」を 1 ふやし、リンゴが また うえから おちて くるように しよう。\nおちて くる ばしょ（xざひょう）は、らんすうで まいかい かえよう。3 てん とれるかな？',
    [`${C}catch-l1-score.step1`]:
        '「へんすう」で「とくてん」という へんすうを つくろう。「もし」の なかの「キャッチ！と 1 びょう いう」を、「とくてんを 1 ずつ かえる」に かえよう（いって いる あいだは、リンゴが とまって しまうよ）。',
    [`${C}catch-l1-score.step2`]:
        '「xざひょうを 0、yざひょうを 140 に する」の 0 に、「えんざん」の「-200 から 200 までの らんすう」を いれよう。まいかい ちがう ばしょから おちるよ。',
    [`${C}catch-l1-score.step3`]:
        'はたの すぐ したで とくてんを 0 に し、「xざひょうを〜に する」から さいごの「かくす」までを「ずっと」で かこもう。リンゴが なんども おちて くるよ。',
    [`${C}catch-l1-score.step4`]:
        'みどりの はたを おして、3 てん とろう。ステージの「とくてん」の かずが ふえるかな？',
    [`${C}catch-l1-score.debug1`]:
        'とくてんが ふえない ときは、「とくてんを 1 ずつ かえる」が「もし」の なかに あるか みよう。',
    [`${C}catch-l1-score.debug2`]:
        'いちどしか おちて こない ときは、「ずっと」が「xざひょうを〜に する」から「かくす」までを かこんで いるか みよう。',

    [`${C}catch-l1-clone.name`]: 'たくさん おとそう',
    [`${C}catch-l1-clone.task`]:
        'もとの リンゴは かくれて、1 びょう ごとに じぶんの クローン（ぶんしん）を つくろう。\nクローンが うえから おちて、したの はしで きえるように しよう',
    [`${C}catch-l1-clone.step1`]:
        'はたの スクリプトを、とくてんを 0 に して「かくす」、その あと「ずっと」の なかで「じぶんじしんの クローンを つくる」と「1 びょう まつ」に しよう。',
    [`${C}catch-l1-clone.step2`]:
        'おちる プログラムは「クローンされたとき」の したへ うごかし、さいごに「この クローンを さくじょする」を つなげよう。クローンが 1 つずつ おちて きえるよ。',
    [`${C}catch-l1-clone.step3`]:
        'みどりの はたを おして、リンゴが いくつも おちて くるか たしかめよう。なんてん とれるかな？',
    [`${C}catch-l1-clone.debug1`]:
        'リンゴが 1 つも みえない ときは、「クローンされたとき」の したに「ひょうじする」が あるか みよう。',
    [`${C}catch-l1-clone.debug2`]:
        'だんだん おもく なる ときは、「この クローンを さくじょする」が いちばん したに あるか みよう。けさないと クローンが たまって いくよ。',
};

export const en = {
    'gui.lessons.course.catch-game-wo-tsukurou.name': 'Make a Catch Game',
    'gui.lessons.course.catch-game-wo-tsukurou.description':
        'Make a game where you catch falling apples with a bowl moved by the arrow keys. Use coordinates, loops, collision checks and a score.',
    'gui.lessons.lesson.catch-l1.name': 'Catch the Apple',
    'gui.lessons.material.kirakira-ruby-ch4.title': 'The book "Kirakira Ruby Programming", Chapter 4',
    'gui.lessons.material.kirakira-ruby-ch4.note':
        'Next, in Chapter 4 of the book, you can make a shooting game where you shoot down enemies one after another',
    'gui.lessons.material.kirakira-ruby-ch4.shortTitle': '"Kirakira Ruby", Ch. 4',
    'gui.lessons.material.kirakira-ruby-ch4.shortNote': 'Make a shooting game',

    [`${C}catch-l1-bowl.name`]: 'Move the Bowl Left and Right',
    [`${C}catch-l1-bowl.task`]:
        'Make the bowl move right with the right arrow key and left with the left arrow key.\nThe program that puts the bowl at the bottom is already there',
    [`${C}catch-l1-bowl.step1`]:
        'Look at the program of the bowl. When you click the green flag, the bowl goes to the bottom of the stage (y is -130).',
    [`${C}catch-l1-bowl.step2`]: 'Drag "when right arrow key pressed" from Events to the Code Area.',
    [`${C}catch-l1-bowl.step3`]:
        'Under it, snap "change x by 10" from Motion. When x gets bigger, the bowl moves right.',
    [`${C}catch-l1-bowl.step4`]:
        'Make one more pair, and change the key to "left arrow" and 10 to -10. When x gets smaller, the bowl moves left.',
    [`${C}catch-l1-bowl.step5`]:
        'Click the stage, then press the right and left arrow keys to check that the bowl moves.',
    [`${C}catch-l1-bowl.debug1`]:
        'If nothing moves when you press a key, click the stage once and press it again. Check the name of the key too.',
    [`${C}catch-l1-bowl.debug2`]: 'If the left key moves the bowl right, check the minus of "-10".',

    [`${C}catch-l1-fall.name`]: 'Drop the Apple',
    [`${C}catch-l1-fall.task`]:
        'When the green flag is clicked, make the apple fall from the top and disappear when it reaches the bottom edge.\nUse "repeat until"',
    [`${C}catch-l1-fall.step1`]:
        'Check that the apple (Apple) is selected in the Sprite List. From here, you make the program of the apple.',
    [`${C}catch-l1-fall.step2`]:
        'Under "when flag clicked", snap "go to x: 0 y: 140" and "show". The apple appears at the top of the stage.',
    [`${C}catch-l1-fall.step3`]:
        'Under them, snap "repeat until" from Control and put "touching edge?" from Sensing in the condition. Put "change y by -5" inside.',
    [`${C}catch-l1-fall.step4`]:
        'Snap "hide" under "repeat until". When the apple reaches the bottom edge, it disappears.',
    [`${C}catch-l1-fall.step5`]: 'Click the green flag and check that the apple falls and disappears.',
    [`${C}catch-l1-fall.debug1`]:
        'If the apple disappears at once, the starting y may be too big and it already touches the edge. Make it 140.',
    [`${C}catch-l1-fall.debug2`]: 'If the apple stays hidden, check that "show" is above "repeat until".',
    [`${C}catch-l1-fall.quiz.question`]: 'When does "repeat until touching edge?" stop repeating?',
    [`${C}catch-l1-fall.quiz.choice1`]: 'After repeating 10 times',
    [`${C}catch-l1-fall.quiz.choice2`]: 'When the apple touches the edge of the stage',
    [`${C}catch-l1-fall.quiz.choice3`]: 'It never stops',
    [`${C}catch-l1-fall.quiz.explanation`]:
        '"repeat until" repeats until the condition becomes true. When the apple touches the bottom edge, it stops and goes on to "hide".',

    [`${C}catch-l1-catch.name`]: 'Catch It',
    [`${C}catch-l1-catch.task`]:
        'When the falling apple touches the bowl, make it say "Caught!" and disappear.\nMove the bowl with the arrow keys to catch the apple',
    [`${C}catch-l1-catch.step1`]:
        'Put "if then" from Control under "change y by -5" inside "repeat until". The condition is "touching Bowl?", and inside are "say Caught! for 1 seconds" and "hide".',
    [`${C}catch-l1-catch.step2`]:
        'It looks like this. Each time the apple falls a little, it checks if it touches the bowl. This is a "collision check".',
    [`${C}catch-l1-catch.step3`]:
        'Click the green flag, move the bowl with the arrow keys and catch the apple. Does it say "Caught!"?',
    [`${C}catch-l1-catch.debug1`]:
        'If it says nothing when it touches the bowl, check that "if" is inside "repeat until". Outside, it checks only once.',
    [`${C}catch-l1-catch.debug2`]: 'Check that "Bowl" is chosen in the ▼ of "touching".',
    [`${C}catch-l1-catch.quiz.question`]:
        'To check if the apple touches the bowl each time it falls, where do you put "if"?',
    [`${C}catch-l1-catch.quiz.choice1`]: 'Inside "repeat until"',
    [`${C}catch-l1-catch.quiz.choice2`]: 'Under "repeat until"',
    [`${C}catch-l1-catch.quiz.choice3`]: 'Right under "when flag clicked"',
    [`${C}catch-l1-catch.quiz.explanation`]:
        'Inside the loop, it checks each time the apple falls a little. Outside the loop, it checks only once.',

    [`${C}catch-l1-score.name`]: 'Keep the Score',
    [`${C}catch-l1-score.task`]:
        'When you catch the apple, add 1 to the variable "score" and make the apple fall from the top again.\nChange where it falls (x) each time with a random number. Can you get 3 points?',
    [`${C}catch-l1-score.step1`]:
        'Make a variable "score" in Variables. Change "say Caught! for 1 seconds" in "if" to "change score by 1" (while it is saying, the apple stops).',
    [`${C}catch-l1-score.step2`]:
        'Put "pick random -200 to 200" from Operators in the 0 of "go to x: 0 y: 140". The apple falls from a different place each time.',
    [`${C}catch-l1-score.step3`]:
        'Set the score to 0 right under the flag, and put "forever" around the blocks from "go to x: y:" to the last "hide". The apple falls again and again.',
    [`${C}catch-l1-score.step4`]: 'Click the green flag and get 3 points. Does the "score" on the stage go up?',
    [`${C}catch-l1-score.debug1`]: 'If the score does not go up, check that "change score by 1" is inside "if".',
    [`${C}catch-l1-score.debug2`]:
        'If the apple falls only once, check that "forever" is around the blocks from "go to x: y:" to "hide".',

    [`${C}catch-l1-clone.name`]: 'Drop Many Apples',
    [`${C}catch-l1-clone.task`]:
        'Hide the original apple and make a clone (a copy) of itself every second.\nMake each clone fall from the top and disappear at the bottom edge',
    [`${C}catch-l1-clone.step1`]:
        'Make the flag script set the score to 0 and "hide", then in "forever", "create clone of myself" and "wait 1 seconds".',
    [`${C}catch-l1-clone.step2`]:
        'Move the falling program under "when I start as a clone", and snap "delete this clone" at the end. Each clone falls and disappears.',
    [`${C}catch-l1-clone.step3`]:
        'Click the green flag and check that many apples fall. How many points can you get?',
    [`${C}catch-l1-clone.debug1`]:
        'If you cannot see any apples, check that "show" is under "when I start as a clone".',
    [`${C}catch-l1-clone.debug2`]:
        'If it gets slower and slower, check that "delete this clone" is at the very end. Clones pile up if you do not delete them.',
};
