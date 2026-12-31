/* eslint-env jest */
/**
 * `groupsLoaded` tells "class list not loaded yet" apart from "no classes", so
 * the menu bar's「前に開いた課題を開く」request does not wait forever (#1199).
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import useTeacherGroups from '../../../src/containers/use-teacher-groups.js';

const mockCreateGroup = jest.fn();
const mockListGroups = jest.fn();
const mockMigrateGroups = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        createGroup: (...args) => mockCreateGroup(...args),
        listGroups: (...args) => mockListGroups(...args),
        migrateGroups: (...args) => mockMigrateGroups(...args),
    },
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const baseProps = {
    handleTeacher401: jest.fn(),
    setClassrooms: jest.fn(),
    setSelectedClassroom: jest.fn(),
    loadClassrooms: jest.fn(() => Promise.resolve()),
    clearError: jest.fn(),
    showError: jest.fn(),
    intl: { formatMessage: () => '' },
    setIsLoading: jest.fn(),
    setPhase: jest.fn(),
};

// Tokens of the same teacher: the second one renews the login.
const token = (n) => `h.${btoa(JSON.stringify({ sub: 'a', n }))}.s`;

const renderGroups = (idToken) =>
    renderHook((props) => useTeacherGroups(props), { initialProps: { ...baseProps, idToken } });

describe('useTeacherGroups groupsLoaded (#1199)', () => {
    beforeEach(() => {
        mockListGroups.mockReset();
        mockMigrateGroups.mockReset().mockResolvedValue({});
    });

    test('is false without a login', () => {
        const { result } = renderGroups(null);
        expect(result.current.groupsLoaded).toBe(false);
    });

    test('becomes true when the list loads empty', async () => {
        mockListGroups.mockResolvedValue({ groups: [] });
        const { result } = renderGroups('tok');
        expect(result.current.groupsLoaded).toBe(false);
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        expect(result.current.groups).toEqual([]);
        expect(result.current.groupsKnown).toBe(true);
    });

    test('becomes true when the list fails to load', async () => {
        mockListGroups.mockRejectedValue(new Error('network'));
        const { result } = renderGroups('tok');
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        // Settled, but whether there is a class is not known (#5414).
        expect(result.current.groupsKnown).toBe(false);
    });

    test('an answer asked for before classes were imported does not take them away again (#5414)', async () => {
        const old = { groupId: 'g1', schemaVersion: 2 };
        const imported = { groupId: 'g2', schemaVersion: 2 };
        mockListGroups.mockResolvedValue({ groups: [old] });
        const { result } = renderGroups('tok');
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        let answer;
        mockListGroups.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        let reading;
        act(() => {
            reading = result.current.loadGroups();
        });
        act(() => result.current.setGroups((prev) => [...prev, imported]));
        await act(async () => {
            answer({ groups: [old] });
            await reading;
        });
        expect(result.current.groups).toEqual([old, imported]);
        // A reading that starts afterwards counts again.
        mockListGroups.mockResolvedValue({ groups: [imported] });
        await act(async () => {
            await result.current.loadGroups();
        });
        expect(result.current.groups).toEqual([imported]);
    });

    test('resets for a different login', async () => {
        mockListGroups.mockResolvedValue({ groups: [{ groupId: 'g1', schemaVersion: 2 }] });
        const { result, rerender } = renderGroups('tok-a');
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        mockListGroups.mockReturnValue(new Promise(() => {}));
        rerender({ ...baseProps, idToken: 'tok-b' });
        expect(result.current.groupsLoaded).toBe(false);
    });

    test('reading the list again in the same login does not draw the screen again by itself', async () => {
        // A new mark on every reading would never stop when the reading is made anew on every drawing.
        mockListGroups.mockRejectedValue(new Error('network'));
        const { result } = renderGroups('tok');
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        await act(async () => {});
        const drawn = result.current;
        await act(async () => {
            await drawn.loadGroups();
        });
        expect(result.current).toBe(drawn);
    });

    test('waits again after a login with the same token, when the login had expired without a list', async () => {
        mockListGroups.mockRejectedValue(Object.assign(new Error('x'), { status: 401 }));
        const { result, rerender } = renderGroups('tok');
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        // An expired login keeps what is on the screen: nothing is reset, unlike a logout.
        rerender({ ...baseProps, idToken: null });
        let answer;
        mockListGroups.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        rerender({ ...baseProps, idToken: 'tok' });
        expect(result.current.groupsLoaded).toBe(false);
        await act(async () => answer({ groups: [{ groupId: 'g1', schemaVersion: 2 }] }));
        expect(result.current.groupsLoaded).toBe(true);
    });

    test('keeps loading after a failure until the reading after the migration ends too (#5483)', async () => {
        mockListGroups.mockRejectedValueOnce(new Error('network'));
        let answer;
        mockListGroups.mockReturnValueOnce(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        const { result } = renderGroups('tok');
        await waitFor(() => expect(mockListGroups).toHaveBeenCalledTimes(2));
        expect(result.current.groupsLoaded).toBe(false);
        await act(async () => answer({ groups: [{ groupId: 'g1', schemaVersion: 2 }] }));
        expect(result.current.groupsLoaded).toBe(true);
        expect(result.current.groupsKnown).toBe(true);
    });

    test('reading again after a failure loads, then shows the classes (#5483)', async () => {
        mockListGroups.mockRejectedValue(new Error('network'));
        const { result } = renderGroups('tok');
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        let answer;
        mockListGroups.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        act(() => {
            result.current.retryGroups();
        });
        expect(result.current.groupsLoaded).toBe(false);
        await act(async () => answer({ groups: [{ groupId: 'g1', schemaVersion: 2 }] }));
        expect(result.current.groupsLoaded).toBe(true);
        expect(result.current.groupsKnown).toBe(true);
        expect(result.current.groups).toHaveLength(1);
    });

    test('reading again that fails again ends the loading (#5483)', async () => {
        mockListGroups.mockRejectedValue(new Error('network'));
        const { result } = renderGroups('tok');
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        await act(async () => {
            await result.current.retryGroups();
        });
        expect(result.current.groupsLoaded).toBe(true);
        expect(result.current.groupsKnown).toBe(false);
    });

    test('keeps loading while the login is being renewed, then shows the classes (#5483)', async () => {
        mockListGroups.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 401 }));
        let renew;
        const waitForRenewal = () =>
            new Promise((resolve) => {
                renew = resolve;
            });
        const props = { ...baseProps, waitForRenewal };
        const { result, rerender } = renderHook((p) => useTeacherGroups(p), {
            initialProps: { ...props, idToken: token(1) },
        });
        await act(async () => {});
        expect(result.current.groupsLoaded).toBe(false);
        mockListGroups.mockResolvedValue({ groups: [{ groupId: 'g1', schemaVersion: 2 }] });
        await act(async () => {
            renew(token(2));
            rerender({ ...props, idToken: token(2) });
        });
        expect(result.current.groupsKnown).toBe(true);
        expect(mockMigrateGroups).not.toHaveBeenCalled();
    });

    test.each([
        ['the login could not be renewed', async () => null],
        ['the renewal gave the same token back', async () => 'tok'],
    ])('ends the loading when %s (#5483)', async (_name, waitForRenewal) => {
        mockListGroups.mockRejectedValue(Object.assign(new Error('x'), { status: 401 }));
        const { result } = renderHook((p) => useTeacherGroups(p), {
            initialProps: { ...baseProps, waitForRenewal, idToken: 'tok' },
        });
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        expect(result.current.groupsKnown).toBe(false);
    });

    test('a class made while the list cannot be read is on the list (#5483)', async () => {
        mockListGroups.mockRejectedValue(new Error('network'));
        const made = { groupId: 'new', name: '1組', schemaVersion: 2 };
        mockCreateGroup.mockResolvedValue(made);
        const { result } = renderGroups('tok');
        await waitFor(() => expect(result.current.groupsLoaded).toBe(true));
        await act(() =>
            result.current.handleCreateClassWithAssignment({ name: '1組', year: 2026, studentCount: 40 }),
        );
        expect(result.current.groups).toEqual([{ ...made, role: 'owner' }]);
        expect(result.current.groupsKnown).toBe(false);
        // Reading it again does not show the class twice.
        mockListGroups.mockResolvedValue({ groups: [{ ...made, role: 'owner' }] });
        await act(() => result.current.retryGroups());
        expect(result.current.groups).toHaveLength(1);
    });

    // A mark of the old request would take the place of the current one: "loading" would never end.
    test.each([
        ['the login before', [null, 'tok']],
        ['the token before it was renewed', [token(2)]],
    ])('stays settled after a failure when an answer to %s fails later', async (_name, idTokens) => {
        const asked = [];
        // Without the migration there is no second reading to wait for (#5483).
        mockMigrateGroups.mockRejectedValue(new Error('network'));
        mockListGroups.mockImplementation(() => new Promise((_resolve, reject) => asked.push(reject)));
        const { result, rerender } = renderGroups(idTokens[0] ? token(1) : 'tok');
        for (const idToken of idTokens) rerender({ ...baseProps, idToken });
        expect(asked).toHaveLength(2);
        await act(async () => asked[1](new Error('network')));
        expect(result.current.groupsLoaded).toBe(true);
        await act(async () => asked[0](new Error('network')));
        expect(result.current.groupsLoaded).toBe(true);
    });
});
