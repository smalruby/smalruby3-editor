/* eslint-env jest */
/**
 * 「おかえりなさい」の画面 (#1794)。主ボタンは「つづける」1 つで、ほかは小さなリンク。
 * 提出のボタンはこの画面に置かない（メニューバーの「提出する」から）。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import StudentStatusView from '../../../src/components/classroom-modal/student-status-view.jsx';
import { resetClassroomStudentViews } from '../../../src/lib/classroom-student-analytics.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';
import classroomReducer, { openClassroomModal, setStudentPeerView } from '../../../src/reducers/classroom.js';

const baseState = (extra = {}) => ({
    className: '1年1組',
    classYear: null,
    seatNumber: 3,
    assignmentName: 'チャットアプリを作ろう',
    submissionStatus: null,
    lastSubmittedAt: null,
    ...extra,
});

const renderView = (props = {}, { peerView = 'always', locale = 'en', messages = {} } = {}) => {
    const store = createStore(combineReducers({ scratchGui: combineReducers({ classroom: classroomReducer }) }));
    store.dispatch(openClassroomModal());
    if (peerView) store.dispatch(setStudentPeerView(peerView));
    const handlers = {
        onContinue: jest.fn(),
        onLeaveClassroom: jest.fn(),
        onLoadStarter: jest.fn(),
        onLoadSubmission: jest.fn(),
        onOpenAssignment: jest.fn(),
        onRefreshStudentStatus: jest.fn(),
        onStartLesson: jest.fn(),
        onWrongSeat: jest.fn(),
    };
    render(
        <Provider store={store}>
            <IntlProvider locale={locale} messages={messages}>
                <StudentStatusView classroomState={baseState()} hasAssignment {...handlers} {...props} />
            </IntlProvider>
        </Provider>,
    );
    return handlers;
};

const LESSON_STATUS = {
    challenges: [
        { id: 'a', completed: true, required: false },
        { id: 'b', completed: false, required: true },
    ],
    completedCount: 1,
    cappedCount: 1,
    conditionCount: 2,
    requiredCount: 1,
    requiredRemaining: 1,
    remaining: 1,
    started: true,
    cleared: false,
    unknownCount: 0,
};

describe('StudentStatusView: the separators of the line of information (#5194)', () => {
    test('English has no full-width separator', () => {
        renderView();
        const line = screen.getByTestId('classroom-status-info');
        expect(line).not.toHaveTextContent('・');
        expect(line.textContent).toContain('1年1組 · ');
    });

    test.each([
        ['ja', ja],
        ['ja-Hira', jaHira],
    ])('%s keeps 「・」', (locale, messages) => {
        renderView({}, { locale: 'ja', messages });
        expect(screen.getByTestId('classroom-status-info').textContent).toContain('1年1組・');
    });
});

describe('StudentStatusView: the class stream’s places (#3864)', () => {
    test('the badge in the heading, the previous line above the link row, 「課題の一覧」 first, 「クラスから出る」 last', () => {
        renderView({
            todayBadge: <span data-testid="t-badge" />,
            otherAssignments: <div data-testid="t-previous" />,
            classLinks: <button data-testid="t-list" />,
        });
        expect(screen.getByTestId('classroom-status-title')).toContainElement(screen.getByTestId('t-badge'));
        const list = screen.getByTestId('t-list');
        const row = list.parentElement;
        expect(row.firstElementChild).toBe(list);
        expect(row).toContainElement(screen.getByTestId('classroom-leave'));
        expect(row.lastElementChild).toContainElement(screen.getByTestId('classroom-leave'));
        const previous = screen.getByTestId('t-previous');
        // eslint-disable-next-line no-bitwise
        expect(
            screen.getByTestId('classroom-status-continue').compareDocumentPosition(previous) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        // eslint-disable-next-line no-bitwise
        expect(previous.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
});

describe('StudentStatusView: おかえりなさい (#1794)', () => {
    test('shows the heading and the one-line info (class, seat, assignment, status)', () => {
        renderView();
        expect(screen.getByTestId('classroom-status-title')).toHaveTextContent('Welcome back');
        expect(screen.getByTestId('classroom-status-class-name')).toHaveTextContent('1年1組');
        expect(screen.getByTestId('classroom-status-seat-number')).toHaveTextContent('Seat 03');
        expect(screen.getByTestId('classroom-status-assignment')).toHaveTextContent('チャットアプリを作ろう');
        expect(screen.getByTestId('classroom-submit-status')).toHaveTextContent('Not submitted');
        expect(screen.getByTestId('classroom-student-refresh')).toBeInTheDocument();
    });

    test('the class name shows the given school year over the one from joining (#3915)', () => {
        renderView({ classroomState: baseState({ classYear: 2026 }), classYear: 2027 });
        expect(screen.getByTestId('classroom-status-class-name')).toHaveTextContent('1年1組 2027 school year');
    });

    test('the class name shows the given name over the one from joining (#4142)', () => {
        renderView({
            classroomState: baseState({ classYear: 2026 }),
            classDisplayName: '1年1組 改',
            classYear: 2027,
        });
        expect(screen.getByTestId('classroom-status-class-name')).toHaveTextContent('1年1組 改 2027 school year');
        expect(screen.getByTestId('classroom-status-class-name')).toHaveAttribute(
            'title',
            '1年1組 改 2027 school year',
        );
    });

    test('without a given name, the class name keeps the one from joining (#4142)', () => {
        renderView({ classroomState: baseState({ classYear: 2026 }) });
        expect(screen.getByTestId('classroom-status-class-name')).toHaveTextContent('1年1組 2026 school year');
    });

    test('without a given school year, the class name keeps the one from joining (#3915)', () => {
        renderView({ classroomState: baseState({ classYear: 2026 }) });
        expect(screen.getByTestId('classroom-status-class-name')).toHaveTextContent('1年1組 2026 school year');
    });

    test('the one main button is 「つづける」 and closes without loading anything', () => {
        const h = renderView();
        fireEvent.click(screen.getByTestId('classroom-status-continue'));
        expect(h.onContinue).toHaveBeenCalledTimes(1);
        expect(h.onLoadSubmission).not.toHaveBeenCalled();
        expect(h.onLoadStarter).not.toHaveBeenCalled();
        expect(screen.getByTestId('classroom-status-continue-note')).toBeInTheDocument();
    });

    test('the question before replacing the work takes the place of the buttons (#4659)', () => {
        renderView({ hasStarter: true, replaceConfirm: <div data-testid="t-replace" /> });
        expect(screen.getByTestId('t-replace')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-status-continue')).not.toBeInTheDocument();
        expect(screen.queryByTestId('classroom-leave')).not.toBeInTheDocument();
    });

    test('there is no submit button on this screen', () => {
        renderView({ classroomState: baseState({ submissionStatus: 'submitted' }) });
        expect(screen.queryByTestId('classroom-submit-button')).toBeNull();
    });

    test('small links: view the assignment, classmates, wrong seat, reload, leave', () => {
        const h = renderView({ continueOptions: { previous: { assignmentName: '第1回' } }, hasStarter: true });
        fireEvent.click(screen.getByTestId('classroom-view-assignment-button'));
        expect(h.onOpenAssignment).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('classroom-peer-view-button')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('classroom-status-wrong-seat'));
        expect(h.onWrongSeat).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('classroom-status-reload-toggle')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-leave')).toBeInTheDocument();
    });

    test('「課題を見る」 only when the class has assignment content', () => {
        renderView({ hasAssignment: false });
        expect(screen.queryByTestId('classroom-view-assignment-button')).toBeNull();
    });

    test('「作品を読み込み直す」 lists what can be opened, in order: this assignment, last time, starter', () => {
        const h = renderView({
            continueOptions: { previous: { assignmentName: '第1回' }, current: { submittedAt: null } },
            hasStarter: true,
        });
        expect(screen.queryByTestId('classroom-status-reload-options')).toBeNull();
        fireEvent.click(screen.getByTestId('classroom-status-reload-toggle'));
        const options = screen.getByTestId('classroom-status-reload-options');
        const ids = Array.from(options.querySelectorAll('[data-testid]')).map((el) => el.dataset.testid);
        expect(ids).toEqual([
            'classroom-status-reload-current',
            'classroom-status-reload-previous',
            'classroom-status-reload-starter',
        ]);
        fireEvent.click(screen.getByTestId('classroom-status-reload-previous'));
        expect(h.onLoadSubmission).toHaveBeenCalledWith('previous');
        fireEvent.click(screen.getByTestId('classroom-status-reload-starter'));
        expect(h.onLoadStarter).toHaveBeenCalledTimes(1);
    });

    test('「作品を読み込み直す」 is hidden when nothing can be opened', () => {
        renderView({ continueOptions: null, hasStarter: false });
        expect(screen.queryByTestId('classroom-status-reload-toggle')).toBeNull();
    });

    test('「作品を読み込み直す」 with only the starter', () => {
        renderView({ continueOptions: null, hasStarter: true });
        fireEvent.click(screen.getByTestId('classroom-status-reload-toggle'));
        expect(screen.getByTestId('classroom-status-reload-starter')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-status-reload-previous')).toBeNull();
    });

    test('「クラスから出る」 asks first; 「やめる」 goes back without leaving', () => {
        const h = renderView();
        fireEvent.click(screen.getByTestId('classroom-leave'));
        expect(h.onLeaveClassroom).not.toHaveBeenCalled();
        expect(screen.getByTestId('classroom-leave-dialog')).toHaveTextContent('Leave the class?');
        // While asking, the confirm button is the only main button.
        expect(screen.queryByTestId('classroom-status-continue')).toBeNull();
        fireEvent.click(screen.getByTestId('classroom-leave-cancel'));
        expect(screen.queryByTestId('classroom-leave-dialog')).toBeNull();
        expect(screen.getByTestId('classroom-status-continue')).toBeInTheDocument();
        expect(h.onLeaveClassroom).not.toHaveBeenCalled();
    });

    test('the confirm is named by its question, takes the focus, and gives it back on cancel', () => {
        renderView();
        fireEvent.click(screen.getByTestId('classroom-leave'));
        const dialog = screen.getByTestId('classroom-leave-dialog');
        expect(dialog).toHaveAccessibleName('Leave the class? The projects you submitted stay.');
        expect(screen.getByTestId('classroom-leave-confirm')).toHaveFocus();
        fireEvent.click(screen.getByTestId('classroom-leave-cancel'));
        expect(screen.getByTestId('classroom-leave')).toHaveFocus();
    });

    test('Esc in the confirm cancels only the confirm (does not reach the modal)', () => {
        const h = renderView();
        const outer = jest.fn();
        document.addEventListener('keydown', outer);
        fireEvent.click(screen.getByTestId('classroom-leave'));
        fireEvent.keyDown(screen.getByTestId('classroom-leave-confirm'), { key: 'Escape' });
        document.removeEventListener('keydown', outer);
        expect(screen.queryByTestId('classroom-leave-dialog')).toBeNull();
        expect(outer).not.toHaveBeenCalled();
        expect(h.onLeaveClassroom).not.toHaveBeenCalled();
    });

    test('「出る」 in the confirm leaves the class', () => {
        const h = renderView();
        fireEvent.click(screen.getByTestId('classroom-leave'));
        fireEvent.click(screen.getByTestId('classroom-leave-confirm'));
        expect(h.onLeaveClassroom).toHaveBeenCalledTimes(1);
    });

    test('a returned submission shows the teacher comment', () => {
        renderView({
            classroomState: baseState({ submissionStatus: 'returned' }),
            teacherComment: 'よくできました',
        });
        expect(screen.getByTestId('classroom-submit-status')).toHaveTextContent('Returned');
        expect(screen.getByTestId('classroom-status-teacher-comment')).toHaveTextContent('よくできました');
        // Said to come from the teacher (#1963), not a plain label box.
        expect(screen.getByTestId('classroom-status-teacher-comment')).toHaveTextContent('From your teacher');
    });

    test('a lesson assignment: the main button is 「レッスンを続ける」 until the goal is met', () => {
        const h = renderView({ lessonStatus: LESSON_STATUS, studentLesson: { submitWork: true } });
        expect(screen.getByTestId('classroom-status-lesson-progress')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-status-continue')).toBeNull();
        fireEvent.click(screen.getByTestId('classroom-continue-lesson-button'));
        expect(h.onStartLesson).toHaveBeenCalledTimes(1);
    });

    test('a cleared lesson that asks for a work: 「つづける」 is the main button, the lesson a small link', () => {
        renderView({
            lessonStatus: { ...LESSON_STATUS, requiredRemaining: 0, remaining: 0, cleared: true },
            studentLesson: { submitWork: true },
        });
        expect(screen.getByTestId('classroom-status-continue')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-continue-lesson-button')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-status-lesson-submit-guide')).toBeInTheDocument();
    });

    test('a lesson that does not ask for a work has no submission status in the info line', () => {
        renderView({ lessonStatus: LESSON_STATUS, studentLesson: { submitWork: false } });
        expect(screen.queryByTestId('classroom-submit-status')).toBeNull();
        expect(screen.getByTestId('classroom-student-refresh')).toBeInTheDocument();
    });
});

describe('StudentStatusView: リロードしたあとに「この課題で出した作品から続ける」 (#1825)', () => {
    const CURRENT = {
        classroomId: 'c1',
        submittedAt: '2026-11-10T01:00:00.000Z',
        projectUrl: 'https://signed.example/cur.sb3',
    };

    test('出すときは主ボタンが「この課題で出した作品から続ける」で、「このまま つづける」は小さなリンク', () => {
        const h = renderView({ continueOptions: { current: CURRENT, previous: null }, offerCurrentSubmission: true });
        const main = screen.getByTestId('classroom-status-continue-current');
        expect(main).toHaveTextContent('Continue from what you submitted for this assignment');
        expect(screen.queryByTestId('classroom-status-continue')).not.toBeInTheDocument();
        const keep = screen.getByTestId('classroom-status-continue-as-is');
        expect(keep).toHaveTextContent('Continue as it is');
        fireEvent.click(main);
        expect(h.onLoadSubmission).toHaveBeenCalledWith('current');
        fireEvent.click(keep);
        expect(h.onContinue).toHaveBeenCalledTimes(1);
    });

    test('出すときは「作品を読み込み直す」に同じ提出物を重ねて出さない', () => {
        renderView({
            continueOptions: { current: CURRENT, previous: CURRENT },
            hasStarter: true,
            offerCurrentSubmission: true,
        });
        fireEvent.click(screen.getByTestId('classroom-status-reload-toggle'));
        expect(screen.queryByTestId('classroom-status-reload-current')).not.toBeInTheDocument();
        expect(screen.getByTestId('classroom-status-reload-previous')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-status-reload-starter')).toBeInTheDocument();
    });

    test('出さないときはいつもの「つづける」', () => {
        renderView({ continueOptions: { current: CURRENT, previous: null } });
        expect(screen.getByTestId('classroom-status-continue')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-status-continue-current')).not.toBeInTheDocument();
        expect(screen.queryByTestId('classroom-status-continue-as-is')).not.toBeInTheDocument();
    });

    test('レッスンの課題では、いまの主ボタン（レッスンを続ける）を優先する', () => {
        renderView({
            continueOptions: { current: CURRENT, previous: null },
            offerCurrentSubmission: true,
            lessonStatus: LESSON_STATUS,
            studentLesson: { submitWork: true, challengeIds: ['a', 'b'] },
        });
        expect(screen.queryByTestId('classroom-status-continue-current')).not.toBeInTheDocument();
    });
    test('読み込み中（提出物を確かめている間）は主ボタンを押せない', () => {
        const h = renderView({ continueOptions: null, isLoading: true });
        const main = screen.getByTestId('classroom-status-continue');
        expect(main).toBeDisabled();
        fireEvent.click(main);
        expect(h.onContinue).not.toHaveBeenCalled();
    });
});

describe('StudentStatusView: リロードしたあと、未提出でスターターがあれば「スターターから始める」', () => {
    test('主ボタンがスターターで、「このまま つづける」は小さなリンク。「作品を読み込み直す」には重ねない', () => {
        const h = renderView({ continueOptions: null, hasStarter: true, offerStarter: true });
        const main = screen.getByTestId('classroom-status-start-starter');
        expect(main).toHaveTextContent('Start from the starter');
        expect(screen.queryByTestId('classroom-status-continue')).not.toBeInTheDocument();
        expect(screen.queryByTestId('classroom-status-reload-toggle')).not.toBeInTheDocument();
        fireEvent.click(main);
        expect(h.onLoadStarter).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('classroom-status-continue-as-is'));
        expect(h.onContinue).toHaveBeenCalledTimes(1);
    });

    test('スターターが無ければいつもの「つづける」', () => {
        renderView({ continueOptions: null, hasStarter: false, offerStarter: true });
        expect(screen.getByTestId('classroom-status-continue')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-status-start-starter')).not.toBeInTheDocument();
    });

    test('出した作品から続けるときは、そちらを主ボタンにする', () => {
        renderView({
            continueOptions: {
                current: {
                    classroomId: 'c1',
                    submittedAt: '2026-11-10T01:00:00.000Z',
                    projectUrl: 'https://signed.example/cur.sb3',
                },
                previous: null,
            },
            hasStarter: true,
            offerCurrentSubmission: true,
            offerStarter: true,
        });
        expect(screen.getByTestId('classroom-status-continue-current')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-status-start-starter')).not.toBeInTheDocument();
    });

    test('レッスンの課題では出さない', () => {
        renderView({
            hasStarter: true,
            offerStarter: true,
            lessonStatus: LESSON_STATUS,
            studentLesson: { submitWork: true, challengeIds: ['a', 'b'] },
        });
        expect(screen.queryByTestId('classroom-status-start-starter')).not.toBeInTheDocument();
    });

    test('読み込み中（スターターの有無を確かめている間）は主ボタンを押せない', () => {
        const h = renderView({ continueOptions: null, hasStarter: true, offerStarter: true, isLoading: true });
        const main = screen.getByTestId('classroom-status-start-starter');
        expect(main).toBeDisabled();
        fireEvent.click(main);
        expect(h.onLoadStarter).not.toHaveBeenCalled();
    });
});

describe('StudentStatusView の GA (#1831)', () => {
    beforeEach(() => resetClassroomStudentViews());

    // checked: 出したあとに状態の確かめが 1 回成功した（statusCheckedSeq が増えた）ところまで進める
    const renderWithTrack = (props, { checked = true } = {}) => {
        const store = createStore(combineReducers({ scratchGui: combineReducers({ classroom: classroomReducer }) }));
        const handlers = {
            onContinue: jest.fn(),
            onLeaveClassroom: jest.fn(),
            onRefreshStudentStatus: jest.fn(),
            onWrongSeat: jest.fn(),
        };
        const ui = (extra) => (
            <Provider store={store}>
                <IntlProvider locale="en">
                    <StudentStatusView classroomState={baseState()} {...handlers} {...props} {...extra} />
                </IntlProvider>
            </Provider>
        );
        const utils = render(ui({ statusCheckedSeq: 0 }));
        const rerender = (extra) => utils.rerender(ui({ statusCheckedSeq: checked ? 1 : 0, ...extra }));
        if (checked) rerender();
        return { ...handlers, rerender };
    };

    test('出したあとの状態の確かめが成功してから welcome_view を 1 回だけ送る', () => {
        const onTrack = jest.fn();
        const { rerender } = renderWithTrack({ onTrack, now: () => 0 }, { checked: false });
        expect(onTrack).not.toHaveBeenCalled();
        rerender({ isLoading: true });
        rerender({ isLoading: false });
        // 確かめが終わっても、成功していなければ（セッションが切れていたなど）送らない
        expect(onTrack).not.toHaveBeenCalled();
        rerender({ statusCheckedSeq: 1 });
        expect(onTrack).toHaveBeenCalledWith('welcome_view', { main: 'continue', via: 'menu' });
        rerender({ statusCheckedSeq: 2 });
        expect(onTrack.mock.calls.filter(([a]) => a === 'welcome_view')).toHaveLength(1);
    });

    test('読み込み中は、成功のあとでも待つ', () => {
        const onTrack = jest.fn();
        const { rerender } = renderWithTrack({ onTrack, now: () => 0 }, { checked: false });
        rerender({ statusCheckedSeq: 1, isLoading: true });
        expect(onTrack).not.toHaveBeenCalled();
        rerender({ statusCheckedSeq: 1, isLoading: false });
        expect(onTrack).toHaveBeenCalledWith('welcome_view', { main: 'continue', via: 'menu' });
    });

    test('マウントし直しても（PC とスマホの切りかえ）もう一度は送らない', () => {
        const onTrack = jest.fn();
        renderWithTrack({ onTrack, now: () => 0 });
        renderWithTrack({ onTrack, now: () => 0 });
        expect(onTrack.mock.calls.filter(([a]) => a === 'welcome_view')).toHaveLength(1);
    });

    test('「つづける」で welcome_action（button・主ボタン・秒）', () => {
        const onTrack = jest.fn();
        let t = 2000;
        const { onContinue } = renderWithTrack({ onTrack, now: () => t });
        t = 9600;
        fireEvent.click(screen.getByTestId('classroom-status-continue'));
        expect(onTrack).toHaveBeenLastCalledWith('welcome_action', {
            button: 'continue',
            kind: undefined, // eslint-disable-line no-undefined
            main: 'continue',
            seconds: 8,
        });
        expect(onContinue).toHaveBeenCalled();
    });

    test('主ボタンがスターターなら welcome_view の main は starter、押すと welcome_action の button も starter', () => {
        const onTrack = jest.fn();
        const onLoadStarter = jest.fn();
        renderWithTrack({ onTrack, onLoadStarter, hasStarter: true, offerStarter: true, now: () => 0 });
        expect(onTrack).toHaveBeenCalledWith('welcome_view', { main: 'starter', via: 'menu' });
        fireEvent.click(screen.getByTestId('classroom-status-start-starter'));
        expect(onTrack).toHaveBeenLastCalledWith(
            'welcome_action',
            expect.objectContaining({ button: 'starter', main: 'starter' }),
        );
        expect(onLoadStarter).toHaveBeenCalled();
    });

    test('「出席番号がちがう」は wrong_seat', () => {
        const onTrack = jest.fn();
        const { onWrongSeat } = renderWithTrack({ onTrack, now: () => 0 });
        fireEvent.click(screen.getByTestId('classroom-status-wrong-seat'));
        expect(onTrack).toHaveBeenLastCalledWith('welcome_action', expect.objectContaining({ button: 'wrong_seat' }));
        expect(onWrongSeat).toHaveBeenCalled();
    });

    // ストリームでないおかえりなさいの「前回の作品を出す」「課題の一覧」(#3933): ClassroomModal は、計測の関数を
    // 受け取って要素を返す関数を渡す。おかえりなさいの main と、出してからの秒で送る。
    test.each([
        ['otherAssignments', 'submit_previous'],
        ['classLinks', 'class_list'],
    ])('%s を関数で渡すと、押したときに welcome_action（button=%s）', (prop, button) => {
        const onTrack = jest.fn();
        const onPress = jest.fn();
        let t = 1000;
        renderWithTrack({
            onTrack,
            now: () => t,
            [prop]: (track) => (
                <button
                    data-testid="t-slot"
                    onClick={() => {
                        track(button);
                        onPress();
                    }}
                />
            ),
        });
        t = 4000;
        fireEvent.click(screen.getByTestId('t-slot'));
        expect(onTrack).toHaveBeenLastCalledWith('welcome_action', {
            button,
            kind: undefined, // eslint-disable-line no-undefined
            main: 'continue',
            seconds: 3,
        });
        expect(onPress).toHaveBeenCalled();
    });

    test('クラスから出る: leave → leave_class cancel / confirm', () => {
        const onTrack = jest.fn();
        const { onLeaveClassroom } = renderWithTrack({ onTrack, now: () => 0 });
        fireEvent.click(screen.getByTestId('classroom-leave'));
        expect(onTrack).toHaveBeenLastCalledWith('welcome_action', expect.objectContaining({ button: 'leave' }));
        fireEvent.click(screen.getByTestId('classroom-leave-cancel'));
        expect(onTrack).toHaveBeenLastCalledWith('leave_class', { result: 'cancel' });
        fireEvent.click(screen.getByTestId('classroom-leave'));
        fireEvent.click(screen.getByTestId('classroom-leave-confirm'));
        expect(onTrack).toHaveBeenLastCalledWith('leave_class', { result: 'confirm' });
        expect(onLeaveClassroom).toHaveBeenCalled();
    });
});

describe('StudentStatusView: ↻ の名前 (#1924 C11)', () => {
    test('↻ に「読み込み直す」の名前がある', () => {
        renderView();
        const button = screen.getByTestId('classroom-student-refresh');
        expect(button).toHaveAttribute('aria-label', 'Reload');
        expect(button).toHaveAttribute('title', 'Reload');
    });
});
