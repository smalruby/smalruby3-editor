/**
 * コース「リズムをつくろう」（音楽・小学 3 年・書籍の第 2 章への入り口・#2796）の仕様。
 * 判定は鳴らしたドラム・音符と拍の数で見る（「1 小節の拍の合計がそろっている」は見られない）。スクリプトの実行を
 * 答えのプログラムどおりに記録して、goal を満たす／満たさないを確かめる。本物の VM で code を動かすのは
 * challenge-goals-per-locale-rhythm.test.js。
 */
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    MATERIAL_KINDS,
    SUBJECTS,
    courseSize,
    findChallenge,
    findCourse,
    validateCourse,
    validateQuiz,
} from '../../../../src/lib/lessons/courses';
import { createFacts, evaluateGoal, recordExecution, startRun, validateGoal } from '../../../../src/lib/lessons/goal';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'rizumu-wo-tsukurou';
const IDS = [
    'rhythm-l1-beat',
    'rhythm-l1-repeat',
    'rhythm-l1-ending',
    'rhythm-l1-together',
    'rhythm-l1-melody',
    'rhythm-l1-fix',
];
const challenge = (id) => findChallenge(id).challenge;

const FLAG = { hat: 'event_whenflagclicked' };
const key = (k) => ({ hat: 'event_whenkeypressed', fields: { KEY_OPTION: k } });
// 1 回のスクリプトの実行を記録する。ops は [opcode, args] の並び
const record = (facts, trigger, ops) => {
    const run = startRun(facts, { trigger, targetId: 'cat' });
    ops.forEach(([opcode, args]) => recordExecution(facts, run, opcode, args));
};
const times = (n, ops) => Array.from({ length: n }, () => ops).flat();
const drum = (beats, drumNum = '1') => ['music_playDrumForBeats', { DRUM: drumNum, BEATS: beats }];
const rest = (beats = 1) => ['music_restForBeats', { BEATS: beats }];
const note = (n) => ['music_playNoteForBeats', { NOTE: n, BEATS: 1 }];
const repeat = (n) => ['control_repeat', { TIMES: n }];
const MEASURE = [drum(1), drum(1), drum(1), rest()];
// runs は [trigger, ops] の並び
const satisfied = (id, runs) => {
    const facts = createFacts();
    runs.forEach(([trigger, ops]) => record(facts, trigger, ops));
    return evaluateGoal(challenge(id).goal, facts, {}).satisfied;
};

describe('course "リズムをつくろう" (#2796)', () => {
    test('is a blocks course of rhythm for 音楽・小学 3 年, in the category 音と図形', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.SOUND_AND_SHAPES);
        expect(course.audience).toEqual({ grades: [3, 3], subject: SUBJECTS.MUSIC });
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('リズムをつくろう');
        expect(course.lessons.map((l) => l.id)).toEqual(['rhythm-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 6 });
    });

    // 6 の「まちがいをなおそう」は、公開のあとに足した発展（#3704・fix-challenges.test.js）。公開中の番号を変えないよう最後に置く（#4977）
    test('has the 6 challenges: the first 3 are required and the last 3 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            '4 拍のリズムを鳴らそう',
            'くり返して 4 小節にしよう',
            '最後だけ変えよう',
            '2 つの楽器をいっしょに鳴らそう',
            'キーでメロディを鳴らそう',
            'まちがいをなおそう',
        ]);
    });

    test('every challenge loads the music extension and has a goal, a code and hints', () => {
        IDS.map(challenge).forEach((c) => {
            expect(c.setup.extensions).toEqual(['music']);
            expect(validateGoal(c.goal)).toEqual([]);
            expect(typeof c.code).toBe('string');
            expect(c.code).toMatch(/^when_flag_clicked do\n/);
            expect(c.steps.length).toBeGreaterThan(2);
            expect(c.debug).toHaveLength(2);
        });
    });

    test('introduces Chapter 2 of the book as the related material (no link until the human decides it)', () => {
        const { materials } = findCourse(COURSE_ID);
        expect(materials.map((m) => [m.id, m.kind, m.url])).toEqual([
            ['kirakira-ruby-ch2', MATERIAL_KINDS.BOOK, 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/'],
        ]);
        expect(ja[materials[0].title.id]).toMatch(/第 2 章/);
        expect(jaHira[materials[0].note.id]).not.toMatch(/\p{Script=Han}/u);
        expect(en[materials[0].note.id]).toMatch(/Chapter 2/);
    });

    test('the quizzes of the required challenges are valid', () => {
        ['rhythm-l1-beat', 'rhythm-l1-ending'].forEach((id) => expect(validateQuiz(challenge(id).quiz)).toEqual([]));
    });

    test('a quarter note is 1 beat, and the hints tell that Ruby in books writes it as 0.25', () => {
        const step2 = challenge('rhythm-l1-beat').steps[1].title.id;
        [ja, jaHira, en].forEach((messages) => expect(messages[step2]).toMatch(/0\.25/));
        const explanation = challenge('rhythm-l1-ending').quiz.explanation.id;
        [ja, jaHira, en].forEach((messages) => expect(messages[explanation]).toMatch(/0\.25/));
        expect(challenge('rhythm-l1-ending').quiz.answer).toBe(1);
        expect(ja[challenge('rhythm-l1-ending').quiz.choices[1].id]).toBe('0.5 拍');
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.rizumu-wo-tsukurou|lesson\.rhythm-|challenge\.rhythm-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(40);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, jaHira: typeof jaHira[id] }).toEqual({ id, jaHira: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
        expect(
            Object.keys(en)
                .filter((id) => /^gui\.lessons\.challenge\.rhythm-/.test(id))
                .sort(),
        ).toEqual(ids.filter((id) => /^gui\.lessons\.challenge\.rhythm-/.test(id)).sort());
    });
});

describe('the goals of the course "リズムをつくろう" (#2796)', () => {
    test('1 4 拍: 3 drums of 1 beat and a rest in one flag script', () => {
        expect(satisfied('rhythm-l1-beat', [[FLAG, MEASURE]])).toBe(true);
        // 休まない
        expect(satisfied('rhythm-l1-beat', [[FLAG, [drum(1), drum(1), drum(1), drum(1)]]])).toBe(false);
        // ドラムが 2 つ
        expect(satisfied('rhythm-l1-beat', [[FLAG, [drum(1), drum(1), rest(2)]]])).toBe(false);
        // 別々のスクリプト
        expect(
            satisfied('rhythm-l1-beat', [
                [FLAG, [drum(1), drum(1), drum(1)]],
                [FLAG, [rest()]],
            ]),
        ).toBe(false);
    });

    test('2 4 小節: "repeat" and 12 drums in one flag script', () => {
        expect(satisfied('rhythm-l1-repeat', [[FLAG, [repeat(4), ...times(4, MEASURE)]]])).toBe(true);
        // 「繰り返す」を使わずにならべた
        expect(satisfied('rhythm-l1-repeat', [[FLAG, times(4, MEASURE)]])).toBe(false);
        // 3 回しかくり返していない
        expect(satisfied('rhythm-l1-repeat', [[FLAG, [repeat(3), ...times(3, MEASURE)]]])).toBe(false);
    });

    test('3 最後だけ変える: "repeat" and a drum shorter than 1 beat in one flag script', () => {
        const last = [drum(1), drum(0.5), drum(0.5), drum(1), rest()];
        expect(satisfied('rhythm-l1-ending', [[FLAG, [repeat(3), ...times(3, MEASURE), ...last]]])).toBe(true);
        // 8 分音符が無い
        expect(satisfied('rhythm-l1-ending', [[FLAG, [repeat(4), ...times(4, MEASURE)]]])).toBe(false);
        // 0 拍は音符ではない
        expect(satisfied('rhythm-l1-ending', [[FLAG, [repeat(3), ...times(3, MEASURE), drum(0)]]])).toBe(false);
    });

    test('4 2 つの楽器: the bass drum and a hi-hat (open or closed) by the flag', () => {
        const bass = [FLAG, [repeat(16), ...times(16, [drum(1, '2')])]];
        const hiHat = (n) => [FLAG, [repeat(32), ...times(32, [drum(0.5, n)])]];
        expect(satisfied('rhythm-l1-together', [bass, hiHat('6')])).toBe(true);
        expect(satisfied('rhythm-l1-together', [bass, hiHat('5')])).toBe(true);
        // バスドラムだけ
        expect(satisfied('rhythm-l1-together', [bass])).toBe(false);
        // スネアドラムとハイハット
        expect(satisfied('rhythm-l1-together', [[FLAG, [drum(1, '1')]], hiHat('6')])).toBe(false);
        // ハイハットに 16（ハイハットの番号を含む数）は合わない
        expect(satisfied('rhythm-l1-together', [bass, [FLAG, [drum(1, '16')]]])).toBe(false);
    });

    test('5 キーでメロディ: C, D and E with the keys 1, 2 and 3, and the instrument is set', () => {
        const instrument = [FLAG, [['music_setInstrument', { INSTRUMENT: '3' }]]];
        const keys = [
            [key('1'), [note(60)]],
            [key('2'), [note(62)]],
            [key('3'), [note(64)]],
        ];
        expect(satisfied('rhythm-l1-melody', [instrument, ...keys])).toBe(true);
        // 楽器をえらんでいない
        expect(satisfied('rhythm-l1-melody', keys)).toBe(false);
        // 3 のキーもドを鳴らした
        expect(satisfied('rhythm-l1-melody', [instrument, keys[0], keys[1], [key('3'), [note(60)]]])).toBe(false);
        // 2 のキーのスクリプトが無い
        expect(satisfied('rhythm-l1-melody', [instrument, keys[0], keys[2]])).toBe(false);
    });
});
