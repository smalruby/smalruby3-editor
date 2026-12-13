// Ruby のコース R5「キャッチゲームをつくろう（Ruby）」（学級活動・総合・小学 5 年生〜・#3051・EPIC #2806）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 書き方は R1（ruby.locale.js）と同じ。ブロックの名前は、ブロックのコース（catch.locale.js）と同じ日本語の UI の表示にそろえる。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.catch-game-wo-tsukurou-ruby.name': 'キャッチゲームをつくろう（Ruby）',
    'gui.lessons.course.catch-game-wo-tsukurou-ruby.description':
        '上から落ちるリンゴをボウルで受けるゲームを、Rubyで読み、数や言葉を書きかえ、クローンでたくさん落とすよ。',

    'gui.lessons.lesson.ruby5-l1.name': 'リンゴを落としてキャッチしよう',

    [`${C}ruby5-l1-read.name`]: 'Rubyを読もう（落とすとキャッチ）',
    [`${C}ruby5-l1-read.task`]:
        'リンゴが上から落ちて、ボウルに触れたら「キャッチ！」と言うプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby5-l1-read.step1`]:
        'ブロックとRubyを見比べよう。until は「〜まで繰り返す」、touching?("_edge_") は「端に触れた」、self.y -= 5 は「y座標を -5 ずつ変える」（y座標を 5 ずつへらす）だよ。',
    [`${C}ruby5-l1-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby5-l1-read.step3`]: '答えたら、緑の旗を押して、矢印キーでボウルを動かしてリンゴを受けてみよう。',
    [`${C}ruby5-l1-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby5-l1-read.quiz1`]: '端に触れたまで繰り返す',
    [`${C}ruby5-l1-read.quiz2`]: 'y座標を -5 ずつ変える',
    [`${C}ruby5-l1-read.quiz3`]: 'もし Bowl に触れたなら',

    [`${C}ruby5-l1-edit-speed.name`]: '落ちる速さを変えよう',
    [`${C}ruby5-l1-edit-speed.task`]: 'self.y -= 5 の 5 を 10 に書きかえて、緑の旗でリンゴを速く落とそう',
    [`${C}ruby5-l1-edit-speed.step1`]:
        '光っている行の 5 が、1 回にリンゴが下がる数だよ。10 に書きかえよう。-= は消さないよ。',
    [`${C}ruby5-l1-edit-speed.step2`]: '緑の旗を押して、リンゴが速く落ちるか見てみよう。',
    [`${C}ruby5-l1-edit-speed.debug1`]: '-= は「へらす」、+= は「ふやす」だよ。+= にすると、リンゴが上へ動くよ。',
    [`${C}ruby5-l1-edit-speed.debug2`]: '速すぎてキャッチできないときは、7 などの数もためそう。',

    [`${C}ruby5-l1-edit-say.name`]: 'キャッチしたときの言葉を変えよう',
    [`${C}ruby5-l1-edit-say.task`]:
        'say("キャッチ！", 1) の「キャッチ！」を「やったね！」などに書きかえて、ボウルでリンゴを受けよう',
    [`${C}ruby5-l1-edit-say.step1`]:
        '光っている行の " と " のあいだが、言う言葉だよ。「キャッチ！」を「やったね！」に書きかえよう。',
    [`${C}ruby5-l1-edit-say.step2`]: '緑の旗を押して、矢印キーでボウルを動かし、リンゴを受けてみよう。',
    [`${C}ruby5-l1-edit-say.debug1`]: '" は消さずに、あいだの言葉だけを書きかえよう。',
    [`${C}ruby5-l1-edit-say.debug2`]:
        'リンゴを受けられないときは、ステージを 1 回クリックしてから、矢印キーを押そう。',

    [`${C}ruby5-l1-write.name`]: 'ボウルを動かそう',
    [`${C}ruby5-l1-write.task`]:
        '白紙のボウルのルビータブに、右向き矢印キーで右へ、左向き矢印キーで左へ 10 ずつ動くプログラムを書いて、リンゴを受けよう',
    [`${C}ruby5-l1-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby5-l1-write.step2`]:
        '「＿＿」のところをうめよう。右へは += 10、左へは -= 10。左向き矢印キーは "left arrow" だよ。',
    [`${C}ruby5-l1-write.step3`]: '緑の旗を押して、矢印キーでボウルが動くかためそう。',
    [`${C}ruby5-l1-write.debug1`]: 'do と end の数が同じか見よう。',
    [`${C}ruby5-l1-write.debug2`]: '動かないときは、ステージを 1 回クリックしてから、矢印キーを押そう。',

    'gui.lessons.lesson.ruby5-l2.name': 'クローンでたくさん落とそう',

    [`${C}ruby5-l2-read.name`]: 'Rubyを読もう（クローン）',
    [`${C}ruby5-l2-read.task`]:
        'リンゴが 1 秒ごとにクローン（分身）を作り、クローンが落ちてくるプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby5-l2-read.step1`]:
        'ブロックとRubyを見比べよう。create_clone は「クローンを作る」、when_start_as_a_clone は「クローンされたとき」、delete_this_clone は「このクローンを削除する」だよ。',
    [`${C}ruby5-l2-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby5-l2-read.step3`]: '答えたら、緑の旗を押して、たくさん落ちてくるリンゴをボウルで受けてみよう。',
    [`${C}ruby5-l2-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby5-l2-read.quiz1`]: '自分自身のクローンを作る',
    [`${C}ruby5-l2-read.quiz2`]: 'クローンされたとき',
    [`${C}ruby5-l2-read.quiz3`]: 'このクローンを削除する',

    [`${C}ruby5-l2-edit-wait.name`]: 'クローンを作る間を変えよう',
    [`${C}ruby5-l2-edit-wait.task`]: 'sleep(1) の 1 を 0.5 に書きかえて、緑の旗でリンゴをもっとたくさん落とそう',
    [`${C}ruby5-l2-edit-wait.step1`]:
        'sleep(1) は「1 秒待つ」だよ。クローンを作ったあと、次を作るまで待つ時間だね。0.5 に書きかえよう。',
    [`${C}ruby5-l2-edit-wait.step2`]: '緑の旗を押して、リンゴがたくさん落ちてくるか見てみよう。',
    [`${C}ruby5-l2-edit-wait.debug1`]: '0.5 は 1 秒の半分だよ。0 にすると、リンゴが雨のように次々と落ちてくるよ。',
    [`${C}ruby5-l2-edit-wait.debug2`]: '( と ) は消さずに、数だけを書きかえよう。',

    [`${C}ruby5-l2-edit-score.name`]: '得点のふやし方を変えよう',
    [`${C}ruby5-l2-edit-score.task`]:
        '$score += 1 の 1 を 10 に書きかえて、リンゴを受けたら得点が 10 ずつふえるようにしよう',
    [`${C}ruby5-l2-edit-score.step1`]:
        '$score は得点の変数、+= 1 は「1 ずつ変える」だよ。光っている行の 1 を 10 に書きかえよう。',
    [`${C}ruby5-l2-edit-score.step2`]: '緑の旗を押して、リンゴを受けたら得点が 10 ふえるか見てみよう。',
    [`${C}ruby5-l2-edit-score.debug1`]:
        '書きかえるのは「if touching?("Bowl")」の中の行だよ。$score = 0 の行は、はじめの得点だね。',
    [`${C}ruby5-l2-edit-score.debug2`]:
        'リンゴを受けられないときは、ステージを 1 回クリックしてから、矢印キーを押そう。',

    [`${C}ruby5-l2-write.name`]: 'クローンを書こう',
    [`${C}ruby5-l2-write.task`]:
        '白紙のリンゴのルビータブに、旗を押したら隠れて 3 つのクローンを作り、クローンが上から落ちて下の端で消えるプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby5-l2-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby5-l2-write.step2`]:
        '「＿＿」のところをうめよう。クローンは 3 つ。create_clone、when_start_as_a_clone、delete_this_clone を使うよ。',
    [`${C}ruby5-l2-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、リンゴが 3 つ落ちてくるか見てみよう。',
    [`${C}ruby5-l2-write.debug1`]: 'do と end の数が同じか見よう。',
    [`${C}ruby5-l2-write.debug2`]:
        'リンゴが見えないときは、「when_start_as_a_clone do」の下に show があるか見よう。もとのリンゴは隠れているよ。',
};

export const jaHira = {
    'gui.lessons.course.catch-game-wo-tsukurou-ruby.name': 'キャッチゲームを つくろう（Ruby）',
    'gui.lessons.course.catch-game-wo-tsukurou-ruby.description':
        'うえから おちる リンゴを ボウルで うける ゲームを、Ruby で よみ、かずや ことばを かきかえ、クローンで たくさん おとすよ。',

    'gui.lessons.lesson.ruby5-l1.name': 'リンゴを おとして キャッチしよう',

    [`${C}ruby5-l1-read.name`]: 'Ruby を よもう（おとすと キャッチ）',
    [`${C}ruby5-l1-read.task`]:
        'リンゴが うえから おちて、ボウルに ふれたら「キャッチ！」と いう プログラムが、Ruby の ぶんで はいって いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby5-l1-read.step1`]:
        'ブロックと Ruby を みくらべよう。until は「〜まで くりかえす」、touching?("_edge_") は「はしに ふれた」、self.y -= 5 は「yざひょうを -5 ずつ かえる」（yざひょうを 5 ずつ へらす）だよ。',
    [`${C}ruby5-l1-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby5-l1-read.step3`]:
        'こたえたら、みどりのはたを おして、やじるしキーで ボウルを うごかして リンゴを うけて みよう。',
    [`${C}ruby5-l1-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby5-l1-read.quiz1`]: 'はしに ふれたまで くりかえす',
    [`${C}ruby5-l1-read.quiz2`]: 'yざひょうを -5 ずつ かえる',
    [`${C}ruby5-l1-read.quiz3`]: 'もし Bowl に ふれたなら',

    [`${C}ruby5-l1-edit-speed.name`]: 'おちる はやさを かえよう',
    [`${C}ruby5-l1-edit-speed.task`]: 'self.y -= 5 の 5 を 10 に かきかえて、みどりのはたで リンゴを はやく おとそう',
    [`${C}ruby5-l1-edit-speed.step1`]:
        'ひかって いる ぎょうの 5 が、1 かいに リンゴが さがる かずだよ。10 に かきかえよう。-= は けさないよ。',
    [`${C}ruby5-l1-edit-speed.step2`]: 'みどりのはたを おして、リンゴが はやく おちるか みて みよう。',
    [`${C}ruby5-l1-edit-speed.debug1`]:
        '-= は「へらす」、+= は「ふやす」だよ。+= に すると、リンゴが うえへ うごくよ。',
    [`${C}ruby5-l1-edit-speed.debug2`]: 'はやすぎて キャッチ できない ときは、7 などの かずも ためそう。',

    [`${C}ruby5-l1-edit-say.name`]: 'キャッチした ときの ことばを かえよう',
    [`${C}ruby5-l1-edit-say.task`]:
        'say("キャッチ！", 1) の「キャッチ！」を「やったね！」などに かきかえて、ボウルで リンゴを うけよう',
    [`${C}ruby5-l1-edit-say.step1`]:
        'ひかって いる ぎょうの " と " の あいだが、いう ことばだよ。「キャッチ！」を「やったね！」に かきかえよう。',
    [`${C}ruby5-l1-edit-say.step2`]:
        'みどりのはたを おして、やじるしキーで ボウルを うごかし、リンゴを うけて みよう。',
    [`${C}ruby5-l1-edit-say.debug1`]: '" は けさずに、あいだの ことばだけを かきかえよう。',
    [`${C}ruby5-l1-edit-say.debug2`]:
        'リンゴを うけられない ときは、ステージを 1 かい クリックしてから、やじるしキーを おそう。',

    [`${C}ruby5-l1-write.name`]: 'ボウルを うごかそう',
    [`${C}ruby5-l1-write.task`]:
        'はくしの ボウルの ルビータブに、みぎむきやじるしキーで みぎへ、ひだりむきやじるしキーで ひだりへ 10 ずつ うごく プログラムを かいて、リンゴを うけよう',
    [`${C}ruby5-l1-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby5-l1-write.step2`]:
        '「＿＿」の ところを うめよう。みぎへは += 10、ひだりへは -= 10。ひだりむきやじるしキーは "left arrow" だよ。',
    [`${C}ruby5-l1-write.step3`]: 'みどりのはたを おして、やじるしキーで ボウルが うごくか ためそう。',
    [`${C}ruby5-l1-write.debug1`]: 'do と end の かずが おなじか みよう。',
    [`${C}ruby5-l1-write.debug2`]: 'うごかない ときは、ステージを 1 かい クリックしてから、やじるしキーを おそう。',

    'gui.lessons.lesson.ruby5-l2.name': 'クローンで たくさん おとそう',

    [`${C}ruby5-l2-read.name`]: 'Ruby を よもう（クローン）',
    [`${C}ruby5-l2-read.task`]:
        'リンゴが 1 びょうごとに クローン（ぶんしん）を つくり、クローンが おちて くる プログラムが、Ruby の ぶんで はいって いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby5-l2-read.step1`]:
        'ブロックと Ruby を みくらべよう。create_clone は「クローンを つくる」、when_start_as_a_clone は「クローンされたとき」、delete_this_clone は「この クローンを さくじょする」だよ。',
    [`${C}ruby5-l2-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby5-l2-read.step3`]:
        'こたえたら、みどりのはたを おして、たくさん おちて くる リンゴを ボウルで うけて みよう。',
    [`${C}ruby5-l2-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby5-l2-read.quiz1`]: 'じぶんじしんの クローンを つくる',
    [`${C}ruby5-l2-read.quiz2`]: 'クローンされたとき',
    [`${C}ruby5-l2-read.quiz3`]: 'この クローンを さくじょする',

    [`${C}ruby5-l2-edit-wait.name`]: 'クローンを つくる あいだを かえよう',
    [`${C}ruby5-l2-edit-wait.task`]:
        'sleep(1) の 1 を 0.5 に かきかえて、みどりのはたで リンゴを もっと たくさん おとそう',
    [`${C}ruby5-l2-edit-wait.step1`]:
        'sleep(1) は「1 びょう まつ」だよ。クローンを つくった あと、つぎを つくるまで まつ じかんだね。0.5 に かきかえよう。',
    [`${C}ruby5-l2-edit-wait.step2`]: 'みどりのはたを おして、リンゴが たくさん おちて くるか みて みよう。',
    [`${C}ruby5-l2-edit-wait.debug1`]:
        '0.5 は 1 びょうの はんぶんだよ。0 に すると、リンゴが あめのように つぎつぎと おちて くるよ。',
    [`${C}ruby5-l2-edit-wait.debug2`]: '( と ) は けさずに、かずだけを かきかえよう。',

    [`${C}ruby5-l2-edit-score.name`]: 'とくてんの ふやしかたを かえよう',
    [`${C}ruby5-l2-edit-score.task`]:
        '$score += 1 の 1 を 10 に かきかえて、リンゴを うけたら とくてんが 10 ずつ ふえる ように しよう',
    [`${C}ruby5-l2-edit-score.step1`]:
        '$score は とくてんの へんすう、+= 1 は「1 ずつ かえる」だよ。ひかって いる ぎょうの 1 を 10 に かきかえよう。',
    [`${C}ruby5-l2-edit-score.step2`]:
        'みどりのはたを おして、リンゴを うけたら とくてんが 10 ふえるか みて みよう。',
    [`${C}ruby5-l2-edit-score.debug1`]:
        'かきかえるのは「if touching?("Bowl")」の なかの ぎょうだよ。$score = 0 の ぎょうは、はじめの とくてんだね。',
    [`${C}ruby5-l2-edit-score.debug2`]:
        'リンゴを うけられない ときは、ステージを 1 かい クリックしてから、やじるしキーを おそう。',

    [`${C}ruby5-l2-write.name`]: 'クローンを かこう',
    [`${C}ruby5-l2-write.task`]:
        'はくしの リンゴの ルビータブに、はたを おしたら かくれて 3 つの クローンを つくり、クローンが うえから おちて したの はしで きえる プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby5-l2-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby5-l2-write.step2`]:
        '「＿＿」の ところを うめよう。クローンは 3 つ。create_clone、when_start_as_a_clone、delete_this_clone を つかうよ。',
    [`${C}ruby5-l2-write.step3`]:
        'ツールバーの ▶ か みどりのはたを おして、リンゴが 3 つ おちて くるか みて みよう。',
    [`${C}ruby5-l2-write.debug1`]: 'do と end の かずが おなじか みよう。',
    [`${C}ruby5-l2-write.debug2`]:
        'リンゴが みえない ときは、「when_start_as_a_clone do」の したに show が あるか みよう。もとの リンゴは かくれて いるよ。',
};

export const en = {
    'gui.lessons.course.catch-game-wo-tsukurou-ruby.name': 'Make a Catch Game (Ruby)',
    'gui.lessons.course.catch-game-wo-tsukurou-ruby.description':
        'Read a game of catching falling apples with a bowl in Ruby, change numbers and words, and drop many apples with clones.',

    'gui.lessons.lesson.ruby5-l1.name': 'Drop and Catch an Apple',

    [`${C}ruby5-l1-read.name`]: 'Read Ruby (Drop and Catch)',
    [`${C}ruby5-l1-read.task`]:
        'The program where an apple falls and says "Caught!" when it touches the bowl is in Ruby.\nCompare it with the blocks in the hint, and click the line of each command in the editor',
    [`${C}ruby5-l1-read.step1`]:
        'Compare the blocks and Ruby. until is "repeat until", touching?("_edge_") is "touching edge", and self.y -= 5 is "change y by -5" (take 5 from y).',
    [`${C}ruby5-l1-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby5-l1-read.step3`]:
        'After answering, click the green flag and move the bowl with the arrow keys to catch the apple.',
    [`${C}ruby5-l1-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby5-l1-read.quiz1`]: 'repeat until touching edge',
    [`${C}ruby5-l1-read.quiz2`]: 'change y by -5',
    [`${C}ruby5-l1-read.quiz3`]: 'if touching Bowl then',

    [`${C}ruby5-l1-edit-speed.name`]: 'Change the Falling Speed',
    [`${C}ruby5-l1-edit-speed.task`]:
        'Change 5 of self.y -= 5 to 10, and make the apple fall faster with the green flag',
    [`${C}ruby5-l1-edit-speed.step1`]:
        'The 5 of the highlighted line is how much the apple goes down each time. Change it to 10. Keep -=.',
    [`${C}ruby5-l1-edit-speed.step2`]: 'Click the green flag and see if the apple falls faster.',
    [`${C}ruby5-l1-edit-speed.debug1`]: '-= takes away and += adds. With +=, the apple moves up.',
    [`${C}ruby5-l1-edit-speed.debug2`]: 'If it is too fast to catch, try other numbers like 7.',

    [`${C}ruby5-l1-edit-say.name`]: 'Change the Word of a Catch',
    [`${C}ruby5-l1-edit-say.task`]:
        'Change "Caught!" of say("Caught!", 1) to "Yay!" or another word, and catch the apple with the bowl',
    [`${C}ruby5-l1-edit-say.step1`]:
        'The word between the quotes of the highlighted line is what it says. Change "Caught!" to "Yay!".',
    [`${C}ruby5-l1-edit-say.step2`]: 'Click the green flag, move the bowl with the arrow keys, and catch the apple.',
    [`${C}ruby5-l1-edit-say.debug1`]: 'Keep the quotes. Change only the word between them.',
    [`${C}ruby5-l1-edit-say.debug2`]:
        'If you cannot catch the apple, click the stage once and then press the arrow keys.',

    [`${C}ruby5-l1-write.name`]: 'Move the Bowl',
    [`${C}ruby5-l1-write.task`]:
        'In the blank Ruby tab of the bowl, write a program that moves it right by 10 with the right arrow key and left by 10 with the left arrow key, and catch the apple',
    [`${C}ruby5-l1-write.step1`]:
        'Write these blocks in Ruby. You can also add them from the command list in the toolbar.',
    [`${C}ruby5-l1-write.step2`]:
        'Fill in the "＿＿". Right is += 10 and left is -= 10. The left arrow key is "left arrow".',
    [`${C}ruby5-l1-write.step3`]: 'Click the green flag and try if the arrow keys move the bowl.',
    [`${C}ruby5-l1-write.debug1`]: 'Check that there are as many end as do.',
    [`${C}ruby5-l1-write.debug2`]: 'If it does not move, click the stage once and then press the arrow keys.',

    'gui.lessons.lesson.ruby5-l2.name': 'Drop Many Apples with Clones',

    [`${C}ruby5-l2-read.name`]: 'Read Ruby (Clones)',
    [`${C}ruby5-l2-read.task`]:
        'The program where the apple makes a clone every second and the clones fall is in Ruby.\nCompare it with the blocks in the hint, and click the line of each command in the editor',
    [`${C}ruby5-l2-read.step1`]:
        'Compare the blocks and Ruby. create_clone is "create clone", when_start_as_a_clone is "when I start as a clone", and delete_this_clone is "delete this clone".',
    [`${C}ruby5-l2-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby5-l2-read.step3`]: 'After answering, click the green flag and catch the falling apples with the bowl.',
    [`${C}ruby5-l2-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby5-l2-read.quiz1`]: 'create clone of myself',
    [`${C}ruby5-l2-read.quiz2`]: 'when I start as a clone',
    [`${C}ruby5-l2-read.quiz3`]: 'delete this clone',

    [`${C}ruby5-l2-edit-wait.name`]: 'Change the Time between Clones',
    [`${C}ruby5-l2-edit-wait.task`]: 'Change 1 of sleep(1) to 0.5, and drop more apples with the green flag',
    [`${C}ruby5-l2-edit-wait.step1`]:
        'sleep(1) is "wait 1 seconds". It is the time to wait before making the next clone. Change it to 0.5.',
    [`${C}ruby5-l2-edit-wait.step2`]: 'Click the green flag and see if more apples fall.',
    [`${C}ruby5-l2-edit-wait.debug1`]: '0.5 is half a second. With 0, the apples fall like rain.',
    [`${C}ruby5-l2-edit-wait.debug2`]: 'Keep ( and ). Change only the number.',

    [`${C}ruby5-l2-edit-score.name`]: 'Change the Points of a Catch',
    [`${C}ruby5-l2-edit-score.task`]:
        'Change 1 of $score += 1 to 10, so that the score goes up by 10 when you catch an apple',
    [`${C}ruby5-l2-edit-score.step1`]:
        '$score is the variable of the score, and += 1 is "change by 1". Change 1 of the highlighted line to 10.',
    [`${C}ruby5-l2-edit-score.step2`]:
        'Click the green flag and see if the score goes up by 10 when you catch an apple.',
    [`${C}ruby5-l2-edit-score.debug1`]:
        'Change the line inside "if touching?("Bowl")". The line $score = 0 is the score at the start.',
    [`${C}ruby5-l2-edit-score.debug2`]:
        'If you cannot catch an apple, click the stage once and then press the arrow keys.',

    [`${C}ruby5-l2-write.name`]: 'Write Clones',
    [`${C}ruby5-l2-write.task`]:
        'In the blank Ruby tab of the apple, write a program that hides and makes 3 clones with the flag, and the clones fall and disappear at the bottom edge. Run it with the green flag',
    [`${C}ruby5-l2-write.step1`]:
        'Write these blocks in Ruby. You can also add them from the command list in the toolbar.',
    [`${C}ruby5-l2-write.step2`]:
        'Fill in the "＿＿". Make 3 clones. Use create_clone, when_start_as_a_clone and delete_this_clone.',
    [`${C}ruby5-l2-write.step3`]: 'Click ▶ in the toolbar or the green flag, and see if 3 apples fall.',
    [`${C}ruby5-l2-write.debug1`]: 'Check that there are as many end as do.',
    [`${C}ruby5-l2-write.debug2`]:
        'If you do not see apples, check that show is under "when_start_as_a_clone do". The first apple is hidden.',
};
