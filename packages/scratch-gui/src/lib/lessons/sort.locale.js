// コース「ならべかえ・さがす」（小学 6 年・小学校の情報の領域・#3700）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// 変数・リストの名前は courses.js の SORT_WORDS とそろえる（ja は「カード」「番号」「回数」、ja-Hira は「カード」「ばんごう」
// 「かいすう」、en は cards・number・count）。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.narabekae-sagasu.name': 'ならべかえ・さがす',
    'gui.lessons.course.narabekae-sagasu.description':
        'カードをリストに入れて、1 枚ずつさがしたり、小さい順にならべかえたりするよ。手でやるときと同じ手順を、コンピューターにさせよう。',
    'gui.lessons.lesson.sort-l1.name': 'カードをならべて、さがそう',

    [`${C}sort-l1-list.name`]: 'カードをリストに入れよう',
    [`${C}sort-l1-list.task`]:
        '緑の旗を押したら、リスト「カード」を空にして、カード 8・3・7・1・5 をこの順に入れよう。\n入れたら、紙のカードを手で小さい順にならべるとき、何をしているか考えよう',
    [`${C}sort-l1-list.step1`]:
        '「変数」の「リストを作る」で、リスト「カード」を作ろう（「すべてのスプライト用」）。ステージにリストが出るよ。',
    [`${C}sort-l1-list.step2`]: '「旗が押されたとき」の下に「カード のすべてを削除する」を入れよう。',
    [`${C}sort-l1-list.step3`]: '「(8) を カード に追加する」を 5 つつなげて、8・3・7・1・5 を入れよう。',
    [`${C}sort-l1-list.step4`]: '緑の旗を押して、ステージのリストに 5 枚のカードが入ったか見よう。',
    [`${C}sort-l1-list.debug1`]:
        'カードが 10 枚・15 枚とふえるときは、はじめに「カード のすべてを削除する」があるか見よう。',
    [`${C}sort-l1-list.debug2`]: 'リストがステージに出ないときは、パレットの「カード」の横のチェックを入れよう。',
    [`${C}sort-l1-list.quiz.question`]: 'リスト「カード」の 3 番目のカードはどれ？',
    [`${C}sort-l1-list.quiz.choice1`]: '7',
    [`${C}sort-l1-list.quiz.choice2`]: '3',
    [`${C}sort-l1-list.quiz.choice3`]: '1',
    [`${C}sort-l1-list.quiz.explanation`]:
        'リストは、入れた順に 1 番目・2 番目…と番号がつくよ。8・3・7 の 3 番目は 7。手でカードをならべるときも、「何番目のカードか」を見て、くらべているね。',

    [`${C}sort-l1-search.name`]: 'ひとつずつさがそう',
    [`${C}sort-l1-search.task`]:
        'リスト「カード」の 1 番目から順に 1 枚ずつ見て、7 のカードをさがそう。\nみつけたら「みつけた！ 3 番目」のように、何番目にあったかを言おう',
    [`${C}sort-l1-search.step1`]:
        '「カードをリストに入れよう」のプログラムから始めよう。手でさがすなら、1 枚目からめくって、7 が出るまで次のカードを見るね。',
    [`${C}sort-l1-search.step2`]:
        '変数「番号」を作って 1 にしよう。「〈(カード の (番号) 番目) = (7)〉まで繰り返す」の中で、「番号 を 1 ずつ変える」にしよう。',
    [`${C}sort-l1-search.step3`]:
        'くり返しが終わったら、「(みつけた！ ) と (番号)」に「( 番目)」をつないで、「言う」で言おう。',
    [`${C}sort-l1-search.step4`]: '緑の旗を押そう。何番目にあったかな？ 手でさがしたときと同じかな？',
    [`${C}sort-l1-search.debug1`]:
        'いつまでも終わらないときは、くり返しの中に「番号 を 1 ずつ変える」があるか見よう。',
    [`${C}sort-l1-search.debug2`]: '「みつけた！ 1 番目」と言うときは、「〜まで繰り返す」の「=」の右が 7 か見よう。',
    [`${C}sort-l1-search.quiz.question`]: 'このプログラムは、どうやってカードをさがした？',
    [`${C}sort-l1-search.quiz.choice1`]: '1 番目から順に、1 枚ずつ見た',
    [`${C}sort-l1-search.quiz.choice2`]: 'まん中から見た',
    [`${C}sort-l1-search.quiz.choice3`]: '全部のカードをいっぺんに見た',
    [`${C}sort-l1-search.quiz.explanation`]:
        'コンピューターも、手でさがすときと同じように、1 枚ずつ順に見ている。このさがし方を「線形探索」というよ。',

    [`${C}sort-l1-count.name`]: 'なおそう: 何回でみつかる？',
    [`${C}sort-l1-count.task`]:
        'さがす数を聞いて、何枚めくってみつけたかを言うプログラムがあるよ。でも、回数がおかしい。\n7 と 1 をさがすと何回か、手で数えて予想してから動かし、くらべて直そう',
    [`${C}sort-l1-count.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。「回数」はいくつから数え始めて、いつふえるかな？',
    [`${C}sort-l1-count.step2`]:
        '紙のカードで 7 と 1 をさがして、何枚めくったか数えよう（予想）。それから緑の旗を押して 7 と 1 を入れ、言った回数と予想をくらべよう。',
    [`${C}sort-l1-count.step3`]:
        '言った回数は、手で数えた回数より 1 回少ないね。1 枚目をめくった分を数えていないから。「回数 を (0) にする」を「回数 を (1) にする」に直そう。',
    [`${C}sort-l1-count.step4`]: 'もう一度、緑の旗を押して 7 と 1 をさがそう。手で数えた回数と同じになったかな？',
    [`${C}sort-l1-count.debug1`]:
        '何回も旗を押すと回数がふえていくときは、旗の下で「回数」を決めた数にしているか見よう。',
    [`${C}sort-l1-count.debug2`]:
        'いつまでも終わらないときは、「さがす数は？」にリストにある数（8・3・7・1・5）を半角で入れよう（全角の「７」は 7 と等しくない）。',
    [`${C}sort-l1-count.quiz.question`]: '5 枚のカードを 1 枚ずつさがすとき、いちばん多いと何回めくる？',
    [`${C}sort-l1-count.quiz.choice1`]: '5 回',
    [`${C}sort-l1-count.quiz.choice2`]: '1 回',
    [`${C}sort-l1-count.quiz.choice3`]: '10 回',
    [`${C}sort-l1-count.quiz.explanation`]:
        'さがす数がいちばん最後にあると、5 枚全部をめくる。カードが 100 枚なら 100 回。予想 → 実行 → くらべる → 直す、で回数のまちがいも見つけられたね。',

    [`${C}sort-l1-sort.name`]: 'ならべかえよう',
    [`${C}sort-l1-sort.task`]:
        'リスト「カード」を、となりどうしをくらべて入れかえる手順で、小さい順にならべかえよう。\n手でカードをならべかえるときと同じ手順だよ',
    [`${C}sort-l1-sort.step1`]: '「カードをリストに入れよう」のプログラムから始めよう。',
    [`${C}sort-l1-sort.step2`]:
        '「もし (カード の (番号) 番目) > (カード の (番号 + 1) 番目) なら」、2 枚を入れかえよう。左のカードを変数「とっておく」に入れてから、「〜番目を〜で置き換える」を 2 回使おう。',
    [`${C}sort-l1-sort.step3`]:
        '番号を 1 にして、入れかえを「4 回繰り返す」で 4 回しよう（番号を 1 ずつふやす）。いちばん大きいカードが右はしに来るよ。',
    [`${C}sort-l1-sort.step4`]: 'それを、もう 1 つの「4 回繰り返す」でくり返そう。',
    [`${C}sort-l1-sort.step5`]: '緑の旗を押して、ステージのリストが 1・3・5・7・8 にならんだか見よう。',
    [`${C}sort-l1-sort.debug1`]:
        '同じ数が 2 つになったときは、置き換える前に、左のカードを「とっておく」に入れているか見よう。',
    [`${C}sort-l1-sort.debug2`]: '少ししかならばないときは、外側のくり返しの中で、番号を 1 にもどしているか見よう。',

    [`${C}sort-l1-binary.name`]: 'まん中からさがそう',
    [`${C}sort-l1-binary.task`]:
        '小さい順にならんだカード 1・3・5・7・8 から、まん中のカードを見て、半分ずつしぼってさがそう。\n1 枚ずつなら 5 回かかる 8 を、3 回以内でみつけよう',
    [`${C}sort-l1-binary.step1`]: '「なおそう: 何回でみつかる？」のプログラムから始めよう。',
    [`${C}sort-l1-binary.step2`]:
        'カードを 1・3・5・7・8 の順に入れよう。変数「左」を 1、「右」を「カード の長さ」、「まん中」を「((左 + 右) / 2) の切り下げ」にしよう。',
    [`${C}sort-l1-binary.step3`]:
        '「まん中」のカードがさがす数でないあいだ、くり返そう。まん中のカードのほうが小さければ「左」を「まん中 + 1」、そうでなければ「右」を「まん中 - 1」にして、まん中を決め直し、回数を 1 ふやそう。',
    [`${C}sort-l1-binary.step4`]: '緑の旗を押して 8 をさがそう。1 枚ずつさがすときより少ない回数でみつかったかな？',
    [`${C}sort-l1-binary.debug1`]: 'いつまでも終わらないときは、くり返しの中で「まん中」を決め直しているか見よう。',
    [`${C}sort-l1-binary.debug2`]:
        'カードが小さい順にならんでいないと、まん中からはさがせないよ。リストが 1・3・5・7・8 か見よう。',
};

export const jaHira = {
    'gui.lessons.course.narabekae-sagasu.name': 'ならべかえ・さがす',
    'gui.lessons.course.narabekae-sagasu.description':
        'カードを リストに いれて、1 まいずつ さがしたり、ちいさい じゅんに ならべかえたり するよ。てで やるときと おなじ てじゅんを、コンピューターに させよう。',
    'gui.lessons.lesson.sort-l1.name': 'カードを ならべて、さがそう',

    [`${C}sort-l1-list.name`]: 'カードを リストに いれよう',
    [`${C}sort-l1-list.task`]:
        'みどりの はたを おしたら、リスト「カード」を からに して、カード 8・3・7・1・5 を この じゅんに いれよう。\nいれたら、かみの カードを てで ちいさい じゅんに ならべるとき、なにを しているか かんがえよう',
    [`${C}sort-l1-list.step1`]:
        '「へんすう」の「リストを つくる」で、リスト「カード」を つくろう（「すべての スプライトよう」）。ステージに リストが でるよ。',
    [`${C}sort-l1-list.step2`]: '「はたが おされたとき」の したに「カード の すべてを さくじょする」を いれよう。',
    [`${C}sort-l1-list.step3`]: '「(8) を カード に ついかする」を 5 つ つなげて、8・3・7・1・5 を いれよう。',
    [`${C}sort-l1-list.step4`]: 'みどりの はたを おして、ステージの リストに 5 まいの カードが はいったか みよう。',
    [`${C}sort-l1-list.debug1`]:
        'カードが 10 まい・15 まいと ふえる ときは、はじめに「カード の すべてを さくじょする」が あるか みよう。',
    [`${C}sort-l1-list.debug2`]:
        'リストが ステージに でない ときは、パレットの「カード」の よこの チェックを いれよう。',
    [`${C}sort-l1-list.quiz.question`]: 'リスト「カード」の 3 ばんめの カードは どれ？',
    [`${C}sort-l1-list.quiz.choice1`]: '7',
    [`${C}sort-l1-list.quiz.choice2`]: '3',
    [`${C}sort-l1-list.quiz.choice3`]: '1',
    [`${C}sort-l1-list.quiz.explanation`]:
        'リストは、いれた じゅんに 1 ばんめ・2 ばんめ…と ばんごうが つくよ。8・3・7 の 3 ばんめは 7。てで カードを ならべる ときも、「なんばんめの カードか」を みて、くらべて いるね。',

    [`${C}sort-l1-search.name`]: 'ひとつずつ さがそう',
    [`${C}sort-l1-search.task`]:
        'リスト「カード」の 1 ばんめから じゅんに 1 まいずつ みて、7 の カードを さがそう。\nみつけたら「みつけた！ 3 ばんめ」のように、なんばんめに あったかを いおう',
    [`${C}sort-l1-search.step1`]:
        '「カードを リストに いれよう」の プログラムから はじめよう。てで さがすなら、1 まいめから めくって、7 が でるまで つぎの カードを みるね。',
    [`${C}sort-l1-search.step2`]:
        'へんすう「ばんごう」を つくって 1 に しよう。「〈(カード の (ばんごう) ばんめ) = (7)〉まで くりかえす」の なかで、「ばんごう を 1 ずつ かえる」に しよう。',
    [`${C}sort-l1-search.step3`]:
        'くりかえしが おわったら、「(みつけた！ ) と (ばんごう)」に「( ばんめ)」を つないで、「いう」で いおう。',
    [`${C}sort-l1-search.step4`]:
        'みどりの はたを おそう。なんばんめに あったかな？ てで さがした ときと おなじかな？',
    [`${C}sort-l1-search.debug1`]:
        'いつまでも おわらない ときは、くりかえしの なかに「ばんごう を 1 ずつ かえる」が あるか みよう。',
    [`${C}sort-l1-search.debug2`]:
        '「みつけた！ 1 ばんめ」と いう ときは、「〜まで くりかえす」の「=」の みぎが 7 か みよう。',
    [`${C}sort-l1-search.quiz.question`]: 'この プログラムは、どうやって カードを さがした？',
    [`${C}sort-l1-search.quiz.choice1`]: '1 ばんめから じゅんに、1 まいずつ みた',
    [`${C}sort-l1-search.quiz.choice2`]: 'まんなかから みた',
    [`${C}sort-l1-search.quiz.choice3`]: 'ぜんぶの カードを いっぺんに みた',
    [`${C}sort-l1-search.quiz.explanation`]:
        'コンピューターも、てで さがす ときと おなじように、1 まいずつ じゅんに みて いる。この さがしかたを「せんけいたんさく」と いうよ。',

    [`${C}sort-l1-count.name`]: 'なおそう: なんかいで みつかる？',
    [`${C}sort-l1-count.task`]:
        'さがす かずを きいて、なんまい めくって みつけたかを いう プログラムが あるよ。でも、かいすうが おかしい。\n7 と 1 を さがすと なんかいか、てで かぞえて よそうしてから うごかし、くらべて なおそう',
    [`${C}sort-l1-count.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。「かいすう」は いくつから かぞえはじめて、いつ ふえるかな？',
    [`${C}sort-l1-count.step2`]:
        'かみの カードで 7 と 1 を さがして、なんまい めくったか かぞえよう（よそう）。それから みどりの はたを おして 7 と 1 を いれ、いった かいすうと よそうを くらべよう。',
    [`${C}sort-l1-count.step3`]:
        'いった かいすうは、てで かぞえた かいすうより 1 かい すくないね。1 まいめを めくった ぶんを かぞえて いないから。「かいすう を (0) に する」を「かいすう を (1) に する」に なおそう。',
    [`${C}sort-l1-count.step4`]:
        'もう いちど、みどりの はたを おして 7 と 1 を さがそう。てで かぞえた かいすうと おなじに なったかな？',
    [`${C}sort-l1-count.debug1`]:
        'なんかいも はたを おすと かいすうが ふえて いく ときは、はたの したで「かいすう」を きめた かずに して いるか みよう。',
    [`${C}sort-l1-count.debug2`]:
        'いつまでも おわらない ときは、「さがす かずは？」に リストに ある かず（8・3・7・1・5）を はんかくで いれよう（ぜんかくの「７」は 7 と ひとしくない）。',
    [`${C}sort-l1-count.quiz.question`]:
        '5 まいの カードを 1 まいずつ さがす とき、いちばん おおいと なんかい めくる？',
    [`${C}sort-l1-count.quiz.choice1`]: '5 かい',
    [`${C}sort-l1-count.quiz.choice2`]: '1 かい',
    [`${C}sort-l1-count.quiz.choice3`]: '10 かい',
    [`${C}sort-l1-count.quiz.explanation`]:
        'さがす かずが いちばん さいごに あると、5 まい ぜんぶを めくる。カードが 100 まいなら 100 かい。よそう → じっこう → くらべる → なおす、で かいすうの まちがいも みつけられたね。',

    [`${C}sort-l1-sort.name`]: 'ならべかえよう',
    [`${C}sort-l1-sort.task`]:
        'リスト「カード」を、となりどうしを くらべて いれかえる てじゅんで、ちいさい じゅんに ならべかえよう。\nてで カードを ならべかえる ときと おなじ てじゅんだよ',
    [`${C}sort-l1-sort.step1`]: '「カードを リストに いれよう」の プログラムから はじめよう。',
    [`${C}sort-l1-sort.step2`]:
        '「もし (カード の (ばんごう) ばんめ) > (カード の (ばんごう + 1) ばんめ) なら」、2 まいを いれかえよう。ひだりの カードを へんすう「とっておく」に いれてから、「〜ばんめを 〜で おきかえる」を 2 かい つかおう。',
    [`${C}sort-l1-sort.step3`]:
        'ばんごうを 1 に して、いれかえを「4 かい くりかえす」で 4 かい しよう（ばんごうを 1 ずつ ふやす）。いちばん おおきい カードが みぎはしに くるよ。',
    [`${C}sort-l1-sort.step4`]: 'それを、もう 1 つの「4 かい くりかえす」で くりかえそう。',
    [`${C}sort-l1-sort.step5`]: 'みどりの はたを おして、ステージの リストが 1・3・5・7・8 に ならんだか みよう。',
    [`${C}sort-l1-sort.debug1`]:
        'おなじ かずが 2 つに なった ときは、おきかえる まえに、ひだりの カードを「とっておく」に いれて いるか みよう。',
    [`${C}sort-l1-sort.debug2`]:
        'すこししか ならばない ときは、そとがわの くりかえしの なかで、ばんごうを 1 に もどして いるか みよう。',

    [`${C}sort-l1-binary.name`]: 'まんなかから さがそう',
    [`${C}sort-l1-binary.task`]:
        'ちいさい じゅんに ならんだ カード 1・3・5・7・8 から、まんなかの カードを みて、はんぶんずつ しぼって さがそう。\n1 まいずつなら 5 かい かかる 8 を、3 かい いないで みつけよう',
    [`${C}sort-l1-binary.step1`]: '「なおそう: なんかいで みつかる？」の プログラムから はじめよう。',
    [`${C}sort-l1-binary.step2`]:
        'カードを 1・3・5・7・8 の じゅんに いれよう。へんすう「ひだり」を 1、「みぎ」を「カード の ながさ」、「まんなか」を「((ひだり + みぎ) / 2) の きりさげ」に しよう。',
    [`${C}sort-l1-binary.step3`]:
        '「まんなか」の カードが さがす かずで ない あいだ、くりかえそう。まんなかの カードの ほうが ちいさければ「ひだり」を「まんなか + 1」、そうで なければ「みぎ」を「まんなか - 1」に して、まんなかを きめなおし、かいすうを 1 ふやそう。',
    [`${C}sort-l1-binary.step4`]:
        'みどりの はたを おして 8 を さがそう。1 まいずつ さがす ときより すくない かいすうで みつかったかな？',
    [`${C}sort-l1-binary.debug1`]:
        'いつまでも おわらない ときは、くりかえしの なかで「まんなか」を きめなおして いるか みよう。',
    [`${C}sort-l1-binary.debug2`]:
        'カードが ちいさい じゅんに ならんで いないと、まんなかからは さがせないよ。リストが 1・3・5・7・8 か みよう。',
};

export const en = {
    'gui.lessons.course.narabekae-sagasu.name': 'Sort and Search',
    'gui.lessons.course.narabekae-sagasu.description':
        'Put cards in a list, look for a card one by one, and sort the cards from the smallest. Make the computer follow the same steps you use by hand.',
    'gui.lessons.lesson.sort-l1.name': 'Sort the cards and search',

    [`${C}sort-l1-list.name`]: 'Put the cards in a list',
    [`${C}sort-l1-list.task`]:
        'When the green flag is clicked, empty the list "cards" and add the cards 8, 3, 7, 1, 5 in this order.\nThen think about what you do when you sort paper cards by hand',
    [`${C}sort-l1-list.step1`]:
        'Make a list "cards" with "Make a List" in Variables ("For all sprites"). The list shows on the stage.',
    [`${C}sort-l1-list.step2`]: 'Put "delete all of cards" under "when green flag clicked".',
    [`${C}sort-l1-list.step3`]: 'Join 5 "add (8) to cards" blocks to add 8, 3, 7, 1, 5.',
    [`${C}sort-l1-list.step4`]: 'Click the green flag and see the 5 cards in the list on the stage.',
    [`${C}sort-l1-list.debug1`]: 'If the list grows to 10 or 15 cards, check that "delete all of cards" comes first.',
    [`${C}sort-l1-list.debug2`]:
        'If the list does not show on the stage, check the box next to "cards" in the palette.',
    [`${C}sort-l1-list.quiz.question`]: 'Which card is the 3rd item of the list "cards"?',
    [`${C}sort-l1-list.quiz.choice1`]: '7',
    [`${C}sort-l1-list.quiz.choice2`]: '3',
    [`${C}sort-l1-list.quiz.choice3`]: '1',
    [`${C}sort-l1-list.quiz.explanation`]:
        'A list numbers its items 1st, 2nd, ... in the order you added them. In 8, 3, 7 the 3rd is 7. When you sort cards by hand, you also look at "which card" and compare them.',

    [`${C}sort-l1-search.name`]: 'Search one by one',
    [`${C}sort-l1-search.task`]:
        'Look at the cards of the list "cards" one by one from the 1st, and find the card 7.\nWhen you find it, say "Found it at place (number)"',
    [`${C}sort-l1-search.step1`]:
        'Start from the program of "Put the cards in a list". By hand, you turn the cards from the 1st until you see 7.',
    [`${C}sort-l1-search.step2`]:
        'Make a variable "number" and set it to 1. Inside "repeat until <(item (number) of cards) = (7)>", change number by 1.',
    [`${C}sort-l1-search.step3`]: 'After the loop, say "join (Found it at place ) (number)".',
    [`${C}sort-l1-search.step4`]: 'Click the green flag. At which place was it? Is it the same as by hand?',
    [`${C}sort-l1-search.debug1`]: 'If it never stops, check that "change number by 1" is inside the loop.',
    [`${C}sort-l1-search.debug2`]: 'If it says place 1, check that the right side of "=" in "repeat until" is 7.',
    [`${C}sort-l1-search.quiz.question`]: 'How did this program look for the card?',
    [`${C}sort-l1-search.quiz.choice1`]: 'It looked at the cards one by one from the 1st',
    [`${C}sort-l1-search.quiz.choice2`]: 'It looked at the middle first',
    [`${C}sort-l1-search.quiz.choice3`]: 'It looked at all the cards at once',
    [`${C}sort-l1-search.quiz.explanation`]:
        'The computer looks at the cards one by one, just as you do by hand. This way of searching is called "linear search".',

    [`${C}sort-l1-count.name`]: 'Fix it: how many looks?',
    [`${C}sort-l1-count.task`]:
        'Here is a program that asks for a number and says how many cards it turned to find it. But the count is wrong.\nCount by hand how many looks it takes to find 7 and 1, predict, run it, compare and fix it',
    [`${C}sort-l1-count.step1`]:
        'Understand the task and the activity diagram. From what number does "count" start, and when does it go up?',
    [`${C}sort-l1-count.step2`]:
        'Find 7 and 1 with paper cards and count how many cards you turned (your prediction). Then click the green flag, enter 7 and 1, and compare the count it says with your prediction.',
    [`${C}sort-l1-count.step3`]:
        'The count it says is 1 less than your count by hand, because it does not count the 1st card. Change "set count to (0)" to "set count to (1)".',
    [`${C}sort-l1-count.step4`]: 'Click the green flag again and find 7 and 1. Is it the same as your count by hand?',
    [`${C}sort-l1-count.debug1`]:
        'If the count keeps growing every time you click the flag, check that "count" is set under the flag.',
    [`${C}sort-l1-count.debug2`]:
        'If it never stops, answer "Which number?" with a number in the list (8, 3, 7, 1, 5).',
    [`${C}sort-l1-count.quiz.question`]: 'To search 5 cards one by one, how many cards do you turn at most?',
    [`${C}sort-l1-count.quiz.choice1`]: '5',
    [`${C}sort-l1-count.quiz.choice2`]: '1',
    [`${C}sort-l1-count.quiz.choice3`]: '10',
    [`${C}sort-l1-count.quiz.explanation`]:
        'If the number is the last card, you turn all 5 cards. With 100 cards, 100 looks. Predict, run, compare and fix: that is how you found the mistake in the count.',

    [`${C}sort-l1-sort.name`]: 'Sort the cards',
    [`${C}sort-l1-sort.task`]:
        'Sort the list "cards" from the smallest, by comparing neighbors and swapping them.\nThese are the same steps as sorting cards by hand',
    [`${C}sort-l1-sort.step1`]: 'Start from the program of "Put the cards in a list".',
    [`${C}sort-l1-sort.step2`]:
        '"If (item (number) of cards) > (item (number + 1) of cards) then" swap the 2 cards. Put the left card in a variable "keep" first, then use "replace item ... of cards with ..." twice.',
    [`${C}sort-l1-sort.step3`]:
        'Set number to 1 and swap with "repeat 4" (change number by 1 each time). The biggest card comes to the right end.',
    [`${C}sort-l1-sort.step4`]: 'Repeat that with another "repeat 4".',
    [`${C}sort-l1-sort.step5`]: 'Click the green flag and see the list on the stage become 1, 3, 5, 7, 8.',
    [`${C}sort-l1-sort.debug1`]:
        'If the same number appears twice, check that you put the left card in "keep" before replacing it.',
    [`${C}sort-l1-sort.debug2`]:
        'If only a few cards get sorted, check that number goes back to 1 inside the outer loop.',

    [`${C}sort-l1-binary.name`]: 'Search from the middle',
    [`${C}sort-l1-binary.task`]:
        'From the sorted cards 1, 3, 5, 7, 8, look at the middle card and narrow down by half.\nFind 8, which takes 5 looks one by one, in 3 looks or fewer',
    [`${C}sort-l1-binary.step1`]: 'Start from the program of "Fix it: how many looks?".',
    [`${C}sort-l1-binary.step2`]:
        'Add the cards in the order 1, 3, 5, 7, 8. Set "left" to 1, "right" to "length of cards", and "middle" to "floor of ((left + right) / 2)".',
    [`${C}sort-l1-binary.step3`]:
        'Repeat until the middle card is the number. If the middle card is smaller, set left to middle + 1, else set right to middle - 1. Then set middle again and change count by 1.',
    [`${C}sort-l1-binary.step4`]: 'Click the green flag and find 8. Did it take fewer looks than one by one?',
    [`${C}sort-l1-binary.debug1`]: 'If it never stops, check that you set "middle" again inside the loop.',
    [`${C}sort-l1-binary.debug2`]:
        'You cannot search from the middle unless the cards are sorted. Check that the list is 1, 3, 5, 7, 8.',
};
