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
