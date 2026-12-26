// 高校の情報Ⅰのコース H6「リストでデータを探して整理しよう」（高 1・#3685・EPIC #3617）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// プログラムは共通テスト用プログラム表記（日本語モードの標準の形）で書き、添字は 1 から始まる。共通テストの問題は写さない
// （#3617 の Q6）。行は日本語タブの行番号（(01) が冒頭の説明文）で指す。
// 日本語のコースは日本語タブの無い表示の言葉ではレッスン表に出さないが、文言は 3 つの言葉にそろえる。

const C = 'gui.lessons.challenge.';
const SEARCH = `${C}info1-h6-l1-search.`;
const JOIN = `${C}info1-h6-l1-join.`;
const MISSING = `${C}info1-h6-l1-missing.`;
const MEDIAN = `${C}info1-h6-l1-median.`;
const QUARTILE = `${C}info1-h6-l1-quartile.`;

export const ja = {
    'gui.lessons.course.info1-h6-list-data.name': 'リストでデータを探して整理しよう',
    'gui.lessons.course.info1-h6-list-data.description':
        '表のデータを配列に入れて、番号で探す・2 つの表を対応づける・欠けた値を除く・並べ替えて中央値と四分位数を出すよ。',
    'gui.lessons.lesson.info1-h6-l1.name': 'データを探して整理しよう',

    [`${SEARCH}name`]: '番号で探そう',
    [`${SEARCH}task`]:
        '図書館の貸し出しの記録には、町の番号 Machi と冊数 Kashi（千冊）が、同じ添字で 1 件ずつ入っているよ。\n町 3 の冊数を探して表示しよう',
    [`${SEARCH}step1`]:
        'いまの (04) は Kashi[3]、つまり 3 件目の記録の冊数を表示している。3 件目は Machi[3] が 5 なので、町 5 の記録だよ。',
    [`${SEARCH}step2`]:
        '(04) を、i を 1 から 要素数(Machi) まで増やしながらくり返し、もし Machi[i] == 3 ならば Kashi[i] を表示する形に書きかえよう。',
    [`${SEARCH}step3`]: '▶ を押して動かそう。町 3 の冊数 40 が表示されたらできた。',
    [`${SEARCH}debug1`]: 'くらべるのは Machi[i]（町の番号）。i（何件目か）と 3 をくらべていないか見よう。',
    [`${SEARCH}debug2`]: '表示する(Kashi[i]) が、もし の中（もう 1 段字下げした行）にあるか見よう。',
    [`${SEARCH}quiz.question`]: 'このプログラムで、町 3 の記録が見つかるのは i がいくつのとき？',
    [`${SEARCH}quiz.choice1`]: '3',
    [`${SEARCH}quiz.choice2`]: '1',
    [`${SEARCH}quiz.choice3`]: '5',
    [`${SEARCH}quiz.explanation`]:
        'Machi[1] が 3 なので、1 件目が町 3 の記録。何件目か（添字）と、記録の中の番号（値）は別のもの。番号で探すときは値をくらべる。',

    [`${JOIN}name`]: '2 つの表を対応づけよう',
    [`${JOIN}task`]:
        'いまのプログラムは、冊数がいちばん多い町を表示するよ。でも人口の多い町は、冊数も多くなりやすい。\n人口の表 Jinko を町の番号で引いて、1 人あたりの冊数がいちばん多い町を表示しよう',
    [`${JOIN}step1`]:
        '(02) の Jinko は町 1〜5 の人口（千人）で、Jinko[1] が町 1。人口の表は町の番号の順、貸し出しの記録は別の順なので、i 件目の町の人口は Jinko[i] ではなく Jinko[Machi[i]] で引くよ。',
    [`${JOIN}step2`]:
        '(08) に hitori = Kashi[i] / Jinko[Machi[i]] を入れ、もし と saidai = の行の Kashi[i] を hitori に書きかえよう。',
    [`${JOIN}step3`]: '▶ を押して動かそう。町 3 の 3 が表示されたらできた。',
    [`${JOIN}debug1`]: '人口を Jinko[Machi[i]] で引いているか見よう。Jinko[i] だと、ほかの町の人口でわってしまう。',
    [`${JOIN}debug2`]: 'もし の行と saidai = の行の両方を hitori にしたか見よう。',
    [`${JOIN}quiz.question`]: 'i が 2 のとき、Jinko[Machi[i]] はいくつ？',
    [`${JOIN}quiz.choice1`]: '50',
    [`${JOIN}quiz.choice2`]: '1',
    [`${JOIN}quiz.choice3`]: '20',
    [`${JOIN}quiz.explanation`]:
        'Machi[2] は 1 なので、Jinko[Machi[2]] は Jinko[1] の 20。内側の添字から順に値にしていく。番号で 2 つの表をつなぐのは、データベースで表を結びつけるのと同じ考え方。',

    [`${MISSING}name`]: '欠けた値を除こう',
    [`${MISSING}task`]:
        '中学 3 年で、天井に向けた赤外線センサーで教室の明るさを 1 時間ごとにはかった記録だよ。記録できなかった時は -1 が入っている。\n-1 を除いて平均を表示しよう',
    [`${MISSING}step1`]:
        '(02) の Akarusa には -1 が 2 つある。いまは -1 も足して 6 でわっているので、平均が小さくなってしまうよ。',
    [`${MISSING}step2`]:
        'kosu = 0 を足し、もし Akarusa[i] != -1 ならば の中で goukei に足して kosu を 1 ふやそう。平均は goukei / kosu で求める。',
    [`${MISSING}step3`]: '▶ を押して動かそう。平均の 40 が表示されたらできた。',
    [`${MISSING}debug1`]: '!= は「等しくない」。-1 の前のマイナスを書いたか見よう。',
    [`${MISSING}debug2`]: 'わる数が 要素数(Akarusa) のままになっていないか見よう。足した数（kosu）でわる。',
    [`${MISSING}quiz.question`]: '欠けた値を 0 として足し、6 でわると、平均はどうなる？',
    [`${MISSING}quiz.choice1`]: '本当の平均より小さくなる',
    [`${MISSING}quiz.choice2`]: '本当の平均と同じになる',
    [`${MISSING}quiz.choice3`]: '本当の平均より大きくなる',
    [`${MISSING}quiz.explanation`]:
        '合計は同じ 160 なのに 6 でわるので、約 26.7 と小さくなる。欠けた値は、ほかの値と同じように扱わず、除くか、どう扱うかを決めてから計算する。',

    [`${MEDIAN}name`]: '並べ替えて中央値を出そう',
    [`${MEDIAN}task`]:
        '配列 Jikan には、7 人の 1 週間の読書の時間（分）が入っているよ。用意されたプログラムで小さい順に並べ替えてから、Jikan[1] を表示している。\n真ん中の値（中央値）を表示しよう',
    [`${MEDIAN}step1`]:
        '(04)〜(09) が用意された並べ替え。(06) でとなりどうしをくらべ、前のほうが大きければ (07)〜(09) で入れかえる。終わると Jikan[1] がいちばん小さい値になるよ。',
    [`${MEDIAN}step2`]:
        '(10) を 表示する(Jikan[(n + 1) ÷ 2]) に書きかえよう。n は 7 なので (7 + 1) ÷ 2 は 4。並べ替えたあとの 4 番目が真ん中だよ。',
    [`${MEDIAN}step3`]: '▶ を押して動かそう。中央値の 75 が表示されたらできた。',
    [`${MEDIAN}debug1`]: '並べ替えの (04)〜(09) を消していないか見よう。並べ替える前の 4 番目は 200 だよ。',
    [`${MEDIAN}debug2`]: '÷ は商の整数値。かっこを (n + 1) ÷ 2 のように付けたか見よう。',
    [`${MEDIAN}quiz.question`]: '7 人の平均は約 87.9 分で、中央値は 75 分。平均が中央値より大きいのはなぜ？',
    [`${MEDIAN}quiz.choice1`]: '並べ替えると、平均が変わるから',
    [`${MEDIAN}quiz.choice2`]: '200 分の人が 1 人いて、平均を大きいほうへ引っぱるから',
    [`${MEDIAN}quiz.choice3`]: '中央値は、いつも平均より小さいから',
    [`${MEDIAN}quiz.explanation`]:
        '平均は全員の値を足すので、ほかとかけはなれた値（外れ値）に引っぱられる。中央値は真ん中の値なので、外れ値があっても変わりにくい。',

    [`${QUARTILE}name`]: '四分位数を出そう',
    [`${QUARTILE}task`]:
        '並べ替えたデータを、中央値で前半と後半に分けるよ。\n前半の真ん中（第 1 四分位数）と後半の真ん中（第 3 四分位数）を、この順に表示しよう',
    [`${QUARTILE}step1`]:
        '7 個のデータでは、中央値の Jikan[4] を除いた前半が Jikan[1]〜Jikan[3]、後半が Jikan[5]〜Jikan[7] だよ。',
    [`${QUARTILE}step2`]:
        '(10) を 表示する(Jikan[2]) にし、次の行に 表示する(Jikan[6]) を書こう。前半の真ん中は 2 番目、後半の真ん中は 6 番目。',
    [`${QUARTILE}step3`]: '▶ を押して動かそう。40 と 120 が表示されたらできた。',
    [`${QUARTILE}debug1`]: '並べ替えの (04)〜(09) を消していないか見よう。四分位数は小さい順に並べてから求める。',
    [`${QUARTILE}debug2`]:
        '後半の真ん中は Jikan[6]。後半の始めの Jikan[5]（90）や、中央値の Jikan[4] にしていないか見よう。',
    [`${QUARTILE}quiz.question`]: 'このデータの四分位範囲（第 3 四分位数 − 第 1 四分位数）はいくつ？',
    [`${QUARTILE}quiz.choice1`]: '170',
    [`${QUARTILE}quiz.choice2`]: '45',
    [`${QUARTILE}quiz.choice3`]: '80',
    [`${QUARTILE}quiz.explanation`]:
        '120 − 40 = 80。四分位範囲は真ん中の半分のデータのちらばりで、最大 − 最小（170）とちがい、200 のような外れ値に引っぱられにくい。',
};

export const jaHira = {
    'gui.lessons.course.info1-h6-list-data.name': 'リストで データを さがして せいりしよう',
    'gui.lessons.course.info1-h6-list-data.description':
        'ひょうの データを はいれつに いれて、ばんごうで さがす・2 つの ひょうを たいおうづける・かけた あたいを のぞく・ならべかえて ちゅうおうちと しぶんいすうを だすよ。',
    'gui.lessons.lesson.info1-h6-l1.name': 'データを さがして せいりしよう',

    [`${SEARCH}name`]: 'ばんごうで さがそう',
    [`${SEARCH}task`]:
        'としょかんの かしだしの きろくには、まちの ばんごう Machi と さっすう Kashi（せんさつ）が、おなじ そえじで 1 けんずつ はいっているよ。\nまち 3 の さっすうを さがして ひょうじしよう',
    [`${SEARCH}step1`]:
        'いまの (04) は Kashi[3]、つまり 3 けんめの きろくの さっすうを ひょうじしている。3 けんめは Machi[3] が 5 なので、まち 5 の きろくだよ。',
    [`${SEARCH}step2`]:
        '(04) を、i を 1 から 要素数(Machi) まで ふやしながら くりかえし、もし Machi[i] == 3 ならば Kashi[i] を ひょうじする かたちに かきかえよう。',
    [`${SEARCH}step3`]: '▶ を おして うごかそう。まち 3 の さっすう 40 が ひょうじされたら できた。',
    [`${SEARCH}debug1`]:
        'くらべるのは Machi[i]（まちの ばんごう）。i（なんけんめか）と 3 を くらべていないか みよう。',
    [`${SEARCH}debug2`]: '表示する(Kashi[i]) が、もし の なか（もう 1 だん じさげした ぎょう）に あるか みよう。',
    [`${SEARCH}quiz.question`]: 'この プログラムで、まち 3 の きろくが みつかるのは i が いくつの とき？',
    [`${SEARCH}quiz.choice1`]: '3',
    [`${SEARCH}quiz.choice2`]: '1',
    [`${SEARCH}quiz.choice3`]: '5',
    [`${SEARCH}quiz.explanation`]:
        'Machi[1] が 3 なので、1 けんめが まち 3 の きろく。なんけんめか（そえじ）と、きろくの なかの ばんごう（あたい）は べつの もの。ばんごうで さがす ときは あたいを くらべる。',

    [`${JOIN}name`]: '2 つの ひょうを たいおうづけよう',
    [`${JOIN}task`]:
        'いまの プログラムは、さっすうが いちばん おおい まちを ひょうじするよ。でも じんこうの おおい まちは、さっすうも おおく なりやすい。\nじんこうの ひょう Jinko を まちの ばんごうで ひいて、1 にん あたりの さっすうが いちばん おおい まちを ひょうじしよう',
    [`${JOIN}step1`]:
        '(02) の Jinko は まち 1〜5 の じんこう（せんにん）で、Jinko[1] が まち 1。じんこうの ひょうは まちの ばんごうの じゅん、かしだしの きろくは べつの じゅんなので、i けんめの まちの じんこうは Jinko[i] では なく Jinko[Machi[i]] で ひくよ。',
    [`${JOIN}step2`]:
        '(08) に hitori = Kashi[i] / Jinko[Machi[i]] を いれ、もし と saidai = の ぎょうの Kashi[i] を hitori に かきかえよう。',
    [`${JOIN}step3`]: '▶ を おして うごかそう。まち 3 の 3 が ひょうじされたら できた。',
    [`${JOIN}debug1`]:
        'じんこうを Jinko[Machi[i]] で ひいているか みよう。Jinko[i] だと、ほかの まちの じんこうで わって しまう。',
    [`${JOIN}debug2`]: 'もし の ぎょうと saidai = の ぎょうの りょうほうを hitori に したか みよう。',
    [`${JOIN}quiz.question`]: 'i が 2 の とき、Jinko[Machi[i]] は いくつ？',
    [`${JOIN}quiz.choice1`]: '50',
    [`${JOIN}quiz.choice2`]: '1',
    [`${JOIN}quiz.choice3`]: '20',
    [`${JOIN}quiz.explanation`]:
        'Machi[2] は 1 なので、Jinko[Machi[2]] は Jinko[1] の 20。うちがわの そえじから じゅんに あたいに していく。ばんごうで 2 つの ひょうを つなぐのは、データベースで ひょうを むすびつけるのと おなじ かんがえかた。',

    [`${MISSING}name`]: 'かけた あたいを のぞこう',
    [`${MISSING}task`]:
        'ちゅうがく 3 ねんで、てんじょうに むけた せきがいせんセンサーで きょうしつの あかるさを 1 じかんごとに はかった きろくだよ。きろく できなかった ときは -1 が はいっている。\n-1 を のぞいて へいきんを ひょうじしよう',
    [`${MISSING}step1`]:
        '(02) の Akarusa には -1 が 2 つ ある。いまは -1 も たして 6 で わっているので、へいきんが ちいさく なって しまうよ。',
    [`${MISSING}step2`]:
        'kosu = 0 を たし、もし Akarusa[i] != -1 ならば の なかで goukei に たして kosu を 1 ふやそう。へいきんは goukei / kosu で もとめる。',
    [`${MISSING}step3`]: '▶ を おして うごかそう。へいきんの 40 が ひょうじされたら できた。',
    [`${MISSING}debug1`]: '!= は「ひとしくない」。-1 の まえの マイナスを かいたか みよう。',
    [`${MISSING}debug2`]: 'わる かずが 要素数(Akarusa) の ままに なっていないか みよう。たした かず（kosu）で わる。',
    [`${MISSING}quiz.question`]: 'かけた あたいを 0 として たし、6 で わると、へいきんは どう なる？',
    [`${MISSING}quiz.choice1`]: 'ほんとうの へいきんより ちいさく なる',
    [`${MISSING}quiz.choice2`]: 'ほんとうの へいきんと おなじに なる',
    [`${MISSING}quiz.choice3`]: 'ほんとうの へいきんより おおきく なる',
    [`${MISSING}quiz.explanation`]:
        'ごうけいは おなじ 160 なのに 6 で わるので、やく 26.7 と ちいさく なる。かけた あたいは、ほかの あたいと おなじように あつかわず、のぞくか、どう あつかうかを きめてから けいさんする。',

    [`${MEDIAN}name`]: 'ならべかえて ちゅうおうちを だそう',
    [`${MEDIAN}task`]:
        'はいれつ Jikan には、7 にんの 1 しゅうかんの どくしょの じかん（ふん）が はいっているよ。よういされた プログラムで ちいさい じゅんに ならべかえてから、Jikan[1] を ひょうじしている。\nまんなかの あたい（ちゅうおうち）を ひょうじしよう',
    [`${MEDIAN}step1`]:
        '(04)〜(09) が よういされた ならべかえ。(06) で となりどうしを くらべ、まえの ほうが おおきければ (07)〜(09) で いれかえる。おわると Jikan[1] が いちばん ちいさい あたいに なるよ。',
    [`${MEDIAN}step2`]:
        '(10) を 表示する(Jikan[(n + 1) ÷ 2]) に かきかえよう。n は 7 なので (7 + 1) ÷ 2 は 4。ならべかえた あとの 4 ばんめが まんなかだよ。',
    [`${MEDIAN}step3`]: '▶ を おして うごかそう。ちゅうおうちの 75 が ひょうじされたら できた。',
    [`${MEDIAN}debug1`]:
        'ならべかえの (04)〜(09) を けしていないか みよう。ならべかえる まえの 4 ばんめは 200 だよ。',
    [`${MEDIAN}debug2`]: '÷ は しょうの せいすうち。かっこを (n + 1) ÷ 2 のように つけたか みよう。',
    [`${MEDIAN}quiz.question`]:
        '7 にんの へいきんは やく 87.9 ふんで、ちゅうおうちは 75 ふん。へいきんが ちゅうおうちより おおきいのは なぜ？',
    [`${MEDIAN}quiz.choice1`]: 'ならべかえると、へいきんが かわるから',
    [`${MEDIAN}quiz.choice2`]: '200 ふんの ひとが 1 にん いて、へいきんを おおきい ほうへ ひっぱるから',
    [`${MEDIAN}quiz.choice3`]: 'ちゅうおうちは、いつも へいきんより ちいさいから',
    [`${MEDIAN}quiz.explanation`]:
        'へいきんは ぜんいんの あたいを たすので、ほかと かけはなれた あたい（はずれち）に ひっぱられる。ちゅうおうちは まんなかの あたいなので、はずれちが あっても かわりにくい。',

    [`${QUARTILE}name`]: 'しぶんいすうを だそう',
    [`${QUARTILE}task`]:
        'ならべかえた データを、ちゅうおうちで ぜんはんと こうはんに わけるよ。\nぜんはんの まんなか（だい 1 しぶんいすう）と こうはんの まんなか（だい 3 しぶんいすう）を、この じゅんに ひょうじしよう',
    [`${QUARTILE}step1`]:
        '7 この データでは、ちゅうおうちの Jikan[4] を のぞいた ぜんはんが Jikan[1]〜Jikan[3]、こうはんが Jikan[5]〜Jikan[7] だよ。',
    [`${QUARTILE}step2`]:
        '(10) を 表示する(Jikan[2]) に し、つぎの ぎょうに 表示する(Jikan[6]) を かこう。ぜんはんの まんなかは 2 ばんめ、こうはんの まんなかは 6 ばんめ。',
    [`${QUARTILE}step3`]: '▶ を おして うごかそう。40 と 120 が ひょうじされたら できた。',
    [`${QUARTILE}debug1`]:
        'ならべかえの (04)〜(09) を けしていないか みよう。しぶんいすうは ちいさい じゅんに ならべてから もとめる。',
    [`${QUARTILE}debug2`]:
        'こうはんの まんなかは Jikan[6]。こうはんの はじめの Jikan[5]（90）や、ちゅうおうちの Jikan[4] に していないか みよう。',
    [`${QUARTILE}quiz.question`]:
        'この データの しぶんいはんい（だい 3 しぶんいすう − だい 1 しぶんいすう）は いくつ？',
    [`${QUARTILE}quiz.choice1`]: '170',
    [`${QUARTILE}quiz.choice2`]: '45',
    [`${QUARTILE}quiz.choice3`]: '80',
    [`${QUARTILE}quiz.explanation`]:
        '120 − 40 = 80。しぶんいはんいは まんなかの はんぶんの データの ちらばりで、さいだい − さいしょう（170）と ちがい、200 のような はずれちに ひっぱられにくい。',
};

export const en = {
    'gui.lessons.course.info1-h6-list-data.name': 'Search and Organize Data with Lists',
    'gui.lessons.course.info1-h6-list-data.description':
        'Put the data of tables in arrays, then search by number, match two tables, leave out missing values, and sort to find the median and quartiles.',
    'gui.lessons.lesson.info1-h6-l1.name': 'Search and Organize Data',

    [`${SEARCH}name`]: 'Search by Number',
    [`${SEARCH}task`]:
        'The library lending records hold the town number Machi and the books Kashi (thousands), one record per index.\nFind the books of town 3 and show them',
    [`${SEARCH}step1`]:
        'Line (04) now shows Kashi[3], the books of the 3rd record. In the 3rd record Machi[3] is 5, so it is the record of town 5.',
    [`${SEARCH}step2`]: 'Rewrite line (04) to loop i from 1 to 要素数(Machi), and if Machi[i] == 3, show Kashi[i].',
    [`${SEARCH}step3`]: 'Press ▶ to run it. When it shows the books of town 3, 40, you have done it.',
    [`${SEARCH}debug1`]: 'Compare Machi[i] (the town number) with 3, not i (which record it is).',
    [`${SEARCH}debug2`]: 'Check that 表示する(Kashi[i]) is inside もし (indented one more step).',
    [`${SEARCH}quiz.question`]: 'In this program, what is i when the record of town 3 is found?',
    [`${SEARCH}quiz.choice1`]: '3',
    [`${SEARCH}quiz.choice2`]: '1',
    [`${SEARCH}quiz.choice3`]: '5',
    [`${SEARCH}quiz.explanation`]:
        'Machi[1] is 3, so the 1st record is the one of town 3. Which record it is (the index) and the number in the record (the value) are different. To search by number, compare the values.',

    [`${JOIN}name`]: 'Match Two Tables',
    [`${JOIN}task`]:
        'This program shows the town that lent the most books. But a town with more people tends to lend more books.\nLook up the population table Jinko by the town number, and show the town that lent the most books per person',
    [`${JOIN}step1`]:
        'Jinko in line (02) holds the population of towns 1 to 5 (thousands), and Jinko[1] is town 1. The population table is in town order but the records are not, so the population of the town of the i-th record is Jinko[Machi[i]], not Jinko[i].',
    [`${JOIN}step2`]:
        'Put hitori = Kashi[i] / Jinko[Machi[i]] in line (08), and change Kashi[i] in the もし line and the saidai = line to hitori.',
    [`${JOIN}step3`]: 'Press ▶ to run it. When it shows 3 (town 3), you have done it.',
    [`${JOIN}debug1`]:
        'Check that you look up the population as Jinko[Machi[i]]. Jinko[i] divides by the population of another town.',
    [`${JOIN}debug2`]: 'Check that you changed both the もし line and the saidai = line to hitori.',
    [`${JOIN}quiz.question`]: 'When i is 2, what is Jinko[Machi[i]]?',
    [`${JOIN}quiz.choice1`]: '50',
    [`${JOIN}quiz.choice2`]: '1',
    [`${JOIN}quiz.choice3`]: '20',
    [`${JOIN}quiz.explanation`]:
        'Machi[2] is 1, so Jinko[Machi[2]] is Jinko[1], 20. Work out the inner index first. Joining two tables by a number is the same idea as linking tables in a database.',

    [`${MISSING}name`]: 'Leave Out Missing Values',
    [`${MISSING}task`]:
        'In grade 9 you measured the brightness of the classroom every hour with an infrared sensor facing the ceiling. When nothing was recorded, the value is -1.\nShow the average without the -1 values',
    [`${MISSING}step1`]:
        'Akarusa in line (02) has two -1 values. Now it adds -1 too and divides by 6, so the average comes out too small.',
    [`${MISSING}step2`]:
        'Add kosu = 0, and inside もし Akarusa[i] != -1 ならば, add to goukei and add 1 to kosu. The average is goukei / kosu.',
    [`${MISSING}step3`]: 'Press ▶ to run it. When it shows the average, 40, you have done it.',
    [`${MISSING}debug1`]: '!= means "not equal". Check that you wrote the minus of -1.',
    [`${MISSING}debug2`]: 'Check that you no longer divide by 要素数(Akarusa). Divide by the count you added (kosu).',
    [`${MISSING}quiz.question`]: 'If you add the missing values as 0 and divide by 6, what happens to the average?',
    [`${MISSING}quiz.choice1`]: 'It is smaller than the true average',
    [`${MISSING}quiz.choice2`]: 'It is the same as the true average',
    [`${MISSING}quiz.choice3`]: 'It is larger than the true average',
    [`${MISSING}quiz.explanation`]:
        'The sum is still 160 but you divide by 6, so it is about 26.7, too small. Do not treat missing values like the others: leave them out, or decide how to treat them before you calculate.',

    [`${MEDIAN}name`]: 'Sort and Find the Median',
    [`${MEDIAN}task`]:
        'The array Jikan holds the reading time (minutes) of 7 students in a week. The given program sorts it from small to large, then shows Jikan[1].\nShow the middle value (the median)',
    [`${MEDIAN}step1`]:
        'Lines (04) to (09) are the given sort. Line (06) compares neighbors, and if the first is larger, lines (07) to (09) swap them. When it ends, Jikan[1] is the smallest value.',
    [`${MEDIAN}step2`]:
        'Rewrite line (10) as 表示する(Jikan[(n + 1) ÷ 2]). n is 7, so (7 + 1) ÷ 2 is 4. The 4th value after sorting is the middle.',
    [`${MEDIAN}step3`]: 'Press ▶ to run it. When it shows the median, 75, you have done it.',
    [`${MEDIAN}debug1`]: 'Check that you kept the sort in lines (04) to (09). Before sorting, the 4th value is 200.',
    [`${MEDIAN}debug2`]: '÷ gives the whole-number quotient. Check the parentheses: (n + 1) ÷ 2.',
    [`${MEDIAN}quiz.question`]:
        'The average of the 7 students is about 87.9 minutes and the median is 75. Why is the average larger?',
    [`${MEDIAN}quiz.choice1`]: 'Because sorting changes the average',
    [`${MEDIAN}quiz.choice2`]: 'Because one student read 200 minutes and pulls the average up',
    [`${MEDIAN}quiz.choice3`]: 'Because the median is always smaller than the average',
    [`${MEDIAN}quiz.explanation`]:
        'The average adds every value, so it is pulled by a value far from the others (an outlier). The median is the middle value, so an outlier hardly changes it.',

    [`${QUARTILE}name`]: 'Find the Quartiles',
    [`${QUARTILE}task`]:
        'Split the sorted data at the median into a first half and a second half.\nShow the middle of the first half (the 1st quartile) and then the middle of the second half (the 3rd quartile)',
    [`${QUARTILE}step1`]:
        'With 7 values, leaving out the median Jikan[4], the first half is Jikan[1] to Jikan[3] and the second half is Jikan[5] to Jikan[7].',
    [`${QUARTILE}step2`]:
        'Make line (10) 表示する(Jikan[2]) and write 表示する(Jikan[6]) on the next line. The middle of the first half is the 2nd, and of the second half the 6th.',
    [`${QUARTILE}step3`]: 'Press ▶ to run it. When it shows 40 and 120, you have done it.',
    [`${QUARTILE}debug1`]: 'Check that you kept the sort in lines (04) to (09). Find the quartiles after sorting.',
    [`${QUARTILE}debug2`]:
        'The middle of the second half is Jikan[6]. Check that you did not use Jikan[5] (90), the start of the second half, or the median Jikan[4].',
    [`${QUARTILE}quiz.question`]: 'What is the interquartile range (3rd quartile − 1st quartile) of this data?',
    [`${QUARTILE}quiz.choice1`]: '170',
    [`${QUARTILE}quiz.choice2`]: '45',
    [`${QUARTILE}quiz.choice3`]: '80',
    [`${QUARTILE}quiz.explanation`]:
        '120 − 40 = 80. The interquartile range is the spread of the middle half of the data. Unlike max − min (170), an outlier such as 200 hardly pulls it.',
};
