/**
 * コース「ちほうクイズをつくろう」（社会・小学 4 年・書籍の第 3 章への入り口・#2797）の仕様。
 * 判定は言った文字・変数・リストの中身で見る（プログラムの形は見ない）。言った文字と答え・スクリプトの実行を
 * 記録して、goal を満たす／満たさないを確かめる。本物の VM で code を動かすのは
 * challenge-goals-per-locale-region.test.js。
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
import {
    createFacts,
    evaluateGoal,
    recordAnswer,
    recordExecution,
    recordSay,
    startRun,
    validateGoal,
} from '../../../../src/lib/lessons/goal';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const COURSE_ID = 'chihou-quiz-wo-tsukurou';
const IDS = ['region-l1-ask', 'region-l1-score', 'region-l1-list', 'region-l1-weak', 'region-l1-intro'];
const challenge = (id) => findChallenge(id).challenge;
const FLAG = { hat: 'event_whenflagclicked' };

// 旗のスクリプトで聞いて答え、言う（1 回の実行）。answer が null なら聞かずに言う
const askAndSay = (facts, answer, text) => {
    const run = startRun(facts, { trigger: FLAG, targetId: 'cat' });
    if (answer !== null) {
        recordExecution(facts, run, 'sensing_askandwait', { QUESTION: '鳥取県は何地方？' });
        recordAnswer(facts, answer);
    }
    recordSay(facts, { targetId: 'cat', text, run });
};
const askSatisfied = (pairs) => {
    const facts = createFacts();
    pairs.forEach(([answer, text]) => askAndSay(facts, answer, text));
    return evaluateGoal(challenge('region-l1-ask').goal, facts, {}).satisfied;
};

describe('course "ちほうクイズをつくろう" (#2797)', () => {
    test('is a blocks course for 社会・小学 4 年, in the category アプリ・ゲーム', () => {
        const course = findCourse(COURSE_ID);
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.BLOCKS);
        expect(course.category).toBe(COURSE_CATEGORIES.APPS_AND_GAMES);
        expect(course.audience).toEqual({ grades: [4, 4], subject: SUBJECTS.SOCIAL_STUDIES });
        // 「きょうからプログラマー」を前提にしない（じゅんびチェックの土台なし）
        expect(course.baseChallenges).toEqual([]);
        expect(validateCourse(course)).toEqual([]);
        expect(ja[course.name.id]).toBe('ちほうクイズをつくろう');
        expect(course.lessons.map((l) => l.id)).toEqual(['region-l1']);
        expect(courseSize(course)).toEqual({ lessonCount: 1, challengeCount: 5 });
    });

    test('has the 5 challenges: the first 3 are required and the last 2 advanced', () => {
        const [lesson] = findCourse(COURSE_ID).lessons;
        expect(lesson.challenges.map((c) => c.id)).toEqual(IDS);
        expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        expect(lesson.checkCount).toBe(3);
        expect(lesson.challenges.map((c) => ja[c.name.id])).toEqual([
            'ちほうクイズを出そう',
            '3 問出して点数をつけよう',
            'リストから順番に出そう',
            'にがてをおぼえよう',
            'ふるさとを紹介しよう',
        ]);
    });

    test('every challenge has a valid goal, a code for every locale and hints', () => {
        IDS.map(challenge).forEach((c) => {
            expect(validateGoal(c.goal)).toEqual([]);
            expect(Object.keys(c.code).sort()).toEqual(['en', 'ja', 'ja-Hira']);
            expect(c.steps.length).toBeGreaterThan(2);
            expect(c.debug).toHaveLength(2);
        });
        // 5 の紹介は、足したスプライト（建物）に入れる
        expect(challenge('region-l1-intro').spriteCodes.map((s) => s.sprite)).toEqual(['Buildings']);
    });

    test('introduces Chapter 3 of the book as the related material (no link until the human decides it)', () => {
        const { materials } = findCourse(COURSE_ID);
        expect(materials.map((m) => [m.id, m.kind, m.url])).toEqual([
            ['kirakira-ruby-ch3', MATERIAL_KINDS.BOOK, 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/'],
        ]);
        expect(ja[materials[0].title.id]).toMatch(/第 3 章/);
        expect(jaHira[materials[0].note.id]).not.toMatch(/\p{Script=Han}/u);
        expect(en[materials[0].note.id]).toMatch(/Chapter 3/);
    });

    test('the quizzes are valid', () => {
        ['region-l1-ask', 'region-l1-list'].forEach((id) => expect(validateQuiz(challenge(id).quiz)).toEqual([]));
    });

    test('every message of the course is in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.chihou-quiz-wo-tsukurou|lesson\.region-|challenge\.region-)/.test(id),
        );
        expect(ids.length).toBeGreaterThan(40);
        ids.forEach((id) => {
            expect({ id, en: typeof en[id] }).toEqual({ id, en: 'string' });
            expect({ id, jaHira: typeof jaHira[id] }).toEqual({ id, jaHira: 'string' });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/\p{Script=Han}/u) });
        });
        expect(
            Object.keys(en)
                .filter((id) => /^gui\.lessons\.challenge\.region-/.test(id))
                .sort(),
        ).toEqual(ids.filter((id) => /^gui\.lessons\.challenge\.region-/.test(id)).sort());
    });

    test('ja-Hira separates the words with spaces like the other new courses', () => {
        expect(jaHira['gui.lessons.course.chihou-quiz-wo-tsukurou.name']).toBe('ちほうクイズを つくろう');
        expect(jaHira['gui.lessons.challenge.region-l1-ask.task']).toMatch(/^みどりの はたを おしたら/);
        expect(jaHira['gui.lessons.course.chihou-quiz-wo-tsukurou.description']).toMatch(/クイズを つくり/);
        // the answer that the student types stays as it is
        expect(jaHira['gui.lessons.challenge.region-l1-ask.task']).toMatch(/こたえが「ちゅうごく」なら/);
    });

    test('the code of ja-Hira has no kanji (the program says hiragana only)', () => {
        IDS.map(challenge).forEach((c) => {
            expect(c.code['ja-Hira']).not.toMatch(/\p{Script=Han}/u);
            (c.spriteCodes || []).forEach((s) => expect(s.code['ja-Hira']).not.toMatch(/\p{Script=Han}/u));
        });
    });

    test('the hint of 5 tells not to write the address or the name', () => {
        expect(ja['gui.lessons.challenge.region-l1-intro.step2']).toMatch(/住所/);
        expect(jaHira['gui.lessons.challenge.region-l1-intro.step2']).toMatch(/じゅうしょ/);
        expect(en['gui.lessons.challenge.region-l1-intro.step2']).toMatch(/address/);
    });
});

describe('the goals of the course "ちほうクイズをつくろう" (#2797)', () => {
    test('1: says "せいかい" for the right answer and the region for a wrong answer', () => {
        expect(
            askSatisfied([
                ['ちゅうごく', 'せいかい！'],
                ['とうほく', 'ざんねん！ ちゅうごく地方だよ'],
            ]),
        ).toBe(true);
        expect(
            askSatisfied([
                ['Chugoku', 'Correct!'],
                ['Tohoku', 'Sorry! It is Chugoku.'],
            ]),
        ).toBe(true);
        // 表記のゆれ（ちゅうごくちほう・中国地方）も正しい答え
        expect(
            askSatisfied([
                ['中国地方', 'せいかい！'],
                ['しこく', 'こたえは ちゅうごく'],
            ]),
        ).toBe(true);
        expect(askSatisfied([['ちゅうごくちほう', 'せいかい！']])).toBe(false);
        // まちがえたときを試していない
        expect(askSatisfied([['ちゅうごく', 'せいかい！']])).toBe(false);
        // 表記のゆれの「ちゅうごくちほう」で「ざんねん」になっても、まちがえたときを試したことにはしない
        expect(
            askSatisfied([
                ['ちゅうごく', 'せいかい！'],
                ['ちゅうごくちほう', 'ざんねん！ ちゅうごく地方だよ'],
            ]),
        ).toBe(false);
        // まちがった答えに「せいかい」と言い、正しい答えに地方の名前を言った（逆）
        expect(
            askSatisfied([
                ['とうほく', 'せいかい！'],
                ['ちゅうごく', 'ちゅうごく地方だよ'],
            ]),
        ).toBe(false);
        // 分けずに、いつも「せいかい」と地方の名前を言う（もし〜なら でなければ を使っていない）
        expect(
            askSatisfied([
                ['ちゅうごく', 'せいかい！ ちゅうごく地方だよ'],
                ['とうほく', 'せいかい！ ちゅうごく地方だよ'],
            ]),
        ).toBe(false);
        expect(
            askSatisfied([
                ['Chugoku', 'Correct! It is Chugoku.'],
                ['Tohoku', 'Correct! It is Chugoku.'],
            ]),
        ).toBe(false);
        // 「不正解」「Incorrect」は「せいかい」ではない
        expect(
            askSatisfied([
                ['ちゅうごく', 'せいかい！'],
                ['とうほく', '不正解！ 中国地方だよ'],
            ]),
        ).toBe(true);
        expect(
            askSatisfied([
                ['ちゅうごく', '不正解'],
                ['とうほく', 'ざんねん！ ちゅうごく地方だよ'],
            ]),
        ).toBe(false);
        expect(
            askSatisfied([
                ['Chugoku', 'Correct!'],
                ['Tohoku', 'Incorrect! It is Chugoku.'],
            ]),
        ).toBe(true);
    });

    test('2: 3 different questions, the score changed and said in one run', () => {
        const run = (questions, { change = true, say = '2', score = 2 } = {}) => {
            const facts = createFacts();
            const r = startRun(facts, { trigger: FLAG, targetId: 'cat' });
            recordExecution(facts, r, 'data_setvariableto', { VALUE: 0 });
            questions.forEach((q) => recordExecution(facts, r, 'sensing_askandwait', { QUESTION: q }));
            if (change) recordExecution(facts, r, 'data_changevariableby', { VALUE: 1 });
            recordSay(facts, { targetId: 'cat', text: say, run: r, variables: { 得点: score } });
            return evaluateGoal(challenge('region-l1-score').goal, facts, {}).satisfied;
        };
        const three = ['鳥取県は何地方？', '宮城県は何地方？', '香川県は何地方？'];
        expect(run(three)).toBe(true);
        // 同じ問題を 3 回
        expect(run(['鳥取県は何地方？', '鳥取県は何地方？', '鳥取県は何地方？'])).toBe(false);
        // 得点をふやしていない
        expect(run(three, { change: false })).toBe(false);
        // 得点ではない文字を言った
        expect(run(three, { say: 'おわり' })).toBe(false);
    });

    test('4: only the prefectures answered wrong go into the list "にがて" (#2849)', () => {
        const run = (weak) => {
            const facts = createFacts();
            const r = startRun(facts, { trigger: FLAG, targetId: 'cat' });
            [
                ['鳥取', 'ちゅうごく'],
                ['宮城', 'ちゅうごく'],
                ['香川', 'しこく'],
            ].forEach(([name, answer]) => {
                recordExecution(facts, r, 'sensing_askandwait', { QUESTION: `${name}県は何地方？` });
                recordAnswer(facts, answer);
                recordExecution(facts, r, 'data_addtolist', { ITEM: name, LIST: { id: 'x', name: '県名' } });
            });
            recordExecution(facts, r, 'data_listcontents', {});
            const snapshot = {
                variables: [
                    { name: '県名', type: 'list', value: ['鳥取', '宮城', '香川'], isStage: false },
                    { name: '地方', type: 'list', value: ['ちゅうごく', 'とうほく', 'しこく'], isStage: false },
                    { name: 'にがて', type: 'list', value: weak, isStage: false },
                ],
            };
            return evaluateGoal(challenge('region-l1-weak').goal, facts, snapshot).satisfied;
        };
        expect(run(['宮城'])).toBe(true);
        // まちがえたかどうかに関係なく、全部の県を入れた
        expect(run(['鳥取', '宮城', '香川'])).toBe(false);
        // まちがえていない県を入れた
        expect(run(['香川'])).toBe(false);
        expect(run([])).toBe(false);
    });

    test('5: 3 different sentences when a sprite is clicked, with 2 sprites or more', () => {
        const run = (texts, spriteCount = 2) => {
            const facts = createFacts();
            const r = startRun(facts, { trigger: { hat: 'event_whenthisspriteclicked' }, targetId: 'town' });
            texts.forEach((text) => recordExecution(facts, r, 'looks_sayforsecs', { MESSAGE: text, SECS: 2 }));
            return evaluateGoal(challenge('region-l1-intro').goal, facts, { spriteCount }).satisfied;
        };
        expect(run(['ここは わたしの 町', 'くだものが とれるよ', 'おまつりが あるよ'])).toBe(true);
        expect(run(['ここは わたしの 町', 'くだものが とれるよ', 'おまつりが あるよ'], 1)).toBe(false);
        expect(run(['ここは わたしの 町', 'ここは わたしの 町', 'おまつりが あるよ'])).toBe(false);
    });
});
