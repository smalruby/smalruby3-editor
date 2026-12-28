/**
 * Decides today's assignment and posts it to Google Classroom (EPIC #5480 A2・A3・A14・A15).
 *
 * The stream card, 📌 on the classwork tab and the assignment screen all come here, so the result is the same:
 * the assignment is today's, its lesson date is today, and it is posted. What happened is kept per assignment
 * (`posts`), so a late answer about one assignment never changes what is shown for another.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { defineMessages } from 'react-intl';
import classroomAPI from '../lib/classroom-api.js';
import { assignmentLinkFor, googleReasonOf, isGoogleShareBlocked } from '../lib/classroom-google-share.js';
import { TODAY_POST, isPostedToGoogle, usesGoogleClassroom } from '../lib/classroom-today-post.js';
import { showAdminPolicyNotice } from '../lib/google-auth-error.js';
import translateError from './classroom-error-utils.js';
import useTeacherLogin from './use-teacher-login.js';

/** How long to wait before asking again about a post that another screen has started. */
const IN_PROGRESS_WAIT_MS = 5000;
/** Longer than the server keeps such a post as "in progress" (35 seconds), so waiting always ends with an answer. */
const IN_PROGRESS_LIMIT_MS = 45000;

const messages = defineMessages({
    network: {
        defaultMessage: 'The connection seems to have been lost. Please press the button again.',
        description: "Under the red line of today's assignment: the post did not reach the server",
        id: 'gui.classroom.todayPost.network',
    },
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const postedFields = (answer) => ({
    googleClassroomCourseWorkId: answer.courseWorkId || answer.googleClassroomCourseWorkId || null,
    googleClassroomAlternateLink: answer.alternateLink || answer.googleClassroomAlternateLink || null,
    googlePostedAt: answer.googlePostedAt || null,
});
// The answer was lost on the way: the server may have posted the assignment or not.
const isAnswerLost = (err) => !!err.isNetworkError || (err.status >= 500 && !googleReasonOf(err));

/**
 * @param {object} params - hook dependencies
 * @param {?string} params.idToken - teacher ID token
 * @param {?string} params.authProvider - 'google' | 'microsoft'
 * @param {?object} params.group - the opened class
 * @param {?object} params.googleCourseAccess - whether this teacher may post to the linked course
 * @param {Function} params.askGoogleAccess - resolves to a Google access token, or null after a logout
 * @param {Function} params.forgetGoogleAccess - drops a refused Google permission
 * @param {Function} params.handleTeacher401 - resolves to a new ID token, or null
 * @param {Function} params.patchGroup - (groupId, changes) => void
 * @param {Function} params.setClassrooms - assignment list setter
 * @param {Function} params.setSelectedClassroom - opened assignment setter
 * @param {Function} params.loadClassrooms - reads the assignment list again
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.setIsLoading - loading state setter
 * @returns {{posts: object, handleMakeToday: Function, handlePostToday: Function}} `posts`: classroomId →
 *   {status, message} (`TODAY_POST`)
 */
const useTodayAssignment = ({
    idToken,
    authProvider,
    group,
    googleCourseAccess,
    askGoogleAccess,
    forgetGoogleAccess,
    handleTeacher401,
    patchGroup,
    setClassrooms,
    setSelectedClassroom,
    loadClassrooms,
    clearError,
    showError,
    intl,
    setIsLoading,
}) => {
    const { login, isCurrentLogin } = useTeacherLogin(idToken);
    // {login, status, message} per assignment. Those of another login are never shown.
    const [entries, setEntries] = useState({});
    const posts = useMemo(
        () => Object.fromEntries(Object.entries(entries).filter(([, entry]) => entry.login === login)),
        [entries, login],
    );
    const savingRef = useRef(false);
    const postingRef = useRef(new Set());
    // The assignment decided last in each class, on this screen.
    const decidedRef = useRef({});
    // The last press that decides one in each class ({classroomId}), from before it is saved.
    const decidingRef = useRef({});

    const setEntry = useCallback(
        (session, classroomId, status, message = '') => {
            if (!isCurrentLogin(session.login)) return;
            setEntries((prev) => {
                const next = { ...prev };
                if (status) next[classroomId] = { login: session.login, status, message };
                else delete next[classroomId];
                return next;
            });
        },
        [isCurrentLogin],
    );

    const patchClassroom = useCallback(
        (session, classroomId, changes) => {
            if (!isCurrentLogin(session.login)) return;
            const patch = (c) => (c && c.classroomId === classroomId ? { ...c, ...changes } : c);
            setClassrooms((prev) => prev.map(patch));
            setSelectedClassroom(patch);
        },
        [isCurrentLogin, setClassrooms, setSelectedClassroom],
    );

    /** Call the API; when the Smalruby login has expired, renew it and call once more. */
    const callAPI = useCallback(
        async (session, call) => {
            try {
                return await call(session.idToken);
            } catch (err) {
                if (err.status !== 401 || googleReasonOf(err) || !isCurrentLogin(session.login)) throw err;
                const newToken = await handleTeacher401();
                if (!newToken) throw err;
                Object.assign(session, { idToken: newToken });
                return call(newToken);
            }
        },
        [handleTeacher401, isCurrentLogin],
    );

    // Asked for at the press itself: a browser opens the window of Google only right after one.
    const beginAccess = useCallback(
        () =>
            askGoogleAccess().then(
                (token) => ({ token }),
                (error) => ({ error }),
            ),
        [askGoogleAccess],
    );

    /** Today's assignment and the lesson date. Resolves to whether they were saved. */
    const save = useCallback(
        async (session, classroom, groupId) => {
            savingRef.current = true;
            decidingRef.current[groupId] = { classroomId: classroom.classroomId };
            clearError();
            setIsLoading(true);
            try {
                const answer = await callAPI(session, (token) =>
                    classroomAPI.makeTodayLesson(token, classroom.classroomId),
                );
                decidedRef.current[groupId] = classroom.classroomId;
                if (isCurrentLogin(session.login)) {
                    patchGroup(groupId, { todayAssignmentId: answer.todayAssignmentId });
                    patchClassroom(session, classroom.classroomId, {
                        sortDate: answer.sortDate,
                        lessonDateUndecided: answer.lessonDateUndecided,
                    });
                    if (answer.restored) {
                        const { classroomId, sortDate, lessonDateUndecided } = answer.restored;
                        patchClassroom(session, classroomId, { sortDate, lessonDateUndecided });
                    }
                }
                return true;
            } catch (err) {
                if (isCurrentLogin(session.login) && err.status !== 401) showError(translateError(intl, err));
                return false;
            } finally {
                savingRef.current = false;
                setIsLoading(false);
            }
        },
        [callAPI, clearError, intl, isCurrentLogin, patchClassroom, patchGroup, setIsLoading, showError],
    );

    /**
     * Post once, however often it has to ask. The server posts an assignment only once, so asking again is safe.
     * Resolves to the answer, or null when nobody can tell whether it was posted.
     */
    const send = useCallback(
        async (session, classroom, accessToken) => {
            const { classroomId } = classroom;
            const title = classroom.assignmentName || classroom.className;
            const link = assignmentLinkFor(classroom);
            const giveUpAt = Date.now() + IN_PROGRESS_LIMIT_MS;
            let lost = 0;
            for (;;) {
                try {
                    return await callAPI(session, (token) =>
                        classroomAPI.postGoogleAssignment(token, accessToken, classroomId, title, link),
                    );
                } catch (err) {
                    const reason = googleReasonOf(err);
                    if (reason === 'googlePostUnknown') return null;
                    if (reason === 'googlePostInProgress') {
                        if (Date.now() + IN_PROGRESS_WAIT_MS > giveUpAt) return null;
                        await wait(IN_PROGRESS_WAIT_MS);
                        continue;
                    }
                    if (!isAnswerLost(err)) throw err;
                    lost += 1;
                    let now;
                    try {
                        now = await callAPI(session, (token) => classroomAPI.getClassroom(token, classroomId));
                    } catch {
                        return null;
                    }
                    if (isPostedToGoogle(now)) return now;
                    if (lost > 1) throw err;
                }
            }
        },
        [callAPI],
    );

    const fail = useCallback(
        (session, classroomId, err) => {
            if (!isCurrentLogin(session.login)) return;
            if (err.status === 401 || err.status === 403) forgetGoogleAccess();
            let message = '';
            if (err.isNetworkError) message = intl.formatMessage(messages.network);
            else if (!showAdminPolicyNotice(err)) message = translateError(intl, err) || '';
            setEntry(session, classroomId, TODAY_POST.FAILED, message);
        },
        [forgetGoogleAccess, intl, isCurrentLogin, setEntry],
    );

    const post = useCallback(
        async (session, classroom, groupId, access) => {
            const { classroomId } = classroom;
            const { token, error } = await access;
            // Decided another one while the window of Google was open: this one is not today's any more.
            const decided = decidedRef.current[groupId];
            if (decided && decided !== classroomId) {
                setEntry(session, classroomId, null);
                return;
            }
            if (error) {
                fail(session, classroomId, error);
                return;
            }
            if (!token) return;
            try {
                const answer = await send(session, classroom, token);
                if (answer) patchClassroom(session, classroomId, postedFields(answer));
                setEntry(session, classroomId, answer ? TODAY_POST.POSTED : TODAY_POST.UNKNOWN);
            } catch (err) {
                fail(session, classroomId, err);
            }
        },
        [fail, patchClassroom, send, setEntry],
    );

    /** Run `task` unless the same assignment is being posted already. */
    const whilePosting = useCallback(
        async (session, classroomId, task) => {
            const key = `${session.login}:${classroomId}`;
            if (postingRef.current.has(key)) return;
            postingRef.current.add(key);
            setEntry(session, classroomId, TODAY_POST.POSTING);
            try {
                await task();
            } finally {
                postingRef.current.delete(key);
            }
        },
        [setEntry],
    );

    /**
     * Make the assignment today's one, and post it when it can be posted.
     * @param {object} classroom - the assignment
     * @returns {Promise<boolean>} whether it became today's assignment (the post may still be on its way)
     */
    const handleMakeToday = useCallback(
        async (classroom) => {
            if (!idToken || !group || savingRef.current) return false;
            const session = { idToken, login };
            const usesGoogle = usesGoogleClassroom(authProvider, group, classroom);
            const willPost =
                usesGoogle && !isPostedToGoogle(classroom) && !isGoogleShareBlocked(googleCourseAccess, group);
            const access = willPost ? beginAccess() : null;
            if (!(await save(session, classroom, group.groupId))) return false;
            if (willPost) {
                whilePosting(session, classroom.classroomId, () => post(session, classroom, group.groupId, access));
            } else {
                // Nothing to post: what an earlier press left (a failure, an old tab) is over.
                setEntry(session, classroom.classroomId, usesGoogle ? null : TODAY_POST.DECIDED);
            }
            return true;
        },
        [authProvider, beginAccess, googleCourseAccess, group, idToken, login, post, save, setEntry, whilePosting],
    );

    /**
     * Post today's assignment (under the red line, and［確かめる］). A tab opened long ago may show an assignment
     * that is not today's any more: read the class first, and show the new one instead of posting.
     * @param {object} classroom - today's assignment on the screen
     */
    const handlePostToday = useCallback(
        async (classroom) => {
            if (!idToken || !group || savingRef.current) return;
            const session = { idToken, login };
            const { classroomId } = classroom;
            const { groupId } = group;
            const shownId = group.todayAssignmentId || null;
            const decidingBefore = decidingRef.current[groupId];
            await whilePosting(session, classroomId, async () => {
                const access = beginAccess();
                let freshGroup;
                let freshClassroom;
                try {
                    [freshGroup, freshClassroom] = await callAPI(session, (token) =>
                        Promise.all([
                            classroomAPI
                                .listGroups(token)
                                .then((data) => (data.groups || []).find((g) => g.groupId === groupId)),
                            classroomAPI.getClassroom(token, classroomId).catch((err) => {
                                if (err.status === 404) return null;
                                throw err;
                            }),
                        ]),
                    );
                } catch (err) {
                    fail(session, classroomId, err);
                    return;
                }
                // Decided another one on this screen while reading: the answer is older than that.
                const deciding = decidingRef.current[groupId];
                if (deciding !== decidingBefore && deciding.classroomId !== classroomId) {
                    setEntry(session, classroomId, null);
                    return;
                }
                const todayId = (freshGroup && freshGroup.todayAssignmentId) || null;
                if (!freshClassroom || (todayId !== classroomId && todayId !== shownId)) {
                    setEntry(session, classroomId, null);
                    if (!isCurrentLogin(session.login)) return;
                    if (freshGroup) patchGroup(groupId, freshGroup);
                    // 📌 taken off on another screen: the same assignment may stay on the card because of its date.
                    const currentId = todayId || classroomId;
                    if (freshClassroom || currentId !== classroomId) setEntry(session, currentId, TODAY_POST.STALE);
                    await loadClassrooms();
                    return;
                }
                if (todayId === classroomId) {
                    decidedRef.current[groupId] = classroomId;
                } else if (!(await save(session, classroom, groupId))) {
                    // Shown because of its lesson date: posting it decides it first.
                    setEntry(session, classroomId, null);
                    return;
                }
                if (isPostedToGoogle(freshClassroom)) {
                    patchClassroom(session, classroomId, postedFields(freshClassroom));
                    setEntry(session, classroomId, TODAY_POST.POSTED);
                    return;
                }
                await post(session, classroom, groupId, access);
            });
        },
        [
            beginAccess,
            callAPI,
            fail,
            group,
            idToken,
            isCurrentLogin,
            loadClassrooms,
            login,
            patchClassroom,
            patchGroup,
            post,
            save,
            setEntry,
            whilePosting,
        ],
    );

    return { posts, handleMakeToday, handlePostToday };
};

export { IN_PROGRESS_LIMIT_MS, IN_PROGRESS_WAIT_MS };
export default useTodayAssignment;
