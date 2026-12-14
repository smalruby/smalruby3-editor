// 高校の情報Ⅰのコース（高 1・EPIC #3617）の文言。H0「日本語タブをたんけんしよう」（#3679）・H5「乱数でシミュレーションしよう」（#3684）。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 日本語タブの中の部分は、ルビータブと同じくエディタ・ツールバー・▶・「命令一覧」のスイッチと呼ぶ。
// プログラムは共通テスト用プログラム表記（日本語モードの標準の形）で書く。共通テストの問題は写さない（#3617 の Q6）。
// 日本語のコースは日本語タブの無い表示の言葉ではレッスン表に出さないが、文言は 3 つの言葉にそろえる。

const C = 'gui.lessons.challenge.';
const R = `${C}info1-h0-l0-readiness.`;

export const ja = {
    'gui.lessons.course.info1-h0-japanese-tab.name': '日本語タブをたんけんしよう',
    'gui.lessons.course.info1-h0-japanese-tab.description':
        '共通テストと同じ書き方（共通テスト用プログラム表記）で、日本語タブにプログラムを書いて動かすよ。',
    'gui.lessons.lesson.info1-h0-l0.name': '始める前に',
    'gui.lessons.lesson.info1-h0-l1.name': '日本語タブをたんけんしよう',

    [`${C}info1-h0-l0-readiness.name`]: 'じゅんびチェック',
    [`${C}info1-h0-l0-readiness.task`]:
        '中学校までにブロックで学んだこと（順に動く・くり返し・もし・変数）を、4 問で確かめよう。\nまちがえた問いは、ブロックのチャレンジを「おすすめ」に出すよ。初めての人は、そこから始めよう',
    [`${R}blocks-l1-click-say.question`]: 'ネコを押すと、どうなる？',
    [`${R}blocks-l1-click-say.choice1`]: '「こんにちは」と言ってから、「またね」と言う',
    [`${R}blocks-l1-click-say.choice2`]: '「こんにちは」と「またね」を同時に言う',
    [`${R}blocks-l1-click-say.choice3`]: '「またね」だけを言う',
    [`${R}blocks-l1-click-say.explanation`]:
        'ブロックは上から順に 1 つずつ動くよ。「こんにちは」を 2 秒言いおわってから、「またね」を言う。',
    [`${R}blocks-l1-repeat.question`]: '緑の旗を押すと、ネコは全部で何歩動く？',
    [`${R}blocks-l1-repeat.choice1`]: '10 歩',
    [`${R}blocks-l1-repeat.choice2`]: '100 歩',
    [`${R}blocks-l1-repeat.choice3`]: '20 歩',
    [`${R}blocks-l1-repeat.explanation`]: '「10 歩動かす」を 10 回くり返すので、10 × 10 = 100 歩動く。',
    [`${R}blocks-l1-if.question`]: 'ネコが端にふれていないときに緑の旗を押すと、どうなる？',
    [`${R}blocks-l1-if.choice1`]: '「はしだ！」と言う',
    [`${R}blocks-l1-if.choice2`]: '端まで動いてから「はしだ！」と言う',
    [`${R}blocks-l1-if.choice3`]: '何も言わない',
    [`${R}blocks-l1-if.explanation`]:
        '「もし」の中は、条件（端にふれた）に合うときだけ動く。合わないときは、中のブロックをとばす。',
    [`${R}blocks-l1-count.question`]: '緑の旗を押してから、ネコを 3 回押した。最後にネコは何と言う？',
    [`${R}blocks-l1-count.choice1`]: '1 と言う',
    [`${R}blocks-l1-count.choice2`]: '3 と言う',
    [`${R}blocks-l1-count.choice3`]: '0 と言う',
    [`${R}blocks-l1-count.explanation`]:
        '旗で「回数」を 0 にし、押すたびに 1 ずつふやす。3 回押すと 0 → 1 → 2 → 3 になる。',

    [`${C}info1-h0-l1-open.name`]: '日本語タブをひらこう',
    [`${C}info1-h0-l1-open.task`]:
        'コードタブのブロックが、日本語タブでは日本語の文で書かれているよ。\n日本語タブを開いてブロックと見比べ、緑の旗で動かそう',
    [`${C}info1-h0-l1-open.step1`]: '日本語タブ（上の「日本語」と書いてあるところ）を押そう。',
    [`${C}info1-h0-l1-open.step2`]:
        'コードタブのブロックは、日本語タブでは 表示する("こんにちは") になっているよ。共通テストの問題と同じ書き方だよ。ブロックと見比べよう。',
    [`${C}info1-h0-l1-open.step3`]:
        '日本語タブのまま、緑の旗を押そう。右のコンソールに「こんにちは」と表示されるよ。',
    [`${C}info1-h0-l1-open.debug1`]: '日本語タブを開いたまま、緑の旗を押したか見よう。',
    [`${C}info1-h0-l1-open.quiz.question`]: '表示する("こんにちは") を動かすと、「こんにちは」はどこに出る？',
    [`${C}info1-h0-l1-open.quiz.choice1`]: 'ネコの吹き出し',
    [`${C}info1-h0-l1-open.quiz.choice2`]: '右のコンソール',
    [`${C}info1-h0-l1-open.quiz.choice3`]: 'どこにも出ない',
    [`${C}info1-h0-l1-open.quiz.explanation`]:
        '「表示する」は、コンソールに 1 行ずつ表示する命令。ネコに言わせる「言う」とは別の命令だよ。',

    [`${C}info1-h0-l1-run.name`]: '▶ で動かそう',
    [`${C}info1-h0-l1-run.task`]: 'エディタの上のツールバーの ▶ を押して、3 行のプログラムを動かそう',
    [`${C}info1-h0-l1-run.step1`]:
        '3 行のプログラムだよ。プログラムは (01) の行から順に 1 行ずつ動くよ。どの順に表示されるか考えよう。',
    [`${C}info1-h0-l1-run.step2`]:
        'ツールバーの ▶ を押そう。コンソールに「おはよう」「こんにちは」「こんばんは」の順に表示されるよ。緑の旗を押しても同じだよ。',
    [`${C}info1-h0-l1-run.debug1`]: '日本語タブを開いてから、ツールバーの ▶ を押そう。',
    [`${C}info1-h0-l1-run.quiz.question`]: 'このプログラムで、2 番目に表示されるのはどれ？',
    [`${C}info1-h0-l1-run.quiz.choice1`]: 'こんにちは',
    [`${C}info1-h0-l1-run.quiz.choice2`]: 'おはよう',
    [`${C}info1-h0-l1-run.quiz.choice3`]: 'こんばんは',
    [`${C}info1-h0-l1-run.quiz.explanation`]:
        'プログラムは上の行から順に動く（順次）。(01) の「おはよう」、(02) の「こんにちは」、(03) の「こんばんは」の順。',

    [`${C}info1-h0-l1-edit.name`]: '書きかえよう',
    [`${C}info1-h0-l1-edit.task`]: '「こんにちは」を、ほかのことばに書きかえて動かそう',
    [`${C}info1-h0-l1-edit.step1`]:
        '" " の中の「こんにちは」を、好きなことばに書きかえよう。" " はそのまま残してね。',
    [`${C}info1-h0-l1-edit.step2`]: 'ツールバーの ▶ を押して、書きかえたことばが表示されるか見よう。',
    [`${C}info1-h0-l1-edit.debug1`]: '文字は " " ではさむよ。" " を消していないか見よう。',
    [`${C}info1-h0-l1-edit.debug2`]: '書きかえたあと、▶ か緑の旗を押して動かしたか見よう。',
    [`${C}info1-h0-l1-edit.quiz.question`]: '表示する(1 + 2) を動かすと、何と表示される？',
    [`${C}info1-h0-l1-edit.quiz.choice1`]: '1 + 2',
    [`${C}info1-h0-l1-edit.quiz.choice2`]: '12',
    [`${C}info1-h0-l1-edit.quiz.choice3`]: '3',
    [`${C}info1-h0-l1-edit.quiz.explanation`]:
        '" " ではさんだものは文字のまま表示する。はさまない 1 + 2 は計算して、3 を表示する。',

    [`${C}info1-h0-l1-command-list.name`]: '命令一覧から入れよう',
    [`${C}info1-h0-l1-command-list.task`]:
        '命令一覧の「もし … ならば:」を使って、tensu が 60 以上なら「合格」と表示しよう',
    [`${C}info1-h0-l1-command-list.step1`]:
        'エディタの左が命令一覧だよ（出ていなければ、ツールバーの「命令一覧」を押そう）。命令を押すと、エディタに入るよ。(02) の行の終わりで改行し、命令一覧の「もし … ならば:」を入れよう。条件を tensu >= 60 にして、中に 表示する("合格") を書こう。中の行は字下げするよ。',
    [`${C}info1-h0-l1-command-list.step2`]: 'ツールバーの ▶ を押して、「合格」と表示されるか見よう。',
    [`${C}info1-h0-l1-command-list.debug1`]:
        '「もし … ならば:」の行の終わりの「:」と、中の行の字下げ（空白）があるか見よう。',
    [`${C}info1-h0-l1-command-list.debug2`]: '「合格」は " " ではさもう。',
    [`${C}info1-h0-l1-command-list.quiz.question`]: 'tensu = 50 にして動かすと、どうなる？',
    [`${C}info1-h0-l1-command-list.quiz.choice1`]: '50 と「合格」を表示する',
    [`${C}info1-h0-l1-command-list.quiz.choice2`]: '50 だけを表示する',
    [`${C}info1-h0-l1-command-list.quiz.choice3`]: '何も表示しない',
    [`${C}info1-h0-l1-command-list.quiz.explanation`]:
        '表示する(tensu) は「もし」の外なので、いつも動く。50 >= 60 は成り立たないので、「もし」の中はとばす。',

    [`${C}info1-h0-l1-loop.name`]: '行番号で読もう',
    [`${C}info1-h0-l1-loop.task`]:
        'このプログラムは 1 から 5 までの数を表示するよ。行番号を見ながら読み、1 から 10 まで表示するように書きかえよう',
    [`${C}info1-h0-l1-loop.step1`]:
        '(01) の行は「i を 1 から 5 まで 1 ずつ増やしながら」、字下げした (02) の行をくり返すよ。5 を 10 に書きかえよう。',
    [`${C}info1-h0-l1-loop.step2`]:
        'ツールバーの ▶ を押して、10 まで表示されるか見よう。動かすと、行番号と罫線で読む形になるよ。',
    [`${C}info1-h0-l1-loop.debug1`]: '(01) の行の「5 まで」を「10 まで」にしたか見よう。',
    [`${C}info1-h0-l1-loop.debug2`]: '(02) の行の字下げ（空白）を消すと、くり返しの外になるよ。',
    [`${C}info1-h0-l1-loop.quiz.question`]:
        '「i を 1 から 10 まで 2 ずつ増やしながら繰り返す:」にすると、最後に表示される数は？',
    [`${C}info1-h0-l1-loop.quiz.choice1`]: '10',
    [`${C}info1-h0-l1-loop.quiz.choice2`]: '11',
    [`${C}info1-h0-l1-loop.quiz.choice3`]: '9',
    [`${C}info1-h0-l1-loop.quiz.explanation`]:
        'i は 1, 3, 5, 7, 9 と増える。次の 11 は 10 より大きいので、くり返しをおわる。最後は 9。',

    // H5「乱数でシミュレーションしよう」（#3684）
    'gui.lessons.course.info1-h5-random-simulation.name': '乱数でシミュレーションしよう',
    'gui.lessons.course.info1-h5-random-simulation.description':
        '乱数で、サイコロやレジの行列のように起こることをまねる（シミュレーション）よ。回数や値を変えて、結果を比べよう。',
    'gui.lessons.lesson.info1-h5-l1.name': '乱数でシミュレーションしよう',

    [`${C}info1-h5-l1-dice.name`]: 'サイコロをふろう',
    [`${C}info1-h5-l1-dice.task`]: '乱数(6) は 0 から 5 までの整数の乱数だよ。1 から 6 の目が出るサイコロにしよう',
    [`${C}info1-h5-l1-dice.step1`]: '乱数(6) のうしろに + 1 を書こう。0〜5 に 1 を足すと、1〜6 になるよ。',
    [`${C}info1-h5-l1-dice.step2`]:
        'ツールバーの ▶ を何回か押して、1 から 6 の目が出るか見よう。押すたびに変わるよ。',
    [`${C}info1-h5-l1-dice.debug1`]: '+ 1 は 乱数(6) の ( ) の外に書くよ。乱数(6 + 1) にすると 0〜6 になるよ。',
    [`${C}info1-h5-l1-dice.debug2`]: '書きかえたあと、▶ か緑の旗を押して動かしたか見よう。',
    [`${C}info1-h5-l1-dice.quiz.question`]: '乱数(10) + 1 で出る数の範囲は？',
    [`${C}info1-h5-l1-dice.quiz.choice1`]: '0 から 10',
    [`${C}info1-h5-l1-dice.quiz.choice2`]: '1 から 11',
    [`${C}info1-h5-l1-dice.quiz.choice3`]: '1 から 10',
    [`${C}info1-h5-l1-dice.quiz.explanation`]: '乱数(10) は 0 から 9 までの整数。1 を足すと、1 から 10 になる。',

    [`${C}info1-h5-l1-count.name`]: '度数を数えよう',
    [`${C}info1-h5-l1-count.task`]:
        'サイコロを kaisuu 回ふって、出た目の回数（度数）を配列 Kaisu に数えるよ。\n60 回を 600 回にふやして、度数がどう変わるか見よう',
    [`${C}info1-h5-l1-count.step1`]:
        '(05) の行で、出た目 me の番目の要素に 1 を足して数えるよ。添字は 0 から始まるので、Kaisu[0] が 1 の目、Kaisu[5] が 6 の目の度数だよ。',
    [`${C}info1-h5-l1-count.step2`]: '(01) の行の 60 を 600 に書きかえよう。',
    [`${C}info1-h5-l1-count.step3`]:
        'ツールバーの ▶ を押そう。60 回のときより、どの目の度数も 100 に近くなって、そろってくるよ。',
    [`${C}info1-h5-l1-count.debug1`]: '(01) の行が kaisuu = 600 になっているか見よう。',
    [`${C}info1-h5-l1-count.debug2`]: '60 回のときと 600 回のときを何回か動かして、度数のばらつきを比べよう。',
    [`${C}info1-h5-l1-count.quiz.question`]:
        'サイコロをふる回数をもっとふやすと、それぞれの目の度数の割合はどうなる？',
    [`${C}info1-h5-l1-count.quiz.choice1`]: 'どれか 1 つの目だけが多くなる',
    [`${C}info1-h5-l1-count.quiz.choice2`]: 'どの目も 6 分の 1 に近づく',
    [`${C}info1-h5-l1-count.quiz.choice3`]: '毎回まったく同じ度数になる',
    [`${C}info1-h5-l1-count.quiz.explanation`]:
        '回数をふやすほど、それぞれの目の割合は 6 分の 1（約 0.17）に近づく。乱数なので、度数は毎回少しずつちがう。',

    [`${C}info1-h5-l1-queue.name`]: 'レジの待ち行列',
    [`${C}info1-h5-l1-queue.task`]:
        'レジに並ぶ人を、1 分ずつ時間を進めてまねるプログラムだよ。\n来る人の確率 kuru を 4 にふやして、待つ人数の最大がどう変わるか比べよう',
    [`${C}info1-h5-l1-queue.step1`]:
        '(05) の行から、1 分ずつ 60 分をくり返すよ。1 分ごとに 10 分の kuru の確率で 1 人来て、並んでいれば 10 分の deru の確率で 1 人の会計が済むよ。saidai は待つ人数（matsu）の最大だよ。',
    [`${C}info1-h5-l1-queue.step2`]: '(01) の行の kuru = 3 を、会計の deru と同じ kuru = 4 に書きかえよう。',
    [`${C}info1-h5-l1-queue.step3`]:
        'ツールバーの ▶ を何回か押して、kuru = 3 のときと最大を比べよう。乱数なので、押すたびに結果が変わるよ。',
    [`${C}info1-h5-l1-queue.debug1`]: '(01) の行が kuru = 4 になっているか見よう。',
    [`${C}info1-h5-l1-queue.debug2`]: '1 回の結果だけで決めず、何回か動かして比べよう。',
    [`${C}info1-h5-l1-queue.quiz.question`]: '来る確率が、会計の済む確率と同じか大きいと、待つ人数はどうなりやすい？',
    [`${C}info1-h5-l1-queue.quiz.choice1`]: '時間がたつにつれて、ふえていきやすい',
    [`${C}info1-h5-l1-queue.quiz.choice2`]: 'いつも 0 人のまま',
    [`${C}info1-h5-l1-queue.quiz.choice3`]: '毎分きっかり 1 人ずつへる',
    [`${C}info1-h5-l1-queue.quiz.explanation`]:
        '来る人が済む人と同じか多いと、列がなかなかへらず、長くなりやすい。乱数なので、長さは毎回ちがう。',

    [`${C}info1-h5-l1-compare.name`]: '値を変えて比べよう',
    [`${C}info1-h5-l1-compare.task`]:
        'kuru を 1 から 5 まで変えながら同じ 60 分をまねて、kuru ごとの待つ人数の最大を表示しよう',
    [`${C}info1-h5-l1-compare.step1`]:
        '(01) の kuru = 3 を、吹き出しの (02) の行のように kuru を 1 から 5 まで増やすくり返しにして、60 分のくり返しを包もう。matsu と saidai は、kuru ごとに 0 にもどすよ。',
    [`${C}info1-h5-l1-compare.step2`]:
        'ツールバーの ▶ を押そう。kuru が大きいほど最大がふえるか、何回か動かして見よう。',
    [`${C}info1-h5-l1-compare.debug1`]:
        'matsu = 0 と saidai = 0 を kuru のくり返しの中に書いたか見よう。外にあると、前の kuru の値が残るよ。',
    [`${C}info1-h5-l1-compare.debug2`]:
        '表示する(kuru, ": ", saidai) は、60 分のくり返しの外で、kuru のくり返しの中に書くよ。',
    [`${C}info1-h5-l1-compare.quiz.question`]:
        '乱数を使うシミュレーションで、1 つの設定の結果を確かめるときによいのは？',
    [`${C}info1-h5-l1-compare.quiz.choice1`]: '1 回だけ動かして決める',
    [`${C}info1-h5-l1-compare.quiz.choice2`]: '何回も動かして、結果の傾向を見る',
    [`${C}info1-h5-l1-compare.quiz.choice3`]: '乱数をやめて、いつも同じ数にする',
    [`${C}info1-h5-l1-compare.quiz.explanation`]:
        '乱数の結果は毎回ばらつく。何回もくり返して、平均や傾向を見て比べる。',
};

export const jaHira = {
    'gui.lessons.course.info1-h0-japanese-tab.name': 'にほんごタブを たんけんしよう',
    'gui.lessons.course.info1-h0-japanese-tab.description':
        'きょうつうテストと おなじ かきかたで、にほんごタブに プログラムを かいて うごかすよ。',
    'gui.lessons.lesson.info1-h0-l0.name': 'はじめる まえに',
    'gui.lessons.lesson.info1-h0-l1.name': 'にほんごタブを たんけんしよう',

    [`${C}info1-h0-l0-readiness.name`]: 'じゅんびチェック',
    [`${C}info1-h0-l0-readiness.task`]:
        'ちゅうがっこうまでに ブロックで まなんだこと（じゅんに うごく・くりかえし・もし・へんすう）を、4 もんで たしかめよう。\nまちがえた といは、ブロックの チャレンジを「おすすめ」に だすよ。はじめての ひとは、そこから はじめよう',
    [`${R}blocks-l1-click-say.question`]: 'ネコを おすと、どうなる？',
    [`${R}blocks-l1-click-say.choice1`]: '「こんにちは」と いってから、「またね」と いう',
    [`${R}blocks-l1-click-say.choice2`]: '「こんにちは」と「またね」を どうじに いう',
    [`${R}blocks-l1-click-say.choice3`]: '「またね」だけを いう',
    [`${R}blocks-l1-click-say.explanation`]:
        'ブロックは うえから じゅんに 1 つずつ うごくよ。「こんにちは」を 2 びょう いいおわってから、「またね」を いう。',
    [`${R}blocks-l1-repeat.question`]: 'みどりのはたを おすと、ネコは ぜんぶで なんぽ うごく？',
    [`${R}blocks-l1-repeat.choice1`]: '10 ぽ',
    [`${R}blocks-l1-repeat.choice2`]: '100 ぽ',
    [`${R}blocks-l1-repeat.choice3`]: '20 ぽ',
    [`${R}blocks-l1-repeat.explanation`]: '「10 ほ うごかす」を 10 かい くりかえすので、10 × 10 = 100 ぽ うごく。',
    [`${R}blocks-l1-if.question`]: 'ネコが はしに ふれていない ときに みどりのはたを おすと、どうなる？',
    [`${R}blocks-l1-if.choice1`]: '「はしだ！」と いう',
    [`${R}blocks-l1-if.choice2`]: 'はしまで うごいてから「はしだ！」と いう',
    [`${R}blocks-l1-if.choice3`]: 'なにも いわない',
    [`${R}blocks-l1-if.explanation`]:
        '「もし」の なかは、じょうけん（はしに ふれた）に あう ときだけ うごく。あわない ときは、なかの ブロックを とばす。',
    [`${R}blocks-l1-count.question`]:
        'みどりのはたを おしてから、ネコを 3 かい おした。さいごに ネコは なんと いう？',
    [`${R}blocks-l1-count.choice1`]: '1 と いう',
    [`${R}blocks-l1-count.choice2`]: '3 と いう',
    [`${R}blocks-l1-count.choice3`]: '0 と いう',
    [`${R}blocks-l1-count.explanation`]:
        'はたで「かいすう」を 0 にし、おす たびに 1 ずつ ふやす。3 かい おすと 0 → 1 → 2 → 3 に なる。',

    [`${C}info1-h0-l1-open.name`]: 'にほんごタブを ひらこう',
    [`${C}info1-h0-l1-open.task`]:
        'コードタブの ブロックが、にほんごタブでは にほんごの ぶんで かかれているよ。\nにほんごタブを ひらいて ブロックと みくらべ、みどりのはたで うごかそう',
    [`${C}info1-h0-l1-open.step1`]: 'にほんごタブ（うえの「にほんご」と かいてある ところ）を おそう。',
    [`${C}info1-h0-l1-open.step2`]:
        'コードタブの ブロックは、にほんごタブでは 表示する("こんにちは") に なっているよ。きょうつうテストの もんだいと おなじ かきかただよ。ブロックと みくらべよう。',
    [`${C}info1-h0-l1-open.step3`]:
        'にほんごタブの まま、みどりのはたを おそう。みぎの コンソールに「こんにちは」と ひょうじされるよ。',
    [`${C}info1-h0-l1-open.debug1`]: 'にほんごタブを ひらいた まま、みどりのはたを おしたか みよう。',
    [`${C}info1-h0-l1-open.quiz.question`]: 'この プログラムを うごかすと、「こんにちは」は どこに でる？',
    [`${C}info1-h0-l1-open.quiz.choice1`]: 'ネコの ふきだし',
    [`${C}info1-h0-l1-open.quiz.choice2`]: 'みぎの コンソール',
    [`${C}info1-h0-l1-open.quiz.choice3`]: 'どこにも でない',
    [`${C}info1-h0-l1-open.quiz.explanation`]:
        '「ひょうじする」は、コンソールに 1 ぎょうずつ ひょうじする めいれい。ネコに いわせる「いう」とは べつの めいれいだよ。',

    [`${C}info1-h0-l1-run.name`]: '▶ で うごかそう',
    [`${C}info1-h0-l1-run.task`]: 'エディタの うえの ツールバーの ▶ を おして、3 ぎょうの プログラムを うごかそう',
    [`${C}info1-h0-l1-run.step1`]:
        '3 ぎょうの プログラムだよ。プログラムは (01) の ぎょうから じゅんに 1 ぎょうずつ うごくよ。どの じゅんに ひょうじされるか かんがえよう。',
    [`${C}info1-h0-l1-run.step2`]:
        'ツールバーの ▶ を おそう。コンソールに「おはよう」「こんにちは」「こんばんは」の じゅんに ひょうじされるよ。みどりのはたを おしても おなじだよ。',
    [`${C}info1-h0-l1-run.debug1`]: 'にほんごタブを ひらいてから、ツールバーの ▶ を おそう。',
    [`${C}info1-h0-l1-run.quiz.question`]: 'この プログラムで、2 ばんめに ひょうじされるのは どれ？',
    [`${C}info1-h0-l1-run.quiz.choice1`]: 'こんにちは',
    [`${C}info1-h0-l1-run.quiz.choice2`]: 'おはよう',
    [`${C}info1-h0-l1-run.quiz.choice3`]: 'こんばんは',
    [`${C}info1-h0-l1-run.quiz.explanation`]:
        'プログラムは うえの ぎょうから じゅんに うごく（じゅんじ）。(01) の「おはよう」、(02) の「こんにちは」、(03) の「こんばんは」の じゅん。',

    [`${C}info1-h0-l1-edit.name`]: 'かきかえよう',
    [`${C}info1-h0-l1-edit.task`]: '「こんにちは」を、ほかの ことばに かきかえて うごかそう',
    [`${C}info1-h0-l1-edit.step1`]:
        '" " の なかの「こんにちは」を、すきな ことばに かきかえよう。" " は そのまま のこしてね。',
    [`${C}info1-h0-l1-edit.step2`]: 'ツールバーの ▶ を おして、かきかえた ことばが ひょうじされるか みよう。',
    [`${C}info1-h0-l1-edit.debug1`]: 'もじは " " で はさむよ。" " を けしていないか みよう。',
    [`${C}info1-h0-l1-edit.debug2`]: 'かきかえた あと、▶ か みどりのはたを おして うごかしたか みよう。',
    [`${C}info1-h0-l1-edit.quiz.question`]: '" " で はさまずに 1 + 2 を ひょうじすると、なんと ひょうじされる？',
    [`${C}info1-h0-l1-edit.quiz.choice1`]: '1 + 2',
    [`${C}info1-h0-l1-edit.quiz.choice2`]: '12',
    [`${C}info1-h0-l1-edit.quiz.choice3`]: '3',
    [`${C}info1-h0-l1-edit.quiz.explanation`]:
        '" " で はさんだ ものは もじの まま ひょうじする。はさまない 1 + 2 は けいさんして、3 を ひょうじする。',

    [`${C}info1-h0-l1-command-list.name`]: 'めいれいいちらんから いれよう',
    [`${C}info1-h0-l1-command-list.task`]:
        'めいれいいちらんの「もし … ならば:」を つかって、tensu が 60 いじょうなら「合格」と ひょうじしよう',
    [`${C}info1-h0-l1-command-list.step1`]:
        'エディタの ひだりが めいれいいちらんだよ（でていなければ、ツールバーの「めいれいいちらん」を おそう）。めいれいを おすと、エディタに はいるよ。(02) の ぎょうの おわりで かいぎょうし、めいれいいちらんの「もし … ならば:」を いれよう。じょうけんを tensu >= 60 にして、なかに 表示する("合格") を かこう。なかの ぎょうは じさげするよ。',
    [`${C}info1-h0-l1-command-list.step2`]: 'ツールバーの ▶ を おして、「合格」と ひょうじされるか みよう。',
    [`${C}info1-h0-l1-command-list.debug1`]:
        '「もし … ならば:」の ぎょうの おわりの「:」と、なかの ぎょうの じさげ（くうはく）が あるか みよう。',
    [`${C}info1-h0-l1-command-list.debug2`]: '「合格」は " " で はさもう。',
    [`${C}info1-h0-l1-command-list.quiz.question`]: 'tensu = 50 に して うごかすと、どうなる？',
    [`${C}info1-h0-l1-command-list.quiz.choice1`]: '50 と「ごうかく」を ひょうじする',
    [`${C}info1-h0-l1-command-list.quiz.choice2`]: '50 だけを ひょうじする',
    [`${C}info1-h0-l1-command-list.quiz.choice3`]: 'なにも ひょうじしない',
    [`${C}info1-h0-l1-command-list.quiz.explanation`]:
        'tensu を ひょうじする ぎょうは「もし」の そとなので、いつも うごく。50 >= 60 は なりたたないので、「もし」の なかは とばす。',

    [`${C}info1-h0-l1-loop.name`]: 'ぎょうばんごうで よもう',
    [`${C}info1-h0-l1-loop.task`]:
        'この プログラムは 1 から 5 までの かずを ひょうじするよ。ぎょうばんごうを みながら よみ、1 から 10 まで ひょうじするように かきかえよう',
    [`${C}info1-h0-l1-loop.step1`]:
        '(01) の ぎょうは「i を 1 から 5 まで 1 ずつ ふやしながら」、じさげした (02) の ぎょうを くりかえすよ。5 を 10 に かきかえよう。',
    [`${C}info1-h0-l1-loop.step2`]:
        'ツールバーの ▶ を おして、10 まで ひょうじされるか みよう。うごかすと、ぎょうばんごうと けいせんで よむ かたちに なるよ。',
    [`${C}info1-h0-l1-loop.debug1`]: '(01) の ぎょうの「5 まで」を「10 まで」に したか みよう。',
    [`${C}info1-h0-l1-loop.debug2`]: '(02) の ぎょうの じさげ（くうはく）を けすと、くりかえしの そとに なるよ。',
    [`${C}info1-h0-l1-loop.quiz.question`]:
        'i を 1 から 10 まで 2 ずつ ふやしながら くりかえすと、さいごに ひょうじされる かずは？',
    [`${C}info1-h0-l1-loop.quiz.choice1`]: '10',
    [`${C}info1-h0-l1-loop.quiz.choice2`]: '11',
    [`${C}info1-h0-l1-loop.quiz.choice3`]: '9',
    [`${C}info1-h0-l1-loop.quiz.explanation`]:
        'i は 1, 3, 5, 7, 9 と ふえる。つぎの 11 は 10 より おおきいので、くりかえしを おわる。さいごは 9。',

    // H5「らんすうで シミュレーションしよう」（#3684）
    'gui.lessons.course.info1-h5-random-simulation.name': 'らんすうで シミュレーションしよう',
    'gui.lessons.course.info1-h5-random-simulation.description':
        'らんすうで、サイコロや レジの れつのように おこることを まねる（シミュレーション）よ。かいすうや あたいを かえて、けっかを くらべよう。',
    'gui.lessons.lesson.info1-h5-l1.name': 'らんすうで シミュレーションしよう',

    [`${C}info1-h5-l1-dice.name`]: 'サイコロを ふろう',
    [`${C}info1-h5-l1-dice.task`]:
        '乱数(6) は 0 から 5 までの せいすうの らんすうだよ。1 から 6 の めが でる サイコロに しよう',
    [`${C}info1-h5-l1-dice.step1`]: '乱数(6) の うしろに + 1 を かこう。0〜5 に 1 を たすと、1〜6 に なるよ。',
    [`${C}info1-h5-l1-dice.step2`]:
        'ツールバーの ▶ を なんかいか おして、1 から 6 の めが でるか みよう。おす たびに かわるよ。',
    [`${C}info1-h5-l1-dice.debug1`]: '+ 1 は 乱数(6) の ( ) の そとに かくよ。乱数(6 + 1) に すると 0〜6 に なるよ。',
    [`${C}info1-h5-l1-dice.debug2`]: 'かきかえた あと、▶ か みどりの はたを おして うごかしたか みよう。',
    [`${C}info1-h5-l1-dice.quiz.question`]: '0 から 9 までの らんすうに 1 を たすと、でる かずの はんいは？',
    [`${C}info1-h5-l1-dice.quiz.choice1`]: '0 から 10',
    [`${C}info1-h5-l1-dice.quiz.choice2`]: '1 から 11',
    [`${C}info1-h5-l1-dice.quiz.choice3`]: '1 から 10',
    [`${C}info1-h5-l1-dice.quiz.explanation`]:
        'いちばん ちいさい 0 は 1 に、いちばん おおきい 9 は 10 に なる。だから 1 から 10 に なる。',

    [`${C}info1-h5-l1-count.name`]: 'どすうを かぞえよう',
    [`${C}info1-h5-l1-count.task`]:
        'サイコロを kaisuu かい ふって、でた めの かいすう（どすう）を はいれつ Kaisu に かぞえるよ。\n60 かいを 600 かいに ふやして、どすうが どう かわるか みよう',
    [`${C}info1-h5-l1-count.step1`]:
        '(05) の ぎょうで、でた め me の ばんめの ようそに 1 を たして かぞえるよ。そえじは 0 から はじまるので、Kaisu[0] が 1 の め、Kaisu[5] が 6 の めの どすうだよ。',
    [`${C}info1-h5-l1-count.step2`]: '(01) の ぎょうの 60 を 600 に かきかえよう。',
    [`${C}info1-h5-l1-count.step3`]:
        'ツールバーの ▶ を おそう。60 かいの ときより、どの めの どすうも 100 に ちかく なって、そろって くるよ。',
    [`${C}info1-h5-l1-count.debug1`]: '(01) の ぎょうが kaisuu = 600 に なって いるか みよう。',
    [`${C}info1-h5-l1-count.debug2`]:
        '60 かいの ときと 600 かいの ときを なんかいか うごかして、どすうの ばらつきを くらべよう。',
    [`${C}info1-h5-l1-count.quiz.question`]:
        'サイコロを ふる かいすうを もっと ふやすと、それぞれの めの どすうの わりあいは どう なる？',
    [`${C}info1-h5-l1-count.quiz.choice1`]: 'どれか 1 つの めだけが おおく なる',
    [`${C}info1-h5-l1-count.quiz.choice2`]: 'どの めも 6 ぶんの 1 に ちかづく',
    [`${C}info1-h5-l1-count.quiz.choice3`]: 'まいかい まったく おなじ どすうに なる',
    [`${C}info1-h5-l1-count.quiz.explanation`]:
        'かいすうを ふやす ほど、それぞれの めの わりあいは 6 ぶんの 1（やく 0.17）に ちかづく。らんすうなので、どすうは まいかい すこしずつ ちがう。',

    [`${C}info1-h5-l1-queue.name`]: 'レジの まちぎょうれつ',
    [`${C}info1-h5-l1-queue.task`]:
        'レジに ならぶ ひとを、1 ぷんずつ じかんを すすめて まねる プログラムだよ。\nくる ひとの かくりつ kuru を 4 に ふやして、まつ にんずうの さいだいが どう かわるか くらべよう',
    [`${C}info1-h5-l1-queue.step1`]:
        '(05) の ぎょうから、1 ぷんずつ 60 ぷんを くりかえすよ。1 ぷんごとに 10 ぶんの kuru の かくりつで 1 にん きて、ならんで いれば 10 ぶんの deru の かくりつで 1 にんの かいけいが すむよ。saidai は まつ にんずう（matsu）の さいだいだよ。',
    [`${C}info1-h5-l1-queue.step2`]:
        '(01) の ぎょうの kuru = 3 を、かいけいの deru と おなじ kuru = 4 に かきかえよう。',
    [`${C}info1-h5-l1-queue.step3`]:
        'ツールバーの ▶ を なんかいか おして、kuru = 3 の ときと さいだいを くらべよう。らんすうなので、おす たびに けっかが かわるよ。',
    [`${C}info1-h5-l1-queue.debug1`]: '(01) の ぎょうが kuru = 4 に なって いるか みよう。',
    [`${C}info1-h5-l1-queue.debug2`]: '1 かいの けっかだけで きめず、なんかいか うごかして くらべよう。',
    [`${C}info1-h5-l1-queue.quiz.question`]:
        'くる かくりつが、かいけいの すむ かくりつと おなじか おおきいと、まつ にんずうは どう なりやすい？',
    [`${C}info1-h5-l1-queue.quiz.choice1`]: 'じかんが たつに つれて、ふえて いきやすい',
    [`${C}info1-h5-l1-queue.quiz.choice2`]: 'いつも 0 にんの まま',
    [`${C}info1-h5-l1-queue.quiz.choice3`]: 'まいふん きっかり 1 にんずつ へる',
    [`${C}info1-h5-l1-queue.quiz.explanation`]:
        'くる ひとが すむ ひとと おなじか おおいと、れつが なかなか へらず、ながく なりやすい。らんすうなので、ながさは まいかい ちがう。',

    [`${C}info1-h5-l1-compare.name`]: 'あたいを かえて くらべよう',
    [`${C}info1-h5-l1-compare.task`]:
        'kuru を 1 から 5 まで かえながら おなじ 60 ぷんを まねて、kuru ごとの まつ にんずうの さいだいを ひょうじしよう',
    [`${C}info1-h5-l1-compare.step1`]:
        '(01) の kuru = 3 を、ふきだしの (02) の ぎょうのように kuru を 1 から 5 まで ふやす くりかえしに して、60 ぷんの くりかえしを つつもう。matsu と saidai は、kuru ごとに 0 に もどすよ。',
    [`${C}info1-h5-l1-compare.step2`]:
        'ツールバーの ▶ を おそう。kuru が おおきい ほど さいだいが ふえるか、なんかいか うごかして みよう。',
    [`${C}info1-h5-l1-compare.debug1`]:
        'matsu = 0 と saidai = 0 を kuru の くりかえしの なかに かいたか みよう。そとに あると、まえの kuru の あたいが のこるよ。',
    [`${C}info1-h5-l1-compare.debug2`]:
        '表示する(kuru, ": ", saidai) は、60 ぷんの くりかえしの そとで、kuru の くりかえしの なかに かくよ。',
    [`${C}info1-h5-l1-compare.quiz.question`]:
        'らんすうを つかう シミュレーションで、1 つの せっていの けっかを たしかめる ときに よいのは？',
    [`${C}info1-h5-l1-compare.quiz.choice1`]: '1 かいだけ うごかして きめる',
    [`${C}info1-h5-l1-compare.quiz.choice2`]: 'なんかいも うごかして、けっかの けいこうを みる',
    [`${C}info1-h5-l1-compare.quiz.choice3`]: 'らんすうを やめて、いつも おなじ かずに する',
    [`${C}info1-h5-l1-compare.quiz.explanation`]:
        'らんすうの けっかは まいかい ばらつく。なんかいも くりかえして、へいきんや けいこうを みて くらべる。',
};

export const en = {
    'gui.lessons.course.info1-h0-japanese-tab.name': 'Explore the Japanese Tab',
    'gui.lessons.course.info1-h0-japanese-tab.description':
        'Write and run programs in the Japanese tab, in the same notation as the Common Test.',
    'gui.lessons.lesson.info1-h0-l0.name': 'Before You Start',
    'gui.lessons.lesson.info1-h0-l1.name': 'Explore the Japanese Tab',

    [`${C}info1-h0-l0-readiness.name`]: 'Readiness Check',
    [`${C}info1-h0-l0-readiness.task`]:
        'Check what you learned with blocks (order, repeat, if, variables) in 4 questions.\nFor each wrong answer, a blocks challenge is marked "Recommended". If you are new, start there',
    [`${R}blocks-l1-click-say.question`]: 'What happens when you click the cat?',
    [`${R}blocks-l1-click-say.choice1`]: 'It says "こんにちは", then "またね"',
    [`${R}blocks-l1-click-say.choice2`]: 'It says "こんにちは" and "またね" at the same time',
    [`${R}blocks-l1-click-say.choice3`]: 'It says only "またね"',
    [`${R}blocks-l1-click-say.explanation`]:
        'Blocks run one by one from the top. After saying "こんにちは" for 2 seconds, it says "またね".',
    [`${R}blocks-l1-repeat.question`]: 'When you click the green flag, how many steps does the cat move in all?',
    [`${R}blocks-l1-repeat.choice1`]: '10 steps',
    [`${R}blocks-l1-repeat.choice2`]: '100 steps',
    [`${R}blocks-l1-repeat.choice3`]: '20 steps',
    [`${R}blocks-l1-repeat.explanation`]: 'It repeats "move 10 steps" 10 times, so it moves 10 × 10 = 100 steps.',
    [`${R}blocks-l1-if.question`]: 'If the cat is not touching the edge when you click the green flag, what happens?',
    [`${R}blocks-l1-if.choice1`]: 'It says "はしだ！"',
    [`${R}blocks-l1-if.choice2`]: 'It moves to the edge, then says "はしだ！"',
    [`${R}blocks-l1-if.choice3`]: 'It says nothing',
    [`${R}blocks-l1-if.explanation`]:
        'The blocks inside "if" run only when the condition (touching the edge) is true. Otherwise they are skipped.',
    [`${R}blocks-l1-count.question`]:
        'You click the green flag, then click the cat 3 times. What does the cat say last?',
    [`${R}blocks-l1-count.choice1`]: 'It says 1',
    [`${R}blocks-l1-count.choice2`]: 'It says 3',
    [`${R}blocks-l1-count.choice3`]: 'It says 0',
    [`${R}blocks-l1-count.explanation`]:
        'The flag sets the variable to 0, and each click adds 1. Three clicks make it 0 → 1 → 2 → 3.',

    [`${C}info1-h0-l1-open.name`]: 'Open the Japanese Tab',
    [`${C}info1-h0-l1-open.task`]:
        'The blocks in the Code tab are written as Japanese sentences in the Japanese tab.\nOpen the Japanese tab, compare it with the blocks, and run it with the green flag',
    [`${C}info1-h0-l1-open.step1`]: 'Click the Japanese tab (the one labeled "Japanese" at the top).',
    [`${C}info1-h0-l1-open.step2`]:
        'In the Japanese tab, the block is written as 表示する("こんにちは"), the same notation as the Common Test. Compare it with the block.',
    [`${C}info1-h0-l1-open.step3`]:
        'Stay in the Japanese tab and click the green flag. "こんにちは" appears in the console on the right.',
    [`${C}info1-h0-l1-open.debug1`]: 'Check that you clicked the green flag with the Japanese tab open.',
    [`${C}info1-h0-l1-open.quiz.question`]: 'When 表示する("こんにちは") runs, where does "こんにちは" appear?',
    [`${C}info1-h0-l1-open.quiz.choice1`]: "In the cat's speech bubble",
    [`${C}info1-h0-l1-open.quiz.choice2`]: 'In the console on the right',
    [`${C}info1-h0-l1-open.quiz.choice3`]: 'Nowhere',
    [`${C}info1-h0-l1-open.quiz.explanation`]:
        '"表示する" prints one line to the console. It is a different command from "say", which makes the cat speak.',

    [`${C}info1-h0-l1-run.name`]: 'Run with ▶',
    [`${C}info1-h0-l1-run.task`]: 'Click ▶ in the toolbar above the editor to run the 3-line program',
    [`${C}info1-h0-l1-run.step1`]:
        'This program has 3 lines. A program runs one line at a time from line (01). Think about the order in which the words appear.',
    [`${C}info1-h0-l1-run.step2`]:
        'Click ▶ in the toolbar. The console shows "おはよう", "こんにちは", "こんばんは" in that order. The green flag does the same.',
    [`${C}info1-h0-l1-run.debug1`]: 'Open the Japanese tab, then click ▶ in the toolbar.',
    [`${C}info1-h0-l1-run.quiz.question`]: 'In this program, which is printed second?',
    [`${C}info1-h0-l1-run.quiz.choice1`]: 'こんにちは',
    [`${C}info1-h0-l1-run.quiz.choice2`]: 'おはよう',
    [`${C}info1-h0-l1-run.quiz.choice3`]: 'こんばんは',
    [`${C}info1-h0-l1-run.quiz.explanation`]:
        'A program runs from the top line in order (sequence): (01) "おはよう", (02) "こんにちは", (03) "こんばんは".',

    [`${C}info1-h0-l1-edit.name`]: 'Change It',
    [`${C}info1-h0-l1-edit.task`]: 'Change "こんにちは" to other words and run it',
    [`${C}info1-h0-l1-edit.step1`]: 'Change "こんにちは" inside the " " to any words you like. Keep the " ".',
    [`${C}info1-h0-l1-edit.step2`]: 'Click ▶ in the toolbar and see if your words are printed.',
    [`${C}info1-h0-l1-edit.debug1`]: 'Text goes between " ". Check that you did not delete the " ".',
    [`${C}info1-h0-l1-edit.debug2`]: 'After changing it, check that you ran it with ▶ or the green flag.',
    [`${C}info1-h0-l1-edit.quiz.question`]: 'What does 表示する(1 + 2) print?',
    [`${C}info1-h0-l1-edit.quiz.choice1`]: '1 + 2',
    [`${C}info1-h0-l1-edit.quiz.choice2`]: '12',
    [`${C}info1-h0-l1-edit.quiz.choice3`]: '3',
    [`${C}info1-h0-l1-edit.quiz.explanation`]:
        'What is between " " is printed as text. 1 + 2 without " " is calculated, so it prints 3.',

    [`${C}info1-h0-l1-command-list.name`]: 'Insert from the Command List',
    [`${C}info1-h0-l1-command-list.task`]:
        'Use "もし … ならば:" from the command list to print "合格" when tensu is 60 or more',
    [`${C}info1-h0-l1-command-list.step1`]:
        'The command list is to the left of the editor (if it is not shown, click "Command list" in the toolbar). Click a command to insert it. Press Enter at the end of line (02) and insert "もし … ならば:" from the command list. Make the condition tensu >= 60, and write 表示する("合格") inside. Indent the line inside.',
    [`${C}info1-h0-l1-command-list.step2`]: 'Click ▶ in the toolbar and see if "合格" is printed.',
    [`${C}info1-h0-l1-command-list.debug1`]:
        'Check the ":" at the end of the "もし … ならば:" line and the indent (spaces) of the line inside.',
    [`${C}info1-h0-l1-command-list.debug2`]: 'Put "合格" between " ".',
    [`${C}info1-h0-l1-command-list.quiz.question`]: 'What happens if you run it with tensu = 50?',
    [`${C}info1-h0-l1-command-list.quiz.choice1`]: 'It prints 50 and "合格"',
    [`${C}info1-h0-l1-command-list.quiz.choice2`]: 'It prints only 50',
    [`${C}info1-h0-l1-command-list.quiz.choice3`]: 'It prints nothing',
    [`${C}info1-h0-l1-command-list.quiz.explanation`]:
        '表示する(tensu) is outside the "もし", so it always runs. 50 >= 60 is false, so the inside of "もし" is skipped.',

    [`${C}info1-h0-l1-loop.name`]: 'Read with Line Numbers',
    [`${C}info1-h0-l1-loop.task`]:
        'This program prints the numbers from 1 to 5. Read it with the line numbers, and change it to print from 1 to 10',
    [`${C}info1-h0-l1-loop.step1`]:
        'Line (01) repeats the indented line (02) "while increasing i by 1 from 1 to 5". Change 5 to 10.',
    [`${C}info1-h0-l1-loop.step2`]:
        'Click ▶ in the toolbar and see if it prints up to 10. Running it shows the program with line numbers and rules.',
    [`${C}info1-h0-l1-loop.debug1`]: 'Check that you changed "5 まで" to "10 まで" on line (01).',
    [`${C}info1-h0-l1-loop.debug2`]: 'If you delete the indent (spaces) of line (02), it is outside the loop.',
    [`${C}info1-h0-l1-loop.quiz.question`]:
        'With "i を 1 から 10 まで 2 ずつ増やしながら繰り返す:", what is the last number printed?',
    [`${C}info1-h0-l1-loop.quiz.choice1`]: '10',
    [`${C}info1-h0-l1-loop.quiz.choice2`]: '11',
    [`${C}info1-h0-l1-loop.quiz.choice3`]: '9',
    [`${C}info1-h0-l1-loop.quiz.explanation`]:
        'i goes 1, 3, 5, 7, 9. The next value 11 is more than 10, so the loop ends. The last number is 9.',

    // H5 "Simulate with random numbers" (#3684)
    'gui.lessons.course.info1-h5-random-simulation.name': 'Simulate with random numbers',
    'gui.lessons.course.info1-h5-random-simulation.description':
        'Use random numbers to imitate things that happen, like dice or a line at a register (simulation). Change the counts and values and compare the results.',
    'gui.lessons.lesson.info1-h5-l1.name': 'Simulate with random numbers',

    [`${C}info1-h5-l1-dice.name`]: 'Roll a die',
    [`${C}info1-h5-l1-dice.task`]: '乱数(6) is a random integer from 0 to 5. Make it a die that shows 1 to 6',
    [`${C}info1-h5-l1-dice.step1`]: 'Write + 1 after 乱数(6). Adding 1 to 0-5 makes 1-6.',
    [`${C}info1-h5-l1-dice.step2`]:
        'Press ▶ on the toolbar a few times and see that it shows 1 to 6. It changes each time.',
    [`${C}info1-h5-l1-dice.debug1`]: 'Write + 1 outside the ( ) of 乱数(6). 乱数(6 + 1) gives 0-6.',
    [`${C}info1-h5-l1-dice.debug2`]: 'After editing, check that you pressed ▶ or the green flag to run it.',
    [`${C}info1-h5-l1-dice.quiz.question`]: 'What is the range of 乱数(10) + 1?',
    [`${C}info1-h5-l1-dice.quiz.choice1`]: '0 to 10',
    [`${C}info1-h5-l1-dice.quiz.choice2`]: '1 to 11',
    [`${C}info1-h5-l1-dice.quiz.choice3`]: '1 to 10',
    [`${C}info1-h5-l1-dice.quiz.explanation`]: '乱数(10) is an integer from 0 to 9. Adding 1 makes it 1 to 10.',

    [`${C}info1-h5-l1-count.name`]: 'Count the frequencies',
    [`${C}info1-h5-l1-count.task`]:
        'Roll a die kaisuu times and count how often each face comes up (frequency) in the array Kaisu.\nChange 60 times to 600 times and see how the frequencies change',
    [`${C}info1-h5-l1-count.step1`]:
        'Line (05) counts by adding 1 to the element at the face me. Indexes start at 0, so Kaisu[0] is the frequency of 1 and Kaisu[5] is the frequency of 6.',
    [`${C}info1-h5-l1-count.step2`]: 'Change 60 on line (01) to 600.',
    [`${C}info1-h5-l1-count.step3`]:
        'Press ▶ on the toolbar. Compared with 60 times, every frequency gets closer to 100 and they even out.',
    [`${C}info1-h5-l1-count.debug1`]: 'Check that line (01) is kaisuu = 600.',
    [`${C}info1-h5-l1-count.debug2`]:
        'Run 60 times and 600 times a few times each and compare how the frequencies vary.',
    [`${C}info1-h5-l1-count.quiz.question`]:
        'If you roll the die many more times, what happens to the share of each face?',
    [`${C}info1-h5-l1-count.quiz.choice1`]: 'Only one face becomes frequent',
    [`${C}info1-h5-l1-count.quiz.choice2`]: 'Every face gets closer to 1/6',
    [`${C}info1-h5-l1-count.quiz.choice3`]: 'The frequencies are exactly the same every time',
    [`${C}info1-h5-l1-count.quiz.explanation`]:
        'The more you roll, the closer the share of each face gets to 1/6 (about 0.17). Because they are random, the frequencies differ a little every time.',

    [`${C}info1-h5-l1-queue.name`]: 'A line at the register',
    [`${C}info1-h5-l1-queue.task`]:
        'This program imitates people lining up at a register, moving time forward one minute at a time.\nRaise the arrival chance kuru to 4 and compare how the longest wait line changes',
    [`${C}info1-h5-l1-queue.step1`]:
        'From line (05), it repeats 60 minutes one by one. Each minute one person arrives with a chance of kuru in 10, and if someone is waiting, one person finishes paying with a chance of deru in 10. saidai is the largest number waiting (matsu).',
    [`${C}info1-h5-l1-queue.step2`]: 'Change kuru = 3 on line (01) to kuru = 4, the same as deru for paying.',
    [`${C}info1-h5-l1-queue.step3`]:
        'Press ▶ on the toolbar a few times and compare the largest number with kuru = 3. It is random, so the result changes each time.',
    [`${C}info1-h5-l1-queue.debug1`]: 'Check that line (01) is kuru = 4.',
    [`${C}info1-h5-l1-queue.debug2`]: 'Do not decide from one result. Run it a few times and compare.',
    [`${C}info1-h5-l1-queue.quiz.question`]:
        'If the arrival chance is the same as or larger than the paying chance, what tends to happen to the number waiting?',
    [`${C}info1-h5-l1-queue.quiz.choice1`]: 'It tends to grow as time goes on',
    [`${C}info1-h5-l1-queue.quiz.choice2`]: 'It always stays at 0',
    [`${C}info1-h5-l1-queue.quiz.choice3`]: 'It goes down by exactly 1 every minute',
    [`${C}info1-h5-l1-queue.quiz.explanation`]:
        'When as many or more people arrive than finish, the line hardly shrinks and tends to get long. It is random, so the length differs every time.',

    [`${C}info1-h5-l1-compare.name`]: 'Change the value and compare',
    [`${C}info1-h5-l1-compare.task`]:
        'Imitate the same 60 minutes while changing kuru from 1 to 5, and show the largest number waiting for each kuru',
    [`${C}info1-h5-l1-compare.step1`]:
        'Change kuru = 3 on line (01) into a loop that raises kuru from 1 to 5, like line (02) in the balloon, and wrap the 60-minute loop in it. Set matsu and saidai back to 0 for each kuru.',
    [`${C}info1-h5-l1-compare.step2`]:
        'Press ▶ on the toolbar. Run it a few times and see whether the largest number grows with kuru.',
    [`${C}info1-h5-l1-compare.debug1`]:
        'Check that matsu = 0 and saidai = 0 are inside the kuru loop. Outside, the values of the previous kuru remain.',
    [`${C}info1-h5-l1-compare.debug2`]:
        'Write 表示する(kuru, ": ", saidai) outside the 60-minute loop and inside the kuru loop.',
    [`${C}info1-h5-l1-compare.quiz.question`]:
        'In a simulation with random numbers, what is a good way to check the result of one setting?',
    [`${C}info1-h5-l1-compare.quiz.choice1`]: 'Run it once and decide',
    [`${C}info1-h5-l1-compare.quiz.choice2`]: 'Run it many times and look at the tendency of the results',
    [`${C}info1-h5-l1-compare.quiz.choice3`]: 'Stop using random numbers and always use the same number',
    [`${C}info1-h5-l1-compare.quiz.explanation`]:
        'Random results vary every time. Repeat many times and compare the averages and tendencies.',
};
