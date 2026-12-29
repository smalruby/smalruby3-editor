import {
    COURSE_CATEGORIES,
    COURSES,
    defineCourse,
    defineLesson,
    LANGUAGES,
} from '../../../../src/lib/lessons/courses';
import { emptyProgress } from '../../../../src/lib/lessons/lesson-progress';
import {
    CATEGORY_NAV_SPY_OFFSET,
    categoryNavItems,
    coursesForLocale,
    currentCategory,
    filterCourseStatuses,
    groupStatusesByCategory,
    libraryLanguages,
    matchesQuery,
    normalizeQuery,
    showCategoryNav,
    sortCoursesByCategory,
} from '../../../../src/lib/lessons/library-filter';

// チャレンジの名前（テストでは id をそのまま名前にする）
const nameOf = (challenge) => challenge.id;

const makeCourse = (id, lessons, language = LANGUAGES.BLOCKS) => defineCourse({ id, language, lessons });
const makeLesson = (id, challengeIds) => defineLesson({ id, challenges: challengeIds.map((cid) => ({ id: cid })) });

describe('normalizeQuery', () => {
    test('trims, lowercases and folds full-width letters', () => {
        expect(normalizeQuery('  Ｋｅｙ ')).toBe('key');
        expect(normalizeQuery('')).toBe('');
        expect(normalizeQuery(null)).toBe('');
    });

    test('folds katakana (full- and half-width) into hiragana', () => {
        expect(normalizeQuery('クイズ')).toBe('くいず');
        expect(normalizeQuery('ｷｰ')).toBe('きー');
    });
});

describe('matchesQuery', () => {
    test('matches a part of the name, ignoring case', () => {
        expect(matchesQuery('キーで音を鳴らそう', 'キー')).toBe(true);
        expect(matchesQuery('Play a Sound with a Key', 'KEY')).toBe(true);
        expect(matchesQuery('くり返そう', 'キー')).toBe(false);
        expect(matchesQuery('クイズを作ろう', 'くいず')).toBe(true);
        expect(matchesQuery('キーでおとをならそう', 'きー')).toBe(true);
    });

    test('an empty query matches everything', () => {
        expect(matchesQuery('anything', '')).toBe(true);
        expect(matchesQuery('anything', '   ')).toBe(true);
    });
});

describe('filterCourseStatuses', () => {
    const courses = [
        makeCourse('c1', [makeLesson('l1', ['key-sound', 'arrow-move']), makeLesson('l2', ['repeat'])]),
        makeCourse('c2', [makeLesson('l3', ['say-hello'])]),
    ];

    test('without a query, keeps every course, lesson and challenge', () => {
        const result = filterCourseStatuses(courses, emptyProgress(), '', nameOf);
        expect(result.map((s) => s.course.id)).toEqual(['c1', 'c2']);
        expect(result[0].lessons.map((l) => l.lesson.id)).toEqual(['l1', 'l2']);
        expect(result[0].lessons[0].challenges.map((c) => c.challenge.id)).toEqual(['key-sound', 'arrow-move']);
    });

    test('keeps only the matching challenges and hides lessons and courses without any', () => {
        const result = filterCourseStatuses(courses, emptyProgress(), 'key', nameOf);
        expect(result.map((s) => s.course.id)).toEqual(['c1']);
        expect(result[0].lessons.map((l) => l.lesson.id)).toEqual(['l1']);
        expect(result[0].lessons[0].challenges.map((c) => c.challenge.id)).toEqual(['key-sound']);
    });

    test('keeps the progress of the whole course while filtering', () => {
        const result = filterCourseStatuses(courses, emptyProgress(), 'key', nameOf);
        expect(result[0].total).toBe(3);
        expect(result[0].lessons[0].number).toBe(1);
    });

    test('returns nothing when no challenge matches', () => {
        expect(filterCourseStatuses(courses, emptyProgress(), 'zzz', nameOf)).toEqual([]);
    });
});

describe('libraryLanguages', () => {
    test('shows only languages that have a course, in the fixed order', () => {
        // Ruby のコース（#3045）と、日本語のプログラムを読むコース（#5618）がある
        expect(libraryLanguages(COURSES)).toEqual([LANGUAGES.BLOCKS, LANGUAGES.RUBY, LANGUAGES.DNCL]);
        const blocksOnly = COURSES.filter((c) => c.language === LANGUAGES.BLOCKS);
        expect(libraryLanguages(blocksOnly)).toEqual([LANGUAGES.BLOCKS]);
        const ruby = makeCourse('r', [], LANGUAGES.RUBY);
        expect(libraryLanguages([ruby, ...blocksOnly])).toEqual([LANGUAGES.BLOCKS, LANGUAGES.RUBY]);
    });
});

describe('categoryNavItems / showCategoryNav (#3286)', () => {
    const groups = (...categories) => categories.map((category) => ({ category, statuses: [] }));

    test('the links are the categories shown in the table, leaving out the group without a heading', () => {
        expect(categoryNavItems(groups('basics', 'hardware', null))).toEqual(['basics', 'hardware']);
        expect(categoryNavItems([])).toEqual([]);
    });

    test('shows the links only when there are 2 categories or more', () => {
        expect(showCategoryNav([])).toBe(false);
        expect(showCategoryNav(['basics'])).toBe(false);
        expect(showCategoryNav(['basics', 'hardware'])).toBe(true);
    });
});

describe('currentCategory (#3286)', () => {
    const sections = [
        { category: 'basics', top: -500 },
        { category: 'sound-and-shapes', top: -20 },
        { category: 'apps-and-games', top: 300 },
        { category: 'hardware', top: 900 },
    ];

    test('is the last category whose heading reached the top of the list', () => {
        expect(currentCategory(sections)).toBe('sound-and-shapes');
        expect(currentCategory(sections.map((s, i) => ({ ...s, top: i * 400 })))).toBe('basics');
        // 見出しが上の近く（CATEGORY_NAV_SPY_OFFSET 未満）まで来たら、そのカテゴリ
        const near = sections.map((s) => (s.category === 'apps-and-games' ? { ...s, top: 30 } : s));
        expect(CATEGORY_NAV_SPY_OFFSET).toBe(40);
        expect(currentCategory(near)).toBe('apps-and-games');
    });

    test('is the first category before scrolling, and the last one at the bottom of the list', () => {
        expect(currentCategory(sections.map((s, i) => ({ ...s, top: 10 + i * 400 })))).toBe('basics');
        expect(currentCategory(sections, { atBottom: true })).toBe('hardware');
        expect(currentCategory([])).toBe(null);
    });

    test('keeps the chosen category at the bottom while its heading is visible', () => {
        // 「アプリ・ゲーム」を押したが、後ろの「ハードウェア」が短く、見出しが上まで来ないままいちばん下に着いた
        const bottom = [
            { category: 'basics', top: -700 },
            { category: 'sound-and-shapes', top: -300 },
            { category: 'apps-and-games', top: 90 },
            { category: 'hardware', top: 300 },
        ];
        const options = { atBottom: true, viewportHeight: 430 };
        expect(currentCategory(bottom, { ...options, preferred: 'apps-and-games' })).toBe('apps-and-games');
        // 選んでいなければ、最後のジャンル
        expect(currentCategory(bottom, options)).toBe('hardware');
        // 選んだジャンルが見えていない・見出しが上まで来たジャンルより前なら、最後のジャンル
        const hidden = bottom.map((s) => (s.category === 'apps-and-games' ? { ...s, top: 500 } : s));
        expect(currentCategory(hidden, { ...options, preferred: 'apps-and-games' })).toBe('hardware');
        expect(currentCategory(bottom, { ...options, preferred: 'basics' })).toBe('hardware');
        // いちばん下でなければ、選んだジャンルは見ない
        expect(currentCategory(bottom, { viewportHeight: 430, preferred: 'apps-and-games' })).toBe(
            'sound-and-shapes',
        );
    });
});

describe('groupStatusesByCategory (#2792)', () => {
    const withCategory = (id, category) =>
        defineCourse({ id, language: LANGUAGES.BLOCKS, lessons: [makeLesson(`${id}-l1`, [`${id}-a`])], category });
    const ids = (groups) =>
        groups.map((g) => ({ category: g.category, courses: g.statuses.map((s) => s.course.id) }));

    test('puts the courses under the categories in the order of the categories, keeping the course order', () => {
        const courses = [
            withCategory('hw', COURSE_CATEGORIES.HARDWARE),
            withCategory('app1', COURSE_CATEGORIES.APPS_AND_GAMES),
            withCategory('basic', COURSE_CATEGORIES.BASICS),
            withCategory('app2', COURSE_CATEGORIES.APPS_AND_GAMES),
        ];
        const statuses = filterCourseStatuses(courses, emptyProgress(), '', nameOf);
        expect(ids(groupStatusesByCategory(statuses))).toEqual([
            { category: 'basics', courses: ['basic'] },
            { category: 'apps-and-games', courses: ['app1', 'app2'] },
            { category: 'hardware', courses: ['hw'] },
        ]);
    });

    test('leaves out the categories without a course (after the search too)', () => {
        const courses = [
            withCategory('basic', COURSE_CATEGORIES.BASICS),
            withCategory('hw', COURSE_CATEGORIES.HARDWARE),
        ];
        const statuses = filterCourseStatuses(courses, emptyProgress(), 'hw-a', nameOf);
        expect(ids(groupStatusesByCategory(statuses))).toEqual([{ category: 'hardware', courses: ['hw'] }]);
        expect(groupStatusesByCategory([])).toEqual([]);
    });

    test('the courses without a category come last, in a group without a heading', () => {
        const courses = [
            makeCourse('plain', [makeLesson('p-l1', ['p-a'])]),
            withCategory('basic', COURSE_CATEGORIES.BASICS),
        ];
        const statuses = filterCourseStatuses(courses, emptyProgress(), '', nameOf);
        expect(ids(groupStatusesByCategory(statuses))).toEqual([
            { category: 'basics', courses: ['basic'] },
            { category: null, courses: ['plain'] },
        ]);
    });

    test('the real courses: きほん, 音と図形, アプリ・ゲーム, ハードウェア, from the lower grades (#3286)', () => {
        // レッスン表は言語のボタンで選んだ言語のコースだけを並べる（ここはブロックのコース）
        const blocks = COURSES.filter((c) => c.language === LANGUAGES.BLOCKS);
        const statuses = filterCourseStatuses(sortCoursesByCategory(blocks), emptyProgress(), '', nameOf);
        expect(ids(groupStatusesByCategory(statuses))).toEqual([
            { category: 'basics', courses: ['kyou-kara-programmer'] },
            { category: 'sound-and-shapes', courses: ['rizumu-wo-tsukurou', 'seitakakkei-wo-kakou'] },
            {
                category: 'apps-and-games',
                // 小 4 → 小 5〜6 → 小 5〜高校 → 中 2
                courses: [
                    'chihou-quiz-wo-tsukurou',
                    'catch-game-wo-tsukurou',
                    'koshien-ni-chousen',
                    'chat-wo-tsukurou',
                ],
            },
            // 小 6 → 中 3
            { category: 'hardware', courses: ['manpokei-wo-tsukurou', 'jidou-sensor-motor'] },
        ]);
    });
});

describe('sortCoursesByCategory (#2792)', () => {
    const withCategory = (id, category) =>
        defineCourse({ id, language: LANGUAGES.BLOCKS, lessons: [makeLesson(`${id}-l1`, [`${id}-a`])], category });

    test('puts the courses in the order of the category headings, keeping the order in a category', () => {
        const courses = [
            makeCourse('plain', [makeLesson('p-l1', ['p-a'])]),
            withCategory('hw', COURSE_CATEGORIES.HARDWARE),
            withCategory('app1', COURSE_CATEGORIES.APPS_AND_GAMES),
            withCategory('basic', COURSE_CATEGORIES.BASICS),
            withCategory('app2', COURSE_CATEGORIES.APPS_AND_GAMES),
        ];
        expect(sortCoursesByCategory(courses).map((c) => c.id)).toEqual(['basic', 'app1', 'app2', 'hw', 'plain']);
        expect(courses.map((c) => c.id)).toEqual(['plain', 'hw', 'app1', 'basic', 'app2']);
    });

    test('in a category, puts the courses from the lower grade (the first grade of the audience) (#3286)', () => {
        const withGrades = (id, category, grades) =>
            defineCourse({
                id,
                language: LANGUAGES.BLOCKS,
                lessons: [makeLesson(`${id}-l1`, [`${id}-a`])],
                category,
                audience: { grades, subject: 'general' },
            });
        const courses = [
            withGrades('jhs2', COURSE_CATEGORIES.APPS_AND_GAMES, [8, 8]),
            withGrades('hw9', COURSE_CATEGORIES.HARDWARE, [9, 9]),
            withGrades('es4', COURSE_CATEGORIES.APPS_AND_GAMES, [4, 4]),
            withGrades('es5a', COURSE_CATEGORIES.APPS_AND_GAMES, [5, 6]),
            withGrades('hw6', COURSE_CATEGORIES.HARDWARE, [6, 6]),
            withGrades('es5b', COURSE_CATEGORIES.APPS_AND_GAMES, [5, 5]),
            // 対象の無いコースは、そのカテゴリの最後
            withCategory('none', COURSE_CATEGORIES.APPS_AND_GAMES),
        ];
        // 同じ学年（es5a と es5b）はもとの並びのまま
        expect(sortCoursesByCategory(courses).map((c) => c.id)).toEqual([
            'es4',
            'es5a',
            'es5b',
            'jhs2',
            'none',
            'hw6',
            'hw9',
        ]);
    });
});

describe('coursesForLocale', () => {
    const blocks = makeCourse('blocks', []);
    const ruby = makeCourse('ruby', [], LANGUAGES.RUBY);
    const dncl = makeCourse('dncl', [], LANGUAGES.DNCL);
    const other = makeCourse('dncl2', [], LANGUAGES.DNCL);
    const courses = [blocks, ruby, dncl, other];

    test.each(['ja', 'ja-Hira'])('%s: every course, as it is', (locale) => {
        expect(coursesForLocale(courses, locale)).toEqual(courses);
    });

    test('the locales without the Japanese tab do not have the Japanese courses', () => {
        expect(coursesForLocale(courses, 'en')).toEqual([blocks, ruby]);
        expect(libraryLanguages(coursesForLocale(COURSES, 'en'))).toEqual([LANGUAGES.BLOCKS, LANGUAGES.RUBY]);
    });

    test('keeps the course a URL, an assignment or the open challenge points to', () => {
        expect(coursesForLocale(courses, 'en', ['dncl', null])).toEqual([blocks, ruby, dncl]);
    });
});
