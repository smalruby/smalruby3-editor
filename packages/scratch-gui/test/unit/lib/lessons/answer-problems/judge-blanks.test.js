// 空欄の判定。まちがいの数・思いちがいの理由・いまの表示とめざす表示の比べ。
import { ARRAY_INDEX } from '../../../../../src/lib/lessons/answer-problems/array-index';
import { ANSWER_RESULTS } from '../../../../../src/lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../../../../src/lib/lessons/answer-problems/judge-blanks';
import { findStep } from '../../../../../src/lib/lessons/answer-problems/problem-program';
import '../../../../helpers/performance-marks';

const step = findStep(ARRAY_INDEX, 'array-index-l1-blank');
const judge = (values) => judgeBlanks(ARRAY_INDEX, step, values);

test('tells the blanks which are not chosen yet, in the order of the program', async () => {
    expect(await judge({ イ: 'i' })).toMatchObject({ kind: ANSWER_RESULTS.EMPTY, keys: ['ア', 'ウ'] });
    expect(await judge({ ア: '', イ: 'i', ウ: 'i' })).toMatchObject({ kind: ANSWER_RESULTS.EMPTY, keys: ['ア'] });
});

test('the right choices show the goal', async () => {
    expect(await judge(step.key)).toMatchObject({
        kind: ANSWER_RESULTS.RIGHT,
        wrongCount: 0,
        rows: [{ now: '最低22度', goal: '最低22度', same: true }],
    });
});

test('wrong choices tell how many, why, and what is shown now', async () => {
    const judged = await judge({ ...step.key, ア: 'Kion[i - 1]' });
    expect(judged).toMatchObject({
        kind: ANSWER_RESULTS.WRONG,
        wrongCount: 1,
        reasons: [step.why.ア['Kion[i - 1]']],
    });
    expect(judged.rows).toEqual([{ now: '最低23度', goal: '最低22度', same: false }]);
    expect(await judge({ ア: 'Kion[1]', イ: 'ichiban', ウ: 'i' })).toMatchObject({ wrongCount: 3, reasons: [] });
});

test('choices which stop the program are wrong, with the line', async () => {
    const judged = await judge({ ア: 'Kion[ichiban]', イ: 'Kion[i]', ウ: 'ichiban' });
    expect(judged.kind).toBe(ANSWER_RESULTS.WRONG);
    expect(judged.record.error).toMatchObject({ line: 4 });
});
