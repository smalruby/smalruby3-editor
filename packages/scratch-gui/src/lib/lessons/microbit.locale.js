// コース「マイクロビットで万歩計をつくろう」（理科・小学 6 年・書籍の第 6 章への入り口・#2799）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// ブロックの名前は日本語の UI の表示（拡張機能の「MicroBit More」・「ゆさぶられたとき」「[模様] を表示する」
// 「左に傾いた」）にそろえる。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.manpokei-wo-tsukurou.name': 'マイクロビットで万歩計をつくろう',
    'gui.lessons.course.manpokei-wo-tsukurou.description':
        'micro:bit の LED に模様や絵を出し、ふったことを感じるセンサーで歩数を数える万歩計をつくるよ。micro:bit が要るよ。',
    'gui.lessons.lesson.mbit-l1.name': 'LED とセンサーを使おう',
    'gui.lessons.material.kirakira-ruby-ch6.title': '『小学生から楽しむ きらきら Ruby プログラミング』第 6 章',
    'gui.lessons.material.kirakira-ruby-ch6.note':
        'このあと本の第 6 章で、micro:bit をふるとネコが進む「だるまさんが転んだ」を作れるよ',
    'gui.lessons.material.kirakira-ruby-ch6.shortTitle': '『きらきらRuby』第6章',
    'gui.lessons.material.kirakira-ruby-ch6.shortNote': '「だるまさんが転んだ」を作れるよ',

    [`${C}mbit-l1-heart.name`]: 'LED に模様を出そう',
    [`${C}mbit-l1-heart.task`]: 'micro:bit をつないで、緑の旗を押したら、5×5 の LED にハートの模様を出そう',
    [`${C}mbit-l1-heart.step1`]:
        'パレットの「MicroBit More」の横にある ! のボタンを押して、micro:bit をつなごう。micro:bit には、先生が専用のプログラムを入れてあるよ。',
    [`${C}mbit-l1-heart.step2`]: '「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    [`${C}mbit-l1-heart.step3`]:
        '旗のブロックの下に、「MicroBit More」の「[模様] を表示する」をつなげよう。マス目を押して、ハートの形に光らせよう。',
    [`${C}mbit-l1-heart.step4`]: '緑の旗を押して、micro:bit の LED にハートが出るか確かめよう。',
    [`${C}mbit-l1-heart.debug1`]:
        'LED が光らないときは、MicroBit More の横のボタンが緑のチェックになっているか（つながっているか）見よう。',
    [`${C}mbit-l1-heart.debug2`]: 'ハートの形が違うときは、マス目を押して、光るマスを直そう。',

    [`${C}mbit-l1-draw.name`]: '好きな絵をかこう',
    [`${C}mbit-l1-draw.task`]:
        '5×5 のマス目に好きな絵をかいて、LED に出そう。\nハートとはちがう、自分だけの絵にしよう',
    [`${C}mbit-l1-draw.step1`]:
        '旗のブロックの下に「[模様] を表示する」をつなげよう。1 のハートのプログラムを使ってもいいよ。',
    [`${C}mbit-l1-draw.step2`]: 'マス目を押して、光らせるマスを決めよう。顔・動物・文字など、何をかいてもいいよ。',
    [`${C}mbit-l1-draw.step3`]: '緑の旗を押して、自分の絵が LED に出るか確かめよう。',
    [`${C}mbit-l1-draw.debug1`]: 'どのマスも光らないときは、マス目を押して、光るマスを 1 つ以上つくろう。',
    [`${C}mbit-l1-draw.debug2`]: '前の絵が出るときは、模様を変えたあとに、もう一度緑の旗を押そう。',
    [`${C}mbit-l1-draw.quiz.question`]: 'micro:bit の LED には、マスがいくつあった？',
    [`${C}mbit-l1-draw.quiz.choice1`]: '10 マス（2 × 5）',
    [`${C}mbit-l1-draw.quiz.choice2`]: '25 マス（5 × 5）',
    [`${C}mbit-l1-draw.quiz.choice3`]: '100 マス（10 × 10）',
    [`${C}mbit-l1-draw.quiz.explanation`]:
        'LED はたてに 5 つ、よこに 5 つならんでいて、5 × 5 = 25 マス。光らせるマスを決めて、絵や文字を出すよ。',

    [`${C}mbit-l1-pedometer.name`]: 'ふって万歩計',
    [`${C}mbit-l1-pedometer.task`]:
        'micro:bit をふるたびに、変数「歩数」を 1 ふやして、LED に歩数を出そう。\n緑の旗で 0 にもどし、3 回より多くふって確かめよう',
    [`${C}mbit-l1-pedometer.step1`]:
        '「変数」で「歩数」という変数をつくろう。「旗が押されたとき」の下に「歩数 を 0 にする」をつなげよう。',
    [`${C}mbit-l1-pedometer.step2`]:
        '「MicroBit More」の「[ゆさぶられた] とき」をスクリプトエリアへドラッグしよう。micro:bit をふると、このブロックの下が動くよ。',
    [`${C}mbit-l1-pedometer.step3`]:
        'その下に「歩数 を 1 ずつ変える」と「[ ] を表示する」をつなげ、表示するところに変数「歩数」を入れよう。',
    [`${C}mbit-l1-pedometer.step4`]: '緑の旗を押してから、micro:bit を何回かふって、数がふえるか確かめよう。',
    [`${C}mbit-l1-pedometer.debug1`]:
        'ふっても数がふえないときは、ハットのメニューが「ゆさぶられた」になっているか見よう。',
    [`${C}mbit-l1-pedometer.debug2`]: '数が 0 にもどらないときは、旗のブロックの下の「歩数 を 0 にする」を見よう。',
    [`${C}mbit-l1-pedometer.quiz.question`]: 'micro:bit をふったことは、どの部品が感じとった？',
    [`${C}mbit-l1-pedometer.quiz.choice1`]: '動きを感じるセンサー（加速度センサー）',
    [`${C}mbit-l1-pedometer.quiz.choice2`]: 'LED',
    [`${C}mbit-l1-pedometer.quiz.choice3`]: 'A ボタン',
    [`${C}mbit-l1-pedometer.quiz.explanation`]:
        'micro:bit には、動きを感じる加速度センサーが入っている。ふったことをセンサーが感じとり、プログラムが数をふやしたよ。',

    [`${C}mbit-l1-dice.name`]: 'ふってサイコロ',
    [`${C}mbit-l1-dice.task`]: 'micro:bit をふったら、1 から 6 までのどれかの数を LED に出そう',
    [`${C}mbit-l1-dice.step1`]: '「MicroBit More」の「[ゆさぶられた] とき」をスクリプトエリアへドラッグしよう。',
    [`${C}mbit-l1-dice.step2`]:
        'その下に「[ ] を表示する」をつなげ、表示するところに「演算」の「1 から 6 までの乱数」を入れよう。',
    [`${C}mbit-l1-dice.step3`]: 'micro:bit を何回かふって、LED に 1 から 6 の数が出るか確かめよう。',
    [`${C}mbit-l1-dice.debug1`]: '7 や 0 が出るときは、乱数の数が「1 から 6」になっているか見よう。',
    [`${C}mbit-l1-dice.debug2`]: '同じ数が続くこともあるよ。何回かふって、いろいろな数が出るか確かめよう。',

    [`${C}mbit-l1-tilt.name`]: 'かたむけてネコを動かそう',
    [`${C}mbit-l1-tilt.task`]: 'micro:bit を左にかたむけるとネコが左へ、右にかたむけると右へ動くようにしよう',
    [`${C}mbit-l1-tilt.step1`]:
        '旗のブロックの下に「ずっと」をつなげ、中に「もし〜なら」を入れて、条件に「MicroBit More」の「[左] に傾いた」を入れよう。',
    [`${C}mbit-l1-tilt.step2`]:
        '「もし」の中に「x 座標を -10 ずつ変える」を入れよう。右も同じように、もう 1 つの「もし」で「[右] に傾いた」なら「x 座標を 10 ずつ変える」にしよう。',
    [`${C}mbit-l1-tilt.step3`]: '緑の旗を押して、micro:bit を左右にかたむけてみよう。',
    [`${C}mbit-l1-tilt.debug1`]: '反対に動くときは、左と右の「x 座標を変える」の数（-10 と 10）を入れかえよう。',
    [`${C}mbit-l1-tilt.debug2`]:
        '動かないときは、「もし」が「ずっと」の中に入っているか、micro:bit がつながっているか見よう。',
};

export const jaHira = {
    'gui.lessons.course.manpokei-wo-tsukurou.name': 'マイクロビットで まんぽけいを つくろう',
    'gui.lessons.course.manpokei-wo-tsukurou.description':
        'micro:bit の LED に もようや えを だし、ふった ことを かんじる センサーで ほすうを かぞえる まんぽけいを つくるよ。micro:bit が いるよ。',
    'gui.lessons.lesson.mbit-l1.name': 'LED と センサーを つかおう',
    'gui.lessons.material.kirakira-ruby-ch6.title':
        '『しょうがくせいから たのしむ きらきら Ruby プログラミング』だい 6 しょう',
    'gui.lessons.material.kirakira-ruby-ch6.note':
        'このあと ほんの だい 6 しょうで、micro:bit を ふると ネコが すすむ「だるまさんが ころんだ」を つくれるよ',
    'gui.lessons.material.kirakira-ruby-ch6.shortTitle': '『きらきらRuby』だい6しょう',
    'gui.lessons.material.kirakira-ruby-ch6.shortNote': '「だるまさんが ころんだ」を つくれるよ',

    [`${C}mbit-l1-heart.name`]: 'LED に もようを だそう',
    [`${C}mbit-l1-heart.task`]:
        'micro:bit を つないで、みどりの はたを おしたら、5×5 の LED に ハートの もようを だそう',
    [`${C}mbit-l1-heart.step1`]:
        'パレットの「MicroBit More」の よこに ある ! の ボタンを おして、micro:bit を つなごう。micro:bit には、せんせいが せんようの プログラムを いれて あるよ。',
    [`${C}mbit-l1-heart.step2`]: '「イベント」の「はたが おされたとき」を スクリプトエリアへ ドラッグしよう。',
    [`${C}mbit-l1-heart.step3`]:
        'はたの ブロックの したに、「MicroBit More」の「[もよう] を ひょうじする」を つなげよう。マスめを おして、ハートの かたちに ひからせよう。',
    [`${C}mbit-l1-heart.step4`]: 'みどりの はたを おして、micro:bit の LED に ハートが でるか たしかめよう。',
    [`${C}mbit-l1-heart.debug1`]:
        'LED が ひからない ときは、MicroBit More の よこの ボタンが みどりの チェックに なって いるか（つながって いるか）みよう。',
    [`${C}mbit-l1-heart.debug2`]: 'ハートの かたちが ちがう ときは、マスめを おして、ひかる マスを なおそう。',

    [`${C}mbit-l1-draw.name`]: 'すきな えを かこう',
    [`${C}mbit-l1-draw.task`]:
        '5×5 の マスめに すきな えを かいて、LED に だそう。\nハートとは ちがう、じぶんだけの えに しよう',
    [`${C}mbit-l1-draw.step1`]:
        'はたの ブロックの したに「[もよう] を ひょうじする」を つなげよう。1 の ハートの プログラムを つかっても いいよ。',
    [`${C}mbit-l1-draw.step2`]:
        'マスめを おして、ひからせる マスを きめよう。かお・どうぶつ・もじ など、なにを かいても いいよ。',
    [`${C}mbit-l1-draw.step3`]: 'みどりの はたを おして、じぶんの えが LED に でるか たしかめよう。',
    [`${C}mbit-l1-draw.debug1`]:
        'どの マスも ひからない ときは、マスめを おして、ひかる マスを 1 つ いじょう つくろう。',
    [`${C}mbit-l1-draw.debug2`]:
        'まえの えが でる ときは、もようを かえた あとに、もう いちど みどりの はたを おそう。',
    [`${C}mbit-l1-draw.quiz.question`]: 'micro:bit の LED には、マスが いくつ あった？',
    [`${C}mbit-l1-draw.quiz.choice1`]: '10 マス（2 × 5）',
    [`${C}mbit-l1-draw.quiz.choice2`]: '25 マス（5 × 5）',
    [`${C}mbit-l1-draw.quiz.choice3`]: '100 マス（10 × 10）',
    [`${C}mbit-l1-draw.quiz.explanation`]:
        'LED は たてに 5 つ、よこに 5 つ ならんで いて、5 × 5 = 25 マス。ひからせる マスを きめて、えや もじを だすよ。',

    [`${C}mbit-l1-pedometer.name`]: 'ふって まんぽけい',
    [`${C}mbit-l1-pedometer.task`]:
        'micro:bit を ふる たびに、へんすう「ほすう」を 1 ふやして、LED に ほすうを だそう。\nみどりの はたで 0 に もどし、3 かいより おおく ふって たしかめよう',
    [`${C}mbit-l1-pedometer.step1`]:
        '「へんすう」で「ほすう」という へんすうを つくろう。「はたが おされたとき」の したに「ほすう を 0 にする」を つなげよう。',
    [`${C}mbit-l1-pedometer.step2`]:
        '「MicroBit More」の「[ゆさぶられた] とき」を スクリプトエリアへ ドラッグしよう。micro:bit を ふると、この ブロックの したが うごくよ。',
    [`${C}mbit-l1-pedometer.step3`]:
        'その したに「ほすう を 1 ずつ かえる」と「[ ] を ひょうじする」を つなげ、ひょうじする ところに へんすう「ほすう」を いれよう。',
    [`${C}mbit-l1-pedometer.step4`]:
        'みどりの はたを おしてから、micro:bit を なんかいか ふって、かずが ふえるか たしかめよう。',
    [`${C}mbit-l1-pedometer.debug1`]:
        'ふっても かずが ふえない ときは、ハットの メニューが「ゆさぶられた」に なって いるか みよう。',
    [`${C}mbit-l1-pedometer.debug2`]:
        'かずが 0 に もどらない ときは、はたの ブロックの したの「ほすう を 0 にする」を みよう。',
    [`${C}mbit-l1-pedometer.quiz.question`]: 'micro:bit を ふった ことは、どの ぶひんが かんじとった？',
    [`${C}mbit-l1-pedometer.quiz.choice1`]: 'うごきを かんじる センサー（かそくど センサー）',
    [`${C}mbit-l1-pedometer.quiz.choice2`]: 'LED',
    [`${C}mbit-l1-pedometer.quiz.choice3`]: 'A ボタン',
    [`${C}mbit-l1-pedometer.quiz.explanation`]:
        'micro:bit には、うごきを かんじる かそくど センサーが はいって いる。ふった ことを センサーが かんじとり、プログラムが かずを ふやしたよ。',

    [`${C}mbit-l1-dice.name`]: 'ふって サイコロ',
    [`${C}mbit-l1-dice.task`]: 'micro:bit を ふったら、1 から 6 までの どれかの かずを LED に だそう',
    [`${C}mbit-l1-dice.step1`]: '「MicroBit More」の「[ゆさぶられた] とき」を スクリプトエリアへ ドラッグしよう。',
    [`${C}mbit-l1-dice.step2`]:
        'その したに「[ ] を ひょうじする」を つなげ、ひょうじする ところに「えんざん」の「1 から 6 までの らんすう」を いれよう。',
    [`${C}mbit-l1-dice.step3`]: 'micro:bit を なんかいか ふって、LED に 1 から 6 の かずが でるか たしかめよう。',
    [`${C}mbit-l1-dice.debug1`]: '7 や 0 が でる ときは、らんすうの かずが「1 から 6」に なって いるか みよう。',
    [`${C}mbit-l1-dice.debug2`]:
        'おなじ かずが つづく ことも あるよ。なんかいか ふって、いろいろな かずが でるか たしかめよう。',

    [`${C}mbit-l1-tilt.name`]: 'かたむけて ネコを うごかそう',
    [`${C}mbit-l1-tilt.task`]:
        'micro:bit を ひだりに かたむけると ネコが ひだりへ、みぎに かたむけると みぎへ うごくように しよう',
    [`${C}mbit-l1-tilt.step1`]:
        'はたの ブロックの したに「ずっと」を つなげ、なかに「もし〜なら」を いれて、じょうけんに「MicroBit More」の「[ひだり] に かたむいた」を いれよう。',
    [`${C}mbit-l1-tilt.step2`]:
        '「もし」の なかに「x ざひょうを -10 ずつ かえる」を いれよう。みぎも おなじように、もう 1 つの「もし」で「[みぎ] に かたむいた」なら「x ざひょうを 10 ずつ かえる」に しよう。',
    [`${C}mbit-l1-tilt.step3`]: 'みどりの はたを おして、micro:bit を ひだりみぎに かたむけて みよう。',
    [`${C}mbit-l1-tilt.debug1`]:
        'はんたいに うごく ときは、ひだりと みぎの「x ざひょうを かえる」の かず（-10 と 10）を いれかえよう。',
    [`${C}mbit-l1-tilt.debug2`]:
        'うごかない ときは、「もし」が「ずっと」の なかに はいって いるか、micro:bit が つながって いるか みよう。',
};

export const en = {
    'gui.lessons.course.manpokei-wo-tsukurou.name': 'Make a Pedometer with micro:bit',
    'gui.lessons.course.manpokei-wo-tsukurou.description':
        'Show patterns and pictures on the LEDs of micro:bit, and make a pedometer that counts steps with the sensor that feels shaking. You need a micro:bit.',
    'gui.lessons.lesson.mbit-l1.name': 'Use the LEDs and the Sensor',
    'gui.lessons.material.kirakira-ruby-ch6.title': 'The book "Kirakira Ruby Programming", Chapter 6',
    'gui.lessons.material.kirakira-ruby-ch6.note':
        'Next, make a game of "Red Light, Green Light" where the cat moves when you shake your micro:bit in Chapter 6 of the book',
    'gui.lessons.material.kirakira-ruby-ch6.shortTitle': '"Kirakira Ruby", Ch. 6',
    'gui.lessons.material.kirakira-ruby-ch6.shortNote': 'Make "Red Light, Green Light"',

    [`${C}mbit-l1-heart.name`]: 'Show a Pattern on the LEDs',
    [`${C}mbit-l1-heart.task`]:
        'Connect your micro:bit, and when the green flag is clicked, show a heart on the 5×5 LEDs',
    [`${C}mbit-l1-heart.step1`]:
        'Click the ! button next to "MicroBit More" in the palette to connect your micro:bit. Your teacher has put the special program on it.',
    [`${C}mbit-l1-heart.step2`]: 'Drag "when flag clicked" from Events to the Code Area.',
    [`${C}mbit-l1-heart.step3`]:
        'Snap "display pattern" from MicroBit More under the flag block. Click the squares to light them in the shape of a heart.',
    [`${C}mbit-l1-heart.step4`]: 'Click the green flag and check that a heart shows on the LEDs of your micro:bit.',
    [`${C}mbit-l1-heart.debug1`]:
        'If the LEDs do not light, check that the button next to MicroBit More shows a green check (connected).',
    [`${C}mbit-l1-heart.debug2`]: 'If the heart looks wrong, click the squares to fix which ones light.',

    [`${C}mbit-l1-draw.name`]: 'Draw Your Own Picture',
    [`${C}mbit-l1-draw.task`]:
        'Draw any picture you like on the 5×5 squares and show it on the LEDs.\nMake your own picture, not the heart',
    [`${C}mbit-l1-draw.step1`]:
        'Snap "display pattern" under the flag block. You can use the program of the heart from challenge 1.',
    [`${C}mbit-l1-draw.step2`]:
        'Click the squares to choose which ones light. A face, an animal or a letter: draw anything you like.',
    [`${C}mbit-l1-draw.step3`]: 'Click the green flag and check that your picture shows on the LEDs.',
    [`${C}mbit-l1-draw.debug1`]: 'If no square lights, click the squares to make at least one light.',
    [`${C}mbit-l1-draw.debug2`]: 'If the old picture shows, click the green flag again after changing the pattern.',
    [`${C}mbit-l1-draw.quiz.question`]: 'How many squares did the LEDs of micro:bit have?',
    [`${C}mbit-l1-draw.quiz.choice1`]: '10 squares (2 × 5)',
    [`${C}mbit-l1-draw.quiz.choice2`]: '25 squares (5 × 5)',
    [`${C}mbit-l1-draw.quiz.choice3`]: '100 squares (10 × 10)',
    [`${C}mbit-l1-draw.quiz.explanation`]:
        'The LEDs are in 5 rows of 5, so 5 × 5 = 25 squares. You choose which ones light to show a picture or a letter.',

    [`${C}mbit-l1-pedometer.name`]: 'Shake Pedometer',
    [`${C}mbit-l1-pedometer.task`]:
        'Each time you shake your micro:bit, add 1 to the variable "steps" and show the steps on the LEDs.\nSet it back to 0 with the green flag, and shake more than 3 times to check',
    [`${C}mbit-l1-pedometer.step1`]:
        'Make a variable "steps" in Variables. Snap "set steps to 0" under "when flag clicked".',
    [`${C}mbit-l1-pedometer.step2`]:
        'Drag "when shaken" from MicroBit More to the Code Area. When you shake your micro:bit, the blocks under it run.',
    [`${C}mbit-l1-pedometer.step3`]:
        'Under it, snap "change steps by 1" and "display", and put the variable "steps" in the display block.',
    [`${C}mbit-l1-pedometer.step4`]:
        'Click the green flag, then shake your micro:bit a few times and check that the number goes up.',
    [`${C}mbit-l1-pedometer.debug1`]: 'If the number does not go up, check that the menu of the hat says "shaken".',
    [`${C}mbit-l1-pedometer.debug2`]:
        'If the number does not go back to 0, check "set steps to 0" under the flag block.',
    [`${C}mbit-l1-pedometer.quiz.question`]: 'Which part of micro:bit felt that you shook it?',
    [`${C}mbit-l1-pedometer.quiz.choice1`]: 'The sensor that feels movement (the accelerometer)',
    [`${C}mbit-l1-pedometer.quiz.choice2`]: 'The LEDs',
    [`${C}mbit-l1-pedometer.quiz.choice3`]: 'The A button',
    [`${C}mbit-l1-pedometer.quiz.explanation`]:
        'micro:bit has an accelerometer that feels movement. The sensor felt the shaking, and the program added to the number.',

    [`${C}mbit-l1-dice.name`]: 'Shake Dice',
    [`${C}mbit-l1-dice.task`]: 'When you shake your micro:bit, show a number from 1 to 6 on the LEDs',
    [`${C}mbit-l1-dice.step1`]: 'Drag "when shaken" from MicroBit More to the Code Area.',
    [`${C}mbit-l1-dice.step2`]: 'Under it, snap "display", and put "pick random 1 to 6" from Operators in it.',
    [`${C}mbit-l1-dice.step3`]:
        'Shake your micro:bit a few times and check that a number from 1 to 6 shows on the LEDs.',
    [`${C}mbit-l1-dice.debug1`]: 'If 7 or 0 shows, check that the random numbers are "1 to 6".',
    [`${C}mbit-l1-dice.debug2`]:
        'The same number can come twice in a row. Shake a few times and check that different numbers show.',

    [`${C}mbit-l1-tilt.name`]: 'Tilt to Move the Cat',
    [`${C}mbit-l1-tilt.task`]:
        'Make the cat move left when you tilt your micro:bit to the left, and right when you tilt it to the right',
    [`${C}mbit-l1-tilt.step1`]:
        'Snap "forever" under the flag block, put "if then" in it, and put "tilted left?" from MicroBit More in the condition.',
    [`${C}mbit-l1-tilt.step2`]:
        'Put "change x by -10" in the "if". Do the same for the right: another "if" with "tilted right?" and "change x by 10".',
    [`${C}mbit-l1-tilt.step3`]: 'Click the green flag and tilt your micro:bit left and right.',
    [`${C}mbit-l1-tilt.debug1`]: 'If the cat moves the other way, swap the numbers (-10 and 10) of "change x by".',
    [`${C}mbit-l1-tilt.debug2`]:
        'If the cat does not move, check that the "if"s are inside "forever" and that your micro:bit is connected.',
};
