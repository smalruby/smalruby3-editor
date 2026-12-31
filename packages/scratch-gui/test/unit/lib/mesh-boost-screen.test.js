/* eslint-env jest */
import { meshBoostContextOf, meshBoostMinutesLeft } from '../../../src/lib/mesh-boost-screen.js';

const joined = { role: 'student', classroomId: 'c1', sessionToken: 'dummy' };
const stateOf = ({ classroom = joined, isFullScreen = true, mobileGui = false } = {}) => ({
    scratchGui: { classroom, mode: { isFullScreen }, textbookLayout: { mobileGui } },
});

describe('meshBoostMinutesLeft (#5222)', () => {
    test.each([
        [180000, 3],
        [179999, 3],
        [120000, 3],
        [119999, 2],
        [60000, 2],
        [59999, 1],
        [1000, 1],
        [0, 1],
    ])('%d ms left is shown as %d', (ms, minutes) => {
        expect(meshBoostMinutesLeft(ms)).toBe(minutes);
    });
});

describe('meshBoostContextOf (#5222)', () => {
    test('a student in an assignment, in full screen', () => {
        expect(meshBoostContextOf(stateOf())).toEqual({ inAssignment: true, fullScreen: true });
    });

    test('not in full screen', () => {
        expect(meshBoostContextOf(stateOf({ isFullScreen: false }))).toEqual({
            inAssignment: true,
            fullScreen: false,
        });
    });

    test.each([
        ['nobody', null],
        ['a teacher', { ...joined, role: 'teacher' }],
        ['a student who has not joined yet', { ...joined, sessionToken: null }],
    ])('%s is not in an assignment', (_name, classroom) => {
        expect(meshBoostContextOf(stateOf({ classroom })).inAssignment).toBe(false);
    });

    test('the play view of the phone is not the full screen: the picture is not shown there', () => {
        expect(meshBoostContextOf(stateOf({ mobileGui: true })).fullScreen).toBe(false);
    });
});
