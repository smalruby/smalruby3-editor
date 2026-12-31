// 高校の情報Ⅰのコース H2「配列で合計・平均・最大・最小」（高 1・#3681・EPIC #3617）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// プログラムは共通テスト用プログラム表記（日本語モードの標準の形）で書き、添字は 1 から始まる。共通テストの問題は写さない
// （#3617 の Q6）。行は日本語タブの行番号（(01) が冒頭の説明文）で指す。
// 日本語のコースは日本語タブの無い表示の言葉ではレッスン表に出さないが、文言は 3 つの言葉にそろえる。

const C = 'gui.lessons.challenge.';
const SUM = `${C}info1-h2-l1-sum.`;
const AVG = `${C}info1-h2-l1-average.`;
const MIN = `${C}info1-h2-l1-min.`;
const IDX = `${C}info1-h2-l1-min-index.`;
const PREV = `${C}info1-h2-l1-previous.`;

export const ja = {
    'gui.lessons.course.info1-h2-array.name': '配列で合計・平均・最大・最小',
    'gui.lessons.course.info1-h2-array.description':
        '添字が 1 から始まる配列を、くり返しで 1 つずつ読んで、合計・平均・最大・最小を求めるよ。',
    'gui.lessons.lesson.info1-h2-l1.name': '配列を 1 つずつ読もう',

    [`${SUM}name`]: '合計を求めよう',
    [`${SUM}task`]:
        '配列 Tensu には、5 人の小テストの点数が入っているよ。\n(05) の行を書きかえて、点数を 1 つずつ goukei に足し、合計を表示しよう',
    [`${SUM}step1`]:
        '(01) の説明文で、添字は 1 から始まる。Tensu[1] が 1 人目の 7 点、Tensu[5] が 5 人目の 4 点だよ。いまは (05) の行で 1 つずつ表示している。',
    [`${SUM}step2`]:
        '(05) の行を goukei = goukei + Tensu[i] に書きかえよう。くり返すたびに、i 番目の点数が goukei に足されるよ。',
    [`${SUM}step3`]: '▶ を押して動かそう。合計の 30 が表示されたらできた。',
    [`${SUM}debug1`]: '(05) の行が、くり返しの中（字下げした行）にあるか見よう。',
    [`${SUM}debug2`]: '(03) の goukei = 0 を消していないか見よう。くり返す前に 0 にしておく。',
    [`${SUM}quiz.question`]: 'i が 3 のときの goukei = goukei + Tensu[i] を動かしたあと、goukei はいくつ？',
    [`${SUM}quiz.choice1`]: '11',
    [`${SUM}quiz.choice2`]: '20',
    [`${SUM}quiz.choice3`]: '9',
    [`${SUM}quiz.explanation`]:
        'i が 1 のとき 0 + 7 = 7、2 のとき 7 + 4 = 11、3 のとき 11 + 9 = 20。表に書いて 1 行ずつ追うと、まちがえにくい。',

    [`${AVG}name`]: '平均を求めよう',
    [`${AVG}task`]: '合計を人数でわって、平均を表示しよう。\n人数は 要素数(Tensu) で求められるよ',
    [`${AVG}step1`]:
        '(06) の行を heikin = goukei / 要素数(Tensu) にし、次の行に 表示する(heikin) を書こう。要素数(Tensu) は配列の要素の数（5）だよ。',
    [`${AVG}step2`]: '▶ を押して動かそう。平均の 6 が表示されたらできた。',
    [`${AVG}debug1`]:
        'heikin の行が、くり返しの外（字下げしない行）にあるか見よう。くり返しの中だと、足しおわる前にわってしまう。',
    [`${AVG}debug2`]: '表示する のかっこの中が heikin になっているか見よう。',
    [`${AVG}quiz.question`]: 'このプログラムで 要素数(Tensu) はいくつ？',
    [`${AVG}quiz.choice1`]: '30',
    [`${AVG}quiz.choice2`]: '4',
    [`${AVG}quiz.choice3`]: '5',
    [`${AVG}quiz.explanation`]:
        '要素数 は配列に入っている要素の数。Tensu には 5 つの点数が入っているので 5。添字が 1 から始まるので、最後の要素は Tensu[5] になる。',

    [`${MIN}name`]: '最大から最小へ',
    [`${MIN}task`]:
        'いまのプログラムは、いちばん高い点数（最大の値）を表示するよ。\n読んでしくみを確かめてから、いちばん低い点数（最小の値）を表示するように書きかえよう',
    [`${MIN}step1`]:
        '(03) で 1 人目の点数を saidai に入れておき、(04) から 2 人目以降とくらべる。(05) で saidai より大きい点数を見つけたら、(06) で saidai を入れかえるよ。',
    [`${MIN}step2`]:
        '(05) の > を < にすると、より小さい点数を見つけたときに入れかわる。変数の名前も saisho（最小）にすると読みやすいよ。',
    [`${MIN}step3`]: '▶ を押して動かそう。最小の 4 が表示されたらできた。',
    [`${MIN}debug1`]: '(05) の記号が < になっているか見よう。',
    [`${MIN}debug2`]: '変数の名前を変えたときは、(03)・(05)・(06)・(07) の全部で同じ名前になっているか見よう。',
    [`${MIN}quiz.question`]: '(03) を saisho = 0 にして最小を求めると、何が表示される？',
    [`${MIN}quiz.choice1`]: '0',
    [`${MIN}quiz.choice2`]: '4',
    [`${MIN}quiz.choice3`]: '7',
    [`${MIN}quiz.explanation`]:
        'どの点数も 0 より小さくないので、saisho は一度も入れかわらず 0 のまま。最初は配列の 1 つ目の要素を入れておくと、まちがえない。',

    [`${IDX}name`]: '最小の値の添字',
    [`${IDX}task`]:
        'いちばん低い 4 点は 2 人目と 5 人目の 2 人。いまのプログラムは、前の人の番号（添字）2 を表示するよ。\n後ろの人の番号 5 を表示するように書きかえよう',
    [`${IDX}step1`]:
        'saisho には、値ではなく添字（何人目か）を入れている。(05) の < は「より小さい」ので、同じ 4 点の 5 人目では入れかわらないよ。',
    [`${IDX}step2`]: '(05) の < を <= にすると、同じ値のときも入れかわって、後ろの人の添字になるよ。',
    [`${IDX}step3`]: '▶ を押して動かそう。5 が表示されたらできた。',
    [`${IDX}debug1`]: '(05) の記号が <= になっているか見よう（= を < の右に書く）。',
    [`${IDX}debug2`]: '(06) が saisho = i になっているか見よう。Tensu[i] を入れると、添字ではなく値になる。',
    [`${IDX}quiz.question`]:
        'Tensu = [5, 3, 8, 3] で、(05) が もし Tensu[i] < Tensu[saisho] ならば: のとき、表示される添字は？',
    [`${IDX}quiz.choice1`]: '4',
    [`${IDX}quiz.choice2`]: '2',
    [`${IDX}quiz.choice3`]: '1',
    [`${IDX}quiz.explanation`]:
        '最小の 3 は 2 番目と 4 番目。< では同じ値で入れかわらないので、先に見つけた 2 のまま。<= なら後ろの 4 になる。',

    [`${PREV}name`]: '1 つ前の要素とくらべよう',
    [`${PREV}task`]:
        '配列 Kion には、6 日分の最高気温が入っているよ。いまのプログラムは、前の日との差を表示する。\n前の日より上がった日が何日あるかを数えて表示するように書きかえよう',
    [`${PREV}step1`]:
        'Kion[i - 1] は、i 番目の 1 つ前の要素（前の日の気温）。i を 2 から始めるので、Kion[2] と Kion[1] からくらべるよ。',
    [`${PREV}step2`]:
        '(04) の行を もし Kion[i] > Kion[i - 1] ならば: にして、その中で kaisu を 1 ふやそう。くり返しの前に kaisu = 0 を置き、最後に kaisu を表示する。',
    [`${PREV}step3`]: '▶ を押して動かそう。上がった日の数 3 が表示されたらできた。',
    [`${PREV}debug1`]: '同じ気温の日（19 度が 2 日）は「上がった」に入れない。記号が > になっているか見よう。',
    [`${PREV}debug2`]: '表示する(kaisu) が、くり返しの外（字下げしない行）にあるか見よう。',
    [`${PREV}quiz.question`]: 'このプログラムで、i を 1 からではなく 2 から始めるのはなぜ？',
    [`${PREV}quiz.choice1`]: '1 日目の気温は使わないから',
    [`${PREV}quiz.choice2`]: '2 から始めたほうが、早く終わるから',
    [`${PREV}quiz.choice3`]: 'i が 1 だと Kion[i - 1] が Kion[0] になり、配列の外を読むから',
    [`${PREV}quiz.explanation`]:
        '添字は 1 から始まるので、Kion[0] は無い。1 日目は 2 日目とくらべるときに Kion[i - 1] として使っている。',
};

export const jaHira = {
    'gui.lessons.course.info1-h2-array.name': 'はいれつで ごうけい・へいきん・さいだい・さいしょう',
    'gui.lessons.course.info1-h2-array.description':
        'そえじが 1 から はじまる はいれつを、くりかえしで 1 つずつ よんで、ごうけい・へいきん・さいだい・さいしょうを もとめるよ。',
    'gui.lessons.lesson.info1-h2-l1.name': 'はいれつを 1 つずつ よもう',

    [`${SUM}name`]: 'ごうけいを もとめよう',
    [`${SUM}task`]:
        'はいれつ Tensu には、5 にんの しょうテストの てんすうが はいっているよ。\n(05) の ぎょうを かきかえて、てんすうを 1 つずつ goukei に たし、ごうけいを ひょうじしよう',
    [`${SUM}step1`]:
        '(01) の せつめいぶんで、そえじは 1 から はじまる。Tensu[1] が 1 にんめの 7 てん、Tensu[5] が 5 にんめの 4 てんだよ。いまは (05) の ぎょうで 1 つずつ ひょうじしている。',
    [`${SUM}step2`]:
        '(05) の ぎょうを goukei = goukei + Tensu[i] に かきかえよう。くりかえす たびに、i ばんめの てんすうが goukei に たされるよ。',
    [`${SUM}step3`]: '▶ を おして うごかそう。ごうけいの 30 が ひょうじされたら できた。',
    [`${SUM}debug1`]: '(05) の ぎょうが、くりかえしの なか（じさげした ぎょう）に あるか みよう。',
    [`${SUM}debug2`]: '(03) の goukei = 0 を けしていないか みよう。くりかえす まえに 0 に しておく。',
    [`${SUM}quiz.question`]: 'i が 3 の ときの goukei = goukei + Tensu[i] を うごかした あと、goukei は いくつ？',
    [`${SUM}quiz.choice1`]: '11',
    [`${SUM}quiz.choice2`]: '20',
    [`${SUM}quiz.choice3`]: '9',
    [`${SUM}quiz.explanation`]:
        'i が 1 の とき 0 + 7 = 7、2 の とき 7 + 4 = 11、3 の とき 11 + 9 = 20。ひょうに かいて 1 ぎょうずつ おうと、まちがえにくい。',

    [`${AVG}name`]: 'へいきんを もとめよう',
    [`${AVG}task`]:
        'ごうけいを にんずうで わって、へいきんを ひょうじしよう。\nにんずうは 要素数(Tensu) で もとめられるよ',
    [`${AVG}step1`]:
        '(06) の ぎょうを heikin = goukei / 要素数(Tensu) に し、つぎの ぎょうに 表示する(heikin) を かこう。要素数(Tensu) は はいれつの ようその かず（5）だよ。',
    [`${AVG}step2`]: '▶ を おして うごかそう。へいきんの 6 が ひょうじされたら できた。',
    [`${AVG}debug1`]:
        'heikin の ぎょうが、くりかえしの そと（じさげしない ぎょう）に あるか みよう。くりかえしの なかだと、たしおわる まえに わって しまう。',
    [`${AVG}debug2`]: '表示する の かっこの なかが heikin に なっているか みよう。',
    [`${AVG}quiz.question`]: 'この プログラムで、Tensu の ようその かずは いくつ？',
    [`${AVG}quiz.choice1`]: '30',
    [`${AVG}quiz.choice2`]: '4',
    [`${AVG}quiz.choice3`]: '5',
    [`${AVG}quiz.explanation`]:
        'ようその かずは、はいれつに はいっている ようその かず。Tensu には 5 つの てんすうが はいっているので 5。そえじが 1 から はじまるので、さいごの ようそは Tensu[5] に なる。',

    [`${MIN}name`]: 'さいだいから さいしょうへ',
    [`${MIN}task`]:
        'いまの プログラムは、いちばん たかい てんすう（さいだいの あたい）を ひょうじするよ。\nよんで しくみを たしかめてから、いちばん ひくい てんすう（さいしょうの あたい）を ひょうじするように かきかえよう',
    [`${MIN}step1`]:
        '(03) で 1 にんめの てんすうを saidai に いれておき、(04) から 2 にんめ いこうと くらべる。(05) で saidai より おおきい てんすうを みつけたら、(06) で saidai を いれかえるよ。',
    [`${MIN}step2`]:
        '(05) の > を < に すると、より ちいさい てんすうを みつけた ときに いれかわる。へんすうの なまえも saisho（さいしょう）に すると よみやすいよ。',
    [`${MIN}step3`]: '▶ を おして うごかそう。さいしょうの 4 が ひょうじされたら できた。',
    [`${MIN}debug1`]: '(05) の きごうが < に なっているか みよう。',
    [`${MIN}debug2`]:
        'へんすうの なまえを かえた ときは、(03)・(05)・(06)・(07) の ぜんぶで おなじ なまえに なっているか みよう。',
    [`${MIN}quiz.question`]: '(03) を saisho = 0 に して さいしょうを もとめると、なにが ひょうじされる？',
    [`${MIN}quiz.choice1`]: '0',
    [`${MIN}quiz.choice2`]: '4',
    [`${MIN}quiz.choice3`]: '7',
    [`${MIN}quiz.explanation`]:
        'どの てんすうも 0 より ちいさくないので、saisho は いちども いれかわらず 0 の まま。さいしょは はいれつの 1 つめの ようそを いれておくと、まちがえない。',

    [`${IDX}name`]: 'さいしょうの あたいの そえじ',
    [`${IDX}task`]:
        'いちばん ひくい 4 てんは 2 にんめと 5 にんめの 2 にん。いまの プログラムは、まえの ひとの ばんごう（そえじ）2 を ひょうじするよ。\nうしろの ひとの ばんごう 5 を ひょうじするように かきかえよう',
    [`${IDX}step1`]:
        'saisho には、あたいでは なく そえじ（なんにんめか）を いれている。(05) の < は「より ちいさい」なので、おなじ 4 てんの 5 にんめでは いれかわらないよ。',
    [`${IDX}step2`]:
        '(05) の < を <= に すると、おなじ あたいの ときも いれかわって、うしろの ひとの そえじに なるよ。',
    [`${IDX}step3`]: '▶ を おして うごかそう。5 が ひょうじされたら できた。',
    [`${IDX}debug1`]: '(05) の きごうが <= に なっているか みよう（= を < の みぎに かく）。',
    [`${IDX}debug2`]:
        '(06) が saisho = i に なっているか みよう。Tensu[i] を いれると、そえじでは なく あたいに なる。',
    [`${IDX}quiz.question`]:
        'Tensu = [5, 3, 8, 3] で、(05) が もし Tensu[i] < Tensu[saisho] ならば: の とき、ひょうじされる そえじは？',
    [`${IDX}quiz.choice1`]: '4',
    [`${IDX}quiz.choice2`]: '2',
    [`${IDX}quiz.choice3`]: '1',
    [`${IDX}quiz.explanation`]:
        'さいしょうの 3 は 2 ばんめと 4 ばんめ。< では おなじ あたいで いれかわらないので、さきに みつけた 2 の まま。<= なら うしろの 4 に なる。',

    [`${PREV}name`]: '1 つ まえの ようそと くらべよう',
    [`${PREV}task`]:
        'はいれつ Kion には、6 にちぶんの さいこうきおんが はいっているよ。いまの プログラムは、まえの ひ との さを ひょうじする。\nまえの ひより あがった ひが なんにち あるかを かぞえて ひょうじするように かきかえよう',
    [`${PREV}step1`]:
        'Kion[i - 1] は、i ばんめの 1 つ まえの ようそ（まえの ひの きおん）。i を 2 から はじめるので、Kion[2] と Kion[1] から くらべるよ。',
    [`${PREV}step2`]:
        '(04) の ぎょうを もし Kion[i] > Kion[i - 1] ならば: に して、その なかで kaisu を 1 ふやそう。くりかえしの まえに kaisu = 0 を おき、さいごに kaisu を ひょうじする。',
    [`${PREV}step3`]: '▶ を おして うごかそう。あがった ひの かず 3 が ひょうじされたら できた。',
    [`${PREV}debug1`]:
        'おなじ きおんの ひ（19 どが 2 にち）は「あがった」に いれない。きごうが > に なっているか みよう。',
    [`${PREV}debug2`]: '表示する(kaisu) が、くりかえしの そと（じさげしない ぎょう）に あるか みよう。',
    [`${PREV}quiz.question`]: 'この プログラムで、i を 1 からでは なく 2 から はじめるのは なぜ？',
    [`${PREV}quiz.choice1`]: '1 にちめの きおんは つかわないから',
    [`${PREV}quiz.choice2`]: '2 から はじめた ほうが、はやく おわるから',
    [`${PREV}quiz.choice3`]: 'i が 1 だと Kion[i - 1] が Kion[0] に なり、はいれつの そとを よむから',
    [`${PREV}quiz.explanation`]:
        'そえじは 1 から はじまるので、Kion[0] は ない。1 にちめは 2 にちめと くらべる ときに Kion[i - 1] として つかっている。',
};

export const en = {
    'gui.lessons.course.info1-h2-array.name': 'Sum, Average, Max and Min with Arrays',
    'gui.lessons.course.info1-h2-array.description':
        'Read an array whose indexes start at 1, one item at a time in a loop, to find the sum, average, maximum and minimum.',
    'gui.lessons.lesson.info1-h2-l1.name': 'Read an Array One by One',

    [`${SUM}name`]: 'Find the Sum',
    [`${SUM}task`]:
        'The array Tensu holds the quiz scores of 5 students.\nRewrite line (05) to add each score to goukei, and show the sum',
    [`${SUM}step1`]:
        'The note in line (01) says indexes start at 1. Tensu[1] is the 1st student (7 points) and Tensu[5] is the 5th (4 points). Now line (05) shows them one by one.',
    [`${SUM}step2`]:
        'Rewrite line (05) as goukei = goukei + Tensu[i]. Each time the loop runs, the i-th score is added to goukei.',
    [`${SUM}step3`]: 'Press ▶ to run it. When it shows the sum, 30, you have done it.',
    [`${SUM}debug1`]: 'Check that line (05) is inside the loop (indented).',
    [`${SUM}debug2`]: 'Check that you kept goukei = 0 in line (03). Set it to 0 before the loop.',
    [`${SUM}quiz.question`]: 'After goukei = goukei + Tensu[i] runs with i = 3, what is goukei?',
    [`${SUM}quiz.choice1`]: '11',
    [`${SUM}quiz.choice2`]: '20',
    [`${SUM}quiz.choice3`]: '9',
    [`${SUM}quiz.explanation`]:
        'With i = 1: 0 + 7 = 7, i = 2: 7 + 4 = 11, i = 3: 11 + 9 = 20. Writing a table and following one line at a time helps you avoid mistakes.',

    [`${AVG}name`]: 'Find the Average',
    [`${AVG}task`]: 'Divide the sum by the number of students, and show the average.\n要素数(Tensu) gives the number',
    [`${AVG}step1`]:
        'Change line (06) to heikin = goukei / 要素数(Tensu), and write 表示する(heikin) below it. 要素数(Tensu) is the number of items in the array (5).',
    [`${AVG}step2`]: 'Press ▶ to run it. When it shows the average, 6, you have done it.',
    [`${AVG}debug1`]:
        'Check that the heikin line is outside the loop (not indented). Inside the loop, it divides before all the scores are added.',
    [`${AVG}debug2`]: 'Check that heikin is inside the parentheses of 表示する.',
    [`${AVG}quiz.question`]: 'In this program, what is 要素数(Tensu)?',
    [`${AVG}quiz.choice1`]: '30',
    [`${AVG}quiz.choice2`]: '4',
    [`${AVG}quiz.choice3`]: '5',
    [`${AVG}quiz.explanation`]:
        '要素数 is the number of items in the array. Tensu holds 5 scores, so it is 5. Indexes start at 1, so the last item is Tensu[5].',

    [`${MIN}name`]: 'From Max to Min',
    [`${MIN}task`]:
        'This program shows the highest score (the maximum).\nRead it to see how it works, then rewrite it to show the lowest score (the minimum)',
    [`${MIN}step1`]:
        'Line (03) puts the 1st score in saidai, and from line (04) it compares the 2nd and later scores. When line (05) finds a score larger than saidai, line (06) replaces saidai.',
    [`${MIN}step2`]:
        'Change > in line (05) to <, and it replaces the value when it finds a smaller score. Renaming the variable to saisho (minimum) makes it easier to read.',
    [`${MIN}step3`]: 'Press ▶ to run it. When it shows the minimum, 4, you have done it.',
    [`${MIN}debug1`]: 'Check that the sign in line (05) is <.',
    [`${MIN}debug2`]:
        'If you renamed the variable, check that lines (03), (05), (06) and (07) all use the same name.',
    [`${MIN}quiz.question`]: 'If line (03) is saisho = 0 when finding the minimum, what does it show?',
    [`${MIN}quiz.choice1`]: '0',
    [`${MIN}quiz.choice2`]: '4',
    [`${MIN}quiz.choice3`]: '7',
    [`${MIN}quiz.explanation`]:
        'No score is smaller than 0, so saisho is never replaced and stays 0. Start with the 1st item of the array to avoid this mistake.',

    [`${IDX}name`]: 'The Index of the Minimum',
    [`${IDX}task`]:
        'Two students, the 2nd and the 5th, have the lowest score, 4. This program shows the index of the earlier one, 2.\nRewrite it to show the index of the later one, 5',
    [`${IDX}step1`]:
        'saisho holds the index (which student), not the value. < in line (05) means "smaller than", so the 5th student, who has the same 4 points, does not replace it.',
    [`${IDX}step2`]:
        'Change < in line (05) to <=. Then it also replaces on the same value, and ends with the index of the later student.',
    [`${IDX}step3`]: 'Press ▶ to run it. When it shows 5, you have done it.',
    [`${IDX}debug1`]: 'Check that the sign in line (05) is <= (write = to the right of <).',
    [`${IDX}debug2`]: 'Check that line (06) is saisho = i. With Tensu[i], it holds the value, not the index.',
    [`${IDX}quiz.question`]:
        'With Tensu = [5, 3, 8, 3] and line (05) as もし Tensu[i] < Tensu[saisho] ならば:, which index does it show?',
    [`${IDX}quiz.choice1`]: '4',
    [`${IDX}quiz.choice2`]: '2',
    [`${IDX}quiz.choice3`]: '1',
    [`${IDX}quiz.explanation`]:
        'The minimum, 3, is at the 2nd and the 4th. < does not replace on the same value, so it stays at 2, found first. With <= it becomes 4, the later one.',

    [`${PREV}name`]: 'Compare with the Item Before',
    [`${PREV}task`]:
        'The array Kion holds the highest temperatures of 6 days. This program shows the change from the day before.\nRewrite it to count and show the number of days that were warmer than the day before',
    [`${PREV}step1`]:
        'Kion[i - 1] is the item before the i-th one (the temperature of the day before). i starts at 2, so it first compares Kion[2] with Kion[1].',
    [`${PREV}step2`]:
        'Change line (04) to もし Kion[i] > Kion[i - 1] ならば:, and add 1 to kaisu inside it. Then put kaisu = 0 before the loop, and show kaisu at the end.',
    [`${PREV}step3`]: 'Press ▶ to run it. When it shows the number of warmer days, 3, you have done it.',
    [`${PREV}debug1`]:
        'A day with the same temperature (19 degrees on 2 days) is not warmer. Check that the sign is >.',
    [`${PREV}debug2`]: 'Check that 表示する(kaisu) is outside the loop (not indented).',
    [`${PREV}quiz.question`]: 'In this program, why does i start at 2, not 1?',
    [`${PREV}quiz.choice1`]: 'Because the temperature of day 1 is not used',
    [`${PREV}quiz.choice2`]: 'Because starting at 2 ends sooner',
    [`${PREV}quiz.choice3`]: 'Because with i = 1, Kion[i - 1] is Kion[0], which is outside the array',
    [`${PREV}quiz.explanation`]:
        'Indexes start at 1, so there is no Kion[0]. Day 1 is used as Kion[i - 1] when comparing with day 2.',
};
