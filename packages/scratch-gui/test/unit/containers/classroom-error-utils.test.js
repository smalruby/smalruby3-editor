import translateError, {
    extractKickReason,
    isSessionDeadError,
    isJoinCodeRejectedError,
    joinErrorTitle,
    studentLookupError,
    translateStudentError,
    urlJoinKeptError,
} from '../../../src/containers/classroom-error-utils.js';

// Minimal intl mock: substitutes {placeholders} from the values map into
// the defaultMessage so we can assert the composed, localized text.
const intlMock = {
    formatMessage: (descriptor, values = {}) =>
        descriptor.defaultMessage.replace(/\{(\w+)\}/g, (m, key) =>
            Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : m,
        ),
};

describe('translateError network failure', () => {
    test('builds an actionable message including the unreachable host', () => {
        const err = new Error('Failed to fetch');
        err.isNetworkError = true;
        err.endpointHost = 'classroom.api.smalruby.app';
        const msg = translateError(intlMock, err);
        expect(msg).toContain('classroom.api.smalruby.app');
        // must not surface the raw fetch message
        expect(msg).not.toBe('Failed to fetch');
    });

    test('a network error takes precedence over a generic message', () => {
        const err = new Error('Failed to fetch');
        err.isNetworkError = true;
        err.endpointHost = 'classroom.api.example.test';
        const msg = translateError(intlMock, err, 'join');
        expect(msg).toContain('classroom.api.example.test');
    });
});

describe('translateError Google Classroom failures', () => {
    const googleError = (status, reason, extra = {}) => {
        const err = new Error('Google Classroom API error');
        err.status = status;
        err.body = { error: 'Google Classroom API error', reason, ...extra };
        return err;
    };

    test('a missing/forbidden course explains that the teacher must own the GC class', () => {
        const msg = translateError(intlMock, googleError(404, 'googleCourseNotFound', { googleStatus: 'NOT_FOUND' }));
        expect(msg).toContain('Google Classroom');
        expect(msg).not.toBe('Google Classroom API error');
    });

    test('insufficient permissions get their own message', () => {
        const msg = translateError(
            intlMock,
            googleError(403, 'googlePermissionDenied', { googleStatus: 'PERMISSION_DENIED' }),
        );
        expect(msg).toContain('Google Classroom');
        expect(msg).not.toBe('Google Classroom API error');
    });

    test('an expired Google token is not reported as an expired classroom session', () => {
        const msg = translateError(
            intlMock,
            googleError(401, 'googleTokenExpired', { googleStatus: 'UNAUTHENTICATED' }),
        );
        expect(msg).toContain('Google');
        expect(msg).not.toContain('rejoin the classroom');
    });

    test('an unexpected Google failure surfaces the Google-provided detail', () => {
        const msg = translateError(
            intlMock,
            googleError(502, 'googleApiError', {
                googleStatus: 'RESOURCE_EXHAUSTED',
                googleMessage: 'Quota exceeded',
            }),
        );
        expect(msg).toContain('RESOURCE_EXHAUSTED');
        expect(msg).toContain('Quota exceeded');
    });

    test('an unexpected Google failure without detail still gives an actionable message', () => {
        const msg = translateError(intlMock, googleError(502, 'googleApiError'));
        expect(msg).toContain('Google Classroom');
        expect(msg).not.toBe('Google Classroom API error');
    });

    test('a client-side scope denial (googleReason) is translated too', () => {
        const err = new Error('Google Classroom permission was not granted.');
        err.googleReason = 'googlePermissionDenied';
        const msg = translateError(intlMock, err);
        expect(msg).toContain('Google Classroom');
        expect(msg).not.toBe('Google Classroom permission was not granted.');
    });

    test('a 404 from posting course work tells the teacher who to ask', () => {
        const msg = translateError(
            intlMock,
            googleError(404, 'googleNotCourseTeacher', { googleStatus: 'NOT_FOUND' }),
        );
        // Must explain the real cause (not a teacher of that course) instead of
        // suggesting the linked class disappeared or dumping a raw Google
        // status (issue #1184).
        expect(msg).toContain('not a teacher');
        expect(msg).not.toContain('deleted');
        expect(msg).not.toContain('NOT_FOUND');
    });

    test('the not-a-course-teacher message is distinct from course-not-found', () => {
        const notTeacher = translateError(intlMock, googleError(404, 'googleNotCourseTeacher'));
        const notFound = translateError(intlMock, googleError(404, 'googleCourseNotFound'));
        expect(notTeacher).not.toBe(notFound);
    });

    test('non-Google errors are unaffected', () => {
        const err = new Error('Invalid or expired session token');
        err.status = 401;
        expect(translateError(intlMock, err)).toContain('rejoin the classroom');
    });
});

describe('extractKickReason', () => {
    test('returns null for a non-410 error', () => {
        const err = new Error('Invalid or expired session token');
        err.status = 401;
        expect(extractKickReason(err)).toBeNull();
    });

    test('returns null for a 410 without a kicked reason', () => {
        const err = new Error('Gone');
        err.status = 410;
        err.body = { error: 'Gone', reason: 'other' };
        expect(extractKickReason(err)).toBeNull();
    });

    test('returns kick context when the server flags reason=kicked', () => {
        const err = new Error('You were removed from the classroom by the teacher');
        err.status = 410;
        err.body = {
            error: 'You were removed from the classroom by the teacher',
            reason: 'kicked',
            joinCode: 'btgyal',
            className: 'Phase1検証',
            seatNumber: 5,
        };
        expect(extractKickReason(err)).toEqual({
            joinCode: 'btgyal',
            className: 'Phase1検証',
            seatNumber: 5,
            seatRequest: false,
        });
    });

    test('falls back gracefully when body fields are missing', () => {
        const err = new Error('You were removed from the classroom by the teacher');
        err.status = 410;
        err.body = { reason: 'kicked' };
        expect(extractKickReason(err)).toEqual({
            joinCode: '',
            className: '',
            seatNumber: 0,
            seatRequest: false,
        });
    });

    test('returns null when body is missing entirely', () => {
        const err = new Error('Gone');
        err.status = 410;
        expect(extractKickReason(err)).toBeNull();
    });

    test('returns null for a non-Error-shaped value', () => {
        expect(extractKickReason(null)).toBeNull();
        expect(extractKickReason(undefined)).toBeNull();
        expect(extractKickReason('boom')).toBeNull();
    });
});

describe('参加のエラー (#1924 C12)', () => {
    test('参加コードが見つからないときは、何が起きて何をすればよいかを言う', () => {
        const err = new Error('Invalid join code');
        err.status = 404;
        expect(translateError(intlMock, err, 'join')).toBe(
            'No assignment has this join code. Check it letter by letter against the code your teacher shows, and enter it again.',
        );
    });

    test('終わった（アーカイブした）課題は「参加コードが見つからない」と言わない (#1924 M1)', () => {
        const err = new Error('This classroom is no longer active');
        err.status = 404;
        expect(translateError(intlMock, err, 'join')).toBe(
            'This assignment has ended. Ask your teacher for the join code of the current assignment.',
        );
    });

    test('終わった課題: 提出の場面では作品の残し方を言う (#1963)', () => {
        const err = new Error('This classroom is no longer active');
        err.status = 404;
        expect(translateError(intlMock, err, 'submit')).toBe(
            'This assignment has ended, so you cannot submit. Keep your project with ' +
                '[File] → [Save to your computer], and tell your teacher.',
        );
    });

    test('終わった課題: 参加・提出以外の場面では短く言う (#1963)', () => {
        const err = new Error('This classroom is no longer active');
        err.status = 404;
        expect(translateError(intlMock, err)).toBe('This assignment has ended.');
        expect(translateError(intlMock, err, 'session')).toBe('This assignment has ended.');
    });

    // `?classcode=` で 6 文字でないコードを開くと、API の検査の英語の文が返る (#4327)。
    test.each(['Join code must be 6 characters', 'Join code must be 8 characters'])(
        '参加コードの長さが違う (%s) ときは、英語の文を出さずに 6 文字だと言う (#4327)',
        (serverMessage) => {
            const err = new Error(serverMessage);
            err.status = 400;
            expect(translateError(intlMock, err, 'join')).toBe(
                'A join code has 6 characters. Check it against the code your teacher shows, and enter it again.',
            );
        },
    );

    test('参加コードに使えない文字があるときは、英語の文を出さない (#4327)', () => {
        const err = new Error('Join code contains invalid characters');
        err.status = 400;
        expect(translateError(intlMock, err, 'join')).toBe(
            'This join code has a character that cannot be used. Check it letter by letter against the code ' +
                'your teacher shows, and enter it again.',
        );
    });

    test('参加の場面でなければ、参加コードの長さの文を置きかえない (#4327)', () => {
        // The same server check guards the teacher's passcode, where「参加コード」would be wrong.
        const err = new Error('Join code must be 6 characters');
        err.status = 400;
        expect(translateError(intlMock, err)).toBe('Join code must be 6 characters');
    });

    test('見出しは「参加できませんでした」', () => {
        expect(joinErrorTitle(intlMock)).toBe('Could not join');
    });
});

describe('translateError Google sign-in failures (#3458)', () => {
    const authError = (code) => {
        const err = new Error(`Google Classroom authentication failed: ${code}`);
        err.googleAuthError = code;
        return err;
    };

    test.each(['popup_closed', 'access_denied'])('%s shows nothing', (code) => {
        expect(translateError(intlMock, authError(code))).toBe('');
    });

    test('admin_policy_enforced asks the administrator to allow Smalruby', () => {
        const msg = translateError(intlMock, authError('admin_policy_enforced'));
        expect(msg).toContain('administrator');
        expect(msg).not.toContain('authentication failed');
    });

    test('popup_failed_to_open asks to allow pop-ups', () => {
        const msg = translateError(intlMock, authError('popup_failed_to_open'));
        expect(msg).toContain('pop-ups');
        expect(msg).not.toContain('authentication failed');
    });

    test('other codes such as invalid_request point at the Google account connections page', () => {
        const msg = translateError(intlMock, authError('invalid_request'));
        expect(msg).toContain('https://myaccount.google.com/connections');
        expect(msg).not.toContain('authentication failed');
    });

    test('a refused second consent stays "permission was not granted"', () => {
        const err = new Error('Google Classroom permission was not granted.');
        err.googleReason = 'googlePermissionDenied';
        err.cause = authError('popup_closed');
        expect(translateError(intlMock, err)).toContain('not allowed to post');
    });
});

// The `?classcode=` URL flow leaves the held class only when the server said the code leads to no
// assignment (#3936). A failure to reach the server, a 5xx or a 429 that ran out of retries says
// nothing about the code, so the student keeps the class they are in.
describe('isJoinCodeRejectedError', () => {
    const httpError = (status, message = `API error ${status}`) => Object.assign(new Error(message), { status });
    const networkError = () => Object.assign(new Error('Failed to fetch'), { isNetworkError: true });

    test.each([
        ['404 no assignment has the code', httpError(404, 'Invalid join code'), true],
        ['404 the assignment has ended', httpError(404, 'This classroom is no longer active'), true],
        ['400 the code is malformed', httpError(400, 'Invalid join code format'), true],
        // The lookup needs no session: a 401 / 410 is the server's problem, not an answer about the code (#4631).
        ['401', httpError(401, 'Invalid or expired session'), false],
        ['410 gone', httpError(410), false],
        ['the server is not reachable', networkError(), false],
        ['500', httpError(500), false],
        ['502', httpError(502), false],
        ['503', httpError(503), false],
        ['429 out of retries', httpError(429), false],
        ['408 timeout', httpError(408), false],
        ['no status (an unexpected throw)', new Error('boom'), false],
        ['nothing thrown', null, false],
        ['undefined', undefined, false],
    ])('%s → %s', (_label, err, expected) => {
        expect(isJoinCodeRejectedError(err)).toBe(expected);
    });
});

describe('isSessionDeadError (#3907)', () => {
    test.each([
        [{ status: 401, body: {} }, true],
        [{ status: 410, body: { reason: 'kicked' } }, true],
        [{ status: 410, body: {} }, true],
        [{ status: 500, body: {} }, false],
        [{ status: 503 }, false],
        [{ status: 429 }, false],
        [{ status: 404 }, false],
        [{ status: 0 }, false],
        ['401', false],
        [Object.assign(new Error('Failed to fetch'), { isNetworkError: true }), false],
        [new TypeError('x is not a function'), false],
        [null, false],
        [undefined, false],
    ])('%o -> %s', (err, expected) => {
        expect(isSessionDeadError(err)).toBe(expected);
    });
});

// A server sentence without a translation that comes with a 5xx is not from the classroom API (every
// 5xx sentence of the handler has one): a gateway or proxy answered in English. Show the general
// sentence of a server problem instead, so it does not stick to the localized text (#4197).
describe('translateError 5xx without a translation (#4197)', () => {
    const SERVER_PROBLEM = 'Something went wrong on the server. Please wait a moment and try again.';

    test.each([
        [503, 'Service temporarily unavailable, upstream timeout'],
        [502, 'Bad Gateway'],
        [500, 'boom'],
    ])('%i "%s" -> the general sentence of a server problem', (status, message) => {
        const err = Object.assign(new Error(message), { status });
        expect(translateError(intlMock, err, 'join')).toBe(SERVER_PROBLEM);
        expect(translateError(intlMock, err)).toBe(SERVER_PROBLEM);
    });

    test('a 5xx sentence with a translation keeps its own', () => {
        const err = Object.assign(new Error('AI_TIMEOUT'), { status: 504 });
        expect(translateError(intlMock, err)).toBe(
            'The AI took too long to answer. Please wait a moment and try again.',
        );
        const noBody = Object.assign(new Error('API error 500'), { status: 500 });
        expect(translateError(intlMock, noBody, 'join')).toBe(
            'The server answered with an error (500). Please wait a moment and try again.',
        );
    });

    test('a 4xx sentence without a translation is still shown as it is', () => {
        const err = Object.assign(new Error('Some new rule'), { status: 400 });
        expect(translateError(intlMock, err)).toBe('Some new rule');
    });
});

// A `?classcode=` URL whose lookup failed keeps the student in the assignment they are in (#4145):
// the error says so, so the student does not think they are in the URL's assignment.
// It says it first, then the reason (#4197): the reason is the longer part, and on a phone held
// sideways the box may not show all of it.
describe('urlJoinKeptError (#4145)', () => {
    test('says first that the student is still in the current assignment, by its name', () => {
        expect(urlJoinKeptError(intlMock, 'The server had a problem.', '第3時')).toBe(
            'You are still in the current assignment (第3時). The assignment of the link could not be opened. The server had a problem.',
        );
    });

    test('without the name, still says the student stays', () => {
        expect(urlJoinKeptError(intlMock, 'The server had a problem.', null)).toBe(
            'You are still in the current assignment. The assignment of the link could not be opened. The server had a problem.',
        );
    });
});

describe('translateStudentError network failure (#4366)', () => {
    const networkError = () =>
        Object.assign(new Error('Failed to fetch'), {
            isNetworkError: true,
            endpointHost: 'classroom.api.smalruby.app',
        });

    test.each(['general', 'join', 'seat', 'session', 'submit'])(
        'tells the student what to do next without the host or the firewall (%s)',
        (context) => {
            const msg = translateStudentError(intlMock, networkError(), context);
            expect(msg).toContain('internet');
            expect(msg).toContain('teacher');
            expect(msg).not.toContain('classroom.api.smalruby.app');
            expect(msg).not.toContain('firewall');
            expect(msg).not.toContain('443');
        },
    );

    test('the teacher screen keeps the host and HTTPS / 443', () => {
        const msg = translateError(intlMock, networkError());
        expect(msg).toContain('classroom.api.smalruby.app');
        expect(msg).toContain('443');
    });

    test('other errors read the same as translateError', () => {
        const err = Object.assign(new Error('Invalid or expired session'), { status: 401 });
        expect(translateStudentError(intlMock, err, 'submit')).toBe(translateError(intlMock, err, 'submit'));
    });
});

describe('upload failures (#4366)', () => {
    const uploadError = (uploadStatus) =>
        Object.assign(new Error(`Upload failed: ${uploadStatus}`), { isUploadError: true, uploadStatus });

    test.each([503, 403, 500])('a submit upload failure (%s) asks to submit again and keep the project', (code) => {
        const msg = translateStudentError(intlMock, uploadError(code), 'submit');
        expect(msg).not.toContain('Upload failed');
        expect(msg).toContain('[File] → [Save to your computer]');
        expect(msg).toContain('teacher');
    });

    test('an upload failure on the teacher screen is a general upload sentence', () => {
        const msg = translateError(intlMock, uploadError(403));
        expect(msg).not.toContain('Upload failed');
        expect(msg).toContain('upload');
    });

    test('an unreachable storage on submit reads as the student network sentence', () => {
        const err = Object.assign(new Error('Failed to fetch'), {
            isUploadError: true,
            isNetworkError: true,
            endpointHost: 'bucket.s3.amazonaws.com',
        });
        const msg = translateStudentError(intlMock, err, 'submit');
        expect(msg).not.toContain('Failed to fetch');
        expect(msg).not.toContain('bucket.s3.amazonaws.com');
        expect(msg).toContain('teacher');
    });
});

// The lookup needs no session (#4367, #4631): its 401 / 410 says the server had a problem, on every
// way of joining, instead of「the session has expired」or the server's English sentence.
describe('studentLookupError (#4631)', () => {
    const httpError = (status, message) => Object.assign(new Error(message), { status });
    const SERVER_PROBLEM = 'Something went wrong on the server. Please wait a moment and try again.';

    test.each([
        ['401', httpError(401, 'Invalid or expired session')],
        ['410', httpError(410, 'You were removed from this classroom')],
        [
            '410 kicked',
            Object.assign(httpError(410, 'You were removed from this classroom'), { body: { reason: 'kicked' } }),
        ],
    ])('%s → the general sentence of a server problem', (_label, err) => {
        expect(studentLookupError(intlMock, err)).toBe(SERVER_PROBLEM);
    });

    test('keeps the sentences of joining for an assignment that has ended and an unknown code', () => {
        expect(studentLookupError(intlMock, httpError(404, 'This classroom is no longer active'))).toMatch(
            /This assignment has ended/,
        );
        expect(studentLookupError(intlMock, httpError(404, 'Invalid join code'))).toMatch(
            /No assignment has this join code/,
        );
    });
});

describe('submit failures on the phone screen (#4630)', () => {
    const uploadError = () =>
        Object.assign(new Error('Upload failed: 503'), { isUploadError: true, uploadStatus: 503 });
    const endedError = () => Object.assign(new Error('This classroom is no longer active'), { status: 404 });

    test.each([
        ['upload', uploadError],
        ['ended', endedError],
    ])('the phone screen names the menu of the phone screen (%s)', (_name, makeError) => {
        const msg = translateStudentError(intlMock, makeError(), 'submit', { narrowScreen: true });
        expect(msg).toContain('[File] → [Save As...]');
        expect(msg).not.toContain('Save to your computer');
        expect(msg).toContain('tell your teacher');
    });

    test.each([
        ['upload', uploadError],
        ['ended', endedError],
    ])('the PC screen keeps [File] → [Save to your computer] (%s)', (_name, makeError) => {
        const msg = translateStudentError(intlMock, makeError(), 'submit', { narrowScreen: false });
        expect(msg).toContain('[File] → [Save to your computer]');
        expect(translateStudentError(intlMock, makeError(), 'submit')).toBe(msg);
    });
});

describe('the sentences for students say 伝えて (#4630, #5246)', () => {
    // eslint-disable-next-line global-require
    const ja = require('../../../src/locales/ja.js').default;
    // eslint-disable-next-line global-require
    const jaHira = require('../../../src/locales/ja-Hira.js').default;
    // eslint-disable-next-line global-require
    const en = require('../../../src/locales/en.js').default;
    const ids = [
        'gui.classroom.error.uploadFailedSubmit',
        'gui.classroom.error.uploadFailedSubmitMobile',
        'gui.classroom.error.classroomInactiveSubmit',
        'gui.classroom.error.classroomInactiveSubmitMobile',
    ];

    test.each(ids)('%s', (id) => {
        expect(ja[id]).toContain('先生に伝えてください');
        expect(jaHira[id]).toContain('せんせいにつたえてください');
        expect(en[id]).toContain('tell your teacher');
    });

    // クラス管理の生徒の文は「先生に伝えて」にそろえる（課題の一覧の席が無いときのお知らせなど・#5246）
    test('no classroom sentence says 先生に知らせて (#5246)', () => {
        const offenders = (messages, pattern) =>
            Object.keys(messages).filter((id) => id.startsWith('gui.classroom') && pattern.test(messages[id]));
        expect(offenders(ja, /先生に知らせて/)).toEqual([]);
        expect(offenders(jaHira, /せんせいに\s*しらせて/)).toEqual([]);
        expect(ja['gui.classroom.classAssignments.noSeat']).toContain('先生に伝えてください');
        expect(jaHira['gui.classroom.classAssignments.noSeat']).toContain('せんせいに つたえてください');
    });

    test('the phone sentences name the menu of the phone screen', () => {
        expect(ja['gui.classroom.error.uploadFailedSubmitMobile']).toContain(
            `［ファイル］→［${ja['gui.mobile.drawer.file.saveAs']}］`,
        );
        expect(jaHira['gui.classroom.error.classroomInactiveSubmitMobile']).toContain(
            `［ファイル］→［${jaHira['gui.mobile.drawer.file.saveAs']}］`,
        );
    });
});
