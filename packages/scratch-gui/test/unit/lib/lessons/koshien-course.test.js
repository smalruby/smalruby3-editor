/**
 * コース「スモウルビー甲子園にちょうせん」（ブロック・#2714・#3326・#3327）の仕様。
 * 判定は練習ゲームの状態（`koshien` の goal）で見るので、ここでは goal の評価に練習ゲームの状態（snapshot.koshien）を渡して確かめる。
 */
import {
    calcRoute,
    formatPosition,
    locateObjects,
    parsePosition,
} from '@smalruby/scratch-vm/src/extensions/koshien/map-utils';
import { MockGame } from '@smalruby/scratch-vm/src/extensions/koshien/mock-game';
import { findMockMap } from '@smalruby/scratch-vm/src/extensions/koshien/mock-maps';
import { playRivalTurn } from '@smalruby/scratch-vm/src/extensions/koshien/mock-rival';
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
import * as koshienRubyTexts from '../../../../src/lib/lessons/koshien-ruby.locale';
import * as koshienTexts from '../../../../src/lib/lessons/koshien.locale';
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
            'koshien-l7',
            'koshien-l8',
            'koshien-l9',
            'koshien-l10',
            'koshien-l11',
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

    test('every challenge starts the practice game as player1, with the map and the rival of its lesson (#3327)', () => {
        // 1〜6 はそうげん・相手の AI は停止。7〜11 は、学ぶことが結果に出るマップと相手の AI
        const expected = {
            'koshien-l7-nearest': ['meadow', 'stop'],
            'koshien-l8-avoid': ['maze', 'stop'],
            'koshien-l9-count': ['vault', 'stop'],
            'koshien-l10-alternate': ['canal', 'item'],
            'koshien-l11-final': ['maze', 'item'],
        };
        allChallenges()
            .filter((c) => !c.readinessCheck)
            .forEach((c) => {
                const [mapId, rival] = expected[c.id] || ['meadow', 'stop'];
                expect({ id: c.id, koshien: c.setup.koshien }).toEqual({
                    id: c.id,
                    koshien: { mapId, side: 1, rival, turnInterval: 1 },
                });
            });
    });

    // 生徒がレッスンで読んだ言葉を、練習設定の画面でそのまま見つけられるようにする（#4814）
    test.each([
        ['ja', ja, /相手 ?の? ?AI/g, '相手のAI'],
        // にほんごは分かち書きなので、見出しの「あいてのAI」に空白を入れた形
        ['jaHira', jaHira, /あいて ?の? ?AI/g, 'あいての AI'],
    ])(
        'the texts of both koshien courses call the rival as the practice settings do (%s)',
        (key, messages, re, name) => {
            expect(name.replace(' ', '')).toBe(messages['gui.koshienSettingsModal.rival']);
            [koshienTexts, koshienRubyTexts].forEach((texts) => {
                const found = Object.values(texts[key]).flatMap((text) => text.match(re) || []);
                expect(found.length).toBeGreaterThan(0);
                expect([...new Set(found)]).toEqual([name]);
            });
        },
    );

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

    test('lessons 7 to 11 are done by the result in the practice game, with the blocks of the lesson (#3327)', () => {
        const cases = {
            'koshien-l7-nearest': {
                done: { status: 'completed', goalTurn: 16, items: { a: 1, b: 1 } },
                notDone: [{ status: 'completed', goalTurn: 12 }],
                opcodes: ['koshien_locateObjects', 'koshien_calcRoute', 'operator_mathop'],
            },
            'koshien-l8-avoid': {
                done: { status: 'completed', goalTurn: 24, items: { e: 1, c: 1 } },
                notDone: [{ status: 'completed', goalTurn: 28, items: { e: 1, B: 1, c: 1 } }],
                opcodes: ['koshien_locateObjects', 'koshien_calcRoute'],
            },
            'koshien-l9-count': {
                done: { status: 'completed', goalTurn: 43, items: { b: 1, e: 1 } },
                notDone: [
                    { status: 'completed', goalTurn: 49, items: { b: 1, e: 1, c: 1 } },
                    { status: 'completed', goalTurn: 41, items: { e: 1 } },
                ],
                opcodes: ['data_setvariableto', 'koshien_locateObjects'],
            },
            'koshien-l10-alternate': {
                done: { status: 'completed', goalTurn: 27, items: { a: 1, b: 1 } },
                notDone: [{ status: 'completed', goalTurn: 23 }],
                opcodes: ['operator_mod', 'koshien_getMapArea', 'koshien_locateObjects'],
            },
            'koshien-l11-final': {
                done: { status: 'completed', goalTurn: 26, items: { e: 1, c: 1 } },
                notDone: [
                    { status: 'completed', goalTurn: 28, items: { e: 1, B: 1, c: 1 } },
                    { status: 'completed', goalTurn: 24, items: { e: 1 } },
                ],
                opcodes: ['koshien_locateObjects', 'koshien_calcRoute'],
            },
        };
        Object.entries(cases).forEach(([id, { done, notDone, opcodes }]) => {
            const facts = createFacts();
            const run = startRun(facts, { trigger: { hat: 'koshien_connectGame', fields: {} }, targetId: 'stage' });
            opcodes.forEach((opcode) => recordExecution(facts, run, opcode, {}));
            const judge = (state) => evaluateGoal(challenge(id).goal, facts, { koshien: player(state) }).satisfied;
            expect({ id, done: judge(done) }).toEqual({ id, done: true });
            notDone.forEach((state) => expect({ id, state, done: judge(state) }).toEqual({ id, state, done: false }));
            expect({
                id,
                done: evaluateGoal(challenge(id).goal, createFacts(), { koshien: player(done) }).satisfied,
            }).toEqual({
                id,
                done: false,
            });
        });
    });

    test('the maps of lessons 7 to 11 show what each lesson teaches, when played the way of the answers (#3327)', () => {
        // 答えのプログラムと同じ動きを、練習ゲーム（scratch-vm の mock-game）で動かす。マップを変えたらここで分かる
        const near = (me, cells) =>
            cells.reduce(
                (best, cell) => {
                    const p = parsePosition(cell);
                    const d = Math.abs(p.x - me.x) + Math.abs(p.y - me.y);
                    return d < best.d ? { d, cell } : best;
                },
                { d: 100, cell: null },
            ).cell;
        const play = (mapId, rival, { items, avoid, turns, alternate }) => {
            const game = new MockGame({ map: findMockMap(mapId), userSide: 1 });
            game.join(2, 'rival');
            let info = game.join(1, 'player1').info;
            let target = null;
            while (info.status === 'playing' && !game.over) {
                const turn = game.turn;
                const goal = formatPosition(info.goal[0], info.goal[1]);
                const me = { x: info.x, y: info.y, at: formatPosition(info.x, info.y), map: info.map };
                const look = parsePosition(alternate && turn % 2 === 1 ? target || goal : me.at);
                const scanned = game.scan(1, look.x, look.y);
                if (!scanned.error) me.map = scanned.map;
                const except = avoid ? locateObjects(me.map, '8:8', 17, 'ABCD') : [];
                target = goal;
                if (items && (!turns || turn < 20))
                    target = near(me, locateObjects(me.map, me.at, 5, 'abcde')) || goal;
                const next = parsePosition(calcRoute(me.map, me.at, target, except)[1]);
                game.step(1, next.x, next.y);
                playRivalTurn(game, 2, rival);
                info = game.finishTurn(1).info;
            }
            const { status, goalTurn, items: taken } = game.snapshot().pawns[0];
            return { status, goalTurn, items: taken };
        };
        const search = {};
        const nearest = { items: true };
        const count = { items: true, avoid: true, turns: true };
        const alternate = { ...count, alternate: true };
        // 練習ゲームの結果の条件（`koshien`）だけを見る（使ったブロックの条件は上のテストで見ている）
        const judge = (id, state) =>
            evaluateGoal(
                challenge(id).goal.filter((c) => c.type === 'koshien'),
                createFacts(),
                { koshien: player(state) },
            ).satisfied;
        // 7 そうげん: レッスン 6 の作りではアイテムを取らない。近いアイテムを取ると取れる
        expect(judge('koshien-l7-nearest', play('meadow', 'stop', search))).toBe(false);
        expect(judge('koshien-l7-nearest', play('meadow', 'stop', nearest))).toBe(true);
        // 8 めいろ: レッスン 6 の作りでは減点アイテムを踏む。よけると踏まない
        expect(play('maze', 'stop', search).items.B).toBe(1);
        expect(judge('koshien-l8-avoid', play('maze', 'stop', search))).toBe(false);
        expect(judge('koshien-l8-avoid', play('maze', 'stop', { avoid: true }))).toBe(true);
        // 9 くら: アイテムを取り続けると 49 ターン。ターンを数えて切りかえると 45 ターンまでに 2 つ取ってゴール
        expect(play('vault', 'stop', nearest).goalTurn).toBe(49);
        expect(judge('koshien-l9-count', play('vault', 'stop', nearest))).toBe(false);
        expect(judge('koshien-l9-count', play('vault', 'stop', count))).toBe(true);
        // 10 すいろ・アイテム優先、11 めいろ・アイテム優先
        expect(judge('koshien-l10-alternate', play('canal', 'item', alternate))).toBe(true);
        expect(judge('koshien-l11-final', play('maze', 'item', search))).toBe(false);
        expect(judge('koshien-l11-final', play('maze', 'item', alternate))).toBe(true);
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

    test('the English texts of the blocks and Ruby courses name the rival AI and the map as the practice settings do (#4279)', () => {
        // 練習設定の画面（gui.koshienSettingsModal.rival*）の表示名と、マップの名前（mock-maps の id。小文字）
        const rivals = ['rivalGoal', 'rivalItem', 'rivalStop', 'rivalRandom'].map(
            (key) => en[`gui.koshienSettingsModal.${key}`],
        );
        const maps = ['meadow', 'canal', 'vault', 'maze'];
        const texts = Object.keys(en)
            .filter((id) => /^gui\.lessons\.challenge\.koshien-/.test(id))
            .map((id) => ({ id, text: en[id] }));
        texts.forEach(({ id, text }) => {
            // 「rival AI to "A" or "B"」の B も確かめる
            [...text.matchAll(/rival AI (?:is (?:now )?|to )?"([^"]+)"(?: or "([^"]+)")?/g)]
                .flatMap(([, first, second]) => [first, second].filter(Boolean))
                .forEach((name) =>
                    expect({ id, rival: name, known: rivals.includes(name) }).toEqual({
                        id,
                        rival: name,
                        known: true,
                    }),
                );
            [...text.matchAll(/"([^"]+)"/g)]
                .map(([, name]) => name)
                .filter((name) => maps.includes(name.toLowerCase()))
                .forEach((name) => expect({ id, map: name }).toEqual({ id, map: name.toLowerCase() }));
        });
        const all = texts.map(({ text }) => text).join('\n');
        expect(all).not.toMatch(/Items first/);
        expect(all).not.toMatch(/rival AI "stop"/);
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
