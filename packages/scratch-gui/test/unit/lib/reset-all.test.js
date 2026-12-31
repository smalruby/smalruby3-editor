import { clearDeviceRecords, describeDeviceRecords, resetAll, startUrl } from '../../../src/lib/reset-all.js';
import { detectTextbookLayout } from '../../../src/reducers/textbook-layout.js';

const PROGRESS = JSON.stringify({
    version: 1,
    challenges: { 'unknown-a': { completedAt: '2026-12-01T00:00:00Z', courseId: 'c', lessonId: 'l' } },
});

const fakeWindow = () => ({
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
    document: window.document,
    addEventListener: jest.fn(),
    onbeforeunload: () => true,
    location: {
        origin: 'https://smalruby.app',
        pathname: '/preview/',
        href: 'https://smalruby.app/preview/?tab=ruby#1',
        replace: jest.fn(),
    },
});

describe('reset-all', () => {
    beforeEach(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
    });

    describe('clearDeviceRecords', () => {
        test('removes every record of Smalruby, also ones added later', () => {
            [
                'smalruby:classroom',
                'smalruby:classroomUsed',
                'smalruby:lessonProgress',
                'smalruby:japaneseUnusableAt',
                'smalruby:classroomOverallGrade:g1',
                'smalruby:somethingNew',
                'mesh_v2_domain',
                'hasIntroducedEditorManualSetThumbnail',
            ].forEach((key) => window.localStorage.setItem(key, '1'));
            window.localStorage.setItem('smalrubyBackpack', '[]');
            ['smalruby:classroomTeacherToken', 'msal.token.keys'].forEach((key) =>
                window.sessionStorage.setItem(key, '1'),
            );
            document.cookie = 'scratchtheme=high-contrast;path=/';
            document.cookie = 'scratchblockstheme=cat-blocks;path=/';

            clearDeviceRecords();

            expect(window.localStorage).toHaveLength(0);
            expect(window.sessionStorage).toHaveLength(0);
            expect(document.cookie).not.toMatch(/scratch/);
        });

        test('keeps what other pages of the same site stored', () => {
            window.localStorage.setItem('other-app', '1');
            window.sessionStorage.setItem('other-app', '1');
            clearDeviceRecords();
            expect(window.localStorage.getItem('other-app')).toBe('1');
            expect(window.sessionStorage.getItem('other-app')).toBe('1');
        });

        test('keeps only the backpack while it has something in it', () => {
            window.localStorage.setItem('smalrubyBackpack', '[{"id":"x"}]');
            window.localStorage.setItem('smalruby:lessonProgress', PROGRESS);
            window.sessionStorage.setItem('smalruby:classroomTeacherToken', '1');
            clearDeviceRecords();
            expect(window.localStorage.getItem('smalrubyBackpack')).toBe('[{"id":"x"}]');
            expect(window.localStorage).toHaveLength(1);
            expect(window.sessionStorage).toHaveLength(0);
        });
    });

    describe('describeDeviceRecords', () => {
        test('tells nothing on a device without records', () => {
            expect(describeDeviceRecords({})).toEqual({
                challengeCount: 0,
                joined: null,
                teacherLogin: false,
                overallGrade: false,
            });
        });

        test('tells the lessons, the class and what the teacher keeps here', () => {
            window.localStorage.setItem('smalruby:lessonProgress', PROGRESS);
            window.localStorage.setItem('smalruby:classroomTeacher', '{"provider":"google"}');
            window.localStorage.setItem('smalruby:classroomOverallGrade:g1', '{}');
            const classroom = {
                role: 'student',
                sessionToken: 't',
                classroomId: 'c1',
                className: '3-2',
                seatNumber: 12,
            };
            expect(describeDeviceRecords(classroom)).toEqual({
                challengeCount: 1,
                joined: { name: '3-2', seatNumber: 12 },
                teacherLogin: true,
                overallGrade: true,
            });
        });

        // The dialog leaves out what is null, so an empty value must not come through.
        test.each([
            ['no name', { className: '', seatNumber: 12 }, { name: null, seatNumber: 12 }],
            ['no seat number', { className: '3-2' }, { name: '3-2', seatNumber: null }],
            ['neither', {}, { name: null, seatNumber: null }],
            ['only the name of the assignment', { assignmentName: 'Maze' }, { name: 'Maze', seatNumber: null }],
        ])('tells null for what the record of the class lacks: %s', (_, record, joined) => {
            const classroom = { role: 'student', sessionToken: 't', classroomId: 'c1', ...record };
            expect(describeDeviceRecords(classroom).joined).toEqual(joined);
        });
    });

    test('starts again without the query and the hash', () => {
        expect(startUrl(fakeWindow().location)).toBe('https://smalruby.app/preview/');
    });

    describe('resetAll', () => {
        const session = { sessionToken: 't', classroomId: 'c1' };

        test('leaves the class before removing the records, then loads the first screen', async () => {
            window.localStorage.setItem('smalruby:classroom', '{}');
            const win = fakeWindow();
            const leaveClassroom = jest.fn(() => {
                expect(window.localStorage.getItem('smalruby:classroom')).toBe('{}');
                return Promise.resolve();
            });
            expect(await resetAll({ classroom: session, leaveClassroom, win })).toBe(true);
            expect(leaveClassroom).toHaveBeenCalledWith('t', 'c1');
            expect(window.localStorage.getItem('smalruby:classroom')).toBeNull();
            // The browser does not ask whether to leave the page
            expect(win.onbeforeunload).toBeNull();
            expect(win.location.replace).toHaveBeenCalledWith('https://smalruby.app/preview/');
        });

        test('tells the other tabs that the student left the class (EPIC #5514)', async () => {
            const write = jest.spyOn(Storage.prototype, 'setItem');
            const leaveClassroom = jest.fn(() => Promise.resolve());
            await resetAll({ classroom: {}, leaveClassroom, win: fakeWindow() });
            expect(write.mock.calls.map(([key]) => key)).not.toContain('smalruby:classroom:left');
            await resetAll({ classroom: session, leaveClassroom, win: fakeWindow() });
            expect(write.mock.calls.map(([key]) => key)).toContain('smalruby:classroom:left');
            expect(window.localStorage).toHaveLength(0);
            write.mockRestore();
        });

        test('removes the records also when the class cannot be reached', async () => {
            window.localStorage.setItem('smalruby:classroom', '{}');
            const win = fakeWindow();
            const failed = jest.fn(() => Promise.reject(new Error('offline')));
            expect(await resetAll({ classroom: session, leaveClassroom: failed, win })).toBe(true);
            expect(window.localStorage.getItem('smalruby:classroom')).toBeNull();
        });

        test('does not wait for the class for ever', async () => {
            const win = fakeWindow();
            const never = jest.fn(() => new Promise(() => {}));
            expect(await resetAll({ classroom: session, leaveClassroom: never, win, leaveTimeoutMs: 5 })).toBe(true);
            expect(win.location.replace).toHaveBeenCalled();
        });

        test('removes again what the closing page wrote', async () => {
            const win = fakeWindow();
            await resetAll({ classroom: {}, leaveClassroom: jest.fn(), win });
            const [name, onPageHide] = win.addEventListener.mock.calls[0];
            expect(name).toBe('pagehide');
            window.localStorage.setItem('smalruby:dnclMode', 'true');
            onPageHide();
            expect(window.localStorage.getItem('smalruby:dnclMode')).toBeNull();
        });

        // The seat is already free then, so the class must not stay on this device (#5522).
        test('forgets the class but keeps the backpack that another tab filled while leaving', async () => {
            window.localStorage.setItem('smalruby:classroom', '{"className":"3-2","seatNumber":12}');
            window.localStorage.setItem('smalruby:classroom:lastSeats', '{}');
            window.localStorage.setItem('smalruby:handyFeatures', 'false');
            const write = jest.spyOn(Storage.prototype, 'setItem');
            const win = fakeWindow();
            const leaveClassroom = jest.fn(() => {
                window.localStorage.setItem('smalrubyBackpack', '[{"id":"x"}]');
                return Promise.resolve();
            });
            expect(await resetAll({ classroom: session, leaveClassroom, win })).toBe(true);
            // What the closing page writes back is removed too, still without the backpack
            window.localStorage.setItem('smalruby:classroom', '{}');
            win.addEventListener.mock.calls[0][1]();
            expect(Object.keys(window.localStorage)).toEqual(['smalrubyBackpack']);
            expect(window.localStorage.getItem('smalrubyBackpack')).toBe('[{"id":"x"}]');
            expect(write.mock.calls.map(([key]) => key)).toContain('smalruby:classroom:left');
            expect(win.location.replace).toHaveBeenCalledWith('https://smalruby.app/preview/');
            write.mockRestore();
            // The next load shows the backpack, although the handy features were off
            expect(detectTextbookLayout()).toEqual({ handyFeatures: true, classroomUsed: false });
        });

        test('neither leaves the class nor loads again while the backpack has something in it', async () => {
            window.localStorage.setItem('smalrubyBackpack', '[{"id":"x"}]');
            const win = fakeWindow();
            const leaveClassroom = jest.fn(() => Promise.resolve());
            expect(await resetAll({ classroom: session, leaveClassroom, win })).toBe(false);
            expect(leaveClassroom).not.toHaveBeenCalled();
            expect(win.location.replace).not.toHaveBeenCalled();
        });
    });
});
