// コース「正多角形をかこう」（算数・小学 5 年・書籍の第 5 章への入り口・#1635）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 角の言い方は算数の教科書にそろえる（正多角形・角の大きさ・角の大きさの和）。ブロックの名前は日本語の UI の表示
// （「↺ 15 度回す」「10 回繰り返す」「全部消す」「ペンを下ろす」）にそろえる。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.seitakakkei-wo-kakou.name': '正多角形をかこう',
    'gui.lessons.course.seitakakkei-wo-kakou.description':
        '「進む」と「回る」のくり返しで正多角形をかき、回る角度を角の大きさの和のきまりから求めるよ。',
    'gui.lessons.lesson.polygon-l1.name': '回る角度を見つけよう',
    'gui.lessons.material.kirakira-ruby-ch5.title': '『小学生から楽しむ きらきら Ruby プログラミング』第 5 章',
    'gui.lessons.material.kirakira-ruby-ch5.note':
        'このあと本の第 5 章で、辺の数を変数にしていろいろな正多角形をかき分け、きれいな模様をかけるよ',
    'gui.lessons.material.kirakira-ruby-ch5.shortTitle': '『きらきらRuby』第5章',
    'gui.lessons.material.kirakira-ruby-ch5.shortNote': 'きれいな模様をかけるよ',

    [`${C}polygon-l1-triangle.name`]: '正三角形をかこう',
    [`${C}polygon-l1-triangle.task`]:
        'ペンを下ろして、1 辺が 100 歩の正三角形をかこう。\n正三角形の 1 つの角は 60 度。60 度回すと、どうなるかな？\nうまくいかない理由を考えて、回す角度を直そう',
    [`${C}polygon-l1-triangle.image`]:
        '正三角形の内側の角は 60 度。ネコは、まっすぐ進む向きから 120 度回ると、次の辺の向きになる。',
    [`${C}polygon-l1-triangle.step1`]: '「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    [`${C}polygon-l1-triangle.step2`]:
        '旗のブロックの下に、「ペン」の「全部消す」と「ペンを下ろす」をつなげよう。ペンを下ろすと、ネコが動いたあとに線がかけるよ。',
    [`${C}polygon-l1-triangle.step3`]:
        'その下に、「動き」の「100 歩動かす」と「↺ 60 度回す」を 3 組つなげよう。正三角形の 1 つの角の 60 度で回してみるよ。',
    [`${C}polygon-l1-triangle.step4`]:
        '課題の絵を見よう。ネコが回るのは内側の角ではなく、まっすぐ進む向きから曲がる角度。180 − 60 = 120 度だよ。3 つの「60」を「120」にかえよう。',
    [`${C}polygon-l1-triangle.step5`]: '緑の旗を押して、正三角形がかけるか確かめよう。',
    [`${C}polygon-l1-triangle.debug1`]: '線がかけないときは、「ペンを下ろす」が旗のブロックの下にあるか見よう。',
    [`${C}polygon-l1-triangle.debug2`]:
        'ネコがステージの端でとまって形がゆがむときは、ネコをステージの真ん中へドラッグしてから、もう一度旗を押そう。',
    [`${C}polygon-l1-triangle.quiz.question`]: '正三角形をかくとき、ネコは 1 つの角で何度回った？',
    [`${C}polygon-l1-triangle.quiz.choice1`]: '60 度',
    [`${C}polygon-l1-triangle.quiz.choice2`]: '120 度',
    [`${C}polygon-l1-triangle.quiz.choice3`]: '180 度',
    [`${C}polygon-l1-triangle.quiz.explanation`]:
        'ネコは、まっすぐ進む向きから曲がるよ。曲がる角度は 180 − 60 = 120 度。内側の角の 60 度とはちがうね。',

    [`${C}polygon-l1-repeat.name`]: 'くり返しで正多角形',
    [`${C}polygon-l1-repeat.task`]:
        '「動かす」と「回す」の組を「繰り返す」でまとめて、正方形をかこう。\nつづけて、正六角形もかこう。1 つの角の大きさは、角の大きさの和から求めよう',
    [`${C}polygon-l1-repeat.step1`]: '「旗が押されたとき」の下に、「全部消す」と「ペンを下ろす」をつなげよう。',
    [`${C}polygon-l1-repeat.step2`]:
        'その下に「制御」の「4 回繰り返す」をつなげ、中に「100 歩動かす」と「↺ 90 度回す」を入れよう。正方形の 1 つの角は 360 ÷ 4 = 90 度、回る角度は 180 − 90 = 90 度だよ。',
    [`${C}polygon-l1-repeat.step3`]:
        'その下に、もう 1 つ「繰り返す」をつなげて正六角形にしよう。角の大きさの和は 180 ×（6 − 2）= 720 度、1 つの角は 720 ÷ 6 = 120 度。回る角度は 180 − 120 = 60 度で、6 回くり返すよ。',
    [`${C}polygon-l1-repeat.step4`]: '緑の旗を押して、正方形と正六角形がかけるか確かめよう。',
    [`${C}polygon-l1-repeat.debug1`]:
        '1 辺しかかけないときは、「動かす」と「回す」が「繰り返す」の中に入っているか見よう。',
    [`${C}polygon-l1-repeat.debug2`]: '形が閉じないときは、回す角度が「180 − 1 つの角」になっているか見よう。',

    [`${C}polygon-l1-heptagon.name`]: '計算して正七角形',
    [`${C}polygon-l1-heptagon.task`]:
        '正七角形をかこう。1 つの角は 180 ×（7 − 2）÷ 7 で、割り切れないね。\n計算は「演算」のブロックにまかせて、回す角度を 180 −（180 ×（7 − 2）÷ 7）にしよう',
    [`${C}polygon-l1-heptagon.step1`]:
        '旗のブロックの下に「全部消す」「ペンを下ろす」と「7 回繰り返す」をつなげ、中に「70 歩動かす」と「↺ 15 度回す」を入れよう。',
    [`${C}polygon-l1-heptagon.step2`]:
        '「演算」の「( ) * ( )」「( ) - ( )」「( ) / ( )」を組み合わせて、1 つの角の 180 * (7 - 2) / 7 を作り、「回す」の穴に入れよう。* はかけ算、/ はわり算だよ。',
    [`${C}polygon-l1-heptagon.step3`]:
        '回る角度は 180 − 1 つの角。もう 1 つ「( ) - ( )」を使って、180 - (180 * (7 - 2) / 7) にしよう。',
    [`${C}polygon-l1-heptagon.step4`]: '緑の旗を押して、正七角形がかけるか確かめよう。',
    [`${C}polygon-l1-heptagon.debug1`]:
        '形が閉じないときは、1 つの角の大きさで回していないか見よう。回るのは 180 − 1 つの角だよ。',
    [`${C}polygon-l1-heptagon.debug2`]:
        '角度がおかしいときは、ブロックの入れ子を見よう。いちばん内側の (7 - 2) から先に計算するよ。',
    [`${C}polygon-l1-heptagon.quiz.question`]: '正七角形で、ネコが 1 つの角で回る角度はどれ？',
    [`${C}polygon-l1-heptagon.quiz.choice1`]: '180 ×（7 − 2）÷ 7 度',
    [`${C}polygon-l1-heptagon.quiz.choice2`]: '180 −（180 ×（7 − 2）÷ 7）度',
    [`${C}polygon-l1-heptagon.quiz.choice3`]: '7 度',
    [`${C}polygon-l1-heptagon.quiz.explanation`]:
        '1 つの角は 180 ×（7 − 2）÷ 7 = 128.57… 度。ネコが曲がるのは 180 からそれを引いた、約 51.4 度だよ。',

    [`${C}polygon-l1-star.name`]: '星をかこう',
    [`${C}polygon-l1-star.task`]:
        '同じ長さだけ進んで、同じ角度だけ回ることを 5 回くり返して、とがりが 5 つある星をかこう。\n何度回せばいいかな？',
    [`${C}polygon-l1-star.step1`]:
        '旗のブロックの下に「全部消す」「ペンを下ろす」と「5 回繰り返す」をつなげ、中に「100 歩動かす」と「↺ 72 度回す」を入れよう。これは正五角形だね。',
    [`${C}polygon-l1-star.step2`]:
        '星は、正五角形の頂点を 1 つおきに結んだ形。1 つとばして進むので、回る角度を 2 倍の 144 度にかえよう。',
    [`${C}polygon-l1-star.step3`]: '緑の旗を押して、星がかけるか確かめよう。',
    [`${C}polygon-l1-star.debug1`]: '正五角形になるときは、回す角度が 144 度になっているか見よう。',
    [`${C}polygon-l1-star.debug2`]: '線が 5 本より多いときは、「繰り返す」の回数が 5 になっているか見よう。',

    [`${C}polygon-l1-circle.name`]: '円に近づけよう',
    [`${C}polygon-l1-circle.task`]:
        '正多角形の角の数を、12、24、36 と増やしていくと、どんな形に近づくかな。\n正三十六角形をかいて、確かめよう',
    [`${C}polygon-l1-circle.step1`]:
        '正七角形と同じように、角の数が 12 の正十二角形をかいてみよう。辺の長さは 30 歩にしよう。',
    [`${C}polygon-l1-circle.step2`]:
        '3 か所の「12」を「36」にかえ、辺の長さを 10 歩にしよう。角が多いほど、1 辺は短くするよ。',
    [`${C}polygon-l1-circle.step3`]: '緑の旗を押して、正三十六角形をかこう。円に近づいたかな？',
    [`${C}polygon-l1-circle.debug1`]: 'ネコがステージの端でとまるときは、辺の長さ（歩数）を小さくしよう。',
    [`${C}polygon-l1-circle.debug2`]: '形が閉じないときは、3 か所の角の数が全部同じ数になっているか見よう。',
};

export const jaHira = {
    'gui.lessons.course.seitakakkei-wo-kakou.name': 'せいたかくけいを かこう',
    'gui.lessons.course.seitakakkei-wo-kakou.description':
        '「すすむ」と「まわる」の くりかえしで せいたかくけいを かき、まわる かくどを かくの おおきさの わの きまりから もとめるよ。',
    'gui.lessons.lesson.polygon-l1.name': 'まわる かくどを みつけよう',
    'gui.lessons.material.kirakira-ruby-ch5.title':
        '『しょうがくせいから たのしむ きらきら Ruby プログラミング』だい 5 しょう',
    'gui.lessons.material.kirakira-ruby-ch5.note':
        'このあと ほんの だい 5 しょうで、へんの かずを へんすうにして いろいろな せいたかくけいを かきわけ、きれいな もようを かけるよ',
    'gui.lessons.material.kirakira-ruby-ch5.shortTitle': '『きらきらRuby』だい5しょう',
    'gui.lessons.material.kirakira-ruby-ch5.shortNote': 'きれいな もようを かけるよ',

    [`${C}polygon-l1-triangle.name`]: 'せいさんかくけいを かこう',
    [`${C}polygon-l1-triangle.task`]:
        'ペンを おろして、1 つの へんが 100 ほの せいさんかくけいを かこう。\nせいさんかくけいの 1 つの かくは 60 ど。60 ど まわすと、どうなるかな？\nうまく いかない りゆうを かんがえて、まわす かくどを なおそう',
    [`${C}polygon-l1-triangle.image`]:
        'せいさんかくけいの うちがわの かくは 60 ど。ネコは、まっすぐ すすむ むきから 120 ど まわると、つぎの へんの むきに なる。',
    [`${C}polygon-l1-triangle.step1`]: '「イベント」の「はたが おされたとき」を スクリプトエリアへ ドラッグしよう。',
    [`${C}polygon-l1-triangle.step2`]:
        'はたの ブロックの したに、「ペン」の「ぜんぶけす」と「ペンをおろす」を つなげよう。ペンを おろすと、ネコが うごいた あとに せんが かけるよ。',
    [`${C}polygon-l1-triangle.step3`]:
        'その したに、「うごき」の「100 ほうごかす」と「↺ 60 どまわす」を 3 くみ つなげよう。せいさんかくけいの 1 つの かくの 60 どで まわして みるよ。',
    [`${C}polygon-l1-triangle.step4`]:
        'かだいの えを みよう。ネコが まわるのは うちがわの かくでは なく、まっすぐ すすむ むきから まがる かくど。180 − 60 = 120 どだよ。3 つの「60」を「120」に かえよう。',
    [`${C}polygon-l1-triangle.step5`]: 'みどりの はたを おして、せいさんかくけいが かけるか たしかめよう。',
    [`${C}polygon-l1-triangle.debug1`]:
        'せんが かけない ときは、「ペンをおろす」が はたの ブロックの したに あるか みよう。',
    [`${C}polygon-l1-triangle.debug2`]:
        'ネコが ステージの はしで とまって かたちが ゆがむ ときは、ネコを ステージの まんなかへ ドラッグしてから、もう いちど はたを おそう。',
    [`${C}polygon-l1-triangle.quiz.question`]: 'せいさんかくけいを かく とき、ネコは 1 つの かくで なんど まわった？',
    [`${C}polygon-l1-triangle.quiz.choice1`]: '60 ど',
    [`${C}polygon-l1-triangle.quiz.choice2`]: '120 ど',
    [`${C}polygon-l1-triangle.quiz.choice3`]: '180 ど',
    [`${C}polygon-l1-triangle.quiz.explanation`]:
        'ネコは、まっすぐ すすむ むきから まがるよ。まがる かくどは 180 − 60 = 120 ど。うちがわの かくの 60 どとは ちがうね。',

    [`${C}polygon-l1-repeat.name`]: 'くりかえしで せいたかくけい',
    [`${C}polygon-l1-repeat.task`]:
        '「うごかす」と「まわす」の くみを「くりかえす」で まとめて、せいほうけいを かこう。\nつづけて、せいろっかくけいも かこう。1 つの かくの おおきさは、かくの おおきさの わから もとめよう',
    [`${C}polygon-l1-repeat.step1`]:
        '「はたが おされたとき」の したに、「ぜんぶけす」と「ペンをおろす」を つなげよう。',
    [`${C}polygon-l1-repeat.step2`]:
        'その したに「せいぎょ」の「4 かいくりかえす」を つなげ、なかに「100 ほうごかす」と「↺ 90 どまわす」を いれよう。せいほうけいの 1 つの かくは 360 ÷ 4 = 90 ど、まわる かくどは 180 − 90 = 90 どだよ。',
    [`${C}polygon-l1-repeat.step3`]:
        'その したに、もう 1 つ「くりかえす」を つなげて せいろっかくけいに しよう。かくの おおきさの わは 180 ×（6 − 2）= 720 ど、1 つの かくは 720 ÷ 6 = 120 ど。まわる かくどは 180 − 120 = 60 どで、6 かい くりかえすよ。',
    [`${C}polygon-l1-repeat.step4`]:
        'みどりの はたを おして、せいほうけいと せいろっかくけいが かけるか たしかめよう。',
    [`${C}polygon-l1-repeat.debug1`]:
        '1 つの へんしか かけない ときは、「うごかす」と「まわす」が「くりかえす」の なかに はいって いるか みよう。',
    [`${C}polygon-l1-repeat.debug2`]:
        'かたちが とじない ときは、まわす かくどが「180 − 1 つの かく」に なって いるか みよう。',

    [`${C}polygon-l1-heptagon.name`]: 'けいさんして せいななかくけい',
    [`${C}polygon-l1-heptagon.task`]:
        'せいななかくけいを かこう。1 つの かくは 180 ×（7 − 2）÷ 7 で、わりきれないね。\nけいさんは「えんざん」の ブロックに まかせて、まわす かくどを 180 −（180 ×（7 − 2）÷ 7）に しよう',
    [`${C}polygon-l1-heptagon.step1`]:
        'はたの ブロックの したに「ぜんぶけす」「ペンをおろす」と「7 かいくりかえす」を つなげ、なかに「70 ほうごかす」と「↺ 15 どまわす」を いれよう。',
    [`${C}polygon-l1-heptagon.step2`]:
        '「えんざん」の「( ) * ( )」「( ) - ( )」「( ) / ( )」を くみあわせて、1 つの かくの 180 * (7 - 2) / 7 を つくり、「まわす」の あなに いれよう。* は かけざん、/ は わりざんだよ。',
    [`${C}polygon-l1-heptagon.step3`]:
        'まわる かくどは 180 − 1 つの かく。もう 1 つ「( ) - ( )」を つかって、180 - (180 * (7 - 2) / 7) に しよう。',
    [`${C}polygon-l1-heptagon.step4`]: 'みどりの はたを おして、せいななかくけいが かけるか たしかめよう。',
    [`${C}polygon-l1-heptagon.debug1`]:
        'かたちが とじない ときは、1 つの かくの おおきさで まわして いないか みよう。まわるのは 180 − 1 つの かくだよ。',
    [`${C}polygon-l1-heptagon.debug2`]:
        'かくどが おかしい ときは、ブロックの いれこを みよう。いちばん うちがわの (7 - 2) から さきに けいさんするよ。',
    [`${C}polygon-l1-heptagon.quiz.question`]: 'せいななかくけいで、ネコが 1 つの かくで まわる かくどは どれ？',
    [`${C}polygon-l1-heptagon.quiz.choice1`]: '180 ×（7 − 2）÷ 7 ど',
    [`${C}polygon-l1-heptagon.quiz.choice2`]: '180 −（180 ×（7 − 2）÷ 7）ど',
    [`${C}polygon-l1-heptagon.quiz.choice3`]: '7 ど',
    [`${C}polygon-l1-heptagon.quiz.explanation`]:
        '1 つの かくは 180 ×（7 − 2）÷ 7 = 128.57… ど。ネコが まがるのは 180 から それを ひいた、やく 51.4 どだよ。',

    [`${C}polygon-l1-star.name`]: 'ほしを かこう',
    [`${C}polygon-l1-star.task`]:
        'おなじ ながさだけ すすんで、おなじ かくどだけ まわる ことを 5 かい くりかえして、とがりが 5 つ ある ほしを かこう。\nなんど まわせば いいかな？',
    [`${C}polygon-l1-star.step1`]:
        'はたの ブロックの したに「ぜんぶけす」「ペンをおろす」と「5 かいくりかえす」を つなげ、なかに「100 ほうごかす」と「↺ 72 どまわす」を いれよう。これは せいごかくけいだね。',
    [`${C}polygon-l1-star.step2`]:
        'ほしは、せいごかくけいの ちょうてんを 1 つおきに むすんだ かたち。1 つ とばして すすむので、まわる かくどを 2 ばいの 144 どに かえよう。',
    [`${C}polygon-l1-star.step3`]: 'みどりの はたを おして、ほしが かけるか たしかめよう。',
    [`${C}polygon-l1-star.debug1`]: 'せいごかくけいに なる ときは、まわす かくどが 144 どに なって いるか みよう。',
    [`${C}polygon-l1-star.debug2`]:
        'せんが 5 ほんより おおい ときは、「くりかえす」の かいすうが 5 に なって いるか みよう。',

    [`${C}polygon-l1-circle.name`]: 'えんに ちかづけよう',
    [`${C}polygon-l1-circle.task`]:
        'せいたかくけいの かくの かずを、12、24、36 と ふやして いくと、どんな かたちに ちかづくかな。\nせいさんじゅうろっかくけいを かいて、たしかめよう',
    [`${C}polygon-l1-circle.step1`]:
        'せいななかくけいと おなじ ように、かくの かずが 12 の せいじゅうにかくけいを かいて みよう。へんの ながさは 30 ほに しよう。',
    [`${C}polygon-l1-circle.step2`]:
        '3 かしょの「12」を「36」に かえ、へんの ながさを 10 ほに しよう。かくが おおいほど、1 つの へんは みじかく するよ。',
    [`${C}polygon-l1-circle.step3`]:
        'みどりの はたを おして、せいさんじゅうろっかくけいを かこう。えんに ちかづいたかな？',
    [`${C}polygon-l1-circle.debug1`]:
        'ネコが ステージの はしで とまる ときは、へんの ながさ（ほすう）を ちいさく しよう。',
    [`${C}polygon-l1-circle.debug2`]:
        'かたちが とじない ときは、3 かしょの かくの かずが ぜんぶ おなじ かずに なって いるか みよう。',
};

export const en = {
    'gui.lessons.course.seitakakkei-wo-kakou.name': 'Draw Regular Polygons',
    'gui.lessons.course.seitakakkei-wo-kakou.description':
        'Draw regular polygons by repeating "move" and "turn", and find the turning angle from the rule of the sum of the angles.',
    'gui.lessons.lesson.polygon-l1.name': 'Find the Turning Angle',
    'gui.lessons.material.kirakira-ruby-ch5.title': 'The book "Kirakira Ruby Programming", Chapter 5',
    'gui.lessons.material.kirakira-ruby-ch5.note':
        'Next, use a variable for the number of sides to draw many regular polygons and beautiful patterns in Chapter 5 of the book',
    'gui.lessons.material.kirakira-ruby-ch5.shortTitle': '"Kirakira Ruby", Ch. 5',
    'gui.lessons.material.kirakira-ruby-ch5.shortNote': 'Draw beautiful patterns',

    [`${C}polygon-l1-triangle.name`]: 'Draw a Regular Triangle',
    [`${C}polygon-l1-triangle.task`]:
        'Put the pen down and draw a regular triangle with sides of 100 steps.\nEach angle of a regular triangle is 60 degrees. What happens if you turn 60 degrees?\nThink about why it does not work, and fix the turning angle',
    [`${C}polygon-l1-triangle.image`]:
        'The inner angle of a regular triangle is 60 degrees. The cat turns 120 degrees from the way it was going to face the next side.',
    [`${C}polygon-l1-triangle.step1`]: 'Drag "when flag clicked" from Events to the Code Area.',
    [`${C}polygon-l1-triangle.step2`]:
        'Snap "erase all" and "pen down" from Pen under the flag block. With the pen down, the cat draws a line where it moves.',
    [`${C}polygon-l1-triangle.step3`]:
        'Under them, snap 3 pairs of "move 100 steps" and "turn ↺ 60 degrees" from Motion. Let\'s try turning by the angle of the triangle, 60 degrees.',
    [`${C}polygon-l1-triangle.step4`]:
        'Look at the picture of the task. The cat does not turn by the inner angle, but by the angle away from going straight: 180 − 60 = 120 degrees. Change the 3 "60"s to "120".',
    [`${C}polygon-l1-triangle.step5`]: 'Click the green flag and check that a regular triangle is drawn.',
    [`${C}polygon-l1-triangle.debug1`]: 'If no line is drawn, check that "pen down" is under the flag block.',
    [`${C}polygon-l1-triangle.debug2`]:
        'If the cat stops at the edge of the stage and the shape is bent, drag the cat to the middle of the stage and click the flag again.',
    [`${C}polygon-l1-triangle.quiz.question`]:
        'When drawing a regular triangle, how many degrees did the cat turn at each corner?',
    [`${C}polygon-l1-triangle.quiz.choice1`]: '60 degrees',
    [`${C}polygon-l1-triangle.quiz.choice2`]: '120 degrees',
    [`${C}polygon-l1-triangle.quiz.choice3`]: '180 degrees',
    [`${C}polygon-l1-triangle.quiz.explanation`]:
        'The cat turns away from going straight: 180 − 60 = 120 degrees. It is not the inner angle of 60 degrees.',

    [`${C}polygon-l1-repeat.name`]: 'Polygons with Repeat',
    [`${C}polygon-l1-repeat.task`]:
        'Put the pair of "move" and "turn" in "repeat" and draw a square.\nThen draw a regular hexagon too. Find each angle from the sum of the angles',
    [`${C}polygon-l1-repeat.step1`]: 'Snap "erase all" and "pen down" under "when flag clicked".',
    [`${C}polygon-l1-repeat.step2`]:
        'Under them, snap "repeat 4" from Control and put "move 100 steps" and "turn ↺ 90 degrees" inside. Each angle of a square is 360 ÷ 4 = 90 degrees, and the turn is 180 − 90 = 90 degrees.',
    [`${C}polygon-l1-repeat.step3`]:
        'Under it, snap one more "repeat" for a regular hexagon. The sum of the angles is 180 × (6 − 2) = 720 degrees, so each angle is 720 ÷ 6 = 120 degrees. The turn is 180 − 120 = 60 degrees, 6 times.',
    [`${C}polygon-l1-repeat.step4`]: 'Click the green flag and check that a square and a regular hexagon are drawn.',
    [`${C}polygon-l1-repeat.debug1`]: 'If only one side is drawn, check that "move" and "turn" are inside "repeat".',
    [`${C}polygon-l1-repeat.debug2`]: 'If the shape does not close, check that the turn is "180 − each angle".',

    [`${C}polygon-l1-heptagon.name`]: 'Calculate a Regular Heptagon',
    [`${C}polygon-l1-heptagon.task`]:
        'Draw a regular heptagon. Each angle is 180 × (7 − 2) ÷ 7, which does not divide evenly.\nLet the Operators blocks calculate it, and turn by 180 − (180 × (7 − 2) ÷ 7)',
    [`${C}polygon-l1-heptagon.step1`]:
        'Snap "erase all", "pen down" and "repeat 7" under the flag block, and put "move 70 steps" and "turn ↺ 15 degrees" inside.',
    [`${C}polygon-l1-heptagon.step2`]:
        'Combine "( ) * ( )", "( ) - ( )" and "( ) / ( )" from Operators to make each angle, 180 * (7 - 2) / 7, and put it in the hole of "turn". * means times and / means divided by.',
    [`${C}polygon-l1-heptagon.step3`]:
        'The turn is 180 − each angle. Use one more "( ) - ( )" to make 180 - (180 * (7 - 2) / 7).',
    [`${C}polygon-l1-heptagon.step4`]: 'Click the green flag and check that a regular heptagon is drawn.',
    [`${C}polygon-l1-heptagon.debug1`]:
        'If the shape does not close, check that the cat does not turn by each angle. It turns by 180 − each angle.',
    [`${C}polygon-l1-heptagon.debug2`]:
        'If the angle looks wrong, check how the blocks are nested. The innermost (7 - 2) is calculated first.',
    [`${C}polygon-l1-heptagon.quiz.question`]:
        'In a regular heptagon, which is the angle the cat turns at each corner?',
    [`${C}polygon-l1-heptagon.quiz.choice1`]: '180 × (7 − 2) ÷ 7 degrees',
    [`${C}polygon-l1-heptagon.quiz.choice2`]: '180 − (180 × (7 − 2) ÷ 7) degrees',
    [`${C}polygon-l1-heptagon.quiz.choice3`]: '7 degrees',
    [`${C}polygon-l1-heptagon.quiz.explanation`]:
        'Each angle is 180 × (7 − 2) ÷ 7 = 128.57… degrees. The cat turns 180 minus that, about 51.4 degrees.',

    [`${C}polygon-l1-star.name`]: 'Draw a Star',
    [`${C}polygon-l1-star.task`]:
        'Repeat moving the same length and turning the same angle 5 times, and draw a star with 5 points.\nHow many degrees should the cat turn?',
    [`${C}polygon-l1-star.step1`]:
        'Snap "erase all", "pen down" and "repeat 5" under the flag block, and put "move 100 steps" and "turn ↺ 72 degrees" inside. This is a regular pentagon.',
    [`${C}polygon-l1-star.step2`]:
        'A star joins every other corner of a regular pentagon. To skip one corner, change the turn to twice as much, 144 degrees.',
    [`${C}polygon-l1-star.step3`]: 'Click the green flag and check that a star is drawn.',
    [`${C}polygon-l1-star.debug1`]: 'If you get a regular pentagon, check that the turn is 144 degrees.',
    [`${C}polygon-l1-star.debug2`]: 'If there are more than 5 lines, check that "repeat" is 5 times.',

    [`${C}polygon-l1-circle.name`]: 'Get Close to a Circle',
    [`${C}polygon-l1-circle.task`]:
        'Increase the number of corners of a regular polygon to 12, 24 and 36. What shape does it get close to?\nDraw a regular 36-gon to check',
    [`${C}polygon-l1-circle.step1`]:
        'In the same way as the heptagon, draw a regular 12-gon. Make each side 30 steps.',
    [`${C}polygon-l1-circle.step2`]:
        'Change the three "12"s to "36" and make each side 10 steps. The more corners, the shorter each side.',
    [`${C}polygon-l1-circle.step3`]: 'Click the green flag and draw a regular 36-gon. Is it close to a circle?',
    [`${C}polygon-l1-circle.debug1`]: 'If the cat stops at the edge of the stage, make the sides (steps) shorter.',
    [`${C}polygon-l1-circle.debug2`]:
        'If the shape does not close, check that the three numbers of corners are all the same.',
};
