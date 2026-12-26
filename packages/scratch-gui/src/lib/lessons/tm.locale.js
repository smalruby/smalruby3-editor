// コース「AI に見分けさせよう」（小学 5〜6 年・小学校の情報の領域・#3701）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// クラスの名前と言う文は courses.js の TM_WORDS とそろえる（ja・ja-Hira は「グー」「パー」「なし」、en は rock・paper・nothing）。
// ブロックの名前は TM2Scratch の拡張機能（scratch3_tm2scratch）の表記にそろえる。

const C = 'gui.lessons.challenge.';

export const ja = {
    'gui.lessons.course.ai-ni-miwakesaseyou.name': 'AI に見分けさせよう',
    'gui.lessons.course.ai-ni-miwakesaseyou.description':
        'カメラでグーとパーの写真をとって AI に学習させ、見分けたら話すようにするよ。AI がまちがえるときを探して、学習のデータを足して直そう。',
    'gui.lessons.lesson.tm-l1.name': 'グーとパーを見分けよう',

    [`${C}tm-l1-teach.name`]: 'AI に 2 種類を教えよう',
    [`${C}tm-l1-teach.task`]:
        'Teachable Machine で、グーとパーの写真をとって AI に学習させよう。\nできたモデルの URL を入れて、緑の旗を押したら、ネコが見分けたものをずっと言うようにしよう',
    [`${C}tm-l1-teach.step1`]:
        '左下の「拡張機能を追加」を押して、「TM2Scratch」を選ぼう。ステージにカメラの映像が出るよ。',
    [`${C}tm-l1-teach.step2`]:
        'Teachable Machine（https://teachablemachine.withgoogle.com/）で「画像プロジェクト」を作ろう。クラスの名前を「グー」と「パー」にして、顔が写らないように手だけを写して、それぞれ写真を 30 枚くらいとり、「トレーニング」を押そう。「モデルをエクスポート」→「アップロード」で出る URL をコピーしよう。',
    [`${C}tm-l1-teach.step3`]:
        '「緑の旗が押されたとき」の下に「画像分類モデルURL」を入れて、コピーした URL に入れかえよう。',
    [`${C}tm-l1-teach.step4`]: '「ずっと」の中で、「(画像ラベル) と言う」にしよう。',
    [`${C}tm-l1-teach.step5`]: '緑の旗を押して、カメラにグーとパーを見せよう。ネコは正しく言うかな？',
    [`${C}tm-l1-teach.debug1`]:
        '何も言わないときは、URL がまちがっていないか見よう。URL は「https://teachablemachine.withgoogle.com/models/」で始まるよ。',
    [`${C}tm-l1-teach.debug2`]: 'カメラの映像が出ないときは、ブラウザーでカメラを使うのを「許可」にしよう。',
    [`${C}tm-l1-teach.quiz.question`]: 'AI は、どうやってグーとパーを見分けられるようになった？',
    [`${C}tm-l1-teach.quiz.choice1`]: 'はじめから知っていた',
    [`${C}tm-l1-teach.quiz.choice2`]: 'たくさんの写真から学習した',
    [`${C}tm-l1-teach.quiz.choice3`]: 'プログラムに見分け方を書いた',
    [`${C}tm-l1-teach.quiz.explanation`]:
        'AI は、人が見せたグーとパーの写真（学習のデータ）から、見分け方を自分で見つけたよ。だから、どんな写真で学習したかが大切なんだ。',

    [`${C}tm-l1-say.name`]: '見分けたら話そう',
    [`${C}tm-l1-say.task`]:
        'AI がグーと見分けたら「グーだね！」、パーと見分けたら「パーだね！」と、ネコが言うようにしよう',
    [`${C}tm-l1-say.step1`]:
        '「AI に 2 種類を教えよう」のプログラムから始めよう。緑の旗が押されたら、モデルの URL を入れるところは同じだよ。',
    [`${C}tm-l1-say.step2`]:
        '「画像ラベル (グー) を受け取ったとき」の下に「(グーだね！) と言う」を入れよう。▼ の中のグーは、緑の旗を押してモデルを読みこむと選べるよ。',
    [`${C}tm-l1-say.step3`]: 'パーのときも同じように作って、「(パーだね！) と言う」にしよう。',
    [`${C}tm-l1-say.step4`]: '緑の旗を押して、グーとパーを交代で見せよう。言うことが変わるかな？',
    [`${C}tm-l1-say.debug1`]:
        '▼ にグーとパーが出ないときは、先に緑の旗を押して、モデルを読みこもう。クラスの名前はモデルを作ったときの名前だよ。',
    [`${C}tm-l1-say.debug2`]: '言うことが変わらないときは、手をカメラから一度はなしてから、もう一度見せよう。',
    [`${C}tm-l1-say.quiz.question`]: '「画像ラベル (グー) を受け取ったとき」のスクリプトが動くのはいつ？',
    [`${C}tm-l1-say.quiz.choice1`]: '緑の旗を押したとき',
    [`${C}tm-l1-say.quiz.choice2`]: 'ネコを押したとき',
    [`${C}tm-l1-say.quiz.choice3`]: 'AI がカメラの映像をグーと見分けたとき',
    [`${C}tm-l1-say.quiz.explanation`]:
        'カメラの映像（入力）を AI が見分けて（判断）、ネコが話す（出力）。AI が見分けたことが、スクリプトのきっかけになるよ。',

    [`${C}tm-l1-fix.name`]: 'なおそう: 手がないときは？',
    [`${C}tm-l1-fix.task`]:
        '手をかくしたら、AI は何と言うかな？ 予想してから確かめよう。\nまちがえたら、Teachable Machine に「なし」のクラスを足して学習し直し、手がないときは「手を見せてね」と言うように直そう',
    [`${C}tm-l1-fix.step1`]:
        'カメラに何も見せないとき、ネコは何と言うと思う？ 予想を考えよう。AI は、グーとパーの 2 つしか教わっていないね。',
    [`${C}tm-l1-fix.step2`]:
        'はじめのプログラムには、見本のモデルの URL が入っているよ。「画像分類モデルURL」の URL を、1 で作った自分のモデルの URL に入れかえよう。緑の旗を押して、手をかくそう。予想と同じだったかな？ グーやパーと言ってしまったら、AI のまちがいだよ。',
    [`${C}tm-l1-fix.step3`]:
        'Teachable Machine で「クラスを追加」して、名前を「なし」にし、手が写っていない写真を 30 枚くらいとろう。顔が写らないように、机やかべを写そう。もう一度「トレーニング」して「アップロード」し、新しい URL に入れかえよう。',
    [`${C}tm-l1-fix.step4`]: '「画像ラベル (なし) を受け取ったとき」に「(手を見せてね) と言う」を入れよう。',
    [`${C}tm-l1-fix.step5`]: '緑の旗を押して、手をかくそう。今度は「手を見せてね」と言うかな？',
    [`${C}tm-l1-fix.debug1`]:
        'グーなのにパーと言うときは、まちがえたときと同じ向き・明るさ・遠さのグーの写真を足して、学習し直そう。',
    [`${C}tm-l1-fix.debug2`]:
        '「なし」と言わないときは、URL を新しいモデルのものに入れかえたか見よう。古い URL のままだと、前の AI のままだよ。',
    [`${C}tm-l1-fix.quiz.question`]: 'AI がまちがえたとき、どう直した？',
    [`${C}tm-l1-fix.quiz.choice1`]: 'プログラムのブロックをふやした',
    [`${C}tm-l1-fix.quiz.choice2`]: '学習のデータ（写真）を足して、学習し直した',
    [`${C}tm-l1-fix.quiz.choice3`]: 'カメラを新しくした',
    [`${C}tm-l1-fix.quiz.explanation`]:
        'AI は、学習したものの中からしか選べない。まちがえる場合の写真を足して学習し直すと、AI の見分け方が変わるよ。',

    [`${C}tm-l1-confidence.name`]: 'どれくらい自信がある？',
    [`${C}tm-l1-confidence.task`]:
        'ネコに、グーの「確度」（AI がどれくらい自信があるか。0 から 1）をずっと言わせよう。\nグーからゆっくり手を開いていくと、数はどう変わるかな？ 予想してから確かめよう',
    [`${C}tm-l1-confidence.step1`]: 'TM2Scratch の「画像ラベル (グー) の確度」のブロックを探そう。',
    [`${C}tm-l1-confidence.step2`]:
        '「ずっと」の中で、「(画像ラベル (グー) の確度) と言う」にしよう。モデルの URL は自分のものにしよう。',
    [`${C}tm-l1-confidence.step3`]:
        '緑の旗を押して、グーからパーへゆっくり手を開こう。1 に近いほど、AI は「グーだ」と自信がある。予想と同じかな？',
    [`${C}tm-l1-confidence.debug1`]: 'ずっと 0 のときは、▼ でグーを選んでいるか見よう。',
    [`${C}tm-l1-confidence.debug2`]: '数がすぐに変わらないときは、少しずつ、ゆっくり手を動かそう。',

    [`${C}tm-l1-unsure.name`]: '自信がないときは「わからない」',
    [`${C}tm-l1-unsure.task`]:
        'AI が見分けたものの確度が 0.9 より大きいときだけ、その名前を言おう。\nそうでないときは「わからない」と言うようにしよう',
    [`${C}tm-l1-unsure.step1`]: '「どれくらい自信がある？」のプログラムから始めよう。',
    [`${C}tm-l1-unsure.step2`]:
        '「ずっと」の中で「もし〈(画像ラベル (画像ラベル) の確度) > (0.9)〉なら」を使い、そうなら「(画像ラベル) と言う」、でなければ「(わからない) と言う」にしよう。',
    [`${C}tm-l1-unsure.step3`]:
        '緑の旗を押して、グーとパーの間の形を見せよう。「わからない」と言うかな？ 人も、自信がないときは「わからない」と言えるといいね。',
    [`${C}tm-l1-unsure.debug1`]: 'いつも「わからない」と言うときは、0.9 を少し小さく（0.7 など）してみよう。',
    [`${C}tm-l1-unsure.debug2`]:
        '確度のブロックの ▼ に「画像ラベル」のブロックを入れると、AI が見分けたものの確度になるよ。',
};

export const jaHira = {
    'gui.lessons.course.ai-ni-miwakesaseyou.name': 'AI に みわけさせよう',
    'gui.lessons.course.ai-ni-miwakesaseyou.description':
        'カメラで グーと パーの しゃしんを とって AI に がくしゅうさせ、みわけたら はなすように するよ。AI が まちがえる ときを さがして、がくしゅうの データを たして なおそう。',
    'gui.lessons.lesson.tm-l1.name': 'グーと パーを みわけよう',

    [`${C}tm-l1-teach.name`]: 'AI に 2 しゅるいを おしえよう',
    [`${C}tm-l1-teach.task`]:
        'Teachable Machine で、グーと パーの しゃしんを とって AI に がくしゅうさせよう。\nできた モデルの URL を いれて、みどりの はたを おしたら、ネコが みわけた ものを ずっと いうように しよう',
    [`${C}tm-l1-teach.step1`]:
        'ひだりしたの「かくちょうきのうを ついか」を おして、「TM2Scratch」を えらぼう。ステージに カメラの えいぞうが でるよ。',
    [`${C}tm-l1-teach.step2`]:
        'Teachable Machine（https://teachablemachine.withgoogle.com/）で「がぞう プロジェクト」を つくろう。クラスの なまえを「グー」と「パー」に して、かおが うつらないように てだけを うつして、それぞれ しゃしんを 30 まいくらい とり、「トレーニング」を おそう。「モデルを エクスポート」→「アップロード」で でる URL を コピーしよう。',
    [`${C}tm-l1-teach.step3`]:
        '「みどりのはたが おされたとき」の したに「がぞうぶんるいモデル」を いれて、コピーした URL に いれかえよう。',
    [`${C}tm-l1-teach.step4`]: '「ずっと」の なかで、「(がぞうラベル) と いう」に しよう。',
    [`${C}tm-l1-teach.step5`]: 'みどりの はたを おして、カメラに グーと パーを みせよう。ネコは ただしく いうかな？',
    [`${C}tm-l1-teach.debug1`]:
        'なにも いわない ときは、URL が まちがって いないか みよう。URL は「https://teachablemachine.withgoogle.com/models/」で はじまるよ。',
    [`${C}tm-l1-teach.debug2`]:
        'カメラの えいぞうが でない ときは、ブラウザーで カメラを つかうのを「きょか」に しよう。',
    [`${C}tm-l1-teach.quiz.question`]: 'AI は、どうやって グーと パーを みわけられるように なった？',
    [`${C}tm-l1-teach.quiz.choice1`]: 'はじめから しっていた',
    [`${C}tm-l1-teach.quiz.choice2`]: 'たくさんの しゃしんから がくしゅうした',
    [`${C}tm-l1-teach.quiz.choice3`]: 'プログラムに みわけかたを かいた',
    [`${C}tm-l1-teach.quiz.explanation`]:
        'AI は、ひとが みせた グーと パーの しゃしん（がくしゅうの データ）から、みわけかたを じぶんで みつけたよ。だから、どんな しゃしんで がくしゅうしたかが たいせつなんだ。',

    [`${C}tm-l1-say.name`]: 'みわけたら はなそう',
    [`${C}tm-l1-say.task`]:
        'AI が グーと みわけたら「グーだね！」、パーと みわけたら「パーだね！」と、ネコが いうように しよう',
    [`${C}tm-l1-say.step1`]:
        '「AI に 2 しゅるいを おしえよう」の プログラムから はじめよう。みどりの はたが おされたら、モデルの URL を いれる ところは おなじだよ。',
    [`${C}tm-l1-say.step2`]:
        '「がぞうラベル (グー) を うけとったとき」の したに「(グーだね！) と いう」を いれよう。▼ の なかの グーは、みどりの はたを おして モデルを よみこむと えらべるよ。',
    [`${C}tm-l1-say.step3`]: 'パーの ときも おなじように つくって、「(パーだね！) と いう」に しよう。',
    [`${C}tm-l1-say.step4`]: 'みどりの はたを おして、グーと パーを こうたいで みせよう。いう ことが かわるかな？',
    [`${C}tm-l1-say.debug1`]:
        '▼ に グーと パーが でない ときは、さきに みどりの はたを おして、モデルを よみこもう。クラスの なまえは モデルを つくった ときの なまえだよ。',
    [`${C}tm-l1-say.debug2`]:
        'いう ことが かわらない ときは、てを カメラから いちど はなしてから、もういちど みせよう。',
    [`${C}tm-l1-say.quiz.question`]: '「がぞうラベル (グー) を うけとったとき」の スクリプトが うごくのは いつ？',
    [`${C}tm-l1-say.quiz.choice1`]: 'みどりの はたを おしたとき',
    [`${C}tm-l1-say.quiz.choice2`]: 'ネコを おしたとき',
    [`${C}tm-l1-say.quiz.choice3`]: 'AI が カメラの えいぞうを グーと みわけたとき',
    [`${C}tm-l1-say.quiz.explanation`]:
        'カメラの えいぞう（にゅうりょく）を AI が みわけて（はんだん）、ネコが はなす（しゅつりょく）。AI が みわけた ことが、スクリプトの きっかけに なるよ。',

    [`${C}tm-l1-fix.name`]: 'なおそう: てが ない ときは？',
    [`${C}tm-l1-fix.task`]:
        'てを かくしたら、AI は なんと いうかな？ よそうしてから たしかめよう。\nまちがえたら、Teachable Machine に「なし」の クラスを たして がくしゅうしなおし、てが ない ときは「てを みせてね」と いうように なおそう',
    [`${C}tm-l1-fix.step1`]:
        'カメラに なにも みせない とき、ネコは なんと いうと おもう？ よそうを かんがえよう。AI は、グーと パーの 2 つしか おそわって いないね。',
    [`${C}tm-l1-fix.step2`]:
        'はじめの プログラムには、みほんの モデルの URL が はいって いるよ。「がぞうぶんるいモデル」の URL を、1 で つくった じぶんの モデルの URL に いれかえよう。みどりの はたを おして、てを かくそう。よそうと おなじだったかな？ グーや パーと いって しまったら、AI の まちがいだよ。',
    [`${C}tm-l1-fix.step3`]:
        'Teachable Machine で「クラスを ついか」して、なまえを「なし」に し、てが うつって いない しゃしんを 30 まいくらい とろう。かおが うつらないように、つくえや かべを うつそう。もういちど「トレーニング」して「アップロード」し、あたらしい URL に いれかえよう。',
    [`${C}tm-l1-fix.step4`]: '「がぞうラベル (なし) を うけとったとき」に「(てを みせてね) と いう」を いれよう。',
    [`${C}tm-l1-fix.step5`]: 'みどりの はたを おして、てを かくそう。こんどは「てを みせてね」と いうかな？',
    [`${C}tm-l1-fix.debug1`]:
        'グーなのに パーと いう ときは、まちがえた ときと おなじ むき・あかるさ・とおさの グーの しゃしんを たして、がくしゅうしなおそう。',
    [`${C}tm-l1-fix.debug2`]:
        '「なし」と いわない ときは、URL を あたらしい モデルの ものに いれかえたか みよう。ふるい URL の ままだと、まえの AI の ままだよ。',
    [`${C}tm-l1-fix.quiz.question`]: 'AI が まちがえた とき、どう なおした？',
    [`${C}tm-l1-fix.quiz.choice1`]: 'プログラムの ブロックを ふやした',
    [`${C}tm-l1-fix.quiz.choice2`]: 'がくしゅうの データ（しゃしん）を たして、がくしゅうしなおした',
    [`${C}tm-l1-fix.quiz.choice3`]: 'カメラを あたらしく した',
    [`${C}tm-l1-fix.quiz.explanation`]:
        'AI は、がくしゅうした ものの なかからしか えらべない。まちがえる ばあいの しゃしんを たして がくしゅうしなおすと、AI の みわけかたが かわるよ。',

    [`${C}tm-l1-confidence.name`]: 'どれくらい じしんが ある？',
    [`${C}tm-l1-confidence.task`]:
        'ネコに、グーの「かくど」（AI が どれくらい じしんが あるか。0 から 1）を ずっと いわせよう。\nグーから ゆっくり てを ひらいて いくと、かずは どう かわるかな？ よそうしてから たしかめよう',
    [`${C}tm-l1-confidence.step1`]: 'TM2Scratch の「がぞうラベル (グー) の かくど」の ブロックを さがそう。',
    [`${C}tm-l1-confidence.step2`]:
        '「ずっと」の なかで、「(がぞうラベル (グー) の かくど) と いう」に しよう。モデルの URL は じぶんの ものに しよう。',
    [`${C}tm-l1-confidence.step3`]:
        'みどりの はたを おして、グーから パーへ ゆっくり てを ひらこう。1 に ちかいほど、AI は「グーだ」と じしんが ある。よそうと おなじかな？',
    [`${C}tm-l1-confidence.debug1`]: 'ずっと 0 の ときは、▼ で グーを えらんで いるか みよう。',
    [`${C}tm-l1-confidence.debug2`]: 'かずが すぐに かわらない ときは、すこしずつ、ゆっくり てを うごかそう。',

    [`${C}tm-l1-unsure.name`]: 'じしんが ない ときは「わからない」',
    [`${C}tm-l1-unsure.task`]:
        'AI が みわけた ものの かくどが 0.9 より おおきい ときだけ、その なまえを いおう。\nそうで ない ときは「わからない」と いうように しよう',
    [`${C}tm-l1-unsure.step1`]: '「どれくらい じしんが ある？」の プログラムから はじめよう。',
    [`${C}tm-l1-unsure.step2`]:
        '「ずっと」の なかで「もし〈(がぞうラベル (がぞうラベル) の かくど) > (0.9)〉なら」を つかい、そうなら「(がぞうラベル) と いう」、でなければ「(わからない) と いう」に しよう。',
    [`${C}tm-l1-unsure.step3`]:
        'みどりの はたを おして、グーと パーの あいだの かたちを みせよう。「わからない」と いうかな？ ひとも、じしんが ない ときは「わからない」と いえると いいね。',
    [`${C}tm-l1-unsure.debug1`]:
        'いつも「わからない」と いう ときは、0.9 を すこし ちいさく（0.7 など）して みよう。',
    [`${C}tm-l1-unsure.debug2`]:
        'かくどの ブロックの ▼ に「がぞうラベル」の ブロックを いれると、AI が みわけた ものの かくどに なるよ。',
};

export const en = {
    'gui.lessons.course.ai-ni-miwakesaseyou.name': 'Teach AI to Tell Things Apart',
    'gui.lessons.course.ai-ni-miwakesaseyou.description':
        'Take photos of rock and paper with the camera, teach them to an AI, and make the cat talk when the AI tells them apart. Find when the AI makes mistakes and fix it by adding training data.',
    'gui.lessons.lesson.tm-l1.name': 'Tell Rock from Paper',

    [`${C}tm-l1-teach.name`]: 'Teach AI 2 Kinds',
    [`${C}tm-l1-teach.task`]:
        'Take photos of rock and paper in Teachable Machine and train an AI.\nPut the URL of your model in, and when the green flag is clicked, make the cat keep saying what it sees',
    [`${C}tm-l1-teach.step1`]:
        'Click "Add Extension" at the bottom left and choose "TM2Scratch". The camera video shows on the stage.',
    [`${C}tm-l1-teach.step2`]:
        'In Teachable Machine (https://teachablemachine.withgoogle.com/), make an "Image Project". Name the classes "rock" and "paper", take about 30 photos of each with the camera (only your hand, no face), and click "Train Model". Click "Export Model" → "Upload" and copy the URL.',
    [`${C}tm-l1-teach.step3`]:
        'Put "image classification model URL" under "when green flag clicked", and change it to the URL you copied.',
    [`${C}tm-l1-teach.step4`]: 'In "forever", use "say (image label)".',
    [`${C}tm-l1-teach.step5`]:
        'Click the green flag and show rock and paper to the camera. Does the cat say them right?',
    [`${C}tm-l1-teach.debug1`]:
        'If the cat says nothing, check the URL. It starts with "https://teachablemachine.withgoogle.com/models/".',
    [`${C}tm-l1-teach.debug2`]: 'If the camera video does not show, "Allow" the browser to use the camera.',
    [`${C}tm-l1-teach.quiz.question`]: 'How did the AI learn to tell rock from paper?',
    [`${C}tm-l1-teach.quiz.choice1`]: 'It knew from the start',
    [`${C}tm-l1-teach.quiz.choice2`]: 'It learned from many photos',
    [`${C}tm-l1-teach.quiz.choice3`]: 'We wrote how to tell them apart in the program',
    [`${C}tm-l1-teach.quiz.explanation`]:
        'The AI found how to tell them apart from the photos you showed (the training data). That is why the photos you train it with matter.',

    [`${C}tm-l1-say.name`]: 'Talk When It Sees',
    [`${C}tm-l1-say.task`]:
        'When the AI sees rock, make the cat say "It\'s rock!", and when it sees paper, "It\'s paper!"',
    [`${C}tm-l1-say.step1`]:
        'Start from the program of "Teach AI 2 Kinds". Putting in the model URL when the green flag is clicked stays the same.',
    [`${C}tm-l1-say.step2`]:
        'Under "when received image label: (rock)", put "say (It\'s rock!)". You can choose rock in ▼ after you click the green flag and the model is loaded.',
    [`${C}tm-l1-say.step3`]: 'Make the same for paper, with "say (It\'s paper!)".',
    [`${C}tm-l1-say.step4`]: 'Click the green flag and show rock and paper in turn. Does what the cat says change?',
    [`${C}tm-l1-say.debug1`]:
        'If rock and paper are not in ▼, click the green flag first to load the model. The class names are the ones you used in the model.',
    [`${C}tm-l1-say.debug2`]:
        'If what the cat says does not change, move your hand away from the camera once and show it again.',
    [`${C}tm-l1-say.quiz.question`]: 'When does the script "when received image label: (rock)" run?',
    [`${C}tm-l1-say.quiz.choice1`]: 'When the green flag is clicked',
    [`${C}tm-l1-say.quiz.choice2`]: 'When the cat is clicked',
    [`${C}tm-l1-say.quiz.choice3`]: 'When the AI sees rock in the camera video',
    [`${C}tm-l1-say.quiz.explanation`]:
        'The AI looks at the camera video (input) and tells what it is (decision), and the cat talks (output). What the AI sees starts the script.',

    [`${C}tm-l1-fix.name`]: 'Fix It: No Hand?',
    [`${C}tm-l1-fix.task`]:
        'What will the AI say when you hide your hand? Predict, then check.\nIf it is wrong, add a class "nothing" in Teachable Machine, train again, and make the cat say "Show me your hand" when there is no hand',
    [`${C}tm-l1-fix.step1`]:
        'What do you think the cat says when the camera sees no hand? Make a prediction. The AI learned only rock and paper.',
    [`${C}tm-l1-fix.step2`]:
        'The program starts with the URL of a sample model. Change the URL in "image classification model URL" to the URL of your own model from 1. Click the green flag and hide your hand. Was your prediction right? If the cat says rock or paper, the AI made a mistake.',
    [`${C}tm-l1-fix.step3`]:
        'In Teachable Machine, "Add a class", name it "nothing", and take about 30 photos with no hand and no face: point the camera at a desk or a wall. Train and upload again, and change to the new URL.',
    [`${C}tm-l1-fix.step4`]: 'Put "say (Show me your hand)" under "when received image label: (nothing)".',
    [`${C}tm-l1-fix.step5`]: 'Click the green flag and hide your hand. Does the cat say "Show me your hand" now?',
    [`${C}tm-l1-fix.debug1`]:
        'If the AI says paper for rock, add photos of rock with the same angle, light and distance as when it was wrong, and train again.',
    [`${C}tm-l1-fix.debug2`]:
        'If the cat does not say it, check that you changed to the URL of the new model. With the old URL, the AI stays the old one.',
    [`${C}tm-l1-fix.quiz.question`]: 'How did you fix the AI when it was wrong?',
    [`${C}tm-l1-fix.quiz.choice1`]: 'Added more blocks to the program',
    [`${C}tm-l1-fix.quiz.choice2`]: 'Added training data (photos) and trained again',
    [`${C}tm-l1-fix.quiz.choice3`]: 'Got a new camera',
    [`${C}tm-l1-fix.quiz.explanation`]:
        'The AI can only choose from what it learned. When you add photos of the cases it gets wrong and train again, the way the AI tells things apart changes.',

    [`${C}tm-l1-confidence.name`]: 'How Sure Is It?',
    [`${C}tm-l1-confidence.task`]:
        'Make the cat keep saying the "confidence" of rock (how sure the AI is, from 0 to 1).\nHow does the number change when you slowly open your hand from rock? Predict, then check',
    [`${C}tm-l1-confidence.step1`]: 'Find the block "confidence of image (rock)" in TM2Scratch.',
    [`${C}tm-l1-confidence.step2`]:
        'In "forever", use "say (confidence of image (rock))". Use the URL of your own model.',
    [`${C}tm-l1-confidence.step3`]:
        'Click the green flag and slowly open your hand from rock to paper. The closer to 1, the surer the AI is that it is rock. Was your prediction right?',
    [`${C}tm-l1-confidence.debug1`]: 'If it stays 0, check that rock is chosen in ▼.',
    [`${C}tm-l1-confidence.debug2`]: 'If the number does not change soon, move your hand slowly, little by little.',

    [`${C}tm-l1-unsure.name`]: 'Say "Not Sure" When Unsure',
    [`${C}tm-l1-unsure.task`]:
        'Say the name of what the AI sees only when its confidence is more than 0.9.\nOtherwise, make the cat say "Not sure"',
    [`${C}tm-l1-unsure.step1`]: 'Start from the program of "How Sure Is It?".',
    [`${C}tm-l1-unsure.step2`]:
        'In "forever", use "if <(confidence of image (image label)) > (0.9)> then": if so, "say (image label)", else "say (Not sure)".',
    [`${C}tm-l1-unsure.step3`]:
        'Click the green flag and show a shape between rock and paper. Does the cat say "Not sure"? It is good for people, too, to say "not sure" when they are not.',
    [`${C}tm-l1-unsure.debug1`]: 'If the cat always says "Not sure", make 0.9 a little smaller (like 0.7).',
    [`${C}tm-l1-unsure.debug2`]:
        'Put the "image label" block in the ▼ of the confidence block to get the confidence of what the AI sees.',
};
