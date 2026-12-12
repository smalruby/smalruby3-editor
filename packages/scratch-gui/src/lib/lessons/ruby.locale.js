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
        'エディタの左に出ているのが「命令一覧」だよ。このチャレンジで使う命令が並んでいるね。ツールバーの「命令一覧」のスイッチで、出したりしまったりできるよ。一覧が出ていないときだけ、スイッチを押そう。',
    [`${C}ruby1-l0-command-list.step2`]:
        'move(10)の行の終わりを押してカーソルを置き、Enterキーで新しい行を作ろう。それから命令一覧の「右に 15 度回す」（turn_right(15)）を押すと、その行に入るよ。',
    [`${C}ruby1-l0-command-list.step3`]: 'ツールバーの ▶ か緑の旗を押して、ネコが動いて回るか見よう。',
    [`${C}ruby1-l0-command-list.debug1`]: 'turn_right(15)が、move(10)と end のあいだに入っているか見よう。',
    [`${C}ruby1-l0-command-list.debug2`]: '命令一覧が出ないときは、ツールバーの「命令一覧」のスイッチを押そう。',
    'gui.lessons.lesson.ruby1-l1.name': 'キーとクリックで動かそう',

    [`${C}ruby1-l1-read.name`]: 'Rubyを読もう（キーとクリック）',
    [`${C}ruby1-l1-read.task`]:
        'キーを押したときと、ネコを押したときのプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby1-l1-read.step1`]:
        'ブロックとRubyを見比べよう。ハットのブロックは「〜 do」の行、その中のブロックは 1 段下げた行、「end」はかたまりのおわりだよ。',
    [`${C}ruby1-l1-read.step2`]:
        '答えるときは、エディタの行を押そう。行の左の数（行番号）が何行目かだよ。まちがえたら、正しい行が光るよ。',
    [`${C}ruby1-l1-read.step3`]: '答えたら、右向き矢印キーやネコを押して、動かして確かめよう。',
    [`${C}ruby1-l1-read.debug1`]: 'ヒントの絵のブロックと、エディタの行を 1 つずつ見比べよう。',
    [`${C}ruby1-l1-read.quiz1`]: '10 歩動かす',
    [`${C}ruby1-l1-read.quiz2`]: 'このスプライトが押されたとき',
    [`${C}ruby1-l1-read.quiz3`]: '「こんにちは！」と 2 秒言う',

    [`${C}ruby1-l1-edit-say.name`]: '言うことを書きかえよう',
    [`${C}ruby1-l1-edit-say.task`]:
        'エディタで say("こんにちは！", 2)の「こんにちは！」を、自分の言葉に書きかえて、ステージのネコを押そう',
    [`${C}ruby1-l1-edit-say.step1`]:
        '「" "」の中が、ネコの言う言葉だよ。ブロックの白いところと同じで、書きかえられるよ。「"」は消さずに、中の文字だけを書きかえよう。',
    [`${C}ruby1-l1-edit-say.step2`]: '書きかえたら、ステージのネコを押して、言うことが変わったか見よう。',
    [`${C}ruby1-l1-edit-say.debug1`]: '「"」が 2 つそろっているか見よう。',
    [`${C}ruby1-l1-edit-say.debug2`]: 'ネコを押すと動くのは、when_clicked do のかたまりだよ。',

    [`${C}ruby1-l1-edit-key.name`]: 'キーを書きかえよう',
    [`${C}ruby1-l1-edit-key.task`]:
        'when_key_pressed("right arrow")の「right arrow」（右向き矢印キー）を「space」（スペースキー）に書きかえて、そのキーでネコを動かそう',
    [`${C}ruby1-l1-edit-key.step1`]:
        '「"right arrow"」が、ブロックの ▼ で選ぶキーだよ。絵のように「"space"」に書きかえよう。「"a"」のように英字 1 つでもよいよ。',
    [`${C}ruby1-l1-edit-key.step2`]: 'ステージを押してから、書きかえたキーを押して、ネコが動くか見よう。',
    [`${C}ruby1-l1-edit-key.debug1`]: 'キーの名前は英語で書くよ。スペースキーは space、上向き矢印キーは up arrow。',
    [`${C}ruby1-l1-edit-key.debug2`]: 'キーを押す前に、ステージを 1 回押そう。',

    [`${C}ruby1-l1-write.name`]: '旗のプログラムを書こう',
    [`${C}ruby1-l1-write.task`]:
        '白紙のルビータブに、「旗が押されたとき・10 歩動かす・「こんにちは！」と 2 秒言う」のプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby1-l1-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby1-l1-write.step2`]: '「＿＿」のところをうめよう。中の行は 1 段下げて、さいごに end を書くよ。',
    [`${C}ruby1-l1-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、動くか見よう。',
    [`${C}ruby1-l1-write.debug1`]: 'when_flag_clicked do と end が、そろっているか見よう。',
    [`${C}ruby1-l1-write.debug2`]: '赤い波線が出たら、そこを書き直そう。',

    'gui.lessons.lesson.ruby1-l2.name': 'くり返しと、もし',

    [`${C}ruby1-l2-read.name`]: 'Rubyを読もう（くり返しと、もし）',
    [`${C}ruby1-l2-read.task`]:
        '「〜回繰り返す」「ずっと」「もし〜なら、でなければ」のプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby1-l2-read.step1`]:
        'ブロックとRubyを見比べよう。くり返しのブロックは「〜 do」から「end」まで、もしのブロックは「if」から「end」まで。中のブロックは 1 段下がっているよ。',
    [`${C}ruby1-l2-read.step2`]: 'どの「end」が、どのかたまりのおわりかは、行の頭の位置（字下げ）を見るとわかるよ。',
    [`${C}ruby1-l2-read.step3`]: '答えたら、緑の旗やネコを押して、動かして確かめよう。',
    [`${C}ruby1-l2-read.debug1`]: '答えるときは、エディタの行を押そう。まちがえたら、正しい行が光るよ。',
    [`${C}ruby1-l2-read.quiz1`]: '4 回繰り返す',
    [`${C}ruby1-l2-read.quiz2`]: 'ずっと',
    [`${C}ruby1-l2-read.quiz3`]: 'でなければ',

    [`${C}ruby1-l2-edit-times.name`]: '回数と角度を書きかえよう',
    [`${C}ruby1-l2-edit-times.task`]:
        '正方形をかくプログラムの 4.timesを 3.timesに、turn_right(90)を turn_right(120)に書きかえて、緑の旗で三角形にしよう',
    [`${C}ruby1-l2-edit-times.step1`]: '「4.times do」は「4 回繰り返す」。. の前の 4 を 3 に書きかえよう。',
    [`${C}ruby1-l2-edit-times.step2`]: 'turn_right(90)の 90 を 120 に書きかえよう。',
    [`${C}ruby1-l2-edit-times.step3`]: '緑の旗を押して、ネコの動きが三角形になったか見よう。',
    [`${C}ruby1-l2-edit-times.debug1`]: '「4.times」の . は消さずに、数だけを書きかえよう。',
    [`${C}ruby1-l2-edit-times.debug2`]: '3 回で 1 周するには、120 度ずつ回るよ（3 × 120 = 360）。',

    [`${C}ruby1-l2-edit-if.name`]: 'もしのときの言葉を書きかえよう',
    [`${C}ruby1-l2-edit-if.task`]:
        'もしマウスのポインターに触れたなら言う「さわった！」を、自分の言葉に書きかえて、ネコを押してからマウスのポインターを当てよう',
    [`${C}ruby1-l2-edit-if.step1`]:
        'if のすぐ下の行が「もし〜なら」のとき、else の下の行が「でなければ」のときにすることだよ。if の下の say の言葉を書きかえよう。',
    [`${C}ruby1-l2-edit-if.step2`]:
        'ステージのネコを押すと、ずっとのかたまりが動くよ。マウスのポインターをネコに当てたり外したりしてみよう。',
    [`${C}ruby1-l2-edit-if.debug1`]: '書きかえたのは if の下の say か見よう。else の下は「でなければ」のときだよ。',
    [`${C}ruby1-l2-edit-if.debug2`]: '書きかえたあとで、もう一度ネコを押そう。',

    [`${C}ruby1-l2-write.name`]: 'くり返しを書こう',
    [`${C}ruby1-l2-write.task`]:
        '白紙のルビータブに、「旗が押されたとき・10 回繰り返す（10 歩動かす・右に 36 度回す）」のプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby1-l2-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby1-l2-write.step2`]:
        '「＿＿」のところをうめよう。くり返す中の行は、もう 1 段下げるよ。end は 2 つ要るよ。',
    [`${C}ruby1-l2-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、ネコがまるく動くか見よう。',
    [`${C}ruby1-l2-write.debug1`]: 'do と end の数が同じか見よう。',
    [`${C}ruby1-l2-write.debug2`]: '赤い波線が出たら、そこを書き直そう。',

    'gui.lessons.lesson.ruby1-l3.name': '聞いて、覚えて、合図しよう',

    [`${C}ruby1-l3-read.name`]: 'Rubyを読もう（聞く・変数・リスト・メッセージ）',
    [`${C}ruby1-l3-read.task`]:
        '聞いて答えたことを変数とリストに覚えて、メッセージで合図するプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby1-l3-read.step1`]:
        'ブロックとRubyを見比べよう。$ で始まる名前（$count・$talk）が、変数とリストだよ。answer が「答え」のブロック。',
    [`${C}ruby1-l3-read.step2`]:
        'broadcast("message1")でメッセージを送ると、when_receive("message1") doのかたまりが動くよ。',
    [`${C}ruby1-l3-read.step3`]: '答えたら、緑の旗を押してからネコを押して、質問に答えてみよう。',
    [`${C}ruby1-l3-read.debug1`]: '答えるときは、エディタの行を押そう。まちがえたら、正しい行が光るよ。',
    [`${C}ruby1-l3-read.quiz1`]: '聞いて待つ',
    [`${C}ruby1-l3-read.quiz2`]: '答えをリストに追加する',
    [`${C}ruby1-l3-read.quiz3`]: 'メッセージを受け取ったとき',

    [`${C}ruby1-l3-edit-ask.name`]: '聞くことを書きかえよう',
    [`${C}ruby1-l3-edit-ask.task`]: 'ask("なにをはなす？")の質問を、自分の質問に書きかえて、ネコを押して答えよう',
    [`${C}ruby1-l3-edit-ask.step1`]: '「" "」の中が、ネコの聞く質問だよ。中の文字だけを書きかえよう。',
    [`${C}ruby1-l3-edit-ask.step2`]: 'ステージのネコを押して、質問に答えよう。答えをネコが言うよ。',
    [`${C}ruby1-l3-edit-ask.debug1`]: '「"」が 2 つそろっているか見よう。',
    [`${C}ruby1-l3-edit-ask.debug2`]: '答えを入れたら、Enterキーか ✓ を押そう。',

    [`${C}ruby1-l3-edit-count.name`]: '変数の変え方を書きかえよう',
    [`${C}ruby1-l3-edit-count.task`]: '$count += 1の 1 を 10 に書きかえて、ネコを押して質問に答えよう',
    [`${C}ruby1-l3-edit-count.step1`]:
        '「$count += 1」は「count を 1 ずつ変える」。+= のうしろの数が、ふやす数だよ。10 に書きかえよう。',
    [`${C}ruby1-l3-edit-count.step2`]: 'ステージのネコを押して、質問に答えよう。',
    [`${C}ruby1-l3-edit-count.debug1`]: '「+=」は消さずに、うしろの数だけを書きかえよう。',
    [`${C}ruby1-l3-edit-count.debug2`]: 'ネコを押すと動くのは、when_clicked do のかたまりだよ。',

    [`${C}ruby1-l3-write.name`]: '聞いて覚えるプログラムを書こう',
    [`${C}ruby1-l3-write.task`]:
        '白紙のルビータブに、「旗が押されたとき・名前を聞く・答えを変数 $nameにする・$nameを 2 秒言う」のプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby1-l3-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby1-l3-write.step2`]: '「＿＿」のところをうめよう。答えは answer、変数は $name と書くよ。',
    [`${C}ruby1-l3-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、名前を答えよう。',
    [`${C}ruby1-l3-write.debug1`]: '変数の名前の前に $ が付いているか見よう。',
    [`${C}ruby1-l3-write.debug2`]: '赤い波線が出たら、そこを書き直そう。',

    'gui.lessons.lesson.ruby1-l4.name': 'おいかけっこ',

    [`${C}ruby1-l4-read.name`]: 'Rubyを読もう（おいかけっこ）',
    [`${C}ruby1-l4-read.task`]:
        'ネコがネズミを追いかけて、つかまえたら言うプログラムが、Rubyの文で入っているよ（ネズミはマウスのポインターへ行くよ）。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby1-l4-read.step1`]:
        'ブロックとRubyを見比べよう。「ずっと」は loop do、「もし〜なら」は if、「〜にふれた」は touching? だよ。( ) の中の "Mouse1" が ▼ でえらんだネズミだよ。',
    [`${C}ruby1-l4-read.step2`]:
        '答えるときは、エディタの行を押そう。行の左の数（行番号）が何行目かだよ。まちがえたら、正しい行が光るよ。',
    [`${C}ruby1-l4-read.step3`]:
        '答えたら、緑の旗を押して、マウスのポインターを動かそう。ネコがネズミを追いかけるよ。',
    [`${C}ruby1-l4-read.debug1`]:
        'ルビータブに出るのは、えらんでいるネコのプログラムだよ。ネズミのプログラムは、ネズミをえらぶと見えるよ。',
    [`${C}ruby1-l4-read.quiz1`]: 'Mouse1 へ向ける',
    [`${C}ruby1-l4-read.quiz2`]: 'もし Mouse1 にふれたなら',
    [`${C}ruby1-l4-read.quiz3`]: '「つかまえた！」と言う',

    [`${C}ruby1-l4-edit-speed.name`]: '追いかける速さを書きかえよう',
    [`${C}ruby1-l4-edit-speed.task`]: 'move(10)の 10 を 5 に書きかえて、緑の旗でネコの追いかける速さが変わるか見よう',
    [`${C}ruby1-l4-edit-speed.step1`]:
        '「move(10)」は「10 歩動かす」。ずっとくり返すので、( ) の中の数が大きいほど速く追いかけるよ。10 を 5 に書きかえよう。',
    [`${C}ruby1-l4-edit-speed.step2`]:
        '緑の旗を押して、マウスのポインターを動かそう。ネコがゆっくりになったか見よう。',
    [`${C}ruby1-l4-edit-speed.debug1`]: '「( )」は消さずに、中の数だけを書きかえよう。',
    [`${C}ruby1-l4-edit-speed.debug2`]: '速くしたいときは、10 より大きい数にしてもいいよ。',

    [`${C}ruby1-l4-edit-say.name`]: 'つかまえたときの言葉を書きかえよう',
    [`${C}ruby1-l4-edit-say.task`]:
        'say("つかまえた！")の「つかまえた！」を、自分の言葉に書きかえて、緑の旗でネズミをつかまえよう',
    [`${C}ruby1-l4-edit-say.step1`]:
        'if touching?("Mouse1") の下の行が、ネズミにふれたときに言う言葉だよ。「"」は消さずに、中の文字だけを書きかえよう。',
    [`${C}ruby1-l4-edit-say.step2`]:
        '緑の旗を押して、マウスのポインターをネコに近づけよう。ネズミがつかまると言うよ。',
    [`${C}ruby1-l4-edit-say.debug1`]: '「"」が 2 つそろっているか見よう。',
    [`${C}ruby1-l4-edit-say.debug2`]: 'ネズミがにげつづけると言わないよ。マウスのポインターを止めて、ネコを待とう。',

    [`${C}ruby1-l4-write.name`]: '追いかけるプログラムを書こう',
    [`${C}ruby1-l4-write.task`]:
        '白紙のルビータブに、「旗が押されたとき・ずっと・マウスのポインターへ向ける・10 歩動かす」のプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby1-l4-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby1-l4-write.step2`]:
        '「＿＿」のところをうめよう。「ずっと」は loop、マウスのポインターは "_mouse_" と書くよ。中の行は 1 段下げよう。',
    [`${C}ruby1-l4-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、マウスのポインターを動かそう。',
    [`${C}ruby1-l4-write.debug1`]: 'ネコが 1 回しか向かないときは、point_towards と move を loop do の中に入れよう。',
    [`${C}ruby1-l4-write.debug2`]: 'do と end が 2 組そろっているか見よう。赤い波線が出たら、そこを書き直そう。',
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
        'エディタの ひだりに でているのが「めいれいいちらん」だよ。この チャレンジで つかう めいれいが ならんでいるね。ツールバーの「めいれいいちらん」の スイッチで、だしたり しまったり できるよ。いちらんが でていない ときだけ、スイッチを おそう。',
    [`${C}ruby1-l0-command-list.step2`]:
        'move(10)の ぎょうの おわりを おして カーソルを おき、Enter キーで あたらしい ぎょうを つくろう。それから めいれいいちらんの「みぎに 15 ど まわす」（turn_right(15)）を おすと、その ぎょうに はいるよ。',
    [`${C}ruby1-l0-command-list.step3`]: 'ツールバーの ▶ か みどりのはたを おして、ネコが うごいて まわるか みよう。',
    [`${C}ruby1-l0-command-list.debug1`]: 'turn_right(15)が、move(10)と end の あいだに はいっているか みよう。',
    [`${C}ruby1-l0-command-list.debug2`]:
        'めいれいいちらんが でない ときは、ツールバーの「めいれいいちらん」の スイッチを おそう。',
    'gui.lessons.lesson.ruby1-l1.name': 'キーと クリックで うごかそう',

    [`${C}ruby1-l1-read.name`]: 'Ruby を よもう（キーと クリック）',
    [`${C}ruby1-l1-read.task`]:
        'キーを おしたときと、ネコを おしたときの プログラムが、Ruby の ぶんで はいっているよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby1-l1-read.step1`]:
        'ブロックと Ruby を みくらべよう。ハットの ブロックは「〜 do」の ぎょう、その なかの ブロックは 1 だん さげた ぎょう、「end」は かたまりの おわりだよ。',
    [`${C}ruby1-l1-read.step2`]:
        'こたえる ときは、エディタの ぎょうを おそう。ぎょうの ひだりの かず（ぎょうばんごう）が なんぎょうめかだよ。まちがえたら、ただしい ぎょうが ひかるよ。',
    [`${C}ruby1-l1-read.step3`]: 'こたえたら、みぎむきやじるしキーや ネコを おして、うごかして たしかめよう。',
    [`${C}ruby1-l1-read.debug1`]: 'ヒントの えの ブロックと、エディタの ぎょうを 1 つずつ みくらべよう。',
    [`${C}ruby1-l1-read.quiz1`]: '10 ほ うごかす',
    [`${C}ruby1-l1-read.quiz2`]: 'この スプライトが おされたとき',
    [`${C}ruby1-l1-read.quiz3`]: '「こんにちは！」と 2 びょう いう',

    [`${C}ruby1-l1-edit-say.name`]: 'いうことを かきかえよう',
    [`${C}ruby1-l1-edit-say.task`]:
        'エディタで say("こんにちは！", 2) の「こんにちは！」を、じぶんの ことばに かきかえて、ステージの ネコを おそう',
    [`${C}ruby1-l1-edit-say.step1`]:
        '「" "」の なかが、ネコの いう ことばだよ。ブロックの しろい ところと おなじで、かきかえられるよ。「"」は けさずに、なかの もじだけを かきかえよう。',
    [`${C}ruby1-l1-edit-say.step2`]: 'かきかえたら、ステージの ネコを おして、いうことが かわったか みよう。',
    [`${C}ruby1-l1-edit-say.debug1`]: '「"」が 2 つ そろっているか みよう。',
    [`${C}ruby1-l1-edit-say.debug2`]: 'ネコを おすと うごくのは、when_clicked do の かたまりだよ。',

    [`${C}ruby1-l1-edit-key.name`]: 'キーを かきかえよう',
    [`${C}ruby1-l1-edit-key.task`]:
        'when_key_pressed("right arrow") の「right arrow」（みぎむきやじるしキー）を「space」（スペースキー）に かきかえて、その キーで ネコを うごかそう',
    [`${C}ruby1-l1-edit-key.step1`]:
        '「"right arrow"」が、ブロックの ▼ で えらぶ キーだよ。えのように「"space"」に かきかえよう。「"a"」のように えいじ 1 つでも よいよ。',
    [`${C}ruby1-l1-edit-key.step2`]: 'ステージを おしてから、かきかえた キーを おして、ネコが うごくか みよう。',
    [`${C}ruby1-l1-edit-key.debug1`]:
        'キーの なまえは えいごで かくよ。スペースキーは space、うえむきやじるしキーは up arrow。',
    [`${C}ruby1-l1-edit-key.debug2`]: 'キーを おす まえに、ステージを 1 かい おそう。',

    [`${C}ruby1-l1-write.name`]: 'はたの プログラムを かこう',
    [`${C}ruby1-l1-write.task`]:
        'はくしの ルビータブに、「はたが おされたとき・10 ほ うごかす・「こんにちは！」と 2 びょう いう」の プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby1-l1-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby1-l1-write.step2`]:
        '「＿＿」の ところを うめよう。なかの ぎょうは 1 だん さげて、さいごに end を かくよ。',
    [`${C}ruby1-l1-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、うごくか みよう。',
    [`${C}ruby1-l1-write.debug1`]: 'when_flag_clicked do と end が、そろっているか みよう。',
    [`${C}ruby1-l1-write.debug2`]: 'あかい なみせんが でたら、そこを かきなおそう。',

    'gui.lessons.lesson.ruby1-l2.name': 'くりかえしと、もし',

    [`${C}ruby1-l2-read.name`]: 'Ruby を よもう（くりかえしと、もし）',
    [`${C}ruby1-l2-read.task`]:
        '「〜かい くりかえす」「ずっと」「もし〜なら、でなければ」の プログラムが、Ruby の ぶんで はいっているよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby1-l2-read.step1`]:
        'ブロックと Ruby を みくらべよう。くりかえしの ブロックは「〜 do」から「end」まで、もしの ブロックは「if」から「end」まで。なかの ブロックは 1 だん さがっているよ。',
    [`${C}ruby1-l2-read.step2`]:
        'どの「end」が、どの かたまりの おわりかは、ぎょうの あたまの いち（じさげ）を みると わかるよ。',
    [`${C}ruby1-l2-read.step3`]: 'こたえたら、みどりのはたや ネコを おして、うごかして たしかめよう。',
    [`${C}ruby1-l2-read.debug1`]:
        'こたえる ときは、エディタの ぎょうを おそう。まちがえたら、ただしい ぎょうが ひかるよ。',
    [`${C}ruby1-l2-read.quiz1`]: '4 かい くりかえす',
    [`${C}ruby1-l2-read.quiz2`]: 'ずっと',
    [`${C}ruby1-l2-read.quiz3`]: 'でなければ',

    [`${C}ruby1-l2-edit-times.name`]: 'かいすうと かくどを かきかえよう',
    [`${C}ruby1-l2-edit-times.task`]:
        'せいほうけいを かく プログラムの 4.times を 3.times に、turn_right(90) を turn_right(120) に かきかえて、みどりのはたで さんかくけいに しよう',
    [`${C}ruby1-l2-edit-times.step1`]: '「4.times do」は「4 かい くりかえす」。. の まえの 4 を 3 に かきかえよう。',
    [`${C}ruby1-l2-edit-times.step2`]: 'turn_right(90) の 90 を 120 に かきかえよう。',
    [`${C}ruby1-l2-edit-times.step3`]: 'みどりのはたを おして、ネコの うごきが さんかくけいに なったか みよう。',
    [`${C}ruby1-l2-edit-times.debug1`]: '「4.times」の . は けさずに、かずだけを かきかえよう。',
    [`${C}ruby1-l2-edit-times.debug2`]: '3 かいで 1 しゅう するには、120 どずつ まわるよ（3 × 120 = 360）。',

    [`${C}ruby1-l2-edit-if.name`]: 'もしの ときの ことばを かきかえよう',
    [`${C}ruby1-l2-edit-if.task`]:
        'もし マウスの ポインターに ふれたなら いう「さわった！」を、じぶんの ことばに かきかえて、ネコを おしてから マウスの ポインターを あてよう',
    [`${C}ruby1-l2-edit-if.step1`]:
        'if の すぐ したの ぎょうが「もし〜なら」の とき、else の したの ぎょうが「でなければ」の ときに することだよ。if の したの say の ことばを かきかえよう。',
    [`${C}ruby1-l2-edit-if.step2`]:
        'ステージの ネコを おすと、ずっとの かたまりが うごくよ。マウスの ポインターを ネコに あてたり はずしたり してみよう。',
    [`${C}ruby1-l2-edit-if.debug1`]:
        'かきかえたのは if の したの say か みよう。else の したは「でなければ」の ときだよ。',
    [`${C}ruby1-l2-edit-if.debug2`]: 'かきかえた あとで、もう いちど ネコを おそう。',

    [`${C}ruby1-l2-write.name`]: 'くりかえしを かこう',
    [`${C}ruby1-l2-write.task`]:
        'はくしの ルビータブに、「はたが おされたとき・10 かい くりかえす（10 ほ うごかす・みぎに 36 ど まわす）」の プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby1-l2-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby1-l2-write.step2`]:
        '「＿＿」の ところを うめよう。くりかえす なかの ぎょうは、もう 1 だん さげるよ。end は 2 つ いるよ。',
    [`${C}ruby1-l2-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、ネコが まるく うごくか みよう。',
    [`${C}ruby1-l2-write.debug1`]: 'do と end の かずが おなじか みよう。',
    [`${C}ruby1-l2-write.debug2`]: 'あかい なみせんが でたら、そこを かきなおそう。',

    'gui.lessons.lesson.ruby1-l3.name': 'きいて、おぼえて、あいずしよう',

    [`${C}ruby1-l3-read.name`]: 'Ruby を よもう（きく・へんすう・リスト・メッセージ）',
    [`${C}ruby1-l3-read.task`]:
        'きいて こたえた ことを へんすうと リストに おぼえて、メッセージで あいずする プログラムが、Ruby の ぶんで はいっているよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby1-l3-read.step1`]:
        'ブロックと Ruby を みくらべよう。$ で はじまる なまえ（$count・$talk）が、へんすうと リストだよ。answer が「こたえ」の ブロック。',
    [`${C}ruby1-l3-read.step2`]:
        'broadcast("message1") で メッセージを おくると、when_receive("message1") do の かたまりが うごくよ。',
    [`${C}ruby1-l3-read.step3`]: 'こたえたら、みどりのはたを おしてから ネコを おして、しつもんに こたえて みよう。',
    [`${C}ruby1-l3-read.debug1`]:
        'こたえる ときは、エディタの ぎょうを おそう。まちがえたら、ただしい ぎょうが ひかるよ。',
    [`${C}ruby1-l3-read.quiz1`]: 'きいて まつ',
    [`${C}ruby1-l3-read.quiz2`]: 'こたえを リストに ついかする',
    [`${C}ruby1-l3-read.quiz3`]: 'メッセージを うけとったとき',

    [`${C}ruby1-l3-edit-ask.name`]: 'きくことを かきかえよう',
    [`${C}ruby1-l3-edit-ask.task`]:
        'ask("なにをはなす？") の しつもんを、じぶんの しつもんに かきかえて、ネコを おして こたえよう',
    [`${C}ruby1-l3-edit-ask.step1`]: '「" "」の なかが、ネコの きく しつもんだよ。なかの もじだけを かきかえよう。',
    [`${C}ruby1-l3-edit-ask.step2`]: 'ステージの ネコを おして、しつもんに こたえよう。こたえを ネコが いうよ。',
    [`${C}ruby1-l3-edit-ask.debug1`]: '「"」が 2 つ そろっているか みよう。',
    [`${C}ruby1-l3-edit-ask.debug2`]: 'こたえを いれたら、Enter キーか ✓ を おそう。',

    [`${C}ruby1-l3-edit-count.name`]: 'へんすうの かえかたを かきかえよう',
    [`${C}ruby1-l3-edit-count.task`]: '$count += 1 の 1 を 10 に かきかえて、ネコを おして しつもんに こたえよう',
    [`${C}ruby1-l3-edit-count.step1`]:
        '「$count += 1」は「count を 1 ずつ かえる」。+= の うしろの かずが、ふやす かずだよ。10 に かきかえよう。',
    [`${C}ruby1-l3-edit-count.step2`]: 'ステージの ネコを おして、しつもんに こたえよう。',
    [`${C}ruby1-l3-edit-count.debug1`]: '「+=」は けさずに、うしろの かずだけを かきかえよう。',
    [`${C}ruby1-l3-edit-count.debug2`]: 'ネコを おすと うごくのは、when_clicked do の かたまりだよ。',

    [`${C}ruby1-l3-write.name`]: 'きいて おぼえる プログラムを かこう',
    [`${C}ruby1-l3-write.task`]:
        'はくしの ルビータブに、「はたが おされたとき・なまえを きく・こたえを へんすう $name に する・$name を 2 びょう いう」の プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby1-l3-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby1-l3-write.step2`]: '「＿＿」の ところを うめよう。こたえは answer、へんすうは $name と かくよ。',
    [`${C}ruby1-l3-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、なまえを こたえよう。',
    [`${C}ruby1-l3-write.debug1`]: 'へんすうの なまえの まえに $ が ついているか みよう。',
    [`${C}ruby1-l3-write.debug2`]: 'あかい なみせんが でたら、そこを かきなおそう。',

    'gui.lessons.lesson.ruby1-l4.name': 'おいかけっこ',

    [`${C}ruby1-l4-read.name`]: 'Ruby を よもう（おいかけっこ）',
    [`${C}ruby1-l4-read.task`]:
        'ネコが ネズミを おいかけて、つかまえたら いう プログラムが、Ruby の ぶんで はいっているよ（ネズミは マウスのポインターへ いくよ）。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby1-l4-read.step1`]:
        'ブロックと Ruby を みくらべよう。「ずっと」は loop do、「もし〜なら」は if、「〜に ふれた」は touching? だよ。( ) の なかの "Mouse1" が ▼ で えらんだ ネズミだよ。',
    [`${C}ruby1-l4-read.step2`]:
        'こたえる ときは、エディタの ぎょうを おそう。ぎょうの ひだりの かず（ぎょうばんごう）が なんぎょうめかだよ。まちがえたら、ただしい ぎょうが ひかるよ。',
    [`${C}ruby1-l4-read.step3`]:
        'こたえたら、みどりのはたを おして、マウスのポインターを うごかそう。ネコが ネズミを おいかけるよ。',
    [`${C}ruby1-l4-read.debug1`]:
        'ルビータブに でるのは、えらんでいる ネコの プログラムだよ。ネズミの プログラムは、ネズミを えらぶと みえるよ。',
    [`${C}ruby1-l4-read.quiz1`]: 'Mouse1 へ むける',
    [`${C}ruby1-l4-read.quiz2`]: 'もし Mouse1 に ふれたなら',
    [`${C}ruby1-l4-read.quiz3`]: '「つかまえた！」と いう',

    [`${C}ruby1-l4-edit-speed.name`]: 'おいかける はやさを かきかえよう',
    [`${C}ruby1-l4-edit-speed.task`]:
        'move(10) の 10 を 5 に かきかえて、みどりのはたで ネコの おいかける はやさが かわるか みよう',
    [`${C}ruby1-l4-edit-speed.step1`]:
        '「move(10)」は「10 ほ うごかす」。ずっと くりかえすので、( ) の なかの かずが おおきいほど はやく おいかけるよ。10 を 5 に かきかえよう。',
    [`${C}ruby1-l4-edit-speed.step2`]:
        'みどりのはたを おして、マウスのポインターを うごかそう。ネコが ゆっくりに なったか みよう。',
    [`${C}ruby1-l4-edit-speed.debug1`]: '「( )」は けさずに、なかの かずだけを かきかえよう。',
    [`${C}ruby1-l4-edit-speed.debug2`]: 'はやく したい ときは、10 より おおきい かずに しても いいよ。',

    [`${C}ruby1-l4-edit-say.name`]: 'つかまえた ときの ことばを かきかえよう',
    [`${C}ruby1-l4-edit-say.task`]:
        'say("つかまえた！") の「つかまえた！」を、じぶんの ことばに かきかえて、みどりのはたで ネズミを つかまえよう',
    [`${C}ruby1-l4-edit-say.step1`]:
        'if touching?("Mouse1") の したの ぎょうが、ネズミに ふれた ときに いう ことばだよ。「"」は けさずに、なかの もじだけを かきかえよう。',
    [`${C}ruby1-l4-edit-say.step2`]:
        'みどりのはたを おして、マウスのポインターを ネコに ちかづけよう。ネズミが つかまると いうよ。',
    [`${C}ruby1-l4-edit-say.debug1`]: '「"」が 2 つ そろっているか みよう。',
    [`${C}ruby1-l4-edit-say.debug2`]:
        'ネズミが にげつづけると いわないよ。マウスのポインターを とめて、ネコを まとう。',

    [`${C}ruby1-l4-write.name`]: 'おいかける プログラムを かこう',
    [`${C}ruby1-l4-write.task`]:
        'はくしの ルビータブに、「はたが おされたとき・ずっと・マウスのポインターへ むける・10 ほ うごかす」の プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby1-l4-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby1-l4-write.step2`]:
        '「＿＿」の ところを うめよう。「ずっと」は loop、マウスのポインターは "_mouse_" と かくよ。なかの ぎょうは 1 だん さげよう。',
    [`${C}ruby1-l4-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、マウスのポインターを うごかそう。',
    [`${C}ruby1-l4-write.debug1`]:
        'ネコが 1 かいしか むかない ときは、point_towards と move を loop do の なかに いれよう。',
    [`${C}ruby1-l4-write.debug2`]:
        'do と end が 2 くみ そろっているか みよう。あかい なみせんが でたら、そこを かきなおそう。',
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
        'The "Command list" is at the left of the editor. It lists the commands of this challenge. The "Command list" switch on the toolbar shows and hides it. Click the switch only if the list is not shown.',
    [`${C}ruby1-l0-command-list.step2`]:
        'Click the end of the line move(10) to put the cursor there, and press Enter to make a new line. Then click turn_right(15) in the list to put it there.',
    [`${C}ruby1-l0-command-list.step3`]:
        'Click ▶ on the toolbar or the green flag, and see if the cat moves and turns.',
    [`${C}ruby1-l0-command-list.debug1`]: 'Check that turn_right(15) is between move(10) and end.',
    [`${C}ruby1-l0-command-list.debug2`]:
        'If the list does not show up, click the "Command list" switch on the toolbar.',
    'gui.lessons.lesson.ruby1-l1.name': 'Move with keys and clicks',

    [`${C}ruby1-l1-read.name`]: 'Read Ruby (keys and clicks)',
    [`${C}ruby1-l1-read.task`]:
        'The programs for a key and for a click on the cat are in Ruby.\nCompare them with the blocks in the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby1-l1-read.step1`]:
        'Compare the blocks with the Ruby. A hat block is the line "... do", the blocks in it are the lines one step in, and "end" closes the group.',
    [`${C}ruby1-l1-read.step2`]:
        'To answer, click the line in the editor. The number on the left of a line is its line number. If you are wrong, the right line glows.',
    [`${C}ruby1-l1-read.step3`]: 'After you answer, press the right arrow key or click the cat to see it run.',
    [`${C}ruby1-l1-read.debug1`]: 'Compare the blocks in the picture with the lines of the editor, one by one.',
    [`${C}ruby1-l1-read.quiz1`]: 'move (10) steps',
    [`${C}ruby1-l1-read.quiz2`]: 'when this sprite clicked',
    [`${C}ruby1-l1-read.quiz3`]: 'say (Hello!) for (2) seconds',

    [`${C}ruby1-l1-edit-say.name`]: 'Change what the cat says',
    [`${C}ruby1-l1-edit-say.task`]:
        'In the editor, change "Hello!" of say("Hello!", 2) to your own words, and click the cat on the Stage',
    [`${C}ruby1-l1-edit-say.step1`]:
        'The words between the quotes are what the cat says. You can change them, like the white part of a block. Keep the quotes and change the words only.',
    [`${C}ruby1-l1-edit-say.step2`]: 'Then click the cat on the Stage and see if it says your words.',
    [`${C}ruby1-l1-edit-say.debug1`]: 'Check that there are two quotes (").',
    [`${C}ruby1-l1-edit-say.debug2`]: 'A click on the cat runs the group when_clicked do.',

    [`${C}ruby1-l1-edit-key.name`]: 'Change the key',
    [`${C}ruby1-l1-edit-key.task`]:
        'Change "right arrow" of when_key_pressed("right arrow") to "space", and move the cat with that key',
    [`${C}ruby1-l1-edit-key.step1`]:
        '"right arrow" is the key you choose with ▼ of the block. Change it to "space", as in the picture. A letter such as "a" is fine too.',
    [`${C}ruby1-l1-edit-key.step2`]: 'Click the Stage, then press your key and see if the cat moves.',
    [`${C}ruby1-l1-edit-key.debug1`]: 'Key names are in English: space, up arrow, a...',
    [`${C}ruby1-l1-edit-key.debug2`]: 'Click the Stage once before you press the key.',

    [`${C}ruby1-l1-write.name`]: 'Write a program for the flag',
    [`${C}ruby1-l1-write.task`]:
        'In the blank Ruby tab, write "when green flag clicked, move (10) steps, say (Hello!) for (2) seconds", and run it with the green flag',
    [`${C}ruby1-l1-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby1-l1-write.step2`]: 'Fill in the "＿＿". Put the lines inside one step in, and write end at the end.',
    [`${C}ruby1-l1-write.step3`]: 'Click ▶ of the toolbar or the green flag and see if it runs.',
    [`${C}ruby1-l1-write.debug1`]: 'Check that when_flag_clicked do has its end.',
    [`${C}ruby1-l1-write.debug2`]: 'If a red wavy line shows, fix that part.',

    'gui.lessons.lesson.ruby1-l2.name': 'Repeat and if',

    [`${C}ruby1-l2-read.name`]: 'Read Ruby (repeat and if)',
    [`${C}ruby1-l2-read.task`]:
        'A program with "repeat", "forever" and "if ... else" is in Ruby.\nCompare it with the blocks in the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby1-l2-read.step1`]:
        'Compare the blocks with the Ruby. A repeat block goes from "... do" to "end", and an if block from "if" to "end". The blocks inside are one step in.',
    [`${C}ruby1-l2-read.step2`]: 'Which "end" closes which group? Look at where each line starts (the indent).',
    [`${C}ruby1-l2-read.step3`]: 'After you answer, click the green flag or the cat to see it run.',
    [`${C}ruby1-l2-read.debug1`]: 'To answer, click the line in the editor. If you are wrong, the right line glows.',
    [`${C}ruby1-l2-read.quiz1`]: 'repeat (4)',
    [`${C}ruby1-l2-read.quiz2`]: 'forever',
    [`${C}ruby1-l2-read.quiz3`]: 'else',

    [`${C}ruby1-l2-edit-times.name`]: 'Change the times and the degrees',
    [`${C}ruby1-l2-edit-times.task`]:
        'In the program of a square, change 4.times to 3.times and turn_right(90) to turn_right(120), and make a triangle with the green flag',
    [`${C}ruby1-l2-edit-times.step1`]: '"4.times do" is "repeat (4)". Change the 4 before the dot to 3.',
    [`${C}ruby1-l2-edit-times.step2`]: 'Change 90 of turn_right(90) to 120.',
    [`${C}ruby1-l2-edit-times.step3`]: 'Click the green flag and see if the cat moves in a triangle.',
    [`${C}ruby1-l2-edit-times.debug1`]: 'Keep the dot of "4.times" and change the number only.',
    [`${C}ruby1-l2-edit-times.debug2`]: 'To go around in 3 turns, turn 120 degrees each (3 × 120 = 360).',

    [`${C}ruby1-l2-edit-if.name`]: 'Change the words of if',
    [`${C}ruby1-l2-edit-if.task`]:
        'Change "Touched!", which the cat says if it touches the mouse pointer, to your own words. Click the cat, then touch it with the mouse pointer',
    [`${C}ruby1-l2-edit-if.step1`]:
        'The line right under if runs when the condition is true, and the line under else runs when it is not. Change the words of the say under if.',
    [`${C}ruby1-l2-edit-if.step2`]:
        'A click on the cat runs the forever group. Move the mouse pointer onto the cat and away.',
    [`${C}ruby1-l2-edit-if.debug1`]: 'Check that you changed the say under if. The one under else is for "not".',
    [`${C}ruby1-l2-edit-if.debug2`]: 'After you change it, click the cat again.',

    [`${C}ruby1-l2-write.name`]: 'Write a repeat',
    [`${C}ruby1-l2-write.task`]:
        'In the blank Ruby tab, write "when green flag clicked, repeat (10) (move (10) steps, turn right (36) degrees)", and run it with the green flag',
    [`${C}ruby1-l2-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby1-l2-write.step2`]:
        'Fill in the "＿＿". The lines inside repeat go one more step in. You need two ends.',
    [`${C}ruby1-l2-write.step3`]: 'Click ▶ of the toolbar or the green flag and see if the cat goes around.',
    [`${C}ruby1-l2-write.debug1`]: 'Check that there are as many end as do.',
    [`${C}ruby1-l2-write.debug2`]: 'If a red wavy line shows, fix that part.',

    'gui.lessons.lesson.ruby1-l3.name': 'Ask, remember and send a message',

    [`${C}ruby1-l3-read.name`]: 'Read Ruby (ask, variables, lists, messages)',
    [`${C}ruby1-l3-read.task`]:
        'A program that keeps the answer in a variable and a list and sends a message is in Ruby.\nCompare it with the blocks in the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby1-l3-read.step1`]:
        'Compare the blocks with the Ruby. The names with $ ($count, $talk) are a variable and a list. answer is the "answer" block.',
    [`${C}ruby1-l3-read.step2`]:
        'broadcast("message1") sends a message, and the group when_receive("message1") do runs.',
    [`${C}ruby1-l3-read.step3`]:
        'After you answer, click the green flag, then click the cat and answer the question.',
    [`${C}ruby1-l3-read.debug1`]: 'To answer, click the line in the editor. If you are wrong, the right line glows.',
    [`${C}ruby1-l3-read.quiz1`]: 'ask and wait',
    [`${C}ruby1-l3-read.quiz2`]: 'add (answer) to the list',
    [`${C}ruby1-l3-read.quiz3`]: 'when I receive',

    [`${C}ruby1-l3-edit-ask.name`]: 'Change the question',
    [`${C}ruby1-l3-edit-ask.task`]:
        'Change the question of ask("What do you say?") to your own question, click the cat and answer it',
    [`${C}ruby1-l3-edit-ask.step1`]: 'The words between the quotes are the question. Change the words only.',
    [`${C}ruby1-l3-edit-ask.step2`]: 'Click the cat on the Stage and answer the question. The cat says your answer.',
    [`${C}ruby1-l3-edit-ask.debug1`]: 'Check that there are two quotes (").',
    [`${C}ruby1-l3-edit-ask.debug2`]: 'After you type the answer, press Enter or ✓.',

    [`${C}ruby1-l3-edit-count.name`]: 'Change how the variable changes',
    [`${C}ruby1-l3-edit-count.task`]: 'Change 1 of $count += 1 to 10, click the cat and answer the question',
    [`${C}ruby1-l3-edit-count.step1`]:
        '"$count += 1" is "change count by 1". The number after += is how much it grows. Change it to 10.',
    [`${C}ruby1-l3-edit-count.step2`]: 'Click the cat on the Stage and answer the question.',
    [`${C}ruby1-l3-edit-count.debug1`]: 'Keep "+=" and change the number after it only.',
    [`${C}ruby1-l3-edit-count.debug2`]: 'A click on the cat runs the group when_clicked do.',

    [`${C}ruby1-l3-write.name`]: 'Write a program that asks and remembers',
    [`${C}ruby1-l3-write.task`]:
        'In the blank Ruby tab, write "when green flag clicked, ask the name, set the variable $name to the answer, say $name for 2 seconds", and run it with the green flag',
    [`${C}ruby1-l3-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby1-l3-write.step2`]: 'Fill in the "＿＿". The answer is answer, and the variable is $name.',
    [`${C}ruby1-l3-write.step3`]: 'Click ▶ of the toolbar or the green flag, and answer your name.',
    [`${C}ruby1-l3-write.debug1`]: 'Check that the name of the variable starts with $.',
    [`${C}ruby1-l3-write.debug2`]: 'If a red wavy line shows, fix that part.',

    'gui.lessons.lesson.ruby1-l4.name': 'Tag',

    [`${C}ruby1-l4-read.name`]: 'Read Ruby (tag)',
    [`${C}ruby1-l4-read.task`]:
        'The program in Ruby makes the cat chase the mouse and say something when it catches it (the mouse goes to the mouse pointer).\nCompare it with the blocks of the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby1-l4-read.step1`]:
        'Compare the blocks and Ruby. "forever" is loop do, "if" is if, and "touching" is touching?. "Mouse1" in ( ) is the mouse you chose with ▼.',
    [`${C}ruby1-l4-read.step2`]:
        'To answer, click the line in the editor. The number at the left (the line number) tells which line it is. If you are wrong, the right line glows.',
    [`${C}ruby1-l4-read.step3`]:
        'After you answer, click the green flag and move the mouse pointer. The cat chases the mouse.',
    [`${C}ruby1-l4-read.debug1`]:
        "The Ruby tab shows the program of the cat you chose. Choose the mouse to see the mouse's program.",
    [`${C}ruby1-l4-read.quiz1`]: 'point towards (Mouse1)',
    [`${C}ruby1-l4-read.quiz2`]: 'if touching (Mouse1)',
    [`${C}ruby1-l4-read.quiz3`]: 'say (Caught you!)',

    [`${C}ruby1-l4-edit-speed.name`]: 'Change how fast the cat chases',
    [`${C}ruby1-l4-edit-speed.task`]:
        'Change 10 of move(10) to 5, and see with the green flag if the cat chases at another speed',
    [`${C}ruby1-l4-edit-speed.step1`]:
        '"move(10)" is "move (10) steps". It repeats forever, so the bigger the number in ( ), the faster it chases. Change 10 to 5.',
    [`${C}ruby1-l4-edit-speed.step2`]: 'Click the green flag and move the mouse pointer. See if the cat goes slower.',
    [`${C}ruby1-l4-edit-speed.debug1`]: 'Keep "( )" and change the number in it only.',
    [`${C}ruby1-l4-edit-speed.debug2`]: 'To make it faster, you can use a number bigger than 10.',

    [`${C}ruby1-l4-edit-say.name`]: 'Change the words when the cat catches',
    [`${C}ruby1-l4-edit-say.task`]:
        'Change "Caught you!" of say("Caught you!") to your own words, and catch the mouse with the green flag',
    [`${C}ruby1-l4-edit-say.step1`]:
        'The line under if touching?("Mouse1") has the words said when the cat touches the mouse. Keep the " and change the words in them only.',
    [`${C}ruby1-l4-edit-say.step2`]:
        'Click the green flag and move the mouse pointer near the cat. The cat says it when it catches the mouse.',
    [`${C}ruby1-l4-edit-say.debug1`]: 'Check that you have two ".',
    [`${C}ruby1-l4-edit-say.debug2`]:
        'The cat does not say it while the mouse keeps running away. Stop the mouse pointer and wait for the cat.',

    [`${C}ruby1-l4-write.name`]: 'Write a program to chase',
    [`${C}ruby1-l4-write.task`]:
        'In the blank Ruby tab, write "when green flag clicked, forever, point towards the mouse pointer, move 10 steps", and run it with the green flag',
    [`${C}ruby1-l4-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby1-l4-write.step2`]:
        'Fill in the "＿＿". "forever" is loop, and the mouse pointer is "_mouse_". Indent the lines inside.',
    [`${C}ruby1-l4-write.step3`]: 'Click ▶ of the toolbar or the green flag, and move the mouse pointer.',
    [`${C}ruby1-l4-write.debug1`]: 'If the cat turns only once, put point_towards and move inside loop do.',
    [`${C}ruby1-l4-write.debug2`]:
        'Check that you have two pairs of do and end. If a red wavy line shows, fix that part.',
};
