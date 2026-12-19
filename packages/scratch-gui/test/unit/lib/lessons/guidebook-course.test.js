/**
 * コース「ガイドブックをつくろう」（小学 6 年・特定の動作に反応して複数のプログラム・#3702）の仕様。
 * スクリプトの実行を答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。本物の VM で code を
 * 動かすのは challenge-goals-per-locale-guide.test.js。
 */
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

const COURSE_ID = 'guidebook-wo-tsukurou';
const IDS = ['guide-l1-intro', 'guide-l1-signal', 'guide-l1-fix', 'guide-l1-back', 'guide-l1-more'];
const challenge = (id) => findChallenge(id).challenge;

const FLAG = { hat: 'event_whenflagclicked', fields: {} };
const CLICK = { hat: 'event_whenthisspriteclicked', fields: {} };
const RECEIVE = (message) => ({ hat: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: message } });

// 生徒が足したスプライト（見張りを始めたときにいなかったもの）
const ADDED = new Set(['shop']);
// 1 回の実行を記録する（targetId のスプライトで）。ops は [opcode, args] の並び、says はその実行で言った文
const evaluate = (id, runs, { sprites = 3 } = {}) => {
    const facts = createFacts();
    runs.forEach(({ target = 'town', trigger, ops = [], says = [] }) => {
        const added = ADDED.has(target);
        const run = startRun(facts, { trigger, targetId: target, added });
        ops.forEach(([opcode, args = {}]) => recordExecution(facts, run, opcode, args));
        says.forEach((text) => recordSay(facts, { text, targetId: target, added, run }));
    });
    const targets = Array.from({ length: sprites }, (_, i) => ({ id: `s${i}`, isStage: false }));
    return evaluateGoal(challenge(id).goal, facts, { variables: [], targets, spriteCount: sprites }).satisfied;
};
// 矢印が「つぎへ」を送り、建物・木が受け取る（送り手は矢印）
const send = (message) => ({
    target: 'arrow',
    trigger: CLICK,
    ops: [['event_broadcast', { BROADCAST_OPTION: message }]],
});
const receive = (target, message, op) => ({ target, trigger: RECEIVE(message), ops: [[op]] });

describe('course "ガイドブックをつくろう" (#3702)', () => {
    test('is a blocks course for 小学 6 年生 (各教科), in the category アプリ・ゲーム', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(course.audience).toEqual({ grades: [6, 6], subject: SUBJECTS.GENERAL });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('ガイドブックをつくろう');
        expect(course.lessons.map((l) => l.id)).toEqual(['guide-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('has the 5 challenges: the first 3 are required and the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            '場所を押したら紹介しよう',
            '合図でページを切りかえよう',
            '友達に使ってもらって直そう',
            'もどれるようにしよう',
            '場所をふやそう',
        ]);
    });

    test('every challenge starts with the town, the park and the arrow', () => {
        IDS.map(challenge).forEach((c) => {
            expect(c.setup.sprites).toEqual(['Buildings', 'Tree1', 'Arrow1']);
        });
        // 2 は 1 の答え、4・5 は 3 の答えから始める
        expect(challenge('guide-l1-signal').setup.code).toBe(challenge('guide-l1-intro').code);
        expect(challenge('guide-l1-back').setup.spriteCodes).toEqual(challenge('guide-l1-fix').spriteCodes);
        expect(challenge('guide-l1-more').setup.spriteCodes).toEqual(challenge('guide-l1-fix').spriteCodes);
    });

    test('3 starts from the guidebook with the mistakes a friend finds', () => {
        const [park] = challenge('guide-l1-fix').setup.spriteCodes;
        expect(park.sprite).toBe('Tree1');
        // 木の待つ合図の名前がちがい、紹介が旗のスクリプトに入っている
        expect(localizeCode(park.code, 'ja')).toMatch(/when_receive\("つぎ"\)/);
        expect(localizeCode(park.code, 'ja')).not.toMatch(/when_clicked/);
        const [fixed] = challenge('guide-l1-fix').spriteCodes;
        expect(localizeCode(fixed.code, 'ja')).toMatch(/when_receive\("つぎへ"\)/);
        expect(localizeCode(fixed.code, 'ja')).toMatch(/when_clicked do\n {2}say\("ここは 公園だよ", 2\)/);
        expect(localizeCode(fixed.code, 'en')).toMatch(/when_receive\("next"\)/);
    });

    test('every challenge has a valid goal, a code and hints', () => {
        IDS.map(challenge).forEach((c) => {
            expect(validateGoal(c.goal)).toEqual([]);
            expect(c.code).toBeTruthy();
            expect(c.steps.length).toBeGreaterThan(2);
            expect(c.debug).toHaveLength(2);
        });
    });

    test('the quizzes of the required challenges are valid', () => {
        ['guide-l1-intro', 'guide-l1-signal', 'guide-l1-fix'].forEach((id) =>
            expect(validateQuiz(challenge(id).quiz)).toEqual([]),
        );
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.guidebook-wo-tsukurou|lesson\.guide-|challenge\.guide-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(50);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, jaHira: typeof jaHira[id] }).toEqual({ id, jaHira: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
        expect(
            Object.keys(en)
                .filter((id) => /^gui\.lessons\.challenge\.guide-/.test(id))
                .sort(),
        ).toEqual(ids.filter((id) => /^gui\.lessons\.challenge\.guide-/.test(id)).sort());
    });

    test('the hint of 5 tells not to write the address or the name (#4356)', () => {
        const id = 'gui.lessons.challenge.guide-l1-more.step2';
        expect(ja[id]).toMatch(/住所や自分の名前は書かないでね。/);
        expect(jaHira[id]).toMatch(/じゅうしょや じぶんの なまえは かかないでね。/);
        expect(en[id]).toMatch(/Do not write your address or your name\./);
    });
});

describe('the goals of the course "ガイドブックをつくろう" (#3702)', () => {
    const SAY = (text) => [['looks_sayforsecs', { MESSAGE: text }]];

    test('1 紹介: clicking says two different sentences', () => {
        const intro = { trigger: CLICK, ops: [...SAY('ここは 駅前の 町だよ'), ...SAY('お店が たくさん あるよ')] };
        expect(evaluate('guide-l1-intro', [intro])).toBe(true);
        // 1 つしか言わない
        expect(evaluate('guide-l1-intro', [{ trigger: CLICK, ops: SAY('ここは 駅前の 町だよ') }])).toBe(false);
        // 旗で言った
        expect(evaluate('guide-l1-intro', [{ ...intro, trigger: FLAG }])).toBe(false);
    });

    test('2 合図: clicking the arrow sends next, and the town hides and the park shows', () => {
        const ok = [send('つぎへ'), receive('town', 'つぎへ', 'looks_hide'), receive('park', 'つぎへ', 'looks_show')];
        expect(evaluate('guide-l1-signal', ok)).toBe(true);
        expect(
            evaluate('guide-l1-signal', [
                send('next'),
                receive('town', 'next', 'looks_hide'),
                receive('park', 'next', 'looks_show'),
            ]),
        ).toBe(true);
        // 木が出ない
        expect(evaluate('guide-l1-signal', ok.slice(0, 2))).toBe(false);
        // 合図の名前がちがう
        expect(
            evaluate('guide-l1-signal', [
                send('ほげ'),
                receive('town', 'ほげ', 'looks_hide'),
                receive('park', 'ほげ', 'looks_show'),
            ]),
        ).toBe(false);
    });

    test('3 直す: the park shows on next and tells about itself when clicked', () => {
        const parkIntro = { target: 'park', trigger: CLICK, says: ['ここは 公園だよ'] };
        const shows = [send('つぎへ'), receive('park', 'つぎへ', 'looks_show')];
        expect(evaluate('guide-l1-fix', [...shows, parkIntro])).toBe(true);
        // 始めのまま: 紹介は旗で、待つ合図は「つぎ」
        expect(
            evaluate('guide-l1-fix', [
                send('つぎへ'),
                { ...parkIntro, trigger: FLAG },
                receive('park', 'つぎ', 'looks_show'),
            ]),
        ).toBe(false);
        // 紹介だけ直した
        expect(evaluate('guide-l1-fix', [send('つぎへ'), parkIntro])).toBe(false);
        // 合図だけ直した
        expect(evaluate('guide-l1-fix', shows)).toBe(false);
    });

    test('4 もどる: a 4th sprite sends back, and the town shows and the park hides', () => {
        const back = [
            { target: 'button', trigger: CLICK, ops: [['event_broadcast', { BROADCAST_OPTION: 'もどる' }]] },
            receive('town', 'もどる', 'looks_show'),
            receive('park', 'もどる', 'looks_hide'),
        ];
        expect(evaluate('guide-l1-back', back, { sprites: 4 })).toBe(true);
        // ボタンを足していない
        expect(evaluate('guide-l1-back', back, { sprites: 3 })).toBe(false);
        // 木が隠れない
        expect(evaluate('guide-l1-back', back.slice(0, 2), { sprites: 4 })).toBe(false);
        // en の名前でもよい
        expect(
            evaluate(
                'guide-l1-back',
                [
                    { ...back[0], ops: [['event_broadcast', { BROADCAST_OPTION: 'back' }]] },
                    receive('town', 'back', 'looks_show'),
                    receive('park', 'back', 'looks_hide'),
                ],
                { sprites: 4 },
            ),
        ).toBe(true);
        // ボタンを押さずに、旗で「もどる」を送った
        expect(evaluate('guide-l1-back', [{ ...back[0], trigger: FLAG }, ...back.slice(1)], { sprites: 4 })).toBe(
            false,
        );
    });

    test('5 ふやす: a new place shows on next and says a new sentence when clicked', () => {
        const more = [
            send('つぎへ'),
            receive('shop', 'つぎへ', 'looks_show'),
            { target: 'shop', trigger: CLICK, says: ['ここは くだもの屋さんだよ'] },
        ];
        expect(evaluate('guide-l1-more', more, { sprites: 4 })).toBe(true);
        // 場所を足していない
        expect(evaluate('guide-l1-more', more, { sprites: 3 })).toBe(false);
        // 公園の紹介のまま（新しい紹介ではない）
        expect(
            evaluate(
                'guide-l1-more',
                [...more.slice(0, 2), { target: 'park', trigger: CLICK, says: ['ここは 公園だよ'] }],
                {
                    sprites: 4,
                },
            ),
        ).toBe(false);
        const saying = (text) => [...more.slice(0, 2), { target: 'shop', trigger: CLICK, says: [text] }];
        // 町・公園の紹介の文を空白なしで写しても、新しい紹介ではない
        ['ここは公園だよ', 'お店がたくさんあるよ', 'this is the park'].forEach((text) =>
            expect({ text, ok: evaluate('guide-l1-more', saying(text), { sprites: 4 }) }).toEqual({
                text,
                ok: false,
            }),
        );
        // 始めからいる木が「つぎへ」で出て、建物の紹介の文を変えただけ（足した場所は「つぎへ」で出ず、紹介もしない・#3767）
        expect(
            evaluate(
                'guide-l1-more',
                [
                    send('つぎへ'),
                    receive('park', 'つぎへ', 'looks_show'),
                    { target: 'town', trigger: CLICK, says: ['ここは パン屋さんだよ'] },
                ],
                { sprites: 4 },
            ),
        ).toBe(false);
        // 足した場所は「つぎへ」で出るが、紹介したのは始めからいる建物
        expect(
            evaluate(
                'guide-l1-more',
                [...more.slice(0, 2), { target: 'town', trigger: CLICK, says: ['ここは パン屋さんだよ'] }],
                { sprites: 4 },
            ),
        ).toBe(false);
        // 足した場所が紹介するが、「つぎへ」で出るのは始めからいる木だけ
        expect(
            evaluate('guide-l1-more', [send('つぎへ'), receive('park', 'つぎへ', 'looks_show'), more[2]], {
                sprites: 4,
            }),
        ).toBe(false);
        // 公園・駅などの語を含んでも、自分で考えた紹介なら通す
        ['公園の となりの パン屋さんだよ', '駅前の 本屋さんだよ', 'This is the bus station'].forEach((text) =>
            expect({ text, ok: evaluate('guide-l1-more', saying(text), { sprites: 4 }) }).toEqual({ text, ok: true }),
        );
    });
});
