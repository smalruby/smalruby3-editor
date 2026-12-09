/* eslint-env jest */
import { act, renderHook } from '@testing-library/react';
import useSharedAssignments from '../../../src/containers/use-shared-assignments.js';
import classroomAPI from '../../../src/lib/classroom-api.js';

const deferred = () => {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
};

const renderShared = () =>
    renderHook(() =>
        useSharedAssignments({
            idToken: 'token',
            handleTeacher401: jest.fn(),
            loadClassrooms: jest.fn(),
            clearError: jest.fn(),
            showError: jest.fn(),
            intl: { formatMessage: (m) => m.defaultMessage },
            setIsLoading: jest.fn(),
        }),
    );

const renderSharedWithToken = (initialToken) =>
    renderHook(
        ({ idToken }) =>
            useSharedAssignments({
                idToken,
                handleTeacher401: jest.fn(),
                loadClassrooms: jest.fn(),
                clearError: jest.fn(),
                showError: jest.fn(),
                intl: { formatMessage: (m) => m.defaultMessage },
                setIsLoading: jest.fn(),
            }),
        { initialProps: { idToken: initialToken } },
    );

describe('useSharedAssignments catalog', () => {
    afterEach(() => jest.restoreAllMocks());

    test('only the latest filter request sets the list (#2789: filters apply at once)', async () => {
        const first = deferred();
        const second = deferred();
        jest.spyOn(classroomAPI, 'listSharedAssignments')
            .mockReturnValueOnce(first.promise)
            .mockReturnValueOnce(second.promise);
        const { result } = renderShared();

        act(() => {
            result.current.handleApplyCatalogFilters({ schoolLevel: 'junior-high' });
        });
        act(() => {
            result.current.handleApplyCatalogFilters({ schoolLevel: 'high' });
        });
        await act(async () => {
            second.resolve({ items: [{ sharedId: 'new' }], cursor: null });
            await second.promise;
        });
        expect(result.current.catalogLoading).toBe(false);
        // The older response arrives last and must not overwrite the newer list.
        await act(async () => {
            first.resolve({ items: [{ sharedId: 'old' }], cursor: 'c1' });
            await first.promise;
        });
        expect(result.current.catalogItems.map((i) => i.sharedId)).toEqual(['new']);
        expect(result.current.catalogCursor).toBeNull();
    });

    test('the list is still loading while a newer request is pending', async () => {
        const first = deferred();
        const second = deferred();
        jest.spyOn(classroomAPI, 'listSharedAssignments')
            .mockReturnValueOnce(first.promise)
            .mockReturnValueOnce(second.promise);
        const { result } = renderShared();

        act(() => {
            result.current.handleApplyCatalogFilters({ grade: '1' });
        });
        act(() => {
            result.current.handleApplyCatalogFilters({ grade: '2' });
        });
        await act(async () => {
            first.resolve({ items: [{ sharedId: 'old' }] });
            await first.promise;
        });
        expect(result.current.catalogLoading).toBe(true);
        expect(result.current.catalogItems).toEqual([]);
        await act(async () => {
            second.resolve({ items: [{ sharedId: 'new' }] });
            await second.promise;
        });
        expect(result.current.catalogLoading).toBe(false);
        expect(result.current.catalogItems.map((i) => i.sharedId)).toEqual(['new']);
    });
});

describe('useSharedAssignments result toasts (#3011)', () => {
    afterEach(() => jest.restoreAllMocks());

    test('an import replaces the broaden toast, and dismiss clears it', async () => {
        jest.spyOn(classroomAPI, 'updateSharedAssignment').mockResolvedValue({});
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({ items: [] });
        jest.spyOn(classroomAPI, 'importSharedAssignment').mockResolvedValue({
            assignmentName: 'ねこあつめ入門',
            classroomId: 'c9',
        });
        const { result } = renderShared();

        act(() => result.current.handleOpenBroaden({ sharedId: 's1' }));
        await act(async () => {
            await result.current.handleBroadenShared({});
        });
        expect(result.current.broadenDone).toBe(true);

        await act(async () => {
            await result.current.handleImportShared('s2', 'g1');
        });
        expect(result.current.lastImported).toEqual({ assignmentName: 'ねこあつめ入門', classroomId: 'c9' });
        expect(result.current.broadenDone).toBe(false);

        act(() => result.current.handleDismissImported());
        expect(result.current.lastImported).toBeNull();
    });

    test('a broaden replaces the import toast, and dismiss clears it', async () => {
        jest.spyOn(classroomAPI, 'updateSharedAssignment').mockResolvedValue({});
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({ items: [] });
        jest.spyOn(classroomAPI, 'importSharedAssignment').mockResolvedValue({ classroomId: 'c9' });
        const { result } = renderShared();

        await act(async () => {
            await result.current.handleImportShared('s2', 'g1');
        });
        act(() => result.current.handleOpenBroaden({ sharedId: 's1' }));
        await act(async () => {
            await result.current.handleBroadenShared({});
        });
        expect(result.current.lastImported).toBeNull();
        expect(result.current.broadenDone).toBe(true);

        act(() => result.current.handleDismissBroaden());
        expect(result.current.broadenDone).toBe(false);
    });
});

describe('useSharedAssignments withdraw / republish (#3214)', () => {
    afterEach(() => jest.restoreAllMocks());

    test('withdrawing from the all tab goes back to the mine tab and shows a toast', async () => {
        jest.spyOn(classroomAPI, 'unlistSharedAssignment').mockResolvedValue({});
        const list = jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({ items: [] });
        const { result } = renderShared();

        await act(async () => {
            await result.current.handleOpenCatalog();
        });
        expect(result.current.catalogTab).toBe('all');
        await act(async () => {
            await result.current.handleSetSharedStatus('s1', 'unlisted', 'ねこあつめ入門');
        });
        // The tab and the list agree: both are 自分の投稿.
        expect(result.current.catalogTab).toBe('mine');
        expect(list).toHaveBeenLastCalledWith('token', { mine: '1' });
        expect(result.current.sharedStatusChanged).toEqual(
            expect.objectContaining({ status: 'unlisted', title: 'ねこあつめ入門' }),
        );

        act(() => result.current.handleDismissSharedStatusChanged());
        expect(result.current.sharedStatusChanged).toBeNull();
    });

    test('republishing shows a toast and replaces the other result toasts', async () => {
        jest.spyOn(classroomAPI, 'updateSharedAssignment').mockResolvedValue({});
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({ items: [] });
        jest.spyOn(classroomAPI, 'importSharedAssignment').mockResolvedValue({ classroomId: 'c9' });
        const { result } = renderShared();

        act(() => result.current.handleOpenBroaden({ sharedId: 's1' }));
        await act(async () => {
            await result.current.handleBroadenShared({});
        });
        expect(result.current.catalogTab).toBe('mine');
        await act(async () => {
            await result.current.handleSetSharedStatus('s1', 'published', 'ねこあつめ入門');
        });
        expect(result.current.broadenDone).toBe(false);
        expect(result.current.sharedStatusChanged).toEqual(
            expect.objectContaining({ status: 'published', title: 'ねこあつめ入門' }),
        );

        await act(async () => {
            await result.current.handleImportShared('s2', 'g1');
        });
        expect(result.current.sharedStatusChanged).toBeNull();
    });

    test('a failed withdraw shows no toast', async () => {
        jest.spyOn(classroomAPI, 'unlistSharedAssignment').mockRejectedValue(new Error('boom'));
        const { result } = renderShared();

        await act(async () => {
            await result.current.handleSetSharedStatus('s1', 'unlisted', 'ねこあつめ入門');
        });
        expect(result.current.sharedStatusChanged).toBeNull();
    });

    test('switching the tab clears the toast', async () => {
        jest.spyOn(classroomAPI, 'unlistSharedAssignment').mockResolvedValue({});
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({ items: [] });
        const { result } = renderShared();

        await act(async () => {
            await result.current.handleSetSharedStatus('s1', 'unlisted', 'ねこあつめ入門');
        });
        await act(async () => {
            await result.current.handleCatalogTabChange('all');
        });
        expect(result.current.sharedStatusChanged).toBeNull();
    });
});

describe('useSharedAssignments own author profile (#3013)', () => {
    beforeEach(() => window.localStorage.clear());
    afterEach(() => jest.restoreAllMocks());

    test('opening the share step loads the display name of the own posts when nothing is remembered', async () => {
        const list = jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({
            items: [{ sharedId: 's1', authorName: 'るびお', authorAffiliation: '島根県', updatedAt: '2026-12-01' }],
        });
        const { result } = renderShared();
        expect(result.current.ownAuthorProfile).toBeNull();
        await act(async () => {
            result.current.handleOpenShareFor({ classroomId: 'c1' });
            await Promise.resolve();
        });
        expect(list).toHaveBeenCalledWith('token', { mine: '1' });
        expect(result.current.ownAuthorProfile).toEqual({ authorName: 'るびお', authorAffiliation: '島根県' });
    });

    test('does not ask the server when this browser remembers the profile', () => {
        window.localStorage.setItem(
            'smalruby:sharedAuthorProfile',
            JSON.stringify({ authorName: '記憶済み', authorAffiliation: '' }),
        );
        const list = jest.spyOn(classroomAPI, 'listSharedAssignments');
        const { result } = renderShared();
        act(() => {
            result.current.handleOpenShareFor({ classroomId: 'c1' });
        });
        expect(list).not.toHaveBeenCalled();
    });

    test('a failure to load the own posts is ignored (the field just stays empty)', async () => {
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockRejectedValue(new Error('offline'));
        const { result } = renderShared();
        await act(async () => {
            result.current.handleOpenShareFor({ classroomId: 'c1' });
            await Promise.resolve();
        });
        expect(result.current.ownAuthorProfile).toBeNull();
        expect(result.current.shareTarget).toEqual({ classroomId: 'c1' });
    });

    test('the display name of one teacher is not used after another teacher logs in', async () => {
        const list = jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({
            items: [{ sharedId: 's1', authorName: 'るびお', authorAffiliation: '島根県', updatedAt: '2026-12-01' }],
        });
        const { result, rerender } = renderSharedWithToken('token-a');
        await act(async () => {
            result.current.handleOpenShareFor({ classroomId: 'c1' });
            await Promise.resolve();
        });
        expect(result.current.ownAuthorProfile).toEqual({ authorName: 'るびお', authorAffiliation: '島根県' });
        // The modal stays mounted across logout: the next teacher must not see it.
        rerender({ idToken: null });
        expect(result.current.ownAuthorProfile).toBeNull();
        list.mockResolvedValue({ items: [] });
        rerender({ idToken: 'token-b' });
        expect(result.current.ownAuthorProfile).toBeNull();
        await act(async () => {
            result.current.handleOpenShareFor({ classroomId: 'c2' });
            await Promise.resolve();
        });
        expect(list).toHaveBeenLastCalledWith('token-b', { mine: '1' });
        expect(result.current.ownAuthorProfile).toBeNull();
    });

    test('a lookup that answers after the teacher changed is not used', async () => {
        const pending = deferred();
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockReturnValue(pending.promise);
        const { result, rerender } = renderSharedWithToken('token-a');
        act(() => {
            result.current.handleOpenShareFor({ classroomId: 'c1' });
        });
        rerender({ idToken: 'token-b' });
        await act(async () => {
            pending.resolve({ items: [{ sharedId: 's1', authorName: 'るびお', updatedAt: '2026-12-01' }] });
            await pending.promise;
        });
        expect(result.current.ownAuthorProfile).toBeNull();
    });

    test('asks the server once per login even when the own posts have no display name', async () => {
        const list = jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({ items: [] });
        const { result } = renderShared();
        for (const classroomId of ['c1', 'c2']) {
            await act(async () => {
                result.current.handleOpenShareFor({ classroomId });
                await Promise.resolve();
            });
        }
        expect(list).toHaveBeenCalledTimes(1);
    });

    test('a further page of the 自分の投稿 tab does not replace the newest display name', async () => {
        jest.spyOn(classroomAPI, 'listSharedAssignments')
            .mockResolvedValueOnce({
                items: [{ sharedId: 'new', authorName: '新しい名前', updatedAt: '2026-12-01' }],
                cursor: 'c1',
            })
            .mockResolvedValueOnce({ items: [{ sharedId: 'old', authorName: '古い名前', updatedAt: '2026-11-01' }] });
        const { result } = renderShared();
        await act(async () => {
            result.current.handleCatalogTabChange('mine');
            await Promise.resolve();
        });
        await act(async () => {
            await result.current.handleLoadMoreCatalog({});
        });
        expect(result.current.ownAuthorProfile).toEqual({ authorName: '新しい名前', authorAffiliation: '' });
    });

    test('the 自分の投稿 tab remembers the display name of the own posts', async () => {
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({
            items: [
                { sharedId: 'l', authorName: '', visibility: 'limited', updatedAt: '2026-12-04' },
                { sharedId: 'p', authorName: 'るびお', authorAffiliation: null, updatedAt: '2026-11-01' },
            ],
        });
        const { result } = renderShared();
        await act(async () => {
            result.current.handleCatalogTabChange('mine');
            await Promise.resolve();
        });
        expect(result.current.ownAuthorProfile).toEqual({ authorName: 'るびお', authorAffiliation: '' });
    });
});

describe('useSharedAssignments clears the error of the screen left behind (#3239)', () => {
    afterEach(() => jest.restoreAllMocks());

    const renderWithClearError = () => {
        const clearError = jest.fn();
        const hook = renderHook(() =>
            useSharedAssignments({
                idToken: 'token',
                handleTeacher401: jest.fn(),
                loadClassrooms: jest.fn(),
                clearError,
                showError: jest.fn(),
                intl: { formatMessage: (m) => m.defaultMessage },
                setIsLoading: jest.fn(),
            }),
        );
        return { ...hook, clearError };
    };

    test.each([
        ['handleOpenShareFor', (s) => s.handleOpenShareFor({ classroomId: 'c1' })],
        ['handleCloseShareForm', (s) => s.handleCloseShareForm()],
        ['handleOpenPasscodeImport', (s) => s.handleOpenPasscodeImport()],
        ['handleClosePasscodeImport', (s) => s.handleClosePasscodeImport()],
        ['handleOpenCatalog', (s) => s.handleOpenCatalog()],
        ['handleOpenCatalogMine', (s) => s.handleOpenCatalogMine()],
        ['handleCloseCatalog', (s) => s.handleCloseCatalog()],
        ['handleCatalogTabChange', (s) => s.handleCatalogTabChange('mine')],
        ['handleCloseSharedDetail', (s) => s.handleCloseSharedDetail()],
        ['handleOpenBroaden', (s) => s.handleOpenBroaden({ sharedId: 's1' })],
        ['handleCloseBroaden', (s) => s.handleCloseBroaden()],
    ])('%s clears the error', async (_name, open) => {
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({ items: [] });
        const { result, clearError } = renderWithClearError();
        await act(async () => {
            open(result.current);
            await Promise.resolve();
        });
        expect(clearError).toHaveBeenCalled();
    });
});

describe('useSharedAssignments report failure (#3277)', () => {
    afterEach(() => jest.restoreAllMocks());

    const renderWithSpies = () => {
        const showError = jest.fn();
        const clearError = jest.fn();
        const hook = renderHook(() =>
            useSharedAssignments({
                idToken: 'token',
                handleTeacher401: jest.fn(),
                loadClassrooms: jest.fn(),
                clearError,
                showError,
                intl: { formatMessage: (m) => m.defaultMessage },
                setIsLoading: jest.fn(),
            }),
        );
        return { ...hook, showError, clearError };
    };

    test('a failed report is kept for the dialog, not shown at the top of the screen', async () => {
        jest.spyOn(classroomAPI, 'reportSharedAssignment').mockRejectedValue(new TypeError('Failed to fetch'));
        const { result, showError } = renderWithSpies();

        await act(async () => {
            await result.current.handleReportShared('s1', '理由');
        });
        expect(showError).not.toHaveBeenCalled();
        expect(typeof result.current.reportError).toBe('string');
        expect(result.current.reportError.length).toBeGreaterThan(0);
        expect(result.current.reportSent).toBe(false);
    });

    test('sending again clears the failure, and a success marks the report as sent', async () => {
        jest.spyOn(classroomAPI, 'reportSharedAssignment')
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValueOnce({});
        const { result } = renderWithSpies();

        await act(async () => {
            await result.current.handleReportShared('s1', '理由');
        });
        expect(result.current.reportError).toBeTruthy();
        await act(async () => {
            await result.current.handleReportShared('s1', '理由');
        });
        expect(result.current.reportError).toBeNull();
        expect(result.current.reportSent).toBe(true);
    });

    test('closing the report dialog forgets the failure', async () => {
        jest.spyOn(classroomAPI, 'reportSharedAssignment').mockRejectedValue(new TypeError('Failed to fetch'));
        const { result } = renderWithSpies();

        await act(async () => {
            await result.current.handleReportShared('s1', '理由');
        });
        act(() => result.current.handleClearReportError());
        expect(result.current.reportError).toBeNull();
    });
});

describe('useSharedAssignments import waits for the reloaded list (#3283)', () => {
    afterEach(() => jest.restoreAllMocks());

    const renderWithLoad = (loadClassrooms) =>
        renderHook(() =>
            useSharedAssignments({
                idToken: 'token',
                handleTeacher401: jest.fn(),
                loadClassrooms,
                clearError: jest.fn(),
                showError: jest.fn(),
                intl: { formatMessage: (m) => m.defaultMessage },
                setIsLoading: jest.fn(),
            }),
        );

    test('the catalog stays open and no toast shows until the list of the class is reloaded', async () => {
        jest.spyOn(classroomAPI, 'listSharedAssignments').mockResolvedValue({ items: [] });
        jest.spyOn(classroomAPI, 'getSharedAssignment').mockResolvedValue({ sharedId: 's2' });
        jest.spyOn(classroomAPI, 'importSharedAssignment').mockResolvedValue({
            assignmentName: 'ねこあつめ入門',
            classroomId: 'c9',
        });
        const reload = deferred();
        const loadClassrooms = jest.fn(() => reload.promise);
        const { result } = renderWithLoad(loadClassrooms);

        await act(async () => {
            result.current.handleOpenCatalog();
        });
        await act(async () => {
            await result.current.handleOpenSharedDetail('s2');
        });
        let importing;
        await act(async () => {
            importing = result.current.handleImportShared('s2', 'g1');
        });
        expect(loadClassrooms).toHaveBeenCalled();
        // While the list is reloading the board would show "まだ課題がありません".
        expect(result.current.showCatalog).toBe(true);
        expect(result.current.lastImported).toBeNull();

        await act(async () => {
            reload.resolve();
            await importing;
        });
        expect(result.current.showCatalog).toBe(false);
        expect(result.current.sharedDetail).toBeNull();
        expect(result.current.lastImported).toEqual({ assignmentName: 'ねこあつめ入門', classroomId: 'c9' });
    });

    test('an import by 合言葉 also waits for the reloaded list', async () => {
        jest.spyOn(classroomAPI, 'importSharedByPasscode').mockResolvedValue({
            assignmentName: 'ねこあつめ入門',
            classroomId: 'c9',
        });
        const reload = deferred();
        const loadClassrooms = jest.fn(() => reload.promise);
        const { result } = renderWithLoad(loadClassrooms);

        act(() => result.current.handleOpenPasscodeImport());
        let importing;
        await act(async () => {
            importing = result.current.handleImportByPasscode('abcd', 'g1');
        });
        expect(loadClassrooms).toHaveBeenCalled();
        expect(result.current.showPasscodeImport).toBe(true);
        expect(result.current.lastImported).toBeNull();

        await act(async () => {
            reload.resolve();
            await importing;
        });
        expect(result.current.showPasscodeImport).toBe(false);
        expect(result.current.lastImported).toEqual({ assignmentName: 'ねこあつめ入門', classroomId: 'c9' });
    });
});
