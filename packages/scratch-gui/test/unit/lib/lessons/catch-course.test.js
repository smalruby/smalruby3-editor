/**
 * コース「キャッチゲームをつくろう」（学級活動・総合・小学 5 年生〜・書籍の第 4 章への入り口・#2798）の仕様。
 * スクリプトの実行を答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。本物の VM で code を
 * 動かすのは challenge-goals-per-locale-catch.test.js。
 */
import { allowedBlockDefaults } from '../../../../src/lib/lessons/block-defaults';
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    SUBJECTS,
    courseSize,
    findChallenge,
    findCourse,
    localizeCode,
    validateCourse,
    validateQuiz,
} from '../../../../src/lib/lessons/courses';
import {
    createFacts,
    evaluateGoal,
    recordExecution,
    recordSay,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'catch-game-wo-tsukurou';
const IDS = ['catch-l1-bowl', 'catch-l1-fall', 'catch-l1-catch', 'catch-l1-score', 'catch-l1-clone'];
const challenge = (id) => findChallenge(id).challenge;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
const key = (name) => ({ hat: 'event_whenkeypressed', fields: { KEY_OPTION: name } });
const CLONE = { hat: 'control_start_as_clone', fields: {} };
// 1 回の実行を記録する。ops は [opcode, args] の並び
const record = (facts, trigger, ops) => {
    const run = startRun(facts, { trigger, targetId: 'apple' });
    ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
};
const times = (n, ops) => Array.from({ length: n }, () => ops).flat();
const FALL = [['control_repeat_until'], ['motion_changeyby', { DY: -5 }]];
const BOWL = ['sensing_touchingobject', { TOUCHINGOBJECTMENU: 'Bowl' }];
const EDGE = ['sensing_touchingobject', { TOUCHINGOBJECTMENU: '_edge_' }];
const evaluate = (id, runs, { says = [], variables = [] } = {}) => {
    const facts = createFacts();
    runs.forEach(([trigger, ops]) => record(facts, trigger, ops));
    says.forEach((text) => recordSay(facts, { text, targetId: 'apple' }));
    return evaluateGoal(challenge(id).goal, facts, { variables }).satisfied;
};
const score = (name, value) => ({ name, value, type: '', isStage: true });

describe('course "キャッチゲームをつくろう" (#2798)', () => {
    test('is a blocks course for 学級活動・小学 5 年生〜, in the category アプリ・ゲーム', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(course.audience).toEqual({ grades: [5, 6], subject: SUBJECTS.CLASS_ACTIVITIES });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('キャッチゲームをつくろう');
        expect(course.lessons.map((l) => l.id)).toEqual(['catch-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('has the 5 challenges: the first 3 are required and the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            'ボウルを左右に動かそう',
            'リンゴを落とそう',
            'キャッチしよう',
            '点数をつけよう',
            'たくさん落とそう',
        ]);
    });

    test('1 edits the bowl, and 2 to 5 edit the apple with the bowl program already in', () => {
        expect(challenge('catch-l1-bowl').setup).toEqual({
            sprites: ['Bowl', 'Apple'],
            code: 'when_flag_clicked do\n  go_to([0, -130])\nend\n',
        });
        IDS.slice(1).forEach((id) => {
            const c = challenge(id);
            expect(c.setup.sprites).toEqual(['Apple', 'Bowl']);
            expect(c.setup.spriteCodes).toEqual([{ sprite: 'Bowl', code: challenge('catch-l1-bowl').code }]);
            expect(c.spriteCodes).toEqual(c.setup.spriteCodes);
        });
        // 3 からは、前のチャレンジの答えから始める
        expect(challenge('catch-l1-catch').setup.code).toBe(challenge('catch-l1-fall').code);
        expect(challenge('catch-l1-score').setup.code).toBe(challenge('catch-l1-catch').code);
        expect(challenge('catch-l1-clone').setup.code).toBe(challenge('catch-l1-score').code);
    });

    test('every challenge has a valid goal, a code and hints', () => {
        IDS.map(challenge).forEach((c) => {
            expect(validateGoal(c.goal)).toEqual([]);
            expect(c.code).toBeTruthy();
            expect(c.steps.length).toBeGreaterThan(2);
            expect(c.debug).toHaveLength(2);
        });
    });

    test('the code of each locale uses the words of that locale', () => {
        expect(localizeCode(challenge('catch-l1-catch').code, 'en')).toMatch(/say\("Caught!", 1\)/);
        expect(localizeCode(challenge('catch-l1-score').code, 'ja')).toMatch(/\$得点 \+= 1/);
        expect(localizeCode(challenge('catch-l1-score').code, 'ja-Hira')).toMatch(/\$とくてん \+= 1/);
        expect(localizeCode(challenge('catch-l1-clone').code, 'en')).toMatch(
            /create_clone\("_myself_"\)[\s\S]*when_start_as_a_clone do[\s\S]*delete_this_clone/,
        );
    });

    test('the palette starts "touching" with the edge in 2 and the bowl in 3 (the menu is a shadow input)', () => {
        const touching = (id) =>
            allowedBlockDefaults(challenge(id).allowedBlocks, 'ja').sensing_touchingobject.inputs.TOUCHINGOBJECTMENU;
        expect(touching('catch-l1-fall')).toBe('_edge_');
        expect(touching('catch-l1-catch')).toBe('Bowl');
        expect(allowedBlockDefaults(challenge('catch-l1-catch').allowedBlocks, 'en').looks_sayforsecs.inputs).toEqual(
            {
                MESSAGE: 'Caught!',
                SECS: '1',
            },
        );
    });

    test('the quizzes of the required challenges are valid', () => {
        ['catch-l1-fall', 'catch-l1-catch'].forEach((id) => expect(validateQuiz(challenge(id).quiz)).toEqual([]));
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.catch-game-wo-tsukurou|lesson\.catch-|challenge\.catch-|material\.kirakira-ruby-ch4)/.test(
                id,
            ),
        );
        expect(ids.length).toBeGreaterThan(40);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, jaHira: typeof jaHira[id] }).toEqual({ id, jaHira: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
        expect(
            Object.keys(en)
                .filter((id) => /^gui\.lessons\.challenge\.catch-/.test(id))
                .sort(),
        ).toEqual(ids.filter((id) => /^gui\.lessons\.challenge\.catch-/.test(id)).sort());
    });
});

describe('the goals of the course "キャッチゲームをつくろう" (#2798)', () => {
    test('1 ボウル: the right arrow increases x and the left arrow decreases x', () => {
        const right = [key('right arrow'), [['motion_changexby', { DX: 10 }]]];
        const left = [key('left arrow'), [['motion_changexby', { DX: -10 }]]];
        expect(evaluate('catch-l1-bowl', [right, left])).toBe(true);
        expect(evaluate('catch-l1-bowl', [right])).toBe(false);
        // 左のキーでも右へ動く（マイナスを付け忘れた）
        expect(evaluate('catch-l1-bowl', [right, [key('left arrow'), [['motion_changexby', { DX: 10 }]]]])).toBe(
            false,
        );
        // 上下の矢印で y を変えた
        expect(
            evaluate('catch-l1-bowl', [
                [key('up arrow'), [['motion_changeyby', { DY: 10 }]]],
                [key('down arrow'), [['motion_changeyby', { DY: -10 }]]],
            ]),
        ).toBe(false);
    });

    test('2 落とす: repeats until the edge, decreasing y, then hides', () => {
        const drop = [
            ['motion_gotoxy', { X: 0, Y: 140 }],
            ['looks_show'],
            ...times(3, [...FALL, EDGE]),
            ['looks_hide'],
        ];
        expect(evaluate('catch-l1-fall', [[FLAG, drop]])).toBe(true);
        // 隠さない
        expect(evaluate('catch-l1-fall', [[FLAG, drop.slice(0, -1)]])).toBe(false);
        // 上へ動く（y を増やす）
        expect(
            evaluate('catch-l1-fall', [
                [FLAG, [['control_repeat_until'], ['motion_changeyby', { DY: 5 }], ['looks_hide']]],
            ]),
        ).toBe(false);
        // 「ずっと」で落とした（〜まで繰り返すを使っていない）
        expect(
            evaluate('catch-l1-fall', [
                [FLAG, [['control_forever'], ['motion_changeyby', { DY: -5 }], ['looks_hide']]],
            ]),
        ).toBe(false);
    });

    test('3 キャッチ: checks touching the bowl in the falling loop, and says キャッチ', () => {
        const fall = [...FALL, BOWL, ['looks_sayforsecs'], ['looks_hide']];
        expect(evaluate('catch-l1-catch', [[FLAG, fall]], { says: ['キャッチ！'] })).toBe(true);
        expect(evaluate('catch-l1-catch', [[FLAG, fall]], { says: ['Caught!'] })).toBe(true);
        // 言っていない（ボウルで受けていない）
        expect(evaluate('catch-l1-catch', [[FLAG, fall]])).toBe(false);
        // ちがうことを言った
        expect(evaluate('catch-l1-catch', [[FLAG, fall]], { says: ['やった'] })).toBe(false);
        // ボウルではなく端に触れたかだけを調べた
        expect(evaluate('catch-l1-catch', [[FLAG, [...FALL, EDGE]]], { says: ['キャッチ！'] })).toBe(false);
    });

    test('4 得点: the score reaches 3, with forever and a random place', () => {
        const game = [
            ['data_setvariableto'],
            ['control_forever'],
            ['operator_random', { FROM: -200, TO: 200 }],
            ...FALL,
            BOWL,
            ['data_changevariableby', { VALUE: 1 }],
        ];
        expect(evaluate('catch-l1-score', [[FLAG, game]], { variables: [score('得点', 3)] })).toBe(true);
        expect(evaluate('catch-l1-score', [[FLAG, game]], { variables: [score('score', 5)] })).toBe(true);
        expect(evaluate('catch-l1-score', [[FLAG, game]], { variables: [score('とくてん', 2)] })).toBe(false);
        // 同じ場所から落とした（乱数を使っていない）
        expect(
            evaluate('catch-l1-score', [[FLAG, game.filter(([opcode]) => opcode !== 'operator_random')]], {
                variables: [score('得点', 3)],
            }),
        ).toBe(false);
    });

    test('5 クローン: makes 3 clones from the flag, and a clone falls and deletes itself', () => {
        const maker = [FLAG, [['looks_hide'], ...times(3, [['control_create_clone_of'], ['control_wait']])]];
        const clone = [CLONE, [['looks_show'], ...FALL, EDGE, ['looks_hide'], ['control_delete_this_clone']]];
        expect(evaluate('catch-l1-clone', [maker, clone])).toBe(true);
        // クローンを 2 つしか作っていない
        expect(evaluate('catch-l1-clone', [[FLAG, times(2, [['control_create_clone_of']])], clone])).toBe(false);
        // クローンを削除しない
        expect(evaluate('catch-l1-clone', [maker, [CLONE, [...FALL, EDGE]]])).toBe(false);
        // クローンが落ちない
        expect(evaluate('catch-l1-clone', [maker, [CLONE, [['control_delete_this_clone']]]])).toBe(false);
    });
});
