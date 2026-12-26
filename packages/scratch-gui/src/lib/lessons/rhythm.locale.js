// コース「リズムをつくろう」（音楽・小学 3 年・書籍の第 2 章への入り口・#2796）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 拍は 4 分音符 = 1 拍・8 分音符 = 0.5 拍（Scratch の数え方）。書籍の Ruby の 0.25 とのちがいは 1 の 2 ページ目と 3 のクイズで言う。
// ブロックの名前は日本語の UI の表示（「スネアドラムのドラムを 1 拍鳴らす」「1 拍休む」「楽器を…にする」）にそろえる。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.rizumu-wo-tsukurou.name': 'リズムをつくろう',
    'gui.lessons.course.rizumu-wo-tsukurou.description':
        'ドラムを鳴らすブロックと休むブロックで 4 拍のリズムを作り、くり返して曲にするよ。',
    'gui.lessons.lesson.rhythm-l1.name': 'ドラムでリズムを組み立てよう',
    'gui.lessons.material.kirakira-ruby-ch2.title': '『小学生から楽しむ きらきら Ruby プログラミング』第 2 章',
    'gui.lessons.material.kirakira-ruby-ch2.note':
        'このあと本の第 2 章で、けんばんの絵をならべて電子オルガンを作れるよ',
    'gui.lessons.material.kirakira-ruby-ch2.shortTitle': '『きらきらRuby』第2章',
    'gui.lessons.material.kirakira-ruby-ch2.shortNote': '電子オルガンを作れるよ',

    [`${C}rhythm-l1-beat.name`]: '4 拍のリズムを鳴らそう',
    [`${C}rhythm-l1-beat.task`]:
        '旗を押したら、「タン・タン・タン・ウン」と 4 拍のリズムをドラムで鳴らそう。\n「タン」はドラムを 1 拍鳴らす、「ウン」は 1 拍休むだよ',
    [`${C}rhythm-l1-beat.step1`]: '「イベント」の「旗が押されたとき」をスクリプトエリアへドラッグしよう。',
    [`${C}rhythm-l1-beat.step2`]:
        '「音楽」の「スネアドラムのドラムを 1 拍鳴らす」を旗のブロックの下につなげよう。1 拍は 4 分音符 1 つ分の長さだよ。本や Ruby のプログラムでは、1 小節を 1 として 4 分音符を 0.25 と書くこともあるよ。',
    [`${C}rhythm-l1-beat.step3`]:
        'ドラムのブロックを 3 つにして、さいごに「1 拍休む」をつなげよう。「タン・タン・タン・ウン」の 4 拍になるね。',
    [`${C}rhythm-l1-beat.step4`]: '緑の旗を押して、リズムを聞いてみよう。',
    [`${C}rhythm-l1-beat.debug1`]:
        '音が聞こえないときは、パソコンの音の大きさと、ヘッドホンがつながっているかを見よう。',
    [`${C}rhythm-l1-beat.debug2`]: 'リズムが速すぎるときは、拍の数が 1 になっているか見よう。',
    [`${C}rhythm-l1-beat.quiz.question`]: '「タン・タン・タン・ウン」は、何拍かな？',
    [`${C}rhythm-l1-beat.quiz.choice1`]: '3 拍',
    [`${C}rhythm-l1-beat.quiz.choice2`]: '4 拍',
    [`${C}rhythm-l1-beat.quiz.choice3`]: '5 拍',
    [`${C}rhythm-l1-beat.quiz.explanation`]:
        '「タン」が 3 つで 3 拍、「ウン」（休み）も 1 拍と数えるよ。休みも合わせて 4 拍だね。',

    [`${C}rhythm-l1-repeat.name`]: 'くり返して 4 小節にしよう',
    [`${C}rhythm-l1-repeat.task`]:
        '1 の「タン・タン・タン・ウン」（1 小節）を、「繰り返す」で 4 回鳴らそう。\n同じブロックを 4 回ならべなくても、くり返しで短く書けるよ',
    [`${C}rhythm-l1-repeat.step1`]: '旗のブロックの下に、1 と同じ「タン・タン・タン・ウン」を作ろう。',
    [`${C}rhythm-l1-repeat.step2`]:
        '「制御」の「10 回繰り返す」を旗のブロックの下につなげ、4 つのブロックを中に入れよう。回数は 4 にかえるよ。',
    [`${C}rhythm-l1-repeat.step3`]: '緑の旗を押して、4 小節鳴るか聞いてみよう。',
    [`${C}rhythm-l1-repeat.debug1`]:
        '1 小節しか鳴らないときは、ドラムと休むのブロックが「繰り返す」の中に入っているか見よう。',
    [`${C}rhythm-l1-repeat.debug2`]: '長く鳴りすぎるときは、「繰り返す」の回数が 4 になっているか見よう。',

    [`${C}rhythm-l1-ending.name`]: '最後だけ変えよう',
    [`${C}rhythm-l1-ending.task`]:
        '「タン・タン・タン・ウン」を 3 回くり返したあと、最後の小節だけ「タン・タタ・タン・ウン」にして終わろう。\n「タタ」は 8 分音符 2 つ。1 拍を半分ずつに分けるよ',
    [`${C}rhythm-l1-ending.step1`]: '2 のプログラムから始めよう。「繰り返す」の回数を 3 にかえるよ。',
    [`${C}rhythm-l1-ending.step2`]:
        '「繰り返す」の下（外）に、もう 1 小節の「タン・タン・タン・ウン」をつなげよう。これが最後の小節だよ。',
    [`${C}rhythm-l1-ending.step3`]:
        '最後の小節の 2 つ目の「タン」を「タタ」にしよう。ドラムを 0.5 拍鳴らすブロックを 2 つにするよ。8 分音符は 0.5 拍、2 つで 1 拍だね。',
    [`${C}rhythm-l1-ending.step4`]: '緑の旗を押して、最後の小節だけリズムが変わるか聞いてみよう。',
    [`${C}rhythm-l1-ending.debug1`]: '毎回「タタ」になるときは、最後の小節が「繰り返す」の外（下）にあるか見よう。',
    [`${C}rhythm-l1-ending.debug2`]:
        '最後の小節が長いときは、「タタ」の 2 つのドラムが 0.5 拍ずつになっているか見よう。',
    [`${C}rhythm-l1-ending.quiz.question`]: 'スモウルビーで、8 分音符は何拍かな？',
    [`${C}rhythm-l1-ending.quiz.choice1`]: '1 拍',
    [`${C}rhythm-l1-ending.quiz.choice2`]: '0.5 拍',
    [`${C}rhythm-l1-ending.quiz.choice3`]: '2 拍',
    [`${C}rhythm-l1-ending.quiz.explanation`]:
        '4 分音符が 1 拍なので、その半分の 8 分音符は 0.5 拍。本や Ruby のプログラムで 4 分音符を 0.25 と書くときは、8 分音符は 0.125 になるよ。',
    // まちがいをなおそう（#3704）
    [`${C}rhythm-l1-fix.name`]: 'まちがいをなおそう',
    [`${C}rhythm-l1-fix.task`]:
        '「タン・タン・タン・ウン」を 4 小節鳴らすはずのプログラムに、まちがいがあるよ。\n何小節鳴るか予想して聞いてから、なおそう',
    [`${C}rhythm-l1-fix.step1`]:
        'プログラムを読んで、何小節鳴るか予想しよう。予想したら、緑の旗を押して、小節を数えながら聞いてみよう。',
    [`${C}rhythm-l1-fix.step2`]:
        '4 小節鳴らしたいのに、3 小節で終わったね。予想・鳴らしたい数とちがったところが、まちがい。「繰り返す」の回数を 4 になおそう。',
    [`${C}rhythm-l1-fix.step3`]: '緑の旗を押して、4 小節鳴るか聞いてみよう。',
    [`${C}rhythm-l1-fix.debug1`]: '小節の数が変わらないときは、「繰り返す」の数を 4 にしたか見よう。',
    [`${C}rhythm-l1-fix.debug2`]:
        'リズムがくずれたときは、「繰り返す」の中のドラムと休みを動かしていないか見よう。中身は「タン・タン・タン・ウン」のままでいいよ。',
    [`${C}rhythm-l1-fix.quiz.question`]: 'まちがいをなおせたね。思ったとおりに鳴らないとき、はじめにすることは？',
    [`${C}rhythm-l1-fix.quiz.choice1`]: 'ブロックを全部消して、はじめから作り直す',
    [`${C}rhythm-l1-fix.quiz.choice2`]: '何が鳴るか予想して聞き、予想とちがうところを探す',
    [`${C}rhythm-l1-fix.quiz.choice3`]: '音を大きくする',
    [`${C}rhythm-l1-fix.quiz.explanation`]:
        '予想する → 実行する → 照らし合わせる → 直す。予想とちがったところに、まちがいがかくれているよ。',

    [`${C}rhythm-l1-together.name`]: '2 つの楽器をいっしょに鳴らそう',
    [`${C}rhythm-l1-together.task`]:
        '旗を押したら、バスドラムとハイハットが同時にリズムを刻むようにしよう。\n旗のスクリプトを 2 つ作ると、2 つが同時に動くよ',
    [`${C}rhythm-l1-together.step1`]:
        '旗のスクリプトを 1 つ作ろう。「繰り返す」の中で、ドラムの ▼ を「バスドラム」にして、1 拍ずつ鳴らすよ。',
    [`${C}rhythm-l1-together.step2`]:
        'もう 1 つ「旗が押されたとき」を置いて、「ハイハット」を 0.5 拍ずつ鳴らそう。ハイハットは、バスドラムの 2 倍の回数くり返すと、同じ長さになるよ。',
    [`${C}rhythm-l1-together.step3`]: '緑の旗を押して、2 つの音が重なって聞こえるか確かめよう。',
    [`${C}rhythm-l1-together.debug1`]:
        '片方しか鳴らないときは、2 つのスクリプトのどちらにも「旗が押されたとき」があるか見よう。',
    [`${C}rhythm-l1-together.debug2`]: '音が同じに聞こえるときは、ドラムの ▼ の種類を見よう。',

    [`${C}rhythm-l1-melody.name`]: 'キーでメロディを鳴らそう',
    [`${C}rhythm-l1-melody.task`]:
        '1 のキーでド、2 のキーでレ、3 のキーでミを鳴らそう。\n楽器は、好きなものをえらんでね。キーを押して、かんたんな曲をひいてみよう',
    [`${C}rhythm-l1-melody.step1`]:
        '「イベント」の「1 キーが押されたとき」を置き、「音楽」の「60 の音符を 1 拍鳴らす」をつなげよう。60 はドの音だよ。',
    [`${C}rhythm-l1-melody.step2`]:
        '同じように、2 のキーでレ（62）、3 のキーでミ（64）を鳴らすスクリプトを作ろう。数を押すと、けんばんでえらべるよ。',
    [`${C}rhythm-l1-melody.step3`]:
        '「旗が押されたとき」の下に「楽器を ピアノ にする」をつなげ、▼ で好きな楽器をえらぼう。',
    [`${C}rhythm-l1-melody.step4`]:
        '緑の旗を押して楽器を決めたら、1・2・3 のキーを押して、ド・レ・ミが鳴るか確かめよう。',
    [`${C}rhythm-l1-melody.debug1`]:
        'キーを押しても鳴らないときは、ステージを 1 回クリックしてから、もう一度キーを押そう。',
    [`${C}rhythm-l1-melody.debug2`]: '楽器が変わらないときは、緑の旗を押したか見よう。',
};

export const jaHira = {
    'gui.lessons.course.rizumu-wo-tsukurou.name': 'リズムを つくろう',
    'gui.lessons.course.rizumu-wo-tsukurou.description':
        'ドラムを ならす ブロックと やすむ ブロックで 4 はくの リズムを つくり、くりかえして きょくに するよ。',
    'gui.lessons.lesson.rhythm-l1.name': 'ドラムで リズムを くみたてよう',
    'gui.lessons.material.kirakira-ruby-ch2.title':
        '『しょうがくせいから たのしむ きらきら Ruby プログラミング』だい 2 しょう',
    'gui.lessons.material.kirakira-ruby-ch2.note':
        'このあと ほんの だい 2 しょうで、けんばんの えを ならべて でんしオルガンを つくれるよ',
    'gui.lessons.material.kirakira-ruby-ch2.shortTitle': '『きらきらRuby』だい2しょう',
    'gui.lessons.material.kirakira-ruby-ch2.shortNote': 'でんしオルガンを つくれるよ',

    [`${C}rhythm-l1-beat.name`]: '4 はくの リズムを ならそう',
    [`${C}rhythm-l1-beat.task`]:
        'はたを おしたら、「タン・タン・タン・ウン」と 4 はくの リズムを ドラムで ならそう。\n「タン」は ドラムを 1 はく ならす、「ウン」は 1 はく やすむだよ',
    [`${C}rhythm-l1-beat.step1`]: '「イベント」の「はたが おされたとき」を スクリプトエリアへ ドラッグしよう。',
    [`${C}rhythm-l1-beat.step2`]:
        '「おんがく」の「スネアドラムの ドラムを 1 はくならす」を はたの ブロックの したに つなげよう。1 はくは 4 ぶおんぷ 1 つぶんの ながさだよ。ほんや Ruby の プログラムでは、1 しょうせつを 1 として 4 ぶおんぷを 0.25 と かく ことも あるよ。',
    [`${C}rhythm-l1-beat.step3`]:
        'ドラムの ブロックを 3 つに して、さいごに「1 はくやすむ」を つなげよう。「タン・タン・タン・ウン」の 4 はくに なるね。',
    [`${C}rhythm-l1-beat.step4`]: 'みどりの はたを おして、リズムを きいて みよう。',
    [`${C}rhythm-l1-beat.debug1`]:
        'おとが きこえない ときは、パソコンの おとの おおきさと、ヘッドホンが つながって いるかを みよう。',
    [`${C}rhythm-l1-beat.debug2`]: 'リズムが はやすぎる ときは、はくの かずが 1 に なって いるか みよう。',
    [`${C}rhythm-l1-beat.quiz.question`]: '「タン・タン・タン・ウン」は、なんはくかな？',
    [`${C}rhythm-l1-beat.quiz.choice1`]: '3 はく',
    [`${C}rhythm-l1-beat.quiz.choice2`]: '4 はく',
    [`${C}rhythm-l1-beat.quiz.choice3`]: '5 はく',
    [`${C}rhythm-l1-beat.quiz.explanation`]:
        '「タン」が 3 つで 3 はく、「ウン」（やすみ）も 1 はくと かぞえるよ。やすみも あわせて 4 はくだね。',

    [`${C}rhythm-l1-repeat.name`]: 'くりかえして 4 しょうせつに しよう',
    [`${C}rhythm-l1-repeat.task`]:
        '1 の「タン・タン・タン・ウン」（1 しょうせつ）を、「くりかえす」で 4 かい ならそう。\nおなじ ブロックを 4 かい ならべなくても、くりかえしで みじかく かけるよ',
    [`${C}rhythm-l1-repeat.step1`]: 'はたの ブロックの したに、1 と おなじ「タン・タン・タン・ウン」を つくろう。',
    [`${C}rhythm-l1-repeat.step2`]:
        '「せいぎょ」の「10 かいくりかえす」を はたの ブロックの したに つなげ、4 つの ブロックを なかに いれよう。かいすうは 4 に かえるよ。',
    [`${C}rhythm-l1-repeat.step3`]: 'みどりの はたを おして、4 しょうせつ なるか きいて みよう。',
    [`${C}rhythm-l1-repeat.debug1`]:
        '1 しょうせつしか ならない ときは、ドラムと やすむの ブロックが「くりかえす」の なかに はいって いるか みよう。',
    [`${C}rhythm-l1-repeat.debug2`]:
        'ながく なりすぎる ときは、「くりかえす」の かいすうが 4 に なって いるか みよう。',

    [`${C}rhythm-l1-ending.name`]: 'さいごだけ かえよう',
    [`${C}rhythm-l1-ending.task`]:
        '「タン・タン・タン・ウン」を 3 かい くりかえした あと、さいごの しょうせつだけ「タン・タタ・タン・ウン」に して おわろう。\n「タタ」は 8 ぶおんぷ 2 つ。1 はくを はんぶんずつに わけるよ',
    [`${C}rhythm-l1-ending.step1`]: '2 の プログラムから はじめよう。「くりかえす」の かいすうを 3 に かえるよ。',
    [`${C}rhythm-l1-ending.step2`]:
        '「くりかえす」の した（そと）に、もう 1 しょうせつの「タン・タン・タン・ウン」を つなげよう。これが さいごの しょうせつだよ。',
    [`${C}rhythm-l1-ending.step3`]:
        'さいごの しょうせつの 2 つめの「タン」を「タタ」に しよう。ドラムを 0.5 はく ならす ブロックを 2 つに するよ。8 ぶおんぷは 0.5 はく、2 つで 1 はくだね。',
    [`${C}rhythm-l1-ending.step4`]:
        'みどりの はたを おして、さいごの しょうせつだけ リズムが かわるか きいて みよう。',
    [`${C}rhythm-l1-ending.debug1`]:
        'まいかい「タタ」に なる ときは、さいごの しょうせつが「くりかえす」の そと（した）に あるか みよう。',
    [`${C}rhythm-l1-ending.debug2`]:
        'さいごの しょうせつが ながい ときは、「タタ」の 2 つの ドラムが 0.5 はくずつに なって いるか みよう。',
    [`${C}rhythm-l1-ending.quiz.question`]: 'スモウルビーで、8 ぶおんぷは なんはくかな？',
    [`${C}rhythm-l1-ending.quiz.choice1`]: '1 はく',
    [`${C}rhythm-l1-ending.quiz.choice2`]: '0.5 はく',
    [`${C}rhythm-l1-ending.quiz.choice3`]: '2 はく',
    [`${C}rhythm-l1-ending.quiz.explanation`]:
        '4 ぶおんぷが 1 はくなので、その はんぶんの 8 ぶおんぷは 0.5 はく。ほんや Ruby の プログラムで 4 ぶおんぷを 0.25 と かく ときは、8 ぶおんぷは 0.125 に なるよ。',
    // まちがいをなおそう（#3704）
    [`${C}rhythm-l1-fix.name`]: 'まちがいを なおそう',
    [`${C}rhythm-l1-fix.task`]:
        '「タン・タン・タン・ウン」を 4 しょうせつ ならす はずの プログラムに、まちがいが あるよ。\nなんしょうせつ なるか よそうして きいてから、なおそう',
    [`${C}rhythm-l1-fix.step1`]:
        'プログラムを よんで、なんしょうせつ なるか よそうしよう。よそうしたら、みどりの はたを おして、しょうせつを かぞえながら きいて みよう。',
    [`${C}rhythm-l1-fix.step2`]:
        '4 しょうせつ ならしたいのに、3 しょうせつで おわったね。よそう・ならしたい かずと ちがった ところが、まちがい。「くりかえす」の かいすうを 4 に なおそう。',
    [`${C}rhythm-l1-fix.step3`]: 'みどりの はたを おして、4 しょうせつ なるか きいて みよう。',
    [`${C}rhythm-l1-fix.debug1`]:
        'しょうせつの かずが かわらない ときは、「くりかえす」の かずを 4 に したか みよう。',
    [`${C}rhythm-l1-fix.debug2`]:
        'リズムが くずれた ときは、「くりかえす」の なかの ドラムと やすみを うごかして いないか みよう。なかみは「タン・タン・タン・ウン」の ままで いいよ。',
    [`${C}rhythm-l1-fix.quiz.question`]:
        'まちがいを なおせたね。おもった とおりに ならない とき、はじめに する ことは？',
    [`${C}rhythm-l1-fix.quiz.choice1`]: 'ブロックを ぜんぶ けして、はじめから つくりなおす',
    [`${C}rhythm-l1-fix.quiz.choice2`]: 'なにが なるか よそうして きき、よそうと ちがう ところを さがす',
    [`${C}rhythm-l1-fix.quiz.choice3`]: 'おとを おおきく する',
    [`${C}rhythm-l1-fix.quiz.explanation`]:
        'よそうする → じっこうする → てらしあわせる → なおす。よそうと ちがった ところに、まちがいが かくれて いるよ。',

    [`${C}rhythm-l1-together.name`]: '2 つの がっきを いっしょに ならそう',
    [`${C}rhythm-l1-together.task`]:
        'はたを おしたら、バスドラムと ハイハットが どうじに リズムを きざむように しよう。\nはたの スクリプトを 2 つ つくると、2 つが どうじに うごくよ',
    [`${C}rhythm-l1-together.step1`]:
        'はたの スクリプトを 1 つ つくろう。「くりかえす」の なかで、ドラムの ▼ を「バスドラム」に して、1 はくずつ ならすよ。',
    [`${C}rhythm-l1-together.step2`]:
        'もう 1 つ「はたが おされたとき」を おいて、「ハイハット」を 0.5 はくずつ ならそう。ハイハットは、バスドラムの 2 ばいの かいすう くりかえすと、おなじ ながさに なるよ。',
    [`${C}rhythm-l1-together.step3`]: 'みどりの はたを おして、2 つの おとが かさなって きこえるか たしかめよう。',
    [`${C}rhythm-l1-together.debug1`]:
        'かたほうしか ならない ときは、2 つの スクリプトの どちらにも「はたが おされたとき」が あるか みよう。',
    [`${C}rhythm-l1-together.debug2`]: 'おとが おなじに きこえる ときは、ドラムの ▼ の しゅるいを みよう。',

    [`${C}rhythm-l1-melody.name`]: 'キーで メロディを ならそう',
    [`${C}rhythm-l1-melody.task`]:
        '1 の キーで ド、2 の キーで レ、3 の キーで ミを ならそう。\nがっきは、すきな ものを えらんでね。キーを おして、かんたんな きょくを ひいて みよう',
    [`${C}rhythm-l1-melody.step1`]:
        '「イベント」の「1 キーが おされたとき」を おき、「おんがく」の「60 の おんぷを 1 はくならす」を つなげよう。60 は ドの おとだよ。',
    [`${C}rhythm-l1-melody.step2`]:
        'おなじように、2 の キーで レ（62）、3 の キーで ミ（64）を ならす スクリプトを つくろう。かずを おすと、けんばんで えらべるよ。',
    [`${C}rhythm-l1-melody.step3`]:
        '「はたが おされたとき」の したに「がっきを ピアノ に する」を つなげ、▼ で すきな がっきを えらぼう。',
    [`${C}rhythm-l1-melody.step4`]:
        'みどりの はたを おして がっきを きめたら、1・2・3 の キーを おして、ド・レ・ミが なるか たしかめよう。',
    [`${C}rhythm-l1-melody.debug1`]:
        'キーを おしても ならない ときは、ステージを 1 かい クリックしてから、もう いちど キーを おそう。',
    [`${C}rhythm-l1-melody.debug2`]: 'がっきが かわらない ときは、みどりの はたを おしたか みよう。',
};

export const en = {
    'gui.lessons.course.rizumu-wo-tsukurou.name': 'Make a Rhythm',
    'gui.lessons.course.rizumu-wo-tsukurou.description':
        'Make a 4-beat rhythm with the blocks that play a drum and rest, and repeat it to make a song.',
    'gui.lessons.lesson.rhythm-l1.name': 'Build a Rhythm with Drums',
    'gui.lessons.material.kirakira-ruby-ch2.title': 'The book "Kirakira Ruby Programming", Chapter 2',
    'gui.lessons.material.kirakira-ruby-ch2.note':
        'Next, line up pictures of keys and make an electronic organ in Chapter 2 of the book',
    'gui.lessons.material.kirakira-ruby-ch2.shortTitle': '"Kirakira Ruby", Ch. 2',
    'gui.lessons.material.kirakira-ruby-ch2.shortNote': 'Make an electronic organ',

    [`${C}rhythm-l1-beat.name`]: 'Play a 4-Beat Rhythm',
    [`${C}rhythm-l1-beat.task`]:
        'When the flag is clicked, play the 4-beat rhythm "tan, tan, tan, rest" with a drum.\n"Tan" plays the drum for 1 beat, and "rest" rests for 1 beat',
    [`${C}rhythm-l1-beat.step1`]: 'Drag "when flag clicked" from Events to the Code Area.',
    [`${C}rhythm-l1-beat.step2`]:
        'Snap "play drum Snare Drum for 1 beats" from Music under the flag block. 1 beat is as long as a quarter note. Books and Ruby programs sometimes count a measure as 1 and write a quarter note as 0.25.',
    [`${C}rhythm-l1-beat.step3`]:
        'Make it 3 drum blocks, and snap "rest for 1 beats" at the end. That makes 4 beats: "tan, tan, tan, rest".',
    [`${C}rhythm-l1-beat.step4`]: 'Click the green flag and listen to the rhythm.',
    [`${C}rhythm-l1-beat.debug1`]: 'If you hear nothing, check the volume of the computer and your headphones.',
    [`${C}rhythm-l1-beat.debug2`]: 'If the rhythm is too fast, check that the number of beats is 1.',
    [`${C}rhythm-l1-beat.quiz.question`]: 'How many beats is "tan, tan, tan, rest"?',
    [`${C}rhythm-l1-beat.quiz.choice1`]: '3 beats',
    [`${C}rhythm-l1-beat.quiz.choice2`]: '4 beats',
    [`${C}rhythm-l1-beat.quiz.choice3`]: '5 beats',
    [`${C}rhythm-l1-beat.quiz.explanation`]:
        'Three "tan"s are 3 beats, and the rest is 1 beat too. With the rest, it is 4 beats.',

    [`${C}rhythm-l1-repeat.name`]: 'Repeat It for 4 Measures',
    [`${C}rhythm-l1-repeat.task`]:
        'Play "tan, tan, tan, rest" from challenge 1 (one measure) 4 times with "repeat".\nYou do not have to line up the same blocks 4 times. Repeat makes it short',
    [`${C}rhythm-l1-repeat.step1`]: 'Under the flag block, make "tan, tan, tan, rest" as in challenge 1.',
    [`${C}rhythm-l1-repeat.step2`]:
        'Snap "repeat 10" from Control under the flag block and put the 4 blocks inside. Change the number to 4.',
    [`${C}rhythm-l1-repeat.step3`]: 'Click the green flag and listen to the 4 measures.',
    [`${C}rhythm-l1-repeat.debug1`]:
        'If only one measure plays, check that the drum and rest blocks are inside "repeat".',
    [`${C}rhythm-l1-repeat.debug2`]: 'If it plays too long, check that "repeat" is 4 times.',

    [`${C}rhythm-l1-ending.name`]: 'Change Only the Last Measure',
    [`${C}rhythm-l1-ending.task`]:
        'Repeat "tan, tan, tan, rest" 3 times, and end with the last measure "tan, ta-ta, tan, rest".\n"Ta-ta" is 2 eighth notes. They split 1 beat in half',
    [`${C}rhythm-l1-ending.step1`]: 'Start from the program of challenge 2. Change the number of "repeat" to 3.',
    [`${C}rhythm-l1-ending.step2`]:
        'Under (outside) "repeat", snap one more measure of "tan, tan, tan, rest". This is the last measure.',
    [`${C}rhythm-l1-ending.step3`]:
        'Change the second "tan" of the last measure to "ta-ta": 2 drum blocks for 0.5 beats. An eighth note is 0.5 beats, and 2 make 1 beat.',
    [`${C}rhythm-l1-ending.step4`]: 'Click the green flag and listen: only the last measure changes.',
    [`${C}rhythm-l1-ending.debug1`]:
        'If "ta-ta" plays every time, check that the last measure is outside (under) "repeat".',
    [`${C}rhythm-l1-ending.debug2`]:
        'If the last measure is too long, check that the 2 drums of "ta-ta" are 0.5 beats each.',
    [`${C}rhythm-l1-ending.quiz.question`]: 'In Smalruby, how many beats is an eighth note?',
    [`${C}rhythm-l1-ending.quiz.choice1`]: '1 beat',
    [`${C}rhythm-l1-ending.quiz.choice2`]: '0.5 beats',
    [`${C}rhythm-l1-ending.quiz.choice3`]: '2 beats',
    [`${C}rhythm-l1-ending.quiz.explanation`]:
        'A quarter note is 1 beat, so an eighth note, half of it, is 0.5 beats. When books or Ruby programs write a quarter note as 0.25, an eighth note is 0.125.',
    // まちがいをなおそう（#3704）
    [`${C}rhythm-l1-fix.name`]: 'Fix the Bug',
    [`${C}rhythm-l1-fix.task`]:
        'This program should play "tan, tan, tan, rest" for 4 measures, but it has a bug.\nPredict how many measures it plays, listen, and then fix it',
    [`${C}rhythm-l1-fix.step1`]:
        'Read the program and predict how many measures it plays. Then click the green flag and count the measures as you listen.',
    [`${C}rhythm-l1-fix.step2`]:
        'You wanted 4 measures, but it ended after 3. The part that differs from your prediction and your goal is the bug. Fix the number of "repeat" to 4.',
    [`${C}rhythm-l1-fix.step3`]: 'Click the green flag and listen: it plays 4 measures.',
    [`${C}rhythm-l1-fix.debug1`]:
        'If the number of measures does not change, check that the number of "repeat" is 4.',
    [`${C}rhythm-l1-fix.debug2`]:
        'If the rhythm breaks, check that you did not move the drums and the rest inside "repeat". Keep them as "tan, tan, tan, rest".',
    [`${C}rhythm-l1-fix.quiz.question`]:
        'You fixed the bug. What do you do first when a program does not sound as you expect?',
    [`${C}rhythm-l1-fix.quiz.choice1`]: 'Delete all the blocks and start over',
    [`${C}rhythm-l1-fix.quiz.choice2`]:
        'Predict what it plays, listen, and look for what differs from the prediction',
    [`${C}rhythm-l1-fix.quiz.choice3`]: 'Turn up the volume',
    [`${C}rhythm-l1-fix.quiz.explanation`]:
        'Predict, run, compare, and fix. The bug hides where the result differs from your prediction.',

    [`${C}rhythm-l1-together.name`]: 'Play Two Instruments Together',
    [`${C}rhythm-l1-together.task`]:
        'When the flag is clicked, make a bass drum and a hi-hat keep the rhythm at the same time.\nWith 2 flag scripts, both run at the same time',
    [`${C}rhythm-l1-together.step1`]:
        'Make one flag script. Inside "repeat", choose "Bass Drum" in the drum menu and play it for 1 beat each.',
    [`${C}rhythm-l1-together.step2`]:
        'Put one more "when flag clicked" and play a "Hi-Hat" for 0.5 beats each. Repeat the hi-hat twice as many times as the bass drum to make them the same length.',
    [`${C}rhythm-l1-together.step3`]: 'Click the green flag and check that you hear the 2 sounds together.',
    [`${C}rhythm-l1-together.debug1`]: 'If only one plays, check that both scripts start with "when flag clicked".',
    [`${C}rhythm-l1-together.debug2`]: 'If they sound the same, check the kinds of drums in the menus.',

    [`${C}rhythm-l1-melody.name`]: 'Play a Melody with Keys',
    [`${C}rhythm-l1-melody.task`]:
        'Play C with the 1 key, D with the 2 key, and E with the 3 key.\nChoose any instrument you like. Press the keys and play a simple song',
    [`${C}rhythm-l1-melody.step1`]:
        'Put "when 1 key pressed" from Events, and snap "play note 60 for 1 beats" from Music. 60 is C.',
    [`${C}rhythm-l1-melody.step2`]:
        'In the same way, make scripts that play D (62) with the 2 key and E (64) with the 3 key. Click the number to choose on a keyboard.',
    [`${C}rhythm-l1-melody.step3`]:
        'Snap "set instrument to Piano" under "when flag clicked" and choose your favorite instrument in the menu.',
    [`${C}rhythm-l1-melody.step4`]:
        'Click the green flag to set the instrument, then press the 1, 2 and 3 keys and check that C, D and E play.',
    [`${C}rhythm-l1-melody.debug1`]:
        'If nothing plays when you press a key, click the stage once and press the key again.',
    [`${C}rhythm-l1-melody.debug2`]: 'If the instrument does not change, check that you clicked the green flag.',
};
