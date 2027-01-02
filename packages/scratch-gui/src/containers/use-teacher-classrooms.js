/**
 * Teacher classroom CRUD hook.
 *
 * Manages classroom list, detail view, members, and auto-refresh.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { summarizeAssignmentRow } from '../lib/classroom-assignment-utils.js';
import { seatMemberId } from '../lib/classroom-lesson-progress.js';
import { lessonClearedCount } from '../lib/classroom-lesson-summary.js';
import { findCourse } from '../lib/lessons/courses.js';
import translateError from './classroom-error-utils.js';
import useTeacherLogin from './use-teacher-login.js';

// Marks a lesson progress fetch that failed (distinct from `null` = no lesson).
const FETCH_FAILED = Symbol('fetch-failed');
const REFRESH_INTERVAL_MS = parseInt(process.env.CLASSROOM_REFRESH_INTERVAL_MS || '30000', 10);

/**
 * Split an includeArchived=1 list response into active and archived arrays.
 * Items without a status field (old backend) are treated as active, so the
 * archive list degrades to empty instead of misfiling assignments.
 * @param {Array} list - classrooms from the API response
 * @returns {{active: Array, archived: Array}} the two partitions
 */
export const splitClassroomsByStatus = (list) => {
    const active = [];
    const archived = [];
    for (const c of list || []) {
        (c.status === 'archived' ? archived : active).push(c);
    }
    return { active, archived };
};

/**
 * Build enriched member list by joining members with their latest submission.
 * Exported for the class-wide bulk download (issue #1055), which runs the
 * same join per assignment.
 * @param {object} membersData - API response from listMembers
 * @param {object} submissionsData - API response from listSubmissions
 * @returns {Array} enriched member list
 */
export const enrichMembers = (membersData, submissionsData) => {
    const subMap = {};
    for (const sub of submissionsData.submissions || []) {
        const existing = subMap[sub.memberId];
        if (!existing || sub.submittedAt > existing.submittedAt) {
            subMap[sub.memberId] = sub;
        }
    }
    const memberIds = new Set();
    const enriched = (membersData.members || []).map((m) => {
        memberIds.add(m.memberId);
        const sub = subMap[m.memberId];
        return sub
            ? {
                  ...m,
                  hasSubmission: true,
                  submissionId: sub.submissionId,
                  submissionStatus: sub.status || 'submitted',
                  thumbnailUrl: sub.thumbnailUrl || null,
                  projectUrl: sub.projectUrl || null,
                  projectName: sub.projectName || null,
                  projectNameWritten: sub.projectNameWritten ?? null,
                  screenshotUrls: sub.screenshotUrls || [],
                  screenshotLabels: sub.screenshotLabels || null,
                  hiddenFromPeers: sub.hiddenFromPeers === true,
                  teacherComment: sub.teacherComment || '',
                  resubmitRequested: sub.resubmitRequested === true,
                  previousTeacherComment: sub.previousTeacherComment || null,
              }
            : m;
    });
    for (const [memberId, sub] of Object.entries(subMap)) {
        if (!memberIds.has(memberId)) {
            enriched.push({
                memberId,
                hasSubmission: true,
                submissionId: sub.submissionId,
                submissionStatus: sub.status || 'submitted',
                submittedAt: sub.submittedAt || null,
                thumbnailUrl: sub.thumbnailUrl || null,
                projectUrl: sub.projectUrl || null,
                projectName: sub.projectName || null,
                projectNameWritten: sub.projectNameWritten ?? null,
                screenshotUrls: sub.screenshotUrls || [],
                screenshotLabels: sub.screenshotLabels || null,
                hiddenFromPeers: sub.hiddenFromPeers === true,
                teacherComment: sub.teacherComment || '',
                resubmitRequested: sub.resubmitRequested === true,
                previousTeacherComment: sub.previousTeacherComment || null,
                left: true,
            });
        }
    }
    return enriched;
};

/**
 * Which tab an assignment's detail opens on (teacher review on #1199). The
 * members tab is where the teacher follows the lesson. The description tab is
 * only the entry view the first time an assignment created in this session is
 * opened: that is when its pages get written, and an assignment left without
 * a description then most likely does not need one.
 * @param {object} params - inputs
 * @param {string} params.classroomId - assignment being opened
 * @param {string} [params.requestedTab] - tab the caller asks for, if any
 * @param {Set<string>} params.freshlyCreatedIds - created in this session, not opened yet
 * @returns {'members'|'description'} tab to open on
 */
export const pickDetailEntryTab = ({ classroomId, requestedTab, freshlyCreatedIds }) => {
    if (requestedTab) return requestedTab;
    return freshlyCreatedIds.has(classroomId) ? 'description' : 'members';
};

/**
 * Load what an opened board row shows (#1301) with the existing teacher APIs.
 * The description is optional: a failing getAssignment only drops that line.
 * A lesson assignment also gets 「課題クリア N」 (#1603) from its progress;
 * `lessonCleared` is null when it cannot be counted (failed fetch, a course
 * this version does not have) and absent for an assignment without a lesson.
 * @param {object} api - classroom API client (classroomAPI)
 * @param {string} token - teacher ID token
 * @param {object} classroom - the assignment (classroomId, studentCount, hasLesson)
 * @param {number} [now] - current time (ms epoch)
 * @returns {Promise<object>} summarizeAssignmentRow result (+ lessonCleared)
 */
export const fetchAssignmentRowSummary = async (api, token, classroom, now = Date.now()) => {
    const [membersData, submissionsData, assignmentData, progressData] = await Promise.all([
        api.listMembers(token, classroom.classroomId),
        api.listSubmissions(token, classroom.classroomId),
        api.getAssignment(token, classroom.classroomId).catch(() => null),
        classroom.hasLesson ? api.getLessonProgress(token, classroom.classroomId).catch(() => null) : null,
    ]);
    const members = enrichMembers(membersData, submissionsData);
    const summary = summarizeAssignmentRow({
        members,
        studentCount: classroom.studentCount,
        assignment: assignmentData && assignmentData.assignment,
        now,
    });
    if (!classroom.hasLesson) return summary;
    const lesson = progressData && progressData.lesson;
    return {
        ...summary,
        lessonCleared: lessonClearedCount({
            members,
            progressData,
            course: lesson ? findCourse(lesson.courseId) : null,
            studentCount: classroom.studentCount,
            now,
        }),
    };
};

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {Function} params.handleTeacher401 - 401 handler from auth hook
 * @param {string} params.mode - 'student' | 'teacher'
 * @param {string} params.phase - current UI phase
 * @param {Function} params.setPhase - phase setter
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.setIsLoading - loading state setter
 * @param {boolean} [params.visible] - class management is shown (#1990): hidden behind an
 *   opened work, the members refresh stops, and starts again (at once) when it comes back
 * @returns {object} classroom state and handler functions
 */
const useTeacherClassrooms = ({
    idToken,
    handleTeacher401,
    mode,
    phase,
    setPhase,
    clearError,
    showError,
    intl,
    setIsLoading,
    visible = true,
}) => {
    // The answers to a teacher who is not logged in any more are dropped (EPIC #5413 S1).
    const { login, isCurrentLogin, isCurrentToken } = useTeacherLogin(idToken);
    const [classrooms, setClassrooms] = useState([]);
    // Archived assignments (issue #1051): kept separate so every existing
    // consumer of `classrooms` keeps its active-only semantics untouched.
    const [archivedClassrooms, setArchivedClassrooms] = useState([]);
    // The login and the token whose assignment list request has settled (success or failure); the
    // login too, because the teacher may come back with the same token. An empty
    // `classrooms` is ambiguous — "not loaded yet" vs "no assignment" — and the class cards
    // must not say 「課題 0 件」 for the former (#3572).
    // One string, not an object: the same mark must not draw the screen again.
    const loginAndToken = `${login} ${idToken}`;
    const [classroomsLoadedFor, setClassroomsLoadedFor] = useState(null);
    // The login whose assignment list was read successfully. Unlike `classroomsLoadedFor`, a
    // failed request leaves it unset, so 「not on the list」 can be trusted to mean the teacher
    // has no such assignment (a notification's link, #3860).
    const [classroomsListedFor, setClassroomsListedFor] = useState(null);
    const [selectedClassroom, setSelectedClassroom] = useState(null);
    const [members, setMembers] = useState([]);
    const [selectedMember, setSelectedMember] = useState(null);
    // Pending kick requests for the currently selected classroom, indexed by
    // seatNumber. We keep an array per seat because the backend lets several
    // students send overlapping requests for the same seat (no abuse cap),
    // and the teacher should see them all. Cleared on classroom switch.
    const [kickRequestsBySeat, setKickRequestsBySeat] = useState({});
    // Lesson progress of the selected assignment (EPIC #1592 / #1602): the
    // GET lesson-progress response, or null when it has no lesson / not loaded.
    const [lessonProgress, setLessonProgress] = useState(null);
    // Read by the refresh so its identity does not change with the classroom.
    const hasLessonRef = useRef(false);
    hasLessonRef.current = Boolean(selectedClassroom && selectedClassroom.hasLesson);

    const refreshTimerRef = useRef(null);
    // Which detail tab is visible. Polling of attendance/submissions runs
    // only on the members tab (cost control — teacher review round 2).
    const [detailTab, setDetailTab] = useState('members');
    // The tab the detail opens on; `seq` changes on every open so reopening
    // the assignment already on screen still resets the tab.
    const [detailEntry, setDetailEntry] = useState({ tab: 'members', seq: 0 });
    // Assignments created in this session and not opened yet: they open on
    // the description tab, once.
    const freshlyCreatedIdsRef = useRef(new Set());
    const markClassroomCreated = useCallback((classroomId) => {
        if (classroomId) freshlyCreatedIdsRef.current.add(classroomId);
    }, []);

    // --- Load classrooms (assignments) ---

    // Counts the changes made while standard assignments are made together, which starts by reading the whole
    // list. An answer that was asked for before such a change is older than the list on the screen: it would
    // take the new assignments away again (#5415; the class list does the same, #5414).
    const assignedChangesRef = useRef(0);
    const setAssignedClassrooms = useCallback((next) => {
        assignedChangesRef.current += 1;
        setClassrooms(next);
    }, []);

    const readClassroomList = useCallback(
        async (token) => {
            const changes = assignedChangesRef.current;
            const data = await classroomAPI.listClassrooms(token, { includeArchived: true });
            if (!isCurrentLogin(login)) return;
            const { active, archived } = splitClassroomsByStatus(data.classrooms);
            if (changes === assignedChangesRef.current) setClassrooms(active);
            setArchivedClassrooms(archived);
            setClassroomsListedFor(login);
        },
        [login, isCurrentLogin],
    );

    const loadClassrooms = useCallback(async () => {
        if (!idToken) return;
        setIsLoading(true);
        try {
            await readClassroomList(idToken);
        } catch (err) {
            if (err.status === 401) {
                const newToken = await handleTeacher401();
                if (newToken) {
                    try {
                        await readClassroomList(newToken);
                    } catch {
                        // Retry also failed
                    }
                }
            } else if (isCurrentLogin(login)) {
                showError(translateError(intl, err));
            }
        } finally {
            setIsLoading(false);
            if (isCurrentLogin(login) && isCurrentToken(idToken)) setClassroomsLoadedFor(loginAndToken);
        }
    }, [
        idToken,
        login,
        loginAndToken,
        isCurrentLogin,
        isCurrentToken,
        readClassroomList,
        showError,
        handleTeacher401,
        intl,
        setIsLoading,
    ]);

    // The class list needs assignment counts, so load on both entry phases
    // (the landing view and inside a class).
    const onListingPhase = phase === 'teacher-dashboard' || phase === 'teacher-class-list';
    useEffect(() => {
        if (onListingPhase && idToken) {
            clearError();
            loadClassrooms();
        }
    }, [onListingPhase, idToken, clearError, loadClassrooms]);

    // --- Fetch classroom detail ---

    const groupKickRequestsBySeat = (kickRequestsData) => {
        const bySeat = {};
        for (const req of kickRequestsData?.requests || []) {
            const seat = req.seatNumber;
            if (!bySeat[seat]) bySeat[seat] = [];
            bySeat[seat].push(req);
        }
        return bySeat;
    };

    const loadedMembersRef = useRef([]);
    /** Resolves to whether the detail was read for the teacher who asked for it. */
    const fetchClassroomDetail = useCallback(
        async (token, classroomId) => {
            // The API answers 404 from getClassroom for an assignment that is gone (or archived),
            // but 401 from the other calls for the same id. Wait for all of them and report
            // getClassroom's error first, so a missing assignment is not taken for an expired
            // login (which started the silent re-login and logged the teacher out, #3860).
            const results = await Promise.allSettled([
                classroomAPI.getClassroom(token, classroomId),
                classroomAPI.listMembers(token, classroomId),
                classroomAPI.listSubmissions(token, classroomId),
                classroomAPI.listKickRequests(token, classroomId).catch(() => ({ requests: [] })),
            ]);
            const failed = results.find((r) => r.status === 'rejected');
            if (!isCurrentLogin(login)) return false;
            if (failed) throw failed.reason;
            const [classroomData, membersData, submissionsData, kickRequestsData] = results.map((r) => r.value);
            setSelectedClassroom(classroomData);
            const enriched = enrichMembers(membersData, submissionsData);
            setMembers(enriched);
            setKickRequestsBySeat(groupKickRequestsBySeat(kickRequestsData));
            // ［いまの様子］の席から開いたとき、その席のメンバーを選ぶのに使う (#2989)。
            loadedMembersRef.current = enriched;
            return true;
        },
        [login, isCurrentLogin],
    );

    const loadClassroomDetail = useCallback(
        async (classroomId) => {
            try {
                return await fetchClassroomDetail(idToken, classroomId);
            } catch (err) {
                if (err.status === 401) {
                    const newToken = await handleTeacher401();
                    if (newToken) {
                        try {
                            return await fetchClassroomDetail(newToken, classroomId);
                        } catch {
                            // Retry also failed
                        }
                    }
                    return false;
                }
                showError(translateError(intl, err));
                return false;
            }
        },
        [idToken, fetchClassroomDetail, showError, handleTeacher401, intl],
    );

    // --- CRUD handlers ---

    const handleCreateClassroom = useCallback(
        async (formData, googleCourseId) => {
            clearError();
            setIsLoading(true);
            try {
                const created = await classroomAPI.createClassroom(
                    idToken,
                    formData.className,
                    formData.assignmentName,
                    formData.studentCount,
                    googleCourseId,
                );
                markClassroomCreated(created && created.classroomId);
                setPhase('teacher-dashboard');
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, clearError, showError, handleTeacher401, intl, setIsLoading, setPhase, markClassroomCreated],
    );

    /** Archive an assignment. Resolves to true when it went through. */
    const handleDeleteClassroom = useCallback(
        async (classroomId) => {
            clearError();
            setIsLoading(true);
            try {
                await classroomAPI.deleteClassroom(idToken, classroomId);
                if (!isCurrentLogin(login)) return true;
                setSelectedClassroom(null);
                setMembers([]);
                setPhase('teacher-dashboard');
                return true;
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
                return false;
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, login, isCurrentLogin, clearError, showError, handleTeacher401, intl, setIsLoading, setPhase],
    );

    /**
     * Open an assignment's detail.
     * @param {string} classroomId - assignment to open
     * @param {object} [options] - open options
     * @param {string} [options.tab] - force the tab it opens on ('members' | 'description')
     * @param {boolean} [options.project] - open it on the［⛶ 映す］screen (the stream's
     *   ［⛶ 全画面で映す］, #1961). The seats need the members tab's refresh, so it opens there.
     * @param {number} [options.seatNumber] - open the members tab with this seat's detail
     *   (a seat of［いまの様子］, #2989). A seat nobody joined opens the tab without a selection.
     * @returns {Promise<boolean>} whether the detail opened
     */
    const handleSelectClassroom = useCallback(
        async (classroomId, options = {}) => {
            clearError();
            setIsLoading(true);
            const success = await loadClassroomDetail(classroomId);
            if (success) {
                const tab = pickDetailEntryTab({
                    classroomId,
                    requestedTab: options.project || Number.isInteger(options.seatNumber) ? 'members' : options.tab,
                    freshlyCreatedIds: freshlyCreatedIdsRef.current,
                });
                freshlyCreatedIdsRef.current.delete(classroomId);
                // 前に開いた課題で選んだ席は残さない（残すと、出した作品の一覧が出ない・#5722）。
                // メンバーの一覧には seatNumber が無く、席は memberId（seat-NN）で分かる (#3581)。
                const memberId = Number.isInteger(options.seatNumber) ? seatMemberId(options.seatNumber) : null;
                const member = loadedMembersRef.current.find((m) => m.memberId === memberId);
                setSelectedMember(member ? memberId : null);
                setDetailEntry((prev) => ({ tab, project: Boolean(options.project), seq: prev.seq + 1 }));
                setDetailTab(tab);
                setPhase('teacher-class-detail');
            }
            setIsLoading(false);
            return success;
        },
        [clearError, loadClassroomDetail, setIsLoading, setPhase],
    );

    // The stream's［⛶ 全画面で映す］request is used once (#1961 M1): the detail calls this
    // after opening the screen, so a later remount of the detail (back from posting to
    // Google Classroom, etc.) does not open it again. The seq stays, so the detail's
    // entry effect does not run again.
    const consumeDetailProject = useCallback(() => {
        setDetailEntry((prev) => (prev.project ? { ...prev, project: false } : prev));
    }, []);

    /**
     * Restore an archived assignment (issue #1051): flips status back to
     * active and refreshes the list so it moves from the archived section
     * back onto the board.
     */
    const handleRestoreClassroom = useCallback(
        async (classroomId) => {
            clearError();
            setIsLoading(true);
            try {
                await classroomAPI.updateClassroom(idToken, classroomId, { status: 'active' });
                await loadClassrooms();
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, clearError, loadClassrooms, showError, handleTeacher401, intl, setIsLoading],
    );

    const handleRefreshDetail = useCallback(async () => {
        if (!selectedClassroom) return;
        clearError();
        setIsLoading(true);
        await loadClassroomDetail(selectedClassroom.classroomId);
        setIsLoading(false);
    }, [selectedClassroom, clearError, loadClassroomDetail, setIsLoading]);

    // --- Lightweight refresh (members only, preserves detail pane state) ---

    const refreshMembersOnly = useCallback(
        async (classroomId) => {
            try {
                const withLesson = hasLessonRef.current;
                const [membersData, submissionsData, kickRequestsData, progressData] = await Promise.all([
                    classroomAPI.listMembers(idToken, classroomId),
                    classroomAPI.listSubmissions(idToken, classroomId),
                    classroomAPI.listKickRequests(idToken, classroomId).catch(() => ({ requests: [] })),
                    // Only lesson assignments have progress (the API answers 400 otherwise).
                    // A failed fetch is FETCH_FAILED (keep what is shown) — not `null`.
                    withLesson
                        ? classroomAPI.getLessonProgress(idToken, classroomId).catch(() => FETCH_FAILED)
                        : null,
                ]);
                if (!isCurrentLogin(login)) return;
                setMembers(enrichMembers(membersData, submissionsData));
                setKickRequestsBySeat(groupKickRequestsBySeat(kickRequestsData));
                if (progressData === FETCH_FAILED) {
                    // A passing error (5xx, timeout) must not look like every seat was
                    // reset (#1767 M2): keep the last progress until the next refresh.
                    // Without one, mark the error so the screen stops showing 読み込み中.
                    setLessonProgress((prev) =>
                        prev && prev.classroomId === classroomId && !prev.error ? prev : { classroomId, error: true },
                    );
                } else {
                    setLessonProgress(progressData && { ...progressData, classroomId });
                }
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                }
                // Silently ignore other refresh errors
            }
        },
        [idToken, login, isCurrentLogin, handleTeacher401],
    );

    useEffect(() => {
        // The members tab and the lesson progress tab (#1602) both show the
        // seats, so both poll; the description tab does not.
        const pollingTab = detailTab === 'members' || detailTab === 'progress';
        if (visible && phase === 'teacher-class-detail' && selectedClassroom && idToken && pollingTab) {
            // Refresh immediately when the tab opens, then poll.
            refreshMembersOnly(selectedClassroom.classroomId);
            refreshTimerRef.current = setInterval(() => {
                refreshMembersOnly(selectedClassroom.classroomId);
            }, REFRESH_INTERVAL_MS);
            return () => clearInterval(refreshTimerRef.current);
        }
        return () => {
            if (refreshTimerRef.current) {
                clearInterval(refreshTimerRef.current);
            }
        };
    }, [visible, phase, selectedClassroom, idToken, refreshMembersOnly, detailTab]);

    // Another assignment: drop the progress of the previous one.
    useEffect(() => {
        setLessonProgress(null);
    }, [selectedClassroom && selectedClassroom.classroomId]);

    // --- Navigation ---

    const handleBackToDashboard = useCallback(() => {
        clearError();
        setSelectedClassroom(null);
        setMembers([]);
        setKickRequestsBySeat({});
        if (idToken) {
            setPhase('teacher-dashboard');
        } else {
            setPhase(mode === 'teacher' ? 'teacher-login' : 'student-join');
        }
    }, [mode, idToken, clearError, setPhase]);

    // --- Member management ---

    const handleDeleteMember = useCallback(
        async (memberId) => {
            if (!selectedClassroom) return;
            clearError();
            try {
                await classroomAPI.deleteMember(idToken, selectedClassroom.classroomId, memberId);
                if (!isCurrentLogin(login)) return;
                setMembers((prev) => prev.filter((m) => m.memberId !== memberId));
                setSelectedMember(null);
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            }
        },
        [idToken, login, isCurrentLogin, selectedClassroom, clearError, showError, handleTeacher401, intl],
    );

    const handleSelectMember = useCallback((memberId) => {
        setSelectedMember(memberId);
    }, []);

    // --- Update classroom settings ---

    /**
     * Update board-editable assignment metadata (topic / sortDate) for any
     * assignment in the class — the board edits rows in place, so this
     * patches both the list and the selection instead of refetching.
     */
    // Counts of an opened board row (#1301). Errors stay inside the row ("-")
    // instead of the screen-wide error: it is a glance, not an action.
    const loadAssignmentSummary = useCallback(
        async (classroom) => {
            const load = async () => {
                try {
                    return await fetchAssignmentRowSummary(classroomAPI, idToken, classroom);
                } catch (err) {
                    if (err.status !== 401) return null;
                    const newToken = await handleTeacher401();
                    return newToken
                        ? fetchAssignmentRowSummary(classroomAPI, newToken, classroom).catch(() => null)
                        : null;
                }
            };
            const summary = await load();
            // The tag of the row and「確かめること」show the count of the list, so what was just counted goes
            // there (EPIC #5786 D16). A lesson has nothing to return, and the server gives no count for it.
            if (summary && !classroom.hasLesson && isCurrentLogin(login)) {
                const { unreturned } = summary;
                const isOld = (c) => c.classroomId === classroom.classroomId && c.unreturnedCount !== unreturned;
                setClassrooms((prev) =>
                    prev.some(isOld) ? prev.map((c) => (isOld(c) ? { ...c, unreturnedCount: unreturned } : c)) : prev,
                );
            }
            return summary;
        },
        [idToken, login, isCurrentLogin, handleTeacher401],
    );

    const handleUpdateAssignmentMeta = useCallback(
        async (classroomId, updates) => {
            if (!idToken) return;
            clearError();
            try {
                await classroomAPI.updateClassroom(idToken, classroomId, updates);
                if (!isCurrentLogin(login)) return;
                setClassrooms((prev) => prev.map((c) => (c.classroomId === classroomId ? { ...c, ...updates } : c)));
                setSelectedClassroom((prev) =>
                    prev && prev.classroomId === classroomId ? { ...prev, ...updates } : prev,
                );
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            }
        },
        [idToken, login, isCurrentLogin, clearError, showError, handleTeacher401, intl],
    );

    // Resolves whether the name was saved, so the field can show the result (#1388).
    const handleUpdateAssignmentName = useCallback(
        async (assignmentName) => {
            if (!idToken || !selectedClassroom) return false;
            clearError();
            try {
                const { classroomId } = selectedClassroom;
                await classroomAPI.updateClassroom(idToken, classroomId, { assignmentName });
                if (!isCurrentLogin(login)) return true;
                // Another assignment (or none) may be open by now: change only the one that was saved (#6320).
                const rename = (c) => (c && c.classroomId === classroomId ? { ...c, assignmentName } : c);
                setClassrooms((prev) => prev.map(rename));
                setSelectedClassroom(rename);
                return true;
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
                return false;
            }
        },
        [idToken, login, isCurrentLogin, selectedClassroom, clearError, showError, handleTeacher401, intl],
    );

    const handleUpdateStudentCount = useCallback(
        async (studentCount) => {
            if (!idToken || !selectedClassroom) return;
            clearError();
            try {
                await classroomAPI.updateClassroom(idToken, selectedClassroom.classroomId, { studentCount });
                if (!isCurrentLogin(login)) return;
                setSelectedClassroom((prev) => ({ ...prev, studentCount }));
                // The board's rows show the seats of the list, so it follows too (#3584).
                const changedId = selectedClassroom.classroomId;
                setClassrooms((prev) => prev.map((c) => (c.classroomId === changedId ? { ...c, studentCount } : c)));
                // Refresh to reflect new seat grid
                const detail = await classroomAPI.getClassroom(idToken, selectedClassroom.classroomId);
                const memberList = await classroomAPI.listMembers(idToken, selectedClassroom.classroomId);
                if (!isCurrentLogin(login)) return;
                setSelectedClassroom(detail);
                setMembers(memberList.members || []);
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            }
        },
        [idToken, login, isCurrentLogin, selectedClassroom, clearError, showError, handleTeacher401, intl],
    );

    // --- Co-teacher management ---

    const handleAddCoTeacher = useCallback(
        async (email) => {
            if (!idToken || !selectedClassroom) return;
            clearError();
            try {
                const data = await classroomAPI.addCoTeacher(idToken, selectedClassroom.classroomId, email);
                if (!isCurrentLogin(login)) return;
                setSelectedClassroom((prev) => ({ ...prev, coTeacherEmails: data.coTeacherEmails || [] }));
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            }
        },
        [idToken, login, isCurrentLogin, selectedClassroom, clearError, showError, handleTeacher401, intl],
    );

    const handleRemoveCoTeacher = useCallback(
        async (email) => {
            if (!idToken || !selectedClassroom) return;
            clearError();
            try {
                const data = await classroomAPI.removeCoTeacher(idToken, selectedClassroom.classroomId, email);
                if (!isCurrentLogin(login)) return;
                setSelectedClassroom((prev) => ({ ...prev, coTeacherEmails: data.coTeacherEmails || [] }));
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            }
        },
        [idToken, login, isCurrentLogin, selectedClassroom, clearError, showError, handleTeacher401, intl],
    );

    // --- Kick request actions ---

    const handleApproveKickRequest = useCallback(
        async (requestId) => {
            if (!selectedClassroom) return;
            clearError();
            try {
                await classroomAPI.approveKickRequest(idToken, selectedClassroom.classroomId, requestId);
                // Backend approval also runs the kick → refresh both members
                // and kick-requests in one shot.
                await refreshMembersOnly(selectedClassroom.classroomId);
                if (isCurrentLogin(login)) setSelectedMember(null);
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            }
        },
        [
            idToken,
            login,
            isCurrentLogin,
            selectedClassroom,
            clearError,
            showError,
            handleTeacher401,
            intl,
            refreshMembersOnly,
        ],
    );

    const handleRejectKickRequest = useCallback(
        async (requestId) => {
            if (!selectedClassroom) return;
            clearError();
            try {
                await classroomAPI.rejectKickRequest(idToken, selectedClassroom.classroomId, requestId);
                await refreshMembersOnly(selectedClassroom.classroomId);
            } catch (err) {
                if (err.status === 401) {
                    await handleTeacher401();
                } else {
                    showError(translateError(intl, err));
                }
            }
        },
        [idToken, selectedClassroom, clearError, showError, handleTeacher401, intl, refreshMembersOnly],
    );

    /** Reset all classroom state (used by logout). */
    const resetClassrooms = useCallback(() => {
        setClassrooms([]);
        setArchivedClassrooms([]);
        setClassroomsLoadedFor(null);
        setClassroomsListedFor(null);
        setSelectedClassroom(null);
        setMembers([]);
        setKickRequestsBySeat({});
    }, []);

    return {
        classrooms,
        classroomsLoaded: !!idToken && (classroomsLoadedFor === loginAndToken || classroomsListedFor === login),
        classroomsListed: !!idToken && classroomsListedFor === login,
        setClassrooms,
        setAssignedClassrooms,
        archivedClassrooms,
        handleRestoreClassroom,
        selectedClassroom,
        setSelectedClassroom,
        members,
        setMembers,
        selectedMember,
        kickRequestsBySeat,
        lessonProgress,
        loadClassroomDetail,
        handleCreateClassroom,
        handleDeleteClassroom,
        handleSelectClassroom,
        handleBackToDashboard,
        handleRefreshDetail,
        handleDeleteMember,
        handleSelectMember,
        loadClassrooms,
        detailTab,
        setDetailTab,
        detailEntry,
        consumeDetailProject,
        markClassroomCreated,
        handleUpdateAssignmentMeta,
        loadAssignmentSummary,
        handleUpdateAssignmentName,
        handleUpdateStudentCount,
        handleApproveKickRequest,
        handleRejectKickRequest,
        handleAddCoTeacher,
        handleRemoveCoTeacher,
        resetClassrooms,
    };
};

export default useTeacherClassrooms;
