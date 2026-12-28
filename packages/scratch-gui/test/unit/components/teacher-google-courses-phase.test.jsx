/* eslint-env jest */
/**
 * Google Classroom のクラスを探して、まとめて取り込む画面（EPIC #5413 の P2・P3・P4・P7・P10）。
 */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import TeacherGoogleCoursesPhase from '../../../src/components/classroom-teacher-modal/teacher-google-courses-phase.jsx';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';
import tutorialReducer, { markClassroomTutorialSeen } from '../../../src/reducers/classroom-tutorial.js';

const course = (courseId, name, section, studentCount = 30, creationTime = '2027-04-01T01:00:00.000Z') => ({
    courseId,
    name,
    section,
    studentCount,
    creationTime,
});
const COURSES = [
    course('c1', '技術2027', '１年１組', 34),
    course('c2', '技術2027', '１年２組', 35),
    course('c3', '技術2027', '２年１組', 0),
    course('c4', '技術2026', '２年１組', 33),
    course('c5', '学級活動', '２年１組', 36),
];

const token = (sub) => `h.${btoa(JSON.stringify({ sub }))}.s`;

const renderPhase = (over = {}, { seen = true, locale = 'ja' } = {}) => {
    const props = {
        googleCourses: COURSES,
        googleCoursesStatus: 'loaded',
        googleImport: { status: 'idle', items: [], message: null },
        groups: [],
        idToken: token('teacher-a'),
        onBack: jest.fn(),
        onChooseGoogleAccount: jest.fn(),
        onCreateOwnClass: jest.fn(),
        onGoOnImport: jest.fn(),
        onImportCourses: jest.fn(),
        onLeaveImport: jest.fn(),
        onLoadGoogleCourses: jest.fn(),
        onRetryImport: jest.fn(),
        ...over,
    };
    const store = createStore(
        combineReducers({ scratchGui: combineReducers({ classroomTutorial: tutorialReducer }) }),
    );
    if (seen) store.dispatch(markClassroomTutorialSeen('checkboxes'));
    const phase = (more) => (
        <Provider store={store}>
            <IntlProvider locale={locale} messages={locale === 'en' ? en : ja} textComponent="span">
                <TeacherGoogleCoursesPhase {...props} {...more} />
            </IntlProvider>
        </Provider>
    );
    const { rerender } = render(phase());
    return { ...props, update: (more) => rerender(phase(more)) };
};
const box = (id) => screen.getByTestId(`classroom-google-course-check-${id}`);
const shown = () => screen.getAllByTestId(/^classroom-google-course-c\d+$/).map((el) => el.dataset.courseId);
const type = (value) => fireEvent.change(screen.getByTestId('classroom-google-search'), { target: { value } });
const confirm = () => screen.getByTestId('classroom-google-import-confirm');

describe('TeacherGoogleCoursesPhase', () => {
    beforeEach(() => {
        window.localStorage.clear();
        jest.useFakeTimers({ now: new Date(2027, 3, 5) });
    });
    afterEach(() => jest.useRealTimers());

    test('opens with 「技術」 in the box, and only the matching classes', () => {
        const { onLoadGoogleCourses } = renderPhase();
        expect(onLoadGoogleCourses).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('クラスを探す')).toHaveValue('技術');
        expect(shown()).toEqual(['c1', 'c2', 'c3', 'c4']);
        expect(screen.getByTestId('classroom-google-search-note')).toHaveTextContent(
            '「技術」に合うクラスだけを出しています。文字を消すと、全部のクラスが出ます。',
        );
    });

    test('another Google account can be chosen next to the title (#5453)', () => {
        const { onChooseGoogleAccount } = renderPhase();
        fireEvent.click(screen.getByRole('button', { name: 'ほかの Google アカウントを選ぶ' }));
        expect(onChooseGoogleAccount).toHaveBeenCalledTimes(1);
    });

    test('the focus is back on the link when the classes are shown again, and not taken at first (#5453)', () => {
        const { update } = renderPhase();
        expect(document.body).toHaveFocus();
        fireEvent.click(screen.getByTestId('classroom-google-choose-account'));
        update({ googleCoursesStatus: 'loading' });
        expect(document.body).toHaveFocus();
        update({ googleCoursesStatus: 'loaded' });
        expect(screen.getByTestId('classroom-google-choose-account')).toHaveFocus();
    });

    test.each([
        ['while reading', { googleCoursesStatus: 'loading' }],
        ['when there is no class', { googleCourses: [] }],
        ['when the classes could not be read', { googleCoursesStatus: 'failed' }],
        ['while importing', { googleImport: { status: 'running', items: [], message: null } }],
    ])('no link to another account %s (#5453)', (_label, over) => {
        renderPhase(over);
        expect(screen.queryByTestId('classroom-google-choose-account')).not.toBeInTheDocument();
    });

    test('puts the section and the students together in the way of each language', () => {
        renderPhase();
        expect(screen.getByTestId('classroom-google-course-c1')).toHaveTextContent('１年１組・34 人');
    });

    test('has no Japanese separator on the English screen', () => {
        renderPhase({}, { locale: 'en' });
        expect(screen.getByTestId('classroom-google-course-c1')).toHaveTextContent('１年１組, 34 students');
    });

    test('divides the classes into the grades, with the earlier years apart', () => {
        renderPhase();
        expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
            '1年',
            '2年',
            '前の年度の名前のクラス',
        ]);
    });

    test('narrows by a part of the section, and remembers the word for the next time', () => {
        renderPhase();
        type('1年2');
        expect(shown()).toEqual(['c2']);
        cleanup();
        renderPhase();
        expect(shown()).toEqual(['c2']);
    });

    test('starts with 「技術」 whatever another teacher typed, whose word is still there afterwards', () => {
        renderPhase({ idToken: token('teacher-b') });
        type('学級');
        cleanup();
        renderPhase();
        expect(screen.getByLabelText('クラスを探す')).toHaveValue('技術');
        cleanup();
        renderPhase({ idToken: token('teacher-b') });
        expect(shown()).toEqual(['c5']);
    });

    test('shows every class and says so when none matches', () => {
        renderPhase();
        type('音楽');
        expect(shown()).toHaveLength(5);
        expect(screen.getByTestId('classroom-google-search-note')).toHaveTextContent(
            '「音楽」に合うクラスが無いので、全部のクラスを出しています。',
        );
    });

    test('「全部選ぶ」 chooses the shown classes of this year, and one can be left out', () => {
        const { onImportCourses } = renderPhase();
        expect(confirm()).toBeDisabled();
        const all = screen.getByLabelText('全部選ぶ（3 クラス）');
        fireEvent.click(all);
        expect(all).toBeChecked();
        expect(box('c4')).not.toBeChecked();
        expect(confirm()).toHaveTextContent('3 クラスを取り込む');
        fireEvent.click(box('c2'));
        expect(all).not.toBeChecked();
        fireEvent.click(confirm());
        expect(onImportCourses).toHaveBeenCalledWith([COURSES[0], COURSES[2]]);
    });

    test('「全部選ぶ」 again takes the choice back', () => {
        renderPhase();
        fireEvent.click(screen.getByTestId('classroom-google-select-all'));
        fireEvent.click(screen.getByTestId('classroom-google-select-all'));
        expect(confirm()).toBeDisabled();
    });

    test('says how many chosen classes are out of sight', () => {
        renderPhase();
        fireEvent.click(screen.getByTestId('classroom-google-select-all'));
        type('1年1');
        expect(screen.getByTestId('classroom-google-hidden-selected')).toHaveTextContent(
            'いま出ていない 2 クラスも選んでいます。',
        );
        expect(confirm()).toHaveTextContent('3 クラスを取り込む');
    });

    test('an imported class cannot be chosen; one of an earlier year can, by hand', () => {
        renderPhase({
            groups: [
                { groupId: 'g1', googleClassroomCourseId: 'c1', year: 2027, status: 'active' },
                { groupId: 'g2', googleClassroomCourseId: 'c2', year: 2026, status: 'active' },
            ],
        });
        expect(box('c1')).toBeDisabled();
        expect(screen.getByTestId('classroom-google-course-imported-c1')).toHaveTextContent('取り込み済み');
        expect(box('c2')).toBeEnabled();
        expect(screen.getByTestId('classroom-google-course-c2')).toHaveTextContent('前の年度に取り込み済み');
        expect(screen.getByLabelText('全部選ぶ（1 クラス）')).toBeInTheDocument();
    });

    test('a class imported this year and archived says so, and is chosen by hand only', () => {
        const { onImportCourses } = renderPhase({
            groups: [{ groupId: 'g1', googleClassroomCourseId: 'c1', year: 2027, status: 'archived' }],
        });
        expect(screen.getByTestId('classroom-google-course-archived-c1')).toHaveTextContent(
            '取り込んでアーカイブ済み',
        );
        fireEvent.click(screen.getByLabelText('全部選ぶ（2 クラス）'));
        expect(box('c1')).not.toBeChecked();
        expect(confirm()).toHaveTextContent('2 クラスを取り込む');
        fireEvent.click(box('c1'));
        fireEvent.click(confirm());
        expect(onImportCourses).toHaveBeenCalledWith([COURSES[0], COURSES[1], COURSES[2]]);
    });

    test('with only archived classes, has no 「全部選ぶ」 but each can still be chosen', () => {
        renderPhase(
            {
                googleCourses: [course('c1', 'Technology', '3-1')],
                groups: [{ groupId: 'g1', googleClassroomCourseId: 'c1', year: 2027, status: 'archived' }],
            },
            { locale: 'en' },
        );
        expect(screen.getByTestId('classroom-google-course-archived-c1')).toHaveTextContent('Imported and archived');
        expect(screen.queryByTestId('classroom-google-select-all')).toBeNull();
        fireEvent.click(box('c1'));
        expect(confirm()).toBeEnabled();
    });

    test('shows the students, and the 40 seats when they cannot be read', () => {
        renderPhase();
        expect(screen.getByTestId('classroom-google-course-c1')).toHaveTextContent('34 人');
        expect(screen.getByTestId('classroom-google-course-c3')).toHaveTextContent('人数が取れないので 40 席');
    });

    test('says before the import that a class of more than 50 students gets 50 seats', () => {
        renderPhase({ googleCourses: [course('c1', '技術', '３年１組', 51), course('c2', '技術', '３年２組', 50)] });
        expect(screen.getByTestId('classroom-google-course-c1')).toHaveTextContent('３年１組・51 人・50 席まで');
        expect(screen.getByTestId('classroom-google-course-c2')).toHaveTextContent('３年２組・50 人');
        expect(screen.getByTestId('classroom-google-course-c2')).not.toHaveTextContent('席');
    });

    test('says the 50 seats on the English screen too', () => {
        renderPhase({ googleCourses: [course('c1', 'Technology', '3-1', 61)] }, { locale: 'en' });
        expect(screen.getByTestId('classroom-google-course-c1')).toHaveTextContent('3-1, 50 seats (61 students)');
    });

    test('a long section cuts the line on the tile: its tooltip has the seats too', () => {
        const section = '２年１組（火曜 3・4 時間目、木曜 1 時間目）';
        renderPhase({ googleCourses: [course('c1', '技術', section, 0)] });
        expect(screen.getByTitle(`${section}・人数が取れないので 40 席`)).toBeInTheDocument();
    });

    // The section alone is cut with 「…」: the seats are an element of their own, which does not shrink.
    test.each([
        ['ja', 34, '34 人', '・'],
        ['ja', 61, '61 人・50 席まで', '・'],
        ['ja', 0, '人数が取れないので 40 席', '・'],
        ['en', 34, '34 students', ', '],
        ['en', 61, '50 seats (61 students)', ', '],
        ['en', 0, '40 seats (students unknown)', ', '],
    ])('keeps the seats out of a long section (%s, %i students)', (locale, count, seats, separator) => {
        const section = '技術・家庭（技術分野）'.repeat(5).slice(0, 50);
        renderPhase({ googleCourses: [course('c1', '技術', section, count)] }, { locale });
        const line = screen.getByTitle(`${section}${separator}${seats}`);
        expect(line.textContent).toBe(line.title);
        // Right under the line, which is the flex box: one more element between them, and nothing is cut.
        expect(screen.getByText(section).parentElement).toBe(line);
        expect(screen.getByText(seats).parentElement).toBe(line);
    });

    test('shows when two classes of the same name were made', () => {
        renderPhase({
            googleCourses: [
                course('c1', '技術', '２年１組', 30, '2026-04-10T01:00:00.000Z'),
                course('c2', '技術', '２年１組', 34, '2027-04-10T01:00:00.000Z'),
            ],
        });
        expect(screen.getByTestId('classroom-google-course-c1')).toHaveTextContent('Classroom で 2026年4月に作成');
        fireEvent.click(screen.getByLabelText('全部選ぶ（1 クラス）'));
        expect(box('c1')).not.toBeChecked();
        expect(box('c2')).toBeChecked();
    });

    test('shows the hint for the first time, and reads the classes after it', () => {
        window.localStorage.clear();
        const { onLoadGoogleCourses } = renderPhase(
            { googleCourses: [], googleCoursesStatus: 'idle' },
            { seen: false },
        );
        expect(onLoadGoogleCourses).not.toHaveBeenCalled();
        expect(screen.queryByTestId('classroom-google-no-courses')).toBeNull();
        fireEvent.click(screen.getByTestId('classroom-auth-hint-ok'));
        expect(onLoadGoogleCourses).toHaveBeenCalledTimes(1);
    });

    test('with no class at all, says what to press next (P10)', () => {
        const { onCreateOwnClass, onLoadGoogleCourses } = renderPhase({ googleCourses: [] });
        expect(screen.getByTestId('classroom-google-no-courses')).toHaveTextContent(
            'Google Classroom に、先生として入っているクラスがありません。',
        );
        // The teacher may have chosen the wrong account (#5444).
        expect(screen.getByTestId('classroom-google-no-courses')).toHaveTextContent(
            'ほかの Google アカウントを選ぶとき',
        );
        fireEvent.click(screen.getByTestId('classroom-google-create-own'));
        expect(onCreateOwnClass).toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('classroom-google-reconnect'));
        expect(onLoadGoogleCourses).toHaveBeenCalledTimes(2);
    });

    test('after a failure, shows the reason and 「もう一度つなぐ」, not 「no class」 (P10)', () => {
        const { onLoadGoogleCourses } = renderPhase({
            googleCourses: [],
            googleCoursesStatus: 'failed',
            error: '許可が足りません',
        });
        expect(screen.getByTestId('classroom-error')).toHaveTextContent('許可が足りません');
        expect(screen.queryByTestId('classroom-google-no-courses')).toBeNull();
        expect(screen.queryByTestId('classroom-google-not-connected')).toBeNull();
        fireEvent.click(screen.getByTestId('classroom-google-reconnect'));
        expect(onLoadGoogleCourses).toHaveBeenCalledTimes(2);
    });

    test('after the teacher closed the Google window, still says what to press', () => {
        renderPhase({ googleCourses: [], googleCoursesStatus: 'failed' });
        expect(screen.getByTestId('classroom-google-not-connected')).toHaveTextContent('もう一度つなぐ');
        expect(screen.getByTestId('classroom-google-reconnect')).toBeInTheDocument();
    });

    describe('while importing (P7)', () => {
        const items = [
            { course: COURSES[0], group: { groupId: 'g1' } },
            { course: COURSES[1], group: null },
        ];

        test('shows how far it is, does not read the classes again, and has no way out by accident', () => {
            const { onLoadGoogleCourses } = renderPhase({
                googleImport: { status: 'running', items, message: null },
            });
            expect(screen.getByTestId('classroom-google-importing')).toHaveTextContent('1 / 2');
            expect(onLoadGoogleCourses).not.toHaveBeenCalled();
            expect(screen.queryByTestId('classroom-google-import-confirm')).toBeNull();
        });

        test('the title does not ask to choose while the import goes on', () => {
            renderPhase({ googleImport: { status: 'running', items, message: null } });
            expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Google Classroom から取り込む');
        });

        test('the title asks to choose before the import', () => {
            renderPhase();
            expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('取り込むクラスを選んでください');
        });

        test('when stopped, says which are imported and which are left', () => {
            const { onGoOnImport, onLeaveImport, onRetryImport } = renderPhase({
                googleImport: { status: 'stopped', items, message: '通信できませんでした。' },
                error: 'ほかの読み込みの失敗',
            });
            expect(screen.getByText('取り込みが途中で止まりました')).toBeInTheDocument();
            expect(screen.getByTestId('classroom-error')).toHaveTextContent('通信できませんでした。');
            expect(screen.getByTestId('classroom-google-import-item-c1')).toHaveTextContent('取り込みました');
            expect(screen.getByTestId('classroom-google-import-item-c2')).toHaveTextContent('まだです');
            fireEvent.click(screen.getByText('まだの分を取り込む'));
            expect(onRetryImport).toHaveBeenCalled();
            fireEvent.click(screen.getByText('取り込めた分だけで進む'));
            expect(onGoOnImport).toHaveBeenCalled();
            expect(onLeaveImport).not.toHaveBeenCalled();
        });

        test('another tab is importing: says so, not that it stopped or what is left, and can try again or leave', () => {
            const { onLeaveImport, onRetryImport } = renderPhase({
                googleImport: { status: 'busy', items: [items[1]], message: ja['gui.classroom.tabLock.busy'] },
            });
            expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Google Classroom から取り込む');
            expect(screen.getByRole('status')).toHaveTextContent('ほかのタブで作っているところです。');
            expect(screen.queryByRole('alert')).toBeNull();
            expect(screen.queryByText('まだです')).toBeNull();
            fireEvent.click(screen.getByText('まだの分を取り込む'));
            expect(onRetryImport).toHaveBeenCalled();
            fireEvent.click(screen.getByTestId('classroom-breadcrumb-class-list'));
            fireEvent.click(screen.getByText('クラスの一覧へもどる'));
            expect(onLeaveImport).toHaveBeenCalledTimes(2);
        });

        test('when nothing was imported, the other button goes back to the class list', () => {
            const { onLeaveImport } = renderPhase({
                googleImport: { status: 'stopped', items: [items[1]], message: null },
            });
            expect(screen.queryByText('取り込めた分だけで進む')).toBeNull();
            fireEvent.click(screen.getByText('クラスの一覧へもどる'));
            expect(onLeaveImport).toHaveBeenCalled();
        });
    });
});
