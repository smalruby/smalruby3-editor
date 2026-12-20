// コース「ガイドブックをつくろう」（小学 6 年・特定の動作に反応して複数のプログラム・#3702）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 紹介の文と合図の名前は courses.js の GUIDE_WORDS とそろえる。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.guidebook-wo-tsukurou.name': 'ガイドブックをつくろう',
    'gui.lessons.course.guidebook-wo-tsukurou.description':
        '場所を押したら紹介する町のガイドブックをつくるよ。合図で、いくつものスプライトをいっしょに動かし、友達に使ってもらって直そう。',
    'gui.lessons.lesson.guide-l1.name': '町のガイドブック',

    [`${C}guide-l1-intro.name`]: '場所を押したら紹介しよう',
    [`${C}guide-l1-intro.task`]:
        '建物（Buildings）を押したら、「ここは 駅前の 町だよ」「お店が たくさん あるよ」と順に言うようにしよう',
    [`${C}guide-l1-intro.step1`]: 'スプライトリストで、建物（Buildings）を選ぼう。',
    [`${C}guide-l1-intro.step2`]:
        '「イベント」の「このスプライトが押されたとき」の下に、「見た目」の「（ ）と（ ）秒言う」を 2 つつなげて、紹介の文を入れよう。',
    [`${C}guide-l1-intro.step3`]: 'ステージの建物を押して、紹介が順に出るか確かめよう。',
    [`${C}guide-l1-intro.debug1`]:
        '押しても何も言わないときは、いちばん上が「このスプライトが押されたとき」になっているか見よう。',
    [`${C}guide-l1-intro.debug2`]: '木や矢印を押しても何も言わないのは、まだ建物にしかプログラムがないからだよ。',
    [`${C}guide-l1-intro.quiz.question`]: '「このスプライトが押されたとき」のプログラムが動くのはいつ？',
    [`${C}guide-l1-intro.quiz.choice1`]: '緑の旗を押したとき',
    [`${C}guide-l1-intro.quiz.choice2`]: 'ステージで、そのスプライトを押したとき',
    [`${C}guide-l1-intro.quiz.choice3`]: 'どのスプライトを押しても',
    [`${C}guide-l1-intro.quiz.explanation`]:
        'プログラムは、そのスプライトが押されたときだけ動くよ。場所ごとに、押したときのプログラムを作れるね。',

    [`${C}guide-l1-signal.name`]: '合図でページを切りかえよう',
    [`${C}guide-l1-signal.task`]:
        '矢印（Arrow1）を押したら合図「つぎへ」を送り、それを受け取った建物は隠れ、木（Tree1）は出てくるようにしよう。\n緑の旗を押したら、建物だけが見えるはじめのページにもどそう',
    [`${C}guide-l1-signal.step1`]: 'スプライトリストで、矢印（Arrow1）を選ぼう。',
    [`${C}guide-l1-signal.step2`]:
        '「このスプライトが押されたとき」の下に「イベント」の「（ ）を送る」をつなげ、▼ の「新しいメッセージ」で「つぎへ」をつくろう。',
    [`${C}guide-l1-signal.step3`]:
        '建物を選び、「つぎへを受け取ったとき」に「隠す」をつなげよう。緑の旗のときは「表示する」にするよ。',
    [`${C}guide-l1-signal.step4`]:
        '木を選び、緑の旗のときは「隠す」、「つぎへを受け取ったとき」は「表示する」にしよう。',
    [`${C}guide-l1-signal.step5`]:
        '矢印を押したら、どのスプライトがどう動くか予想しよう。緑の旗を押してから矢印を押して、予想どおりか確かめよう。',
    [`${C}guide-l1-signal.debug1`]:
        '矢印を押しても変わらないときは、送る合図と受け取る合図が、どちらも「つぎへ」になっているか見よう。',
    [`${C}guide-l1-signal.debug2`]:
        '旗を押しても木が見えたままのときは、木の旗のプログラムが「隠す」になっているか見よう。',
    [`${C}guide-l1-signal.quiz.question`]: '矢印を 1 回押すと、合図「つぎへ」を受け取ったプログラムはどうなる？',
    [`${C}guide-l1-signal.quiz.choice1`]: '建物のプログラムだけが動く',
    [`${C}guide-l1-signal.quiz.choice2`]: '何も動かない',
    [`${C}guide-l1-signal.quiz.choice3`]: '受け取ったスプライトのプログラムが、それぞれ動く',
    [`${C}guide-l1-signal.quiz.explanation`]:
        '1 つの合図で、受け取ったスプライトのプログラムがいっせいに動くよ。建物は隠れ、木は出てくるように、スプライトごとにちがう動きにできるね。',

    [`${C}guide-l1-fix.name`]: '友達に使ってもらって直そう',
    [`${C}guide-l1-fix.task`]:
        '木の紹介を足したガイドブックを友達に使ってもらったら、「つぎへを押しても木が出てこない」と言われた。木が出てきたら、きっと「木を押しても何も言わない」とも言われるよ。\n予想してから確かめ、ブロックと見くらべて直そう',
    [`${C}guide-l1-fix.step1`]:
        'まず予想しよう。矢印は合図「つぎへ」を送るよ。木が出てきて、押したら紹介するには、木のプログラムがどうなっていればいい？',
    [`${C}guide-l1-fix.step2`]: 'スプライトリストで木（Tree1）を選び、プログラムを読もう。',
    [`${C}guide-l1-fix.step3`]:
        'これが木のプログラム。待っている合図の名前は、矢印が送る「つぎへ」と同じかな？ 紹介は、何をしたときに動くプログラムに入っている？',
    [`${C}guide-l1-fix.step4`]:
        '受け取る合図を ▼ で「つぎへ」にし、紹介のいちばん上を「このスプライトが押されたとき」にかえよう。',
    [`${C}guide-l1-fix.step5`]:
        '緑の旗を押し、矢印を押して木を出してから、木を押して確かめよう。もう一度、友達に使ってもらおう。',
    [`${C}guide-l1-fix.debug1`]:
        '木が出てこないときは、「つぎへを受け取ったとき」の名前を ▼ で選び直そう。「つぎ」と「つぎへ」は別の合図だよ。',
    [`${C}guide-l1-fix.debug2`]:
        '木を押しても何も言わないときは、紹介のいちばん上が「このスプライトが押されたとき」か見よう。「緑の旗が押されたとき」だと、木が隠れているあいだに言いおわってしまうよ。',
    [`${C}guide-l1-fix.quiz.question`]: '友達に使ってもらって、思ったとおりに動かないと言われた。どうする？',
    [`${C}guide-l1-fix.quiz.choice1`]: '同じように動かして確かめ、ブロックと見くらべて直す',
    [`${C}guide-l1-fix.quiz.choice2`]: '友達の使い方がまちがっていると言う',
    [`${C}guide-l1-fix.quiz.choice3`]: 'プログラムをぜんぶ消して、はじめから作る',
    [`${C}guide-l1-fix.quiz.explanation`]:
        '作った人は、思いこみでまちがいに気づきにくいよ。ほかの人に使ってもらうと見つかるね。予想 → 実行 → 見くらべる → 直す、をくり返そう。',

    [`${C}guide-l1-back.name`]: 'もどれるようにしよう',
    [`${C}guide-l1-back.task`]:
        'ボタン（Button2）を足して、押したら合図「もどる」を送ろう。受け取った建物は出てきて、木は隠れるようにしよう',
    [`${C}guide-l1-back.step1`]: '「スプライトを選ぶ」で、ボタン（Button2）を足そう。',
    [`${C}guide-l1-back.step2`]: 'ボタンが押されたときに、新しいメッセージ「もどる」を送ろう。',
    [`${C}guide-l1-back.step3`]: '建物を選び、「もどるを受け取ったとき」に「表示する」をつなげよう。',
    [`${C}guide-l1-back.step4`]: '木を選び、「もどるを受け取ったとき」に「隠す」をつなげよう。',
    [`${C}guide-l1-back.step5`]: '矢印で木のページへ進み、ボタンで建物のページへもどれるか確かめよう。',
    [`${C}guide-l1-back.debug1`]:
        'もどらないときは、ボタンが送る合図と、建物・木が受け取る合図が、どちらも「もどる」か見よう。',
    [`${C}guide-l1-back.debug2`]: '建物と木の両方が見えるときは、木の「もどるを受け取ったとき」が「隠す」か見よう。',

    [`${C}guide-l1-more.name`]: '場所をふやそう',
    [`${C}guide-l1-more.task`]:
        '「スプライトを選ぶ」で場所をもう 1 つ足そう（例: バナナでくだもの屋さん）。合図「つぎへ」で公園といっしょに出てきて、押したら紹介するようにしよう',
    [`${C}guide-l1-more.step1`]: '「スプライトを選ぶ」で、紹介したい場所に合うスプライトを足そう。',
    [`${C}guide-l1-more.step2`]:
        '旗で隠れ、「つぎへを受け取ったとき」に出て、押したら紹介を言うようにしよう。紹介の文は自分で考えてね。住所や自分の名前は書かないでね。',
    [`${C}guide-l1-more.step3`]: '矢印を押して出てきたら、押して紹介を確かめよう。',
    [`${C}guide-l1-more.debug1`]: '出てこないときは、「つぎへを受け取ったとき」に「表示する」をつなげたか見よう。',
    [`${C}guide-l1-more.debug2`]: '木と重なって押しにくいときは、ステージで場所をずらそう。',
};

export const jaHira = {
    'gui.lessons.course.guidebook-wo-tsukurou.name': 'ガイドブックを つくろう',
    'gui.lessons.course.guidebook-wo-tsukurou.description':
        'ばしょを おしたら しょうかいする まちの ガイドブックを つくるよ。あいずで、いくつもの スプライトを いっしょに うごかし、ともだちに つかって もらって なおそう。',
    'gui.lessons.lesson.guide-l1.name': 'まちの ガイドブック',

    [`${C}guide-l1-intro.name`]: 'ばしょを おしたら しょうかいしよう',
    [`${C}guide-l1-intro.task`]:
        'たてもの（Buildings）を おしたら、「ここは えきまえの まちだよ」「おみせが たくさん あるよ」と じゅんに いうように しよう',
    [`${C}guide-l1-intro.step1`]: 'スプライトリストで、たてもの（Buildings）を えらぼう。',
    [`${C}guide-l1-intro.step2`]:
        '「イベント」の「この スプライトが おされた とき」の したに、「みため」の「（ ）と（ ）びょう いう」を 2 つ つなげて、しょうかいの ぶんを いれよう。',
    [`${C}guide-l1-intro.step3`]: 'ステージの たてものを おして、しょうかいが じゅんに でるか たしかめよう。',
    [`${C}guide-l1-intro.debug1`]:
        'おしても なにも いわない ときは、いちばん うえが「この スプライトが おされた とき」に なって いるか みよう。',
    [`${C}guide-l1-intro.debug2`]:
        'きや やじるしを おしても なにも いわないのは、まだ たてものにしか プログラムが ないからだよ。',
    [`${C}guide-l1-intro.quiz.question`]: '「この スプライトが おされた とき」の プログラムが うごくのは いつ？',
    [`${C}guide-l1-intro.quiz.choice1`]: 'みどりの はたを おした とき',
    [`${C}guide-l1-intro.quiz.choice2`]: 'ステージで、その スプライトを おした とき',
    [`${C}guide-l1-intro.quiz.choice3`]: 'どの スプライトを おしても',
    [`${C}guide-l1-intro.quiz.explanation`]:
        'プログラムは、その スプライトが おされた ときだけ うごくよ。ばしょごとに、おした ときの プログラムを つくれるね。',

    [`${C}guide-l1-signal.name`]: 'あいずで ページを きりかえよう',
    [`${C}guide-l1-signal.task`]:
        'やじるし（Arrow1）を おしたら あいず「つぎへ」を おくり、それを うけとった たてものは かくれ、き（Tree1）は でて くるように しよう。\nみどりの はたを おしたら、たてものだけが みえる はじめの ページに もどそう',
    [`${C}guide-l1-signal.step1`]: 'スプライトリストで、やじるし（Arrow1）を えらぼう。',
    [`${C}guide-l1-signal.step2`]:
        '「この スプライトが おされた とき」の したに「イベント」の「（ ）を おくる」を つなげ、▼ の「あたらしい メッセージ」で「つぎへ」を つくろう。',
    [`${C}guide-l1-signal.step3`]:
        'たてものを えらび、「つぎへを うけとった とき」に「かくす」を つなげよう。みどりの はたの ときは「ひょうじする」に するよ。',
    [`${C}guide-l1-signal.step4`]:
        'きを えらび、みどりの はたの ときは「かくす」、「つぎへを うけとった とき」は「ひょうじする」に しよう。',
    [`${C}guide-l1-signal.step5`]:
        'やじるしを おしたら、どの スプライトが どう うごくか よそうしよう。みどりの はたを おしてから やじるしを おして、よそうどおりか たしかめよう。',
    [`${C}guide-l1-signal.debug1`]:
        'やじるしを おしても かわらない ときは、おくる あいずと うけとる あいずが、どちらも「つぎへ」に なって いるか みよう。',
    [`${C}guide-l1-signal.debug2`]:
        'はたを おしても きが みえた ままの ときは、きの はたの プログラムが「かくす」に なって いるか みよう。',
    [`${C}guide-l1-signal.quiz.question`]:
        'やじるしを 1 かい おすと、あいず「つぎへ」を うけとった プログラムは どう なる？',
    [`${C}guide-l1-signal.quiz.choice1`]: 'たてものの プログラムだけが うごく',
    [`${C}guide-l1-signal.quiz.choice2`]: 'なにも うごかない',
    [`${C}guide-l1-signal.quiz.choice3`]: 'うけとった スプライトの プログラムが、それぞれ うごく',
    [`${C}guide-l1-signal.quiz.explanation`]:
        '1 つの あいずで、うけとった スプライトの プログラムが いっせいに うごくよ。たてものは かくれ、きは でて くるように、スプライトごとに ちがう うごきに できるね。',

    [`${C}guide-l1-fix.name`]: 'ともだちに つかって もらって なおそう',
    [`${C}guide-l1-fix.task`]:
        'きの しょうかいを たした ガイドブックを ともだちに つかって もらったら、「つぎへを おしても きが でて こない」と いわれた。きが でて きたら、きっと「きを おしても なにも いわない」とも いわれるよ。\nよそうしてから たしかめ、ブロックと みくらべて なおそう',
    [`${C}guide-l1-fix.step1`]:
        'まず よそうしよう。やじるしは あいず「つぎへ」を おくるよ。きが でて きて、おしたら しょうかいするには、きの プログラムが どう なって いれば いい？',
    [`${C}guide-l1-fix.step2`]: 'スプライトリストで き（Tree1）を えらび、プログラムを よもう。',
    [`${C}guide-l1-fix.step3`]:
        'これが きの プログラム。まって いる あいずの なまえは、やじるしが おくる「つぎへ」と おなじかな？ しょうかいは、なにを した ときに うごく プログラムに はいって いる？',
    [`${C}guide-l1-fix.step4`]:
        'うけとる あいずを ▼ で「つぎへ」に し、しょうかいの いちばん うえを「この スプライトが おされた とき」に かえよう。',
    [`${C}guide-l1-fix.step5`]:
        'みどりの はたを おし、やじるしを おして きを だしてから、きを おして たしかめよう。もう いちど、ともだちに つかって もらおう。',
    [`${C}guide-l1-fix.debug1`]:
        'きが でて こない ときは、「つぎへを うけとった とき」の なまえを ▼ で えらびなおそう。「つぎ」と「つぎへ」は べつの あいずだよ。',
    [`${C}guide-l1-fix.debug2`]:
        'きを おしても なにも いわない ときは、しょうかいの いちばん うえが「この スプライトが おされた とき」か みよう。「みどりの はたが おされた とき」だと、きが かくれて いる あいだに いいおわって しまうよ。',
    [`${C}guide-l1-fix.quiz.question`]:
        'ともだちに つかって もらって、おもった とおりに うごかないと いわれた。どう する？',
    [`${C}guide-l1-fix.quiz.choice1`]: 'おなじように うごかして たしかめ、ブロックと みくらべて なおす',
    [`${C}guide-l1-fix.quiz.choice2`]: 'ともだちの つかいかたが まちがって いると いう',
    [`${C}guide-l1-fix.quiz.choice3`]: 'プログラムを ぜんぶ けして、はじめから つくる',
    [`${C}guide-l1-fix.quiz.explanation`]:
        'つくった ひとは、おもいこみで まちがいに きづきにくいよ。ほかの ひとに つかって もらうと みつかるね。よそう → じっこう → みくらべる → なおす、を くりかえそう。',

    [`${C}guide-l1-back.name`]: 'もどれるように しよう',
    [`${C}guide-l1-back.task`]:
        'ボタン（Button2）を たして、おしたら あいず「もどる」を おくろう。うけとった たてものは でて きて、きは かくれるように しよう',
    [`${C}guide-l1-back.step1`]: '「スプライトを えらぶ」で、ボタン（Button2）を たそう。',
    [`${C}guide-l1-back.step2`]: 'ボタンが おされた ときに、あたらしい メッセージ「もどる」を おくろう。',
    [`${C}guide-l1-back.step3`]: 'たてものを えらび、「もどるを うけとった とき」に「ひょうじする」を つなげよう。',
    [`${C}guide-l1-back.step4`]: 'きを えらび、「もどるを うけとった とき」に「かくす」を つなげよう。',
    [`${C}guide-l1-back.step5`]:
        'やじるしで きの ページへ すすみ、ボタンで たてものの ページへ もどれるか たしかめよう。',
    [`${C}guide-l1-back.debug1`]:
        'もどらない ときは、ボタンが おくる あいずと、たてもの・きが うけとる あいずが、どちらも「もどる」か みよう。',
    [`${C}guide-l1-back.debug2`]:
        'たてものと きの りょうほうが みえる ときは、きの「もどるを うけとった とき」が「かくす」か みよう。',

    [`${C}guide-l1-more.name`]: 'ばしょを ふやそう',
    [`${C}guide-l1-more.task`]:
        '「スプライトを えらぶ」で ばしょを もう 1 つ たそう（れい: バナナで くだものやさん）。あいず「つぎへ」で こうえんと いっしょに でて きて、おしたら しょうかいするように しよう',
    [`${C}guide-l1-more.step1`]: '「スプライトを えらぶ」で、しょうかいしたい ばしょに あう スプライトを たそう。',
    [`${C}guide-l1-more.step2`]:
        'はたで かくれ、「つぎへを うけとった とき」に でて、おしたら しょうかいを いうように しよう。しょうかいの ぶんは じぶんで かんがえてね。じゅうしょや じぶんの なまえは かかないでね。',
    [`${C}guide-l1-more.step3`]: 'やじるしを おして でて きたら、おして しょうかいを たしかめよう。',
    [`${C}guide-l1-more.debug1`]:
        'でて こない ときは、「つぎへを うけとった とき」に「ひょうじする」を つなげたか みよう。',
    [`${C}guide-l1-more.debug2`]: 'きと かさなって おしにくい ときは、ステージで ばしょを ずらそう。',
};

export const en = {
    'gui.lessons.course.guidebook-wo-tsukurou.name': 'Make a Guidebook',
    'gui.lessons.course.guidebook-wo-tsukurou.description':
        'Make a town guidebook that tells about a place when you click it. Move many sprites together with a message, and have a friend use it to find what to fix.',
    'gui.lessons.lesson.guide-l1.name': 'A Town Guidebook',

    [`${C}guide-l1-intro.name`]: 'Tell About a Place When Clicked',
    [`${C}guide-l1-intro.task`]:
        'When the Buildings sprite is clicked, make it say "This is the town by the station" and then "There are many shops"',
    [`${C}guide-l1-intro.step1`]: 'Choose the Buildings sprite in the sprite list.',
    [`${C}guide-l1-intro.step2`]:
        'Under "when this sprite clicked" in Events, put two "say ( ) for ( ) seconds" blocks from Looks and type the sentences.',
    [`${C}guide-l1-intro.step3`]: 'Click the buildings on the stage and check that the sentences come out in order.',
    [`${C}guide-l1-intro.debug1`]: 'If nothing is said, check that the top block is "when this sprite clicked".',
    [`${C}guide-l1-intro.debug2`]:
        'Clicking the tree or the arrow says nothing because only the buildings have a program yet.',
    [`${C}guide-l1-intro.quiz.question`]: 'When does a "when this sprite clicked" program run?',
    [`${C}guide-l1-intro.quiz.choice1`]: 'When you click the green flag',
    [`${C}guide-l1-intro.quiz.choice2`]: 'When you click that sprite on the stage',
    [`${C}guide-l1-intro.quiz.choice3`]: 'When you click any sprite',
    [`${C}guide-l1-intro.quiz.explanation`]:
        'The program runs only when that sprite is clicked. You can make a program for each place.',

    [`${C}guide-l1-signal.name`]: 'Turn the Page with a Message',
    [`${C}guide-l1-signal.task`]:
        'When the arrow (Arrow1) is clicked, broadcast the message "next". The buildings hide and the tree (Tree1) shows when they receive it.\nWhen the green flag is clicked, go back to the first page with only the buildings',
    [`${C}guide-l1-signal.step1`]: 'Choose the arrow (Arrow1) in the sprite list.',
    [`${C}guide-l1-signal.step2`]:
        'Under "when this sprite clicked", put "broadcast ( )" from Events and make a new message "next" with the ▼.',
    [`${C}guide-l1-signal.step3`]:
        'Choose the buildings and put "hide" under "when I receive next". On the green flag, "show" them.',
    [`${C}guide-l1-signal.step4`]:
        'Choose the tree. On the green flag, "hide" it, and on "when I receive next", "show" it.',
    [`${C}guide-l1-signal.step5`]:
        'Predict which sprites move and how when you click the arrow. Click the green flag, then the arrow, and check.',
    [`${C}guide-l1-signal.debug1`]:
        'If nothing changes, check that the message you broadcast and the message you receive are both "next".',
    [`${C}guide-l1-signal.debug2`]:
        'If the tree stays after the green flag, check that the tree hides in its green flag program.',
    [`${C}guide-l1-signal.quiz.question`]:
        'You click the arrow once. What happens to the programs that receive "next"?',
    [`${C}guide-l1-signal.quiz.choice1`]: 'Only the program of the buildings runs',
    [`${C}guide-l1-signal.quiz.choice2`]: 'Nothing runs',
    [`${C}guide-l1-signal.quiz.choice3`]: 'The program of each sprite that receives it runs',
    [`${C}guide-l1-signal.quiz.explanation`]:
        'One message runs the programs of all the sprites that receive it. Each sprite can do something different: the buildings hide and the tree shows.',

    [`${C}guide-l1-fix.name`]: 'Have a Friend Use It and Fix It',
    [`${C}guide-l1-fix.task`]:
        'You added the tree to the guidebook and a friend tried it: "The tree does not show when I click next". Once the tree shows, your friend will surely say "The tree says nothing when I click it" too.\nPredict, check, compare with the blocks, and fix it',
    [`${C}guide-l1-fix.step1`]:
        'Predict first. The arrow broadcasts "next". What should the program of the tree be, so that it shows and tells about the park when clicked?',
    [`${C}guide-l1-fix.step2`]: 'Choose the tree (Tree1) in the sprite list and read its program.',
    [`${C}guide-l1-fix.step3`]:
        'This is the program of the tree. Is the message it waits for the same as "next" that the arrow broadcasts? What makes the sentences run?',
    [`${C}guide-l1-fix.step4`]:
        'Choose "next" with the ▼ of the receiving block, and change the top of the sentences to "when this sprite clicked".',
    [`${C}guide-l1-fix.step5`]:
        'Click the green flag, click the arrow to show the tree, then click the tree to check. Have your friend try it again.',
    [`${C}guide-l1-fix.debug1`]:
        'If the tree does not show, choose the name of "when I receive" again with the ▼. "nxt" and "next" are different messages.',
    [`${C}guide-l1-fix.debug2`]:
        'If the tree says nothing when clicked, check that the top of its sentences is "when this sprite clicked". With "when green flag clicked", the tree finishes talking while it is hidden.',
    [`${C}guide-l1-fix.quiz.question`]:
        'A friend used your program and said it does not work as expected. What do you do?',
    [`${C}guide-l1-fix.quiz.choice1`]: 'Run it the same way, compare with the blocks, and fix it',
    [`${C}guide-l1-fix.quiz.choice2`]: 'Tell your friend they used it wrong',
    [`${C}guide-l1-fix.quiz.choice3`]: 'Delete the whole program and start over',
    [`${C}guide-l1-fix.quiz.explanation`]:
        'The maker often misses mistakes. Other people who use it find them. Repeat: predict, run, compare, and fix.',

    [`${C}guide-l1-back.name`]: 'Make It Go Back',
    [`${C}guide-l1-back.task`]:
        'Add a button (Button2) that broadcasts the message "back" when clicked. When they receive it, the buildings show and the tree hides',
    [`${C}guide-l1-back.step1`]: 'Add a button (Button2) with "Choose a Sprite".',
    [`${C}guide-l1-back.step2`]: 'When the button is clicked, broadcast a new message "back".',
    [`${C}guide-l1-back.step3`]: 'Choose the buildings and put "show" under "when I receive back".',
    [`${C}guide-l1-back.step4`]: 'Choose the tree and put "hide" under "when I receive back".',
    [`${C}guide-l1-back.step5`]:
        'Go to the page of the tree with the arrow and check that the button takes you back to the buildings.',
    [`${C}guide-l1-back.debug1`]:
        'If it does not go back, check that the button broadcasts "back" and the buildings and the tree receive "back".',
    [`${C}guide-l1-back.debug2`]: 'If you see both, check that the tree hides on "when I receive back".',

    [`${C}guide-l1-more.name`]: 'Add a Place',
    [`${C}guide-l1-more.task`]:
        'Add one more place with "Choose a Sprite" (for example, Bananas for a fruit shop). It shows with the park on "next" and tells about itself when clicked',
    [`${C}guide-l1-more.step1`]: 'Add a sprite for the place you want to tell about with "Choose a Sprite".',
    [`${C}guide-l1-more.step2`]:
        'Make it hide on the green flag, show on "when I receive next", and say sentences when clicked. Write your own sentences. Do not write your address or your name.',
    [`${C}guide-l1-more.step3`]: 'Click the arrow to show it, then click it to check the sentences.',
    [`${C}guide-l1-more.debug1`]: 'If it does not show, check that "show" is under "when I receive next".',
    [`${C}guide-l1-more.debug2`]: 'If it is hard to click because it is on the tree, move it on the stage.',
};
