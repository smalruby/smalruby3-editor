/* eslint-env jest */
/**
 * クラスの一覧に出す、標準課題の割り当ての続き（EPIC #5413 の P7・P9・P11）。
 * 途中のクラスは、この端末の印と課題の一覧の両方から決める。印が古くなる場面をここに書く。
 */
import { act, renderHook } from '@testing-library/react';
import useStandardLeft from '../../../src/containers/use-standard-left.js';
import { resetStandardIndexCache } from '../../../src/containers/use-standard-source.js';
import { changeStandardNotes } from '../../../src/lib/classroom-standard-note-storage.js';
import { loadStandardPlans, saveStandardPlan } from '../../../src/lib/classroom-standard-plan-storage.js';

const unit = (name, count) => ({
    name,
    title: name,
    schoolType: 'jhs',
    times: Array.from({ length: count }, (_, i) => ({ id: `${name}-${i + 1}`, number: i + 1 })),
});
const INDEX = { units: [unit('chat', 3), unit('sensor', 2)], moved: [] };
const TOKEN = 'tok';
const group = (groupId, over = {}) => ({
    groupId,
    year: 2027,
    status: 'active',
    role: 'owner',
    googleClassroomCourseId: `course-${groupId}`,
    ...over,
});
const row = (groupId, id, over = {}) => ({
    classroomId: `${groupId}-${id}`,
    groupId,
    standardSource: { id },
    hasAssignment: true,
    ...over,
});
const mark = (groupId, ...units) => saveStandardPlan(TOKEN, groupId, { units, unsent: [] });
const CHAT = ['chat-1', 'chat-2', 'chat-3'];

const renderLeft = async (over = {}) => {
    const props = {
        idToken: TOKEN,
        phase: 'teacher-class-list',
        classrooms: [],
        archivedClassrooms: [],
        classroomsListed: true,
        groups: [group('g1')],
        groupsKnown: true,
        ...over,
    };
    const hook = renderHook((p) => useStandardLeft(p), { initialProps: props });
    await act(async () => {});
    return { ...hook, props };
};
const unassigned = (result) => result.current.unassignedGroups.map((g) => g.groupId);

describe('useStandardLeft', () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: new Date(2027, 3, 5) });
        window.localStorage.clear();
        resetStandardIndexCache();
        global.fetch = jest.fn(async () => ({ ok: true, json: async () => INDEX }));
    });
    afterEach(() => {
        jest.useRealTimers();
        delete global.fetch;
    });

    describe('classes without an assignment', () => {
        test('the imported ones of this year, the co-managed ones too (they can be given one)', async () => {
            const { result } = await renderLeft({
                groups: [
                    group('g1'),
                    group('g2', { role: 'co-teacher' }),
                    group('byHand', { googleClassroomCourseId: null }),
                    group('lastYear', { year: 2026 }),
                    group('archived', { status: 'archived' }),
                    group('has'),
                    group('putAway'),
                ],
                classrooms: [row('has', 'other', { standardSource: null })],
                archivedClassrooms: [row('putAway', 'chat-1')],
            });
            expect(unassigned(result)).toEqual(['g1', 'g2']);
            expect(global.fetch).not.toHaveBeenCalled();
        });

        test('one left at 「なにもしない」 is not counted; one with only a seat note is (#5429)', async () => {
            changeStandardNotes(TOKEN, { g1: { nothing: true }, g2: { seats: 'over' } });
            const { result } = await renderLeft({ groups: [group('g1'), group('g2'), group('g3')] });
            expect(unassigned(result)).toEqual(['g2', 'g3']);
        });

        test('reads it again when the teacher comes back to the list (#5429)', async () => {
            const { result, rerender, props } = await renderLeft();
            expect(unassigned(result)).toEqual(['g1']);
            rerender({ ...props, phase: 'teacher-standard-assign' });
            changeStandardNotes(TOKEN, { g1: { nothing: true } });
            rerender(props);
            expect(unassigned(result)).toEqual([]);
        });

        test('one moved to the next year already is still to be given one, or gone on with', async () => {
            mark('g2', 'chat');
            const groups = ['g1', 'g2'].map((id) => group(id, { year: 2028 }));
            const { result } = await renderLeft({ groups });
            expect(unassigned(result)).toEqual(['g1']);
            expect(result.current.standardLeft.g2.left).toBe(3);
        });

        test.each([
            ['the assignments', { classroomsListed: false }],
            ['the classes', { groupsKnown: false }],
        ])('none until %s are read', async (_label, over) => {
            mark('g1', 'chat');
            const { result } = await renderLeft({ ...over, groups: [group('g1'), group('g2')] });
            expect(unassigned(result)).toEqual([]);
            expect(result.current.standardLeft).toEqual({});
        });
    });

    describe('classes stopped in the middle', () => {
        test('counts what is left from the mark and the assignments, and not as one without any', async () => {
            mark('g1', 'sensor', 'chat');
            mark('g2', 'chat');
            const { result } = await renderLeft({
                groups: [group('g1'), group('g2'), group('g3')],
                classrooms: [row('g1', 'sensor-1'), row('g1', 'sensor-2', { hasAssignment: false })],
            });
            expect(result.current.standardLeft).toEqual({
                g1: { units: ['sensor', 'chat'], left: 4 },
                g2: { units: ['chat'], left: 3 },
            });
            expect(unassigned(result)).toEqual(['g3']);
        });

        test('a class given only some sessions on purpose has no mark', async () => {
            const { result } = await renderLeft({ classrooms: [row('g1', 'chat-1')] });
            expect(result.current.standardLeft).toEqual({});
        });

        test('reads the mark again when the teacher comes back to the list', async () => {
            const { result, rerender, props } = await renderLeft({ phase: 'teacher-standard-assign' });
            mark('g1', 'chat');
            rerender({ ...props, phase: 'teacher-class-list' });
            await act(async () => {});
            expect(result.current.standardLeft.g1.left).toBe(3);
        });

        test('finished elsewhere: the mark goes, so archiving one later does not bring it back', async () => {
            mark('g1', 'chat');
            const { result, rerender, props } = await renderLeft({ classrooms: CHAT.map((id) => row('g1', id)) });
            expect(result.current.standardLeft).toEqual({});
            expect(loadStandardPlans(TOKEN)).toEqual({});
            rerender({ ...props, classrooms: CHAT.slice(1).map((id) => row('g1', id)) });
            expect(result.current.standardLeft).toEqual({});
        });

        test('an archived class, one that is gone and one of last year show nothing; restored, it is back', async () => {
            ['g1', 'gone', 'old'].forEach((id) => mark(id, 'chat'));
            const { result, rerender, props } = await renderLeft({
                groups: [group('g1', { status: 'archived' }), group('old', { year: 2026 })],
            });
            expect(result.current.standardLeft).toEqual({});
            rerender({ ...props, groups: [group('g1')] });
            expect(result.current.standardLeft.g1.left).toBe(3);
        });

        test('a unit gone from the standard assignments: the class is one without an assignment again', async () => {
            mark('g1', 'gone');
            const { result } = await renderLeft();
            expect(result.current.standardLeft).toEqual({});
            expect(unassigned(result)).toEqual(['g1']);
        });

        test('one archived on the way counts as left; the last one archived gives the unit up', async () => {
            mark('g1', 'sensor', 'chat');
            const both = [row('g1', 'chat-1'), row('g1', 'chat-2')];
            const { result, rerender, props } = await renderLeft({ classrooms: both });
            expect(result.current.standardLeft.g1.left).toBe(3);
            act(() => result.current.forgetArchived('g1-chat-2'));
            rerender({ ...props, classrooms: [both[0]], archivedClassrooms: [both[1]] });
            expect(result.current.standardLeft.g1.left).toBe(4);
            act(() => result.current.forgetArchived('g1-chat-1'));
            rerender({ ...props, classrooms: [], archivedClassrooms: both });
            expect(result.current.standardLeft).toEqual({ g1: { units: ['sensor'], left: 2 } });
        });

        test('reads the standard assignments again after a failure', async () => {
            mark('g1', 'chat');
            global.fetch.mockRejectedValueOnce(new Error('offline'));
            const { result, rerender, props } = await renderLeft();
            expect(result.current.standardLeft).toEqual({});
            expect(unassigned(result)).toEqual([]);
            rerender({ ...props, classrooms: [] });
            await act(async () => {});
            expect(result.current.standardLeft.g1.left).toBe(3);
        });
    });
});
