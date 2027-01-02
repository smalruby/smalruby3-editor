/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import LessonsLibrary from '../../../src/components/lessons-library/lessons-library.jsx';
import {
    COURSE_CATEGORIES,
    COURSES,
    defineCourse,
    defineLesson,
    findChallenge,
    LANGUAGES,
} from '../../../src/lib/lessons/courses';
import { emptyProgress, markChallengeCompleted } from '../../../src/lib/lessons/lesson-progress';
import { colorModeMap } from '../../../src/lib/settings/color-mode';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';

// CSS のモックにはクラス名が無い
jest.mock('../../../src/components/high-school-joho-notice/high-school-joho-notice.css', () => ({
    linkOnTint: 'linkOnTint',
}));

// Modal コンテナ（containers/modal.jsx）が isRtl を store から読む
const store = configureStore()({ locales: { isRtl: false } });

const LESSON = COURSES[0].lessons[0];
// コースの 13 のチャレンジ（レッスン 1: 4・レッスン 2: 4・レッスン 3: 5）
const ALL_IDS = COURSES[0].lessons.flatMap((lesson) => lesson.challenges.map((c) => c.id));
const LESSON_IDS = ['blocks-l1', 'blocks-l2', 'blocks-l3'];

// コースの見出しの「n / m」
const courseProgressText = (getByTestId, courseId = COURSE_ID) =>
    getByTestId(`lessons-library-course-${courseId}`).querySelector(
        '[data-testid="lessons-library-course-progress-text"]',
    ).textContent;

const COURSE_ID = 'kyou-kara-programmer';

const typeSearch = (getByTestId, text) =>
    fireEvent.change(getByTestId('lessons-library-search').querySelector('input'), { target: { value: text } });

const progressWith = (ids, courses = COURSES) =>
    ids.reduce(
        (p, id, i) => markChallengeCompleted(p, id, `2026-11-10T00:00:0${i % 10}.000Z`, courses),
        emptyProgress(),
    );

const renderLibrary = (props = {}, { locale = 'en', messages = en } = {}) => {
    const onRequestClose = jest.fn();
    const onSelectChallenge = jest.fn();
    const utils = render(
        <Provider store={store}>
            <IntlProvider locale={locale} messages={messages}>
                <LessonsLibrary
                    courses={COURSES}
                    progress={emptyProgress()}
                    onRequestClose={onRequestClose}
                    onSelectChallenge={onSelectChallenge}
                    {...props}
                />
            </IntlProvider>
        </Provider>,
    );
    return { ...utils, onRequestClose, onSelectChallenge };
};

describe('LessonsLibrary', () => {
    test('the Ruby button lists the Ruby course with its lesson 0 (#3045)', () => {
        const { getByTestId, queryByTestId } = renderLibrary();
        fireEvent.click(getByTestId('lessons-library-tab-ruby'));
        expect(getByTestId('lessons-library-tab-ruby')).toHaveAttribute('aria-pressed', 'true');
        expect(getByTestId('lessons-library-course-kyou-kara-programmer-ruby')).toBeInTheDocument();
        expect(queryByTestId('lessons-library-course-kyou-kara-programmer')).not.toBeInTheDocument();
        expect(getByTestId('lessons-library-course-kyou-kara-programmer-ruby')).toHaveTextContent(
            'Explore the Ruby tab',
        );
    });

    test('shows the title, the search box and only the languages that have a course', () => {
        const { getAllByTestId, getByTestId, queryByTestId, getByText } = renderLibrary();
        expect(getByTestId('lessons-library')).toBeInTheDocument();
        expect(getByText('Choose a Lesson')).toBeInTheDocument();
        expect(getByTestId('lessons-library-search').querySelector('input')).toHaveAttribute('placeholder', 'Search');
        expect(getByTestId('lessons-library-tab-blocks')).toHaveTextContent('Blocks');
        expect(getByTestId('lessons-library-tab-blocks')).toHaveAttribute('aria-pressed', 'true');
        // Ruby・日本語のボタンは、コースができたら出す（Ruby は「きょうからプログラマー（Ruby）」がある・#3045）
        expect(getByTestId('lessons-library-tab-ruby')).toHaveTextContent('Ruby');
        expect(getByTestId('lessons-library-tab-ruby')).toHaveAttribute('aria-pressed', 'false');
        // 日本語のプログラムを読むコース（#5688）
        expect(getByTestId('lessons-library-tab-dncl')).toHaveTextContent('Japanese');
        // 上の段はコースのボタンではなく、ジャンル（カテゴリ）へのリンク（#3286）。点線のコースのボタンは無い
        expect(queryByTestId('lessons-library-course-nav')).not.toBeInTheDocument();
        expect(
            getAllByTestId(/^lessons-library-category-nav-/).map((el) =>
                el.dataset.testid.replace(/^lessons-library-category-nav-/, ''),
            ),
        ).toEqual(['basics', 'sound-and-shapes', 'apps-and-games', 'hardware']);
        // コースは、ジャンルの中で学年の低い順（#3286）
        expect(
            getAllByTestId(/^lessons-library-course-[a-z-]+$/)
                .filter((el) => el.tagName === 'SECTION')
                .map((el) => el.dataset.testid.replace(/^lessons-library-course-/, '')),
        ).toEqual([
            'kyou-kara-programmer',
            'rizumu-wo-tsukurou',
            'seitakakkei-wo-kakou',
            'chihou-quiz-wo-tsukurou',
            'catch-game-wo-tsukurou',
            'koshien-ni-chousen',
            'chat-wo-tsukurou',
            'manpokei-wo-tsukurou',
            'jidou-sensor-motor',
        ]);
    });

    test('shows the blocks course with the 3 lessons and their challenge cards in order', () => {
        const { getByTestId, queryByTestId } = renderLibrary();
        expect(getByTestId(`lessons-library-course-${COURSE_ID}`)).toHaveTextContent('Programmer from Today');
        expect(getByTestId('lessons-library-lesson-blocks-l1')).toHaveTextContent('Lesson 1');
        expect(getByTestId('lessons-library-lesson-blocks-l1')).toHaveTextContent("Let's Move");
        expect(getByTestId('lessons-library-lesson-blocks-l2')).toHaveTextContent('Lesson 2');
        expect(getByTestId('lessons-library-lesson-blocks-l2')).toHaveTextContent('Choose and Ask');
        expect(getByTestId('lessons-library-lesson-blocks-l3')).toHaveTextContent('Lesson 3');
        expect(getByTestId('lessons-library-lesson-blocks-l3')).toHaveTextContent('Remember and Tell');
        LESSON_IDS.forEach((lessonId) => {
            const section = getByTestId(`lessons-library-lesson-${lessonId}`);
            const ids = COURSES[0].lessons.find((l) => l.id === lessonId).challenges.map((c) => c.id);
            const cards = Array.from(section.querySelectorAll('[data-testid^="lessons-library-challenge-blocks"]'));
            expect(cards.map((el) => el.getAttribute('data-testid'))).toEqual(
                ids.map((id) => `lessons-library-challenge-${id}`),
            );
        });
        // 必須・クリア・できること・コースの印は出さない（#1529・#1530）
        expect(queryByTestId('lessons-library-challenge-required')).not.toBeInTheDocument();
        expect(queryByTestId('lessons-library-lesson-cleared')).not.toBeInTheDocument();
        expect(queryByTestId('lessons-library-skills')).not.toBeInTheDocument();
        expect(queryByTestId('lessons-library-badge')).not.toBeInTheDocument();
        expect(queryByTestId('lessons-library-challenge-done')).not.toBeInTheDocument();
        expect(queryByTestId('lessons-library-course-done')).not.toBeInTheDocument();
    });

    // カード = 左にブロックの色の帯 ＋ 名前（#1543）。色はいまの色のモードのブロックの色
    const bandOf = (getByTestId, id) =>
        getByTestId(`lessons-library-challenge-${id}`).querySelector('[data-testid="lessons-library-card-band"]');

    test('each card has a band with the color of its block family and the name, without a picture', () => {
        const { getByTestId } = renderLibrary();
        const card = getByTestId('lessons-library-challenge-blocks-l1-click-say');
        const band = bandOf(getByTestId, 'blocks-l1-click-say');
        expect(band).toHaveAttribute('aria-label', 'Looks');
        expect(band).toHaveAttribute('data-category', 'looks');
        expect(band).toHaveStyle({ backgroundColor: '#9966FF' });
        expect(card).toHaveTextContent('Talk when clicked');
        expect(card.querySelector('img')).toBeNull();
        expect(bandOf(getByTestId, 'blocks-l1-key-sound')).toHaveAttribute('aria-label', 'Sound');
        expect(bandOf(getByTestId, 'blocks-l1-key-sound')).toHaveStyle({ backgroundColor: '#CF63CF' });
        expect(bandOf(getByTestId, 'blocks-l1-message-list')).toHaveStyle({ backgroundColor: '#FF661A' });
        expect(bandOf(getByTestId, 'blocks-l1-count')).toHaveStyle({ backgroundColor: '#FF8C1A' });
        // 拡張機能は拡張の緑
        expect(bandOf(getByTestId, 'blocks-l1-speak')).toHaveStyle({ backgroundColor: '#0fBD8C' });
    });

    test('the band follows the color mode of the blocks', () => {
        const { getByTestId } = renderLibrary({ colorMode: 'high-contrast' });
        const expected = colorModeMap['high-contrast'].colors.looks.colourPrimary;
        expect(bandOf(getByTestId, 'blocks-l1-click-say')).toHaveStyle({ backgroundColor: expected });
    });

    // ダークのブロックの地はほぼ黒なので、なかまの色が出る縁の色（colourTertiary）を帯にする
    test('the band uses the outline color of the blocks in the dark mode', () => {
        const { getByTestId } = renderLibrary({ colorMode: 'dark' });
        const expected = colorModeMap.dark.colors.looks.colourTertiary;
        expect(expected).toBe('#9966FF');
        expect(bandOf(getByTestId, 'blocks-l1-click-say')).toHaveStyle({ backgroundColor: expected });
    });

    test('a card without a family has a band without a color', () => {
        const course = defineCourse({
            id: 'plain',
            language: LANGUAGES.BLOCKS,
            lessons: [defineLesson({ id: 'plain-l1', challenges: [{ id: 'plain-a' }] })],
        });
        const { getByTestId } = renderLibrary({ courses: [course] });
        const band = bandOf(getByTestId, 'plain-a');
        expect(band).toHaveAttribute('aria-hidden', 'true');
        expect(band).toHaveAttribute('data-category', '');
        expect(band.getAttribute('style')).toBeNull();
    });

    // 発展のチャレンジ（#2793）: ☆ と点線の枠。レッスン・コースの数には必須だけを数える
    test('marks an advanced challenge with ☆ and counts only the required ones', () => {
        const course = defineCourse({
            id: 'five',
            language: LANGUAGES.BLOCKS,
            lessons: [
                defineLesson({
                    id: 'five-l1',
                    challenges: [
                        { id: 'five-r1' },
                        { id: 'five-r2' },
                        { id: 'five-r3' },
                        { id: 'five-a1', advanced: true },
                        { id: 'five-a2', advanced: true },
                    ],
                }),
            ],
        });
        const courses = [course];
        const { getByTestId, queryByTestId, rerender } = renderLibrary({
            courses,
            progress: progressWith(['five-r1', 'five-a1'], courses),
        });
        expect(getByTestId('lessons-library-challenge-five-r1')).toHaveAttribute('data-advanced', 'false');
        const advanced = getByTestId('lessons-library-challenge-five-a2');
        expect(advanced).toHaveAttribute('data-advanced', 'true');
        expect(advanced.querySelector('[data-testid="lessons-library-challenge-advanced"]')).toHaveAttribute(
            'aria-label',
            'Advanced',
        );
        expect(
            getByTestId('lessons-library-challenge-five-r2').querySelector(
                '[data-testid="lessons-library-challenge-advanced"]',
            ),
        ).toBeNull();
        expect(courseProgressText(getByTestId, 'five')).toBe('1 / 3');
        expect(queryByTestId('lessons-library-course-done')).not.toBeInTheDocument();
        // 先生が課題で必須（★）にしたら ★ を出し、☆ は出さない
        rerender(
            <Provider store={store}>
                <IntlProvider locale="en" messages={en}>
                    <LessonsLibrary
                        courses={courses}
                        progress={progressWith(['five-r1', 'five-r2', 'five-r3'], courses)}
                        requiredChallengeIds={['five-a2']}
                        onRequestClose={jest.fn()}
                        onSelectChallenge={jest.fn()}
                    />
                </IntlProvider>
            </Provider>,
        );
        expect(getByTestId('lessons-library-challenge-five-a2')).toHaveAttribute('data-advanced', 'false');
        expect(getByTestId('lessons-library-challenge-five-a2')).toHaveAttribute('data-required', 'true');
        // 必須の 3 つができたら、発展が残っていてもコースの ✓
        expect(courseProgressText(getByTestId, 'five')).toBe('3 / 3');
        expect(getByTestId('lessons-library-course-done')).toBeInTheDocument();
    });

    test('shows the progress of the whole course as a bar and "0 / 13" before anything is done', () => {
        const { getByTestId } = renderLibrary();
        expect(courseProgressText(getByTestId)).toBe('0 / 13');
        const bar = getByTestId(`lessons-library-course-${COURSE_ID}`).querySelector('[role="progressbar"]');
        expect(bar).toHaveAttribute('aria-valuenow', '0');
        expect(bar).toHaveAttribute('aria-valuemax', '13');
    });

    test('marks completed challenges with a check and counts them in the course progress', () => {
        const progress = progressWith(['blocks-l1-click-say', 'blocks-l1-repeat', 'blocks-l1-quiz']);
        const { getByTestId, getAllByTestId } = renderLibrary({ progress });
        expect(getAllByTestId('lessons-library-challenge-done')).toHaveLength(3);
        expect(getByTestId('lessons-library-challenge-blocks-l1-click-say')).toHaveAttribute(
            'data-completed',
            'true',
        );
        expect(getByTestId('lessons-library-challenge-blocks-l1-repeat')).toHaveAttribute('data-completed', 'true');
        expect(getByTestId('lessons-library-challenge-blocks-l1-if')).toHaveAttribute('data-completed', 'false');
        expect(courseProgressText(getByTestId)).toBe('3 / 13');
        const bar = getByTestId(`lessons-library-course-${COURSE_ID}`).querySelector('[role="progressbar"]');
        expect(bar).toHaveAttribute('aria-valuenow', '3');
    });

    test('does not put a check before the course name until every challenge of the course is done', () => {
        const { queryByTestId } = renderLibrary({ progress: progressWith(ALL_IDS.slice(0, 10)) });
        expect(queryByTestId('lessons-library-course-done')).not.toBeInTheDocument();
    });

    test('puts a check before the course name when every challenge of the course is done', () => {
        const { getByTestId } = renderLibrary({ progress: progressWith(ALL_IDS) });
        expect(courseProgressText(getByTestId)).toBe('13 / 13');
        // 見出しのボタンの中で、開閉の印のすぐ後（名前の前）
        const toggle = getByTestId(`lessons-library-course-toggle-${COURSE_ID}`);
        expect(toggle.children[1]).toBe(getByTestId('lessons-library-course-done'));
        expect(getByTestId('lessons-library-course-done')).toHaveAttribute('aria-label', 'Done');
    });

    test('does not put the check on a course that has no lessons yet', () => {
        const course = defineCourse({ id: 'empty-course', language: LANGUAGES.BLOCKS, lessons: [] });
        const { queryByTestId, getByTestId } = renderLibrary({ courses: [course] });
        expect(getByTestId('lessons-library-course-empty-course')).toBeInTheDocument();
        expect(queryByTestId('lessons-library-course-done')).not.toBeInTheDocument();
    });

    test('calls onSelectChallenge with the challenge id', () => {
        const { getByTestId, onSelectChallenge } = renderLibrary();
        fireEvent.click(getByTestId('lessons-library-challenge-blocks-l1-click-say'));
        expect(onSelectChallenge).toHaveBeenCalledWith('blocks-l1-click-say');
    });

    test('search keeps only the matching challenges and hides lessons without any', () => {
        const { getByTestId, queryByTestId } = renderLibrary({}, { locale: 'ja', messages: ja });
        typeSearch(getByTestId, 'キー');
        expect(getByTestId('lessons-library-challenge-blocks-l1-key-sound')).toBeInTheDocument();
        expect(getByTestId('lessons-library-challenge-blocks-l1-arrow-move')).toBeInTheDocument();
        expect(queryByTestId('lessons-library-challenge-blocks-l1-click-say')).not.toBeInTheDocument();
        expect(queryByTestId('lessons-library-lesson-blocks-l2')).not.toBeInTheDocument();
        expect(queryByTestId('lessons-library-lesson-blocks-l3')).not.toBeInTheDocument();
        // コースのバーは検索で変えない
        expect(courseProgressText(getByTestId)).toBe('0 / 13');
        expect(queryByTestId('lessons-library-no-match')).not.toBeInTheDocument();
    });

    test('search ignores case and full-width letters', () => {
        const { getByTestId, queryByTestId } = renderLibrary();
        typeSearch(getByTestId, 'ＱＵＩＺ');
        expect(getByTestId('lessons-library-challenge-blocks-l1-quiz')).toBeInTheDocument();
        expect(queryByTestId('lessons-library-lesson-blocks-l1')).not.toBeInTheDocument();
    });

    test('search says so when nothing matches, and clearing it brings everything back', () => {
        const { getByTestId, queryByTestId } = renderLibrary({}, { locale: 'ja', messages: ja });
        typeSearch(getByTestId, 'ぞう');
        expect(getByTestId('lessons-library-no-match')).toHaveTextContent('「ぞう」に合うチャレンジはありません');
        expect(queryByTestId(`lessons-library-course-${COURSE_ID}`)).not.toBeInTheDocument();
        typeSearch(getByTestId, '');
        expect(queryByTestId('lessons-library-no-match')).not.toBeInTheDocument();
        expect(getByTestId('lessons-library-lesson-blocks-l3')).toBeInTheDocument();
    });

    test('the genre links scroll to the genre and mark it as the one being looked at (#3286)', () => {
        const scrollIntoView = jest.fn();
        window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
        try {
            const { getByTestId } = renderLibrary({}, { locale: 'ja', messages: ja });
            const nav = getByTestId('lessons-library-category-nav');
            expect(nav).toHaveAttribute('aria-label', 'ジャンル');
            const link = (category) => getByTestId(`lessons-library-category-nav-${category}`);
            expect(link('basics')).toHaveTextContent('きほん');
            expect(link('hardware')).toHaveTextContent('ハードウェア');
            // はじめは最初のジャンルを見ている
            expect(link('basics')).toHaveAttribute('aria-current', 'true');
            expect(link('hardware')).not.toHaveAttribute('aria-current');
            fireEvent.click(link('hardware'));
            expect(scrollIntoView).toHaveBeenCalledTimes(1);
            expect(scrollIntoView.mock.instances[0]).toBe(getByTestId('lessons-library-category-hardware'));
            expect(link('hardware')).toHaveAttribute('aria-current', 'true');
            expect(link('basics')).not.toHaveAttribute('aria-current');
        } finally {
            delete window.HTMLElement.prototype.scrollIntoView;
        }
    });

    test('each genre has the color of a block category, on the link and on the genre (#3286)', () => {
        const { getByTestId } = renderLibrary();
        const expected = {
            basics: '#4C97FF',
            'sound-and-shapes': '#CF63CF',
            'apps-and-games': '#FFBF00',
            hardware: '#0FBD8C',
        };
        Object.entries(expected).forEach(([category, color]) => {
            // 色はいまの色のモードのブロックの色（既定の拡張の緑は '#0fBD8C' と書かれているので大文字にそろえて比べる）
            expect(getByTestId(`lessons-library-category-${category}`).dataset.genreColor.toUpperCase()).toBe(color);
            expect(getByTestId(`lessons-library-category-nav-${category}`).dataset.genreColor.toUpperCase()).toBe(
                color,
            );
        });
    });

    test('no genre links when there is only one genre, or in the assignment-only table', () => {
        const course = (id, category) =>
            defineCourse({
                id,
                language: LANGUAGES.BLOCKS,
                category,
                lessons: [defineLesson({ id: `${id}-l1`, challenges: [{ id: `${id}-a` }] })],
            });
        const single = renderLibrary({
            courses: [course('a', COURSE_CATEGORIES.BASICS), course('b', COURSE_CATEGORIES.BASICS)],
        });
        expect(single.queryByTestId('lessons-library-category-nav')).not.toBeInTheDocument();
        single.unmount();
        const assignment = renderLibrary({ assignmentChallengeIds: ['blocks-l1-repeat'] });
        expect(assignment.queryByTestId('lessons-library-category-nav')).not.toBeInTheDocument();
    });

    describe('the notice of high school informatics (EPIC #5970)', () => {
        const NOTICE = 'high-school-joho-notice';
        const inJapanese = { locale: 'ja', messages: ja };
        const started = progressWith(['chat-l0-readiness']);

        test('A10 A12: at the right of the genre row, outside of the genre links', () => {
            const { getByTestId } = renderLibrary({ progress: started }, inJapanese);
            const notice = getByTestId(NOTICE);
            expect(notice).toHaveAttribute('href', expect.stringMatching(/guide\/high-school-joho\/\?from=lessons$/));
            // 段の地は淡い青なので、濃いほうの青（docs/design-system/components/links.md）
            expect(notice).toHaveClass('linkOnTint');
            const nav = getByTestId('lessons-library-category-nav');
            expect(nav).not.toContainElement(notice);
            expect(nav.parentElement).toContainElement(notice);
            expect(nav.nextElementSibling).toContainElement(notice);
        });

        test('A11: not before the first challenge of the two courses', () => {
            const { queryByTestId } = renderLibrary({ progress: progressWith(['blocks-l1-repeat']) }, inJapanese);
            expect(queryByTestId(NOTICE)).not.toBeInTheDocument();
        });

        test('D16: appears and goes away as the record changes while the table is open', () => {
            const table = (progress) => (
                <Provider store={store}>
                    <IntlProvider locale="ja" messages={ja}>
                        <LessonsLibrary
                            courses={COURSES}
                            progress={progress}
                            onRequestClose={jest.fn()}
                            onSelectChallenge={jest.fn()}
                        />
                    </IntlProvider>
                </Provider>
            );
            const { queryByTestId, rerender } = render(table(emptyProgress()));
            expect(queryByTestId(NOTICE)).not.toBeInTheDocument();
            rerender(table(started));
            expect(queryByTestId(NOTICE)).toBeInTheDocument();
            rerender(table(emptyProgress()));
            expect(queryByTestId(NOTICE)).not.toBeInTheDocument();
        });

        test('A11: only on the list of the block courses, even when another list has genre links', () => {
            const course = (id, category, language) =>
                defineCourse({
                    id,
                    language,
                    category,
                    lessons: [defineLesson({ id: `${id}-l1`, challenges: [{ id: `${id}-a` }] })],
                });
            const courses = [LANGUAGES.BLOCKS, LANGUAGES.RUBY, LANGUAGES.DNCL].flatMap((language) => [
                course(`${language}-a`, COURSE_CATEGORIES.BASICS, language),
                course(`${language}-b`, COURSE_CATEGORIES.HARDWARE, language),
            ]);
            const { getByTestId, queryByTestId } = renderLibrary({ courses, progress: started }, inJapanese);
            expect(getByTestId(NOTICE)).toBeInTheDocument();
            ['ruby', 'dncl'].forEach((language) => {
                fireEvent.click(getByTestId(`lessons-library-tab-${language}`));
                expect(getByTestId('lessons-library-category-nav')).toBeInTheDocument();
                expect(queryByTestId(NOTICE)).not.toBeInTheDocument();
            });
            fireEvent.click(getByTestId('lessons-library-tab-blocks'));
            expect(getByTestId(NOTICE)).toBeInTheDocument();
        });

        test('A11: not on the table of only the challenges of the class', () => {
            const { queryByTestId } = renderLibrary(
                { assignmentChallengeIds: ['chat-l0-readiness'], progress: started },
                inJapanese,
            );
            expect(queryByTestId(NOTICE)).not.toBeInTheDocument();
        });

        test('D2: goes away with the genre row while searching, and comes back after', () => {
            const { getByTestId, queryByTestId } = renderLibrary({ progress: started }, inJapanese);
            typeSearch(getByTestId, 'メッシュでメッセージ');
            expect(queryByTestId('lessons-library-category-nav')).not.toBeInTheDocument();
            expect(queryByTestId(NOTICE)).not.toBeInTheDocument();
            typeSearch(getByTestId, '');
            expect(getByTestId(NOTICE)).toBeInTheDocument();
        });
    });

    test('searching leaves out the links of the genres hidden by the search', () => {
        const { queryAllByTestId, getByTestId } = renderLibrary({}, { locale: 'ja', messages: ja });
        typeSearch(getByTestId, 'LED');
        expect(
            queryAllByTestId(/^lessons-library-category-nav-/).map((el) =>
                el.dataset.testid.replace(/^lessons-library-category-nav-/, ''),
            ),
        ).not.toContain('basics');
    });

    test('shows the category headings between the courses, and the subject and grade next to the course name', () => {
        const { getByTestId, getAllByTestId } = renderLibrary({}, { locale: 'ja', messages: ja });
        expect(getAllByTestId(/^lessons-library-category-heading-/).map((el) => el.textContent)).toEqual([
            'きほん',
            '音と図形',
            'アプリ・ゲーム',
            'ハードウェア',
        ]);
        expect(getByTestId('lessons-library-category-basics')).toContainElement(
            getByTestId(`lessons-library-course-${COURSE_ID}`),
        );
        expect(getByTestId('lessons-library-category-hardware')).toContainElement(
            getByTestId('lessons-library-course-jidou-sensor-motor'),
        );
        const audienceOf = (courseId) =>
            getByTestId(`lessons-library-course-${courseId}`).querySelector(
                '[data-testid="lessons-library-course-audience"]',
            ).textContent;
        expect(audienceOf(COURSE_ID)).toBe('各教科・小学 3 年生〜');
        expect(audienceOf('chat-wo-tsukurou')).toBe('技術・中学 2 年生');
        expect(getByTestId('lessons-library-category-sound-and-shapes')).toContainElement(
            getByTestId('lessons-library-course-seitakakkei-wo-kakou'),
        );
        expect(audienceOf('seitakakkei-wo-kakou')).toBe('算数・小学 5 年生');
        expect(getByTestId('lessons-library-category-hardware')).toContainElement(
            getByTestId('lessons-library-course-manpokei-wo-tsukurou'),
        );
        expect(audienceOf('manpokei-wo-tsukurou')).toBe('理科・小学 6 年生');
        expect(getByTestId('lessons-library-category-sound-and-shapes')).toContainElement(
            getByTestId('lessons-library-course-rizumu-wo-tsukurou'),
        );
        expect(audienceOf('rizumu-wo-tsukurou')).toBe('音楽・小学 3 年生');
        expect(getByTestId('lessons-library-category-apps-and-games')).toContainElement(
            getByTestId('lessons-library-course-chihou-quiz-wo-tsukurou'),
        );
        expect(audienceOf('chihou-quiz-wo-tsukurou')).toBe('社会・小学 4 年生');
        expect(getByTestId('lessons-library-category-apps-and-games')).toContainElement(
            getByTestId('lessons-library-course-catch-game-wo-tsukurou'),
        );
        expect(audienceOf('catch-game-wo-tsukurou')).toBe('学級活動・小学 5 年生〜');
    });

    test('the assignment-only table has no category heading (one course), but keeps the mark', () => {
        const { getByTestId, queryByTestId } = renderLibrary({ assignmentChallengeIds: ['blocks-l1-repeat'] });
        expect(queryByTestId(/^lessons-library-category-/)).not.toBeInTheDocument();
        expect(getByTestId('lessons-library-course-audience')).toHaveTextContent('All subjects · Grade 3+');
    });

    test('the courses follow the order of the category headings', () => {
        const categories = [
            COURSE_CATEGORIES.HARDWARE,
            COURSE_CATEGORIES.BASICS,
            COURSE_CATEGORIES.APPS_AND_GAMES,
            COURSE_CATEGORIES.BASICS,
            COURSE_CATEGORIES.SOUND_AND_SHAPES,
        ];
        const courses = categories.map((category, i) =>
            defineCourse({
                id: `c${i}`,
                language: LANGUAGES.BLOCKS,
                category,
                lessons: [defineLesson({ id: `c${i}-l1`, challenges: [{ id: `c${i}-a` }] })],
            }),
        );
        const { getAllByTestId } = renderLibrary({ courses });
        expect(getAllByTestId(/^lessons-library-course-c\d$/).map((el) => el.dataset.testid.slice(-2))).toEqual([
            'c1',
            'c3',
            'c4',
            'c2',
            'c0',
        ]);
        expect(
            getAllByTestId(/^lessons-library-category-nav-/).map((el) =>
                el.dataset.testid.replace(/^lessons-library-category-nav-/, ''),
            ),
        ).toEqual(['basics', 'sound-and-shapes', 'apps-and-games', 'hardware']);
    });

    test('a course without a category or an audience has no heading and no mark', () => {
        const course = defineCourse({
            id: 'plain',
            language: LANGUAGES.BLOCKS,
            lessons: [defineLesson({ id: 'plain-l1', challenges: [{ id: 'plain-a' }] })],
        });
        const { getByTestId, queryByTestId } = renderLibrary({ courses: [course] });
        expect(getByTestId('lessons-library-course-plain')).toBeInTheDocument();
        expect(queryByTestId(/^lessons-library-category-/)).not.toBeInTheDocument();
        expect(queryByTestId('lessons-library-course-audience')).not.toBeInTheDocument();
    });

    test('the language buttons switch the courses', () => {
        const ruby = defineCourse({
            id: 'ruby-course',
            language: LANGUAGES.RUBY,
            lessons: [defineLesson({ id: 'ruby-l1', challenges: [{ id: 'ruby-a' }] })],
        });
        const { getByTestId, queryByTestId } = renderLibrary({ courses: [...COURSES, ruby] });
        expect(queryByTestId('lessons-library-course-ruby-course')).not.toBeInTheDocument();
        fireEvent.click(getByTestId('lessons-library-tab-ruby'));
        expect(getByTestId('lessons-library-course-ruby-course')).toBeInTheDocument();
        expect(queryByTestId(`lessons-library-course-${COURSE_ID}`)).not.toBeInTheDocument();
        expect(getByTestId('lessons-library-tab-ruby')).toHaveAttribute('aria-pressed', 'true');
        expect(getByTestId('lessons-library-tab-blocks')).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(getByTestId('lessons-library-tab-blocks'));
        expect(getByTestId(`lessons-library-course-${COURSE_ID}`)).toBeInTheDocument();
    });

    test('uses the Japanese strings', () => {
        const { getByTestId, getByText } = renderLibrary({}, { locale: 'ja', messages: ja });
        expect(getByText('レッスンを選ぶ')).toBeInTheDocument();
        expect(getByTestId('lessons-library-search').querySelector('input')).toHaveAttribute('placeholder', '検索');
        expect(getByTestId('lessons-library-tab-blocks')).toHaveTextContent('ブロック');
        expect(getByTestId('lessons-library-lesson-blocks-l1')).toHaveTextContent('レッスン 1');
        expect(getByTestId('lessons-library-lesson-blocks-l1')).toHaveTextContent('うごかしてみよう');
        expect(getByTestId('lessons-library-lesson-blocks-l3')).toHaveTextContent('おぼえて つたえよう');
        expect(courseProgressText(getByTestId)).toBe('0 / 13');
    });

    test('without a focus, no lesson is focused and no challenge is marked as next', () => {
        const { getByTestId, queryByTestId } = renderLibrary();
        expect(getByTestId(`lessons-library-lesson-${LESSON.id}`)).toHaveAttribute('data-focused', 'false');
        expect(queryByTestId('lessons-library-challenge-next')).not.toBeInTheDocument();
    });

    test('focuses the lesson, scrolls so that its course header shows and marks the next challenge', () => {
        // コースの見出し 500・レッスン 620（あいだに関連する教材の行）。表の上端は 100（#4610）
        const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
            let top = 100;
            const lessonTestId = `lessons-library-lesson-${LESSON.id}`;
            if (this.hasAttribute('data-course-header')) top = 500;
            else if (this.getAttribute('data-testid') === lessonTestId) top = 620;
            // レッスンの見出し（囲みの余白 8px の下）
            else if (this.tagName === 'H3' && this.parentElement.getAttribute('data-testid') === lessonTestId) {
                top = 628;
            }
            return { top, bottom: top + 40, left: 0, right: 0, width: 0, height: 40, x: 0, y: top };
        });
        const clientHeight = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300);
        const scrollHeight = jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(3000);
        try {
            const { getByTestId, getAllByTestId } = renderLibrary(
                { focusLessonId: LESSON.id, nextChallengeId: ALL_IDS[3] },
                { locale: 'ja', messages: ja },
            );
            const section = getByTestId(`lessons-library-lesson-${LESSON.id}`);
            expect(section).toHaveAttribute('data-focused', 'true');
            // 見出しの 8px 上（500 - 100 - 8）
            expect(getByTestId('lessons-library-content').scrollTop).toBe(392);
            const next = getByTestId(`lessons-library-challenge-${ALL_IDS[3]}`);
            expect(next).toHaveAttribute('data-next', 'true');
            expect(getAllByTestId('lessons-library-challenge-next')).toHaveLength(1);
            expect(next).toHaveTextContent('次はこれ！');
            expect(getByTestId(`lessons-library-challenge-${ALL_IDS[4]}`)).toHaveAttribute('data-next', 'false');
        } finally {
            rect.mockRestore();
            clientHeight.mockRestore();
            scrollHeight.mockRestore();
        }
    });

    // URL でコースを開いたとき（#4613）: コースの見出し（名前と印）が隠れないよう、レッスンではなくコースへスクロールする
    test('with a focused course, scrolls to the course (not the lesson) and still focuses the lesson', () => {
        const scrollIntoView = jest.fn();
        window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
        try {
            const { getByTestId } = renderLibrary({
                focusCourseId: COURSE_ID,
                focusLessonId: LESSON.id,
                nextChallengeId: LESSON.challenges[0].id,
            });
            const course = getByTestId(`lessons-library-course-${COURSE_ID}`);
            expect(course).toHaveAttribute('data-focused', 'true');
            expect(getByTestId(`lessons-library-lesson-${LESSON.id}`)).toHaveAttribute('data-focused', 'true');
            expect(scrollIntoView).toHaveBeenCalledTimes(1);
            expect(scrollIntoView.mock.instances[0]).toBe(course);
        } finally {
            delete window.HTMLElement.prototype.scrollIntoView;
        }
    });

    // たたみ方（#2148）: いま進めているところだけ開く
    const isOpen = (getByTestId, testId) => getByTestId(testId).getAttribute('data-expanded') === 'true';
    const CHAT_ID = 'chat-wo-tsukurou';

    test('at first, opens only lesson 0 and lesson 1 of the first course, and folds the other course', () => {
        const { getByTestId } = renderLibrary();
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l0')).toBe(true);
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l1')).toBe(true);
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l2')).toBe(false);
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l3')).toBe(false);
        expect(isOpen(getByTestId, `lessons-library-course-${COURSE_ID}`)).toBe(true);
        expect(isOpen(getByTestId, `lessons-library-course-${CHAT_ID}`)).toBe(false);
        // たたんだコースも見出しと進み具合のバーは出す
        expect(courseProgressText(getByTestId, CHAT_ID)).toMatch(/^0 \/ \d+$/);
        expect(getByTestId(`lessons-library-course-lessons-${CHAT_ID}`)).not.toBeVisible();
        // 閉じたレッスンのカードは隠す
        expect(getByTestId('lessons-library-challenge-blocks-l1-count')).not.toBeVisible();
        expect(getByTestId('lessons-library-challenge-blocks-l1-key-sound')).toBeVisible();
    });

    test('the headings are buttons with aria-expanded and aria-controls', () => {
        const { getByTestId } = renderLibrary();
        const toggle = getByTestId('lessons-library-lesson-toggle-blocks-l2');
        expect(toggle.tagName).toBe('BUTTON');
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(toggle).toHaveAttribute('title', 'Show the challenges');
        const cards = document.getElementById(toggle.getAttribute('aria-controls'));
        expect(cards).not.toBeNull();
        expect(cards).not.toBeVisible();
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(toggle).toHaveAttribute('title', 'Hide the challenges');
        expect(cards).toBeVisible();
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'false');

        const course = getByTestId(`lessons-library-course-toggle-${CHAT_ID}`);
        expect(course).toHaveAttribute('aria-expanded', 'false');
        expect(course).toHaveAttribute('title', 'Show the lessons');
        fireEvent.click(course);
        expect(course).toHaveAttribute('aria-expanded', 'true');
        expect(getByTestId(`lessons-library-course-lessons-${CHAT_ID}`)).toBeVisible();
    });

    test('Space on a heading opens and closes it (the GUI cancels the click of Space)', () => {
        const { getByTestId } = renderLibrary();
        const toggle = getByTestId('lessons-library-lesson-toggle-blocks-l3');
        fireEvent.keyUp(toggle, { key: ' ' });
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        fireEvent.keyUp(toggle, { key: 'a' });
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        const course = getByTestId('lessons-library-course-toggle-chat-wo-tsukurou');
        fireEvent.keyUp(course, { key: ' ' });
        expect(course).toHaveAttribute('aria-expanded', 'true');
    });

    test('a closed lesson shows a dot per challenge and "n / m"; a done lesson shows a check', () => {
        const l0 = COURSES[0].warmupLessons[0].challenges.map((c) => c.id);
        const { getByTestId } = renderLibrary({ progress: progressWith([...l0, 'blocks-l1-if']) });
        const l0Section = getByTestId('lessons-library-lesson-blocks-l0');
        expect(l0Section).toHaveAttribute('data-expanded', 'false');
        expect(l0Section.querySelector('[data-testid="lessons-library-lesson-done"]')).not.toBeNull();
        expect(l0Section.querySelector('[data-testid="lessons-library-lesson-progress-text"]').textContent).toBe(
            `${l0.length} / ${l0.length}`,
        );
        const l2 = getByTestId('lessons-library-lesson-blocks-l2');
        expect(l2).toHaveAttribute('data-expanded', 'true');
        const l3 = getByTestId('lessons-library-lesson-blocks-l3');
        expect(l3).toHaveAttribute('data-expanded', 'false');
        const dots = Array.from(l3.querySelectorAll('[data-testid="lessons-library-lesson-dot"]'));
        expect(dots).toHaveLength(COURSES[0].lessons[2].challenges.length);
        expect(dots.every((d) => d.getAttribute('data-state') === 'todo')).toBe(true);
        // 開いたレッスンには丸を出さない（カードで見える）
        expect(l2.querySelector('[data-testid="lessons-library-lesson-dots"]')).toBeNull();
    });

    test('the dots of a closed lesson show the done and the next challenges', () => {
        const { getByTestId } = renderLibrary({
            progress: progressWith(['blocks-l1-count']),
            focusLessonId: 'blocks-l1',
            nextChallengeId: 'blocks-l1-broadcast',
        });
        fireEvent.click(getByTestId('lessons-library-lesson-toggle-blocks-l3'));
        fireEvent.click(getByTestId('lessons-library-lesson-toggle-blocks-l3'));
        const l3 = getByTestId('lessons-library-lesson-blocks-l3');
        expect(l3).toHaveAttribute('data-expanded', 'false');
        const states = Array.from(l3.querySelectorAll('[data-testid="lessons-library-lesson-dot"]')).map((d) =>
            d.getAttribute('data-state'),
        );
        expect(states).toEqual(['done', 'next', 'todo', 'todo', 'todo']);
    });

    test('opens everything while searching, and goes back to the rule when the search is cleared', () => {
        const { getByTestId } = renderLibrary();
        fireEvent.click(getByTestId('lessons-library-lesson-toggle-blocks-l1'));
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l1')).toBe(false);
        typeSearch(getByTestId, 'a');
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l3')).toBe(true);
        expect(isOpen(getByTestId, `lessons-library-course-${CHAT_ID}`)).toBe(true);
        typeSearch(getByTestId, '');
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l1')).toBe(true);
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l3')).toBe(false);
    });

    test('opens every lesson in the library of the class assignment challenges', () => {
        const { getByTestId } = renderLibrary({
            courses: [COURSES[0]],
            assignmentChallengeIds: ['blocks-l1-key-sound', 'blocks-l1-count'],
        });
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l1')).toBe(true);
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l3')).toBe(true);
    });

    test('opens the focused lesson even when it is after the current lesson', () => {
        const { getByTestId } = renderLibrary({ focusLessonId: 'blocks-l3', nextChallengeId: 'blocks-l1-count' });
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l3')).toBe(true);
        expect(isOpen(getByTestId, 'lessons-library-lesson-blocks-l0')).toBe(false);
        expect(getByTestId('lessons-library-challenge-blocks-l1-count')).toBeVisible();
    });
});

// じゅんびチェックの「おすすめ」（#2299）
describe('LessonsLibrary: recommended mark of the readiness check (#2299)', () => {
    test('marks the cards of the recommended challenges only', () => {
        const { getByTestId, getAllByTestId } = renderLibrary({ recommendedChallengeIds: ['blocks-l1-ask-answer'] });
        const card = getByTestId('lessons-library-challenge-blocks-l1-ask-answer');
        expect(card).toHaveAttribute('data-recommended', 'true');
        expect(card.querySelector('[data-testid="lessons-library-challenge-recommended"]')).toHaveTextContent(
            'Recommended',
        );
        expect(getAllByTestId('lessons-library-challenge-recommended')).toHaveLength(1);
        expect(getByTestId('lessons-library-challenge-blocks-l1-count')).toHaveAttribute('data-recommended', 'false');
    });

    test('shows no mark without recommendations', () => {
        const { queryByTestId } = renderLibrary();
        expect(queryByTestId('lessons-library-challenge-recommended')).not.toBeInTheDocument();
    });
});

// 課題だけのレッスン表の「おさらい（課題の外）」（#2300）
describe('LessonsLibrary: the review section', () => {
    const chat = COURSES.find((course) => course.id === 'chat-wo-tsukurou');
    const review = ['chat-l0-readiness', 'blocks-l1-count'].map((id) => findChallenge(id));

    test('comes after the assignment challenges, marks clears, and is filtered by the search', () => {
        const { getByTestId, queryByTestId, onSelectChallenge } = renderLibrary({
            courses: [chat],
            assignmentChallengeIds: ['chat-l1-sequence'],
            progress: progressWith(['blocks-l1-count']),
            recommendedChallengeIds: [],
            reviewChallenges: review,
        });
        const section = getByTestId('lessons-library-review');
        expect(section.previousElementSibling).toBe(getByTestId('lessons-library-course-chat-wo-tsukurou'));
        expect(getByTestId('lessons-library-challenge-blocks-l1-count')).toHaveAttribute('data-completed', 'true');
        fireEvent.click(getByTestId('lessons-library-challenge-chat-l0-readiness'));
        expect(onSelectChallenge).toHaveBeenCalledWith('chat-l0-readiness');
        typeSearch(getByTestId, 'zzz-nothing');
        expect(queryByTestId('lessons-library-review')).toBeNull();
        expect(getByTestId('lessons-library-no-match')).toBeInTheDocument();
    });

    test('is not shown for the whole courses', () => {
        const { queryByTestId } = renderLibrary({ reviewChallenges: review });
        expect(queryByTestId('lessons-library-review')).toBeNull();
    });

    describe('related materials (#2795)', () => {
        const materialsIn = (getByTestId, courseId) =>
            getByTestId(`lessons-library-course-${courseId}`).querySelector('[data-testid="lesson-materials"]');

        test('an open course shows its materials under the course name; a closed one does not', () => {
            const { getByTestId } = renderLibrary();
            expect(getByTestId(`lessons-library-course-${COURSE_ID}`)).toHaveAttribute('data-expanded', 'true');
            expect(materialsIn(getByTestId, COURSE_ID)).toBeVisible();
            expect(getByTestId('lesson-materials-item')).toHaveAttribute('data-material-id', 'kirakira-ruby-ch1');
            const chat = 'chat-wo-tsukurou';
            expect(materialsIn(getByTestId, chat)).toBeNull();
            fireEvent.click(getByTestId(`lessons-library-course-toggle-${chat}`));
            expect(materialsIn(getByTestId, chat)).toBeVisible();
        });

        test('the assignment-only table shows them too, and opening one is told with the course', () => {
            const onOpenMaterial = jest.fn();
            const { getByTestId } = renderLibrary({
                courses: [COURSES.find((c) => c.id === 'chat-wo-tsukurou')],
                assignmentChallengeIds: ['chat-l1-sequence'],
                onOpenMaterial,
            });
            const materials = materialsIn(getByTestId, 'chat-wo-tsukurou');
            expect(materials).toBeVisible();
            fireEvent.click(materials.querySelector('[data-testid="lesson-materials-link"]'));
            expect(onOpenMaterial).toHaveBeenCalledWith('chat-wo-tsukurou', 'kairyudo-twoway-web');
        });

        test('a course without materials has no carousel', () => {
            const course = defineCourse({
                id: 'plain2',
                language: LANGUAGES.BLOCKS,
                lessons: [defineLesson({ id: 'plain2-l1', challenges: [{ id: 'plain2-a' }] })],
            });
            const { queryByTestId } = renderLibrary({ courses: [course] });
            expect(queryByTestId('lesson-materials')).not.toBeInTheDocument();
        });
    });
});

describe('LessonsLibrary: the challenge being done (#3386)', () => {
    const CURRENT_ID = 'ruby2-l1-edit-hexagon';
    const current = findChallenge(CURRENT_ID);

    test('opens its course and lesson and marks its card "Doing now"', () => {
        const { getByTestId } = renderLibrary({ initialLanguage: LANGUAGES.RUBY, currentChallengeId: CURRENT_ID });
        expect(getByTestId('lessons-library-tab-ruby')).toHaveAttribute('aria-pressed', 'true');
        expect(getByTestId(`lessons-library-course-${current.course.id}`)).toHaveAttribute('data-expanded', 'true');
        expect(getByTestId(`lessons-library-lesson-${current.lesson.id}`)).toHaveAttribute('data-expanded', 'true');
        const card = getByTestId(`lessons-library-challenge-${CURRENT_ID}`);
        expect(card).toHaveAttribute('data-current', 'true');
        expect(card).toHaveAttribute('data-pulse', 'true');
        expect(card.querySelector('[data-testid="lessons-library-challenge-current"]')).toHaveTextContent(
            'Doing now',
        );
        // ほかのカードには付かない
        const other = current.lesson.challenges.find((c) => c.id !== CURRENT_ID);
        expect(getByTestId(`lessons-library-challenge-${other.id}`)).toHaveAttribute('data-current', 'false');
    });

    test('"Doing now" wins over "Next!" on the same card', () => {
        const { getByTestId } = renderLibrary({
            initialLanguage: LANGUAGES.RUBY,
            currentChallengeId: CURRENT_ID,
            nextChallengeId: CURRENT_ID,
        });
        const card = getByTestId(`lessons-library-challenge-${CURRENT_ID}`);
        expect(card).toHaveAttribute('data-current', 'true');
        expect(card).toHaveAttribute('data-next', 'false');
        expect(card.querySelector('[data-testid="lessons-library-challenge-next"]')).toBeNull();
    });

    test('ends the short pulse after its length even if the animation never ends', () => {
        jest.useFakeTimers();
        try {
            const { getByTestId } = renderLibrary({
                initialLanguage: LANGUAGES.RUBY,
                currentChallengeId: CURRENT_ID,
            });
            const card = getByTestId(`lessons-library-challenge-${CURRENT_ID}`);
            expect(card).toHaveAttribute('data-pulse', 'true');
            act(() => {
                jest.advanceTimersByTime(3000);
            });
            // 強調は開いたときだけ（言語やレッスンを切りかえてからカードが出ても、あとから光らない）
            expect(card).toHaveAttribute('data-pulse', 'false');
            expect(card).toHaveAttribute('data-current', 'true');
        } finally {
            jest.useRealTimers();
        }
    });

    test('scrolls so that the card is at one third from the top of the list', () => {
        const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
            const top = this.getAttribute('data-current') === 'true' ? 1100 : 100;
            return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top };
        });
        const clientHeight = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300);
        const scrollHeight = jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(3000);
        try {
            const { getByTestId } = renderLibrary({
                initialLanguage: LANGUAGES.RUBY,
                currentChallengeId: CURRENT_ID,
            });
            expect(getByTestId('lessons-library-content').scrollTop).toBe(900);
        } finally {
            rect.mockRestore();
            clientHeight.mockRestore();
            scrollHeight.mockRestore();
        }
    });

    test('without a challenge being done, no card is marked', () => {
        const { container } = renderLibrary();
        expect(container.ownerDocument.querySelector('[data-current="true"]')).toBeNull();
    });

    test('adds a space at the bottom so that the last cards can come up', () => {
        const { getByTestId } = renderLibrary();
        expect(getByTestId('lessons-library-bottom-space')).toBeInTheDocument();
    });
});

describe('LessonsLibrary: the announcements at the bottom (#3386)', () => {
    test('shows the announcements as small cards with a link that opens in a new tab', () => {
        const { getByTestId, getAllByTestId } = renderLibrary();
        expect(getByTestId('lessons-library-announcements')).toHaveTextContent('News');
        const cards = getAllByTestId('lessons-library-announcement');
        expect(cards.map((c) => c.getAttribute('data-announcement-id'))).toEqual([
            'kirakira-ruby',
            'standard-assignments',
            'kairyudo-twoway-web',
            'takao',
        ]);
        const link = cards[0].querySelector('a');
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        expect(link).toHaveTextContent('Kirakira Ruby Programming');
    });

    test('shows the image when there is one, the icon otherwise', () => {
        const announcements = [
            {
                id: 'with-image',
                kind: 'worksheet',
                label: 'intro',
                opens: 'site',
                url: 'https://example.com/',
                image: 'https://example.com/logo.png',
                title: { id: 'x.title', defaultMessage: 'Company' },
                note: { id: 'x.note', defaultMessage: 'Hello!' },
            },
            {
                id: 'no-image',
                kind: 'book',
                label: 'author-book',
                opens: 'site',
                url: 'https://example.com/',
                image: null,
                title: { id: 'y.title', defaultMessage: 'Book' },
                note: { id: 'y.note', defaultMessage: 'Read it' },
            },
        ];
        const { getAllByTestId } = renderLibrary({ announcements });
        const [withImage, noImage] = getAllByTestId('lessons-library-announcement');
        expect(withImage.querySelector('img')).toHaveAttribute('src', 'https://example.com/logo.png');
        expect(noImage.querySelector('img')).toBeNull();
        expect(noImage.querySelector('[data-testid="lessons-library-announcement-icon"]')).toHaveTextContent('📖');
    });

    test('is not shown in the library limited to a class assignment', () => {
        const { queryByTestId } = renderLibrary({ assignmentChallengeIds: [ALL_IDS[0]] });
        expect(queryByTestId('lessons-library-announcements')).toBeNull();
    });
});

// メッセージの窓（#5183・#5186 のテストで使う）
const text = (id, defaultMessage) => ({ id, defaultMessage });
const LETTER = {
    id: 'letter',
    kind: 'message',
    label: 'message',
    opens: 'window',
    url: null,
    image: null,
    period: null,
    audience: null,
    date: '2026-12-01',
    title: text('letter.title', 'A letter'),
    note: text('letter.note', 'A note'),
    body: text('letter.body', 'The whole letter'),
    from: text('letter.from', 'A tester'),
};

// 本物のコンテナと同じように、閉じたら描かない
const LibraryHost = () => {
    const [visible, setVisible] = React.useState(true);
    const handleClose = React.useCallback(() => setVisible(false), []);
    return (
        <Provider store={store}>
            <IntlProvider locale="en" messages={en} onError={() => {}}>
                {visible ? (
                    <LessonsLibrary
                        announcements={[LETTER]}
                        courses={COURSES}
                        progress={emptyProgress()}
                        onRequestClose={handleClose}
                        onSelectChallenge={jest.fn()}
                    />
                ) : null}
            </IntlProvider>
        </Provider>
    );
};

const openMessage = ({ getByTestId }) => {
    const button = getByTestId('lessons-library-announcement').querySelector('button');
    button.focus();
    fireEvent.click(button);
    expect(getByTestId('lessons-library-message')).toBeInTheDocument();
    return button;
};

describe('LessonsLibrary: the browser back button and the message window (#5183)', () => {
    // 本物の履歴で「戻る」（jsdom は popstate をあとから出す）
    const goBack = () =>
        act(
            () =>
                new Promise((resolve) => {
                    window.addEventListener('popstate', () => setTimeout(resolve, 0), { once: true });
                    window.history.back();
                }),
        );

    const openLibrary = () => {
        window.history.pushState('editor', 'editor');
        return render(<LibraryHost />);
    };

    test('back closes only the message window, and the next back closes the library', async () => {
        const utils = openLibrary();
        const content = utils.getByTestId('lessons-library');
        const button = openMessage(utils);
        await goBack();
        expect(utils.queryByTestId('lessons-library-message')).toBeNull();
        // 作り直さない（スクロールの位置が残る）
        expect(utils.getByTestId('lessons-library')).toBe(content);
        expect(button).toHaveFocus();
        await goBack();
        expect(utils.queryByTestId('lessons-library')).toBeNull();
        expect(window.history.state).toBe('editor');
    });

    test('the window can be opened and closed with back again and again', async () => {
        const utils = openLibrary();
        for (let i = 0; i < 2; i++) {
            openMessage(utils);
            await goBack();
            expect(utils.queryByTestId('lessons-library-message')).toBeNull();
            expect(utils.getByTestId('lessons-library')).toBeInTheDocument();
        }
        await goBack();
        expect(utils.queryByTestId('lessons-library')).toBeNull();
        expect(window.history.state).toBe('editor');
    });

    test.each([
        [
            'the close button',
            () =>
                fireEvent.click(
                    document
                        .querySelector('[data-testid="lessons-library-message"]')
                        .parentElement.querySelector('[role="button"]'),
                ),
        ],
        [
            'Esc',
            () =>
                fireEvent.keyDown(document.querySelector('[data-testid="lessons-library-message"]'), {
                    key: 'Escape',
                    code: 'Escape',
                    keyCode: 27,
                }),
        ],
    ])('after closing the window with %s, back closes the library', async (_name, close) => {
        const utils = openLibrary();
        openMessage(utils);
        close();
        expect(utils.queryByTestId('lessons-library-message')).toBeNull();
        expect(utils.getByTestId('lessons-library')).toBeInTheDocument();
        await goBack();
        expect(utils.queryByTestId('lessons-library')).toBeNull();
        // 履歴はレッスン表の段（エディターのページの中）
        expect(window.history.state).toBe('modal-lessonsLibrary');
    });

    test('without the window, back closes the library as before', async () => {
        const utils = openLibrary();
        await goBack();
        expect(utils.queryByTestId('lessons-library')).toBeNull();
        expect(window.history.state).toBe('editor');
    });
});

describe('LessonsLibrary: the message window with the keyboard only (#5186)', () => {
    const CHROME_UA =
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
    const SAFARI_UA =
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ' +
        'Version/18.0 Safari/605.1.15';

    let spies;
    beforeEach(() => {
        // jsdom は大きさを計算しない。react-modal が「見えている」と判断できるように、大きさを持たせる
        spies = [
            jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(10),
            jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(10),
        ];
    });
    afterEach(() => spies.forEach((spy) => spy.mockRestore()));

    const useUserAgent = (ua) => spies.push(jest.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ua));
    // react-modal は keyCode で Tab を見分ける
    const pressTab = (shiftKey = false) =>
        fireEvent.keyDown(document.activeElement, { key: 'Tab', code: 'Tab', keyCode: 9, shiftKey });
    const windowOf = ({ getByTestId }) => getByTestId('lessons-library-message').closest('.scratch-editor-modal');
    const closeButtonOf = (utils) => windowOf(utils).querySelector('[role="button"]');

    test.each([
        ['Enter', 'Enter'],
        ['Space', ' '],
    ])('%s on the close button closes only the window and focuses the card again', (_name, key) => {
        const utils = render(<LibraryHost />);
        const card = openMessage(utils);
        const closeButton = closeButtonOf(utils);
        closeButton.focus();
        fireEvent.keyDown(closeButton, { key });
        expect(utils.queryByTestId('lessons-library-message')).toBeNull();
        expect(utils.getByTestId('lessons-library')).toBeInTheDocument();
        expect(card).toHaveFocus();
    });

    test.each([
        ['Chrome', CHROME_UA],
        ['Safari', SAFARI_UA],
    ])('Tab and Shift+Tab never leave the window (%s)', (_name, ua) => {
        useUserAgent(ua);
        const utils = render(<LibraryHost />);
        openMessage(utils);
        const content = windowOf(utils);
        expect(content).toHaveFocus();
        // 開いてすぐの Tab は、ブラウザが次（✕）へ動かす。後ろのレッスン表が横取りしない
        pressTab();
        expect(content).toContainElement(document.activeElement);
        for (const shiftKey of [true, true, false, false, true]) {
            pressTab(shiftKey);
            expect(closeButtonOf(utils)).toHaveFocus();
        }
    });

    test('Tab in the library itself still wraps around while no window is open', () => {
        useUserAgent(SAFARI_UA);
        const utils = render(<LibraryHost />);
        const library = utils.getByTestId('lessons-library').closest('.scratch-editor-modal');
        library.focus();
        pressTab(true);
        const last = document.activeElement;
        expect(last).not.toBe(library);
        pressTab();
        const first = document.activeElement;
        expect(first).toHaveTextContent('Back');
        pressTab(true);
        expect(last).toHaveFocus();
        // 窓を開いて閉じたあとも同じ
        openMessage(utils);
        fireEvent.click(closeButtonOf(utils));
        first.focus();
        pressTab(true);
        expect(last).toHaveFocus();
    });
});
