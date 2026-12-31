/**
 * コース「チャットをつくろう」の課題の文の言葉と条件（taskParts・#5862）を、本物の VM で確かめる: 生徒がよくする
 * まちがいで印が付く言葉と、作り方のちがう正しい作品の「できた！」。答えのプログラムは
 * challenge-goals-per-locale-chat.test.js、細かい場面は challenge-task-parts-chat.test.js（VM を動かさない見立て）。
 */
import { findChallenge, localizeCode } from '../../../../src/lib/lessons/courses';
import { ROLES, challengeForRole, swapRoleText } from '../../../../src/lib/lessons/role-swap';
import { LOCALES, insert, prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const DONE = null;
const SM = '$シマラビのメッセージ';
const FLAG = 'when_flag_clicked do\n';
const ASK = '  ask("メッセージを入力")\n';
const SEND = 'broadcast("シマラビのメッセージ")';
const REPEAT = '「シマラビのメッセージを (答え) にする」と「送る」を「ずっと」の中に入れ';
const NG = '送らずに「その言葉は送れません」と言おう';

// 旗を押して、順に答える。wait = 答えたあとに待つ時間（「2 秒言う」のあとにまた聞くとき）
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
const chat = ({ value = 'answer', ask = SM, name = SM, send = '' } = {}) =>
    `${FLAG}${ASK}  loop do\n    ${name} = ${value}\n${send}    ask(${ask})\n  end\nend\n`;
const untilEnd = ({ end = 'おわり', inside = '    say(answer, 0.1)\n', bye = '  say("またね")\n' } = {}) =>
    `${FLAG}${ASK}  until answer == "${end}"\n${inside}  ${ASK}  end\n${bye}end\n`;
const ngWord = (yes, no) =>
    `${FLAG}${ASK}  loop do\n    if $NGワード.include?(answer)\n${yes}    else\n${no}    end\n    ask(${SM})\n  end\nend\n`;
const CANNOT = '      say("その言葉は送れません", 0.1)\n';
const SENDS = `      ${SM} = answer\n      ${SEND}\n`;

// [チャレンジ, 場面, 印の付く言葉（DONE =「できた！」）, プログラム（null = 答え）, 動かし方]
const SCENES = [
    [
        'chat-l1-sequence',
        '変数の名前がちがい、「言う」（秒なし）で作った',
        DONE,
        `${FLAG}${ASK}  $メモ = answer\n  say($メモ)\nend\n`,
        type(['やあ']),
    ],
    [
        'chat-l1-sequence',
        '(答え) を入れ忘れ 0 のまま',
        '入力した文字を変数「シマラビのメッセージ」に入れて',
        `${FLAG}${ASK}  ${SM} = 0\n  say(${SM}, 2)\nend\n`,
        type(['やあ']),
    ],

    ['chat-l1-repeat', '変数の名前がちがう', DONE, chat({ name: '$メモ', ask: '$メモ' }), type(['あ', 'い'])],
    ['chat-l1-repeat', '1 回だけ書いた', 'をくり返そう', null, type(['あ'])],
    [
        'chat-l1-repeat',
        '質問に変数を入れ忘れ',
        '(シマラビのメッセージ) と聞いて待つ',
        chat({ ask: '"メッセージを入力"' }),
        type(['あ', 'い']),
    ],
    [
        'chat-l1-repeat',
        '(答え) を入れ忘れ 0 のまま',
        '変数「シマラビのメッセージ」を (答え) にして',
        chat({ value: '0' }),
        type(['あ', 'い']),
    ],
    [
        'chat-l1-repeat',
        '「ずっと」を忘れ',
        'をくり返そう',
        `${FLAG}${ASK}  ${SM} = answer\n  ask(${SM})\nend\n`,
        type(['あ', 'い']),
    ],

    [
        'chat-l1-branch',
        '「もし」を 2 つ使い、書いてから空でも試した',
        DONE,
        `${FLAG}${ASK}  ${SM} = answer\n  if answer == ""\n    say("何か書いてね")\n  end\n` +
            `  if ${SM} > ""\n    say(${SM})\n  end\nend\n`,
        async (ctx) => {
            await type(['やあ'])(ctx);
            await type([''])(ctx);
        },
    ],

    ['chat-l1-read-diagram', '答え', DONE, untilEnd(), type(['あ', 'おわり'])],
    [
        'chat-l1-read-diagram',
        '「またね」を「2 秒言う」で作った',
        DONE,
        untilEnd({ bye: '  say("またね", 2)\n' }),
        type(['あ', 'おわり']),
    ],
    ['chat-l1-read-diagram', '「おわり」を打っていない', '「おわり」と入力するまで', untilEnd(), type(['あ', 'い'])],
    [
        'chat-l1-read-diagram',
        '終わりの言葉を「またね」にした',
        '「おわり」と入力するまで',
        untilEnd({ end: 'またね' }),
        type(['あ', 'またね']),
    ],
    [
        'chat-l1-read-diagram',
        '「またね」を忘れ',
        '最後に「またね」と言う',
        untilEnd({ bye: '' }),
        type(['あ', 'おわり']),
    ],
    [
        'chat-l1-read-diagram',
        'くり返しの中の「言う」を忘れ',
        '聞いて言うをくり返し',
        untilEnd({ inside: '' }),
        type(['あ', 'おわり']),
    ],
    [
        'chat-l1-read-diagram',
        '「言う」がくり返しの前にあり、くり返しの中では言わない',
        '聞いて言うをくり返し',
        `${FLAG}${ASK}  say(answer, 0.1)\n  until answer == "おわり"\n  ${ASK}  end\n  say("またね")\nend\n`,
        type(['あ', 'い', 'おわり'], 200),
    ],
    ['chat-l1-read-diagram', 'はじめから「おわり」と打った', '聞いて言うをくり返し', untilEnd(), type(['おわり'])],
    [
        'chat-l1-read-diagram',
        'くり返しを使わず、「もし」で 1 回',
        '聞いて言うをくり返し',
        `${FLAG}${ASK}  if answer == "おわり"\n    say("またね")\n  end\nend\n`,
        type(['おわり']),
    ],

    [
        'chat-l2-omikuji',
        '変数の名前がちがう',
        DONE,
        'when_clicked do\n  $うらない = rand(1..3)\n  if $うらない == 1\n    say("大吉")\n  else\n    say("小吉")\n  end\nend\n',
        async ({ click, randoms }) => {
            randoms([1, 2]);
            await click();
            await click();
        },
    ],
    [
        'chat-l2-omikuji',
        '小吉しか出ていない',
        'くじが 1 なら「大吉」',
        null,
        async ({ click, randoms }) => {
            randoms([2]);
            await click();
        },
    ],

    [
        'chat-l2-janken',
        'あいこしか出ていない',
        'ちがえば「勝負あり」',
        null,
        async ({ click, answer, randoms }) => {
            randoms([0]);
            await click();
            await answer('0');
        },
    ],

    [
        'chat-l3-local-message',
        '(答え) を入れ忘れ 0 のまま',
        '答えを変数「シマラビのメッセージ」に入れて',
        {
            code: `${FLAG}${ASK}  ${SM} = 0\n  ${SEND}\nend\n`,
            sprites: { Shimacat: `when_receive("シマラビのメッセージ") do\n  say(${SM}, 3)\nend\n` },
        },
        type(['やあ']),
    ],

    [
        'chat-l3-mesh-variable',
        '相手の気分がまだ届いていない',
        'シマネコの気分（「シマネコのきぶん」のセンサーの値）を 2 秒言う',
        null,
        async ({ press, clickSprite }) => {
            await press('1');
            await press('2');
            await clickSprite('Shimacat');
        },
    ],

    [
        'chat-l4-send-repeat',
        '最初のプログラムのまま',
        '何回でも送れるようにしよう',
        `${FLAG}${ASK}  ${SM} = answer\n  ${SEND}\nend\n`,
        type(['あ']),
    ],
    [
        'chat-l4-send-repeat',
        '「ずっと」の中の「聞いて待つ」を忘れ（送り続ける）',
        '「(シマラビのメッセージ) と聞いて待つ」を足す',
        `${FLAG}${ASK}  loop do\n    ${SM} = answer\n    ${SEND}\n  end\nend\n`,
        type(['あ'], 300),
    ],
    [
        'chat-l4-send-repeat',
        '質問に変数を入れ忘れ',
        '「(シマラビのメッセージ) と聞いて待つ」を足す',
        chat({ send: `    ${SEND}\n`, ask: '"メッセージを入力"' }),
        type(['あ', 'い']),
    ],
    [
        'chat-l4-send-repeat',
        '(答え) を入れ忘れ 0 のまま',
        REPEAT,
        chat({ send: `    ${SEND}\n`, value: '0' }),
        type(['あ', 'い']),
    ],

    [
        'chat-l4-both-ways',
        '旗を押さず、相手の分だけ受け取って言えた',
        DONE,
        null,
        async ({ partnerPress }) => partnerPress(0),
    ],
    [
        'chat-l4-both-ways',
        '受け取る ▼ が自分のメッセージ',
        'メッセージ「シマネコのメッセージ」を受け取ったら',
        {
            code: chat({ send: `    ${SEND}\n` }),
            sprites: {
                Shimacat:
                    'when_receive("シマラビのメッセージ") do\n  say(mesh.sensor_value("シマネコのメッセージ"))\nend\n',
            },
        },
        type(['あ', 'い']),
    ],

    [
        'chat-l4-group',
        '名前の変数の名前がちがう',
        DONE,
        `${FLAG}  ask("名前は？")\n  $あだな = answer\n${ASK}  loop do\n    $メッセージ = $あだな + "：" + answer\n` +
            '    broadcast("メッセージ")\n    ask($メッセージ)\n  end\nend\n',
        type(['たろう', 'やあ']),
    ],
    [
        'chat-l4-group',
        '入力したメッセージをつなぎ忘れ（「たろう：」だけを送る）',
        '「なまえ：メッセージ」の形で送ろう',
        `${FLAG}  ask("名前は？")\n  $なまえ = answer\n${ASK}  loop do\n    $メッセージ = $なまえ + "："\n` +
            '    broadcast("メッセージ")\n    ask($メッセージ)\n  end\nend\n',
        type(['たろう', 'やあ', 'またね']),
    ],
    [
        'chat-l4-group',
        '最初のプログラムのまま',
        '「名前は？」と聞いて変数「なまえ」に入れ',
        `${FLAG}${ASK}  loop do\n    $メッセージ = answer\n    broadcast("メッセージ")\n    ask($メッセージ)\n  end\nend\n`,
        type(['やあ']),
    ],

    [
        'chat-l5-ng-word',
        '最初のプログラムのまま',
        '入力した言葉がリスト「NGワード」に入っていたら',
        chat({ send: `    ${SEND}\n` }),
        type(['やあ']),
    ],
    ['chat-l5-ng-word', '答え', DONE, ngWord(CANNOT, SENDS), type(['ばか', 'やあ'], 300)],
    ['chat-l5-ng-word', 'わるい言葉を試し忘れ', NG, null, type(['やあ'])],
    [
        'chat-l5-ng-word',
        'ふつうの言葉を試し忘れ',
        '入っていなければ、今までどおり送る',
        ngWord(CANNOT, SENDS),
        type(['ばか'], 300),
    ],
    ['chat-l5-ng-word', '言うが、送ってもいる', NG, ngWord(CANNOT + SENDS, SENDS), type(['ばか', 'やあ'], 300)],
    [
        'chat-l5-ng-word',
        'ふつうの言葉のあとで、わるい言葉に注意して、送ってもいる',
        NG,
        ngWord(CANNOT + SENDS, SENDS),
        type(['やあ', 'ばか'], 300),
    ],
    ['chat-l5-ng-word', '「もし」の中と外が逆', NG, ngWord(SENDS, CANNOT), type(['ばか', 'やあ'], 300)],

    [
        'chat-l5-auto-reply',
        '昼なので返事が出ない',
        '変数「シマラビのメッセージ」を「もう寝ています。朝に返事します」にして',
        null,
        async ({ hour, partnerPress }) => {
            hour(12);
            await partnerPress(0);
        },
    ],

    [
        'chat-l5-password',
        '「もし」を 2 つ使った',
        DONE,
        `${FLAG}  ask("合言葉は？")\n  if answer == "もみじ"\n  ${ASK}    loop do\n${SENDS}      ask(${SM})\n    end\n  end\n` +
            '  if !(answer == "もみじ")\n    say("合言葉がちがいます", 0.1)\n  end\nend\n',
        async (ctx) => {
            await type(['さくら'], 300)(ctx);
            await type(['もみじ', 'やあ'])(ctx);
        },
    ],
    [
        'chat-l5-password',
        'ちがう合言葉を試し忘れ',
        'ちがえば「合言葉がちがいます」と言う',
        null,
        type(['もみじ', 'やあ']),
    ],
];

describe('the phrases of the course "chat-wo-tsukurou" on a real VM', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    const firstNotDone = (ctx, id) => {
        const done = ctx.doneWords();
        const words = findChallenge(id).challenge.taskParts.map((part) => part.words.ja);
        return words.find((word) => !done.includes(word));
    };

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
            expect(firstNotDone(ctx, id)).toBe(want);
            expect(ctx.isSatisfied()).toBe(false);
        },
        20000,
    );

    // 送る ▼ をまちがえて、相手のメッセージの名前で送ったあとでも、直せば開き直さずに「できた！」
    test('chat-l5-read-receipt: passes after the wrong name of the message is fixed', async () => {
        const id = 'chat-l5-read-receipt';
        const { ctx } = await prepareRun(id, 'ja');
        vm = ctx.vm;
        const shimacat = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === 'Shimacat');
        const right = localizeCode(findChallenge(id).challenge.spriteCodes[0].code, 'ja');
        await insert(vm, shimacat, right.replace('broadcast("シマラビがよんだ")', 'broadcast("シマネコがよんだ")'));
        await ctx.partnerPress(0);
        await ctx.clickSprite('Shimacat');
        await ctx.partnerPress(1);
        await sleep(100);
        expect(ctx.isSatisfied()).toBe(false);
        expect(firstNotDone(ctx, id)).toBe('メッセージ「シマラビがよんだ」を送り');

        // まちがいを直さずに、ほかの所を変えただけでは進まない
        vm.runtime.emitProjectChanged();
        await ctx.partnerPress(1);
        await sleep(100);
        expect(ctx.isSatisfied()).toBe(false);

        await insert(vm, shimacat, right);
        await ctx.clickSprite('Shimacat');
        await ctx.partnerPress(1);
        expect(await until(ctx.isSatisfied, 3000)).toBe(true);
    }, 20000);

    // 送る ▼ を相手の名前にまちがえた（#5934）。5-1・5-5 とも、どちらの役でも、どの言語でも同じ
    const PAIRS = [
        ['chat-l5-read-receipt', 'メッセージ「シマラビがよんだ」を送り', '「シマネコがよんだ」を受け取ったら', 1],
        ['chat-l5-stamp', 'メッセージ「シマラビのスタンプ」を送る', '「シマネコのスタンプ」を受け取ったら', 0],
    ];
    // 作品を用意する。change(コード, 自分の名前, 相手の名前) で、答えのプログラムを書きかえる
    const preparePair = async (id, locale, role, change) => {
        const button = PAIRS.find(([one]) => one === id)[3];
        const challenge = challengeForRole(findChallenge(id).challenge, role);
        const localized = (code) => localizeCode(code, locale);
        const theirs = localized(challenge.partner.buttons[button].broadcast);
        const mine = swapRoleText(theirs);
        const edit = (code) => change(localized(code), mine, theirs);
        const codes = {
            code: edit(challenge.code),
            sprites: Object.fromEntries(challenge.spriteCodes.map(({ sprite, code }) => [sprite, edit(code)])),
        };
        const { ctx } = await prepareRun(id, locale, codes, { role });
        vm = ctx.vm;
        const words = (ja) => (role === ROLES.SHIMACAT ? swapRoleText(ja) : ja);
        const changeSent = (from, to) => {
            vm.runtime.targets.forEach(({ blocks }) =>
                Object.values(blocks._blocks)
                    .filter((block) => block.opcode === 'event_broadcast_menu')
                    .filter((block) => block.fields.BROADCAST_OPTION.value === from)
                    .forEach((block) => {
                        const variable = vm.runtime.getTargetForStage().lookupBroadcastByInputValue(to);
                        block.fields.BROADCAST_OPTION.value = to;
                        block.fields.BROADCAST_OPTION.id = variable ? variable.id : null;
                        blocks.resetCache();
                    }),
            );
            vm.runtime.emitProjectChanged();
        };
        return {
            ctx,
            isDone: (ja) => ctx.doneWords().includes(words(ja)),
            click: () => (id === 'chat-l5-stamp' ? ctx.click() : ctx.clickSprite('Shimacat')),
            fromPartner: async () => {
                if (id === 'chat-l5-read-receipt') await ctx.partnerPress(0);
                await ctx.partnerPress(button);
                await sleep(100);
            },
            // 送る ▼ を直す・まちがえる
            fix: () => changeSent(theirs, mine),
            mistake: () => changeSent(mine, theirs),
        };
    };
    const sendTheirs = (code, mine, theirs) => code.replaceAll(`broadcast("${mine}")`, `broadcast("${theirs}")`);
    const EVERY = PAIRS.flatMap(([id, send, receive]) =>
        Object.values(ROLES).flatMap((role) => LOCALES.map((locale) => [id, role, locale, send, receive])),
    );

    test.each(EVERY)(
        '%s (%s, %s): sending the name of the other side is not done until it is fixed',
        async (id, role, locale, send, receive) => {
            const run = await preparePair(id, locale, role, sendTheirs);
            await run.click();
            await sleep(100);
            expect(run.isDone(send)).toBe(false);
            await run.fromPartner();
            expect(run.isDone(send)).toBe(false);
            expect(run.isDone(receive)).toBe(false);
            expect(run.ctx.isSatisfied()).toBe(false);

            run.fix();
            await run.click();
            await sleep(100);
            expect(run.isDone(send)).toBe(true);
            await run.fromPartner();
            expect(await until(run.ctx.isSatisfied, 4000)).toBe(true);
        },
        20000,
    );

    // これまで「できた！」が出ていた作品は、これまでどおり出す
    test.each(PAIRS)(
        '%s: still passes when the message of the other side came first',
        async (id, send) => {
            const run = await preparePair(id, 'ja', ROLES.SHIMARABY, sendTheirs);
            await run.fromPartner();
            // 5-5 は、コスチュームをもどし終わるまで待つ（途中で受け取ると、はじめからやり直しになる）
            if (id === 'chat-l5-stamp') await sleep(2300);
            await run.click();
            await sleep(100);
            expect(run.isDone(send)).toBe(true);
            expect(await until(run.ctx.isSatisfied, 4000)).toBe(true);
        },
        20000,
    );

    // 受け取る ▼ のほうをまちがえたときは、「送る」はできている
    test.each(PAIRS.flatMap(([id, send, receive]) => Object.values(ROLES).map((role) => [id, role, send, receive])))(
        '%s (%s): receiving my own name leaves the phrase of sending done',
        async (id, role, send, receive) => {
            const run = await preparePair(id, 'ja', role, (code, mine, theirs) =>
                code.replaceAll(`when_receive("${theirs}")`, `when_receive("${mine}")`),
            );
            await run.click();
            await sleep(100);
            expect(run.isDone(send)).toBe(true);
            expect(run.isDone(receive)).toBe(false);
        },
        20000,
    );

    // 一度正しく送ったあとで ▼ をまちがえたときも、直すまで「まだ」（自分の画面で動くように見えるので、変えてしまいやすい）
    test.each(PAIRS.flatMap(([id, send]) => Object.values(ROLES).map((role) => [id, role, send])))(
        '%s (%s): the phrase of sending goes back when the right name is changed to the wrong one',
        async (id, role, send) => {
            const run = await preparePair(id, 'ja', role, (code) => code);
            await run.click();
            await sleep(100);
            expect(run.isDone(send)).toBe(true);

            run.mistake();
            await run.click();
            await run.fromPartner();
            expect(run.isDone(send)).toBe(false);
            expect(run.ctx.isSatisfied()).toBe(false);

            run.fix();
            await sleep(100);
            expect(run.isDone(send)).toBe(true);
            await run.fromPartner();
            expect(await until(run.ctx.isSatisfied, 4000)).toBe(true);
        },
        20000,
    );

    // 受け取るスクリプトをまだ作っていないときに一度できても、作ったあとでまちがいが分かれば「まだ」に戻す
    test('chat-l5-stamp: the phrase of sending goes back when the receiving script is added', async () => {
        const [id, send] = PAIRS[1];
        const run = await preparePair(id, 'ja', ROLES.SHIMARABY, (code, mine, theirs) =>
            sendTheirs(code, mine, theirs).replaceAll(`when_receive("${theirs}")`, 'when_receive("メモ")'),
        );
        await run.click();
        await sleep(100);
        expect(run.isDone(send)).toBe(true);
        const shimacat = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === 'Shimacat');
        await insert(vm, shimacat, 'when_receive("シマネコのスタンプ") do\n  switch_costume("shimacat-b")\nend\n');
        vm.runtime.emitProjectChanged();
        await sleep(100);
        expect(run.isDone(send)).toBe(false);
    }, 20000);

    test('chat-l4-send-repeat: a saved project goes on after it is loaded', async () => {
        const { ctx } = await prepareRun('chat-l4-send-repeat', 'ja');
        vm = ctx.vm;
        await vm.loadProject(vm.toJSON());
        await sleep(100);
        await type(['あ', 'い'])(ctx);
        expect(await until(ctx.isSatisfied, 3000)).toBe(true);
    }, 20000);
});
