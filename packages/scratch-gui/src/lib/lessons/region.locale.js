// コース「ちほうクイズをつくろう」（社会・小学 4 年・書籍の第 3 章への入り口・#2797）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 地方の名前は社会の教科書の 8 地方区分にそろえる。ブロックの名前は日本語の UI の表示
// （「聞いて待つ」「答え」「もし〜なら でなければ」「(変数) を 1 ずつ変える」「(1) 番目」）にそろえる。
// 答えはひらがなで入力する（ja も。かな入力なら変換しなくてよい）。県の名前・答え・セリフは courses.js の REGION_WORDS と同じ。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.chihou-quiz-wo-tsukurou.name': 'ちほうクイズをつくろう',
    'gui.lessons.course.chihou-quiz-wo-tsukurou.description':
        '県の名前から地方を当てるクイズを作り、変数で点数をつけ、リストに入れた問題を順番に出すよ。',
    'gui.lessons.lesson.region-l1.name': '県と地方のクイズ',
    'gui.lessons.material.kirakira-ruby-ch3.title': '『小学生から楽しむ きらきら Ruby プログラミング』第 3 章',
    'gui.lessons.material.kirakira-ruby-ch3.note': 'このあと本の第 3 章で、なぞなぞゲームや町の紹介マップを作れるよ',
    'gui.lessons.material.kirakira-ruby-ch3.shortTitle': '『きらきらRuby』第3章',
    'gui.lessons.material.kirakira-ruby-ch3.shortNote': 'なぞなぞゲームを作れるよ',

    [`${C}region-l1-ask.name`]: 'ちほうクイズを出そう',
    [`${C}region-l1-ask.task`]:
        '緑の旗を押したら「鳥取県は何地方？」と聞こう。\n答えが「ちゅうごく」なら「せいかい！」、ちがえば「ざんねん！ ちゅうごく地方だよ」と言おう。\n答えは、ひらがなで入力しよう',
    [`${C}region-l1-ask.step1`]:
        '「旗が押されたとき」の下に、水色の「調べる」の「鳥取県は何地方？と聞いて待つ」をつなげよう。',
    [`${C}region-l1-ask.step2`]:
        'その下に「制御」の「もし〜なら でなければ」をつなげ、上に「せいかい！と 2 秒言う」、下に「ざんねん！ ちゅうごく地方だよと 2 秒言う」を入れよう。',
    [`${C}region-l1-ask.step3`]:
        '「演算」の「( ) = (50)」を「もし」の穴に入れ、左に「調べる」の「答え」、右に「ちゅうごく」と入れよう。',
    [`${C}region-l1-ask.step4`]:
        '緑の旗を押して、「ちゅうごく」と答えてみよう。もう一度押して、ちがう地方を答えてみよう。2 つとも試すと、できるよ。',
    [`${C}region-l1-ask.debug1`]:
        '正しく答えたのに「ざんねん」と言うときは、「=」の右の文字と入力した文字が同じか見よう。「ちゅうごくちほう」と入力すると、「ちゅうごく」とはちがう答えになるよ。',
    [`${C}region-l1-ask.debug2`]: '何も聞かれないときは、「聞いて待つ」が旗のブロックの下につながっているか見よう。',
    [`${C}region-l1-ask.quiz.question`]: '「もし〜なら でなければ」は、何をするブロック？',
    [`${C}region-l1-ask.quiz.choice1`]: '同じことを何回もくり返す',
    [`${C}region-l1-ask.quiz.choice2`]: '条件に合うかどうかで、することを分ける',
    [`${C}region-l1-ask.quiz.choice3`]: '答えを入力するまで待つ',
    [`${C}region-l1-ask.quiz.explanation`]:
        '「答え = ちゅうごく」に合えば上の「せいかい！」、合わなければ下の「ざんねん！」だけを言うよ。',

    [`${C}region-l1-score.name`]: '3 問出して点数をつけよう',
    [`${C}region-l1-score.task`]:
        '変数「得点」を作ろう。緑の旗で得点を 0 にして、3 つの問題を順に出そう。\n鳥取県は「ちゅうごく」、宮城県は「とうほく」、香川県は「しこく」。\nあっていたら得点を 1 ふやし、最後に得点を言おう',
    [`${C}region-l1-score.step1`]: '「変数」の「変数を作る」で、「得点」という変数を作ろう。',
    [`${C}region-l1-score.step2`]:
        '「旗が押されたとき」の下に「得点を 0 にする」をつなげよう。その下に「鳥取県は何地方？と聞いて待つ」と「もし〜なら」をつなげ、答えが「ちゅうごく」なら「得点を 1 ずつ変える」ようにしよう。',
    [`${C}region-l1-score.step3`]:
        '同じように、宮城県（とうほく）と香川県（しこく）の問題もつなげよう。右クリックの「複製」を使うと速いよ。聞く文字と、比べる文字をかえよう。',
    [`${C}region-l1-score.step4`]: 'いちばん下に「(得点) と 2 秒言う」をつなげよう。',
    [`${C}region-l1-score.step5`]: '緑の旗を押して、3 問に答えよう。最後に言った点数は、あっていた数と同じかな？',
    [`${C}region-l1-score.debug1`]:
        '点数がふえないときは、「得点を 1 ずつ変える」が「もし」の中に入っているか、比べる文字が答えと同じか見よう。',
    [`${C}region-l1-score.debug2`]:
        'もう一度遊ぶと点数がふえすぎるときは、旗のすぐ下で「得点を 0 にする」をしているか見よう。',

    [`${C}region-l1-list.name`]: 'リストから順番に出そう',
    [`${C}region-l1-list.task`]:
        'リスト「県名」に鳥取・宮城・香川、リスト「地方」にちゅうごく・とうほく・しこくを入れよう。\n変数「番号」を 1 から 1 ずつふやして、「(番号) 番目」の県を聞き、同じ番目の地方と比べよう。\n3 回くり返して、全部の問題を出そう',
    [`${C}region-l1-list.step1`]:
        '「変数」の「リストを作る」で「県名」と「地方」の 2 つのリストを作ろう。「変数を作る」で「番号」という変数も作ろう。',
    [`${C}region-l1-list.step2`]:
        '「旗が押されたとき」の下で、2 つのリストを「のすべてを削除する」で空にしてから、「(なにか) を (県名) に追加する」で 3 つずつ入れよう。県名と地方は、同じ順番に入れるよ。',
    [`${C}region-l1-list.step3`]:
        'その下に「番号を 1 にする」と「3 回繰り返す」をつなげよう。中で「(県名) の (番号) 番目」と「県は何地方？」を「演算」の「( ) と ( )」でつないで、聞いて待とう。',
    [`${C}region-l1-list.step4`]:
        '答えと「(地方) の (番号) 番目」を「=」で比べて、「せいかい！」か答えを言おう。くり返しの最後で「番号を 1 ずつ変える」と、次の問題になるよ。',
    [`${C}region-l1-list.step5`]: '緑の旗を押して、3 つの問題が順番に出るか確かめよう。',
    [`${C}region-l1-list.debug1`]:
        '同じ問題ばかり出るときは、くり返しの中で「番号を 1 ずつ変える」をしているか見よう。',
    [`${C}region-l1-list.debug2`]:
        '答えが合っているのに「せいかい」にならないときは、ステージのリストを見て、県名と地方が同じ順番に入っているか確かめよう。',
    [`${C}region-l1-list.quiz.question`]: 'リストを使うと、問題をふやすときにどこを直せばいい？',
    [`${C}region-l1-list.quiz.choice1`]: '「聞いて待つ」のブロックを、問題の数だけふやす',
    [`${C}region-l1-list.quiz.choice2`]: '「もし〜なら」を、問題の数だけふやす',
    [`${C}region-l1-list.quiz.choice3`]: 'リストに県名と地方を足し、くり返す回数をふやす',
    [`${C}region-l1-list.quiz.explanation`]:
        '問題を出す手順は同じなので、リストの中身とくり返す回数をかえるだけで、問題をいくつでもふやせるよ。',

    [`${C}region-l1-weak.name`]: 'にがてをおぼえよう',
    [`${C}region-l1-weak.task`]:
        'まちがえた県を、リスト「にがて」にためよう。\n全部の問題が終わったら「にがて: 」と「にがて」のリストをつないで言い、おさらいしよう',
    [`${C}region-l1-weak.step1`]:
        '「リストを作る」で「にがて」というリストを作り、旗のすぐ下で「にがてのすべてを削除する」をして空にしよう。',
    [`${C}region-l1-weak.step2`]:
        '「でなければ」の中（まちがえたとき）に、「((県名) の (番号) 番目) を (にがて) に追加する」を入れよう。',
    [`${C}region-l1-weak.step3`]:
        'くり返しの下に、「(にがて: ) と (にがて)」を 2 秒言う、をつなげよう。「にがて」のリストのブロックは、中身を全部つないだ文字になるよ。',
    [`${C}region-l1-weak.step4`]: '緑の旗を押して、わざと 1 つまちがえてみよう。まちがえた県を言うかな？',
    [`${C}region-l1-weak.debug1`]: '前に遊んだときの県まで言うときは、旗のすぐ下で「にがて」を空にしているか見よう。',
    [`${C}region-l1-weak.debug2`]:
        '正しく答えた県まで「にがて」に入るときは、「追加する」が「でなければ」の中にあるか見よう。',

    [`${C}region-l1-intro.name`]: 'ふるさとを紹介しよう',
    [`${C}region-l1-intro.task`]:
        'スプライトを 1 つ足して、住んでいる町を紹介しよう。\nそのスプライトを押したら、ちがう紹介の文を 3 つ、順番に言うようにしよう',
    [`${C}region-l1-intro.step1`]:
        'スプライトペインの「スプライトを選ぶ」から、町を表すスプライト（建物など）を 1 つ足そう。',
    [`${C}region-l1-intro.step2`]:
        '足したスプライトに、「このスプライトが押されたとき」と「( ) と 2 秒言う」を 3 つつなげよう。町の自慢や、とれるもの・お祭りなどを書こう。住所や自分の名前は書かないでね。',
    [`${C}region-l1-intro.step3`]: 'スプライトペインでネコをえらぼう。遊ぶ人への案内を、ネコに言わせるよ。',
    [`${C}region-l1-intro.step4`]:
        'ネコに、「旗が押されたとき」と「町の 建物を おしてね と 2 秒言う」をつなげよう。案内は、なくてもできたになるよ。',
    [`${C}region-l1-intro.step5`]: 'ステージの足したスプライトを押して、紹介の文が 3 つ順番に出るか確かめよう。',
    [`${C}region-l1-intro.debug1`]:
        '押しても何も言わないときは、プログラムを、ネコではなく足したスプライトに作ったか見よう。',
    [`${C}region-l1-intro.debug2`]: '3 つの文は、ちがう文にしよう。同じ文だと、できたにならないよ。',
};

export const jaHira = {
    'gui.lessons.course.chihou-quiz-wo-tsukurou.name': 'ちほうクイズを つくろう',
    'gui.lessons.course.chihou-quiz-wo-tsukurou.description':
        'けんの なまえから ちほうを あてる クイズを つくり、へんすうで てんすうを つけ、リストに いれた もんだいを じゅんばんに だすよ。',
    'gui.lessons.lesson.region-l1.name': 'けんと ちほうの クイズ',
    'gui.lessons.material.kirakira-ruby-ch3.title':
        '『しょうがくせいから たのしむ きらきら Ruby プログラミング』だい 3 しょう',
    'gui.lessons.material.kirakira-ruby-ch3.note':
        'この あと ほんの だい 3 しょうで、なぞなぞゲームや まちの しょうかいマップを つくれるよ',
    'gui.lessons.material.kirakira-ruby-ch3.shortTitle': '『きらきらRuby』だい3しょう',
    'gui.lessons.material.kirakira-ruby-ch3.shortNote': 'なぞなぞゲームを つくれるよ',

    [`${C}region-l1-ask.name`]: 'ちほうクイズを だそう',
    [`${C}region-l1-ask.task`]:
        'みどりの はたを おしたら「とっとりけんは なにちほう？」と きこう。\nこたえが「ちゅうごく」なら「せいかい！」、ちがえば「ざんねん！ ちゅうごくちほうだよ」と いおう。\nこたえは、ひらがなで にゅうりょくしよう',
    [`${C}region-l1-ask.step1`]:
        '「はたが おされたとき」の したに、みずいろの「しらべる」の「とっとりけんは なにちほう？と きいて まつ」を つなげよう。',
    [`${C}region-l1-ask.step2`]:
        'その したに「せいぎょ」の「もし〜なら でなければ」を つなげ、うえに「せいかい！と 2 びょう いう」、したに「ざんねん！ ちゅうごくちほうだよと 2 びょう いう」を いれよう。',
    [`${C}region-l1-ask.step3`]:
        '「えんざん」の「( ) = (50)」を「もし」の あなに いれ、ひだりに「しらべる」の「こたえ」、みぎに「ちゅうごく」と いれよう。',
    [`${C}region-l1-ask.step4`]:
        'みどりの はたを おして、「ちゅうごく」と こたえて みよう。もう いちど おして、ちがう ちほうを こたえて みよう。2 つとも ためすと、できるよ。',
    [`${C}region-l1-ask.debug1`]:
        'ただしく こたえたのに「ざんねん」と いう ときは、「=」の みぎの もじと にゅうりょくした もじが おなじか みよう。「ちゅうごくちほう」と にゅうりょくすると、「ちゅうごく」とは ちがう こたえに なるよ。',
    [`${C}region-l1-ask.debug2`]:
        'なにも きかれない ときは、「きいて まつ」が はたの ブロックの したに つながって いるか みよう。',
    [`${C}region-l1-ask.quiz.question`]: '「もし〜なら でなければ」は、なにを する ブロック？',
    [`${C}region-l1-ask.quiz.choice1`]: 'おなじ ことを なんかいも くりかえす',
    [`${C}region-l1-ask.quiz.choice2`]: 'じょうけんに あうか どうかで、する ことを わける',
    [`${C}region-l1-ask.quiz.choice3`]: 'こたえを にゅうりょくするまで まつ',
    [`${C}region-l1-ask.quiz.explanation`]:
        '「こたえ = ちゅうごく」に あえば うえの「せいかい！」、あわなければ したの「ざんねん！」だけを いうよ。',

    [`${C}region-l1-score.name`]: '3 もん だして てんすうを つけよう',
    [`${C}region-l1-score.task`]:
        'へんすう「とくてん」を つくろう。みどりの はたで とくてんを 0 に して、3 つの もんだいを じゅんに だそう。\nとっとりけんは「ちゅうごく」、みやぎけんは「とうほく」、かがわけんは「しこく」。\nあって いたら とくてんを 1 ふやし、さいごに とくてんを いおう',
    [`${C}region-l1-score.step1`]: '「へんすう」の「へんすうを つくる」で、「とくてん」と いう へんすうを つくろう。',
    [`${C}region-l1-score.step2`]:
        '「はたが おされたとき」の したに「とくてんを 0 に する」を つなげよう。その したに「とっとりけんは なにちほう？と きいて まつ」と「もし〜なら」を つなげ、こたえが「ちゅうごく」なら「とくてんを 1 ずつ かえる」ように しよう。',
    [`${C}region-l1-score.step3`]:
        'おなじ ように、みやぎけん（とうほく）と かがわけん（しこく）の もんだいも つなげよう。みぎクリックの「ふくせい」を つかうと はやいよ。きく もじと、くらべる もじを かえよう。',
    [`${C}region-l1-score.step4`]: 'いちばん したに「(とくてん) と 2 びょう いう」を つなげよう。',
    [`${C}region-l1-score.step5`]:
        'みどりの はたを おして、3 もんに こたえよう。さいごに いった てんすうは、あって いた かずと おなじかな？',
    [`${C}region-l1-score.debug1`]:
        'てんすうが ふえない ときは、「とくてんを 1 ずつ かえる」が「もし」の なかに はいって いるか、くらべる もじが こたえと おなじか みよう。',
    [`${C}region-l1-score.debug2`]:
        'もう いちど あそぶと てんすうが ふえすぎる ときは、はたの すぐ したで「とくてんを 0 に する」を して いるか みよう。',

    [`${C}region-l1-list.name`]: 'リストから じゅんばんに だそう',
    [`${C}region-l1-list.task`]:
        'リスト「けんめい」に とっとり・みやぎ・かがわ、リスト「ちほう」に ちゅうごく・とうほく・しこくを いれよう。\nへんすう「ばんごう」を 1 から 1 ずつ ふやして、「(ばんごう) ばんめ」の けんを きき、おなじ ばんめの ちほうと くらべよう。\n3 かい くりかえして、ぜんぶの もんだいを だそう',
    [`${C}region-l1-list.step1`]:
        '「へんすう」の「リストを つくる」で「けんめい」と「ちほう」の 2 つの リストを つくろう。「へんすうを つくる」で「ばんごう」と いう へんすうも つくろう。',
    [`${C}region-l1-list.step2`]:
        '「はたが おされたとき」の したで、2 つの リストを「の すべてを さくじょする」で からに してから、「(なにか) を (けんめい) に ついかする」で 3 つずつ いれよう。けんめいと ちほうは、おなじ じゅんばんに いれるよ。',
    [`${C}region-l1-list.step3`]:
        'その したに「ばんごうを 1 に する」と「3 かい くりかえす」を つなげよう。なかで「(けんめい) の (ばんごう) ばんめ」と「けんは なにちほう？」を「えんざん」の「( ) と ( )」で つないで、きいて まとう。',
    [`${C}region-l1-list.step4`]:
        'こたえと「(ちほう) の (ばんごう) ばんめ」を「=」で くらべて、「せいかい！」か こたえを いおう。くりかえしの さいごで「ばんごうを 1 ずつ かえる」と、つぎの もんだいに なるよ。',
    [`${C}region-l1-list.step5`]: 'みどりの はたを おして、3 つの もんだいが じゅんばんに でるか たしかめよう。',
    [`${C}region-l1-list.debug1`]:
        'おなじ もんだいばかり でる ときは、くりかえしの なかで「ばんごうを 1 ずつ かえる」を して いるか みよう。',
    [`${C}region-l1-list.debug2`]:
        'こたえが あって いるのに「せいかい」に ならない ときは、ステージの リストを みて、けんめいと ちほうが おなじ じゅんばんに はいって いるか たしかめよう。',
    [`${C}region-l1-list.quiz.question`]: 'リストを つかうと、もんだいを ふやす ときに どこを なおせば いい？',
    [`${C}region-l1-list.quiz.choice1`]: '「きいて まつ」の ブロックを、もんだいの かずだけ ふやす',
    [`${C}region-l1-list.quiz.choice2`]: '「もし〜なら」を、もんだいの かずだけ ふやす',
    [`${C}region-l1-list.quiz.choice3`]: 'リストに けんめいと ちほうを たし、くりかえす かいすうを ふやす',
    [`${C}region-l1-list.quiz.explanation`]:
        'もんだいを だす てじゅんは おなじなので、リストの なかみと くりかえす かいすうを かえるだけで、もんだいを いくつでも ふやせるよ。',

    [`${C}region-l1-weak.name`]: 'にがてを おぼえよう',
    [`${C}region-l1-weak.task`]:
        'まちがえた けんを、リスト「にがて」に ためよう。\nぜんぶの もんだいが おわったら「にがて: 」と「にがて」の リストを つないで いい、おさらいしよう',
    [`${C}region-l1-weak.step1`]:
        '「リストを つくる」で「にがて」と いう リストを つくり、はたの すぐ したで「にがての すべてを さくじょする」を して からに しよう。',
    [`${C}region-l1-weak.step2`]:
        '「でなければ」の なか（まちがえた とき）に、「((けんめい) の (ばんごう) ばんめ) を (にがて) に ついかする」を いれよう。',
    [`${C}region-l1-weak.step3`]:
        'くりかえしの したに、「(にがて: ) と (にがて)」を 2 びょう いう、を つなげよう。「にがて」の リストの ブロックは、なかみを ぜんぶ つないだ もじに なるよ。',
    [`${C}region-l1-weak.step4`]:
        'みどりの はたを おして、わざと 1 つ まちがえて みよう。まちがえた けんを いうかな？',
    [`${C}region-l1-weak.debug1`]:
        'まえに あそんだ ときの けんまで いう ときは、はたの すぐ したで「にがて」を からに して いるか みよう。',
    [`${C}region-l1-weak.debug2`]:
        'ただしく こたえた けんまで「にがて」に はいる ときは、「ついかする」が「でなければ」の なかに あるか みよう。',

    [`${C}region-l1-intro.name`]: 'ふるさとを しょうかいしよう',
    [`${C}region-l1-intro.task`]:
        'スプライトを 1 つ たして、すんで いる まちを しょうかいしよう。\nその スプライトを おしたら、ちがう しょうかいの ぶんを 3 つ、じゅんばんに いうように しよう',
    [`${C}region-l1-intro.step1`]:
        'スプライトペインの「スプライトを えらぶ」から、まちを あらわす スプライト（たてものなど）を 1 つ たそう。',
    [`${C}region-l1-intro.step2`]:
        'たした スプライトに、「この スプライトが おされたとき」と「( ) と 2 びょう いう」を 3 つ つなげよう。まちの じまんや、とれる もの・おまつりなどを かこう。じゅうしょや じぶんの なまえは かかないでね。',
    [`${C}region-l1-intro.step3`]:
        'スプライトペインで ネコを えらぼう。あそぶ ひとへの あんないを、ネコに いわせるよ。',
    [`${C}region-l1-intro.step4`]:
        'ネコに、「はたが おされたとき」と「まちの たてものを おしてね と 2 びょう いう」を つなげよう。あんないは、なくても できたに なるよ。',
    [`${C}region-l1-intro.step5`]:
        'ステージの たした スプライトを おして、しょうかいの ぶんが 3 つ じゅんばんに でるか たしかめよう。',
    [`${C}region-l1-intro.debug1`]:
        'おしても なにも いわない ときは、プログラムを、ネコでは なく たした スプライトに つくったか みよう。',
    [`${C}region-l1-intro.debug2`]: '3 つの ぶんは、ちがう ぶんに しよう。おなじ ぶんだと、できたに ならないよ。',
};

export const en = {
    'gui.lessons.course.chihou-quiz-wo-tsukurou.name': 'Make a Region Quiz',
    'gui.lessons.course.chihou-quiz-wo-tsukurou.description':
        'Make a quiz that asks which region a prefecture is in, keep the score with a variable, and ask the questions in a list in order.',
    'gui.lessons.lesson.region-l1.name': 'Prefectures and Regions Quiz',
    'gui.lessons.material.kirakira-ruby-ch3.title': 'The book "Kirakira Ruby Programming", Chapter 3',
    'gui.lessons.material.kirakira-ruby-ch3.note':
        'Next, make a riddle game and a map that introduces your town in Chapter 3 of the book',
    'gui.lessons.material.kirakira-ruby-ch3.shortTitle': '"Kirakira Ruby", Ch. 3',
    'gui.lessons.material.kirakira-ruby-ch3.shortNote': 'Make a riddle game',

    [`${C}region-l1-ask.name`]: 'Ask a Region Quiz',
    [`${C}region-l1-ask.task`]:
        'When the green flag is clicked, ask "Which region is Tottori in?".\nIf the answer is "Chugoku", say "Correct!". If not, say "Sorry! It is Chugoku."',
    [`${C}region-l1-ask.step1`]:
        'Under "when green flag clicked", attach "ask Which region is Tottori in? and wait" from the light blue "Sensing".',
    [`${C}region-l1-ask.step2`]:
        'Under it, attach "if then else" from "Control". Put "say Correct! for 2 seconds" at the top and "say Sorry! It is Chugoku. for 2 seconds" at the bottom.',
    [`${C}region-l1-ask.step3`]:
        'Put "( ) = (50)" from "Operators" in the hole of "if". Put "answer" from "Sensing" on the left and type "Chugoku" on the right.',
    [`${C}region-l1-ask.step4`]:
        'Click the green flag and answer "Chugoku". Click it again and answer another region. When you try both, you are done.',
    [`${C}region-l1-ask.debug1`]:
        'If it says "Sorry" for the right answer, check that the text on the right of "=" is the same as what you typed.',
    [`${C}region-l1-ask.debug2`]: 'If nothing is asked, check that "ask and wait" is attached under the flag block.',
    [`${C}region-l1-ask.quiz.question`]: 'What does the "if then else" block do?',
    [`${C}region-l1-ask.quiz.choice1`]: 'It does the same thing many times',
    [`${C}region-l1-ask.quiz.choice2`]: 'It chooses what to do by whether the condition is true',
    [`${C}region-l1-ask.quiz.choice3`]: 'It waits until you type the answer',
    [`${C}region-l1-ask.quiz.explanation`]:
        'If "answer = Chugoku" is true, only the top "Correct!" is said. If not, only the bottom "Sorry!" is said.',

    [`${C}region-l1-score.name`]: 'Ask 3 Questions and Keep the Score',
    [`${C}region-l1-score.task`]:
        'Make a variable "score". When the green flag is clicked, set the score to 0 and ask 3 questions in order.\nTottori is "Chugoku", Miyagi is "Tohoku" and Kagawa is "Shikoku".\nAdd 1 to the score for each right answer, and say the score at the end',
    [`${C}region-l1-score.step1`]: 'Make a variable named "score" with "Make a Variable" in "Variables".',
    [`${C}region-l1-score.step2`]:
        'Under "when green flag clicked", attach "set score to 0". Under it, attach "ask Which region is Tottori in? and wait" and "if then", and "change score by 1" if the answer is "Chugoku".',
    [`${C}region-l1-score.step3`]:
        'In the same way, attach the questions of Miyagi (Tohoku) and Kagawa (Shikoku). "Duplicate" in the right-click menu is quick. Change the question and the text to compare.',
    [`${C}region-l1-score.step4`]: 'At the bottom, attach "say (score) for 2 seconds".',
    [`${C}region-l1-score.step5`]:
        'Click the green flag and answer the 3 questions. Is the score the same as the number of right answers?',
    [`${C}region-l1-score.debug1`]:
        'If the score does not go up, check that "change score by 1" is inside "if" and the text to compare is the same as the answer.',
    [`${C}region-l1-score.debug2`]:
        'If the score gets too big when you play again, check that "set score to 0" is right under the flag block.',

    [`${C}region-l1-list.name`]: 'Ask from the Lists in Order',
    [`${C}region-l1-list.task`]:
        'Put Tottori, Miyagi and Kagawa in the list "prefectures", and Chugoku, Tohoku and Shikoku in the list "regions".\nAdd 1 to the variable "number" from 1, ask about "item (number) of prefectures", and compare the answer with the same item of regions.\nRepeat 3 times to ask all the questions',
    [`${C}region-l1-list.step1`]:
        'Make 2 lists "prefectures" and "regions" with "Make a List" in "Variables". Make a variable "number" with "Make a Variable" too.',
    [`${C}region-l1-list.step2`]:
        'Under "when green flag clicked", empty the 2 lists with "delete all of", and add 3 items to each with "add (thing) to (prefectures)". Add the prefectures and the regions in the same order.',
    [`${C}region-l1-list.step3`]:
        'Under it, attach "set number to 1" and "repeat 3". Inside, make the question with "join" from "Operators" and "item (number) of prefectures", and ask and wait.',
    [`${C}region-l1-list.step4`]:
        'Compare the answer with "item (number) of regions" with "=", and say "Correct!" or the answer. "change number by 1" at the end of the loop moves to the next question.',
    [`${C}region-l1-list.step5`]: 'Click the green flag and check that the 3 questions are asked in order.',
    [`${C}region-l1-list.debug1`]:
        'If the same question is asked again and again, check that "change number by 1" is inside the loop.',
    [`${C}region-l1-list.debug2`]:
        'If the right answer is not "Correct!", look at the lists on the Stage and check that the prefectures and the regions are in the same order.',
    [`${C}region-l1-list.quiz.question`]: 'With lists, what do you change to add more questions?',
    [`${C}region-l1-list.quiz.choice1`]: 'Add an "ask and wait" block for each question',
    [`${C}region-l1-list.quiz.choice2`]: 'Add an "if then" for each question',
    [`${C}region-l1-list.quiz.choice3`]: 'Add a prefecture and a region to the lists, and repeat more times',
    [`${C}region-l1-list.quiz.explanation`]:
        'The steps to ask a question are the same, so you only change the lists and the number of repeats to add as many questions as you like.',

    [`${C}region-l1-weak.name`]: 'Remember the Hard Ones',
    [`${C}region-l1-weak.task`]:
        'Keep the prefectures you got wrong in the list "review".\nAfter all the questions, join "Review: " and the list "review" and say it',
    [`${C}region-l1-weak.step1`]:
        'Make a list named "review" with "Make a List", and empty it with "delete all of review" right under the flag block.',
    [`${C}region-l1-weak.step2`]:
        'Inside "else" (when the answer is wrong), put "add (item (number) of prefectures) to (review)".',
    [`${C}region-l1-weak.step3`]:
        'Under the loop, attach "say (join (Review: ) (review)) for 2 seconds". The list block "review" is the text of all its items.',
    [`${C}region-l1-weak.step4`]:
        'Click the green flag and give one wrong answer on purpose. Does it say the prefecture?',
    [`${C}region-l1-weak.debug1`]:
        'If it says the prefectures of the last game too, check that "review" is emptied right under the flag block.',
    [`${C}region-l1-weak.debug2`]: 'If the right answers go into "review" too, check that "add to" is inside "else".',

    [`${C}region-l1-intro.name`]: 'Introduce Your Hometown',
    [`${C}region-l1-intro.task`]:
        'Add a sprite and introduce the town you live in.\nWhen the sprite is clicked, it says 3 different sentences in order',
    [`${C}region-l1-intro.step1`]:
        'In the Sprite Pane, add a sprite for your town (a building or something) with "Choose a Sprite".',
    [`${C}region-l1-intro.step2`]:
        'In the new sprite, attach 3 "say ( ) for 2 seconds" under "when this sprite clicked". Write what your town is proud of, things grown there or festivals. Do not write your address or your name.',
    [`${C}region-l1-intro.step3`]: 'Select the cat in the Sprite Pane. The cat tells the players what to do.',
    [`${C}region-l1-intro.step4`]:
        'In the cat, attach "say Click the building for 2 seconds" under "when green flag clicked". You can be done without it.',
    [`${C}region-l1-intro.step5`]:
        'Click the new sprite on the Stage and check that the 3 sentences are said in order.',
    [`${C}region-l1-intro.debug1`]:
        'If nothing is said when you click it, check that you made the program in the new sprite, not in the cat.',
    [`${C}region-l1-intro.debug2`]: 'Make the 3 sentences different. The same sentences do not count.',
};
