/* eslint-env jest */
/** 単元をクラスに割り当てるとき、何が残っているか（EPIC #5413 の P6・P7）。 */
import { isUnitCreated, planCreations, planLeft, planUnit } from '../../../src/lib/classroom-standard-plan.js';

const times = (unit, count) =>
    Array.from({ length: count }, (_, i) => ({ id: `${unit}-${i + 1}`, name: `${i + 1}`, number: i + 1 }));
const chat = { name: 'chat', title: 'チャット', version: '1.1.0', times: times('chat', 4) };
const single = { name: 'first', title: 'はじめ', version: '1.0.0', times: times('first', 1) };
const index = { units: [chat, single], moved: [{ kind: 'time', from: 'old-1', to: 'chat-1' }] };
const NOW = Date.parse('2027-04-05T00:00:00.000Z');
const made = (id, over = {}) => ({
    classroomId: `c-${id}`,
    standardSource: { id, version: '1.0.0' },
    hasAssignment: true,
    topic: 'チャット',
    sortDate: '2027-04-01T00:00:00.000Z',
    lessonDateUndecided: true,
    ...over,
});
const plan = (classrooms, over = {}) => planUnit({ index, unit: chat, classrooms, now: NOW, ...over });
const ids = (steps) => steps.map((s) => s.time.id);

describe('planUnit', () => {
    test('an empty class: every session in order, in the topic of the unit', () => {
        const { total, done, steps } = plan([]);
        expect([total, done]).toEqual([4, 0]);
        expect(ids(steps)).toEqual(['chat-1', 'chat-2', 'chat-3', 'chat-4']);
        expect(steps.map((s) => s.topic)).toEqual(['チャット', 'チャット', 'チャット', 'チャット']);
        const dates = steps.map((s) => s.sortDate);
        expect([...new Set(dates)].sort()).toEqual(dates);
        expect(steps.every((s) => s.classroomId === null)).toBe(true);
    });

    test('a session with its content is done; one without it is filled, not made again', () => {
        const { done, steps } = plan([made('chat-1'), made('chat-2', { hasAssignment: false })]);
        expect(done).toBe(1);
        expect(steps.map((s) => s.classroomId)).toEqual(['c-chat-2', null, null]);
        expect(steps.some((s) => s.filled)).toBe(false);
    });

    test('one the teacher made into a lesson only is not overwritten', () => {
        expect(plan([made('chat-1', { hasAssignment: false, hasLesson: true })]).done).toBe(1);
    });

    test('one whose starter may not have arrived gets only the starter again', () => {
        const { steps } = plan([made('chat-1')], { unsent: ['c-chat-1'] });
        expect(steps[0]).toMatchObject({ classroomId: 'c-chat-1', filled: true });
    });

    test('a session made before its id was changed counts', () => {
        expect(ids(plan([made('old-1')]).steps)).toEqual(['chat-2', 'chat-3', 'chat-4']);
    });

    test('the last one left still goes into the same topic, even one the teacher renamed', () => {
        const rest = ['chat-1', 'chat-2', 'chat-3'];
        expect(plan(rest.map((id) => made(id))).steps[0].topic).toBe('チャット');
        expect(plan(rest.map((id) => made(id, { topic: '5月' }))).steps[0].topic).toBe('5月');
        expect(plan(rest.map((id) => made(id, { topic: null }))).steps[0].topic).toBe('チャット');
    });

    test('a unit of one session has no topic', () => {
        expect(planUnit({ index, unit: single, classrooms: [], now: NOW }).steps[0].topic).toBeNull();
    });

    test('the sort keys keep the order of the sessions around the ones already there', () => {
        const there = [
            made('chat-3', { sortDate: '2027-04-01T00:00:05.000Z' }),
            made('chat-1', { sortDate: '2027-04-01T00:00:01.000Z' }),
        ];
        const all = [...there, ...plan(there).steps.map((s) => ({ standardSource: s.time, sortDate: s.sortDate }))];
        all.sort((a, b) => (a.sortDate < b.sortDate ? -1 : 1));
        expect(all.map((c) => c.standardSource.id)).toEqual(['chat-1', 'chat-2', 'chat-3', 'chat-4']);
        const early = plan([made('chat-3')]).steps.map((s) => s.sortDate);
        expect(early[0] < early[1] && early[1] < '2027-04-01T00:00:00.000Z' && early[2] > early[1]).toBe(true);
    });

    test('a later one follows the ones there even when the clock of this PC is behind', () => {
        const { steps } = plan([made('chat-1', { sortDate: '2027-05-01T00:00:00.000Z' })]);
        expect(steps[0].sortDate > '2027-05-01T00:00:00.000Z').toBe(true);
    });
});

test('isUnitCreated: only when every session is there with its content', () => {
    const all = chat.times.map((t) => made(t.id));
    expect(isUnitCreated(index, chat, all)).toBe(true);
    expect(isUnitCreated(index, chat, all.slice(1))).toBe(false);
    expect(isUnitCreated(index, chat, [])).toBe(false);
});

describe('planLeft: what is left of the units a class was being given', () => {
    const left = (units, classrooms, unsent = []) => planLeft({ index, plan: { units, unsent }, classrooms });

    test('counts what is not there yet, of the second unit too', () => {
        expect(left(['chat', 'first'], [made('chat-1'), made('chat-2')])).toEqual({
            units: ['chat', 'first'],
            left: 3,
            finished: [],
        });
    });

    test('one without its content, and one whose starter may not have arrived, are left', () => {
        const rows = [made('chat-1'), made('chat-2', { hasAssignment: false }), made('chat-3'), made('chat-4')];
        expect(left(['chat'], rows, ['c-chat-1']).left).toBe(2);
    });

    test('a unit finished on another screen is not left', () => {
        const all = chat.times.map((t) => made(t.id));
        expect(left(['chat', 'first'], all)).toEqual({ units: ['first'], left: 1, finished: ['chat'] });
    });

    test('a unit no longer in the list of standard assignments is not left', () => {
        expect(left(['gone'], [])).toEqual({ units: [], left: 0, finished: [] });
    });
});

describe('planCreations: what the teacher checked against what the class has now', () => {
    const creation = (id) => ({ standardSource: { id, version: '1.1.0' }, topic: null, sortDate: 'now' });
    const check = (checked, classrooms, over = {}) =>
        planCreations({ index, creations: checked.map(creation), classrooms, now: NOW, ...over });

    test('one the teacher did not know of is not made again; one without its content is filled', () => {
        const rows = [made('old-1'), made('chat-2', { hasAssignment: false })];
        const { work } = check(['chat-1', 'chat-2', 'chat-3'], rows);
        expect(work.map((w) => [w.creation.standardSource.id, w.classroomId])).toEqual([
            ['chat-2', 'c-chat-2'],
            ['chat-3', null],
        ]);
    });

    test('one that is there twice, once without its content, is not filled in without the teacher knowing', () => {
        const rows = [made('chat-1', { classroomId: 'empty', hasAssignment: false }), made('chat-1')];
        expect(check(['chat-1'], rows)).toMatchObject({ work: [], found: 1 });
        expect(check(['chat-1'], rows, { again: ['chat-1'] }).work[0].classroomId).toBe('empty');
    });

    test('one the teacher asked for again is made', () => {
        const { work } = check(['chat-1'], [made('chat-1')], { again: ['chat-1'] });
        expect(work.map((w) => w.classroomId)).toEqual([null]);
    });

    test('goes on with a unit stopped in the middle: its topic, and finished when nothing is left', () => {
        const rows = ['chat-1', 'chat-2'].map((id) => made(id, { topic: '5月' }));
        const { work, finished } = check(['chat-3', 'chat-4'], rows, { units: ['chat'] });
        expect(work.map((w) => w.creation.topic)).toEqual(['5月', '5月']);
        expect(work.every((w) => w.creation.sortDate > '2027-04-01T00:00:00.000Z')).toBe(true);
        expect(finished).toEqual(['chat']);
        expect(check(['chat-3'], rows, { units: ['chat'] }).finished).toEqual([]);
        expect(check(['chat-3'], rows).work[0].creation.topic).toBeNull();
    });
});
