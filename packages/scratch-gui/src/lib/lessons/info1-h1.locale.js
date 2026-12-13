// 高校の情報Ⅰのコース H1「順に・もし・くり返し」（日本語タブ・高校 1 年生・#3680・EPIC #3617）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 高校生向けなので、ja は「です・ます」で書く。プログラムの言葉（「表示する」「〜の間繰り返す」）は日本語タブの表示と同じ。
// ja-Hira は漢字を使わないので、プログラムの言葉もひらがなで書く。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.jun-ni-moshi-kurikaeshi.name': '順に・もし・くり返し',
    'gui.lessons.course.jun-ni-moshi-kurikaeshi.description':
        '情報I (3) ア(イ)・イ(イ)。順次・分岐・反復のプログラムを共通テスト用プログラム表記で読み、手でトレース表を書いて予想してから実行し、照らし合わせて直します。',

    'gui.lessons.lesson.h1-l1.name': '順に・もし（トレース表を書こう）',
    'gui.lessons.lesson.h1-l2.name': 'くり返し（初期化と増分）',

    [`${C}h1-l1-swap-trace.name`]: '値の入れかえをトレースしよう',
    [`${C}h1-l1-swap-trace.task`]:
        'a と b の値を入れかえるプログラムが入っています。\n実行する前に、ノートに a・b・t の列のトレース表を書き、1 行ずつ値を書きこんで、表示される値を予想しましょう。予想したら実行して、照らし合わせましょう',
    [`${C}h1-l1-swap-trace.step1`]:
        'トレース表は、行ごとに変数の値を書く表です。列に a・b・t を並べ、1 行目から順に、その行を実行したあとの値を書きましょう。まだ決まっていない値は「-」と書きます。',
    [`${C}h1-l1-swap-trace.step2`]:
        '代入「t = a」は、右の a の値を左の t に入れます。a の値は変わりません。最後の行まで書いたら、表示される値を予想しましょう。',
    [`${C}h1-l1-swap-trace.step3`]: '▶ を押して実行し、コンソールに出た値と、表の最後の行を照らし合わせましょう。',
    [`${C}h1-l1-swap-trace.debug1`]:
        '予想とちがったら、表の行とプログラムの行を 1 つずつ見比べて、どの行で値がずれたかをさがしましょう。',
    [`${C}h1-l1-swap-trace.quiz.question`]: '3 行目の「t = a」を実行した直後の t の値は？',
    [`${C}h1-l1-swap-trace.quiz.choice1`]: '3',
    [`${C}h1-l1-swap-trace.quiz.choice2`]: '5',
    [`${C}h1-l1-swap-trace.quiz.choice3`]: '0',
    [`${C}h1-l1-swap-trace.quiz.explanation`]:
        't = a は、そのときの a の値（3）を t に入れます。このあと a = b で a が 5 になっても、t は 3 のままです。',

    [`${C}h1-l1-swap-fix.name`]: '入れかえの誤りを直そう',
    [`${C}h1-l1-swap-fix.task`]:
        'a と b を入れかえたいのに、実行すると a も b も 5 になります。\nトレース表を書いて、どの行で 3 が消えたかを見つけ、a=5 b=3 と表示されるように直しましょう',
    [`${C}h1-l1-swap-fix.step1`]:
        'まず ▶ で実行して、表示された値と、目的（a=5 b=3）がどうちがうかを確かめましょう。',
    [`${C}h1-l1-swap-fix.step2`]:
        'a・b の列のトレース表を書きましょう。「a = b」を実行すると、a に入っていた 3 はどうなるでしょう。',
    [`${C}h1-l1-swap-fix.step3`]:
        '3 を別の変数（t など）にとっておいてから代入すると、入れかえられます。直したら ▶ で実行して確かめましょう。',
    [`${C}h1-l1-swap-fix.debug1`]:
        '変数に値を代入すると、前に入っていた値は消えます。先に「t = a」で a の値をとっておきましょう。',
    [`${C}h1-l1-swap-fix.debug2`]: '代入の順は「t = a」→「a = b」→「b = t」です。',
    [`${C}h1-l1-swap-fix.quiz.question`]: '「a = b」「b = a」の 2 行で入れかえられないのは、なぜ？',
    [`${C}h1-l1-swap-fix.quiz.choice1`]: '「b = a」は実行されないから',
    [`${C}h1-l1-swap-fix.quiz.choice2`]: '「a = b」で、もとの a の値（3）が消えてしまうから',
    [`${C}h1-l1-swap-fix.quiz.choice3`]: '変数には 1 回しか代入できないから',
    [`${C}h1-l1-swap-fix.quiz.explanation`]:
        'プログラムは上から 1 行ずつ実行します。「a = b」で a は 5 になり、もとの 3 はどこにも残りません。だから「b = a」でも b は 5 のままです。',

    [`${C}h1-l1-branch.name`]: '「もし」をトレースして、値を変えよう',
    [`${C}h1-l1-branch.task`]:
        '点数 ten から評価 hyouka を決めるプログラムが入っています。\nten が 75 のとき、どの条件が成り立ち、どの行が実行されるかを表に書いて予想し、実行して確かめましょう。次に ten を 60 より小さい数に書きかえ、評価が C になることを予想してから確かめましょう',
    [`${C}h1-l1-branch.step1`]:
        '条件の列（ten >= 80、ten >= 60）を作り、成り立つなら「真」、成り立たないなら「偽」と書きましょう。「もし〜そうでなくもし〜」は上から調べ、最初に真になった枝だけを実行します。',
    [`${C}h1-l1-branch.step2`]:
        '1 行目の ten = 75 の数を、60 より小さい数（50 など）に書きかえましょう。どの枝を通るか、表で予想しましょう。',
    [`${C}h1-l1-branch.step3`]: '▶ を押して実行し、コンソールに出た評価と予想を照らし合わせましょう。',
    [`${C}h1-l1-branch.debug1`]: '評価が C にならないときは、ten の数が 60 より小さいかを確かめましょう。',
    [`${C}h1-l1-branch.debug2`]: '60 のときは「ten >= 60」が真になるので、B になります。',
    [`${C}h1-l1-branch.quiz.question`]: 'ten が 80 のとき、hyouka は？',
    [`${C}h1-l1-branch.quiz.choice1`]: 'B',
    [`${C}h1-l1-branch.quiz.choice2`]: 'A',
    [`${C}h1-l1-branch.quiz.choice3`]: 'C',
    [`${C}h1-l1-branch.quiz.explanation`]:
        '「ten >= 80」は 80 のときも真（>= は「以上」）なので、最初の枝で A になります。そのあとの条件は調べません。',

    [`${C}h1-l1-branch-order.name`]: '条件の順の誤りを直そう',
    [`${C}h1-l1-branch-order.task`]:
        '80 点以上は A、60 点以上は B、それより下は C にしたいのに、90 点が B になります。\nトレース表で条件を上から調べて原因を見つけ、ten = 90 のまま A と表示されるように直しましょう',
    [`${C}h1-l1-branch-order.step1`]: '▶ で実行して、90 点の評価を確かめましょう。',
    [`${C}h1-l1-branch-order.step2`]:
        '条件を上から順に、真か偽かを表に書きましょう。最初に真になった枝はどれでしょう。',
    [`${C}h1-l1-branch-order.step3`]:
        'きびしい条件（ten >= 80）を先に調べるように、条件の順を入れかえましょう。直したら ▶ で確かめましょう。',
    [`${C}h1-l1-branch-order.debug1`]: '条件と、その下の代入（hyouka = "A" など）を組にして入れかえます。',
    [`${C}h1-l1-branch-order.debug2`]:
        '70 点なら B、50 点なら C になるかも、ten の数を変えて確かめてみましょう。最後は ten を 90 にもどします。',
    [`${C}h1-l1-branch-order.quiz.question`]: 'ten >= 60 を先に書くと、90 点が B になるのは、なぜ？',
    [`${C}h1-l1-branch-order.quiz.choice1`]: '>= は「より大きい」という意味だから',
    [`${C}h1-l1-branch-order.quiz.choice2`]: '90 は 80 より大きいので、2 つ目の条件が偽になるから',
    [`${C}h1-l1-branch-order.quiz.choice3`]: '最初に真になった枝だけを実行し、そのあとの条件は調べないから',
    [`${C}h1-l1-branch-order.quiz.explanation`]:
        '90 点は「ten >= 60」で真になるので、B の枝を実行して終わります。きびしい条件から順に書くと、正しく分けられます。',

    [`${C}h1-l2-sum-trace.name`]: '数える繰り返しをトレースしよう',
    [`${C}h1-l2-sum-trace.task`]:
        '1 から 5 までを足すプログラムが入っています。\ni と goukei の列のトレース表を書き、くり返しの 1 回ごとに値を書きこんで、最後の goukei を予想しましょう。予想したら実行して、照らし合わせましょう',
    [`${C}h1-l2-sum-trace.step1`]:
        '「i を 1 から 5 まで 1 ずつ増やしながら繰り返す」は、i を 1, 2, 3, 4, 5 と変えながら、字下げした行をくり返します。表の 1 行目は、くり返す前の goukei = 0 です。',
    [`${C}h1-l2-sum-trace.step2`]: 'くり返しの 1 回ごとに、i と、足したあとの goukei を 1 行ずつ書きましょう。',
    [`${C}h1-l2-sum-trace.step3`]:
        '▶ を押して実行し、コンソールに出た goukei と、表の最後の行を照らし合わせましょう。',
    [`${C}h1-l2-sum-trace.debug1`]: '予想とちがったら、くり返しの何回目で値がずれたかを、表でさがしましょう。',
    [`${C}h1-l2-sum-trace.quiz.question`]: 'i が 3 のくり返しを実行し終えたときの goukei は？',
    [`${C}h1-l2-sum-trace.quiz.choice1`]: '3',
    [`${C}h1-l2-sum-trace.quiz.choice2`]: '6',
    [`${C}h1-l2-sum-trace.quiz.choice3`]: '10',
    [`${C}h1-l2-sum-trace.quiz.explanation`]:
        '1 + 2 + 3 = 6 です。goukei は、i が 1 のとき 1、2 のとき 3、3 のとき 6 になります。',

    [`${C}h1-l2-init-fix.name`]: '初期化の場所の誤りを直そう',
    [`${C}h1-l2-init-fix.task`]:
        '1 から 5 までの合計（15）を求めたいのに、goukei=5 と表示されます。\nトレース表を書いて原因の行を見つけ、goukei=15 と表示されるように直しましょう',
    [`${C}h1-l2-init-fix.step1`]: '▶ で実行して、表示された値を確かめましょう。',
    [`${C}h1-l2-init-fix.step2`]:
        'i と goukei の表を書きましょう。くり返しの 1 回ごとに「goukei = 0」も実行されます。goukei はどうなるでしょう。',
    [`${C}h1-l2-init-fix.step3`]:
        '初期化（goukei = 0）は、くり返しの前に 1 回だけ実行するところに置きます。字下げをやめてくり返しの前に移し、▶ で確かめましょう。',
    [`${C}h1-l2-init-fix.debug1`]:
        'くり返しの中の行は、字下げしてあります。「goukei = 0」の行を、字下げしないで「繰り返す」の行の上に書きましょう。',
    [`${C}h1-l2-init-fix.debug2`]:
        '字下げが合わないと誤りになります。くり返しの中の行は、どれも同じ字下げ（空白 4 つ）にしましょう。',
    [`${C}h1-l2-init-fix.quiz.question`]: '「goukei = 0」をくり返しの中に書くと、どうなる？',
    [`${C}h1-l2-init-fix.quiz.choice1`]: 'くり返すたびに 0 にもどり、最後の i の値だけが残る',
    [`${C}h1-l2-init-fix.quiz.choice2`]: '1 回目だけ 0 になり、正しく 15 になる',
    [`${C}h1-l2-init-fix.quiz.choice3`]: '誤りになって実行できない',
    [`${C}h1-l2-init-fix.quiz.explanation`]:
        'くり返しの中の行は、毎回実行されます。初期化はくり返しの前、足し算はくり返しの中、と置く場所を分けます。',

    [`${C}h1-l2-while-rewrite.name`]: '条件の繰り返しに書きかえよう',
    [`${C}h1-l2-while-rewrite.task`]:
        '1, 2, 3, … と順に足していき、合計が 100 を超えたら止めます。いくつまで足したでしょう。\n回数が決まっていないので、「〜の間繰り返す」（条件の繰り返し）に書きかえます。i の初期化と増分を置く場所に気をつけて書き、goukei が 105 になることを確かめましょう',
    [`${C}h1-l2-while-rewrite.step1`]:
        '数える繰り返し「i を 1 から 5 まで 1 ずつ増やしながら繰り返す」は、初期化（i = 1）・条件（i <= 5）・増分（i を 1 増やす）をまとめて書いたものです。',
    [`${C}h1-l2-while-rewrite.step2`]:
        '条件の繰り返しでは、この 3 つを自分で置きます。初期化はくり返しの前、増分はくり返しの中です。条件は「goukei <= 100 の間繰り返す:」にします。',
    [`${C}h1-l2-while-rewrite.step3`]:
        '例: i = 0 をくり返しの前に置き、くり返しの中で i = i + 1 のあとに goukei = goukei + i と書きます。表を書いて、最後の i と goukei を予想しましょう。',
    [`${C}h1-l2-while-rewrite.step4`]: '▶ を押して実行し、予想と照らし合わせましょう。',
    [`${C}h1-l2-while-rewrite.debug1`]:
        '止まらないときは、くり返しの中で goukei が増えているかを確かめましょう。条件がずっと真のままだと、くり返しが終わりません。止めるボタンで止められます。',
    [`${C}h1-l2-while-rewrite.debug2`]:
        '増分を足し算の前に置くか後に置くかで、i の初期値が変わります。表で 1 回目を追って確かめましょう。',
    [`${C}h1-l2-while-rewrite.quiz.question`]:
        '数える繰り返しを条件の繰り返しに書きかえるとき、初期化（i = 1 など）はどこに置く？',
    [`${C}h1-l2-while-rewrite.quiz.choice1`]: 'くり返しの中の最初',
    [`${C}h1-l2-while-rewrite.quiz.choice2`]: 'くり返しの中の最後',
    [`${C}h1-l2-while-rewrite.quiz.choice3`]: 'くり返しの前',
    [`${C}h1-l2-while-rewrite.quiz.explanation`]:
        '初期化は 1 回だけ実行したいので、くり返しの前に置きます。くり返しの中に置くと、毎回もとにもどります。増分は毎回実行したいので、くり返しの中に置きます。',

    [`${C}h1-l2-doubling.name`]: '2 倍をくり返す回数を数えよう',
    [`${C}h1-l2-doubling.task`]:
        '1 から始めて 2 倍をくり返すと、何回で 1000 を超えるでしょう。\nx（いまの数）と kaisu（回数）を使い、条件の繰り返しで書きましょう。先にトレース表で予想してから実行しましょう',
    [`${C}h1-l2-doubling.step1`]: '初期化として、x = 1 と kaisu = 0 をくり返しの前に書きます。',
    [`${C}h1-l2-doubling.step2`]:
        '「x <= 1000 の間繰り返す:」の中で x = x * 2 と kaisu = kaisu + 1 を書き、くり返しのあとに 表示する(kaisu, " ", x) で表示します。',
    [`${C}h1-l2-doubling.step3`]: '▶ を押して実行し、予想と照らし合わせましょう。',
    [`${C}h1-l2-doubling.debug1`]: '命令一覧から入れると、字下げと形がそろいます。',
    [`${C}h1-l2-doubling.debug2`]:
        'kaisu が 10、x が 1024 にならないときは、条件の不等号や、初期値を確かめましょう。',
    [`${C}h1-l2-doubling.quiz.question`]: 'x が 1024 になったあと、くり返しはどうなる？',
    [`${C}h1-l2-doubling.quiz.choice1`]: 'x <= 1000 が偽になるので、くり返しを終えて次の行へ進む',
    [`${C}h1-l2-doubling.quiz.choice2`]: 'もう 1 回くり返して、x が 2048 になる',
    [`${C}h1-l2-doubling.quiz.choice3`]: 'x を 1000 にもどして、くり返しを続ける',
    [`${C}h1-l2-doubling.quiz.explanation`]: '条件の繰り返しは、くり返す前に毎回条件を調べ、偽になったら終わります。',
};

export const jaHira = {
    'gui.lessons.course.jun-ni-moshi-kurikaeshi.name': 'じゅんに・もし・くりかえし',
    'gui.lessons.course.jun-ni-moshi-kurikaeshi.description':
        'じょうほうI (3) ア(イ)・イ(イ)。じゅんじ・ぶんき・はんぷくのプログラムをきょうつうテストようプログラムひょうきでよみ、てでトレースひょうをかいてよそうしてからじっこうし、てらしあわせてなおします。',

    'gui.lessons.lesson.h1-l1.name': 'じゅんに・もし（トレースひょうをかこう）',
    'gui.lessons.lesson.h1-l2.name': 'くりかえし（しょきかとぞうぶん）',

    [`${C}h1-l1-swap-trace.name`]: 'あたいのいれかえをトレースしよう',
    [`${C}h1-l1-swap-trace.task`]:
        'a と b のあたいをいれかえるプログラムがはいっています。\nじっこうするまえに、ノートに a・b・t のれつのトレースひょうをかき、1 ぎょうずつあたいをかきこんで、ひょうじされるあたいをよそうしましょう。よそうしたらじっこうして、てらしあわせましょう',
    [`${C}h1-l1-swap-trace.step1`]:
        'トレースひょうは、ぎょうごとにへんすうのあたいをかくひょうです。れつに a・b・t をならべ、1 ぎょうめからじゅんに、そのぎょうをじっこうしたあとのあたいをかきましょう。まだきまっていないあたいは「-」とかきます。',
    [`${C}h1-l1-swap-trace.step2`]:
        'だいにゅう「t = a」は、みぎの a のあたいをひだりの t にいれます。a のあたいはかわりません。さいごのぎょうまでかいたら、ひょうじされるあたいをよそうしましょう。',
    [`${C}h1-l1-swap-trace.step3`]:
        '▶ をおしてじっこうし、コンソールにでたあたいと、ひょうのさいごのぎょうをてらしあわせましょう。',
    [`${C}h1-l1-swap-trace.debug1`]:
        'よそうとちがったら、ひょうのぎょうとプログラムのぎょうを 1 つずつみくらべて、どのぎょうであたいがずれたかをさがしましょう。',
    [`${C}h1-l1-swap-trace.quiz.question`]: '3 ぎょうめの「t = a」をじっこうしたちょくごの t のあたいは？',
    [`${C}h1-l1-swap-trace.quiz.choice1`]: '3',
    [`${C}h1-l1-swap-trace.quiz.choice2`]: '5',
    [`${C}h1-l1-swap-trace.quiz.choice3`]: '0',
    [`${C}h1-l1-swap-trace.quiz.explanation`]:
        't = a は、そのときの a のあたい（3）を t にいれます。このあと a = b で a が 5 になっても、t は 3 のままです。',

    [`${C}h1-l1-swap-fix.name`]: 'いれかえのあやまりをなおそう',
    [`${C}h1-l1-swap-fix.task`]:
        'a と b をいれかえたいのに、じっこうすると a も b も 5 になります。\nトレースひょうをかいて、どのぎょうで 3 がきえたかをみつけ、a=5 b=3 とひょうじされるようになおしましょう',
    [`${C}h1-l1-swap-fix.step1`]:
        'まず ▶ でじっこうして、ひょうじされたあたいと、もくてき（a=5 b=3）がどうちがうかをたしかめましょう。',
    [`${C}h1-l1-swap-fix.step2`]:
        'a・b のれつのトレースひょうをかきましょう。「a = b」をじっこうすると、a にはいっていた 3 はどうなるでしょう。',
    [`${C}h1-l1-swap-fix.step3`]:
        '3 をべつのへんすう（t など）にとっておいてからだいにゅうすると、いれかえられます。なおしたら ▶ でじっこうしてたしかめましょう。',
    [`${C}h1-l1-swap-fix.debug1`]:
        'へんすうにあたいをだいにゅうすると、まえにはいっていたあたいはきえます。さきに「t = a」で a のあたいをとっておきましょう。',
    [`${C}h1-l1-swap-fix.debug2`]: 'だいにゅうのじゅんは「t = a」→「a = b」→「b = t」です。',
    [`${C}h1-l1-swap-fix.quiz.question`]: '「a = b」「b = a」の 2 ぎょうでいれかえられないのは、なぜ？',
    [`${C}h1-l1-swap-fix.quiz.choice1`]: '「b = a」はじっこうされないから',
    [`${C}h1-l1-swap-fix.quiz.choice2`]: '「a = b」で、もとの a のあたい（3）がきえてしまうから',
    [`${C}h1-l1-swap-fix.quiz.choice3`]: 'へんすうには 1 かいしかだいにゅうできないから',
    [`${C}h1-l1-swap-fix.quiz.explanation`]:
        'プログラムはうえから 1 ぎょうずつじっこうします。「a = b」で a は 5 になり、もとの 3 はどこにものこりません。だから「b = a」でも b は 5 のままです。',

    [`${C}h1-l1-branch.name`]: '「もし」をトレースして、あたいをかえよう',
    [`${C}h1-l1-branch.task`]:
        'てんすう ten からひょうか hyouka をきめるプログラムがはいっています。\nten が 75 のとき、どのじょうけんがなりたち、どのぎょうがじっこうされるかをひょうにかいてよそうし、じっこうしてたしかめましょう。つぎに ten を 60 よりちいさいかずにかきかえ、ひょうかが C になることをよそうしてからたしかめましょう',
    [`${C}h1-l1-branch.step1`]:
        'じょうけんのれつ（ten >= 80、ten >= 60）をつくり、なりたつなら「しん」、なりたたないなら「ぎ」とかきましょう。「もし〜そうでなくもし〜」はうえからしらべ、さいしょにしんになったえだだけをじっこうします。',
    [`${C}h1-l1-branch.step2`]:
        '1 ぎょうめの ten = 75 のかずを、60 よりちいさいかず（50 など）にかきかえましょう。どのえだをとおるか、ひょうでよそうしましょう。',
    [`${C}h1-l1-branch.step3`]: '▶ をおしてじっこうし、コンソールにでたひょうかとよそうをてらしあわせましょう。',
    [`${C}h1-l1-branch.debug1`]: 'ひょうかが C にならないときは、ten のかずが 60 よりちいさいかをたしかめましょう。',
    [`${C}h1-l1-branch.debug2`]: '60 のときは「ten >= 60」がしんになるので、B になります。',
    [`${C}h1-l1-branch.quiz.question`]: 'ten が 80 のとき、hyouka は？',
    [`${C}h1-l1-branch.quiz.choice1`]: 'B',
    [`${C}h1-l1-branch.quiz.choice2`]: 'A',
    [`${C}h1-l1-branch.quiz.choice3`]: 'C',
    [`${C}h1-l1-branch.quiz.explanation`]:
        '「ten >= 80」は 80 のときもしん（>= は「いじょう」）なので、さいしょのえだで A になります。そのあとのじょうけんはしらべません。',

    [`${C}h1-l1-branch-order.name`]: 'じょうけんのじゅんのあやまりをなおそう',
    [`${C}h1-l1-branch-order.task`]:
        '80 てんいじょうは A、60 てんいじょうは B、それよりしたは C にしたいのに、90 てんが B になります。\nトレースひょうでじょうけんをうえからしらべてげんいんをみつけ、ten = 90 のまま A とひょうじされるようになおしましょう',
    [`${C}h1-l1-branch-order.step1`]: '▶ でじっこうして、90 てんのひょうかをたしかめましょう。',
    [`${C}h1-l1-branch-order.step2`]:
        'じょうけんをうえからじゅんに、しんかぎかをひょうにかきましょう。さいしょにしんになったえだはどれでしょう。',
    [`${C}h1-l1-branch-order.step3`]:
        'きびしいじょうけん（ten >= 80）をさきにしらべるように、じょうけんのじゅんをいれかえましょう。なおしたら ▶ でたしかめましょう。',
    [`${C}h1-l1-branch-order.debug1`]:
        'じょうけんと、そのしたのだいにゅう（hyouka = "A" など）をくみにしていれかえます。',
    [`${C}h1-l1-branch-order.debug2`]:
        '70 てんなら B、50 てんなら C になるかも、ten のかずをかえてたしかめてみましょう。さいごは ten を 90 にもどします。',
    [`${C}h1-l1-branch-order.quiz.question`]: 'ten >= 60 をさきにかくと、90 てんが B になるのは、なぜ？',
    [`${C}h1-l1-branch-order.quiz.choice1`]: '>= は「よりおおきい」といういみだから',
    [`${C}h1-l1-branch-order.quiz.choice2`]: '90 は 80 よりおおきいので、2 つめのじょうけんがぎになるから',
    [`${C}h1-l1-branch-order.quiz.choice3`]:
        'さいしょにしんになったえだだけをじっこうし、そのあとのじょうけんはしらべないから',
    [`${C}h1-l1-branch-order.quiz.explanation`]:
        '90 てんは「ten >= 60」でしんになるので、B のえだをじっこうしておわります。きびしいじょうけんからじゅんにかくと、ただしくわけられます。',

    [`${C}h1-l2-sum-trace.name`]: 'かぞえるくりかえしをトレースしよう',
    [`${C}h1-l2-sum-trace.task`]:
        '1 から 5 までをたすプログラムがはいっています。\ni と goukei のれつのトレースひょうをかき、くりかえしの 1 かいごとにあたいをかきこんで、さいごの goukei をよそうしましょう。よそうしたらじっこうして、てらしあわせましょう',
    [`${C}h1-l2-sum-trace.step1`]:
        '「i を 1 から 5 まで 1 ずつふやしながらくりかえす」は、i を 1, 2, 3, 4, 5 とかえながら、じさげしたぎょうをくりかえします。ひょうの 1 ぎょうめは、くりかえすまえの goukei = 0 です。',
    [`${C}h1-l2-sum-trace.step2`]:
        'くりかえしの 1 かいごとに、i と、たしたあとの goukei を 1 ぎょうずつかきましょう。',
    [`${C}h1-l2-sum-trace.step3`]:
        '▶ をおしてじっこうし、コンソールにでた goukei と、ひょうのさいごのぎょうをてらしあわせましょう。',
    [`${C}h1-l2-sum-trace.debug1`]:
        'よそうとちがったら、くりかえしのなんかいめであたいがずれたかを、ひょうでさがしましょう。',
    [`${C}h1-l2-sum-trace.quiz.question`]: 'i が 3 のくりかえしをじっこうしおえたときの goukei は？',
    [`${C}h1-l2-sum-trace.quiz.choice1`]: '3',
    [`${C}h1-l2-sum-trace.quiz.choice2`]: '6',
    [`${C}h1-l2-sum-trace.quiz.choice3`]: '10',
    [`${C}h1-l2-sum-trace.quiz.explanation`]:
        '1 + 2 + 3 = 6 です。goukei は、i が 1 のとき 1、2 のとき 3、3 のとき 6 になります。',

    [`${C}h1-l2-init-fix.name`]: 'しょきかのばしょのあやまりをなおそう',
    [`${C}h1-l2-init-fix.task`]:
        '1 から 5 までのごうけい（15）をもとめたいのに、goukei=5 とひょうじされます。\nトレースひょうをかいてげんいんのぎょうをみつけ、goukei=15 とひょうじされるようになおしましょう',
    [`${C}h1-l2-init-fix.step1`]: '▶ でじっこうして、ひょうじされたあたいをたしかめましょう。',
    [`${C}h1-l2-init-fix.step2`]:
        'i と goukei のひょうをかきましょう。くりかえしの 1 かいごとに「goukei = 0」もじっこうされます。goukei はどうなるでしょう。',
    [`${C}h1-l2-init-fix.step3`]:
        'しょきか（goukei = 0）は、くりかえしのまえに 1 かいだけじっこうするところにおきます。じさげをやめてくりかえしのまえにうつし、▶ でたしかめましょう。',
    [`${C}h1-l2-init-fix.debug1`]:
        'くりかえしのなかのぎょうは、じさげしてあります。「goukei = 0」のぎょうを、じさげしないで「くりかえす」のぎょうのうえにかきましょう。',
    [`${C}h1-l2-init-fix.debug2`]:
        'じさげがあわないとあやまりになります。くりかえしのなかのぎょうは、どれもおなじじさげ（くうはく 4 つ）にしましょう。',
    [`${C}h1-l2-init-fix.quiz.question`]: '「goukei = 0」をくりかえしのなかにかくと、どうなる？',
    [`${C}h1-l2-init-fix.quiz.choice1`]: 'くりかえすたびに 0 にもどり、さいごの i のあたいだけがのこる',
    [`${C}h1-l2-init-fix.quiz.choice2`]: '1 かいめだけ 0 になり、ただしく 15 になる',
    [`${C}h1-l2-init-fix.quiz.choice3`]: 'あやまりになってじっこうできない',
    [`${C}h1-l2-init-fix.quiz.explanation`]:
        'くりかえしのなかのぎょうは、まいかいじっこうされます。しょきかはくりかえしのまえ、たしざんはくりかえしのなか、とおくばしょをわけます。',

    [`${C}h1-l2-while-rewrite.name`]: 'じょうけんのくりかえしにかきかえよう',
    [`${C}h1-l2-while-rewrite.task`]:
        '1, 2, 3, … とじゅんにたしていき、ごうけいが 100 をこえたらとめます。いくつまでたしたでしょう。\nかいすうがきまっていないので、「〜のあいだくりかえす」（じょうけんのくりかえし）にかきかえます。i のしょきかとぞうぶんをおくばしょにきをつけてかき、goukei が 105 になることをたしかめましょう',
    [`${C}h1-l2-while-rewrite.step1`]:
        'かぞえるくりかえし「i を 1 から 5 まで 1 ずつふやしながらくりかえす」は、しょきか（i = 1）・じょうけん（i <= 5）・ぞうぶん（i を 1 ふやす）をまとめてかいたものです。',
    [`${C}h1-l2-while-rewrite.step2`]:
        'じょうけんのくりかえしでは、この 3 つをじぶんでおきます。しょきかはくりかえしのまえ、ぞうぶんはくりかえしのなかです。じょうけんは「goukei <= 100 のあいだくりかえす:」にします。',
    [`${C}h1-l2-while-rewrite.step3`]:
        'れい: i = 0 をくりかえしのまえにおき、くりかえしのなかで i = i + 1 のあとに goukei = goukei + i とかきます。ひょうをかいて、さいごの i と goukei をよそうしましょう。',
    [`${C}h1-l2-while-rewrite.step4`]: '▶ をおしてじっこうし、よそうとてらしあわせましょう。',
    [`${C}h1-l2-while-rewrite.debug1`]:
        'とまらないときは、くりかえしのなかで goukei がふえているかをたしかめましょう。じょうけんがずっとしんのままだと、くりかえしがおわりません。とめるボタンでとめられます。',
    [`${C}h1-l2-while-rewrite.debug2`]:
        'ぞうぶんをたしざんのまえにおくかあとにおくかで、i のしょきちがかわります。ひょうで 1 かいめをおってたしかめましょう。',
    [`${C}h1-l2-while-rewrite.quiz.question`]:
        'かぞえるくりかえしをじょうけんのくりかえしにかきかえるとき、しょきか（i = 1 など）はどこにおく？',
    [`${C}h1-l2-while-rewrite.quiz.choice1`]: 'くりかえしのなかのさいしょ',
    [`${C}h1-l2-while-rewrite.quiz.choice2`]: 'くりかえしのなかのさいご',
    [`${C}h1-l2-while-rewrite.quiz.choice3`]: 'くりかえしのまえ',
    [`${C}h1-l2-while-rewrite.quiz.explanation`]:
        'しょきかは 1 かいだけじっこうしたいので、くりかえしのまえにおきます。くりかえしのなかにおくと、まいかいもとにもどります。ぞうぶんはまいかいじっこうしたいので、くりかえしのなかにおきます。',

    [`${C}h1-l2-doubling.name`]: '2 ばいをくりかえすかいすうをかぞえよう',
    [`${C}h1-l2-doubling.task`]:
        '1 からはじめて 2 ばいをくりかえすと、なんかいで 1000 をこえるでしょう。\nx（いまのかず）と kaisu（かいすう）をつかい、じょうけんのくりかえしでかきましょう。さきにトレースひょうでよそうしてからじっこうしましょう',
    [`${C}h1-l2-doubling.step1`]: 'しょきかとして、x = 1 と kaisu = 0 をくりかえしのまえにかきます。',
    [`${C}h1-l2-doubling.step2`]:
        '「x <= 1000 のあいだくりかえす:」のなかで x = x * 2 と kaisu = kaisu + 1 をかき、くりかえしのあとに kaisu と x をひょうじします。',
    [`${C}h1-l2-doubling.step3`]: '▶ をおしてじっこうし、よそうとてらしあわせましょう。',
    [`${C}h1-l2-doubling.debug1`]: 'めいれいいちらんからいれると、じさげとかたちがそろいます。',
    [`${C}h1-l2-doubling.debug2`]:
        'kaisu が 10、x が 1024 にならないときは、じょうけんのふとうごうや、しょきちをたしかめましょう。',
    [`${C}h1-l2-doubling.quiz.question`]: 'x が 1024 になったあと、くりかえしはどうなる？',
    [`${C}h1-l2-doubling.quiz.choice1`]: 'x <= 1000 がぎになるので、くりかえしをおえてつぎのぎょうへすすむ',
    [`${C}h1-l2-doubling.quiz.choice2`]: 'もう 1 かいくりかえして、x が 2048 になる',
    [`${C}h1-l2-doubling.quiz.choice3`]: 'x を 1000 にもどして、くりかえしをつづける',
    [`${C}h1-l2-doubling.quiz.explanation`]:
        'じょうけんのくりかえしは、くりかえすまえにまいかいじょうけんをしらべ、ぎになったらおわります。',
};

export const en = {
    'gui.lessons.course.jun-ni-moshi-kurikaeshi.name': 'Sequence, If and Repeat',
    'gui.lessons.course.jun-ni-moshi-kurikaeshi.description':
        'Informatics I (3) A(b), B(b). Read programs of sequence, selection and repetition in the notation of the Common Test, trace them by hand in a table, predict, run, compare and fix.',

    'gui.lessons.lesson.h1-l1.name': 'Sequence and If (write a trace table)',
    'gui.lessons.lesson.h1-l2.name': 'Repeat (initialize and increment)',

    [`${C}h1-l1-swap-trace.name`]: 'Trace a swap of values',
    [`${C}h1-l1-swap-trace.task`]:
        'The program swaps the values of a and b.\nBefore you run it, write a trace table with the columns a, b and t in your notebook, fill in the values line by line and predict what is shown. Then run it and compare',
    [`${C}h1-l1-swap-trace.step1`]:
        'A trace table has the values of the variables after each line. Put a, b and t in the columns and, from line 1, write the values after the line runs. Write "-" for a value not set yet.',
    [`${C}h1-l1-swap-trace.step2`]:
        'The assignment "t = a" puts the value of a on the right into t on the left. The value of a does not change. When the table is done, predict what is shown.',
    [`${C}h1-l1-swap-trace.step3`]:
        'Press ▶ to run it, and compare what the console shows with the last row of your table.',
    [`${C}h1-l1-swap-trace.debug1`]:
        'If it is not what you predicted, compare the rows of the table and the lines of the program one by one to find where the values went wrong.',
    [`${C}h1-l1-swap-trace.quiz.question`]: 'What is the value of t just after line 3, "t = a", runs?',
    [`${C}h1-l1-swap-trace.quiz.choice1`]: '3',
    [`${C}h1-l1-swap-trace.quiz.choice2`]: '5',
    [`${C}h1-l1-swap-trace.quiz.choice3`]: '0',
    [`${C}h1-l1-swap-trace.quiz.explanation`]:
        't = a puts the value of a at that time (3) into t. When a becomes 5 by a = b later, t stays 3.',

    [`${C}h1-l1-swap-fix.name`]: 'Fix the swap',
    [`${C}h1-l1-swap-fix.task`]:
        'The program should swap a and b, but both become 5.\nWrite a trace table, find the line where 3 is lost, and fix it so that it shows a=5 b=3',
    [`${C}h1-l1-swap-fix.step1`]: 'First press ▶ and see how the values differ from the goal (a=5 b=3).',
    [`${C}h1-l1-swap-fix.step2`]: 'Write a trace table with a and b. What happens to the 3 in a when "a = b" runs?',
    [`${C}h1-l1-swap-fix.step3`]:
        'Keep the 3 in another variable (such as t) before the assignment, and you can swap them. Then press ▶ to check.',
    [`${C}h1-l1-swap-fix.debug1`]:
        'Assigning a value to a variable loses the value it had. Keep the value of a first with "t = a".',
    [`${C}h1-l1-swap-fix.debug2`]: 'The order is "t = a", then "a = b", then "b = t".',
    [`${C}h1-l1-swap-fix.quiz.question`]: 'Why can "a = b" and "b = a" not swap the values?',
    [`${C}h1-l1-swap-fix.quiz.choice1`]: 'Because "b = a" does not run',
    [`${C}h1-l1-swap-fix.quiz.choice2`]: 'Because "a = b" loses the first value of a (3)',
    [`${C}h1-l1-swap-fix.quiz.choice3`]: 'Because a variable can be assigned only once',
    [`${C}h1-l1-swap-fix.quiz.explanation`]:
        'A program runs line by line from the top. "a = b" makes a 5 and the 3 is kept nowhere, so b is still 5 after "b = a".',

    [`${C}h1-l1-branch.name`]: 'Trace "if" and change a value',
    [`${C}h1-l1-branch.task`]:
        'The program decides the grade hyouka from the score ten.\nWhen ten is 75, write in a table which conditions are true and which lines run, predict and run to check. Then change ten to a number less than 60, predict that the grade is C and check',
    [`${C}h1-l1-branch.step1`]:
        'Make columns for the conditions (ten >= 80, ten >= 60) and write true or false. "If ... else if ..." checks from the top and runs only the first branch that is true.',
    [`${C}h1-l1-branch.step2`]:
        'Change the number in ten = 75 on line 1 to a number less than 60 (such as 50). Predict which branch runs with your table.',
    [`${C}h1-l1-branch.step3`]: 'Press ▶ to run it, and compare the grade in the console with your prediction.',
    [`${C}h1-l1-branch.debug1`]: 'If the grade is not C, check that ten is less than 60.',
    [`${C}h1-l1-branch.debug2`]: 'With 60, "ten >= 60" is true, so the grade is B.',
    [`${C}h1-l1-branch.quiz.question`]: 'When ten is 80, what is hyouka?',
    [`${C}h1-l1-branch.quiz.choice1`]: 'B',
    [`${C}h1-l1-branch.quiz.choice2`]: 'A',
    [`${C}h1-l1-branch.quiz.choice3`]: 'C',
    [`${C}h1-l1-branch.quiz.explanation`]:
        '"ten >= 80" is true also for 80 (>= means "at least"), so the first branch makes it A. The conditions after it are not checked.',

    [`${C}h1-l1-branch-order.name`]: 'Fix the order of the conditions',
    [`${C}h1-l1-branch-order.task`]:
        'The grade should be A for 80 or more, B for 60 or more and C below, but 90 becomes B.\nCheck the conditions from the top in a trace table, find the cause, and fix it so that it shows A with ten = 90',
    [`${C}h1-l1-branch-order.step1`]: 'Press ▶ and see the grade for 90.',
    [`${C}h1-l1-branch-order.step2`]:
        'Write in a table whether each condition is true or false, from the top. Which branch is the first that is true?',
    [`${C}h1-l1-branch-order.step3`]:
        'Swap the order of the conditions so that the strict one (ten >= 80) is checked first. Then press ▶ to check.',
    [`${C}h1-l1-branch-order.debug1`]:
        'Move each condition together with the assignment under it (such as hyouka = "A").',
    [`${C}h1-l1-branch-order.debug2`]:
        'Also check with other scores that 70 gives B and 50 gives C. Set ten back to 90 at the end.',
    [`${C}h1-l1-branch-order.quiz.question`]: 'Why does 90 become B when ten >= 60 is written first?',
    [`${C}h1-l1-branch-order.quiz.choice1`]: 'Because >= means "greater than"',
    [`${C}h1-l1-branch-order.quiz.choice2`]: 'Because 90 is greater than 80, so the second condition is false',
    [`${C}h1-l1-branch-order.quiz.choice3`]:
        'Because only the first true branch runs, and the conditions after it are not checked',
    [`${C}h1-l1-branch-order.quiz.explanation`]:
        '90 makes "ten >= 60" true, so the branch of B runs and the selection ends. Writing the strict condition first sorts the scores right.',

    [`${C}h1-l2-sum-trace.name`]: 'Trace a counting loop',
    [`${C}h1-l2-sum-trace.task`]:
        'The program adds the numbers from 1 to 5.\nWrite a trace table with i and goukei, fill in the values for each time around the loop, and predict the last goukei. Then run it and compare',
    [`${C}h1-l2-sum-trace.step1`]:
        'The counting loop repeats the indented lines while i goes 1, 2, 3, 4, 5. The first row of the table is goukei = 0 before the loop.',
    [`${C}h1-l2-sum-trace.step2`]: 'For each time around the loop, write a row with i and goukei after the addition.',
    [`${C}h1-l2-sum-trace.step3`]:
        'Press ▶ to run it, and compare goukei in the console with the last row of your table.',
    [`${C}h1-l2-sum-trace.debug1`]:
        'If it is not what you predicted, find in the table the time around the loop where the values went wrong.',
    [`${C}h1-l2-sum-trace.quiz.question`]: 'What is goukei after the loop runs with i = 3?',
    [`${C}h1-l2-sum-trace.quiz.choice1`]: '3',
    [`${C}h1-l2-sum-trace.quiz.choice2`]: '6',
    [`${C}h1-l2-sum-trace.quiz.choice3`]: '10',
    [`${C}h1-l2-sum-trace.quiz.explanation`]: '1 + 2 + 3 = 6. goukei is 1 with i = 1, 3 with i = 2 and 6 with i = 3.',

    [`${C}h1-l2-init-fix.name`]: 'Fix where it initializes',
    [`${C}h1-l2-init-fix.task`]:
        'The program should find the sum from 1 to 5 (15), but it shows goukei=5.\nWrite a trace table, find the line that causes it, and fix it so that it shows goukei=15',
    [`${C}h1-l2-init-fix.step1`]: 'Press ▶ and see the value shown.',
    [`${C}h1-l2-init-fix.step2`]:
        'Write a table with i and goukei. "goukei = 0" also runs each time around the loop. What happens to goukei?',
    [`${C}h1-l2-init-fix.step3`]:
        'Initialization (goukei = 0) goes where it runs only once, before the loop. Unindent it and move it before the loop, then press ▶ to check.',
    [`${C}h1-l2-init-fix.debug1`]:
        'The lines in the loop are indented. Write the line "goukei = 0" without indent, above the line of the loop.',
    [`${C}h1-l2-init-fix.debug2`]:
        'A wrong indent is an error. Indent every line in the loop the same way (4 spaces).',
    [`${C}h1-l2-init-fix.quiz.question`]: 'What happens when "goukei = 0" is in the loop?',
    [`${C}h1-l2-init-fix.quiz.choice1`]: 'It goes back to 0 each time, and only the last i is left',
    [`${C}h1-l2-init-fix.quiz.choice2`]: 'It is 0 only the first time, and the sum is 15',
    [`${C}h1-l2-init-fix.quiz.choice3`]: 'It is an error and cannot run',
    [`${C}h1-l2-init-fix.quiz.explanation`]:
        'The lines in a loop run every time. Put initialization before the loop and the addition in the loop.',

    [`${C}h1-l2-while-rewrite.name`]: 'Rewrite it as a conditional loop',
    [`${C}h1-l2-while-rewrite.task`]:
        'Add 1, 2, 3, ... in order and stop when the sum is over 100. Up to which number did you add?\nThe number of times is not known, so rewrite it as a loop that repeats while a condition is true. Mind where to put the initialization and the increment of i, and check that goukei becomes 105',
    [`${C}h1-l2-while-rewrite.step1`]:
        'The counting loop "i from 1 to 5, increasing by 1" is the initialization (i = 1), the condition (i <= 5) and the increment (add 1 to i) written together.',
    [`${C}h1-l2-while-rewrite.step2`]:
        'In a conditional loop you put these 3 yourself: the initialization before the loop and the increment in the loop. Make the condition "goukei <= 100".',
    [`${C}h1-l2-while-rewrite.step3`]:
        'For example, put i = 0 before the loop, and in the loop write goukei = goukei + i after i = i + 1. Write a table and predict the last i and goukei.',
    [`${C}h1-l2-while-rewrite.step4`]: 'Press ▶ to run it, and compare with your prediction.',
    [`${C}h1-l2-while-rewrite.debug1`]:
        'If it does not stop, check that goukei grows in the loop. While the condition stays true, the loop does not end. The stop button stops it.',
    [`${C}h1-l2-while-rewrite.debug2`]:
        'Putting the increment before or after the addition changes the first value of i. Follow the first time around in your table.',
    [`${C}h1-l2-while-rewrite.quiz.question`]:
        'When you rewrite a counting loop as a conditional loop, where does the initialization (such as i = 1) go?',
    [`${C}h1-l2-while-rewrite.quiz.choice1`]: 'At the start, in the loop',
    [`${C}h1-l2-while-rewrite.quiz.choice2`]: 'At the end, in the loop',
    [`${C}h1-l2-while-rewrite.quiz.choice3`]: 'Before the loop',
    [`${C}h1-l2-while-rewrite.quiz.explanation`]:
        'Initialization should run only once, so it goes before the loop. In the loop it would go back each time. The increment should run every time, so it goes in the loop.',

    [`${C}h1-l2-doubling.name`]: 'Count how many times to double',
    [`${C}h1-l2-doubling.task`]:
        'Start from 1 and double it again and again. After how many times is it over 1000?\nUse x (the number) and kaisu (the count) and write a conditional loop. Predict with a trace table before you run it',
    [`${C}h1-l2-doubling.step1`]: 'For initialization, write x = 1 and kaisu = 0 before the loop.',
    [`${C}h1-l2-doubling.step2`]:
        'In the loop "while x <= 1000", write x = x * 2 and kaisu = kaisu + 1, and after the loop show kaisu and x.',
    [`${C}h1-l2-doubling.step3`]: 'Press ▶ to run it, and compare with your prediction.',
    [`${C}h1-l2-doubling.debug1`]: 'Commands from the list of commands come in with the right indent and form.',
    [`${C}h1-l2-doubling.debug2`]:
        'If kaisu is not 10 and x is not 1024, check the sign of the condition and the first values.',
    [`${C}h1-l2-doubling.quiz.question`]: 'What does the loop do after x becomes 1024?',
    [`${C}h1-l2-doubling.quiz.choice1`]: 'x <= 1000 is false, so the loop ends and the next line runs',
    [`${C}h1-l2-doubling.quiz.choice2`]: 'It repeats once more and x becomes 2048',
    [`${C}h1-l2-doubling.quiz.choice3`]: 'It sets x back to 1000 and goes on',
    [`${C}h1-l2-doubling.quiz.explanation`]:
        'A conditional loop checks the condition before each time around, and ends when it is false.',
};
