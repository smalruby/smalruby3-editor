/**
 * 「チャットをつくろう」レッスン 1〜4 の goal（「できた」）が、課題をやっていないプログラム（ずる）では満たされず、
 * ほかのやり方・シマネコの役では満たされることを、本物の VM で動かして確かめる。
 *
 * 時間のかかるテストを、いくつかのファイル（challenge-goals-*.test.js）に分けて並べて走らせている。
 * 共通の部品は test/helpers/lesson-goal-run.js と lesson-goal-operations.js。
 */
import { L4_SEND_REPEAT } from '../../../helpers/lesson-goal-operations';
import { LOCALES, WAIT_FOR_GOAL_MS, prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

// 「チャットをつくろう」レッスン 1（#1641）の goal が、課題をやっていないプログラム（ずる）では満たされないこと
const CHEATS = [
    // 1-1: 変数を使わずに答えを言う
    [
        'chat-l1-sequence',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  say(answer, 2)\nend\n',
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('hello');
            await sleep(300);
        },
    ],
    // 1-2: ずっと〔(答え) と聞いて待つ〕だけ（変数は作ってあるが入れない）
    [
        'chat-l1-repeat',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  loop do\n    ask(answer)\n  end\nend\n\n' +
            'when_key_pressed("x") do\n  $シマラビのメッセージ = 0\nend\n',
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('hello');
            await answer('again');
            await answer('more');
        },
    ],
    // 1-3: 分岐なしで「何か書いてね」と答えの両方を言う
    [
        'chat-l1-branch',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  say("何か書いてね", 2)\n' +
            '  $シマラビのメッセージ = answer\n  say($シマラビのメッセージ, 2)\nend\n',
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('');
            await sleep(4200);
            vm.greenFlag();
            await answer('hello');
            await sleep(4200);
        },
    ],
    // 1-4: 「またね」を言うブロックが無く、入力した「またね」を言っただけ
    [
        'chat-l1-read-diagram',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  until answer == "おわり"\n    say(answer, 1)\n' +
            '    ask("メッセージを入力")\n  end\nend\n',
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('またね');
            await answer('おわり');
            await sleep(300);
        },
    ],
];

describe('the chat lesson 1 goals are not met by programs that skip the task (#1641)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test.each(CHEATS)(
        '%s',
        async (id, code, operation) => {
            const run = await prepareRun(id, 'ja', code);
            vm = run.vm;
            await operation(run.ctx);
            expect(await until(run.isSatisfied, 1500)).toBe(false);
        },
        20000,
    );
});

// 「チャットをつくろう」レッスン 2（#1642）の goal が、課題をやっていないプログラム（ずる）では満たされないこと。
// 乱数を決めて、ずるのプログラムでも「大吉と小吉」「あいこと勝負あり」の両方を言う場面を作る。
// くじを見ずに別の乱数で分ける・答えを決まった数と比べるプログラムは、本当の乱数なら出方しだいで通ることがある
// （判定は動いた結果を見る）。ここでは、乱数を決めた場合に通らないことだけを確かめる
const CHEATS_L2 = [
    // 2-1: 分岐を使わずに、押すたびに大吉と小吉の両方を言う（くじが 1 のときに大吉、2 のときに小吉は言っている）
    [
        'chat-l2-omikuji (both lines without the branch)',
        'chat-l2-omikuji',
        'when_clicked do\n  $くじ = rand(1..3)\n  say("大吉")\n  say("小吉")\nend\n',
        async ({ click, randoms }) => {
            randoms([1, 2]);
            await click();
            await sleep(300);
            await click();
            await sleep(300);
        },
    ],
    // 2-1: くじを見ずに、別の乱数で分ける（乱数を決めた場合。くじに入れた数と、言ったことが合わない）
    [
        'chat-l2-omikuji (branch on another random number, with fixed random numbers)',
        'chat-l2-omikuji',
        'when_clicked do\n  $くじ = rand(1..3)\n  if rand(1..3) == 1\n    say("大吉")\n  else\n' +
            '    say("小吉")\n  end\nend\n',
        async ({ click, randoms }) => {
            // 押すたびに (くじ, 条件の乱数) = (1, 2) (3, 1) (2, 3) (1, 2)
            randoms([1, 2, 3]);
            for (let i = 0; i < 4; i += 1) {
                await click();
                await sleep(300);
            }
        },
    ],
    // 2-2: 10 秒より前に終わる条件で待つ
    [
        'chat-l2-timer (waits until the timer is greater than 1)',
        'chat-l2-timer',
        'when_flag_clicked do\n  timer.reset\n  wait until timer.value > 1\n  say("10秒たったよ")\nend\n',
        async ({ vm, skipSeconds }) => {
            vm.greenFlag();
            await sleep(300);
            skipSeconds(2);
            await sleep(300);
        },
    ],
    // 2-2: 右に数でない文字（「10秒」）を入れる。Scratch は文字として比べるので 2 秒ほどで成り立つ
    [
        'chat-l2-timer (compares the timer with the text "10秒")',
        'chat-l2-timer',
        'when_flag_clicked do\n  timer.reset\n  wait until timer.value > "10秒"\n  say("10秒たったよ")\nend\n',
        async ({ vm, skipSeconds }) => {
            const said = [];
            vm.runtime.on('SAY', (target, type, text) => said.push(text));
            vm.greenFlag();
            await sleep(300);
            skipSeconds(3);
            await sleep(300);
            // 3 秒で言ってはいる（判定の右が数でないので通らない）
            expect(said).toContain('10秒たったよ');
        },
    ],
    // 2-3: 分岐を使わずに、あいこと勝負ありの両方を言う
    [
        'chat-l2-janken (both lines without the branch)',
        'chat-l2-janken',
        'when_clicked do\n  ask("0:グー 1:チョキ 2:パー")\n  $手 = rand(0..2)\n  say("あいこ")\n' +
            '  say("勝負あり")\nend\n',
        async ({ click, answer, randoms }) => {
            randoms([0, 1]);
            await click();
            await answer('0');
            await sleep(300);
            await click();
            await answer('0');
            await sleep(300);
        },
    ],
    // 2-3: 答えをコンピューターの手ではなく、決まった数（0）と比べる（乱数を決めた場合）
    [
        'chat-l2-janken (compares the answer with 0, not with 手, with fixed random numbers)',
        'chat-l2-janken',
        'when_clicked do\n  ask("0:グー 1:チョキ 2:パー")\n  $手 = rand(0..2)\n  if answer == 0\n' +
            '    say("あいこ")\n  else\n    say("勝負あり")\n  end\nend\n',
        async ({ click, answer, randoms }) => {
            // 手はいつも 1
            randoms([1]);
            await click();
            await answer('0'); // 手とちがうのに「あいこ」
            await sleep(300);
            await click();
            await answer('1'); // 手と同じなのに「勝負あり」
            await sleep(300);
        },
    ],
];

describe('the chat lesson 2 goals are not met by programs that skip the task (#1642)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test.each(CHEATS_L2)(
        '%s',
        async (_name, id, code, operation) => {
            const run = await prepareRun(id, 'ja', code);
            vm = run.vm;
            await operation(run.ctx);
            expect(await until(run.isSatisfied, 1500)).toBe(false);
        },
        20000,
    );
});

// 「チャットをつくろう」レッスン 3（#1643）の goal が、課題をやっていないプログラム（ずる）では満たされないこと
const L3_ASK = 'when_flag_clicked do\n  ask("メッセージを入力")\n';
const CHEATS_L3 = [
    // 3-1: シマラビが自分で変数を言い、受け取ったシマネコは別のことを言う
    [
        'chat-l3-local-message (Shimaraby says it and Shimacat says something else)',
        'chat-l3-local-message',
        {
            code: `${L3_ASK}  $シマラビのメッセージ = answer\n  say($シマラビのメッセージ)\n  broadcast("シマラビのメッセージ")\nend\n`,
            sprites: { Shimacat: 'when_receive("シマラビのメッセージ") do\n  say("やあ")\nend\n' },
        },
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('hello');
            await sleep(300);
        },
    ],
    // 3-1: 変数に入れずに送り、受け取ったシマネコが (答え) を言う（変数は作ってあるが入れない）
    [
        'chat-l3-local-message (Shimacat says the answer, not the variable)',
        'chat-l3-local-message',
        {
            code: `${L3_ASK}  broadcast("シマラビのメッセージ")\nend\n\nwhen_key_pressed("x") do\n  $シマラビのメッセージ = 0\nend\n`,
            sprites: { Shimacat: 'when_receive("シマラビのメッセージ") do\n  say(answer)\nend\n' },
        },
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('hello');
            await sleep(300);
        },
    ],
    // 3-1: シマラビが送って、シマラビ自身が受け取って言う（シマネコは何もしない）
    [
        'chat-l3-local-message (Shimaraby receives its own message)',
        'chat-l3-local-message',
        `${L3_ASK}  $シマラビのメッセージ = answer\n  broadcast("シマラビのメッセージ")\nend\n\n` +
            'when_receive("シマラビのメッセージ") do\n  say($シマラビのメッセージ)\nend\n',
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('hello');
            await sleep(300);
        },
    ],
    // 3-1: 変数に入れたうえで、受け取ったシマネコは (答え) を言う（変数を読んでいない）
    [
        'chat-l3-local-message (puts the answer into the variable, but Shimacat says the answer)',
        'chat-l3-local-message',
        {
            code: `${L3_ASK}  $シマラビのメッセージ = answer\n  broadcast("シマラビのメッセージ")\nend\n`,
            sprites: { Shimacat: 'when_receive("シマラビのメッセージ") do\n  say(answer, 3)\nend\n' },
        },
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('hello');
            await sleep(300);
        },
    ],
    // 3-2: 答えのとおりでも、拡張機能「メッシュ」を足していない
    [
        'chat-l3-mesh-signal (without the mesh extension)',
        'chat-l3-mesh-signal',
        {
            code: 'when_key_pressed("space") do\n  broadcast("てをふる")\nend\n',
            sprites: { Shimacat: 'when_receive("てをふる") do\n  say("やあ！")\nend\n' },
        },
        async ({ press }) => {
            await press(' ');
            await sleep(300);
        },
    ],
    // 3-2: スペースキーではメッセージを送らずに言うだけ（練習相手の「てをふる」で受け取ってはいる）
    [
        'chat-l3-mesh-signal (the space key says without broadcasting)',
        'chat-l3-mesh-signal',
        {
            code: 'when_key_pressed("space") do\n  say("やあ！")\nend\n',
            sprites: { Shimacat: 'when_receive("てをふる") do\n  say("やあ！")\nend\n' },
        },
        async ({ press, addExtension, partnerPress }) => {
            await addExtension('meshV2');
            await partnerPress(0);
            await press(' ');
            await sleep(300);
        },
    ],
    // 3-2: 「てをふる」ではないメッセージを送り、受け取る
    [
        'chat-l3-mesh-signal (another message)',
        'chat-l3-mesh-signal',
        {
            code: 'when_key_pressed("space") do\n  broadcast("あいさつ")\nend\n',
            sprites: { Shimacat: 'when_receive("あいさつ") do\n  say("やあ！")\nend\n' },
        },
        async ({ press, addExtension }) => {
            await addExtension('meshV2');
            await press(' ');
            await sleep(300);
        },
    ],
    // 3-3: 気分を「このスプライトのみ」の変数に入れる（メッシュで共有されない）
    [
        'chat-l3-mesh-variable (the mood is a variable for this sprite only)',
        'chat-l3-mesh-variable',
        {
            code: 'when_key_pressed("1") do\n  @シマラビのきぶん = "うれしい"\nend\n\nwhen_key_pressed("2") do\n  @シマラビのきぶん = "ねむい"\nend\n',
            sprites: { Shimacat: 'when_clicked do\n  say(mesh.sensor_value("シマネコのきぶん"))\nend\n' },
        },
        async ({ press, partnerPress, clickSprite }) => {
            await press('1');
            await press('2');
            await partnerPress(0);
            await clickSprite('Shimacat');
            await sleep(300);
        },
    ],
    // 3-3: センサーの値を読まずに「うれしい」と言う
    [
        'chat-l3-mesh-variable (says "うれしい" without the sensor value)',
        'chat-l3-mesh-variable',
        {
            code: 'when_key_pressed("1") do\n  $シマラビのきぶん = "うれしい"\nend\n\nwhen_key_pressed("2") do\n  $シマラビのきぶん = "ねむい"\nend\n',
            sprites: { Shimacat: 'when_clicked do\n  say("うれしい")\nend\n' },
        },
        async ({ press, partnerPress, clickSprite }) => {
            await press('1');
            await press('2');
            await partnerPress(0);
            await clickSprite('Shimacat');
            await sleep(300);
        },
    ],
    // 3-3: 2 のキーのスクリプトが無い（作っただけの変数・1 のキーだけ）
    [
        'chat-l3-mesh-variable (only the 1 key changes the mood)',
        'chat-l3-mesh-variable',
        {
            code: 'when_key_pressed("1") do\n  $シマラビのきぶん = "うれしい"\nend\n',
            sprites: { Shimacat: 'when_clicked do\n  say(mesh.sensor_value("シマネコのきぶん"))\nend\n' },
        },
        async ({ press, partnerPress, clickSprite }) => {
            await press('1');
            await press('2');
            await partnerPress(0);
            await clickSprite('Shimacat');
            await sleep(300);
        },
    ],
    // 3-3: 自分の気分のセンサーの値を言う（練習相手の「うれしい」も押してある。自分の気分は「ねむい」）
    [
        'chat-l3-mesh-variable (says the sensor value of its own mood)',
        'chat-l3-mesh-variable',
        {
            code: 'when_key_pressed("1") do\n  $シマラビのきぶん = "うれしい"\nend\n\nwhen_key_pressed("2") do\n  $シマラビのきぶん = "ねむい"\nend\n',
            sprites: { Shimacat: 'when_clicked do\n  say(mesh.sensor_value("シマラビのきぶん"))\nend\n' },
        },
        async ({ press, partnerPress, clickSprite }) => {
            await press('1');
            await press('2');
            await partnerPress(0);
            await clickSprite('Shimacat');
            await sleep(300);
        },
    ],
    // 3-3: 押したスクリプトでセンサーの値を読んだあと、自分の気分の変数を言う（相手の気分はまだ届いていない）
    [
        'chat-l3-mesh-variable (reads the sensor value, then says its own mood variable)',
        'chat-l3-mesh-variable',
        {
            code: 'when_key_pressed("1") do\n  $シマラビのきぶん = "うれしい"\nend\n\nwhen_key_pressed("2") do\n  $シマラビのきぶん = "ねむい"\nend\n',
            sprites: {
                Shimacat:
                    'when_clicked do\n  say(mesh.sensor_value("シマネコのきぶん"))\n  say($シマラビのきぶん)\nend\n',
            },
        },
        async ({ press, clickSprite }) => {
            await press('1');
            await press('2');
            await clickSprite('Shimacat');
            await sleep(300);
        },
    ],
    // 3-3: 相手の気分が届く前に押す（センサーの値が空なので何も言わない）
    [
        'chat-l3-mesh-variable (clicks Shimacat before the mood of the partner arrives)',
        'chat-l3-mesh-variable',
        null,
        async ({ press, clickSprite }) => {
            await press('1');
            await press('2');
            await clickSprite('Shimacat');
            await sleep(300);
        },
    ],
];

describe('the chat lesson 3 goals are not met by programs that skip the task (#1643)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test.each(CHEATS_L3)(
        '%s',
        async (_name, id, code, operation) => {
            const run = await prepareRun(id, 'ja', code);
            vm = run.vm;
            await operation(run.ctx);
            expect(await until(run.isSatisfied, 1500)).toBe(false);
        },
        20000,
    );
});

// ペアでシマネコの役の人は、シマラビとシマネコを入れかえて作る（判定は両方の名前を通す・#1643）。
// 相手（シマラビの役）の気分は、本物のメッシュでほかのノードから届いた値として remoteData に入れる
describe('the chat lesson 3 goals also pass for the other ways to do the task (#1643)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test('3-2 also passes when the space key sends "てをふる" with a value', async () => {
        const run = await prepareRun('chat-l3-mesh-signal', 'ja', {
            code: 'when_key_pressed("space") do\n  mesh.broadcast("てをふる", "やっほー")\nend\n',
            sprites: { Shimacat: 'when_receive("てをふる") do\n  say("やあ！", 2)\nend\n' },
        });
        vm = run.vm;
        await run.ctx.addExtension('meshV2');
        await run.ctx.press(' ');
        expect(await until(run.isSatisfied, 1500)).toBe(true);
    }, 20000);

    // ヒントは、パネルで試すページのあとにスペースキーのページを置く。パネルだけで「できた！」が出ると、最後のページが読めない
    test('3-2 does not pass with the panel alone, and passes when the space key is pressed after it', async () => {
        const run = await prepareRun('chat-l3-mesh-signal', 'ja', {
            code: 'when_key_pressed("space") do\n  broadcast("てをふる")\nend\n',
            sprites: { Shimacat: 'when_receive("てをふる") do\n  say("やあ！", 2)\nend\n' },
        });
        vm = run.vm;
        await run.ctx.addExtension('meshV2');
        await run.ctx.partnerPress(0);
        expect(await until(run.isSatisfied, 1500)).toBe(false);
        await run.ctx.press(' ');
        expect(await until(run.isSatisfied, 1500)).toBe(true);
    }, 20000);

    test('swapped names, with the mood of the pair from another node', async () => {
        const run = await prepareRun('chat-l3-mesh-variable', 'ja', {
            code:
                'when_key_pressed("1") do\n  $シマネコのきぶん = "うれしい"\nend\n\n' +
                'when_key_pressed("2") do\n  $シマネコのきぶん = "ねむい"\nend\n',
            sprites: { Shimacat: 'when_clicked do\n  say(mesh.sensor_value("シマラビのきぶん"), 2)\nend\n' },
        });
        vm = run.vm;
        await run.ctx.press('1');
        await run.ctx.press('2');
        vm.runtime.peripheralExtensions.meshV2.meshService.remoteData.pair = {
            シマラビのきぶん: { value: 'ねむい', timestamp: Date.now() },
        };
        await run.ctx.clickSprite('Shimacat');
        expect(await until(run.isSatisfied, 1500)).toBe(true);
    }, 20000);
});

// 「チャットをつくろう」レッスン 4（#1644）の goal が、課題をやっていないプログラム（ずる）では満たされないこと
const L4_RECEIVE_GROUP = 'when_receive("メッセージ") do\n  say(mesh.sensor_value("メッセージ"))\nend\n';
const L4_DM_RECEIVE =
    'when_receive("メッセージ") do\n  if mesh.sensor_value("あてさき") == $なまえ\n' +
    '    say(mesh.sensor_value("メッセージ"))\n  end\nend\n';
const l4Group = (message) =>
    'when_flag_clicked do\n  ask("名前は？")\n  $なまえ = answer\n  ask("メッセージを入力")\n  loop do\n' +
    `    $メッセージ = ${message}\n    broadcast("メッセージ")\n    ask($メッセージ)\n  end\nend\n`;
const l4Dm = (setTo) =>
    'when_flag_clicked do\n  ask("名前は？")\n  $なまえ = answer\n  ask("メッセージを入力")\n  loop do\n' +
    `    $メッセージ = $なまえ + "：" + answer\n    ask("だれに送る？")\n    ${setTo}\n` +
    '    broadcast("メッセージ")\n    ask($メッセージ)\n  end\nend\n';
const sendOnce = async ({ vm, answer }) => {
    vm.greenFlag();
    await answer('hello');
    await sleep(300);
};
const sendGroup = async ({ vm, answer }) => {
    vm.greenFlag();
    await answer('たろう');
    await answer('やあ');
    await sleep(300);
};
// 名前「たろう」で自分あてに送り、練習相手の「ミミに DM」「あなたに DM」を押す
const sendDm = async ({ vm, answer, partnerPress }) => {
    vm.greenFlag();
    await answer('たろう');
    await answer('やあ');
    await answer('たろう');
    await partnerPress(1);
    await partnerPress(0);
    await sleep(300);
};
const CHEATS_L4 = [
    // 4-1: 変数に入れずに送る（変数は作ってあるが入れない）
    [
        'chat-l4-send-once (broadcasts without setting the variable)',
        'chat-l4-send-once',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  broadcast("シマラビのメッセージ")\nend\n\n' +
            'when_key_pressed("x") do\n  $シマラビのメッセージ = 0\nend\n',
        sendOnce,
    ],
    // 4-1: 入力した答えではなく、決まった文字を入れて送る
    [
        'chat-l4-send-once (sets a fixed text, not the answer)',
        'chat-l4-send-once',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  $シマラビのメッセージ = "こんにちは"\n' +
            '  broadcast("シマラビのメッセージ")\nend\n',
        sendOnce,
    ],
    // 4-1: 「このスプライトのみ」の変数に入れる（メッシュで共有されない）
    [
        'chat-l4-send-once (the variable is for this sprite only)',
        'chat-l4-send-once',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  @シマラビのメッセージ = answer\n' +
            '  broadcast("シマラビのメッセージ")\nend\n',
        sendOnce,
    ],
    // 4-1: 変数に入れる前に送る（前の値が届く）
    [
        'chat-l4-send-once (broadcasts before setting the variable)',
        'chat-l4-send-once',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  broadcast("シマラビのメッセージ")\n' +
            '  $シマラビのメッセージ = answer\nend\n',
        sendOnce,
    ],
    // 4-2: 「ずっと」を使わずに 2 回並べる
    [
        'chat-l4-send-repeat (two sends in a row without forever)',
        'chat-l4-send-repeat',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  $シマラビのメッセージ = answer\n' +
            '  broadcast("シマラビのメッセージ")\n  ask($シマラビのメッセージ)\n  $シマラビのメッセージ = answer\n' +
            '  broadcast("シマラビのメッセージ")\n  ask($シマラビのメッセージ)\nend\n',
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('hello');
            await answer('again');
            await sleep(300);
        },
    ],
    // 4-2: 「ずっと」の中で聞かずに送り続ける
    [
        'chat-l4-send-repeat (keeps sending without asking in forever)',
        'chat-l4-send-repeat',
        'when_flag_clicked do\n  ask("メッセージを入力")\n  loop do\n    $シマラビのメッセージ = answer\n' +
            '    broadcast("シマラビのメッセージ")\n  end\nend\n',
        sendOnce,
    ],
    // 4-3: 受け取ったシマネコが、自分のメッセージのセンサーの値を言う（練習相手は「とどいたよ」を返している）
    [
        'chat-l4-both-ways (Shimacat says the sensor value of its own message)',
        'chat-l4-both-ways',
        {
            code: L4_SEND_REPEAT,
            sprites: {
                Shimacat:
                    'when_receive("シマネコのメッセージ") do\n  say(mesh.sensor_value("シマラビのメッセージ"))\nend\n',
            },
        },
        async (ctx) => {
            await sendOnce(ctx);
            await sleep(700);
        },
    ],
    // 4-3: 受け取ったシマネコが、自分の変数を言う（3-1 の形のまま）
    [
        'chat-l4-both-ways (Shimacat says its own variable as in 3-1)',
        'chat-l4-both-ways',
        {
            code: L4_SEND_REPEAT,
            sprites: { Shimacat: 'when_receive("シマネコのメッセージ") do\n  say($シマラビのメッセージ)\nend\n' },
        },
        async (ctx) => {
            await sendOnce(ctx);
            await ctx.partnerPress(0);
            await sleep(700);
        },
    ],
    // 4-3: センサーの値を読まずに、練習相手の返事と同じ「とどいたよ」を言う
    [
        'chat-l4-both-ways (says "とどいたよ" without the sensor value)',
        'chat-l4-both-ways',
        {
            code: L4_SEND_REPEAT,
            sprites: { Shimacat: 'when_receive("シマネコのメッセージ") do\n  say("とどいたよ")\nend\n' },
        },
        async (ctx) => {
            await sendOnce(ctx);
            await sleep(700);
        },
    ],
    // 4-4: 名前を聞かずに、決まった名前をつなぐ（変数「なまえ」は作ってあるが入れない）
    [
        'chat-l4-group (joins a fixed name without asking the name)',
        'chat-l4-group',
        {
            code:
                'when_flag_clicked do\n  ask("メッセージを入力")\n  loop do\n' +
                '    $メッセージ = "シマラビ" + "：" + answer\n    broadcast("メッセージ")\n    ask($メッセージ)\n' +
                '  end\nend\n\nwhen_key_pressed("x") do\n  $なまえ = 0\nend\n',
            sprites: { Shimacat: L4_RECEIVE_GROUP },
        },
        async ({ vm, answer }) => {
            vm.greenFlag();
            await answer('やあ');
            await sleep(300);
        },
    ],
    // 4-4: 名前を聞いて変数に入れたが、つなぐのは決まった名前
    [
        'chat-l4-group (asks the name but joins a fixed name)',
        'chat-l4-group',
        { code: l4Group('"シマラビ" + "：" + answer'), sprites: { Shimacat: L4_RECEIVE_GROUP } },
        sendGroup,
    ],
    // 4-4: 「：」を入れずにつなぐ
    [
        'chat-l4-group (joins without "：")',
        'chat-l4-group',
        { code: l4Group('$なまえ + " " + answer'), sprites: { Shimacat: L4_RECEIVE_GROUP } },
        sendGroup,
    ],
    // 4-4: 名前に入力した答えではなく、決まった名前を入れる
    [
        'chat-l4-group (sets a fixed name)',
        'chat-l4-group',
        {
            code: l4Group('$なまえ + "：" + answer').replace('$なまえ = answer', '$なまえ = "シマラビ"'),
            sprites: { Shimacat: L4_RECEIVE_GROUP },
        },
        sendGroup,
    ],
    // 4-5: シマネコが、あてさきを見ずに全部言う（4-4 のまま）
    [
        'chat-l4-dm (Shimacat says every message without "if")',
        'chat-l4-dm',
        { code: l4Dm('$あてさき = answer'), sprites: { Shimacat: L4_RECEIVE_GROUP } },
        sendDm,
    ],
    // 4-5: シマネコが、自分の変数「あてさき」（自分が送った先）と名前を比べる
    [
        'chat-l4-dm (compares its own variable "あてさき", not the sensor value)',
        'chat-l4-dm',
        {
            code: l4Dm('$あてさき = answer'),
            sprites: {
                Shimacat:
                    'when_receive("メッセージ") do\n  if $あてさき == $なまえ\n' +
                    '    say(mesh.sensor_value("メッセージ"))\n  end\nend\n',
            },
        },
        sendDm,
    ],
    // 4-5: 「あてさき」を「このスプライトのみ」の変数にする（ほかの人に届かない）
    [
        'chat-l4-dm (the variable "あてさき" is for this sprite only)',
        'chat-l4-dm',
        { code: l4Dm('@あてさき = answer'), sprites: { Shimacat: L4_DM_RECEIVE } },
        sendDm,
    ],
    // 4-5: シマラビが「だれに送る？」を聞かない（シマネコは答えのとおり）
    [
        'chat-l4-dm (Shimaraby does not ask "だれに送る？")',
        'chat-l4-dm',
        { code: l4Group('$なまえ + "：" + answer'), sprites: { Shimacat: L4_DM_RECEIVE } },
        async ({ vm, answer, partnerPress }) => {
            vm.greenFlag();
            await answer('たろう');
            await answer('やあ');
            await partnerPress(0);
            await sleep(300);
        },
    ],
    // 4-5: 答えのとおりでも、ほかの人あて（ミミに DM）しか届いていない
    [
        'chat-l4-dm (only a DM for someone else arrives)',
        'chat-l4-dm',
        null,
        async ({ vm, answer, partnerPress }) => {
            vm.greenFlag();
            await answer('たろう');
            await answer('やあ');
            await answer('ミミ');
            await partnerPress(1);
            await sleep(300);
        },
    ],
];

describe('the chat lesson 4 goals are not met by programs that skip the task (#1644)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test.each(CHEATS_L4)(
        '%s',
        async (_name, id, code, operation) => {
            const run = await prepareRun(id, 'ja', code);
            vm = run.vm;
            await operation(run.ctx);
            expect(await until(run.isSatisfied, 1500)).toBe(false);
        },
        20000,
    );
});

// 4-5 の練習相手の「あなたに DM」（教員レビュー: 名前を「たかお」にして押しても何も起きなかった）。あて先は、押したときの
// 生徒の変数「なまえ」の値（決まった文字ではない）。名前を入れる前に押したときは送らず、空の変数の名前を返す
describe('the DM to you of the 4-5 practice partner goes to the name the student entered', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test.each(LOCALES)(
        '%s',
        async (locale) => {
            const run = await prepareRun('chat-l4-dm', locale);
            vm = run.vm;
            const shimacat = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === 'Shimacat');
            const said = [];
            vm.runtime.on('SAY', (target, _type, text) => {
                if (target === shimacat) said.push(text);
            });
            const secret = {
                ja: 'シマネコ：ないしょだよ',
                'ja-Hira': 'シマネコ：ないしょだよ',
                en: 'Shimacat: It is a secret',
            };
            const nameVariable = { ja: 'なまえ', 'ja-Hira': 'なまえ', en: 'name' }[locale];
            // 旗を押す前（名前がまだ作ったときのまま）は送らない
            expect(await run.ctx.partnerPress(0)).toEqual({ missingVariable: nameVariable });
            await sleep(100);
            expect(said).toEqual([]);
            vm.greenFlag();
            await run.ctx.answer('たかお');
            // 名前を入れたあと（メッセージの入力を待っているあいだ）に押す: 自分あてなので言う
            expect(await run.ctx.partnerPress(0)).toEqual({ done: true });
            expect(await until(() => said.includes(secret[locale]), 2000)).toBe(true);
            // ミミに DM は言わない
            said.length = 0;
            await run.ctx.partnerPress(1);
            await sleep(200);
            expect(said).toEqual([]);
            // 自分から送ったあとでも、もう一度「あなたに DM」で言う
            await run.ctx.answer('やあ');
            await run.ctx.answer('ミミ');
            said.length = 0;
            await run.ctx.partnerPress(0);
            expect(await until(() => said.includes(secret[locale]), 2000)).toBe(true);
            expect(await until(run.isSatisfied, WAIT_FOR_GOAL_MS)).toBe(true);
        },
        20000,
    );
});

// ペアでシマネコの役の人は、シマラビとシマネコの名前と受け持ちを入れかえて作る（判定は両方の名前を通す・#1644）。
// 相手（シマラビの役）のメッセージは、本物のメッシュでほかのノードから届いた値として remoteData に入れて合図を流す
describe('the chat lesson 4 goals also pass for the one who plays Shimacat in a pair (#1644)', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    const fromPair = async (run, name, value) => {
        run.vm.runtime.peripheralExtensions.meshV2.meshService.remoteData.pair = {
            [name]: { value, timestamp: Date.now() },
        };
        run.vm.runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: name });
        await sleep(100);
    };

    test('4-1 with the names swapped', async () => {
        const run = await prepareRun(
            'chat-l4-send-once',
            'ja',
            'when_flag_clicked do\n  ask("メッセージを入力")\n  $シマネコのメッセージ = answer\n' +
                '  broadcast("シマネコのメッセージ")\nend\n',
        );
        vm = run.vm;
        vm.greenFlag();
        await run.ctx.answer('hello');
        expect(await until(run.isSatisfied, 1500)).toBe(true);
    }, 20000);

    test('4-3 with the names swapped, with the message of the pair from another node', async () => {
        const run = await prepareRun('chat-l4-both-ways', 'ja', {
            code:
                'when_flag_clicked do\n  ask("メッセージを入力")\n  loop do\n    $シマネコのメッセージ = answer\n' +
                '    broadcast("シマネコのメッセージ")\n    ask($シマネコのメッセージ)\n  end\nend\n',
            sprites: {
                Shimacat:
                    'when_receive("シマラビのメッセージ") do\n  say(mesh.sensor_value("シマラビのメッセージ"))\nend\n',
            },
        });
        vm = run.vm;
        vm.greenFlag();
        await run.ctx.answer('hello');
        await fromPair(run, 'シマラビのメッセージ', 'やっほー');
        expect(await until(run.isSatisfied, 1500)).toBe(true);
    }, 20000);
});
