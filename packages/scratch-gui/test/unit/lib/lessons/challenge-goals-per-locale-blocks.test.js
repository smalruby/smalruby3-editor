/**
 * 「プログラムを入れる」の code（locale ごと。Issue #1488）を、その locale の新しい作品に入れて
 * 本物の VM で動かし、チャレンジの操作をしたら goal を満たすかを確かめる。このファイルはブロックのレッスン（blocks-*）のチャレンジ。
 *
 * courses.test.js は code が変換できることと、goal がセリフの文字を許すことを別々に見ている。
 * ここでは両方をつなげて、ja / ja-Hira / en の code のセリフ・変数名・リスト名・メッセージ名が、
 * goal の条件に本当に合うかを見る（例: en の code が "Correct" と言っても 7 の goal が満たされるか）。
 * 見張りは本物の goal-monitor（attachGoalMonitor）を使う。
 *
 * レッスンのチャレンジの goal（「できた」）を本物の VM で確かめるテストの 1 つ。時間のかかるテストを
 * いくつかのファイルに分けて並べて走らせている（共通の部品は test/helpers/lesson-goal-run.js）。
 */
import { OPERATIONS } from '../../../helpers/lesson-goal-operations';
import { LOCALES, WAIT_FOR_GOAL_MS, prepareRun, quitVm, until } from '../../../helpers/lesson-goal-run';

describe('the code of every locale satisfies the goal when run in a new project of that locale', () => {
    let vm;

    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    const cases = [];
    Object.keys(OPERATIONS)
        .filter((id) => id.startsWith('blocks-'))
        .forEach((id) => LOCALES.forEach((locale) => cases.push([id, locale])));

    test.each(cases)(
        '%s (%s)',
        async (id, locale) => {
            const run = await prepareRun(id, locale);
            vm = run.vm;
            await OPERATIONS[id](run.ctx);
            expect(await until(run.isSatisfied, WAIT_FOR_GOAL_MS)).toBe(true);
        },
        20000,
    );

    // 「聞いて答えよう」は、答えのプログラムを「秒数 → 名前」の順に替えた。前の順（名前 → 秒数）で作った作品も「できた」のまま
    test.each([
        ['ja', 'なまえは？', '秒でした'],
        ['ja-Hira', 'なまえは？', 'びょうでした'],
        ['en', "What's your name?", ' seconds'],
    ])(
        'blocks-l1-ask-answer: a program of the former order (name, then seconds) satisfies the goal too (%s)',
        async (locale, question, seconds) => {
            const former =
                `when_clicked do\n  timer.reset\n  ask("${question}")\n  say(answer, 2)\n` +
                `  say(timer.value + "${seconds}", 2)\nend\n`;
            const run = await prepareRun('blocks-l1-ask-answer', locale, former);
            vm = run.vm;
            await OPERATIONS['blocks-l1-ask-answer'](run.ctx);
            expect(await until(run.isSatisfied, WAIT_FOR_GOAL_MS)).toBe(true);
        },
        20000,
    );

    // 秒数を先に言うので、名前を言っていた 2 秒が秒数に入らない
    test('blocks-l1-ask-answer: the seconds are the time until the answer', async () => {
        const run = await prepareRun('blocks-l1-ask-answer', 'ja');
        vm = run.vm;
        const says = [];
        vm.runtime.on('SAY', (target, type, text) => text && says.push(String(text)));
        await run.ctx.click();
        run.ctx.skipSeconds(3);
        await run.ctx.answer('たろう');
        expect(await until(run.isSatisfied, WAIT_FOR_GOAL_MS)).toBe(true);
        const seconds = says.find((text) => text.endsWith('秒でした'));
        expect(parseFloat(seconds)).toBeGreaterThanOrEqual(3);
        expect(parseFloat(seconds)).toBeLessThan(4.5);
        expect(says.indexOf(seconds)).toBeLessThan(says.lastIndexOf('たろう'));
    }, 20000);
});
