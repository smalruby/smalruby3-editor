// 高校の情報Ⅰのコース H8「AI の認識を使ってみよう」（高 1・#3687・EPIC #3617）の文言。
// lessons.locale.js の ja / jaHira / en に spread する（コースのデータは courses.js）。
// キーの決まりは lessons.locale.js と同じ `gui.lessons.<course|lesson|challenge>.<id>.<field>`。
// レッスン 1 はコードタブのブロック（リストの名前と聞く文は courses.js の H8_WORDS とそろえる）、レッスン 2 は共通テスト用
// プログラム表記で書く。行は日本語タブの行番号で指す。共通テストの問題は写さない（#3617 の Q6）。
// 日本語のコースは日本語タブの無い表示の言葉ではレッスン表に出さないが、文言は 3 つの言葉にそろえる。

const C = 'gui.lessons.challenge.';
const RECORD = `${C}info1-h8-l1-record.`;
const HANDS = `${C}info1-h8-l1-hands.`;
const ACC = `${C}info1-h8-l2-accuracy.`;
const GROUP = `${C}info1-h8-l2-group.`;
const TRAIN = `${C}info1-h8-l2-training.`;
const CONF = `${C}info1-h8-l2-confidence.`;

export const ja = {
    'gui.lessons.course.info1-h8-ai-recognition.name': 'AI の認識を使ってみよう',
    'gui.lessons.course.info1-h8-ai-recognition.description':
        'カメラの映像を AI に見分けさせて、結果を記録するよ。記録から正解率を求め、学習データのかたよりが AI の答えにどう影響するかを、日本語タブで評価しよう。',
    'gui.lessons.lesson.info1-h8-l1.name': 'AI に見分けさせて記録しよう',
    'gui.lessons.lesson.info1-h8-l2.name': '正解率とかたよりを評価しよう',

    [`${RECORD}name`]: 'AI の答えを記録しよう',
    [`${RECORD}task`]:
        'カメラに手を見せて、AI（TM2Scratch）にグーかパーかを見分けさせよう。\n6 回ためして、正解と AI の答えを、2 つのリストに 1 回ずつ記録しよう',
    [`${RECORD}step1`]:
        '「緑の旗が押されたとき」の下に、TM2Scratch の「画像分類モデルURL」を入れよう。はじめは見本のモデルの URL が入っているよ。Teachable Machine で作った自分のモデルの URL に入れかえてもいいよ。',
    [`${RECORD}step2`]:
        '「変数」の「リストを作る」で、リスト「正解」と「AIの答え」を作ろう。TM2Scratch の「画像ラベル」にチェックを入れると、AI がいま何と見分けているかがステージに出るよ。',
    [`${RECORD}step3`]:
        '2 つのリストを空にしてから、6 回くり返そう。正解を聞いて待ち、TM2Scratch の「画像を分類する」で見分けさせてから、「答え」を「正解」に、「画像ラベル」を「AIの答え」に追加するよ。',
    [`${RECORD}step4`]:
        '緑の旗を押そう。カメラに手だけを見せたまま、正解を「画像ラベル」と同じ言葉（グー・パーなど）で入力しよう。6 回記録したらできた。',
    [`${RECORD}debug1`]:
        '「AIの答え」が空のままのときは、カメラの使用を「許可」にしたか、モデルの URL が正しいか見よう。モデルを読みこむまで少し待とう。',
    [`${RECORD}debug2`]:
        '「AIの答え」がときどき空になるときは、「画像ラベル」を追加する前に「画像を分類する」があるか見よう。見分け直しているあいだ、「画像ラベル」は空になるよ。',
    [`${RECORD}quiz.question`]: '正解率を調べるとき、どんな写真や映像でためすのがよい？',
    [`${RECORD}quiz.choice1`]: '学習に使った写真だけ',
    [`${RECORD}quiz.choice2`]: '学習に使っていない、新しい写真や映像',
    [`${RECORD}quiz.choice3`]: 'AI が正解しやすいものだけ',
    [`${RECORD}quiz.explanation`]:
        '学習に使った写真では、正解できて当たり前。使うときに見せるのは新しい映像なので、学習に使っていないデータでためすと、本当の力が分かる。',

    [`${HANDS}name`]: '右手と左手でくらべよう',
    [`${HANDS}task`]:
        '右手の写真だけで学習させた AI は、左手も見分けられるかな？ 予想してからためそう。\nリスト「手」に、右手か左手かも記録しよう',
    [`${HANDS}step1`]:
        'Teachable Machine（https://teachablemachine.withgoogle.com/）の「画像プロジェクト」で、クラス「グー」と「パー」を作ろう。右手だけの写真を 30 枚くらいずつとり（顔が写らないようにしよう）、「トレーニング」→「モデルをエクスポート」→「アップロード」で出る URL をコピーしよう。',
    [`${HANDS}step2`]: '「画像分類モデルURL」の URL を、コピーした URL に入れかえよう。',
    [`${HANDS}step3`]:
        'リスト「手」を作り、はじめに空にしよう。くり返しの最初で「右手？ 左手？」と聞いて待ち、「答え」を「手」に追加するよ。',
    [`${HANDS}step4`]:
        '緑の旗を押そう。右手を 3 回、左手を 3 回見せて記録したらできた。まちがいが多いのは、どちらの手かな？',
    [`${HANDS}debug1`]: '「右手？ 左手？」と聞くブロックと、正解を聞くブロックは、ちがう文にしよう。',
    [`${HANDS}debug2`]:
        '結果が変わらないときは、URL を新しいモデルのものに入れかえたか見よう。右手でも左手でも正解するなら、手の向きや明るさ、背景を変えてためそう。',
    [`${HANDS}quiz.question`]: '左手のまちがいが多かったとき、いちばん考えられる理由は？',
    [`${HANDS}quiz.choice1`]: 'くり返しの回数が足りなかった',
    [`${HANDS}quiz.choice2`]: 'AI は左手が苦手だと決まっている',
    [`${HANDS}quiz.choice3`]: '学習のデータに左手の写真が無かった',
    [`${HANDS}quiz.explanation`]:
        'AI は、学習したデータから見分け方を見つける。データに無いものは、まちがえやすい。右手だけの写真のように、データの中身が一部だけに寄っていることを「かたより（バイアス）」という。',

    [`${ACC}name`]: '正解率を求めよう',
    [`${ACC}task`]:
        'AI に 10 回見分けさせた記録があるよ。いまのプログラムは、正解率が 100% になってしまう。\n正解した回だけを数えて、正しい正解率（%）を表示しよう',
    [`${ACC}step1`]:
        'Seikai は正解、Yosoku は AI の答えだよ。同じ添字の要素が、同じ回の記録。いまのプログラムは、合っていてもいなくても kazu を増やしているね。',
    [`${ACC}step2`]:
        '(06) の行の kazu = kazu + 1 の前に、「もし Seikai[i] == Yosoku[i] ならば:」を足そう。kazu = kazu + 1 は、もう 1 段字下げするよ。',
    [`${ACC}step3`]: '▶ を押そう。正解率の 70 が表示されたらできた。',
    [`${ACC}debug1`]: '100 と表示されるときは、kazu = kazu + 1 が「もし」の中（さらに字下げした行）にあるか見よう。',
    [`${ACC}debug2`]: '等しいかどうかをくらべる記号は == だよ。= 1 つは、値を入れる記号。',
    [`${ACC}quiz.question`]:
        'グーが 9 回、パーが 1 回の記録がある。何を見せても「グー」と答える AI の正解率と、この AI の評価は？',
    [`${ACC}quiz.choice1`]: '正解率は 50% なので、使えない',
    [`${ACC}quiz.choice2`]: '正解率は 90% だが、パーを見分けられない',
    [`${ACC}quiz.choice3`]: '正解率は 90% なので、どちらもよく見分けられる',
    [`${ACC}quiz.explanation`]:
        '10 回のうち 9 回正解なので 90%。でも、パーは 1 回も正解できない。正解率の数字だけでなく、ためしたデータの中身と、何をまちがえたかも見よう。',

    [`${GROUP}name`]: '左手だけの正解率を求めよう',
    [`${GROUP}task`]:
        '全体の正解率は 70% だった。でも、右手と左手で差があるかもしれないよ。\n左手の記録だけを数えて、左手の正解率（%）を表示しよう',
    [`${GROUP}step1`]:
        'Te は、その回に見せた手だよ。いまのプログラムは、全部の回数を kosu、正解した回数を kazu に数えている。',
    [`${GROUP}step2`]:
        '(08) の行の kosu = kosu + 1 の前に「もし Te[i] == "左" ならば:」を足し、その下の、くり返す行を全部、もう 1 段字下げしよう。',
    [`${GROUP}step3`]:
        '▶ を押そう。左手の正解率の 40 が表示されたらできた。"左" を "右" に変えると、右手の正解率も分かるよ。',
    [`${GROUP}debug1`]:
        '20 と表示されるときは、kosu = kosu + 1 も「もし Te[i] == "左" ならば:」の中にあるか見よう。わる数は、左手の回数だよ。',
    [`${GROUP}debug2`]: '「もし Seikai[i] == Yosoku[i] ならば:」は、「もし Te[i] == "左" ならば:」の中に入れよう。',
    [`${GROUP}quiz.question`]: '右手の正解率は 100%、左手の正解率は 40% だった。ここから分かることは？',
    [`${GROUP}quiz.choice1`]: '全体の正解率だけでは、左手が苦手なことに気づけない',
    [`${GROUP}quiz.choice2`]: '全体の正解率が 70% なので、左手でも 70% は正解する',
    [`${GROUP}quiz.choice3`]: '右手が 100% なので、この AI はだれが使っても安心',
    [`${GROUP}quiz.explanation`]:
        '全体の正解率は、右手と左手をまとめた値。グループに分けて正解率をくらべると、だれか（何か）にだけ不利になっていないかを調べられる。',

    [`${TRAIN}name`]: '学習データのかたよりを調べよう',
    [`${TRAIN}task`]:
        '左手が苦手な理由を、学習に使った写真から調べよう。いまのプログラムは、写真の合計の枚数を表示する。\n左手の写真が全体の何 % かを表示しよう',
    [`${TRAIN}step1`]:
        'Te は手、Katachi は手の形、Maisu は写真の枚数だよ。同じ添字の要素が 1 つの組。1 番目は、右手のグーが 92 枚。',
    [`${TRAIN}step2`]:
        'くり返しの前に hidari = 0 を足そう。goukei を増やす行の次に「もし Te[i] == "左" ならば:」を足し、次の行にもう 1 段字下げして hidari = hidari + Maisu[i] と書き、左手の枚数を合計しよう。',
    [`${TRAIN}step3`]: '最後の行を 表示する(hidari / goukei * 100) にしよう。',
    [`${TRAIN}step4`]: '▶ を押そう。左手の写真の割合の 10 が表示されたらできた。',
    [`${TRAIN}debug1`]: '20 と表示されるときは、左手の枚数だよ。合計の goukei でわって、100 をかけよう。',
    [`${TRAIN}debug2`]: 'goukei = goukei + Maisu[i] は、「もし」の外に置こう。右手の枚数も合計に入れるよ。',
    [`${TRAIN}quiz.question`]: '左手の正解率を上げるには、どうするのがよい？',
    [`${TRAIN}quiz.choice1`]: '左手の記録を消して、正解率を計算し直す',
    [`${TRAIN}quiz.choice2`]: '右手の写真をもっと足して、学習し直す',
    [`${TRAIN}quiz.choice3`]: '左手の写真を足して学習し直し、右手と左手の両方で正解率を確かめる',
    [`${TRAIN}quiz.explanation`]:
        '写真の 9 割が右手だった。左手の写真を足してかたよりを減らし、学習し直す。直したあとは、グループごとの正解率をもう一度くらべて確かめよう。',

    [`${CONF}name`]: '自信がないときは答えさせない',
    [`${CONF}task`]:
        'AI の答えには、どれくらい自信があるかを表す確度（0〜1）がついている。\n確度が 0.8 以上の答えだけを使うことにして、答えた回数と、その正解率（%）を表示しよう',
    [`${CONF}step1`]:
        'Kakudo は、その回の確度だよ。いまのプログラムは、10 回全部を使って、回数の 10 と正解率の 70 を表示する。',
    [`${CONF}step2`]:
        '(08) の行の kosu = kosu + 1 の前に「もし Kakudo[i] >= 0.8 ならば:」を足し、その下の、くり返す行を全部、もう 1 段字下げしよう。',
    [`${CONF}step3`]:
        '▶ を押そう。答えた回数の 8 と、正解率の 87.5 が表示されたらできた。0.8 をほかの数に変えて、くらべてみよう。',
    [`${CONF}debug1`]: '0.8 もふくめるので、> ではなく >= を使おう。',
    [`${CONF}debug2`]:
        '回数が 10 のままのときは、kosu = kosu + 1 も「もし Kakudo[i] >= 0.8 ならば:」の中にあるか見よう。',
    [`${CONF}quiz.question`]: 'この記録で、使う確度を 0.8 以上から 0.9 以上に上げると、どうなる？',
    [`${CONF}quiz.choice1`]: '答えた回数も正解率も上がる',
    [`${CONF}quiz.choice2`]: '正解率は上がるが、答えない回数が増える',
    [`${CONF}quiz.choice3`]: '何も変わらない',
    [`${CONF}quiz.explanation`]:
        '0.9 以上にすると、正解率は 100% になるが、答えるのは 10 回のうち 5 回だけ。まちがえると困る場面か、答えが無いと困る場面かを考えて、人が線引きを決める。',
};

export const jaHira = {
    'gui.lessons.course.info1-h8-ai-recognition.name': 'AI の にんしきを つかって みよう',
    'gui.lessons.course.info1-h8-ai-recognition.description':
        'カメラの えいぞうを AI に みわけさせて、けっかを きろくするよ。きろくから せいかいりつを もとめ、がくしゅうデータの かたよりが AI の こたえに どう えいきょうするかを、にほんごタブで ひょうかしよう。',
    'gui.lessons.lesson.info1-h8-l1.name': 'AI に みわけさせて きろくしよう',
    'gui.lessons.lesson.info1-h8-l2.name': 'せいかいりつと かたよりを ひょうかしよう',

    [`${RECORD}name`]: 'AI の こたえを きろくしよう',
    [`${RECORD}task`]:
        'カメラに てを みせて、AI（TM2Scratch）に グーか パーかを みわけさせよう。\n6 かい ためして、せいかいと AI の こたえを、2 つの リストに 1 かいずつ きろくしよう',
    [`${RECORD}step1`]:
        '「みどりのはたがおされたとき」の したに、TM2Scratch の「がぞうぶんるいモデル」を いれよう。はじめは みほんの モデルの URL が はいって いるよ。Teachable Machine で つくった じぶんの モデルの URL に いれかえても いいよ。',
    [`${RECORD}step2`]:
        '「へんすう」の「リストをつくる」で、リスト「せいかい」と「AIのこたえ」を つくろう。TM2Scratch の「がぞうラベル」に チェックを いれると、AI が いま なんと みわけて いるかが ステージに でるよ。',
    [`${RECORD}step3`]:
        '2 つの リストを からに してから、6 かい くりかえそう。せいかいを きいて まち、TM2Scratch の「がぞうをぶんるいする」で みわけさせてから、「こたえ」を「せいかい」に、「がぞうラベル」を「AIのこたえ」に ついかするよ。',
    [`${RECORD}step4`]:
        'みどりの はたを おそう。カメラに てだけを みせたまま、せいかいを「がぞうラベル」と おなじ ことば（グー・パーなど）で にゅうりょくしよう。6 かい きろくしたら できた。',
    [`${RECORD}debug1`]:
        '「AIのこたえ」が からの ままの ときは、カメラの しようを「きょか」に したか、モデルの URL が ただしいか みよう。モデルを よみこむまで すこし まとう。',
    [`${RECORD}debug2`]:
        '「AIのこたえ」が ときどき からに なる ときは、「がぞうラベル」を ついかする まえに「がぞうをぶんるいする」が あるか みよう。みわけなおして いる あいだ、「がぞうラベル」は からに なるよ。',
    [`${RECORD}quiz.question`]: 'せいかいりつを しらべる とき、どんな しゃしんや えいぞうで ためすのが よい？',
    [`${RECORD}quiz.choice1`]: 'がくしゅうに つかった しゃしん だけ',
    [`${RECORD}quiz.choice2`]: 'がくしゅうに つかって いない、あたらしい しゃしんや えいぞう',
    [`${RECORD}quiz.choice3`]: 'AI が せいかい しやすい もの だけ',
    [`${RECORD}quiz.explanation`]:
        'がくしゅうに つかった しゃしんでは、せいかい できて あたりまえ。つかう ときに みせるのは あたらしい えいぞう なので、がくしゅうに つかって いない データで ためすと、ほんとうの ちからが わかる。',

    [`${HANDS}name`]: 'みぎてと ひだりてで くらべよう',
    [`${HANDS}task`]:
        'みぎての しゃしん だけで がくしゅうさせた AI は、ひだりても みわけられるかな？ よそうしてから ためそう。\nリスト「て」に、みぎてか ひだりてかも きろくしよう',
    [`${HANDS}step1`]:
        'Teachable Machine（https://teachablemachine.withgoogle.com/）の「がぞうプロジェクト」で、クラス「グー」と「パー」を つくろう。みぎて だけの しゃしんを 30 まいくらいずつ とり（かおが うつらないように しよう）、「トレーニング」→「モデルをエクスポート」→「アップロード」で でる URL を コピーしよう。',
    [`${HANDS}step2`]: '「がぞうぶんるいモデル」の URL を、コピーした URL に いれかえよう。',
    [`${HANDS}step3`]:
        'リスト「て」を つくり、はじめに からに しよう。くりかえしの さいしょで「みぎて？ ひだりて？」と きいて まち、「こたえ」を「て」に ついかするよ。',
    [`${HANDS}step4`]:
        'みどりの はたを おそう。みぎてを 3 かい、ひだりてを 3 かい みせて きろくしたら できた。まちがいが おおいのは、どちらの てかな？',
    [`${HANDS}debug1`]:
        '「みぎて？ ひだりて？」と きく ブロックと、せいかいを きく ブロックは、ちがう ぶんに しよう。',
    [`${HANDS}debug2`]:
        'けっかが かわらない ときは、URL を あたらしい モデルの ものに いれかえたか みよう。みぎてでも ひだりてでも せいかいする なら、ての むきや あかるさ、はいけいを かえて ためそう。',
    [`${HANDS}quiz.question`]: 'ひだりての まちがいが おおかった とき、いちばん かんがえられる りゆうは？',
    [`${HANDS}quiz.choice1`]: 'くりかえしの かいすうが たりなかった',
    [`${HANDS}quiz.choice2`]: 'AI は ひだりてが にがてだと きまって いる',
    [`${HANDS}quiz.choice3`]: 'がくしゅうの データに ひだりての しゃしんが なかった',
    [`${HANDS}quiz.explanation`]:
        'AI は、がくしゅうした データから みわけかたを みつける。データに ない ものは、まちがえやすい。みぎて だけの しゃしんの ように、データの なかみが いちぶ だけに よって いる ことを「かたより（バイアス）」と いう。',

    [`${ACC}name`]: 'せいかいりつを もとめよう',
    [`${ACC}task`]:
        'AI に 10 かい みわけさせた きろくが あるよ。いまの プログラムは、せいかいりつが 100% に なって しまう。\nせいかいした かい だけを かぞえて、ただしい せいかいりつ（%）を ひょうじしよう',
    [`${ACC}step1`]:
        'Seikai は せいかい、Yosoku は AI の こたえだよ。おなじ そえじの ようそが、おなじ かいの きろく。いまの プログラムは、あって いても いなくても kazu を ふやして いるね。',
    [`${ACC}step2`]:
        '(06) の ぎょうの kazu = kazu + 1 の まえに、「もし Seikai[i] == Yosoku[i] ならば:」を たそう。kazu = kazu + 1 は、もう 1 だん じさげするよ。',
    [`${ACC}step3`]: '▶ を おそう。せいかいりつの 70 が ひょうじされたら できた。',
    [`${ACC}debug1`]:
        '100 と ひょうじされる ときは、kazu = kazu + 1 が「もし」の なか（さらに じさげした ぎょう）に あるか みよう。',
    [`${ACC}debug2`]: 'ひとしいか どうかを くらべる きごうは == だよ。= 1 つは、あたいを いれる きごう。',
    [`${ACC}quiz.question`]:
        'グーが 9 かい、パーが 1 かいの きろくが ある。なにを みせても「グー」と こたえる AI の せいかいりつと、この AI の ひょうかは？',
    [`${ACC}quiz.choice1`]: 'せいかいりつは 50% なので、つかえない',
    [`${ACC}quiz.choice2`]: 'せいかいりつは 90% だが、パーを みわけられない',
    [`${ACC}quiz.choice3`]: 'せいかいりつは 90% なので、どちらも よく みわけられる',
    [`${ACC}quiz.explanation`]:
        '10 かいの うち 9 かい せいかい なので 90%。でも、パーは 1 かいも せいかい できない。せいかいりつの すうじ だけでなく、ためした データの なかみと、なにを まちがえたかも みよう。',

    [`${GROUP}name`]: 'ひだりて だけの せいかいりつを もとめよう',
    [`${GROUP}task`]:
        'ぜんたいの せいかいりつは 70% だった。でも、みぎてと ひだりてで さが あるかも しれないよ。\nひだりての きろく だけを かぞえて、ひだりての せいかいりつ（%）を ひょうじしよう',
    [`${GROUP}step1`]:
        'Te は、その かいに みせた てだよ。いまの プログラムは、ぜんぶの かいすうを kosu、せいかいした かいすうを kazu に かぞえて いる。',
    [`${GROUP}step2`]:
        '(08) の ぎょうの kosu = kosu + 1 の まえに「もし Te[i] == "左" ならば:」を たし、その したの、くりかえす ぎょうを ぜんぶ、もう 1 だん じさげしよう。',
    [`${GROUP}step3`]:
        '▶ を おそう。ひだりての せいかいりつの 40 が ひょうじされたら できた。"左" を "右" に かえると、みぎての せいかいりつも わかるよ。',
    [`${GROUP}debug1`]:
        '20 と ひょうじされる ときは、kosu = kosu + 1 も「もし Te[i] == "左" ならば:」の なかに あるか みよう。わる かずは、ひだりての かいすうだよ。',
    [`${GROUP}debug2`]:
        '「もし Seikai[i] == Yosoku[i] ならば:」は、「もし Te[i] == "左" ならば:」の なかに いれよう。',
    [`${GROUP}quiz.question`]:
        'みぎての せいかいりつは 100%、ひだりての せいかいりつは 40% だった。ここから わかる ことは？',
    [`${GROUP}quiz.choice1`]: 'ぜんたいの せいかいりつ だけでは、ひだりてが にがてな ことに きづけない',
    [`${GROUP}quiz.choice2`]: 'ぜんたいの せいかいりつが 70% なので、ひだりてでも 70% は せいかいする',
    [`${GROUP}quiz.choice3`]: 'みぎてが 100% なので、この AI は だれが つかっても あんしん',
    [`${GROUP}quiz.explanation`]:
        'ぜんたいの せいかいりつは、みぎてと ひだりてを まとめた あたい。グループに わけて せいかいりつを くらべると、だれか（なにか）に だけ ふりに なって いないかを しらべられる。',

    [`${TRAIN}name`]: 'がくしゅうデータの かたよりを しらべよう',
    [`${TRAIN}task`]:
        'ひだりてが にがてな りゆうを、がくしゅうに つかった しゃしんから しらべよう。いまの プログラムは、しゃしんの ごうけいの まいすうを ひょうじする。\nひだりての しゃしんが ぜんたいの なん % かを ひょうじしよう',
    [`${TRAIN}step1`]:
        'Te は て、Katachi は ての かたち、Maisu は しゃしんの まいすうだよ。おなじ そえじの ようそが 1 つの くみ。1 ばんめは、みぎての グーが 92 まい。',
    [`${TRAIN}step2`]:
        'くりかえしの まえに hidari = 0 を たそう。goukei を ふやす ぎょうの つぎに「もし Te[i] == "左" ならば:」を たし、つぎの ぎょうに もう 1 だん じさげして hidari = hidari + Maisu[i] と かき、ひだりての まいすうを ごうけいしよう。',
    [`${TRAIN}step3`]: 'さいごの ぎょうを 表示する(hidari / goukei * 100) に しよう。',
    [`${TRAIN}step4`]: '▶ を おそう。ひだりての しゃしんの わりあいの 10 が ひょうじされたら できた。',
    [`${TRAIN}debug1`]:
        '20 と ひょうじされる ときは、ひだりての まいすうだよ。ごうけいの goukei で わって、100 を かけよう。',
    [`${TRAIN}debug2`]:
        'goukei = goukei + Maisu[i] は、「もし」の そとに おこう。みぎての まいすうも ごうけいに いれるよ。',
    [`${TRAIN}quiz.question`]: 'ひだりての せいかいりつを あげるには、どう するのが よい？',
    [`${TRAIN}quiz.choice1`]: 'ひだりての きろくを けして、せいかいりつを けいさん しなおす',
    [`${TRAIN}quiz.choice2`]: 'みぎての しゃしんを もっと たして、がくしゅう しなおす',
    [`${TRAIN}quiz.choice3`]:
        'ひだりての しゃしんを たして がくしゅう しなおし、みぎてと ひだりての りょうほうで せいかいりつを たしかめる',
    [`${TRAIN}quiz.explanation`]:
        'しゃしんの 9 わりが みぎてだった。ひだりての しゃしんを たして かたよりを へらし、がくしゅう しなおす。なおした あとは、グループごとの せいかいりつを もう いちど くらべて たしかめよう。',

    [`${CONF}name`]: 'じしんが ない ときは こたえさせない',
    [`${CONF}task`]:
        'AI の こたえには、どれくらい じしんが あるかを あらわす かくど（0〜1）が ついて いる。\nかくどが 0.8 いじょうの こたえ だけを つかう ことに して、こたえた かいすうと、その せいかいりつ（%）を ひょうじしよう',
    [`${CONF}step1`]:
        'Kakudo は、その かいの かくどだよ。いまの プログラムは、10 かい ぜんぶを つかって、かいすうの 10 と せいかいりつの 70 を ひょうじする。',
    [`${CONF}step2`]:
        '(08) の ぎょうの kosu = kosu + 1 の まえに「もし Kakudo[i] >= 0.8 ならば:」を たし、その したの、くりかえす ぎょうを ぜんぶ、もう 1 だん じさげしよう。',
    [`${CONF}step3`]:
        '▶ を おそう。こたえた かいすうの 8 と、せいかいりつの 87.5 が ひょうじされたら できた。0.8 を ほかの かずに かえて、くらべて みよう。',
    [`${CONF}debug1`]: '0.8 も ふくめるので、> ではなく >= を つかおう。',
    [`${CONF}debug2`]:
        'かいすうが 10 の ままの ときは、kosu = kosu + 1 も「もし Kakudo[i] >= 0.8 ならば:」の なかに あるか みよう。',
    [`${CONF}quiz.question`]: 'この きろくで、つかう かくどを 0.8 いじょうから 0.9 いじょうに あげると、どう なる？',
    [`${CONF}quiz.choice1`]: 'こたえた かいすうも せいかいりつも あがる',
    [`${CONF}quiz.choice2`]: 'せいかいりつは あがるが、こたえない かいすうが ふえる',
    [`${CONF}quiz.choice3`]: 'なにも かわらない',
    [`${CONF}quiz.explanation`]:
        '0.9 いじょうに すると、せいかいりつは 100% に なるが、こたえるのは 10 かいの うち 5 かい だけ。まちがえると こまる ばめんか、こたえが ないと こまる ばめんかを かんがえて、ひとが せんびきを きめる。',
};

export const en = {
    'gui.lessons.course.info1-h8-ai-recognition.name': 'Try AI recognition',
    'gui.lessons.course.info1-h8-ai-recognition.description':
        'Let an AI recognize what the camera sees and record the results. Then, in the Japanese tab, work out the accuracy from the records and evaluate how biased training data affects the answers of the AI.',
    'gui.lessons.lesson.info1-h8-l1.name': 'Let the AI recognize, and record it',
    'gui.lessons.lesson.info1-h8-l2.name': 'Evaluate the accuracy and the bias',

    [`${RECORD}name`]: 'Record the answers of the AI',
    [`${RECORD}task`]:
        'Show your hand to the camera and let the AI (TM2Scratch) tell rock from paper.\nTry 6 times and record the correct answer and the answer of the AI in two lists each time',
    [`${RECORD}step1`]:
        'Put "image classification model URL" of TM2Scratch under "when green flag clicked". It starts with the URL of a sample model. You can replace it with the URL of your own model made with Teachable Machine.',
    [`${RECORD}step2`]:
        'Make the lists "answers" and "ai_answers" with "Make a List" in "Variables". If you check "image label" of TM2Scratch, the stage shows what the AI recognizes now.',
    [`${RECORD}step3`]:
        'Empty the two lists, then repeat 6 times: ask for the correct answer and wait, let the AI look with "classify image" of TM2Scratch, then add "answer" to "answers" and "image label" to "ai_answers".',
    [`${RECORD}step4`]:
        'Click the green flag. Keep only your hand in front of the camera and type the correct answer in the same words as "image label". Recording 6 times completes the challenge.',
    [`${RECORD}debug1`]:
        'If "ai_answers" stays blank, check that the browser is allowed to use the camera and that the URL of the model is right. Wait a little until the model is loaded.',
    [`${RECORD}debug2`]:
        'If "ai_answers" is blank now and then, check that "classify image" comes before adding "image label". While the AI looks again, "image label" is blank.',
    [`${RECORD}quiz.question`]: 'What kind of pictures should you use to measure the accuracy?',
    [`${RECORD}quiz.choice1`]: 'Only the pictures used for the training',
    [`${RECORD}quiz.choice2`]: 'New pictures that were not used for the training',
    [`${RECORD}quiz.choice3`]: 'Only the ones the AI gets right easily',
    [`${RECORD}quiz.explanation`]:
        'It is no surprise that the AI gets the training pictures right. In real use it sees new pictures, so data that was not used for the training shows what it can really do.',

    [`${HANDS}name`]: 'Compare the right and the left hand',
    [`${HANDS}task`]:
        'Can an AI trained only with pictures of right hands recognize left hands? Make a guess, then try it.\nRecord which hand it was in the list "hands", too',
    [`${HANDS}step1`]:
        'In an image project of Teachable Machine (https://teachablemachine.withgoogle.com/), make the classes "rock" and "paper". Take about 30 pictures of your right hand for each (keep faces out of the pictures), then "Train Model", "Export Model" and "Upload", and copy the URL.',
    [`${HANDS}step2`]: 'Replace the URL in "image classification model URL" with the one you copied.',
    [`${HANDS}step3`]:
        'Make the list "hands" and empty it at the start. At the top of the repeat, ask "Right or left hand?" and wait, then add "answer" to "hands".',
    [`${HANDS}step4`]:
        'Click the green flag. Showing the right hand 3 times and the left hand 3 times completes the challenge. Which hand has more mistakes?',
    [`${HANDS}debug1`]: 'Ask for the hand and for the correct answer with different questions.',
    [`${HANDS}debug2`]:
        'If nothing changes, check that the URL is the one of the new model. If both hands are recognized, try other angles, lights and backgrounds.',
    [`${HANDS}quiz.question`]: 'If there were many mistakes with the left hand, what is the most likely reason?',
    [`${HANDS}quiz.choice1`]: 'The program did not repeat enough times',
    [`${HANDS}quiz.choice2`]: 'AI is always bad at left hands',
    [`${HANDS}quiz.choice3`]: 'The training data had no pictures of left hands',
    [`${HANDS}quiz.explanation`]:
        'An AI finds how to tell things apart from its training data, so it easily gets wrong what the data does not have. Data that leans to one part, such as only right hands, is called biased.',

    [`${ACC}name`]: 'Work out the accuracy',
    [`${ACC}task`]:
        'Here are the records of 10 tries of the AI. The program now says that the accuracy is 100%.\nCount only the correct ones and print the right accuracy (%)',
    [`${ACC}step1`]:
        'Seikai has the correct answers and Yosoku the answers of the AI. The elements with the same index are one try. The program now adds 1 to kazu whether they match or not.',
    [`${ACC}step2`]:
        'Before kazu = kazu + 1 on line (06), add "もし Seikai[i] == Yosoku[i] ならば:" and indent kazu = kazu + 1 inside it.',
    [`${ACC}step3`]: 'Press ▶. Printing the accuracy, 70, completes the challenge.',
    [`${ACC}debug1`]: 'If it prints 100, check that kazu = kazu + 1 is inside もし (indented one more step).',
    [`${ACC}debug2`]: 'Use == to compare. A single = puts a value in.',
    [`${ACC}quiz.question`]:
        'There are 9 records of rock and 1 of paper. What about an AI that answers "rock" to everything?',
    [`${ACC}quiz.choice1`]: 'Its accuracy is 50%, so it is useless',
    [`${ACC}quiz.choice2`]: 'Its accuracy is 90%, but it cannot recognize paper',
    [`${ACC}quiz.choice3`]: 'Its accuracy is 90%, so it recognizes both well',
    [`${ACC}quiz.explanation`]:
        'It gets 9 of 10 right, so 90%. But it never gets paper right. Look not only at the accuracy but also at the data you tried and at what it got wrong.',

    [`${GROUP}name`]: 'The accuracy of the left hand',
    [`${GROUP}task`]:
        'The accuracy of all the records was 70%, but the right and the left hand may differ.\nCount only the records of the left hand and print their accuracy (%)',
    [`${GROUP}step1`]:
        'Te tells which hand was shown. The program now counts all the tries in kosu and the correct ones in kazu.',
    [`${GROUP}step2`]:
        'Before kosu = kosu + 1 on line (08), add "もし Te[i] == "左" ならば:" and indent all the lines of the loop inside it.',
    [`${GROUP}step3`]:
        'Press ▶. Printing the accuracy of the left hand, 40, completes the challenge. Change "左" (left) to "右" (right) to see the right hand.',
    [`${GROUP}debug1`]:
        'If it prints 20, check that kosu = kosu + 1 is also inside "もし Te[i] == "左" ならば:". Divide by the number of the tries with the left hand.',
    [`${GROUP}debug2`]: 'Put "もし Seikai[i] == Yosoku[i] ならば:" inside "もし Te[i] == "左" ならば:".',
    [`${GROUP}quiz.question`]:
        'The accuracy was 100% for the right hand and 40% for the left hand. What does this tell you?',
    [`${GROUP}quiz.choice1`]: 'The overall accuracy alone does not show that the AI is bad at left hands',
    [`${GROUP}quiz.choice2`]: 'The overall accuracy is 70%, so 70% of the left hands are right, too',
    [`${GROUP}quiz.choice3`]: 'The right hand is 100%, so anyone can rely on this AI',
    [`${GROUP}quiz.explanation`]:
        'The overall accuracy mixes the two hands. Comparing the accuracy of each group shows whether the AI is unfair to someone or something.',

    [`${TRAIN}name`]: 'Find the bias in the training data',
    [`${TRAIN}task`]:
        'Find out why the AI is bad at left hands from the pictures used for the training. The program now prints the total number of the pictures.\nPrint what percentage of them are left hands',
    [`${TRAIN}step1`]:
        'Te is the hand, Katachi the shape and Maisu the number of the pictures. The elements with the same index are one set: the first is 92 pictures of right hands with rock.',
    [`${TRAIN}step2`]:
        'Add hidari = 0 before the loop. In the loop, add "もし Te[i] == "左" ならば:" and add up the left hands inside it with hidari = hidari + Maisu[i].',
    [`${TRAIN}step3`]: 'Change the last line to 表示する(hidari / goukei * 100).',
    [`${TRAIN}step4`]: 'Press ▶. Printing the share of the left hand pictures, 10, completes the challenge.',
    [`${TRAIN}debug1`]:
        'If it prints 20, that is the number of the pictures. Divide it by goukei and multiply by 100.',
    [`${TRAIN}debug2`]: 'Keep goukei = goukei + Maisu[i] outside もし. The total includes the right hands.',
    [`${TRAIN}quiz.question`]: 'What should you do to raise the accuracy of the left hand?',
    [`${TRAIN}quiz.choice1`]: 'Delete the records of the left hand and work out the accuracy again',
    [`${TRAIN}quiz.choice2`]: 'Add more pictures of right hands and train again',
    [`${TRAIN}quiz.choice3`]: 'Add pictures of left hands, train again and check the accuracy of both hands',
    [`${TRAIN}quiz.explanation`]:
        '90% of the pictures were right hands. Add left hands to reduce the bias and train again. Then compare the accuracy of each group once more.',

    [`${CONF}name`]: 'No answer when it is not sure',
    [`${CONF}task`]:
        'Each answer of the AI has a confidence (0 to 1) that tells how sure it is.\nUse only the answers with a confidence of 0.8 or more, and print how many there are and their accuracy (%)',
    [`${CONF}step1`]:
        'Kakudo is the confidence of each try. The program now uses all 10 tries and prints 10 and the accuracy, 70.',
    [`${CONF}step2`]:
        'Before kosu = kosu + 1 on line (08), add "もし Kakudo[i] >= 0.8 ならば:" and indent all the lines of the loop inside it.',
    [`${CONF}step3`]:
        'Press ▶. Printing the number of the answers, 8, and the accuracy, 87.5, completes the challenge. Change 0.8 to other numbers and compare.',
    [`${CONF}debug1`]: '0.8 is included, so use >=, not >.',
    [`${CONF}debug2`]:
        'If the number stays 10, check that kosu = kosu + 1 is also inside "もし Kakudo[i] >= 0.8 ならば:".',
    [`${CONF}quiz.question`]:
        'With these records, what happens if you raise the confidence to use from 0.8 to 0.9 or more?',
    [`${CONF}quiz.choice1`]: 'Both the number of the answers and the accuracy go up',
    [`${CONF}quiz.choice2`]: 'The accuracy goes up, but the AI leaves more tries unanswered',
    [`${CONF}quiz.choice3`]: 'Nothing changes',
    [`${CONF}quiz.explanation`]:
        'With 0.9 or more the accuracy is 100%, but it answers only 5 of 10. People decide where to draw the line, thinking about whether a mistake or no answer is the bigger problem.',
};
