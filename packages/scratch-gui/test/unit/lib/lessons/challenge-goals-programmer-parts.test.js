/**
 * コース「きょうからプログラマー」の課題の文の言葉と条件（taskParts・#5860）を、本物の VM で確かめる: 生徒がよくする
 * まちがいで印が付く言葉と、作り方のちがう正しい作品の「できた！」。答えのプログラムは
 * challenge-goals-per-locale-blocks.test.js、細かい場面は challenge-task-parts-programmer.test.js（VM を動かさない見立て）。
 */
import { findChallenge } from '../../../../src/lib/lessons/courses';
import { OPERATIONS } from '../../../helpers/lesson-goal-operations';
import { costume, insert, prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const DONE = null;
const flag = async ({ vm }) => {
    vm.greenFlag();
    await sleep(600);
};
const click = async (ctx) => {
    await ctx.click();
    await sleep(100);
};
const clickScript = async ({ vm, cat }) => {
    const top = cat.blocks.getScripts()[0];
    vm.runtime.toggleScript(top, { target: cat, stackClick: true });
    await sleep(100);
};
const key = (name) => async (ctx) => {
    await ctx.press(name);
    await sleep(100);
};
const askName = async (ctx) => {
    await ctx.click();
    await ctx.answer('たろう');
    await sleep(200);
};
const answers =
    (...texts) =>
    async (ctx) => {
        for (const text of texts) {
            await ctx.click();
            await ctx.answer(text);
            await sleep(50);
        }
    };
const operate = (id) => (ctx) => OPERATIONS[id](ctx);
const touchMouse1 = (always) => async (ctx) => {
    ctx.cat.isTouchingObject = (object) => always && object === 'Mouse1';
    await flag(ctx);
};
const addCostume = ({ vm, cat }) => {
    cat.addCostume({ ...costume('costume2'), asset: null, skinId: null });
    vm.runtime.emitProjectChanged();
};

const turnAndGo = (degrees, to = '_random_') =>
    `when_flag_clicked do\n  turn_right(${degrees})\n  go_to("${to}")\nend\n`;
const upDown = (up, down) =>
    `when_key_pressed("up arrow") do\n  self.y += ${up}\nend\n\nwhen_key_pressed("down arrow") do\n  self.y += ${down}\nend\n`;
const switches = (names) => names.map((name) => `  switch_backdrop("${name}")\n`).join('');
const SIX = ['Canyon', 'Arctic', 'Canyon', 'Arctic', 'Canyon', 'Arctic'];
const forever = (body, hat = 'when_flag_clicked') => `${hat} do\n  loop do\n${body}  end\nend\n`;
const CHASE = '    point_towards("_mouse_")\n    move(10)\n';
const CAT = (say = 'say("つかまえた！")', towards = 'Mouse1') =>
    forever(`    point_towards("${towards}")\n    move(10)\n    if touching?("Mouse1")\n      ${say}\n    end\n`);
const GO_TO_MOUSE = '    go_to("_mouse_")\n';
const catchWith = (mouse, cat = CAT()) => ({ code: cat, sprites: { Mouse1: mouse } });
// 「言う」が「もし」の口の外にある
const CAT_SAYS_ALWAYS = forever(
    '    point_towards("Mouse1")\n    move(10)\n    if touching?("Mouse1")\n    end\n    say("つかまえた！")\n',
);
const CAT_ONLY_TURNS = forever(
    '    point_towards("Mouse1")\n    if touching?("Mouse1")\n      say("つかまえた！")\n    end\n',
);
const HELLO = 'when_clicked do\n  broadcast("あいさつ")\nend\n';
const greet = (say, name = 'あいさつ') => `when_receive("${name}") do\n  ${say}\nend\n`;
const quiz = (hat) =>
    `${hat} do\n  ask("4+3=?")\n  if answer == 7\n    say("正解です")\n  else\n    say("ちがいます")\n  end\nend\n`;
const count = (name, hat = 'when_clicked') => `${hat} do\n  $${name} += 1\n  say($${name})\nend\n`;

// [チャレンジ, 場面, 印の付く言葉（DONE =「できた！」）, プログラム, 動かし方, prepareRun の指定]
const SCENES = [
    ['blocks-l0-snap', '答え', DONE, 'move(10)\nturn_right(15)\n', clickScript],
    ['blocks-l0-snap', '「15 度回す」を置き忘れ', '「15 度回す」', 'move(10)\n', clickScript],
    ['blocks-l0-flag', '答え', DONE, 'when_flag_clicked do\n  move(10)\n  turn_right(15)\nend\n', flag],
    ['blocks-l0-flag', 'くっついていない', 'いちばん上にくっつけて', 'when_flag_clicked do\nend\n', flag],
    [
        'blocks-l0-flag',
        '旗でなくスクリプトを押した',
        '緑の旗（ステージの左上の旗）を押そう',
        'when_flag_clicked do\n  move(10)\nend\n',
        clickScript,
    ],
    ['blocks-l0-change-number', '答え', DONE, turnAndGo(90), flag],
    ['blocks-l0-change-number', '100 に変えた', '「15」を「90」に変えて', turnAndGo(100), flag],
    ['blocks-l0-change-number', '▼ を変え忘れ', '「どこかの場所」をえらぼう', turnAndGo(90, '_mouse_'), flag],
    ['blocks-l0-change-number', '旗でなくスクリプトを押した', '緑の旗を押そう', turnAndGo(90), clickScript],

    [
        'blocks-l1-key-sound',
        '別のキーにした',
        'スペースキーを押したら',
        'when_key_pressed("a") do\n  play_until_done("ニャー")\nend\n',
        key('a'),
    ],
    ['blocks-l1-key-sound', '音がはなれている', '「ニャー」と鳴く', 'when_key_pressed("space") do\nend\n', key(' ')],
    [
        'blocks-l1-arrow-move',
        '下が +10 のまま',
        '下向き矢印キーで下へ',
        upDown(10, 10),
        operate('blocks-l1-arrow-move'),
    ],
    ['blocks-l1-arrow-move', '下を試していない', '下向き矢印キーで下へ', upDown(10, -10), key('ArrowUp')],
    [
        'blocks-l1-click-say',
        'コスチュームを足し忘れ',
        '好きなコスチュームを足して',
        'when_clicked do\n  say("やあ")\n  next_costume\nend\n',
        click,
    ],

    [
        'blocks-l1-repeat',
        'くり返しを使わず 6 つ並べた',
        DONE,
        `when_key_pressed("1") do\n${switches(SIX)}end\n`,
        key('1'),
    ],
    [
        'blocks-l1-repeat',
        'Canyon だけ',
        '「Arctic」という名前の背景',
        `when_key_pressed("1") do\n${switches(Array(6).fill('Canyon'))}end\n`,
        key('1'),
    ],
    [
        'blocks-l1-repeat',
        '1 回だけ',
        '3 回かわる',
        `when_key_pressed("1") do\n${switches(['Canyon', 'Arctic'])}end\n`,
        key('1'),
    ],

    [
        'blocks-l2-chase',
        '「ずっと」を忘れ、旗を 12 回押した',
        'ずっと追いかける',
        'when_flag_clicked do\n  point_towards("_mouse_")\n  move(10)\nend\n',
        async (ctx) => {
            for (let i = 0; i < 12; i += 1) {
                ctx.vm.greenFlag();
                await sleep(50);
            }
        },
    ],
    ['blocks-l2-chase', '「へ行く」を使った', 'ネコがマウスのポインターを', forever(GO_TO_MOUSE), flag],
    [
        'blocks-l1-if',
        'ネコを押して始めた・「2 秒言う」',
        DONE,
        forever(
            '    if touching?("_mouse_")\n      say("くすぐったい！", 0.1)\n    else\n      say("さわってみて", 0.1)\n    end\n',
            'when_clicked',
        ),
        async (ctx) => {
            await click(ctx);
            ctx.touch(true);
            await sleep(400);
        },
    ],
    [
        'blocks-l1-if',
        'さわったほうを試し忘れ',
        'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」と言う',
        null,
        flag,
    ],
    [
        'blocks-l1-ask-answer',
        '「答え」を文字で書いた',
        '答えた名前',
        'when_clicked do\n  timer.reset\n  ask("なまえは？")\n  say(timer.value + "秒")\n  say("答え")\nend\n',
        askName,
    ],
    [
        'blocks-l1-ask-answer',
        '秒数を言い忘れ',
        '答えるまでにかかった秒数を言う',
        'when_clicked do\n  timer.reset\n  ask("なまえは？")\n  say(answer)\nend\n',
        askName,
    ],
    [
        'blocks-l1-ask-answer',
        '名前と秒数を 1 つの「言う」でつないだ',
        DONE,
        'when_clicked do\n  timer.reset\n  ask("なまえは？")\n  say(answer + "は" + timer.value)\nend\n',
        askName,
    ],
    [
        'blocks-l1-quiz',
        '旗で始めた',
        'ネコを押したら',
        quiz('when_flag_clicked'),
        async (ctx) => {
            for (const text of ['7', '5']) {
                ctx.vm.greenFlag();
                await ctx.answer(text);
            }
            await sleep(100);
        },
    ],
    ['blocks-l1-quiz', '「言う」（秒なし）で作った', DONE, quiz('when_clicked'), answers('7', '5')],

    [
        'blocks-l1-count',
        '変数を「かず」と名づけた',
        DONE,
        count('かず'),
        async (ctx) => {
            for (let i = 0; i < 3; i += 1) await click(ctx);
        },
    ],
    [
        'blocks-l1-count',
        'まだ 2 回',
        '3 回押してみよう',
        count('回数'),
        async (ctx) => {
            await click(ctx);
            await click(ctx);
        },
    ],
    [
        'blocks-l1-count',
        '旗で数えた',
        'ネコを押した回数を数えて',
        count('回数', 'when_flag_clicked'),
        async (ctx) => {
            for (let i = 0; i < 3; i += 1) {
                ctx.vm.greenFlag();
                await sleep(100);
            }
        },
    ],

    ['blocks-l1-broadcast', 'ペンギンを足し忘れ', 'ペンギンを足して', HELLO, click, { withoutAddedSprites: true }],
    [
        'blocks-l1-broadcast',
        '「言う」（秒なし）で作った',
        DONE,
        { code: HELLO, sprites: { Penguin: greet('say("やあ！")') } },
        click,
    ],
    [
        'blocks-l1-broadcast',
        'メッセージの名前がちがう',
        'ペンギンが「やあ！」と言う',
        { code: HELLO, sprites: { Penguin: greet('say("やあ！")', 'べつ') } },
        click,
    ],
    [
        'blocks-l1-broadcast',
        'ペンギンのプログラムをネコに書いた',
        'ペンギンが「やあ！」と言う',
        `${HELLO}\n${greet('say("やあ！")')}`,
        click,
    ],

    ['blocks-l3-catch', 'ネズミを足し忘れ', 'ネズミを足して', forever(CHASE), flag, { withoutAddedSprites: true }],
    [
        'blocks-l3-catch',
        'ネズミの「ずっと」を忘れ',
        'ネズミがマウスのポインターについていく',
        catchWith('when_flag_clicked do\n  go_to("_mouse_")\nend\n'),
        touchMouse1(true),
    ],
    [
        'blocks-l3-catch',
        'ネズミのプログラムをネコに書いた',
        'ネズミがマウスのポインターについていく',
        `${forever(GO_TO_MOUSE)}\n${CAT()}`,
        touchMouse1(true),
    ],
    [
        'blocks-l3-catch',
        'ネコがマウスのポインターを向く',
        'ネコはネズミを追いかけて',
        catchWith(forever(GO_TO_MOUSE), CAT('say("つかまえた！")', '_mouse_')),
        touchMouse1(true),
    ],
    [
        'blocks-l3-catch',
        'まだつかまえていない',
        'つかまえたら「つかまえた！」と言う',
        catchWith(forever(GO_TO_MOUSE)),
        touchMouse1(false),
    ],
    [
        'blocks-l3-catch',
        '「言う」が「もし」の外にあり、つかまえなくても言う',
        'つかまえたら「つかまえた！」と言う',
        catchWith(forever(GO_TO_MOUSE), CAT_SAYS_ALWAYS),
        touchMouse1(false),
    ],
    [
        'blocks-l3-catch',
        'ネコは向くだけで、「10 歩動かす」はネズミにだけある',
        'ネコはネズミを追いかけて',
        catchWith(forever(CHASE), CAT_ONLY_TURNS),
        touchMouse1(true),
    ],
    [
        'blocks-l3-catch',
        'ネズミを「向ける」と「動かす」、ネコを「2 秒言う」で作った',
        DONE,
        catchWith(forever(CHASE), CAT('say("つかまえた！", 0.1)')),
        touchMouse1(true),
    ],
    [
        'blocks-l3-catch',
        'ネズミを「x座標を (マウスのx座標) にする」で作った',
        DONE,
        catchWith(forever('    self.x = Mouse.x\n    self.y = Mouse.y\n')),
        touchMouse1(true),
    ],

    [
        'blocks-l1-message-list',
        'リストを「とーく」と名づけた',
        DONE,
        'when_clicked do\n  ask("メッセージは？")\n  $とーく.push(answer)\nend\n',
        answers('a', 'b', 'c'),
    ],
    [
        'blocks-l1-message-list',
        '前にためたものが残っている（読みこんだ作品・まちがえてためた文字）',
        DONE,
        'when_clicked do\n  ask("メッセージは？")\n  $トーク.push(answer)\nend\n',
        async (ctx) => {
            Object.values(ctx.stage.variables).find(({ type }) => type === 'list').value = ['答え', '先週の'];
            await answers('a', 'b', 'c')(ctx);
        },
    ],
    [
        'blocks-l1-message-list',
        'まだ 1 つ',
        '3 つためてみよう',
        'when_clicked do\n  ask("メッセージは？")\n  $トーク.push(answer)\nend\n',
        answers('a'),
    ],
];

describe('the phrases of the course "kyou-kara-programmer" on a real VM', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    const cases = SCENES.map(([id, scene, want, code, play, options = {}]) => [id, scene, want, code, play, options]);

    test.each(cases)(
        '%s: %s',
        async (id, scene, want, code, play, options) => {
            const { ctx } = await prepareRun(id, 'ja', code, options);
            vm = ctx.vm;
            await play(ctx);
            if (want === DONE) {
                expect(await until(ctx.isSatisfied, 3000)).toBe(true);
                return;
            }
            const done = ctx.doneWords();
            const words = findChallenge(id).challenge.taskParts.map((part) => part.words.ja);
            expect(words.find((word) => !done.includes(word))).toBe(want);
            expect(ctx.isSatisfied()).toBe(false);
        },
        20000,
    );

    test('blocks-l1-repeat: the program may be in the cat (the text does not say "stage")', async () => {
        const { ctx } = await prepareRun('blocks-l1-repeat', 'ja', '');
        vm = ctx.vm;
        await insert(vm, ctx.cat, `when_key_pressed("1") do\n${switches(SIX)}end\n`);
        await ctx.press('1');
        expect(await until(ctx.isSatisfied, 3000)).toBe(true);
    }, 20000);

    test.each(['blocks-l1-click-say', 'blocks-l2-chase', 'blocks-l3-catch'])(
        '%s: a saved project goes on after it is loaded',
        async (id) => {
            const { ctx } = await prepareRun(id, 'ja');
            vm = ctx.vm;
            if (id === 'blocks-l1-click-say') addCostume(ctx);
            await sleep(100);
            await vm.loadProject(vm.toJSON());
            await sleep(100);
            const cat = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === 'Sprite1');
            expect(cat.id).not.toBe(ctx.cat.id);
            cat.isTouchingObject = (object) => object === 'Mouse1';
            vm.greenFlag();
            vm.runtime.startHats('event_whenthisspriteclicked', null, cat);
            expect(await until(ctx.isSatisfied, 5000)).toBe(true);
        },
        20000,
    );
});
