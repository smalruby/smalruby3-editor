// 高校の情報Ⅰのコース H0「日本語タブをたんけんしよう」（高 1・#3679・EPIC #3617）の文言。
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
};
