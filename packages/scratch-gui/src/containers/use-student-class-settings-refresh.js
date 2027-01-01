import { useCallback, useEffect, useRef } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { submissionFromVerify } from '../lib/classroom-menu-submit.js';
import { lessonDayKey } from '../lib/classroom-presence.js';
import {
    CLASSROOM_SESSION_STORAGE_KEY,
    setPlayShareEnabled,
    setRubyteeEnabled,
    setStudentGenai,
    setSubmissionStatus,
} from '../reducers/classroom.js';
import { isSessionDeadError } from './classroom-error-utils.js';

// The check sent when the page opened ({token, answer}), for the one other reader below.
let pageLoadCheck = null;

/**
 * Take the answer of the session check sent when the page opened, so that the automatic welcome back
 * screen (#4531) does not send the same request again. Taken once.
 * @param {string} token - the student's session
 * @returns {?Promise<object>} the verify-session answer (null when it was not sent for this session)
 */
export const takePageLoadSessionCheck = (token) => {
    const held = pageLoadCheck;
    pageLoadCheck = null;
    return held && held.token === token ? held.answer : null;
};

/**
 * Whether the browser still holds this session. Another tab may have left the class or joined as
 * another student since: applying an answer saves this tab's whole session, which would bring the
 * previous student back on a shared PC.
 * @param {string} token - the session of this tab
 * @returns {boolean} true when the saved session is this one (or the storage cannot be read, nor written)
 */
const isSavedSession = (token) => {
    let raw;
    try {
        raw = window.localStorage.getItem(CLASSROOM_SESSION_STORAGE_KEY);
    } catch {
        return true;
    }
    try {
        return JSON.parse(raw)?.sessionToken === token;
    } catch {
        return false;
    }
};

/**
 * Read the class's settings (generative AI #1279, Rubytee #1278, showing works on a phone #5707) and this
 * assignment's submission (#1795) again once when the page opens. They are kept with the session in localStorage, so
 * without this a teacher turning them off reached the student only when the
 * classroom modal ran verify-session, and reloading the page kept the old value.
 *
 * The same check is sent once when the page is shown again on another day (#5557): verify-session renews
 * `lastActiveAt`, so a student who goes on with the page left open since last week counts as entered that day
 * (`isEnteredToday`). Never on the same day, and there is no timer.
 *
 * A session the server rejects (401 / 410) hides them; the modal tells the
 * student about the session when it is opened. Network errors keep what was saved.
 * @param {object} args - arguments.
 * @param {?string} args.role - classroom role.
 * @param {?string} args.sessionToken - the student's session (the one at page load is checked at once).
 * @param {?string} [args.lastSubmittedAt] - when the student last submitted, to notice a submission made meanwhile.
 * @param {Function} args.dispatch - redux dispatch.
 */
const useStudentClassSettingsRefresh = ({ role, sessionToken, lastSubmittedAt, dispatch }) => {
    // The session as of now: an answer for a session the student already left
    // or replaced (join tells the new class's settings) is dropped.
    const tokenRef = useRef(sessionToken);
    tokenRef.current = sessionToken;
    const submittedAtRef = useRef(lastSubmittedAt);
    submittedAtRef.current = lastSubmittedAt;
    const atLoad = useRef({ role, sessionToken });
    // The day the session was last known to the server: opening the page, joining, or the check below.
    const checkedDay = useRef(null);

    useEffect(() => {
        checkedDay.current = lessonDayKey(Date.now());
    }, [sessionToken]);

    // Send the check and apply its answer. `isCurrent` tells whether the answer is still for this student.
    const check = useCallback(
        (token, isCurrent) => {
            const submittedAt = submittedAtRef.current;
            const answer = classroomAPI.verifySession(token);
            const applied = answer
                .then((result) => {
                    if (!isCurrent()) return;
                    dispatch(setStudentGenai(result.genai));
                    dispatch(setRubyteeEnabled(!!(result.rubytee && result.rubytee.enabled === true)));
                    dispatch(setPlayShareEnabled(result.playShare?.enabled));
                    // The same answer carries this assignment's submission (#1795): keep
                    // the menu bar's submit button right after a reload (returned by the
                    // teacher, submitted on another PC, or none). Not when the student submitted
                    // while waiting: the answer is older than that.
                    const submission = submissionFromVerify(result);
                    if (submission && submittedAt === submittedAtRef.current) {
                        dispatch(setSubmissionStatus(submission.status, submission.submittedAt));
                    }
                })
                .catch((err) => {
                    if (!isCurrent()) return;
                    if (!isSessionDeadError(err)) throw err;
                    dispatch(setStudentGenai(null));
                    dispatch(setRubyteeEnabled(false));
                    dispatch(setPlayShareEnabled(false));
                });
            return { answer, applied };
        },
        [dispatch],
    );

    useEffect(() => {
        const { role: loadRole, sessionToken: token } = atLoad.current;
        if (loadRole !== 'student' || !token) return;
        const { answer, applied } = check(token, () => token === tokenRef.current);
        pageLoadCheck = { token, answer };
        applied.catch(() => {}); // Keep what was saved.
    }, [check]);

    useEffect(() => {
        if (role !== 'student' || !sessionToken) return () => {};
        let active = true;
        let pending = false;
        // Shown again or back online while a request is on its way: if it fails, nothing else would send it again.
        let calledWhilePending = false;
        const isCurrent = () => active && isSavedSession(sessionToken);
        const handleReturn = () => {
            if (document.visibilityState === 'hidden') return;
            if (pending) {
                calledWhilePending = true;
                return;
            }
            const today = lessonDayKey(Date.now());
            const previousDay = checkedDay.current;
            if (previousDay === today || !isSavedSession(sessionToken)) return;
            checkedDay.current = today;
            pending = true;
            calledWhilePending = false;
            check(sessionToken, isCurrent).applied.then(
                () => {
                    pending = false;
                },
                () => {
                    pending = false;
                    if (!active) return;
                    // Not reached: the day is still to be checked, on the next return or when the network is back.
                    checkedDay.current = previousDay;
                    if (calledWhilePending) handleReturn();
                },
            );
        };
        document.addEventListener('visibilitychange', handleReturn);
        // A device that just woke up shows the page before its network is back.
        window.addEventListener('online', handleReturn);
        return () => {
            active = false;
            document.removeEventListener('visibilitychange', handleReturn);
            window.removeEventListener('online', handleReturn);
        };
    }, [role, sessionToken, check]);
};

export default useStudentClassSettingsRefresh;
