// Ruby のコース R3「ちほうクイズをつくろう（Ruby）」（社会・小学 5 年生〜・#3049・EPIC #2806）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 書き方は R1（ruby.locale.js）と同じ。県と地方の言い方は、ブロックのコース（region.locale.js）と同じ。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.chihou-quiz-wo-tsukurou-ruby.name': 'ちほうクイズをつくろう（Ruby）',
    'gui.lessons.course.chihou-quiz-wo-tsukurou-ruby.description':
        '県の名前から地方を当てるクイズをRubyで読み、問題や言葉を書きかえ、自分で書くよ。== で答えをくらべ、リスト（配列）に入れた問題を順番に出すよ。',

    'gui.lessons.lesson.ruby3-l1.name': '聞いてくらべよう',

    [`${C}ruby3-l1-read.name`]: 'Rubyを読もう（== でくらべる）',
    [`${C}ruby3-l1-read.task`]:
        '1 問のちほうクイズのプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby3-l1-read.step1`]:
        'ブロックとRubyを見比べよう。ask は「聞いて待つ」、answer は「答え」。「==」はブロックの「=」と同じで、左と右が同じかをくらべるよ。',
    [`${C}ruby3-l1-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby3-l1-read.step3`]: '答えたら、緑の旗を押して、クイズに答えてみよう。',
    [`${C}ruby3-l1-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby3-l1-read.quiz1`]: '鳥取県は何地方？と聞いて待つ',
    [`${C}ruby3-l1-read.quiz2`]: 'もし 答え = ちゅうごく なら',
    [`${C}ruby3-l1-read.quiz3`]: 'でなければ',

    [`${C}ruby3-l1-edit-question.name`]: '問題を変えよう',
    [`${C}ruby3-l1-edit-question.task`]:
        '「鳥取県は何地方？」を「宮城県は何地方？」に、== の右の「ちゅうごく」を「とうほく」に書きかえて、緑の旗で「とうほく」と答えよう',
    [`${C}ruby3-l1-edit-question.step1`]: 'ask の " " の中の文字を、宮城県の問題に書きかえよう。',
    [`${C}ruby3-l1-edit-question.step2`]:
        '== の右の " " の中を「とうほく」に書きかえよう。まちがえたときに言う文字も、とうほく地方に直そう。',
    [`${C}ruby3-l1-edit-question.step3`]: '緑の旗を押して、「とうほく」と答えよう。「せいかい！」と言えばできたよ。',
    [`${C}ruby3-l1-edit-question.debug1`]:
        '「ざんねん」と言うときは、== の右の文字と入力した文字が同じか見よう。答えはひらがなで入力しよう。',
    [`${C}ruby3-l1-edit-question.debug2`]: '" " は消さずに、中の文字だけを書きかえよう。',

    [`${C}ruby3-l1-edit-say.name`]: 'ほめる言葉を変えよう',
    [`${C}ruby3-l1-edit-say.task`]:
        '正しく答えたときに言う「せいかい！」を、「やったね！ せいかい！」など好きな言葉に書きかえて、緑の旗で「ちゅうごく」と答えよう',
    [`${C}ruby3-l1-edit-say.step1`]:
        'if の下の say の " " の中が、正しく答えたときに言う言葉だよ。好きな言葉に書きかえよう。',
    [`${C}ruby3-l1-edit-say.step2`]: '緑の旗を押して、「ちゅうごく」と答えよう。書きかえた言葉を言えばできたよ。',
    [`${C}ruby3-l1-edit-say.debug1`]:
        'else の下の say は、まちがえたときに言う言葉だよ。if の下の say を書きかえよう。',
    [`${C}ruby3-l1-edit-say.debug2`]: '" " は消さずに、中の文字だけを書きかえよう。',

    [`${C}ruby3-l1-write.name`]: 'クイズを書こう',
    [`${C}ruby3-l1-write.task`]:
        '白紙のルビータブに、「香川県は何地方？」と聞き、答えが「しこく」なら「せいかい！」、ちがえばほかの言葉を言うプログラムを書いて、2 回答えてみよう',
    [`${C}ruby3-l1-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby3-l1-write.step2`]: '「＿＿」のところをうめよう。くらべるときは、= を 2 つならべた == を使うよ。',
    [`${C}ruby3-l1-write.step3`]:
        'ツールバーの ▶ か緑の旗を押して、「しこく」と答えよう。もう一度押して、ちがう地方も答えよう。',
    [`${C}ruby3-l1-write.debug1`]: 'if と end の数が同じか見よう。else には end はいらないよ。',
    [`${C}ruby3-l1-write.debug2`]: '= が 1 つだと、くらべずに入れることになるよ。== と書こう。',

    'gui.lessons.lesson.ruby3-l2.name': 'リストから順に出そう',

    [`${C}ruby3-l2-read.name`]: 'Rubyを読もう（リスト）',
    [`${C}ruby3-l2-read.task`]:
        'リスト（配列）に入れた 3 問を、順番に出すプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby3-l2-read.step1`]:
        'ブロックとRubyを見比べよう。push は「追加する」、clear は「すべてを削除する」。Rubyのリストは 0 番から数えるので、「番号 番目」を [$number - 1] と書くよ。',
    [`${C}ruby3-l2-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby3-l2-read.step3`]: '答えたら、緑の旗を押して、3 問に答えてみよう。',
    [`${C}ruby3-l2-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby3-l2-read.quiz1`]: '鳥取 を prefectures に追加する',
    [`${C}ruby3-l2-read.quiz2`]: 'もし 答え = regions の number 番目 なら',
    [`${C}ruby3-l2-read.quiz3`]: 'number を 1 ずつ変える',

    [`${C}ruby3-l2-edit-add.name`]: '問題を 1 つふやそう',
    [`${C}ruby3-l2-edit-add.task`]:
        '$prefectures に「大分」、$regions に「きゅうしゅう」を push で追加し、3.times を 4.times に書きかえて、緑の旗で 4 問に答えよう',
    [`${C}ruby3-l2-edit-add.step1`]: '$prefectures.push("香川") の下に、$prefectures.push("大分") の行を足そう。',
    [`${C}ruby3-l2-edit-add.step2`]: '$regions.push("しこく") の下に、$regions.push("きゅうしゅう") の行を足そう。',
    [`${C}ruby3-l2-edit-add.step3`]: '問題が 4 つになったので、「3.times do」の 3 を 4 に書きかえよう。',
    [`${C}ruby3-l2-edit-add.step4`]: '緑の旗を押して、4 問に答えよう。',
    [`${C}ruby3-l2-edit-add.debug1`]: '2 つのリストの、同じ番目に県と地方を入れよう。',
    [`${C}ruby3-l2-edit-add.debug2`]: '4 問目が出ないときは、3.times を 4.times にしたか見よう。',

    [`${C}ruby3-l2-edit-item.name`]: '問題を入れかえよう',
    [`${C}ruby3-l2-edit-item.task`]:
        '2 問目の「宮城」を「長野」に、「とうほく」を「ちゅうぶ」に書きかえて、緑の旗で 2 問目に「ちゅうぶ」と答えよう',
    [`${C}ruby3-l2-edit-item.step1`]: '$prefectures.push("宮城") の " " の中を「長野」に書きかえよう。',
    [`${C}ruby3-l2-edit-item.step2`]: '同じ 2 番目の $regions.push("とうほく") を「ちゅうぶ」に書きかえよう。',
    [`${C}ruby3-l2-edit-item.step3`]:
        '緑の旗を押して、2 問目に「ちゅうぶ」と答えよう。「せいかい！」と言えばできたよ。',
    [`${C}ruby3-l2-edit-item.debug1`]:
        '県と地方は、2 つのリストの同じ番目に入れよう。番目がずれると、答えがずれるよ。',
    [`${C}ruby3-l2-edit-item.debug2`]: '" " は消さずに、中の文字だけを書きかえよう。',

    [`${C}ruby3-l2-write.name`]: 'リストを順に言おう',
    [`${C}ruby3-l2-write.task`]:
        '白紙のルビータブに、リスト $prefectures に県を 3 つ入れ、$number を 1 ずつふやして順番に言うプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby3-l2-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby3-l2-write.step2`]:
        '「＿＿」のところをうめよう。push の行は、県の数だけ書くよ。リストの 1 番目は [0]、2 番目は [1] だよ。',
    [`${C}ruby3-l2-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、県の名前を順番に言うか見よう。',
    [`${C}ruby3-l2-write.debug1`]: '同じ県ばかり言うときは、$number += 1 を書いたか見よう。',
    [`${C}ruby3-l2-write.debug2`]: '[$number] と書くと、1 つずれるよ。[$number - 1] と書こう。',
};

export const jaHira = {
    'gui.lessons.course.chihou-quiz-wo-tsukurou-ruby.name': 'ちほうクイズを つくろう（Ruby）',
    'gui.lessons.course.chihou-quiz-wo-tsukurou-ruby.description':
        'けんの なまえから ちほうを あてる クイズを Ruby で よみ、もんだいや ことばを かきかえ、じぶんで かくよ。== で こたえを くらべ、リスト（はいれつ）に いれた もんだいを じゅんばんに だすよ。',

    'gui.lessons.lesson.ruby3-l1.name': 'きいて くらべよう',

    [`${C}ruby3-l1-read.name`]: 'Ruby を よもう（== で くらべる）',
    [`${C}ruby3-l1-read.task`]:
        '1 もんの ちほうクイズの プログラムが、Ruby の ぶんで はいって いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby3-l1-read.step1`]:
        'ブロックと Ruby を みくらべよう。ask は「きいて まつ」、answer は「こたえ」。「==」は ブロックの「=」と おなじで、ひだりと みぎが おなじかを くらべるよ。',
    [`${C}ruby3-l1-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby3-l1-read.step3`]: 'こたえたら、みどりのはたを おして、クイズに こたえて みよう。',
    [`${C}ruby3-l1-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby3-l1-read.quiz1`]: 'とっとりけんは なにちほう？と きいて まつ',
    [`${C}ruby3-l1-read.quiz2`]: 'もし こたえ = ちゅうごく なら',
    [`${C}ruby3-l1-read.quiz3`]: 'でなければ',

    [`${C}ruby3-l1-edit-question.name`]: 'もんだいを かえよう',
    [`${C}ruby3-l1-edit-question.task`]:
        '「とっとりけんは なにちほう？」を「みやぎけんは なにちほう？」に、== の みぎの「ちゅうごく」を「とうほく」に かきかえて、みどりのはたで「とうほく」と こたえよう',
    [`${C}ruby3-l1-edit-question.step1`]: 'ask の " " の なかの もじを、みやぎけんの もんだいに かきかえよう。',
    [`${C}ruby3-l1-edit-question.step2`]:
        '== の みぎの " " の なかを「とうほく」に かきかえよう。まちがえた ときに いう もじも、とうほくちほうに なおそう。',
    [`${C}ruby3-l1-edit-question.step3`]:
        'みどりのはたを おして、「とうほく」と こたえよう。「せいかい！」と いえば できたよ。',
    [`${C}ruby3-l1-edit-question.debug1`]:
        '「ざんねん」と いう ときは、== の みぎの もじと にゅうりょくした もじが おなじか みよう。こたえは ひらがなで にゅうりょくしよう。',
    [`${C}ruby3-l1-edit-question.debug2`]: '" " は けさずに、なかの もじだけを かきかえよう。',

    [`${C}ruby3-l1-edit-say.name`]: 'ほめる ことばを かえよう',
    [`${C}ruby3-l1-edit-say.task`]:
        'ただしく こたえた ときに いう「せいかい！」を、「やったね！ せいかい！」など すきな ことばに かきかえて、みどりのはたで「ちゅうごく」と こたえよう',
    [`${C}ruby3-l1-edit-say.step1`]:
        'if の したの say の " " の なかが、ただしく こたえた ときに いう ことばだよ。すきな ことばに かきかえよう。',
    [`${C}ruby3-l1-edit-say.step2`]:
        'みどりのはたを おして、「ちゅうごく」と こたえよう。かきかえた ことばを いえば できたよ。',
    [`${C}ruby3-l1-edit-say.debug1`]:
        'else の したの say は、まちがえた ときに いう ことばだよ。if の したの say を かきかえよう。',
    [`${C}ruby3-l1-edit-say.debug2`]: '" " は けさずに、なかの もじだけを かきかえよう。',

    [`${C}ruby3-l1-write.name`]: 'クイズを かこう',
    [`${C}ruby3-l1-write.task`]:
        'しろい ルビータブに、「かがわけんは なにちほう？」と きき、こたえが「しこく」なら「せいかい！」、ちがえば ほかの ことばを いう プログラムを かいて、2 かい こたえて みよう',
    [`${C}ruby3-l1-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby3-l1-write.step2`]:
        '「＿＿」の ところを うめよう。くらべる ときは、= を 2 つ ならべた == を つかうよ。',
    [`${C}ruby3-l1-write.step3`]:
        'ツールバーの ▶ か みどりのはたを おして、「しこく」と こたえよう。もう いちど おして、ちがう ちほうも こたえよう。',
    [`${C}ruby3-l1-write.debug1`]: 'if と end の かずが おなじか みよう。else には end は いらないよ。',
    [`${C}ruby3-l1-write.debug2`]: '= が 1 つだと、くらべずに いれる ことに なるよ。== と かこう。',

    'gui.lessons.lesson.ruby3-l2.name': 'リストから じゅんに だそう',

    [`${C}ruby3-l2-read.name`]: 'Ruby を よもう（リスト）',
    [`${C}ruby3-l2-read.task`]:
        'リスト（はいれつ）に いれた 3 もんを、じゅんばんに だす プログラムが、Ruby の ぶんで はいって いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby3-l2-read.step1`]:
        'ブロックと Ruby を みくらべよう。push は「ついかする」、clear は「すべてを さくじょする」。Ruby の リストは 0 ばんから かぞえるので、「ばんごう ばんめ」を [$number - 1] と かくよ。',
    [`${C}ruby3-l2-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby3-l2-read.step3`]: 'こたえたら、みどりのはたを おして、3 もんに こたえて みよう。',
    [`${C}ruby3-l2-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby3-l2-read.quiz1`]: 'とっとり を prefectures に ついかする',
    [`${C}ruby3-l2-read.quiz2`]: 'もし こたえ = regions の number ばんめ なら',
    [`${C}ruby3-l2-read.quiz3`]: 'number を 1 ずつ かえる',

    [`${C}ruby3-l2-edit-add.name`]: 'もんだいを 1 つ ふやそう',
    [`${C}ruby3-l2-edit-add.task`]:
        '$prefectures に「おおいた」、$regions に「きゅうしゅう」を push で ついかし、3.times を 4.times に かきかえて、みどりのはたで 4 もんに こたえよう',
    [`${C}ruby3-l2-edit-add.step1`]:
        '$prefectures.push("かがわ") の したに、$prefectures.push("おおいた") の ぎょうを たそう。',
    [`${C}ruby3-l2-edit-add.step2`]:
        '$regions.push("しこく") の したに、$regions.push("きゅうしゅう") の ぎょうを たそう。',
    [`${C}ruby3-l2-edit-add.step3`]: 'もんだいが 4 つに なったので、「3.times do」の 3 を 4 に かきかえよう。',
    [`${C}ruby3-l2-edit-add.step4`]: 'みどりのはたを おして、4 もんに こたえよう。',
    [`${C}ruby3-l2-edit-add.debug1`]: '2 つの リストの、おなじ ばんめに けんと ちほうを いれよう。',
    [`${C}ruby3-l2-edit-add.debug2`]: '4 もんめが でない ときは、3.times を 4.times に したか みよう。',

    [`${C}ruby3-l2-edit-item.name`]: 'もんだいを いれかえよう',
    [`${C}ruby3-l2-edit-item.task`]:
        '2 もんめの「みやぎ」を「ながの」に、「とうほく」を「ちゅうぶ」に かきかえて、みどりのはたで 2 もんめに「ちゅうぶ」と こたえよう',
    [`${C}ruby3-l2-edit-item.step1`]: '$prefectures.push("みやぎ") の " " の なかを「ながの」に かきかえよう。',
    [`${C}ruby3-l2-edit-item.step2`]: 'おなじ 2 ばんめの $regions.push("とうほく") を「ちゅうぶ」に かきかえよう。',
    [`${C}ruby3-l2-edit-item.step3`]:
        'みどりのはたを おして、2 もんめに「ちゅうぶ」と こたえよう。「せいかい！」と いえば できたよ。',
    [`${C}ruby3-l2-edit-item.debug1`]:
        'けんと ちほうは、2 つの リストの おなじ ばんめに いれよう。ばんめが ずれると、こたえが ずれるよ。',
    [`${C}ruby3-l2-edit-item.debug2`]: '" " は けさずに、なかの もじだけを かきかえよう。',

    [`${C}ruby3-l2-write.name`]: 'リストを じゅんに いおう',
    [`${C}ruby3-l2-write.task`]:
        'しろい ルビータブに、リスト $prefectures に けんを 3 つ いれ、$number を 1 ずつ ふやして じゅんばんに いう プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby3-l2-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby3-l2-write.step2`]:
        '「＿＿」の ところを うめよう。push の ぎょうは、けんの かずだけ かくよ。リストの 1 ばんめは [0]、2 ばんめは [1] だよ。',
    [`${C}ruby3-l2-write.step3`]:
        'ツールバーの ▶ か みどりのはたを おして、けんの なまえを じゅんばんに いうか みよう。',
    [`${C}ruby3-l2-write.debug1`]: 'おなじ けんばかり いう ときは、$number += 1 を かいたか みよう。',
    [`${C}ruby3-l2-write.debug2`]: '[$number] と かくと、1 つ ずれるよ。[$number - 1] と かこう。',
};

export const en = {
    'gui.lessons.course.chihou-quiz-wo-tsukurou-ruby.name': 'Make a Region Quiz (Ruby)',
    'gui.lessons.course.chihou-quiz-wo-tsukurou-ruby.description':
        'Read a Ruby quiz on the regions of Japan, change its questions and words, and write your own. Compare answers with == and ask questions from a list.',

    'gui.lessons.lesson.ruby3-l1.name': 'Ask and Compare',

    [`${C}ruby3-l1-read.name`]: 'Read Ruby (Compare with ==)',
    [`${C}ruby3-l1-read.task`]:
        'A region quiz with one question is in Ruby.\nCompare it with the blocks in the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby3-l1-read.step1`]:
        'Compare the blocks and the Ruby. ask is "ask and wait" and answer is "answer". "==" is the same as the "=" block: it checks if the left and the right are the same.',
    [`${C}ruby3-l1-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby3-l1-read.step3`]: 'After answering, click the green flag and answer the quiz.',
    [`${C}ruby3-l1-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby3-l1-read.quiz1`]: 'ask (Which region is Tottori in?) and wait',
    [`${C}ruby3-l1-read.quiz2`]: 'if answer = Chugoku then',
    [`${C}ruby3-l1-read.quiz3`]: 'else',

    [`${C}ruby3-l1-edit-question.name`]: 'Change the Question',
    [`${C}ruby3-l1-edit-question.task`]:
        'Change Tottori to Miyagi in the question and "Chugoku" on the right of == to "Tohoku", then answer "Tohoku" with the green flag',
    [`${C}ruby3-l1-edit-question.step1`]: 'Change the text in " " of ask to the question about Miyagi.',
    [`${C}ruby3-l1-edit-question.step2`]:
        'Change the text in " " on the right of == to "Tohoku". Fix the words for a wrong answer to Tohoku, too.',
    [`${C}ruby3-l1-edit-question.step3`]:
        'Click the green flag and answer "Tohoku". If it says "Correct!", you did it.',
    [`${C}ruby3-l1-edit-question.debug1`]:
        'If it says "Sorry", check that the text on the right of == is the same as what you typed.',
    [`${C}ruby3-l1-edit-question.debug2`]: 'Keep the " " and change only the text in it.',

    [`${C}ruby3-l1-edit-say.name`]: 'Change the Words of Praise',
    [`${C}ruby3-l1-edit-say.task`]:
        'Change "Correct!", which it says for the right answer, to your own words such as "Great! Correct!", then answer "Chugoku" with the green flag',
    [`${C}ruby3-l1-edit-say.step1`]:
        'The text in " " of the say under if is what it says for the right answer. Change it to your own words.',
    [`${C}ruby3-l1-edit-say.step2`]: 'Click the green flag and answer "Chugoku". If it says your words, you did it.',
    [`${C}ruby3-l1-edit-say.debug1`]: 'The say under else is for a wrong answer. Change the say under if.',
    [`${C}ruby3-l1-edit-say.debug2`]: 'Keep the " " and change only the text in it.',

    [`${C}ruby3-l1-write.name`]: 'Write a Quiz',
    [`${C}ruby3-l1-write.task`]:
        'In the blank Ruby tab, write a program that asks "Which region is Kagawa in?" and says "Correct!" for "Shikoku" and other words for the others, then answer twice',
    [`${C}ruby3-l1-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby3-l1-write.step2`]: 'Fill in the "＿＿". To compare, use == (two = signs).',
    [`${C}ruby3-l1-write.step3`]:
        'Click ▶ in the toolbar or the green flag and answer "Shikoku". Click it again and answer another region.',
    [`${C}ruby3-l1-write.debug1`]: 'Check that there are as many end as if. else needs no end.',
    [`${C}ruby3-l1-write.debug2`]: 'One = sets a value instead of comparing. Write ==.',

    'gui.lessons.lesson.ruby3-l2.name': 'Ask from a List',

    [`${C}ruby3-l2-read.name`]: 'Read Ruby (Lists)',
    [`${C}ruby3-l2-read.task`]:
        'A program that asks 3 questions from lists (arrays) in order is in Ruby.\nCompare it with the blocks in the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby3-l2-read.step1`]:
        'Compare the blocks and the Ruby. push is "add" and clear is "delete all". A Ruby list counts from 0, so "item (number)" is written [$number - 1].',
    [`${C}ruby3-l2-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby3-l2-read.step3`]: 'After answering, click the green flag and answer the 3 questions.',
    [`${C}ruby3-l2-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby3-l2-read.quiz1`]: 'add Tottori to prefectures',
    [`${C}ruby3-l2-read.quiz2`]: 'if answer = item number of regions then',
    [`${C}ruby3-l2-read.quiz3`]: 'change number by 1',

    [`${C}ruby3-l2-edit-add.name`]: 'Add a Question',
    [`${C}ruby3-l2-edit-add.task`]:
        'Add "Oita" to $prefectures and "Kyushu" to $regions with push, change 3.times to 4.times, and answer the 4 questions with the green flag',
    [`${C}ruby3-l2-edit-add.step1`]: 'Under $prefectures.push("Kagawa"), add the line $prefectures.push("Oita").',
    [`${C}ruby3-l2-edit-add.step2`]: 'Under $regions.push("Shikoku"), add the line $regions.push("Kyushu").',
    [`${C}ruby3-l2-edit-add.step3`]: 'There are 4 questions now, so change the 3 of "3.times do" to 4.',
    [`${C}ruby3-l2-edit-add.step4`]: 'Click the green flag and answer the 4 questions.',
    [`${C}ruby3-l2-edit-add.debug1`]: 'Put the prefecture and its region at the same place of the two lists.',
    [`${C}ruby3-l2-edit-add.debug2`]: 'If the 4th question does not come, check that you changed 3.times to 4.times.',

    [`${C}ruby3-l2-edit-item.name`]: 'Swap a Question',
    [`${C}ruby3-l2-edit-item.task`]:
        'Change "Miyagi" of the 2nd question to "Nagano" and "Tohoku" to "Chubu", then answer "Chubu" to the 2nd question with the green flag',
    [`${C}ruby3-l2-edit-item.step1`]: 'Change the text in " " of $prefectures.push("Miyagi") to "Nagano".',
    [`${C}ruby3-l2-edit-item.step2`]: 'Change $regions.push("Tohoku"), the 2nd one too, to "Chubu".',
    [`${C}ruby3-l2-edit-item.step3`]:
        'Click the green flag and answer "Chubu" to the 2nd question. If it says "Correct!", you did it.',
    [`${C}ruby3-l2-edit-item.debug1`]:
        'Put the prefecture and its region at the same place of the two lists, or the answers shift.',
    [`${C}ruby3-l2-edit-item.debug2`]: 'Keep the " " and change only the text in it.',

    [`${C}ruby3-l2-write.name`]: 'Say a List in Order',
    [`${C}ruby3-l2-write.task`]:
        'In the blank Ruby tab, write a program that puts 3 prefectures in the list $prefectures and says them in order, adding 1 to $number each time, then run it with the green flag',
    [`${C}ruby3-l2-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby3-l2-write.step2`]:
        'Fill in the "＿＿". Write a push line for each prefecture. The 1st item of a list is [0] and the 2nd is [1].',
    [`${C}ruby3-l2-write.step3`]:
        'Click ▶ in the toolbar or the green flag and see if it says the prefectures in order.',
    [`${C}ruby3-l2-write.debug1`]: 'If it says the same prefecture each time, check that you wrote $number += 1.',
    [`${C}ruby3-l2-write.debug2`]: '[$number] is off by one. Write [$number - 1].',
};
