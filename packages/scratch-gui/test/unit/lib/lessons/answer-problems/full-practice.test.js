// コース「通し練習」のデータの検査。コースによらない検査は test/helpers/answer-problem-checks.js。
//
// expected-runs-full-practice.json は、VM とは別の道具（材料の自作の実行器）と、手で作った表から作った（まだ何も入れていない変数は、エディタと同じく 0 とみなす）。問題のデータを変えたら、手で確かめて直す。
import { FULL_PRACTICE } from '../../../../../src/lib/lessons/answer-problems/full-practice';
import { ANSWER_RESULTS } from '../../../../../src/lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../../../../src/lib/lessons/answer-problems/judge-blanks';
import {
    answerProgramOf,
    askedAnswers,
    findStep,
    goalOf,
    sourceOf,
    tableOf,
} from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';
import { courseLessons, findCourse } from '../../../../../src/lib/lessons/courses';
import { describeProblems, problemsOf } from '../../../../helpers/answer-problem-checks';
import expected from './expected-runs-full-practice.json';

describeProblems([FULL_PRACTICE], expected);

const ROUNDS = FULL_PRACTICE.lessons.map(({ id, steps }) => [id, ...steps]);
const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

/** 正しいプログラムを動かした記録。 */
const runRight = (step, probe) =>
    runProgram(sourceOf(FULL_PRACTICE, answerProgramOf(step)), probe ? { probe } : undefined);

describe('the points and the shape of each time (A1)', () => {
    test.each(ROUNDS)('%s: 7, 9 and 9 points, 25 in all', (_id, ...steps) => {
        expect(steps.map(({ points }) => sum(Object.values(points)))).toEqual([7, 9, 9]);
    });

    test('the first and the third ask for the same number and kinds of answers, with the same points', () => {
        const shapeOf = ([, table, blank, extend]) => [
            table.given.slice(0, 5),
            table.labels,
            [blank, extend].map(({ blanks, carried = null }) => [
                Object.entries(blanks).map(([name, options]) => [name, options.length]),
                carried && carried.names,
            ]),
            [table, blank, extend].map(({ points, questions = [] }) => [
                points,
                questions.map(({ key, of, options = [] }) => [key, of, options.length]),
            ]),
        ];
        expect(shapeOf(ROUNDS[2])).toEqual(shapeOf(ROUNDS[0]));
    });

    test('the lesson of a similar shape is one of the courses', () => {
        const names = problemsOf([FULL_PRACTICE]).map(([id, , { similar }]) => {
            const course = findCourse(similar.replace(/-l\d+$/, ''));
            return [id, courseLessons(course).some((lesson) => lesson.id === similar)];
        });
        expect(names.filter(([, isFound]) => !isFound)).toEqual([]);
    });
});

describe('the answers', () => {
    const answersOf = async (step) =>
        Object.fromEntries((await askedAnswers(FULL_PRACTICE, step)).map((field) => [field.key, field.expected]));

    test.each([
        ['full-practice-l1', ['3回、最後は3人'], ['10人乗り、空き1人分'], { キ: 5, セ: 10 }],
        ['full-practice-l2', ['駅2に3台'], ['余り17台'], { キ: 2, セ: 17, ソ: 2 }],
        ['full-practice-l3', ['3日め、9ページ'], ['上限14ページ、余り1ページ'], { キ: 3, セ: 14 }],
    ])('%s: what the right programs show, and the questions', async (id, second, third, answers) => {
        const [table, blank, extend] = ROUNDS.find(([name]) => name === id).slice(1);
        expect(await goalOf(FULL_PRACTICE, blank)).toEqual(second);
        expect(await goalOf(FULL_PRACTICE, extend)).toEqual(third);
        expect({ ...(await answersOf(table)), ...(await answersOf(extend)) }).toMatchObject(answers);
    });

    // 書いた答え（of: 'written'）の根拠
    test.each([
        ['full-practice-l1', 'Ninzu', 'teiin', 'kai'],
        ['full-practice-l3', 'Peiji', 'jougen', 'hi'],
    ])('%s: キ is what is left of all the times', async (id, each, limit, times) => {
        const blank = findStep(FULL_PRACTICE, `${id}-blank`);
        const { steps } = await runRight(blank);
        const { vars } = steps[steps.length - 1];
        const { キ: left } = await answersOf(findStep(FULL_PRACTICE, `${id}-table`));
        expect(left).toBe(vars[limit] * vars[times] - sum(vars[each]));
    });

    test('full-practice-l2: キ is the station the program shows', async () => {
        const { steps } = await runRight(findStep(FULL_PRACTICE, 'full-practice-l2-blank'));
        expect((await answersOf(findStep(FULL_PRACTICE, 'full-practice-l2-table'))).キ).toBe(
            steps[steps.length - 1].vars.sukunai,
        );
    });

    test('ソ of the first and the third: only the reason chosen is true', async () => {
        const rowsOf = async (id, line, cols) => (await runRight(findStep(FULL_PRACTICE, id), { line, cols })).rows;
        const seats = Object.fromEntries(
            (await rowsOf('full-practice-l1-extend', 12, ['teiin', 'kai', 'aki'])).map((row) => [row[0], row]),
        );
        expect([seats[10], seats[11]]).toEqual([
            [10, 2, 1],
            [11, 2, 3],
        ]);
        const pages = Object.fromEntries(
            (await rowsOf('full-practice-l3-extend', 12, ['jougen', 'hi', 'amari'])).map((row) => [row[0], row]),
        );
        expect([pages[13], pages[14]]).toEqual([
            [13, 3, 12],
            [14, 2, 1],
        ]);
    });

    test('ソ of the second: 2 bicycles are enough for station 2, and 1 is not', async () => {
        const step = findStep(FULL_PRACTICE, 'full-practice-l2-extend');
        const least = async (bicycles) => {
            const program = answerProgramOf(step).replace('Dai = [5, 5,', `Dai = [5, ${bicycles},`);
            const { rows } = await runProgram(sourceOf(FULL_PRACTICE, program), {
                probe: { line: 6, cols: ['Dai[2]'] },
            });
            return Math.min(...rows.flat());
        };
        expect([await least(2), await least(1)]).toEqual([0, -1]);
    });
});

// 「何台まで減らせたか」は、残る台数（3 台）とも読め、まちがいの選択肢 5 - Saitei[s] の表示（3）と合ってしまう
test('the third of the second asks how many bicycles can be taken away, not how many are left', async () => {
    const step = findStep(FULL_PRACTICE, 'full-practice-l2-extend');
    expect(step.text[0]).toContain('朝の台数を、4 つの駅で合わせて何台減らしても足りたかを調べます。');
    expect(step.text.join('')).not.toContain('何台まで');
    const { record } = await judgeBlanks(FULL_PRACTICE, step, { ...step.key, ス: '5 - Saitei[s]' });
    expect(record.out).toEqual(['余り3台']);
});

// どれも、別の読み方をすると答えが変わる文だったので、1 通りに読める言い方を保つ
test.each([
    // 「あと何人乗れたか・何ページ読めたか」は、次の班・章が入らない回を 0 とも数えられる（第 3 回は 3 が 1 になる）
    ['full-practice-l1-table', 'キ', '「空き」は、その回で、定員まであと何人分残っているかです。'],
    ['full-practice-l3-table', 'キ', '「余り」は、その日に、上限まであと何ページ残っているかです。'],
    // 表で 6 章の欄が空いているので、6 章を数えないとも読める（3 が 10 になる）
    ['full-practice-l3-table', 'キ', '6 章まで読み終えたとき、3 日分の余りを合わせると、何ページですか。'],
    // 「足りなくならない」は、1 台は残すとも読める（2 が 3 になる）
    [
        'full-practice-l2-extend',
        'ソ',
        '借りる人が来たときに、いつも借りられるようにするには、朝に何台あればよいですか',
    ],
])('%s %s can be read in only one way: %s', (id, key, words) => {
    const { text } = findStep(FULL_PRACTICE, id).questions.find((question) => question.key === key);
    expect(text).toContain(words);
});

describe('nothing tells the answers before they are written', () => {
    test.each(ROUNDS)('%s: the words of the subject have none of the answers', (_id, table, blank, extend) => {
        expect(table.src.split('\n').every((row) => row.startsWith('# '))).toBe(true);
        const comment = table.src.replace(/\n?# /g, '').replace(/ /g, '');
        // 題材の文は、問 1 のコメントと、問 2・問 3 の「問題のはじめの文」で同じ
        [blank, extend].forEach(({ story }) => expect(comment).toContain(story.join('').replace(/ /g, '')));
        const said = [...table.text, ...table.questions.map(({ text }) => text), ...blank.story].join('');
        [...Object.values(blank.key), ...Object.values(extend.key)]
            .filter((answer) => answer.length > 1)
            .forEach((answer) => expect(said).not.toContain(answer));
    });

    test.each(ROUNDS)('%s: the third shows no answer of the second outside its blanks', (_id, _t, blank, extend) => {
        const isStart = (row) => /^\s*\w+ = 0$/.test(row);
        const rows = extend.src.split('\n').filter((row) => !isStart(row));
        extend.carried.names
            .map((name) => blank.key[name])
            .forEach((answer) => expect(rows.filter((row) => row.includes(answer))).toEqual([]));
    });
});

describe('the third carries the blanks of the second (A5)', () => {
    test.each(ROUNDS)('%s: on the same lines, with the same names and choices', (_id, _table, blank, extend) => {
        const { from, names } = extend.carried;
        expect(from).toBe(blank.id);
        const rowsOf = ({ src }, name) =>
            src
                .split('\n')
                .filter((row) => row.includes(`【${name}】`))
                .map((row) => row.trim());
        names.forEach((name) => {
            expect(rowsOf(extend, name)).toEqual(rowsOf(blank, name));
            expect(rowsOf(extend, name)).not.toEqual([]);
            expect([name, extend.blanks[name], extend.key[name]]).toEqual([
                name,
                blank.blanks[name],
                blank.key[name],
            ]);
            expect(Object.keys(extend.points)).not.toContain(name);
        });
    });

    // 引き継いだ空欄もまちがえると、たまたまめざす表示になる組（6 つの空欄の総当たりで見つけた 5 組の全部）
    test.each([
        ['full-practice-l1-extend', { ク: 'notta > teiin', ケ: 'notta = Ninzu[i]' }],
        ['full-practice-l1-extend', { ク: 'notta > teiin', コ: 'Ninzu[i] + 1' }],
        ['full-practice-l1-extend', { ク: 'notta > teiin', ケ: 'notta = notta - Ninzu[i]' }],
        ['full-practice-l2-extend', { ク: 'Kashi[1]', シ: 'Saitei[s] = s' }],
        ['full-practice-l2-extend', { ク: 'Kashi[1]', サ: 'Dai[s] < s', シ: 'Saitei[s] = s' }],
    ])('%s with %o shows the goal by chance, and is not right', async (id, wrong) => {
        const step = findStep(FULL_PRACTICE, id);
        const judged = await judgeBlanks(FULL_PRACTICE, step, { ...step.key, ...wrong });
        expect(judged).toMatchObject({
            kind: ANSWER_RESULTS.WRONG,
            isByChance: true,
            wrongCount: Object.keys(wrong).length,
        });
        expect(judged.rows.every(({ same }) => same)).toBe(true);
    });
});

test('the cells which stay empty have no value and are not asked', async () => {
    const step = findStep(FULL_PRACTICE, 'full-practice-l3-table');
    const { rows } = await tableOf(FULL_PRACTICE, step);
    expect(rows[5]).toEqual([6, 7, null, null]);
});
