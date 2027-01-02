/* eslint-env jest */
// 答えを書く問題のデータの検査（コースによらないもの）。どの問題も、答えが 1 つに決まり、画面の判定と合う。
// 1 つのテストファイルが長くならないように、コースごとのテストから呼ぶ。
import ANSWER_PANELS from '../../src/components/lesson-answer/answer-panels.jsx';
import { EDIT_REASONS, checkEdit, planEdit, replaceNumbers } from '../../src/lib/lessons/answer-problems/edit-judge';
import { ANSWER_RESULTS } from '../../src/lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../src/lib/lessons/answer-problems/judge-blanks';
import {
    countAnswers,
    findStep,
    goalOf,
    programOf,
    sourceOf,
    tableOf,
} from '../../src/lib/lessons/answer-problems/problem-program';
import { saysTable, validateProblemCourse } from '../../src/lib/lessons/answer-problems/problem-shape';
import { runProgram } from '../../src/lib/lessons/answer-problems/run-program';
import './performance-marks';

/** 空欄の選び方の総当たり。引き継いだ空欄は、正しい答えのまま（もとの問題で総当たりする）。 */
const allPicks = ({ blanks, carried, key }) =>
    Object.entries(blanks).reduce(
        (picks, [name, options]) => {
            const tried = carried && carried.names.includes(name) ? [key[name]] : options;
            return picks.flatMap((pick) => tried.map((option) => ({ ...pick, [name]: option })));
        },
        [{}],
    );

/** 記録を、期待値の表と同じ形にする。 */
const briefOf = ({ steps, out, error }) => ({
    order: steps
        .map(({ line }) => line)
        .filter((line) => line !== null)
        .join(' '),
    out,
    ...(error ? { stop: error.line } : {}),
});

/**
 * コースの問題を並べる。
 * @param {Array<object>} courses - 問題のコース。
 * @returns {Array<Array>} `[問題の id, コース, 問題]`。
 */
export const problemsOf = (courses) =>
    courses.flatMap((course) =>
        course.lessons.flatMap((lesson) => lesson.steps.map((step) => [step.id, course, step])),
    );

/**
 * データの検査を足す。
 * @param {Array<object>} courses - 問題のコース。
 * @param {object} expected - 行の順・表示・止まる行・表の値（VM とは別に求めたもの）。
 * @param {object} [saysGoal] - 問題文が、めざす表示をそのまま書かずにまとめている問題の id → 代わりに書いてあるはずの文。
 */
export const describeProblems = (courses, expected, saysGoal = {}) => {
    const ALL = problemsOf(courses);
    const ofKind = (kind) => ALL.filter(([, , step]) => step.kind === kind);
    // その種類の問題が無いコースでは、その検査を足さない（空の test.each は落ちる）
    const eachOf = (rows) => (rows.length > 0 ? test.each(rows) : () => {});
    // ほかの問のプログラムから取る表（probeOf）の問題には、動かすプログラムが無い
    const isRun = ([, , { probeOf }]) => !probeOf;

    test.each(courses.map((course) => [course.id, course]))(
        '%s has the shape of the problems',
        async (_id, course) => {
            expect(await validateProblemCourse(course)).toEqual([]);
        },
    );

    // 名前を書きまちがえると、画面に何も出ない
    test('every panel the problems ask for is there', () => {
        const missing = ALL.flatMap(([id, , { panels = [] }]) =>
            panels.filter(({ kind }) => !(kind in ANSWER_PANELS)).map(({ kind }) => `${id}: ${kind}`),
        );
        expect(missing).toEqual([]);
    });

    describe('the record of the VM: the lines in order, what is shown, and where it stops (A14)', () => {
        eachOf([...ofKind('table').filter(isRun), ...ofKind('count')])('%s', async (id, course, step) => {
            expect(briefOf(await runProgram(sourceOf(course, programOf(course, step))))).toEqual(
                expected.programs[id],
            );
        });

        eachOf(ofKind('edit'))(
            '%s, before and after it is written, also with the other numbers',
            async (id, course, step) => {
                const programs = {
                    src: step.src,
                    answer: step.answer,
                    ...Object.fromEntries(step.alt.map((alt, i) => [`alt${i}`, replaceNumbers(step.answer, alt)])),
                };
                const records = {};
                for (const [name, program] of Object.entries(programs)) {
                    records[name] = briefOf(await runProgram(sourceOf(course, program)));
                }
                expect(records).toEqual(expected.edits[id]);
            },
        );
    });

    describe('the tables', () => {
        eachOf(ofKind('table'))('%s has its values (A12)', async (id, course, step) => {
            expect((await tableOf(course, step)).rows).toEqual(expected.tables[id]);
        });

        eachOf(ofKind('table'))('%s asks for at least one value in each table', async (_id, course, step) => {
            const { rows, given } = await tableOf(course, step);
            expect(given.map((row) => row.length)).toEqual(rows.map((row) => row.length));
            expect(given.flat()).toContain(0);
        });

        test.each(ALL.filter(([, , step]) => saysTable(step)))(
            '%s says 表, and the screen has one (A5)',
            async (_id, course, step) => {
                expect(await tableOf(course, step)).not.toBeNull();
            },
        );

        test.each(ALL.filter(([, , step]) => step.showTable && saysTable(step)))(
            '%s with its table taken off is told (A5)',
            async (id, course, step) => {
                const steps = course.lessons.flatMap((lesson) => lesson.steps);
                const without = steps.map((other) => (other === step ? { ...step, showTable: null } : other));
                const broken = { ...course, lessons: [{ ...course.lessons[0], steps: without }] };
                const problems = await validateProblemCourse(broken);
                expect(problems.some((problem) => problem.startsWith(`${id}: showTable`))).toBe(true);
            },
        );

        test.each(ALL.filter(([, , step]) => step.showTable && step.src))(
            '%s has the same data as the table it shows',
            (_id, course, step) => {
                const firstData = (program) => program.split('\n').find((row) => /= \[/.test(row));
                const shown = findStep(course, step.showTable);
                const owner = shown.probeOf ? findStep(course, shown.probeOf) : shown;
                expect(firstData(step.src)).toBe(firstData(programOf(course, owner)));
            },
        );
    });

    describe('the answers of the counts', () => {
        eachOf(ofKind('count'))('%s has a table and whole numbers for its answers', async (_id, course, step) => {
            expect(await tableOf(course, step)).not.toBeNull();
            (await countAnswers(course, step)).forEach((n) => expect(n).toBeGreaterThan(0));
        });
    });

    describe('the choices of the blanks', () => {
        eachOf(ofKind('blank'))('%s has just one right set of choices (A7)', async (id, course, step) => {
            Object.values(step.blanks).forEach((options) => expect(new Set(options).size).toBe(4));
            const shown = {};
            const right = [];
            for (const pick of allPicks(step)) {
                const { isByChance, kind, record } = await judgeBlanks(course, step, pick);
                shown[Object.values(pick).join(' | ')] = record.error ? record.error.line : record.out.join('\n');
                if (kind === ANSWER_RESULTS.RIGHT || isByChance) right.push(pick);
            }
            expect(right).toEqual([step.key]);
            // 選び方ごとの表示か、止まる行
            expect(shown).toEqual(expected.blanks[id]);
        });
    });

    describe('the programs to write', () => {
        const passes = async (course, step, program) => (await checkEdit(course, step, program)).ok;

        eachOf(ofKind('edit'))(
            '%s: the answer is right, the program before is not (A8)',
            async (_id, course, step) => {
                expect(await checkEdit(course, step, step.answer)).toMatchObject({ ok: true, reason: null });
                const before = await checkEdit(course, step, step.src);
                expect(before.ok).toBe(false);
                expect(before.reason).toBe(before.error ? EDIT_REASONS.ERROR : EDIT_REASONS.OUTPUT);
            },
        );

        eachOf(ofKind('edit'))('%s: the text says every line of the goal', async (_id, course, step) => {
            (saysGoal[step.id] || (await goalOf(course, step))).forEach((line) =>
                expect(step.text.join('')).toContain(line),
            );
        });

        eachOf(ofKind('edit'))('%s: the other numbers change the goal', async (_id, course, step) => {
            const goals = [];
            for (const { answer } of planEdit(course, step, step.answer).runs) {
                goals.push((await runProgram(answer)).out.join('\n'));
            }
            const [goal, ...others] = goals;
            expect(others.length).toBeGreaterThan(0);
            others.forEach((other) => expect(other).not.toBe(goal));
        });

        eachOf(ofKind('edit').filter(([, , step]) => step.traps))(
            '%s: the traps are not right',
            async (_id, course, step) => {
                for (const [from, to] of step.traps) {
                    // まちがいは、答えを直しそこねた形か、はじめのプログラムをまちがえて直した形
                    const wrong = [step.answer, step.src]
                        .filter((program) => program.includes(from))
                        .map((program) => program.replace(from, to));
                    expect(wrong.length).toBeGreaterThan(0);
                    for (const program of wrong) {
                        expect([program, await passes(course, step, program)]).toEqual([program, false]);
                    }
                }
            },
        );

        eachOf(ofKind('edit'))('%s: the goal written as it is is not right', async (_id, course, step) => {
            const shows = (await goalOf(course, step)).map((line) => `表示する("${line}")`);
            const keep = step.src.split('\n').filter((row) => step.alt.some(([from]) => row.includes(from)));
            const kept = keep.flatMap((row) => (row.endsWith(':') ? [row, '    x = 0'] : [row]));
            expect((await checkEdit(course, step, shows.join('\n'))).reason).toBe(EDIT_REASONS.MISSING_LINE);
            const withNumbers = await checkEdit(course, step, ['mizu = 100', ...kept, ...shows].join('\n'));
            expect(withNumbers.reason).toBe(EDIT_REASONS.OTHER_NUMBERS);
        });

        // 見た目だけのちがい。どの問題でも、答えのプログラムを次のように書きかえたものは正解
        const RESTYLES = [
            [
                'the variables have other names',
                (program) =>
                    program.replace(/"[^"]*"|\b[A-Za-z]\w*/g, (word) =>
                        word[0] === '"' || ['and', 'or', 'not'].includes(word) ? word : `${word}2`,
                    ),
            ],
            ['there are no spaces after the commas', (program) => program.replace(/, /g, ',')],
            ['there are spaces at the ends of the lines', (program) => program.replace(/$/gm, '  ')],
            [
                'there are empty lines and comments',
                (program) => program.replace(/^( *)(.*)$/gm, '\n$1# めも\n$1$2 # 1 を足す'),
            ],
            [
                'there is a line break after every bracket and comma',
                (program) => program.replace(/"[^"]*"|[[(,]/g, (part) => (part[0] === '"' ? part : `${part}\n  `)),
            ],
            [
                'the numbers are full-width',
                (program) =>
                    program.replace(/[0-9](?=[^"]*(?:"[^"]*"[^"]*)*$)/g, (n) =>
                        String.fromCharCode(n.charCodeAt(0) + 0xfee0),
                    ),
            ],
        ];
        eachOf(
            ofKind('edit').flatMap(([id, ...rest]) =>
                RESTYLES.map(([name, restyle]) => [id, name, restyle, ...rest]),
            ),
        )('%s: right when %s', async (_id, _name, restyle, course, step) => {
            const program = restyle(step.answer);
            expect(program).not.toBe(step.answer);
            const { reason, error } = await checkEdit(course, step, program);
            expect({ program, reason, error }).toEqual({ program, reason: null, error: null });
        });
    });
};
