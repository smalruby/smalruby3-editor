/**
 * 「プログラムを入れる」の code（locale ごと。Issue #1488）を、その locale の新しい作品に入れて
 * 本物の VM で動かし、チャレンジの操作をしたら goal を満たすかを確かめる。このファイルはコース「AI に見分けさせよう」（tm-*・#3701）のチャレンジ。
 * カメラと Teachable Machine のモデルは使わないので、見分けた結果を返すブロックの関数を差しかえて動かす（lesson-goal-operations.js）。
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
        .filter((id) => id.startsWith('tm-'))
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
});
