import { localizeServerError, matchServerError, serverErrorMessages } from '../lib/classroom-error-messages.js';
import { googleAuthErrorMessage } from '../lib/google-auth-error.js';
import log from '../lib/log.js';

/**
 * Translate a Google Classroom proxy failure (`reason` starting with `google`)
 * into a localized, actionable message. Returns null when the error did not
 * come from the Google Classroom proxy so the caller can fall through to the
 * regular classroom branches.
 * @param {object} intl - react-intl intl object
 * @param {Error} err - Error from a classroom API call
 * @returns {?string} Localized message, or null when not a Google failure.
 */
const translateGoogleClassroomError = (intl, err) => {
    // `body.reason` comes from the API proxy; `googleReason` is set client-side
    // (e.g. the teacher unticked a scope on the Google consent screen).
    const body = (err && err.body) || {};
    const reason = body.reason || (err && err.googleReason);
    if (typeof reason !== 'string' || !reason.startsWith('google')) return null;

    if (reason === 'googleTokenExpired') {
        return intl.formatMessage({
            defaultMessage:
                'Your Google authorization has expired. Please try again and allow access to Google Classroom.',
            description: 'Error when the Google Classroom access token is no longer valid',
            id: 'gui.classroom.error.googleTokenExpired',
        });
    }
    if (reason === 'googlePermissionDenied') {
        return intl.formatMessage({
            defaultMessage:
                'Smalruby is not allowed to post to this Google Classroom class. Sign in again and allow ' +
                'every requested permission, and check that you are a teacher of the class.',
            description: 'Error when Google Classroom denies the post (missing scope or not a teacher)',
            id: 'gui.classroom.error.googlePermissionDenied',
        });
    }
    if (reason === 'googleNotCourseTeacher') {
        // Google answers 404 for a course the caller is not in, so this is the
        // co-teacher case from issue #1184 — not a missing class. Name the
        // cause and the way out (ask the teacher who linked it); the linking
        // teacher's address is not in the error, so stay generic here.
        return intl.formatMessage({
            defaultMessage:
                'You are not a teacher of the linked Google Classroom class, so it cannot be shared ' +
                'from your account. Please ask the teacher who linked it to share it.',
            description: 'Error when the signed-in teacher is not a teacher of the linked Google Classroom course',
            id: 'gui.classroom.error.googleNotCourseTeacher',
        });
    }
    if (reason === 'googleCourseNotFound') {
        // This now reaches the teacher who linked the course (the server tells
        // the two 404s apart), and they are a teacher of it — so the way out is
        // to link it again, not to ask themselves for help (issue #1184).
        return intl.formatMessage({
            defaultMessage:
                'The linked Google Classroom class could not be found. It may have been deleted or is no ' +
                'longer reachable. Please link the Google Classroom class again from class management.',
            description: 'Error when the linked Google Classroom course is missing or inaccessible',
            id: 'gui.classroom.error.googleCourseNotFound',
        });
    }

    if (reason === 'googlePostInProgress') {
        return intl.formatMessage({
            defaultMessage: 'This assignment is being posted to Google Classroom. Please wait a moment.',
            description: 'Error when another screen is posting the same assignment to Google Classroom',
            id: 'gui.classroom.error.googlePostInProgress',
        });
    }
    if (reason === 'googlePostUnknown') {
        // "Could not post" would be wrong: it may have been posted. Pressing again never makes two.
        return intl.formatMessage({
            defaultMessage:
                'Could not check whether it was posted to Google Classroom. Press the button again to check. ' +
                'It is not posted twice.',
            description: 'Error when nobody can tell whether the assignment was posted to Google Classroom',
            id: 'gui.classroom.error.googlePostUnknown',
        });
    }
    // googleInvalidRequest / googleApiError: Google rejected the request for a
    // reason we cannot map. Show its own status and message so the teacher can
    // report something actionable.
    const detail = [body.googleStatus, body.googleMessage].filter(Boolean).join(': ');
    if (detail) {
        return intl.formatMessage(
            {
                defaultMessage: 'Could not post to Google Classroom. (Google: {detail})',
                description: 'Error when Google Classroom rejects the post, with the Google-provided detail',
                id: 'gui.classroom.error.googleApiFailedDetail',
            },
            { detail },
        );
    }
    return intl.formatMessage({
        defaultMessage: 'Could not post to Google Classroom. Please wait a moment and try again.',
        description: 'Error when posting to Google Classroom fails for an unknown reason',
        id: 'gui.classroom.error.googleApiFailed',
    });
};

/**
 * Translate known API error messages to localized user-friendly messages.
 * @param {object} intl - react-intl intl object
 * @param {Error} err - Error from API call
 * @param {string} context - Error context ('join', 'seat', 'session', 'submit', 'general')
 * @param {string} audience - Who reads it: 'teacher' (default) or 'student' (use translateStudentError)
 * @param {object} [options] - More about where the sentence is shown
 * @param {boolean} [options.narrowScreen] - The phone screen (MobileGui) is shown: name the menu of
 *   the phone screen (［ファイル］→［名前をつけて保存...］) instead of the PC one (#4630)
 * @returns {string} Localized error message; '' when nothing should be shown
 *   (the teacher closed the Google sign-in popup or did not allow access).
 */
const translateError = (intl, err, context = 'general', audience = 'teacher', { narrowScreen = false } = {}) => {
    const msg = err.message || '';
    const status = err.status;

    // Network reachability failure (fetch rejected with a TypeError). Take
    // precedence over every HTTP/context branch: there is no HTTP status here,
    // and the raw "Failed to fetch" is useless to the user.
    // A student (中 2) cannot check a firewall: tell them what to do next (#4366).
    if (err.isNetworkError && audience === 'student') {
        return intl.formatMessage({
            defaultMessage:
                'Could not connect to the server. Check that you are connected to the internet, ' +
                'and if it does not get better, tell your teacher.',
            description:
                'Error on the student screens when the classroom server cannot be reached (offline/firewall)',
            id: 'gui.classroom.error.networkUnreachableStudent',
        });
    }
    // The teacher can: show the host and point at the network/firewall so the
    // failure can be self-diagnosed.
    if (err.isNetworkError) {
        return intl.formatMessage(
            {
                defaultMessage:
                    'Could not connect to the server. Please check that your network or ' +
                    'firewall allows access to {host} (HTTPS / port 443).',
                description: 'Error when the classroom API host is unreachable (DNS/firewall/offline)',
                id: 'gui.classroom.error.networkUnreachable',
            },
            { host: err.endpointHost || '' },
        );
    }

    // The storage (S3) refused the upload (#4366): its English 「Upload failed: 503」 must not reach
    // the screen. A student submitting is told to submit again and to keep the project meanwhile.
    if (err.isUploadError) {
        log.warn('[classroom] upload failed', { status: err.uploadStatus });
        // The phone screen has no [Save to your computer]: its [File] has [Save As...], which saves
        // a project that is not on Google Drive to the device (#4630).
        if (context === 'submit' && narrowScreen) {
            return intl.formatMessage({
                defaultMessage:
                    'Could not send your project. Wait a moment and submit it again. If it does not get ' +
                    'better, keep your project with [File] → [Save As...], and tell your teacher.',
                description:
                    'Error when uploading the submitted project failed on the phone screen; [File] → [Save As...] are the menu names of the phone screen',
                id: 'gui.classroom.error.uploadFailedSubmitMobile',
            });
        }
        if (context === 'submit') {
            return intl.formatMessage({
                defaultMessage:
                    'Could not send your project. Wait a moment and submit it again. If it does not get ' +
                    'better, keep your project with [File] → [Save to your computer], and tell your teacher.',
                description:
                    'Error when uploading the submitted project failed; [File] → [Save to your computer] are the menu names',
                id: 'gui.classroom.error.uploadFailedSubmit',
            });
        }
        return intl.formatMessage({
            defaultMessage: 'Could not upload the file. Please wait a moment and try again.',
            description: 'Error when uploading a file of class management to the storage failed',
            id: 'gui.classroom.error.uploadFailed',
        });
    }

    // Google sign-in failures (the token client's callback or error_callback,
    // #3458). Use the same messages as Google Drive instead of the raw
    // "Google Classroom authentication failed: popup_closed"; closing the popup
    // or not allowing access is the teacher's own choice, so show nothing.
    // A refused second consent is wrapped as googlePermissionDenied (the code
    // is only in `cause`), so it stays "the permission was not granted".
    const authMessage = googleAuthErrorMessage(intl, err);
    if (authMessage !== null) return authMessage;

    // Google Classroom proxy failures. Checked before the generic HTTP branches
    // because their statuses overlap (a 401 here is an expired *Google* token,
    // not an expired classroom session) and because the raw server message
    // ("Google Classroom API error") is useless to a teacher (issue #1175).
    const googleMessage = translateGoogleClassroomError(intl, err);
    if (googleMessage) return googleMessage;

    // An archived assignment also answers 404 on lookup: say it has ended
    // instead of「the join code was not found」(#1924 M1). What to do next
    // depends on the scene (#1963): joining asks for the current code,
    // submitting says how to keep the work, the rest only says it has ended.
    if (msg.includes('no longer active')) {
        if (context === 'join') {
            return intl.formatMessage({
                defaultMessage:
                    'This assignment has ended. Ask your teacher for the join code of the current assignment.',
                description: 'Error when the join code belongs to an archived assignment',
                id: 'gui.classroom.error.classroomInactiveJoin',
            });
        }
        if (context === 'submit' && narrowScreen) {
            return intl.formatMessage({
                defaultMessage:
                    'This assignment has ended, so you cannot submit. Keep your project with ' +
                    '[File] → [Save As...], and tell your teacher.',
                description:
                    'Error when submitting to an archived assignment on the phone screen; [File] → [Save As...] are the menu names of the phone screen',
                id: 'gui.classroom.error.classroomInactiveSubmitMobile',
            });
        }
        if (context === 'submit') {
            return intl.formatMessage({
                defaultMessage:
                    'This assignment has ended, so you cannot submit. Keep your project with ' +
                    '[File] → [Save to your computer], and tell your teacher.',
                description:
                    'Error when submitting to an archived assignment; [File] → [Save to your computer] are the menu names',
                id: 'gui.classroom.error.classroomInactiveSubmit',
            });
        }
        return intl.formatMessage({
            defaultMessage: 'This assignment has ended.',
            description: 'Error when classroom is archived',
            id: 'gui.classroom.error.classroomInactive',
        });
    }
    // The server checks the join code before looking it up and answers 400 in
    // English (`validateJoinCode`), e.g. for a `?classcode=` URL of 7 letters
    // (#4327). Only for joining: the same check guards the teacher's passcode.
    if (context === 'join' && /^Join code must be \d+ characters$/.test(msg)) {
        return intl.formatMessage({
            defaultMessage:
                'A join code has 6 characters. Check it against the code your teacher shows, and enter it again.',
            description: 'Error when the join code a student used does not have 6 characters',
            id: 'gui.classroom.error.joinCodeLength',
        });
    }
    if (context === 'join' && msg === 'Join code contains invalid characters') {
        return intl.formatMessage({
            defaultMessage:
                'This join code has a character that cannot be used. Check it letter by letter against the code ' +
                'your teacher shows, and enter it again.',
            description: 'Error when the join code a student used has a character that join codes do not use',
            id: 'gui.classroom.error.joinCodeInvalidChars',
        });
    }
    if (context === 'join' && (status === 404 || msg.includes('Invalid join code'))) {
        return intl.formatMessage({
            // Say what happened and what to do (#1924 C12, #1963): no assignment has
            // this code, so check it against the one the teacher shows and enter it again.
            defaultMessage:
                'No assignment has this join code. Check it letter by letter against the code your ' +
                'teacher shows, and enter it again.',
            description: 'Error when join code is invalid',
            id: 'gui.classroom.error.invalidJoinCode',
        });
    }
    if (context === 'seat' && (status === 409 || msg.includes('already taken'))) {
        return intl.formatMessage({
            defaultMessage: 'This seat is already taken. Please choose a different seat.',
            description: 'Error when seat is already taken',
            id: 'gui.classroom.error.seatTaken',
        });
    }
    if (context === 'session' || msg.includes('Invalid or expired session') || status === 401) {
        return intl.formatMessage({
            defaultMessage: 'Your session has expired. Please rejoin the classroom.',
            description: 'Error when session token is invalid',
            id: 'gui.classroom.error.sessionExpired',
        });
    }
    // The server answers in English; show the known sentences in the user's
    // language (unknown ones stay as they are).
    // Every 5xx sentence of the classroom API has a translation, so an unknown one came from a
    // gateway or proxy in front of it (「Service temporarily unavailable, upstream timeout」).
    // Show the general sentence of a server problem instead of the English one, which would stick
    // to the localized text around it (#4197). The original stays in the console.
    if (msg && !matchServerError(msg) && typeof status === 'number' && status >= 500 && status < 600) {
        log.warn('[classroom] server error without a translation', { status, message: msg });
        return intl.formatMessage(serverErrorMessages.internalError);
    }
    return (
        (msg && localizeServerError(intl, msg)) ||
        intl.formatMessage({
            defaultMessage: 'An unexpected error occurred. Please try again.',
            description: 'Generic error message',
            id: 'gui.classroom.error.generic',
        })
    );
};

/**
 * {@link translateError} for the student screens (#4366): a network failure tells the student what
 * to do next instead of naming the host and the firewall, which only the teacher can check.
 * @param {object} intl - react-intl intl object
 * @param {Error} err - Error from API call
 * @param {string} context - Error context ('join', 'seat', 'session', 'submit', 'general')
 * @param {object} [options] - See {@link translateError} (`narrowScreen`)
 * @returns {string} Localized error message
 */
const translateStudentError = (intl, err, context = 'general', options = {}) =>
    translateError(intl, err, context, 'student', options);

/**
 * Title of the error shown when a student could not join (the join code was
 * not found, or the class could not be looked up). Says what failed instead
 * of「エラーが発生しました」(#1924 C12).
 * @param {object} intl - react-intl intl object
 * @returns {string} Localized title
 */
const joinErrorTitle = (intl) =>
    intl.formatMessage({
        defaultMessage: 'Could not join',
        description: 'Title of the error shown when a student could not join an assignment',
        id: 'gui.classroom.error.joinTitle',
    });

/**
 * Title of the error shown when a joined student could not switch to another
 * seat (「出席番号がちがう」): they are still joined, so not「参加できませんでした」
 * (#1924 Q1).
 * @param {object} intl - react-intl intl object
 * @returns {string} Localized title
 */
const switchSeatErrorTitle = (intl) =>
    intl.formatMessage({
        defaultMessage: 'Could not switch seats',
        description: 'Title of the error shown when a joined student could not switch to another seat',
        id: 'gui.classroom.error.switchSeatTitle',
    });

/**
 * Error shown when a `?classcode=` URL could not be looked up (the server was not reached or could
 * not answer) and the student stays in the assignment they are in (#3936, #4145). Says first that
 * the student stays and that the URL's assignment was not opened, then the reason (#4197): the
 * reason is the longer part, and the student must not think they are in the URL's assignment now.
 * @param {object} intl - react-intl intl object
 * @param {string} reason - The translated error of the lookup
 * @param {?string} assignmentName - The name of the assignment the student is in (null if not known)
 * @returns {string} Localized message
 */
const urlJoinKeptError = (intl, reason, assignmentName) =>
    assignmentName
        ? intl.formatMessage(
              {
                  defaultMessage:
                      'You are still in the current assignment ({assignmentName}). The assignment of the link could not be opened. {reason}',
                  description:
                      'Error shown on the welcome back screen when the join code of the opened link could not be looked up: that the student stays in the named current assignment, then the reason',
                  id: 'gui.classroom.error.urlJoinKept',
              },
              { reason, assignmentName },
          )
        : intl.formatMessage(
              {
                  defaultMessage:
                      'You are still in the current assignment. The assignment of the link could not be opened. {reason}',
                  description:
                      'Error shown on the welcome back screen when the join code of the opened link could not be looked up and the current assignment has no name: that the student stays, then the reason',
                  id: 'gui.classroom.error.urlJoinKeptNoName',
              },
              { reason },
          );

/**
 * Error shown when 「出席番号がちがう」 cannot go back to the seat selection because the
 * assignment the student is in has no join code (the teacher removed it, #3871): says why and
 * what to do instead of doing nothing.
 * @param {object} intl - react-intl intl object
 * @returns {string} Localized message
 */
const switchSeatNoJoinCodeError = (intl) =>
    intl.formatMessage({
        defaultMessage:
            'This assignment has no join code now, so you cannot pick your seat again here. Please tell your teacher your seat number.',
        description:
            'Error shown when a joined student pressed "Wrong seat number" but the assignment has no join code to go back to the seat selection with',
        id: 'gui.classroom.error.switchSeatNoJoinCode',
    });

/**
 * If the error represents a kick (verify-session returned 410 with
 * reason='kicked'), return the kick context so the UI can navigate the
 * student back into seat selection for the same classroom. Returns null
 * otherwise.
 * @param {*} err - Value thrown from a classroom API call
 * @returns {?{joinCode: string, className: string, seatNumber: number}}
 *   Kick context, or null if the error is not a kick.
 */
const extractKickReason = (err) => {
    if (!err || typeof err !== 'object') return null;
    if (err.status !== 410) return null;
    const body = err.body;
    if (!body || body.reason !== 'kicked') return null;
    return {
        joinCode: body.joinCode || '',
        className: body.className || '',
        seatNumber: body.seatNumber || 0,
        // The teacher freed the seat for the student waiting on another device (#5374).
        seatRequest: body.cause === 'seat-request',
    };
};

/**
 * Whether a failed join-code lookup is the server's answer that the code leads to no assignment
 * (#3936): 404 (no such code, or the assignment has ended) or another 4xx such as a malformed
 * code. A failure that says nothing about the code is not: the server was not reached, a 5xx,
 * a 429 that ran out of retries or a 408. Nor is a 401 / 410: the lookup needs no session, so
 * they are the server's problem too, not an answer about the code (#4631). The `?classcode=` URL
 * flow leaves the class the student is in only on the server's answer; otherwise the leave would
 * not reach the server either and the seat would stay taken, so joining again would find the
 * student's own seat in use.
 * @param {*} err - Value thrown from `lookupClassroom`
 * @returns {boolean} True when the server rejected the join code
 */
const isJoinCodeRejectedError = (err) => {
    if (!err || typeof err !== 'object' || err.isNetworkError) return false;
    const status = err.status;
    if (typeof status !== 'number' || status < 400 || status >= 500) return false;
    return status !== 401 && status !== 408 && status !== 410 && status !== 429;
};

/**
 * Whether a failed session check means the student session is gone (#3907).
 * Only the server's answer that the token is no longer valid counts: 401 (unknown,
 * expired or taken over) and 410 (removed by the teacher). A check that could not
 * tell (the request did not reach the server or was aborted on reload, a 5xx, a
 * 429 after retries, an error in the screen's own code) keeps the session: the
 * seat stays taken on the server, so throwing the session away would make the
 * student's own seat read 「使用中」.
 * @param {*} err - Error thrown by the session check
 * @returns {boolean} True when the session must be cleared.
 */
const isSessionDeadError = (err) => !!err && typeof err === 'object' && (err.status === 401 || err.status === 410);

/**
 * The error of a join-code lookup on the student screens: the join form, a `?classcode=` URL and
 * 「出席番号がちがう」 switching seats (#4367, #4631). The lookup needs no session, so a 401 / 410
 * from it says nothing about the session: say the server had a problem instead of「the session has
 * expired」 or the server's English sentence (the server does not answer the lookup so). The other
 * failures keep the sentences of joining (an assignment that has ended, an unknown join code).
 * @param {object} intl - react-intl intl object
 * @param {*} err - Error thrown by the lookup
 * @returns {string} Localized error message
 */
const studentLookupError = (intl, err) =>
    isSessionDeadError(err)
        ? intl.formatMessage(serverErrorMessages.internalError)
        : translateStudentError(intl, err, 'join');

/**
 * Leave in the console why the student session was thrown away (#3907), so that a session
 * that disappears can be traced. Only the status and the reason: never the token.
 * @param {string} where - Which check or action answered that the session is dead
 * @param {*} err - Error the server answered with (401 / 410)
 */
const logSessionCleared = (where, err) => {
    log.warn(`[classroom] classroom session cleared: ${where}`, {
        status: err && err.status,
        reason: (err && err.body && err.body.reason) || null,
    });
};

export {
    translateError,
    translateStudentError,
    extractKickReason,
    isSessionDeadError,
    logSessionCleared,
    isJoinCodeRejectedError,
    studentLookupError,
    joinErrorTitle,
    switchSeatErrorTitle,
    switchSeatNoJoinCodeError,
    urlJoinKeptError,
};
export default translateError;
