/**
 * ヒントの文が「書き方の決まり」（docs/lessons/design.md の「ヒント」）に合っているかを、機械で見られる所だけ見張る:
 * 1 行の字数・「これ」「それ」だけで指す言い方・ja-Hira に残った漢字・ja / ja-Hira / en のヒントの数。
 * 全部のコースを見る。まだ直していない文と、理由があって残す文は hint-text-exceptions/ にコースごとに書く
 * （書き方は test/helpers/lesson-hint-text-rules.js の頭）。
 */
import { COURSES } from '../../../../src/lib/lessons/courses';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import {
    HINT_LINE_LIMIT,
    checkAgainstExceptions,
    collectHints,
    exceptionFileOf,
    hasKanji,
    longestLineLength,
    looseHintIds,
    missingLanguages,
    pointsVaguely,
    readExceptionFiles,
} from '../../../helpers/lesson-hint-text-rules';

const TABLES = { ja, 'ja-Hira': jaHira, en };

describe('the rules', () => {
    test('the length is that of the longest line, without the ** of the emphasis', () => {
        expect(longestLineLength('**ネコ**を押そう。')).toBe(7);
        expect(longestLineLength('ひとり: 次へ。\nペア: 2 人で決めよう。')).toBe(13);
        expect(longestLineLength('')).toBe(0);
    });

    test.each([
        'その下に、これもくっつけよう。',
        'それを「言う」に入れよう。',
        '向いて、進む。これをずっとくり返すよ。',
        'これまでのブロックに、これをつなげよう。',
        'これ から えらぼう。',
    ])('points with only これ / それ: %s', (text) => {
        expect(pointsVaguely(text)).toBe(true);
    });

    test.each([
        'その下に、紫の「言う」をくっつけよう。',
        'それぞれのセリフを書こう。',
        'それから、旗を押そう。',
        '[それ以外] の枝に進むよ。',
        '[それいがい] の えだに すすむよ。',
        'これまでのレッスンで作ったよ。',
        'これからプログラムを作ろう。',
        'それでも動かないときは、答えを見よう。',
        'それでは、旗を押そう。',
        'それなら、答えを見よう。',
        '右へ進むかな。それとも左かな。',
    ])('does not point with only これ / それ: %s', (text) => {
        expect(pointsVaguely(text)).toBe(false);
    });

    test('kanji are found, kana and signs are not', () => {
        expect(hasKanji('きいろい「イベント」の ▼ を 1 かい おそう。')).toBe(false);
        expect(hasKanji('きいろい「旗」を おそう。')).toBe(true);
        expect(hasKanji('人々')).toBe(true);
    });

    test('a hint is missing where a language has no text or an empty one', () => {
        const tables = { ja: { a: 'あ', b: 'い' }, 'ja-Hira': { a: 'あ', b: '' }, en: { a: 'a' } };
        expect(missingLanguages('a', tables)).toEqual([]);
        expect(missingLanguages('b', tables)).toEqual(['ja-Hira', 'en']);
    });
});

describe('collectHints', () => {
    const message = (id) => ({ id, defaultMessage: id });
    const course = (id, challenge) => ({ id, warmupLessons: [], lessons: [{ challenges: [challenge] }] });

    test('takes every text a page can show, and the hand-written text of the other role', () => {
        const steps = [
            { title: message('one'), note: message('note') },
            { title: message('two'), classroomTitle: message('two.inClass') },
        ];
        const hints = collectHints([course('c1', { id: 'x', steps })], { en: { 'one.asShimacat': 'One' } });
        expect(hints.map((h) => h.id)).toEqual(['one', 'one.asShimacat', 'note', 'two', 'two.inClass']);
        expect(hints[0].courses).toEqual(['c1']);
    });

    test('a text used in several courses is one hint, kept in the shared file', () => {
        const challenge = (id) => ({ id, steps: [{ title: message('common') }, { title: message(id) }] });
        const hints = collectHints([course('c1', challenge('x')), course('c2', challenge('y'))], {});
        expect(hints.map((h) => [h.id, exceptionFileOf(h)])).toEqual([
            ['common', 'shared'],
            ['x', 'c1'],
            ['y', 'c2'],
        ]);
    });

    test('a stepN text that no page shows is loose (a hint was removed in the course but not in the words)', () => {
        const key = 'gui.lessons.challenge.x.step';
        const tables = {
            ja: { [`${key}1`]: 'あ' },
            en: {
                [`${key}1`]: 'a',
                [`${key}2`]: 'b',
                [`${key}1.asShimacat`]: 'c',
                'gui.lessons.challenge.x.debug1': 'd',
            },
        };
        const hints = collectHints([course('c1', { id: 'x', steps: [{ title: message(`${key}1`) }] })], tables);
        expect(looseHintIds(hints, tables)).toEqual([`en: ${key}2`]);
    });
});

describe('checkAgainstExceptions', () => {
    const values = { long: 70, grew: 90, fixed: 40, fine: 10 };
    const check = (exceptions) =>
        checkAgainstExceptions({ values, limit: 60, notRevised: {}, allowed: {}, ...exceptions });

    test('a text over the limit fails unless it is in the list', () => {
        expect(check({ notRevised: { grew: 90 } })).toEqual(['long: 70 > 60']);
        expect(check({ notRevised: { grew: 90 }, allowed: { long: { value: 70, reason: '見本の文' } } })).toEqual([]);
    });

    test('a listed text that got worse fails', () => {
        expect(check({ notRevised: { long: 70, grew: 80 } })).toEqual(['grew: 90, but 80 is listed']);
    });

    test('a listed text that was revised but is still over the limit fails (it needs a reason in allowed)', () => {
        expect(check({ notRevised: { long: 70, grew: 160 } })).toEqual(['grew: 90, but 160 is listed']);
        expect(check({ notRevised: { long: 70 }, allowed: { grew: { value: 160, reason: '見本の文' } } })).toEqual([
            'grew: 90, but 160 is listed',
        ]);
    });

    test('an allowed text without its value fails', () => {
        expect(check({ notRevised: { long: 70 }, allowed: { grew: { reason: '見本の文' } } })).toEqual([
            'grew: 90, but undefined is listed',
        ]);
    });

    test('a listed text that is fixed, or is gone, must leave the list', () => {
        const listed = { long: 70, grew: 90, fixed: 65, gone: 80 };
        expect(check({ notRevised: listed })).toEqual([
            'fixed: fixed (40), remove it from the list',
            'gone: no such hint, remove it from the list',
        ]);
    });

    test('an allowed text needs a reason, and is not listed twice', () => {
        expect(check({ notRevised: { long: 70, grew: 90 }, allowed: { long: { value: 70, reason: ' ' } } })).toEqual([
            'long: write the reason',
            'long: listed twice',
        ]);
    });
});

describe('the hints of all courses', () => {
    const hints = collectHints(COURSES, TABLES);
    const files = readExceptionFiles();
    const fileNames = [...COURSES.map((course) => course.id), 'shared'];

    const problems = (name, rule, limit, valueOf) => {
        const { notRevised = {}, allowed = {} } = files[name] || {};
        const values = Object.fromEntries(
            hints.filter((hint) => exceptionFileOf(hint) === name).map((hint) => [hint.id, valueOf(hint.id)]),
        );
        return checkAgainstExceptions({ values, limit, notRevised: notRevised[rule], allowed: allowed[rule] });
    };

    // 答えを書く問題のコースは除く。ヒントが文言の id ではなく日本語のデータ（text）で、collectHints が集めない
    test('every course has hints to look at', () => {
        const isAnswerCourse = (course) =>
            course.lessons.every((lesson) => lesson.challenges.every((challenge) => challenge.answerProblem));
        COURSES.filter((course) => !isAnswerCourse(course)).forEach((course) => {
            const hasHints = hints.some((h) => h.courses.includes(course.id));
            expect({ id: course.id, hasHints }).toEqual({ id: course.id, hasHints: true });
        });
    });

    test('the exception files are of the courses, with only the known rules', () => {
        expect(Object.keys(files).filter((name) => !fileNames.includes(name))).toEqual([]);
        Object.entries(files).forEach(([name, { notRevised = {}, allowed = {}, ...rest }]) => {
            const rules = [...Object.keys(notRevised), ...Object.keys(allowed)];
            const unknown = rules.filter((rule) => !['tooLong', 'pointsVaguely'].includes(rule));
            expect({ name, unknown: [...Object.keys(rest), ...unknown] }).toEqual({ name, unknown: [] });
        });
    });

    test.each(fileNames)(`%s: a line of a hint is ${HINT_LINE_LIMIT} characters or less (ja)`, (name) => {
        expect(problems(name, 'tooLong', HINT_LINE_LIMIT, (id) => longestLineLength(ja[id] || ''))).toEqual([]);
    });

    test.each(fileNames)('%s: a hint does not point with only これ / それ (ja / ja-Hira)', (name) => {
        const count = (id) => [ja[id], jaHira[id]].filter((text) => pointsVaguely(text)).length;
        expect(problems(name, 'pointsVaguely', 0, count)).toEqual([]);
    });

    test('the ja-Hira texts have no kanji', () => {
        expect(hints.filter(({ id }) => hasKanji(jaHira[id])).map(({ id }) => id)).toEqual([]);
    });

    // 部分の名前は docs/lessons/design.md の「部分の名前は Scratch Wiki の名前」。画面の名前の札とクイズも Code Area
    test('the en texts of the lessons call the place to put blocks Code Area, not Script Area', () => {
        const lessonIds = Object.keys(en).filter((id) => id.startsWith('gui.lessons.'));
        expect(lessonIds.length).toBeGreaterThan(0);
        expect(lessonIds.filter((id) => /scripts? area/i.test(en[id]))).toEqual([]);
    });

    test('ja, ja-Hira and en have the same hints', () => {
        const missing = hints
            .map(({ id }) => ({ id, missing: missingLanguages(id, TABLES) }))
            .filter((entry) => entry.missing.length > 0);
        expect(missing).toEqual([]);
        expect(looseHintIds(hints, TABLES)).toEqual([]);
    });
});
