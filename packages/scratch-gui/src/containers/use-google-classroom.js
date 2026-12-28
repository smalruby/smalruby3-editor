/**
 * Google Classroom integration hook.
 *
 * Manages course listing and assignment posting. The import itself is in use-google-class-import.js.
 */
import { useCallback, useRef, useState } from 'react';
import { defineMessages } from 'react-intl';
import classroomAPI from '../lib/classroom-api.js';
import { GOOGLE_COURSE_ACCESS } from '../lib/classroom-google-share.js';
import { showAdminPolicyNotice } from '../lib/google-auth-error.js';
import {
    requestClassroomAccessToken,
    chooseClassroomAccountNextTime,
    clearClassroomAccessToken,
    getCachedClassroomAccessToken,
} from '../lib/google-classroom-auth.js';
import translateError from './classroom-error-utils.js';
import useTeacherLogin from './use-teacher-login.js';

// Failures while reading the classes to import. The general messages speak of posting an assignment.
const importErrorMessages = defineMessages({
    permission: {
        defaultMessage:
            'Smalruby is not allowed to see your Google Classroom. Connect again, and check every item that appears.',
        description: 'Error on the import screen when the teacher did not allow every Google Classroom permission',
        id: 'gui.classroom.googleImport.errorPermission',
    },
    expired: {
        defaultMessage: 'The Google permission has expired. Please connect again.',
        description: 'Error on the import screen when the Google permission ran out',
        id: 'gui.classroom.googleImport.errorExpired',
    },
    network: {
        defaultMessage: 'Could not connect. Check your internet connection, and press the button again.',
        description: 'Error on the import screen when the network is down',
        id: 'gui.classroom.googleImport.errorNetwork',
    },
    google: {
        defaultMessage: 'Smalruby could not read your classes of Google Classroom. Wait a moment, and connect again.',
        description: 'Error on the import screen when Google Classroom answered with another error',
        id: 'gui.classroom.googleImport.errorGoogle',
    },
});

// Why the Google side refused (`google...`, see classroom-error-utils.js), or null when it was not Google.
const googleReasonOf = (err) => {
    const reason = (err.body && err.body.reason) || err.googleReason;
    return typeof reason === 'string' && reason.startsWith('google') ? reason : null;
};

const importErrorMessageFor = (err, reason) => {
    if (err.isNetworkError || err.isScriptLoadError) return importErrorMessages.network;
    if (reason === 'googlePermissionDenied') return importErrorMessages.permission;
    if (reason === 'googleTokenExpired') return importErrorMessages.expired;
    return reason ? importErrorMessages.google : null;
};

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {object|null} params.selectedClassroom - currently selected classroom
 * @param {Function} params.setSelectedClassroom - setter for selected classroom
 * @param {Function} params.setClassrooms - setter for classrooms list
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.setIsLoading - loading state setter
 * @param {Function} params.setPhase - phase setter
 * @param {Function} params.handleTeacher401 - 401 handler; resolves to a new token, or null
 * @param {Function} params.loadGroups - reload the class list (which courses are imported)
 * @returns {object} Google Classroom state and handler functions
 */
const useGoogleClassroom = ({
    idToken,
    selectedClassroom,
    setSelectedClassroom,
    setClassrooms,
    clearError,
    showError,
    intl,
    setIsLoading,
    setPhase,
    handleTeacher401,
    loadGroups,
}) => {
    const { login, isCurrentLogin } = useTeacherLogin(idToken);
    const [googleAccessToken, setGoogleAccessToken] = useState(null);
    const [googleCourses, setGoogleCourses] = useState([]);
    // idle / loading / loaded / failed: no classes yet is not 「クラスがありません」 (EPIC #5413 P10).
    const [googleCoursesStatus, setGoogleCoursesStatus] = useState('idle');
    // Share-button verdict: {groupId, status, linkedByEmail, linkedByMe,
    // verifyFailed}. Sharing is blocked unless this says otherwise (#1184).
    const [googleCourseAccess, setGoogleCourseAccess] = useState(null);
    const [isVerifyingGoogleCourseAccess, setIsVerifyingGoogleCourseAccess] = useState(false);

    /**
     * Ask for the Google permission. One given after the teacher logged out (the window of Google was still open)
     * is forgotten at once: the next teacher must not use it.
     * @returns {Promise<?string>} the access token, or null when the teacher is not logged in any more
     */
    const askGoogleAccess = useCallback(async () => {
        const accessToken = await requestClassroomAccessToken();
        if (!isCurrentLogin(login)) {
            clearClassroomAccessToken();
            return null;
        }
        setGoogleAccessToken(accessToken);
        return accessToken;
    }, [login, isCurrentLogin]);

    /**
     * Find out whether this teacher can post to the class's linked Google
     * Classroom course, so a Google Classroom co-teacher who already granted
     * access this session gets the share button without having to ask for a
     * check (issue #1184).
     *
     * Deliberately silent: it uses a Google token the teacher already granted
     * and gives up when there is none, so the check never triggers a consent
     * popup on its own. Giving up leaves the button blocked — the teacher can
     * lift that themselves with the explicit check below.
     * @param {?object} group - the class (group) whose link to check
     * @returns {Promise<void>} resolves once the state has been updated
     */
    const handleCheckGoogleCourseAccess = useCallback(
        async (group) => {
            if (!group || !group.groupId || !group.googleClassroomCourseId) {
                setGoogleCourseAccess(null);
                return;
            }
            const unknown = {
                groupId: group.groupId,
                status: GOOGLE_COURSE_ACCESS.UNKNOWN,
                linkedByEmail: group.googleClassroomLinkedByEmail || null,
                linkedByMe: Boolean(group.googleClassroomLinkedByMe),
                verifyFailed: false,
            };
            const accessToken = googleAccessToken || getCachedClassroomAccessToken();
            if (!accessToken) {
                setGoogleCourseAccess(unknown);
                return;
            }
            try {
                const data = await classroomAPI.getGoogleCourseAccess(idToken, accessToken, group.groupId);
                if (!isCurrentLogin(login)) return;
                setGoogleCourseAccess({
                    ...unknown,
                    status: data.status || GOOGLE_COURSE_ACCESS.UNKNOWN,
                    linkedByEmail: data.linkedByEmail || group.googleClassroomLinkedByEmail || null,
                    linkedByMe: Boolean(data.linkedByMe) || unknown.linkedByMe,
                });
            } catch {
                // Nothing the teacher did has failed yet, so this must not
                // raise an error banner.
                if (isCurrentLogin(login)) setGoogleCourseAccess(unknown);
            }
        },
        [idToken, login, isCurrentLogin, googleAccessToken],
    );

    /**
     * Run the same probe at the teacher's request, asking for Google access
     * when they have none.
     *
     * This is the way out of the default block for a teacher who really is a
     * Google Classroom co-teacher of the linked course: they press "check",
     * grant access once, and sharing opens up. Dismissing consent or being
     * refused by Google is not an error the teacher needs a banner for — it is
     * simply the block standing, so the reason is reported in place (#1184).
     * @param {?object} group - the class (group) whose link to check
     * @returns {Promise<void>} resolves once the state has been updated
     */
    const handleVerifyGoogleCourseAccess = useCallback(
        async (group) => {
            if (!group || !group.groupId || !group.googleClassroomCourseId) return;
            const base = {
                groupId: group.groupId,
                linkedByEmail: group.googleClassroomLinkedByEmail || null,
                linkedByMe: Boolean(group.googleClassroomLinkedByMe),
            };
            setIsVerifyingGoogleCourseAccess(true);
            try {
                const accessToken = googleAccessToken || getCachedClassroomAccessToken() || (await askGoogleAccess());
                if (!accessToken) return;
                const data = await classroomAPI.getGoogleCourseAccess(idToken, accessToken, group.groupId);
                if (!isCurrentLogin(login)) return;
                const status = data.status || GOOGLE_COURSE_ACCESS.UNKNOWN;
                setGoogleCourseAccess({
                    ...base,
                    status,
                    linkedByEmail: data.linkedByEmail || base.linkedByEmail,
                    linkedByMe: Boolean(data.linkedByMe) || base.linkedByMe,
                    verifyFailed: status !== GOOGLE_COURSE_ACCESS.TEACHER,
                });
            } catch (err) {
                if (!isCurrentLogin(login)) return;
                // The teacher cannot lift this one alone: say whom to ask (#3494).
                showAdminPolicyNotice(err);
                // A refused or expired token is useless for the next attempt,
                // so drop it and let a retry re-run consent (#1175).
                if (err && (err.status === 401 || err.status === 403)) {
                    clearClassroomAccessToken();
                    setGoogleAccessToken(null);
                }
                setGoogleCourseAccess({
                    ...base,
                    status: GOOGLE_COURSE_ACCESS.UNKNOWN,
                    verifyFailed: true,
                });
            } finally {
                setIsVerifyingGoogleCourseAccess(false);
            }
        },
        [idToken, login, isCurrentLogin, googleAccessToken],
    );

    /**
     * Show the error of a failed Google Classroom action. Nothing is shown when
     * the teacher closed the Google sign-in popup or did not allow access
     * (translateError gives '' for those, #3458). When the school's
     * administrator blocked the sign-in, the notice for teachers opens (#3494).
     * @param {Error} err - Error from the Google sign-in or a classroom API call
     */
    const showTranslatedError = useCallback(
        (err) => {
            if (showAdminPolicyNotice(err)) return;
            const message = translateError(intl, err);
            if (message) showError(message);
        },
        [intl, showError],
    );

    /** Forget the Google permission and the classes read with it: they are not those of the next teacher. */
    const resetGoogle = useCallback(() => {
        clearClassroomAccessToken();
        setGoogleAccessToken(null);
        setGoogleCourses([]);
        setGoogleCoursesStatus('idle');
    }, []);

    const handleShowGoogleCourses = useCallback(() => {
        clearError();
        setGoogleCourses([]);
        setGoogleCoursesStatus('idle');
        setPhase('teacher-google-courses');
    }, [clearError, setPhase]);

    // The reading asked for last: the answer of one before it (maybe of another account) is thrown away.
    const readingRef = useRef(null);
    /**
     * Read the classes to import. Every failure leaves a way to go on (EPIC #5413 P10).
     * @param {object} [options] - options
     * @param {boolean} [options.another] - let the teacher choose another Google account first (#5453)
     */
    const readGoogleCourses = useCallback(
        async ({ another = false } = {}) => {
            const reading = {};
            readingRef.current = reading;
            const isCurrent = () => readingRef.current === reading && isCurrentLogin(login);
            clearError();
            setIsLoading(true);
            setGoogleCoursesStatus('loading');
            if (another) {
                chooseClassroomAccountNextTime();
                setGoogleAccessToken(null);
            }
            let accessToken = null;
            try {
                accessToken = await askGoogleAccess();
                if (!accessToken || !isCurrent()) return;
                let data;
                let renewed = false;
                try {
                    data = await classroomAPI.listGoogleCourses(idToken, accessToken);
                } catch (err) {
                    // A 401 without a Google reason is the Smalruby login, not the Google permission.
                    if (err.status !== 401 || googleReasonOf(err)) throw err;
                    const newToken = await handleTeacher401();
                    if (!newToken) {
                        if (isCurrent()) setGoogleCoursesStatus('failed');
                        return;
                    }
                    renewed = true;
                    data = await classroomAPI.listGoogleCourses(newToken, accessToken);
                }
                if (!isCurrent()) return;
                const courses = data.courses || [];
                setGoogleCourses(courses);
                // No class: this may be the wrong account (a personal one). [Connect again] lets the teacher choose (#5444).
                if (courses.length === 0) {
                    chooseClassroomAccountNextTime();
                    setGoogleAccessToken(null);
                }
                setGoogleCoursesStatus('loaded');
                // Which ones are imported already may have changed (another tab, a lost answer). A renewed login
                // reads them by itself, and this loadGroups still has the old one.
                if (!renewed) loadGroups();
            } catch (err) {
                if (!isCurrent()) return;
                const reason = googleReasonOf(err);
                // The window was closed or did not open, so no other account was chosen: back to the classes before.
                setGoogleCoursesStatus(another && !accessToken && !reason ? 'loaded' : 'failed');
                if (reason && (err.status === 401 || err.status === 403)) {
                    clearClassroomAccessToken();
                    setGoogleAccessToken(null);
                    // The unchecked boxes were asked for before this. Google refused the account itself (for example,
                    // Google Classroom is turned off for it), so connecting with it again would fail the same way (#5444).
                    if (err.status === 403) chooseClassroomAccountNextTime();
                }
                const known = importErrorMessageFor(err, reason);
                if (known) showError(intl.formatMessage(known));
                else showTranslatedError(err);
            } finally {
                if (readingRef.current === reading) setIsLoading(false);
            }
        },
        [
            idToken,
            login,
            isCurrentLogin,
            askGoogleAccess,
            clearError,
            handleTeacher401,
            intl,
            loadGroups,
            showError,
            showTranslatedError,
            setIsLoading,
        ],
    );

    const handleLoadGoogleCourses = useCallback(() => readGoogleCourses(), [readGoogleCourses]);
    const handleChooseGoogleAccount = useCallback(() => readGoogleCourses({ another: true }), [readGoogleCourses]);

    const handlePostAssignment = useCallback(
        async (title, description) => {
            if (!selectedClassroom) return;
            clearError();
            setIsLoading(true);
            try {
                const accessToken = googleAccessToken || (await askGoogleAccess());
                if (!accessToken) return;
                const link = `${window.location.origin}${window.location.pathname}?classcode=${selectedClassroom.joinCode.toLowerCase()}`;
                const result = await classroomAPI.postGoogleAssignment(
                    idToken,
                    accessToken,
                    selectedClassroom.classroomId,
                    title,
                    link,
                    description,
                );
                if (result.alternateLink) {
                    setSelectedClassroom((prev) => ({
                        ...prev,
                        googleClassroomAlternateLink: result.alternateLink,
                    }));
                    setClassrooms((prev) =>
                        prev.map((c) =>
                            c.classroomId === selectedClassroom.classroomId
                                ? {
                                      ...c,
                                      googleClassroomAlternateLink: result.alternateLink,
                                  }
                                : c,
                        ),
                    );
                }
                return result;
            } catch (err) {
                if (!isCurrentLogin(login)) throw err;
                // 401 = the Google token expired; 403 = Google refused (most
                // often a scope the teacher did not grant). Either way the
                // cached token is useless, so drop it and let the next attempt
                // re-run consent instead of replaying the same failure (#1175).
                if (err.status === 401 || err.status === 403) {
                    clearClassroomAccessToken();
                    setGoogleAccessToken(null);
                }
                showTranslatedError(err);
                throw err;
            } finally {
                setIsLoading(false);
            }
        },
        [
            idToken,
            login,
            isCurrentLogin,
            askGoogleAccess,
            googleAccessToken,
            selectedClassroom,
            setSelectedClassroom,
            setClassrooms,
            clearError,
            showTranslatedError,
            setIsLoading,
        ],
    );

    // A new screen does not keep the error of the assignment detail (#3239).
    const handleShowPostAssignment = useCallback(() => {
        clearError();
        setPhase('teacher-post-assignment');
    }, [clearError, setPhase]);

    const handleBackToDetail = useCallback(() => {
        clearError();
        setPhase('teacher-class-detail');
    }, [clearError, setPhase]);

    return {
        googleCourses,
        googleCourseAccess,
        isVerifyingGoogleCourseAccess,
        handleCheckGoogleCourseAccess,
        handleVerifyGoogleCourseAccess,
        googleCoursesStatus,
        resetGoogle,
        handleShowGoogleCourses,
        handleLoadGoogleCourses,
        handleChooseGoogleAccount,
        handlePostAssignment,
        handleShowPostAssignment,
        handleBackToDetail,
    };
};

export default useGoogleClassroom;
