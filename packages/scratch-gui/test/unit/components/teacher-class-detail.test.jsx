/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherClassDetail from '../../../src/components/classroom-modal/teacher-class-detail.jsx';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

// The projector screen reads the mesh (#5765): nobody is on it here.
jest.mock('../../../src/lib/classroom-mesh-nodes.js', () => ({ fetchConnectedNodes: () => Promise.resolve([]) }));

const classroom = (over = {}) => ({
    classroomId: 'c1',
    className: '2年1組',
    assignmentName: '課題1',
    joinCode: 'ABCDEF',
    studentCount: 3,
    googleClassroomCourseId: null,
    googleClassroomAlternateLink: null,
    ...over,
});

const defaultProps = () => ({
    selectedClassroom: classroom(),
    members: [],
    isLoading: false,
    onBack: jest.fn(),
    onSelectMember: jest.fn(),
    onDeleteMember: jest.fn(),
    onDeleteClassroom: jest.fn(),
    onOpenSubmission: jest.fn(),
    onRefresh: jest.fn(),
    onReturnSubmission: jest.fn(),
    onDownloadAll: jest.fn(),
    onCopyInviteLink: jest.fn(),
    onShowPostAssignment: jest.fn(),
    onUpdateAssignmentName: jest.fn(),
});

// E2 (#1303): the rarely changed settings sit in the folded「詳しい設定」.
const openAdvanced = () =>
    fireEvent.click(document.querySelector('[data-testid="classroom-assignment-advanced-toggle"]'));

const renderDetail = (props) =>
    render(
        <IntlProvider locale="en">
            <TeacherClassDetail {...defaultProps()} {...props} />
        </IntlProvider>,
    );

// Inside the teacher's class management, where Escape closes the innermost open part (#3484).
const renderDetailInTeacher = (props) =>
    render(
        <IntlProvider locale="en">
            <TeacherEscapeScope>
                <TeacherClassDetail {...defaultProps()} {...props} />
            </TeacherEscapeScope>
        </IntlProvider>,
    );

// What is not needed right now is in ⋮ (#6320).
const openMenu = () => fireEvent.click(document.querySelector('[data-testid="classroom-detail-more-menu"]'));

describe('TeacherClassDetail — Google Classroom post button', () => {
    test('should show the post button when only the class (group) is linked to Google Classroom', () => {
        // Post-refactor: the assignment itself has no courseId; the link lives on the group.
        renderDetail({
            selectedClassroom: classroom({ googleClassroomCourseId: null }),
            group: { groupId: 'g1', googleClassroomCourseId: 'course-123' },
        });
        expect(document.querySelector('[data-testid="classroom-post-assignment"]')).toBeInTheDocument();
    });

    test('should show the post button when the assignment itself has a courseId', () => {
        renderDetail({
            selectedClassroom: classroom({ googleClassroomCourseId: 'course-123' }),
            group: { groupId: 'g1', googleClassroomCourseId: null },
        });
        expect(document.querySelector('[data-testid="classroom-post-assignment"]')).toBeInTheDocument();
    });

    test('should hide the post button when neither the class nor the assignment is linked', () => {
        renderDetail({
            selectedClassroom: classroom({ googleClassroomCourseId: null }),
            group: { groupId: 'g1', googleClassroomCourseId: null },
        });
        expect(document.querySelector('[data-testid="classroom-post-assignment"]')).not.toBeInTheDocument();
    });

    test('should show the view-assignment link (not the post button) once this assignment was posted', () => {
        renderDetail({
            selectedClassroom: classroom({
                googleClassroomCourseId: null,
                googleClassroomAlternateLink: 'https://classroom.google.com/c/x/a/y',
            }),
            group: { groupId: 'g1', googleClassroomCourseId: 'course-123' },
        });
        openMenu();
        expect(document.querySelector('[data-testid="classroom-view-assignment"]')).toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-post-assignment"]')).not.toBeInTheDocument();
        // It opens a new tab, so it carries the external link icon (#3000).
        expect(
            document.querySelector('[data-testid="classroom-view-assignment"] [data-testid="external-link-icon"]'),
        ).toBeInTheDocument();
    });
});

// Sharing posts course work with the pressing teacher's own Google account, so
// a class co-teacher who is not a teacher of the linked course cannot share —
// and one on a personal Google account never can. Blocked by default, with a
// check the genuine Google Classroom co-teacher can run themselves.
describe('TeacherClassDetail — Google Classroom share gate (issue #1184)', () => {
    const linkedProps = (googleCourseAccess, groupOver = {}) => ({
        selectedClassroom: classroom({ googleClassroomCourseId: null }),
        group: { groupId: 'g1', googleClassroomCourseId: 'course-123', ...groupOver },
        googleCourseAccess: googleCourseAccess && { groupId: 'g1', ...googleCourseAccess },
        onVerifyGoogleCourseAccess: jest.fn(),
    });
    const postButton = () => document.querySelector('[data-testid="classroom-post-assignment"]');
    const blockedNote = () => document.querySelector('[data-testid="classroom-post-assignment-blocked"]');
    const verifyButton = () => document.querySelector('[data-testid="classroom-post-assignment-verify"]');

    // The teacher in the bug report had never granted Google access, so the
    // probe could not run at all: this is the state they open the class in.
    test('disables the share button from the start for a teacher who did not link the course', () => {
        renderDetail(linkedProps(null, { googleClassroomLinkedByEmail: 'owner@example.com' }));
        expect(postButton()).toBeDisabled();
        expect(blockedNote()).toBeInTheDocument();
        expect(blockedNote().textContent).toContain('owner@example.com');
        expect(verifyButton()).toBeInTheDocument();
    });

    test('keeps it disabled when the silent check could not tell', () => {
        renderDetail(linkedProps({ status: 'unknown', linkedByEmail: 'owner@example.com' }));
        expect(postButton()).toBeDisabled();
        expect(verifyButton()).toBeInTheDocument();
    });

    test('stays generic rather than guessing when the linking teacher is unknown', () => {
        renderDetail(linkedProps({ status: 'notTeacher', linkedByEmail: null }));
        expect(postButton()).toBeDisabled();
        expect(blockedNote().textContent).toContain('another teacher');
    });

    test('keeps the share button usable for the teacher who linked the course', () => {
        renderDetail(linkedProps(null, { googleClassroomLinkedByMe: true }));
        expect(postButton()).not.toBeDisabled();
        expect(blockedNote()).not.toBeInTheDocument();
    });

    test('keeps the share button usable for a proven teacher of the course', () => {
        renderDetail(linkedProps({ status: 'teacher', linkedByEmail: 'owner@example.com' }));
        expect(postButton()).not.toBeDisabled();
        expect(blockedNote()).not.toBeInTheDocument();
    });

    test('the check asks the container to verify this class', () => {
        const props = linkedProps(null);
        renderDetail(props);
        fireEvent.click(verifyButton());
        expect(props.onVerifyGoogleCourseAccess).toHaveBeenCalledWith(props.group);
    });

    // A check that came back negative must read as a result, and must not
    // offer the same popup again — Google's answer will not change.
    test('reports a failed check in place and stops offering it', () => {
        renderDetail(linkedProps({ status: 'notTeacher', linkedByEmail: 'owner@example.com', verifyFailed: true }));
        expect(blockedNote().textContent).toContain('could not confirm');
        expect(blockedNote().textContent).toContain('owner@example.com');
        expect(verifyButton()).not.toBeInTheDocument();
    });

    // Consent dismissed / Google unreachable: still blocked, still retryable,
    // and reported here rather than in an error banner.
    test('keeps the check available when it failed without an answer', () => {
        renderDetail(linkedProps({ status: 'unknown', linkedByEmail: null, verifyFailed: true }));
        expect(blockedNote().textContent).toContain('could not confirm');
        expect(verifyButton()).toBeInTheDocument();
    });

    test('shows the check as running while it is in flight', () => {
        renderDetail({ ...linkedProps(null), isVerifyingGoogleCourseAccess: true });
        expect(verifyButton()).toBeDisabled();
        expect(verifyButton().textContent).toContain('Checking');
    });

    test('falls back to the class attribution when the probe carries no email', () => {
        renderDetail(
            linkedProps(
                { status: 'notTeacher', linkedByEmail: null },
                {
                    googleClassroomLinkedByEmail: 'linker@example.com',
                },
            ),
        );
        expect(blockedNote().textContent).toContain('linker@example.com');
    });

    // The probe is async, so switching classes leaves the previous class's
    // verdict in state until the new answer lands (and answers can arrive out
    // of order). It must not decide anything about a class it was not about —
    // including lifting the block.
    test('ignores a verdict that was about a different class', () => {
        renderDetail({
            selectedClassroom: classroom({ googleClassroomCourseId: null }),
            group: { groupId: 'gB', googleClassroomCourseId: 'course-B' },
            googleCourseAccess: { groupId: 'gA', status: 'teacher', linkedByEmail: 'a@example.com' },
        });
        expect(postButton()).toBeDisabled();
    });

    // Pre-v2 classes link Google Classroom on the assignment with nobody
    // recorded as the linker, so the default block would lock out the owner.
    test('keeps the old proof-only rule when only the assignment is linked', () => {
        renderDetail({
            selectedClassroom: classroom({ googleClassroomCourseId: 'course-123' }),
            group: { groupId: 'g1', googleClassroomCourseId: null },
        });
        expect(postButton()).not.toBeDisabled();
        expect(blockedNote()).not.toBeInTheDocument();
    });

    // Once the assignment is posted the share button becomes an "open it"
    // link, so "ask someone to share it" would be telling the teacher to
    // redo something that is already done.
    test('does not explain how to share an assignment that is already shared', () => {
        renderDetail({
            selectedClassroom: classroom({
                googleClassroomAlternateLink: 'https://classroom.google.com/c/x/a/y',
            }),
            group: { groupId: 'g1', googleClassroomCourseId: 'course-123' },
            googleCourseAccess: { groupId: 'g1', status: 'notTeacher', linkedByEmail: 'owner@example.com' },
        });
        openMenu();
        expect(document.querySelector('[data-testid="classroom-view-assignment"]')).toBeInTheDocument();
        expect(blockedNote()).not.toBeInTheDocument();
    });
});

describe('TeacherClassDetail — retention banner (issue #1052)', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const inDays = (days) => new Date(Date.now() + days * DAY).toISOString();
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('shows only the grey deadline while more than 7 days are left (R4)', () => {
        renderDetail({ selectedClassroom: classroom({ expiresAt: inDays(20) }) });
        openMenu();
        expect(byTestId('classroom-retention-banner')).not.toBeInTheDocument();
        expect(byTestId('classroom-detail-expires-at').textContent).toContain('Kept until');
    });

    test('shows the red alert and a download button within 7 days of deletion', () => {
        const onDownloadAll = jest.fn();
        renderDetail({ selectedClassroom: classroom({ expiresAt: inDays(5) }), onDownloadAll });
        const alert = byTestId('classroom-retention-banner');
        expect(alert).toBeInTheDocument();
        expect(alert.textContent).toContain('deleted automatically');
        fireEvent.click(byTestId('classroom-retention-banner-download'));
        expect(onDownloadAll).toHaveBeenCalled();
    });

    test('marks a near deadline as data-expiry="near" with the red ⚠ (#4059)', () => {
        renderDetail({ selectedClassroom: classroom({ expiresAt: inDays(5) }) });
        const line = byTestId('classroom-detail-expires-at');
        expect(line.getAttribute('data-expiry')).toBe('near');
        expect(byTestId('classroom-retention-banner').textContent).toContain('⚠');
    });

    test('an expired assignment shows a grey past-tense line with an hourglass, not the red ⚠ (#4059)', () => {
        const onDownloadAll = jest.fn();
        const expiresAt = new Date(Date.now() - 2 * DAY).toISOString();
        renderDetail({ selectedClassroom: classroom({ expiresAt }), onDownloadAll });
        const line = byTestId('classroom-detail-expires-at');
        expect(line.getAttribute('data-expiry')).toBe('expired');
        const banner = byTestId('classroom-retention-banner');
        expect(banner.textContent).not.toContain('⚠');
        expect(banner.textContent).not.toContain('Once the deadline passes');
        expect(banner.textContent).toContain('Past retention date');
        expect(banner.querySelector('[data-icon="hourglass"]')).toBeInTheDocument();
        // The future-tense "Kept until {date}" is not shown next to a passed date.
        expect(line.textContent).not.toContain('Kept until');
        // The submissions can still be read until the TTL removes them, so download stays.
        fireEvent.click(byTestId('classroom-retention-banner-download'));
        expect(onDownloadAll).toHaveBeenCalled();
    });

    test.each([
        ['near', 5],
        ['expired', -2],
    ])('the mark and the text of the %s line wrap together, apart from the button (#6047)', (kind, days) => {
        renderDetail({ selectedClassroom: classroom({ expiresAt: inDays(days) }) });
        expect(byTestId('classroom-detail-expires-at').getAttribute('data-expiry')).toBe(kind);
        const [lead, hint, button] = byTestId('classroom-retention-banner').children;
        expect(lead.children).toHaveLength(2);
        expect(lead.children[1].textContent).toContain('deleted automatically');
        expect(hint.textContent).toBe('Download them to keep a copy.');
        expect(button).toBe(byTestId('classroom-retention-banner-download'));
    });

    test('formats the deadline with the intl locale, not the browser locale (#4059)', () => {
        const expiresAt = '2027-03-05T12:00:00.000Z';
        render(
            <IntlProvider locale="ja">
                <TeacherClassDetail {...defaultProps()} selectedClassroom={classroom({ expiresAt })} />
            </IntlProvider>,
        );
        openMenu();
        expect(byTestId('classroom-detail-expires-at').textContent).toContain('2027/3/5');
    });

    test('the en deadline reads "Kept until {date}" without a colon, like the board (#4362)', () => {
        const expiresAt = '2027-03-05T12:00:00.000Z';
        renderDetail({ selectedClassroom: classroom({ expiresAt }) });
        openMenu();
        const line = byTestId('classroom-detail-expires-at');
        expect(line.textContent).toContain('Kept until 3/5/2027');
        expect(line.textContent).not.toContain('Kept until:');
    });

    test('共有推奨バナー (#1106): フラグ + 中身ありのときだけ出て CTA が動く', () => {
        const onOpenShareSuggestion = jest.fn();
        const { unmount } = renderDetail({
            selectedClassroom: classroom({ recommendedForSharing: true, hasAssignment: true }),
            onOpenShareSuggestion,
        });
        expect(byTestId('classroom-share-suggestion-banner')).toBeInTheDocument();
        fireEvent.click(byTestId('classroom-share-suggestion-open'));
        expect(onOpenShareSuggestion).toHaveBeenCalled();
        unmount();

        // フラグ無しでは出ない。
        const second = renderDetail({
            selectedClassroom: classroom({ hasAssignment: true }),
            onOpenShareSuggestion,
        });
        expect(byTestId('classroom-share-suggestion-banner')).not.toBeInTheDocument();
        second.unmount();

        // 中身の無い課題では出ない（共有 API が拒否する行き止まりを防ぐ。
        // 推奨後に先生が説明を空にしたケースを含む）。
        renderDetail({
            selectedClassroom: classroom({ recommendedForSharing: true, hasAssignment: false }),
            onOpenShareSuggestion,
        });
        expect(byTestId('classroom-share-suggestion-banner')).not.toBeInTheDocument();
    });
});

describe('TeacherClassDetail — member grid status icons (#1196)', () => {
    const recent = () => new Date(Date.now() - 60 * 1000).toISOString();
    const old = () => new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

    const cellStatuses = (seat) =>
        Array.from(document.querySelectorAll(`[data-testid="classroom-member-seat-0${seat}"] [role="img"]`)).map(
            (el) => el.dataset.status,
        );

    test('shows presence + submission icons per seat and a leave-request icon', () => {
        renderDetail({
            selectedClassroom: classroom({ studentCount: 3 }),
            members: [
                { memberId: 'seat-01', lastActiveAt: recent(), hasSubmission: true, submissionStatus: 'submitted' },
                { memberId: 'seat-02', lastActiveAt: old(), hasSubmission: true, submissionStatus: 'returned' },
            ],
            kickRequestsBySeat: { 2: [{ requestId: 'r1' }] },
        });
        fireEvent.click(document.querySelector('[data-testid="classroom-tab-members"]'));
        expect(cellStatuses(1)).toEqual(['seated', 'submitted']);
        expect(cellStatuses(2)).toEqual(['notSeated', 'returned', 'kickRequested']);
        expect(cellStatuses(3)).toEqual(['notJoined']);
        expect(document.querySelector('[data-testid="classroom-seat-kick-request-2"]')).toBeInTheDocument();
    });

    test('renders the icon legend', () => {
        renderDetail({ members: [] });
        fireEvent.click(document.querySelector('[data-testid="classroom-tab-members"]'));
        const legend = document.querySelector('[data-testid="classroom-status-legend"]');
        expect(legend).toBeInTheDocument();
        expect(legend.querySelectorAll('[role="img"]')).toHaveLength(7);
    });
});

describe('TeacherClassDetail — entry tab (teacher review on #1199)', () => {
    // CSS modules are mocked out, so the visible tab is observed through the
    // tab reported to the container (it drives the members polling).
    test('opens on the members tab by default', () => {
        const onDetailTabChange = jest.fn();
        renderDetail({ onDetailTabChange });
        expect(onDetailTabChange).toHaveBeenLastCalledWith('members');
    });

    test('opens on the description tab when asked (just-created assignment)', () => {
        const onDetailTabChange = jest.fn();
        renderDetail({ onDetailTabChange, detailEntry: { tab: 'description', seq: 1 } });
        expect(onDetailTabChange).toHaveBeenLastCalledWith('description');
    });

    test('the tabs are role="tab" and only the shown one is aria-selected (#1922)', () => {
        renderDetail({});
        const tab = (name) => document.querySelector(`[data-testid="classroom-tab-${name}"]`);
        expect(tab('description')).toHaveAttribute('role', 'tab');
        expect(tab('members')).toHaveAttribute('role', 'tab');
        expect(tab('members')).toHaveAttribute('aria-selected', 'true');
        expect(tab('description')).toHaveAttribute('aria-selected', 'false');
        fireEvent.click(tab('description'));
        expect(tab('description')).toHaveAttribute('aria-selected', 'true');
        expect(tab('members')).toHaveAttribute('aria-selected', 'false');
    });

    test('reopening the assignment on screen resets the tab', () => {
        const onDetailTabChange = jest.fn();
        const props = { ...defaultProps(), onDetailTabChange, detailEntry: { tab: 'description', seq: 1 } };
        const { rerender } = render(
            <IntlProvider locale="en">
                <TeacherClassDetail {...props} />
            </IntlProvider>,
        );
        expect(onDetailTabChange).toHaveBeenLastCalledWith('description');
        rerender(
            <IntlProvider locale="en">
                <TeacherClassDetail {...props} detailEntry={{ tab: 'members', seq: 2 }} />
            </IntlProvider>,
        );
        expect(onDetailTabChange).toHaveBeenLastCalledWith('members');
    });
});

describe('TeacherClassDetail — 作品を開いて戻ったとき (#1990)', () => {
    const tab = (name) => document.querySelector(`[data-testid="classroom-tab-${name}"]`);

    test('置き直されたら、container が覚えているタブ（currentTab）で開き、入口のタブに戻さない', () => {
        const onDetailTabChange = jest.fn();
        renderDetail({ onDetailTabChange, currentTab: 'description', detailEntry: { tab: 'members', seq: 3 } });
        expect(tab('description')).toHaveAttribute('aria-selected', 'true');
        expect(onDetailTabChange).not.toHaveBeenCalled();
    });

    test('置き直したあとで別の課題を開いたら、入口のタブにする', () => {
        const onDetailTabChange = jest.fn();
        const props = {
            ...defaultProps(),
            onDetailTabChange,
            currentTab: 'description',
            detailEntry: { tab: 'members', seq: 3 },
        };
        const { rerender } = render(
            <IntlProvider locale="en">
                <TeacherClassDetail {...props} />
            </IntlProvider>,
        );
        rerender(
            <IntlProvider locale="en">
                <TeacherClassDetail {...props} detailEntry={{ tab: 'members', seq: 4 }} />
            </IntlProvider>,
        );
        expect(onDetailTabChange).toHaveBeenLastCalledWith('members');
        expect(tab('members')).toHaveAttribute('aria-selected', 'true');
    });
});

describe('TeacherClassDetail — 前回の提出物から始めさせる (#1202 → #1825 で廃止)', () => {
    const editor = (over = {}) => ({
        editorPages: [{ text: '続きを作ろう' }],
        starterMode: 'keep',
        starterSource: null,
        hasExistingStarter: true,
        isSaving: false,
        onAddPage: jest.fn(),
        onAttachPageImage: jest.fn(),
        onChangePageText: jest.fn(),
        onMovePage: jest.fn(),
        onRemovePage: jest.fn(),
        onRemovePageImage: jest.fn(),
        onRemoveStarter: jest.fn(),
        onSave: jest.fn(),
        onUseCurrentProject: jest.fn(),
        onUseFile: jest.fn(),
        ...over,
    });
    const renderDescription = (over) =>
        renderDetail({ assignmentEditor: editor(over), detailEntry: { tab: 'description', seq: 1 } });
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('「前回の提出物から始めさせる」の設定は出さない（#1825 で廃止）', () => {
        renderDescription({ startFromPrevious: true, onChangePeerView: jest.fn() });
        openAdvanced();
        expect(byTestId('classroom-assignment-start-from-previous')).not.toBeInTheDocument();
        expect(byTestId('classroom-assignment-advanced-summary-previous')).not.toBeInTheDocument();
        // 保存済みの値が ON でもプレビューはスターターで始まると出す
        expect(byTestId('classroom-description-preview-start')).toHaveTextContent(
            'start from the starter with a button',
        );
    });

    test('プレビューはスターター (無ければいまの作品) で始まると出す', () => {
        renderDescription();
        expect(byTestId('classroom-description-preview-start')).toHaveTextContent(
            'start from the starter with a button',
        );
        document.body.innerHTML = '';
        renderDescription({ starterMode: 'none' });
        expect(byTestId('classroom-description-preview-start')).toHaveTextContent('start with the open project');
    });
});

describe('TeacherClassDetail — 他者参照 (#1208)', () => {
    const editor = (over = {}) => ({
        editorPages: [{ text: 'みんなの作品を見よう' }],
        starterMode: 'none',
        starterSource: null,
        hasExistingStarter: false,
        isSaving: false,
        peerView: 'none',
        onAddPage: jest.fn(),
        onAttachPageImage: jest.fn(),
        onChangePageText: jest.fn(),
        onChangePeerView: jest.fn(),
        onMovePage: jest.fn(),
        onRemovePage: jest.fn(),
        onRemovePageImage: jest.fn(),
        onRemoveStarter: jest.fn(),
        onSave: jest.fn(),
        onUseCurrentProject: jest.fn(),
        onUseFile: jest.fn(),
        ...over,
    });
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('説明タブに 3 択の設定 (既定「しない」) を出し、変更を伝える', () => {
        const onChangePeerView = jest.fn();
        renderDetail({
            assignmentEditor: editor({ onChangePeerView }),
            detailEntry: { tab: 'description', seq: 1 },
        });
        openAdvanced();
        const select = byTestId('classroom-assignment-peer-view');
        expect(select).toHaveValue('none');
        expect(Array.from(select.options).map((o) => o.value)).toEqual(['none', 'always', 'afterSubmit']);
        fireEvent.change(select, { target: { value: 'afterSubmit' } });
        expect(onChangePeerView).toHaveBeenCalledWith('afterSubmit');
    });

    test('保存済みの値を選択状態にする', () => {
        renderDetail({
            assignmentEditor: editor({ peerView: 'always' }),
            detailEntry: { tab: 'description', seq: 1 },
        });
        openAdvanced();
        expect(byTestId('classroom-assignment-peer-view')).toHaveValue('always');
    });
});

describe('TeacherClassDetail — メッシュのグループの人数 (#1257)', () => {
    const editor = (over = {}) => ({
        editorPages: [{ text: 'みんなの作品を見よう' }],
        starterMode: 'none',
        starterSource: null,
        hasExistingStarter: false,
        isSaving: false,
        peerView: 'none',
        meshGroupLimit: 0,
        onChangeMeshGroupLimit: jest.fn(),
        onAddPage: jest.fn(),
        onAttachPageImage: jest.fn(),
        onChangePageText: jest.fn(),
        onChangePeerView: jest.fn(),
        onMovePage: jest.fn(),
        onRemovePage: jest.fn(),
        onRemovePageImage: jest.fn(),
        onRemoveStarter: jest.fn(),
        onSave: jest.fn(),
        onUseCurrentProject: jest.fn(),
        onUseFile: jest.fn(),
        ...over,
    });
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('この機能より前の課題 (0) は「制限なし」と表示し、変更を数値で伝える', () => {
        const onChangeMeshGroupLimit = jest.fn();
        renderDetail({
            assignmentEditor: editor({ onChangeMeshGroupLimit }),
            detailEntry: { tab: 'description', seq: 1 },
        });
        openAdvanced();
        const select = byTestId('classroom-assignment-mesh-group-limit');
        expect(select).toHaveValue('0');
        expect(Array.from(select.options).map((o) => o.value)).toEqual(['6', '0']);
        fireEvent.change(select, { target: { value: '6' } });
        expect(onChangeMeshGroupLimit).toHaveBeenCalledWith(6);
    });

    test('保存済みの「6人まで」を選択状態にする', () => {
        renderDetail({
            assignmentEditor: editor({ meshGroupLimit: 6 }),
            detailEntry: { tab: 'description', seq: 1 },
        });
        openAdvanced();
        expect(byTestId('classroom-assignment-mesh-group-limit')).toHaveValue('6');
    });
});

describe('TeacherClassDetail — 1 画面に収める (#1303)', () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
    const editor = (over = {}) => ({
        editorPages: [{ text: 'ねこを動かそう' }],
        starterMode: 'none',
        starterSource: null,
        hasExistingStarter: false,
        isSaving: false,
        peerView: 'none',
        meshGroupLimit: 6,
        onAddPage: jest.fn(),
        onAttachPageImage: jest.fn(),
        onChangeMeshGroupLimit: jest.fn(),
        onChangePageText: jest.fn(),
        onChangePeerView: jest.fn(),
        onMovePage: jest.fn(),
        onRemovePage: jest.fn(),
        onRemovePageImage: jest.fn(),
        onRemoveStarter: jest.fn(),
        onSave: jest.fn(),
        onUseCurrentProject: jest.fn(),
        onUseFile: jest.fn(),
        ...over,
    });
    const renderDescription = (over) =>
        renderDetail({ assignmentEditor: editor(over), detailEntry: { tab: 'description', seq: 1 } });

    test('C9: タブの行の「その他」メニューの記号は ⋮ (#1925)', () => {
        renderDetail();
        expect(byTestId('classroom-detail-more-menu').textContent).toBe('⋮');
    });

    test('D1: 全作品ダウンロードとアーカイブは ⋮ の中にあり、タブの行には出さない', () => {
        const onDownloadAll = jest.fn();
        const onDeleteClassroom = jest.fn();
        // jsdom has no scrollIntoView (the confirm box scrolls into view).
        Element.prototype.scrollIntoView = jest.fn();
        renderDetail({ onDownloadAll, onDeleteClassroom });
        expect(byTestId('classroom-download-all')).not.toBeInTheDocument();
        expect(byTestId('classroom-delete-classroom')).not.toBeInTheDocument();

        fireEvent.click(byTestId('classroom-detail-more-menu'));
        fireEvent.click(byTestId('classroom-download-all'));
        expect(onDownloadAll).toHaveBeenCalled();

        fireEvent.click(byTestId('classroom-detail-more-menu'));
        fireEvent.click(byTestId('classroom-delete-classroom'));
        fireEvent.click(byTestId('classroom-delete-confirm'));
        expect(onDeleteClassroom).toHaveBeenCalledWith('c1');
    });

    test('アーカイブの確認で［キャンセル］を押すと、フォーカスが ⋮ へ戻る (#5482)', () => {
        Element.prototype.scrollIntoView = jest.fn();
        const onDeleteClassroom = jest.fn();
        renderDetail({ onDeleteClassroom });
        fireEvent.click(byTestId('classroom-detail-more-menu'));
        fireEvent.click(byTestId('classroom-delete-classroom'));
        byTestId('classroom-delete-cancel').focus();
        fireEvent.click(byTestId('classroom-delete-cancel'));
        expect(byTestId('classroom-delete-confirm')).not.toBeInTheDocument();
        expect(onDeleteClassroom).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(byTestId('classroom-detail-more-menu'));
    });

    test('アーカイブの確認は、伸びるアニメーションをしない外の枠を見せる (#3465)', () => {
        // The confirm box opens from scaleY(0.5): scrolling to the box itself right
        // after it appears stops half its height short, so its buttons stay under
        // the bottom of the frame at 1300x600. Scroll to the footer around it.
        const calls = [];
        const original = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = jest.fn(function (options) {
            calls.push({ el: this, options });
        });
        try {
            renderDescription();
            fireEvent.click(byTestId('classroom-detail-more-menu'));
            fireEvent.click(byTestId('classroom-delete-classroom'));
            const footer = byTestId('classroom-detail-footer');
            expect(footer).toBeInTheDocument();
            expect(footer).toContainElement(byTestId('classroom-delete-confirm'));
            expect(calls.map((c) => c.el)).toContain(footer);
            expect(calls.find((c) => c.el === footer).options).toEqual(expect.objectContaining({ block: 'end' }));
        } finally {
            Element.prototype.scrollIntoView = original;
        }
    });

    test('D1: ダウンロード中は「…」の横に進み具合を出す', () => {
        renderDetail({ downloadProgress: { current: 2, total: 5 } });
        expect(byTestId('classroom-download-progress').textContent).toBe('2/5');
    });

    test('D2/C6: 凡例の先頭に座席の色（空席・参加済み・提出済み ✓・返却済み ↩）を出す (#1926)', () => {
        renderDetail({ members: [] });
        const legend = byTestId('classroom-seat-color-legend');
        expect(legend).toBeInTheDocument();
        const kinds = Array.from(legend.querySelectorAll('[data-testid^="classroom-seat-color-legend-"]')).map((el) =>
            el.dataset.testid.replace('classroom-seat-color-legend-', ''),
        );
        expect(kinds).toEqual(['empty', 'joined', 'submitted', 'returned']);
        expect(byTestId('classroom-seat-color-legend-empty').textContent).toContain('Empty');
        expect(byTestId('classroom-seat-color-legend-joined').textContent).toContain('Joined');
        expect(byTestId('classroom-seat-color-legend-submitted').textContent).toContain('Submitted');
        expect(byTestId('classroom-seat-color-legend-submitted').textContent).toContain('✓');
        expect(byTestId('classroom-seat-color-legend-returned').textContent).toContain('Returned');
        expect(byTestId('classroom-seat-color-legend-returned').textContent).toContain('↩');
        // The seat colours come before the icon legend.
        const iconLegend = byTestId('classroom-status-legend');
        expect(legend.compareDocumentPosition(iconLegend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test('座席の色は空席・参加済み・提出済み・返却済みで分かれる (#1926)', () => {
        renderDetail({
            selectedClassroom: classroom({ studentCount: 4 }),
            members: [
                { memberId: 'seat-01' },
                { memberId: 'seat-02', hasSubmission: true, submissionStatus: 'submitted' },
                { memberId: 'seat-03', hasSubmission: true, submissionStatus: 'returned' },
                // 退室した席は空席として出す（状況のパネルと同じ判定）
                { memberId: 'seat-04', left: true, hasSubmission: true, submissionStatus: 'submitted' },
            ],
        });
        const color = (n) => byTestId(`classroom-member-seat-0${n}`).dataset.seatColor;
        expect([1, 2, 3, 4].map(color)).toEqual(['joined', 'submitted', 'returned', 'empty']);
    });

    test('D3: 課題名は 1 行の入力欄で、「名前を変える」は出さない (#1388)', () => {
        const onUpdateAssignmentName = jest.fn();
        renderDetail({ onUpdateAssignmentName });
        const input = byTestId('classroom-detail-assignment-name');
        expect(input.tagName).toBe('INPUT');
        expect(input).toHaveAttribute('type', 'text');
        expect(byTestId('classroom-detail-assignment-name-hint')).not.toBeInTheDocument();
        expect(document.body.textContent).not.toContain('Rename');

        fireEvent.change(input, { target: { value: '課題2' } });
        fireEvent.blur(input);
        expect(onUpdateAssignmentName).toHaveBeenCalledWith('課題2');
    });

    describe('#1388: 課題名の保存のしかたと保存結果', () => {
        afterEach(() => {
            jest.useRealTimers();
        });

        test('入力欄にカーソルがある間だけ、保存のしかたの案内を出す', () => {
            renderDetail();
            const input = byTestId('classroom-detail-assignment-name');
            expect(byTestId('classroom-detail-assignment-name-save-hint')).not.toBeInTheDocument();
            fireEvent.focus(input);
            expect(byTestId('classroom-detail-assignment-name-save-hint').textContent).toBe(
                'Press Enter or click outside the field to save',
            );
            fireEvent.blur(input);
            expect(byTestId('classroom-detail-assignment-name-save-hint')).not.toBeInTheDocument();
        });

        test('名前を変えて欄から離れると「保存しました」を 2 秒ほど出す', async () => {
            jest.useFakeTimers();
            const onUpdateAssignmentName = jest.fn(() => Promise.resolve(true));
            renderDetail({ onUpdateAssignmentName });
            const input = byTestId('classroom-detail-assignment-name');
            fireEvent.focus(input);
            fireEvent.change(input, { target: { value: '課題2' } });
            fireEvent.blur(input);
            await act(async () => {
                await Promise.resolve();
            });
            expect(byTestId('classroom-detail-assignment-name-saved').textContent).toBe('✓ Saved');
            expect(byTestId('classroom-detail-assignment-name-save-error')).not.toBeInTheDocument();
            act(() => {
                jest.advanceTimersByTime(2000);
            });
            expect(byTestId('classroom-detail-assignment-name-saved')).not.toBeInTheDocument();
        });

        test('Enter でも保存して「保存しました」を出す', async () => {
            const onUpdateAssignmentName = jest.fn(() => Promise.resolve(true));
            renderDetail({ onUpdateAssignmentName });
            const input = byTestId('classroom-detail-assignment-name');
            input.focus();
            fireEvent.change(input, { target: { value: '課題3' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            await act(async () => {
                await Promise.resolve();
            });
            expect(onUpdateAssignmentName).toHaveBeenCalledWith('課題3');
            expect(byTestId('classroom-detail-assignment-name-saved')).toBeInTheDocument();
        });

        test('保存に失敗したら赤で失敗を出し、「保存しました」は出さない', async () => {
            const onUpdateAssignmentName = jest.fn(() => Promise.resolve(false));
            renderDetail({ onUpdateAssignmentName });
            const input = byTestId('classroom-detail-assignment-name');
            fireEvent.change(input, { target: { value: '課題2' } });
            fireEvent.blur(input);
            await act(async () => {
                await Promise.resolve();
            });
            const err = byTestId('classroom-detail-assignment-name-save-error');
            expect(err.textContent).toBe("Couldn't save");
            expect(err).toHaveAttribute('role', 'alert');
            expect(byTestId('classroom-detail-assignment-name-saved')).not.toBeInTheDocument();

            // Editing again clears the failure so it does not linger.
            fireEvent.change(input, { target: { value: '課題4' } });
            expect(byTestId('classroom-detail-assignment-name-save-error')).not.toBeInTheDocument();
        });

        test('保存中に入力し直したら、遅れて終わった保存の結果は出さない', async () => {
            let resolveSave;
            const onUpdateAssignmentName = jest.fn(
                () =>
                    new Promise((resolve) => {
                        resolveSave = resolve;
                    }),
            );
            renderDetail({ onUpdateAssignmentName });
            const input = byTestId('classroom-detail-assignment-name');
            fireEvent.change(input, { target: { value: '課題2' } });
            fireEvent.blur(input);
            fireEvent.change(input, { target: { value: '課題22' } });
            await act(async () => {
                resolveSave(true);
                await Promise.resolve();
            });
            expect(byTestId('classroom-detail-assignment-name-saved')).not.toBeInTheDocument();
        });

        test('名前が変わっていないときは何も出さない', async () => {
            const onUpdateAssignmentName = jest.fn(() => Promise.resolve(true));
            renderDetail({ onUpdateAssignmentName });
            const input = byTestId('classroom-detail-assignment-name');
            fireEvent.focus(input);
            fireEvent.blur(input);
            await act(async () => {
                await Promise.resolve();
            });
            expect(onUpdateAssignmentName).not.toHaveBeenCalled();
            expect(byTestId('classroom-detail-assignment-name-saved')).not.toBeInTheDocument();
            expect(byTestId('classroom-detail-assignment-name-save-error')).not.toBeInTheDocument();
        });
    });

    test('E1: ［課題を保存］はページの編集欄より前（1 画面目）にある', () => {
        const onSave = jest.fn();
        renderDescription({ onSave });
        const save = byTestId('classroom-assignment-save');
        const firstPage = byTestId('classroom-assignment-page-0');
        expect(save.compareDocumentPosition(firstPage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        fireEvent.click(save);
        expect(onSave).toHaveBeenCalled();
    });

    test('E2: 詳しい設定は畳まれていて、閉じたままでも現在の値が分かる', () => {
        renderDescription();
        expect(byTestId('classroom-assignment-peer-view')).not.toBeInTheDocument();
        expect(byTestId('classroom-assignment-mesh-group-limit')).not.toBeInTheDocument();
        expect(byTestId('classroom-assignment-advanced-summary').textContent).toBe(
            "Peer view: Don't show · Mesh: Up to 6",
        );

        fireEvent.click(byTestId('classroom-assignment-advanced-toggle'));
        expect(byTestId('classroom-assignment-advanced-toggle')).toHaveAttribute('aria-expanded', 'true');
        expect(byTestId('classroom-assignment-peer-view')).toBeInTheDocument();
        expect(byTestId('classroom-assignment-mesh-group-limit')).toBeInTheDocument();
    });

    test('E2: 要約は保存前の選択も反映する', () => {
        renderDescription({ peerView: 'afterSubmit', meshGroupLimit: 0 });
        expect(byTestId('classroom-assignment-advanced-summary').textContent).toBe(
            'Peer view: After submitting their own · Mesh: No limit',
        );
    });

    test('E2: 開いた詳しい設定は、クラス管理の中では Esc で閉じ、フォーカスを開いたボタンへ戻す（#3484）', () => {
        renderDetailInTeacher({ assignmentEditor: editor(), detailEntry: { tab: 'description', seq: 1 } });
        openAdvanced();
        pressEscape(fireEvent);
        expect(byTestId('classroom-assignment-advanced-panel')).not.toBeInTheDocument();
        expect(byTestId('classroom-assignment-advanced-toggle')).toHaveFocus();
    });

    test('E2: 保存した値と同じなら「保存していません」も色も出さない', () => {
        renderDescription({
            peerView: 'none',
            meshGroupLimit: 6,
            savedSettings: { peerView: 'none', meshGroupLimit: 6 },
        });
        expect(byTestId('classroom-assignment-advanced-unsaved')).not.toBeInTheDocument();
        expect(document.querySelector('[data-changed="true"]')).not.toBeInTheDocument();
    });

    test('E2: 保存した値から変えた設定だけ色を付け、「保存していません」を出す', () => {
        renderDescription({
            peerView: 'always',
            meshGroupLimit: 6,
            savedSettings: { peerView: 'none', meshGroupLimit: 6 },
        });
        expect(byTestId('classroom-assignment-advanced-unsaved').textContent).toBe('Not saved yet');
        expect(byTestId('classroom-assignment-advanced-summary-peerView')).toHaveAttribute('data-changed', 'true');
        expect(byTestId('classroom-assignment-advanced-summary-mesh')).not.toHaveAttribute('data-changed');
        // The summary text itself is unchanged (the mark is a separate element).
        expect(byTestId('classroom-assignment-advanced-summary').textContent).toBe(
            'Peer view: Anytime · Mesh: Up to 6',
        );
    });

    test('E3: ページが空のときプレビューは 1 行の案内だけ', () => {
        renderDescription({ editorPages: [{ text: '  ' }] });
        expect(byTestId('classroom-description-preview-empty').textContent).toBe('Write a page and it shows up here');
        expect(byTestId('classroom-description-preview-body')).not.toBeInTheDocument();
        expect(byTestId('classroom-description-preview-start')).not.toBeInTheDocument();
    });

    test('E3: 画像だけのページは空とみなさない', () => {
        renderDescription({ editorPages: [{ text: '', imageUrl: 'https://example.com/a.png' }] });
        expect(byTestId('classroom-description-preview-empty')).not.toBeInTheDocument();
        expect(byTestId('classroom-description-preview-body')).toBeInTheDocument();
    });

    test('#3426: プレビューも生徒の画面と同じく、標準課題の資料の行をリンクにして URL の文字を出さない', () => {
        const href = 'http://localhost/assignments/chat/v1.0.0/message/student/worksheet.pdf';
        renderDescription({ editorPages: [{ text: `題\n資料:\n・ワークシート ${href}` }] });
        const link = byTestId('classroom-assignment-text-link');
        expect(link).toHaveAttribute('href', href);
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        expect(byTestId('classroom-description-preview-text')).not.toHaveTextContent('http');
    });
});

describe('TeacherClassDetail — lesson progress (#1602)', () => {
    const lesson = {
        courseId: 'kyou-kara-programmer',
        challengeIds: ['blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say'],
        requiredChallengeIds: ['blocks-l1-click-say'],
        completion: { type: 'all' },
        submitWork: false,
        scoring: null,
    };
    const recent = new Date(Date.now() - 60 * 1000).toISOString();
    const lessonProgress = {
        classroomId: 'c1',
        lesson,
        progress: [
            {
                memberId: 'seat-01',
                seatNumber: 1,
                challenges: { 'blocks-l1-key-sound': { completedAt: recent, before: false } },
                current: {
                    challengeId: 'blocks-l1-arrow-move',
                    openedAt: new Date(Date.now() - 15 * 60000).toISOString(),
                },
                updatedAt: recent,
            },
        ],
    };
    // Now, not a minute ago: right after midnight (Japan) a minute ago is yesterday, and the seat would be empty.
    const members = [{ memberId: 'seat-01', displayName: 'あ', lastActiveAt: new Date().toISOString() }];

    test('the［⛶ 映す］screen of a lesson before its progress arrives: lesson legend, seats loading (FYI3)', () => {
        renderDetail({ members, assignmentEditor: { savedLesson: lessonProgress.lesson, editorPages: [] } });
        fireEvent.click(document.querySelector('[data-testid="classroom-detail-project"]'));
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        expect(q('classroom-projection-seat-1').dataset.seatColor).toBe('loading');
        expect(q('classroom-projection-lesson-loading')).not.toBeNull();
        expect(q('classroom-projection-legend-cleared')).not.toBeNull();
        expect(q('classroom-projection-cleared').textContent).toBe('Cleared -');
    });

    test('the［⛶ 映す］screen of a lesson whose progress failed: a short notice, not ordinary seats (FYI3)', () => {
        renderDetail({
            members,
            lessonProgress: { classroomId: 'c1', error: true },
            assignmentEditor: { savedLesson: lessonProgress.lesson, editorPages: [] },
        });
        fireEvent.click(document.querySelector('[data-testid="classroom-detail-project"]'));
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        expect(q('classroom-projection-lesson-error')).not.toBeNull();
        expect(q('classroom-projection-seats')).toBeNull();
    });

    test('the［⛶ 映す］screen colours the seats by progress and counts the cleared (#1961)', () => {
        renderDetail({ lessonProgress, members });
        fireEvent.click(document.querySelector('[data-testid="classroom-detail-project"]'));
        const seat = (n) => document.querySelector(`[data-testid="classroom-projection-seat-${n}"]`);
        expect(seat(1).dataset.seatColor).toBe('inProgress');
        expect(seat(2).dataset.seatColor).toBe('empty');
        expect(document.querySelector('[data-testid="classroom-projection-cleared"]').textContent).toBe('Cleared 0');
        expect(document.querySelector('[data-testid="classroom-projection-legend-cleared"]')).toBeInTheDocument();
    });

    test('the［⛶ 映す］screen of a lesson in a following week: the seat waits, the cleared stay counted (#5489)', () => {
        const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        const cleared = {
            ...lessonProgress,
            progress: [
                {
                    ...lessonProgress.progress[0],
                    challenges: Object.fromEntries(
                        lesson.challengeIds.map((id) => [id, { completedAt: lastWeek, before: false }]),
                    ),
                },
            ],
        };
        renderDetail({
            lessonProgress: cleared,
            members: [{ ...members[0], joinedAt: lastWeek, lastActiveAt: lastWeek }],
        });
        fireEvent.click(document.querySelector('[data-testid="classroom-detail-project"]'));
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        expect(q('classroom-projection-seat-1').dataset.seatColor).toBe('empty');
        expect(q('classroom-projection-joined').textContent).toMatch(/^Joined 0/);
        expect(q('classroom-projection-cleared').textContent).toBe('Cleared 1');
    });

    test('colours the seats by progress and shows the count, ★ left and「!」', () => {
        renderDetail({ lessonProgress, members });
        const seat1 = document.querySelector('[data-testid="classroom-member-seat-01"]');
        expect(seat1.dataset.lessonState).toBe('inProgress');
        expect(document.querySelector('[data-testid="classroom-lesson-seat-count-1"]').textContent).toBe('1 / 3');
        const required = document.querySelector('[data-testid="classroom-lesson-seat-required-1"]');
        // Both the long and the short (low tiles, #1925) form are in the tile;
        // CSS shows one. Screen readers read the long one from the label.
        expect(required.getAttribute('aria-label')).toBe('★ 1 left');
        expect(required.querySelector('[data-testid="classroom-lesson-seat-required-full-1"]').textContent).toBe(
            '★ 1 left',
        );
        expect(required.querySelector('[data-testid="classroom-lesson-seat-required-short-1"]').textContent).toBe(
            '★1',
        );
        expect(document.querySelector('[data-testid="classroom-lesson-seat-stuck-1"]')).toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-member-seat-02"]').dataset.lessonState).toBe(
            'notJoined',
        );
        expect(document.querySelector('[data-testid="classroom-lesson-seat-legend"]')).toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-seat-color-legend"]')).not.toBeInTheDocument();
        // The lesson legend: empty → not started → in progress → cleared ★ (#1926).
        const lessonKinds = Array.from(
            document.querySelectorAll('[data-testid^="classroom-lesson-seat-legend-"]'),
        ).map((el) => el.dataset.testid.replace('classroom-lesson-seat-legend-', ''));
        expect(lessonKinds).toEqual(['empty', 'notStarted', 'inProgress', 'cleared']);
        expect(document.querySelector('[data-testid="classroom-lesson-seat-legend-cleared"]').textContent).toContain(
            '★',
        );
        // ★ only on a cleared tile.
        expect(document.querySelector('[data-testid="classroom-lesson-seat-cleared-1"]')).not.toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-lesson-cleared-summary"]').textContent).toContain('0');
    });

    test('keeps the ordinary seat colours for an assignment without a lesson', () => {
        renderDetail({ members });
        expect(document.querySelector('[data-testid="classroom-tab-progress"]')).not.toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-seat-color-legend"]')).toBeInTheDocument();
    });

    test('the progress tab shows the seat × challenge table and opens the seat on click', () => {
        const onSelectMember = jest.fn();
        renderDetail({ lessonProgress, members, onSelectMember });
        fireEvent.click(document.querySelector('[data-testid="classroom-tab-progress"]'));
        expect(document.querySelector('[data-testid="classroom-lesson-progress"]')).toBeInTheDocument();
        const cell = (id) =>
            document.querySelector(`[data-testid="classroom-lesson-progress-cell-seat-01-${id}"]`).textContent;
        expect(cell('blocks-l1-key-sound')).toBe('✓');
        expect(cell('blocks-l1-arrow-move')).toBe('!');
        expect(cell('blocks-l1-click-say')).toBe('・');
        expect(
            document.querySelector('[data-testid="classroom-lesson-progress-current-blocks-l1-arrow-move"]')
                .textContent,
        ).toBe('1');
        // #2089: the name and the join code sit in the one「✕ ＋ 課題名」row on every tab
        // (it replaced the folded header of #1767 M1).
        expect(document.querySelector('[data-testid="classroom-close-row"]')).toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-detail-join-code"]')).toBeInTheDocument();
        fireEvent.click(document.querySelector('[data-testid="classroom-lesson-progress-seat-seat-01"]'));
        expect(onSelectMember).toHaveBeenCalledWith('seat-01');
    });

    test('shows 読み込み中 until the first fetch instead of grey seats (#1767 M2)', () => {
        const editor = { savedLesson: lesson, editorPages: [] };
        renderDetail({ members, assignmentEditor: editor });
        expect(document.querySelector('[data-testid="classroom-lesson-progress-loading"]')).toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-members-grid"]')).not.toBeInTheDocument();
        fireEvent.click(document.querySelector('[data-testid="classroom-tab-progress"]'));
        expect(document.querySelector('[data-testid="classroom-lesson-progress-loading"]')).toBeInTheDocument();
    });

    test('a failed first fetch shows the ordinary seats and a note (#1767 M2)', () => {
        const editor = { savedLesson: lesson, editorPages: [] };
        renderDetail({ members, assignmentEditor: editor, lessonProgress: { classroomId: 'c1', error: true } });
        expect(document.querySelector('[data-testid="classroom-lesson-progress-error"]')).toBeInTheDocument();
        expect(document.querySelector('[data-testid="classroom-members-grid"]')).toBeInTheDocument();
        expect(
            document.querySelector('[data-testid="classroom-member-seat-01"]').dataset.lessonState,
        ).toBeUndefined();
    });

    test('a cleared seat on a further challenge gets no「!」(#1767 Q1)', () => {
        const all = Object.fromEntries(lesson.challengeIds.map((id) => [id, { completedAt: recent, before: false }]));
        const cleared = {
            ...lessonProgress,
            lesson: {
                ...lesson,
                challengeIds: [...lesson.challengeIds, 'blocks-l1-repeat'],
                completion: { type: 'count', count: 3 },
            },
            progress: [
                {
                    ...lessonProgress.progress[0],
                    challenges: all,
                    current: {
                        challengeId: 'blocks-l1-repeat',
                        openedAt: new Date(Date.now() - 20 * 60000).toISOString(),
                    },
                },
            ],
        };
        renderDetail({ lessonProgress: cleared, members });
        expect(document.querySelector('[data-testid="classroom-member-seat-01"]').dataset.lessonState).toBe(
            'cleared',
        );
        expect(document.querySelector('[data-testid="classroom-lesson-seat-stuck-1"]')).not.toBeInTheDocument();
    });
});

describe('TeacherClassDetail — アイコンだけのボタンに名前 (#1924 C11)', () => {
    test('メンバータブの ↻ に「読み込み直す」の名前がある', () => {
        renderDetail();
        const button = document.querySelector('[data-testid="classroom-refresh"]');
        expect(button.getAttribute('aria-label')).toBe('Reload');
        expect(button.getAttribute('title')).toBe('Reload');
    });

    test('参加コードの横の ⛶ に「全画面で映す」の文字を出す', () => {
        renderDetail();
        const button = document.querySelector('[data-testid="classroom-detail-project"]');
        expect(button.textContent).toContain('Show on the full screen');
    });
});

describe('TeacherClassDetail — ［⛶ 映す］ (#1961)', () => {
    const seatedAt = new Date().toISOString();
    const projectionMembers = [
        { memberId: 'seat-01', displayName: 'あいう', lastActiveAt: seatedAt },
        {
            memberId: 'seat-02',
            displayName: 'えおか',
            lastActiveAt: seatedAt,
            hasSubmission: true,
            submissionStatus: 'submitted',
        },
    ];
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

    test('the tab row has［⛶ 映す］and ⋮ outside the tablist', () => {
        renderDetail();
        const tablist = document.querySelector('[role="tablist"]');
        expect(tablist.contains(byTestId('classroom-detail-project'))).toBe(false);
        expect(tablist.contains(byTestId('classroom-detail-more-menu'))).toBe(false);
        expect(byTestId('classroom-detail-project').textContent).toContain('Show on the full screen');
    });

    test('the class name heading above the body is gone (the header shows it)', () => {
        renderDetail({ group: { groupId: 'g1', name: '技術', year: 2026, section: '2年1組' } });
        expect(byTestId('classroom-detail-name')).toBeNull();
    });

    test('［⛶ 映す］shows the join code, the counts and the seats, without names', () => {
        renderDetail({ members: projectionMembers });
        fireEvent.click(byTestId('classroom-detail-project'));
        const screen = byTestId('classroom-projection');
        expect(screen).not.toBeNull();
        expect(byTestId('classroom-projection-code').textContent).toBe('abcdef');
        expect(byTestId('classroom-projection-joined').textContent).toBe('Joined 2 / 3');
        expect(byTestId('classroom-projection-submitted').textContent).toBe('Submitted 1');
        expect(byTestId('classroom-projection-seat-1').dataset.seatColor).toBe('joined');
        expect(byTestId('classroom-projection-seat-2').dataset.seatColor).toBe('submitted');
        expect(byTestId('classroom-projection-seat-3').dataset.seatColor).toBe('empty');
        expect(screen.textContent).not.toContain('あいう');
        expect(screen.textContent).not.toContain('えおか');
    });

    test('in a following week the seats fill from 0: only those who entered today (#5489)', () => {
        const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        const old = {
            joinedAt: lastWeek,
            lastActiveAt: lastWeek,
            hasSubmission: true,
            submissionStatus: 'submitted',
        };
        const members = [
            { ...old, memberId: 'seat-01' },
            { ...old, memberId: 'seat-02', lastActiveAt: seatedAt },
        ];
        renderDetail({ members });
        fireEvent.click(byTestId('classroom-detail-project'));
        expect(byTestId('classroom-projection-joined').textContent).toBe('Joined 1 / 3');
        expect(byTestId('classroom-projection-seat-1').dataset.seatColor).toBe('empty');
        expect(byTestId('classroom-projection-seat-2').dataset.seatColor).toBe('submitted');
        // The submitted works are of the whole unit, and so is the members tab.
        expect(byTestId('classroom-projection-submitted').textContent).toBe('Submitted 2');
        expect(byTestId('classroom-members-count').textContent).toBe('2 / 3');
    });

    test('Esc closes the projector screen only, and the focus goes back to［⛶ 映す］(#3484)', () => {
        renderDetailInTeacher();
        act(() => byTestId('classroom-detail-project').focus());
        fireEvent.click(byTestId('classroom-detail-project'));
        pressEscape(fireEvent);
        expect(byTestId('classroom-projection')).toBeNull();
        expect(byTestId('classroom-detail-project')).toHaveFocus();
    });

    test('［閉じる］goes back to the assignment', () => {
        renderDetail();
        fireEvent.click(byTestId('classroom-detail-project'));
        fireEvent.click(byTestId('classroom-projection-close'));
        expect(byTestId('classroom-projection')).toBeNull();
    });

    test('projecting from the description tab keeps that tab; only the refresh runs meanwhile (Q2)', () => {
        const onDetailTabChange = jest.fn();
        renderDetail({ detailEntry: { tab: 'description', seq: 1 }, onDetailTabChange });
        onDetailTabChange.mockClear();
        fireEvent.click(byTestId('classroom-detail-project'));
        expect(onDetailTabChange).toHaveBeenLastCalledWith('members');
        expect(byTestId('classroom-tab-description').getAttribute('aria-selected')).toBe('true');
        fireEvent.click(byTestId('classroom-projection-close'));
        expect(onDetailTabChange).toHaveBeenLastCalledWith('description');
        expect(byTestId('classroom-tab-description').getAttribute('aria-selected')).toBe('true');
    });

    test('closing gives the focus back to the button that opened it (FYI1)', () => {
        jest.useFakeTimers();
        try {
            renderDetail();
            const button = byTestId('classroom-detail-project');
            button.focus();
            fireEvent.click(button);
            expect(document.activeElement).toBe(byTestId('classroom-projection-close'));
            fireEvent.click(byTestId('classroom-projection-close'));
            act(() => jest.runAllTimers());
            expect(document.activeElement).toBe(button);
        } finally {
            jest.useRealTimers();
        }
    });

    test('from the stream: opens once, and closing goes back to the stream (M1・Q1)', () => {
        const onProjectEntryUsed = jest.fn();
        const onBackToBoard = jest.fn();
        const entry = { tab: 'members', project: true, seq: 2 };
        const { unmount } = renderDetail({ detailEntry: entry, onBackToBoard, onProjectEntryUsed });
        expect(byTestId('classroom-projection')).not.toBeNull();
        expect(onProjectEntryUsed).toHaveBeenCalledTimes(1);
        fireEvent.click(byTestId('classroom-projection-close'));
        expect(onBackToBoard).toHaveBeenCalledTimes(1);
        unmount();
        // The container forgot the request (consumeDetailProject): the detail mounted again
        // (back from posting to Google Classroom) does not open the screen by itself.
        renderDetail({ detailEntry: { ...entry, project: false }, onBackToBoard, onProjectEntryUsed });
        expect(byTestId('classroom-projection')).toBeNull();
        expect(onProjectEntryUsed).toHaveBeenCalledTimes(1);
    });

    test('from the detail: closing stays on the detail (Q1)', () => {
        const onBackToBoard = jest.fn();
        renderDetail({ onBackToBoard });
        fireEvent.click(byTestId('classroom-detail-project'));
        fireEvent.click(byTestId('classroom-projection-close'));
        expect(onBackToBoard).not.toHaveBeenCalled();
        expect(byTestId('classroom-phase-teacher-detail')).not.toBeNull();
    });

    test('the seats update while it is open', () => {
        const { rerender } = renderDetail();
        fireEvent.click(byTestId('classroom-detail-project'));
        expect(byTestId('classroom-projection-seat-1').dataset.seatColor).toBe('empty');
        rerender(
            <IntlProvider locale="en">
                <TeacherClassDetail {...defaultProps()} members={projectionMembers} />
            </IntlProvider>,
        );
        expect(byTestId('classroom-projection-seat-1').dataset.seatColor).toBe('joined');
    });
});

describe('TeacherClassDetail — a lesson date left undecided (#3470)', () => {
    test('［Set to today］ decides the lesson date in one click; a date can be picked too', () => {
        const onUpdateAssignmentMeta = jest.fn();
        renderDetail({
            selectedClassroom: classroom({ lessonDateUndecided: true, standardSource: { id: 'x', version: '1' } }),
            onUpdateAssignmentMeta,
        });
        openMenu();
        expect(document.querySelector('[data-testid="classroom-detail-lesson-date-undecided"]')).toHaveTextContent(
            'Lesson date Undecided',
        );
        fireEvent.click(document.querySelector('[data-testid="classroom-detail-lesson-date-today"]'));
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        expect(onUpdateAssignmentMeta).toHaveBeenCalledWith('c1', {
            sortDate: new Date(`${today}T00:00:00`).toISOString(),
            lessonDateUndecided: false,
        });
        openMenu();
        fireEvent.change(document.querySelector('[data-testid="classroom-detail-lesson-date-input"]'), {
            target: { value: '2026-12-19' },
        });
        expect(onUpdateAssignmentMeta).toHaveBeenLastCalledWith('c1', {
            sortDate: new Date('2026-12-19T00:00:00').toISOString(),
            lessonDateUndecided: false,
        });
    });

    // 期限の切れた課題は今日にしても今日の課題に選ばれない（生徒の一覧にも出ない）ので、出さない（#4194）。
    test('an undecided assignment past its retention date has no ［Set to today］ (#4194)', () => {
        renderDetail({
            selectedClassroom: classroom({
                lessonDateUndecided: true,
                standardSource: { id: 'x', version: '1' },
                expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
            }),
            onUpdateAssignmentMeta: jest.fn(),
        });
        openMenu();
        expect(document.querySelector('[data-testid="classroom-detail-lesson-date-today"]')).toBeNull();
        expect(document.querySelector('[data-testid="classroom-detail-lesson-date-input"]')).toBeNull();
    });

    test('nothing is shown when the lesson date is decided', () => {
        renderDetail({ onUpdateAssignmentMeta: jest.fn() });
        openMenu();
        expect(document.querySelector('[data-testid="classroom-detail-lesson-date-undecided"]')).toBeNull();
    });
});

describe("TeacherClassDetail — making it today's assignment (#5488)", () => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
    const today = (over = {}) => ({
        authProvider: 'google',
        posts: {},
        onMakeToday: jest.fn(),
        onPostToday: jest.fn(),
        ...over,
    });
    const group = (over = {}) => ({
        groupId: 'g1',
        googleClassroomCourseId: 'course',
        googleClassroomLinkedByMe: true,
        ...over,
    });

    test('one press, without asking; ［Set to today］ stays beside it for the lesson date only', () => {
        const props = today();
        const selectedClassroom = classroom({ lessonDateUndecided: true });
        renderDetail({ selectedClassroom, group: group(), today: props, onUpdateAssignmentMeta: jest.fn() });
        openMenu();
        expect(byTestId('classroom-detail-lesson-date-today')).toBeInTheDocument();
        expect(byTestId('classroom-detail-make-today')).toHaveTextContent('post it');
        fireEvent.click(byTestId('classroom-detail-make-today'));
        expect(props.onMakeToday).toHaveBeenCalledWith(selectedClassroom);
    });

    test("gone while it is today's; last week's one can be decided again", () => {
        const pinned = group({ todayAssignmentId: 'c1' });
        const now = classroom({ sortDate: new Date().toISOString() });
        const { unmount } = renderDetail({ selectedClassroom: now, group: pinned, today: today() });
        openMenu();
        expect(byTestId('classroom-detail-make-today')).toBeNull();
        unmount();
        const old = classroom({ sortDate: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString() });
        renderDetail({ selectedClassroom: old, group: pinned, today: today() });
        openMenu();
        expect(byTestId('classroom-detail-make-today')).toBeInTheDocument();
    });

    test('an expired one cannot be decided', () => {
        renderDetail({
            selectedClassroom: classroom({ expiresAt: '2026-01-01T00:00:00Z' }),
            group: group(),
            today: today(),
        });
        openMenu();
        expect(byTestId('classroom-detail-make-today')).toBeNull();
    });

    test("a failed post is shown here too, only while it is today's", () => {
        const props = today({ posts: { c1: { status: 'failed', message: '' } } });
        const { unmount } = renderDetail({ group: group({ todayAssignmentId: 'c1' }), today: props });
        fireEvent.click(byTestId('classroom-today-post-submit'));
        expect(props.onPostToday).toHaveBeenCalled();
        unmount();
        renderDetail({ group: group({ todayAssignmentId: 'c2' }), today: props });
        expect(byTestId('classroom-today-post')).toBeNull();
    });
});
