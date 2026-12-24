// 高校の情報Ⅰのコース H10「計測データを読み取り、関係を調べよう」（高 1・#3689・EPIC #3617）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// プログラムは共通テスト用プログラム表記（日本語モードの標準の形）で書き、添字は 1 から始まる。共通テストの問題は写さない
// （#3617 の Q6）。行は日本語タブの行番号（(01) が冒頭の説明文）で指す。
// 教室の CO2 濃度の記録は自作の値。本物の計測値ではないことを、コースの説明と 1-1 の課題の文に書く。
// 日本語のコースは日本語タブの無い表示の言葉ではレッスン表に出さないが、文言は 3 つの言葉にそろえる。

const COURSE = 'gui.lessons.course.info1-h10-sensor-data.';
const C = 'gui.lessons.challenge.';
const CSV = `${C}info1-h10-l1-csv.`;
const CHART = `${C}info1-h10-l1-chart.`;
const CORRELATION = `${C}info1-h10-l1-correlation.`;
const SMOOTH = `${C}info1-h10-l1-smooth.`;
const DEVIATION = `${C}info1-h10-l1-deviation.`;

export const ja = {
    [`${COURSE}name`]: '計測データを読み取り、関係を調べよう',
    [`${COURSE}description`]:
        '教室の CO2 濃度の記録を CSV から読み取り、グラフと相関係数で調べるよ。記録は教材用に作った値で、本物の計測値ではない。',
    'gui.lessons.lesson.info1-h10-l1.name': '計測データの関係を調べよう',

    [`${CSV}name`]: 'CSV を配列に直そう',
    [`${CSV}task`]:
        'Gyo は、教室の人数と CO2 濃度（ppm）を 10 分ごとに記録した CSV（教材用に作った値）だよ。1 行が「人数,濃度」の 1 つの文字列になっている。\n人数の配列 Ninzu と濃度の配列 Nodo に、正しく分けよう',
    [`${CSV}step1`]:
        'gyo を 1 文字ずつ読んで ji にためていき、"," が来たら (10) で人数にしている。でも ji に 20 が残ったまま 600 もためるので、1 件目の濃度が 20600 になってしまうよ。',
    [`${CSV}step2`]: '(11) に ji = "" を入れて、"," のところで ji を空に戻そう。(10) と同じ深さに字下げするよ。',
    [`${CSV}step3`]: '▶ を押して動かそう。4 件目が「30人 1200ppm」と表示されたらできた。',
    [`${CSV}debug1`]:
        'ji = "" が、もし の中（(10) のすぐ下）にあるか見よう。(10) の上や、そうでなければ の中だと、数に直す前に文字が消えて、人数が 0 などになってしまう。',
    [`${CSV}debug2`]: '"" は、間に空白を入れない空の文字列。" " になっていないか見よう。',
    [`${CSV}quiz.question`]: 'gyo が "28,900" のとき、"," を見つけた時の ji の中身は？',
    [`${CSV}quiz.choice1`]: '"28"',
    [`${CSV}quiz.choice2`]: '"900"',
    [`${CSV}quiz.choice3`]: '"28,900"',
    [`${CSV}quiz.explanation`]:
        '"," の前までの 2 と 8 をつなげた "28"。整数(ji) で数に直して人数にする。分析の前に、データを使える形に直すことを前処理という。',

    [`${CHART}name`]: '折れ線グラフで見よう',
    [`${CHART}task`]:
        '10 分ごとの 8 件の記録だよ。4 件目のあとの休み時間に窓を開けて換気し、6 件目のあとに閉めた。\n濃度の折れ線グラフを描いて、換気で濃度がいくつ下がったかを表示しよう',
    [`${CHART}step1`]:
        'いまの (04) は人数 Ninzu のグラフ。かっこの中を Nodo に書きかえて ▶ を押し、濃度がどう変わるかを見よう。',
    [`${CHART}step2`]:
        'グラフの山は 4 件目、谷は 6 件目。(05) を sa = Nodo[4] - Nodo[6] に書きかえて、換気の前と後の差を求めよう。',
    [`${CHART}step3`]: '▶ を押して動かそう。濃度のグラフと、差の 700 が表示されたらできた。',
    [`${CHART}debug1`]: '(04) のかっこの中が Nodo（濃度）になっているか見よう。Ninzu は人数だよ。',
    [`${CHART}debug2`]: '添字は 4 と 6。引く順が逆だと、-700 になってしまう。',
    [`${CHART}quiz.question`]: '濃度の折れ線グラフから読み取れることはどれ？',
    [`${CHART}quiz.choice1`]: '時間がたつほど、濃度はいつも上がる',
    [`${CHART}quiz.choice2`]: '窓を開けている間は下がり、閉めるとまた上がる',
    [`${CHART}quiz.choice3`]: '窓を開けても、濃度は変わらない',
    [`${CHART}quiz.explanation`]:
        '4 件目の 1200 から 6 件目の 500 まで下がり、そのあと 800、1000 と上がる。折れ線グラフは、時間による変化を見るのに向いている。',

    [`${CORRELATION}name`]: '相関係数を求めよう',
    [`${CORRELATION}task`]:
        '人数（X）と濃度（Y）の、平均との差（偏差）をかけて合計すると 13000。でも、これだけでは関係が強いのか分からない。\n相関係数を求めて表示しよう',
    [`${CORRELATION}step1`]:
        '(15) は偏差の積の合計。人数も濃度も平均より大きい（または、どちらも小さい）記録が多いと、大きくなる。(16) と (17) は、偏差の 2 乗の合計だよ。',
    [`${CORRELATION}step2`]:
        '(18) に soukan = seki / 平方根(nijouX * nijouY) を入れ、次の行を 表示する(soukan) にしよう。こうしてわると、いつも -1 から 1 の値になる。',
    [`${CORRELATION}step3`]:
        '▶ を押して動かそう。約 0.866 と表示されたらできた。1 に近いほど、一方が大きいと他方も大きい関係（正の相関）が強い。',
    [`${CORRELATION}debug1`]: '平方根 のかっこの中が nijouX * nijouY になっているか見よう。',
    [`${CORRELATION}debug2`]: 'soukan の行を字下げしていないか見よう。くり返しが終わったあとに、1 回だけ計算する。',
    [`${CORRELATION}quiz.question`]: '人数と濃度の相関係数は約 0.87。この記録から言えることはどれ？',
    [`${CORRELATION}quiz.choice1`]: '濃度が変わった原因は、人数だけだ',
    [`${CORRELATION}quiz.choice2`]: '人数と濃度には、関係がない',
    [`${CORRELATION}quiz.choice3`]: '人数が多い時ほど、濃度も高いことが多い',
    [`${CORRELATION}quiz.explanation`]:
        '相関があっても、それだけでは原因と決められない。人が減った休み時間には、窓も開けていた。原因を調べるには、窓を閉めたまま人数だけを変えるなど、ほかの条件をそろえてくらべる。',

    [`${SMOOTH}name`]: '移動平均でならそう',
    [`${SMOOTH}task`]:
        '1 分ごとに記録した濃度 Nodo は、細かく上下していて、増えているのかが見えにくい。\n続いた 3 件ずつの平均（移動平均）を Narashi に入れて、グラフにしよう',
    [`${SMOOTH}step1`]:
        'いまの (05) は、3 件の真ん中の Nodo[i + 1] をそのまま入れている。▶ を押すと、グラフがギザギザになるよ。',
    [`${SMOOTH}step2`]:
        '(05) を Narashi[i] = (Nodo[i] + Nodo[i + 1] + Nodo[i + 2]) / 3 に書きかえよう。i が 1 なら 1〜3 件目、2 なら 2〜4 件目の平均になる。',
    [`${SMOOTH}step3`]: '▶ を押して動かそう。720 から 820 まで、なめらかに増えるグラフになったらできた。',
    [`${SMOOTH}debug1`]:
        '足し算をかっこで囲んだか見よう。かっこが無いと、最後の Nodo[i + 2] だけを 3 でわってしまう。',
    [`${SMOOTH}debug2`]: '添字が i、i + 1、i + 2 と 1 つずつずれているか見よう。',
    [`${SMOOTH}quiz.question`]: '平均する件数を、3 件からもっと増やすとどうなる？',
    [`${SMOOTH}quiz.choice1`]: '細かい上下が、もっとはっきり見える',
    [`${SMOOTH}quiz.choice2`]: 'もっとなめらかになるが、急な変化は見えにくくなる',
    [`${SMOOTH}quiz.choice3`]: 'もとの記録と同じグラフになる',
    [`${SMOOTH}quiz.explanation`]:
        '多くの値で平均すると、1 つの値の影響が小さくなる。細かい上下は消えるが、換気のような急な変化もならされるので、見たいことに合わせて件数を選ぶ。',

    [`${DEVIATION}name`]: '標準偏差でくらべよう',
    [`${DEVIATION}task`]:
        '休み時間だけ窓を開ける教室 A と、いつも少し開けておく教室 B の濃度の記録だよ。平均は、どちらも 800 になる。\n標準偏差を A、B の順に表示して、散らばりをくらべよう',
    [`${DEVIATION}step1`]:
        '(13) は、教室 A の偏差（平均との差）を 2 乗して合計している。2 乗すると、平均より大きくても小さくても正の数になるよ。',
    [`${DEVIATION}step2`]:
        '(15) を 表示する(平方根(nijouA / n)) に、次の行を 表示する(平方根(nijouB / n)) に書きかえよう。2 乗の平均（分散）の平方根が標準偏差だよ。',
    [`${DEVIATION}step3`]: '▶ を押して動かそう。200 と 50 が表示されたらできた。',
    [`${DEVIATION}debug1`]: 'nijouA と nijouB を、n でわってから平方根にしているか見よう。',
    [`${DEVIATION}debug2`]: '教室 A を先に、教室 B を次に表示しているか見よう。',
    [`${DEVIATION}quiz.question`]: '平均が同じで、標準偏差は A が 200、B が 50。ここから分かることは？',
    [`${DEVIATION}quiz.choice1`]: 'A のほうが、濃度の変わり方が大きい',
    [`${DEVIATION}quiz.choice2`]: 'A のほうが、濃度の平均が高い',
    [`${DEVIATION}quiz.choice3`]: 'B のほうが、濃度の変わり方が大きい',
    [`${DEVIATION}quiz.explanation`]:
        '標準偏差は、平均からどのくらい散らばっているかを表す。平均だけでは同じに見えても、A は 520 から 1080 まで大きく変わり、B は 800 の近くにまとまっている。',
};

export const jaHira = {
    [`${COURSE}name`]: 'けいそくデータを よみとり、かんけいを しらべよう',
    [`${COURSE}description`]:
        'きょうしつの CO2 のうどの きろくを CSV から よみとり、グラフと そうかんけいすうで しらべるよ。きろくは きょうざいように つくった あたいで、ほんものの けいそくちでは ない。',
    'gui.lessons.lesson.info1-h10-l1.name': 'けいそくデータの かんけいを しらべよう',

    [`${CSV}name`]: 'CSV を はいれつに なおそう',
    [`${CSV}task`]:
        'Gyo は、きょうしつの にんずうと CO2 のうど（ppm）を 10 ぷんごとに きろくした CSV（きょうざいように つくった あたい）だよ。1 ぎょうが「にんずう,のうど」の 1 つの もじれつに なっている。\nにんずうの はいれつ Ninzu と のうどの はいれつ Nodo に、ただしく わけよう',
    [`${CSV}step1`]:
        'gyo を 1 もじずつ よんで ji に ためていき、"," が きたら (10) で にんずうに している。でも ji に 20 が のこった まま 600 も ためるので、1 けんめの のうどが 20600 に なって しまうよ。',
    [`${CSV}step2`]:
        '(11) に ji = "" を いれて、"," の ところで ji を からに もどそう。(10) と おなじ ふかさに じさげするよ。',
    [`${CSV}step3`]: '▶ を おして うごかそう。4 けんめが「30人 1200ppm」と ひょうじされたら できた。',
    [`${CSV}debug1`]:
        'ji = "" が、もし の なか（(10) の すぐ した）に あるか みよう。(10) の うえや、そうでなければ の なかだと、かずに なおす まえに もじが きえて、にんずうが 0 などに なって しまう。',
    [`${CSV}debug2`]: '"" は、あいだに くうはくを いれない からの もじれつ。" " に なっていないか みよう。',
    [`${CSV}quiz.question`]: 'gyo が "28,900" の とき、"," を みつけた ときの ji の なかみは？',
    [`${CSV}quiz.choice1`]: '"28"',
    [`${CSV}quiz.choice2`]: '"900"',
    [`${CSV}quiz.choice3`]: '"28,900"',
    [`${CSV}quiz.explanation`]:
        '"," の まえまでの 2 と 8 を つなげた "28"。せいすう(ji) で かずに なおして にんずうに する。ぶんせきの まえに、データを つかえる かたちに なおす ことを まえしょりと いう。',

    [`${CHART}name`]: 'おれせんグラフで みよう',
    [`${CHART}task`]:
        '10 ぷんごとの 8 けんの きろくだよ。4 けんめの あとの やすみじかんに まどを あけて かんきし、6 けんめの あとに しめた。\nのうどの おれせんグラフを かいて、かんきで のうどが いくつ さがったかを ひょうじしよう',
    [`${CHART}step1`]:
        'いまの (04) は にんずう Ninzu の グラフ。かっこの なかを Nodo に かきかえて ▶ を おし、のうどが どう かわるかを みよう。',
    [`${CHART}step2`]:
        'グラフの やまは 4 けんめ、たには 6 けんめ。(05) を sa = Nodo[4] - Nodo[6] に かきかえて、かんきの まえと あとの さを もとめよう。',
    [`${CHART}step3`]: '▶ を おして うごかそう。のうどの グラフと、さの 700 が ひょうじされたら できた。',
    [`${CHART}debug1`]: '(04) の かっこの なかが Nodo（のうど）に なっているか みよう。Ninzu は にんずうだよ。',
    [`${CHART}debug2`]: 'そえじは 4 と 6。ひく じゅんが ぎゃくだと、-700 に なって しまう。',
    [`${CHART}quiz.question`]: 'のうどの おれせんグラフから よみとれる ことは どれ？',
    [`${CHART}quiz.choice1`]: 'じかんが たつほど、のうどは いつも あがる',
    [`${CHART}quiz.choice2`]: 'まどを あけている あいだは さがり、しめると また あがる',
    [`${CHART}quiz.choice3`]: 'まどを あけても、のうどは かわらない',
    [`${CHART}quiz.explanation`]:
        '4 けんめの 1200 から 6 けんめの 500 まで さがり、その あと 800、1000 と あがる。おれせんグラフは、じかんに よる へんかを みるのに むいている。',

    [`${CORRELATION}name`]: 'そうかんけいすうを もとめよう',
    [`${CORRELATION}task`]:
        'にんずう（X）と のうど（Y）の、へいきんとの さ（へんさ）を かけて ごうけいすると 13000。でも、これだけでは かんけいが つよいのか わからない。\nそうかんけいすうを もとめて ひょうじしよう',
    [`${CORRELATION}step1`]:
        '(15) は へんさの せきの ごうけい。にんずうも のうども へいきんより おおきい（または、どちらも ちいさい）きろくが おおいと、おおきく なる。(16) と (17) は、へんさの 2 じょうの ごうけいだよ。',
    [`${CORRELATION}step2`]:
        '(18) に soukan = seki / 平方根(nijouX * nijouY) を いれ、つぎの ぎょうを 表示する(soukan) に しよう。こうして わると、いつも -1 から 1 の あたいに なる。',
    [`${CORRELATION}step3`]:
        '▶ を おして うごかそう。やく 0.866 と ひょうじされたら できた。1 に ちかいほど、いっぽうが おおきいと たほうも おおきい かんけい（せいの そうかん）が つよい。',
    [`${CORRELATION}debug1`]: '平方根 の かっこの なかが nijouX * nijouY に なっているか みよう。',
    [`${CORRELATION}debug2`]:
        'soukan の ぎょうを じさげしていないか みよう。くりかえしが おわった あとに、1 かいだけ けいさんする。',
    [`${CORRELATION}quiz.question`]:
        'にんずうと のうどの そうかんけいすうは やく 0.87。この きろくから いえる ことは どれ？',
    [`${CORRELATION}quiz.choice1`]: 'のうどが かわった げんいんは、にんずうだけだ',
    [`${CORRELATION}quiz.choice2`]: 'にんずうと のうどには、かんけいが ない',
    [`${CORRELATION}quiz.choice3`]: 'にんずうが おおい ときほど、のうども たかい ことが おおい',
    [`${CORRELATION}quiz.explanation`]:
        'そうかんが あっても、それだけでは げんいんと きめられない。ひとが へった やすみじかんには、まども あけていた。げんいんを しらべるには、まどを しめた まま にんずうだけを かえるなど、ほかの じょうけんを そろえて くらべる。',

    [`${SMOOTH}name`]: 'いどうへいきんで ならそう',
    [`${SMOOTH}task`]:
        '1 ぷんごとに きろくした のうど Nodo は、こまかく じょうげしていて、ふえているのかが みえにくい。\nつづいた 3 けんずつの へいきん（いどうへいきん）を Narashi に いれて、グラフに しよう',
    [`${SMOOTH}step1`]:
        'いまの (05) は、3 けんの まんなかの Nodo[i + 1] を そのまま いれている。▶ を おすと、グラフが ギザギザに なるよ。',
    [`${SMOOTH}step2`]:
        '(05) を Narashi[i] = (Nodo[i] + Nodo[i + 1] + Nodo[i + 2]) / 3 に かきかえよう。i が 1 なら 1〜3 けんめ、2 なら 2〜4 けんめの へいきんに なる。',
    [`${SMOOTH}step3`]: '▶ を おして うごかそう。720 から 820 まで、なめらかに ふえる グラフに なったら できた。',
    [`${SMOOTH}debug1`]:
        'たしざんを かっこで かこんだか みよう。かっこが ないと、さいごの Nodo[i + 2] だけを 3 で わって しまう。',
    [`${SMOOTH}debug2`]: 'そえじが i、i + 1、i + 2 と 1 つずつ ずれているか みよう。',
    [`${SMOOTH}quiz.question`]: 'へいきんする けんすうを、3 けんから もっと ふやすと どう なる？',
    [`${SMOOTH}quiz.choice1`]: 'こまかい じょうげが、もっと はっきり みえる',
    [`${SMOOTH}quiz.choice2`]: 'もっと なめらかに なるが、きゅうな へんかは みえにくく なる',
    [`${SMOOTH}quiz.choice3`]: 'もとの きろくと おなじ グラフに なる',
    [`${SMOOTH}quiz.explanation`]:
        'おおくの あたいで へいきんすると、1 つの あたいの えいきょうが ちいさく なる。こまかい じょうげは きえるが、かんきのような きゅうな へんかも ならされるので、みたい ことに あわせて けんすうを えらぶ。',

    [`${DEVIATION}name`]: 'ひょうじゅんへんさで くらべよう',
    [`${DEVIATION}task`]:
        'やすみじかんだけ まどを あける きょうしつ A と、いつも すこし あけておく きょうしつ B の のうどの きろくだよ。へいきんは、どちらも 800 に なる。\nひょうじゅんへんさを A、B の じゅんに ひょうじして、ちらばりを くらべよう',
    [`${DEVIATION}step1`]:
        '(13) は、きょうしつ A の へんさ（へいきんとの さ）を 2 じょうして ごうけいしている。2 じょうすると、へいきんより おおきくても ちいさくても せいの かずに なるよ。',
    [`${DEVIATION}step2`]:
        '(15) を 表示する(平方根(nijouA / n)) に、つぎの ぎょうを 表示する(平方根(nijouB / n)) に かきかえよう。2 じょうの へいきん（ぶんさん）の へいほうこんが ひょうじゅんへんさだよ。',
    [`${DEVIATION}step3`]: '▶ を おして うごかそう。200 と 50 が ひょうじされたら できた。',
    [`${DEVIATION}debug1`]: 'nijouA と nijouB を、n で わってから へいほうこんに しているか みよう。',
    [`${DEVIATION}debug2`]: 'きょうしつ A を さきに、きょうしつ B を つぎに ひょうじしているか みよう。',
    [`${DEVIATION}quiz.question`]:
        'へいきんが おなじで、ひょうじゅんへんさは A が 200、B が 50。ここから わかる ことは？',
    [`${DEVIATION}quiz.choice1`]: 'A の ほうが、のうどの かわりかたが おおきい',
    [`${DEVIATION}quiz.choice2`]: 'A の ほうが、のうどの へいきんが たかい',
    [`${DEVIATION}quiz.choice3`]: 'B の ほうが、のうどの かわりかたが おおきい',
    [`${DEVIATION}quiz.explanation`]:
        'ひょうじゅんへんさは、へいきんから どのくらい ちらばっているかを あらわす。へいきんだけでは おなじに みえても、A は 520 から 1080 まで おおきく かわり、B は 800 の ちかくに まとまっている。',
};

export const en = {
    [`${COURSE}name`]: 'Read Sensor Data and Look for a Relationship',
    [`${COURSE}description`]:
        'Read records of the CO2 level of a classroom from CSV, and study them with charts and a correlation coefficient. The records are made up for this course, not real measurements.',
    'gui.lessons.lesson.info1-h10-l1.name': 'Study the Relationship in Sensor Data',

    [`${CSV}name`]: 'Turn CSV into Arrays',
    [`${CSV}task`]:
        'Gyo is a CSV record of the people in a classroom and the CO2 level (ppm) every 10 minutes (values made up for this course). Each row is one string, "people,level".\nSplit it correctly into the array of people, Ninzu, and the array of levels, Nodo',
    [`${CSV}step1`]:
        'The program reads gyo one character at a time and joins them in ji. When "," comes, line (10) makes it the people. But 600 is joined while 20 is still in ji, so the 1st level becomes 20600.',
    [`${CSV}step2`]: 'Put ji = "" in line (11) to empty ji at the ",". Indent it as deep as line (10).',
    [`${CSV}step3`]: 'Press ▶ to run it. When the 4th record shows "30人 1200ppm", you have done it.',
    [`${CSV}debug1`]:
        'Check that ji = "" is inside もし (right below line (10)). Above line (10) or inside そうでなければ, it erases the characters before they become a number, so the people come out wrong, such as 0.',
    [`${CSV}debug2`]: '"" is an empty string with no space in it. Check that you did not write " ".',
    [`${CSV}quiz.question`]: 'When gyo is "28,900", what is in ji when "," is found?',
    [`${CSV}quiz.choice1`]: '"28"',
    [`${CSV}quiz.choice2`]: '"900"',
    [`${CSV}quiz.choice3`]: '"28,900"',
    [`${CSV}quiz.explanation`]:
        'It is "28", the 2 and the 8 before the "," joined. 整数(ji) turns it into a number, the people. Putting data into a usable form before you analyze it is called preprocessing.',

    [`${CHART}name`]: 'See It in a Line Chart',
    [`${CHART}task`]:
        'These are 8 records, one every 10 minutes. The windows were opened in the break after the 4th record, and closed after the 6th.\nDraw a line chart of the CO2 level, and show how much the level fell while the windows were open',
    [`${CHART}step1`]:
        'Line (04) now draws the people, Ninzu. Change it to Nodo in the parentheses, press ▶, and see how the level changes.',
    [`${CHART}step2`]:
        'The top of the chart is the 4th record and the bottom is the 6th. Rewrite line (05) as sa = Nodo[4] - Nodo[6] to find the difference.',
    [`${CHART}step3`]:
        'Press ▶ to run it. When it shows the chart of the level and the difference, 700, you have done it.',
    [`${CHART}debug1`]: 'Check that line (04) has Nodo (the level) in the parentheses. Ninzu is the people.',
    [`${CHART}debug2`]: 'The indexes are 4 and 6. The other way around, you get -700.',
    [`${CHART}quiz.question`]: 'What can you read from the line chart of the level?',
    [`${CHART}quiz.choice1`]: 'The level always rises as time passes',
    [`${CHART}quiz.choice2`]: 'It falls while the windows are open, and rises again when they are closed',
    [`${CHART}quiz.choice3`]: 'Opening the windows does not change the level',
    [`${CHART}quiz.explanation`]:
        'It falls from 1200 in the 4th record to 500 in the 6th, then rises to 800 and 1000. A line chart is good for seeing changes over time.',

    [`${CORRELATION}name`]: 'Find the Correlation Coefficient',
    [`${CORRELATION}task`]:
        'Multiply the differences from the average (deviations) of the people (X) and the level (Y), and the sum is 13000. But that alone does not tell how strong the relationship is.\nFind the correlation coefficient and show it',
    [`${CORRELATION}step1`]:
        'Line (15) sums the products of the deviations. It grows when many records have both values above the average, or both below. Lines (16) and (17) sum the squares of the deviations.',
    [`${CORRELATION}step2`]:
        'Put soukan = seki / 平方根(nijouX * nijouY) in line (18), and make the next line 表示する(soukan). Divided this way, the value is always from -1 to 1.',
    [`${CORRELATION}step3`]:
        'Press ▶ to run it. When it shows about 0.866, you have done it. The closer to 1, the more strongly one value is large when the other is large (a positive correlation).',
    [`${CORRELATION}debug1`]: 'Check that 平方根 has nijouX * nijouY in the parentheses.',
    [`${CORRELATION}debug2`]:
        'Check that the soukan line is not indented. It is worked out only once, after the loop ends.',
    [`${CORRELATION}quiz.question`]:
        'The correlation coefficient of the people and the level is about 0.87. What can you say from these records?',
    [`${CORRELATION}quiz.choice1`]: 'The number of people is the only cause of the change of the level',
    [`${CORRELATION}quiz.choice2`]: 'The people and the level have no relationship',
    [`${CORRELATION}quiz.choice3`]: 'When there are more people, the level is often higher',
    [`${CORRELATION}quiz.explanation`]:
        'A correlation alone does not tell the cause. In the break, when there were fewer people, the windows were open too. To look for the cause, keep the other conditions the same, such as changing only the people with the windows closed.',

    [`${SMOOTH}name`]: 'Smooth with a Moving Average',
    [`${SMOOTH}task`]:
        'The level recorded every minute, Nodo, goes up and down a little, so it is hard to see if it is rising.\nPut the averages of every 3 records in a row (a moving average) in Narashi, and draw the chart',
    [`${SMOOTH}step1`]:
        'Line (05) now puts in Nodo[i + 1], the middle of the 3 records, as it is. Press ▶ and the chart is jagged.',
    [`${SMOOTH}step2`]:
        'Rewrite line (05) as Narashi[i] = (Nodo[i] + Nodo[i + 1] + Nodo[i + 2]) / 3. When i is 1 it averages records 1 to 3, and when i is 2, records 2 to 4.',
    [`${SMOOTH}step3`]: 'Press ▶ to run it. When the chart rises smoothly from 720 to 820, you have done it.',
    [`${SMOOTH}debug1`]:
        'Check that the sum is in parentheses. Without them, only the last value, Nodo[i + 2], is divided by 3.',
    [`${SMOOTH}debug2`]: 'Check that the indexes are i, i + 1 and i + 2, one apart.',
    [`${SMOOTH}quiz.question`]: 'What happens if you average many more records than 3?',
    [`${SMOOTH}quiz.choice1`]: 'The small ups and downs are easier to see',
    [`${SMOOTH}quiz.choice2`]: 'The chart is smoother, but sudden changes are harder to see',
    [`${SMOOTH}quiz.choice3`]: 'The chart is the same as the records',
    [`${SMOOTH}quiz.explanation`]:
        'With more values in the average, each value matters less. The small ups and downs go away, but so do sudden changes such as opening the windows. Choose how many to average by what you want to see.',

    [`${DEVIATION}name`]: 'Compare with the Standard Deviation',
    [`${DEVIATION}task`]:
        'These are the levels of classroom A, which opens its windows only in the breaks, and classroom B, which always keeps them a little open. Both averages are 800.\nShow the standard deviations of A and then B, and compare how spread out they are',
    [`${DEVIATION}step1`]:
        'Line (13) squares the deviations (differences from the average) of classroom A and adds them up. A square is positive whether the value is above or below the average.',
    [`${DEVIATION}step2`]:
        'Rewrite line (15) as 表示する(平方根(nijouA / n)), and the next line as 表示する(平方根(nijouB / n)). The square root of the average of the squares (the variance) is the standard deviation.',
    [`${DEVIATION}step3`]: 'Press ▶ to run it. When it shows 200 and 50, you have done it.',
    [`${DEVIATION}debug1`]: 'Check that you divide nijouA and nijouB by n before you take the square root.',
    [`${DEVIATION}debug2`]: 'Check that you show classroom A first, then classroom B.',
    [`${DEVIATION}quiz.question`]:
        'The averages are the same, and the standard deviation is 200 for A and 50 for B. What does this tell you?',
    [`${DEVIATION}quiz.choice1`]: 'The level changes more in A',
    [`${DEVIATION}quiz.choice2`]: 'The average level is higher in A',
    [`${DEVIATION}quiz.choice3`]: 'The level changes more in B',
    [`${DEVIATION}quiz.explanation`]:
        'The standard deviation tells how far the values spread from the average. The averages look the same, but A changes a lot, from 520 to 1080, while B stays close to 800.',
};
