// 高校の情報Ⅰのコース H7「AI に頼んで作り、確かめて直そう」（高 1・#3686・EPIC #3617）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// プログラムは共通テスト用プログラム表記（日本語モードの標準の形）で書く。題材は自作で、共通テストの問題は写さない
// （#3617 の Q6）。行は日本語タブの行番号（(01) が冒頭の説明文）で指す。
// 「生成AI に相談」のボタンの名前（［プログラムを確かめる］［このコードにする］）は docs/genai-consult/ の画面にそろえる。
// 相談先はクラスで決まる（Gemini など）ので「学校の生成AI」と書く。
// 日本語のコースは日本語タブの無い表示の言葉ではレッスン表に出さないが、文言は 3 つの言葉にそろえる。

const C = 'gui.lessons.challenge.';
const ASK = `${C}info1-h7-l1-ask.`;
const CHECK = `${C}info1-h7-l1-check.`;
const JUDGE = `${C}info1-h7-l1-judge.`;
const TESTS = `${C}info1-h7-l1-tests.`;
const COMPARE = `${C}info1-h7-l1-compare.`;

export const ja = {
    'gui.lessons.course.info1-h7-ai-consult.name': 'AI に頼んで作り、確かめて直そう',
    'gui.lessons.course.info1-h7-ai-consult.description':
        '条件を書いて AI にプログラムを頼み、返ってきた答えが正しいかを自分で確かめて直し、使うかどうかを決めるよ。',
    'gui.lessons.lesson.info1-h7-l1.name': 'AI の答えを確かめて直そう',

    [`${ASK}name`]: '条件を書いて AI に頼もう',
    [`${ASK}task`]:
        '配列 Kion には、7 日の最高気温（度）が入っているよ。\n最高気温が 30 度以上の日数を数えて、その数だけを表示するプログラムを、AI に頼んでつくろう。入れる前に読んで、いくつが表示されるか予想しよう',
    [`${ASK}step1`]:
        'エディタの左下の「AI に相談」を押して「どう書けばいいかわからない」を選び、条件を書こう。例:「配列 Kion の値が 30 以上（30 も入れる）の個数を数えて、数だけを表示したい」。「AI に相談」が出ていないときは、このあとのヒントのプログラムを見て自分で書こう。',
    [`${ASK}step2`]:
        '相談の文をコピーして学校の生成AI に送り、答えをまるごと貼りつけて［プログラムを確かめる］を押そう。すぐに入れずに、まず読むよ。',
    [`${ASK}step3`]:
        '答えはこんなプログラムになるはず。(05) の条件は 30 ちょうどを入れている？ 数える変数は 0 から始まる？ 気温を自分で数えて予想してから、［このコードにする］で入れよう。',
    [`${ASK}step4`]: '▶ を押して動かそう。30 度以上の 4 日が表示されたらできた。予想とくらべよう。',
    [`${ASK}debug1`]: '「AI に相談」が出ていないときは、ヒントのプログラムを見て自分で書こう。',
    [`${ASK}debug2`]: '3 が表示されるときは、条件が > 30 になっていないか見よう。「30 以上」は 30 も入る。',
    [`${ASK}debug3`]: '「4日」のように言葉も表示されるときは、表示する( ) の中を、数の変数だけにしよう。',
    [`${ASK}quiz.question`]: 'AI の答えが正しいかを、あとで確かめやすい頼み方はどれ？',
    [`${ASK}quiz.choice1`]: '「気温のプログラムを、いい感じに作って」',
    [`${ASK}quiz.choice2`]: '「Kion の値が 30 以上（30 も入れる）の個数を、数だけ表示して」',
    [`${ASK}quiz.choice3`]: '「暑い日が何日あるか調べて」',
    [`${ASK}quiz.explanation`]:
        '何を使い、何を求め、境目をどうするかを書くと、答えを条件と 1 つずつくらべて確かめられる。「暑い日」のようなあいまいな言葉は、AI が決めた意味で作られてしまう。',

    [`${CHECK}name`]: '手で求めた値とくらべよう',
    [`${CHECK}task`]:
        '「山の 5 日の最低気温 Kion のうち、いちばん高い値を表示して」と AI に頼んだら、いま入っているプログラムが返ってきた。\n正しい値を自分で求めてから動かしてくらべ、ちがったら直そう',
    [`${CHECK}step1`]:
        '動かす前に、(02) の 5 つの値からいちばん高い気温を自分で見つけよう。それから ▶ を押して、表示された値とくらべよう。',
    [`${CHECK}step2`]:
        '0 が表示された。0 は配列に入っていない値だね。(03) で saidai を 0 から始めたので、0 より低い気温は (05) の条件に 1 度も合わない。',
    [`${CHECK}step3`]: '(03) を saidai = Kion[1] に直そう。配列の中の値から始めれば、どんなデータでもくらべられる。',
    [`${CHECK}step4`]: '▶ を押して動かそう。自分で求めた値と同じ -2 が表示されたらできた。',
    [`${CHECK}debug1`]: '-8 は -2 より低い。0 に近いほど高い気温だよ。',
    [`${CHECK}debug2`]: '表示する値だけを書きかえるのではなく、saidai の始めの値を直そう。',
    [`${CHECK}quiz.question`]: '直す前のプログラムでも、正しい値が表示されるデータはどれ？',
    [`${CHECK}quiz.choice1`]: '[-1, -4, -2]',
    [`${CHECK}quiz.choice2`]: '[-7, -1, -9]',
    [`${CHECK}quiz.choice3`]: '[3, 8, 5]',
    [`${CHECK}quiz.explanation`]:
        '0 より大きい値があると、直す前でも正しい 8 が表示される。1 つのデータで合っていても、正しいプログラムとは言いきれない。0 より低い値ばかりのときなど、ちがう種類のデータでも確かめよう。',

    [`${JUDGE}name`]: '頼んでいない条件を見つけよう',
    [`${JUDGE}task`]:
        '「文化祭の係に申しこんだ 6 人のうち、手伝える日数 Nissu が 2 日以上の人数を表示して」と AI に頼んだ。Nen は学年だよ。\n返ってきたプログラムを頼んだ条件とくらべ、頼んでいない条件があったらはずそう',
    [`${JUDGE}step1`]:
        '(06) の条件を、頼んだ文と 1 つずつくらべよう。Nissu[i] >= 2 は頼んだ条件。では Nen[i] >= 2（2 年生以上）は？ 動かすと、2 人しか数えていない。',
    [`${JUDGE}step2`]:
        '学年の条件は頼んでいない。(06) を「もし Nissu[i] >= 2 ならば:」に直そう。このままだと、手伝える 1 年生が理由も分からずにはずされてしまう。',
    [`${JUDGE}step3`]: '▶ を押して動かそう。Nissu が 2 以上の 4 人が表示されたらできた。',
    [`${JUDGE}debug1`]: '(06) から and と Nen[i] >= 2 の両方を消したか見よう。',
    [`${JUDGE}debug2`]: 'Nissu[i] >= 2 は頼んだ条件なので残そう。消すと 6 人全員を数えてしまう。',
    [`${JUDGE}quiz.question`]:
        '直さずに使って 1 年生を係からはずしてしまった。「なぜ？」と聞かれたとき、説明する責任があるのは？',
    [`${JUDGE}quiz.choice1`]: '確かめずに使うと決めた人',
    [`${JUDGE}quiz.choice2`]: 'プログラムを書いた AI',
    [`${JUDGE}quiz.choice3`]: 'だれにも責任は無い',
    [`${JUDGE}quiz.explanation`]:
        'AI は結果の責任をとれない。使うと決めた人が、どんな条件で選んだかを説明できるようにしておく。人を選ぶプログラムでは、頼んでいない条件が入っていないかをとくに気をつけて読もう。',

    [`${TESTS}name`]: 'AI のテストも確かめよう',
    [`${TESTS}task`]:
        '1 年の日数を返す関数 日数(toshi) とテスト 3 つを AI が作った。動かすと 3 が表示され、テストは全部通る。\nでも 2100 年は 365 日のはず。2100 年のテストを足し、日数 も直して、4 つのテストを全部通そう',
    [`${TESTS}step1`]:
        '366 日の年は「400 で割り切れる年」と「4 で割り切れて、100 で割り切れない年」。(08) からのテストは 2024・2023・2000 年だけで、100 で割り切れて 400 で割り切れない年が無い。',
    [`${TESTS}step2`]:
        '(14) に「もし 日数(2100) == 365 ならば:」を、(15) に字下げして ok = ok + 1 を足そう。▶ を押すと 3 のまま。足したテストが、関数の誤りを見つけた。',
    [`${TESTS}step3`]:
        '(03) の条件を「toshi ％ 400 == 0 or toshi ％ 4 == 0 and toshi ％ 100 != 0」に直そう。and は or より先に計算されるよ。',
    [`${TESTS}step4`]: '▶ を押して動かそう。4 が表示されたら、4 つのテストが全部通った。',
    [`${TESTS}debug1`]: 'テストの期待する値は変えない。2100 年は 365 日、2000 年は 366 日が正しい。',
    [`${TESTS}debug2`]:
        '直しても 3 のときは、2000 年のテストが通らなくなっていないか見よう。toshi ％ 400 == 0 の条件が要る。',
    [`${TESTS}quiz.question`]: 'AI が作ったテストが 3 つとも通った。ここから言えることは？',
    [`${TESTS}quiz.choice1`]: 'プログラムは、どんな年でも正しい',
    [`${TESTS}quiz.choice2`]: 'その 3 つの場合は、期待どおりだった',
    [`${TESTS}quiz.choice3`]: 'AI が作ったので、もう確かめなくてよい',
    [`${TESTS}quiz.explanation`]:
        'テストで分かるのは、試した場合のことだけ。プログラムとテストを同じ AI が作ると、同じ見落としをすることがある。条件を調べて、足りない場合を自分で足そう。',

    [`${COMPARE}name`]: '2 つの答えをくらべて選ぼう',
    [`${COMPARE}task`]:
        '「1 人分の金額を 100 円単位に切り上げる関数」を AI に 2 回頼んだら、プランA と プランB が返ってきた。250 円ではどちらも 300 円になる。\n50 円から 300 円まで 50 円ずつくらべ、答えがちがう金額を表示しよう',
    [`${COMPARE}step1`]:
        '(06) と (07) は 250 円だけをくらべている。▶ を押すとどちらも 300。ほかの金額でも同じと言えるかな？ (03) と (05) の計算を読んで予想しよう。',
    [`${COMPARE}step2`]:
        '(06) を「kingaku を 50 から 300 まで 50 ずつ増やしながら繰り返す:」にし、その中で、もし プランA(kingaku) != プランB(kingaku) ならば kingaku を表示しよう。',
    [`${COMPARE}step3`]:
        '▶ を押して動かそう。100・200・300 が表示されたらできた。このとき、どちらの案が正しいかを考えよう。',
    [`${COMPARE}debug1`]: '!= は「等しくない」。== だと、答えが同じ金額が表示される。',
    [`${COMPARE}debug2`]: '表示する(kingaku) が、もし の中（もう 1 段字下げした行）にあるか見よう。',
    [`${COMPARE}quiz.question`]: '200 円のとき、プランA は 300、プランB は 200 を返す。どちらを使う？',
    [`${COMPARE}quiz.choice1`]: 'プランA。先に返ってきた答えだから',
    [`${COMPARE}quiz.choice2`]: 'どちらでもよい。250 円では同じ答えだから',
    [`${COMPARE}quiz.choice3`]: 'プランB。200 円は、もう 100 円単位になっているから',
    [`${COMPARE}quiz.explanation`]:
        '選ぶ理由は、頼んだ条件に合うかどうか。200 円は切り上げなくてよいので、プランA は 100 円多く集めてしまう。答えがちがうところを探すと、どこを確かめればよいかが分かる。',
};

export const jaHira = {
    'gui.lessons.course.info1-h7-ai-consult.name': 'AI に たのんで つくり、たしかめて なおそう',
    'gui.lessons.course.info1-h7-ai-consult.description':
        'じょうけんを かいて AI に プログラムを たのみ、かえって きた こたえが ただしいかを じぶんで たしかめて なおし、つかうか どうかを きめるよ。',
    'gui.lessons.lesson.info1-h7-l1.name': 'AI の こたえを たしかめて なおそう',

    [`${ASK}name`]: 'じょうけんを かいて AI に たのもう',
    [`${ASK}task`]:
        'はいれつ Kion には、7 にちの さいこうきおん（ど）が はいっているよ。\nさいこうきおんが 30 ど いじょうの にっすうを かぞえて、その かずだけを ひょうじする プログラムを、AI に たのんで つくろう。いれる まえに よんで、いくつが ひょうじされるか よそうしよう',
    [`${ASK}step1`]:
        'エディタの ひだりしたの「AI に そうだん」を おして「どうかけばいいかわからない」を えらび、じょうけんを かこう。れい:「はいれつ Kion の あたいが 30 いじょう（30 も いれる）の こすうを かぞえて、かずだけを ひょうじしたい」。「AI に そうだん」が でていない ときは、このあとの ヒントの プログラムを みて じぶんで かこう。',
    [`${ASK}step2`]:
        'そうだんの ぶんを コピーして がっこうの せいせいAI に おくり、こたえを まるごと はりつけて［プログラムをたしかめる］を おそう。すぐに いれずに、まず よむよ。',
    [`${ASK}step3`]:
        'こたえは こんな プログラムに なるはず。(05) の じょうけんは 30 ちょうどを いれている？ かぞえる へんすうは 0 から はじまる？ きおんを じぶんで かぞえて よそうしてから、［このコードにする］で いれよう。',
    [`${ASK}step4`]:
        '▶ を おして うごかそう。30 ど いじょうの 4 にちが ひょうじされたら できた。よそうと くらべよう。',
    [`${ASK}debug1`]: '「AI に そうだん」が でていない ときは、ヒントの プログラムを みて じぶんで かこう。',
    [`${ASK}debug2`]:
        '3 が ひょうじされる ときは、じょうけんが > 30 に なっていないか みよう。「30 いじょう」は 30 も はいる。',
    [`${ASK}debug3`]:
        '「4にち」のように ことばも ひょうじされる ときは、表示する( ) の なかを、かずの へんすうだけに しよう。',
    [`${ASK}quiz.question`]: 'AI の こたえが ただしいかを、あとで たしかめやすい たのみかたは どれ？',
    [`${ASK}quiz.choice1`]: '「きおんの プログラムを、いい かんじに つくって」',
    [`${ASK}quiz.choice2`]: '「Kion の あたいが 30 いじょう（30 も いれる）の こすうを、かずだけ ひょうじして」',
    [`${ASK}quiz.choice3`]: '「あつい ひが なんにち あるか しらべて」',
    [`${ASK}quiz.explanation`]:
        'なにを つかい、なにを もとめ、さかいめを どうするかを かくと、こたえを じょうけんと 1 つずつ くらべて たしかめられる。「あつい ひ」のような あいまいな ことばは、AI が きめた いみで つくられて しまう。',

    [`${CHECK}name`]: 'てで もとめた あたいと くらべよう',
    [`${CHECK}task`]:
        '「やまの 5 にちの さいていきおん Kion の うち、いちばん たかい あたいを ひょうじして」と AI に たのんだら、いま はいっている プログラムが かえって きた。\nただしい あたいを じぶんで もとめてから うごかして くらべ、ちがったら なおそう',
    [`${CHECK}step1`]:
        'うごかす まえに、(02) の 5 つの あたいから いちばん たかい きおんを じぶんで みつけよう。それから ▶ を おして、ひょうじされた あたいと くらべよう。',
    [`${CHECK}step2`]:
        '0 が ひょうじされた。0 は はいれつに はいっていない あたいだね。(03) で saidai を 0 から はじめたので、0 より ひくい きおんは (05) の じょうけんに 1 ども あわない。',
    [`${CHECK}step3`]:
        '(03) を saidai = Kion[1] に なおそう。はいれつの なかの あたいから はじめれば、どんな データでも くらべられる。',
    [`${CHECK}step4`]: '▶ を おして うごかそう。じぶんで もとめた あたいと おなじ -2 が ひょうじされたら できた。',
    [`${CHECK}debug1`]: '-8 は -2 より ひくい。0 に ちかいほど たかい きおんだよ。',
    [`${CHECK}debug2`]: 'ひょうじする あたいだけを かきかえるのでは なく、saidai の はじめの あたいを なおそう。',
    [`${CHECK}quiz.question`]: 'なおす まえの プログラムでも、ただしい あたいが ひょうじされる データは どれ？',
    [`${CHECK}quiz.choice1`]: '[-1, -4, -2]',
    [`${CHECK}quiz.choice2`]: '[-7, -1, -9]',
    [`${CHECK}quiz.choice3`]: '[3, 8, 5]',
    [`${CHECK}quiz.explanation`]:
        '0 より おおきい あたいが あると、なおす まえでも ただしい 8 が ひょうじされる。1 つの データで あっていても、ただしい プログラムとは いいきれない。0 より ひくい あたいばかりの ときなど、ちがう しゅるいの データでも たしかめよう。',

    [`${JUDGE}name`]: 'たのんでいない じょうけんを みつけよう',
    [`${JUDGE}task`]:
        '「ぶんかさいの かかりに もうしこんだ 6 にんの うち、てつだえる にっすう Nissu が 2 にち いじょうの にんずうを ひょうじして」と AI に たのんだ。Nen は がくねんだよ。\nかえって きた プログラムを たのんだ じょうけんと くらべ、たのんでいない じょうけんが あったら はずそう',
    [`${JUDGE}step1`]:
        '(06) の じょうけんを、たのんだ ぶんと 1 つずつ くらべよう。Nissu[i] >= 2 は たのんだ じょうけん。では Nen[i] >= 2（2 ねんせい いじょう）は？ うごかすと、2 にんしか かぞえていない。',
    [`${JUDGE}step2`]:
        'がくねんの じょうけんは たのんでいない。(06) を「もし Nissu[i] >= 2 ならば:」に なおそう。このままだと、てつだえる 1 ねんせいが りゆうも わからずに はずされて しまう。',
    [`${JUDGE}step3`]: '▶ を おして うごかそう。Nissu が 2 いじょうの 4 にんが ひょうじされたら できた。',
    [`${JUDGE}debug1`]: '(06) から and と Nen[i] >= 2 の りょうほうを けしたか みよう。',
    [`${JUDGE}debug2`]:
        'Nissu[i] >= 2 は たのんだ じょうけんなので のこそう。けすと 6 にん ぜんいんを かぞえて しまう。',
    [`${JUDGE}quiz.question`]:
        'なおさずに つかって 1 ねんせいを かかりから はずして しまった。「なぜ？」と きかれた とき、せつめいする せきにんが あるのは？',
    [`${JUDGE}quiz.choice1`]: 'たしかめずに つかうと きめた ひと',
    [`${JUDGE}quiz.choice2`]: 'プログラムを かいた AI',
    [`${JUDGE}quiz.choice3`]: 'だれにも せきにんは ない',
    [`${JUDGE}quiz.explanation`]:
        'AI は けっかの せきにんを とれない。つかうと きめた ひとが、どんな じょうけんで えらんだかを せつめいできるように しておく。ひとを えらぶ プログラムでは、たのんでいない じょうけんが はいっていないかを とくに きを つけて よもう。',

    [`${TESTS}name`]: 'AI の テストも たしかめよう',
    [`${TESTS}task`]:
        '1 ねんの にっすうを かえす かんすう 日数(toshi) と テスト 3 つを AI が つくった。うごかすと 3 が ひょうじされ、テストは ぜんぶ とおる。\nでも 2100 ねんは 365 にちの はず。2100 ねんの テストを たし、日数 も なおして、4 つの テストを ぜんぶ とおそう',
    [`${TESTS}step1`]:
        '366 にちの としは「400 で わりきれる とし」と「4 で わりきれて、100 で わりきれない とし」。(08) からの テストは 2024・2023・2000 ねんだけで、100 で わりきれて 400 で わりきれない としが ない。',
    [`${TESTS}step2`]:
        '(14) に「もし 日数(2100) == 365 ならば:」を、(15) に じさげして ok = ok + 1 を たそう。▶ を おすと 3 の まま。たした テストが、かんすうの あやまりを みつけた。',
    [`${TESTS}step3`]:
        '(03) の じょうけんを「toshi ％ 400 == 0 or toshi ％ 4 == 0 and toshi ％ 100 != 0」に なおそう。and は or より さきに けいさんされるよ。',
    [`${TESTS}step4`]: '▶ を おして うごかそう。4 が ひょうじされたら、4 つの テストが ぜんぶ とおった。',
    [`${TESTS}debug1`]:
        'テストの きたいする あたいは かえない。2100 ねんは 365 にち、2000 ねんは 366 にちが ただしい。',
    [`${TESTS}debug2`]:
        'なおしても 3 の ときは、2000 ねんの テストが とおらなく なっていないか みよう。toshi ％ 400 == 0 の じょうけんが いる。',
    [`${TESTS}quiz.question`]: 'AI が つくった テストが 3 つとも とおった。ここから いえる ことは？',
    [`${TESTS}quiz.choice1`]: 'プログラムは、どんな としでも ただしい',
    [`${TESTS}quiz.choice2`]: 'その 3 つの ばあいは、きたいどおりだった',
    [`${TESTS}quiz.choice3`]: 'AI が つくったので、もう たしかめなくて よい',
    [`${TESTS}quiz.explanation`]:
        'テストで わかるのは、ためした ばあいの ことだけ。プログラムと テストを おなじ AI が つくると、おなじ みおとしを する ことが ある。じょうけんを しらべて、たりない ばあいを じぶんで たそう。',

    [`${COMPARE}name`]: '2 つの こたえを くらべて えらぼう',
    [`${COMPARE}task`]:
        '「1 にんぶんの きんがくを 100 えん たんいに きりあげる かんすう」を AI に 2 かい たのんだら、プランA と プランB が かえって きた。250 えんでは どちらも 300 えんに なる。\n50 えんから 300 えんまで 50 えんずつ くらべ、こたえが ちがう きんがくを ひょうじしよう',
    [`${COMPARE}step1`]:
        '(06) と (07) は 250 えんだけを くらべている。▶ を おすと どちらも 300。ほかの きんがくでも おなじと いえるかな？ (03) と (05) の けいさんを よんで よそうしよう。',
    [`${COMPARE}step2`]:
        '(06) を「kingaku を 50 から 300 まで 50 ずつ増やしながら繰り返す:」に し、その なかで、もし プランA(kingaku) != プランB(kingaku) ならば kingaku を ひょうじしよう。',
    [`${COMPARE}step3`]:
        '▶ を おして うごかそう。100・200・300 が ひょうじされたら できた。この とき、どちらの あんが ただしいかを かんがえよう。',
    [`${COMPARE}debug1`]: '!= は「ひとしくない」。== だと、こたえが おなじ きんがくが ひょうじされる。',
    [`${COMPARE}debug2`]: '表示する(kingaku) が、もし の なか（もう 1 だん じさげした ぎょう）に あるか みよう。',
    [`${COMPARE}quiz.question`]: '200 えんの とき、プランA は 300、プランB は 200 を かえす。どちらを つかう？',
    [`${COMPARE}quiz.choice1`]: 'プランA。さきに かえって きた こたえだから',
    [`${COMPARE}quiz.choice2`]: 'どちらでも よい。250 えんでは おなじ こたえだから',
    [`${COMPARE}quiz.choice3`]: 'プランB。200 えんは、もう 100 えん たんいに なっているから',
    [`${COMPARE}quiz.explanation`]:
        'えらぶ りゆうは、たのんだ じょうけんに あうか どうか。200 えんは きりあげなくて よいので、プランA は 100 えん おおく あつめて しまう。こたえが ちがう ところを さがすと、どこを たしかめれば よいかが わかる。',
};

export const en = {
    'gui.lessons.course.info1-h7-ai-consult.name': 'Ask AI, Then Check and Fix',
    'gui.lessons.course.info1-h7-ai-consult.description':
        'Ask AI for a program with clear conditions, check for yourself whether the answer is right, fix it, and decide whether to use it.',
    'gui.lessons.lesson.info1-h7-l1.name': "Check and Fix the AI's Answers",

    [`${ASK}name`]: 'Ask AI with Clear Conditions',
    [`${ASK}task`]:
        'The array Kion holds the highest temperature of 7 days.\nAsk AI for a program that counts the days of 30 degrees or more and shows only that number. Before you put it in, read it and predict the number',
    [`${ASK}step1`]:
        'Press "Ask AI" at the bottom left of the editor, choose "I don\'t know how to write it", and write your conditions. Example: "Count the values of the array Kion that are 30 or more (30 included), and show only the number". If "Ask AI" is not shown, write it yourself from the program in the hints that follow.',
    [`${ASK}step2`]:
        'Copy the message, send it to the AI of your school, paste the whole answer and press [Check the program]. Do not put it in yet: read it first.',
    [`${ASK}step3`]:
        'The answer should look like this. Does the condition in line (05) include exactly 30? Does the counter start from 0? Count the temperatures yourself and predict, then press [Use this code].',
    [`${ASK}step4`]:
        'Press ▶ to run it. When it shows 4, the days of 30 degrees or more, you have done it. Compare it with your prediction.',
    [`${ASK}debug1`]: 'If "Ask AI" is not shown, write the program yourself from the hint.',
    [`${ASK}debug2`]: 'If it shows 3, check whether the condition is > 30. "30 or more" includes 30.',
    [`${ASK}debug3`]: 'If it shows words with the number, put only the variable of the number inside 表示する( ).',
    [`${ASK}quiz.question`]: 'Which request makes it easy to check the answer of the AI later?',
    [`${ASK}quiz.choice1`]: '"Make a nice program about temperatures"',
    [`${ASK}quiz.choice2`]: '"Show only the number of values in Kion that are 30 or more (30 included)"',
    [`${ASK}quiz.choice3`]: '"Find how many hot days there are"',
    [`${ASK}quiz.explanation`]:
        'When you write what to use, what to find and how to treat the border, you can check the answer against each condition. With a vague word such as "hot days", the AI decides the meaning.',

    [`${CHECK}name`]: 'Compare with the Value You Found by Hand',
    [`${CHECK}task`]:
        'You asked AI: "Show the highest of the 5 lowest temperatures Kion on a mountain", and got the program that is in the editor now.\nFind the right value yourself, then run the program and compare. If they differ, fix it',
    [`${CHECK}step1`]:
        'Before you run it, find the highest temperature among the 5 values in line (02) yourself. Then press ▶ and compare.',
    [`${CHECK}step2`]:
        'It shows 0, a value that is not in the array. Line (03) starts saidai from 0, so a temperature below 0 never meets the condition in line (05).',
    [`${CHECK}step3`]: 'Change line (03) to saidai = Kion[1]. Starting from a value in the array works for any data.',
    [`${CHECK}step4`]: 'Press ▶ to run it. When it shows -2, the value you found, you have done it.',
    [`${CHECK}debug1`]: '-8 is lower than -2. The closer to 0, the higher the temperature.',
    [`${CHECK}debug2`]: 'Fix the first value of saidai, not only the value to show.',
    [`${CHECK}quiz.question`]: 'For which data does the program show the right value even before the fix?',
    [`${CHECK}quiz.choice1`]: '[-1, -4, -2]',
    [`${CHECK}quiz.choice2`]: '[-7, -1, -9]',
    [`${CHECK}quiz.choice3`]: '[3, 8, 5]',
    [`${CHECK}quiz.explanation`]:
        'With a value above 0 it shows the right value, 8, even before the fix. Being right for one set of data does not prove the program right. Try other kinds of data too, such as only values below 0.',

    [`${JUDGE}name`]: 'Find a Condition You Did Not Ask For',
    [`${JUDGE}task`]:
        'You asked AI: "Of the 6 students who applied to help at the school festival, show how many can help for 2 days or more (Nissu)". Nen is the grade.\nCompare the program with what you asked, and remove any condition you did not ask for',
    [`${JUDGE}step1`]:
        'Compare the conditions in line (06) with your request one by one. You asked for Nissu[i] >= 2. What about Nen[i] >= 2 (grade 2 or above)? It counts only 2 students.',
    [`${JUDGE}step2`]:
        'You did not ask for the grade. Change line (06) to もし Nissu[i] >= 2 ならば:. Otherwise grade 1 students who can help are left out without a reason.',
    [`${JUDGE}step3`]: 'Press ▶ to run it. When it shows 4, the students with Nissu of 2 or more, you have done it.',
    [`${JUDGE}debug1`]: 'Check that you removed both "and" and "Nen[i] >= 2" from line (06).',
    [`${JUDGE}debug2`]: 'Keep Nissu[i] >= 2, which you asked for. Without it, all 6 students are counted.',
    [`${JUDGE}quiz.question`]:
        'The program was used without the fix and left out the grade 1 students. Who is responsible for explaining why?',
    [`${JUDGE}quiz.choice1`]: 'The person who decided to use it without checking',
    [`${JUDGE}quiz.choice2`]: 'The AI that wrote the program',
    [`${JUDGE}quiz.choice3`]: 'Nobody',
    [`${JUDGE}quiz.explanation`]:
        'An AI cannot take responsibility for the result. The person who decides to use it must be able to explain the conditions. When a program chooses people, read it with special care for conditions you did not ask for.',

    [`${TESTS}name`]: "Check the AI's Tests Too",
    [`${TESTS}task`]:
        'AI made the function 日数(toshi), which returns the days of a year, and 3 tests. It shows 3, so every test passes.\nBut the year 2100 should have 365 days. Add a test for 2100 and fix 日数 so that all 4 tests pass',
    [`${TESTS}step1`]:
        'A year has 366 days if it divides by 400, or if it divides by 4 but not by 100. The tests from line (08) are only 2024, 2023 and 2000: no year divides by 100 but not by 400.',
    [`${TESTS}step2`]:
        'Add もし 日数(2100) == 365 ならば: in line (14), and ok = ok + 1, indented, in line (15). Press ▶ and it still shows 3: your test found a mistake in the function.',
    [`${TESTS}step3`]:
        'Change the condition in line (03) to toshi ％ 400 == 0 or toshi ％ 4 == 0 and toshi ％ 100 != 0. and is worked out before or.',
    [`${TESTS}step4`]: 'Press ▶ to run it. When it shows 4, all 4 tests pass.',
    [`${TESTS}debug1`]: 'Do not change the expected values: 365 days for 2100 and 366 for 2000 are right.',
    [`${TESTS}debug2`]:
        'If it still shows 3 after the fix, check whether the test for 2000 fails now. You need the condition toshi ％ 400 == 0.',
    [`${TESTS}quiz.question`]: 'All 3 tests made by the AI passed. What can you say from this?',
    [`${TESTS}quiz.choice1`]: 'The program is right for any year',
    [`${TESTS}quiz.choice2`]: 'It worked as expected in those 3 cases',
    [`${TESTS}quiz.choice3`]: 'The AI made it, so no more checks are needed',
    [`${TESTS}quiz.explanation`]:
        'Tests tell you only about the cases you tried. When the same AI makes both the program and the tests, they may miss the same thing. Look up the conditions and add the missing cases yourself.',

    [`${COMPARE}name`]: 'Compare Two Answers and Choose',
    [`${COMPARE}task`]:
        'You asked AI twice for a function that rounds up the price per person to the next 100 yen, and got プランA and プランB. For 250 yen both give 300.\nCompare them from 50 to 300 yen in steps of 50, and show the prices where they differ',
    [`${COMPARE}step1`]:
        'Lines (06) and (07) compare only 250 yen. Press ▶ and both show 300. Is it the same for other prices? Read lines (03) and (05) and predict.',
    [`${COMPARE}step2`]:
        'Change line (06) to kingaku を 50 から 300 まで 50 ずつ増やしながら繰り返す:, and inside it, if プランA(kingaku) != プランB(kingaku), show kingaku.',
    [`${COMPARE}step3`]:
        'Press ▶ to run it. When it shows 100, 200 and 300, you have done it. Think about which answer is right there.',
    [`${COMPARE}debug1`]: '!= means "not equal". With ==, it shows the prices where they agree.',
    [`${COMPARE}debug2`]: 'Check that 表示する(kingaku) is inside もし (indented one more step).',
    [`${COMPARE}quiz.question`]: 'For 200 yen, プランA returns 300 and プランB returns 200. Which do you use?',
    [`${COMPARE}quiz.choice1`]: 'プランA, because it came first',
    [`${COMPARE}quiz.choice2`]: 'Either, because they agree for 250 yen',
    [`${COMPARE}quiz.choice3`]: 'プランB, because 200 yen is already a multiple of 100',
    [`${COMPARE}quiz.explanation`]:
        'Choose by whether it meets the conditions you asked for. 200 yen needs no rounding, so プランA collects 100 yen too much. Looking for where answers differ shows you what to check.',
};
