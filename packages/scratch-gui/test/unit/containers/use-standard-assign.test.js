/* eslint-env jest */
/**
 * 選んだ標準課題を、クラスごとにまとめて作る。どこで切れても、やり直すとまだの分だけができる（EPIC #5413 の P6・P7・P12）。
 * サーバーの代わりは、作った課題を覚える。before は届く前、reply は届いたあとの返事だけが切れる。
 */
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import useStandardAssign from '../../../src/containers/use-standard-assign.js';
import { resetStandardIndexCache } from '../../../src/containers/use-standard-source.js';
import { loadStandardNotes } from '../../../src/lib/classroom-standard-note-storage.js';
import { loadStandardPlans } from '../../../src/lib/classroom-standard-plan-storage.js';
import { installWebLocks, removeWebLocks } from '../../helpers/web-locks.js';

const mockServer = { rows: [], fail: null, replyGate: null, starter: false, stored: [] };
jest.mock('../../../src/lib/classroom-api.js', () => {
    const networkError = () => Object.assign(new TypeError('Failed to fetch'), { isNetworkError: true });
    const answer = async (kind, detail, work) => {
        const fail = mockServer.fail && mockServer.fail(kind, detail);
        if (fail === 'before') throw networkError();
        if (fail && fail !== 'reply') throw fail;
        const value = work();
        if (fail === 'reply') throw networkError();
        if (kind === 'create') await mockServer.replyGate;
        return value;
    };
    return {
        __esModule: true,
        default: {
            listClassrooms: () =>
                answer('list', null, () => ({ classrooms: mockServer.rows.map((r) => ({ ...r })) })),
            createClassroom: (token, className, assignmentName, count, course, groupId, options) =>
                answer('create', groupId, () => {
                    const row = {
                        classroomId: `c${mockServer.rows.length + 1}`,
                        assignmentName,
                        groupId,
                        ...options,
                        hasAssignment: false,
                        hasLesson: false,
                    };
                    mockServer.rows.push(row);
                    return { ...row };
                }),
            setAssignment: (token, id, payload) =>
                answer('fill', id, () => {
                    const row = mockServer.rows.find((r) => r.classroomId === id);
                    const starterUrl = payload.newStarter ? `https://s3/${id}` : null;
                    Object.assign(row, { hasAssignment: true, pages: payload.pages, starterUrl });
                    return payload.newStarter ? { starterUploadUrl: `https://s3/${id}` } : {};
                }),
            getAssignment: (token, id) =>
                answer('read', id, () => {
                    const { pages, starterUrl } = mockServer.rows.find((r) => r.classroomId === id);
                    return { assignment: { pages, starterUrl } };
                }),
            uploadToPresignedUrl: (url) =>
                answer('upload', url, () => {
                    mockServer.stored.push(url);
                    return null;
                }),
        },
    };
});
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const unit = (name, schoolType, count) => ({
    name,
    title: name,
    schoolType,
    version: '1.0.0',
    times: Array.from({ length: count }, (_, i) => ({
        id: `${name}-${i + 1}`,
        name: `t${i + 1}`,
        number: i + 1,
        title: `${name} ${i + 1}`,
    })),
});
const INDEX = { units: [unit('chat', 'jhs', 3), unit('sensor', 'jhs', 2)], moved: [] };
const G1 = { groupId: 'g1', name: '技術', section: '2年1組' };
const G2 = { groupId: 'g2', name: '技術', section: '3年1組' };
const G3 = { groupId: 'g3', name: '技術', section: '1年1組' };
const token = `h.${btoa(JSON.stringify({ sub: 'me' }))}.s`;
const formatMessage = (m, values) =>
    String(m.defaultMessage).replace(/{(\w+)}/g, (_, key) => (values && values[key]) || '');

const renderAssign = (over = {}) => {
    const props = {
        idToken: token,
        handleTeacher401: jest.fn(async () => null),
        clearError: jest.fn(),
        intl: { formatMessage },
        markClassroomCreated: jest.fn(),
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        ...over,
    };
    const hook = renderHook(
        (p) => {
            const [classrooms, setClassrooms] = useState([]);
            const [groups, setGroups] = useState([G1, G2, G3]);
            return { classrooms, groups, setClassrooms, ...useStandardAssign({ ...p, setClassrooms, setGroups }) };
        },
        { initialProps: props },
    );
    return { ...hook, props };
};
const open = async (result, groups = [G3, G1, G2]) => {
    await act(async () => {
        result.current.handleOpenStandardAssign(
            groups.map((group) => ({ group, seats: null })),
            { imported: true },
        );
    });
};
const choose = (result, groupId, ...units) =>
    units.forEach((name, slot) => {
        if (slot === 1) act(() => result.current.handleAddUnit(groupId));
        act(() => result.current.handleChooseUnit(groupId, slot, name));
    });
const start = (result) => act(() => result.current.handleAssign());
const status = (result) => result.current.standardAssign.status;
const progress = (result) =>
    result.current.standardAssign.items.filter((i) => i.units.length).map((i) => [i.done, i.total]);
const madeIn = (groupId) =>
    mockServer.rows
        .filter((r) => r.groupId === groupId)
        .sort((a, b) => (a.sortDate < b.sortDate ? -1 : 1))
        .map((r) => r.standardSource.id);
const failOnce = (kind, nth, how) => {
    let count = 0;
    mockServer.fail = (k) => (k === kind && ++count === nth ? how : null);
};
const CHAT = ['chat-1', 'chat-2', 'chat-3'];
const SENSOR = ['sensor-1', 'sensor-2'];

describe('useStandardAssign', () => {
    beforeEach(() => {
        Object.assign(mockServer, { rows: [], fail: null, replyGate: null, starter: false, stored: [] });
        window.localStorage.clear();
        resetStandardIndexCache();
        global.fetch = jest.fn(async (url) => ({
            ok: !url.startsWith('https://s3/') || mockServer.stored.includes(url),
            arrayBuffer: async () => new ArrayBuffer(1),
            json: async () => {
                if (url.endsWith('index.json')) return INDEX;
                const [, name, version, time] = url.match(/assignments\/(\w+)\/v([\d.]+)\/t(\d+)\//);
                return {
                    id: `${name}-${time}`,
                    unit: name,
                    name: `t${time}`,
                    version,
                    title: `${name} ${time}`,
                    goal: 'めあて',
                    ...(mockServer.starter ? { starter: 'starter.sb3' } : {}),
                };
            },
        }));
    });
    afterEach(() => {
        delete global.fetch;
    });

    test('opens with nothing chosen for any class (P5)', async () => {
        const { result, props } = renderAssign();
        await open(result);
        expect(props.setPhase).toHaveBeenCalledWith('teacher-standard-assign');
        expect(status(result)).toBe('choosing');
        expect(result.current.standardAssign.items.map((i) => i.units)).toEqual([[], [], []]);
        expect(result.current.standardIndex.index).toEqual(INDEX);
        await start(result);
        expect(mockServer.rows).toEqual([]);
        expect(status(result)).toBe('choosing');
    });

    test('makes every session of the chosen ones, in order, without a lesson date (P6)', async () => {
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        choose(result, 'g2', 'sensor');
        await start(result);
        expect(status(result)).toBe('done');
        expect([madeIn('g3'), madeIn('g1'), madeIn('g2')]).toEqual([[], CHAT, SENSOR]);
        expect(mockServer.rows.every((r) => r.lessonDateUndecided && r.hasAssignment)).toBe(true);
        expect(result.current.classrooms).toHaveLength(5);
        expect(result.current.groups.find((g) => g.groupId === 'g1').topics).toEqual(['chat']);
        expect(loadStandardPlans(token)).toEqual({});
    });

    test.each([
        ['list', 1, 'before', 0],
        ['create', 1, 'reply', 0],
        ['fill', 1, 'before', 0],
        ['create', 2, 'before', 1],
        ['create', 2, 'reply', 1],
        ['fill', 2, 'reply', 1],
        ['fill', 3, 'before', 2],
        ['create', 4, 'reply', 3],
    ])('cut at %s #%i (%s): says what is left, and makes only that (P7)', async (kind, nth, how, done) => {
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        choose(result, 'g2', 'sensor');
        failOnce(kind, nth, how);
        await start(result);
        expect(status(result)).toBe('stopped');
        expect(progress(result)).toEqual([
            [Math.min(done, 3), 3],
            [0, 2],
        ]);
        expect(result.current.standardAssign.message).toContain('Could not connect');
        expect(loadStandardPlans(token).g2.units).toEqual(['sensor']);

        // Pressed before the network is back, then cut once more.
        mockServer.fail = () => 'before';
        await start(result);
        expect(progress(result)[0][0]).toBe(Math.min(done, 3));
        failOnce('create', 1, 'reply');
        await start(result);
        mockServer.fail = null;
        await start(result);
        expect(status(result)).toBe('done');
        expect([madeIn('g1'), madeIn('g2')]).toEqual([CHAT, SENSOR]);
        expect(mockServer.rows.every((r) => r.hasAssignment)).toBe(true);
        expect(new Set(mockServer.rows.filter((r) => r.groupId === 'g1').map((r) => r.topic))).toEqual(
            new Set(['chat']),
        );
        expect(loadStandardPlans(token)).toEqual({});
    });

    test('choosing the same one again later makes only what is left', async () => {
        const { result, props } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        failOnce('fill', 2, 'reply');
        await start(result);
        act(() => result.current.handleLeaveStandardAssign());
        expect(props.setPhase).toHaveBeenLastCalledWith('teacher-class-list');
        expect(loadStandardPlans(token)).toEqual({ g1: { units: ['chat'], unsent: [] } });
        mockServer.fail = null;
        await open(result, [G1]);
        expect(result.current.standardAssign.items[0].units).toEqual([]);
        choose(result, 'g1', 'chat');
        await start(result);
        expect(madeIn('g1')).toEqual(CHAT);
    });

    test('two for one class; the second cut in the middle still ends with both (P12)', async () => {
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'sensor', 'chat');
        failOnce('fill', 4, 'before');
        await start(result);
        expect(progress(result)).toEqual([[3, 5]]);
        expect(loadStandardPlans(token)).toEqual({ g1: { units: ['chat'], unsent: [] } });
        await start(result);
        expect(madeIn('g1').sort()).toEqual([...CHAT, ...SENSOR]);
        expect(result.current.groups[0].topics).toEqual(['sensor', 'chat']);
    });

    test('going on from the class list makes only what is left, of both units (P7・P12)', async () => {
        const { result, props } = renderAssign();
        await open(result);
        choose(result, 'g1', 'sensor', 'chat');
        failOnce('create', 2, 'reply');
        await start(result);
        act(() => result.current.handleLeaveStandardAssign());
        failOnce('fill', 3, 'before');
        const goOn = () => act(() => result.current.handleContinueStandardAssign(G1, ['sensor', 'chat'], INDEX));
        await goOn();
        expect(props.setPhase).toHaveBeenLastCalledWith('teacher-standard-assign');
        expect(status(result)).toBe('stopped');
        expect(progress(result)).toEqual([[3, 5]]);
        await start(result);
        expect(status(result)).toBe('done');
        expect(madeIn('g1').sort()).toEqual([...CHAT, ...SENSOR]);
        expect(mockServer.rows.every((r) => r.hasAssignment)).toBe(true);
        expect(loadStandardPlans(token)).toEqual({});
    });

    test('going on for a class while another is being made shows that one, and starts nothing', async () => {
        let release;
        mockServer.replyGate = new Promise((resolve) => {
            release = resolve;
        });
        const { result, props } = renderAssign();
        await open(result);
        choose(result, 'g1', 'sensor');
        let run;
        await act(async () => {
            run = result.current.handleAssign();
        });
        await act(() => result.current.handleContinueStandardAssign(G2, ['chat'], INDEX));
        await open(result, [G2]);
        expect(props.setPhase).toHaveBeenCalledTimes(2 + 1);
        await act(async () => {
            release();
            await run;
        });
        expect(madeIn('g1')).toEqual(SENSOR);
        expect(madeIn('g2')).toEqual([]);
    });

    test('a second one that was added but not chosen is told, and nothing is made (P12)', async () => {
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        act(() => result.current.handleAddUnit('g1'));
        await start(result);
        expect(result.current.standardAssign.asked).toBe(true);
        expect(mockServer.rows).toEqual([]);
        // 「なにもしない」 takes the second one away; so does taking the first one back.
        act(() => result.current.handleChooseUnit('g1', 1, ''));
        expect(result.current.standardAssign.items[1].units).toEqual(['chat']);
        choose(result, 'g1', 'chat', 'sensor');
        act(() => result.current.handleChooseUnit('g1', 0, ''));
        expect(result.current.standardAssign.items[1].units).toEqual([]);
    });

    test('a class the server refuses does not stop the others', async () => {
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        choose(result, 'g2', 'sensor');
        mockServer.fail = (kind, groupId) =>
            kind === 'create' && groupId === 'g1' ? Object.assign(new Error('no'), { status: 400 }) : null;
        await start(result);
        expect(status(result)).toBe('stopped');
        expect(progress(result)).toEqual([
            [0, 3],
            [2, 2],
        ]);
    });

    test('a starter that did not arrive is sent again', async () => {
        mockServer.starter = true;
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        failOnce('upload', 2, 'before');
        await start(result);
        expect(progress(result)).toEqual([[1, 3]]);
        expect(loadStandardPlans(token)).toEqual({ g1: { units: ['chat'], unsent: ['c2'] } });
        const uploads = [];
        mockServer.fail = (kind, detail) => {
            if (kind === 'upload') uploads.push(detail);
            return null;
        };
        await start(result);
        expect(uploads).toEqual(['https://s3/c2', 'https://s3/c3']);
        expect(madeIn('g1')).toEqual(CHAT);
        expect(loadStandardPlans(token)).toEqual({});
    });

    test('what the teacher wrote meanwhile stays when the starter is sent again', async () => {
        mockServer.starter = true;
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        failOnce('upload', 1, 'before');
        await start(result);
        const pages = [{ text: '先生が直した文', imageKey: 'k1', imageUrl: 'https://s3/k1' }, { text: '2 枚目' }];
        mockServer.rows[0].pages = pages;
        mockServer.fail = null;
        await start(result);
        expect(status(result)).toBe('done');
        expect(mockServer.rows[0].pages).toEqual([{ text: '先生が直した文', imageKey: 'k1' }, { text: '2 枚目' }]);
        expect(mockServer.stored).toEqual(['https://s3/c1', 'https://s3/c2', 'https://s3/c3']);
    });

    test.each([
        ['is there (only the answer was lost, or the teacher put another one)', (row) => row.starterUrl],
        ['was taken away by the teacher', () => null],
    ])('a starter that %s is left as it is', async (_, starterUrlOf) => {
        mockServer.starter = true;
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        failOnce('upload', 1, 'reply');
        await start(result);
        const row = mockServer.rows[0];
        row.starterUrl = starterUrlOf(row);
        const { pages, starterUrl } = row;
        mockServer.fail = null;
        await start(result);
        expect(status(result)).toBe('done');
        expect([mockServer.rows[0].pages, mockServer.rows[0].starterUrl]).toEqual([pages, starterUrl]);
        expect(mockServer.stored).toEqual(['https://s3/c1', 'https://s3/c2', 'https://s3/c3']);
        expect(loadStandardPlans(token)).toEqual({});
    });

    test('says that the file could not be sent when the storage refuses the starter', async () => {
        mockServer.starter = true;
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        failOnce('upload', 1, Object.assign(new Error('Upload failed: 503'), { isUploadError: true }));
        await start(result);
        expect(result.current.standardAssign.message).toContain('Could not upload the file');
    });

    test('an assignment that the list, read again meanwhile, already has is not shown twice', async () => {
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        let answer;
        mockServer.replyGate = new Promise((resolve) => {
            answer = resolve;
        });
        let running;
        await act(async () => {
            running = result.current.handleAssign();
        });
        act(() => result.current.setClassrooms(mockServer.rows.map((r) => ({ ...r }))));
        await act(async () => {
            answer();
            await running;
        });
        expect(result.current.classrooms.map((c) => c.classroomId)).toEqual(['c1', 'c2', 'c3']);
    });

    test('says so when the standard assignments cannot be read, and reads them again', async () => {
        const good = global.fetch;
        global.fetch = jest.fn(async () => ({ ok: false, status: 503 }));
        const { result } = renderAssign();
        await open(result);
        expect(result.current.standardIndex.status).toBe('failed');
        global.fetch = good;
        await act(() => result.current.handleLoadStandardIndex());
        expect(result.current.standardIndex.status).toBe('ready');
        choose(result, 'g1', 'chat');
        global.fetch = jest.fn(async () => ({ ok: false, status: 503 }));
        await start(result);
        expect(status(result)).toBe('stopped');
        expect(result.current.standardAssign.message).toContain('Could not load the standard assignments');
        expect(mockServer.rows).toEqual([]);
    });

    test('goes on with the new login; stops at the logout and leaves the next teacher alone', async () => {
        const { result, rerender, props } = renderAssign({ handleTeacher401: jest.fn(async () => 'new') });
        await open(result);
        choose(result, 'g1', 'chat');
        failOnce('create', 2, Object.assign(new Error('expired'), { status: 401 }));
        let answer;
        await start(result);
        expect(madeIn('g1')).toEqual(CHAT);

        await open(result, [G2]);
        choose(result, 'g2', 'sensor');
        mockServer.replyGate = new Promise((resolve) => {
            answer = resolve;
        });
        let running;
        await act(async () => {
            running = result.current.handleAssign();
        });
        rerender({ ...props, idToken: null });
        expect(status(result)).toBe('stopped');
        const shown = result.current.classrooms;
        await act(async () => {
            answer();
            await running;
        });
        expect(madeIn('g2')).toEqual(['sensor-1']);
        expect(result.current.classrooms).toBe(shown);
        expect(loadStandardPlans(token)).toEqual({ g2: { units: ['sensor'], unsent: [] } });
    });

    test('the logout of the menu bar throws the screen away: makes no more, and going on makes each one once', async () => {
        const { result, unmount } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        let answer;
        mockServer.replyGate = new Promise((resolve) => {
            answer = resolve;
        });
        let running;
        await act(async () => {
            running = result.current.handleAssign();
        });
        unmount();
        await act(async () => {
            answer();
            await running;
        });
        expect(madeIn('g1')).toEqual(['chat-1']);
        expect(loadStandardPlans(token)).toEqual({ g1: { units: ['chat'], unsent: [] } });

        const { result: again } = renderAssign();
        await act(() => again.current.handleContinueStandardAssign(G1, ['chat'], INDEX));
        expect(status(again)).toBe('done');
        expect(madeIn('g1')).toEqual(CHAT);
        expect(mockServer.rows.every((r) => r.hasAssignment)).toBe(true);
    });

    describe('what is kept for each class after the screen is closed (EPIC #5480)', () => {
        const seatsOf = (result) =>
            Object.fromEntries(result.current.standardAssign.items.map((i) => [i.group.groupId, i.seats]));
        const openWith = (result, classes, imported) =>
            act(async () => result.current.handleOpenStandardAssign(classes, { imported }));
        const over = { ...G1, studentCount: 50 };
        const unknown = { ...G2, studentCount: 40 };
        const importTwo = (result) =>
            openWith(
                result,
                [
                    { group: over, seats: 'over' },
                    { group: unknown, seats: 'unknown' },
                    { group: G3, seats: null },
                ],
                true,
            );

        test('the classes left at 「なにもしない」 when all is made, and not the made one (#5429)', async () => {
            const { result } = renderAssign();
            await open(result);
            choose(result, 'g1', 'chat');
            await start(result);
            expect(status(result)).toBe('done');
            expect(loadStandardNotes(token)).toEqual({ g2: { nothing: true }, g3: { nothing: true } });
        });

        test('nothing is kept by 「あとで決める」, nor when it stopped in the middle (#5429)', async () => {
            const { result } = renderAssign();
            await open(result);
            choose(result, 'g1', 'chat');
            act(() => result.current.handleLeaveStandardAssign());
            expect(loadStandardNotes(token)).toEqual({});
            await open(result);
            choose(result, 'g1', 'chat');
            failOnce('create', 2, 'before');
            await start(result);
            expect(status(result)).toBe('stopped');
            expect(loadStandardNotes(token)).toEqual({});
            await start(result);
            expect(status(result)).toBe('done');
            expect(loadStandardNotes(token)).toEqual({ g2: { nothing: true }, g3: { nothing: true } });
        });

        test('why the seats were changed is shown to the classes assigned later (#5437)', async () => {
            const { result } = renderAssign();
            await importTwo(result);
            act(() => result.current.handleLeaveStandardAssign());
            await openWith(result, [{ group: over }, { group: unknown }, { group: G3 }], false);
            expect(seatsOf(result)).toEqual({ g1: 'over', g2: 'unknown', g3: null });
            choose(result, 'g1', 'chat');
            await start(result);
            expect(seatsOf(result)).toEqual({ g1: 'over', g2: 'unknown', g3: null });
            // Told on the screen of the end: not kept any more.
            act(() => result.current.handleLeaveStandardAssign());
            expect(loadStandardNotes(token)).toEqual({ g2: { nothing: true }, g3: { nothing: true } });
        });

        test('also when a class stopped in the middle is gone on with from the list (#5437)', async () => {
            const { result } = renderAssign();
            await importTwo(result);
            choose(result, 'g1', 'chat');
            failOnce('create', 2, 'before');
            await start(result);
            act(() => result.current.handleLeaveStandardAssign());
            await act(() => result.current.handleContinueStandardAssign(over, ['chat'], INDEX));
            expect(status(result)).toBe('done');
            expect(seatsOf(result)).toEqual({ g1: 'over' });
        });

        test('not when the teacher changed the seats meanwhile (#5437)', async () => {
            const { result } = renderAssign();
            await importTwo(result);
            act(() => result.current.handleLeaveStandardAssign());
            const changed = [{ group: { ...over, studentCount: 45 } }, { group: { ...unknown, studentCount: 33 } }];
            await openWith(result, changed, false);
            expect(seatsOf(result)).toEqual({ g1: null, g2: null });
        });

        test('kept too when the classes are imported while others are being made (#5437)', async () => {
            const { result } = renderAssign();
            await open(result, [G3]);
            choose(result, 'g3', 'chat');
            let release;
            mockServer.replyGate = new Promise((resolve) => (release = resolve));
            let making;
            await act(async () => {
                making = result.current.handleAssign();
            });
            await openWith(result, [{ group: over, seats: 'over' }], true);
            expect(loadStandardNotes(token)).toEqual({ g1: { seats: 'over' } });
            release();
            await act(() => making);
        });

        test('right after the import, shown even when the browser cannot keep anything', async () => {
            const blocked = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
                throw new Error('blocked');
            });
            const { result } = renderAssign();
            await importTwo(result);
            expect(seatsOf(result)).toEqual({ g1: 'over', g2: 'unknown', g3: null });
            blocked.mockRestore();
        });

        test('another teacher on the same PC sees none of it', async () => {
            const { result } = renderAssign();
            await importTwo(result);
            const other = renderAssign({ idToken: `h.${btoa(JSON.stringify({ sub: 'other' }))}.s` });
            await openWith(other.result, [{ group: over }], false);
            expect(seatsOf(other.result)).toEqual({ g1: null });
        });
    });

    test('a second press while making does nothing', async () => {
        const { result } = renderAssign();
        await open(result);
        choose(result, 'g1', 'chat');
        await act(() => Promise.all([result.current.handleAssign(), result.current.handleAssign()]));
        expect(madeIn('g1')).toEqual(CHAT);
    });

    describe('with another tab of the same browser (P7)', () => {
        beforeEach(() => installWebLocks());
        afterEach(removeWebLocks);

        /** The first tab is making 「chat」 for g1, and waits for the answer of its first assignment. */
        const makeInFirstTab = async () => {
            let release;
            mockServer.replyGate = new Promise((resolve) => {
                release = resolve;
            });
            const first = renderAssign();
            await open(first.result, [G1]);
            choose(first.result, 'g1', 'chat');
            let run;
            await act(async () => {
                run = first.result.current.handleAssign();
            });
            const finish = () =>
                act(async () => {
                    release();
                    await run;
                });
            return { first, finish };
        };

        test('going on from the list while the other tab makes them makes nothing twice', async () => {
            const { first, finish } = await makeInFirstTab();
            const { result, props } = renderAssign();
            let goOn;
            await act(async () => {
                goOn = result.current.handleContinueStandardAssign(G1, ['chat'], INDEX);
            });
            await finish();
            await act(() => goOn);
            expect(madeIn('g1')).toEqual(CHAT);
            expect(status(first.result)).toBe('done');
            expect(status(result)).toBe('busy');
            expect(result.current.standardAssign.message).toContain('another tab');
            expect(props.setIsLoading).toHaveBeenLastCalledWith(false);

            // Pressed again after the other tab finished: there is nothing left to make.
            await start(result);
            expect(status(result)).toBe('done');
            expect(progress(result)).toEqual([[3, 3]]);
            expect(madeIn('g1')).toEqual(CHAT);
            expect(loadStandardPlans(token)).toEqual({});
        });

        test('chosen in the other tab too: no mark is left, and what was chosen can be made afterwards', async () => {
            const { finish } = await makeInFirstTab();
            const { result } = renderAssign();
            await open(result, [G1, G2]);
            choose(result, 'g1', 'chat');
            choose(result, 'g2', 'sensor');
            await start(result);
            expect(status(result)).toBe('busy');
            expect(loadStandardPlans(token)).toEqual({ g1: { units: ['chat'], unsent: [] } });
            await finish();
            await start(result);
            expect(status(result)).toBe('done');
            expect([madeIn('g1'), madeIn('g2')]).toEqual([CHAT, SENSOR]);
        });

        test('after the other tab stopped in the middle, the rest is made here', async () => {
            const { first, finish } = await makeInFirstTab();
            failOnce('create', 1, 'before');
            await finish();
            expect(status(first.result)).toBe('stopped');
            const { result } = renderAssign();
            await act(() => result.current.handleContinueStandardAssign(G1, ['chat'], INDEX));
            expect(status(result)).toBe('done');
            expect(madeIn('g1')).toEqual(CHAT);
        });
    });
});
