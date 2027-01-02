/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ConnectedLessonsLibrary, {
    LessonsLibrary,
    mapStateToProps,
} from '../../../src/containers/lessons-library.jsx';
import { normalizeAssignmentLesson } from '../../../src/lib/lessons/assignment-progress';
import { emptyProgress } from '../../../src/lib/lessons/lesson-progress';
import ja from '../../../src/locales/ja.js';
import { clearLessonsLibraryFocus, reloadProgress, startChallenge } from '../../../src/reducers/lesson-mode';
import { closeLessonsLibrary } from '../../../src/reducers/modals';

const CHALLENGE_ID = 'blocks-l1-click-say';

const buildStore = ({ visible, focus = null, startFocus = false, challengeId = null }) =>
    configureStore()({
        locales: { isRtl: false },
        scratchGui: {
            lessonMode: {
                challengeId,
                progress: emptyProgress(),
                libraryFocusChallengeId: focus,
                libraryStartFocus: startFocus,
            },
            modals: { lessonsLibrary: visible },
            settings: { colorMode: 'default' },
        },
    });

const renderUnconnected = (props = {}, locale = 'en') => {
    const store = buildStore({ visible: true });
    const all = {
        colorMode: 'default',
        onReloadProgress: jest.fn(),
        onRequestClose: jest.fn(),
        onStartChallenge: jest.fn(),
        onSubmitAssignment: jest.fn(),
        progress: emptyProgress(),
        visible: true,
        ...props,
    };
    const utils = render(
        <Provider store={store}>
            <IntlProvider locale={locale} messages={locale === 'ja' ? ja : null}>
                <LessonsLibrary {...all} />
            </IntlProvider>
        </Provider>,
    );
    const rerender = (next) =>
        utils.rerender(
            <Provider store={store}>
                <IntlProvider locale={locale} messages={locale === 'ja' ? ja : null}>
                    <LessonsLibrary {...all} {...next} />
                </IntlProvider>
            </Provider>,
        );
    return { ...utils, ...all, rerender };
};

describe('LessonsLibrary container', () => {
    test('renders nothing while the modal is closed', () => {
        const { queryByTestId, onReloadProgress } = renderUnconnected({ visible: false });
        expect(queryByTestId('lessons-library')).not.toBeInTheDocument();
        expect(onReloadProgress).not.toHaveBeenCalled();
    });

    test('reloads the progress each time the library opens', () => {
        const { getByTestId, onReloadProgress, rerender } = renderUnconnected({ visible: true });
        expect(getByTestId('lessons-library')).toBeInTheDocument();
        expect(onReloadProgress).toHaveBeenCalledTimes(1);
        rerender({ visible: false });
        rerender({ visible: true });
        expect(onReloadProgress).toHaveBeenCalledTimes(2);
    });

    test('selecting a challenge starts it and closes the library', () => {
        const { getByTestId, onStartChallenge, onRequestClose } = renderUnconnected();
        fireEvent.click(getByTestId(`lessons-library-challenge-${CHALLENGE_ID}`));
        expect(onStartChallenge).toHaveBeenCalledWith(CHALLENGE_ID, { fromAssignment: false });
        expect(onRequestClose).toHaveBeenCalledTimes(1);
    });

    test('connected: dispatches reloadProgress on open, startChallenge + close on select', () => {
        const store = buildStore({ visible: true });
        const { getByTestId } = render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <ConnectedLessonsLibrary />
                </IntlProvider>
            </Provider>,
        );
        expect(store.getActions()).toContainEqual(reloadProgress());
        fireEvent.click(getByTestId(`lessons-library-challenge-${CHALLENGE_ID}`));
        expect(store.getActions()).toContainEqual(startChallenge(CHALLENGE_ID));
        expect(store.getActions()).toContainEqual(closeLessonsLibrary());
    });

    // お知らせの出す相手（#5150）: 生徒としてクラスに参加しているときだけ「参加中」
    test.each([
        [{ role: 'student', sessionToken: 'token' }, true],
        [{ role: 'teacher', sessionToken: 'token' }, false],
        [{ role: null, sessionToken: null }, false],
    ])('connected: tells whether the student is in a class (%j)', (classroom, expected) => {
        const state = buildStore({ visible: false }).getState();
        const store = configureStore()({ ...state, scratchGui: { ...state.scratchGui, classroom } });
        expect(mapStateToProps(store.getState()).inClass).toBe(expected);
    });

    test('with a focus, shows the lesson of that challenge and marks the next one', () => {
        const { getByTestId } = renderUnconnected({ focusChallengeId: CHALLENGE_ID });
        const lesson = getByTestId('lessons-library-lesson-blocks-l1');
        expect(lesson).toHaveAttribute('data-focused', 'true');
        const next = lesson.querySelector('[data-next="true"]');
        expect(next).not.toBeNull();
        expect(next.getAttribute('data-testid')).not.toBe(`lessons-library-challenge-${CHALLENGE_ID}`);
    });

    // URL（?lesson=<コース>）で開いたとき（#4613）: 渡したチャレンジ自身に「次はこれ！」を付け、コースの見出しへスクロールする
    test('opened by the URL of a course, marks the first challenge and scrolls to the course', () => {
        const scrollIntoView = jest.fn();
        window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
        try {
            const first = 'chat-l0-readiness';
            const { getByTestId } = renderUnconnected({ focusChallengeId: first, focusTarget: 'course' });
            expect(getByTestId('lessons-library-course-chat-wo-tsukurou')).toHaveAttribute('data-focused', 'true');
            expect(getByTestId(`lessons-library-challenge-${first}`)).toHaveAttribute('data-next', 'true');
            expect(scrollIntoView).toHaveBeenCalledTimes(1);
            expect(scrollIntoView.mock.instances[0]).toBe(getByTestId('lessons-library-course-chat-wo-tsukurou'));
        } finally {
            delete window.HTMLElement.prototype.scrollIntoView;
        }
    });

    // レッスンの URL（?lesson=<コース>/<レッスン>）では、コースの見出しも見える位置までスクロールする（#4610）
    test('opened by the URL of a lesson, marks its first challenge and scrolls so that its course header shows', () => {
        const COURSE = 'lessons-library-course-kyou-kara-programmer';
        const LESSON = 'lessons-library-lesson-blocks-l1';
        // 表の上端は 100、このコースの見出しは 500、レッスンは 620
        const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
            let top = 100;
            if (this.hasAttribute('data-course-header') && this.closest(`[data-testid="${COURSE}"]`)) top = 500;
            else if (this.getAttribute('data-testid') === LESSON) top = 620;
            return { top, bottom: top + 40, left: 0, right: 0, width: 0, height: 40, x: 0, y: top };
        });
        const clientHeight = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300);
        const scrollHeight = jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(3000);
        try {
            const first = 'blocks-l1-key-sound';
            const { getByTestId } = renderUnconnected({ focusChallengeId: first, focusTarget: 'lesson' });
            expect(getByTestId(LESSON)).toHaveAttribute('data-focused', 'true');
            expect(getByTestId(`lessons-library-challenge-${first}`)).toHaveAttribute('data-next', 'true');
            expect(getByTestId(COURSE)).toHaveAttribute('data-focused', 'false');
            // 見出しの 8px 上（500 - 100 - 8）
            expect(getByTestId('lessons-library-content').scrollTop).toBe(392);
        } finally {
            rect.mockRestore();
            clientHeight.mockRestore();
            scrollHeight.mockRestore();
        }
    });

    test('opened from the welcome 「レッスンを始める」, marks the first challenge to do (#1888)', () => {
        const { getByTestId } = renderUnconnected({ startFocus: true });
        // はじめはレッスン 0 の最初のチャレンジ（#2134）
        const lesson = getByTestId('lessons-library-lesson-blocks-l0');
        expect(lesson).toHaveAttribute('data-focused', 'true');
        const first = lesson.querySelector('[data-next="true"]');
        expect(first.getAttribute('data-testid')).toBe('lessons-library-challenge-blocks-l0-where');
        expect(first).toContainElement(getByTestId('lessons-library-challenge-next'));
    });

    test('opened from the welcome after some are done, marks the next one (#1888)', () => {
        const progress = {
            ...emptyProgress(),
            challenges: {
                'blocks-l1-key-sound': {
                    completedAt: '2026-11-10T00:00:00.000Z',
                    courseId: 'kyou-kara-programmer',
                    lessonId: 'blocks-l1',
                },
            },
        };
        const { getByTestId } = renderUnconnected({ startFocus: true, progress });
        const next = getByTestId('lessons-library-lesson-blocks-l1').querySelector('[data-next="true"]');
        expect(next.getAttribute('data-testid')).toBe('lessons-library-challenge-blocks-l1-arrow-move');
    });

    test('connected: reads the welcome start focus from the state (#1888)', () => {
        const store = buildStore({ visible: true, startFocus: true });
        const { getByTestId } = render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <ConnectedLessonsLibrary />
                </IntlProvider>
            </Provider>,
        );
        expect(getByTestId('lessons-library-challenge-blocks-l0-where')).toHaveAttribute('data-next', 'true');
    });

    test('connected: closing the library also clears the focus', () => {
        const store = buildStore({ visible: true, focus: CHALLENGE_ID });
        const { getByTestId } = render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <ConnectedLessonsLibrary />
                </IntlProvider>
            </Provider>,
        );
        expect(getByTestId('lessons-library-lesson-blocks-l1')).toHaveAttribute('data-focused', 'true');
        fireEvent.click(getByTestId(`lessons-library-challenge-${CHALLENGE_ID}`));
        expect(store.getActions()).toContainEqual(closeLessonsLibrary());
        expect(store.getActions()).toContainEqual(clearLessonsLibraryFocus());
    });
});

describe('LessonsLibrary container: class assignment (#1599)', () => {
    const lesson = normalizeAssignmentLesson({
        courseId: 'kyou-kara-programmer',
        challengeIds: ['blocks-l1-key-sound', 'blocks-l1-if'],
        requiredChallengeIds: ['blocks-l1-if'],
    });

    test('from 「はじめる」 only the assignment challenges are shown, with the band, ★ and the next mark', () => {
        const { getByTestId, queryByTestId, onStartChallenge } = renderUnconnected({
            lesson,
            assignmentOnly: true,
            assignmentName: '第1回',
        });
        expect(getByTestId('lesson-assignment-band-name')).toHaveTextContent('第1回');
        expect(getByTestId('lessons-library-challenge-blocks-l1-key-sound')).toHaveAttribute('data-next', 'true');
        expect(getByTestId('lessons-library-challenge-blocks-l1-if')).toHaveAttribute('data-required', 'true');
        expect(queryByTestId(`lessons-library-challenge-${CHALLENGE_ID}`)).toBeNull();
        // #1771: the band does the job of the course progress, so the bar and「n / all」are hidden
        expect(getByTestId('lessons-library-course-kyou-kara-programmer')).toBeInTheDocument();
        expect(queryByTestId('lessons-library-course-progress')).toBeNull();
        fireEvent.click(getByTestId('lessons-library-challenge-blocks-l1-if'));
        expect(onStartChallenge).toHaveBeenCalledWith('blocks-l1-if', { fromAssignment: true, fromReview: false });
        // きょうからプログラマーにはじゅんびチェックが無いので「おさらい」は出さない
        expect(queryByTestId('lessons-library-review')).toBeNull();
    });

    test('from the menu the whole course is shown under the band', () => {
        const { getByTestId, getAllByTestId, onStartChallenge } = renderUnconnected({
            lesson,
            assignmentOnly: false,
        });
        expect(getByTestId('lesson-assignment-band')).toBeInTheDocument();
        // the whole course keeps its progress
        expect(getAllByTestId('lessons-library-course-progress').length).toBeGreaterThan(0);
        fireEvent.click(getByTestId(`lessons-library-challenge-${CHALLENGE_ID}`));
        expect(onStartChallenge).toHaveBeenCalledWith(CHALLENGE_ID, { fromAssignment: false });
    });

    test('without a lesson assignment there is no band and no ★', () => {
        const { queryByTestId } = renderUnconnected();
        expect(queryByTestId('lesson-assignment-band')).toBeNull();
        expect(queryByTestId('lessons-library-challenge-required')).toBeNull();
    });
});

describe('LessonsLibrary container: the review outside the assignment (#2300)', () => {
    const lesson = normalizeAssignmentLesson({
        courseId: 'chat-wo-tsukurou',
        challengeIds: ['chat-l1-sequence', 'chat-l1-repeat'],
    });
    const AT = '2026-11-21T00:00:00.000Z';
    const readiness = {
        version: 1,
        courses: {
            'chat-wo-tsukurou': {
                answers: {
                    'blocks-l0-where': { correct: true, answeredAt: AT },
                    'blocks-l1-count': { correct: false, answeredAt: AT },
                },
            },
        },
        offered: {},
    };

    test('shows the check and the recommended challenges after the assignment, opened as a review', () => {
        const { getByTestId, onStartChallenge } = renderUnconnected({ lesson, assignmentOnly: true, readiness });
        const review = getByTestId('lessons-library-review');
        expect(review).toHaveTextContent('Review (outside the assignment)');
        const cards = [...review.querySelectorAll('[data-testid^="lessons-library-challenge-"][data-completed]')];
        expect(cards.map((card) => card.dataset.testid)).toEqual([
            'lessons-library-challenge-chat-l0-readiness',
            'lessons-library-challenge-blocks-l1-count',
        ]);
        expect(cards[1]).toHaveAttribute('data-recommended', 'true');
        fireEvent.click(cards[1]);
        expect(onStartChallenge).toHaveBeenCalledWith('blocks-l1-count', { fromAssignment: false, fromReview: true });
        fireEvent.click(getByTestId('lessons-library-challenge-chat-l1-repeat'));
        expect(onStartChallenge).toHaveBeenLastCalledWith('chat-l1-repeat', {
            fromAssignment: true,
            fromReview: false,
        });
    });

    test('keeps the check there with nothing recommended, and shows no review from the menu', () => {
        const restricted = renderUnconnected({ lesson, assignmentOnly: true, readiness: null });
        const cards = restricted
            .getByTestId('lessons-library-review')
            .querySelectorAll('[data-testid^="lessons-library-challenge-"][data-completed]');
        expect([...cards].map((card) => card.dataset.testid)).toEqual([
            'lessons-library-challenge-chat-l0-readiness',
        ]);
        restricted.unmount();
        const menu = renderUnconnected({ lesson, assignmentOnly: false, readiness });
        expect(menu.queryByTestId('lessons-library-review')).toBeNull();
    });
});

describe('LessonsLibrary container: reopened during a challenge (#3386)', () => {
    const CURRENT_ID = 'ruby2-l1-edit-hexagon';

    test('connected: opens the language of the challenge being done and marks it', () => {
        const store = buildStore({ visible: true, challengeId: CURRENT_ID });
        const { getByTestId } = render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <ConnectedLessonsLibrary />
                </IntlProvider>
            </Provider>,
        );
        expect(getByTestId('lessons-library-tab-ruby')).toHaveAttribute('aria-pressed', 'true');
        expect(getByTestId(`lessons-library-challenge-${CURRENT_ID}`)).toHaveAttribute('data-current', 'true');
    });

    test('outside a lesson, opens as before (blocks, no mark)', () => {
        const { getByTestId, baseElement } = renderUnconnected({ currentChallengeId: null });
        expect(getByTestId('lessons-library-tab-blocks')).toHaveAttribute('aria-pressed', 'true');
        expect(baseElement.querySelector('[data-current="true"]')).toBeNull();
    });

    test('opened from "Next challenge", the lesson to show still wins, and the challenge is marked', () => {
        const { getByTestId } = renderUnconnected({
            focusChallengeId: CHALLENGE_ID,
            currentChallengeId: CHALLENGE_ID,
        });
        expect(getByTestId('lessons-library-lesson-blocks-l1')).toHaveAttribute('data-focused', 'true');
        expect(getByTestId(`lessons-library-challenge-${CHALLENGE_ID}`)).toHaveAttribute('data-current', 'true');
    });
});

// 高校の「情報Ⅰ」の 5 つのコース。先生は「コース 4 のレッスン 1」のように、並びの順で指示する
test('LessonsLibrary container: the five courses of 情報Ⅰ are in the Japanese courses, in order', () => {
    const { getByTestId, baseElement } = renderUnconnected({}, 'ja');
    fireEvent.click(getByTestId('lessons-library-tab-dncl'));
    const courses = [...baseElement.querySelectorAll('section[data-testid^="lessons-library-course-"]')];
    expect(courses.map((course) => course.dataset.testid.replace('lessons-library-course-', ''))).toEqual([
        'trace-table',
        'array-index',
        'nested-loops',
        'time-model',
        'full-practice',
    ]);
    courses.forEach((course) =>
        expect(within(course).getByTestId('lessons-library-course-audience')).toHaveTextContent('情報・高校 1 年生'),
    );
});

// 日本語専用のコース（A33）。renderUnconnected の表示は、選ばなければ英語
describe('LessonsLibrary container: the Japanese courses in English', () => {
    const TAB = 'lessons-library-tab-dncl';
    const TRACE = 'lessons-library-course-trace-table';
    const lessonOf = (courseId, challengeId) => normalizeAssignmentLesson({ courseId, challengeIds: [challengeId] });

    test('are not in the library, nor with an assignment of another course', () => {
        expect(renderUnconnected().queryByTestId(TAB)).toBeNull();
        const lesson = lessonOf('chat-wo-tsukurou', 'chat-l1-ask-answer');
        expect(renderUnconnected({ lesson }).queryByTestId(TAB)).toBeNull();
    });

    test('the course of the assignment is, and the other Japanese course is not', () => {
        const lesson = lessonOf('trace-table', 'trace-table-l1-table');
        const { getByTestId, queryByTestId } = renderUnconnected({ lesson });
        fireEvent.click(getByTestId(TAB));
        expect(getByTestId(TRACE)).toBeInTheDocument();
        expect(queryByTestId('lessons-library-course-array-index')).toBeNull();
    });

    test('so is the course of the URL, of the open challenge and the one opened before', () => {
        const challenge = 'trace-table-l1-table';
        [
            { focusChallengeId: challenge, focusTarget: 'lesson' },
            { currentChallengeId: challenge },
            { openedJapaneseCourseId: 'trace-table' },
        ].forEach((props) => {
            const { getByTestId, unmount } = renderUnconnected(props);
            fireEvent.click(getByTestId(TAB));
            expect(getByTestId(TRACE)).toBeInTheDocument();
            unmount();
        });
    });
});
