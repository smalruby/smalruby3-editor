/**
 * 高校の情報Ⅰのコース H9「甲子園の AI をつくろう」（#3688・EPIC #3617）の仕様。
 * 日本語タブ（共通テスト用プログラム表記）で、スモウルビー甲子園の AI を書き、練習ゲームで動かす。
 * 判定は練習ゲームの状態（`snapshot.koshien`）で見る。ここでは状態を手で作って goal を確かめる
 * （本物の練習ゲームで確かめるのは challenge-goals-info1-h9.test.js）。
 */
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    SUBJECTS,
    courseLessons,
    findChallenge,
    findCourse,
    validateCourse,
} from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import { PUBLISHED_LESSON_IDS } from '../../../../src/lib/lessons/lesson-ids';
import { loadPrism } from '../../../../src/lib/prism-parser';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'info1-h9-koshien-ai';
const IDS = ['info1-h9-l1-goal', 'info1-h9-l1-items', 'info1-h9-l1-avoid', 'info1-h9-l1-function'];
const challenge = (id) => findChallenge(id).challenge;

// 練習ゲームの自分のプレイヤーの状態（goal-monitor の readKoshienPlayer の形）
const player = (overrides = {}) => ({
    status: 'completed',
    score: 100,
    goalTurn: 15,
    items: {},
    turn: 16,
    over: true,
    ...overrides,
});
// ops は動いたブロックの opcode（接続の HAT から始まったスクリプト）
const evaluate = (id, koshien, ops = []) => {
    const facts = createFacts();
    const run = startRun(facts, { trigger: { hat: 'koshien_connectGame' }, targetId: 'cat' });
    ops.forEach((opcode) => recordExecution(facts, run, opcode, {}));
    return evaluateGoal(challenge(id).goal, facts, { ui: { activeTab: 'japanese' }, koshien }).satisfied;
};

beforeAll(() => loadPrism());

describe('情報Ⅰ H9 "甲子園の AI をつくろう" (#3688)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Japanese (DNCL) course in the category apps and games, for 高 1 informatics, after H0', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.DNCL);
        expect(course.category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(course.audience).toEqual({ grades: [10, 10], subject: SUBJECTS.INFORMATICS });
        expect(validateCourse(course)).toEqual([]);
        expect(COURSES.indexOf(course)).toBeGreaterThan(COURSES.indexOf(findCourse('info1-h0-japanese-tab')));
    });

    test('is published (course, lesson and challenges)', () => {
        expect(PUBLISHED_LESSON_IDS.courses).toContain(COURSE_ID);
        expect(PUBLISHED_LESSON_IDS.lessons).toContain('info1-h9-l1');
        IDS.forEach((id) => expect(PUBLISHED_LESSON_IDS.challenges).toContain(id));
    });

    test('opens every challenge in the Japanese tab with the koshien extension and the practice game settings', () => {
        IDS.forEach((id) => {
            const setup = setupForChallenge(course, challenge(id));
            expect(setup.rubyMode).toBe('dncl');
            expect(setup.tab).toBe('japanese');
            expect(setup.extensions).toEqual(['koshien']);
            // 相手は止まる AI（アイテムを取り合わないので、毎回同じ結果になる）
            expect(setup.koshien).toEqual(expect.objectContaining({ side: 2, rival: 'stop' }));
        });
        // 1-1〜1-3 はすいろ、1-4（発展）はくらのマップで確かめる
        expect(IDS.map((id) => setupForChallenge(course, challenge(id)).koshien.mapId)).toEqual([
            'canal',
            'canal',
            'canal',
            'vault',
        ]);
    });

    test('lesson 1 has 3 required and 1 advanced challenges, allows the Japanese tab, and every challenge has a quiz', () => {
        expect(courseLessons(course).map((l) => l.id)).toEqual(['info1-h9-l1']);
        const [lesson] = course.lessons;
        expect(lesson.allowDnclMode).toBe(true);
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
        lesson.challenges.forEach((c) => {
            expect(c.quiz).not.toBeNull();
            expect(validateGoal(c.goal)).toEqual([]);
        });
    });

    test('the programs are written in the Common Test notation in the Japanese tab', () => {
        course.lessons[0].challenges.forEach((c) => {
            [c.code, c.setup && c.setup.code].filter(Boolean).forEach((ruby) => {
                const { dncl, errors } = rubyToDncl(ruby);
                expect(errors).toEqual([]);
                expect(dnclToRuby(dncl).ruby).toBe(ruby);
            });
            // 吹き出しに出す日本語は、答えのプログラムを日本語タブで見た形そのもの
            const hinted = c.steps.filter((s) => s.ruby);
            expect(hinted.length).toBeGreaterThan(0);
            hinted.forEach((s) => expect(s.ruby).toBe(rubyToDncl(c.code).dncl));
        });
        // 1-1 は、経路の 0 番目（いまいるマス）を 1 番目（次のマス）に直す
        expect(rubyToDncl(challenge('info1-h9-l1-goal').setup.code).dncl).toContain('移動する(経路[0])\n');
        expect(rubyToDncl(challenge('info1-h9-l1-goal').code).dncl).toContain('移動する(経路[1])\n');
        // 1-3 は、減点のアイテムの座標を集めて、最短経路の 3 つ目（通らない座標）に渡す
        const avoid = rubyToDncl(challenge('info1-h9-l1-avoid').code).dncl;
        expect(avoid).toContain('避ける座標の一覧 = 範囲内の地形・アイテム(自分の座標(), 5, "ABCD")\n');
        expect(avoid).toContain('経路 = 最短経路(自分の座標(), ゴールの座標(), 避ける座標の一覧)\n');
        // 1-4 は、行き先を決めるところを関数に分ける
        expect(rubyToDncl(challenge('info1-h9-l1-function').code).dncl).toContain('関数 行き先を決める():\n');
    });

    test('all messages resolve in en / ja / ja-Hira', () => {
        const ids = [];
        const collect = (value) => {
            if (!value || typeof value !== 'object') return;
            if (typeof value.id === 'string' && 'defaultMessage' in value) {
                ids.push(value.id);
                return;
            }
            Object.values(value).forEach(collect);
        };
        collect(courseLessons(course));
        collect(course.name);
        collect(course.description);
        expect(ids.length).toBeGreaterThan(30);
        ids.forEach((id) => {
            expect([id, typeof ja[id]]).toEqual([id, 'string']);
            expect([id, typeof jaHira[id]]).toEqual([id, 'string']);
            expect([id, typeof en[id]]).toEqual([id, 'string']);
        });
    });
});

describe('H9 goals', () => {
    test('1-1 goal: reached the goal', () => {
        expect(evaluate('info1-h9-l1-goal', player())).toBe(true);
        // 50 ターンが過ぎてもゴールに着かなかった（経路[0] のまま）
        expect(evaluate('info1-h9-l1-goal', player({ status: 'timeup', goalTurn: null, score: -40 }))).toBe(false);
        // まだゲームが無い
        expect(evaluate('info1-h9-l1-goal', null)).toBe(false);
    });

    test('1-2 items: reached the goal with a good item', () => {
        expect(evaluate('info1-h9-l1-items', player({ items: { b: 1, D: 1 } }))).toBe(true);
        // アイテムを取らずにゴールした（もとのプログラム）
        expect(evaluate('info1-h9-l1-items', player())).toBe(false);
        // 減点のアイテムだけでは数えない
        expect(evaluate('info1-h9-l1-items', player({ items: { D: 1 } }))).toBe(false);
        expect(evaluate('info1-h9-l1-items', player({ status: 'timeup', items: { b: 1 } }))).toBe(false);
    });

    test('1-3 avoid: reached the goal with a good item and without a penalty item', () => {
        expect(evaluate('info1-h9-l1-avoid', player({ items: { b: 1 } }))).toBe(true);
        // 爆弾（D）を踏んだ（もとのプログラム）
        expect(evaluate('info1-h9-l1-avoid', player({ items: { b: 1, D: 1 } }))).toBe(false);
        // よけたが、アイテムも取らなかった
        expect(evaluate('info1-h9-l1-avoid', player())).toBe(false);
    });

    test('1-4 function: called a function of its own and reached the goal with 2 items and no penalty', () => {
        const vault = player({ goalTurn: 29, items: { e: 1, c: 1 } });
        expect(evaluate('info1-h9-l1-function', vault, ['procedures_call'])).toBe(true);
        // 関数に分けずに同じ作戦で動かした（もとのプログラム）
        expect(evaluate('info1-h9-l1-function', vault)).toBe(false);
        expect(evaluate('info1-h9-l1-function', player({ items: { e: 1 } }), ['procedures_call'])).toBe(false);
        expect(evaluate('info1-h9-l1-function', player({ items: { e: 1, c: 1, C: 1 } }), ['procedures_call'])).toBe(
            false,
        );
    });
});
