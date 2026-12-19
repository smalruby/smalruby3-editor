/**
 * コース「センサーでロボットを動かそう」（小学 4〜6 年・小学校の情報の領域・#3699）の仕様。
 * 判定は AkaDako（g2s）・micro:bit More のブロックの記録で見る（LED が光ったかは見られない）。スクリプトの実行を
 * 答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。本物の VM で code を動かすのは
 * challenge-goals-per-locale-sensor.test.js。
 */
import { courseEquipment } from '../../../../src/lib/classroom-course-picker';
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
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'sensor-robot-wo-ugokasou';
const IDS = ['sensor-l1-button', 'sensor-l1-night-light', 'sensor-l1-fix', 'sensor-l1-colors', 'sensor-l1-and'];
const challenge = (id) => findChallenge(id).challenge;
const FLAG = 'event_whenflagclicked';
const WHITE = '0xff, 0xff, 0xff';
const YELLOW = '0xff, 0xff, 0';

const run = (facts, hat, ops) => {
    const r = startRun(facts, { trigger: { hat }, targetId: 'cat' });
    ops.forEach(([opcode, args]) => recordExecution(facts, r, opcode, args || {}));
};
// runs: [hat, ops] の並び（1 つが 1 回の実行）
const satisfied = (id, runs) => {
    const facts = createFacts();
    runs.forEach(([hat, ops]) => run(facts, hat, ops));
    return evaluateGoal(challenge(id).goal, facts, { variables: [] }).satisfied;
};
const ON = (color = WHITE) => ['g2s_neoPixelFillColor', { CONNECTOR: '7', COLOR: color, BRIGHTNESS: 50 }];
const SHOW = ['g2s_neoPixelShow'];
const OFF = ['g2s_neoPixelClear', { CONNECTOR: '7' }];
const FOREVER = ['control_forever'];
const IF_ELSE = ['control_if_else'];
const BUTTON = ['g2s_digitalIsHigh', { CONNECTOR: 'A' }];
const LIGHT = ['g2s_getAnalogBrightness'];
const LT = ['operator_lt', { OPERAND1: 10, OPERAND2: 30 }];
const MOTION = ['g2s_motionSensorValue'];

describe('course "センサーでロボットを動かそう" (#3699)', () => {
    test('is a blocks course for 小学 4〜6 年, in the category ハードウェア', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.HARDWARE);
        expect(course.audience).toEqual({ grades: [4, 6], subject: SUBJECTS.GENERAL });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('センサーでロボットを動かそう');
        expect(course.lessons.map((l) => l.id)).toEqual(['sensor-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('needs an AkaDako on the desk (the equipment on the course list of the classroom)', () => {
        expect(courseEquipment(findCourse(COURSE_ID))).toEqual(['akadako']);
        expect(ja['gui.classroom.lessonCourses.equipment.akadako']).toBe('AkaDako が要る');
        expect(jaHira['gui.classroom.lessonCourses.equipment.akadako']).toBe('AkaDako がいる');
        expect(en['gui.classroom.lessonCourses.equipment.akadako']).toBe('Needs an AkaDako');
    });

    test('has the 5 challenges: button → dark → fix are required, the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            'ボタンで LED をつけよう',
            '暗くなったらつけよう',
            'なおそう: 人が来たら光るライト',
            '明るさで色を変えよう',
            '暗くて人が来たときだけつけよう',
        ]);
    });

    test('every challenge loads the AkaDako extension and has a goal, a code and hints', () => {
        IDS.map(challenge).forEach((c) => {
            expect(c.setup.extensions).toEqual(['g2s']);
            expect(validateGoal(c.goal)).toEqual([]);
            expect(localizeCode(c.code, 'ja')).toMatch(/akadako\./);
            expect(c.steps.length).toBeGreaterThan(2);
            expect(c.debug).toHaveLength(2);
        });
    });

    test('the first hint of challenge 1 tells how to connect the AkaDako', () => {
        const [first] = challenge('sensor-l1-button').steps;
        expect(first.blocks).toBeFalsy();
        expect(ja[first.title.id]).toMatch(/つなご/);
    });

    test('the fix challenge starts with the program that checks only once, and shows the diagram', () => {
        const fix = challenge('sensor-l1-fix');
        expect(fix.setup.code).toMatch(/^when_flag_clicked do\n {2}if akadako\.motion_sensor_value == 1/);
        expect(fix.setup.code).not.toMatch(/loop do/);
        expect(fix.code).toMatch(/loop do/);
        expect(fix.activityDiagram).toBe(true);
    });

    test('the quizzes are valid', () => {
        ['sensor-l1-button', 'sensor-l1-night-light', 'sensor-l1-fix'].forEach((id) =>
            expect(validateQuiz(challenge(id).quiz)).toEqual([]),
        );
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.sensor-robot-wo-ugokasou|lesson\.sensor-|challenge\.sensor-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(50);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, jaHira: typeof jaHira[id] }).toEqual({ id, jaHira: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
    });
});

describe('the goals of the course "センサーでロボットを動かそう" (#3699)', () => {
    test('1 ボタン: checks the button forever and lights and clears the LED in one run', () => {
        expect(satisfied('sensor-l1-button', [[FLAG, [FOREVER, IF_ELSE, BUTTON, ON(), SHOW, BUTTON, OFF]]])).toBe(
            true,
        );
        // micro:bit で作ってもよい
        expect(
            satisfied('sensor-l1-button', [
                [
                    FLAG,
                    [
                        FOREVER,
                        IF_ELSE,
                        ['microbitMore_isButtonPressed', { NAME: 'A' }],
                        ['microbitMore_displayMatrix', { MATRIX: '1'.repeat(25) }],
                        ['microbitMore_displayClear'],
                    ],
                ],
            ]),
        ).toBe(true);
        // つけただけ（消していない）
        expect(satisfied('sensor-l1-button', [[FLAG, [FOREVER, IF_ELSE, BUTTON, ON(), SHOW]]])).toBe(false);
        // 色を決めただけで「カラー LED を光らせる」が無い（Akadako では光らない）
        expect(satisfied('sensor-l1-button', [[FLAG, [FOREVER, IF_ELSE, BUTTON, ON(), BUTTON, OFF]]])).toBe(false);
        // 光らせただけで色を決めていない
        expect(satisfied('sensor-l1-button', [[FLAG, [FOREVER, IF_ELSE, BUTTON, SHOW, BUTTON, OFF]]])).toBe(false);
        // 「ずっと」が無く、2 回の旗でつけて消した
        expect(
            satisfied('sensor-l1-button', [
                [FLAG, [IF_ELSE, BUTTON, ON(), SHOW]],
                [FLAG, [IF_ELSE, BUTTON, OFF]],
            ]),
        ).toBe(false);
    });

    test('2 暗くなったら: compares the brightness and lights and clears the LED', () => {
        expect(
            satisfied('sensor-l1-night-light', [[FLAG, [FOREVER, IF_ELSE, LIGHT, LT, ON(), SHOW, LIGHT, LT, OFF]]]),
        ).toBe(true);
        // 比べていない
        expect(satisfied('sensor-l1-night-light', [[FLAG, [FOREVER, IF_ELSE, LIGHT, ON(), SHOW, OFF]]])).toBe(false);
        // 明るさのセンサーを使っていない（ボタン）
        expect(satisfied('sensor-l1-night-light', [[FLAG, [FOREVER, IF_ELSE, BUTTON, LT, ON(), SHOW, OFF]]])).toBe(
            false,
        );
    });

    test('3 なおそう: the first program (no forever) does not pass, the fixed one does', () => {
        expect(
            satisfied('sensor-l1-fix', [
                [FLAG, [IF_ELSE, MOTION, ON(), SHOW]],
                [FLAG, [IF_ELSE, MOTION, OFF]],
            ]),
        ).toBe(false);
        expect(satisfied('sensor-l1-fix', [[FLAG, [FOREVER, IF_ELSE, MOTION, ON(), SHOW, MOTION, OFF]]])).toBe(true);
        // 「[人感(内蔵)] が 1 である」で作ってもよい
        expect(
            satisfied('sensor-l1-fix', [
                [FLAG, [FOREVER, IF_ELSE, ['g2s_digitalIsHigh', { CONNECTOR: 'PIR' }], ON(), SHOW, OFF]],
            ]),
        ).toBe(true);
    });

    test('4 色を変える: 2 ifs and 2 colors', () => {
        expect(
            satisfied('sensor-l1-colors', [
                [FLAG, [FOREVER, IF_ELSE, LIGHT, LT, ON(WHITE), SHOW, IF_ELSE, LIGHT, LT, ON(YELLOW), SHOW, OFF]],
            ]),
        ).toBe(true);
        // 1 色だけ
        expect(
            satisfied('sensor-l1-colors', [
                [FLAG, [FOREVER, IF_ELSE, LIGHT, LT, ON(WHITE), SHOW, IF_ELSE, LIGHT, LT, ON(WHITE), SHOW, OFF]],
            ]),
        ).toBe(false);
    });

    test('5 かつ: the brightness and the motion sensor with "and"', () => {
        expect(
            satisfied('sensor-l1-and', [
                [FLAG, [FOREVER, IF_ELSE, ['operator_and'], LIGHT, MOTION, ON(), SHOW, OFF]],
            ]),
        ).toBe(true);
        // 「かつ」が無い
        expect(satisfied('sensor-l1-and', [[FLAG, [FOREVER, IF_ELSE, LIGHT, MOTION, ON(), SHOW, OFF]]])).toBe(false);
        // 人感センサーを使っていない
        expect(
            satisfied('sensor-l1-and', [[FLAG, [FOREVER, IF_ELSE, ['operator_and'], LIGHT, ON(), SHOW, OFF]]]),
        ).toBe(false);
    });
});
