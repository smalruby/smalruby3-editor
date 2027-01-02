/* eslint-env jest */
/**
 * クラスを開くと、いつもクラスの画面が出る（#5447）。
 *
 * みんなの課題・共有の手順・合言葉で取り込みの開閉は、クラスの画面の外（useSharedAssignments）で持つので、
 * クラスの一覧へ戻る・クラスを開くときに閉じないと、開き直したクラスにまた出る。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassroom from '../../../src/containers/use-teacher-classroom.js';
import classroomAPI from '../../../src/lib/classroom-api.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: Object.fromEntries(
        [
            'createGroup',
            'getClassroom',
            'getSharedAssignment',
            'importSharedAssignment',
            'importSharedByPasscode',
            'listClassrooms',
            'listGroups',
            'listKickRequests',
            'listMembers',
            'listNotifications',
            'listSharedAssignments',
            'listSubmissions',
            'lookupSharedByPasscode',
            'migrateGroups',
            'reportSharedAssignment',
            'shareAssignment',
        ].map((name) => [name, jest.fn()]),
    ),
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const g1 = { groupId: 'g1', name: '技術 1組', schemaVersion: 2 };
const g2 = { groupId: 'g2', name: '技術 2組', schemaVersion: 2 };
const c1 = { classroomId: 'c1', groupId: 'g1' };
const c2 = { classroomId: 'c2', groupId: 'g2' };

const later = () => {
    const settle = {};
    const promise = new Promise((resolve, reject) => Object.assign(settle, { resolve, reject }));
    return { promise, ...settle };
};

const renderInClass = async (showError = jest.fn()) => {
    const props = {
        clearError: jest.fn(),
        dispatch: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        mode: 'teacher',
        phase: 'teacher-class-list',
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        showError,
        showSessionExpiredError: jest.fn(),
        vm: {},
    };
    const { result } = renderHook(() => useTeacherClassroom(props));
    await act(async () => result.current.setIdToken(`h.${btoa(JSON.stringify({ sub: 'teacher' }))}.s`));
    await act(async () => result.current.handleSelectGroup(g1));
    return result;
};

const goFromNotification = async (result, link) => {
    const notification = { notificationId: 'n1', type: 'admin_message', category: 'personal', link };
    const center = () => result.current.notificationsCenter;
    await act(async () => center().handleToggleNotifications());
    await act(async () => center().handleOpenNotification(notification));
    await act(async () => center().handleGo(notification, 'panel'));
};

/**
 * @param {object} result - the hook's result
 * @returns {Array<string>} what covers or comes over the screen of the class
 */
const over = ({ current: { shared } }) =>
    ['showCatalog', 'shareTarget', 'showPasscodeImport', 'lastImported'].filter((key) => shared[key]);

beforeEach(() => {
    window.localStorage.clear();
    for (const mock of Object.values(classroomAPI)) mock.mockReset().mockResolvedValue({});
    classroomAPI.listGroups.mockResolvedValue({ groups: [g1, g2] });
    classroomAPI.listClassrooms.mockResolvedValue({ classrooms: [c1, c2] });
});

const OPENED = [
    ['みんなの課題', 'showCatalog', (shared) => shared.handleOpenCatalog()],
    ['共有の手順', 'shareTarget', (shared) => shared.handleOpenShareFor(c1)],
    ['合言葉で取り込み', 'showPasscodeImport', (shared) => shared.handleOpenPasscodeImport()],
    ['取り込みの知らせ', 'lastImported', (shared) => shared.handleImportShared('s1', 'g1')],
];

describe('useTeacherClassroom — opening a class shows the screen of the class (#5447)', () => {
    test.each(OPENED)('%s does not stay after going back to the class list', async (_name, key, open) => {
        const result = await renderInClass();
        await act(async () => open(result.current.shared));
        expect(over(result)).toEqual([key]);
        await act(async () => result.current.handleShowClassList());
        expect(over(result)).toEqual([]);
    });

    test.each(OPENED)('%s does not stay when a notification opens another class', async (_name, key, open) => {
        const result = await renderInClass();
        await act(async () => open(result.current.shared));
        expect(over(result)).toEqual([key]);
        await goFromNotification(result, { kind: 'classroom', classroomId: 'c2' });
        expect(result.current.selectedGroup).toEqual(g2);
        expect(over(result)).toEqual([]);
    });

    test('the catalog and the share step still open together with their class', async () => {
        const result = await renderInClass();
        await goFromNotification(result, { kind: 'shared-mine' });
        expect(over(result)).toEqual(['showCatalog']);
        // The share suggestion of the assignment detail opens the class, then the step.
        await act(async () => {
            result.current.handleSelectGroup(g1);
            result.current.shared.handleOpenShareFor(c1);
        });
        expect(over(result)).toEqual(['shareTarget']);
    });

    test.each([
        ['みんなの課題', 'importSharedAssignment', (shared) => shared.handleImportShared('s1', 'g1')],
        ['合言葉', 'importSharedByPasscode', (shared) => shared.handleImportByPasscode('abc234', 'g1')],
    ])('an import (%s) that ends after leaving the class changes nothing there', async (_name, api, press) => {
        const slow = later();
        classroomAPI[api].mockReturnValue(slow.promise);
        const result = await renderInClass();
        act(() => {
            press(result.current.shared);
        });
        await act(async () => result.current.handleShowClassList());
        await act(async () => result.current.handleSelectGroup(g2));
        await act(async () => result.current.shared.handleOpenCatalog());
        await act(async () => slow.resolve({ classroomId: 'new', groupId: 'g1' }));
        expect(over(result)).toEqual(['showCatalog']);
    });

    test('what was asked before leaving does not come into the screens opened later', async () => {
        const slow = later();
        for (const api of ['shareAssignment', 'lookupSharedByPasscode', 'getSharedAssignment']) {
            classroomAPI[api].mockReturnValue(slow.promise);
        }
        const result = await renderInClass();
        act(() => {
            result.current.shared.handleOpenShareFor(c1);
            result.current.shared.handleShareAssignment({});
            result.current.shared.handleLookupPasscode('abc234');
            result.current.shared.handleOpenSharedDetail('s1');
        });
        await act(async () => result.current.handleShowClassList());
        await act(async () => result.current.handleSelectGroup(g2));
        await act(async () => result.current.shared.handleOpenShareFor(c2));
        await act(async () => slow.resolve({ passcode: 'of-c1' }));
        const { lastShared, passcodeLookup, sharedDetail } = result.current.shared;
        expect({ lastShared, passcodeLookup, sharedDetail }).toEqual({
            lastShared: null,
            passcodeLookup: null,
            sharedDetail: null,
        });
    });

    test('the class made by a slow creation opens without the screens of the class opened meanwhile', async () => {
        const slow = later();
        const made = { groupId: 'g3', name: '技術 3組', schemaVersion: 2 };
        classroomAPI.createGroup.mockReturnValue(slow.promise);
        const result = await renderInClass();
        await act(async () => result.current.handleShowClassList());
        act(() => {
            result.current.handleCreateClassWithAssignment({ name: made.name, year: 2026, studentCount: 30 });
        });
        await act(async () => result.current.handleSelectGroup(g2));
        await act(async () => result.current.shared.handleOpenCatalog());
        await act(async () => slow.resolve(made));
        expect(result.current.selectedGroup).toEqual(made);
        expect(over(result)).toEqual([]);
    });

    test('a report sent before leaving does not mark the shared assignment opened later', async () => {
        const slow = later();
        classroomAPI.reportSharedAssignment.mockReturnValue(slow.promise);
        const result = await renderInClass();
        act(() => {
            result.current.shared.handleReportShared('s1', '理由');
        });
        await act(async () => result.current.handleShowClassList());
        await act(async () => result.current.handleSelectGroup(g2));
        await act(async () => result.current.shared.handleOpenSharedDetail('s2'));
        await act(async () => slow.resolve({}));
        expect(result.current.shared.reportSent).toBe(false);
    });

    test('a report that fails after leaving is told where the teacher is now', async () => {
        const slow = later();
        const showError = jest.fn();
        classroomAPI.reportSharedAssignment.mockReturnValue(slow.promise);
        const result = await renderInClass(showError);
        act(() => {
            result.current.shared.handleReportShared('s1', '理由');
        });
        await act(async () => result.current.handleShowClassList());
        await act(async () => slow.reject(new TypeError('Failed to fetch')));
        expect(result.current.shared.reportError).toBeNull();
        expect(showError).toHaveBeenCalledTimes(1);
    });

    test.each([
        ['一覧', 'listSharedAssignments', (shared) => shared.handleOpenCatalog()],
        ['詳細', 'getSharedAssignment', (shared) => shared.handleOpenSharedDetail('s1')],
    ])('a failure to read みんなの課題 (%s) is not told after leaving the class', async (_name, api, open) => {
        const slow = later();
        const showError = jest.fn();
        classroomAPI[api].mockReturnValue(slow.promise);
        const result = await renderInClass(showError);
        act(() => {
            open(result.current.shared);
        });
        await act(async () => result.current.handleShowClassList());
        await act(async () => slow.reject(new TypeError('Failed to fetch')));
        expect(showError).not.toHaveBeenCalled();
    });
});

// The link on the screen of the classes did nothing when this was not handed over (#5453).
test('hands over the way to choose another Google account', async () => {
    const result = await renderInClass();
    expect(result.current.handleChooseGoogleAccount).toEqual(expect.any(Function));
});
