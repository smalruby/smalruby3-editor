/**
 * 課題の文の言葉ごとの「できた・まだ」（taskParts・#5856）を、本物の VM で動かして確かめる: ハットだけで止まった実行・
 * 保存した作品を読みこんで続けたとき・役を変えて始めなおしたとき。
 *
 * 共通の部品は test/helpers/lesson-goal-run.js。
 */
import { ROLES } from '../../../../src/lib/lessons/role-swap';
import { costume, prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const COSTUME = '好きなコスチュームを足して';
const CLICKED = '押したら';
const SAY = '「こんにちは！」と言って';
const LOOK = '見た目がかわる';

describe('the phrases of the task on a real VM', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    const prepare = async (...args) => {
        const { ctx } = await prepareRun(...args);
        vm = ctx.vm;
        return ctx;
    };
    const addCostume = (ctx) => {
        ctx.cat.addCostume({ ...costume('costume2'), asset: null, skinId: null });
        vm.runtime.emitProjectChanged();
    };

    test('a hat with nothing under it counts as the trigger', async () => {
        const ctx = await prepare('blocks-l1-click-say', 'ja', 'when_clicked do\nend\n');
        await sleep(100);
        expect(ctx.doneWords()).toEqual([]);
        await ctx.click();
        await sleep(100);
        expect(ctx.doneWords()).toEqual([CLICKED]);
        expect(ctx.isSatisfied()).toBe(false);
    }, 20000);

    test('"say" without seconds and "switch costume" pass too', async () => {
        const ctx = await prepare(
            'blocks-l1-click-say',
            'ja',
            'when_clicked do\n  say("やあ")\n  switch_costume("costume1")\nend\n',
        );
        addCostume(ctx);
        await ctx.click();
        expect(await until(ctx.isSatisfied, 2000)).toBe(true);
    }, 20000);

    test('goes on after a saved project is loaded', async () => {
        const ctx = await prepare('blocks-l1-click-say', 'ja');
        const catId = ctx.cat.id;
        addCostume(ctx);
        await sleep(100);
        expect(ctx.doneWords()).toEqual([COSTUME]);
        const saved = vm.toJSON();
        await vm.loadProject(saved);
        const loaded = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === 'Sprite1');
        expect(loaded.id).not.toBe(catId);
        await sleep(100);
        expect(ctx.doneWords()).toEqual([COSTUME]);
        vm.runtime.startHats('event_whenthisspriteclicked', null, loaded);
        expect(await until(ctx.isSatisfied, 5000)).toBe(true);
        expect(ctx.doneWords()).toEqual([COSTUME, CLICKED, SAY, LOOK]);
    }, 20000);

    test.each([ROLES.SHIMARABY, ROLES.SHIMACAT])(
        '4-1 as %s: each phrase is done when that part of the program has run',
        async (role) => {
            const ctx = await prepare('chat-l4-send-once', 'ja', null, { role });
            vm.greenFlag();
            await sleep(100);
            expect(ctx.doneWords()).toEqual(
                ['緑の旗を押したら', 'シマラビが「メッセージを入力」と聞き'].map((w) =>
                    role === ROLES.SHIMACAT ? w.replace('シマラビ', 'シマネコ') : w,
                ),
            );
            await ctx.answer('hello');
            expect(await until(ctx.isSatisfied, 2000)).toBe(true);
        },
        20000,
    );
});
