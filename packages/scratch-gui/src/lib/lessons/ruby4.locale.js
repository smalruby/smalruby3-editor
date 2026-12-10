// Ruby のコース R4「リズムをつくろう（Ruby）」（音楽・小学 5 年生〜・#3050・EPIC #2806）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 書き方は R1（ruby.locale.js）と同じ。ブロックの名前と拍の言い方は、ブロックのコース（rhythm.locale.js）と同じ。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.rizumu-wo-tsukurou-ruby.name': 'リズムをつくろう（Ruby）',
    'gui.lessons.course.rizumu-wo-tsukurou-ruby.description':
        'ドラムでリズムを刻むプログラムと、キーでメロディを鳴らすプログラムをRubyで読み、数を書きかえて音を変え、自分で書くよ。',

    'gui.lessons.lesson.ruby4-l1.name': 'くり返しでリズムをつくろう',

    [`${C}ruby4-l1-read.name`]: 'Rubyを読もう（ドラムとくり返し）',
    [`${C}ruby4-l1-read.task`]:
        '「タン・タン・タン・ウン」を 4 回くり返すプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby4-l1-read.step1`]:
        'ブロックとRubyを見比べよう。music.play_drum は「ドラムを鳴らす」、music.rest は「休む」。drum: のあとの数がドラムの種類、beats: のあとの数が拍だよ。',
    [`${C}ruby4-l1-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby4-l1-read.step3`]: '答えたら、緑の旗を押して、リズムを聞いてみよう。',
    [`${C}ruby4-l1-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby4-l1-read.quiz1`]: '4 回繰り返す',
    [`${C}ruby4-l1-read.quiz2`]: '1 拍休む',
    [`${C}ruby4-l1-read.quiz3`]: '「4 回繰り返す」のおわりの end',

    [`${C}ruby4-l1-edit-drum.name`]: 'ドラムの音を変えよう',
    [`${C}ruby4-l1-edit-drum.task`]:
        '1 つ目の music.play_drum の drum: 1 を drum: 2 に書きかえて、緑の旗で「ドン・タン・タン・ウン」を鳴らそう',
    [`${C}ruby4-l1-edit-drum.step1`]:
        'drum: のあとの数が、ドラムの種類だよ。1 はスネアドラム、2 はバスドラム。光っている 1 つ目の music.play_drum の行の、drum: 1 を drum: 2 に書きかえよう（beats: の 1 はそのまま）。',
    [`${C}ruby4-l1-edit-drum.step2`]: '緑の旗を押して、音が変わったか聞いてみよう。',
    [`${C}ruby4-l1-edit-drum.debug1`]:
        'ほかの数もためそう。6 はクローズハイハット、4 はクラッシュシンバルだよ。数はブロックの ▼ の番号と同じだよ。',
    [`${C}ruby4-l1-edit-drum.debug2`]: 'drum: と , は消さずに、数だけを書きかえよう。',

    [`${C}ruby4-l1-edit-times.name`]: 'くり返す回数を変えよう',
    [`${C}ruby4-l1-edit-times.task`]: '4.times を 8.times に書きかえて、緑の旗で 8 小節のリズムを鳴らそう',
    [`${C}ruby4-l1-edit-times.step1`]:
        '「4.times do」の 4 がくり返す回数だよ。8 に書きかえよう。. は消さずに、数だけを書きかえるよ。',
    [`${C}ruby4-l1-edit-times.step2`]: '緑の旗を押して、リズムが長くなったか聞いてみよう。',
    [`${C}ruby4-l1-edit-times.debug1`]:
        '「4.times do」から「end」までの命令がくり返されるよ。1 回で「タン・タン・タン・ウン」の 1 小節だね。',
    [`${C}ruby4-l1-edit-times.debug2`]: '長すぎるときは、ステージの上の赤いボタンで止められるよ。',

    [`${C}ruby4-l1-write.name`]: '「ドン・タン」を書こう',
    [`${C}ruby4-l1-write.task`]:
        '白紙のルビータブに、バスドラム（2）とスネアドラム（1）を 1 拍ずつ交互に鳴らし、8 回くり返すプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby4-l1-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby4-l1-write.step2`]:
        '「＿＿」のところをうめよう。くり返すのは 8 回、ドラムは 2（ドン）と 1（タン）だよ。',
    [`${C}ruby4-l1-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、「ドン・タン」が鳴るか聞いてみよう。',
    [`${C}ruby4-l1-write.debug1`]: 'do と end の数が同じか見よう。',
    [`${C}ruby4-l1-write.debug2`]: '2 つのドラムが、どちらも「times do」と「end」のあいだにあるか見よう。',

    'gui.lessons.lesson.ruby4-l2.name': 'キーでメロディを鳴らそう',

    [`${C}ruby4-l2-read.name`]: 'Rubyを読もう（楽器と音符）',
    [`${C}ruby4-l2-read.task`]:
        '1・2・3 のキーでド・レ・ミを鳴らすプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby4-l2-read.step1`]:
        'ブロックとRubyを見比べよう。music.instrument = 1 は「楽器を ピアノ にする」、music.play_note は「音符を鳴らす」。note: のあとの数が音の高さで、60 がド、62 がレ、64 がミだよ。',
    [`${C}ruby4-l2-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby4-l2-read.step3`]:
        '答えたら、緑の旗を押してから、1・2・3 のキーを押して、ド・レ・ミが鳴るか聞いてみよう。',
    [`${C}ruby4-l2-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby4-l2-read.quiz1`]: '楽器を ピアノ にする',
    [`${C}ruby4-l2-read.quiz2`]: '1 キーが押されたとき',
    [`${C}ruby4-l2-read.quiz3`]: '62 の音符を 1 拍鳴らす',

    [`${C}ruby4-l2-edit-instrument.name`]: '楽器を変えよう',
    [`${C}ruby4-l2-edit-instrument.task`]:
        'music.instrument = 1 の 1 を 3 などほかの数に書きかえて、緑の旗を押してから、キーでメロディを鳴らそう',
    [`${C}ruby4-l2-edit-instrument.step1`]:
        '= のあとの数が楽器の種類だよ。1 はピアノ、3 はオルガン。1 を 3 に書きかえよう。',
    [`${C}ruby4-l2-edit-instrument.step2`]:
        '緑の旗を押して楽器を決めたら、1・2・3 のキーを押して、音が変わったか聞いてみよう。',
    [`${C}ruby4-l2-edit-instrument.debug1`]:
        'ほかの数もためそう。4 はギター、12 はフルートだよ。数はブロックの ▼ の番号と同じだよ。',
    [`${C}ruby4-l2-edit-instrument.debug2`]: '楽器が変わらないときは、書きかえたあとに緑の旗を押したか見よう。',

    [`${C}ruby4-l2-edit-note.name`]: '音を変えよう',
    [`${C}ruby4-l2-edit-note.task`]:
        '3 のキーで鳴らす note: 64（ミ）を note: 67（ソ）に書きかえて、3 のキーで鳴らそう',
    [`${C}ruby4-l2-edit-note.step1`]:
        'note: のあとの数が音の高さだよ。1 ふえると半音高くなるよ。ミの 64 を、ソの 67 に書きかえよう。',
    [`${C}ruby4-l2-edit-note.step2`]: '3 のキーを押して、音が高くなったか聞いてみよう。',
    [`${C}ruby4-l2-edit-note.debug1`]:
        'キーを押しても鳴らないときは、ステージを 1 回クリックしてから、もう一度キーを押そう。',
    [`${C}ruby4-l2-edit-note.debug2`]:
        '書きかえるのは「when_key_pressed("3")」の中の行だよ。ほかのキーの行と見まちがえないようにしよう。',

    [`${C}ruby4-l2-write.name`]: 'メロディをくり返そう',
    [`${C}ruby4-l2-write.task`]:
        '白紙のルビータブに、旗を押したら「ド・レ・ミ」（0.5 拍・0.5 拍・1 拍）を 2 回くり返すプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby4-l2-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby4-l2-write.step2`]: '「＿＿」のところをうめよう。レは 62、ミは 64 だよ。',
    [`${C}ruby4-l2-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、メロディが 2 回鳴るか聞いてみよう。',
    [`${C}ruby4-l2-write.debug1`]: 'do と end の数が同じか見よう。',
    [`${C}ruby4-l2-write.debug2`]: '速すぎるときは、beats: のあとの数（拍）を見よう。0.5 は 1 拍の半分だよ。',
};

export const jaHira = {
    'gui.lessons.course.rizumu-wo-tsukurou-ruby.name': 'リズムを つくろう（Ruby）',
    'gui.lessons.course.rizumu-wo-tsukurou-ruby.description':
        'ドラムで リズムを きざむ プログラムと、キーで メロディを ならす プログラムを Ruby で よみ、かずを かきかえて おとを かえ、じぶんで かくよ。',

    'gui.lessons.lesson.ruby4-l1.name': 'くりかえしで リズムを つくろう',

    [`${C}ruby4-l1-read.name`]: 'Ruby を よもう（ドラムと くりかえし）',
    [`${C}ruby4-l1-read.task`]:
        '「タン・タン・タン・ウン」を 4 かい くりかえす プログラムが、Ruby の ぶんで はいって いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby4-l1-read.step1`]:
        'ブロックと Ruby を みくらべよう。music.play_drum は「ドラムを ならす」、music.rest は「やすむ」。drum: の あとの かずが ドラムの しゅるい、beats: の あとの かずが はくだよ。',
    [`${C}ruby4-l1-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby4-l1-read.step3`]: 'こたえたら、みどりのはたを おして、リズムを きいて みよう。',
    [`${C}ruby4-l1-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby4-l1-read.quiz1`]: '4 かい くりかえす',
    [`${C}ruby4-l1-read.quiz2`]: '1 はく やすむ',
    [`${C}ruby4-l1-read.quiz3`]: '「4 かい くりかえす」の おわりの end',

    [`${C}ruby4-l1-edit-drum.name`]: 'ドラムの おとを かえよう',
    [`${C}ruby4-l1-edit-drum.task`]:
        '1 つめの music.play_drum の drum: 1 を drum: 2 に かきかえて、みどりのはたで「ドン・タン・タン・ウン」を ならそう',
    [`${C}ruby4-l1-edit-drum.step1`]:
        'drum: の あとの かずが、ドラムの しゅるいだよ。1 は スネアドラム、2 は バスドラム。ひかって いる 1 つめの music.play_drum の ぎょうの、drum: 1 を drum: 2 に かきかえよう（beats: の 1 は そのまま）。',
    [`${C}ruby4-l1-edit-drum.step2`]: 'みどりのはたを おして、おとが かわったか きいて みよう。',
    [`${C}ruby4-l1-edit-drum.debug1`]:
        'ほかの かずも ためそう。6 は クローズハイハット、4 は クラッシュシンバルだよ。かずは ブロックの ▼ の ばんごうと おなじだよ。',
    [`${C}ruby4-l1-edit-drum.debug2`]: 'drum: と , は けさずに、かずだけを かきかえよう。',

    [`${C}ruby4-l1-edit-times.name`]: 'くりかえす かいすうを かえよう',
    [`${C}ruby4-l1-edit-times.task`]:
        '4.times を 8.times に かきかえて、みどりのはたで 8 しょうせつの リズムを ならそう',
    [`${C}ruby4-l1-edit-times.step1`]:
        '「4.times do」の 4 が くりかえす かいすうだよ。8 に かきかえよう。. は けさずに、かずだけを かきかえるよ。',
    [`${C}ruby4-l1-edit-times.step2`]: 'みどりのはたを おして、リズムが ながく なったか きいて みよう。',
    [`${C}ruby4-l1-edit-times.debug1`]:
        '「4.times do」から「end」までの めいれいが くりかえされるよ。1 かいで「タン・タン・タン・ウン」の 1 しょうせつだね。',
    [`${C}ruby4-l1-edit-times.debug2`]: 'ながすぎる ときは、ステージの うえの あかい ボタンで とめられるよ。',

    [`${C}ruby4-l1-write.name`]: '「ドン・タン」を かこう',
    [`${C}ruby4-l1-write.task`]:
        'はくしの ルビータブに、バスドラム（2）と スネアドラム（1）を 1 はくずつ こうごに ならし、8 かい くりかえす プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby4-l1-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby4-l1-write.step2`]:
        '「＿＿」の ところを うめよう。くりかえすのは 8 かい、ドラムは 2（ドン）と 1（タン）だよ。',
    [`${C}ruby4-l1-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、「ドン・タン」が なるか きいて みよう。',
    [`${C}ruby4-l1-write.debug1`]: 'do と end の かずが おなじか みよう。',
    [`${C}ruby4-l1-write.debug2`]: '2 つの ドラムが、どちらも「times do」と「end」の あいだに あるか みよう。',

    'gui.lessons.lesson.ruby4-l2.name': 'キーで メロディを ならそう',

    [`${C}ruby4-l2-read.name`]: 'Ruby を よもう（がっきと おんぷ）',
    [`${C}ruby4-l2-read.task`]:
        '1・2・3 の キーで ド・レ・ミを ならす プログラムが、Ruby の ぶんで はいって いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby4-l2-read.step1`]:
        'ブロックと Ruby を みくらべよう。music.instrument = 1 は「がっきを ピアノ に する」、music.play_note は「おんぷを ならす」。note: の あとの かずが おとの たかさで、60 が ド、62 が レ、64 が ミだよ。',
    [`${C}ruby4-l2-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby4-l2-read.step3`]:
        'こたえたら、みどりのはたを おしてから、1・2・3 の キーを おして、ド・レ・ミが なるか きいて みよう。',
    [`${C}ruby4-l2-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby4-l2-read.quiz1`]: 'がっきを ピアノ に する',
    [`${C}ruby4-l2-read.quiz2`]: '1 キーが おされたとき',
    [`${C}ruby4-l2-read.quiz3`]: '62 の おんぷを 1 はく ならす',

    [`${C}ruby4-l2-edit-instrument.name`]: 'がっきを かえよう',
    [`${C}ruby4-l2-edit-instrument.task`]:
        'music.instrument = 1 の 1 を 3 など ほかの かずに かきかえて、みどりのはたを おしてから、キーで メロディを ならそう',
    [`${C}ruby4-l2-edit-instrument.step1`]:
        '= の あとの かずが がっきの しゅるいだよ。1 は ピアノ、3 は オルガン。1 を 3 に かきかえよう。',
    [`${C}ruby4-l2-edit-instrument.step2`]:
        'みどりのはたを おして がっきを きめたら、1・2・3 の キーを おして、おとが かわったか きいて みよう。',
    [`${C}ruby4-l2-edit-instrument.debug1`]:
        'ほかの かずも ためそう。4 は ギター、12 は フルートだよ。かずは ブロックの ▼ の ばんごうと おなじだよ。',
    [`${C}ruby4-l2-edit-instrument.debug2`]:
        'がっきが かわらない ときは、かきかえた あとに みどりのはたを おしたか みよう。',

    [`${C}ruby4-l2-edit-note.name`]: 'おとを かえよう',
    [`${C}ruby4-l2-edit-note.task`]:
        '3 の キーで ならす note: 64（ミ）を note: 67（ソ）に かきかえて、3 の キーで ならそう',
    [`${C}ruby4-l2-edit-note.step1`]:
        'note: の あとの かずが おとの たかさだよ。1 ふえると はんおん たかく なるよ。ミの 64 を、ソの 67 に かきかえよう。',
    [`${C}ruby4-l2-edit-note.step2`]: '3 の キーを おして、おとが たかく なったか きいて みよう。',
    [`${C}ruby4-l2-edit-note.debug1`]:
        'キーを おしても ならない ときは、ステージを 1 かい クリックしてから、もう いちど キーを おそう。',
    [`${C}ruby4-l2-edit-note.debug2`]:
        'かきかえるのは「when_key_pressed("3")」の なかの ぎょうだよ。ほかの キーの ぎょうと みまちがえない ように しよう。',

    [`${C}ruby4-l2-write.name`]: 'メロディを くりかえそう',
    [`${C}ruby4-l2-write.task`]:
        'はくしの ルビータブに、はたを おしたら「ド・レ・ミ」（0.5 はく・0.5 はく・1 はく）を 2 かい くりかえす プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby4-l2-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby4-l2-write.step2`]: '「＿＿」の ところを うめよう。レは 62、ミは 64 だよ。',
    [`${C}ruby4-l2-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、メロディが 2 かい なるか きいて みよう。',
    [`${C}ruby4-l2-write.debug1`]: 'do と end の かずが おなじか みよう。',
    [`${C}ruby4-l2-write.debug2`]:
        'はやすぎる ときは、beats: の あとの かず（はく）を みよう。0.5 は 1 はくの はんぶんだよ。',
};

export const en = {
    'gui.lessons.course.rizumu-wo-tsukurou-ruby.name': 'Make a Rhythm (Ruby)',
    'gui.lessons.course.rizumu-wo-tsukurou-ruby.description':
        'Read a drum rhythm and a melody played with keys in Ruby, change numbers to change the sound, and write your own.',

    'gui.lessons.lesson.ruby4-l1.name': 'Make a Rhythm with Repeat',

    [`${C}ruby4-l1-read.name`]: 'Read Ruby (Drums and Repeat)',
    [`${C}ruby4-l1-read.task`]:
        'The program that repeats "tan, tan, tan, rest" 4 times is in Ruby.\nCompare it with the blocks in the hint, and click the line of each command in the editor',
    [`${C}ruby4-l1-read.step1`]:
        'Compare the blocks and Ruby. music.play_drum is "play drum" and music.rest is "rest". The number after drum: is the kind of drum, and the number after beats: is the beats.',
    [`${C}ruby4-l1-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby4-l1-read.step3`]: 'After answering, click the green flag and listen to the rhythm.',
    [`${C}ruby4-l1-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby4-l1-read.quiz1`]: 'repeat 4',
    [`${C}ruby4-l1-read.quiz2`]: 'rest for 1 beats',
    [`${C}ruby4-l1-read.quiz3`]: 'the end of "repeat 4"',

    [`${C}ruby4-l1-edit-drum.name`]: 'Change the Drum',
    [`${C}ruby4-l1-edit-drum.task`]:
        'Change drum: 1 of the first music.play_drum to drum: 2, and play "don, tan, tan, rest" with the green flag',
    [`${C}ruby4-l1-edit-drum.step1`]:
        'The number after drum: is the kind of drum. 1 is the snare drum and 2 is the bass drum. In the highlighted line of the first music.play_drum, change drum: 1 to drum: 2 (keep the 1 of beats:).',
    [`${C}ruby4-l1-edit-drum.step2`]: 'Click the green flag and listen if the sound changed.',
    [`${C}ruby4-l1-edit-drum.debug1`]:
        'Try other numbers too. 6 is the closed hi-hat and 4 is the crash cymbal. The numbers are the same as in the ▼ of the block.',
    [`${C}ruby4-l1-edit-drum.debug2`]: 'Keep drum: and the comma. Change only the number.',

    [`${C}ruby4-l1-edit-times.name`]: 'Change the Times to Repeat',
    [`${C}ruby4-l1-edit-times.task`]: 'Change 4.times to 8.times, and play 8 measures with the green flag',
    [`${C}ruby4-l1-edit-times.step1`]:
        'The 4 of "4.times do" is how many times to repeat. Change it to 8. Keep the dot and change only the number.',
    [`${C}ruby4-l1-edit-times.step2`]: 'Click the green flag and listen if the rhythm got longer.',
    [`${C}ruby4-l1-edit-times.debug1`]:
        'The commands from "4.times do" to "end" are repeated. One time is one measure of "tan, tan, tan, rest".',
    [`${C}ruby4-l1-edit-times.debug2`]: 'If it is too long, you can stop it with the red button above the stage.',

    [`${C}ruby4-l1-write.name`]: 'Write "Don, Tan"',
    [`${C}ruby4-l1-write.task`]:
        'In the blank Ruby tab, write a program that plays the bass drum (2) and the snare drum (1) for 1 beat each, repeating 8 times, and run it with the green flag',
    [`${C}ruby4-l1-write.step1`]:
        'Write these blocks in Ruby. You can also add them from the command list in the toolbar.',
    [`${C}ruby4-l1-write.step2`]: 'Fill in the "＿＿". Repeat 8 times, and the drums are 2 (don) and 1 (tan).',
    [`${C}ruby4-l1-write.step3`]: 'Click ▶ in the toolbar or the green flag, and listen to "don, tan".',
    [`${C}ruby4-l1-write.debug1`]: 'Check that you have as many ends as dos.',
    [`${C}ruby4-l1-write.debug2`]: 'Check that both drums are between "times do" and "end".',

    'gui.lessons.lesson.ruby4-l2.name': 'Play a Melody with Keys',

    [`${C}ruby4-l2-read.name`]: 'Read Ruby (Instrument and Notes)',
    [`${C}ruby4-l2-read.task`]:
        'The program that plays do, re and mi with the keys 1, 2 and 3 is in Ruby.\nCompare it with the blocks in the hint, and click the line of each command in the editor',
    [`${C}ruby4-l2-read.step1`]:
        'Compare the blocks and Ruby. music.instrument = 1 is "set instrument to piano", and music.play_note is "play note". The number after note: is the pitch: 60 is do, 62 is re and 64 is mi.',
    [`${C}ruby4-l2-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby4-l2-read.step3`]:
        'After answering, click the green flag, then press the keys 1, 2 and 3 and listen to do, re and mi.',
    [`${C}ruby4-l2-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby4-l2-read.quiz1`]: 'set instrument to piano',
    [`${C}ruby4-l2-read.quiz2`]: 'when 1 key pressed',
    [`${C}ruby4-l2-read.quiz3`]: 'play note 62 for 1 beats',

    [`${C}ruby4-l2-edit-instrument.name`]: 'Change the Instrument',
    [`${C}ruby4-l2-edit-instrument.task`]:
        'Change the 1 of music.instrument = 1 to another number like 3, click the green flag, and play the melody with the keys',
    [`${C}ruby4-l2-edit-instrument.step1`]:
        'The number after = is the kind of instrument. 1 is the piano and 3 is the organ. Change 1 to 3.',
    [`${C}ruby4-l2-edit-instrument.step2`]:
        'Click the green flag to set the instrument, then press the keys 1, 2 and 3 and listen if the sound changed.',
    [`${C}ruby4-l2-edit-instrument.debug1`]:
        'Try other numbers too. 4 is the guitar and 12 is the flute. The numbers are the same as in the ▼ of the block.',
    [`${C}ruby4-l2-edit-instrument.debug2`]:
        'If the instrument does not change, check that you clicked the green flag after the change.',

    [`${C}ruby4-l2-edit-note.name`]: 'Change a Note',
    [`${C}ruby4-l2-edit-note.task`]:
        'Change note: 64 (mi) of the key 3 to note: 67 (sol), and play it with the key 3',
    [`${C}ruby4-l2-edit-note.step1`]:
        'The number after note: is the pitch. One more is a half step higher. Change 64 (mi) to 67 (sol).',
    [`${C}ruby4-l2-edit-note.step2`]: 'Press the key 3, and listen if the sound got higher.',
    [`${C}ruby4-l2-edit-note.debug1`]:
        'If nothing plays when you press a key, click the stage once, then press the key again.',
    [`${C}ruby4-l2-edit-note.debug2`]:
        'Change the line inside "when_key_pressed("3")". Be careful not to change the line of another key.',

    [`${C}ruby4-l2-write.name`]: 'Repeat a Melody',
    [`${C}ruby4-l2-write.task`]:
        'In the blank Ruby tab, write a program that repeats "do, re, mi" (0.5, 0.5 and 1 beat) 2 times when the flag is clicked, and run it with the green flag',
    [`${C}ruby4-l2-write.step1`]:
        'Write these blocks in Ruby. You can also add them from the command list in the toolbar.',
    [`${C}ruby4-l2-write.step2`]: 'Fill in the "＿＿". Re is 62 and mi is 64.',
    [`${C}ruby4-l2-write.step3`]: 'Click ▶ in the toolbar or the green flag, and listen if the melody plays 2 times.',
    [`${C}ruby4-l2-write.debug1`]: 'Check that you have as many ends as dos.',
    [`${C}ruby4-l2-write.debug2`]:
        'If it is too fast, check the number after beats: (the beats). 0.5 is half of a beat.',
};
