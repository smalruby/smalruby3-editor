import { useEffect, useRef } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import classroomAPI, { isClassroomConfigured } from '../lib/classroom-api.js';
import {
    isOtherScreenOpen,
    isProjectTouched,
    projectHasBlocks,
    shouldAutoOpenWelcomeBack,
} from '../lib/classroom-welcome-back.js';
import log from '../lib/log.js';
import { getUrlParams } from '../lib/url-params.js';
import { openWelcomeBackAutomatically, settleWelcomeBack } from '../reducers/classroom.js';
import { getIsShowingProject } from '../reducers/project-state.js';
import { loadStandardIndex } from './use-standard-source.js';
import { takePageLoadSessionCheck } from './use-student-class-settings-refresh.js';

/**
 * Read what the welcome back screen reads when it opens. Any failure rejects: nothing is shown by
 * itself then (the screen opened from the menu tells the student about it).
 * @param {object} classroom - redux classroom state (the held session)
 * @returns {Promise<{precheck: object, standardIndex: ?object}>} the answers
 */
const readPrecheck = async (classroom) => {
    const { sessionToken, classroomId, groupId } = classroom;
    // The session first: a dead one (401 / 410) asks nothing more. Already asked when the page opened.
    const session = await (takePageLoadSessionCheck(sessionToken) || classroomAPI.verifySession(sessionToken));
    const [continuable, assignment, classAssignments] = await Promise.all([
        classroomAPI.getContinuableSubmissions(sessionToken, classroomId),
        classroomAPI.getAssignment(sessionToken, classroomId),
        groupId ? classroomAPI.listClassAssignments(sessionToken, classroomId) : null,
    ]);
    // Which of the assignments on the same day is today's depends on the catalog.
    const usesStandard = (classAssignments?.assignments || []).some((a) => a && a.standardSource);
    const standardIndex = usesStandard ? await loadStandardIndex() : null;
    return { precheck: { sessionToken, session, continuable, assignment, classAssignments }, standardIndex };
};

/**
 * Shows the welcome back screen by itself after a reload (#4531): the project is the new one again,
 * and the student does not notice that 「クラス」 brings the submitted project back.
 *
 * Mounted while the classroom modal is closed (gui.jsx). Once the new project shows, it reads what
 * the screen needs, and opens it only when its main button would bring back a project (the submission
 * of this assignment, or the starter when nothing was submitted). Once per page (redux
 * `welcomeBackPending`), and not when the student touched the project or opened another screen
 * meanwhile. A failure or a dead session shows nothing and changes nothing: the student hears about it
 * on opening the classroom screen, as before.
 * @returns {null} renders nothing
 */
const ClassroomWelcomeBackAutoOpen = () => {
    const dispatch = useDispatch();
    const store = useStore();
    // Always mounted while the modal is closed, so only booleans are selected (no re-render on every
    // action), and it must survive embeds that omit the classroom reducer.
    const pending =
        useSelector(({ scratchGui: { classroom } }) =>
            Boolean(classroom?.welcomeBackPending && classroom.role === 'student' && classroom.sessionToken),
        ) &&
        isClassroomConfigured() &&
        !getUrlParams().classcode;
    const showing = useSelector((state) => getIsShowingProject(state.scratchGui.projectState?.loadingState));
    const otherScreen = useSelector((state) => isOtherScreenOpen(state.scratchGui));
    const touched = useSelector((state) => isProjectTouched(state.scratchGui));
    const ready = pending && showing && !otherScreen && !touched;
    const started = useRef(false);

    // Another screen opened, or another project started loading, while waiting: the student went on
    // to something else, so not even after it is closed.
    useEffect(() => {
        if (pending && (otherScreen || (started.current && !showing))) dispatch(settleWelcomeBack());
    }, [dispatch, pending, otherScreen, showing]);

    useEffect(() => {
        if (!ready || started.current) return;
        started.current = true;
        const { classroom } = store.getState().scratchGui;
        const decide = (answers) => {
            const now = store.getState().scratchGui;
            // Opened by the student, or settled above.
            if (!now.classroom.welcomeBackPending) return;
            const open =
                answers &&
                now.classroom.sessionToken === classroom.sessionToken &&
                shouldAutoOpenWelcomeBack({
                    precheck: answers.precheck,
                    classroom: now.classroom,
                    touched: isProjectTouched(now),
                    hasBlocks: projectHasBlocks(now.vm?.runtime?.targets),
                    standardIndex: answers.standardIndex,
                    now: Date.now(),
                });
            dispatch(open ? openWelcomeBackAutomatically(answers.precheck) : settleWelcomeBack());
        };
        readPrecheck(classroom).then(decide, (err) => {
            log.warn('[classroom] welcome back is not shown by itself: the checks failed', err);
            decide(null);
        });
    }, [dispatch, ready, store]);

    return null;
};

export default ClassroomWelcomeBackAutoOpen;
