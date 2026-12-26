// コース「センサーでロボットを動かそう」（小学 4〜6 年・小学校の情報の領域・#3699）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// ブロックの名前は日本語の UI の表示（拡張機能の「AkaDako」・「[A ボタン(内蔵)] が 1 である」「光アナログ(内蔵)の明るさ」
// 「人感(内蔵)の値」「カラー LED [内蔵] の全てを [赤] 色で明るさ [50] に設定する」「カラー LED を光らせる」
// 「カラー LED [内蔵] を消す」）にそろえる。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.sensor-robot-wo-ugokasou.name': 'センサーでロボットを動かそう',
    'gui.lessons.course.sensor-robot-wo-ugokasou.description':
        'ボタンや明るさ・人のセンサーで、カラー LED を自動で光らせるよ。予想して、動かして、たしかめて、直そう。AkaDako が要るよ。',
    'gui.lessons.lesson.sensor-l1.name': 'センサーで LED を光らせよう',

    [`${C}sensor-l1-button.name`]: 'ボタンで LED をつけよう',
    [`${C}sensor-l1-button.task`]:
        'AkaDako をつないで、緑の旗を押したら、A ボタンを押しているあいだだけカラー LED を赤く光らせよう',
    [`${C}sensor-l1-button.step1`]:
        'パレットの「AkaDako」の横にある ! のボタンを押して、AkaDako をつなごう。パレットの「AkaDako」のブロックを使うよ。',
    [`${C}sensor-l1-button.step2`]:
        '「旗が押されたとき」の下に「ずっと」、その中に「もし〜なら でなければ」を入れよう。「もし」のあなに「[A ボタン(内蔵)] が 1 である」を入れよう。',
    [`${C}sensor-l1-button.step3`]:
        '「もし」の中に「カラー LED [内蔵] の全てを [赤] 色で…に設定する」と「カラー LED を光らせる」、「でなければ」の中に「カラー LED [内蔵] を消す」を入れよう。',
    [`${C}sensor-l1-button.step4`]: '緑の旗を押して、A ボタンを押したり、はなしたりしよう。LED はどうなるかな？',
    [`${C}sensor-l1-button.debug1`]:
        'LED が光らないときは、AkaDako の横のボタンが緑のチェックになっているか（つながっているか）見よう。色を決めたあとに「カラー LED を光らせる」があるかも見よう。',
    [`${C}sensor-l1-button.debug2`]:
        'ボタンをはなしたときに光って、押したときに消えるなら、「もし」と「でなければ」の中身を入れかえよう。',
    [`${C}sensor-l1-button.quiz.question`]: 'このプログラムで、ボタンは何の役目をしていた？',
    [`${C}sensor-l1-button.quiz.choice1`]: 'コンピューターにようすを伝える「入力」',
    [`${C}sensor-l1-button.quiz.choice2`]: '光って知らせる「出力」',
    [`${C}sensor-l1-button.quiz.choice3`]: '電気をためる電池',
    [`${C}sensor-l1-button.quiz.explanation`]:
        'ボタンは、押したかどうかをコンピューターに伝える「入力」の部品。LED は、コンピューターの決めたことを光で知らせる「出力」の部品だよ。',

    [`${C}sensor-l1-night-light.name`]: '暗くなったらつけよう',
    [`${C}sensor-l1-night-light.task`]:
        '光のセンサーで明るさをはかって、暗くなったときだけカラー LED を白く光らせよう。\nまず明るさを調べて、「暗い」のさかい目の数を決めよう',
    [`${C}sensor-l1-night-light.step1`]:
        'まず「ずっと」の中で「光アナログ(内蔵)の明るさ」を言わせよう。センサーを手でおおうと、数はどうなるかな？ 予想してから、ためして、くらべよう。',
    [`${C}sensor-l1-night-light.step2`]:
        '「もし〜なら でなければ」の「もし」のあなに「(明るさ) < (30)」を入れよう。30 は、おおったときの数と、おおわないときの数のあいだにしよう。暗いときは白く光らせ、明るいときは消そう。',
    [`${C}sensor-l1-night-light.step3`]: '緑の旗を押して、センサーを手でおおったり、はなしたりしよう。',
    [`${C}sensor-l1-night-light.debug1`]:
        'いつも光ったまま（消えたまま）のときは、さかい目の数を、おおったときの数とおおわないときの数のあいだに直そう。',
    [`${C}sensor-l1-night-light.debug2`]:
        '明るいときに光るときは、「<」を「>」にするか、「もし」と「でなければ」の中身を入れかえよう。',
    [`${C}sensor-l1-night-light.quiz.question`]: 'このライトで、「暗いかな？」と決めていたのはどれ？',
    [`${C}sensor-l1-night-light.quiz.choice1`]: '光のセンサー',
    [`${C}sensor-l1-night-light.quiz.choice2`]: '「もし〜なら」のブロック',
    [`${C}sensor-l1-night-light.quiz.choice3`]: 'カラー LED',
    [`${C}sensor-l1-night-light.quiz.explanation`]:
        'センサーが明るさをはかり（入力）、「もし〜なら」が暗いかを決めて（判断）、LED が光る（出力）。この 3 つで、機械は自動で動くよ。',

    [`${C}sensor-l1-fix.name`]: 'なおそう: 人が来たら光るライト',
    [`${C}sensor-l1-fix.task`]:
        '人が近づいたら青く光るはずのライトのプログラムがあるよ。でも、うまく動かない。\nどう動くか予想して、動かして、アクティビティ図とくらべて、直そう',
    [`${C}sensor-l1-fix.step1`]:
        '課題の説明と、アクティビティ図を理解しよう。図は「人がいる？」を調べたあと、どこへ進むかな？ もどる線はあるかな？',
    [`${C}sensor-l1-fix.step2`]:
        'はじめのプログラムを読んで、緑の旗を押してから人感センサーの前で手をふると、どうなるか予想しよう。それから動かして、予想とくらべよう。',
    [`${C}sensor-l1-fix.step3`]:
        'このプログラムは、旗を押したときに 1 回しか調べない。「もし〜なら でなければ」を「ずっと」の中に入れて、何回も調べるように直そう。',
    [`${C}sensor-l1-fix.step4`]:
        '緑の旗を押して、人感センサーの前で手をふったり、はなれたりしよう。直したプログラムで、ブロックを右クリックして図をかき、はじめの図とくらべてもいいよ。',
    [`${C}sensor-l1-fix.debug1`]:
        '光ったまま消えないときは、人感センサーの前からはなれて、少し待とう。人感センサーは、しばらく「いる」のままになることがあるよ。',
    [`${C}sensor-l1-fix.debug2`]: '「もし」が「ずっと」の外にあると、1 回しか調べないよ。中に入っているか見よう。',
    [`${C}sensor-l1-fix.quiz.question`]: 'はじめのプログラムで、人が来ても光らなかったのはなぜ？',
    [`${C}sensor-l1-fix.quiz.choice1`]: '旗を押したときに 1 回しか調べていなかったから',
    [`${C}sensor-l1-fix.quiz.choice2`]: '人感センサーがこわれていたから',
    [`${C}sensor-l1-fix.quiz.choice3`]: '光らせる色が青だったから',
    [`${C}sensor-l1-fix.quiz.explanation`]:
        '「ずっと」が無いと、旗を押したしゅんかんに 1 回調べるだけ。図にすると、もどる線が無いことが分かるね。予想 → 実行 → くらべる → 直す、がプログラムを作るときの大事な手順だよ。',

    [`${C}sensor-l1-colors.name`]: '明るさで色を変えよう',
    [`${C}sensor-l1-colors.task`]:
        'とても暗いときは白、少し暗いときは黄色に光らせ、明るいときは消そう。\n「もし」を 2 つ使おう',
    [`${C}sensor-l1-colors.step1`]: '「暗くなったらつけよう」のプログラムから始めよう。',
    [`${C}sensor-l1-colors.step2`]:
        '「でなければ」の中に、もう 1 つ「もし〜なら でなければ」を入れよう。「(明るさ) < (60)」なら黄色に光らせ、そうでなければ消そう。',
    [`${C}sensor-l1-colors.step3`]: '緑の旗を押して、センサーを少しおおったり、ぜんぶおおったりしよう。',
    [`${C}sensor-l1-colors.debug1`]:
        '黄色にならないときは、2 つめのさかい目の数（60）を、少しおおったときの数より大きくしよう。',
    [`${C}sensor-l1-colors.debug2`]:
        'とても暗いのに黄色になるときは、小さい数（30）を先に調べているか見よう。先に調べたほうが選ばれるよ。',

    [`${C}sensor-l1-and.name`]: '暗くて人が来たときだけつけよう',
    [`${C}sensor-l1-and.task`]:
        '暗い「かつ」人が来たときだけ、カラー LED を白く光らせよう。\n明るいときや、人がいないときは消そう',
    [`${C}sensor-l1-and.step1`]: '「暗くなったらつけよう」のプログラムから始めよう。',
    [`${C}sensor-l1-and.step2`]:
        '「演算」の「〜かつ〜」を「もし」のあなに入れて、左に「(明るさ) < (30)」、右に「(人感(内蔵)の値) = (1)」を入れよう。',
    [`${C}sensor-l1-and.step3`]:
        '緑の旗を押して、センサーを手でおおったまま、人感センサーの前で手をふろう。おおわないときは光らないかも見よう。',
    [`${C}sensor-l1-and.debug1`]: '暗いだけで光るときは、「〜かつ〜」の右に人感センサーの条件が入っているか見よう。',
    [`${C}sensor-l1-and.debug2`]:
        '暗くしても光らないときは、さかい目の数（30）を、おおったときの数より大きくしよう。',
};

export const jaHira = {
    'gui.lessons.course.sensor-robot-wo-ugokasou.name': 'センサーで ロボットを うごかそう',
    'gui.lessons.course.sensor-robot-wo-ugokasou.description':
        'ボタンや あかるさ・ひとの センサーで、カラー LED を じどうで ひからせるよ。よそうして、うごかして、たしかめて、なおそう。AkaDako が いるよ。',
    'gui.lessons.lesson.sensor-l1.name': 'センサーで LED を ひからせよう',

    [`${C}sensor-l1-button.name`]: 'ボタンで LED を つけよう',
    [`${C}sensor-l1-button.task`]:
        'AkaDako を つないで、みどりの はたを おしたら、A ボタンを おしている あいだだけ カラー LED を あかく ひからせよう',
    [`${C}sensor-l1-button.step1`]:
        'パレットの「AkaDako」の よこに ある ! の ボタンを おして、AkaDako を つなごう。パレットの「AkaDako」の ブロックを つかうよ。',
    [`${C}sensor-l1-button.step2`]:
        '「はたが おされたとき」の したに「ずっと」、その なかに「もし〜なら でなければ」を いれよう。「もし」の あなに「[A ボタン(ないぞう)] が 1 である」を いれよう。',
    [`${C}sensor-l1-button.step3`]:
        '「もし」の なかに「カラー LED [ないぞう] の すべてを [あか] いろで…に せっていする」と「カラー LED を ひからせる」、「でなければ」の なかに「カラー LED [ないぞう] を けす」を いれよう。',
    [`${C}sensor-l1-button.step4`]:
        'みどりの はたを おして、A ボタンを おしたり、はなしたり しよう。LED は どうなるかな？',
    [`${C}sensor-l1-button.debug1`]:
        'LED が ひからない ときは、AkaDako の よこの ボタンが みどりの チェックに なっているか（つながっているか）みよう。いろを きめた あとに「カラー LED を ひからせる」が あるかも みよう。',
    [`${C}sensor-l1-button.debug2`]:
        'ボタンを はなした ときに ひかって、おした ときに きえるなら、「もし」と「でなければ」の なかみを いれかえよう。',
    [`${C}sensor-l1-button.quiz.question`]: 'この プログラムで、ボタンは なんの やくめを していた？',
    [`${C}sensor-l1-button.quiz.choice1`]: 'コンピューターに ようすを つたえる「にゅうりょく」',
    [`${C}sensor-l1-button.quiz.choice2`]: 'ひかって しらせる「しゅつりょく」',
    [`${C}sensor-l1-button.quiz.choice3`]: 'でんきを ためる でんち',
    [`${C}sensor-l1-button.quiz.explanation`]:
        'ボタンは、おしたか どうかを コンピューターに つたえる「にゅうりょく」の ぶひん。LED は、コンピューターの きめた ことを ひかりで しらせる「しゅつりょく」の ぶひんだよ。',

    [`${C}sensor-l1-night-light.name`]: 'くらく なったら つけよう',
    [`${C}sensor-l1-night-light.task`]:
        'ひかりの センサーで あかるさを はかって、くらく なった ときだけ カラー LED を しろく ひからせよう。\nまず あかるさを しらべて、「くらい」の さかいめの かずを きめよう',
    [`${C}sensor-l1-night-light.step1`]:
        'まず「ずっと」の なかで「ひかり アナログ(ないぞう)の あかるさ」を いわせよう。センサーを てで おおうと、かずは どうなるかな？ よそうしてから、ためして、くらべよう。',
    [`${C}sensor-l1-night-light.step2`]:
        '「もし〜なら でなければ」の「もし」の あなに「(あかるさ) < (30)」を いれよう。30 は、おおった ときの かずと、おおわない ときの かずの あいだに しよう。くらい ときは しろく ひからせ、あかるい ときは けそう。',
    [`${C}sensor-l1-night-light.step3`]: 'みどりの はたを おして、センサーを てで おおったり、はなしたり しよう。',
    [`${C}sensor-l1-night-light.debug1`]:
        'いつも ひかった まま（きえた まま）の ときは、さかいめの かずを、おおった ときの かずと おおわない ときの かずの あいだに なおそう。',
    [`${C}sensor-l1-night-light.debug2`]:
        'あかるい ときに ひかる ときは、「<」を「>」に するか、「もし」と「でなければ」の なかみを いれかえよう。',
    [`${C}sensor-l1-night-light.quiz.question`]: 'この ライトで、「くらいかな？」と きめていたのは どれ？',
    [`${C}sensor-l1-night-light.quiz.choice1`]: 'ひかりの センサー',
    [`${C}sensor-l1-night-light.quiz.choice2`]: '「もし〜なら」の ブロック',
    [`${C}sensor-l1-night-light.quiz.choice3`]: 'カラー LED',
    [`${C}sensor-l1-night-light.quiz.explanation`]:
        'センサーが あかるさを はかり（にゅうりょく）、「もし〜なら」が くらいかを きめて（はんだん）、LED が ひかる（しゅつりょく）。この 3 つで、きかいは じどうで うごくよ。',

    [`${C}sensor-l1-fix.name`]: 'なおそう: ひとが きたら ひかる ライト',
    [`${C}sensor-l1-fix.task`]:
        'ひとが ちかづいたら あおく ひかる はずの ライトの プログラムが あるよ。でも、うまく うごかない。\nどう うごくか よそうして、うごかして、アクティビティずと くらべて、なおそう',
    [`${C}sensor-l1-fix.step1`]:
        'かだいの せつめいと、アクティビティずを りかいしよう。ずは「ひとが いる？」を しらべた あと、どこへ すすむかな？ もどる せんは あるかな？',
    [`${C}sensor-l1-fix.step2`]:
        'はじめの プログラムを よんで、みどりの はたを おしてから じんかん センサーの まえで てを ふると、どうなるか よそうしよう。それから うごかして、よそうと くらべよう。',
    [`${C}sensor-l1-fix.step3`]:
        'この プログラムは、はたを おした ときに 1 かいしか しらべない。「もし〜なら でなければ」を「ずっと」の なかに いれて、なんかいも しらべるように なおそう。',
    [`${C}sensor-l1-fix.step4`]:
        'みどりの はたを おして、じんかん センサーの まえで てを ふったり、はなれたり しよう。なおした プログラムで、ブロックを みぎクリックして ずを かき、はじめの ずと くらべても いいよ。',
    [`${C}sensor-l1-fix.debug1`]:
        'ひかった まま きえない ときは、じんかん センサーの まえから はなれて、すこし まとう。じんかん センサーは、しばらく「いる」の ままに なる ことが あるよ。',
    [`${C}sensor-l1-fix.debug2`]:
        '「もし」が「ずっと」の そとに あると、1 かいしか しらべないよ。なかに はいっているか みよう。',
    [`${C}sensor-l1-fix.quiz.question`]: 'はじめの プログラムで、ひとが きても ひからなかったのは なぜ？',
    [`${C}sensor-l1-fix.quiz.choice1`]: 'はたを おした ときに 1 かいしか しらべていなかったから',
    [`${C}sensor-l1-fix.quiz.choice2`]: 'じんかん センサーが こわれていたから',
    [`${C}sensor-l1-fix.quiz.choice3`]: 'ひからせる いろが あおだったから',
    [`${C}sensor-l1-fix.quiz.explanation`]:
        '「ずっと」が ないと、はたを おした しゅんかんに 1 かい しらべるだけ。ずに すると、もどる せんが ない ことが わかるね。よそう → じっこう → くらべる → なおす、が プログラムを つくる ときの だいじな てじゅんだよ。',

    [`${C}sensor-l1-colors.name`]: 'あかるさで いろを かえよう',
    [`${C}sensor-l1-colors.task`]:
        'とても くらい ときは しろ、すこし くらい ときは きいろに ひからせ、あかるい ときは けそう。\n「もし」を 2 つ つかおう',
    [`${C}sensor-l1-colors.step1`]: '「くらく なったら つけよう」の プログラムから はじめよう。',
    [`${C}sensor-l1-colors.step2`]:
        '「でなければ」の なかに、もう 1 つ「もし〜なら でなければ」を いれよう。「(あかるさ) < (60)」なら きいろに ひからせ、そうで なければ けそう。',
    [`${C}sensor-l1-colors.step3`]:
        'みどりの はたを おして、センサーを すこし おおったり、ぜんぶ おおったり しよう。',
    [`${C}sensor-l1-colors.debug1`]:
        'きいろに ならない ときは、2 つめの さかいめの かず（60）を、すこし おおった ときの かずより おおきく しよう。',
    [`${C}sensor-l1-colors.debug2`]:
        'とても くらいのに きいろに なる ときは、ちいさい かず（30）を さきに しらべているか みよう。さきに しらべた ほうが えらばれるよ。',

    [`${C}sensor-l1-and.name`]: 'くらくて ひとが きた ときだけ つけよう',
    [`${C}sensor-l1-and.task`]:
        'くらい「かつ」ひとが きた ときだけ、カラー LED を しろく ひからせよう。\nあかるい ときや、ひとが いない ときは けそう',
    [`${C}sensor-l1-and.step1`]: '「くらく なったら つけよう」の プログラムから はじめよう。',
    [`${C}sensor-l1-and.step2`]:
        '「えんざん」の「〜かつ〜」を「もし」の あなに いれて、ひだりに「(あかるさ) < (30)」、みぎに「(じんかん(ないぞう)の あたい) = (1)」を いれよう。',
    [`${C}sensor-l1-and.step3`]:
        'みどりの はたを おして、センサーを てで おおった まま、じんかん センサーの まえで てを ふろう。おおわない ときは ひからないかも みよう。',
    [`${C}sensor-l1-and.debug1`]:
        'くらい だけで ひかる ときは、「〜かつ〜」の みぎに じんかん センサーの じょうけんが はいっているか みよう。',
    [`${C}sensor-l1-and.debug2`]:
        'くらく しても ひからない ときは、さかいめの かず（30）を、おおった ときの かずより おおきく しよう。',
};

export const en = {
    'gui.lessons.course.sensor-robot-wo-ugokasou.name': 'Move Things with Sensors',
    'gui.lessons.course.sensor-robot-wo-ugokasou.description':
        'Light up a color LED by itself with a button, a light sensor and a motion sensor. Predict, run, check and fix. You need an AkaDako.',
    'gui.lessons.lesson.sensor-l1.name': 'Light Up the LED with Sensors',

    [`${C}sensor-l1-button.name`]: 'Light the LED with a Button',
    [`${C}sensor-l1-button.task`]:
        'Connect your AkaDako. When the green flag is clicked, light the color LED red only while button A is pressed',
    [`${C}sensor-l1-button.step1`]:
        'Click the ! button next to "AkaDako" in the palette to connect your AkaDako. You use the "AkaDako" blocks.',
    [`${C}sensor-l1-button.step2`]:
        'Put "forever" under "when green flag clicked", and "if ... then ... else" inside it. Put "[button A on Tool] value is 1" in the hole of "if".',
    [`${C}sensor-l1-button.step3`]:
        'In the top of "if", put "color LED [Tool] set all color [red] ..." and "color LED show". In "else", put "color LED [Tool] clear".',
    [`${C}sensor-l1-button.step4`]: 'Click the green flag, then press and release button A. What does the LED do?',
    [`${C}sensor-l1-button.debug1`]:
        'If the LED does not light, check that the button next to AkaDako is a green check (connected), and that "color LED show" comes after setting the color.',
    [`${C}sensor-l1-button.debug2`]:
        'If it lights when you release the button and goes off when you press it, swap what is in "if" and "else".',
    [`${C}sensor-l1-button.quiz.question`]: 'What did the button do in this program?',
    [`${C}sensor-l1-button.quiz.choice1`]: 'An "input" that tells the computer what is happening',
    [`${C}sensor-l1-button.quiz.choice2`]: 'An "output" that tells us with light',
    [`${C}sensor-l1-button.quiz.choice3`]: 'A battery that keeps electricity',
    [`${C}sensor-l1-button.quiz.explanation`]:
        'A button is an "input": it tells the computer whether it is pressed. An LED is an "output": it shows with light what the computer decided.',

    [`${C}sensor-l1-night-light.name`]: 'Light Up When It Gets Dark',
    [`${C}sensor-l1-night-light.task`]:
        'Measure the brightness with the light sensor, and light the color LED white only when it is dark.\nFirst check the brightness and decide the number for "dark"',
    [`${C}sensor-l1-night-light.step1`]:
        'First, say "light Analog brightness" inside "forever". What happens to the number when you cover the sensor with your hand? Predict, try and compare.',
    [`${C}sensor-l1-night-light.step2`]:
        'Put "(brightness) < (30)" in the hole of "if ... then ... else". Choose a number between the covered and uncovered numbers. Light it white when it is dark, and clear it when it is bright.',
    [`${C}sensor-l1-night-light.step3`]: 'Click the green flag, then cover and uncover the sensor with your hand.',
    [`${C}sensor-l1-night-light.debug1`]:
        'If it is always on (or always off), change the number to one between the covered and uncovered numbers.',
    [`${C}sensor-l1-night-light.debug2`]:
        'If it lights when it is bright, change "<" to ">", or swap what is in "if" and "else".',
    [`${C}sensor-l1-night-light.quiz.question`]: 'In this light, which one decided "Is it dark?"',
    [`${C}sensor-l1-night-light.quiz.choice1`]: 'The light sensor',
    [`${C}sensor-l1-night-light.quiz.choice2`]: 'The "if ... then" block',
    [`${C}sensor-l1-night-light.quiz.choice3`]: 'The color LED',
    [`${C}sensor-l1-night-light.quiz.explanation`]:
        'The sensor measures the brightness (input), "if ... then" decides whether it is dark (decision), and the LED lights (output). With these 3, machines work by themselves.',

    [`${C}sensor-l1-fix.name`]: 'Fix It: A Light for Visitors',
    [`${C}sensor-l1-fix.task`]:
        'Here is a program for a light that should turn blue when someone comes near. But it does not work.\nPredict what it does, run it, compare it with the activity diagram, and fix it',
    [`${C}sensor-l1-fix.step1`]:
        'Understand the task and the activity diagram. Where does the diagram go after checking "Is someone there?" Is there a line going back?',
    [`${C}sensor-l1-fix.step2`]:
        'Read the program. Predict what happens when you click the green flag and wave your hand in front of the motion sensor. Then run it and compare with your prediction.',
    [`${C}sensor-l1-fix.step3`]:
        'This program checks only once, when the flag is clicked. Put "if ... then ... else" inside "forever" so that it checks again and again.',
    [`${C}sensor-l1-fix.step4`]:
        'Click the green flag, then wave your hand in front of the motion sensor and step away. You can also right-click the blocks to draw the diagram of the fixed program and compare it.',
    [`${C}sensor-l1-fix.debug1`]:
        'If the light stays on, step away from the motion sensor and wait a little. The motion sensor may say "someone is there" for a while.',
    [`${C}sensor-l1-fix.debug2`]: 'If "if" is outside "forever", it checks only once. Check that it is inside.',
    [`${C}sensor-l1-fix.quiz.question`]: 'Why did the first program not light up when someone came?',
    [`${C}sensor-l1-fix.quiz.choice1`]: 'It checked only once, when the flag was clicked',
    [`${C}sensor-l1-fix.quiz.choice2`]: 'The motion sensor was broken',
    [`${C}sensor-l1-fix.quiz.choice3`]: 'The color was blue',
    [`${C}sensor-l1-fix.quiz.explanation`]:
        'Without "forever", it checks only once at the moment the flag is clicked. The diagram shows there is no line going back. Predict, run, compare and fix: this is how we make programs.',

    [`${C}sensor-l1-colors.name`]: 'Change the Color by Brightness',
    [`${C}sensor-l1-colors.task`]:
        'Light it white when it is very dark, yellow when it is a little dark, and clear it when it is bright.\nUse 2 "if"s',
    [`${C}sensor-l1-colors.step1`]: 'Start from the program of "Light Up When It Gets Dark".',
    [`${C}sensor-l1-colors.step2`]:
        'Put another "if ... then ... else" in "else". If "(brightness) < (60)", light it yellow; otherwise clear it.',
    [`${C}sensor-l1-colors.step3`]: 'Click the green flag, then cover the sensor a little, and then cover it all.',
    [`${C}sensor-l1-colors.debug1`]:
        'If it never turns yellow, make the second number (60) bigger than the number when you cover the sensor a little.',
    [`${C}sensor-l1-colors.debug2`]:
        'If it turns yellow when it is very dark, check that the smaller number (30) is checked first. The first one that matches wins.',

    [`${C}sensor-l1-and.name`]: 'Light Up Only When Dark and Someone Comes',
    [`${C}sensor-l1-and.task`]:
        'Light the color LED white only when it is dark "and" someone comes.\nClear it when it is bright or when nobody is there',
    [`${C}sensor-l1-and.step1`]: 'Start from the program of "Light Up When It Gets Dark".',
    [`${C}sensor-l1-and.step2`]:
        'Put "... and ..." from Operators in the hole of "if". Put "(brightness) < (30)" on the left and "(value of motion sensor on Tool) = (1)" on the right.',
    [`${C}sensor-l1-and.step3`]:
        'Click the green flag, then keep the light sensor covered and wave your hand in front of the motion sensor. Check that it does not light when the sensor is not covered.',
    [`${C}sensor-l1-and.debug1`]:
        'If it lights just because it is dark, check that the motion sensor condition is on the right of "... and ...".',
    [`${C}sensor-l1-and.debug2`]:
        'If it does not light even when dark, make the number (30) bigger than the number when you cover the sensor.',
};
