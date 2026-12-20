// The question of "生成AI に相談" in the Japanese tab (#1402), for the high school
// students practicing the 共通テスト用プログラム表記 of 情報I. The code in the editor goes
// in as it is, and the answer comes back in the standard form (docs/dncl/design.md 6 章;
// the DNCL-like form and line numbers are read too). Pure functions.
import { DNCL_BUILTIN_NAMES } from './dncl/ja-notation-table';
import { COPY_END, COPY_START, betweenCopyMarks } from './genai-prompt.js';

// The kinds of trouble of DNCL mode, in order (labels in PROBLEM_KINDS of genai-prompt.js).
const DNCL_TAB_KINDS = ['wrong-answer', 'error', 'how-write', 'how-think', 'exam-practice'];

// A student studying for the test asks for a problem to practice, not a fix (#2661). The AI
// cannot reproduce the test's own problems (Claude made a general example; Gemini named one
// the student cannot check), so it is asked for a new problem like it.
const EXAM_PRACTICE_KIND = 'exam-practice';

// How DNCL is written in Smalruby: the AI follows these. Each one is a whole program, so
// the unit test checks it turns into ordinary blocks (genai-dncl-prompt.test.js). They are
// in the standard form the editor shows (Issue #1754); the DNCL 風 answers are read too.
const SYNTAX_EXAMPLES = [
    { note: '代入（1 行に 2 つ書くときは「,」で区切る）', code: 'kosuu = 3\ngoukei = 0, heikin = 0' },
    { note: '配列（添字は 0 から。Data[0] が 3、最後は Data[2]）', code: 'Data = [3, 1, 2]\nData[0] = 5' },
    {
        note: '入力（コンソールで答えを受け取る。整数にするときは【整数を入力】）',
        code: 'namae = 【外部からの入力】\nn = 【整数を入力】',
    },
    {
        note: '割り算（/ は小数になる割り算、÷ と // は商の整数値で負の数は小さいほうへ丸める（-7 ÷ 2 は -4）、％ は余り。// はコメントではない）',
        code: 'a = 7 / 2\nb = 7 ÷ 2\nc = 7 // 2\nd = 7 ％ 2',
    },
    {
        note: 'もし〜ならば（中は字下げ。and / or / not が使える）',
        code: 'x = 1\nもし x > 0 and x < 10 ならば:\n    表示する("1けた")\nそうでなくもし x == 0 ならば:\n    表示する("0")\nそうでなければ:\n    表示する("ほか")',
    },
    { note: '〜の間繰り返す', code: 'x = 10\nx > 0 の間繰り返す:\n    x = x - 3' },
    {
        note: '増やしながら繰り返す（終わりの値も含む）',
        code: 'Data = [3, 1, 2]\ni を 0 から 要素数(Data) - 1 まで 1 ずつ増やしながら繰り返す:\n    表示する(Data[i])',
    },
    { note: '配列の最後に要素を追加する', code: 'Data = []\nData に 3 を追加する\n表示する(要素数(Data))' },
    { note: '減らしながら繰り返す', code: 'i を 10 から 1 まで 1 ずつ減らしながら繰り返す:\n    表示する(i)' },
    {
        note: '冒頭の説明文（問題文の約束。これを書くと添字は 1 から始まり、Data[1] が最初の要素になる）',
        code: '# すべての配列の添字は 1 から始まる。\nData = [3, 1, 2]\n表示する(Data[1])',
    },
    {
        note: '関数（値は「を返す」で返す）',
        code: '関数 nibai(x):\n    x * 2 を返す\n表示する(nibai(4))',
    },
];

// One example per built-in function of ja-notation-table.js (the test checks none is missing).
const BUILTIN_EXAMPLES = {
    表示する: {
        note: '表示する（コンソールに 1 行出す。いくつか並べるとつなげて表示）',
        code: 'ten = 80\n表示する(ten, "点")',
    },
    含む: {
        note: '文字列に含まれるか',
        code: 'namae = "さくら"\nもし 含む(namae, "く") ならば:\n    表示する("ある")',
    },
    要素数: { note: '配列の要素の数', code: 'Data = [3, 1, 2]\n表示する(要素数(Data))' },
    整数: { note: '整数にする（小さいほうの整数。整数(3.7) は 3、整数(-3.5) は -4）', code: '表示する(整数(3.7))' },
    文字列: { note: '文字列にする', code: '表示する(文字列(12) + "円")' },
    乱数: { note: '乱数（1 から 6 まで）', code: 'me = 乱数(1..6)' },
    四捨五入: { note: '四捨五入', code: '表示する(四捨五入(2.5))' },
    切り捨て: { note: '切り捨て', code: '表示する(切り捨て(2.5))' },
    切り上げ: { note: '切り上げ', code: '表示する(切り上げ(2.1))' },
    絶対値: { note: '絶対値', code: '表示する(絶対値(-5))' },
    平方根: { note: '平方根', code: '表示する(平方根(9))' },
    度数分布を表示する: {
        note: '度数分布（配列の値の度数分布をコンソールに描く。2 つめは階級の幅）',
        code: 'Kekka = [2, 3, 3, 5]\n度数分布を表示する(Kekka, 1)',
    },
    折れ線グラフを表示する: {
        note: '折れ線グラフ（配列の値を順に結んでコンソールに描く）',
        code: 'Kion = [12, 15, 14]\n折れ線グラフを表示する(Kion)',
    },
    棒グラフを表示する: {
        note: '棒グラフ（配列の値を順に並べてコンソールに描く）',
        code: 'Kion = [12, 15, 14]\n棒グラフを表示する(Kion)',
    },
};

const DNCL_COMMAND_EXAMPLES = [...SYNTAX_EXAMPLES, ...DNCL_BUILTIN_NAMES.map((name) => BUILTIN_EXAMPLES[name])];

const fence = (code) => `\`\`\`\n${(code || '').replace(/\s+$/, '')}\n\`\`\``;

// The examples as one program with a comment above each (the AI reads them as Japanese).
const examplesBlock = () =>
    fence(DNCL_COMMAND_EXAMPLES.map((example) => `# ${example.note}\n${example.code}`).join('\n\n'));

// The rules of the answer. `practice`: a new problem and its program instead of a fix.
const dnclRules = (practice) => [
    practice
        ? '「どんな問題がいいかな？」のような質問を返さず、すぐに練習問題とプログラムを出してください。'
        : '生徒は自分のプログラムを言葉で説明するのが苦手です。「どこを直したいかな？」のような質問を返さず、すぐに直したプログラムを出してください。',
    '答えのプログラムは、Python や Ruby ではなく、下の「書き方と使える命令の例」の共通テスト用プログラム表記の形で書いてください。情報関係基礎の DNCL（「←」の代入や「を表示する」）とは別のものです。行番号と ｜ ⎿ の罫線は書かずに、字下げで書いてください（書いてあっても読めます）。',
    '配列の添字は 0 から始まります（最初の要素は Data[0]）。プログラムの最初に「# すべての配列の添字は 1 から始まる。」のような冒頭の説明文があるときは、その約束どおりに書き、説明文は消さないでください。問題文が「添字は 1 から始まる」と言っていてプログラムに説明文が無いときは、冒頭にその 1 行を書けば、問題文と同じ添字で書けます。',
    '代入は「=」で書いてください。',
    '関数の引数には代入できません（引数を変える行はエラーになります）。引数の値を変えたいときは、「x = a」のようにほかの変数に写してから、その変数を変えてください。',
    '関数の引数の名前は小文字で始めてください。配列を受け取るときも「関数 goukei(data):」のように書きます（「関数 goukei(Data):」のように大文字で始めると動きません）。',
    'ブロックは字下げ（空白 4 つ）で表し、「もし 条件 ならば:」「そうでなければ:」「条件 の間繰り返す:」「i を 1 から 10 まで 1 ずつ増やしながら繰り返す:」「関数 名前(引数):」のように、始まりの行の終わりに「:」を書いてください。「を実行する」「を繰り返す」「と定義する」の行は書かないでください。',
    '「かつ」「または」「でない」ではなく、「and」「or」「not」を使ってください。',
    '繰り返しは「〜の間繰り返す」（前判定）と「〜ずつ増やしながら繰り返す」「〜ずつ減らしながら繰り返す」だけで書いてください。後判定の繰り返し（「繰り返し … を〜になるまで実行する」や Ruby の begin ... end while）は日本語では書けません。先に 1 回動かしたいときは、その 1 回をループの前に書いてから「〜の間繰り返す」にしてください。繰り返しを途中で抜ける文はありません（「繰り返しを抜ける」は書けません）。途中で終わらせたいときは、「〜の間繰り返す」の条件で終わるように書いてください。',
    ...(practice
        ? [
              '試験の問題をそのまま写したり、思い出して再現したりしないでください。生徒は本物の問題と同じかを確かめられません。生徒が書いた試験の問題と同じ考え方を練習できる、新しい練習問題を作ってください。',
              'コードの前に、練習問題（問題文）を書いてください。何を入力し、何を表示すればよいかがわかるように書いてください。',
              'プログラムは、そのまま動かせるように全部書いてください。スモウルビーはエディタのプログラムを丸ごと入れかえます。',
          ]
        : [
              '答えは、生徒のプログラムを、変えないところも含めて全部書いてください。スモウルビーはエディタのプログラムを丸ごと入れかえます。',
              'コードの前に、何を変えたかを「「もし x > 0 ならば:」の中に「表示する(x)」を足しました」のように、プログラムのことばで 1〜3 行で説明してください。',
          ]),
    'コメントは # で書いてください。// は整数の割り算なので、コメントには使えません。ただし、冒頭に「# 「//」から行の終わりまでは，処理の対象とならない。」があるプログラムでは // がコメントで、整数の割り算は ÷ で書きます。',
    '「表示する(…)」はコンソールに 1 行出し、「【外部からの入力】」はコンソールで答えを受け取ります（キャラクターのふきだしではありません）。',
    '命令は、今のプログラムにある書き方か、下の「書き方と使える命令の例」の書き方で書いてください。イベント（旗が押されたとき など）・動き・見た目（言う・コスチューム など）・音・調べる（聞いて待つ・答え など）・拡張機能の命令は使えません。表示は「表示する」、入力は「【外部からの入力】」で書いてください。',
    `${practice ? 'プログラム' : '直したプログラム'}は、「${COPY_START}」の行と「${COPY_END}」の行のあいだに、1 つの \`\`\` と \`\`\` で囲んで書いてください。印の外にはコードを書かないでください（生徒は印のあいだだけをコピーします）。`,
    practice
        ? 'コードの後に、確かめ方（動かすと何が表示されるはずか）を書いてください。'
        : 'コードの後に、動かして確かめることを 1 つだけ書いてください。',
    '高校生にわかる言葉で、短く答えてください。生徒の名前や学校名をたずねないでください。',
];

/**
 * The first prompt of the Japanese tab (#1402): the program in the editor as it is, the
 * answer in the standard form (indexes from 0 unless the sentence at the top says 1),
 * explained in the words of the program. Sounds, costumes and the other sprites are left
 * out: the Japanese has no commands for them. For practicing a problem like the exam
 * (#2661) it asks for a practice problem, its program and how to check it instead.
 * @param {object} params - parameters.
 * @param {?string} params.kindId - the id of the chosen kind of trouble.
 * @param {string} params.kindLabel - the chosen kind of trouble.
 * @param {string} params.text - the trouble in the student's own words.
 * @param {string} params.code - the DNCL in the editor.
 * @param {Array<string>} params.errors - the errors shown in the editor (on DNCL lines).
 * @param {?string} params.assignmentName - the classroom assignment, if any.
 * @returns {string} the prompt.
 */
const buildDnclTabPrompt = ({ kindId, kindLabel, text, code, errors, assignmentName }) => {
    const practice = kindId === EXAM_PRACTICE_KIND;
    const lines = [
        'あなたは高校生のプログラミング学習を手伝う先生です。',
        'スモウルビーの日本語タブで、大学入学共通テスト「情報I」の共通テスト用プログラム表記の形の日本語のプログラムを書いて練習している生徒から相談が来ました。スモウルビーは、この形のプログラムをそのまま動かせます。',
        '',
        '【守ってほしいこと】',
        ...dnclRules(practice).map((rule) => `・${rule}`),
        '',
        practice ? '【練習したいこと】' : '【困っていること】',
        `${kindLabel}：`,
        text.trim(),
    ];
    // A practice problem is a new program: the errors of the one in the editor would be asked to fix.
    if (!practice && errors && errors.length > 0) lines.push('', '【エディタに出ているエラー】', ...errors);
    if (assignmentName) lines.push('', '【課題】', assignmentName);
    lines.push('', '【書き方と使える命令の例】', examplesBlock());
    if (practice) {
        lines.push('', '【答えの形】', '1. 練習問題（問題文）', '2. プログラム（印のあいだに）', '3. 確かめ方');
        if (code && code.trim())
            lines.push('', '【いまのプログラム（参考。練習問題には使わなくてよい）】', fence(code));
        lines.push('', '練習問題と、それを解く共通テスト用プログラム表記のプログラムと、確かめ方をください。');
        return lines.join('\n');
    }
    lines.push('', '【直すプログラム（生徒がいま書いている日本語のプログラム）】');
    lines.push(code && code.trim() ? fence(code) : '（まだプログラムはありません）');
    lines.push('', '直したプログラムを、共通テスト用プログラム表記の形でください。');
    return lines.join('\n');
};

// A line that only DNCL (not prose) would have, for an answer pasted without a code fence.
const DNCL_LINE =
    /(を実行する|を繰り返す|と定義する|ならば\s*[:：]?|の間\s*[:：]?|繰り返す\s*[:：]|を返す|表示する\(|←)\s*$/m;

/**
 * Take the DNCL out of a pasted answer: the fenced code between the copy markers, else
 * the last fenced code (of any language name: the AI may call it dncl, text or python),
 * else the text between the markers, else the text itself when it looks like DNCL.
 * @param {string} answer - the pasted answer.
 * @returns {?string} the DNCL, or null when none is found.
 */
const extractDncl = (answer) => {
    if (!answer) return null;
    const { text, marked } = betweenCopyMarks(answer);
    const blocks = [...text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)];
    if (blocks.length > 0) return `${blocks[blocks.length - 1][1].replace(/\s+$/, '')}\n`;
    const plain = text.replace(/^\s*\n/, '').replace(/\s+$/, '');
    if (plain && (marked || DNCL_LINE.test(plain))) return `${plain}\n`;
    return null;
};

/**
 * The follow-up prompt when the DNCL answer could not be turned into blocks.
 * @param {object} params - parameters.
 * @param {string} params.code - the DNCL that failed.
 * @param {Array<string>} params.problems - what went wrong (lines are DNCL lines).
 * @returns {string} the prompt.
 */
const buildDnclRewritePrompt = ({ code, problems }) =>
    [
        'さっきのプログラムは、スモウルビーで動かせない書き方がありました。',
        '',
        '【動かせなかったところ】',
        ...problems.map((problem) => `・${problem}`),
        '',
        '【さっきのプログラム】',
        fence(code),
        '',
        '最初に送った「書き方と使える命令の例」の共通テスト用プログラム表記の書き方で、プログラムを全部書き直してください。配列の添字は、冒頭の説明文が無ければ 0 から始まります。',
        `コードの前に「${COPY_START}」、後に「${COPY_END}」の行を書き、コードは \`\`\` と \`\`\` で囲んでください。`,
    ].join('\n');

export {
    DNCL_COMMAND_EXAMPLES,
    DNCL_TAB_KINDS,
    EXAM_PRACTICE_KIND,
    buildDnclRewritePrompt,
    buildDnclTabPrompt,
    extractDncl,
};
