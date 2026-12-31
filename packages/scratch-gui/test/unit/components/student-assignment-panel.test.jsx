/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentAssignmentPanel from '../../../src/components/classroom-modal/student-assignment-panel.jsx';
import StudentReturnedNote from '../../../src/components/classroom-modal/student-returned-note.jsx';

const defaultProps = () => ({
    assignment: {
        pages: [
            { text: 'ページ1のせつめい', imageUrl: null },
            { text: 'ページ2のせつめい', imageUrl: 'https://example.com/page2.png' },
        ],
        starterUrl: 'https://example.com/starter.sb3',
    },
    pageIndex: 0,
    onClose: jest.fn(),
    onNextPage: jest.fn(),
    onPrevPage: jest.fn(),
});

const renderPanel = (props) =>
    render(
        <IntlProvider locale="en">
            <StudentAssignmentPanel {...defaultProps()} {...props} />
        </IntlProvider>,
    );

// Right after joining the start buttons wait a few seconds (readWaitSeconds); let them pass.
const passReadWait = (seconds = 5) =>
    act(() => {
        jest.advanceTimersByTime(seconds * 1000);
    });

const LESSON = {
    courseId: 'kyou-kara-programmer',
    challengeIds: ['blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say'],
    requiredChallengeIds: ['blocks-l1-click-say'],
    completion: { type: 'count', count: 2 },
    submitWork: true,
    scoring: null,
};

describe('StudentAssignmentPanel', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('renders the current page text', () => {
        const { getByTestId } = renderPanel();
        expect(getByTestId('classroom-assignment-view-text')).toHaveTextContent('ページ1のせつめい');
    });

    test('shows the image only when the page has one', () => {
        const { queryByTestId, rerender } = renderPanel();
        expect(queryByTestId('classroom-assignment-view-image')).not.toBeInTheDocument();
        rerender(
            <IntlProvider locale="en">
                <StudentAssignmentPanel {...defaultProps()} pageIndex={1} />
            </IntlProvider>,
        );
        expect(queryByTestId('classroom-assignment-view-image')).toHaveAttribute(
            'src',
            'https://example.com/page2.png',
        );
    });

    // 1300×600 で主ボタンが画面の外に出ないように、返却のコメントの分だけページの枠を低くする（#5593）
    test.each([
        ['with a comment', 'よい', null, 'true'],
        ['without a comment, next to the comment of the assignment before', null, '前回', 'true'],
        ['without any comment', null, null, 'false'],
    ])('the page gets lower for a return %s', (_name, teacherComment, previous, low) => {
        const { getByTestId } = renderPanel({
            joinedInfo: { seatNumber: 3, previousComment: previous && { teacherComment: previous } },
            returnedNote: <StudentReturnedNote teacherComment={teacherComment} />,
            hasReturnedComment: !!teacherComment,
        });
        expect(getByTestId('classroom-assignment-view-page')).toHaveAttribute('data-low', low);
        expect(getByTestId('classroom-joined-notes')).toContainElement(getByTestId('classroom-returned-note'));
    });

    test('the page keeps its height when nothing was returned', () => {
        const { getByTestId } = renderPanel({
            joinedInfo: { seatNumber: 3, previousComment: { teacherComment: '前回' } },
        });
        expect(getByTestId('classroom-assignment-view-page')).toHaveAttribute('data-low', 'false');
    });

    test('pager shows position and disables prev on the first page', () => {
        const { getByTestId } = renderPanel();
        expect(getByTestId('classroom-assignment-page-indicator')).toHaveTextContent('1 / 2');
        expect(getByTestId('classroom-assignment-prev-page')).toBeDisabled();
        expect(getByTestId('classroom-assignment-next-page')).not.toBeDisabled();
    });

    test('pager disables next on the last page', () => {
        const { getByTestId } = renderPanel({ pageIndex: 1 });
        expect(getByTestId('classroom-assignment-next-page')).toBeDisabled();
        expect(getByTestId('classroom-assignment-prev-page')).not.toBeDisabled();
    });

    test('hides the pager for a single page', () => {
        const props = defaultProps();
        props.assignment = { pages: [{ text: 'only' }], starterUrl: null };
        const { queryByTestId } = renderPanel(props);
        expect(queryByTestId('classroom-assignment-page-indicator')).not.toBeInTheDocument();
    });

    test('next/prev call the handlers', () => {
        const onNextPage = jest.fn();
        const onPrevPage = jest.fn();
        const { getByTestId } = renderPanel({ pageIndex: 1, onNextPage, onPrevPage });
        fireEvent.click(getByTestId('classroom-assignment-prev-page'));
        expect(onPrevPage).toHaveBeenCalledTimes(1);
    });

    test('joined notice appears when joinedInfo is given (zero-padded seat)', () => {
        const { getByTestId, queryByTestId, rerender } = renderPanel({ joinedInfo: { seatNumber: 3 } });
        expect(getByTestId('classroom-assignment-joined-notice')).toHaveTextContent('03');
        rerender(
            <IntlProvider locale="en">
                <StudentAssignmentPanel {...defaultProps()} />
            </IntlProvider>,
        );
        expect(queryByTestId('classroom-assignment-joined-notice')).not.toBeInTheDocument();
    });

    // 「課題の一覧」は見出しの行に出す (#3846): パネルの下に行を足すと 1300×600 で縦にスクロールする。
    test('「課題の一覧」 sits in the link row under the main button, not in the header row (#3864)', () => {
        const onOpenClassAssignments = jest.fn();
        const { getByTestId } = renderPanel({ joinedInfo: { seatNumber: 3 }, onOpenClassAssignments });
        const link = getByTestId('classroom-open-class-assignments');
        expect(link).toHaveTextContent('Assignment list');
        // Not in the header row with the joined notice and the pager.
        expect(getByTestId('classroom-assignment-joined-notice').parentElement).not.toContainElement(link);
        fireEvent.click(link);
        expect(onOpenClassAssignments).toHaveBeenCalledTimes(1);
    });

    test('on the last page 「課題の一覧」 shares the row with 「ほかの始め方」 (#3864)', () => {
        const { getByTestId } = renderPanel({
            joinedInfo: { seatNumber: 3 },
            startMethod: { main: 'starter', others: ['keep'] },
            assignment: { pages: [{ text: 'p1' }] },
            onOpenClassAssignments: jest.fn(),
        });
        const link = getByTestId('classroom-open-class-assignments');
        const toggle = getByTestId('classroom-start-others-toggle');
        expect(link.parentElement).toBe(toggle.parentElement);
        // eslint-disable-next-line no-bitwise
        expect(link.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test('no 「課題の一覧」 without the handler', () => {
        const { queryByTestId } = renderPanel({ joinedInfo: { seatNumber: 3 } });
        expect(queryByTestId('classroom-open-class-assignments')).not.toBeInTheDocument();
    });

    test('「課題の一覧」 cannot be pressed while loading', () => {
        const { getByTestId } = renderPanel({ isLoading: true, onOpenClassAssignments: jest.fn() });
        expect(getByTestId('classroom-open-class-assignments')).toBeDisabled();
    });

    // 主ボタンは 1 つ (#1793): 最後のページまでは「つぎのページ」、最後のページで決めた始め方。
    test('最後のページより前の主ボタンは「つぎのページ」', () => {
        const onNextPage = jest.fn();
        const { getByTestId, queryByTestId } = renderPanel({
            joinedInfo: { seatNumber: 2 },
            startMethod: { main: 'starter', others: ['keep'] },
            onNextPage,
        });
        expect(queryByTestId('classroom-start-method')).not.toBeInTheDocument();
        fireEvent.click(getByTestId('classroom-assignment-main-next'));
        expect(onNextPage).toHaveBeenCalledTimes(1);
    });

    test('参加した直後は、最後のページで決めた始め方を主ボタンにする', () => {
        const onChooseStarter = jest.fn();
        const onClose = jest.fn();
        const { getByTestId, queryByTestId } = renderPanel({
            pageIndex: 1,
            joinedInfo: { seatNumber: 2 },
            startMethod: { main: 'starter', others: ['keep'] },
            onChooseStarter,
            onClose,
        });
        expect(queryByTestId('classroom-assignment-main-next')).not.toBeInTheDocument();
        expect(queryByTestId('classroom-assignment-close')).not.toBeInTheDocument();
        passReadWait();
        fireEvent.click(getByTestId('classroom-start-main'));
        expect(onChooseStarter).toHaveBeenCalledTimes(1);
        fireEvent.click(getByTestId('classroom-start-others-toggle'));
        fireEvent.click(getByTestId('classroom-start-other-keep'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('ページが 1 つだけなら、はじめから決めた始め方を出す', () => {
        const props = defaultProps();
        props.assignment = { pages: [{ text: 'only' }], starterUrl: null };
        const onLoadSubmission = jest.fn();
        const { getByTestId } = renderPanel({
            ...props,
            joinedInfo: { seatNumber: 2 },
            continueOptions: { previous: { assignmentName: '第1回', submittedAt: null }, current: null },
            startMethod: { main: 'previous', others: ['keep'] },
            onLoadSubmission,
        });
        passReadWait();
        fireEvent.click(getByTestId('classroom-start-main'));
        expect(onLoadSubmission).toHaveBeenCalledWith('previous');
    });

    test('「課題を見る」から開き直したときは、最後のページの主ボタンを「とじる」にする（参加の情報が残っていても始め方は出さない）', () => {
        const onClose = jest.fn();
        const { getByTestId, queryByTestId } = renderPanel({
            assignmentReopened: true,
            joinedInfo: { seatNumber: 2 },
            pageIndex: 1,
            startMethod: { main: 'starter', others: ['keep'] },
            onClose,
        });
        expect(queryByTestId('classroom-start-method')).not.toBeInTheDocument();
        expect(queryByTestId('classroom-assignment-joined-notice')).not.toBeInTheDocument();
        fireEvent.click(getByTestId('classroom-assignment-close'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('開き直したパネルにはスターターのリンクを出さない（おかえりなさいの「作品を読み込み直す」から開く）', () => {
        const { queryByTestId } = renderPanel({ assignmentReopened: true, pageIndex: 1 });
        expect(queryByTestId('classroom-assignment-close')).toBeInTheDocument();
        expect(queryByTestId('classroom-assignment-reload-starter')).not.toBeInTheDocument();
    });

    test('レッスンの課題は、最後のページにお知らせと「はじめる」（レッスン表）を出す', () => {
        const onStartLesson = jest.fn();
        const { getByTestId, queryByTestId, rerender } = renderPanel({
            joinedInfo: { seatNumber: 2 },
            studentLesson: { submitWork: true },
            startMethod: { main: 'lesson', others: [] },
            onStartLesson,
        });
        expect(queryByTestId('classroom-assignment-lesson-notice')).not.toBeInTheDocument();
        rerender(
            <IntlProvider locale="en">
                <StudentAssignmentPanel
                    {...defaultProps()}
                    joinedInfo={{ seatNumber: 2 }}
                    pageIndex={1}
                    startMethod={{ main: 'lesson', others: [] }}
                    studentLesson={{ submitWork: true }}
                    onStartLesson={onStartLesson}
                />
            </IntlProvider>,
        );
        expect(getByTestId('classroom-assignment-lesson-notice')).toBeInTheDocument();
        passReadWait();
        fireEvent.click(getByTestId('classroom-start-main'));
        expect(onStartLesson).toHaveBeenCalledTimes(1);
    });

    test('先生の文は見出し・マーカー・箇条書き・ラベルで出す（HTML にはしない）', () => {
        const props = defaultProps();
        props.assignment = {
            pages: [{ text: 'ねこを歩かせよう\n【ポイント】*旗*を押す\n・<b>右</b>へ\n・左へ' }],
        };
        const { getByTestId, container } = renderPanel(props);
        expect(getByTestId('classroom-assignment-text-heading')).toHaveTextContent('ねこを歩かせよう');
        expect(container.querySelector('mark')).toHaveTextContent('旗');
        expect(container.querySelectorAll('li')).toHaveLength(2);
        expect(container.querySelector('b')).toBeNull();
        expect(getByTestId('classroom-assignment-view-text')).toHaveTextContent('<b>右</b>へ');
    });

    test('レッスンの課題は最後のページにゴールのカード（1 行: N つ・★ M つ・提出。レッスンは出さない）', () => {
        const { getByTestId, queryByTestId } = renderPanel({
            pageIndex: 1,
            joinedInfo: { seatNumber: 2 },
            startMethod: { main: 'lesson', others: [] },
            studentLesson: LESSON,
        });
        expect(getByTestId('classroom-assignment-goal-count')).toHaveTextContent(
            'Clear 2 challenges (be sure to do the 1 marked ★)',
        );
        expect(queryByTestId('classroom-assignment-goal-lessons')).toBeNull();
        expect(getByTestId('classroom-assignment-goal-next')).toHaveTextContent(
            'Then make your own program and submit it',
        );
        expect(queryByTestId('classroom-assignment-goal')).toBeInTheDocument();
    });

    test('参加した直後は「よく読もう… n」の間、始めるボタンを押せない', () => {
        const props = defaultProps();
        props.assignment = { pages: [{ text: 'only' }], starterUrl: null };
        const onClose = jest.fn();
        const { getByTestId, queryByTestId } = renderPanel({
            ...props,
            joinedInfo: { seatNumber: 2 },
            startMethod: { main: 'keep', others: [] },
            onClose,
        });
        // a short single page waits 2 s
        expect(getByTestId('classroom-start-main')).toBeDisabled();
        expect(getByTestId('classroom-start-wait')).toHaveTextContent('2');
        fireEvent.click(getByTestId('classroom-start-main'));
        expect(onClose).not.toHaveBeenCalled();
        passReadWait(1);
        expect(getByTestId('classroom-start-wait')).toHaveTextContent('1');
        passReadWait(1);
        expect(queryByTestId('classroom-start-wait')).not.toBeInTheDocument();
        fireEvent.click(getByTestId('classroom-start-main'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('前のページを読んできたら、最後のページの待ちは短い（1 秒）', () => {
        const { getByTestId, queryByTestId } = renderPanel({
            pageIndex: 1,
            joinedInfo: { seatNumber: 2 },
            startMethod: { main: 'starter', others: [] },
        });
        expect(getByTestId('classroom-start-wait')).toHaveTextContent('1');
        passReadWait(1);
        expect(queryByTestId('classroom-start-wait')).not.toBeInTheDocument();
    });

    test('待ち終わったあとは、ページを戻って来ても待たない', () => {
        const base = { joinedInfo: { seatNumber: 2 }, startMethod: { main: 'starter', others: [] } };
        const { getByTestId, queryByTestId, rerender } = renderPanel({ ...base, pageIndex: 1 });
        passReadWait();
        const renderAt = (pageIndex) =>
            rerender(
                <IntlProvider locale="en">
                    <StudentAssignmentPanel {...defaultProps()} {...base} pageIndex={pageIndex} />
                </IntlProvider>,
            );
        renderAt(0);
        renderAt(1);
        expect(queryByTestId('classroom-start-wait')).not.toBeInTheDocument();
        expect(getByTestId('classroom-start-main')).not.toBeDisabled();
    });

    test('「課題を見る」から開き直したときは待たない', () => {
        const { getByTestId } = renderPanel({
            assignmentReopened: true,
            joinedInfo: { seatNumber: 2 },
            pageIndex: 1,
            startMethod: { main: 'starter', others: [] },
        });
        expect(getByTestId('classroom-assignment-close')).not.toBeDisabled();
    });

    test('もう読んだ課題（提出済みなど）は、参加した直後でも待たずに始められる', () => {
        const onLoadSubmission = jest.fn();
        const { getByTestId, queryByTestId } = renderPanel({
            pageIndex: 1,
            joinedInfo: { seatNumber: 3 },
            continueOptions: { current: { submittedAt: null }, previous: null },
            startMethod: { main: 'current', others: ['keep'] },
            readBefore: true,
            onLoadSubmission,
        });
        expect(queryByTestId('classroom-start-wait')).not.toBeInTheDocument();
        fireEvent.click(getByTestId('classroom-start-main'));
        expect(onLoadSubmission).toHaveBeenCalledWith('current');
    });

    test('待ち終わったときに 1 回だけ「読んだ」と知らせる（途中では知らせない）', () => {
        const onRead = jest.fn();
        renderPanel({
            pageIndex: 1,
            joinedInfo: { seatNumber: 3 },
            startMethod: { main: 'keep', others: [] },
            onRead,
        });
        expect(onRead).not.toHaveBeenCalled();
        passReadWait();
        expect(onRead).toHaveBeenCalledTimes(1);
    });

    test('とじたら（unmount）タイマーは残らない', () => {
        const { unmount } = renderPanel({
            pageIndex: 1,
            joinedInfo: { seatNumber: 2 },
            startMethod: { main: 'starter', others: [] },
        });
        expect(jest.getTimerCount()).toBeGreaterThan(0);
        unmount();
        expect(jest.getTimerCount()).toBe(0);
    });
});

describe('StudentAssignmentPanel standard material links (#3426)', () => {
    test('the material line of a standard assignment is a link, without the URL text', () => {
        const href = 'http://localhost/assignments/chat/v1.0.0/message/student/worksheet.pdf';
        const { getByTestId } = renderPanel({
            assignment: { pages: [{ text: `題\n資料:\n・ワークシート ${href}`, imageUrl: null }], starterUrl: null },
        });
        const link = getByTestId('classroom-assignment-text-link');
        expect(link).toHaveAttribute('href', href);
        expect(link).toHaveAttribute('target', '_blank');
        expect(getByTestId('classroom-assignment-view-text')).not.toHaveTextContent('http');
    });
});
