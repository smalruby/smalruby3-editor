/* eslint-env jest */
/* 課題の画面の上の 1 行・下の 1 段・⋮ の中（#6320・EPIC #5787 の C1・C2・C9、D10・D11・D18・D19）。 */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherClassDetail from '../../../src/components/classroom-modal/teacher-class-detail.jsx';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

jest.mock('../../../src/lib/classroom-mesh-nodes.js', () => ({ fetchConnectedNodes: () => Promise.resolve([]) }));

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days) => new Date(Date.now() + days * DAY).toISOString();
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const classroom = (over = {}) => ({
    classroomId: 'c1',
    className: '2年1組',
    assignmentName: '課題1',
    joinCode: 'ABCDEF',
    studentCount: 3,
    ...over,
});
const baseProps = () => ({
    selectedClassroom: classroom(),
    members: [],
    isLoading: false,
    noBackButton: true,
    onClose: jest.fn(),
    onSelectMember: jest.fn(),
    onDeleteMember: jest.fn(),
    onDeleteClassroom: jest.fn(),
    onOpenSubmission: jest.fn(),
    onRefresh: jest.fn(),
    onReturnSubmission: jest.fn(),
    onDownloadAll: jest.fn(),
    onCopyInviteLink: jest.fn(),
    onShowPostAssignment: jest.fn(),
    onUpdateAssignmentName: jest.fn(() => Promise.resolve(true)),
});
const view = (props) => (
    <IntlProvider locale="en">
        <TeacherEscapeScope>
            <TeacherClassDetail {...props} />
        </TeacherEscapeScope>
    </IntlProvider>
);
const renderDetail = (over) => {
    const props = { ...baseProps(), ...over };
    const result = render(view(props));
    return { ...result, props, update: (next) => result.rerender(view({ ...props, ...next })) };
};
const flush = () =>
    act(async () => {
        await Promise.resolve();
    });
const linkedGroup = (over = {}) => ({
    groupId: 'g1',
    googleClassroomCourseId: 'course',
    googleClassroomLinkedByMe: true,
    ...over,
});
const today = (over = {}) => ({
    authProvider: 'google',
    posts: {},
    onMakeToday: jest.fn(),
    onPostToday: jest.fn(),
    ...over,
});
/* 下の段に 4 種類が全部出る課題。 */
const everyNotice = () => ({
    selectedClassroom: classroom({
        expiresAt: inDays(5),
        recommendedForSharing: true,
        hasAssignment: true,
    }),
    group: linkedGroup({ todayAssignmentId: 'c1' }),
    today: today({ posts: { c1: { status: 'failed', message: 'Because.' } } }),
    onOpenShareSuggestion: jest.fn(),
});
const NOTICE_IDS = [
    'classroom-detail-expires-at',
    'classroom-today-post',
    'classroom-detail-post-notice',
    'classroom-share-suggestion-banner',
];
const shownNotices = () =>
    Array.from(q('classroom-detail-notices-row').querySelectorAll('[data-notice]')).map((el) => el.dataset.notice);
const openMenu = () => fireEvent.click(q('classroom-detail-more-menu'));

describe('上の 1 行（C1・D19）', () => {
    test('✕・課題名・タブ・参加コード・［全画面で映す］・⋮ が、この順に 1 行に入る', () => {
        renderDetail();
        const row = q('classroom-close-row');
        const ids = [
            'classroom-close-row-close',
            'classroom-detail-assignment-name',
            'classroom-tab-description',
            'classroom-tab-members',
            'classroom-detail-join-code',
            'classroom-detail-project',
            'classroom-detail-more-menu',
        ];
        const all = Array.from(row.querySelectorAll('[data-testid]')).map((el) => el.dataset.testid);
        expect(all.filter((id) => ids.includes(id))).toEqual(ids);
        expect(q('classroom-detail-project')).toHaveTextContent('Show on the full screen');
        // 同じ画面を開くボタンは 1 つ。
        expect(q('classroom-detail-expand-code')).toBeNull();
    });

    test('［説明］の［課題を保存］も、この行にある', () => {
        renderDetail({
            assignmentEditor: { editorPages: [{ text: 'a' }], onSave: jest.fn() },
            detailEntry: { tab: 'description', seq: 1 },
        });
        expect(q('classroom-close-row')).toContainElement(q('classroom-assignment-save'));
    });

    test('離れる前に聞いているあいだも、課題名は残る', () => {
        renderDetail({ discardQuestion: { id: 1, onCancel: jest.fn(), onDiscard: jest.fn() } });
        expect(q('classroom-detail-assignment-name')).toBeInTheDocument();
        expect(q('classroom-close-row-discard')).toBeInTheDocument();
    });
});

describe('課題名（D10）', () => {
    const name = () => q('classroom-detail-assignment-name');
    const type = (value) => {
        act(() => name().focus());
        fireEvent.change(name(), { target: { value } });
    };

    test('欄を離れると、前後の空白を除いて保存する', async () => {
        const { props } = renderDetail();
        type(' 課題2 ');
        act(() => name().blur());
        await flush();
        expect(props.onUpdateAssignmentName).toHaveBeenCalledTimes(1);
        expect(props.onUpdateAssignmentName).toHaveBeenCalledWith('課題2');
        expect(name()).toHaveValue('課題2');
    });

    test('Enter で 1 回だけ保存する', async () => {
        const { props } = renderDetail();
        type('課題2');
        fireEvent.keyDown(name(), { key: 'Enter' });
        await flush();
        expect(props.onUpdateAssignmentName).toHaveBeenCalledTimes(1);
    });

    test('Esc で元に戻り、保存しない。画面は閉じない', async () => {
        const { props } = renderDetail();
        type('課題2');
        pressEscape(fireEvent);
        expect(name()).toHaveValue('課題1');
        act(() => name().blur());
        await flush();
        expect(props.onUpdateAssignmentName).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    test.each(['', '   '])('空・空白だけ（%p）なら、元の名前に戻す', async (value) => {
        const { props } = renderDetail();
        type(value);
        act(() => name().blur());
        await flush();
        expect(name()).toHaveValue('課題1');
        expect(props.onUpdateAssignmentName).not.toHaveBeenCalled();
    });

    test('保存に失敗したら、打った字を残して知らせる。もう一度離れると、また保存する', async () => {
        const onUpdateAssignmentName = jest.fn(() => Promise.resolve(false));
        renderDetail({ onUpdateAssignmentName });
        type('課題2');
        act(() => name().blur());
        await flush();
        expect(name()).toHaveValue('課題2');
        expect(q('classroom-detail-assignment-name-save-error')).toBeInTheDocument();
        act(() => name().focus());
        act(() => name().blur());
        await flush();
        expect(onUpdateAssignmentName).toHaveBeenCalledTimes(2);
    });

    test('直している途中でタブを移ると、打った名前で 1 回だけ保存する', async () => {
        const { props } = renderDetail();
        type('課題2');
        fireEvent.click(q('classroom-tab-description'));
        act(() => name().blur());
        await flush();
        expect(props.onUpdateAssignmentName).toHaveBeenCalledTimes(1);
        expect(props.onUpdateAssignmentName).toHaveBeenCalledWith('課題2');
    });

    test('直している途中でほかの課題に替わると、前の課題に保存し、新しい課題の名前を出す', async () => {
        const { props, update } = renderDetail();
        type('課題2');
        const nextHandler = jest.fn(() => Promise.resolve(true));
        update({
            selectedClassroom: classroom({ classroomId: 'c2', assignmentName: '別の課題' }),
            onUpdateAssignmentName: nextHandler,
        });
        await flush();
        expect(props.onUpdateAssignmentName).toHaveBeenCalledWith('課題2');
        expect(nextHandler).not.toHaveBeenCalled();
        expect(name()).toHaveValue('別の課題');
    });

    test('直している途中で画面がなくなっても、打った名前で保存する', () => {
        const { props, unmount } = renderDetail();
        type('課題2');
        unmount();
        expect(props.onUpdateAssignmentName).toHaveBeenCalledTimes(1);
        expect(props.onUpdateAssignmentName).toHaveBeenCalledWith('課題2');
    });
});

describe('下の 1 段（C2・D11・D18）', () => {
    test('何も無ければ、段ごと出さない', () => {
        renderDetail({ selectedClassroom: classroom({ expiresAt: inDays(60) }) });
        expect(q('classroom-detail-notices')).toBeNull();
    });

    test('4 種類は、保存期限 → 配信の失敗 → ［課題を配信］ → おすすめ の順', () => {
        renderDetail(everyNotice());
        expect(shownNotices()).toEqual(['retention', 'postProblem', 'post', 'share']);
        NOTICE_IDS.forEach((id) => expect(q('classroom-detail-notices-row')).toContainElement(q(id)));
        expect(q('classroom-detail-notices-more')).toBeNull();
    });

    test('どのタブでも同じ', () => {
        renderDetail(everyNotice());
        fireEvent.click(q('classroom-tab-description'));
        expect(shownNotices()).toEqual(['retention', 'postProblem', 'post', 'share']);
    });

    test('Google Classroom と連携していないクラスでは［課題を配信］を出さない', () => {
        renderDetail({ ...everyNotice(), group: { groupId: 'g1', todayAssignmentId: 'c1' } });
        expect(q('classroom-post-assignment')).toBeNull();
        expect(shownNotices()).toEqual(['retention', 'share']);
    });

    test('配信ずみなら［課題を配信］を出さない', () => {
        renderDetail({
            selectedClassroom: classroom({ googleClassroomAlternateLink: 'https://classroom.google.com/x' }),
            group: linkedGroup(),
        });
        expect(q('classroom-detail-notices')).toBeNull();
    });

    test.each(['unknown', 'stale'])('配信の途中で困ったこと（%s）も、この段に出る', (status) => {
        renderDetail({
            group: linkedGroup({ todayAssignmentId: 'c1' }),
            today: today({ posts: { c1: { status } } }),
        });
        expect(shownNotices()).toEqual(['postProblem', 'post']);
    });

    test('配信の返事を待つあいだは、「まだ配信していません」も［課題を配信］も出さない', () => {
        renderDetail({
            group: linkedGroup({ todayAssignmentId: 'c1' }),
            today: today({ posts: { c1: { status: 'posting' } } }),
        });
        expect(q('classroom-detail-notices')).toBeNull();
    });

    test('配信ずみで、開くリンクだけが無い課題にも「まだ配信していません」と出さない', () => {
        renderDetail({
            selectedClassroom: classroom({ googleClassroomCourseWorkId: 'w1', googlePostedAt: inDays(-1) }),
            group: linkedGroup(),
        });
        expect(q('classroom-detail-notices')).toBeNull();
    });

    describe('幅が足りないとき', () => {
        let original;
        let rowWidth;
        beforeEach(() => {
            rowWidth = 700;
            original = Element.prototype.getBoundingClientRect;
            Element.prototype.getBoundingClientRect = function () {
                if (this.dataset && this.dataset.testid === 'classroom-detail-notices-row')
                    return { width: rowWidth };
                if (this.dataset && this.dataset.notice) return { width: 250 };
                return original.call(this);
            };
        });
        afterEach(() => {
            Element.prototype.getBoundingClientRect = original;
        });

        test('入るだけ出し、残りを「ほか N 件」にまとめ、押すと残りが見える', () => {
            renderDetail(everyNotice());
            expect(shownNotices()).toEqual(['retention', 'postProblem']);
            const more = q('classroom-detail-notices-more');
            expect(more).toHaveTextContent('2 more');
            expect(more).toHaveAttribute('aria-expanded', 'false');
            expect(q('classroom-post-assignment')).toBeNull();
            fireEvent.click(more);
            const panel = q('classroom-detail-notices-panel');
            expect(panel).toContainElement(q('classroom-post-assignment'));
            expect(panel).toContainElement(q('classroom-share-suggestion-open'));
        });

        test('1 つしか入らなければ「ほか 3 件」。Esc で残りを閉じ、フォーカスがボタンへ戻る', () => {
            rowWidth = 300;
            renderDetail(everyNotice());
            const more = q('classroom-detail-notices-more');
            expect(more).toHaveTextContent('3 more');
            fireEvent.click(more);
            pressEscape(fireEvent);
            expect(q('classroom-detail-notices-panel')).toBeNull();
            expect(more).toHaveFocus();
        });
    });
});

describe('⋮ の中', () => {
    const menu = () => q('classroom-detail-more-menu-list');

    test('ふだんの保存期限・授業日・今日の課題・コピー・ダウンロード・アーカイブが入る', () => {
        renderDetail({
            selectedClassroom: classroom({ expiresAt: inDays(60), lessonDateUndecided: true }),
            group: linkedGroup(),
            today: today(),
            onUpdateAssignmentMeta: jest.fn(),
        });
        expect(q('classroom-detail-expires-at')).toBeNull();
        openMenu();
        [
            'classroom-detail-lesson-date-today',
            'classroom-detail-lesson-date-input',
            'classroom-detail-make-today',
            'classroom-detail-copy-link',
            'classroom-detail-copy-code',
            'classroom-detail-expires-at',
            'classroom-download-all',
            'classroom-delete-classroom',
        ].forEach((id) => expect(menu()).toContainElement(q(id)));
    });

    test('保存期限が下の段に出ているときは、⋮ の中に 2 重に出さない', () => {
        renderDetail({ selectedClassroom: classroom({ expiresAt: inDays(3) }) });
        openMenu();
        expect(document.querySelectorAll('[data-testid="classroom-detail-expires-at"]')).toHaveLength(1);
        expect(menu()).not.toContainElement(q('classroom-detail-expires-at'));
    });

    test('招待リンクをコピーすると、⋮ を開いたまま「コピーしました」と出る', async () => {
        const { props } = renderDetail();
        openMenu();
        fireEvent.click(q('classroom-detail-copy-link'));
        await flush();
        expect(props.onCopyInviteLink).toHaveBeenCalledWith(props.selectedClassroom);
        expect(q('classroom-detail-copy-link')).toHaveTextContent('Copied');
    });

    test('参加コードをコピーする', async () => {
        const writeText = jest.fn(() => Promise.resolve());
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        try {
            renderDetail();
            openMenu();
            fireEvent.click(q('classroom-detail-copy-code'));
            await flush();
            expect(writeText).toHaveBeenCalledWith('abcdef');
            expect(q('classroom-detail-copy-code')).toHaveTextContent('Copied');
        } finally {
            delete navigator.clipboard;
        }
    });

    test.each([
        ['招待リンク', 'classroom-detail-copy-link'],
        ['参加コード', 'classroom-detail-copy-code'],
    ])('%sをコピーできなかったら、「コピーしました」と出さずに知らせる', async (_, testId) => {
        // この環境には navigator.clipboard が無いので、参加コードのコピーは失敗する。
        renderDetail({ onCopyInviteLink: jest.fn(() => Promise.resolve(false)) });
        openMenu();
        fireEvent.click(q(testId));
        await flush();
        expect(q(testId)).toHaveTextContent("Couldn't copy");
        expect(q(testId)).not.toHaveTextContent('Copied');
    });

    test.each([
        ['posting', 'classroom-today-post-posting'],
        ['posted', 'classroom-today-post-posted'],
    ])('配信の様子（%s）は ⋮ の中で分かる。下の段には出さない', (status, testId) => {
        renderDetail({
            group: linkedGroup({ todayAssignmentId: 'c1' }),
            today: today({ posts: { c1: { status } } }),
        });
        expect(q(testId)).toBeNull();
        openMenu();
        expect(menu()).toContainElement(q(testId));
    });

    test('ダウンロードの進み具合とアーカイブの確かめは、⋮ が閉じても見える', () => {
        Element.prototype.scrollIntoView = jest.fn();
        renderDetail({ downloadProgress: { current: 1, total: 4 } });
        expect(q('classroom-download-progress')).toHaveTextContent('1/4');
        openMenu();
        fireEvent.click(q('classroom-delete-classroom'));
        expect(menu()).toBeNull();
        expect(q('classroom-delete-confirm')).toBeInTheDocument();
    });
});
