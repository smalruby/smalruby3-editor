// Ruby のコース R1「きょうからプログラマー（Ruby）」（小学 5 年生〜・EPIC #2806）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 画面の部分の名前は「スモウルビーをたんけんしよう」と同じ（ルビータブ・緑の旗・ステージ。docs/lessons/design.md）。
// ルビータブの中の部分は、エディタ・ツールバー・▶・「命令一覧」のスイッチと呼ぶ。Ruby の命令は version 2 で書く。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.kyou-kara-programmer-ruby.name': 'きょうからプログラマー（Ruby）',
    'gui.lessons.course.kyou-kara-programmer-ruby.description':
        '「きょうからプログラマー」で作ったプログラムを、ルビータブでRubyの文で読み、書きかえ、自分で書くよ。',
    'gui.lessons.lesson.ruby1-l0.name': 'ルビータブをたんけんしよう',

    [`${C}ruby1-l0-open.name`]: 'ルビータブをひらこう',
    [`${C}ruby1-l0-open.task`]:
        'コードタブのブロックが、ルビータブではRubyの文で書かれているよ。\nルビータブを開いてブロックと見比べ、緑の旗でネコを動かそう',
    [`${C}ruby1-l0-open.step1`]: 'ルビータブ（左上の「ルビー」と書いてあるところ）を押そう。',
    [`${C}ruby1-l0-open.step2`]:
        'コードタブのブロックは、エディタではRubyの文になっているよ。「10 歩動かす」は move(10)。ブロックと見比べよう。行の上の灰色の小さな字は、その行の読み方（ふりがな）だよ。',
    [`${C}ruby1-l0-open.step3`]: 'ルビータブのまま、緑の旗を押してネコを動かそう。',
    [`${C}ruby1-l0-open.debug1`]: 'ルビータブを開いたまま、緑の旗を押したか見よう。',

    [`${C}ruby1-l0-run.name`]: '▶ で動かそう',
    [`${C}ruby1-l0-run.task`]: 'エディタの上のツールバーの ▶ を押して、ネコを動かそう',
    [`${C}ruby1-l0-run.step1`]:
        'ツールバーの ▶ を押そう。カーソルのある行のプログラムが動くよ。緑の旗を押しても同じように動くよ。',
    [`${C}ruby1-l0-run.step2`]: 'ステージのネコが、10 歩動いて 15 度回ったよ。何回か押して、動きを見よう。',
    [`${C}ruby1-l0-run.debug1`]: 'エディタのプログラムの行を押してカーソルを置いてから、▶ を押そう。',

    [`${C}ruby1-l0-edit.name`]: '数を書きかえよう',
    [`${C}ruby1-l0-edit.task`]: 'エディタで turn_right(15)の 15 を、ほかの数に書きかえて動かそう',
    [`${C}ruby1-l0-edit.step1`]:
        '「15 度回す」は、Rubyでは turn_right(15)だよ。( ) の中の 15 を 90 に書きかえよう。ブロックの白いところと同じで、数を変えられるよ。',
    [`${C}ruby1-l0-edit.step2`]: '書きかえたら、ツールバーの ▶ か緑の旗を押して、ネコの回り方が変わったか見よう。',
    [`${C}ruby1-l0-edit.debug1`]: '( ) は消さずに、中の数だけを書きかえよう。',
    [`${C}ruby1-l0-edit.debug2`]: '赤い波線が出たら、そこを書き直そう。',

    [`${C}ruby1-l0-command-list.name`]: '命令一覧から入れよう',
    [`${C}ruby1-l0-command-list.task`]:
        'ツールバーの「命令一覧」から「右に 15 度回す」（turn_right(15)）を選んで、move(10)の下に入れて動かそう',
    [`${C}ruby1-l0-command-list.step1`]:
        'ツールバーの「命令一覧」のスイッチを押そう。エディタの左に、このチャレンジで使う命令の一覧が出るよ。',
    [`${C}ruby1-l0-command-list.step2`]:
        'move(10)の行の終わりを押してカーソルを置き、Enterキーで新しい行を作ろう。それから命令一覧の「右に 15 度回す」（turn_right(15)）を押すと、その行に入るよ。',
    [`${C}ruby1-l0-command-list.step3`]: 'ツールバーの ▶ か緑の旗を押して、ネコが動いて回るか見よう。',
    [`${C}ruby1-l0-command-list.debug1`]: 'turn_right(15)が、move(10)と end のあいだに入っているか見よう。',
    [`${C}ruby1-l0-command-list.debug2`]: '命令一覧が出ないときは、ツールバーの「命令一覧」のスイッチを押そう。',
};

export const jaHira = {
    'gui.lessons.course.kyou-kara-programmer-ruby.name': 'きょうから プログラマー（Ruby）',
    'gui.lessons.course.kyou-kara-programmer-ruby.description':
        '「きょうから プログラマー」で つくった プログラムを、ルビータブで Ruby の ぶんで よみ、かきかえ、じぶんで かくよ。',
    'gui.lessons.lesson.ruby1-l0.name': 'ルビータブを たんけんしよう',

    [`${C}ruby1-l0-open.name`]: 'ルビータブを ひらこう',
    [`${C}ruby1-l0-open.task`]:
        'コードタブの ブロックが、ルビータブでは Ruby の ぶんで かかれているよ。\nルビータブを ひらいて ブロックと みくらべ、みどりのはたで ネコを うごかそう',
    [`${C}ruby1-l0-open.step1`]: 'ルビータブ（ひだりうえの「ルビー」と かいてある ところ）を おそう。',
    [`${C}ruby1-l0-open.step2`]:
        'コードタブの ブロックは、エディタでは Ruby の ぶんに なっているよ。「10 ほ うごかす」は move(10)。ブロックと みくらべよう。ぎょうの うえの はいいろの ちいさな じは、その ぎょうの よみかた（ふりがな）だよ。',
    [`${C}ruby1-l0-open.step3`]: 'ルビータブの まま、みどりのはたを おして ネコを うごかそう。',
    [`${C}ruby1-l0-open.debug1`]: 'ルビータブを ひらいた まま、みどりのはたを おしたか みよう。',

    [`${C}ruby1-l0-run.name`]: '▶ で うごかそう',
    [`${C}ruby1-l0-run.task`]: 'エディタの うえの ツールバーの ▶ を おして、ネコを うごかそう',
    [`${C}ruby1-l0-run.step1`]:
        'ツールバーの ▶ を おそう。カーソルの ある ぎょうの プログラムが うごくよ。みどりのはたを おしても おなじように うごくよ。',
    [`${C}ruby1-l0-run.step2`]:
        'ステージの ネコが、10 ほ うごいて 15 ど まわったよ。なんかいか おして、うごきを みよう。',
    [`${C}ruby1-l0-run.debug1`]: 'エディタの プログラムの ぎょうを おして カーソルを おいてから、▶ を おそう。',

    [`${C}ruby1-l0-edit.name`]: 'かずを かきかえよう',
    [`${C}ruby1-l0-edit.task`]: 'エディタで turn_right(15)の 15 を、ほかの かずに かきかえて うごかそう',
    [`${C}ruby1-l0-edit.step1`]:
        '「15 ど まわす」は、Ruby では turn_right(15)だよ。( ) の なかの 15 を 90 に かきかえよう。ブロックの しろい ところと おなじで、かずを かえられるよ。',
    [`${C}ruby1-l0-edit.step2`]:
        'かきかえたら、ツールバーの ▶ か みどりのはたを おして、ネコの まわりかたが かわったか みよう。',
    [`${C}ruby1-l0-edit.debug1`]: '( ) は けさずに、なかの かずだけを かきかえよう。',
    [`${C}ruby1-l0-edit.debug2`]: 'あかい なみせんが でたら、そこを かきなおそう。',

    [`${C}ruby1-l0-command-list.name`]: 'めいれいいちらんから いれよう',
    [`${C}ruby1-l0-command-list.task`]:
        'ツールバーの「めいれいいちらん」から「みぎに 15 ど まわす」（turn_right(15)）を えらんで、move(10)の したに いれて うごかそう',
    [`${C}ruby1-l0-command-list.step1`]:
        'ツールバーの「めいれいいちらん」の スイッチを おそう。エディタの ひだりに、この チャレンジで つかう めいれいの いちらんが でるよ。',
    [`${C}ruby1-l0-command-list.step2`]:
        'move(10)の ぎょうの おわりを おして カーソルを おき、Enter キーで あたらしい ぎょうを つくろう。それから めいれいいちらんの「みぎに 15 ど まわす」（turn_right(15)）を おすと、その ぎょうに はいるよ。',
    [`${C}ruby1-l0-command-list.step3`]: 'ツールバーの ▶ か みどりのはたを おして、ネコが うごいて まわるか みよう。',
    [`${C}ruby1-l0-command-list.debug1`]: 'turn_right(15)が、move(10)と end の あいだに はいっているか みよう。',
    [`${C}ruby1-l0-command-list.debug2`]:
        'めいれいいちらんが でない ときは、ツールバーの「めいれいいちらん」の スイッチを おそう。',
};

export const en = {
    'gui.lessons.course.kyou-kara-programmer-ruby.name': 'Programmer from Today (Ruby)',
    'gui.lessons.course.kyou-kara-programmer-ruby.description':
        'Read, change and write in Ruby, in the Ruby tab, the programs you made in "Programmer from Today".',
    'gui.lessons.lesson.ruby1-l0.name': 'Explore the Ruby tab',

    [`${C}ruby1-l0-open.name`]: 'Open the Ruby tab',
    [`${C}ruby1-l0-open.task`]:
        'The blocks in the Code tab are written in Ruby in the Ruby tab.\nOpen the Ruby tab, compare it with the blocks and move the cat with the green flag',
    [`${C}ruby1-l0-open.step1`]: 'Click the Ruby tab (the word "Ruby" at the top left).',
    [`${C}ruby1-l0-open.step2`]:
        'The blocks of the Code tab are Ruby in the editor. "move 10 steps" is move(10). Compare them with the blocks. The small gray words over a line tell how to read it.',
    [`${C}ruby1-l0-open.step3`]: 'Stay in the Ruby tab and click the green flag to move the cat.',
    [`${C}ruby1-l0-open.debug1`]: 'Check that you clicked the green flag while the Ruby tab is open.',

    [`${C}ruby1-l0-run.name`]: 'Run with ▶',
    [`${C}ruby1-l0-run.task`]: 'Click ▶ on the toolbar over the editor to move the cat',
    [`${C}ruby1-l0-run.step1`]:
        'Click ▶ on the toolbar. It runs the program on the line of the cursor. The green flag runs it, too.',
    [`${C}ruby1-l0-run.step2`]: 'The cat on the stage moved 10 steps and turned 15 degrees. Click it a few times.',
    [`${C}ruby1-l0-run.debug1`]: 'Click a line of the program in the editor to put the cursor there, then click ▶.',

    [`${C}ruby1-l0-edit.name`]: 'Change the number',
    [`${C}ruby1-l0-edit.task`]: 'In the editor, change 15 of turn_right(15) to another number and run it',
    [`${C}ruby1-l0-edit.step1`]:
        '"turn 15 degrees" is turn_right(15) in Ruby. Change 15 in ( ) to 90. You can change the number, like the white part of a block.',
    [`${C}ruby1-l0-edit.step2`]:
        'Then click ▶ on the toolbar or the green flag, and see if the cat turns another way.',
    [`${C}ruby1-l0-edit.debug1`]: 'Keep ( ) and change only the number in it.',
    [`${C}ruby1-l0-edit.debug2`]: 'If a red wavy line shows up, fix the code there.',

    [`${C}ruby1-l0-command-list.name`]: 'Put a command from the list',
    [`${C}ruby1-l0-command-list.task`]:
        'Choose turn_right(15) in "Command list" on the toolbar, put it under move(10) and run it',
    [`${C}ruby1-l0-command-list.step1`]:
        'Click the "Command list" switch on the toolbar. The commands of this challenge are listed at the left of the editor.',
    [`${C}ruby1-l0-command-list.step2`]:
        'Click the end of the line move(10) to put the cursor there, and press Enter to make a new line. Then click turn_right(15) in the list to put it there.',
    [`${C}ruby1-l0-command-list.step3`]:
        'Click ▶ on the toolbar or the green flag, and see if the cat moves and turns.',
    [`${C}ruby1-l0-command-list.debug1`]: 'Check that turn_right(15) is between move(10) and end.',
    [`${C}ruby1-l0-command-list.debug2`]:
        'If the list does not show up, click the "Command list" switch on the toolbar.',
};
