// Ruby のコース R2「正多角形をかこう（Ruby）」（算数・小学 5 年生〜・#3048・EPIC #2806）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 書き方は R1（ruby.locale.js）と同じ。図形の名前と角度の言い方は、ブロックのコース（polygon.locale.js）と同じ。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.seitakakkei-wo-kakou-ruby.name': '正多角形をかこう（Ruby）',
    'gui.lessons.course.seitakakkei-wo-kakou-ruby.description':
        'ペンで正多角形をかくプログラムをRubyで読み、数を書きかえて形を変え、自分で書くよ。角度は 360 ÷ 角の数で計算し、角の数は変数にするよ。',

    'gui.lessons.lesson.ruby2-l1.name': 'くり返しで正多角形をかこう',

    [`${C}ruby2-l1-read.name`]: 'Rubyを読もう（ペンとくり返し）',
    [`${C}ruby2-l1-read.task`]:
        '正方形をかくプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby2-l1-read.step1`]:
        'ブロックとRubyを見比べよう。pen.clear は「全部消す」、pen.down は「ペンを下ろす」。「4.times do」から「end」までが「4 回繰り返す」だよ。',
    [`${C}ruby2-l1-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby2-l1-read.step3`]: '答えたら、緑の旗を押して、正方形がかけるか確かめよう。',
    [`${C}ruby2-l1-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby2-l1-read.quiz1`]: 'ペンを下ろす',
    [`${C}ruby2-l1-read.quiz2`]: '4 回繰り返す',
    [`${C}ruby2-l1-read.quiz3`]: '左に 90 度回す',

    [`${C}ruby2-l1-edit-hexagon.name`]: '正六角形にしよう',
    [`${C}ruby2-l1-edit-hexagon.task`]:
        '正方形をかくプログラムの 4.timesを 6.timesに、turn_left(90)を turn_left(60)に書きかえて、緑の旗で正六角形をかこう',
    [`${C}ruby2-l1-edit-hexagon.step1`]:
        '「4.times do」の 4 を 6 に書きかえよう。. は消さずに、数だけを書きかえるよ。',
    [`${C}ruby2-l1-edit-hexagon.step2`]: 'turn_left(90)の 90 を 60 に書きかえよう。',
    [`${C}ruby2-l1-edit-hexagon.step3`]: '緑の旗を押して、正六角形がかけたか見よう。',
    [`${C}ruby2-l1-edit-hexagon.debug1`]: '6 回で 1 周するには、60 度ずつ回るよ（6 × 60 = 360）。',
    [`${C}ruby2-l1-edit-hexagon.debug2`]: '2 か所とも書きかえたか見よう。',

    [`${C}ruby2-l1-edit-size.name`]: '大きさを変えよう',
    [`${C}ruby2-l1-edit-size.task`]:
        'move(100)の 100 を、50 などほかの数に書きかえて、緑の旗で大きさのちがう正方形をかこう',
    [`${C}ruby2-l1-edit-size.step1`]: 'move(100)の 100 が、1 つの辺の長さだよ。( ) の中の数を書きかえよう。',
    [`${C}ruby2-l1-edit-size.step2`]: '緑の旗を押して、正方形の大きさが変わったか見よう。',
    [`${C}ruby2-l1-edit-size.debug1`]: '大きすぎると、ステージからはみ出すよ。150 くらいまでにしよう。',
    [`${C}ruby2-l1-edit-size.debug2`]: '( ) は消さずに、中の数だけを書きかえよう。',

    [`${C}ruby2-l1-write.name`]: '正三角形を書こう',
    [`${C}ruby2-l1-write.task`]:
        '白紙のルビータブに、正三角形をかくプログラム（全部消す・ペンを下ろす・3 回繰り返す）を書いて、緑の旗で動かそう',
    [`${C}ruby2-l1-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby2-l1-write.step2`]:
        '「＿＿」のところをうめよう。正三角形の角は 60 度だけど、ネコが回るのは 180 − 60 = 120 度だよ。',
    [`${C}ruby2-l1-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、正三角形がかけるか見よう。',
    [`${C}ruby2-l1-write.debug1`]: 'do と end の数が同じか見よう。',
    [`${C}ruby2-l1-write.debug2`]: 'pen.down を書かないと、線がかけないよ。',

    'gui.lessons.lesson.ruby2-l2.name': '角度を計算しよう',

    [`${C}ruby2-l2-read.name`]: 'Rubyを読もう（角度の計算）',
    [`${C}ruby2-l2-read.task`]:
        '正六角形をかくプログラムが、Rubyの文で入っているよ。回る角度を 360 / 6 と計算しているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby2-l2-read.step1`]:
        'ブロックとRubyを見比べよう。Rubyでは「÷」を「/」と書くよ。360 / 6 は、1 周の 360 度を 6 つに分けた 60 度だよ。',
    [`${C}ruby2-l2-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby2-l2-read.step3`]: '答えたら、緑の旗を押して、正六角形がかけるか確かめよう。',
    [`${C}ruby2-l2-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby2-l2-read.quiz1`]: '全部消す',
    [`${C}ruby2-l2-read.quiz2`]: '6 回繰り返す',
    [`${C}ruby2-l2-read.quiz3`]: '左に（360 ÷ 6）度回す',

    [`${C}ruby2-l2-edit-octagon.name`]: '正八角形にしよう',
    [`${C}ruby2-l2-edit-octagon.task`]:
        '6.timesを 8.timesに、360 / 6を 360 / 8に書きかえて、緑の旗で正八角形をかこう。角度は計算しなくてよいよ',
    [`${C}ruby2-l2-edit-octagon.step1`]: '「6.times do」の 6 を 8 に書きかえよう。',
    [`${C}ruby2-l2-edit-octagon.step2`]:
        'turn_left(360 / 6)の 6 も 8 に書きかえよう。回る角度は、コンピューターが計算するよ。',
    [`${C}ruby2-l2-edit-octagon.step3`]: '緑の旗を押して、正八角形がかけたか見よう。',
    [`${C}ruby2-l2-edit-octagon.debug1`]: '6 を書きかえるところは 2 か所あるよ。',
    [`${C}ruby2-l2-edit-octagon.debug2`]: '360 は書きかえないよ（1 周は 360 度）。',

    [`${C}ruby2-l2-edit-circle.name`]: '円に近づけよう',
    [`${C}ruby2-l2-edit-circle.task`]:
        '角の数を 36 にして（36.timesと 360 / 36）、move(60)を move(10)に書きかえて、緑の旗で円に近い形をかこう',
    [`${C}ruby2-l2-edit-circle.step1`]: '「6.times do」の 6 と、360 / 6 の 6 を、36 に書きかえよう。',
    [`${C}ruby2-l2-edit-circle.step2`]: '角が多いと大きくなるので、move(60)の 60 を 10 にして、辺を短くしよう。',
    [`${C}ruby2-l2-edit-circle.step3`]: '緑の旗を押して、円に近い形になったか見よう。',
    [`${C}ruby2-l2-edit-circle.debug1`]: 'ステージからはみ出したら、move の数を小さくしよう。',
    [`${C}ruby2-l2-edit-circle.debug2`]: '36 に書きかえるところは 2 か所あるよ。',

    [`${C}ruby2-l2-write.name`]: '正十角形を書こう',
    [`${C}ruby2-l2-write.task`]:
        '白紙のルビータブに、正十角形をかくプログラムを書いて、緑の旗で動かそう。回る角度は 360 / 10 と計算しよう',
    [`${C}ruby2-l2-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby2-l2-write.step2`]: '「＿＿」のところをうめよう。角の数は 10 だよ。',
    [`${C}ruby2-l2-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、正十角形がかけるか見よう。',
    [`${C}ruby2-l2-write.debug1`]: '「÷」は「/」と書くよ。',
    [`${C}ruby2-l2-write.debug2`]: 'do と end の数が同じか見よう。',

    'gui.lessons.lesson.ruby2-l3.name': '変数で形を変えよう',

    [`${C}ruby2-l3-read.name`]: 'Rubyを読もう（変数）',
    [`${C}ruby2-l3-read.task`]:
        '角の数を変数 $nに入れて、正六角形をかくプログラムが、Rubyの文で入っているよ。\nヒントのブロックと見比べて、問いの命令が何行目かを、エディタの行を押して答えよう',
    [`${C}ruby2-l3-read.step1`]:
        'ブロックとRubyを見比べよう。$n = 6 は「n を 6 にする」。$n.times と 360 / $n で、6 の代わりに変数 n を使っているよ。',
    [`${C}ruby2-l3-read.step2`]: '答えるときは、エディタの行を押そう。',
    [`${C}ruby2-l3-read.step3`]: '答えたら、緑の旗を押して、正六角形がかけるか確かめよう。',
    [`${C}ruby2-l3-read.debug1`]: 'まちがえたら、正しい行が光るよ。もう一度答えよう。',
    [`${C}ruby2-l3-read.quiz1`]: 'n を 6 にする',
    [`${C}ruby2-l3-read.quiz2`]: 'n 回繰り返す',
    [`${C}ruby2-l3-read.quiz3`]: '左に（360 ÷ n）度回す',

    [`${C}ruby2-l3-edit-n.name`]: '変数だけを変えよう',
    [`${C}ruby2-l3-edit-n.task`]:
        '$n = 6の 6 だけを、8 や 5 などほかの数に書きかえて、緑の旗でちがう正多角形をかこう',
    [`${C}ruby2-l3-edit-n.step1`]:
        '$n = 6の 6 を書きかえよう。回数も角度も $n を使っているので、書きかえるのは 1 か所だけでよいよ。',
    [`${C}ruby2-l3-edit-n.step2`]: '緑の旗を押して、形が変わったか見よう。いろいろな数で試そう。',
    [`${C}ruby2-l3-edit-n.debug1`]: '3 より小さい数では、形にならないよ。',
    [`${C}ruby2-l3-edit-n.debug2`]: 'ステージからはみ出したら、move の数を小さくしよう。',

    [`${C}ruby2-l3-edit-star.name`]: '星をかこう',
    [`${C}ruby2-l3-edit-star.task`]:
        '$n = 6を $n = 5に、360 / $nを 720 / $nに、move(60)を move(150)に書きかえて、緑の旗でとがりが 5 つの星をかこう',
    [`${C}ruby2-l3-edit-star.step1`]: '$n = 6の 6 を 5 に書きかえよう。',
    [`${C}ruby2-l3-edit-star.step2`]:
        'turn_left(360 / $n)の 360 を 720 に書きかえよう。2 周しながら、とがりを 5 つかくよ。',
    [`${C}ruby2-l3-edit-star.step3`]: 'move(60)の 60 を 150 に書きかえよう。星が大きくなって、ネコに隠れなくなるよ。',
    [`${C}ruby2-l3-edit-star.step4`]: '緑の旗を押して、星がかけたか見よう。',
    [`${C}ruby2-l3-edit-star.debug1`]: '720 ÷ 5 = 144 度ずつ回るよ。正五角形（72 度）の 2 倍だね。',
    [`${C}ruby2-l3-edit-star.debug2`]: '$ は消さずに、数だけを書きかえよう。',

    [`${C}ruby2-l3-write.name`]: '変数で正五角形を書こう',
    [`${C}ruby2-l3-write.task`]:
        '白紙のルビータブに、角の数を変数 $nに入れて、正五角形をかくプログラムを書いて、緑の旗で動かそう',
    [`${C}ruby2-l3-write.step1`]: 'このブロックを、Rubyで書こう。ツールバーの「命令一覧」から入れてもよいよ。',
    [`${C}ruby2-l3-write.step2`]: '「＿＿」のところをうめよう。$n に 5 を入れて、回数と角度に $n を使うよ。',
    [`${C}ruby2-l3-write.step3`]: 'ツールバーの ▶ か緑の旗を押して、正五角形がかけるか見よう。',
    [`${C}ruby2-l3-write.debug1`]: '変数の名前の前には $ を付けるよ。',
    [`${C}ruby2-l3-write.debug2`]: 'do と end の数が同じか見よう。',
};

export const jaHira = {
    'gui.lessons.course.seitakakkei-wo-kakou-ruby.name': 'せいたかくけいを かこう（Ruby）',
    'gui.lessons.course.seitakakkei-wo-kakou-ruby.description':
        'ペンで せいたかくけいを かく プログラムを Ruby で よみ、かずを かきかえて かたちを かえ、じぶんで かくよ。かくどは 360 ÷ かどの かずで けいさんし、かどの かずは へんすうに するよ。',

    'gui.lessons.lesson.ruby2-l1.name': 'くりかえしで せいたかくけいを かこう',

    [`${C}ruby2-l1-read.name`]: 'Ruby を よもう（ペンと くりかえし）',
    [`${C}ruby2-l1-read.task`]:
        'せいほうけいを かく プログラムが、Ruby の ぶんで はいって いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby2-l1-read.step1`]:
        'ブロックと Ruby を みくらべよう。pen.clear は「ぜんぶ けす」、pen.down は「ペンを おろす」。「4.times do」から「end」までが「4 かい くりかえす」だよ。',
    [`${C}ruby2-l1-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby2-l1-read.step3`]: 'こたえたら、みどりのはたを おして、せいほうけいが かけるか たしかめよう。',
    [`${C}ruby2-l1-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby2-l1-read.quiz1`]: 'ペンを おろす',
    [`${C}ruby2-l1-read.quiz2`]: '4 かい くりかえす',
    [`${C}ruby2-l1-read.quiz3`]: 'ひだりに 90 ど まわす',

    [`${C}ruby2-l1-edit-hexagon.name`]: 'せいろっかくけいに しよう',
    [`${C}ruby2-l1-edit-hexagon.task`]:
        'せいほうけいを かく プログラムの 4.times を 6.times に、turn_left(90) を turn_left(60) に かきかえて、みどりのはたで せいろっかくけいを かこう',
    [`${C}ruby2-l1-edit-hexagon.step1`]:
        '「4.times do」の 4 を 6 に かきかえよう。. は けさずに、かずだけを かきかえるよ。',
    [`${C}ruby2-l1-edit-hexagon.step2`]: 'turn_left(90) の 90 を 60 に かきかえよう。',
    [`${C}ruby2-l1-edit-hexagon.step3`]: 'みどりのはたを おして、せいろっかくけいが かけたか みよう。',
    [`${C}ruby2-l1-edit-hexagon.debug1`]: '6 かいで 1 しゅう するには、60 どずつ まわるよ（6 × 60 = 360）。',
    [`${C}ruby2-l1-edit-hexagon.debug2`]: '2 かしょとも かきかえたか みよう。',

    [`${C}ruby2-l1-edit-size.name`]: 'おおきさを かえよう',
    [`${C}ruby2-l1-edit-size.task`]:
        'move(100) の 100 を、50 など ほかの かずに かきかえて、みどりのはたで おおきさの ちがう せいほうけいを かこう',
    [`${C}ruby2-l1-edit-size.step1`]:
        'move(100) の 100 が、1 つの へんの ながさだよ。( ) の なかの かずを かきかえよう。',
    [`${C}ruby2-l1-edit-size.step2`]: 'みどりのはたを おして、せいほうけいの おおきさが かわったか みよう。',
    [`${C}ruby2-l1-edit-size.debug1`]: 'おおきすぎると、ステージから はみだすよ。150 くらいまでに しよう。',
    [`${C}ruby2-l1-edit-size.debug2`]: '( ) は けさずに、なかの かずだけを かきかえよう。',

    [`${C}ruby2-l1-write.name`]: 'せいさんかくけいを かこう',
    [`${C}ruby2-l1-write.task`]:
        'はくしの ルビータブに、せいさんかくけいを かく プログラム（ぜんぶ けす・ペンを おろす・3 かい くりかえす）を かいて、みどりのはたで うごかそう',
    [`${C}ruby2-l1-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby2-l1-write.step2`]:
        '「＿＿」の ところを うめよう。せいさんかくけいの かどは 60 どだけど、ネコが まわるのは 180 − 60 = 120 どだよ。',
    [`${C}ruby2-l1-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、せいさんかくけいが かけるか みよう。',
    [`${C}ruby2-l1-write.debug1`]: 'do と end の かずが おなじか みよう。',
    [`${C}ruby2-l1-write.debug2`]: 'pen.down を かかないと、せんが かけないよ。',

    'gui.lessons.lesson.ruby2-l2.name': 'かくどを けいさん しよう',

    [`${C}ruby2-l2-read.name`]: 'Ruby を よもう（かくどの けいさん）',
    [`${C}ruby2-l2-read.task`]:
        'せいろっかくけいを かく プログラムが、Ruby の ぶんで はいって いるよ。まわる かくどを 360 / 6 と けいさん して いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby2-l2-read.step1`]:
        'ブロックと Ruby を みくらべよう。Ruby では「÷」を「/」と かくよ。360 / 6 は、1 しゅうの 360 どを 6 つに わけた 60 どだよ。',
    [`${C}ruby2-l2-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby2-l2-read.step3`]: 'こたえたら、みどりのはたを おして、せいろっかくけいが かけるか たしかめよう。',
    [`${C}ruby2-l2-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby2-l2-read.quiz1`]: 'ぜんぶ けす',
    [`${C}ruby2-l2-read.quiz2`]: '6 かい くりかえす',
    [`${C}ruby2-l2-read.quiz3`]: 'ひだりに（360 ÷ 6）ど まわす',

    [`${C}ruby2-l2-edit-octagon.name`]: 'せいはっかくけいに しよう',
    [`${C}ruby2-l2-edit-octagon.task`]:
        '6.times を 8.times に、360 / 6 を 360 / 8 に かきかえて、みどりのはたで せいはっかくけいを かこう。かくどは けいさん しなくて よいよ',
    [`${C}ruby2-l2-edit-octagon.step1`]: '「6.times do」の 6 を 8 に かきかえよう。',
    [`${C}ruby2-l2-edit-octagon.step2`]:
        'turn_left(360 / 6) の 6 も 8 に かきかえよう。まわる かくどは、コンピューターが けいさん するよ。',
    [`${C}ruby2-l2-edit-octagon.step3`]: 'みどりのはたを おして、せいはっかくけいが かけたか みよう。',
    [`${C}ruby2-l2-edit-octagon.debug1`]: '6 を かきかえる ところは 2 かしょ あるよ。',
    [`${C}ruby2-l2-edit-octagon.debug2`]: '360 は かきかえないよ（1 しゅうは 360 ど）。',

    [`${C}ruby2-l2-edit-circle.name`]: 'えんに ちかづけよう',
    [`${C}ruby2-l2-edit-circle.task`]:
        'かどの かずを 36 に して（36.times と 360 / 36）、move(60) を move(10) に かきかえて、みどりのはたで えんに ちかい かたちを かこう',
    [`${C}ruby2-l2-edit-circle.step1`]: '「6.times do」の 6 と、360 / 6 の 6 を、36 に かきかえよう。',
    [`${C}ruby2-l2-edit-circle.step2`]:
        'かどが おおいと おおきく なるので、move(60) の 60 を 10 に して、へんを みじかく しよう。',
    [`${C}ruby2-l2-edit-circle.step3`]: 'みどりのはたを おして、えんに ちかい かたちに なったか みよう。',
    [`${C}ruby2-l2-edit-circle.debug1`]: 'ステージから はみだしたら、move の かずを ちいさく しよう。',
    [`${C}ruby2-l2-edit-circle.debug2`]: '36 に かきかえる ところは 2 かしょ あるよ。',

    [`${C}ruby2-l2-write.name`]: 'せいじゅっかくけいを かこう',
    [`${C}ruby2-l2-write.task`]:
        'はくしの ルビータブに、せいじゅっかくけいを かく プログラムを かいて、みどりのはたで うごかそう。まわる かくどは 360 / 10 と けいさん しよう',
    [`${C}ruby2-l2-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby2-l2-write.step2`]: '「＿＿」の ところを うめよう。かどの かずは 10 だよ。',
    [`${C}ruby2-l2-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、せいじゅっかくけいが かけるか みよう。',
    [`${C}ruby2-l2-write.debug1`]: '「÷」は「/」と かくよ。',
    [`${C}ruby2-l2-write.debug2`]: 'do と end の かずが おなじか みよう。',

    'gui.lessons.lesson.ruby2-l3.name': 'へんすうで かたちを かえよう',

    [`${C}ruby2-l3-read.name`]: 'Ruby を よもう（へんすう）',
    [`${C}ruby2-l3-read.task`]:
        'かどの かずを へんすう $n に いれて、せいろっかくけいを かく プログラムが、Ruby の ぶんで はいって いるよ。\nヒントの ブロックと みくらべて、といの めいれいが なんぎょうめかを、エディタの ぎょうを おして こたえよう',
    [`${C}ruby2-l3-read.step1`]:
        'ブロックと Ruby を みくらべよう。$n = 6 は「n を 6 に する」。$n.times と 360 / $n で、6 の かわりに へんすう n を つかって いるよ。',
    [`${C}ruby2-l3-read.step2`]: 'こたえる ときは、エディタの ぎょうを おそう。',
    [`${C}ruby2-l3-read.step3`]: 'こたえたら、みどりのはたを おして、せいろっかくけいが かけるか たしかめよう。',
    [`${C}ruby2-l3-read.debug1`]: 'まちがえたら、ただしい ぎょうが ひかるよ。もう いちど こたえよう。',
    [`${C}ruby2-l3-read.quiz1`]: 'n を 6 に する',
    [`${C}ruby2-l3-read.quiz2`]: 'n かい くりかえす',
    [`${C}ruby2-l3-read.quiz3`]: 'ひだりに（360 ÷ n）ど まわす',

    [`${C}ruby2-l3-edit-n.name`]: 'へんすうだけを かえよう',
    [`${C}ruby2-l3-edit-n.task`]:
        '$n = 6 の 6 だけを、8 や 5 など ほかの かずに かきかえて、みどりのはたで ちがう せいたかくけいを かこう',
    [`${C}ruby2-l3-edit-n.step1`]:
        '$n = 6 の 6 を かきかえよう。かいすうも かくども $n を つかって いるので、かきかえるのは 1 かしょだけで よいよ。',
    [`${C}ruby2-l3-edit-n.step2`]: 'みどりのはたを おして、かたちが かわったか みよう。いろいろな かずで ためそう。',
    [`${C}ruby2-l3-edit-n.debug1`]: '3 より ちいさい かずでは、かたちに ならないよ。',
    [`${C}ruby2-l3-edit-n.debug2`]: 'ステージから はみだしたら、move の かずを ちいさく しよう。',

    [`${C}ruby2-l3-edit-star.name`]: 'ほしを かこう',
    [`${C}ruby2-l3-edit-star.task`]:
        '$n = 6 を $n = 5 に、360 / $n を 720 / $n に、move(60) を move(150) に かきかえて、みどりのはたで とがりが 5 つの ほしを かこう',
    [`${C}ruby2-l3-edit-star.step1`]: '$n = 6 の 6 を 5 に かきかえよう。',
    [`${C}ruby2-l3-edit-star.step2`]:
        'turn_left(360 / $n) の 360 を 720 に かきかえよう。2 しゅう しながら、とがりを 5 つ かくよ。',
    [`${C}ruby2-l3-edit-star.step3`]:
        'move(60) の 60 を 150 に かきかえよう。ほしが おおきく なって、ネコに かくれなく なるよ。',
    [`${C}ruby2-l3-edit-star.step4`]: 'みどりのはたを おして、ほしが かけたか みよう。',
    [`${C}ruby2-l3-edit-star.debug1`]: '720 ÷ 5 = 144 どずつ まわるよ。せいごかくけい（72 ど）の 2 ばいだね。',
    [`${C}ruby2-l3-edit-star.debug2`]: '$ は けさずに、かずだけを かきかえよう。',

    [`${C}ruby2-l3-write.name`]: 'へんすうで せいごかくけいを かこう',
    [`${C}ruby2-l3-write.task`]:
        'はくしの ルビータブに、かどの かずを へんすう $n に いれて、せいごかくけいを かく プログラムを かいて、みどりのはたで うごかそう',
    [`${C}ruby2-l3-write.step1`]:
        'この ブロックを、Ruby で かこう。ツールバーの「めいれいいちらん」から いれても よいよ。',
    [`${C}ruby2-l3-write.step2`]:
        '「＿＿」の ところを うめよう。$n に 5 を いれて、かいすうと かくどに $n を つかうよ。',
    [`${C}ruby2-l3-write.step3`]: 'ツールバーの ▶ か みどりのはたを おして、せいごかくけいが かけるか みよう。',
    [`${C}ruby2-l3-write.debug1`]: 'へんすうの なまえの まえには $ を つけるよ。',
    [`${C}ruby2-l3-write.debug2`]: 'do と end の かずが おなじか みよう。',
};

export const en = {
    'gui.lessons.course.seitakakkei-wo-kakou-ruby.name': 'Draw Regular Polygons (Ruby)',
    'gui.lessons.course.seitakakkei-wo-kakou-ruby.description':
        'Read a Ruby program that draws regular polygons with the pen, change its numbers to change the shape, and write your own. The turn is 360 ÷ the number of corners, kept in a variable.',

    'gui.lessons.lesson.ruby2-l1.name': 'Draw Regular Polygons with a Repeat',

    [`${C}ruby2-l1-read.name`]: 'Read Ruby (Pen and Repeat)',
    [`${C}ruby2-l1-read.task`]:
        'The program that draws a square is in Ruby.\nCompare it with the blocks in the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby2-l1-read.step1`]:
        'Compare the blocks and the Ruby. pen.clear is "erase all" and pen.down is "pen down". From "4.times do" to "end" is "repeat 4".',
    [`${C}ruby2-l1-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby2-l1-read.step3`]: 'After answering, click the green flag and check that it draws a square.',
    [`${C}ruby2-l1-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby2-l1-read.quiz1`]: 'pen down',
    [`${C}ruby2-l1-read.quiz2`]: 'repeat 4',
    [`${C}ruby2-l1-read.quiz3`]: 'turn left 90 degrees',

    [`${C}ruby2-l1-edit-hexagon.name`]: 'Make a Regular Hexagon',
    [`${C}ruby2-l1-edit-hexagon.task`]:
        'In the program that draws a square, change 4.times to 6.times and turn_left(90) to turn_left(60), and draw a regular hexagon with the green flag',
    [`${C}ruby2-l1-edit-hexagon.step1`]:
        'Change the 4 of "4.times do" to 6. Keep the dot and change only the number.',
    [`${C}ruby2-l1-edit-hexagon.step2`]: 'Change the 90 of turn_left(90) to 60.',
    [`${C}ruby2-l1-edit-hexagon.step3`]: 'Click the green flag and see if it draws a regular hexagon.',
    [`${C}ruby2-l1-edit-hexagon.debug1`]: 'To go around once in 6 turns, turn 60 degrees each time (6 × 60 = 360).',
    [`${C}ruby2-l1-edit-hexagon.debug2`]: 'Check that you changed both numbers.',

    [`${C}ruby2-l1-edit-size.name`]: 'Change the Size',
    [`${C}ruby2-l1-edit-size.task`]:
        'Change the 100 of move(100) to another number, such as 50, and draw a square of another size with the green flag',
    [`${C}ruby2-l1-edit-size.step1`]: 'The 100 of move(100) is the length of a side. Change the number in ( ).',
    [`${C}ruby2-l1-edit-size.step2`]: 'Click the green flag and see if the size of the square changed.',
    [`${C}ruby2-l1-edit-size.debug1`]: 'If it is too big, it goes off the stage. Use up to about 150.',
    [`${C}ruby2-l1-edit-size.debug2`]: 'Keep the ( ) and change only the number in it.',

    [`${C}ruby2-l1-write.name`]: 'Write a Regular Triangle',
    [`${C}ruby2-l1-write.task`]:
        'On a blank Ruby tab, write a program that draws a regular triangle (erase all, pen down, repeat 3), and run it with the green flag',
    [`${C}ruby2-l1-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby2-l1-write.step2`]:
        'Fill in the "＿＿". A corner of a regular triangle is 60 degrees, but the cat turns 180 − 60 = 120 degrees.',
    [`${C}ruby2-l1-write.step3`]: 'Click ▶ of the toolbar or the green flag, and see if it draws a regular triangle.',
    [`${C}ruby2-l1-write.debug1`]: 'Check that there are as many end as do.',
    [`${C}ruby2-l1-write.debug2`]: 'Without pen.down, no line is drawn.',

    'gui.lessons.lesson.ruby2-l2.name': 'Calculate the Turn',

    [`${C}ruby2-l2-read.name`]: 'Read Ruby (Calculating the Turn)',
    [`${C}ruby2-l2-read.task`]:
        'The program that draws a regular hexagon is in Ruby. It calculates the turn as 360 / 6.\nCompare it with the blocks in the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby2-l2-read.step1`]:
        'Compare the blocks and the Ruby. In Ruby, "÷" is written "/". 360 / 6 is 360 degrees of one turn divided into 6, which is 60 degrees.',
    [`${C}ruby2-l2-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby2-l2-read.step3`]: 'After answering, click the green flag and check that it draws a regular hexagon.',
    [`${C}ruby2-l2-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby2-l2-read.quiz1`]: 'erase all',
    [`${C}ruby2-l2-read.quiz2`]: 'repeat 6',
    [`${C}ruby2-l2-read.quiz3`]: 'turn left (360 ÷ 6) degrees',

    [`${C}ruby2-l2-edit-octagon.name`]: 'Make a Regular Octagon',
    [`${C}ruby2-l2-edit-octagon.task`]:
        'Change 6.times to 8.times and 360 / 6 to 360 / 8, and draw a regular octagon with the green flag. You do not need to calculate the turn',
    [`${C}ruby2-l2-edit-octagon.step1`]: 'Change the 6 of "6.times do" to 8.',
    [`${C}ruby2-l2-edit-octagon.step2`]:
        'Change the 6 of turn_left(360 / 6) to 8 too. The computer calculates the turn.',
    [`${C}ruby2-l2-edit-octagon.step3`]: 'Click the green flag and see if it draws a regular octagon.',
    [`${C}ruby2-l2-edit-octagon.debug1`]: 'There are 2 places to change the 6.',
    [`${C}ruby2-l2-edit-octagon.debug2`]: 'Do not change the 360 (one turn is 360 degrees).',

    [`${C}ruby2-l2-edit-circle.name`]: 'Get Close to a Circle',
    [`${C}ruby2-l2-edit-circle.task`]:
        'Make the number of corners 36 (36.times and 360 / 36), change move(60) to move(10), and draw a shape near a circle with the green flag',
    [`${C}ruby2-l2-edit-circle.step1`]: 'Change the 6 of "6.times do" and the 6 of 360 / 6 to 36.',
    [`${C}ruby2-l2-edit-circle.step2`]:
        'With many corners the shape gets big, so change the 60 of move(60) to 10 to make the sides short.',
    [`${C}ruby2-l2-edit-circle.step3`]: 'Click the green flag and see if the shape is near a circle.',
    [`${C}ruby2-l2-edit-circle.debug1`]: 'If it goes off the stage, make the number of move smaller.',
    [`${C}ruby2-l2-edit-circle.debug2`]: 'There are 2 places to change to 36.',

    [`${C}ruby2-l2-write.name`]: 'Write a Regular Decagon',
    [`${C}ruby2-l2-write.task`]:
        'On a blank Ruby tab, write a program that draws a regular decagon, and run it with the green flag. Calculate the turn as 360 / 10',
    [`${C}ruby2-l2-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby2-l2-write.step2`]: 'Fill in the "＿＿". The number of corners is 10.',
    [`${C}ruby2-l2-write.step3`]: 'Click ▶ of the toolbar or the green flag, and see if it draws a regular decagon.',
    [`${C}ruby2-l2-write.debug1`]: 'Write "÷" as "/".',
    [`${C}ruby2-l2-write.debug2`]: 'Check that there are as many end as do.',

    'gui.lessons.lesson.ruby2-l3.name': 'Change the Shape with a Variable',

    [`${C}ruby2-l3-read.name`]: 'Read Ruby (Variable)',
    [`${C}ruby2-l3-read.task`]:
        'The program that puts the number of corners in the variable $n and draws a regular hexagon is in Ruby.\nCompare it with the blocks in the hint, and answer which line each command is in by clicking the line in the editor',
    [`${C}ruby2-l3-read.step1`]:
        'Compare the blocks and the Ruby. $n = 6 is "set n to 6". $n.times and 360 / $n use the variable n instead of 6.',
    [`${C}ruby2-l3-read.step2`]: 'To answer, click the line in the editor.',
    [`${C}ruby2-l3-read.step3`]: 'After answering, click the green flag and check that it draws a regular hexagon.',
    [`${C}ruby2-l3-read.debug1`]: 'If you are wrong, the right line lights up. Answer again.',
    [`${C}ruby2-l3-read.quiz1`]: 'set n to 6',
    [`${C}ruby2-l3-read.quiz2`]: 'repeat n',
    [`${C}ruby2-l3-read.quiz3`]: 'turn left (360 ÷ n) degrees',

    [`${C}ruby2-l3-edit-n.name`]: 'Change Only the Variable',
    [`${C}ruby2-l3-edit-n.task`]:
        'Change only the 6 of $n = 6 to another number, such as 8 or 5, and draw another regular polygon with the green flag',
    [`${C}ruby2-l3-edit-n.step1`]:
        'Change the 6 of $n = 6. Both the times and the turn use $n, so you change only 1 place.',
    [`${C}ruby2-l3-edit-n.step2`]: 'Click the green flag and see if the shape changed. Try many numbers.',
    [`${C}ruby2-l3-edit-n.debug1`]: 'A number smaller than 3 does not make a shape.',
    [`${C}ruby2-l3-edit-n.debug2`]: 'If it goes off the stage, make the number of move smaller.',

    [`${C}ruby2-l3-edit-star.name`]: 'Draw a Star',
    [`${C}ruby2-l3-edit-star.task`]:
        'Change $n = 6 to $n = 5, 360 / $n to 720 / $n and move(60) to move(150), and draw a star with 5 points with the green flag',
    [`${C}ruby2-l3-edit-star.step1`]: 'Change the 6 of $n = 6 to 5.',
    [`${C}ruby2-l3-edit-star.step2`]:
        'Change the 360 of turn_left(360 / $n) to 720. It goes around twice and draws 5 points.',
    [`${C}ruby2-l3-edit-star.step3`]:
        'Change the 60 of move(60) to 150. The star gets bigger and the cat does not hide it.',
    [`${C}ruby2-l3-edit-star.step4`]: 'Click the green flag and see if it draws a star.',
    [`${C}ruby2-l3-edit-star.debug1`]:
        'It turns 720 ÷ 5 = 144 degrees each time. That is twice the turn of a regular pentagon (72 degrees).',
    [`${C}ruby2-l3-edit-star.debug2`]: 'Keep the $ and change only the number.',

    [`${C}ruby2-l3-write.name`]: 'Write a Regular Pentagon with a Variable',
    [`${C}ruby2-l3-write.task`]:
        'On a blank Ruby tab, write a program that puts the number of corners in the variable $n and draws a regular pentagon, and run it with the green flag',
    [`${C}ruby2-l3-write.step1`]:
        'Write these blocks in Ruby. You can also put commands from the "Command list" of the toolbar.',
    [`${C}ruby2-l3-write.step2`]: 'Fill in the "＿＿". Put 5 in $n, and use $n for the times and the turn.',
    [`${C}ruby2-l3-write.step3`]: 'Click ▶ of the toolbar or the green flag, and see if it draws a regular pentagon.',
    [`${C}ruby2-l3-write.debug1`]: 'Put $ before the name of the variable.',
    [`${C}ruby2-l3-write.debug2`]: 'Check that there are as many end as do.',
};
