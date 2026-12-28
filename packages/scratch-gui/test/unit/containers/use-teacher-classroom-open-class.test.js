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

const renderInClass = async () => {
    const props = {
        clearError: jest.fn(),
        dispatch: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        mode: 'teacher',
        phase: 'teacher-class-list',
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        showError: jest.fn(),
        showSessionExpiredError: jest.fn(),
        vm: {},
    };
    const { result } = renderHook(() => useTeacherClassroom(props));
    await act(async () => result.current.setIdToken(`h.${btoa(JSON.stringify({ sub: 'teacher' }))}.s`));
    await act(async () => result.current.handleSelectGroup(g1));
    return result;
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
        await act(async () =>
            result.current.notificationsCenter.handleOpenLink({ kind: 'classroom', classroomId: 'c2' }),
        );
        expect(result.current.selectedGroup).toEqual(g2);
        expect(over(result)).toEqual([]);
    });

    test('the catalog and the share step still open together with their class', async () => {
        const result = await renderInClass();
        await act(async () => result.current.notificationsCenter.handleOpenLink({ kind: 'shared-mine' }));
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
});
