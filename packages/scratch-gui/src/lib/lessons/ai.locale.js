// コース「AI に相談してつくろう」（小学 6 年・生成AI・プログラミング的思考の見直し・#3703）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 「生成AI に相談」のボタンの名前（［ブロックにできるか調べる］［このブロックを入れる］など）は docs/genai-consult/ の画面にそろえる。
// 相談先はクラスで決まる（Gemini など）ので、ボタンの名前に入る相談先は「学校の生成AI」と書く。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.ai-ni-soudan-shite-tsukurou.name': 'AI に相談してつくろう',
    'gui.lessons.course.ai-ni-soudan-shite-tsukurou.description':
        '作りたいことをことばにして AI に相談し、返ってきたブロックを読んで予想してから動かして確かめ、ちがったら直すよ。',
    'gui.lessons.lesson.ai-l1.name': '予想して、確かめて、直そう',

    [`${C}ai-l1-walk.name`]: 'AI に相談して歩かせよう',
    [`${C}ai-l1-walk.task`]:
        '「緑の旗を押したら、ネコが 10 歩ずつ 10 回歩く」プログラムを、AI に相談してつくろう。\n入れる前に、どう動くか予想してから確かめよう',
    [`${C}ai-l1-walk.step1`]:
        'スクリプトエリアの左下の「AI に相談」を押して「ブロックの使い方がわからない」を選び、作りたいことを自分のことばで書こう。例:「緑の旗を押したら、ネコが 10 歩ずつ 10 回歩くようにしたい」。「AI に相談」が出ていないときは、このあとのヒントのブロックを見て、自分で組もう。',
    [`${C}ai-l1-walk.step2`]:
        '相談の文をコピーして、学校の生成AI に貼りつけて送ろう。答えが来たら、まるごと貼りつけて［ブロックにできるか調べる］を押そう。',
    [`${C}ai-l1-walk.step3`]:
        '入れる前に、増えるブロックを読んで、ネコがどう動くか予想しよう。予想を書いてから［このブロックを入れる］を押すよ。答えはこんなブロックになるはず。',
    [`${C}ai-l1-walk.step4`]:
        '緑の旗を押して、予想どおりに動いたか確かめよう。ちがったら、どこがちがったかを考えよう。',
    [`${C}ai-l1-walk.debug1`]: '「AI に相談」が出ていないときは、ヒントのブロックを見て、自分で組もう。',
    [`${C}ai-l1-walk.debug2`]: 'ブロックにできなかったときは、［書き直しのお願いをコピー］で、もう一度 AI に送ろう。',
    [`${C}ai-l1-walk.quiz.question`]: 'AI が考えたブロックを入れる前に、まずすることは？',
    [`${C}ai-l1-walk.quiz.choice1`]: 'すぐに入れて、旗を押す',
    [`${C}ai-l1-walk.quiz.choice2`]: 'ブロックを読んで、どう動くか予想する',
    [`${C}ai-l1-walk.quiz.choice3`]: '何もしないで閉じる',
    [`${C}ai-l1-walk.quiz.explanation`]:
        '先に予想しておくと、動かしたときに「合っていた」「ちがっていた」が分かるよ。AI の答えも、自分で確かめてから使おう。',

    [`${C}ai-l1-greet.name`]: '予想してから確かめよう',
    [`${C}ai-l1-greet.task`]:
        '「ネコを押したら、『こんにちは！』と 2 秒言って、そのあと 1 回転する」プログラムを、AI に相談してつくろう。\n入れる前に、何度まわるかを予想しよう',
    [`${C}ai-l1-greet.step1`]:
        '「AI に相談」を押して「ブロックの使い方がわからない」を選び、作りたいことを書こう。例:「ネコを押したら、『こんにちは！』と 2 秒言って、そのあと 1 回転するようにしたい」。「AI に相談」が出ていないときは、このあとのヒントのブロックを見て、自分で組もう。',
    [`${C}ai-l1-greet.step2`]:
        '答えのブロックを読んで予想しよう。何度ずつ、何回まわる？ かけ算すると、ぜんぶで何度？ 1 回転は 360 度だよ。',
    [`${C}ai-l1-greet.step3`]:
        'ステージのネコを押して、予想どおりか確かめよう。まわりすぎたり、たりなかったりしたら、数を直そう。',
    [`${C}ai-l1-greet.debug1`]: '「AI に相談」が出ていないときは、ヒントのブロックを見て、自分で組もう。',
    [`${C}ai-l1-greet.debug2`]:
        '押しても動かないときは、いちばん上のブロックが「このスプライトが押されたとき」か見よう。',
    [`${C}ai-l1-greet.debug3`]:
        '1 回転にならないときは、「回す」の度と「繰り返す」の回数をかけて、360 になるか計算しよう。',
    [`${C}ai-l1-greet.quiz.question`]: '動かしたら、予想とちがう動きをした。まずすることは？',
    [`${C}ai-l1-greet.quiz.choice1`]: 'AI の答えだから、そのままにする',
    [`${C}ai-l1-greet.quiz.choice2`]: 'プログラムをぜんぶ消す',
    [`${C}ai-l1-greet.quiz.choice3`]: '予想とどこがちがったかを、ブロックと見くらべる',
    [`${C}ai-l1-greet.quiz.explanation`]:
        'ちがったところを見つけると、どのブロックを直せばよいかが分かるよ。予想 → 実行 → 見くらべる → 直す、をくり返そう。',

    [`${C}ai-l1-fix.name`]: 'AI の答えを直そう',
    [`${C}ai-l1-fix.task`]:
        '「緑の旗を押したら、ネコが右の端に着くまで歩く」ようにしたくて AI に相談したら、はじめから入っているプログラムが返ってきた。\n動かして確かめ、端に着くまで歩くように直そう',
    [`${C}ai-l1-fix.step1`]: 'これが AI の答えだよ。ネコが右の端まで歩く…と予想したら、緑の旗を押して確かめよう。',
    [`${C}ai-l1-fix.step2`]:
        'ネコは右の端まで行ったかな？ 10 回だけでは届かないね。AI の答えが、いつも正しいとはかぎらないよ。',
    [`${C}ai-l1-fix.step3`]:
        '「AI に相談」で「思ったとおりに動かない」を選び、どこがちがったかを書いて、もう一度相談しよう。自分で直してもいいよ。「AI に相談」が出ていないときは、次のヒントのブロックを見て、自分で直そう。',
    [`${C}ai-l1-fix.step4`]:
        '「〜まで繰り返す」の条件に「端に触れた」を入れると、端に着くまで歩くよ。はじめに左へ寄せておこう。',
    [`${C}ai-l1-fix.step5`]: '緑の旗を押して、ネコが右の端で止まるか確かめよう。',
    [`${C}ai-l1-fix.debug1`]:
        'すぐに止まるときは、はじめの場所がもう端に触れているかもしれない。x座標を -150 くらいにしよう。',
    [`${C}ai-l1-fix.debug2`]: '止まらないときは、「端に触れた」が「〜まで繰り返す」の条件に入っているか見よう。',
    [`${C}ai-l1-fix.quiz.question`]: 'AI の答えが、思ったとおりに動かなかった。どうする？',
    [`${C}ai-l1-fix.quiz.choice1`]: '動かして確かめ、ちがうところを直す（AI にもう一度聞いてもよい）',
    [`${C}ai-l1-fix.quiz.choice2`]: 'AI はまちがえないので、そのまま使う',
    [`${C}ai-l1-fix.quiz.choice3`]: 'あきらめる',
    [`${C}ai-l1-fix.quiz.explanation`]:
        'AI もまちがえることがあるよ。動かして確かめ、どこがちがうかを見つけて直すのは、作る人の大事な仕事だね。',

    [`${C}ai-l1-ask.name`]: '質問するプログラムをつくろう',
    [`${C}ai-l1-ask.task`]:
        '「ネコを押したら、すきな食べ物を聞いて、答えに『が好きなんだね』をつなげて言う」プログラムを、AI に相談してつくろう',
    [`${C}ai-l1-ask.step1`]:
        '「AI に相談」を押して「ブロックの使い方がわからない」を選び、作りたいことを書こう。例:「ネコを押したら、すきな食べ物を聞いて、答えのあとに『が好きなんだね』をつけて言うようにしたい」。「AI に相談」が出ていないときは、このあとのヒントのブロックを見て、自分で組もう。',
    [`${C}ai-l1-ask.step2`]: '答えのブロックを読んで予想しよう。「りんご」と答えたら、ネコは何と言う？',
    [`${C}ai-l1-ask.step3`]: 'ネコを押して答えを入れ、予想どおりに言うか確かめよう。',
    [`${C}ai-l1-ask.debug1`]: '「AI に相談」が出ていないときは、ヒントのブロックを見て、自分で組もう。',
    [`${C}ai-l1-ask.debug2`]:
        '答えがそのまま言われるときは、「演算」の「（ ）と（ ）」で、答えとことばをつないでいるか見よう。',
    [`${C}ai-l1-ask.debug3`]: '聞かれないときは、いちばん上が「このスプライトが押されたとき」か見よう。',

    [`${C}ai-l1-touch.name`]: 'さわると色が変わるネコ',
    [`${C}ai-l1-touch.task`]:
        '「緑の旗を押したら、ずっと、マウスのポインターがさわっているあいだ、ネコの色が変わる」プログラムを、AI に相談してつくろう。\nできたら、AI の答えのどこが合っていたかをふりかえろう',
    [`${C}ai-l1-touch.step1`]:
        '「AI に相談」を押して「ブロックの使い方がわからない」を選び、作りたいことを書こう。例:「緑の旗を押したら、ずっと、マウスのポインターにさわっているあいだ、ネコの色が変わるようにしたい」。「AI に相談」が出ていないときは、このあとのヒントのブロックを見て、自分で組もう。',
    [`${C}ai-l1-touch.step2`]: '答えのブロックを読んで予想しよう。「もし」が無かったら、どうなると思う？',
    [`${C}ai-l1-touch.step3`]:
        '緑の旗を押して、ネコにマウスのポインターを重ねて確かめよう。AI の答えのどこが合っていたかな？',
    [`${C}ai-l1-touch.debug1`]: '「AI に相談」が出ていないときは、ヒントのブロックを見て、自分で組もう。',
    [`${C}ai-l1-touch.debug2`]:
        '色が変わらないときは、「もし」の条件が「マウスのポインターに触れた」になっているか見よう。',
    [`${C}ai-l1-touch.debug3`]: '一度しか変わらないときは、「もし」が「ずっと」の中に入っているか見よう。',
};

export const jaHira = {
    'gui.lessons.course.ai-ni-soudan-shite-tsukurou.name': 'AI に そうだんして つくろう',
    'gui.lessons.course.ai-ni-soudan-shite-tsukurou.description':
        'つくりたい ことを ことばに して AI に そうだんし、かえって きた ブロックを よんで よそうしてから うごかして たしかめ、ちがったら なおすよ。',
    'gui.lessons.lesson.ai-l1.name': 'よそうして、たしかめて、なおそう',

    [`${C}ai-l1-walk.name`]: 'AI に そうだんして あるかせよう',
    [`${C}ai-l1-walk.task`]:
        '「みどりの はたを おしたら、ネコが 10 ほずつ 10 かい あるく」プログラムを、AI に そうだんして つくろう。\nいれる まえに、どう うごくか よそうしてから たしかめよう',
    [`${C}ai-l1-walk.step1`]:
        'スクリプトエリアの ひだりしたの「AI に そうだん」を おして「ブロックのつかいかたがわからない」を えらび、つくりたい ことを じぶんの ことばで かこう。れい:「みどりの はたを おしたら、ネコが 10 ほずつ 10 かい あるくように したい」。「AI に そうだん」が でて いない ときは、この あとの ヒントの ブロックを みて、じぶんで くもう。',
    [`${C}ai-l1-walk.step2`]:
        'そうだんの ぶんを コピーして、がっこうの せいせいAI に はりつけて おくろう。こたえが きたら、まるごと はりつけて［ブロックにできるかしらべる］を おそう。',
    [`${C}ai-l1-walk.step3`]:
        'いれる まえに、ふえる ブロックを よんで、ネコが どう うごくか よそうしよう。よそうを かいてから［このブロックをいれる］を おすよ。こたえは こんな ブロックに なるはず。',
    [`${C}ai-l1-walk.step4`]:
        'みどりの はたを おして、よそうどおりに うごいたか たしかめよう。ちがったら、どこが ちがったかを かんがえよう。',
    [`${C}ai-l1-walk.debug1`]: '「AI に そうだん」が でて いない ときは、ヒントの ブロックを みて、じぶんで くもう。',
    [`${C}ai-l1-walk.debug2`]:
        'ブロックに できなかった ときは、［かきなおしのおねがいをコピー］で、もう いちど AI に おくろう。',
    [`${C}ai-l1-walk.quiz.question`]: 'AI が かんがえた ブロックを いれる まえに、まず する ことは？',
    [`${C}ai-l1-walk.quiz.choice1`]: 'すぐに いれて、はたを おす',
    [`${C}ai-l1-walk.quiz.choice2`]: 'ブロックを よんで、どう うごくか よそうする',
    [`${C}ai-l1-walk.quiz.choice3`]: 'なにも しないで とじる',
    [`${C}ai-l1-walk.quiz.explanation`]:
        'さきに よそうして おくと、うごかした ときに「あって いた」「ちがって いた」が わかるよ。AI の こたえも、じぶんで たしかめてから つかおう。',

    [`${C}ai-l1-greet.name`]: 'よそうしてから たしかめよう',
    [`${C}ai-l1-greet.task`]:
        '「ネコを おしたら、『こんにちは！』と 2 びょう いって、その あと 1 かいてん する」プログラムを、AI に そうだんして つくろう。\nいれる まえに、なんど まわるかを よそうしよう',
    [`${C}ai-l1-greet.step1`]:
        '「AI に そうだん」を おして「ブロックのつかいかたがわからない」を えらび、つくりたい ことを かこう。れい:「ネコを おしたら、『こんにちは！』と 2 びょう いって、その あと 1 かいてん するように したい」。「AI に そうだん」が でて いない ときは、この あとの ヒントの ブロックを みて、じぶんで くもう。',
    [`${C}ai-l1-greet.step2`]:
        'こたえの ブロックを よんで よそうしよう。なんどずつ、なんかい まわる？ かけざん すると、ぜんぶで なんど？ 1 かいてんは 360 どだよ。',
    [`${C}ai-l1-greet.step3`]:
        'ステージの ネコを おして、よそうどおりか たしかめよう。まわりすぎたり、たりなかったり したら、かずを なおそう。',
    [`${C}ai-l1-greet.debug1`]:
        '「AI に そうだん」が でて いない ときは、ヒントの ブロックを みて、じぶんで くもう。',
    [`${C}ai-l1-greet.debug2`]:
        'おしても うごかない ときは、いちばん うえの ブロックが「この スプライトが おされた とき」か みよう。',
    [`${C}ai-l1-greet.debug3`]:
        '1 かいてんに ならない ときは、「まわす」の どと「くりかえす」の かいすうを かけて、360 に なるか けいさんしよう。',
    [`${C}ai-l1-greet.quiz.question`]: 'うごかしたら、よそうと ちがう うごきを した。まず する ことは？',
    [`${C}ai-l1-greet.quiz.choice1`]: 'AI の こたえだから、その ままに する',
    [`${C}ai-l1-greet.quiz.choice2`]: 'プログラムを ぜんぶ けす',
    [`${C}ai-l1-greet.quiz.choice3`]: 'よそうと どこが ちがったかを、ブロックと みくらべる',
    [`${C}ai-l1-greet.quiz.explanation`]:
        'ちがった ところを みつけると、どの ブロックを なおせば よいかが わかるよ。よそう → じっこう → みくらべる → なおす、を くりかえそう。',

    [`${C}ai-l1-fix.name`]: 'AI の こたえを なおそう',
    [`${C}ai-l1-fix.task`]:
        '「みどりの はたを おしたら、ネコが みぎの はしに つくまで あるく」ように したくて AI に そうだんしたら、はじめから はいって いる プログラムが かえって きた。\nうごかして たしかめ、はしに つくまで あるくように なおそう',
    [`${C}ai-l1-fix.step1`]:
        'これが AI の こたえだよ。ネコが みぎの はしまで あるく…と よそうしたら、みどりの はたを おして たしかめよう。',
    [`${C}ai-l1-fix.step2`]:
        'ネコは みぎの はしまで いったかな？ 10 かいだけでは とどかないね。AI の こたえが、いつも ただしいとは かぎらないよ。',
    [`${C}ai-l1-fix.step3`]:
        '「AI に そうだん」で「おもったとおりにうごかない」を えらび、どこが ちがったかを かいて、もう いちど そうだんしよう。じぶんで なおしても いいよ。「AI に そうだん」が でて いない ときは、つぎの ヒントの ブロックを みて、じぶんで なおそう。',
    [`${C}ai-l1-fix.step4`]:
        '「〜まで くりかえす」の じょうけんに「はしに ふれた」を いれると、はしに つくまで あるくよ。はじめに ひだりへ よせて おこう。',
    [`${C}ai-l1-fix.step5`]: 'みどりの はたを おして、ネコが みぎの はしで とまるか たしかめよう。',
    [`${C}ai-l1-fix.debug1`]:
        'すぐに とまる ときは、はじめの ばしょが もう はしに ふれて いるかも しれない。xざひょうを -150 くらいに しよう。',
    [`${C}ai-l1-fix.debug2`]:
        'とまらない ときは、「はしに ふれた」が「〜まで くりかえす」の じょうけんに はいって いるか みよう。',
    [`${C}ai-l1-fix.quiz.question`]: 'AI の こたえが、おもった とおりに うごかなかった。どうする？',
    [`${C}ai-l1-fix.quiz.choice1`]: 'うごかして たしかめ、ちがう ところを なおす（AI に もう いちど きいても よい）',
    [`${C}ai-l1-fix.quiz.choice2`]: 'AI は まちがえないので、その まま つかう',
    [`${C}ai-l1-fix.quiz.choice3`]: 'あきらめる',
    [`${C}ai-l1-fix.quiz.explanation`]:
        'AI も まちがえる ことが あるよ。うごかして たしかめ、どこが ちがうかを みつけて なおすのは、つくる ひとの だいじな しごとだね。',

    [`${C}ai-l1-ask.name`]: 'しつもんする プログラムを つくろう',
    [`${C}ai-l1-ask.task`]:
        '「ネコを おしたら、すきな たべものを きいて、こたえに『が すきなんだね』を つなげて いう」プログラムを、AI に そうだんして つくろう',
    [`${C}ai-l1-ask.step1`]:
        '「AI に そうだん」を おして「ブロックのつかいかたがわからない」を えらび、つくりたい ことを かこう。れい:「ネコを おしたら、すきな たべものを きいて、こたえの あとに『が すきなんだね』を つけて いうように したい」。「AI に そうだん」が でて いない ときは、この あとの ヒントの ブロックを みて、じぶんで くもう。',
    [`${C}ai-l1-ask.step2`]: 'こたえの ブロックを よんで よそうしよう。「りんご」と こたえたら、ネコは なんと いう？',
    [`${C}ai-l1-ask.step3`]: 'ネコを おして こたえを いれ、よそうどおりに いうか たしかめよう。',
    [`${C}ai-l1-ask.debug1`]: '「AI に そうだん」が でて いない ときは、ヒントの ブロックを みて、じぶんで くもう。',
    [`${C}ai-l1-ask.debug2`]:
        'こたえが その まま いわれる ときは、「えんざん」の「（ ）と（ ）」で、こたえと ことばを つないで いるか みよう。',
    [`${C}ai-l1-ask.debug3`]: 'きかれない ときは、いちばん うえが「この スプライトが おされた とき」か みよう。',

    [`${C}ai-l1-touch.name`]: 'さわると いろが かわる ネコ',
    [`${C}ai-l1-touch.task`]:
        '「みどりの はたを おしたら、ずっと、マウスの ポインターが さわって いる あいだ、ネコの いろが かわる」プログラムを、AI に そうだんして つくろう。\nできたら、AI の こたえの どこが あって いたかを ふりかえろう',
    [`${C}ai-l1-touch.step1`]:
        '「AI に そうだん」を おして「ブロックのつかいかたがわからない」を えらび、つくりたい ことを かこう。れい:「みどりの はたを おしたら、ずっと、マウスの ポインターに さわって いる あいだ、ネコの いろが かわるように したい」。「AI に そうだん」が でて いない ときは、この あとの ヒントの ブロックを みて、じぶんで くもう。',
    [`${C}ai-l1-touch.step2`]: 'こたえの ブロックを よんで よそうしよう。「もし」が なかったら、どう なると おもう？',
    [`${C}ai-l1-touch.step3`]:
        'みどりの はたを おして、ネコに マウスの ポインターを かさねて たしかめよう。AI の こたえの どこが あって いたかな？',
    [`${C}ai-l1-touch.debug1`]:
        '「AI に そうだん」が でて いない ときは、ヒントの ブロックを みて、じぶんで くもう。',
    [`${C}ai-l1-touch.debug2`]:
        'いろが かわらない ときは、「もし」の じょうけんが「マウスの ポインターに ふれた」に なって いるか みよう。',
    [`${C}ai-l1-touch.debug3`]:
        'いちどしか かわらない ときは、「もし」が「ずっと」の なかに はいって いるか みよう。',
};

export const en = {
    'gui.lessons.course.ai-ni-soudan-shite-tsukurou.name': 'Make It with AI',
    'gui.lessons.course.ai-ni-soudan-shite-tsukurou.description':
        'Put what you want to make into words and ask AI. Read the blocks it gives back, predict what they do, run them to check, and fix them if they are wrong.',
    'gui.lessons.lesson.ai-l1.name': 'Predict, Check and Fix',

    [`${C}ai-l1-walk.name`]: 'Ask AI to Make the Cat Walk',
    [`${C}ai-l1-walk.task`]:
        'Ask AI to make a program: "When the green flag is clicked, the cat walks 10 steps 10 times."\nBefore you add it, predict how it moves, then check',
    [`${C}ai-l1-walk.step1`]:
        'Click "Ask AI" at the bottom left of the code area, choose "I don\'t know how to use a block" and write what you want in your own words. For example: "When the green flag is clicked, I want the cat to walk 10 steps 10 times." If "Ask AI" is not shown, look at the blocks in the next hints and build them yourself.',
    [`${C}ai-l1-walk.step2`]:
        "Copy the question, paste it into your school's generative AI and send it. When the answer comes, paste all of it and click [Check if it can become blocks].",
    [`${C}ai-l1-walk.step3`]:
        'Before you add them, read the new blocks and predict how the cat moves. Write your prediction, then click [Put these blocks in]. The answer should look like these blocks.',
    [`${C}ai-l1-walk.step4`]:
        'Click the green flag and check that it moved as you predicted. If not, think about what was different.',
    [`${C}ai-l1-walk.debug1`]: 'If "Ask AI" is not shown, look at the blocks in the hint and build them yourself.',
    [`${C}ai-l1-walk.debug2`]:
        'If it could not become blocks, click [Copy a request to rewrite it] and send it to the AI again.',
    [`${C}ai-l1-walk.quiz.question`]: 'What do you do first, before adding the blocks the AI made?',
    [`${C}ai-l1-walk.quiz.choice1`]: 'Add them right away and click the flag',
    [`${C}ai-l1-walk.quiz.choice2`]: 'Read the blocks and predict how they move',
    [`${C}ai-l1-walk.quiz.choice3`]: 'Close it without doing anything',
    [`${C}ai-l1-walk.quiz.explanation`]:
        'If you predict first, you can tell "right" or "different" when you run it. Check the answer of the AI yourself before you use it.',

    [`${C}ai-l1-greet.name`]: 'Predict, Then Check',
    [`${C}ai-l1-greet.task`]:
        'Ask AI to make a program: "When the cat is clicked, it says \'Hello!\' for 2 seconds, then turns around once."\nBefore you add it, predict how many degrees it turns',
    [`${C}ai-l1-greet.step1`]:
        'Click "Ask AI", choose "I don\'t know how to use a block" and write what you want. For example: "When the cat is clicked, I want it to say \'Hello!\' for 2 seconds, then turn around once." If "Ask AI" is not shown, look at the blocks in the next hints and build them yourself.',
    [`${C}ai-l1-greet.step2`]:
        'Read the blocks of the answer and predict. How many degrees each time, and how many times? Multiply them: how many degrees in all? Once around is 360 degrees.',
    [`${C}ai-l1-greet.step3`]:
        'Click the cat on the stage and check your prediction. If it turns too much or too little, fix the numbers.',
    [`${C}ai-l1-greet.debug1`]: 'If "Ask AI" is not shown, look at the blocks in the hint and build them yourself.',
    [`${C}ai-l1-greet.debug2`]: 'If nothing happens, check that the top block is "when this sprite clicked".',
    [`${C}ai-l1-greet.debug3`]:
        'If it does not turn around once, multiply the degrees of "turn" by the times of "repeat" and check that it makes 360.',
    [`${C}ai-l1-greet.quiz.question`]:
        'When you ran it, it moved differently from your prediction. What do you do first?',
    [`${C}ai-l1-greet.quiz.choice1`]: 'Leave it, because it is the answer of the AI',
    [`${C}ai-l1-greet.quiz.choice2`]: 'Delete the whole program',
    [`${C}ai-l1-greet.quiz.choice3`]: 'Compare the blocks with your prediction to find what was different',
    [`${C}ai-l1-greet.quiz.explanation`]:
        'When you find what was different, you know which block to fix. Repeat: predict, run, compare, fix.',

    [`${C}ai-l1-fix.name`]: "Fix the AI's Answer",
    [`${C}ai-l1-fix.task`]:
        'You asked AI: "When the green flag is clicked, the cat walks until it reaches the right edge." The program already in the code area came back.\nRun it to check, and fix it so the cat walks until it reaches the edge',
    [`${C}ai-l1-fix.step1`]:
        'This is the answer of the AI. If you predict that the cat walks to the right edge, click the green flag and check.',
    [`${C}ai-l1-fix.step2`]:
        'Did the cat reach the right edge? 10 times is not enough. The answer of the AI is not always right.',
    [`${C}ai-l1-fix.step3`]:
        'With "Ask AI", choose "It doesn\'t work the way I want", write what was different and ask again. You can also fix it yourself. If "Ask AI" is not shown, look at the blocks in the next hint and fix it yourself.',
    [`${C}ai-l1-fix.step4`]:
        'Put "touching edge" in the condition of "repeat until", and the cat walks until it reaches the edge. Move it to the left first.',
    [`${C}ai-l1-fix.step5`]: 'Click the green flag and check that the cat stops at the right edge.',
    [`${C}ai-l1-fix.debug1`]:
        'If it stops right away, it may already be touching the edge at the start. Set x to about -150.',
    [`${C}ai-l1-fix.debug2`]:
        'If it does not stop, check that "touching edge" is in the condition of "repeat until".',
    [`${C}ai-l1-fix.quiz.question`]: 'The answer of the AI did not work as you wanted. What do you do?',
    [`${C}ai-l1-fix.quiz.choice1`]: 'Run it to check and fix what is wrong (you can ask the AI again)',
    [`${C}ai-l1-fix.quiz.choice2`]: 'Use it as it is, because AI never makes mistakes',
    [`${C}ai-l1-fix.quiz.choice3`]: 'Give up',
    [`${C}ai-l1-fix.quiz.explanation`]:
        'AI can make mistakes too. Running it to check, finding what is wrong and fixing it is an important job of the maker.',

    [`${C}ai-l1-ask.name`]: 'Make a Program That Asks',
    [`${C}ai-l1-ask.task`]:
        'Ask AI to make a program: "When the cat is clicked, it asks what food you like and says \'You like\' joined with the answer"',
    [`${C}ai-l1-ask.step1`]:
        'Click "Ask AI", choose "I don\'t know how to use a block" and write what you want. For example: "When the cat is clicked, I want it to ask what food I like and say \'You like\' joined with the answer." If "Ask AI" is not shown, look at the blocks in the next hints and build them yourself.',
    [`${C}ai-l1-ask.step2`]:
        'Read the blocks of the answer and predict. If you answer "apples", what does the cat say?',
    [`${C}ai-l1-ask.step3`]: 'Click the cat, type an answer and check that it says what you predicted.',
    [`${C}ai-l1-ask.debug1`]: 'If "Ask AI" is not shown, look at the blocks in the hint and build them yourself.',
    [`${C}ai-l1-ask.debug2`]:
        'If it says only the answer, check that "join ( ) ( )" of Operators joins the words and the answer.',
    [`${C}ai-l1-ask.debug3`]: 'If it does not ask, check that the top block is "when this sprite clicked".',

    [`${C}ai-l1-touch.name`]: 'A Cat That Changes Color When Touched',
    [`${C}ai-l1-touch.task`]:
        'Ask AI to make a program: "When the green flag is clicked, the color of the cat keeps changing while the mouse pointer touches it."\nWhen it works, look back at which parts of the answer of the AI were right',
    [`${C}ai-l1-touch.step1`]:
        'Click "Ask AI", choose "I don\'t know how to use a block" and write what you want. For example: "When the green flag is clicked, I want the color of the cat to keep changing while the mouse pointer touches it." If "Ask AI" is not shown, look at the blocks in the next hints and build them yourself.',
    [`${C}ai-l1-touch.step2`]: 'Read the blocks of the answer and predict. What happens if there is no "if"?',
    [`${C}ai-l1-touch.step3`]:
        'Click the green flag, put the mouse pointer on the cat and check. Which parts of the answer of the AI were right?',
    [`${C}ai-l1-touch.debug1`]: 'If "Ask AI" is not shown, look at the blocks in the hint and build them yourself.',
    [`${C}ai-l1-touch.debug2`]:
        'If the color does not change, check that the condition of "if" is "touching mouse-pointer".',
    [`${C}ai-l1-touch.debug3`]: 'If it changes only once, check that "if" is inside "forever".',
};
