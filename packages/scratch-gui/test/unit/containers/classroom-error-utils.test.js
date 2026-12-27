import translateError, { extractKickReason, joinErrorTitle } from '../../../src/containers/classroom-error-utils.js';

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
