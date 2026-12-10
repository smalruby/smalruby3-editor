/**
 * コース「スモウルビー甲子園にちょうせん」（ブロック・#2714 の前半・#3326）の仕様。
 * 判定は練習ゲームの状態（`koshien` の goal）で見るので、ここでは goal の評価に練習ゲームの状態（snapshot.koshien）を渡して確かめる。
 */
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    courseLessons,
    courseReadinessCheck,
    findChallenge,
    findCourse,
    localizeCode,
    validateCourse,
    validateReadinessCheck,
} from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import { rubyToBlocksXml } from '../../../../src/lib/lessons/hint-blocks';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'koshien-ni-chousen';
const challenge = (id) => findChallenge(id).challenge;
const course = () => findCourse(COURSE_ID);
const allChallenges = () => courseLessons(course()).flatMap((l) => l.challenges);
const player = (state) => ({ status: 'playing', score: 0, goalTurn: null, items: {}, ...state });
const evaluateKoshien = (id, koshien) =>
    evaluateGoal(challenge(id).goal, createFacts(), { koshien: player(koshien) }).satisfied;

describe('course "スモウルビー甲子園にちょうせん" (#3326)', () => {
    test('is a blocks course in the category アプリ・ゲーム, with the readiness check as lesson 0', () => {
        expect(COURSES).toContain(course());
        expect(course().language).toBe(LANGUAGES.BLOCKS);
        expect(course().category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(validateCourse(course())).toEqual([]);
        expect(course().warmupLessons.map((l) => l.id)).toEqual(['koshien-l0']);
        expect(course().lessons.map((l) => l.id)).toEqual(['koshien-l1', 'koshien-l2']);
        expect(ja[course().name.id]).toBe('スモウルビー甲子園にちょうせん');
    });

    test('the readiness check asks one question per base challenge, in order', () => {
        const check = courseReadinessCheck(course());
        expect(check.id).toBe('koshien-l0-readiness');
        expect(validateReadinessCheck(check.readinessCheck)).toEqual([]);
        expect(check.readinessCheck.questions.map((q) => q.baseChallengeId)).toEqual(course().baseChallenges);
        course().baseChallenges.forEach((id) => expect(findChallenge(id)).not.toBeNull());
        expect(check.readinessCheck.questions.map((q) => ja[q.choices[q.answer].id])).toEqual([
            '6 回',
            '「くすぐったい！」と言う',
            '3 と言う',
            '2 と言う',
        ]);
    });

    test('every challenge starts the practice game on the meadow, as player1, with the rival stopped', () => {
        allChallenges()
            .filter((c) => !c.readinessCheck)
            .forEach((c) =>
                expect({ id: c.id, koshien: c.setup.koshien }).toEqual({
                    id: c.id,
                    koshien: { mapId: 'meadow', side: 1, rival: 'stop', turnInterval: 1 },
                }),
            );
    });

    test('every goal is valid and every challenge has hints and debug tips', () => {
        allChallenges().forEach((c) => {
            expect({ id: c.id, errors: validateGoal(c.goal) }).toEqual({ id: c.id, errors: [] });
            if (c.readinessCheck) return;
            expect(c.steps.length).toBeGreaterThan(3);
            expect(c.debug).toHaveLength(2);
        });
    });

    test('1 is done when "end the turn" runs under the connect block', () => {
        const facts = createFacts();
        expect(evaluateGoal(challenge('koshien-l1-connect').goal, facts, {}).satisfied).toBe(false);
        const run = startRun(facts, { trigger: { hat: 'koshien_connectGame', fields: {} }, targetId: 'stage' });
        recordExecution(facts, run, 'koshien_turnOver', {});
        expect(evaluateGoal(challenge('koshien-l1-connect').goal, facts, {}).satisfied).toBe(true);
    });

    test('the walk and the by-hand challenges are done when the player reaches the goal', () => {
        ['koshien-l1-walk', 'koshien-l2-by-hand'].forEach((id) => {
            expect(evaluateKoshien(id, {})).toBe(false);
            expect(evaluateKoshien(id, { status: 'completed', goalTurn: 13 })).toBe(true);
        });
    });

    test('the walk answer walks the fixed route of the meadow, one cell a turn, from 3:2 to the goal 8:9', () => {
        const code = challenge('koshien-l1-walk').code;
        const moves = [...code.matchAll(/koshien\.move_to\("(\d+):(\d+)"\)\n {2}koshien\.turn_over/g)].map((m) => [
            Number(m[1]),
            Number(m[2]),
        ]);
        expect(moves).toHaveLength(12);
        let at = [3, 2];
        moves.forEach((next) => {
            expect(Math.abs(next[0] - at[0]) + Math.abs(next[1] - at[1])).toBe(1);
            at = next;
        });
        expect(at).toEqual([8, 9]);
    });

    test('the by-hand challenge starts with the connect block only; its last resort is the same steps as a program', () => {
        expect(challenge('koshien-l2-by-hand').code).toMatch(
            /^koshien\.when_connect_game\(name: "player1"\) do\n {2}koshien\.get_map_area\(koshien\.player\)\n {2}koshien\.move_to\("4:2"\)\n/,
        );
        expect(challenge('koshien-l2-by-hand').setup.code).toBe(
            'koshien.when_connect_game(name: "player1") do\nend\n',
        );
    });

    test.each(['ja', 'ja-Hira', 'en'])(
        'the answers, the starting programs and the hint blocks convert (%s)',
        async (locale) => {
            const sources = allChallenges().flatMap((c) => [
                c.code,
                c.setup && c.setup.code,
                ...c.steps.map((s) => s.blocks),
                ...(c.readinessCheck ? c.readinessCheck.questions.map((q) => q.blocks) : []),
            ]);
            for (const source of sources.filter(Boolean)) {
                const { errors } = await rubyToBlocksXml(null, null, localizeCode(source, locale));
                expect({ source, errors }).toEqual({ source, errors: [] });
            }
        },
    );

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.koshien-ni-chousen|lesson\.koshien-|challenge\.koshien-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(40);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
    });
});
