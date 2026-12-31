/**
 * ［どこがまだ？］を出すときを、本物の VM で確かめる（#5858。docs/lessons/README.md の「どこがまだ？」）。
 * 時間の細かい数え方は try-watch.test.js。
 */
import { prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

describe('when the student ran the program and "You did it!" did not come', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    const prepare = async (id, code, options) => {
        const { ctx } = await prepareRun(id, 'ja', code, options);
        vm = ctx.vm;
        await sleep(100);
        expect(ctx.notYetCount()).toBe(0);
        return ctx;
    };

    test('the hat is missing and the flag or the sprite is clicked', async () => {
        const flag = await prepare('blocks-l1-click-say', 'say("やあ")\n');
        vm.greenFlag();
        expect(await until(() => flag.notYetCount() === 1, 1000)).toBe(true);
        expect(flag.isSatisfied()).toBe(false);
        quitVm(vm);

        const sprite = await prepare('blocks-l1-click-say', 'say("やあ")\n');
        await sprite.click();
        expect(await until(() => sprite.notYetCount() === 1, 1000)).toBe(true);
    }, 20000);

    // エディタでは、引っぱるつもりでマウスを押しただけで、スプライトが押されたことになる（io/mouse.js）
    test('dragging a sprite to another place does not count, but a slow press does', async () => {
        const ctx = await prepare('chat-l3-local-message', 'say("やあ")\n');
        const { cat } = ctx;
        const mouse = (isDown, wasDragged) =>
            vm.postIOData('mouse', { isDown, wasDragged, x: 240, y: 180, canvasWidth: 480, canvasHeight: 360 });
        vm.runtime.ioDevices.mouse._pickTarget = () => cat;

        mouse(true);
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
        cat.setXY(cat.x + 80, cat.y, true);
        mouse(false, true);
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);

        mouse(true);
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
        mouse(false, false);
        expect(await until(() => ctx.notYetCount() === 1, 1000)).toBe(true);
    }, 20000);

    test('a key that is not used does not count', async () => {
        const ctx = await prepare('blocks-l1-click-say', 'when_clicked do\n  say("やあ")\nend\n');
        await ctx.press(' ');
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
        await ctx.click();
        expect(await until(() => ctx.notYetCount() === 1, 1000)).toBe(true);
    }, 20000);

    test('a program that goes on: after the seconds of the challenge', async () => {
        const ctx = await prepare('blocks-l1-click-say', 'when_clicked do\n  loop do\n    move(1)\n  end\nend\n', {
            notYetSeconds: 0.6,
        });
        await ctx.click();
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
        expect(await until(() => ctx.notYetCount() === 1, 3000)).toBe(true);
    }, 20000);

    test('the time waiting for an answer is not counted', async () => {
        const ctx = await prepare(
            'chat-l4-send-once',
            'when_flag_clicked do\n  ask("メッセージを入力")\n  sleep(0.2)\nend\n',
            { notYetSeconds: 0.5 },
        );
        vm.greenFlag();
        await sleep(1500);
        expect(ctx.notYetCount()).toBe(0);
        await ctx.answer('hello');
        expect(await until(() => ctx.notYetCount() === 1, 2000)).toBe(true);
    }, 20000);

    test('a message from the partner alone does not count', async () => {
        const ctx = await prepare('chat-l4-send-once', 'when_receive("x") do\n  say("やあ")\nend\n');
        vm.runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: 'x' });
        await sleep(300);
        expect(ctx.notYetCount()).toBe(0);
    }, 20000);

    test('the answer program gets "You did it!" and never the button', async () => {
        const ctx = await prepare('chat-l4-send-once', null);
        vm.greenFlag();
        await sleep(100);
        await ctx.answer('hello');
        expect(await until(ctx.isSatisfied, 2000)).toBe(true);
        await sleep(200);
        vm.greenFlag();
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
    }, 20000);

    test('a challenge without the phrases never tells', async () => {
        const ctx = await prepare('blocks-l0-drag-cat', 'say("やあ")\n');
        vm.greenFlag();
        await ctx.press(' ');
        await ctx.click();
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
    }, 20000);

    // チャットは止まらず、ずっと答えを待つ
    test('a program that keeps asking tells after the third answer, and a right one is done before that', async () => {
        const chat = (question) =>
            'when_flag_clicked do\n  ask("メッセージを入力")\n  loop do\n    $シマラビのメッセージ = answer\n' +
            `    ask(${question})\n  end\nend\n`;
        const wrong = await prepare('chat-l1-repeat', chat('"メッセージを入力"'));
        vm.greenFlag();
        await wrong.answer('あ');
        await wrong.answer('い');
        await sleep(200);
        expect(wrong.notYetCount()).toBe(0);
        await wrong.answer('う');
        expect(await until(() => wrong.notYetCount() === 1, 1000)).toBe(true);
        quitVm(vm);

        const right = await prepare('chat-l1-repeat', chat('$シマラビのメッセージ'));
        vm.greenFlag();
        await right.answer('あ');
        await right.answer('い');
        expect(await until(right.isSatisfied, 1000)).toBe(true);
        expect(right.notYetCount()).toBe(0);
    }, 20000);

    // 押したスクリプトは送るとすぐ終わり、練習相手の返事は 0.5 秒あとに届く（#5922）
    test('waits for the reply of the partner after sending a message', async () => {
        const right = await prepare('chat-l5-stamp', null);
        await right.click();
        await sleep(300);
        expect(right.notYetCount()).toBe(0);
        expect(await until(right.isSatisfied, 5000)).toBe(true);
        expect(right.notYetCount()).toBe(0);
    }, 20000);

    test('tells when no script receives the reply, and at once when nothing was sent', async () => {
        const deaf = await prepare('chat-l5-stamp', 'when_clicked do\n  broadcast("シマラビのスタンプ")\nend\n');
        await deaf.click();
        await sleep(300);
        expect(deaf.notYetCount()).toBe(0);
        expect(await until(() => deaf.notYetCount() === 1, 3000)).toBe(true);
        quitVm(vm);

        const silent = await prepare('chat-l5-stamp', 'when_clicked do\n  move(10)\nend\n');
        await silent.click();
        expect(await until(() => silent.notYetCount() === 1, 300)).toBe(true);
    }, 20000);

    // ブロックを直に押す（scratch-vm の blocks.js が、押されたときに呼ぶ形）
    const pressBlock = (ctx, opcode) => {
        const { _blocks: blocks } = ctx.cat.blocks;
        const block = Object.values(blocks).find((one) => one.opcode === opcode);
        vm.runtime.toggleScript(ctx.cat.blocks.getTopLevelScript(block.id), { stackClick: true });
    };
    // パレットのブロックは、スプライトのブロックではなく flyoutBlocks にある
    const pressPalette = (opcode, input, value) => {
        const { flyoutBlocks } = vm.runtime;
        const shadow = { id: 'paletteNumber', opcode: 'math_number', shadow: true, parent: 'palette', next: null };
        flyoutBlocks.createBlock({
            ...shadow,
            inputs: {},
            fields: { NUM: { name: 'NUM', value } },
            topLevel: false,
        });
        flyoutBlocks.createBlock({
            id: 'palette',
            opcode,
            inputs: { [input]: { name: input, block: shadow.id, shadow: shadow.id } },
            fields: {},
            next: null,
            parent: null,
            shadow: false,
            topLevel: true,
        });
        vm.runtime.toggleScript('palette', { stackClick: true });
    };
    const tells = (ctx) => until(() => ctx.notYetCount() === 1, 1000);

    test('0-3: another block is pressed in the palette', async () => {
        const ctx = await prepare('blocks-l0-click-block', 'move(10)\n');
        // スクリプトエリアで押したものは、この課題の「動かした」ではない
        pressBlock(ctx, 'motion_movesteps');
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
        pressPalette('motion_turnright', 'DEGREES', 15);
        expect(await tells(ctx)).toBe(true);
        expect(ctx.cat.direction).toBe(105);
        expect(ctx.isSatisfied()).toBe(false);
    }, 20000);

    test('0-3: the right block in the palette gets "You did it!" and never the button', async () => {
        const ctx = await prepare('blocks-l0-click-block', '');
        pressPalette('motion_movesteps', 'STEPS', 10);
        expect(await until(ctx.isSatisfied, 1000)).toBe(true);
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
    }, 20000);

    test('0-4: only one block, or one of two that are not snapped together, is pressed', async () => {
        const one = await prepare('blocks-l0-snap', 'move(10)\n');
        pressBlock(one, 'motion_movesteps');
        expect(await tells(one)).toBe(true);
        expect(one.doneWords()).toEqual(['「10 歩動かす」']);
        quitVm(vm);

        const apart = await prepare('blocks-l0-snap', 'move(10)\n\nturn_right(15)\n');
        const { blocks } = apart.cat;
        const move = Object.values(blocks._blocks).find(({ opcode }) => opcode === 'motion_movesteps');
        if (move.next) blocks.moveBlock({ id: move.next, oldParent: move.id, newCoordinate: { x: 300, y: 300 } });
        pressBlock(apart, 'motion_turnright');
        expect(await tells(apart)).toBe(true);
        expect(apart.doneWords()).toEqual(['「15 度回す」']);
    }, 20000);

    test('0-4: the answer gets "You did it!" and never the button', async () => {
        const ctx = await prepare('blocks-l0-snap', null);
        pressBlock(ctx, 'motion_movesteps');
        expect(await until(ctx.isSatisfied, 1000)).toBe(true);
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
    }, 20000);

    // 「音量 > 10 のとき」は関数を持つハット。音が無くても、直に押せば下のブロックが動く
    test('0-4: a script under a hat that decides by itself is pressed', async () => {
        const ctx = await prepare('blocks-l0-snap', 'when_greater_than("LOUDNESS", 10) do\n  move(10)\nend\n');
        // 毎回作られるスレッドは、押したことではない
        await sleep(200);
        expect(ctx.notYetCount()).toBe(0);
        pressBlock(ctx, 'motion_movesteps');
        expect(await tells(ctx)).toBe(true);
        expect(ctx.cat.x).not.toBe(0);
    }, 20000);

    test('0-5: the blocks are pressed without the flag block, in the code area or in the palette', async () => {
        const program = 'move(10)\nturn_right(15)\n';
        const area = await prepare('blocks-l0-flag', program);
        pressBlock(area, 'motion_movesteps');
        expect(await tells(area)).toBe(true);
        quitVm(vm);

        const palette = await prepare('blocks-l0-flag', program);
        pressPalette('motion_movesteps', 'STEPS', 10);
        expect(await tells(palette)).toBe(true);
    }, 20000);

    test('1-1: pressing a block does not count in the other challenges', async () => {
        const ctx = await prepare('blocks-l1-click-say', 'move(10)\n');
        pressBlock(ctx, 'motion_movesteps');
        pressPalette('motion_turnright', 'DEGREES', 15);
        await sleep(300);
        expect(ctx.cat.x).not.toBe(0);
        expect(ctx.cat.direction).toBe(105);
        expect(ctx.notYetCount()).toBe(0);
    }, 20000);
});
