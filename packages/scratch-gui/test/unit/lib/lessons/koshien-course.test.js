/**
 * コース「スモウルビー甲子園にちょうせん」（ブロック・#2714 の前半・#3326）の仕様。
 * 判定は練習ゲームの状態（`koshien` の goal）で見るので、ここでは goal の評価に練習ゲームの状態（snapshot.koshien）を渡して確かめる。
 */
import koshienTranslations from '@smalruby/scratch-vm/src/extensions/koshien/translations.json';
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
        expect(course().lessons.map((l) => l.id)).toEqual([
            'koshien-l1',
            'koshien-l2',
            'koshien-l3',
            'koshien-l4',
            'koshien-l5',
            'koshien-l6',
        ]);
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

    test('lessons 3 to 6 are done when the player reaches the goal with the blocks of the lesson', () => {
        const cases = {
            'koshien-l3-join': ['operator_join', 'koshien_moveTo'],
            'koshien-l3-split': ['operator_letter_of', 'koshien_moveTo'],
            'koshien-l3-position': ['koshien_position', 'koshien_positionOf'],
            'koshien-l4-variable': ['data_setvariableto'],
            'koshien-l5-route': ['koshien_calcGoalRoute', 'data_itemoflist'],
            'koshien-l6-search': [
                'koshien_getMapArea',
                'koshien_calcGoalRoute',
                'koshien_moveTo',
                'koshien_turnOver',
            ],
        };
        Object.entries(cases).forEach(([id, opcodes]) => {
            const reached = { koshien: player({ status: 'completed', goalTurn: 13 }) };
            const facts = createFacts();
            expect({ id, done: evaluateGoal(challenge(id).goal, facts, reached).satisfied }).toEqual({
                id,
                done: false,
            });
            const run = startRun(facts, { trigger: { hat: 'koshien_connectGame', fields: {} }, targetId: 'stage' });
            opcodes.forEach((opcode) => recordExecution(facts, run, opcode, {}));
            expect({ id, done: evaluateGoal(challenge(id).goal, facts, {}).satisfied }).toEqual({ id, done: false });
            expect({ id, done: evaluateGoal(challenge(id).goal, facts, reached).satisfied }).toEqual({
                id,
                done: true,
            });
        });
    });

    test('no hint shows the whole answer (the course shows hints and the activity diagram only, #2714)', () => {
        // 1 の「ゲームにつなごう」は、課題の文が答え（接続のブロックの下に「ターンを終了する」）そのものなので除く
        allChallenges()
            .filter((c) => c.code && c.id !== 'koshien-l1-connect')
            .forEach((c) =>
                ['ja', 'ja-Hira', 'en'].forEach((locale) => {
                    const answer = localizeCode(c.code, locale);
                    c.steps
                        .filter((s) => s.blocks)
                        .forEach((s, i) =>
                            expect({ id: c.id, step: i, whole: localizeCode(s.blocks, locale) === answer }).toEqual({
                                id: c.id,
                                step: i,
                                whole: false,
                            }),
                        );
                }),
            );
    });

    test('lesson 4 does not insist on "change by" (setting x to x + 1 is also fine)', () => {
        const run = (opcodes) => {
            const facts = createFacts();
            const r = startRun(facts, { trigger: { hat: 'koshien_connectGame', fields: {} }, targetId: 'stage' });
            opcodes.forEach((opcode) => recordExecution(facts, r, opcode, {}));
            return evaluateGoal(challenge('koshien-l4-variable').goal, facts, {
                koshien: player({ status: 'completed', goalTurn: 13 }),
            }).satisfied;
        };
        expect(run(['data_setvariableto', 'operator_add'])).toBe(true);
        expect(run(['koshien_moveTo'])).toBe(false);
    });

    test('the answers of lesson 3 make every number text before joining it (Ruby stops on a number in "join")', () => {
        ['koshien-l3-join', 'koshien-l3-split'].forEach((id) => {
            const code = challenge(id).code;
            expect(code).not.toMatch(/koshien\.player_[xy] \+ ":"|":" \+ koshien\.player_[xy](?!\.to_s)/);
            expect(code).toMatch(/\.to_s \+ ":" \+ /);
        });
    });

    test('the search answer moves to the 2nd cell of the route (the 1st is where the player is)', () => {
        // Ruby の [1] は 2 番目。ブロックの絵では「(1 + 1) 番目」と描かれるので、ヒントの文で補う
        ['ja', 'ja-Hira', 'en'].forEach((locale) =>
            expect(localizeCode(challenge('koshien-l6-search').code, locale)).toMatch(
                /koshien\.move_to\(\$\S+\[1\]\)/,
            ),
        );
        expect(ja['gui.lessons.challenge.koshien-l6-search.step3']).toContain('(1 + 1) 番目');
    });

    test('every name, task, hint and debug tip of the course has a message in en / ja / ja-Hira', () => {
        const ids = [course().name.id, course().description.id];
        courseLessons(course()).forEach((lesson) => {
            ids.push(lesson.name.id);
            lesson.challenges.forEach((c) => {
                ids.push(c.name.id, c.task.id);
                (c.steps || []).forEach((s) => ids.push(s.title.id));
                (c.debug || []).forEach((d) => ids.push(d.id));
            });
        });
        ids.forEach((id) => {
            [ja, jaHira, en].forEach((locale) =>
                expect({ id, text: typeof locale[id] }).toEqual({ id, text: 'string' }),
            );
        });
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

    test('the hints name the koshien blocks as the palette shows them (ja / ja-Hira)', () => {
        // ブロックの名前は拡張機能の表示名（translations.json）にそろえる。ふりがなの文は分かち書きなので、空白をのぞいてくらべる
        const unspaced = (text) => text.replace(/\s/g, '');
        const courseText = (locale) =>
            Object.keys(locale)
                .filter((id) => /^gui\.lessons\.challenge\.koshien-/.test(id))
                .map((id) => unspaced(locale[id]))
                .join('\n');
        [
            ['ja', ja],
            ['ja-Hira', jaHira],
        ].forEach(([name, locale]) => {
            const label = (opcode) => unspaced(koshienTranslations[name][`koshien.${opcode}`]);
            const text = courseText(locale);
            expect({ name, connect: text.includes(label('connectGame').replace('[NAME]', '(player1)')) }).toEqual({
                name,
                connect: true,
            });
            expect({ name, turnOver: text.includes(label('turnOver')) }).toEqual({ name, turnOver: true });
            expect({ name, moveTo: text.includes(label('moveTo').replace('[POSITION]', '(4:2)')) }).toEqual({
                name,
                moveTo: true,
            });
        });
    });

    test('the English hints name the koshien blocks as the palette shows them', () => {
        // 英語の表示名は scratch-vm の extensions/koshien/index.js の default
        const text = Object.keys(en)
            .filter((id) => /^gui\.lessons\.challenge\.koshien-/.test(id))
            .map((id) => en[id])
            .join('\n');
        ['connect game server with the player name (player1)', '"turn over"', '"move to (4:2)"'].forEach((name) =>
            expect({ name, used: text.includes(name) }).toEqual({ name, used: true }),
        );
        ['end the turn"', 'move to coordinate', 'move to position', '"Mine"'].forEach((name) =>
            expect({ name, used: text.includes(name) }).toEqual({ name, used: false }),
        );
    });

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
