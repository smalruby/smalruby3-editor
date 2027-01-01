/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { resetStandardIndexCache } from '../../../src/containers/use-standard-source.js';
import TeacherAssignmentBoard from '../../helpers/teacher-board-with-tabs.jsx';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';
import mockWindowWidth from '../../helpers/window-width.js';

// Rows open in place only on a narrow window (#6002); the wide one is in teacher-assignment-board-list-detail.
let windowWidth = null;
const narrowWindow = () => {
    windowWidth = mockWindowWidth(1000);
};
afterEach(() => {
    if (windowWidth) windowWidth.restore();
    windowWidth = null;
});

const classroom = (over = {}) => ({
    classroomId: 'c1',
    className: '技術',
    assignmentName: '課題1',
    joinCode: 'abc234',
    groupId: 'g1',
    createdAt: '2026-07-01T00:00:00.000Z',
    ...over,
});

// Deciding today's assignment and posting it (containers/use-today-assignment.js).
const todayProps = (over = {}) => ({
    authProvider: 'google',
    posts: {},
    googleCourseAccess: null,
    isVerifying: false,
    onMakeToday: jest.fn().mockResolvedValue(true),
    onPostToday: jest.fn(),
    onVerifyAccess: jest.fn(),
    ...over,
});

const defaultProps = () => ({
    today: todayProps(),
    allClassrooms: [],
    allGroups: [],
    archivedClassrooms: [],
    classrooms: [classroom()],
    group: { groupId: 'g1', name: '技術', year: 2026, topics: [] },
    isLoading: false,
    onCreateAssignmentInClass: jest.fn(),
    onDownloadClassAll: jest.fn(),
    onRestoreClassroom: jest.fn(),
    onReuseAssignment: jest.fn(),
    onSelectClassroom: jest.fn(),
    onShowClassList: jest.fn(),
    onUpdateAssignmentMeta: jest.fn(),
    onUpdateGroupTopics: jest.fn(),
});

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

// A class opens on［ストリーム］(B5). renderStream keeps it there; renderBoard
// switches to［授業］, where most of the board's operations live.
const renderStream = (props) =>
    render(
        <IntlProvider locale="en">
            <TeacherAssignmentBoard {...defaultProps()} {...props} />
        </IntlProvider>,
    );
// It opens on［授業］directly so the stream card does not load a summary first.
const renderBoard = (props) => renderStream({ initialTab: 'classwork', ...props });

// The create ways live in the［＋ 作成 ▾］menu, rare actions in「…」, and the
// per-row topic / date / share in the row's ⋮ menu (#1301).
const openCreateMenu = () => fireEvent.click(byTestId('classroom-board-create-menu'));
const clickCreateItem = (id) => {
    openCreateMenu();
    fireEvent.click(byTestId(id));
};
const openMoreMenu = () => fireEvent.click(byTestId('classroom-board-more-menu'));
const openRow = (id) => fireEvent.click(byTestId(`classroom-board-row-toggle-${id}`));

describe('TeacherAssignmentBoard — archived assignments section (issue #1051)', () => {
    test('shows no archived section when nothing is archived', () => {
        renderBoard();
        expect(byTestId('classroom-board-archived-section')).not.toBeInTheDocument();
    });

    test('archived assignments are revealed by the toggle with their retention date', () => {
        renderBoard({
            archivedClassrooms: [
                classroom({
                    classroomId: 'c2',
                    assignmentName: '課題2',
                    status: 'archived',
                    expiresAt: '2026-09-29T00:00:00.000Z',
                }),
            ],
        });

        // Collapsed by default.
        expect(byTestId('classroom-board-archived-section')).toBeInTheDocument();
        expect(byTestId('classroom-board-archived-list')).not.toBeInTheDocument();

        fireEvent.click(byTestId('classroom-board-archived-toggle'));
        expect(byTestId('classroom-board-archived-row-c2')).toBeInTheDocument();
        expect(byTestId('classroom-board-archived-row-c2').textContent).toContain('課題2');
        expect(byTestId('classroom-board-archived-row-c2').textContent).toContain('Kept until');
    });

    test('the archived row writes the retention date in the UI language, not the browser language (#4138)', () => {
        const expiresAt = '2026-09-29T00:00:00.000Z';
        render(
            <IntlProvider locale="ja">
                <TeacherAssignmentBoard
                    {...defaultProps()}
                    archivedClassrooms={[
                        classroom({ classroomId: 'c2', assignmentName: '課題2', status: 'archived', expiresAt }),
                    ]}
                    initialTab="classwork"
                />
            </IntlProvider>,
        );
        fireEvent.click(byTestId('classroom-board-archived-toggle'));
        expect(byTestId('classroom-board-archived-row-c2').textContent).toContain(
            new Intl.DateTimeFormat('ja').format(new Date(expiresAt)),
        );
    });

    test('restore button reports the classroomId to onRestoreClassroom', () => {
        const props = defaultProps();
        props.archivedClassrooms = [classroom({ classroomId: 'c2', status: 'archived' })];
        renderBoard(props);

        fireEvent.click(byTestId('classroom-board-archived-toggle'));
        fireEvent.click(byTestId('classroom-board-restore-c2'));

        expect(props.onRestoreClassroom).toHaveBeenCalledWith('c2');
    });

    test('archived rows are sorted newest first by sortDate/createdAt', () => {
        renderBoard({
            archivedClassrooms: [
                classroom({ classroomId: 'old', createdAt: '2026-05-01T00:00:00.000Z' }),
                classroom({ classroomId: 'new', createdAt: '2026-07-01T00:00:00.000Z' }),
            ],
        });
        fireEvent.click(byTestId('classroom-board-archived-toggle'));
        const rows = Array.from(document.querySelectorAll('[data-testid^="classroom-board-archived-row-"]')).map(
            (el) => el.getAttribute('data-testid'),
        );
        expect(rows).toEqual(['classroom-board-archived-row-new', 'classroom-board-archived-row-old']);
    });
});

describe('TeacherAssignmentBoard — class-wide bulk download (issue #1055)', () => {
    test('the header button downloads active and archived assignments together', () => {
        const props = defaultProps();
        props.classrooms = [classroom()];
        props.archivedClassrooms = [classroom({ classroomId: 'c2', status: 'archived' })];
        props.onDownloadClassAll = jest.fn();
        renderBoard(props);

        openMoreMenu();
        fireEvent.click(byTestId('classroom-board-download-class'));

        expect(props.onDownloadClassAll).toHaveBeenCalledWith(
            props.group,
            expect.arrayContaining([
                expect.objectContaining({ classroomId: 'c1' }),
                expect.objectContaining({ classroomId: 'c2' }),
            ]),
        );
    });

    test('shows progress and disables the button while downloading', () => {
        renderBoard({ downloadProgress: { current: 2, total: 5 } });
        openMoreMenu();
        const button = byTestId('classroom-board-download-class');
        expect(button).toBeDisabled();
        expect(button.textContent).toContain('2/5');
    });
});

describe('TeacherAssignmentBoard — the "more" menus are all ⋮ (#1925 C9)', () => {
    test('the header menu, a row menu and a topic heading menu show ⋮', () => {
        const props = defaultProps();
        props.group = { groupId: 'g1', name: '技術', year: 2026, topics: ['第1回'] };
        props.onDownloadClassAll = jest.fn();
        renderBoard(props);
        expect(byTestId('classroom-board-more-menu').textContent).toBe('⋮');
        expect(byTestId('classroom-board-row-menu-c1').textContent).toBe('⋮');
        expect(byTestId('classroom-topic-menu-第1回').textContent).toBe('⋮');
    });
});

describe('TeacherAssignmentBoard — share entry (#1109)', () => {
    const sharedStub = (over = {}) => ({
        shareTarget: null,
        showCatalog: false,
        lastShared: null,
        lastImported: null,
        handleOpenShareFor: jest.fn(),
        handleCloseShareForm: jest.fn(),
        handleShareAssignment: jest.fn(),
        handleOpenCatalog: jest.fn(),
        ...over,
    });

    test('a 共有 button appears only for assignments with content, and opens the share step', () => {
        const shared = sharedStub();
        renderBoard({ shared, classrooms: [classroom({ hasAssignment: true })] });
        fireEvent.click(byTestId('classroom-board-row-menu-c1'));
        const btn = byTestId('classroom-board-share-c1');
        expect(btn).toBeInTheDocument();
        fireEvent.click(btn);
        expect(shared.handleOpenShareFor).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'c1' }));
    });

    test('no 共有 button when the assignment has no content (説明/スターターなし)', () => {
        const shared = sharedStub();
        renderBoard({ shared, classrooms: [classroom({ hasAssignment: false })] });
        fireEvent.click(byTestId('classroom-board-row-menu-c1'));
        expect(byTestId('classroom-board-share-c1')).not.toBeInTheDocument();
    });

    test('with a shareTarget the share step replaces the board body', () => {
        const shared = sharedStub({ shareTarget: classroom() });
        renderBoard({ shared });
        expect(byTestId('classroom-phase-share-step')).toBeInTheDocument();
        // The create action bar is hidden while sharing.
        expect(byTestId('classroom-board-create-menu')).not.toBeInTheDocument();
    });

    test('no 共有 button when the shared hook is absent', () => {
        renderBoard();
        fireEvent.click(byTestId('classroom-board-row-menu-c1'));
        expect(byTestId('classroom-board-share-c1')).not.toBeInTheDocument();
    });
});

describe('TeacherAssignmentBoard — retention (B4: red only within 7 days)', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const inDays = (days) => new Date(Date.now() + days * DAY).toISOString();

    test('20 days left is not red: no mark on the row, a grey deadline inside', () => {
        renderBoard({ classrooms: [classroom({ expiresAt: inDays(20) })] });
        expect(byTestId('classroom-board-expiry-mark-c1')).not.toBeInTheDocument();
        openRow('c1');
        expect(byTestId('classroom-board-expiry-c1')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-retention-c1').textContent).toContain('Kept until');
    });

    test.each(['ja', 'ja-Hira', 'en'])(
        'more than 7 days left: the grey line inside writes the date with the year in %s (#4193)',
        (locale) => {
            // 年をまたぐ期限でも年が読めるように、近い方・切れた方・課題詳細と同じ年つきの書式にする。
            const expiresAt = inDays(20);
            const date = new Date(expiresAt);
            const withYear = new Intl.DateTimeFormat(locale).format(date);
            render(
                <IntlProvider locale={locale}>
                    <TeacherAssignmentBoard
                        {...defaultProps()}
                        classrooms={[classroom({ expiresAt })]}
                        initialTab="classwork"
                    />
                </IntlProvider>,
            );
            openRow('c1');
            const line = byTestId('classroom-board-retention-c1').textContent;
            expect(line).toContain(withYear);
            expect(withYear).toContain(String(date.getFullYear()));
        },
    );

    test.each([
        ['near', 5],
        ['expired', -2],
    ])('the mark and the text of the %s notice wrap together, apart from the button (#6047)', (kind, days) => {
        renderBoard({ classrooms: [classroom({ expiresAt: inDays(days) })] });
        openRow('c1');
        const notice = byTestId('classroom-board-expiry-c1');
        expect(notice.getAttribute('data-expiry')).toBe(kind);
        const [lead, button, ...rest] = notice.children;
        expect(rest).toHaveLength(0);
        expect(button).toBe(byTestId('classroom-board-download-c1'));
        expect(lead.children).toHaveLength(2);
        expect(lead.children[1].textContent).toContain('deleted automatically');
    });

    test('within 7 days: a small red mark on the closed row and the warning inside', () => {
        renderBoard({ classrooms: [classroom({ expiresAt: inDays(5) })] });
        // R5: the meaning of the mark is visible on the row, not only in a tooltip.
        expect(byTestId('classroom-board-expiry-mark-c1').textContent).toContain('Kept until');
        openRow('c1');
        const notice = byTestId('classroom-board-expiry-c1');
        expect(notice.textContent).toContain('deleted automatically');
        expect(byTestId('classroom-board-retention-c1')).not.toBeInTheDocument();
    });

    test('past the deadline: the row mark says the retention date has passed, not the date (#3896)', () => {
        const expiresAt = new Date(Date.now() - 60 * 1000).toISOString();
        renderBoard({
            classrooms: [
                classroom({ classroomId: 'c1', expiresAt }),
                classroom({ classroomId: 'c2', assignmentName: '課題2', expiresAt: inDays(5) }),
            ],
        });
        const expired = byTestId('classroom-board-expiry-mark-c1');
        expect(expired.textContent).toContain('Past retention date');
        expect(expired.textContent).not.toContain('Kept until');
        // ほかの行の「⚠ 保存期限: {date}」は変えない。
        expect(byTestId('classroom-board-expiry-mark-c2').textContent).toContain('Kept until');
    });

    test('the expired and the near marks differ by kind and icon, not only by words (#3903)', () => {
        const expiresAt = new Date(Date.now() - 60 * 1000).toISOString();
        renderBoard({
            classrooms: [
                classroom({ classroomId: 'c1', expiresAt }),
                classroom({ classroomId: 'c2', assignmentName: '課題2', expiresAt: inDays(5) }),
            ],
        });
        const expired = byTestId('classroom-board-expiry-mark-c1');
        const near = byTestId('classroom-board-expiry-mark-c2');
        // 近い = 淡い赤の札と ⚠、切れた = 灰色の札と砂時計（案 A）。
        expect(expired.getAttribute('data-expiry')).toBe('expired');
        expect(near.getAttribute('data-expiry')).toBe('near');
        expect(expired.querySelector('[data-icon="hourglass"]')).toBeInTheDocument();
        expect(expired.querySelector('[data-icon="warning"]')).not.toBeInTheDocument();
        expect(near.querySelector('[data-icon="warning"]')).toBeInTheDocument();
        expect(near.querySelector('[data-icon="hourglass"]')).not.toBeInTheDocument();
        // 期限の切れた行だけ、名前と日付を薄くする（dim=on）。
        expect(byTestId('classroom-board-row-c1').getAttribute('data-expired')).toBe('true');
        expect(byTestId('classroom-board-row-c2').getAttribute('data-expired')).toBeNull();
    });

    test('opening an expired row shows a grey line in the past tense, not the red warning (#4043)', () => {
        const expiresAt = new Date(Date.now() - 60 * 1000).toISOString();
        renderBoard({
            classrooms: [
                classroom({ classroomId: 'c1', expiresAt }),
                classroom({ classroomId: 'c2', assignmentName: '課題2', expiresAt: inDays(5) }),
            ],
        });
        openRow('c1');
        const expired = byTestId('classroom-board-expiry-c1');
        // 切れた = 灰色の 1 行と砂時計（札と同じ）。「{日付} に削除されます」の未来の形にしない。
        expect(expired.getAttribute('data-expiry')).toBe('expired');
        expect(expired.textContent).toContain('Past retention date');
        expect(expired.textContent).toContain('deleted automatically soon');
        expect(expired.textContent).not.toContain('will be deleted automatically on');
        expect(expired.textContent).not.toContain('⚠');
        expect(expired.querySelector('[data-icon="hourglass"]')).toBeInTheDocument();
        // 行が消えるまでは提出の一覧を読めるので、［全作品ダウンロード］は残す。
        expect(byTestId('classroom-board-download-c1')).toBeInTheDocument();
        // 期限が近い行の赤い警告は変えない。
        openRow('c2');
        const near = byTestId('classroom-board-expiry-c2');
        expect(near.getAttribute('data-expiry')).toBe('near');
        expect(near.textContent).toContain('will be deleted automatically on');
    });

    test('the expired row download button still downloads that one assignment (#4043)', () => {
        const onDownloadClassAll = jest.fn();
        renderBoard({
            classrooms: [classroom({ expiresAt: new Date(Date.now() - 60 * 1000).toISOString() })],
            onDownloadClassAll,
        });
        openRow('c1');
        fireEvent.click(byTestId('classroom-board-download-c1'));
        expect(onDownloadClassAll).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g1' }), [
            expect.objectContaining({ classroomId: 'c1' }),
        ]);
    });

    test('the opened line writes the date with the year in the UI language and the same hint (#4138)', () => {
        const pastAt = new Date(Date.now() - 2 * DAY).toISOString();
        const nearAt = inDays(5);
        // 画面の言葉（ja）の書式で、年つきの日付。ブラウザの言葉（toLocaleDateString）に従わない。
        const jaDate = (iso) => new Intl.DateTimeFormat('ja').format(new Date(iso));
        const jaShortDate = (iso) =>
            new Intl.DateTimeFormat('ja', { month: 'numeric', day: 'numeric' }).format(new Date(iso));
        render(
            <IntlProvider locale="ja">
                <TeacherAssignmentBoard
                    {...defaultProps()}
                    classrooms={[
                        classroom({ classroomId: 'c1', expiresAt: pastAt }),
                        classroom({ classroomId: 'c2', assignmentName: '課題2', expiresAt: nearAt }),
                    ]}
                    initialTab="classwork"
                />
            </IntlProvider>,
        );
        openRow('c1');
        const expired = byTestId('classroom-board-expiry-c1').textContent;
        openRow('c2');
        const near = byTestId('classroom-board-expiry-c2').textContent;
        expect(expired).toContain(`(${jaDate(pastAt)})`);
        expect(near).toContain(`on ${jaDate(nearAt)}.`);
        // 近い方と切れた方で、ダウンロードのヒントの言い方をそろえる。
        expect(expired).toContain('Download them to keep a copy.');
        expect(near).toContain('Download them to keep a copy.');
        expect(expired).not.toContain('Download the submissions');
        // 閉じた行の札は幅が狭いので、月/日のまま（年つきの日付にしない）。
        const mark = byTestId('classroom-board-expiry-mark-c2').textContent;
        expect(mark).toContain(jaShortDate(nearAt));
        expect(mark).not.toContain(jaDate(nearAt));
    });

    test('the warning download button downloads that one assignment', () => {
        const onDownloadClassAll = jest.fn();
        renderBoard({
            classrooms: [classroom({ expiresAt: inDays(5) })],
            onDownloadClassAll,
        });
        openRow('c1');
        fireEvent.click(byTestId('classroom-board-download-c1'));
        expect(onDownloadClassAll).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g1' }), [
            expect.objectContaining({ classroomId: 'c1' }),
        ]);
    });

    test('never shows a deadline for assignments without one', () => {
        renderBoard({ classrooms: [classroom({ expiresAt: null })] });
        openRow('c1');
        expect(byTestId('classroom-board-expiry-c1')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-retention-c1')).not.toBeInTheDocument();
    });
});

describe('TeacherAssignmentBoard — reuse excludes archived (review feedback)', () => {
    test('reuse candidates and the class filter exclude archived classes and assignments', () => {
        const allGroups = [
            { groupId: 'g1', name: 'A', year: 2026, status: 'active', topics: [] },
            { groupId: 'gArch', name: 'B', year: 2026, status: 'archived', topics: [] },
        ];
        const allClassrooms = [
            { classroomId: 'active1', groupId: 'g1', assignmentName: 'A課題', status: 'active' },
            { classroomId: 'archAssign', groupId: 'g1', assignmentName: 'アーカイブ課題', status: 'archived' },
            { classroomId: 'inArchGroup', groupId: 'gArch', assignmentName: 'アーカイブ組の課題', status: 'active' },
        ];
        renderBoard({
            group: { groupId: 'g1', name: 'A', year: 2026, topics: [] },
            allGroups,
            allClassrooms,
        });
        clickCreateItem('classroom-board-reuse');

        // Only the active assignment of an active class is a candidate.
        expect(byTestId('classroom-board-reuse-copy-active1')).toBeInTheDocument();
        expect(byTestId('classroom-board-reuse-copy-archAssign')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-reuse-copy-inArchGroup')).not.toBeInTheDocument();

        // The class filter lists only the active class.
        const values = [...byTestId('classroom-board-reuse-filter').options].map((o) => o.value);
        expect(values).toContain('g1');
        expect(values).not.toContain('gArch');
    });

    test('共有おすすめマーク (#1106): recommendedForSharing の行だけに出る', () => {
        renderBoard({
            classrooms: [
                classroom({ recommendedForSharing: true }),
                classroom({ classroomId: 'c2', assignmentName: '課題2' }),
            ],
        });
        expect(byTestId('classroom-board-share-suggested-c1')).toBeInTheDocument();
        expect(byTestId('classroom-board-share-suggested-c2')).not.toBeInTheDocument();
    });
});

describe('TeacherAssignmentBoard — create screen asks only the name (#1303 C1)', () => {
    test('does not ask the mesh group size and creates with the default "Up to 6"', () => {
        const props = defaultProps();
        renderBoard(props);
        clickCreateItem('classroom-board-create');
        expect(byTestId('classroom-board-create-mesh-group-limit')).not.toBeInTheDocument();

        fireEvent.change(byTestId('classroom-board-create-name'), { target: { value: '課題2' } });
        fireEvent.click(byTestId('classroom-board-create-submit'));
        expect(props.onCreateAssignmentInClass).toHaveBeenCalledWith(props.group, '課題2', { meshGroupLimit: 6 });
    });

    test.each([
        ['cancel', () => fireEvent.click(byTestId('classroom-board-create-cancel'))],
        ['the assignments breadcrumb', () => fireEvent.click(byTestId('classroom-breadcrumb-assignments'))],
    ])('leaving by %s resets the form, so reopening shows an empty name (review FYI4)', (_label, leave) => {
        const props = defaultProps();
        renderBoard(props);
        clickCreateItem('classroom-board-create');
        fireEvent.change(byTestId('classroom-board-create-name'), { target: { value: '書きかけ' } });
        leave();

        clickCreateItem('classroom-board-create');
        expect(byTestId('classroom-board-create-name').value).toBe('');
    });

    test('after creating, reopening shows an empty name', () => {
        const props = defaultProps();
        renderBoard(props);
        clickCreateItem('classroom-board-create');
        fireEvent.change(byTestId('classroom-board-create-name'), { target: { value: '課題2' } });
        fireEvent.click(byTestId('classroom-board-create-submit'));

        clickCreateItem('classroom-board-create');
        expect(byTestId('classroom-board-create-name').value).toBe('');
    });

    test('the reuse class filter is reset when the reuse screen is closed', () => {
        renderBoard({
            allGroups: [
                { groupId: 'g1', name: 'A', year: 2026, status: 'active', topics: [] },
                { groupId: 'g2', name: 'B', year: 2026, status: 'active', topics: [] },
            ],
        });
        clickCreateItem('classroom-board-reuse');
        fireEvent.change(byTestId('classroom-board-reuse-filter'), { target: { value: 'g2' } });
        expect(byTestId('classroom-board-reuse-filter').value).toBe('g2');
        fireEvent.click(byTestId('classroom-board-reuse-cancel'));

        clickCreateItem('classroom-board-reuse');
        expect(byTestId('classroom-board-reuse-filter').value).toBe('');
    });
});

describe('TeacherAssignmentBoard — 「レッスン」 in the create menu (#1780)', () => {
    test('sits right below「課題」 and creates through the same name screen with lesson: true', () => {
        const props = defaultProps();
        renderBoard(props);
        openCreateMenu();
        const assignment = byTestId('classroom-board-create');
        const lesson = byTestId('classroom-board-create-lesson');
        expect(lesson).toHaveTextContent('Lesson');
        expect(assignment.nextElementSibling).toBe(lesson);
        fireEvent.click(lesson);

        expect(byTestId('classroom-board-create-view')).toHaveTextContent('Create a lesson assignment');
        fireEvent.change(byTestId('classroom-board-create-name'), { target: { value: 'レッスン1' } });
        fireEvent.click(byTestId('classroom-board-create-submit'));
        expect(props.onCreateAssignmentInClass).toHaveBeenCalledWith(props.group, 'レッスン1', {
            meshGroupLimit: 6,
            lesson: true,
        });
    });

    test('「課題」 after「レッスン」 creates a plain assignment', () => {
        const props = defaultProps();
        renderBoard(props);
        clickCreateItem('classroom-board-create-lesson');
        fireEvent.click(byTestId('classroom-board-create-cancel'));
        clickCreateItem('classroom-board-create');
        expect(byTestId('classroom-board-create-view')).toHaveTextContent('Create an assignment');
        fireEvent.change(byTestId('classroom-board-create-name'), { target: { value: '課題2' } });
        fireEvent.click(byTestId('classroom-board-create-submit'));
        expect(props.onCreateAssignmentInClass).toHaveBeenCalledWith(props.group, '課題2', { meshGroupLimit: 6 });
    });
});

describe('TeacherAssignmentBoard — Stream / Classwork tabs (#1301, B5)', () => {
    test('opens on Stream; Classwork shows the assignment list and the create menu', () => {
        renderStream();
        expect(byTestId('classroom-board-tab-stream')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-board-stream')).toBeInTheDocument();
        expect(byTestId('classroom-board-row-c1')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-create-menu')).not.toBeInTheDocument();

        fireEvent.click(byTestId('classroom-board-tab-classwork'));
        expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-board-row-c1')).toBeInTheDocument();
        expect(byTestId('classroom-board-stream')).not.toBeInTheDocument();
    });

    test('the header path says the class; a sub view links back to the class (#1956 Q2)', () => {
        const crumbs = () => byTestId('classroom-breadcrumbs').textContent;
        renderStream();
        expect(crumbs()).toBe('Class Management›技術 2026 school year');
        expect(byTestId('classroom-breadcrumb-assignments')).not.toBeInTheDocument();

        fireEvent.click(byTestId('classroom-board-tab-classwork'));
        expect(crumbs()).toBe('Class Management›技術 2026 school year');

        clickCreateItem('classroom-board-create');
        expect(crumbs()).toBe('Class Management›技術 2026 school year›Create an assignment');
        fireEvent.click(byTestId('classroom-breadcrumb-assignments'));
        expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
        expect(crumbs()).toBe('Class Management›技術 2026 school year');
    });

    test('「クラス管理」 in the path goes back to the class list', () => {
        const onShowClassList = jest.fn();
        renderStream({ onShowClassList });
        fireEvent.click(byTestId('classroom-breadcrumb-class-list'));
        expect(onShowClassList).toHaveBeenCalled();
    });

    test('［採点］ opens the grading screen of this class (#1956 Q3)', () => {
        const onShowGrading = jest.fn();
        const onTabChange = jest.fn();
        renderStream({ onShowGrading, onTabChange });
        expect(byTestId('classroom-class-tabs').querySelectorAll('[role="tab"]')).toHaveLength(3);
        fireEvent.click(byTestId('classroom-board-tab-grading'));
        expect(onShowGrading).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g1' }));
        // The board itself stays on the stream (the grading screen is another phase).
        expect(onTabChange).not.toHaveBeenCalled();
        expect(byTestId('classroom-board-tab-stream')).toHaveAttribute('aria-selected', 'true');
    });

    test('［⚙ クラスの設定］ opens the settings inside the class and Cancel comes back', () => {
        renderStream({ onUpdateGroup: jest.fn() });
        fireEvent.click(byTestId('classroom-board-class-settings'));
        expect(byTestId('classroom-board-settings-view')).toBeInTheDocument();
        expect(byTestId('classroom-breadcrumbs').textContent).toBe(
            'Class Management›技術 2026 school year›Class settings',
        );
        fireEvent.click(byTestId('classroom-class-settings-cancel'));
        expect(byTestId('classroom-board-settings-view')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-tab-stream')).toBeInTheDocument();
    });

    test('a failed archive stays in the settings with the error, and nothing moves (#1958 M1)', async () => {
        let finish;
        const onUpdateGroup = jest.fn(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        const onShowClassList = jest.fn();
        const { rerender } = renderStream({ onUpdateGroup, onShowClassList });
        fireEvent.click(byTestId('classroom-board-class-settings'));
        fireEvent.click(byTestId('classroom-class-settings-archive'));
        fireEvent.click(byTestId('classroom-class-settings-archive'));
        // Until the API answers, the settings stay (the board cannot be pressed) and its buttons are off.
        expect(byTestId('classroom-board-settings-view')).toBeInTheDocument();
        expect(byTestId('classroom-class-settings-archive')).toBeDisabled();
        await act(async () => finish(false));
        rerender(
            <IntlProvider locale="en">
                <TeacherAssignmentBoard
                    {...defaultProps()}
                    error="Could not save"
                    onShowClassList={onShowClassList}
                    onUpdateGroup={onUpdateGroup}
                />
            </IntlProvider>,
        );
        expect(onShowClassList).not.toHaveBeenCalled();
        expect(byTestId('classroom-board-settings-view')).toBeInTheDocument();
        expect(byTestId('classroom-board-settings-view').textContent).toContain('Could not save');
        expect(byTestId('classroom-class-settings-archive')).not.toBeDisabled();
    });

    test('without onShowGrading there is no［採点］tab (#1958 FYI8)', () => {
        renderStream();
        expect(byTestId('classroom-board-tab-grading')).not.toBeInTheDocument();
    });

    test('the settings button is outside the tablist (#1958 Q3)', () => {
        renderStream({ onUpdateGroup: jest.fn() });
        expect(byTestId('classroom-class-tabs')).not.toContainElement(byTestId('classroom-board-class-settings'));
        expect(byTestId('classroom-class-tabs').querySelectorAll('[role="tab"]')).toHaveLength(2);
    });

    test('without onUpdateGroup there is no settings button', () => {
        renderStream();
        expect(byTestId('classroom-board-class-settings')).not.toBeInTheDocument();
    });

    test('archiving the class from its settings goes back to the class list', async () => {
        const onUpdateGroup = jest.fn(() => Promise.resolve(true));
        const onShowClassList = jest.fn();
        renderStream({ onUpdateGroup, onShowClassList });
        fireEvent.click(byTestId('classroom-board-class-settings'));
        fireEvent.click(byTestId('classroom-class-settings-archive'));
        fireEvent.click(byTestId('classroom-class-settings-archive'));
        await waitFor(() => expect(onShowClassList).toHaveBeenCalled());
        expect(onUpdateGroup).toHaveBeenCalledWith('g1', { status: 'archived' });
    });

    test('initialTab opens on Classwork and onTabChange reports the switches', () => {
        const onTabChange = jest.fn();
        renderStream({ initialTab: 'classwork', onTabChange });
        expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
        fireEvent.click(byTestId('classroom-board-tab-stream'));
        expect(onTabChange).toHaveBeenLastCalledWith('stream');
    });
});

describe('TeacherAssignmentBoard — stream entries (B5)', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const soon = () => new Date(Date.now() + 2 * DAY).toISOString();
    const far = () => new Date(Date.now() + 60 * DAY).toISOString();
    const streamKeys = () =>
        Array.from(document.querySelectorAll('[data-testid^="classroom-board-stream-item-"]')).map((el) =>
            el.getAttribute('data-testid').replace('classroom-board-stream-item-', ''),
        );

    test('lists created / archived / expiring entries with the assignment names', () => {
        renderStream({
            classrooms: [
                classroom({
                    classroomId: 'a',
                    assignmentName: '新しい課題',
                    createdAt: '2026-10-20T00:00:00.000Z',
                    expiresAt: far(),
                }),
                classroom({
                    classroomId: 'b',
                    assignmentName: 'もうすぐ消える',
                    createdAt: '2026-09-01T00:00:00.000Z',
                    expiresAt: soon(),
                }),
            ],
            archivedClassrooms: [
                classroom({
                    classroomId: 'x',
                    assignmentName: '片付けた課題',
                    status: 'archived',
                    createdAt: '2026-08-01T00:00:00.000Z',
                    archivedAt: '2026-10-10T00:00:00.000Z',
                    expiresAt: far(),
                }),
            ],
        });
        expect(streamKeys()).toEqual(['expiring-b', 'created-a', 'archived-x', 'created-b', 'created-x']);
        expect(byTestId('classroom-board-stream-item-created-a').textContent).toContain(
            'Created the assignment "新しい課題"',
        );
        expect(byTestId('classroom-board-stream-item-archived-x').textContent).toContain(
            'Archived the assignment "片付けた課題"',
        );
        expect(byTestId('classroom-board-stream-item-expiring-b').textContent).toContain(
            'The assignment "もうすぐ消える" will be deleted automatically on',
        );
        // R1: the date on the right says which date it is; the expiring entry
        // has its date in the text instead.
        expect(byTestId('classroom-board-stream-date-created-a').textContent).toMatch(/^Created\s*\d/);
        expect(byTestId('classroom-board-stream-date-archived-x').textContent).toMatch(/^Archived\s*\d/);
        expect(byTestId('classroom-board-stream-date-expiring-b')).not.toBeInTheDocument();
        // The warning is on the deadline card (#1960): the record's entry has no ⚠ mark.
        expect(byTestId('classroom-board-stream-item-expiring-b').textContent).not.toContain('⚠');
        expect(byTestId('classroom-board-retention-card')).toHaveAttribute('data-urgent', 'true');
    });

    test('an assignment with no readable creation date is listed, not the empty message (#4363)', () => {
        renderStream({
            classrooms: [classroom({ classroomId: 'n', assignmentName: '日付なし', createdAt: undefined })],
            archivedClassrooms: [],
        });
        expect(byTestId('classroom-board-stream-empty')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-stream-item-created-n').textContent).toContain(
            'Created the assignment "日付なし"',
        );
        expect(byTestId('classroom-board-stream-date-created-n').textContent).toMatch(/^Created\s*-$/);
    });

    test('an empty class shows the empty message', () => {
        renderStream({ classrooms: [], archivedClassrooms: [] });
        expect(byTestId('classroom-board-stream-empty')).toBeInTheDocument();
    });

    test('an active entry opens that assignment on Classwork', async () => {
        const onLoadAssignmentSummary = jest
            .fn()
            .mockResolvedValue({ joined: 0, joinedToday: 0, capacity: 40, submitted: 0 });
        renderStream({ onLoadAssignmentSummary });
        fireEvent.click(byTestId('classroom-board-stream-item-created-c1'));
        expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-board-open-c1')).toBeInTheDocument();
        await waitFor(() => expect(onLoadAssignmentSummary).toHaveBeenCalledTimes(1));
    });

    test('an archived entry opens the archived section with its restore button', () => {
        renderStream({
            classrooms: [],
            archivedClassrooms: [
                classroom({ classroomId: 'x', status: 'archived', archivedAt: '2026-10-10T00:00:00.000Z' }),
            ],
        });
        fireEvent.click(byTestId('classroom-board-stream-item-archived-x'));
        expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-board-archived-list')).toBeInTheDocument();
        expect(byTestId('classroom-board-restore-x')).toBeInTheDocument();
    });
});

describe('TeacherAssignmentBoard — one［＋ 作成 ▾］menu (B6)', () => {
    const sharedStub = () => ({
        handleOpenCatalog: jest.fn(),
        handleOpenPasscodeImport: jest.fn(),
        handleOpenShareFor: jest.fn(),
    });

    test('the create ways are menu items, not buttons on the board', () => {
        renderBoard({ shared: sharedStub() });
        expect(byTestId('classroom-board-create')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-reuse')).not.toBeInTheDocument();
        expect(byTestId('classroom-topic-add-input')).not.toBeInTheDocument();

        openCreateMenu();
        const items = Array.from(
            byTestId('classroom-board-create-menu-list').querySelectorAll('[role="menuitem"]'),
        ).map((el) => el.getAttribute('data-testid'));
        expect(items).toEqual([
            'classroom-board-create',
            'classroom-board-create-lesson',
            'classroom-board-reuse',
            'classroom-board-shared-catalog',
            'classroom-board-passcode-import',
            'classroom-board-create-topic',
        ]);
    });

    test('catalog and passcode items open those steps', () => {
        const shared = sharedStub();
        renderBoard({ shared });
        clickCreateItem('classroom-board-shared-catalog');
        expect(shared.handleOpenCatalog).toHaveBeenCalled();
        clickCreateItem('classroom-board-passcode-import');
        expect(shared.handleOpenPasscodeImport).toHaveBeenCalled();
    });

    test('「トピック」 opens the add-topic dialog, which adds the trimmed name', () => {
        const props = defaultProps();
        renderBoard(props);
        clickCreateItem('classroom-board-create-topic');
        expect(byTestId('classroom-topic-add-dialog')).toBeInTheDocument();
        expect(byTestId('classroom-topic-add')).toBeDisabled();

        fireEvent.change(byTestId('classroom-topic-add-input'), { target: { value: ' 第1回 ' } });
        fireEvent.click(byTestId('classroom-topic-add'));
        expect(props.onUpdateGroupTopics).toHaveBeenCalledWith('g1', { action: 'add', name: '第1回' });
        expect(byTestId('classroom-topic-add-dialog')).not.toBeInTheDocument();
    });

    test('cancelling the add-topic dialog adds nothing and clears the input', () => {
        const props = defaultProps();
        renderBoard(props);
        clickCreateItem('classroom-board-create-topic');
        fireEvent.change(byTestId('classroom-topic-add-input'), { target: { value: '書きかけ' } });
        fireEvent.click(byTestId('classroom-topic-add-cancel'));
        expect(props.onUpdateGroupTopics).not.toHaveBeenCalled();

        clickCreateItem('classroom-board-create-topic');
        expect(byTestId('classroom-topic-add-input').value).toBe('');
    });

    test('Escape in the add-topic dialog is Cancel, and the focus goes back to［＋ 作成 ▾］(#3484)', () => {
        const props = defaultProps();
        render(
            <IntlProvider locale="en">
                <TeacherEscapeScope>
                    <TeacherAssignmentBoard {...props} initialTab="classwork" />
                </TeacherEscapeScope>
            </IntlProvider>,
        );
        clickCreateItem('classroom-board-create-topic');
        fireEvent.change(byTestId('classroom-topic-add-input'), { target: { value: '書きかけ' } });
        pressEscape(fireEvent);
        expect(byTestId('classroom-topic-add-dialog')).not.toBeInTheDocument();
        expect(props.onUpdateGroupTopics).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(byTestId('classroom-board-create-menu'));
        expect(byTestId('classroom-board')).toBeInTheDocument();
    });
});

// The pressed［キャンセル］goes away with its screen, so the focus is put back on the button of the
// menu that opened it (#5482).
describe('TeacherAssignmentBoard — the focus after［キャンセル］(#5482)', () => {
    // The part of use-shared-assignments.js that opens and closes its screens.
    const SharedBoard = ({ isLoading = false }) => {
        const [shareTarget, setShareTarget] = React.useState(null);
        const [showPasscodeImport, setShowPasscodeImport] = React.useState(false);
        const [showCatalog, setShowCatalog] = React.useState(false);
        const shared = {
            shareTarget,
            showPasscodeImport,
            showCatalog,
            catalogTab: 'all',
            catalogItems: [],
            handleApplyCatalogFilters: jest.fn(),
            handleOpenShareFor: setShareTarget,
            handleCloseShareForm: () => setShareTarget(null),
            handleOpenPasscodeImport: () => setShowPasscodeImport(true),
            handleClosePasscodeImport: () => setShowPasscodeImport(false),
            handleOpenCatalog: () => setShowCatalog(true),
            handleCloseCatalog: () => setShowCatalog(false),
        };
        return (
            <IntlProvider locale="en">
                <TeacherAssignmentBoard
                    {...defaultProps()}
                    classrooms={[
                        classroom({ hasAssignment: true }),
                        classroom({ classroomId: 'c2', hasAssignment: true }),
                    ]}
                    initialTab="classwork"
                    isLoading={isLoading}
                    shared={shared}
                    onCreateFromStandard={jest.fn()}
                />
            </IntlProvider>
        );
    };
    const press = (id) => {
        byTestId(id).focus();
        fireEvent.click(byTestId(id));
    };

    test('the add-topic dialog gives it back to［＋ 作成 ▾］', () => {
        renderBoard();
        clickCreateItem('classroom-board-create-topic');
        press('classroom-topic-add-cancel');
        expect(byTestId('classroom-topic-add-dialog')).not.toBeInTheDocument();
        expect(document.activeElement).toBe(byTestId('classroom-board-create-menu'));
    });

    test.each(['classroom-share-cancel', 'classroom-close-row-close'])(
        'the share step gives it back to the ⋮ of its row (%s)',
        (cancelId) => {
            render(<SharedBoard />);
            fireEvent.click(byTestId('classroom-board-row-menu-c2'));
            fireEvent.click(byTestId('classroom-board-share-c2'));
            expect(byTestId('classroom-phase-share-step')).toBeInTheDocument();
            press(cancelId);
            expect(byTestId('classroom-phase-share-step')).not.toBeInTheDocument();
            expect(document.activeElement).toBe(byTestId('classroom-board-row-menu-c2'));
        },
    );

    test.each([
        ['classroom-board-create', 'classroom-board-create-cancel'],
        ['classroom-board-create-lesson', 'classroom-board-create-cancel'],
        ['classroom-board-create-standard', 'classroom-standard-cancel'],
        ['classroom-board-reuse', 'classroom-board-reuse-cancel'],
        ['classroom-board-passcode-import', 'classroom-passcode-cancel'],
        ['classroom-board-shared-catalog', 'shared-catalog-close'],
    ])('the screen of %s gives it back to［＋ 作成 ▾］(%s)', (itemId, cancelId) => {
        render(<SharedBoard />);
        clickCreateItem(itemId);
        expect(byTestId('classroom-board-create-menu')).not.toBeInTheDocument();
        press(cancelId);
        expect(byTestId('classroom-board-create-menu')).toBeInTheDocument();
        expect(document.activeElement).toBe(byTestId('classroom-board-create-menu'));
    });

    // ［キャンセル］can be pressed while a passcode is looked up or a share is sent; the menu button
    // cannot take the focus until that ends.
    describe('while loading', () => {
        const cancelWhileLoading = () => {
            const { rerender } = render(<SharedBoard />);
            clickCreateItem('classroom-board-passcode-import');
            rerender(<SharedBoard isLoading />);
            press('classroom-passcode-cancel');
            expect(byTestId('classroom-board-create-menu')).toBeDisabled();
            return () => rerender(<SharedBoard />);
        };

        test('it goes to［＋ 作成 ▾］when the loading ends', () => {
            const endLoading = cancelWhileLoading();
            endLoading();
            expect(document.activeElement).toBe(byTestId('classroom-board-create-menu'));
        });

        test('it stays on what the teacher moved to in the meantime', () => {
            const endLoading = cancelWhileLoading();
            byTestId('classroom-board-tab-stream').focus();
            endLoading();
            expect(document.activeElement).toBe(byTestId('classroom-board-tab-stream'));
        });
    });

    test('creating an assignment does not move it to［＋ 作成 ▾］', () => {
        render(<SharedBoard />);
        clickCreateItem('classroom-board-create');
        fireEvent.change(byTestId('classroom-board-create-name'), { target: { value: '課題' } });
        press('classroom-board-create-submit');
        expect(byTestId('classroom-board-create-menu')).toBeInTheDocument();
        expect(document.activeElement).toBe(document.body);
    });
});

describe('TeacherAssignmentBoard — topic sections (B6)', () => {
    test('every section has a heading, including "no topic", and empty topics are listed', () => {
        renderBoard({
            group: { groupId: 'g1', name: '技術', year: 2026, topics: ['第1回', '第2回'] },
            classrooms: [classroom(), classroom({ classroomId: 'c2', topic: '第1回' })],
        });
        expect(byTestId('classroom-board-section-title-none').textContent).toBe('No topic');
        expect(byTestId('classroom-board-section-title-第1回').textContent).toBe('第1回');
        expect(byTestId('classroom-board-section-第2回')).toBeInTheDocument();
    });

    test('a topic is renamed and removed from its heading menu', () => {
        const props = defaultProps();
        props.group = { groupId: 'g1', name: '技術', year: 2026, topics: ['第1回'] };
        renderBoard(props);

        fireEvent.click(byTestId('classroom-topic-menu-第1回'));
        fireEvent.click(byTestId('classroom-topic-rename-第1回'));
        const input = byTestId('classroom-topic-rename-input-第1回');
        // R1: a visible label, not only an aria-label.
        expect(document.querySelector('label[for="classroom-topic-rename-input-第1回"]').textContent).toBe('Topic');
        fireEvent.change(input, { target: { value: '第一回' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(props.onUpdateGroupTopics).toHaveBeenCalledWith('g1', {
            action: 'rename',
            name: '第1回',
            to: '第一回',
        });

        fireEvent.click(byTestId('classroom-topic-menu-第1回'));
        fireEvent.click(byTestId('classroom-topic-remove-第1回'));
        expect(props.onUpdateGroupTopics).toHaveBeenCalledWith('g1', { action: 'remove', name: '第1回' });
    });
    test('Escape drops the rename and puts the focus back on the heading ⋮ (#3484)', () => {
        const props = defaultProps();
        props.group = { groupId: 'g1', name: '技術', year: 2026, topics: ['第1回'] };
        render(
            <IntlProvider locale="en">
                <TeacherEscapeScope>
                    <TeacherAssignmentBoard {...props} initialTab="classwork" />
                </TeacherEscapeScope>
            </IntlProvider>,
        );
        fireEvent.click(byTestId('classroom-topic-menu-第1回'));
        // Escape with the ⋮ menu open closes the menu only.
        pressEscape(fireEvent);
        expect(byTestId('classroom-topic-menu-第1回-list')).toBeNull();
        expect(document.activeElement).toBe(byTestId('classroom-topic-menu-第1回'));

        fireEvent.click(byTestId('classroom-topic-menu-第1回'));
        fireEvent.click(byTestId('classroom-topic-rename-第1回'));
        const input = byTestId('classroom-topic-rename-input-第1回');
        act(() => input.focus());
        fireEvent.change(input, { target: { value: '第一回' } });
        pressEscape(fireEvent);
        expect(byTestId('classroom-topic-rename-input-第1回')).toBeNull();
        expect(byTestId('classroom-board-section-title-第1回').textContent).toBe('第1回');
        expect(props.onUpdateGroupTopics).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(byTestId('classroom-topic-menu-第1回'));
    });

    test('the Enter that commits an IME conversion does not end the rename', () => {
        const props = defaultProps();
        props.group = { groupId: 'g1', name: '技術', year: 2026, topics: ['第1回'] };
        renderBoard(props);
        fireEvent.click(byTestId('classroom-topic-menu-第1回'));
        fireEvent.click(byTestId('classroom-topic-rename-第1回'));
        const input = byTestId('classroom-topic-rename-input-第1回');
        fireEvent.change(input, { target: { value: '第一回' } });
        fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
        expect(byTestId('classroom-topic-rename-input-第1回')).toBeInTheDocument();
        expect(props.onUpdateGroupTopics).not.toHaveBeenCalled();
    });
});

describe('TeacherAssignmentBoard — rows open in place (B3・B7)', () => {
    beforeEach(narrowWindow);

    const summary = { submitted: 3, joined: 5, joinedToday: 5, capacity: 30, descriptionLine: 'ねこを10歩動かそう' };

    test('the closed row shows the name and a labelled lesson date only', () => {
        renderBoard({ classrooms: [classroom({ sortDate: '2026-07-03T00:00:00.000Z' })] });
        const row = byTestId('classroom-board-row-c1');
        expect(row.textContent).toContain('課題1');
        expect(byTestId('classroom-board-row-date-c1').textContent).toContain('Lesson date');
        expect(row.textContent).not.toContain('abc234');
        expect(byTestId('classroom-board-row-detail-c1')).not.toBeInTheDocument();
    });

    test('opening a row shows the labelled join code, the summary, and［課題を開く］', async () => {
        const props = defaultProps();
        props.onLoadAssignmentSummary = jest.fn().mockResolvedValue(summary);
        renderBoard(props);
        openRow('c1');

        expect(props.onLoadAssignmentSummary).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'c1' }));
        const code = byTestId('classroom-board-row-code-c1');
        expect(code.textContent).toContain('Join code');
        expect(code.textContent).toContain('abc234');

        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('3'));
        expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('5');
        expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('30');
        expect(byTestId('classroom-board-row-description-c1').textContent).toBe('ねこを10歩動かそう');

        fireEvent.click(byTestId('classroom-board-open-c1'));
        expect(props.onSelectClassroom).toHaveBeenCalledWith('c1');
    });

    test('only one row is open at a time, and each opening reads the counts again (#3584)', async () => {
        const props = defaultProps();
        props.classrooms = [classroom(), classroom({ classroomId: 'c2', assignmentName: '課題2' })];
        props.onLoadAssignmentSummary = jest.fn().mockResolvedValue(summary);
        renderBoard(props);

        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('3'));
        openRow('c2');
        expect(byTestId('classroom-board-row-detail-c1')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-row-detail-c2')).toBeInTheDocument();
        // Wait for c2's summary too: its setState would otherwise land after
        // the test, outside act() (the warning this file used to print).
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c2').textContent).toContain('3'));
        openRow('c1');
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(3);
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('3'));

        // Closing does not read them.
        openRow('c1');
        expect(byTestId('classroom-board-row-detail-c1')).not.toBeInTheDocument();
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(3);
    });

    test('a reopened row keeps the counts it read while it reads them again (#3584)', async () => {
        const props = defaultProps();
        let resolveSecond;
        props.onLoadAssignmentSummary = jest
            .fn()
            .mockResolvedValueOnce({ submitted: 0, joined: 0, joinedToday: 0, capacity: 6, descriptionLine: '' })
            .mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveSecond = resolve;
                }),
            );
        renderBoard(props);
        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('of 6'));
        openRow('c1');
        openRow('c1');
        // The old counts stay (no「Loading…」) until the new ones land.
        expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('Joined 0 of 6');
        await act(async () => {
            resolveSecond({ submitted: 1, joined: 2, joinedToday: 2, capacity: 8, descriptionLine: '' });
        });
        expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('Joined 2 of 8');
        expect(byTestId('classroom-board-row-tag-joined-c1').textContent).toContain('2/8');
    });

    test('the seats follow the assignment in the list, not the counts read before (#3584)', async () => {
        const props = defaultProps();
        props.classrooms = [classroom({ studentCount: 6 })];
        props.onLoadAssignmentSummary = jest
            .fn()
            .mockResolvedValue({ submitted: 0, joined: 2, joinedToday: 2, capacity: 6, descriptionLine: '' });
        const { rerender } = renderBoard(props);
        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('of 6'));

        // The class size became 8 and the list was read again.
        rerender(
            <IntlProvider locale="en">
                <TeacherAssignmentBoard {...props} classrooms={[classroom({ studentCount: 8 })]} />
            </IntlProvider>,
        );
        expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('Joined 2 of 8');
        expect(byTestId('classroom-board-row-tag-joined-c1').textContent).toContain('2/8');
    });

    test('back from the class settings, the open row reads its counts again (#3584)', async () => {
        const props = defaultProps();
        props.onUpdateGroup = jest.fn();
        props.onLoadAssignmentSummary = jest
            .fn()
            .mockResolvedValueOnce({ submitted: 0, joined: 0, joinedToday: 0, capacity: 6, descriptionLine: '' })
            .mockResolvedValueOnce({ submitted: 0, joined: 2, joinedToday: 2, capacity: 6, descriptionLine: '' });
        renderBoard(props);
        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('Joined 0'));

        fireEvent.click(byTestId('classroom-board-class-settings'));
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(1);
        fireEvent.click(byTestId('classroom-class-settings-cancel'));
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(2);
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('Joined 2'));
    });

    test('a row whose summary failed shows "-" and loads again when reopened', async () => {
        const props = defaultProps();
        props.onLoadAssignmentSummary = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(summary);
        renderBoard(props);

        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toBe('-'));
        openRow('c1');
        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('30'));
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(2);
    });

    test('the row menu edits the topic and the lesson date', () => {
        const props = defaultProps();
        props.group = { groupId: 'g1', name: '技術', year: 2026, topics: ['第1回'] };
        renderBoard(props);
        fireEvent.click(byTestId('classroom-board-row-menu-c1'));
        fireEvent.change(byTestId('classroom-board-topic-c1'), { target: { value: '第1回' } });
        expect(props.onUpdateAssignmentMeta).toHaveBeenCalledWith('c1', { topic: '第1回' });
        fireEvent.change(byTestId('classroom-board-date-c1'), { target: { value: '2026-07-10' } });
        expect(props.onUpdateAssignmentMeta).toHaveBeenCalledWith('c1', {
            sortDate: new Date('2026-07-10T00:00:00').toISOString(),
        });
    });
});

describe('TeacherAssignmentBoard — the stream cards (#1960・Q8)', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const localNoon = (days) => {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        return new Date(d.getTime() + days * DAY).toISOString();
    };
    const summary = { submitted: 12, joined: 24, joinedToday: 24, capacity: 40, descriptionLine: '' };

    test('the class card says the class name, year, section and the number of students', () => {
        renderStream({
            group: { groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: 40, topics: [] },
            allGroups: [{ groupId: 'g1', name: '技術', year: 2026 }],
        });
        const band = byTestId('classroom-board-stream-band');
        expect(band.textContent).toContain('技術');
        expect(band.textContent).toContain('2026');
        expect(band.textContent).toContain('2年1組');
        expect(band.textContent).toContain('40 students');
        // 英語の画面に全角の区切りを出さない（#5194）
        expect(band.textContent).toContain(' · 2年1組 · 40 students');
        // The class color is a line on the card, not a band (#6001).
        expect(band.style.borderLeftColor).not.toBe('');
        expect(band.style.backgroundColor).toBe('');
    });

    test("the current assignment is today's lesson, with its join code and counts", async () => {
        const onLoadAssignmentSummary = jest.fn().mockResolvedValue(summary);
        const props = defaultProps();
        renderStream({
            onLoadAssignmentSummary,
            classrooms: [
                classroom({
                    classroomId: 'past',
                    assignmentName: '前の課題',
                    joinCode: 'zzz999',
                    sortDate: localNoon(-1),
                }),
                classroom({
                    classroomId: 'today',
                    assignmentName: 'ねこを動かそう',
                    joinCode: 'ABC234',
                    sortDate: localNoon(0),
                }),
            ],
            onSelectClassroom: props.onSelectClassroom,
        });
        expect(byTestId('classroom-board-current-name').textContent).toBe('ねこを動かそう');
        expect(byTestId('classroom-board-current-code').textContent).toBe('abc234');
        await waitFor(() => expect(byTestId('classroom-board-current-counts-today').textContent).toContain('24'));
        expect(byTestId('classroom-board-current-counts-today').textContent).toContain('40');
        expect(byTestId('classroom-board-current-counts-today').textContent).toContain('12');
        expect(onLoadAssignmentSummary).toHaveBeenCalledTimes(1);
        expect(onLoadAssignmentSummary).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'today' }));

        fireEvent.click(byTestId('classroom-board-current-name'));
        expect(props.onSelectClassroom).toHaveBeenCalledWith('today');
    });

    test('［⛶ 全画面で映す］ opens the assignment on its［⛶ 映す］screen (#1961)', async () => {
        const props = defaultProps();
        renderStream({
            onLoadAssignmentSummary: jest.fn().mockResolvedValue(summary),
            classrooms: [classroom({ sortDate: localNoon(0) })],
            onSelectClassroom: props.onSelectClassroom,
        });
        await waitFor(() => expect(byTestId('classroom-board-current-counts-c1').textContent).toContain('24'));
        fireEvent.click(byTestId('classroom-board-current-fullscreen'));
        expect(props.onSelectClassroom).toHaveBeenCalledWith('c1', { project: true });
    });

    test('a class without assignments says so (no full-screen button)', () => {
        renderStream({ classrooms: [] });
        expect(byTestId('classroom-board-current-empty')).toBeInTheDocument();
        expect(byTestId('classroom-board-current-fullscreen')).not.toBeInTheDocument();
    });

    test('only assignments without a lesson date: suggests one instead of "no assignments" (#3470・#4194・#5488)', () => {
        const { unmount } = renderStream({
            classrooms: [classroom({ lessonDateUndecided: true, sortDate: new Date().toISOString() })],
        });
        expect(byTestId('classroom-board-current-empty')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-suggest-name')).toHaveTextContent('課題1');
        unmount();

        // Mixed with an expired one: the one without a readable date, not "past their retention date".
        renderStream({
            classrooms: [
                classroom({ sortDate: localNoon(0), expiresAt: new Date(Date.now() - DAY).toISOString() }),
                { classroomId: 'n1', groupId: 'g1', assignmentName: '日付なし', status: 'active' },
            ],
        });
        expect(byTestId('classroom-board-current-expired')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-suggest-name')).toHaveTextContent('日付なし');
    });

    test('only expired assignments: says they are past retention, not "no assignments" (#3918)', () => {
        renderStream({
            classrooms: [classroom({ sortDate: localNoon(0), expiresAt: new Date(Date.now() - DAY).toISOString() })],
        });
        expect(byTestId('classroom-board-current-empty')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-current-undecided')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-current-expired')).toHaveTextContent('past their retention date');
        expect(byTestId('classroom-board-current-expired')).toHaveTextContent('+ Create');
    });

    test('the next deadline on the grey line has the year, like the classwork rows (#4362)', () => {
        // Many months ahead, so the year is not the current one in December.
        const expiresAt = new Date(Date.now() + 400 * DAY);
        renderStream({
            classrooms: [classroom({ assignmentName: '年をまたぐ', expiresAt: expiresAt.toISOString() })],
        });
        const next = byTestId('classroom-board-retention-card-next');
        expect(next.textContent).toContain(new Intl.DateTimeFormat('en').format(expiresAt));
        expect(next.textContent).toContain(String(expiresAt.getFullYear()));
    });

    test('the deadline card is red only within 7 days; otherwise a grey line with the next one', () => {
        const { unmount } = renderStream({
            classrooms: [
                classroom({
                    assignmentName: 'ずっと先',
                    expiresAt: new Date(Date.now() + 30 * DAY).toISOString(),
                    unreturnedCount: 0,
                }),
            ],
        });
        expect(byTestId('classroom-board-retention-card')).toHaveAttribute('data-urgent', 'false');
        expect(byTestId('classroom-board-retention-card-none')).toBeInTheDocument();
        expect(byTestId('classroom-board-retention-card-next').textContent).toContain('ずっと先');
        unmount();

        renderStream({
            classrooms: [
                classroom({ assignmentName: 'もうすぐ', expiresAt: new Date(Date.now() + 3 * DAY).toISOString() }),
            ],
        });
        expect(byTestId('classroom-board-retention-card')).toHaveAttribute('data-urgent', 'true');
        expect(byTestId('classroom-board-retention-card-none')).not.toBeInTheDocument();
        fireEvent.click(byTestId('classroom-board-retention-card-item-c1'));
        expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
    });
});

describe('TeacherAssignmentBoard — 「確かめること」 on the stream (#6001)', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const inDays = (n) => new Date(Date.now() + n * DAY).toISOString();
    const row = (classroomId, over = {}) =>
        classroom({ classroomId, assignmentName: classroomId, unreturnedCount: 0, expiresAt: inDays(60), ...over });
    const card = () => byTestId('classroom-board-retention-card');
    const buttons = () => Array.from(card().querySelectorAll('button')).map((b) => b.getAttribute('data-testid'));
    const originalMatchMedia = window.matchMedia;
    afterEach(() => {
        window.matchMedia = originalMatchMedia;
    });

    test('the deadlines come first, then the assignments not returned; one with both is listed twice', () => {
        renderStream({
            classrooms: [
                row('a', { unreturnedCount: 2, sortDate: inDays(-9) }),
                row('both', { unreturnedCount: 3, sortDate: inDays(-2), expiresAt: inDays(5) }),
            ],
            archivedClassrooms: [row('old', { status: 'archived', expiresAt: inDays(2), unreturnedCount: 9 })],
        });
        expect(buttons()).toEqual([
            'classroom-board-retention-card-item-old',
            'classroom-board-retention-card-item-both',
            'classroom-board-check-unreturned-both',
            'classroom-board-check-unreturned-a',
        ]);
        expect(byTestId('classroom-board-check-unreturned-both')).toHaveTextContent('Not returned 3');
        expect(byTestId('classroom-board-retention-card-none')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-check-unknown')).not.toBeInTheDocument();
    });

    test('not returned opens the members of the assignment', () => {
        const onSelectClassroom = jest.fn();
        renderStream({ classrooms: [row('a', { unreturnedCount: 2 })], onSelectClassroom });
        fireEvent.click(byTestId('classroom-board-check-unreturned-a'));
        expect(onSelectClassroom).toHaveBeenCalledWith('a', { tab: 'members' });
    });

    test('a deadline opens the assignment on［授業］; an archived one opens the archived list', () => {
        const { unmount } = renderStream({ classrooms: [row('a', { expiresAt: inDays(2) })] });
        fireEvent.click(byTestId('classroom-board-retention-card-item-a'));
        expect(byTestId('classroom-board-open-a')).toBeInTheDocument();
        unmount();

        renderStream({ archivedClassrooms: [row('old', { status: 'archived', expiresAt: inDays(2) })] });
        fireEvent.click(byTestId('classroom-board-retention-card-item-old'));
        expect(byTestId('classroom-board-restore-old')).toBeInTheDocument();
    });

    test('nothing to check is told only when every count is known', () => {
        const { unmount } = renderStream({ classrooms: [row('a')] });
        expect(byTestId('classroom-board-retention-card-none')).toBeInTheDocument();
        expect(byTestId('classroom-board-check-unknown')).not.toBeInTheDocument();
        unmount();

        renderStream({ classrooms: [row('a'), row('b', { unreturnedCount: undefined })] });
        expect(byTestId('classroom-board-retention-card-none')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-check-unknown')).toBeInTheDocument();
    });

    test('an unknown count is told next to the others, and the next deadline stays', () => {
        renderStream({
            classrooms: [row('a', { unreturnedCount: 1 }), row('b', { unreturnedCount: undefined })],
        });
        expect(buttons()).toEqual(['classroom-board-check-unreturned-a']);
        expect(byTestId('classroom-board-check-unknown')).toBeInTheDocument();
        expect(byTestId('classroom-board-retention-card-next')).toBeInTheDocument();
    });

    test('a class without assignments has nothing to check; while they load it does not say so', () => {
        const { unmount } = renderStream({ classrooms: [] });
        expect(byTestId('classroom-board-retention-card-none')).toBeInTheDocument();
        unmount();

        renderStream({ classrooms: [], classroomsLoaded: false });
        expect(byTestId('classroom-board-retention-card-none')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-check-loading')).toBeInTheDocument();
    });

    test('a list that could not be read is unknown, not nothing to check', () => {
        renderStream({ classrooms: [], classroomsListed: false });
        expect(byTestId('classroom-board-retention-card-none')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-check-unknown')).toBeInTheDocument();
    });

    test.each([
        ['wide: the class and the checks on the left', false, ['stream-band', 'retention-card', 'current', 'stream']],
        ["narrow: one column, today's assignment on top", true, ['current', 'stream-band', 'retention-card', 'stream']],
    ])('%s', (name, narrow, order) => {
        window.matchMedia = jest.fn(() => ({
            matches: narrow,
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            addListener: jest.fn(),
            removeListener: jest.fn(),
        }));
        renderStream({ classrooms: [row('a')] });
        const wanted = order.map((id) => `classroom-board-${id}`);
        const shown = Array.from(document.querySelectorAll('[data-testid]'))
            .map((el) => el.getAttribute('data-testid'))
            .filter((id) => wanted.includes(id));
        expect(shown).toEqual(wanted);
    });
});

describe('TeacherAssignmentBoard — count tags on the rows (#1960)', () => {
    beforeEach(narrowWindow);

    test('a closed row shows only the not-returned count from the list', () => {
        renderBoard({
            classrooms: [classroom({ unreturnedCount: 3 }), classroom({ classroomId: 'c2', unreturnedCount: 0 })],
        });
        expect(byTestId('classroom-board-row-tag-unreturned-c1').textContent).toContain('3');
        expect(byTestId('classroom-board-row-tag-joined-c1')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-row-tags-c2')).not.toBeInTheDocument();
    });

    test('after the summary is loaded, joined and submitted (cleared for a lesson) show on the row', async () => {
        const onLoadAssignmentSummary = jest
            .fn()
            .mockResolvedValueOnce({ submitted: 12, joined: 24, joinedToday: 24, capacity: 40 })
            .mockResolvedValueOnce({ submitted: 0, joined: 30, joinedToday: 30, capacity: 40, lessonCleared: 31 });
        renderBoard({
            onLoadAssignmentSummary,
            classrooms: [classroom(), classroom({ classroomId: 'c2', hasLesson: true })],
        });
        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-tag-joined-c1').textContent).toContain('24/40'));
        expect(byTestId('classroom-board-row-tag-submitted-c1').textContent).toContain('12');
        openRow('c2');
        await waitFor(() => expect(byTestId('classroom-board-row-tag-cleared-c2').textContent).toContain('31'));
        expect(byTestId('classroom-board-row-tag-submitted-c2')).not.toBeInTheDocument();
    });

    test('the lesson date is the local day, not the first 10 characters of the UTC time', () => {
        // The date input stores local midnight, which is the day before in UTC east of Greenwich.
        const sortDate = new Date(2026, 10, 5, 0, 0, 0).toISOString();
        renderBoard({ classrooms: [classroom({ sortDate })] });
        fireEvent.click(byTestId('classroom-board-row-menu-c1'));
        expect(byTestId('classroom-board-date-c1').value).toBe('2026-11-05');
        expect(byTestId('classroom-board-row-date-c1').textContent).toContain('11/5');
    });
});

describe('TeacherAssignmentBoard — the create menu has an icon on each item (#1960)', () => {
    test('every item starts with an icon, and a line separates「トピック」', () => {
        renderBoard({ shared: { handleOpenCatalog: jest.fn(), handleOpenPasscodeImport: jest.fn() } });
        openCreateMenu();
        const list = byTestId('classroom-board-create-menu-list');
        const items = Array.from(list.querySelectorAll('[role="menuitem"]'));
        expect(items.every((el) => el.querySelector('[aria-hidden="true"]'))).toBe(true);
        const hr = list.querySelector('hr');
        expect(hr.nextElementSibling.getAttribute('data-testid')).toBe('classroom-board-create-topic');
    });
});

describe('TeacherAssignmentBoard — みんなの課題 (#2789)', () => {
    const catalogShared = (over = {}) => ({
        showCatalog: true,
        catalogTab: 'all',
        catalogItems: [],
        catalogCursor: null,
        catalogLoading: false,
        sharedDetail: null,
        lastImported: null,
        reportSent: false,
        broadenTarget: null,
        broadenDone: false,
        handleOpenCatalog: jest.fn(),
        handleCloseCatalog: jest.fn(),
        handleCatalogTabChange: jest.fn(),
        handleApplyCatalogFilters: jest.fn(),
        handleLoadMoreCatalog: jest.fn(),
        handleOpenSharedDetail: jest.fn(),
        handleCloseSharedDetail: jest.fn(),
        handleImportShared: jest.fn(),
        handleSetSharedStatus: jest.fn(),
        handleReportShared: jest.fn(),
        handleOpenPasscodeImport: jest.fn(),
        handleOpenShareFor: jest.fn(),
        ...over,
    });

    test('the catalog is a sub view: the board is hidden and the path ends with みんなの課題 (A1)', () => {
        renderStream({ shared: catalogShared() });
        expect(byTestId('shared-catalog')).toBeInTheDocument();
        // The tabs stay (#5832): the catalog is a screen of［授業］.
        expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-board-create-menu')).not.toBeInTheDocument();
        expect(byTestId('classroom-breadcrumbs').textContent).toMatch(/みんなの課題$/);
    });

    test('after an import, a success alert links to the imported assignment (A13)', () => {
        const props = defaultProps();
        renderBoard({
            ...props,
            shared: catalogShared({
                showCatalog: false,
                lastImported: { assignmentName: 'ねこあつめ入門', classroomId: 'c9' },
            }),
        });
        const alert = byTestId('shared-import-success');
        expect(alert).toHaveAttribute('role', 'status');
        expect(alert.textContent).toContain('ねこあつめ入門');
        // A result toast at the bottom left (#3011), outside the board.
        expect(alert.parentElement.id).toBe('classroom-toast-region');
        fireEvent.click(byTestId('shared-import-open'));
        expect(props.onSelectClassroom).toHaveBeenCalledWith('c9');
    });

    test('after an import from the stream, the board goes back to the classwork tab (#3011)', () => {
        const shared = catalogShared({ showCatalog: false });
        const { rerender } = renderStream({ shared });
        expect(byTestId('classroom-board-stream')).toBeInTheDocument();
        rerender(
            <IntlProvider locale="en">
                <TeacherAssignmentBoard
                    {...defaultProps()}
                    shared={{
                        ...shared,
                        showCatalog: false,
                        lastImported: { assignmentName: 'ねこあつめ入門', classroomId: 'c9' },
                    }}
                />
            </IntlProvider>,
        );
        expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('shared-import-success')).toBeInTheDocument();
    });

    test('✕ on the import toast dismisses it (#3011)', () => {
        const handleDismissImported = jest.fn();
        renderBoard({
            shared: catalogShared({
                showCatalog: false,
                handleDismissImported,
                lastImported: { assignmentName: 'ねこあつめ入門', classroomId: 'c9' },
            }),
        });
        fireEvent.click(byTestId('shared-import-success-close'));
        expect(handleDismissImported).toHaveBeenCalledTimes(1);
    });
});

describe('TeacherAssignmentBoard — the open row is kept while class management is hidden (#3254)', () => {
    beforeEach(narrowWindow);

    const summary = { submitted: 3, joined: 5, joinedToday: 5, capacity: 30, descriptionLine: 'ねこを10歩動かそう' };

    test('hiding and showing again opens the same row, with the counts already read', async () => {
        const rowMemory = { hidden: false, rows: null };
        const props = defaultProps();
        props.classrooms = [classroom(), classroom({ classroomId: 'c2', assignmentName: '課題2' })];
        props.onLoadAssignmentSummary = jest.fn().mockResolvedValue(summary);
        const first = renderBoard({ ...props, rowMemory });
        openRow('c2');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c2').textContent).toContain('3'));

        // Hiding: the container marks the memory hidden, then the screen unmounts.
        rowMemory.hidden = true;
        first.unmount();
        rowMemory.hidden = false;
        renderStream({ ...props, initialTab: 'classwork', rowMemory });

        expect(byTestId('classroom-board-row-toggle-c2').getAttribute('aria-expanded')).toBe('true');
        expect(byTestId('classroom-board-row-toggle-c1').getAttribute('aria-expanded')).toBe('false');
        expect(byTestId('classroom-board-row-counts-c2').textContent).toContain('3');
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(1);
    });

    test('counts still loading when hidden are read again for the open row', async () => {
        const rowMemory = { hidden: false, rows: null };
        const props = defaultProps();
        // The first load never lands (the board is hidden before it does); the second one does.
        props.onLoadAssignmentSummary = jest
            .fn()
            .mockReturnValueOnce(new Promise(() => {}))
            .mockResolvedValue(summary);
        const first = renderBoard({ ...props, rowMemory });
        openRow('c1');
        rowMemory.hidden = true;
        first.unmount();
        rowMemory.hidden = false;
        renderStream({ ...props, initialTab: 'classwork', rowMemory });

        expect(byTestId('classroom-board-row-toggle-c1').getAttribute('aria-expanded')).toBe('true');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('3'));
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(2);
    });

    test('a closed row stays closed after a hide', async () => {
        const rowMemory = { hidden: false, rows: null };
        const props = { ...defaultProps(), onLoadAssignmentSummary: jest.fn().mockResolvedValue(summary) };
        const first = renderBoard({ ...props, rowMemory });
        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('3'));
        openRow('c1');
        rowMemory.hidden = true;
        first.unmount();
        rowMemory.hidden = false;
        renderStream({ ...props, initialTab: 'classwork', rowMemory });
        expect(byTestId('classroom-board-row-toggle-c1').getAttribute('aria-expanded')).toBe('false');
    });

    test('coming back from another screen of the class opens the same row, and reads its counts again (#6002)', async () => {
        const rowMemory = { hidden: false, rows: null };
        const props = { ...defaultProps(), onLoadAssignmentSummary: jest.fn().mockResolvedValue(summary) };
        const first = renderBoard({ ...props, rowMemory });
        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('3'));
        first.unmount();
        renderStream({ ...props, initialTab: 'classwork', rowMemory });
        expect(byTestId('classroom-board-row-toggle-c1').getAttribute('aria-expanded')).toBe('true');
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(2);
        await act(async () => {});
    });

    test('another class does not open the row kept for the first one', async () => {
        const rowMemory = { hidden: false, rows: null };
        const props = { ...defaultProps(), onLoadAssignmentSummary: jest.fn().mockResolvedValue(summary) };
        const first = renderBoard({ ...props, rowMemory });
        openRow('c1');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c1').textContent).toContain('3'));
        rowMemory.hidden = true;
        first.unmount();
        rowMemory.hidden = false;
        renderStream({
            ...props,
            group: { groupId: 'g2', name: '情報', year: 2026, topics: [] },
            classrooms: [classroom({ groupId: 'g2' })],
            initialTab: 'classwork',
            rowMemory,
        });
        expect(byTestId('classroom-board-row-toggle-c1').getAttribute('aria-expanded')).toBe('false');
    });

    test('the open-once row from the stream is not opened again by a hide and show', () => {
        const rowMemory = { hidden: false, rows: null };
        const props = { ...defaultProps(), onLoadAssignmentSummary: jest.fn().mockResolvedValue(summary) };
        const onInitialOpenUsed = jest.fn();
        const first = renderStream({
            ...props,
            initialTab: 'classwork',
            initialOpenId: 'c1',
            onInitialOpenUsed,
            rowMemory,
        });
        expect(onInitialOpenUsed).toHaveBeenCalledTimes(1);
        // The teacher closes it, then hides and shows again: it stays closed.
        openRow('c1');
        rowMemory.hidden = true;
        first.unmount();
        rowMemory.hidden = false;
        renderStream({ ...props, initialTab: 'classwork', rowMemory });
        expect(byTestId('classroom-board-row-toggle-c1').getAttribute('aria-expanded')).toBe('false');
        expect(props.onLoadAssignmentSummary).toHaveBeenCalledTimes(1);
    });
});

describe('TeacherAssignmentBoard — the open screen and its fields are kept while hidden (#3243)', () => {
    // Hiding: the container marks the memory hidden, then the screen unmounts.
    const hideAndShow = (first, memory, props) => {
        memory.hidden = true;
        first.unmount();
        memory.hidden = false;
        return renderStream({ initialTab: 'classwork', ...props, screenMemory: memory });
    };

    test('the create screen comes back with the name typed in, for a lesson too', () => {
        const memory = { hidden: false, stores: new Map() };
        const first = renderBoard({ screenMemory: memory });
        clickCreateItem('classroom-board-create-lesson');
        fireEvent.change(byTestId('classroom-board-create-name'), { target: { value: '書きかけ' } });
        hideAndShow(first, memory, {});
        expect(byTestId('classroom-board-create-view')).toHaveTextContent('Create a lesson assignment');
        expect(byTestId('classroom-board-create-name').value).toBe('書きかけ');
    });

    test('the reuse screen comes back with its filter', () => {
        const memory = { hidden: false, stores: new Map() };
        const props = {
            allGroups: [
                { groupId: 'g1', name: '技術', year: 2026 },
                { groupId: 'g2', name: '情報', year: 2026 },
            ],
        };
        const first = renderBoard({ ...props, screenMemory: memory });
        clickCreateItem('classroom-board-reuse');
        fireEvent.change(byTestId('classroom-board-reuse-filter'), { target: { value: 'g2' } });
        hideAndShow(first, memory, props);
        expect(byTestId('classroom-board-reuse-filter').value).toBe('g2');
    });

    test('the class settings inside the class come back with the fields typed in', () => {
        const memory = { hidden: false, stores: new Map() };
        const first = renderStream({ onUpdateGroup: jest.fn(), screenMemory: memory });
        fireEvent.click(byTestId('classroom-board-class-settings'));
        fireEvent.change(byTestId('classroom-class-settings-section'), { target: { value: '2年3組' } });
        hideAndShow(first, memory, { onUpdateGroup: jest.fn() });
        expect(byTestId('classroom-board-settings-view')).toBeInTheDocument();
        expect(byTestId('classroom-class-settings-section').value).toBe('2年3組');
    });

    test('leaving the board while shown, or another class, starts on the board', () => {
        const memory = { hidden: false, stores: new Map() };
        const first = renderBoard({ screenMemory: memory });
        clickCreateItem('classroom-board-create');
        first.unmount();
        renderBoard({ screenMemory: memory });
        expect(byTestId('classroom-board-create-view')).toBeNull();
    });

    test('a hide in one class does not open the create screen of another class', () => {
        const memory = { hidden: false, stores: new Map() };
        const first = renderBoard({ screenMemory: memory });
        clickCreateItem('classroom-board-create');
        hideAndShow(first, memory, {
            group: { groupId: 'g2', name: '情報', year: 2026, topics: [] },
            classrooms: [classroom({ groupId: 'g2' })],
        });
        expect(byTestId('classroom-board-create-view')).toBeNull();
    });
});

describe("TeacherAssignmentBoard — today's assignment and［いまの様子］(#2989)", () => {
    const twoAssignments = () => [
        classroom({ classroomId: 'c1', assignmentName: '課題1', sortDate: '2026-12-01' }),
        classroom({ classroomId: 'c2', assignmentName: '課題2', sortDate: '2026-12-08' }),
    ];

    test("📌 on a row asks once, makes it today's assignment and tells it in a toast", async () => {
        const onUpdateGroup = jest.fn().mockResolvedValue(true);
        const today = todayProps();
        renderBoard({ classrooms: twoAssignments(), onUpdateGroup, today });
        const pin = byTestId('classroom-board-pin-c2');
        expect(pin).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(pin);
        expect(byTestId('classroom-board-pin-confirm')).toHaveTextContent('課題2');
        expect(today.onMakeToday).not.toHaveBeenCalled();
        await act(async () => {
            fireEvent.click(byTestId('classroom-board-pin-confirm-ok'));
        });
        expect(today.onMakeToday).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'c2' }));
        expect(onUpdateGroup).not.toHaveBeenCalled();
        expect(byTestId('classroom-board-pin-confirm')).toBeNull();
        expect(byTestId('classroom-board-pin-toast').textContent).toContain('課題2');
        expect(byTestId('classroom-board-legend').textContent).toContain('📌');
    });

    test('the legend sits below the scrolling list frame so it stays visible (#3582)', () => {
        const many = Array.from({ length: 7 }, (_, i) =>
            classroom({ classroomId: `c${i}`, assignmentName: `課題${i}`, sortDate: `2026-12-0${i + 1}` }),
        );
        renderBoard({ classrooms: many, onUpdateGroup: jest.fn() });
        const list = byTestId('classroom-board-list');
        const legend = byTestId('classroom-board-legend');
        expect(legend).not.toBeNull();
        expect(list.contains(legend)).toBe(false);
        expect(list.nextElementSibling).toBe(legend);
    });

    test("📌 on today's assignment unsets it", async () => {
        const onUpdateGroup = jest.fn().mockResolvedValue(true);
        renderBoard({
            classrooms: twoAssignments(),
            group: { groupId: 'g1', name: '技術', year: 2026, topics: [], todayAssignmentId: 'c1' },
            onUpdateGroup,
        });
        const pin = byTestId('classroom-board-pin-c1');
        expect(pin).toHaveAttribute('aria-pressed', 'true');
        expect(byTestId('classroom-board-current-mark-c1')).toHaveTextContent("Today's assignment");
        await act(async () => {
            fireEvent.click(pin);
        });
        expect(onUpdateGroup).toHaveBeenCalledWith('g1', { todayAssignmentId: null });
    });

    test('no toast when saving failed', async () => {
        const today = todayProps({ onMakeToday: jest.fn().mockResolvedValue(false) });
        renderBoard({ classrooms: twoAssignments(), onUpdateGroup: jest.fn(), today });
        fireEvent.click(byTestId('classroom-board-pin-c1'));
        await act(async () => {
            fireEvent.click(byTestId('classroom-board-pin-confirm-ok'));
        });
        expect(byTestId('classroom-board-pin-toast')).not.toBeInTheDocument();
    });

    test('📌 on an expired assignment cannot be pressed, and an old pin on it does not count (#3875)', () => {
        const expiresAt = new Date(Date.now() - 60 * 1000).toISOString();
        renderBoard({
            classrooms: [
                classroom({ classroomId: 'c1', assignmentName: '課題1', sortDate: '2026-12-01', expiresAt }),
                classroom({ classroomId: 'c2', assignmentName: '課題2', sortDate: '2026-12-08' }),
            ],
            group: { groupId: 'g1', name: '技術', year: 2026, topics: [], todayAssignmentId: 'c1' },
            onUpdateGroup: jest.fn(),
        });
        const pin = byTestId('classroom-board-pin-c1');
        expect(pin).toBeDisabled();
        expect(pin).toHaveAttribute('aria-pressed', 'false');
        expect(byTestId('classroom-board-pin-c2')).not.toBeDisabled();
    });

    test('without onUpdateGroup there is no 📌', () => {
        renderBoard({ classrooms: twoAssignments() });
        expect(byTestId('classroom-board-pin-c1')).not.toBeInTheDocument();
    });

    test('the stream card shows the pinned assignment as「今日の課題」', () => {
        renderStream({
            classrooms: twoAssignments(),
            group: { groupId: 'g1', name: '技術', year: 2026, topics: [], todayAssignmentId: 'c1' },
            onUpdateGroup: jest.fn(),
        });
        expect(byTestId('classroom-board-current-title').textContent).toBe("Today's assignment");
        expect(byTestId('classroom-board-current-name').textContent).toBe('課題1');
    });

    test('without a pin the stream card has the same title「今日の課題」(#5487)', () => {
        renderStream({ classrooms: twoAssignments() });
        expect(byTestId('classroom-board-current-title').textContent).toBe("Today's assignment");
    });

    test('［授業］shows「いま N 人」from the presence', async () => {
        const onLoadGroupPresence = jest.fn().mockResolvedValue([
            { seatNumber: 1, classroomId: 'c2' },
            { seatNumber: 2, classroomId: 'c2' },
        ]);
        renderBoard({ classrooms: twoAssignments(), onLoadGroupPresence });
        await waitFor(() => expect(byTestId('classroom-board-row-tag-now-c2').textContent).toBe('Now 2'));
        expect(byTestId('classroom-board-row-tag-now-c1')).not.toBeInTheDocument();
        expect(onLoadGroupPresence).toHaveBeenCalledWith('g1');
    });

    test('［いまの様子］lists the seats with the open assignment and opens a seat', async () => {
        const onLoadGroupPresence = jest.fn().mockResolvedValue([{ seatNumber: 2, classroomId: 'c1' }]);
        const onSelectClassroom = jest.fn();
        renderStream({
            classrooms: twoAssignments(),
            group: { groupId: 'g1', name: '技術', year: 2026, topics: [], studentCount: 3 },
            onLoadGroupPresence,
            onSelectClassroom,
        });
        fireEvent.click(byTestId('classroom-board-tab-now'));
        await waitFor(() => expect(byTestId('classroom-board-now-grid')).toBeInTheDocument());
        expect(byTestId('classroom-board-now-seat-1').textContent).toContain('—');
        expect(byTestId('classroom-board-now-seat-2').textContent).toContain('課題1');
        expect(byTestId('classroom-board-now-seat-3')).toBeInTheDocument();
        expect(byTestId('classroom-board-now-legend-c1').textContent).toContain('(1)');
        fireEvent.click(byTestId('classroom-board-now-seat-2'));
        expect(onSelectClassroom).toHaveBeenCalledWith('c1', { seatNumber: 2 });
    });

    test('［いまの様子］reads again every 30 seconds while open', async () => {
        jest.useFakeTimers();
        try {
            const onLoadGroupPresence = jest.fn().mockResolvedValue([]);
            renderStream({ classrooms: twoAssignments(), onLoadGroupPresence, initialTab: 'now' });
            await act(async () => {});
            expect(onLoadGroupPresence).toHaveBeenCalledTimes(1);
            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
            });
            expect(onLoadGroupPresence).toHaveBeenCalledTimes(2);
        } finally {
            jest.useRealTimers();
        }
    });

    test('a failed read says so on the tab', async () => {
        const onLoadGroupPresence = jest.fn().mockResolvedValue(null);
        renderStream({ classrooms: twoAssignments(), onLoadGroupPresence, initialTab: 'now' });
        await waitFor(() => expect(byTestId('classroom-board-now-failed')).toBeInTheDocument());
    });

    test('［授業］reads the counts of the rows students have open, without opening them (#3849)', async () => {
        narrowWindow();
        // Today's assignment is pinned to c2 so that the row students have open (c1) is not
        // also today's one by its lesson date, whatever the date the test runs on.
        const classrooms = [
            ...twoAssignments(),
            classroom({ classroomId: 'c3', assignmentName: '課題3', sortDate: '2026-11-24' }),
        ];
        const onLoadGroupPresence = jest.fn().mockResolvedValue([{ seatNumber: 2, classroomId: 'c1' }]);
        const onLoadAssignmentSummary = jest
            .fn()
            .mockResolvedValue({ joined: 1, joinedToday: 1, capacity: 32, submitted: 0 });
        renderBoard({
            classrooms,
            group: { groupId: 'g1', name: '技術', year: 2026, topics: [], todayAssignmentId: 'c2' },
            onLoadGroupPresence,
            onLoadAssignmentSummary,
            onUpdateGroup: jest.fn(),
        });
        await waitFor(() => expect(byTestId('classroom-board-row-tag-joined-c1').textContent).toContain('1/32'));
        expect(onLoadAssignmentSummary).toHaveBeenCalledTimes(2);
        expect(onLoadAssignmentSummary).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'c1' }));
        expect(onLoadAssignmentSummary).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'c2' }));
        expect(byTestId('classroom-board-row-tag-joined-c3')).not.toBeInTheDocument();
    });

    test("［授業］also reads today's assignment, where students move to (#3849)", async () => {
        narrowWindow();
        const onLoadGroupPresence = jest.fn().mockResolvedValue([]);
        const onLoadAssignmentSummary = jest
            .fn()
            .mockResolvedValue({ joined: 1, joinedToday: 1, capacity: 32, submitted: 0 });
        renderBoard({
            classrooms: twoAssignments(),
            group: { groupId: 'g1', name: '技術', year: 2026, topics: [], todayAssignmentId: 'c1' },
            onLoadGroupPresence,
            onLoadAssignmentSummary,
            onUpdateGroup: jest.fn(),
        });
        await waitFor(() => expect(byTestId('classroom-board-row-tag-joined-c1').textContent).toContain('1/32'));
        expect(onLoadAssignmentSummary).toHaveBeenCalledTimes(1);
    });

    test('［いまの様子］reading every 30 seconds does not read the counts (#3849)', async () => {
        jest.useFakeTimers();
        try {
            const onLoadGroupPresence = jest.fn().mockResolvedValue([{ seatNumber: 1, classroomId: 'c1' }]);
            const onLoadAssignmentSummary = jest
                .fn()
                .mockResolvedValue({ joined: 1, joinedToday: 1, capacity: 32, submitted: 0 });
            renderStream({
                classrooms: twoAssignments(),
                onLoadGroupPresence,
                onLoadAssignmentSummary,
                initialTab: 'now',
            });
            await act(async () => {});
            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
            });
            expect(onLoadGroupPresence).toHaveBeenCalledTimes(2);
            expect(onLoadAssignmentSummary).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });

    test('without onLoadGroupPresence there is no［いまの様子］tab', () => {
        renderStream({ classrooms: twoAssignments() });
        expect(byTestId('classroom-board-tab-now')).not.toBeInTheDocument();
    });
});

describe('TeacherAssignmentBoard — 標準課題 (#3036)', () => {
    const INDEX = {
        units: [
            {
                name: 'chat',
                version: '0.1.1',
                title: 'チャットを作ろう',
                schoolType: 'jhs',
                times: [
                    { id: 'chat-intro', name: 'intro', number: 1, title: '1 時間め' },
                    { id: 'chat-input-output', name: 'input-output', number: 2, title: '2 時間め' },
                ],
            },
        ],
    };
    const ASSIGNMENT = (time) => ({
        id: time.id,
        unit: 'chat',
        name: time.name,
        version: '0.1.1',
        title: time.title,
        goal: 'めあての文',
        hours: 1,
        starter: null,
        submit: { project: '01_れんしゅう' },
        files: [
            { file: 'student/worksheet.pdf', kind: 'worksheet', audience: 'student' },
            { file: 'teacher/worksheet.pdf', kind: 'worksheet', audience: 'teacher' },
        ],
    });
    beforeEach(() => {
        resetStandardIndexCache();
        global.fetch = jest.fn((url) => {
            let body = {};
            if (url.endsWith('index.json')) body = INDEX;
            else {
                const time = INDEX.units[0].times.find((t) => url.endsWith(`/chat/v0.1.1/${t.name}/assignment.json`));
                body = ASSIGNMENT(time);
            }
            return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
        });
    });
    afterEach(() => {
        delete global.fetch;
    });

    test('「確かめること」 says which session of the unit the assignment is (#6001)', async () => {
        renderStream({
            classrooms: [
                classroom({
                    assignmentName: '入力と出力',
                    standardSource: { id: 'chat-input-output', version: '0.1.1' },
                    unreturnedCount: 3,
                }),
                // The number is shown when the class has more than one session of the unit.
                classroom({ classroomId: 'c2', standardSource: { id: 'chat-intro', version: '0.1.1' } }),
            ],
        });
        await waitFor(() =>
            expect(byTestId('classroom-board-check-unreturned-c1')).toHaveTextContent('Session 2: 入力と出力'),
        );
    });

    test('「標準課題」 sits after「レッスン」 only when the board can create from it', () => {
        renderBoard();
        openCreateMenu();
        expect(byTestId('classroom-board-create-standard')).not.toBeInTheDocument();
    });

    test('a whole unit: the series checkbox, the detail, then［2 件を作成］', async () => {
        const onCreateFromStandard = jest.fn(() => Promise.resolve({ made: 2, found: 0 }));
        renderBoard({ onCreateFromStandard });
        openCreateMenu();
        const items = [...document.querySelectorAll('[data-testid^="classroom-board-create"]')].map((el) =>
            el.getAttribute('data-testid'),
        );
        expect(items.indexOf('classroom-board-create-standard')).toBe(
            items.indexOf('classroom-board-create-lesson') + 1,
        );
        fireEvent.click(byTestId('classroom-board-create-standard'));
        expect(byTestId('classroom-standard-view')).toBeInTheDocument();

        await waitFor(() => expect(byTestId('classroom-standard-detail-goal')).toHaveTextContent('めあての文'));
        // 先生用の資料には「先生だけ」の札。
        expect(byTestId('classroom-standard-detail-files')).toHaveTextContent('Teacher only');
        expect(byTestId('classroom-standard-create')).toHaveTextContent('Create');

        fireEvent.click(byTestId('classroom-standard-series-check-chat'));
        expect(byTestId('classroom-standard-create')).toHaveTextContent('Create 2');
        await act(async () => {
            fireEvent.click(byTestId('classroom-standard-create'));
        });
        await waitFor(() => expect(onCreateFromStandard).toHaveBeenCalled());
        const [group, creations] = onCreateFromStandard.mock.calls[0];
        expect(group.groupId).toBe('g1');
        expect(creations.map((c) => c.standardSource)).toEqual([
            { id: 'chat-intro', version: '0.1.1' },
            { id: 'chat-input-output', version: '0.1.1' },
        ]);
        expect(creations.map((c) => c.topic)).toEqual(['チャットを作ろう', 'チャットを作ろう']);
        expect(creations[0].pages[0].text).toContain('/assignments/chat/v0.1.1/intro/student/worksheet.pdf');
        expect(creations[0].pages[0].text).toContain('/assignments/chat/#intro');
        expect(creations[0].pages[0].text).not.toContain('teacher/');
        await waitFor(() => expect(byTestId('classroom-standard-success')).toBeInTheDocument());
        expect(byTestId('classroom-standard-success')).toHaveTextContent(
            'Created 2 assignments (in the order of the unit)',
        );
        expect(byTestId('classroom-standard-view')).not.toBeInTheDocument();
    });

    test('the previous editions are open for the assignments in the class, not for the archived ones (#5550)', async () => {
        const [CHAT] = INDEX.units;
        const next = {
            ...CHAT,
            name: 'chat-2027',
            times: [{ ...CHAT.times[0], id: 'chat-2027-intro' }],
            replaces: { unit: 'chat', from: '2000-01-01' },
        };
        global.fetch = jest.fn((url) =>
            Promise.resolve({
                ok: true,
                json: () =>
                    Promise.resolve(url.endsWith('index.json') ? { units: [CHAT, next] } : ASSIGNMENT(CHAT.times[0])),
            }),
        );
        const made = { standardSource: { id: 'chat-intro', version: '0.1.1' } };
        const openStandard = async (props) => {
            const { unmount } = renderBoard({ onCreateFromStandard: jest.fn(), ...props });
            openCreateMenu();
            fireEvent.click(byTestId('classroom-board-create-standard'));
            await waitFor(() => expect(byTestId('classroom-standard-previous')).toBeInTheDocument());
            const isOpen = byTestId('classroom-standard-previous').open;
            unmount();
            return isOpen;
        };
        const archived = classroom({ classroomId: 'c9', status: 'archived', ...made });
        expect(await openStandard({ classrooms: [classroom()], archivedClassrooms: [archived] })).toBe(false);
        expect(await openStandard({ classrooms: [classroom(made)] })).toBe(true);
    });

    test('a created hour is marked and left out of the unit, and the alert says so (#3432)', async () => {
        const onCreateFromStandard = jest.fn(() => Promise.resolve({ made: 1, found: 0 }));
        renderBoard({
            onCreateFromStandard,
            classrooms: [classroom({ standardSource: { id: 'chat-intro', version: '0.1.1' } })],
        });
        openCreateMenu();
        fireEvent.click(byTestId('classroom-board-create-standard'));
        await waitFor(() => expect(byTestId('classroom-standard-created-chat-intro')).toBeInTheDocument());
        expect(byTestId('classroom-standard-created-chat-input-output')).not.toBeInTheDocument();
        fireEvent.click(byTestId('classroom-standard-series-check-chat'));
        expect(byTestId('classroom-standard-create')).toHaveTextContent('Create 1');
        await act(async () => {
            fireEvent.click(byTestId('classroom-standard-create'));
        });
        await waitFor(() => expect(onCreateFromStandard).toHaveBeenCalled());
        expect(onCreateFromStandard.mock.calls[0][1].map((c) => c.standardSource.id)).toEqual(['chat-input-output']);
        await waitFor(() => expect(byTestId('classroom-standard-success')).toBeInTheDocument());
        expect(byTestId('classroom-standard-success')).toHaveTextContent(
            'Created 1 assignment. 1 already created was not created again.',
        );
    });

    test('chosen ones that were there already are told, not left without an answer (#5416)', async () => {
        const createOne = async (result) => {
            const { unmount } = renderBoard({ onCreateFromStandard: jest.fn(() => Promise.resolve(result)) });
            openCreateMenu();
            fireEvent.click(byTestId('classroom-board-create-standard'));
            await waitFor(() => expect(byTestId('classroom-standard-detail-goal')).toBeInTheDocument());
            fireEvent.click(byTestId('classroom-standard-series-check-chat'));
            await act(async () => {
                fireEvent.click(byTestId('classroom-standard-create'));
            });
            await waitFor(() => expect(byTestId('classroom-standard-success')).toBeInTheDocument());
            const text = byTestId('classroom-standard-success').textContent;
            expect(byTestId('classroom-standard-view')).not.toBeInTheDocument();
            unmount();
            return text;
        };
        expect(await createOne({ made: 0, found: 2 })).toBe('✓ The 2 assignments you chose are already created.');
        expect(await createOne({ made: 1, found: 1 })).toContain(
            'Created 1 assignment. 1 already created was not created again.',
        );
    });

    describe('the first one made is opened on［授業］ (#6000)', () => {
        beforeEach(narrowWindow);

        const scrolled = jest.fn();
        beforeEach(() => {
            scrolled.mockReset();
            Element.prototype.scrollIntoView = function () {
                scrolled(this.getAttribute('data-testid'));
            };
        });
        afterEach(() => {
            delete Element.prototype.scrollIntoView;
        });
        const undecided = { topic: '単元', lessonDateUndecided: true };
        const classrooms = [
            classroom(),
            classroom({ classroomId: 's1', assignmentName: '第1時', ...undecided }),
            classroom({ classroomId: 's2', assignmentName: '第2時', ...undecided }),
        ];
        const group = { ...defaultProps().group, topics: ['単元'] };
        const create = async (result, { prepare, onLoadAssignmentSummary } = {}) => {
            renderBoard({
                classrooms,
                group,
                onCreateFromStandard: jest.fn(() => Promise.resolve(result)),
                onLoadAssignmentSummary,
            });
            if (prepare) prepare();
            clickCreateItem('classroom-board-create-standard');
            await waitFor(() => expect(byTestId('classroom-standard-detail-goal')).toBeInTheDocument());
            fireEvent.click(byTestId('classroom-standard-series-check-chat'));
            scrolled.mockReset();
            await act(async () => {
                fireEvent.click(byTestId('classroom-standard-create'));
            });
        };
        const openRows = () =>
            classrooms
                .map((c) => c.classroomId)
                .filter((id) => {
                    const toggle = byTestId(`classroom-board-row-toggle-${id}`);
                    return toggle && toggle.getAttribute('aria-expanded') === 'true';
                });

        test.each([
            ['several', { made: 2, found: 0, firstId: 's1' }, 's1'],
            ['only one', { made: 1, found: 0, firstId: 's2' }, 's2'],
        ])('%s: its row is open, with its counts read, and in sight', async (_name, result, id) => {
            const onLoadAssignmentSummary = jest.fn(() => Promise.resolve(null));
            await create(result, { onLoadAssignmentSummary });
            expect(openRows()).toEqual([id]);
            expect(scrolled).toHaveBeenCalledWith(`classroom-board-row-${id}`);
            expect(onLoadAssignmentSummary.mock.calls.map(([c]) => c.classroomId)).toEqual([id]);
        });

        test('another row was open: it closes', async () => {
            await create({ made: 2, found: 0, firstId: 's1' }, { prepare: () => openRow('c1') });
            expect(openRows()).toEqual(['s1']);
        });

        test('its row was open already (left empty, and filled in now): it stays open', async () => {
            await create({ made: 2, found: 0, firstId: 's1' }, { prepare: () => openRow('s1') });
            expect(openRows()).toEqual(['s1']);
        });

        test('「これからの課題」 was closed: it is opened', async () => {
            await create(
                { made: 2, found: 0, firstId: 's1' },
                { prepare: () => fireEvent.click(byTestId('classroom-board-later-toggle-単元')) },
            );
            expect(openRows()).toEqual(['s1']);
            expect(scrolled).toHaveBeenCalledWith('classroom-board-row-s1');
        });

        test('nothing was made (all were there already): no row is opened', async () => {
            await create({ made: 0, found: 2, firstId: null });
            expect(byTestId('classroom-standard-success')).toBeInTheDocument();
            expect(openRows()).toEqual([]);
        });
    });

    describe('another tab is creating assignments (#5457)', () => {
        const press = () =>
            act(async () => {
                fireEvent.click(byTestId('classroom-standard-create'));
            });
        const pressWhileBusy = async (onCreateFromStandard) => {
            renderBoard({ onCreateFromStandard });
            openCreateMenu();
            fireEvent.click(byTestId('classroom-board-create-standard'));
            await waitFor(() => expect(byTestId('classroom-standard-detail-goal')).toBeInTheDocument());
            fireEvent.click(byTestId('classroom-standard-series-check-chat'));
            await press();
        };
        const busy = { made: 0, found: 0, busy: true };

        test('it is told as a status, the checks stay, and pressing again clears it and creates', async () => {
            let answer;
            const onCreateFromStandard = jest
                .fn()
                .mockResolvedValueOnce(busy)
                .mockImplementationOnce(
                    () =>
                        new Promise((resolve) => {
                            answer = resolve;
                        }),
                );
            await pressWhileBusy(onCreateFromStandard);
            const told = byTestId('classroom-standard-busy');
            expect(told).toHaveAttribute('role', 'status');
            expect(told).toHaveTextContent('They are being created in another tab.');
            expect(byTestId('classroom-error')).not.toBeInTheDocument();
            expect(byTestId('classroom-standard-create')).toHaveTextContent('Create 2');
            expect(byTestId('classroom-standard-create')).toBeEnabled();

            await press();
            expect(onCreateFromStandard).toHaveBeenCalledTimes(2);
            expect(byTestId('classroom-standard-busy')).not.toBeInTheDocument();
            await act(async () => answer({ made: 1, found: 1 }));
            expect(byTestId('classroom-standard-success')).toBeInTheDocument();
        });

        test('it takes the place of the count, right before the pressed button (#5460)', async () => {
            await pressWhileBusy(jest.fn().mockResolvedValueOnce(busy).mockResolvedValueOnce({ made: 0, found: 0 }));
            expect(byTestId('classroom-standard-create').previousElementSibling).toBe(
                byTestId('classroom-standard-busy'),
            );
            expect(byTestId('classroom-standard-summary')).not.toBeInTheDocument();

            await press();
            expect(byTestId('classroom-standard-create').previousElementSibling).toBe(
                byTestId('classroom-standard-summary'),
            );
            expect(byTestId('classroom-standard-summary')).toHaveTextContent('2 chosen');
        });

        test('with nothing checked, the footer asks to check instead: the button cannot be pressed (#5460)', async () => {
            await pressWhileBusy(jest.fn(() => Promise.resolve(busy)));
            fireEvent.click(byTestId('classroom-standard-series-check-chat'));
            expect(byTestId('classroom-standard-summary')).toHaveTextContent('Check the hours to create.');
            expect(byTestId('classroom-standard-busy')).not.toBeInTheDocument();
        });

        test('it is gone after leaving the screen', async () => {
            await pressWhileBusy(jest.fn(() => Promise.resolve(busy)));
            expect(byTestId('classroom-standard-busy')).toBeInTheDocument();
            fireEvent.click(byTestId('classroom-standard-cancel'));
            openCreateMenu();
            fireEvent.click(byTestId('classroom-board-create-standard'));
            await waitFor(() => expect(byTestId('classroom-standard-detail-goal')).toBeInTheDocument());
            expect(byTestId('classroom-standard-busy')).not.toBeInTheDocument();
        });

        test('a failure (nothing made, not busy) does not say so', async () => {
            await pressWhileBusy(jest.fn(() => Promise.resolve({ made: 0, found: 0 })));
            expect(byTestId('classroom-standard-view')).toBeInTheDocument();
            expect(byTestId('classroom-standard-busy')).not.toBeInTheDocument();
        });
    });

    test('the kept version is only the version: no id, no folder, no link (#3413, #3433)', async () => {
        renderBoard({ onCreateFromStandard: jest.fn(() => Promise.resolve({ made: 1, found: 0 })) });
        openCreateMenu();
        fireEvent.click(byTestId('classroom-board-create-standard'));
        await waitFor(() =>
            expect(byTestId('classroom-standard-detail-version')).toHaveTextContent(
                'Standard assignment version 0.1.1',
            ),
        );
        const version = byTestId('classroom-standard-detail-version');
        expect(version).not.toHaveTextContent('chat-intro');
        expect(version).not.toHaveTextContent('/assignments/');
        expect(version.querySelector('a')).toBeNull();
    });

    test('the detail heading writes "Session" as the row mark does (#3433)', async () => {
        renderBoard({ onCreateFromStandard: jest.fn(() => Promise.resolve({ made: 1, found: 0 })) });
        openCreateMenu();
        fireEvent.click(byTestId('classroom-board-create-standard'));
        await waitFor(() => expect(byTestId('classroom-standard-detail')).toHaveTextContent('· Session 1'));
    });

    test('the lesson is written as on［違いを見る］, with the narrowed challenges (#3413)', async () => {
        const plain = global.fetch;
        global.fetch = jest.fn((url) =>
            url.endsWith('assignment.json')
                ? plain(url)
                      .then((r) => r.json())
                      .then((body) => ({
                          ok: true,
                          json: () =>
                              Promise.resolve({
                                  ...body,
                                  lessons: [
                                      {
                                          course: 'chat-wo-tsukurou',
                                          lessons: ['chat-l3'],
                                          challenges: ['chat-l3-local-message'],
                                      },
                                  ],
                              }),
                      }))
                : plain(url),
        );
        renderBoard({ onCreateFromStandard: jest.fn(() => Promise.resolve({ made: 1, found: 0 })) });
        openCreateMenu();
        fireEvent.click(byTestId('classroom-board-create-standard'));
        await waitFor(() =>
            expect(byTestId('classroom-standard-detail-lesson')).toHaveTextContent(/lesson \d+ \(challenge \d+\)/),
        );
        expect(byTestId('classroom-standard-detail-lesson')).not.toHaveTextContent('chat-l3');
    });

    test('one created: no "in the order of the unit" (#3413)', async () => {
        const onCreateFromStandard = jest.fn(() => Promise.resolve({ made: 1, found: 0 }));
        renderBoard({ onCreateFromStandard });
        openCreateMenu();
        fireEvent.click(byTestId('classroom-board-create-standard'));
        await waitFor(() => expect(byTestId('classroom-standard-detail-goal')).toHaveTextContent('めあての文'));
        // 何もチェックしていなければ作れない（#3467）。1 つにチェックを入れて作る。
        expect(byTestId('classroom-standard-create')).toBeDisabled();
        fireEvent.click(byTestId('classroom-standard-item-check-chat-intro'));
        await act(async () => {
            fireEvent.click(byTestId('classroom-standard-create'));
        });
        await waitFor(() => expect(byTestId('classroom-standard-success')).toBeInTheDocument());
        expect(byTestId('classroom-standard-success')).toHaveTextContent('Created 1 assignment.');
        expect(byTestId('classroom-standard-success')).not.toHaveTextContent('order of the unit');
    });

    test('rows and topic headings of assignments from the standard assignments carry the marks', async () => {
        const std = (id, timeId) =>
            classroom({
                classroomId: id,
                topic: 'チャットを作ろう',
                standardSource: { id: timeId, version: '0.1.1' },
            });
        renderBoard({
            classrooms: [std('s1', 'chat-intro'), std('s2', 'chat-input-output'), classroom()],
            group: { groupId: 'g1', name: '技術', year: 2026, topics: ['チャットを作ろう'] },
        });
        // 番号は目録（index.json）で引く（#3442）。
        await waitFor(() => expect(byTestId('classroom-board-standard-mark-s2')).toHaveTextContent('Session 2'));
        expect(byTestId('classroom-board-standard-mark-s1')).toHaveTextContent('Session 1');
        expect(byTestId('classroom-board-standard-mark-c1')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-section-standard-チャットを作ろう')).toBeInTheDocument();
        expect(byTestId('classroom-board-section-standard-none')).not.toBeInTheDocument();
    });

    test('only one session of a unit: no mark on the row (#3424)', async () => {
        const std = (id) =>
            classroom({
                classroomId: id,
                standardSource: { id: 'chat-intro', version: '0.1.1' },
            });
        renderBoard({ classrooms: [std('s1'), std('s2')] });
        await waitFor(() => expect(global.fetch).toHaveBeenCalled());
        await act(async () => {});
        expect(byTestId('classroom-board-standard-mark-s1')).not.toBeInTheDocument();
        expect(byTestId('classroom-board-standard-mark-s2')).not.toBeInTheDocument();
    });

    describe('lesson dates left undecided (#3470)', () => {
        const std = (id, timeId, over = {}) =>
            classroom({
                classroomId: id,
                topic: 'チャットを作ろう',
                standardSource: { id: timeId, version: '0.1.1' },
                ...over,
            });
        const group = { groupId: 'g1', name: '技術', year: 2026, topics: ['チャットを作ろう'] };

        test('the row says the lesson date is undecided, below the dated ones in the order of the sessions', async () => {
            renderBoard({
                group,
                classrooms: [
                    std('s2', 'chat-input-output', {
                        sortDate: '2026-12-12T00:00:02.000Z',
                        lessonDateUndecided: true,
                    }),
                    std('s1', 'chat-intro', { sortDate: '2026-12-12T00:00:01.000Z', lessonDateUndecided: true }),
                    classroom({ classroomId: 'c9', topic: 'チャットを作ろう', sortDate: '2026-12-01T00:00:00.000Z' }),
                ],
            });
            await waitFor(() => expect(byTestId('classroom-board-standard-mark-s2')).toBeInTheDocument());
            expect(byTestId('classroom-board-row-date-undecided-s1')).toHaveTextContent('Lesson dateUndecided');
            expect(byTestId('classroom-board-row-date-s1')).not.toBeInTheDocument();
            expect(byTestId('classroom-board-row-date-c9')).toBeInTheDocument();
            const rows = [...document.querySelectorAll('[data-testid^="classroom-board-row-toggle-"]')].map((el) =>
                el.getAttribute('data-testid').replace('classroom-board-row-toggle-', ''),
            );
            expect(rows).toEqual(['c9', 's1', 's2']);
        });

        test('picking a date in the ⋮ decides it; a dated one can be made undecided again', () => {
            const onUpdateAssignmentMeta = jest.fn();
            renderBoard({
                group,
                onUpdateAssignmentMeta,
                classrooms: [
                    std('s1', 'chat-intro', { lessonDateUndecided: true }),
                    std('s2', 'chat-input-output', { sortDate: '2026-12-19T00:00:00.000Z' }),
                ],
            });
            fireEvent.click(byTestId('classroom-board-row-menu-s1'));
            expect(byTestId('classroom-board-date-s1').value).toBe('');
            expect(byTestId('classroom-board-date-undecide-s1')).not.toBeInTheDocument();
            fireEvent.change(byTestId('classroom-board-date-s1'), { target: { value: '2026-12-12' } });
            expect(onUpdateAssignmentMeta).toHaveBeenCalledWith('s1', {
                sortDate: new Date('2026-12-12T00:00:00').toISOString(),
                lessonDateUndecided: false,
            });
            fireEvent.click(byTestId('classroom-board-row-menu-s2'));
            fireEvent.click(byTestId('classroom-board-date-undecide-s2'));
            expect(onUpdateAssignmentMeta).toHaveBeenCalledWith('s2', { lessonDateUndecided: true });
        });

        test('an ordinary assignment cannot be made undecided', () => {
            renderBoard();
            fireEvent.click(byTestId('classroom-board-row-menu-c1'));
            expect(byTestId('classroom-board-date-c1')).toBeInTheDocument();
            expect(byTestId('classroom-board-date-undecide-c1')).not.toBeInTheDocument();
        });
    });

    describe('the empty board leads to the standard assignments (#3430)', () => {
        test('［授業］: the hint and the secondary button sit under the empty text', () => {
            renderBoard({ classrooms: [], onCreateFromStandard: jest.fn() });
            expect(byTestId('classroom-board-empty')).toBeInTheDocument();
            expect(byTestId('classroom-board-empty-standard')).toHaveTextContent(
                'You can create a whole unit of assignments at once from the standard assignments.',
            );
            expect(byTestId('classroom-board-empty-standard-open')).toHaveTextContent(
                'Create from standard assignments',
            );
            fireEvent.click(byTestId('classroom-board-empty-standard-open'));
            expect(byTestId('classroom-standard-view')).toBeInTheDocument();
        });

        test('［ストリーム］: in the empty list; it opens the screen of［授業］', () => {
            renderStream({ classrooms: [], onCreateFromStandard: jest.fn() });
            expect(byTestId('classroom-board-stream-empty')).toBeInTheDocument();
            // 「今日の課題」 keeps only its own text (the human chose the list, #3430).
            expect(byTestId('classroom-board-current')).not.toHaveTextContent('standard assignments');
            fireEvent.click(byTestId('classroom-board-stream-empty-standard-open'));
            expect(byTestId('classroom-standard-view')).toBeInTheDocument();
            fireEvent.click(byTestId('classroom-standard-cancel'));
            expect(byTestId('classroom-board-list')).toBeInTheDocument();
            expect(byTestId('classroom-board-tab-classwork')).toHaveAttribute('aria-selected', 'true');
        });

        test('［授業］: a class with only topics has no assignment either', () => {
            renderBoard({
                group: { groupId: 'g1', name: '技術', year: 2026, topics: ['第1回'] },
                classrooms: [],
                onCreateFromStandard: jest.fn(),
            });
            expect(byTestId('classroom-board-section-第1回')).toBeInTheDocument();
            expect(byTestId('classroom-board-empty-standard')).toBeInTheDocument();
        });

        test('the button is disabled while a request runs, as［＋ 作成 ▾］', () => {
            renderBoard({ classrooms: [], isLoading: true, onCreateFromStandard: jest.fn() });
            expect(byTestId('classroom-board-empty-standard-open')).toBeDisabled();
        });

        test('no button when the board cannot create from them', () => {
            renderBoard({ classrooms: [] });
            expect(byTestId('classroom-board-empty-standard')).not.toBeInTheDocument();
        });

        test('no button when there are assignments', () => {
            renderBoard({ onCreateFromStandard: jest.fn() });
            expect(byTestId('classroom-board-empty-standard')).not.toBeInTheDocument();
        });
    });
});

describe('TeacherAssignmentBoard — while the assignments load (#3572)', () => {
    test('the stream shows the loading shape, not "nothing here" nor "no assignments"', () => {
        renderStream({ classrooms: [], classroomsLoaded: false });
        expect(byTestId('classroom-board-stream-empty')).toBeNull();
        expect(byTestId('classroom-board-current-empty')).toBeNull();
        expect(byTestId('classroom-board-stream-loading')).toHaveAttribute('aria-busy', 'true');
        expect(byTestId('classroom-board-current-loading')).toHaveAttribute('aria-busy', 'true');
    });

    test('Classwork shows the loading shape, not "no assignments"', () => {
        renderBoard({ classrooms: [], classroomsLoaded: false });
        expect(byTestId('classroom-board-empty')).toBeNull();
        expect(byTestId('classroom-board-list-loading')).toHaveAttribute('aria-busy', 'true');
    });

    test('says the class has no assignment once they arrived', () => {
        renderStream({ classrooms: [], classroomsLoaded: true });
        expect(byTestId('classroom-board-stream-loading')).toBeNull();
        expect(byTestId('classroom-board-stream-empty')).toBeInTheDocument();
        expect(byTestId('classroom-board-current-empty')).toBeInTheDocument();
    });
});

describe('TeacherAssignmentBoard — the same order as the student list (#3809)', () => {
    const local = (y, m, d) => new Date(y, m - 1, d, 9).toISOString();
    const rowIds = (container) =>
        [...container.querySelectorAll('[data-testid^="classroom-board-row-toggle-"]')].map((el) =>
            el.getAttribute('data-testid').replace('classroom-board-row-toggle-', ''),
        );

    beforeEach(() => {
        jest.useFakeTimers({ now: new Date(2026, 11, 14, 8, 45), doNotFake: ['nextTick', 'setImmediate'] });
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    test('a unit made with every lesson date undecided is all in the open "Upcoming assignments"', () => {
        const und = (id, at) =>
            classroom({ classroomId: id, topic: '単元', sortDate: at, lessonDateUndecided: true });
        renderBoard({
            classrooms: [
                und('s2', new Date(2026, 11, 14, 9).toISOString()),
                und('s1', new Date(2026, 11, 14, 8).toISOString()),
            ],
            group: { groupId: 'g1', name: '技術', year: 2026, topics: ['単元'] },
        });
        const toggle = byTestId('classroom-board-later-toggle-単元');
        expect(toggle).toHaveTextContent('Upcoming assignments (2)');
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(rowIds(byTestId('classroom-board-later-list-単元'))).toEqual(['s1', 's2']);
        // 先生は閉じられる。
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(byTestId('classroom-board-later-list-単元')).not.toBeInTheDocument();
    });

    test('today, past ones newest first, then the upcoming ones', () => {
        renderBoard({
            classrooms: [
                classroom({ classroomId: 'd7', sortDate: local(2026, 12, 7) }),
                classroom({ classroomId: 'd21', sortDate: local(2026, 12, 21) }),
                classroom({ classroomId: 'd14', sortDate: local(2026, 12, 14) }),
                classroom({ classroomId: 'und', sortDate: local(2026, 12, 1), lessonDateUndecided: true }),
            ],
        });
        const section = byTestId('classroom-board-section-none');
        expect(rowIds(section)).toEqual(['d14', 'd7', 'd21', 'und']);
        expect(rowIds(byTestId('classroom-board-later-list-none'))).toEqual(['d21', 'und']);
        expect(byTestId('classroom-board-later-toggle-none')).toHaveTextContent('Upcoming assignments (2)');
    });

    test('no "Upcoming assignments" heading when nothing is upcoming', () => {
        renderBoard({ classrooms: [classroom({ classroomId: 'd7', sortDate: local(2026, 12, 7) })] });
        expect(byTestId('classroom-board-later-toggle-none')).not.toBeInTheDocument();
    });
});

describe('TeacherAssignmentBoard — the current assignment with no lesson today (#4364)', () => {
    // 3 日前の授業日（利用者の時間帯の 0 時）。今日の授業日の課題は無い。
    const daysAgo = (n) => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - n);
        return d.toISOString();
    };
    const rowIds = () =>
        [...document.querySelectorAll('[data-testid^="classroom-board-row-"]')]
            .map((el) => el.dataset.testid)
            .filter((id) => /^classroom-board-row-c\d$/.test(id));
    const classrooms = [
        classroom({ classroomId: 'c1', assignmentName: 'い', sortDate: daysAgo(3) }),
        classroom({ classroomId: 'c2', assignmentName: 'あ', sortDate: daysAgo(3) }),
        classroom({ classroomId: 'c3', assignmentName: 'う', sortDate: daysAgo(7) }),
    ];

    test('today’s one is first with the「今日の課題」mark, like the band of the student list', () => {
        renderBoard({ classrooms });
        // 今日の課題は、同じ日なら名前の順で先のあ（生徒の帯と同じ）。残りは過ぎた課題の新しい順。
        expect(rowIds()).toEqual(['classroom-board-row-c2', 'classroom-board-row-c1', 'classroom-board-row-c3']);
        expect(byTestId('classroom-board-current-mark-c2')).toHaveTextContent("Today's assignment");
        expect(byTestId('classroom-board-current-mark-c1')).toBeNull();
        expect(byTestId('classroom-board-current-mark-c3')).toBeNull();
    });

    test('the name shows the whole name as a tooltip, as it can be cut short by the marks (#4627)', () => {
        renderBoard({
            classrooms: [
                classroom({
                    classroomId: 'c1',
                    assignmentName: 'RC3904 くり返しで図形をかこう',
                    sortDate: daysAgo(3),
                }),
                classroom({ classroomId: 'c2', assignmentName: '', className: '1 組', sortDate: daysAgo(7) }),
            ],
        });
        expect(byTestId('classroom-board-name-c1')).toHaveTextContent('RC3904 くり返しで図形をかこう');
        expect(byTestId('classroom-board-name-c1')).toHaveAttribute('title', 'RC3904 くり返しで図形をかこう');
        // 課題の名前が無いときはクラスの名前（行に出す文と同じ）。
        expect(byTestId('classroom-board-name-c2')).toHaveAttribute('title', '1 組');
    });

    test('with 📌 the pinned one is first and has the same mark (#5487)', () => {
        renderBoard({ classrooms, group: { ...defaultProps().group, todayAssignmentId: 'c3' } });
        expect(rowIds()).toEqual(['classroom-board-row-c3', 'classroom-board-row-c1', 'classroom-board-row-c2']);
        const marks = [...document.querySelectorAll('[data-testid^="classroom-board-current-mark-"]')];
        expect(marks.map((el) => el.dataset.testid)).toEqual(['classroom-board-current-mark-c3']);
        expect(marks[0]).toHaveTextContent("Today's assignment");
    });
});

describe('TeacherAssignmentBoard — one card of today’s assignment on the stream (#5487)', () => {
    const daysFromNow = (n) => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + n);
        return d.toISOString();
    };
    const pinned = (id) => ({ ...defaultProps().group, todayAssignmentId: id });
    const shortDate = (iso) =>
        new Intl.DateTimeFormat('en', { month: 'numeric', day: 'numeric' }).format(new Date(iso));

    test('one card has the name, the join code, the counts and the full screen button', async () => {
        const onSelectClassroom = jest.fn();
        const props = {
            classrooms: [
                classroom({ classroomId: 'c1', assignmentName: 'A', joinCode: 'k7m2p9', sortDate: daysFromNow(0) }),
                classroom({ classroomId: 'c2', assignmentName: 'B', joinCode: 'r2v6ty', sortDate: daysFromNow(7) }),
            ],
            onLoadAssignmentSummary: jest
                .fn()
                .mockResolvedValue({ joined: 3, joinedToday: 3, capacity: 30, submitted: 1 }),
            onSelectClassroom,
        };
        const { rerender } = renderStream({ ...props, group: pinned('c1') });
        const cards = () => document.querySelectorAll('[data-testid="classroom-board-current"]');
        expect(cards()).toHaveLength(1);
        expect(cards()[0]).toHaveTextContent('k7m2p9');
        expect(byTestId('classroom-board-current-name')).toHaveTextContent('A');
        await waitFor(() =>
            expect(byTestId('classroom-board-current-counts-c1')).toHaveTextContent('Joined 3 of 30'),
        );
        fireEvent.click(byTestId('classroom-board-current-fullscreen'));
        expect(onSelectClassroom).toHaveBeenCalledWith('c1', { project: true });

        // 課題を替えても 1 枚のまま、名前・参加コードが替わる。
        rerender(
            <IntlProvider locale="en">
                <TeacherAssignmentBoard {...defaultProps()} {...props} group={pinned('c2')} />
            </IntlProvider>,
        );
        expect(cards()).toHaveLength(1);
        expect(cards()[0]).toHaveTextContent('r2v6ty');
        expect(byTestId('classroom-board-current-name')).toHaveTextContent('B');
        await waitFor(() =>
            expect(byTestId('classroom-board-current-counts-c2')).toHaveTextContent('Joined 3 of 30'),
        );
    });

    test('from the day after the lesson, the card says it is from the last lesson', () => {
        const last = daysFromNow(-7);
        const classrooms = [
            classroom({ classroomId: 'c1', assignmentName: 'A', sortDate: last }),
            classroom({ classroomId: 'c2', assignmentName: 'B', sortDate: daysFromNow(0) }),
        ];
        const { unmount } = renderStream({ classrooms, group: pinned('c1') });
        expect(byTestId('classroom-board-current-previous')).toHaveTextContent(shortDate(last));
        // 印に日付があるので、授業日は重ねて出さない。
        expect(byTestId('classroom-board-current-date')).toBeNull();
        unmount();

        // 次を決めると印は消える（授業日が今日の課題）。
        renderStream({ classrooms, group: pinned('c2') });
        expect(byTestId('classroom-board-current-previous')).toBeNull();
        expect(byTestId('classroom-board-current-date')).toBeInTheDocument();
    });

    test('without a pin, yesterday’s lesson also has the mark', () => {
        renderStream({ classrooms: [classroom({ classroomId: 'c1', sortDate: daysFromNow(-1) })] });
        expect(byTestId('classroom-board-current-previous')).toBeInTheDocument();
    });
});

describe("TeacherAssignmentBoard — deciding today's assignment and posting it (#5488)", () => {
    const linked = (over = {}) => ({
        groupId: 'g1',
        name: '技術',
        year: 2026,
        topics: [],
        googleClassroomCourseId: 'course',
        googleClassroomLinkedByMe: true,
        ...over,
    });
    const undecided = () => [
        classroom({ classroomId: 'c1', lessonDateUndecided: true, sortDate: '2026-12-01T00:00:00Z' }),
        classroom({
            classroomId: 'c2',
            assignmentName: '課題2',
            lessonDateUndecided: true,
            sortDate: '2026-12-01T00:00:01Z',
        }),
    ];
    const todays = (over = {}) => [classroom({ sortDate: new Date().toISOString(), ...over })];
    const pinned = (over = {}) => linked({ todayAssignmentId: 'c1', ...over });
    const LINK = 'https://classroom.google.com/c/1';

    test('nothing decided: the first one is suggested, and one press decides and posts it without asking', () => {
        const today = todayProps();
        renderStream({ classrooms: undecided(), group: linked(), today });
        expect(byTestId('classroom-board-suggest-name')).toHaveTextContent('課題1');
        expect(byTestId('classroom-board-current-fullscreen')).toBeNull();
        expect(byTestId('classroom-today-post-unposted')).toBeNull();
        const button = byTestId('classroom-board-suggest-today');
        expect(button).toHaveTextContent('and post it');
        fireEvent.click(button);
        expect(today.onMakeToday).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'c1' }));
        expect(byTestId('classroom-board-pin-confirm')).toBeNull();
    });

    test('［ほかの課題を選ぶ］goes to the list with 📌', () => {
        renderStream({ classrooms: undecided(), group: linked(), onUpdateGroup: jest.fn() });
        fireEvent.click(byTestId('classroom-board-suggest-other'));
        expect(byTestId('classroom-board-pin-c2')).toBeInTheDocument();
    });

    test.each([
        ['a class not linked', linked({ googleClassroomCourseId: null }), 'google'],
        ['a Microsoft teacher', linked(), 'microsoft'],
        ['a co-teacher not proved to be of the course', linked({ googleClassroomLinkedByMe: false }), 'google'],
    ])('%s: the button does not promise a post', (_name, group, authProvider) => {
        renderStream({ classrooms: undecided(), group, today: todayProps({ authProvider }) });
        expect(byTestId('classroom-board-suggest-today')).not.toHaveTextContent('post');
    });

    test('no assignments, or only expired ones: a button to choose one', () => {
        const onCreateFromStandard = jest.fn();
        const { unmount } = renderStream({ classrooms: [], onCreateFromStandard });
        expect(byTestId('classroom-board-current-empty')).toBeInTheDocument();
        expect(byTestId('classroom-board-current-choose')).toBeInTheDocument();
        unmount();
        renderStream({ classrooms: todays({ expiresAt: '2026-01-01T00:00:00Z' }), onCreateFromStandard });
        expect(byTestId('classroom-board-current-expired')).toBeInTheDocument();
        expect(byTestId('classroom-board-current-choose')).toBeInTheDocument();
    });

    test('not posted yet: a red line and a button right below it, with or without 📌', () => {
        const today = todayProps();
        const { unmount } = renderStream({ classrooms: todays(), group: pinned(), today });
        expect(byTestId('classroom-today-post-unposted')).toBeInTheDocument();
        fireEvent.click(byTestId('classroom-today-post-submit'));
        expect(today.onPostToday).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'c1' }));
        unmount();
        renderStream({ classrooms: todays(), group: linked(), today });
        expect(byTestId('classroom-today-post-unposted')).toBeInTheDocument();
    });

    test('failed: still red, with the reason and no link to Classroom', () => {
        const posts = { c1: { status: 'failed', message: 'なぜか' } };
        renderStream({ classrooms: todays(), group: pinned(), today: todayProps({ posts }) });
        expect(byTestId('classroom-today-post-unposted')).toBeInTheDocument();
        expect(byTestId('classroom-today-post-message')).toHaveTextContent('なぜか');
        expect(byTestId('classroom-today-post-open')).toBeNull();
    });

    test('while waiting: no red line and no button', () => {
        const posts = { c1: { status: 'posting', message: '' } };
        renderStream({ classrooms: todays(), group: pinned(), today: todayProps({ posts }) });
        expect(byTestId('classroom-today-post-posting')).toBeInTheDocument();
        expect(byTestId('classroom-today-post-unposted')).toBeNull();
        expect(byTestId('classroom-today-post-submit')).toBeNull();
    });

    test('nobody can tell: no red line,［確かめる］asks again', () => {
        const today = todayProps({ posts: { c1: { status: 'unknown', message: '' } } });
        renderStream({ classrooms: todays(), group: pinned(), today });
        expect(byTestId('classroom-today-post-unposted')).toBeNull();
        fireEvent.click(byTestId('classroom-today-post-check'));
        expect(today.onPostToday).toHaveBeenCalled();
    });

    test('posted: says so, opens Classroom in another tab, and has no button to post', () => {
        renderStream({ classrooms: todays({ googleClassroomAlternateLink: LINK }), group: pinned() });
        expect(byTestId('classroom-today-post-posted')).toBeInTheDocument();
        expect(byTestId('classroom-today-post-open')).toHaveAttribute('href', LINK);
        expect(byTestId('classroom-today-post-open')).toHaveAttribute('target', '_blank');
        expect(byTestId('classroom-today-post-submit')).toBeNull();
    });

    test('a co-teacher: the button cannot be pressed, and it says whom to ask and how to prove it', () => {
        const today = todayProps();
        const group = pinned({ googleClassroomLinkedByMe: false, googleClassroomLinkedByEmail: 'a@example.com' });
        renderStream({ classrooms: todays(), group, today });
        expect(byTestId('classroom-today-post-submit')).toBeDisabled();
        expect(byTestId('classroom-today-post-blocked')).toHaveTextContent('a@example.com');
        fireEvent.click(byTestId('classroom-today-post-verify'));
        expect(today.onVerifyAccess).toHaveBeenCalledWith(group);
    });

    test.each([
        ['a class not linked', pinned({ googleClassroomCourseId: null }), 'google'],
        ['a Microsoft teacher', pinned(), 'microsoft'],
    ])('%s: no word of Classroom, only that it was decided', (_name, group, authProvider) => {
        const { unmount } = renderStream({ classrooms: todays(), group, today: todayProps({ authProvider }) });
        expect(byTestId('classroom-board-current')).not.toHaveTextContent('Classroom');
        unmount();
        const posts = { c1: { status: 'decided', message: '' } };
        renderStream({ classrooms: todays(), group, today: todayProps({ authProvider, posts }) });
        expect(byTestId('classroom-today-post-decided')).toBeInTheDocument();
        expect(byTestId('classroom-board-current')).not.toHaveTextContent('Classroom');
    });

    test('an old tab: says that the screen was renewed', () => {
        const posts = { c1: { status: 'stale', message: '' } };
        renderStream({ classrooms: todays(), group: pinned(), today: todayProps({ posts }) });
        expect(byTestId('classroom-today-post-stale')).toBeInTheDocument();
    });

    test('📌 pressed by mistake: cancelling changes nothing', () => {
        const today = todayProps();
        const onUpdateGroup = jest.fn();
        renderBoard({ classrooms: undecided(), group: linked(), today, onUpdateGroup });
        fireEvent.click(byTestId('classroom-board-pin-c2'));
        fireEvent.click(byTestId('classroom-board-pin-confirm-cancel'));
        expect(byTestId('classroom-board-pin-confirm')).toBeNull();
        expect(today.onMakeToday).not.toHaveBeenCalled();
        expect(onUpdateGroup).not.toHaveBeenCalled();
    });

    test('📌 whose save fails keeps the list as it was; after a save the post is shown on the same tab', async () => {
        const today = todayProps();
        const props = { classrooms: todays(), onUpdateGroup: jest.fn() };
        const { rerender } = renderBoard({ ...props, group: linked(), today });
        expect(byTestId('classroom-today-post-unposted')).toBeNull();
        fireEvent.click(byTestId('classroom-board-pin-c1'));
        await act(async () => {
            fireEvent.click(byTestId('classroom-board-pin-confirm-ok'));
        });
        const posts = { c1: { status: 'failed', message: '' } };
        rerender(
            <IntlProvider locale="en">
                <TeacherAssignmentBoard
                    {...defaultProps()}
                    {...props}
                    group={pinned()}
                    initialTab="classwork"
                    today={todayProps({ posts })}
                />
            </IntlProvider>,
        );
        expect(byTestId('classroom-today-post-unposted')).toBeInTheDocument();
    });
});

describe('TeacherAssignmentBoard — a following week (#5489)', () => {
    const daysFromNow = (n) => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + n);
        return d.toISOString();
    };
    const group = (over = {}) => ({
        groupId: 'g1',
        name: '技術',
        year: 2026,
        topics: ['単元A'],
        todayAssignmentId: 'c1',
        googleClassroomCourseId: 'course',
        googleClassroomLinkedByMe: true,
        ...over,
    });
    const lessons = (days, second = {}) => [
        classroom({ classroomId: 'c1', assignmentName: 'A', topic: '単元A', sortDate: daysFromNow(-days) }),
        classroom({
            classroomId: 'c2',
            assignmentName: 'B',
            topic: '単元A',
            sortDate: daysFromNow(-20),
            lessonDateUndecided: true,
            ...second,
        }),
    ];

    test('after 5 days the next lesson is offered, and one press goes on to it without asking', () => {
        const today = todayProps();
        renderStream({ classrooms: lessons(5), group: group(), today });
        // The assignment of last week stays ready to be shown.
        expect(byTestId('classroom-board-current-name')).toHaveTextContent('A');
        expect(byTestId('classroom-board-current-fullscreen')).toBeInTheDocument();
        expect(byTestId('classroom-board-next')).toHaveTextContent('Next lesson: B');
        const button = byTestId('classroom-board-next-today');
        expect(button).toHaveTextContent('and post it');
        fireEvent.click(button);
        expect(today.onMakeToday).toHaveBeenCalledWith(expect.objectContaining({ classroomId: 'c2' }));
        expect(byTestId('classroom-board-pin-confirm')).toBeNull();
    });

    test('nothing is offered after 4 days', () => {
        renderStream({ classrooms: lessons(4), group: group() });
        expect(byTestId('classroom-board-next')).toBeNull();
    });

    test('a next lesson that is already posted: the button does not promise a post', () => {
        const classrooms = lessons(7, { googleClassroomCourseWorkId: 'w1' });
        renderStream({ classrooms, group: group() });
        expect(byTestId('classroom-board-next-today')).not.toHaveTextContent('post');
    });

    test('the button waits while a request runs', () => {
        renderStream({ classrooms: lessons(7), group: group(), isLoading: true });
        expect(byTestId('classroom-board-next-today')).toBeDisabled();
    });

    test('the end of the unit: says so, and opens the standard assignments', () => {
        renderStream({ classrooms: lessons(7).slice(0, 1), group: group(), onCreateFromStandard: jest.fn() });
        expect(byTestId('classroom-board-next-end')).toHaveTextContent('This is the last lesson of the unit.');
        expect(byTestId('classroom-board-next-today')).toBeNull();
        // Nothing else is left in the class: no link to the list.
        expect(byTestId('classroom-board-next-other')).toBeNull();
        fireEvent.click(byTestId('classroom-board-next-choose'));
        expect(byTestId('classroom-standard-view')).toBeInTheDocument();
    });

    test('the end of the unit with another unit in the class: a link to the list, where 📌 decides', () => {
        renderStream({
            classrooms: lessons(7, { topic: '単元B' }),
            group: group({ topics: ['単元A', '単元B'] }),
            onCreateFromStandard: jest.fn(),
            onUpdateGroup: jest.fn(),
        });
        expect(byTestId('classroom-board-next-end')).toBeInTheDocument();
        fireEvent.click(byTestId('classroom-board-next-other'));
        expect(byTestId('classroom-board-pin-c2')).toBeInTheDocument();
    });

    test("today's assignment counts those who entered today, on the card and on its row", async () => {
        narrowWindow();
        const onLoadAssignmentSummary = jest
            .fn()
            .mockResolvedValue({ joined: 28, joinedToday: 3, capacity: 30, submitted: 12 });
        renderStream({ classrooms: lessons(7), group: group(), onLoadAssignmentSummary });
        await waitFor(() =>
            expect(byTestId('classroom-board-current-counts-c1')).toHaveTextContent('Joined 3 of 30 · Submitted 12'),
        );
        fireEvent.click(byTestId('classroom-board-tab-classwork'));
        expect(byTestId('classroom-board-row-tag-joined-c1')).toHaveTextContent('3/30');
        openRow('c1');
        expect(byTestId('classroom-board-row-counts-c1')).toHaveTextContent('Joined 3 of 30');
        // Another assignment keeps the count of the whole unit.
        openRow('c2');
        await waitFor(() => expect(byTestId('classroom-board-row-counts-c2')).toHaveTextContent('Joined 28 of 30'));
    });

    test('left open until another day: coming back reads who entered that day, on both tabs', async () => {
        narrowWindow();
        const counts = { joined: 28, joinedToday: 28, capacity: 30, submitted: 12 };
        const onLoadAssignmentSummary = jest.fn().mockResolvedValue(counts);
        const onLoadGroupPresence = jest.fn().mockResolvedValue([]);
        const comeBackAfter = (days) => {
            const now = Date.now() + days * 24 * 60 * 60 * 1000;
            clock.mockReturnValue(now);
            for (const state of ['hidden', 'visible']) {
                visibility.mockReturnValue(state);
                act(() => {
                    document.dispatchEvent(new Event('visibilitychange'));
                });
            }
        };
        const clock = jest.spyOn(Date, 'now');
        const visibility = jest.spyOn(document, 'visibilityState', 'get');
        try {
            renderStream({ classrooms: lessons(0), group: group(), onLoadAssignmentSummary, onLoadGroupPresence });
            const card = () => byTestId('classroom-board-current-counts-c1');
            await waitFor(() => expect(card()).toHaveTextContent('Joined 28 of 30'));
            onLoadAssignmentSummary.mockResolvedValue({ ...counts, joinedToday: 0 });
            // The same day: nothing is read again.
            comeBackAfter(0);
            expect(onLoadAssignmentSummary).toHaveBeenCalledTimes(1);
            comeBackAfter(7);
            await waitFor(() => expect(card()).toHaveTextContent('Joined 0 of 30'));
            expect(byTestId('classroom-board-next')).toHaveTextContent('Next lesson: B');

            fireEvent.click(byTestId('classroom-board-tab-classwork'));
            const tag = () => byTestId('classroom-board-row-tag-joined-c1');
            await waitFor(() => expect(onLoadGroupPresence).toHaveBeenCalledTimes(1));
            onLoadAssignmentSummary.mockResolvedValue({ ...counts, joinedToday: 2 });
            comeBackAfter(1);
            await waitFor(() => expect(tag()).toHaveTextContent('2/30'));
        } finally {
            clock.mockRestore();
            visibility.mockRestore();
        }
    });
});
