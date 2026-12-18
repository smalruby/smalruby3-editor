/* eslint-env jest */
/**
 * ［いまの様子］の読み込み (#2989): 席の一覧を返し、失敗は null（画面全体のエラーにしない）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherGroups from '../../../src/containers/use-teacher-groups.js';

const mockGetGroupPresence = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getGroupPresence: (...args) => mockGetGroupPresence(...args),
        listGroups: () => Promise.resolve({ groups: [] }),
        migrateGroups: () => Promise.resolve({}),
    },
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const makeProps = () => ({
    idToken: 'tok',
    handleTeacher401: jest.fn(() => Promise.resolve('new-tok')),
    setClassrooms: jest.fn(),
    setSelectedClassroom: jest.fn(),
    loadClassrooms: jest.fn(() => Promise.resolve()),
    clearError: jest.fn(),
    showError: jest.fn(),
    intl: { formatMessage: () => 'error' },
    setIsLoading: jest.fn(),
    setPhase: jest.fn(),
});

const renderGroups = async (props) => {
    const hook = renderHook(() => useTeacherGroups(props));
    await act(async () => {});
    return hook;
};

describe('useTeacherGroups loadGroupPresence', () => {
    beforeEach(() => mockGetGroupPresence.mockReset());

    test('returns the seats of the class', async () => {
        mockGetGroupPresence.mockResolvedValue({ seats: [{ seatNumber: 2, classroomId: 'c1' }] });
        const props = makeProps();
        const { result } = await renderGroups(props);
        let seats;
        await act(async () => {
            seats = await result.current.loadGroupPresence('g1');
        });
        expect(mockGetGroupPresence).toHaveBeenCalledWith('tok', 'g1');
        expect(seats).toEqual([{ seatNumber: 2, classroomId: 'c1' }]);
    });

    test('a failure gives null without the screen-wide error', async () => {
        mockGetGroupPresence.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }));
        const props = makeProps();
        const { result } = await renderGroups(props);
        let seats;
        await act(async () => {
            seats = await result.current.loadGroupPresence('g1');
        });
        expect(seats).toBeNull();
        expect(props.showError).not.toHaveBeenCalled();
    });

    test('reads again with a new token after a 401', async () => {
        mockGetGroupPresence
            .mockRejectedValueOnce(Object.assign(new Error('x'), { status: 401 }))
            .mockResolvedValueOnce({ seats: [] });
        const props = makeProps();
        const { result } = await renderGroups(props);
        let seats;
        await act(async () => {
            seats = await result.current.loadGroupPresence('g1');
        });
        expect(mockGetGroupPresence).toHaveBeenLastCalledWith('new-tok', 'g1');
        expect(seats).toEqual([]);
    });
});
