/**
 * Unit tests for ClassroomAPI
 *
 * Focused on error-body propagation — the response body for 4xx/5xx
 * needs to surface on the thrown Error so callers (notably the kick
 * detection in classroom-modal) can read reason / joinCode / className /
 * seatNumber from a 410 response.
 */

global.fetch = jest.fn();

describe('ClassroomAPI._request error handling', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('attaches HTTP status to the thrown Error', async () => {
        global.fetch.mockResolvedValue({
            ok: false,
            status: 401,
            json: jest.fn().mockResolvedValue({ error: 'Invalid or expired session token' }),
        });

        await expect(classroomAPI.verifySession('bad-token')).rejects.toMatchObject({
            status: 401,
            message: 'Invalid or expired session token',
        });
    });

    test('410 errors expose the full response body so callers can read reason / kick context', async () => {
        const kickBody = {
            error: 'You were removed from the classroom by the teacher',
            reason: 'kicked',
            joinCode: 'btgyal',
            className: 'Phase1検証',
            seatNumber: 5,
        };
        global.fetch.mockResolvedValue({
            ok: false,
            status: 410,
            json: jest.fn().mockResolvedValue(kickBody),
        });

        let thrown;
        try {
            await classroomAPI.verifySession('kicked-token');
        } catch (err) {
            thrown = err;
        }
        expect(thrown).toBeDefined();
        expect(thrown.status).toBe(410);
        expect(thrown.body).toEqual(kickBody);
    });

    test('errors with no JSON body still surface status and message', async () => {
        global.fetch.mockResolvedValue({
            ok: false,
            status: 500,
            json: jest.fn().mockRejectedValue(new Error('not json')),
        });

        await expect(classroomAPI.verifySession('any')).rejects.toMatchObject({
            status: 500,
            message: 'API error 500',
        });
    });

    test('network failure (fetch rejects with TypeError) is flagged as a network error', async () => {
        // fetch throws a TypeError ("Failed to fetch") when the host is
        // unreachable (DNS / firewall / offline). This must be distinguished
        // from HTTP response errors so the UI can show an actionable message.
        global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));

        let thrown;
        try {
            await classroomAPI.verifySession('any');
        } catch (err) {
            thrown = err;
        }
        expect(thrown).toBeDefined();
        expect(thrown.isNetworkError).toBe(true);
        // status must NOT be set — it is not an HTTP response error
        expect(thrown.status).toBeUndefined();
        // the unreachable host is exposed so callers can build a message
        expect(typeof thrown.endpointHost).toBe('string');
    });

    test('network failure is not retried and surfaces immediately', async () => {
        global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
        await expect(classroomAPI.verifySession('any')).rejects.toHaveProperty('isNetworkError', true);
        // no retry loop for network failures
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });
});

describe('ClassroomAPI.createKickRequest', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('cancelKickRequest DELETEs the same path with joinCode + requestId (#5374)', async () => {
        global.fetch.mockResolvedValue({ ok: true, status: 204 });
        await classroomAPI.cancelKickRequest('abcdef', 'req-1');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toMatch(/\/classrooms\/lookup\/kick-request$/);
        expect(opts.method).toBe('DELETE');
        expect(JSON.parse(opts.body)).toEqual({ joinCode: 'abcdef', requestId: 'req-1' });
    });

    test('POSTs to /classrooms/lookup/kick-request with joinCode + seatNumber + reason', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            status: 201,
            json: jest.fn().mockResolvedValue({ requestId: 'req-1' }),
        });
        await classroomAPI.createKickRequest('abcdef', 5, 'これは私の席です');
        expect(global.fetch).toHaveBeenCalledTimes(1);
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/lookup/kick-request');
        expect(opts.method).toBe('POST');
        expect(JSON.parse(opts.body)).toEqual({
            joinCode: 'abcdef',
            seatNumber: 5,
            reason: 'これは私の席です',
        });
    });

    test('omits reason from the body when none is provided', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            status: 201,
            json: jest.fn().mockResolvedValue({ requestId: 'req-2' }),
        });
        await classroomAPI.createKickRequest('abcdef', 3);
        const [, opts] = global.fetch.mock.calls[0];
        expect(JSON.parse(opts.body)).toEqual({ joinCode: 'abcdef', seatNumber: 3 });
    });

    test('does not send any Authorization header (anonymous endpoint)', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            status: 201,
            json: jest.fn().mockResolvedValue({ requestId: 'r' }),
        });
        await classroomAPI.createKickRequest('abcdef', 1);
        const [, opts] = global.fetch.mock.calls[0];
        expect(opts.headers.Authorization).toBeUndefined();
    });
});

describe('ClassroomAPI co-teacher methods', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    const mockOk = (body) =>
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue(body),
        });

    test('listCoTeachers GETs the co-teachers route with the teacher token', async () => {
        mockOk({ ownerSub: 'owner', coTeacherEmails: ['a@b.com'] });
        const data = await classroomAPI.listCoTeachers('id-token', 'class-1');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/class-1/co-teachers');
        expect(opts.method).toBe('GET');
        expect(opts.headers.Authorization).toBe('Bearer id-token');
        expect(data.coTeacherEmails).toEqual(['a@b.com']);
    });

    test('addCoTeacher POSTs the email in the body', async () => {
        mockOk({ coTeacherEmails: ['new@example.com'] });
        await classroomAPI.addCoTeacher('id-token', 'class-1', 'new@example.com');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/class-1/co-teachers');
        expect(opts.method).toBe('POST');
        expect(JSON.parse(opts.body)).toEqual({ email: 'new@example.com' });
    });

    test('removeCoTeacher DELETEs with the email URL-encoded in the path', async () => {
        mockOk({ coTeacherEmails: [] });
        await classroomAPI.removeCoTeacher('id-token', 'class-1', 'a+b@example.com');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(opts.method).toBe('DELETE');
        expect(url).toContain('/classrooms/class-1/co-teachers/');
        expect(url).toContain(encodeURIComponent('a+b@example.com'));
        expect(url).not.toContain('a+b@example.com'); // raw '+'/'@' must be encoded
    });
});

describe('ClassroomAPI notification methods (EPIC #1111)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    const mockOk = (body) =>
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue(body),
        });

    test('listNotifications GETs /notifications with the teacher token', async () => {
        mockOk({ notifications: [{ notificationId: 'n1' }], unreadCount: 1 });
        const data = await classroomAPI.listNotifications('id-token');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/notifications');
        expect(opts.method).toBe('GET');
        expect(opts.headers.Authorization).toBe('Bearer id-token');
        expect(data.unreadCount).toBe(1);
    });

    test('markNotificationsRead POSTs an empty body to mark everything read', async () => {
        mockOk({ updated: 2 });
        await classroomAPI.markNotificationsRead('id-token');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/notifications/mark-read');
        expect(opts.method).toBe('POST');
        expect(JSON.parse(opts.body)).toEqual({});
    });

    test('markNotificationsRead forwards specific ids when given', async () => {
        mockOk({ updated: 1 });
        await classroomAPI.markNotificationsRead('id-token', ['n1']);
        const [, opts] = global.fetch.mock.calls[0];
        expect(JSON.parse(opts.body)).toEqual({ notificationIds: ['n1'] });
    });
});

describe('ClassroomAPI.getContinuableSubmissions (#1201)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('GETs the continuable submissions of the joined classroom with the session token', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue({ current: null, previous: null }),
        });
        const data = await classroomAPI.getContinuableSubmissions('session-token', 'c1');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/c1/continuable-submissions');
        expect(opts.method).toBe('GET');
        expect(opts.headers.Authorization).toBe('Bearer session-token');
        expect(data).toEqual({ current: null, previous: null });
    });
});

describe('ClassroomAPI submissions that confirm after uploading (#2855)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue({ submissionId: 'sub1' }),
        });
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('createSubmission sends confirm: true when asked', async () => {
        await classroomAPI.createSubmission('session-token', 'c1', 'ねこ', 1, ['Stage'], { confirm: true });
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/c1/submissions');
        expect(JSON.parse(opts.body)).toEqual({
            projectName: 'ねこ',
            screenshotCount: 1,
            screenshotLabels: ['Stage'],
            confirm: true,
        });
    });

    test('createSubmission leaves confirm out by default', async () => {
        await classroomAPI.createSubmission('session-token', 'c1', 'ねこ');
        const [, opts] = global.fetch.mock.calls[0];
        expect(JSON.parse(opts.body)).toEqual({ projectName: 'ねこ', screenshotCount: 0 });
    });

    test('completeSubmission POSTs to the complete route with the session token', async () => {
        const data = await classroomAPI.completeSubmission('session-token', 'c1', 'sub1');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/c1/submissions/sub1/complete');
        expect(opts.method).toBe('POST');
        expect(opts.headers.Authorization).toBe('Bearer session-token');
        expect(data).toEqual({ submissionId: 'sub1' });
    });
});

describe('ClassroomAPI.createClassroom — meshGroupLimit (#1257)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            status: 201,
            json: jest.fn().mockResolvedValue({ classroomId: 'c1' }),
        });
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    test('sends meshGroupLimit when given (0 = no limit)', async () => {
        await classroomAPI.createClassroom('tok', '技術', '課題', null, null, 'g1', { meshGroupLimit: 0 });
        const [, opts] = global.fetch.mock.calls[0];
        expect(JSON.parse(opts.body)).toEqual({
            className: '技術',
            assignmentName: '課題',
            groupId: 'g1',
            meshGroupLimit: 0,
        });
    });

    test('sends the topic, the sort date and the standard assignment it comes from (#3036)', async () => {
        await classroomAPI.createClassroom('tok', '技術', '課題', null, null, 'g1', {
            meshGroupLimit: 6,
            topic: '単元',
            sortDate: '2026-12-07T00:00:00.000Z',
            standardSource: { id: 'jhs-tech-d2-chat-01-intro', version: '0.1.1' },
        });
        const [, opts] = global.fetch.mock.calls[0];
        expect(JSON.parse(opts.body)).toEqual({
            className: '技術',
            assignmentName: '課題',
            groupId: 'g1',
            meshGroupLimit: 6,
            topic: '単元',
            sortDate: '2026-12-07T00:00:00.000Z',
            standardSource: { id: 'jhs-tech-d2-chat-01-intro', version: '0.1.1' },
        });
    });

    test('sends lessonDateUndecided only when it is true (#3470)', async () => {
        await classroomAPI.createClassroom('tok', '技術', '課題', null, null, 'g1', { lessonDateUndecided: true });
        expect(JSON.parse(global.fetch.mock.calls[0][1].body).lessonDateUndecided).toBe(true);
        await classroomAPI.createClassroom('tok', '技術', '課題', null, null, 'g1', { lessonDateUndecided: false });
        expect(JSON.parse(global.fetch.mock.calls[1][1].body)).not.toHaveProperty('lessonDateUndecided');
    });

    test('omits meshGroupLimit otherwise (the server stores 6)', async () => {
        await classroomAPI.createClassroom('tok', '技術', '課題', null, null, 'g1');
        const [, opts] = global.fetch.mock.calls[0];
        expect(JSON.parse(opts.body)).not.toHaveProperty('meshGroupLimit');
    });
});

describe('ClassroomAPI.putLessonProgress (#1600)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('PUTs the seat progress of the joined assignment with the session token', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue({ challenges: {}, current: null, updatedAt: null }),
        });
        const payload = {
            challenges: { 'blocks-l1-quiz': { completedAt: '2026-11-15T01:00:00.000Z', before: true } },
            current: { challengeId: 'blocks-l1-if', openedAt: '2026-11-15T02:00:00.000Z' },
        };
        await classroomAPI.putLessonProgress('session-token', 'c1', payload);
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/c1/lesson-progress');
        expect(opts.method).toBe('PUT');
        expect(opts.headers.Authorization).toBe('Bearer session-token');
        expect(JSON.parse(opts.body)).toEqual(payload);
    });
});

describe('ClassroomAPI.getLessonProgress (#1602)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('GETs the lesson progress of the assignment with the teacher token', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue({ lesson: null, progress: [] }),
        });
        const data = await classroomAPI.getLessonProgress('id-token', 'c1');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/c1/lesson-progress');
        expect(opts.method).toBe('GET');
        expect(opts.headers.Authorization).toBe('Bearer id-token');
        expect(data).toEqual({ lesson: null, progress: [] });
    });
});

describe('ClassroomAPI.setLessonScoring (#1787)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('PATCHes only the scoring of the lesson with the teacher token', async () => {
        const lesson = { courseId: 'c', scoring: { total: 100, requiredPoints: 50, optionalPoints: 50 } };
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue({ lesson }),
        });
        const data = await classroomAPI.setLessonScoring('id-token', 'c1', lesson.scoring);
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/c1/assignment/lesson-scoring');
        expect(opts.method).toBe('PATCH');
        expect(opts.headers.Authorization).toBe('Bearer id-token');
        expect(JSON.parse(opts.body)).toEqual({ scoring: lesson.scoring });
        expect(data).toEqual({ lesson });
    });

    test('sends scoring: null to go back to the defaults', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue({ lesson: { courseId: 'c', scoring: null } }),
        });
        await classroomAPI.setLessonScoring('id-token', 'c1', null);
        expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ scoring: null });
    });
});

describe('ClassroomAPI class assignments (EPIC #2704)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: jest.fn().mockResolvedValue({}) });
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    const lastCall = () => {
        const [url, options] = global.fetch.mock.calls[global.fetch.mock.calls.length - 1];
        return { url, options, body: options.body ? JSON.parse(options.body) : null };
    };

    test('joinClassroom sends the class seat mark only when given', async () => {
        await classroomAPI.joinClassroom('abc123', 3, null, 'mark');
        expect(lastCall().body).toEqual({ joinCode: 'abc123', seatNumber: 3, classSeatId: 'mark' });
        await classroomAPI.joinClassroom('abc123', 3);
        expect(lastCall().body).toEqual({ joinCode: 'abc123', seatNumber: 3 });
    });

    test('listClassAssignments reads the list with the session', async () => {
        await classroomAPI.listClassAssignments('tok', 'c1');
        const { url, options } = lastCall();
        expect(url).toMatch(/\/classrooms\/c1\/class-assignments$/);
        expect(options.method).toBe('GET');
        expect(options.headers.Authorization).toBe('Bearer tok');
    });

    test('listMyClassSubmissions reads the own submissions with the session (#3816)', async () => {
        await classroomAPI.listMyClassSubmissions('tok', 'c1');
        const { url, options } = lastCall();
        expect(url).toMatch(/\/classrooms\/c1\/my-class-submissions$/);
        expect(options.method).toBe('GET');
        expect(options.headers.Authorization).toBe('Bearer tok');
    });

    test('switchClassroom posts the target', async () => {
        await classroomAPI.switchClassroom('tok', 'c1', 'c2');
        const { url, body } = lastCall();
        expect(url).toMatch(/\/classrooms\/c1\/switch$/);
        expect(body).toEqual({ toClassroomId: 'c2' });
    });

    test('createSwitchKickRequest posts the target and the reason', async () => {
        await classroomAPI.createSwitchKickRequest('tok', 'c1', 'c2', 'わたしの番号です');
        const { url, body } = lastCall();
        expect(url).toMatch(/\/classrooms\/c1\/switch\/kick-request$/);
        expect(body).toEqual({ toClassroomId: 'c2', reason: 'わたしの番号です' });
    });

    test('getSwitchKickRequest watches the request on the target', async () => {
        await classroomAPI.getSwitchKickRequest('tok', 'c1', 'r1', 'c2');
        const { url, options } = lastCall();
        expect(url).toMatch(/\/classrooms\/c1\/switch\/kick-request\/r1\?toClassroomId=c2$/);
        expect(options.method).toBe('GET');
    });
});

describe('ClassroomAPI.getGroupPresence (#2989)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockResolvedValue({ seats: [{ seatNumber: 3, classroomId: 'c1' }] }),
        });
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('GETs the presence of the class with the teacher token', async () => {
        const data = await classroomAPI.getGroupPresence('id-token', 'g1');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classroom-groups/g1/presence');
        expect(opts.method).toBe('GET');
        expect(opts.headers.Authorization).toBe('Bearer id-token');
        expect(data).toEqual({ seats: [{ seatNumber: 3, classroomId: 'c1' }] });
    });
});

describe('ClassroomAPI.makeTodayLesson (#3815)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('POSTs the today-lesson route with the teacher token and no body', async () => {
        const body = { classroomId: 'c1', todayAssignmentId: 'c1', previousSortDate: '2026-12-15T00:00:00+09:00' };
        global.fetch.mockResolvedValue({ ok: true, status: 200, json: jest.fn().mockResolvedValue(body) });
        const data = await classroomAPI.makeTodayLesson('id-token', 'c1');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/c1/today-lesson');
        expect(opts.method).toBe('POST');
        expect(opts.headers.Authorization).toBe('Bearer id-token');
        expect(opts.body).toBeUndefined();
        expect(data).toEqual(body);
    });
});

describe('ClassroomAPI.postGoogleAssignment (#3824)', () => {
    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            status: 201,
            json: jest.fn().mockResolvedValue({ courseWorkId: 'cw1', topicApplied: true }),
        });
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    test('sends the topic name when one is given', async () => {
        await classroomAPI.postGoogleAssignment('id', 'g', 'c1', '第2時', 'https://smalruby.app/', '', {
            topicName: '第1回 アニメーション',
        });
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/classrooms/c1/google-assignment');
        expect(JSON.parse(opts.body)).toMatchObject({ title: '第2時', topicName: '第1回 アニメーション' });
    });

    test('does not send a topic name when there is none', async () => {
        await classroomAPI.postGoogleAssignment('id', 'g', 'c1', '第2時', 'https://smalruby.app/', '');
        const [, opts] = global.fetch.mock.calls[0];
        expect(JSON.parse(opts.body)).not.toHaveProperty('topicName');
    });
});

describe('ClassroomAPI.uploadToPresignedUrl failures (#4366)', () => {
    const url = 'https://bucket.s3.ap-northeast-1.amazonaws.com/submissions/x.sb3?X-Amz-Signature=abc';

    let classroomAPI;

    beforeEach(() => {
        jest.resetModules();
        global.fetch = jest.fn();
        classroomAPI = require('../../../src/lib/classroom-api.js').default;
    });

    test('a failed response is flagged as an upload error with its status, without an HTTP status', async () => {
        global.fetch.mockResolvedValue({ ok: false, status: 503 });
        let thrown;
        try {
            await classroomAPI.uploadToPresignedUrl(url, 'data', 'application/octet-stream');
        } catch (err) {
            thrown = err;
        }
        expect(thrown.isUploadError).toBe(true);
        expect(thrown.uploadStatus).toBe(503);
        // `status` would read as the classroom API's answer (401 = session gone, 5xx = server problem).
        expect(thrown.status).toBeUndefined();
    });

    test('an unreachable storage is flagged as a network error with the storage host', async () => {
        global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
        let thrown;
        try {
            await classroomAPI.uploadToPresignedUrl(url, 'data', 'application/octet-stream');
        } catch (err) {
            thrown = err;
        }
        expect(thrown.isUploadError).toBe(true);
        expect(thrown.isNetworkError).toBe(true);
        expect(thrown.endpointHost).toBe('bucket.s3.ap-northeast-1.amazonaws.com');
    });

    test('a successful upload resolves', async () => {
        global.fetch.mockResolvedValue({ ok: true, status: 200 });
        await expect(classroomAPI.uploadToPresignedUrl(url, 'data', 'image/png')).resolves.toBeUndefined();
    });
});
