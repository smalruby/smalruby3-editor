/**
 * コース「スモウルビー甲子園にちょうせん（Ruby）」（#2714・#3328）の仕様。
 * ブロックのコースと同じレッスン・同じ判定（練習ゲームの状態）を、ルビータブで書いて動かしたこと（`rubyEdited`）と合わせて見る。
 */
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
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
import {
    createFacts,
    evaluateGoal,
    recordExecution,
    recordRubyEdit,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';
import { rubyToBlocksXml } from '../../../../src/lib/lessons/hint-blocks';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const COURSE_ID = 'koshien-ni-chousen-ruby';
const course = () => findCourse(COURSE_ID);
const blocksCourse = () => findCourse('koshien-ni-chousen');
const challenge = (id) => findChallenge(id).challenge;
const allChallenges = () => courseLessons(course()).flatMap((l) => l.challenges);
const player = (state) => ({ status: 'playing', score: 0, goalTurn: null, items: {}, ...state });
// ルビータブで書きかえてから、接続のブロックの下で opcodes が動いた facts
const ranFromRuby = (opcodes, edited = true) => {
    const facts = createFacts();
    if (edited) recordRubyEdit(facts);
    const run = startRun(facts, { trigger: { hat: 'koshien_connectGame', fields: {} }, targetId: 'stage' });
    opcodes.forEach((opcode) => recordExecution(facts, run, opcode, {}));
    return facts;
};
const usedOpcodes = (c) =>
    c.goal
        .filter((g) => g.type === 'uses')
        .flatMap((g) => g.blocks.map((b) => (typeof b === 'string' ? b : b.opcode)));

describe('course "スモウルビー甲子園にちょうせん（Ruby）" (#3328)', () => {
    test('is a ruby course in the category アプリ・ゲーム, with the same lessons as the blocks course', () => {
        expect(COURSES).toContain(course());
        expect(course().language).toBe(LANGUAGES.RUBY);
        expect(course().category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(validateCourse(course())).toEqual([]);
        expect(course().warmupLessons.map((l) => l.id)).toEqual(['koshien-ruby-l0']);
        const ids = (c) => courseLessons(c).flatMap((l) => l.challenges.map((ch) => ch.id));
        expect(ids(course())).toEqual(ids(blocksCourse()).map((id) => id.replace(/^koshien-/, 'koshien-ruby-')));
        expect(ja[course().name.id]).toBe('スモウルビー甲子園にちょうせん（Ruby）');
    });

    test('has the same related materials as the blocks course (the worksheet)', () => {
        const materialsOf = (c) => c.materials.map((m) => [m.id, m.kind, m.url]);
        expect(materialsOf(course())).toEqual(materialsOf(blocksCourse()));
        expect(materialsOf(course())).toHaveLength(1);
    });

    test('the readiness check asks about the blocks course', () => {
        const check = courseReadinessCheck(course());
        expect(check.id).toBe('koshien-ruby-l0-readiness');
        expect(validateReadinessCheck(check.readinessCheck)).toEqual([]);
        expect(check.readinessCheck.questions.map((q) => q.baseChallengeId)).toEqual(course().baseChallenges);
        course().baseChallenges.forEach((id) => expect(findChallenge(id).course).toBe(blocksCourse()));
        expect(check.readinessCheck.questions.map((q) => ja[q.choices[q.answer].id])).toEqual([
            '5:2',
            '4:2',
            '動かない（3:2 のまま）',
            '2 回',
        ]);
    });

    test('opens the Ruby tab in furigana mode, like the other Ruby courses (#4462)', () => {
        // レッスンはふりがなモードを前提にする（授業でプログラミングをするのは年に数回なので・#4462）
        expect(course().setup).toEqual({ rubyMode: 'furigana' });
    });

    test('every challenge opens in the Ruby tab in furigana mode with the practice game of the same lesson of the blocks course', () => {
        allChallenges()
            .filter((c) => !c.readinessCheck)
            .forEach((c) => {
                const blocks = challenge(c.id.replace(/^koshien-ruby-/, 'koshien-'));
                const setup = setupForChallenge(course(), c);
                expect({ id: c.id, tab: setup.tab, rubyMode: setup.rubyMode, koshien: setup.koshien }).toEqual({
                    id: c.id,
                    tab: 'ruby',
                    rubyMode: 'furigana',
                    koshien: blocks.setup.koshien,
                });
            });
    });

    test('every goal is the goal of the blocks course, plus running what was written in the Ruby tab', () => {
        allChallenges()
            .filter((c) => !c.readinessCheck)
            .forEach((c) => {
                const blocks = challenge(c.id.replace(/^koshien-ruby-/, 'koshien-'));
                expect({ id: c.id, errors: validateGoal(c.goal) }).toEqual({ id: c.id, errors: [] });
                // 座標を分けるのは、ブロックでは「何文字目」、Ruby では split（Ruby 拡張の「メソッド」のブロック・#4461）
                const blocksGoal =
                    c.id === 'koshien-ruby-l3-split'
                        ? blocks.goal.map((g) =>
                              g.type === 'uses'
                                  ? {
                                        ...g,
                                        blocks: g.blocks.map((b) =>
                                            b === 'operator_letter_of' ? 'smalrubyRuby_stringMethod' : b,
                                        ),
                                    }
                                  : g,
                          )
                        : blocks.goal;
                expect({ id: c.id, goal: c.goal }).toEqual({
                    id: c.id,
                    goal: [...blocksGoal, { type: 'rubyEdited' }],
                });
                expect(c.steps.length).toBeGreaterThan(3);
                expect(c.debug).toHaveLength(2);
            });
    });

    test('a challenge is done when the program written in the Ruby tab reaches the result of the lesson', () => {
        const done = {
            koshien: player({ status: 'completed', goalTurn: 26, items: { a: 1, b: 1, e: 1 } }),
        };
        allChallenges()
            .filter((c) => !c.readinessCheck && c.id !== 'koshien-ruby-l1-connect')
            .forEach((c) => {
                const opcodes = usedOpcodes(c);
                const judge = (facts, snapshot) => evaluateGoal(c.goal, facts, snapshot).satisfied;
                expect({ id: c.id, done: judge(ranFromRuby(opcodes), done) }).toEqual({ id: c.id, done: true });
                // ルビータブで書きかえずに動かした・ゴールしていない
                expect({ id: c.id, done: judge(ranFromRuby(opcodes, false), done) }).toEqual({
                    id: c.id,
                    done: false,
                });
                expect({ id: c.id, done: judge(ranFromRuby(opcodes), { koshien: player({}) }) }).toEqual({
                    id: c.id,
                    done: false,
                });
            });
        const connect = challenge('koshien-ruby-l1-connect');
        expect(evaluateGoal(connect.goal, ranFromRuby(['koshien_turnOver']), {}).satisfied).toBe(true);
        expect(evaluateGoal(connect.goal, ranFromRuby(['koshien_turnOver'], false), {}).satisfied).toBe(false);
    });

    test('lesson 3 makes a position with interpolation, and splits it to compare numbers with to_i (#4461)', () => {
        const join = challenge('koshien-ruby-l3-join').code;
        expect(join).toContain('koshien.move_to("#{koshien.player_x + 1}:#{koshien.player_y}")');
        expect(join).toContain('koshien.move_to("#{koshien.player_x}:#{koshien.player_y + 1}")');
        const code = challenge('koshien-ruby-l3-split').code;
        expect(code).toContain('koshien.player_x == koshien.goal.split(":")[0].to_i');
        expect(code).toContain('koshien.player_y == koshien.goal.split(":")[1].to_i');
    });

    // 変数に入れて比べる答えでも「できた！」になる（#5039）
    test('lesson 3 is also done by an answer that puts the split value in a variable (#5039)', async () => {
        const { goal, code } = challenge('koshien-ruby-l3-split');
        const answer = code
            .replace(/koshien\.goal\.split\(":"\)\[/g, '$pos[')
            .replace(' do\n', ' do\n  $pos = koshien.goal.split(":")\n');
        expect(answer).toContain('$pos = koshien.goal.split(":")');
        expect(answer).toContain('koshien.player_x == $pos[0].to_i');
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: '2' });
        await rubyToBlocksToRuby(converter, target, answer);
        expect(converter.errors).toEqual([]);
        const opcodes = Object.values(target.blocks._blocks).map((block) => block.opcode);
        expect(opcodes).toContain('smalrubyRuby_setListToReturnValue');
        expect(opcodes).toEqual(expect.arrayContaining(usedOpcodes({ goal })));
    });

    test('no hint shows the whole answer (hints and the activity diagram only, #2714)', () => {
        allChallenges()
            .filter((c) => c.code && c.activityDiagram)
            .forEach((c) =>
                ['ja', 'ja-Hira', 'en'].forEach((locale) => {
                    const answer = localizeCode(c.code, locale);
                    c.steps
                        .flatMap((s) => [s.ruby, s.blocks])
                        .filter(Boolean)
                        .forEach((code) =>
                            expect({ id: c.id, whole: localizeCode(code, locale) === answer }).toEqual({
                                id: c.id,
                                whole: false,
                            }),
                        );
                }),
            );
    });

    test('the hints tell the Ruby-only ways, interpolation and split included (#4461)', () => {
        const text = (id) => ja[`gui.lessons.challenge.${id}`];
        expect(text('koshien-ruby-l3-join.step2')).toContain('"3" + "4"');
        expect(text('koshien-ruby-l3-join.step3')).toContain('to_s');
        expect(text('koshien-ruby-l3-join.step4')).toContain('#{');
        expect(text('koshien-ruby-l3-split.step2')).toContain('split(":")');
        expect(text('koshien-ruby-l3-split.step3')).toContain('to_i');
        // split の値を変数に入れるとリストになるので、変数に入れてから [0] を付けてもよい（#5039）
        expect(text('koshien-ruby-l3-split.debug1')).toContain('$pos = koshien.goal.split(":")');
        [ja, jaHira, en].forEach((locale) => {
            const hint = locale['gui.lessons.challenge.koshien-ruby-l3-split.debug1'];
            ['split(":")[0]', '$pos[0]'].forEach((word) => expect(hint).toContain(word));
        });
        // 式展開と split はルビータブでもブロックになるので、「エラーになる」とは言わない
        [ja, jaHira, en].forEach((locale) =>
            Object.keys(locale)
                .filter((key) => key.startsWith('gui.lessons.challenge.koshien-ruby-'))
                .forEach((key) =>
                    expect({
                        key,
                        text: /ルビータブではブロックにできず|ルビータブでは ブロックに できず|読みこむとエラー|よみこむと エラー|cannot make it blocks|shows an error when you load/.test(
                            locale[key],
                        ),
                    }).toEqual({ key, text: false }),
                ),
        );
        // ルビータブの練習ゲームは "8" == 8 を同じとみなす（Scratch のくらべ方）ので、to_i が要るのは本物の甲子園の Ruby
        expect(text('koshien-ruby-l3-split.debug2')).toContain('本物の甲子園');
        const l5 = text('koshien-ruby-l5-route.step3');
        ['[0]', 'length', 'delete_at', 'push'].forEach((word) => expect(l5).toContain(word));
        expect(text('koshien-ruby-l7-nearest.step4')).toContain('each do |item|');
    });

    // 「できた！」の条件が、ほかの書き方でもできることに決まった命令を求めるときは、課題の文がその命令を名前で言う。
    // 言わないと、ゴールしたのに「できた！」が出ない理由が分からない（#5029）
    test.each([
        ['koshien-ruby-l3-split', 'smalrubyRuby_stringMethod', 'split(":")', ['task', 'step5']],
        ['koshien-ruby-l5-route', 'data_itemoflist', '[0]', ['task']],
        ['koshien-ruby-l7-nearest', 'operator_mathop', 'abs', ['task', 'step6']],
    ])('%s says the command that its goal asks for', (id, opcode, word, keys) => {
        expect(usedOpcodes(challenge(id))).toContain(opcode);
        [ja, jaHira, en].forEach((locale) =>
            keys.forEach((key) => expect(locale[`gui.lessons.challenge.${id}.${key}`]).toContain(word)),
        );
    });

    test('lesson 2 does not tell that an empty line makes a separate script (#4727)', () => {
        // ルビータブでは、空の行をはさんでも、続けて書いた命令は 1 つのスクリプトになる
        const { id, steps } = challenge('koshien-ruby-l2-by-hand');
        [ja, jaHira, en].forEach((locale) => {
            const texts = Object.keys(locale)
                .filter((key) => key.startsWith(`gui.lessons.challenge.${id}.`))
                .map((key) => locale[key]);
            expect(texts.filter((text) => /空の行|からの ぎょう|empty line/.test(text))).toEqual([]);
        });
        expect(steps.filter((s) => s.ruby && /\n\n/.test(s.ruby))).toEqual([]);
    });

    test('the task of the by-hand challenge goes on like its hints: one command, then one turn at a time (#5521)', () => {
        const key = 'gui.lessons.challenge.koshien-ruby-l2-by-hand.task';
        expect(ja[key]).toMatch(/1 つずつ.*慣れたら、1 ターンずつ/);
        expect(jaHira[key]).toMatch(/1 つずつ.*なれたら、1 ターンずつ/);
        expect(en[key]).toMatch(/one at a time.*one turn at a time/);
    });

    test('every name, task, hint and debug tip of the course has a message in en / ja / ja-Hira', () => {
        const ids = [course().name.id, course().description.id];
        courseLessons(course()).forEach((lesson) => {
            ids.push(lesson.name.id);
            lesson.challenges.forEach((c) => {
                ids.push(c.name.id, c.task.id);
                (c.steps || []).forEach((s) => ids.push(s.title.id));
                (c.debug || []).forEach((d) => ids.push(d.id));
                if (c.readinessCheck) {
                    c.readinessCheck.questions.forEach((q) =>
                        ids.push(q.question.id, q.explanation.id, ...q.choices.map((ch) => ch.id)),
                    );
                }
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
                ...(c.steps || []).map((s) => s.blocks),
                // ヒントの Ruby（書く行の一部）。コメントで値を説明するもの（"3" + "4"   # => "34"）は除く
                ...(c.steps || []).map((s) => s.ruby).filter((r) => r && !/#/.test(localizeCode(r, locale))),
                ...(c.readinessCheck ? c.readinessCheck.questions.map((q) => q.blocks) : []),
            ]);
            for (const source of sources.filter(Boolean)) {
                const { errors } = await rubyToBlocksXml(null, null, localizeCode(source, locale));
                expect({ source, errors }).toEqual({ source, errors: [] });
            }
        },
    );
});
