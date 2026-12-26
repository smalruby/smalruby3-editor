// 高校の情報Ⅰのコース H4「関数で整理し、テストで確かめる」（高 1・#3683・EPIC #3617）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// プログラムは共通テスト用プログラム表記（日本語モードの標準の形）で書く。問題文の関数（大きいほう・料金・いちばん大きい）は
// 自作で、共通テストの問題は写さない（#3617 の Q6）。行は日本語タブの行番号（(01) が冒頭の説明文）で指す。
// 日本語のコースは日本語タブの無い表示の言葉ではレッスン表に出さないが、文言は 3 つの言葉にそろえる。

const C = 'gui.lessons.challenge.';
const DEF = `${C}info1-h4-l1-define.`;
const TEST = `${C}info1-h4-l1-test.`;
const USE = `${C}info1-h4-l1-use.`;
const BOUND = `${C}info1-h4-l1-boundary.`;
const COMB = `${C}info1-h4-l1-combine.`;

export const ja = {
    'gui.lessons.course.info1-h4-function.name': '関数で整理し、テストで確かめる',
    'gui.lessons.course.info1-h4-function.description':
        '問題文で用意された関数を自分で定義して使い、期待する値とくらべるテストで確かめるよ。',
    'gui.lessons.lesson.info1-h4-l1.name': '関数を定義してテストしよう',

    [`${DEF}name`]: '用意された関数を定義しよう',
    [`${DEF}task`]:
        '問題文に「関数 大きいほう(a, b) は、a と b のうち大きいほうの値を返す」とあるよ。\nいまの 大きいほう は a をそのまま返す。大きいほうの値を返すように定義を直して、8 を表示しよう',
    [`${DEF}step1`]:
        '(02) とその下の字下げした行が、関数 大きいほう の定義。(04) で 大きいほう(3, 8) を呼ぶと、a に 3、b に 8 が入り、「a を返す」で 3 が返ってくるよ。',
    [`${DEF}step2`]: '(03) を「もし a > b ならば:」にして、その中で a を返し、「そうでなければ:」の中で b を返そう。',
    [`${DEF}step3`]: '▶ を押して動かそう。8 が表示されたらできた。',
    [`${DEF}debug1`]:
        '「a を返す」「b を返す」の行が、もし・そうでなければ の中（さらに字下げした行）にあるか見よう。',
    [`${DEF}debug2`]: '表示する(大きいほう(3, 8)) の行は、関数の外（字下げしない行）に置こう。',
    [`${DEF}quiz.question`]: '大きいほう(8, 3) を呼ぶと、関数の中の a と b はいくつになる？',
    [`${DEF}quiz.choice1`]: 'a が 3、b が 8',
    [`${DEF}quiz.choice2`]: '大きいほうの 8 だけが入る',
    [`${DEF}quiz.choice3`]: 'a が 8、b が 3',
    [`${DEF}quiz.explanation`]:
        '呼び出すときに書いた値が、順に引数に入る。1 つ目の 8 が a、2 つ目の 3 が b。関数は引数の値を使って計算し、「を返す」で値を返す。',

    [`${TEST}name`]: 'テストで確かめよう',
    [`${TEST}task`]:
        '(08) から (11) は、大きいほう のテスト。関数の値が期待する値と同じなら ok を 1 ふやし、最後に通ったテストの数を表示するよ。\n2 つの値が同じとき（5 と 5）のテストを足して、3 つのテストが通ることを確かめよう',
    [`${TEST}step1`]:
        '(08) の「もし 大きいほう(3, 8) == 8 ならば:」は、関数の値（実際の値）と 8（期待する値）をくらべている。同じなら (09) で ok が 1 ふえる。',
    [`${TEST}step2`]:
        '(12) に「もし 大きいほう(5, 5) == 5 ならば:」を足し、(13) に字下げして ok = ok + 1 を書こう。表示する(ok) はいちばん下のまま。',
    [`${TEST}step3`]: '▶ を押して動かそう。3 が表示されたら、3 つのテストが全部通った。',
    [`${TEST}debug1`]: 'ok = ok + 1 が、足した もし の中（字下げした行）にあるか見よう。',
    [`${TEST}debug2`]: '表示する(ok) が、テストのあと（いちばん下）にあるか見よう。',
    [`${TEST}quiz.question`]: 'テストに、2 つの値が同じとき（5 と 5）を入れるのはなぜ？',
    [`${TEST}quiz.choice1`]: 'テストの数が多いほど、プログラムが速くなるから',
    [`${TEST}quiz.choice2`]:
        '大きい・小さいが入れかわる境目（同じ値のとき）でも、期待どおりの値を返すかを確かめるため',
    [`${TEST}quiz.choice3`]: '同じ値をくらべると、ok が 2 ふえるから',
    [`${TEST}quiz.explanation`]:
        'まちがいは、条件が変わる境目に出やすい。大きい・小さい・同じ、のように場合を分けてテストすると、どの場合も期待どおりかを確かめられる。',

    [`${USE}name`]: '関数で整理しよう',
    [`${USE}task`]:
        'いまのプログラムは、配列 Tensu の最大の値を「もし」で求めているよ。\n(10) と (11) の「もし」を、関数 大きいほう を呼ぶ 1 行にまとめて、最大の 9 を表示しよう',
    [`${USE}step1`]:
        '(10) と (11) は「Tensu[i] が saidai より大きければ、saidai を入れかえる」。これは、saidai と Tensu[i] の大きいほうを saidai に入れるのと同じだよ。',
    [`${USE}step2`]:
        '(10) と (11) を消して、(10) に saidai = 大きいほう(saidai, Tensu[i]) を書こう（くり返しの中なので字下げする）。',
    [`${USE}step3`]: '▶ を押して動かそう。9 が表示されたらできた。',
    [`${USE}debug1`]: 'saidai = 大きいほう(saidai, Tensu[i]) が、くり返しの中（字下げした行）にあるか見よう。',
    [`${USE}debug2`]: '関数の値を saidai に入れているか見よう。「saidai =」が無いと、saidai は変わらない。',
    [`${USE}quiz.question`]: 'このプログラムで、関数 大きいほう は何回呼ばれる？',
    [`${USE}quiz.choice1`]: '4 回',
    [`${USE}quiz.choice2`]: '5 回',
    [`${USE}quiz.choice3`]: '1 回',
    [`${USE}quiz.explanation`]:
        'i は 2 から 要素数(Tensu)（5）まで変わるので、くり返しは 4 回。1 回ごとに 大きいほう を 1 回呼ぶ。定義は 1 回書くだけで、何回でも呼べる。',

    [`${BOUND}name`]: 'テストで誤りを見つけよう',
    [`${BOUND}task`]:
        '問題文に「関数 料金(ninzu) は、ninzu 人の入場料の合計を返す。1 人 500 円。10 人以上の団体は 1 人 400 円」とあるよ。\nテストを動かすと 2 しか表示されない。通らないテストを見つけて、料金 の定義を直そう',
    [`${BOUND}step1`]:
        '3 つのテストのうち、どれが通らないかを考えよう。(10) の 料金(10) は、10 人なので 1 人 400 円の 4000 になってほしい。',
    [`${BOUND}step2`]: '「10 人以上」は 10 人を含む。(03) の > を >= にしよう。',
    [`${BOUND}step3`]: '▶ を押して動かそう。3 が表示されたら、3 つのテストが全部通った。',
    [`${BOUND}debug1`]: '(03) の記号が >= になっているか見よう（= を > の右に書く）。',
    [`${BOUND}debug2`]: 'テストの期待する値（1500・4000・4800）は変えない。直すのは関数の定義のほう。',
    [`${BOUND}quiz.question`]: '直す前の 料金(10) は、いくつを返していた？',
    [`${BOUND}quiz.choice1`]: '4000',
    [`${BOUND}quiz.choice2`]: '5000',
    [`${BOUND}quiz.choice3`]: '4400',
    [`${BOUND}quiz.explanation`]:
        '10 > 10 は偽なので「そうでなければ」に進み、10 * 500 = 5000 を返していた。境目の 10 人をテストに入れていたので、誤りが見つかった。',

    [`${COMB}name`]: '関数の中で関数を使おう',
    [`${COMB}task`]:
        '問題文に「関数 いちばん大きい(a, b, c) は、3 つのうちいちばん大きい値を返す」とあるよ。\nいまの定義は a と b しかくらべていないので、テストが 2 つしか通らない。大きいほう を使って直そう',
    [`${COMB}step1`]:
        '(10) の いちばん大きい(1, 2, 3) は、c の 3 がいちばん大きい。いまの定義では、a と b の大きいほうの 2 が返ってしまう。',
    [`${COMB}step2`]:
        '(08) を「大きいほう(大きいほう(a, b), c) を返す」にしよう。先に a と b の大きいほうを求め、それと c の大きいほうを返す。',
    [`${COMB}step3`]: '▶ を押して動かそう。3 が表示されたら、3 つのテストが全部通った。',
    [`${COMB}debug1`]: 'かっこの数が合っているか見よう。「大きいほう(」が 2 つあるので、「)」も 2 つ要る。',
    [`${COMB}debug2`]: '関数 大きいほう の定義（(02) から (06)）は変えない。',
    [`${COMB}quiz.question`]: 'いちばん大きい(4, 9, 7) で、内側の 大きいほう(a, b) はいくつを返す？',
    [`${COMB}quiz.choice1`]: '4',
    [`${COMB}quiz.choice2`]: '7',
    [`${COMB}quiz.choice3`]: '9',
    [`${COMB}quiz.explanation`]:
        '内側の 大きいほう(4, 9) は 9 を返す。そのあと外側の 大きいほう(9, 7) が 9 を返す。関数の値は、別の関数の引数に使える。',
};

export const jaHira = {
    'gui.lessons.course.info1-h4-function.name': 'かんすうで せいりし、テストで たしかめる',
    'gui.lessons.course.info1-h4-function.description':
        'もんだいぶんで ようい された かんすうを じぶんで ていぎして つかい、きたいする あたいと くらべる テストで たしかめるよ。',
    'gui.lessons.lesson.info1-h4-l1.name': 'かんすうを ていぎして テストしよう',

    [`${DEF}name`]: 'ようい された かんすうを ていぎしよう',
    [`${DEF}task`]:
        'もんだいぶんに「関数 大きいほう(a, b) は、a と b の うち おおきい ほうの あたいを かえす」と あるよ。\nいまの 大きいほう は a を そのまま かえす。おおきい ほうの あたいを かえすように ていぎを なおして、8 を ひょうじしよう',
    [`${DEF}step1`]:
        '(02) と その したの じさげした ぎょうが、関数 大きいほう の ていぎ。(04) で 大きいほう(3, 8) を よぶと、a に 3、b に 8 が はいり、「a を返す」で 3 が かえって くるよ。',
    [`${DEF}step2`]:
        '(03) を「もし a > b ならば:」に して、その なかで a を かえし、「そうでなければ:」の なかで b を かえそう。',
    [`${DEF}step3`]: '▶ を おして うごかそう。8 が ひょうじされたら できた。',
    [`${DEF}debug1`]:
        '「a を返す」「b を返す」の ぎょうが、もし・そうでなければ の なか（さらに じさげした ぎょう）に あるか みよう。',
    [`${DEF}debug2`]: '表示する(大きいほう(3, 8)) の ぎょうは、かんすうの そと（じさげしない ぎょう）に おこう。',
    [`${DEF}quiz.question`]: 'かんすう おおきいほう に 8, 3 の じゅんに わたすと、なかの a と b は いくつ？',
    [`${DEF}quiz.choice1`]: 'a が 3、b が 8',
    [`${DEF}quiz.choice2`]: 'おおきい ほうの 8 だけが はいる',
    [`${DEF}quiz.choice3`]: 'a が 8、b が 3',
    [`${DEF}quiz.explanation`]:
        'よびだす ときに かいた あたいが、じゅんに ひきすうに はいる。1 つめの 8 が a、2 つめの 3 が b。かんすうは ひきすうの あたいを つかって けいさんし、あたいを かえす。',

    [`${TEST}name`]: 'テストで たしかめよう',
    [`${TEST}task`]:
        '(08) から (11) は、大きいほう の テスト。かんすうの あたいが きたいする あたいと おなじなら ok を 1 ふやし、さいごに とおった テストの かずを ひょうじするよ。\n2 つの あたいが おなじ とき（5 と 5）の テストを たして、3 つの テストが とおることを たしかめよう',
    [`${TEST}step1`]:
        '(08) の「もし 大きいほう(3, 8) == 8 ならば:」は、かんすうの あたい（じっさいの あたい）と 8（きたいする あたい）を くらべている。おなじなら (09) で ok が 1 ふえる。',
    [`${TEST}step2`]:
        '(12) に「もし 大きいほう(5, 5) == 5 ならば:」を たし、(13) に じさげして ok = ok + 1 を かこう。表示する(ok) は いちばん したの まま。',
    [`${TEST}step3`]: '▶ を おして うごかそう。3 が ひょうじされたら、3 つの テストが ぜんぶ とおった。',
    [`${TEST}debug1`]: 'ok = ok + 1 が、たした もし の なか（じさげした ぎょう）に あるか みよう。',
    [`${TEST}debug2`]: '表示する(ok) が、テストの あと（いちばん した）に あるか みよう。',
    [`${TEST}quiz.question`]: 'テストに、2 つの あたいが おなじ とき（5 と 5）を いれるのは なぜ？',
    [`${TEST}quiz.choice1`]: 'テストの かずが おおいほど、プログラムが はやく なるから',
    [`${TEST}quiz.choice2`]:
        'おおきい・ちいさいが いれかわる さかいめ（おなじ あたいの とき）でも、きたいどおりの あたいを かえすかを たしかめるため',
    [`${TEST}quiz.choice3`]: 'おなじ あたいを くらべると、ok が 2 ふえるから',
    [`${TEST}quiz.explanation`]:
        'まちがいは、じょうけんが かわる さかいめに でやすい。おおきい・ちいさい・おなじ、のように ばあいを わけて テストすると、どの ばあいも きたいどおりかを たしかめられる。',

    [`${USE}name`]: 'かんすうで せいりしよう',
    [`${USE}task`]:
        'いまの プログラムは、はいれつ Tensu の さいだいの あたいを「もし」で もとめているよ。\n(10) と (11) の「もし」を、関数 大きいほう を よぶ 1 ぎょうに まとめて、さいだいの 9 を ひょうじしよう',
    [`${USE}step1`]:
        '(10) と (11) は「Tensu[i] が saidai より おおきければ、saidai を いれかえる」。これは、saidai と Tensu[i] の おおきい ほうを saidai に いれるのと おなじだよ。',
    [`${USE}step2`]:
        '(10) と (11) を けして、(10) に saidai = 大きいほう(saidai, Tensu[i]) を かこう（くりかえしの なかなので じさげする）。',
    [`${USE}step3`]: '▶ を おして うごかそう。9 が ひょうじされたら できた。',
    [`${USE}debug1`]:
        'saidai = 大きいほう(saidai, Tensu[i]) が、くりかえしの なか（じさげした ぎょう）に あるか みよう。',
    [`${USE}debug2`]:
        'かんすうの あたいを saidai に いれているか みよう。「saidai =」が ないと、saidai は かわらない。',
    [`${USE}quiz.question`]: 'この プログラムで、かんすう おおきいほう は なんかい よばれる？',
    [`${USE}quiz.choice1`]: '4 かい',
    [`${USE}quiz.choice2`]: '5 かい',
    [`${USE}quiz.choice3`]: '1 かい',
    [`${USE}quiz.explanation`]:
        'i は 2 から 5 まで かわるので、くりかえしは 4 かい。1 かい ごとに おおきいほう を 1 かい よぶ。ていぎは 1 かい かくだけで、なんかいでも よべる。',

    [`${BOUND}name`]: 'テストで あやまりを みつけよう',
    [`${BOUND}task`]:
        'もんだいぶんに「関数 料金(ninzu) は、ninzu にんの にゅうじょうりょうの ごうけいを かえす。1 にん 500 えん。10 にん いじょうの だんたいは 1 にん 400 えん」と あるよ。\nテストを うごかすと 2 しか ひょうじされない。とおらない テストを みつけて、料金 の ていぎを なおそう',
    [`${BOUND}step1`]:
        '3 つの テストの うち、どれが とおらないかを かんがえよう。(10) の 料金(10) は、10 にんなので 1 にん 400 えんの 4000 に なって ほしい。',
    [`${BOUND}step2`]: '「10 にん いじょう」は 10 にんを ふくむ。(03) の > を >= に しよう。',
    [`${BOUND}step3`]: '▶ を おして うごかそう。3 が ひょうじされたら、3 つの テストが ぜんぶ とおった。',
    [`${BOUND}debug1`]: '(03) の きごうが >= に なっているか みよう（= を > の みぎに かく）。',
    [`${BOUND}debug2`]:
        'テストの きたいする あたい（1500・4000・4800）は かえない。なおすのは かんすうの ていぎの ほう。',
    [`${BOUND}quiz.question`]: 'なおす まえ、10 にんの りょうきんは いくつを かえしていた？',
    [`${BOUND}quiz.choice1`]: '4000',
    [`${BOUND}quiz.choice2`]: '5000',
    [`${BOUND}quiz.choice3`]: '4400',
    [`${BOUND}quiz.explanation`]:
        '10 > 10 は ぎ なので「そうでなければ」の ほうに すすみ、10 * 500 = 5000 を かえしていた。さかいめの 10 にんを テストに いれていたので、あやまりが みつかった。',

    [`${COMB}name`]: 'かんすうの なかで かんすうを つかおう',
    [`${COMB}task`]:
        'もんだいぶんに「関数 いちばん大きい(a, b, c) は、3 つの うち いちばん おおきい あたいを かえす」と あるよ。\nいまの ていぎは a と b しか くらべていないので、テストが 2 つしか とおらない。大きいほう を つかって なおそう',
    [`${COMB}step1`]:
        '(10) の いちばん大きい(1, 2, 3) は、c の 3 が いちばん おおきい。いまの ていぎでは、a と b の おおきい ほうの 2 が かえって しまう。',
    [`${COMB}step2`]:
        '(08) を「大きいほう(大きいほう(a, b), c) を返す」に しよう。さきに a と b の おおきい ほうを もとめ、それと c の おおきい ほうを かえす。',
    [`${COMB}step3`]: '▶ を おして うごかそう。3 が ひょうじされたら、3 つの テストが ぜんぶ とおった。',
    [`${COMB}debug1`]: 'かっこの かずが あっているか みよう。「大きいほう(」が 2 つ あるので、「)」も 2 つ いる。',
    [`${COMB}debug2`]: '関数 大きいほう の ていぎ（(02) から (06)）は かえない。',
    [`${COMB}quiz.question`]: '4, 9, 7 を わたすと、うちがわの おおきいほう(a, b) は いくつを かえす？',
    [`${COMB}quiz.choice1`]: '4',
    [`${COMB}quiz.choice2`]: '7',
    [`${COMB}quiz.choice3`]: '9',
    [`${COMB}quiz.explanation`]:
        'うちがわの おおきいほう(4, 9) は 9 を かえす。その あと そとがわの おおきいほう(9, 7) が 9 を かえす。かんすうの あたいは、べつの かんすうの ひきすうに つかえる。',
};

export const en = {
    'gui.lessons.course.info1-h4-function.name': 'Organize with Functions and Check with Tests',
    'gui.lessons.course.info1-h4-function.description':
        'Define the functions given in a problem yourself, use them, and check them with tests that compare the result with the expected value.',
    'gui.lessons.lesson.info1-h4-l1.name': 'Define a function and test it',

    [`${DEF}name`]: 'Define the given function',
    [`${DEF}task`]:
        'The problem says: "the function 大きいほう(a, b) returns the bigger of a and b".\nRight now 大きいほう just returns a. Fix the definition so that it returns the bigger value, and show 8',
    [`${DEF}step1`]:
        '(02) and the indented line below it are the definition of the function 大きいほう. Calling 大きいほう(3, 8) in (04) puts 3 in a and 8 in b, and "a を返す" returns 3.',
    [`${DEF}step2`]:
        'Change (03) to "もし a > b ならば:", return a inside it, and return b inside "そうでなければ:".',
    [`${DEF}step3`]: 'Press ▶ to run it. When 8 is shown, you did it.',
    [`${DEF}debug1`]:
        'Check that the lines "a を返す" and "b を返す" are inside もし / そうでなければ (indented one more step).',
    [`${DEF}debug2`]: 'Keep the line 表示する(大きいほう(3, 8)) outside the function (not indented).',
    [`${DEF}quiz.question`]: 'When you call 大きいほう(8, 3), what are a and b inside the function?',
    [`${DEF}quiz.choice1`]: 'a is 3 and b is 8',
    [`${DEF}quiz.choice2`]: 'Only the bigger one, 8, goes in',
    [`${DEF}quiz.choice3`]: 'a is 8 and b is 3',
    [`${DEF}quiz.explanation`]:
        'The values you write in the call go into the parameters in order: the first, 8, into a and the second, 3, into b. The function computes with them and returns a value with "を返す".',

    [`${TEST}name`]: 'Check with tests',
    [`${TEST}task`]:
        'Lines (08) to (11) are tests of 大きいほう. When the value of the function equals the expected value, ok goes up by 1, and the number of passed tests is shown at the end.\nAdd a test for two equal values (5 and 5) and check that the 3 tests pass',
    [`${TEST}step1`]:
        '"もし 大きいほう(3, 8) == 8 ならば:" in (08) compares the value of the function (the actual value) with 8 (the expected value). When they are the same, (09) adds 1 to ok.',
    [`${TEST}step2`]:
        'Add "もし 大きいほう(5, 5) == 5 ならば:" at (12), and indent ok = ok + 1 at (13) inside it. Keep 表示する(ok) at the bottom.',
    [`${TEST}step3`]: 'Press ▶ to run it. When 3 is shown, all 3 tests passed.',
    [`${TEST}debug1`]: 'Check that ok = ok + 1 is inside the もし you added (indented).',
    [`${TEST}debug2`]: 'Check that 表示する(ok) comes after the tests (at the bottom).',
    [`${TEST}quiz.question`]: 'Why do we add a test where the two values are the same (5 and 5)?',
    [`${TEST}quiz.choice1`]: 'More tests make the program run faster',
    [`${TEST}quiz.choice2`]:
        'To check that it returns the expected value even at the boundary where bigger and smaller switch (equal values)',
    [`${TEST}quiz.choice3`]: 'Comparing the same values adds 2 to ok',
    [`${TEST}quiz.explanation`]:
        'Mistakes tend to appear where the condition changes. Testing separate cases (bigger, smaller, the same) checks that every case gives the expected value.',

    [`${USE}name`]: 'Organize with a function',
    [`${USE}task`]:
        'Right now the program finds the largest value of the array Tensu with もし.\nReplace the もし in (10) and (11) with one line that calls the function 大きいほう, and show the largest value 9',
    [`${USE}step1`]:
        '(10) and (11) say "if Tensu[i] is bigger than saidai, replace saidai". That is the same as putting the bigger of saidai and Tensu[i] into saidai.',
    [`${USE}step2`]:
        'Delete (10) and (11), and write saidai = 大きいほう(saidai, Tensu[i]) at (10) (indented, because it is inside the loop).',
    [`${USE}step3`]: 'Press ▶ to run it. When 9 is shown, you did it.',
    [`${USE}debug1`]: 'Check that saidai = 大きいほう(saidai, Tensu[i]) is inside the loop (indented).',
    [`${USE}debug2`]:
        'Check that the value of the function goes into saidai. Without "saidai =", saidai does not change.',
    [`${USE}quiz.question`]: 'How many times is the function 大きいほう called in this program?',
    [`${USE}quiz.choice1`]: '4 times',
    [`${USE}quiz.choice2`]: '5 times',
    [`${USE}quiz.choice3`]: 'Once',
    [`${USE}quiz.explanation`]:
        'i goes from 2 to 要素数(Tensu) (5), so the loop runs 4 times and calls 大きいほう once each time. You write the definition once and can call it as many times as you like.',

    [`${BOUND}name`]: 'Find a mistake with tests',
    [`${BOUND}task`]:
        'The problem says: "the function 料金(ninzu) returns the total admission fee for ninzu people. It is 500 yen per person, and 400 yen per person for groups of 10 or more".\nThe tests show only 2. Find the test that fails and fix the definition of 料金',
    [`${BOUND}step1`]:
        'Think about which of the 3 tests fails. 料金(10) in (10) is for 10 people, so it should be 400 yen each, 4000.',
    [`${BOUND}step2`]: '"10 or more" includes 10. Change > in (03) to >=.',
    [`${BOUND}step3`]: 'Press ▶ to run it. When 3 is shown, all 3 tests passed.',
    [`${BOUND}debug1`]: 'Check that the sign in (03) is >= (write = to the right of >).',
    [`${BOUND}debug2`]:
        'Do not change the expected values of the tests (1500, 4000, 4800). Fix the definition of the function.',
    [`${BOUND}quiz.question`]: 'Before the fix, what did 料金(10) return?',
    [`${BOUND}quiz.choice1`]: '4000',
    [`${BOUND}quiz.choice2`]: '5000',
    [`${BOUND}quiz.choice3`]: '4400',
    [`${BOUND}quiz.explanation`]:
        '10 > 10 is false, so it went to そうでなければ and returned 10 * 500 = 5000. The tests included the boundary, 10 people, so the mistake was found.',

    [`${COMB}name`]: 'Use a function inside a function',
    [`${COMB}task`]:
        'The problem says: "the function いちばん大きい(a, b, c) returns the biggest of the 3 values".\nThe definition compares only a and b, so only 2 tests pass. Fix it with 大きいほう',
    [`${COMB}step1`]:
        'In いちばん大きい(1, 2, 3) in (10), c (3) is the biggest. The current definition returns 2, the bigger of a and b.',
    [`${COMB}step2`]:
        'Change (08) to "大きいほう(大きいほう(a, b), c) を返す". It first finds the bigger of a and b, then returns the bigger of that and c.',
    [`${COMB}step3`]: 'Press ▶ to run it. When 3 is shown, all 3 tests passed.',
    [`${COMB}debug1`]: 'Check the parentheses. There are two "大きいほう(", so you need two ")".',
    [`${COMB}debug2`]: 'Do not change the definition of the function 大きいほう ((02) to (06)).',
    [`${COMB}quiz.question`]: 'In いちばん大きい(4, 9, 7), what does the inner 大きいほう(a, b) return?',
    [`${COMB}quiz.choice1`]: '4',
    [`${COMB}quiz.choice2`]: '7',
    [`${COMB}quiz.choice3`]: '9',
    [`${COMB}quiz.explanation`]:
        'The inner 大きいほう(4, 9) returns 9, then the outer 大きいほう(9, 7) returns 9. The value of a function can be used as an argument of another function.',
};
