// 高校の情報Ⅰのコース H9「甲子園の AI をつくろう」（高 1・#3688・EPIC #3617）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// プログラムは共通テスト用プログラム表記（日本語モードの標準の形）で書く。甲子園の命令の日本語は docs/dncl/koshien.md。
// 行は日本語タブの行番号（(01) が「ゲームに接続する」の行）で指す。共通テストの問題は写さない（#3617 の Q6）。
// 日本語のコースは日本語タブの無い表示の言葉ではレッスン表に出さないが、文言は 3 つの言葉にそろえる。

const C = 'gui.lessons.challenge.';
const GOAL = `${C}info1-h9-l1-goal.`;
const ITEMS = `${C}info1-h9-l1-items.`;
const AVOID = `${C}info1-h9-l1-avoid.`;
const FUNC = `${C}info1-h9-l1-function.`;

export const ja = {
    'gui.lessons.course.info1-h9-koshien-ai.name': '甲子園の AI をつくろう',
    'gui.lessons.course.info1-h9-koshien-ai.description':
        'スモウルビー甲子園の AI を日本語タブで書いて、練習ゲームで動かすよ。ゴールへ進み、アイテムを取り、減点のマスをよける作戦を作ろう。',
    'gui.lessons.lesson.info1-h9-l1.name': '甲子園の AI をつくろう',

    [`${GOAL}name`]: 'ゴールへ進もう',
    [`${GOAL}task`]:
        'ゴールまでの最短経路を計算しているのに、AI がその場から動かないよ。\n次のマスへ移動するように直して、ゴールに着こう',
    [`${GOAL}step1`]:
        '(04) の行で、ゴールまでの最短経路を配列 経路 に入れるよ。添字は 0 から始まるので、経路[0] はいまいるマス、経路[1] が次のマスだよ。',
    [`${GOAL}step2`]: '(05) の行の 経路[0] を 経路[1] に書きかえよう。',
    [`${GOAL}step3`]:
        'ツールバーの ▶ を押そう。練習ゲームのパネルで、AI が 1 ターンに 1 マスずつゴールへ進むよ。ゴールに着いたらできた。',
    [`${GOAL}debug1`]: '(05) の行が 移動する(経路[1]) になっているか見よう。',
    [`${GOAL}debug2`]:
        '50 ターンたってもゴールに着かないと、ゲームが終わるよ。終わったあとも繰り返しが続くので、ログに赤い行が出る。直してから、もう一度 ▶ を押そう。',
    [`${GOAL}quiz.question`]: '経路 が ["15:15", "15:14", "14:14"] のとき、経路[2] はどのマス？',
    [`${GOAL}quiz.choice1`]: '"15:14"',
    [`${GOAL}quiz.choice2`]: '"14:14"',
    [`${GOAL}quiz.choice3`]: '"15:15"',
    [`${GOAL}quiz.explanation`]:
        '添字は 0 から始まるので、経路[0] が "15:15"、経路[1] が "15:14"、経路[2] が "14:14"。移動する で進めるのは隣の 1 マスだけなので、毎ターン 経路[1] へ移動する。',

    [`${ITEMS}name`]: 'アイテムを取ろう',
    [`${ITEMS}task`]:
        'いまの AI は、まっすぐゴールへ進むだけだよ。\nまわりに点数の増えるアイテムがあれば、先にそれを取りに行くようにしよう',
    [`${ITEMS}step1`]:
        '(04) の行の 経路 = ゴールまでの最短経路() の前に、アイテムの一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "abcde") を書こう。自分のまわり 5 マス四方の、点数の増えるアイテム（a〜e）の座標が入るよ。',
    [`${ITEMS}step2`]:
        '「もし 要素数(アイテムの一覧) > 0 ならば:」で分けよう。アイテムがあれば 経路 = 最短経路(自分の座標(), アイテムの一覧[0], []) で 0 番目のアイテムへ、「そうでなければ:」ゴールへ進むよ。',
    [`${ITEMS}step3`]: '▶ を押そう。和菓子（b）を取ってからゴールに着いたらできた。',
    [`${ITEMS}debug1`]:
        '経路 = の 2 つの行が、もし・そうでなければ の中（さらに字下げした行）にあるか見よう。移動する(経路[1]) は もし の外に置こう。',
    [`${ITEMS}debug2`]:
        '"abcde" は点数の増えるアイテムの記号だよ。大文字の "ABCD" は点数の減るアイテムなので、まちがえないようにしよう。',
    [`${ITEMS}quiz.question`]: 'アイテムの一覧 が空（要素数が 0）のとき、この AI はどこへ進む？',
    [`${ITEMS}quiz.choice1`]: 'アイテムの一覧[0] のマス',
    [`${ITEMS}quiz.choice2`]: 'どこへも進まない',
    [`${ITEMS}quiz.choice3`]: 'ゴール',
    [`${ITEMS}quiz.explanation`]:
        '要素数(アイテムの一覧) > 0 が成り立たないので、そうでなければ の中の ゴールまでの最短経路() で、ゴールへ進む。',

    [`${AVOID}name`]: '減点のマスをよけよう',
    [`${AVOID}task`]:
        'アイテムを取りに行くとちゅうで、爆弾（D）をふんで点数が減ってしまったよ。\n点数の減るアイテムのマスを通らない経路にして、ゴールしよう',
    [`${AVOID}step1`]:
        '(04) の行に、避ける座標の一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "ABCD") を書こう。点数の減るアイテム（A〜D）の座標が入るよ。',
    [`${AVOID}step2`]:
        '最短経路 の 3 つ目は、通らない座標の一覧だよ。(07) の [] を 避ける座標の一覧 にし、そうでなければ の中も 経路 = 最短経路(自分の座標(), ゴールの座標(), 避ける座標の一覧) にしよう。',
    [`${AVOID}step3`]: '▶ を押そう。爆弾をよけて、和菓子（b）を取ってゴールに着いたらできた。',
    [`${AVOID}debug1`]: '避ける座標の一覧 = の行は、最短経路 を計算する行より前（上）に置こう。',
    [`${AVOID}debug2`]: 'もし と そうでなければ の両方の 最短経路 に、避ける座標の一覧 を渡しているか見よう。',
    [`${AVOID}quiz.question`]:
        '最短経路(自分の座標(), ゴールの座標(), 避ける座標の一覧) で、避ける座標の一覧 のマスはどうなる？',
    [`${AVOID}quiz.choice1`]: 'そのマスを通らない経路になる',
    [`${AVOID}quiz.choice2`]: 'そのマスを必ず通る経路になる',
    [`${AVOID}quiz.choice3`]: 'そのマスのアイテムが消える',
    [`${AVOID}quiz.explanation`]:
        '3 つ目に渡した座標は通らずに、いちばん短い経路を計算する。遠回りになることもある。',

    [`${FUNC}name`]: '作戦を関数に分けよう',
    [`${FUNC}task`]:
        '行き先を決めるところを、関数 行き先を決める に分けよう。\nマップは「くら」に変わるよ。ちがうマップでも、減点のマスをよけてアイテムを 2 つ以上取り、ゴールできるか確かめよう',
    [`${FUNC}step1`]:
        '繰り返しの中の、避ける座標の一覧 = から そうでなければ の中の 経路 = までを、行き先を決める() の 1 行にしよう。',
    [`${FUNC}step2`]:
        'いちばん下に「関数 行き先を決める():」と書き、続く行に、とり出した行を字下げして書こう。経路 はスプライトの配列なので、関数の中で入れた経路を、呼んだ側で使えるよ。',
    [`${FUNC}step3`]: '▶ を押そう。くらのマップで、アイテムを 2 つ以上取ってゴールに着いたらできた。',
    [`${FUNC}debug1`]: '関数 行き先を決める(): の行は字下げせず、その中の行だけを字下げしよう。',
    [`${FUNC}debug2`]: '繰り返しの中で 行き先を決める() を呼んでから、移動する(経路[1]) を書こう。',
    [`${FUNC}quiz.question`]: '作戦を関数に分けると、何がよくなる？',
    [`${FUNC}quiz.choice1`]: 'AI が 1 ターンに 2 マス進めるようになる',
    [`${FUNC}quiz.choice2`]: '繰り返しの中が短くなり、作戦だけを取りかえて試しやすくなる',
    [`${FUNC}quiz.choice3`]: 'どのマップでも、必ず最高点になる',
    [`${FUNC}quiz.explanation`]:
        '関数に分けても、動きは同じ。繰り返しの中は「調べる → 行き先を決める → 動く」と読みやすくなり、関数の中だけを直して作戦を比べられる。',
};

export const jaHira = {
    'gui.lessons.course.info1-h9-koshien-ai.name': 'こうしえんの AI を つくろう',
    'gui.lessons.course.info1-h9-koshien-ai.description':
        'スモウルビーこうしえんの AI を にほんごタブで かいて、れんしゅうゲームで うごかすよ。ゴールへ すすみ、アイテムを とり、げんてんの マスを よける さくせんを つくろう。',
    'gui.lessons.lesson.info1-h9-l1.name': 'こうしえんの AI を つくろう',

    [`${GOAL}name`]: 'ゴールへ すすもう',
    [`${GOAL}task`]:
        'ゴールまでの さいたんけいろを けいさん しているのに、AI が その ばから うごかないよ。\nつぎの マスへ いどう するように なおして、ゴールに つこう',
    [`${GOAL}step1`]:
        '(04) の ぎょうで、ゴールまでの さいたんけいろを はいれつ 経路 に いれるよ。そえじは 0 から はじまるので、経路[0] は いま いる マス、経路[1] が つぎの マスだよ。',
    [`${GOAL}step2`]: '(05) の ぎょうの 経路[0] を 経路[1] に かきかえよう。',
    [`${GOAL}step3`]:
        'ツールバーの ▶ を おそう。れんしゅうゲームの パネルで、AI が 1 ターンに 1 マスずつ ゴールへ すすむよ。ゴールに ついたら できた。',
    [`${GOAL}debug1`]: '(05) の ぎょうが 移動する(経路[1]) に なっているか みよう。',
    [`${GOAL}debug2`]:
        '50 ターン たっても ゴールに つかないと、ゲームが おわるよ。おわった あとも くりかえしが つづくので、ログに あかい ぎょうが でる。なおしてから、もう いちど ▶ を おそう。',
    [`${GOAL}quiz.question`]: 'けいろ が ["15:15", "15:14", "14:14"] の とき、けいろ[2] は どの マス？',
    [`${GOAL}quiz.choice1`]: '"15:14"',
    [`${GOAL}quiz.choice2`]: '"14:14"',
    [`${GOAL}quiz.choice3`]: '"15:15"',
    [`${GOAL}quiz.explanation`]:
        'そえじは 0 から はじまるので、けいろ[0] が "15:15"、けいろ[1] が "15:14"、けいろ[2] が "14:14"。いどうする で すすめるのは となりの 1 マス だけ なので、まいターン けいろ[1] へ いどうする。',

    [`${ITEMS}name`]: 'アイテムを とろう',
    [`${ITEMS}task`]:
        'いまの AI は、まっすぐ ゴールへ すすむ だけだよ。\nまわりに てんすうの ふえる アイテムが あれば、さきに それを とりに いくように しよう',
    [`${ITEMS}step1`]:
        '(04) の ぎょうの 経路 = ゴールまでの最短経路() の まえに、アイテムの一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "abcde") を かこう。じぶんの まわり 5 マス しほうの、てんすうの ふえる アイテム（a〜e）の ざひょうが はいるよ。',
    [`${ITEMS}step2`]:
        '「もし 要素数(アイテムの一覧) > 0 ならば:」で わけよう。アイテムが あれば 経路 = 最短経路(自分の座標(), アイテムの一覧[0], []) で 0 ばんめの アイテムへ、「そうでなければ:」ゴールへ すすむよ。',
    [`${ITEMS}step3`]: '▶ を おそう。わがし（b）を とってから ゴールに ついたら できた。',
    [`${ITEMS}debug1`]:
        '経路 = の 2 つの ぎょうが、もし・そうでなければ の なか（さらに じさげした ぎょう）に あるか みよう。移動する(経路[1]) は もし の そとに おこう。',
    [`${ITEMS}debug2`]:
        '"abcde" は てんすうの ふえる アイテムの きごうだよ。おおもじの "ABCD" は てんすうの へる アイテムなので、まちがえないように しよう。',
    [`${ITEMS}quiz.question`]: 'アイテムの いちらんが から（ようそすうが 0）の とき、この AI は どこへ すすむ？',
    [`${ITEMS}quiz.choice1`]: 'いちらんの 0 ばんめの マス',
    [`${ITEMS}quiz.choice2`]: 'どこへも すすまない',
    [`${ITEMS}quiz.choice3`]: 'ゴール',
    [`${ITEMS}quiz.explanation`]:
        '「ようそすうが 0 より おおきい」が なりたたないので、そうでなければ の なかの、ゴールまでの さいたんけいろで ゴールへ すすむ。',

    [`${AVOID}name`]: 'げんてんの マスを よけよう',
    [`${AVOID}task`]:
        'アイテムを とりに いく とちゅうで、ばくだん（D）を ふんで てんすうが へって しまったよ。\nてんすうの へる アイテムの マスを とおらない けいろに して、ゴールしよう',
    [`${AVOID}step1`]:
        '(04) の ぎょうに、避ける座標の一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "ABCD") を かこう。てんすうの へる アイテム（A〜D）の ざひょうが はいるよ。',
    [`${AVOID}step2`]:
        '最短経路 の 3 つめは、とおらない ざひょうの いちらんだよ。(07) の [] を 避ける座標の一覧 に し、そうでなければ の なかも 経路 = 最短経路(自分の座標(), ゴールの座標(), 避ける座標の一覧) に しよう。',
    [`${AVOID}step3`]: '▶ を おそう。ばくだんを よけて、わがし（b）を とって ゴールに ついたら できた。',
    [`${AVOID}debug1`]:
        '避ける座標の一覧 = の ぎょうは、最短経路 を けいさん する ぎょうより まえ（うえ）に おこう。',
    [`${AVOID}debug2`]:
        'もし と そうでなければ の りょうほうの 最短経路 に、避ける座標の一覧 を わたしているか みよう。',
    [`${AVOID}quiz.question`]:
        'さいたんけいろの 3 つめに、よける ざひょうの いちらんを わたすと、その マスは どうなる？',
    [`${AVOID}quiz.choice1`]: 'その マスを とおらない けいろに なる',
    [`${AVOID}quiz.choice2`]: 'その マスを かならず とおる けいろに なる',
    [`${AVOID}quiz.choice3`]: 'その マスの アイテムが きえる',
    [`${AVOID}quiz.explanation`]:
        '3 つめに わたした ざひょうは とおらずに、いちばん みじかい けいろを けいさん する。とおまわりに なる ことも ある。',

    [`${FUNC}name`]: 'さくせんを かんすうに わけよう',
    [`${FUNC}task`]:
        'いきさきを きめる ところを、関数 行き先を決める に わけよう。\nマップは「くら」に かわるよ。ちがう マップでも、げんてんの マスを よけて アイテムを 2 つ いじょう とり、ゴール できるか たしかめよう',
    [`${FUNC}step1`]:
        'くりかえしの なかの、避ける座標の一覧 = から そうでなければ の なかの 経路 = までを、行き先を決める() の 1 ぎょうに しよう。',
    [`${FUNC}step2`]:
        'いちばん したに「関数 行き先を決める():」と かき、つづく ぎょうに、とりだした ぎょうを じさげして かこう。経路 は スプライトの はいれつ なので、かんすうの なかで いれた けいろを、よんだ がわで つかえるよ。',
    [`${FUNC}step3`]: '▶ を おそう。くらの マップで、アイテムを 2 つ いじょう とって ゴールに ついたら できた。',
    [`${FUNC}debug1`]: '関数 行き先を決める(): の ぎょうは じさげせず、その なかの ぎょう だけを じさげしよう。',
    [`${FUNC}debug2`]: 'くりかえしの なかで 行き先を決める() を よんでから、移動する(経路[1]) を かこう。',
    [`${FUNC}quiz.question`]: 'さくせんを かんすうに わけると、なにが よくなる？',
    [`${FUNC}quiz.choice1`]: 'AI が 1 ターンに 2 マス すすめるように なる',
    [`${FUNC}quiz.choice2`]: 'くりかえしの なかが みじかく なり、さくせん だけを とりかえて ためしやすく なる',
    [`${FUNC}quiz.choice3`]: 'どの マップでも、かならず さいこうてんに なる',
    [`${FUNC}quiz.explanation`]:
        'かんすうに わけても、うごきは おなじ。くりかえしの なかは「しらべる → いきさきを きめる → うごく」と よみやすく なり、かんすうの なか だけを なおして さくせんを くらべられる。',
};

export const en = {
    'gui.lessons.course.info1-h9-koshien-ai.name': 'Make an AI for the Smalruby Koshien',
    'gui.lessons.course.info1-h9-koshien-ai.description':
        'Write an AI for the Smalruby Koshien in the Japanese tab and run it in the practice game. Make a strategy that goes to the goal, picks up items and avoids the penalty cells.',
    'gui.lessons.lesson.info1-h9-l1.name': 'Make an AI for the Koshien',

    [`${GOAL}name`]: 'Go to the goal',
    [`${GOAL}task`]:
        'The AI computes the shortest route to the goal, but it does not move from where it is.\nFix it so that it moves to the next cell, and reach the goal',
    [`${GOAL}step1`]:
        'Line (04) puts the shortest route to the goal in the array 経路. The index starts from 0, so 経路[0] is the cell you are on and 経路[1] is the next cell.',
    [`${GOAL}step2`]: 'Change 経路[0] on line (05) to 経路[1].',
    [`${GOAL}step3`]:
        'Press ▶ on the toolbar. In the practice game panel, the AI goes one cell a turn toward the goal. Reaching the goal completes the challenge.',
    [`${GOAL}debug1`]: 'Check that line (05) is 移動する(経路[1]).',
    [`${GOAL}debug2`]:
        'If the AI does not reach the goal in 50 turns, the game ends. The loop goes on after that, so red lines appear in the log. Fix the program and press ▶ again.',
    [`${GOAL}quiz.question`]: 'When 経路 is ["15:15", "15:14", "14:14"], which cell is 経路[2]?',
    [`${GOAL}quiz.choice1`]: '"15:14"',
    [`${GOAL}quiz.choice2`]: '"14:14"',
    [`${GOAL}quiz.choice3`]: '"15:15"',
    [`${GOAL}quiz.explanation`]:
        'The index starts from 0, so 経路[0] is "15:15", 経路[1] is "15:14" and 経路[2] is "14:14". 移動する moves only to a next cell, so the AI moves to 経路[1] every turn.',

    [`${ITEMS}name`]: 'Pick up items',
    [`${ITEMS}task`]:
        'The AI now just goes straight to the goal.\nIf there is an item that adds points nearby, make it go and get the item first',
    [`${ITEMS}step1`]:
        'Before 経路 = ゴールまでの最短経路() on line (04), write アイテムの一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "abcde"). It gets the cells of the items that add points (a to e) in the 5 by 5 cells around you.',
    [`${ITEMS}step2`]:
        'Branch with "もし 要素数(アイテムの一覧) > 0 ならば:". If there are items, go to item 0 with 経路 = 最短経路(自分の座標(), アイテムの一覧[0], []), and "そうでなければ:" go to the goal.',
    [`${ITEMS}step3`]: 'Press ▶. Reaching the goal after picking up the sweets (b) completes the challenge.',
    [`${ITEMS}debug1`]:
        'Check that the two 経路 = lines are inside もし and そうでなければ (indented one more step). Keep 移動する(経路[1]) outside the もし.',
    [`${ITEMS}debug2`]:
        '"abcde" are the marks of the items that add points. The capital "ABCD" are the items that take points, so do not mix them up.',
    [`${ITEMS}quiz.question`]: 'When アイテムの一覧 is empty (0 elements), where does this AI go?',
    [`${ITEMS}quiz.choice1`]: 'The cell of アイテムの一覧[0]',
    [`${ITEMS}quiz.choice2`]: 'Nowhere',
    [`${ITEMS}quiz.choice3`]: 'The goal',
    [`${ITEMS}quiz.explanation`]:
        '要素数(アイテムの一覧) > 0 is false, so ゴールまでの最短経路() inside そうでなければ takes it to the goal.',

    [`${AVOID}name`]: 'Avoid the penalty cells',
    [`${AVOID}task`]:
        'On the way to an item, the AI stepped on a bomb (D) and lost points.\nMake a route that does not go through the cells of the items that take points, and reach the goal',
    [`${AVOID}step1`]:
        'On line (04), write 避ける座標の一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "ABCD"). It gets the cells of the items that take points (A to D).',
    [`${AVOID}step2`]:
        'The third argument of 最短経路 is the list of cells not to go through. Change [] on line (07) to 避ける座標の一覧, and change the one in そうでなければ to 経路 = 最短経路(自分の座標(), ゴールの座標(), 避ける座標の一覧).',
    [`${AVOID}step3`]: 'Press ▶. Reaching the goal with the sweets (b) and without the bomb completes the challenge.',
    [`${AVOID}debug1`]: 'Put the 避ける座標の一覧 = line before (above) the lines that compute 最短経路.',
    [`${AVOID}debug2`]: 'Check that you pass 避ける座標の一覧 to 最短経路 in both もし and そうでなければ.',
    [`${AVOID}quiz.question`]:
        'In 最短経路(自分の座標(), ゴールの座標(), 避ける座標の一覧), what happens to the cells in 避ける座標の一覧?',
    [`${AVOID}quiz.choice1`]: 'The route does not go through them',
    [`${AVOID}quiz.choice2`]: 'The route always goes through them',
    [`${AVOID}quiz.choice3`]: 'The items on them disappear',
    [`${AVOID}quiz.explanation`]:
        'It computes the shortest route without going through the cells given third. The route may become longer.',

    [`${FUNC}name`]: 'Split the strategy into a function',
    [`${FUNC}task`]:
        'Move the part that decides where to go into the function 行き先を決める.\nThe map changes to "vault". Check that on another map, too, the AI avoids the penalty cells, picks up 2 or more items and reaches the goal',
    [`${FUNC}step1`]:
        'In the loop, replace the lines from 避ける座標の一覧 = to the 経路 = in そうでなければ with the one line 行き先を決める().',
    [`${FUNC}step2`]:
        'At the bottom, write "関数 行き先を決める():" and put the lines you took out below it, indented. 経路 is an array of the sprite, so the route set in the function can be used by the caller.',
    [`${FUNC}step3`]: 'Press ▶. Reaching the goal with 2 or more items on the vault map completes the challenge.',
    [`${FUNC}debug1`]: 'Do not indent the line 関数 行き先を決める():. Indent only the lines inside it.',
    [`${FUNC}debug2`]: 'In the loop, call 行き先を決める() and then write 移動する(経路[1]).',
    [`${FUNC}quiz.question`]: 'What gets better when you split the strategy into a function?',
    [`${FUNC}quiz.choice1`]: 'The AI can go 2 cells a turn',
    [`${FUNC}quiz.choice2`]:
        'The loop gets shorter, and it is easier to try another strategy by changing only the function',
    [`${FUNC}quiz.choice3`]: 'It always gets the best score on every map',
    [`${FUNC}quiz.explanation`]:
        'The moves are the same with a function. The loop reads "look → decide where to go → move", and you can compare strategies by changing only the function.',
};
