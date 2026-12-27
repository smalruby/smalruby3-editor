import { useEffect, useRef } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { submissionFromVerify } from '../lib/classroom-menu-submit.js';
import { setRubyteeEnabled, setStudentGenai, setSubmissionStatus } from '../reducers/classroom.js';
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
 * Read the class's AI settings (generative AI #1279, Rubytee #1278) and this
 * assignment's submission (#1795) again once when the page opens. They are kept with the session in localStorage, so
 * without this a teacher turning them off reached the student only when the
 * classroom modal ran verify-session, and reloading the page kept the old value.
 *
 * A session the server rejects (401 / 410) hides both; the modal tells the
 * student about the session when it is opened. Network errors keep what was saved.
 * @param {object} args - arguments.
 * @param {?string} args.role - classroom role.
 * @param {?string} args.sessionToken - the student's session at page load.
 * @param {Function} args.dispatch - redux dispatch.
 */
const useStudentClassSettingsRefresh = ({ role, sessionToken, dispatch }) => {
    // The session as of now: an answer for a session the student already left
    // or replaced (join tells the new class's settings) is dropped.
    const tokenRef = useRef(sessionToken);
    tokenRef.current = sessionToken;
    const atLoad = useRef({ role, sessionToken });

    useEffect(() => {
        const { role: loadRole, sessionToken: token } = atLoad.current;
        if (loadRole !== 'student' || !token) return;
        const answer = classroomAPI.verifySession(token);
        pageLoadCheck = { token, answer };
        answer
            .then((result) => {
                if (token !== tokenRef.current) return;
                dispatch(setStudentGenai(result.genai));
                dispatch(setRubyteeEnabled(!!(result.rubytee && result.rubytee.enabled === true)));
                // The same answer carries this assignment's submission (#1795): keep
                // the menu bar's submit button right after a reload (returned by the
                // teacher, submitted on another PC, or none).
                const submission = submissionFromVerify(result);
                if (submission) dispatch(setSubmissionStatus(submission.status, submission.submittedAt));
            })
            .catch((err) => {
                if (token !== tokenRef.current) return;
                if (isSessionDeadError(err)) {
                    dispatch(setStudentGenai(null));
                    dispatch(setRubyteeEnabled(false));
                }
            });
    }, [dispatch]);
};

export default useStudentClassSettingsRefresh;
