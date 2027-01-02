/* eslint-env jest */
/**
 * ［授業］を、左に一覧・右に選んだ課題の中身の形にする（#6002 / EPIC #5786 の B1〜B5・B10）。
 * 1023px 以下の、その場で開く形は teacher-assignment-board.test.jsx。
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import standardIndex from '../../../../../assignments/index.json';
import TeacherAssignmentBoard from '../../helpers/teacher-board-with-tabs.jsx';
import mockWindowWidth from '../../helpers/window-width.js';

const DAY = 24 * 60 * 60 * 1000;
const iso = (days) => new Date(Date.now() + days * DAY).toISOString();
const classroom = (classroomId, over = {}) => ({
    classroomId,
    className: '技術',
    assignmentName: `課題 ${classroomId}`,
    joinCode: `code-${classroomId}`,
    groupId: 'g1',
    status: 'active',
    studentCount: 40,
    createdAt: iso(-30),
    sortDate: iso(-20),
    expiresAt: iso(80),
    unreturnedCount: 0,
    ...over,
});
const summary = (over = {}) => ({
    submitted: 3,
    joined: 5,
    joinedToday: 5,
    capacity: 40,
    descriptionLine: '説明の 1 行目',
    ...over,
});

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
const toggle = (id) => byTestId(`classroom-board-row-toggle-${id}`);
const press = (id) => fireEvent.click(toggle(id));
const pane = () => byTestId('classroom-board-pane');
const title = () => byTestId('classroom-board-pane-title').textContent;
const counts = (id) => byTestId(`classroom-board-row-counts-${id}`).textContent;
const tab = (name) => fireEvent.click(byTestId(`classroom-board-tab-${name}`));
const settle = () => act(async () => {});

const makeProps = (over = {}) => ({
    today: { authProvider: 'google', posts: {}, onMakeToday: jest.fn().mockResolvedValue(true) },
    allClassrooms: [],
    allGroups: [],
    archivedClassrooms: [],
    // c1 is today's assignment: its lesson date is the nearest.
    classrooms: [classroom('c1', { sortDate: iso(0) }), classroom('c2'), classroom('c3', { sortDate: iso(-25) })],
    group: { groupId: 'g1', name: '技術', year: 2026, topics: [] },
    initialTab: 'classwork',
    isLoading: false,
    onCreateAssignmentInClass: jest.fn(),
    onLoadAssignmentSummary: jest.fn(() => Promise.resolve(summary())),
    onLoadGroupPresence: jest.fn(() => Promise.resolve([])),
    onReuseAssignment: jest.fn(),
    onSelectClassroom: jest.fn(),
    onShowClassList: jest.fn(),
    onUpdateAssignmentMeta: jest.fn(),
    onUpdateGroup: jest.fn().mockResolvedValue(true),
    onUpdateGroupTopics: jest.fn(),
    ...over,
});
const view = (props) => (
    <IntlProvider locale="en">
        <TeacherAssignmentBoard {...props} />
    </IntlProvider>
);
const renderBoard = async (over) => {
    const props = makeProps(over);
    const result = render(view(props));
    await settle();
    return {
        ...result,
        props,
        load: props.onLoadAssignmentSummary,
        update: async (next) => {
            result.rerender(view({ ...props, ...next }));
            await settle();
        },
    };
};
/**
 * A load whose answers are given by hand.
 * @returns {{load: Function, answer: Function}} `answer(index, data)` answers the call of that index
 */
const manualLoad = () => {
    const resolvers = [];
    const load = jest.fn(
        () =>
            new Promise((resolve) => {
                resolvers.push(resolve);
            }),
    );
    return { load, answer: (index, data) => act(async () => resolvers[index](data)) };
};

let width;
beforeEach(() => {
    width = mockWindowWidth(1300);
});
afterEach(() => width.restore());

describe('the list on the left, the chosen assignment on the right (B1)', () => {
    test('pressing a row changes the right only: no row opens', async () => {
        await renderBoard();
        press('c2');
        await settle();
        expect(title()).toBe('課題 c2');
        expect(pane()).toContainElement(byTestId('classroom-board-row-detail-c2'));
        expect(byTestId('classroom-board-row-c2')).not.toContainElement(byTestId('classroom-board-row-detail-c2'));
        expect(document.querySelectorAll('[data-testid^="classroom-board-row-detail-"]')).toHaveLength(1);
        expect(document.querySelectorAll('[data-testid^="classroom-board-row-toggle-"]')).toHaveLength(3);
    });

    test('the row is a pressed button that controls the region on the right, named by its heading', async () => {
        await renderBoard();
        press('c2');
        await settle();
        expect(toggle('c2')).toHaveAttribute('aria-pressed', 'true');
        expect(toggle('c1')).toHaveAttribute('aria-pressed', 'false');
        expect(toggle('c2')).not.toHaveAttribute('aria-expanded');
        expect(toggle('c2')).toHaveAttribute('aria-controls', pane().id);
        expect(pane()).toHaveAttribute('role', 'region');
        expect(document.getElementById(pane().getAttribute('aria-labelledby'))).toBe(
            byTestId('classroom-board-pane-title'),
        );
    });

    test('a chosen assignment in the closed "Upcoming assignments" opens it', async () => {
        const classrooms = [classroom('c1', { sortDate: iso(0) }), classroom('c9', { sortDate: iso(9) })];
        const { props } = await renderBoard({ classrooms });
        press('c9');
        fireEvent.click(byTestId('classroom-board-later-toggle-none'));
        // Closing it by hand is not undone while the choice stays.
        expect(byTestId('classroom-board-later-list-none')).not.toBeInTheDocument();
        tab('stream');
        tab('classwork');
        await settle();
        expect(title()).toBe('課題 c9');
        expect(byTestId('classroom-board-later-list-none')).toBeInTheDocument();
        expect(props.onSelectClassroom).not.toHaveBeenCalled();
    });
});

describe('which assignment is on the right (B2)', () => {
    test("nothing is chosen: today's assignment, marked as such, with its row coloured", async () => {
        await renderBoard();
        expect(title()).toBe('課題 c1');
        expect(byTestId('classroom-board-pane-current-mark')).toBeInTheDocument();
        expect(toggle('c1')).toHaveAttribute('aria-pressed', 'true');
    });

    test('every lesson date is undecided: one is shown, without the mark', async () => {
        await renderBoard({
            classrooms: [
                classroom('c1', { lessonDateUndecided: true, sortDate: iso(-2) }),
                classroom('c2', { lessonDateUndecided: true, sortDate: iso(-3) }),
            ],
        });
        expect(title()).toBe('課題 c2');
        expect(byTestId('classroom-board-pane-current-mark')).not.toBeInTheDocument();
    });

    test('only expired assignments: the top of the list', async () => {
        await renderBoard({
            classrooms: [
                classroom('c1', { expiresAt: iso(-1), sortDate: iso(-9) }),
                classroom('c2', { expiresAt: iso(-1), sortDate: iso(-5) }),
            ],
        });
        expect(title()).toBe('課題 c2');
        expect(byTestId('classroom-board-pane-current-mark')).not.toBeInTheDocument();
    });

    test.each([
        ['no assignment', { classrooms: [] }],
        ['only archived ones', { classrooms: [], archivedClassrooms: [classroom('a1', { status: 'archived' })] }],
        ['loading', { classrooms: [], classroomsLoaded: false }],
    ])('no frame on the right: %s', async (_name, over) => {
        await renderBoard(over);
        expect(pane()).not.toBeInTheDocument();
        expect(byTestId('classroom-board-list')).toBeInTheDocument();
    });

    test('📌 changes the right while it was chosen by itself, not after the teacher chose', async () => {
        const { update } = await renderBoard();
        const pinned = (id) => ({
            group: { groupId: 'g1', name: '技術', year: 2026, topics: [], todayAssignmentId: id },
        });
        await update(pinned('c3'));
        expect(title()).toBe('課題 c3');
        // Pressing the row that is already on the right is a choice too.
        press('c3');
        await update(pinned('c2'));
        expect(title()).toBe('課題 c3');
    });

    test('the chosen one is archived: the next one; restoring it does not bring it back', async () => {
        const all = makeProps().classrooms;
        const { update } = await renderBoard({ classrooms: all });
        press('c2');
        await update({ classrooms: all.filter((c) => c.classroomId !== 'c2') });
        expect(title()).toBe('課題 c1');
        await update({ classrooms: all });
        expect(title()).toBe('課題 c1');
    });

    test('the list could not be read for a moment: the choice stays', async () => {
        const all = makeProps().classrooms;
        const { update } = await renderBoard({ classrooms: all });
        press('c2');
        await update({ classrooms: [], classroomsLoaded: false });
        await update({ classrooms: all });
        expect(title()).toBe('課題 c2');
    });
});

describe('one tag on a row (B3)', () => {
    const tagOf = (id) => byTestId(`classroom-board-row-tags-${id}`);

    test('the deadline within 7 days, then who has it open now, then not returned', async () => {
        await renderBoard({
            classrooms: [
                classroom('c1', { expiresAt: iso(5), unreturnedCount: 3, sortDate: iso(0) }),
                classroom('c2', { unreturnedCount: 3 }),
                classroom('c3', { unreturnedCount: 3 }),
                classroom('c4', { unreturnedCount: undefined }),
            ],
            onLoadGroupPresence: jest.fn(() =>
                Promise.resolve([
                    { seatNumber: 1, classroomId: 'c1' },
                    { seatNumber: 2, classroomId: 'c2' },
                ]),
            ),
        });
        const row = (id) => byTestId(`classroom-board-row-${id}`);
        expect(row('c1')).toContainElement(byTestId('classroom-board-expiry-mark-c1'));
        expect(row('c1').textContent).not.toMatch(/Now|Not returned/);
        expect(tagOf('c2').textContent).toBe('Now 1');
        expect(tagOf('c3').textContent).toBe('Not returned 3');
        expect(tagOf('c4')).not.toBeInTheDocument();
        // The counts are on the right, not on the row.
        expect(row('c1').textContent).not.toMatch(/Joined|Submitted/);
        expect(counts('c1')).toContain('Joined 5/40');
        expect(counts('c1')).toContain('Submitted 3');
    });

    test('the marks stay: lesson, sharing, past the retention date', async () => {
        await renderBoard({
            classrooms: [
                classroom('c1', { hasLesson: true, recommendedForSharing: true, sortDate: iso(0) }),
                classroom('c2', { expiresAt: iso(-1), unreturnedCount: 2 }),
            ],
        });
        expect(byTestId('classroom-board-current-mark-c1')).toBeInTheDocument();
        expect(byTestId('classroom-board-lesson-mark-c1')).toBeInTheDocument();
        expect(byTestId('classroom-board-share-suggested-c1')).toBeInTheDocument();
        expect(byTestId('classroom-board-expiry-mark-c2')).toHaveAttribute('data-expiry', 'expired');
        expect(tagOf('c2')).not.toBeInTheDocument();
    });

    test('「第 N 時」 is before the name on every row; the other marks follow it (#6046)', async () => {
        const std = (id, timeId, over) =>
            classroom(id, { hasLesson: true, standardSource: { id: timeId, version: '1.1.0' }, ...over });
        const realFetch = global.fetch;
        global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(standardIndex) }));
        await renderBoard({
            classrooms: [
                std('c1', 'chat-intro', { recommendedForSharing: true, sortDate: iso(0) }),
                std('c2', 'chat-input-output'),
            ],
        });
        await waitFor(() => expect(byTestId('classroom-board-standard-mark-c1')).toBeInTheDocument());
        global.fetch = realFetch;
        const parts = (id) =>
            [...toggle(id).querySelectorAll('[data-testid]')]
                .map((el) => el.dataset.testid.match(/^classroom-board-(name|.*-mark|share-suggested)-c\d$/)?.[1])
                .filter(Boolean);
        expect(parts('c1')).toEqual(['standard-mark', 'name', 'current-mark', 'lesson-mark', 'share-suggested']);
        expect(parts('c2')).toEqual(['standard-mark', 'name', 'lesson-mark']);
        // They flow in the row itself, the lesson date last: what does not fit takes one more line, never two.
        const row = [...toggle('c1').children];
        expect(row.map((el) => el.dataset.testid).slice(0, 5)).toEqual(
            ['standard-mark', 'name', 'current-mark', 'lesson-mark', 'share-suggested'].map(
                (part) => `classroom-board-${part}-c1`,
            ),
        );
        expect(row.at(-1)).toContainElement(byTestId('classroom-board-row-date-c1'));
    });

    test('a near deadline can shrink to「⚠ …」: the whole text is in its title and for screen readers (#6046)', async () => {
        await renderBoard({
            classrooms: [classroom('c1', { expiresAt: iso(5) }), classroom('c2', { expiresAt: iso(-1) })],
        });
        const near = byTestId('classroom-board-expiry-mark-c1');
        const slot = near.parentElement;
        expect(near.textContent).toMatch(/^Kept until /);
        expect(slot.title).toBe(near.textContent);
        // The short mark is only for the eye.
        expect(slot.firstElementChild).toHaveAttribute('aria-hidden', 'true');
        // Near or past, it goes to the next line together with the lesson date.
        expect(slot.parentElement).toContainElement(byTestId('classroom-board-row-date-c1'));
        expect(byTestId('classroom-board-expiry-mark-c2').parentElement).toContainElement(
            byTestId('classroom-board-row-date-c2'),
        );
    });

    test('「Sharing recommended」 can shrink on the row: its title and the right say the whole text (#6058)', async () => {
        await renderBoard({
            classrooms: [classroom('c1', { recommendedForSharing: true, sortDate: iso(0) }), classroom('c2')],
        });
        const mark = byTestId('classroom-board-share-suggested-c1');
        expect(mark.textContent).toBe('Sharing recommended');
        expect(mark.title).toBe('Sharing recommended');
        expect(byTestId('classroom-board-pane-share-suggested').textContent).toBe('Sharing recommended');
        press('c2');
        expect(byTestId('classroom-board-pane-share-suggested')).not.toBeInTheDocument();
    });

    test('「Undecided」 has its whole text in the title only where it can shrink (#6058)', async () => {
        const undecided = { expiresAt: iso(5), lessonDateUndecided: true };
        await renderBoard({
            classrooms: [classroom('c1', { ...undecided, recommendedForSharing: true }), classroom('c2', undecided)],
        });
        const date = (id) => byTestId(`classroom-board-row-date-undecided-${id}`);
        expect(date('c1').title).toBe('Undecided');
        expect(date('c2')).not.toHaveAttribute('title');
    });

    test('「Sharing recommended」 gives its place to 「Now N」 only where both do not fit (#6157)', async () => {
        const over = { hasLesson: true, recommendedForSharing: true };
        const std = (id, timeId, more) =>
            classroom(id, { ...over, standardSource: { id: timeId, version: '1.1.0' }, ...more });
        const realFetch = global.fetch;
        global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(standardIndex) }));
        await renderBoard({
            classrooms: [
                std('c1', 'chat-intro', { sortDate: iso(0) }),
                std('c2', 'chat-input-output'),
                std('c3', 'chat-input-output', { hasLesson: false }),
                classroom('c4', over),
                std('c5', 'chat-input-output'),
            ],
            onLoadGroupPresence: jest.fn(() =>
                Promise.resolve(
                    ['c1', 'c2', 'c3', 'c4'].map((classroomId, i) => ({
                        seatNumber: i + 1,
                        classroomId,
                        lastActiveAt: iso(0),
                    })),
                ),
            ),
        });
        await waitFor(() => expect(byTestId('classroom-board-standard-mark-c2')).toBeInTheDocument());
        global.fetch = realFetch;
        await waitFor(() => expect(tagOf('c2')?.textContent).toBe('Now 1'));
        const share = (id) => byTestId(`classroom-board-share-suggested-${id}`);
        expect(share('c2')).not.toBeInTheDocument();
        // Today's assignment may take a second line; the others have room, or nobody is there.
        ['c1', 'c3', 'c4', 'c5'].forEach((id) => expect(share(id)).toBeInTheDocument());
        // The right still says it.
        press('c2');
        expect(byTestId('classroom-board-pane-share-suggested')).toBeInTheDocument();
    });

    test('「Undecided」 beside 「Now N」 can shrink, so its title says the whole text (#6157)', async () => {
        await renderBoard({
            classrooms: [
                classroom('c1', { lessonDateUndecided: true }),
                classroom('c2', { lessonDateUndecided: true }),
            ],
            onLoadGroupPresence: jest.fn(() =>
                Promise.resolve([{ seatNumber: 1, classroomId: 'c1', lastActiveAt: iso(0) }]),
            ),
        });
        await waitFor(() => expect(tagOf('c1')?.textContent).toBe('Now 1'));
        expect(byTestId('classroom-board-row-date-undecided-c1').title).toBe('Undecided');
        expect(byTestId('classroom-board-row-date-undecided-c2')).not.toHaveAttribute('title');
    });

    test('on the right, a not-returned count that nobody knows is "-", never nothing or 0', async () => {
        await renderBoard({
            classrooms: [classroom('c1', { unreturnedCount: undefined })],
            onLoadAssignmentSummary: jest.fn().mockResolvedValue(null),
        });
        expect(counts('c1')).toContain('Not returned -');
    });
});

describe('a number that is not known (D8)', () => {
    test('counted from the submissions: shown even when the list read later has no count', async () => {
        await renderBoard({
            classrooms: [classroom('c1', { unreturnedCount: undefined })],
            onLoadAssignmentSummary: jest.fn().mockResolvedValue(summary({ unreturned: 2 })),
        });
        expect(counts('c1')).toContain('Not returned 2');
        expect(byTestId('classroom-board-row-tags-c1').textContent).toBe('Not returned 2');
    });

    test('a lesson whose progress could not be read: "Cleared -"', async () => {
        await renderBoard({
            classrooms: [classroom('c1', { hasLesson: true, unreturnedCount: undefined })],
            onLoadAssignmentSummary: jest.fn().mockResolvedValue(summary({ lessonCleared: undefined })),
        });
        expect(counts('c1')).toContain('Cleared -');
        expect(counts('c1')).not.toContain('Not returned');
    });
});

describe('what is on the right (B4)', () => {
    test('the code with the full screen, the description, the deadline and the three ways in', async () => {
        const onShowAssignmentGrading = jest.fn();
        const { props } = await renderBoard({ onShowAssignmentGrading });
        // An upcoming assignment too (D18).
        press('c2');
        await settle();
        expect(byTestId('classroom-board-row-code-c2').textContent).toContain('code-c2');
        expect(byTestId('classroom-board-row-description-c2').textContent).toContain('説明の 1 行目');
        expect(byTestId('classroom-board-retention-c2')).toBeInTheDocument();
        fireEvent.click(byTestId('classroom-board-row-fullscreen-c2'));
        expect(props.onSelectClassroom).toHaveBeenLastCalledWith('c2', { project: true });
        fireEvent.click(byTestId('classroom-board-edit-description-c2'));
        expect(props.onSelectClassroom).toHaveBeenLastCalledWith('c2', { tab: 'description' });
        fireEvent.click(byTestId('classroom-board-open-c2'));
        expect(props.onSelectClassroom).toHaveBeenLastCalledWith('c2');
        fireEvent.click(byTestId('classroom-board-open-grading-c2'));
        expect(onShowAssignmentGrading).toHaveBeenCalledWith('c2');
    });

    test('without the grading screen there is no［採点］', async () => {
        await renderBoard();
        expect(byTestId('classroom-board-open-grading-c1')).not.toBeInTheDocument();
    });
});

describe('reading the counts (B5・B10)', () => {
    test('opening［授業］reads the one on the right only, however many are open', async () => {
        const { load } = await renderBoard({
            onLoadGroupPresence: jest.fn(() =>
                Promise.resolve([
                    { seatNumber: 1, classroomId: 'c2' },
                    { seatNumber: 2, classroomId: 'c3' },
                ]),
            ),
        });
        expect(load.mock.calls.map(([c]) => c.classroomId)).toEqual(['c1']);
    });

    test('pressing the same row again reads again once, and moves the focus to the heading', async () => {
        const { load, answer } = manualLoad();
        await renderBoard({ onLoadAssignmentSummary: load });
        await answer(0, summary({ submitted: 3 }));
        press('c1');
        expect(byTestId('classroom-board-pane-title')).toHaveFocus();
        press('c1');
        press('c1');
        expect(load).toHaveBeenCalledTimes(2);
        // The counts read before stay until the new ones land.
        expect(counts('c1')).toContain('Submitted 3');
        await answer(1, summary({ submitted: 9 }));
        expect(counts('c1')).toContain('Submitted 9');
    });

    test('Tab on the heading goes to the first button on the right, not through the modal (Safari)', async () => {
        const onKeyDown = jest.fn();
        render(<div onKeyDown={onKeyDown}>{view(makeProps())}</div>);
        await settle();
        press('c1');
        fireEvent.keyDown(byTestId('classroom-board-pane-title'), { key: 'Tab' });
        expect(byTestId('classroom-board-row-fullscreen-c1')).toHaveFocus();
        // react-modal listens above, and in Safari it would move the focus to the top of the screen.
        expect(onKeyDown).not.toHaveBeenCalled();
    });

    test('a read that failed keeps the counts and says so; reading again takes it away', async () => {
        const { load, answer } = manualLoad();
        await renderBoard({ onLoadAssignmentSummary: load });
        await answer(0, summary({ submitted: 3 }));
        press('c1');
        await answer(1, null);
        expect(counts('c1')).toContain('Submitted 3');
        expect(byTestId('classroom-board-pane-failed')).toHaveAttribute('role', 'status');
        press('c1');
        expect(byTestId('classroom-board-pane-failed')).not.toBeInTheDocument();
        await answer(2, summary({ submitted: 4 }));
        expect(counts('c1')).toContain('Submitted 4');
    });

    test('a late answer of another row does not change what is on the right', async () => {
        const { load, answer } = manualLoad();
        await renderBoard({ onLoadAssignmentSummary: load });
        press('c2');
        press('c3');
        expect(load).toHaveBeenCalledTimes(3);
        await answer(2, summary({ submitted: 7 }));
        await answer(1, summary({ submitted: 22 }));
        await answer(0, null);
        expect(title()).toBe('課題 c3');
        expect(counts('c3')).toContain('Submitted 7');
        expect(byTestId('classroom-board-pane-failed')).not.toBeInTheDocument();
    });

    test('the first read shows the title and the code before the counts', async () => {
        const { load } = manualLoad();
        await renderBoard({ onLoadAssignmentSummary: load });
        expect(title()).toBe('課題 c1');
        expect(byTestId('classroom-board-row-code-c1').textContent).toContain('code-c1');
        expect(counts('c1')).toContain('Loading');
    });

    test('back from another tab: the same assignment, read again', async () => {
        const { load } = await renderBoard();
        press('c2');
        await settle();
        load.mockClear();
        tab('now');
        tab('classwork');
        await settle();
        expect(title()).toBe('課題 c2');
        expect(load.mock.calls.map(([c]) => c.classroomId)).toEqual(['c2']);
    });

    test('back from the class settings: read again once', async () => {
        const { load } = await renderBoard();
        load.mockClear();
        fireEvent.click(byTestId('classroom-board-class-settings'));
        fireEvent.click(byTestId('classroom-class-settings-cancel'));
        await settle();
        expect(load).toHaveBeenCalledTimes(1);
    });
});

describe('the choice is remembered in the class (D3)', () => {
    test('leaving the board for a screen of the class and coming back: the same one, read again', async () => {
        const rowMemory = { hidden: false, rows: null };
        const { load, props, unmount } = await renderBoard({ rowMemory });
        press('c2');
        await settle();
        unmount();
        load.mockClear();
        render(view(props));
        expect(title()).toBe('課題 c2');
        // The counts read before are shown while they are read again.
        expect(counts('c2')).toContain('Submitted 3');
        await settle();
        expect(load.mock.calls.map(([c]) => c.classroomId)).toEqual(['c2']);
    });

    test('hidden and shown again (#3254): the same one, with the counts already read', async () => {
        const rowMemory = { hidden: false, rows: null };
        const { load, props, unmount } = await renderBoard({ rowMemory });
        press('c2');
        await settle();
        rowMemory.hidden = true;
        unmount();
        rowMemory.hidden = false;
        load.mockClear();
        render(view(props));
        await settle();
        expect(title()).toBe('課題 c2');
        expect(counts('c2')).toContain('Submitted 3');
        expect(load).not.toHaveBeenCalled();
        // From then on, opening［授業］reads it again.
        tab('now');
        tab('classwork');
        await settle();
        expect(load).toHaveBeenCalledTimes(1);
    });

    test('opened from the record of the stream: it is the chosen one, in sight in "Upcoming assignments"', async () => {
        await renderBoard({
            initialTab: 'stream',
            classrooms: [classroom('c1', { sortDate: iso(0) }), classroom('c2', { sortDate: iso(9) })],
        });
        fireEvent.click(byTestId('classroom-board-stream-item-created-c2'));
        await settle();
        expect(title()).toBe('課題 c2');
        expect(toggle('c2')).toHaveAttribute('aria-pressed', 'true');
    });

    test('what was shown by itself is not remembered as a choice', async () => {
        const rowMemory = { hidden: false, rows: null };
        const { props, unmount } = await renderBoard({ rowMemory });
        unmount();
        render(view({ ...props, group: { ...props.group, todayAssignmentId: 'c3' } }));
        await settle();
        expect(title()).toBe('課題 c3');
    });

    test('the full screen of the one shown by itself: it is still on the right after closing it', async () => {
        const rowMemory = { hidden: false, rows: null };
        const { props, unmount } = await renderBoard({ rowMemory });
        fireEvent.click(byTestId('classroom-board-row-fullscreen-c1'));
        unmount();
        render(view({ ...props, group: { ...props.group, todayAssignmentId: 'c3' } }));
        await settle();
        expect(title()).toBe('課題 c1');
    });

    test('the full screen from the stream: that assignment is on the right of［授業］', async () => {
        await renderBoard({ initialTab: 'stream' });
        tab('classwork');
        press('c2');
        tab('stream');
        fireEvent.click(byTestId('classroom-board-current-fullscreen'));
        tab('classwork');
        await settle();
        expect(title()).toBe('課題 c1');
    });
});

describe('the width changes (D7)', () => {
    const resize = (next) => act(async () => width.resize(next));
    const openRow = () => {
        const open = document.querySelector('[aria-expanded="true"][data-testid^="classroom-board-row-toggle-"]');
        return open && open.getAttribute('data-testid').replace('classroom-board-row-toggle-', '');
    };

    test('narrow from the start: every row is closed, and there is no frame on the right', async () => {
        width.resize(1000);
        await renderBoard();
        expect(pane()).not.toBeInTheDocument();
        expect(openRow()).toBe(null);
    });

    test('the chosen one, or the one shown by itself, is the open row', async () => {
        await renderBoard();
        await resize(1000);
        expect(openRow()).toBe('c1');
        await resize(1300);
        press('c2');
        await resize(1000);
        expect(pane()).not.toBeInTheDocument();
        expect(openRow()).toBe('c2');
    });

    test('the open row is the chosen one; a closed one comes back on the right', async () => {
        width.resize(1000);
        await renderBoard();
        press('c3');
        await resize(1300);
        expect(title()).toBe('課題 c3');
        await resize(1000);
        press('c3');
        expect(openRow()).toBe(null);
        await resize(1300);
        expect(title()).toBe('課題 c3');
        // And it is open again when narrowed, as it was on the right.
        await resize(1000);
        expect(openRow()).toBe('c3');
    });

    test('narrow: a row opened on［授業］stays open through the other tabs', async () => {
        width.resize(1000);
        await renderBoard();
        press('c3');
        tab('stream');
        tab('classwork');
        await settle();
        expect(openRow()).toBe('c3');
    });

    test('narrow: coming back on the stream does not read the open row until［授業］is shown (B10)', async () => {
        width.resize(1000);
        const rowMemory = { hidden: false, rows: null };
        const { load, props, unmount } = await renderBoard({ rowMemory });
        press('c3');
        await settle();
        unmount();
        load.mockClear();
        render(view({ ...props, initialTab: 'stream' }));
        await settle();
        const read = () => load.mock.calls.map(([c]) => c.classroomId);
        expect(read()).not.toContain('c3');
        tab('classwork');
        await settle();
        expect(openRow()).toBe('c3');
        expect(read().filter((id) => id === 'c3')).toHaveLength(1);
    });

    test('narrow: a failed read keeps the counts of the open row and says so (D4)', async () => {
        width.resize(1000);
        const { load } = await renderBoard();
        press('c3');
        await settle();
        press('c3');
        load.mockResolvedValue(null);
        press('c3');
        await settle();
        expect(counts('c3')).toContain('Submitted 3');
        expect(byTestId('classroom-board-row-failed-c3')).toHaveAttribute('role', 'status');
    });
});
