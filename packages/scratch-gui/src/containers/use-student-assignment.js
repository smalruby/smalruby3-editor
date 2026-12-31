/**
 * Student assignment hook.
 *
 * Fetches the assignment content of the joined classroom and offers where
 * to start: the starter project, and the seat's submissions to continue
 * from (#1201) — this assignment's or the previous assignment's of the same
 * class. Joining never loads a project by itself; the student's choice does
 * (an automatic load plus the same choice on screen made students unsure
 * what to press and loaded the project twice). Nothing clobbers work silently: when the open
 * project has unsaved changes the student is asked first (`replaceQuestion`, shown
 * inside the class modal by student-replace-confirm.jsx). A loaded project
 * that uses mesh asks for the mesh connection modal (#1251).
 *
 * A lesson assignment (EPIC #1592 / #1599) is told by the assignment
 * response (`lesson`), so the assignment is always fetched right after
 * joining (join / verify-session only tell `hasAssignment`, which is false
 * for a lesson-only assignment). The lesson goes to Redux
 * (classroom.studentLesson) for the lessons library, the class screen and
 * the menu-bar mark. A lesson assignment starts in the lessons library
 * (「はじめる」); its starter and submissions go under 「ほかの始め方」.
 *
 * The way to start is decided as one main button (#1793, decideStartMethod):
 * this assignment's submission → last time's → the starter → as it is.
 *
 * During the control course (normal mode only), a Studuino mode project asks
 * to end the lesson before it is loaded, like loading from a file (#3123,
 * lib/studuino-load-guard.js). Cancelling leaves the project and the lesson.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages } from 'react-intl';
import { useDispatch, useSelector } from 'react-redux';
import classroomAPI from '../lib/classroom-api.js';
import { decideStartMethod, normalizeContinueOptions } from '../lib/classroom-continue-options.js';
import { readMeshState, shouldPromptMeshConnect } from '../lib/classroom-mesh-connect.js';
import { workMarkOf } from '../lib/classroom-open-work.js';
import { markLoadedProjectUnchanged } from '../lib/classroom-unsent-changes.js';
import { submissionKey } from '../lib/classroom-welcome-back.js';
import { normalizeAssignmentLesson } from '../lib/lessons/assignment-progress.js';
import { loadProjectWithChecks, meshV1MigrationAlert } from '../lib/project-loader-utils.js';
import { enterStuduinoGuard } from '../lib/studuino-lesson-guard';
import { askStuduinoLoad, confirmStuduinoProjectLoad } from '../lib/studuino-load-guard';
import {
    clearMeshConnectRequest,
    markStudentProjectLoaded,
    requestMeshConnect,
    setStudentLesson,
    setStudentPeerView,
    setStudentWork,
    setSubmissionStatus,
} from '../reducers/classroom.js';
import { translateStudentError } from './classroom-error-utils.js';

const NO_START_METHOD = { main: 'keep', others: [] };

const messages = defineMessages({
    starterLoadFailed: {
        defaultMessage: 'Failed to open the starter project',
        description: 'Error when downloading/loading the starter project fails',
        id: 'gui.classroom.studentAssignment.starterLoadFailed',
    },
    submissionLoadFailed: {
        defaultMessage: 'Failed to open the submitted project',
        description: 'Error when downloading/loading a submitted project to continue from fails',
        id: 'gui.classroom.continueChoice.loadFailed',
    },
    submissionGone: {
        defaultMessage: 'That submitted project is no longer available',
        description: 'Error when the chosen submitted project has expired or was removed',
        id: 'gui.classroom.continueChoice.gone',
    },
});

/**
 * @param {object} params - hook dependencies
 * @param {object} params.classroomState - Redux classroom state (session)
 * @param {object} params.vm - Scratch VM instance
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {Function} params.setIsLoading - loading state setter
 * @param {Function} params.setPhase - phase setter
 * @param {string} [params.phase] - current UI phase (a waiting question is dropped when it changes)
 * @param {Function} [params.onStarted] - called once a project chosen in the
 *     choice row has loaded: the choice starts the work (closes the modal)
 * @param {Function} [params.onProjectLoaded] - called with the name the student wrote for the loaded project (null when
 *     there is none) and the name of the open assignment (EPIC #5545)
 * @returns {object} student assignment state and handlers
 */
const useStudentAssignment = ({
    classroomState,
    vm,
    intl,
    clearError,
    showError,
    setIsLoading,
    setPhase,
    phase,
    onStarted,
    onProjectLoaded,
}) => {
    const projectChanged = useSelector((state) => state.scratchGui.projectChanged);
    // The course that must not overlap the Studuino mode (#3123). A string, so lesson changes do not re-render
    const studuinoLessonCourseId = useSelector(
        (state) => (enterStuduinoGuard(state.scratchGui.lessonMode) || {}).courseId || null,
    );
    const dispatch = useDispatch();
    // The assignment response carries the peer view setting (#1210); keep it
    // so the status view can hide / lock "みんなの作品を見る" without a request.
    // The same response carries the lesson (#1599); a failed fetch (no data)
    // keeps the lesson known so far.
    const rememberPeerView = useCallback(
        (data) => {
            if (data && typeof data.peerView === 'string') dispatch(setStudentPeerView(data.peerView));
            if (data && 'lesson' in data) dispatch(setStudentLesson(data.lesson));
        },
        [dispatch],
    );

    // The session token as of now (stale answers are dropped, like classroom-modal.jsx).
    const sessionTokenRef = useRef(classroomState.sessionToken);
    sessionTokenRef.current = classroomState.sessionToken;

    const [assignment, setAssignment] = useState(null);
    const [assignmentPageIndex, setAssignmentPageIndex] = useState(0);
    // Whether the joined classroom carries assignment content. Comes from the
    // join / verify-session responses so the status view can offer the
    // "View Assignment" button without an extra request.
    const [hasAssignment, setHasAssignment] = useState(false);
    // Whether the assignment has a starter project: the welcome back screen
    // offers it under 「作品を読み込み直す」 (#1794). Learned from the assignment
    // responses already fetched (join / status view), no extra request.
    const [hasStarter, setHasStarter] = useState(false);

    // Submissions to continue from ({current, previous}) or null when there
    // are none, and which choice was last loaded ('starter' | 'previous' |
    // 'current') so the choice row can mark it.
    const [continueOptions, setContinueOptions] = useState(null);
    const [loadedChoice, setLoadedChoice] = useState(null);
    // How to start right after joining (decideStartMethod, #1793): the main
    // button and the other ways under 「ほかの始め方」. 'lesson' opens the
    // lessons library (#1599).
    const [startMethod, setStartMethod] = useState(NO_START_METHOD);
    // The student moved here from another assignment of the class after confirming that the
    // open work is closed (EPIC #2704): the replace confirmation is not shown twice.
    const overwriteConfirmedRef = useRef(false);
    // What the student asked to open while the open project has unsaved changes
    // ('starter' | 'previous' | 'current'), or null. Nothing is requested until the answer, so
    // the download URL is still fresh when the loading starts.
    const [replaceQuestion, setReplaceQuestion] = useState(null);
    // The screen keeps moving while the question waits: another screen, page, assignment or
    // session makes it stale, so it is dropped rather than answered for the wrong assignment.
    useEffect(() => {
        setReplaceQuestion(null);
    }, [phase, assignmentPageIndex, classroomState.sessionToken, classroomState.classroomId]);

    /**
     * Whether to ask before replacing the open project (never clobbers silently). Moving to
     * another assignment of the class already asked about the unsent work (EPIC #2704): only
     * the first load after the move does not ask again.
     * @returns {boolean} true when the student must be asked
     */
    const needsReplaceQuestion = useCallback(() => {
        const alreadyConfirmed = overwriteConfirmedRef.current;
        overwriteConfirmedRef.current = false;
        return projectChanged && !alreadyConfirmed;
    }, [projectChanged]);

    /**
     * Download an sb3 and load it into the VM (the replacing is already confirmed). Once loaded,
     * asks for the mesh connection modal when the project uses mesh (#1251);
     * a load without mesh drops an earlier request that is still waiting.
     * @param {string} url - presigned download URL
     * @param {string} source - which choice is loaded ('starter' | 'previous' | 'current')
     * @param {?object} [submission] - the submission loaded (this assignment's is remembered
     *   in this tab so the welcome back screen does not offer it again, #1825)
     * @param {object} [session] - the assignment open now ({classroomId, assignmentName})
     * @returns {Promise<boolean>} true when the project was loaded (false when the student kept the lesson)
     */
    const loadProjectFromUrl = useCallback(
        async (url, source, submission = null, session = {}) => {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Project download failed: ${response.status}`);
            }
            const projectData = await response.arrayBuffer();
            const load = await confirmStuduinoProjectLoad({
                courseId: studuinoLessonCourseId,
                readProjectData: () => projectData,
                ask: (guard) => askStuduinoLoad(dispatch, guard),
            });
            if (!load) return false;
            await loadProjectWithChecks(vm, (hasMeshV1) => dispatch(meshV1MigrationAlert(hasMeshV1)), projectData);
            // Only loaded, nothing changed yet: moving to another assignment must not ask (#5301).
            markLoadedProjectUnchanged(vm, dispatch);
            // Not something the student made for this assignment yet (EPIC #5514); its own submission is known as such.
            dispatch(
                setStudentWork({
                    mark: workMarkOf(vm),
                    ...(source === 'current' && submission
                        ? { classroomId: session.classroomId, submittedAt: submission.submittedAt }
                        : {}),
                }),
            );
            if (onProjectLoaded) {
                // A name that is not marked as written is the name of an assignment: it is not carried on.
                const written = submission && submission.projectNameWritten === true;
                onProjectLoaded(written ? submission.projectName : null, session.assignmentName || null);
            }
            dispatch(markStudentProjectLoaded(source === 'current' ? submissionKey(submission) : null));
            const prompt = shouldPromptMeshConnect({ source, ...readMeshState(vm) });
            dispatch(prompt ? requestMeshConnect() : clearMeshConnectRequest());
            return true;
        },
        [studuinoLessonCourseId, vm, dispatch, onProjectLoaded],
    );

    /**
     * Load the assignment's starter project.
     * @param {object} assignmentData - assignment content with starterUrl
     * @returns {Promise<boolean>} true when the starter was loaded
     */
    const loadStarter = useCallback(
        async (assignmentData) => {
            if (!assignmentData?.starterUrl) return false;
            const loaded = await loadProjectFromUrl(assignmentData.starterUrl, 'starter', null, classroomState);
            if (loaded) setLoadedChoice('starter');
            return loaded;
        },
        [loadProjectFromUrl, classroomState],
    );

    /**
     * Fetch the submissions to continue from. Best-effort: a failure means
     * "nothing to offer" so the join / status view keeps working.
     * @param {string} sessionToken - student session token
     * @param {string} classroomId - joined classroom ID
     * @param {?object} [known] - the answer already read (#4531): not asked again
     * @returns {Promise<?object>} normalized options (null when none). The
     *   old `startFromPrevious` setting in the answer is not read (#1825).
     */
    const fetchContinueOptions = useCallback(async (sessionToken, classroomId, known = null) => {
        try {
            const data = known || (await classroomAPI.getContinuableSubmissions(sessionToken, classroomId));
            const options = normalizeContinueOptions(data);
            setContinueOptions(options);
            return options;
        } catch {
            // Could not check: offer nothing rather than an old answer (#1825).
            setContinueOptions(null);
            return null;
        }
    }, []);

    /**
     * Called right after a successful join: fetch the assignment content (when
     * the classroom has one) and the submissions to continue from, decide the
     * way to start (decideStartMethod) and return the phase the container
     * should switch to ('student-assignment' when there are pages to read,
     * null to fall back to the joined confirmation). Nothing is loaded here.
     * Failures fall back gracefully — joining must never be blocked by
     * assignment delivery problems.
     * @param {string} sessionToken - fresh session token from the join
     * @param {string} classroomId - joined classroom ID
     * @param {boolean} withAssignment - whether the classroom carries assignment content
     * @param {object} [joinOptions] - how the student came here
     * @param {boolean} [joinOptions.overwriteConfirmed] - moved from another assignment of the class after
     *   confirming that the open work is closed (EPIC #2704): the first load does not ask again
     * @returns {Promise<?string>} next phase or null
     */
    const handleJoined = useCallback(
        async (sessionToken, classroomId, withAssignment, joinOptions = {}) => {
            overwriteConfirmedRef.current = !!(joinOptions && joinOptions.overwriteConfirmed);
            setLoadedChoice(null);
            setStartMethod(NO_START_METHOD);
            setContinueOptions(null);
            setHasAssignment(false);
            setHasStarter(false);
            // Fetched even without `hasAssignment`: a lesson-only assignment has
            // no pages or starter but still a lesson (#1599).
            const [assignmentData, options] = await Promise.all([
                Promise.resolve()
                    .then(() => classroomAPI.getAssignment(sessionToken, classroomId))
                    .catch(() => null),
                fetchContinueOptions(sessionToken, classroomId),
            ]);
            rememberPeerView(assignmentData);
            const joinedAssignment = withAssignment ? assignmentData?.assignment || null : null;
            setAssignment(joinedAssignment);
            setHasStarter(!!joinedAssignment?.starterUrl);
            setAssignmentPageIndex(0);
            const hasLesson = !!normalizeAssignmentLesson(assignmentData?.lesson);
            setStartMethod(
                decideStartMethod({
                    options,
                    hasStarter: !!joinedAssignment?.starterUrl,
                    lesson: hasLesson,
                }),
            );
            // Joining resets the submission status (another assignment, #1792). A
            // submission of this seat in this assignment (submitted on another PC
            // or before re-joining) is already in the answer above, so the menu
            // bar shows 「提出済み ✓」 without another request (#1795). Whether it
            // was returned is read by verify-session right after this (refreshEnteredStatus).
            if (options && options.current) {
                dispatch(setSubmissionStatus('submitted', options.current.submittedAt || null));
            }
            if (!joinedAssignment) return null;
            setHasAssignment(true);
            return (joinedAssignment.pages || []).length > 0 ? 'student-assignment' : null;
        },
        [dispatch, fetchContinueOptions, rememberPeerView],
    );

    /**
     * Re-read the assignment's lesson (status view): the teacher may tie a
     * lesson to the assignment, or change it, after the student joined (#1599).
     * Best-effort: a failure keeps the lesson known so far.
     * @param {?object} [known] - the assignment response already read (#4531): not asked again
     */
    const refreshLesson = useCallback(
        async (known = null) => {
            const token = classroomState.sessionToken;
            if (!token || !classroomState.classroomId) return;
            try {
                const data = known || (await classroomAPI.getAssignment(token, classroomState.classroomId));
                // The student may have left or joined another assignment meanwhile:
                // an answer for an old session must not land in the new one (#1599 FYI1).
                if (token !== sessionTokenRef.current) return;
                rememberPeerView(data);
                setHasStarter(!!data?.assignment?.starterUrl);
            } catch {
                // keep what we have
            }
        },
        [classroomState.sessionToken, classroomState.classroomId, rememberPeerView],
    );

    /**
     * Re-fetch the submissions to continue from (status view).
     * @param {?object} [known] - the answer already read (#4531): not asked again
     */
    const refreshContinueOptions = useCallback(
        async (known = null) => {
            if (!classroomState.sessionToken || !classroomState.classroomId) return;
            await fetchContinueOptions(classroomState.sessionToken, classroomState.classroomId, known);
        },
        [classroomState.sessionToken, classroomState.classroomId, fetchContinueOptions],
    );

    /**
     * Load a submission to continue from. The download URL is fetched again
     * right before loading — the one shown in the choice may have expired
     * while the student read the assignment.
     * @param {string} kind - 'previous' or 'current'
     * @param {object} [session] - the session just moved to (default: the one of the last render)
     */
    const loadSubmission = useCallback(
        async (kind, session = classroomState) => {
            const { sessionToken, classroomId } = session;
            if (!sessionToken || !classroomId) return;
            clearError();
            setIsLoading(true);
            try {
                const options = normalizeContinueOptions(
                    await classroomAPI.getContinuableSubmissions(sessionToken, classroomId),
                );
                setContinueOptions(options);
                const target = options?.[kind];
                if (!target) {
                    showError(intl.formatMessage(messages.submissionGone));
                    return;
                }
                if (await loadProjectFromUrl(target.projectUrl, kind, target, session)) {
                    setLoadedChoice(kind);
                    if (onStarted) onStarted();
                }
            } catch {
                showError(intl.formatMessage(messages.submissionLoadFailed));
            } finally {
                setIsLoading(false);
            }
        },
        [classroomState, loadProjectFromUrl, onStarted, clearError, showError, intl, setIsLoading],
    );

    /** Open the assignment panel from the status view (re-fetches URLs). */
    const handleOpenAssignment = useCallback(async () => {
        if (!classroomState.sessionToken || !classroomState.classroomId) return;
        clearError();
        setIsLoading(true);
        try {
            const data = await classroomAPI.getAssignment(classroomState.sessionToken, classroomState.classroomId);
            rememberPeerView(data);
            setHasStarter(!!data?.assignment?.starterUrl);
            if (!data.assignment) {
                setHasAssignment(false);
                return;
            }
            setAssignment(data.assignment);
            setAssignmentPageIndex(0);
            setPhase('student-assignment');
        } catch (err) {
            showError(translateStudentError(intl, err));
        } finally {
            setIsLoading(false);
        }
    }, [
        classroomState.sessionToken,
        classroomState.classroomId,
        clearError,
        showError,
        intl,
        setIsLoading,
        setPhase,
        rememberPeerView,
    ]);

    /**
     * "Start from the starter" (the assignment panel / 「ほかの始め方」 /
     * 「作品を読み込み直す」): load the starter and start working. The starter URL
     * is fetched again right before loading, like the submissions: the URL
     * from the join may have expired while the student read the assignment.
     * On the welcome back screen the assignment is not in memory yet, so the
     * fresh fetch is the only source there (#1794).
     */
    const chooseStarter = useCallback(async () => {
        const canFetch = !!(classroomState.sessionToken && classroomState.classroomId);
        if (!assignment && !canFetch) return;
        clearError();
        setIsLoading(true);
        try {
            let starterAssignment = assignment;
            if (canFetch) {
                const data = await classroomAPI.getAssignment(
                    classroomState.sessionToken,
                    classroomState.classroomId,
                );
                starterAssignment = data.assignment;
            }
            if (!starterAssignment?.starterUrl) {
                showError(intl.formatMessage(messages.starterLoadFailed));
                return;
            }
            if ((await loadStarter(starterAssignment)) && onStarted) {
                onStarted();
            }
        } catch {
            showError(intl.formatMessage(messages.starterLoadFailed));
        } finally {
            setIsLoading(false);
        }
    }, [
        assignment,
        classroomState.sessionToken,
        classroomState.classroomId,
        loadStarter,
        onStarted,
        clearError,
        showError,
        intl,
        setIsLoading,
    ]);

    const load = useCallback(
        (kind) => (kind === 'starter' ? chooseStarter() : loadSubmission(kind)),
        [chooseStarter, loadSubmission],
    );
    const askOrLoad = useCallback(
        async (kind) => {
            if (needsReplaceQuestion()) {
                clearError();
                setReplaceQuestion(kind);
                return;
            }
            await load(kind);
        },
        [needsReplaceQuestion, clearError, load],
    );
    const handleChooseStarter = useCallback(() => askOrLoad('starter'), [askOrLoad]);
    const handleLoadSubmission = askOrLoad;
    /** Open this assignment's submission right after moving here (EPIC #5514): the move already asked. */
    const openCurrentSubmission = useCallback((session) => loadSubmission('current', session), [loadSubmission]);

    /** ［置きかえて開く］: load what was asked about, in the assignment on the screen now. */
    const handleConfirmReplace = useCallback(async () => {
        if (!replaceQuestion) return;
        setReplaceQuestion(null);
        await load(replaceQuestion);
    }, [replaceQuestion, load]);
    const handleCancelReplace = useCallback(() => setReplaceQuestion(null), []);

    const handleAssignmentPrevPage = useCallback(() => {
        setAssignmentPageIndex((i) => Math.max(0, i - 1));
    }, []);

    const handleAssignmentNextPage = useCallback(() => {
        setAssignmentPageIndex((i) => Math.min((assignment?.pages?.length || 1) - 1, i + 1));
    }, [assignment]);

    return {
        assignment,
        assignmentPageIndex,
        continueOptions,
        hasAssignment,
        hasStarter,
        loadedChoice,
        replaceQuestion,
        startMethod,
        setHasAssignment,
        handleJoined,
        handleLoadSubmission,
        openCurrentSubmission,
        handleOpenAssignment,
        handleChooseStarter,
        handleConfirmReplace,
        handleCancelReplace,
        refreshContinueOptions,
        refreshLesson,
        handleAssignmentPrevPage,
        handleAssignmentNextPage,
    };
};

export default useStudentAssignment;
