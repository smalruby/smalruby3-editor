/**
 * 課題の文に書いていないことを求めずに、自然な作り方を通すこと（#5922）を、本物の VM で確かめる: 始めに変数を 0 にしておく・
 * 先にあいさつを言う・スクリプトを分ける など。通すために条件をゆるめた所で、まちがいを新しく通さないことも確かめる。
 */
import { findChallenge } from '../../../../src/lib/lessons/courses';
import { prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const DONE = null;
const SM = '$シマラビのメッセージ';
const FLAG = 'when_flag_clicked do\n';
const ASK = '  ask("メッセージを入力")\n';
const SEND = '  broadcast("シマラビのメッセージ")\n';
const SET = `  ${SM} = answer\n`;
const ZERO = `  ${SM} = 0\n`;
const HELLO = '  say("こんにちは")\n';

// 旗を押して、順に答える
const type =
    (texts, wait = 100) =>
    async (ctx) => {
        ctx.vm.greenFlag();
        await sleep(50);
        for (const text of texts) {
            await ctx.answer(text);
            await sleep(wait);
        }
    };
const chatLoop = (before, body) => `${FLAG}${before}  loop do\n${body}  end\nend\n`;
// 「ずっと」の中で聞き、答えを変数に入れる前に、送る（言う）。1 つ前の答えが届く
const tooEarly = (step) => chatLoop('', `  ${ASK}  ${step}  ${SET}`);
const receive = `when_receive("シマラビのメッセージ") do\n  say(${SM}, 3)\nend\n`;
const local = (code) => ({ code, sprites: { Shimacat: receive } });
const group = (before, name = '$なまえ = answer') =>
    `${FLAG}${before}  ask("名前は？")\n  ${name}\n${ASK}  loop do\n    $メッセージ = $なまえ + "：" + answer\n` +
    '    broadcast("メッセージ")\n    ask($メッセージ)\n  end\nend\n';

const clickWith = (numbers, answer) => async (ctx) => {
    ctx.randoms(numbers);
    for (let i = 0; i < numbers.length; i += 1) {
        await ctx.click();
        if (answer) await ctx.answer(answer);
        await sleep(100);
    }
};
const lot = (before, set = '  $くじ = rand(1..3)\n', test = '$くじ == 1') =>
    `when_clicked do\n${before}${set}  if ${test}\n    say("大吉")\n  else\n    say("小吉")\n  end\nend\n`;
const hand = (before, set = '  $手 = rand(0..2)\n', test = 'answer == $手') =>
    `when_clicked do\n${before}  ask("0:グー 1:チョキ 2:パー")\n${set}  if ${test}\n    say("あいこ")\n  else\n` +
    '    say("勝負あり")\n  end\nend\n';

const waitTimer = async (ctx) => {
    ctx.vm.greenFlag();
    await sleep(100);
    ctx.skipSeconds(11);
    await sleep(100);
};
const timer = (before, say = '  say("10秒たったよ")\n', reset = '  timer.reset\n') =>
    `${FLAG}${before}${reset}  wait until timer.value > 10\n${say}end\n`;

const touchMouse = async (ctx) => {
    ctx.vm.greenFlag();
    await sleep(200);
    ctx.touch(true);
    await sleep(300);
};
const script = (body) => `${FLAG}  loop do\n${body}  end\nend\n`;
const when = (test, say) => script(`    if ${test}\n      say("${say}")\n    end\n`);
const TOUCHING = 'touching?("_mouse_")';
const BOTH = 'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」と言う';

const clickScript = async ({ vm, cat }) => {
    vm.runtime.toggleScript(cat.blocks.getScripts()[0], { target: cat, stackClick: true });
    await sleep(100);
};

const CHAT = `  ${ASK}    loop do\n    ${SET}    ${SEND}      ask(${SM})\n    end\n`;
const WARN = '  say("合言葉がちがいます", 0.1)\n';
const PASSWORD = '  ask("合言葉は？")\n';
const isWord = (body) => `  if answer == "もみじ"\n${body}  end\n`;
// ちがう合言葉と、正しい合言葉（とメッセージ）を試す
const tryBoth = async (ctx) => {
    await type(['さくら'], 400)(ctx);
    await type(['もみじ', 'やあ'], 300)(ctx);
};
const OTHERWISE = 'ちがえば「合言葉がちがいます」と言う';

// [チャレンジ, 場面, 印の付く言葉（DONE =「できた！」）, プログラム, 動かし方]
const SCENES = [
    // 1 始めに変数を 0 か空にしてから、聞く
    ['chat-l1-sequence', '始めに 0 にする', DONE, `${FLAG}${ZERO}${ASK}${SET}  say(${SM}, 2)\nend\n`, type(['やあ'])],
    [
        'chat-l1-sequence',
        '始めに空にして、「こんにちは」と言う',
        DONE,
        `${FLAG}  ${SM} = ""\n${HELLO}${ASK}${SET}  say(${SM}, 2)\nend\n`,
        type(['やあ']),
    ],
    [
        'chat-l1-sequence',
        '始めに 0 にしただけで、答えを入れ忘れ',
        '入力した文字を変数「シマラビのメッセージ」に入れて',
        `${FLAG}${ZERO}${ASK}  say(${SM}, 2)\nend\n`,
        type(['やあ']),
    ],
    [
        'chat-l1-sequence',
        '聞く前に (答え) を入れている（くり返しの 2 回めでは、前の答えが入る）',
        '入力した文字を変数「シマラビのメッセージ」に入れて',
        `${FLAG}  3.times do\n  ${SET}  ${ASK}    say(${SM}, 0.1)\n  end\nend\n`,
        type(['やあ', 'やあ', 'やあ'], 300),
    ],
    [
        'chat-l1-sequence',
        '先に「こんにちは」と言っただけで、変数を言い忘れ',
        'その変数を 2 秒言う',
        `${FLAG}${HELLO}${ASK}${SET}end\n`,
        type(['やあ']),
    ],
    [
        'chat-l1-sequence',
        '変数に入れる前に (答え) を言い、そのあとは別のことを言う（同じ言葉で 2 回）',
        'その変数を 2 秒言う',
        `${FLAG}${ASK}  say(answer)\n${SET}  say("おわり")\nend\n`,
        async (ctx) => {
            await type(['やあ'])(ctx);
            await type(['やあ'])(ctx);
        },
    ],
    [
        'chat-l1-sequence',
        'くり返しの中で、変数に入れる前に言う（同じ言葉で 2 回）',
        'その変数を 2 秒言う',
        tooEarly(`  say(${SM}, 0.1)\n`),
        type(['やあ', 'やあ'], 300),
    ],
    [
        'chat-l1-repeat',
        '始めに 0 にする',
        DONE,
        chatLoop(`${ZERO}${ASK}`, `  ${SET}    ask(${SM})\n`),
        type(['あ', 'い']),
    ],
    [
        'chat-l1-repeat',
        '始めの「聞いて待つ」を忘れた',
        '変数「シマラビのメッセージ」を (答え) にして',
        chatLoop('', `  ${SET}    ask(${SM})\n`),
        type(['あ', 'い', 'う']),
    ],
    [
        'chat-l3-local-message',
        '始めに 0 にする',
        DONE,
        local(`${FLAG}${ZERO}${ASK}${SET}${SEND}end\n`),
        type(['やあ']),
    ],
    [
        'chat-l3-local-message',
        '始めに 0 にして、入れる前に送る',
        'メッセージ「シマラビのメッセージ」を送る',
        local(`${FLAG}${ZERO}${ASK}${SEND}${SET}end\n`),
        type(['やあ']),
    ],
    [
        'chat-l3-local-message',
        'くり返しの中で、入れる前に送る',
        'メッセージ「シマラビのメッセージ」を送る',
        local(tooEarly(SEND)),
        type(['あ', 'い']),
    ],
    ['chat-l4-send-once', '始めに 0 にする', DONE, `${FLAG}${ZERO}${ASK}${SET}${SEND}end\n`, type(['やあ'])],
    [
        'chat-l4-send-once',
        '聞く前に送り、入れたあとは別のメッセージを送る',
        'メッセージ「シマラビのメッセージ」を送る',
        `${FLAG}${ZERO}${SEND}${ASK}${SET}  broadcast("べつ")\nend\n`,
        type(['やあ']),
    ],
    [
        'chat-l4-send-once',
        'くり返しの中で、入れる前に送る',
        'メッセージ「シマラビのメッセージ」を送る',
        tooEarly(SEND),
        type(['あ', 'い']),
    ],
    ['chat-l4-group', '始めに名前を空にする', DONE, group('  $なまえ = ""\n'), type(['たろう', 'やあ'])],
    [
        'chat-l4-group',
        '始めに名前を空にして、答えを入れ忘れ',
        '「名前は？」と聞いて変数「なまえ」に入れ',
        group('  $なまえ = ""\n', '$なまえ = "たろ"'),
        type(['たろう', 'やあ']),
    ],

    // 2 先に言う・乱数の前に変数を入れておく
    ['chat-l2-timer', '先に「はじめるよ」と言う', DONE, timer('  say("はじめるよ")\n'), waitTimer],
    [
        'chat-l2-timer',
        '先に「10秒たったよ」と言い、待ったあとは別のことを言う',
        '「10秒たったよ」と言う',
        timer('  say("10秒たったよ")\n', '  say("おわり")\n'),
        waitTimer,
    ],
    [
        'chat-l2-timer',
        '先に「はじめるよ」と言い、待ったあとに言い忘れ',
        '「10秒たったよ」と言う',
        timer('  say("はじめるよ")\n', ''),
        waitTimer,
    ],
    ['chat-l2-omikuji', '始めに 0 にする', DONE, lot('  $くじ = 0\n'), clickWith([1, 2])],
    [
        'chat-l2-omikuji',
        '始めに 0 にして、乱数を変数に入れ忘れ',
        '1 から 3 の乱数を変数「くじ」に入れて',
        lot('  $くじ = 0\n', '', 'rand(1..3) == 1'),
        clickWith([1, 2]),
    ],
    ['chat-l2-janken', '始めに 0 にする', DONE, hand('  $手 = 0\n'), clickWith([0, 1], '0')],
    [
        'chat-l2-janken',
        '始めに 0 にして、乱数を変数に入れ忘れ',
        'コンピューターの手を 0 から 2 の乱数で決めて変数「手」に入れ',
        hand('  $手 = 0\n', '', 'answer == rand(0..2)'),
        clickWith([0, 1], '0'),
    ],

    // 3 「ネコを押したら」は、押して始まればできている
    [
        'blocks-l1-broadcast',
        '「押されたとき」だけを置いて押した',
        'ペンギンが「やあ！」と言う',
        'when_clicked do\nend\n',
        (ctx) => ctx.click(),
    ],

    // 4 旗のスクリプトを 2 本に分ける
    [
        'blocks-l1-if',
        'スクリプトを 2 本に分ける',
        DONE,
        `${when(TOUCHING, 'くすぐったい！')}\n${when(`!${TOUCHING}`, 'さわってみて')}`,
        touchMouse,
    ],
    [
        'blocks-l1-if',
        '2 本とも、さわったときに言う',
        BOTH,
        `${when(TOUCHING, 'くすぐったい！')}\n${when(TOUCHING, 'さわってみて')}`,
        touchMouse,
    ],
    [
        'blocks-l1-if',
        'もう 1 本は、さわっているかを見ずにいつも言う',
        BOTH,
        `${when(TOUCHING, 'くすぐったい！')}\n${script('    say("さわってみて")\n')}`,
        touchMouse,
    ],
    [
        'blocks-l1-if',
        'もう 1 本は、「言う」が「もし」の外にある',
        BOTH,
        `${when(TOUCHING, 'くすぐったい！')}\n${script(`    if ${TOUCHING}\n    end\n    say("さわってみて")\n`)}`,
        touchMouse,
    ],
    [
        'blocks-l1-if',
        'もう 1 本は、「もし」の外で、少し待ってからいつも言う',
        BOTH,
        `${when(TOUCHING, 'くすぐったい！')}\n` +
            script(`    if ${TOUCHING}\n    end\n    sleep(0.2)\n    say("さわってみて")\n`),
        touchMouse,
    ],
    [
        'blocks-l1-if',
        '2 本とも同じ言葉を言う',
        BOTH,
        `${when(TOUCHING, 'くすぐったい！')}\n${when(`!${TOUCHING}`, 'くすぐったい！')}`,
        touchMouse,
    ],

    // 5 左回りの「15 度回す」
    ['blocks-l0-snap', '左回りで作る', DONE, 'move(10)\nturn_left(15)\n', clickScript],

    // 6 「もし」1 つ
    [
        'chat-l5-password',
        '「もし」1 つで、チャットの下に注意を置く',
        DONE,
        `${FLAG}${PASSWORD}${isWord(CHAT)}${WARN}end\n`,
        tryBoth,
    ],
    [
        'chat-l5-password',
        '「もし」1 つで、ちがえば注意して止める',
        DONE,
        `${FLAG}${PASSWORD}  if !(answer == "もみじ")\n  ${WARN}    stop("this script")\n  end\n` +
            `${ASK}  loop do\n  ${SET}  ${SEND}    ask(${SM})\n  end\nend\n`,
        tryBoth,
    ],
    [
        'chat-l5-password',
        '「もし」1 つで、ちがえば注意して「すべてを止める」',
        DONE,
        `${FLAG}${PASSWORD}  if !(answer == "もみじ")\n  ${WARN}    stop("all")\n  end\n` +
            `${ASK}  loop do\n  ${SET}  ${SEND}    ask(${SM})\n  end\nend\n`,
        tryBoth,
    ],
    [
        'chat-l5-password',
        '「もし」1 つで注意するが、ちがってもチャットを始める',
        OTHERWISE,
        `${FLAG}${PASSWORD}  if !(answer == "もみじ")\n  ${WARN}  end\n` +
            `${ASK}  loop do\n  ${SET}  ${SEND}    ask(${SM})\n  end\nend\n`,
        tryBoth,
    ],
    [
        'chat-l5-password',
        '確かめる前に、いつも注意する',
        OTHERWISE,
        `${FLAG}${PASSWORD}${WARN}${isWord(CHAT)}end\n`,
        tryBoth,
    ],
    [
        'chat-l5-password',
        '「もし」1 つの下に注意があるが、チャットがくり返さないので、正しくても注意する',
        OTHERWISE,
        `${FLAG}${PASSWORD}${isWord(`  ${ASK}  ${SET}  ${SEND}`)}${WARN}end\n`,
        tryBoth,
    ],
];

describe('natural programs that the task does not forbid, on a real VM (#5922)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test.each(SCENES)(
        '%s: %s',
        async (id, scene, want, code, play) => {
            const { ctx } = await prepareRun(id, 'ja', code);
            vm = ctx.vm;
            await play(ctx);
            if (want === DONE) {
                expect(await until(ctx.isSatisfied, 3000)).toBe(true);
                return;
            }
            await sleep(100);
            const done = ctx.doneWords();
            const words = findChallenge(id).challenge.taskParts.map((part) => part.words.ja);
            expect(words.find((word) => !done.includes(word))).toBe(want);
            expect(ctx.isSatisfied()).toBe(false);
        },
        20000,
    );
});
