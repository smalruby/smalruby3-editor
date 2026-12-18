/**
 * Teacher groups (組) hook.
 *
 * Manages the year-long organizing concept: listing/creating/renaming/
 * archiving groups, assigning classrooms to a group, and duplicating a
 * lesson (classroom) with its assignment content.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { DEFAULT_MESH_GROUP_LIMIT } from '../lib/classroom-assignment-utils.js';
import log from '../lib/log.js';
import translateError from './classroom-error-utils.js';

/**
 * Local-state mirror of the server's ensureGroupTopic-on-duplicate: when a
 * reused (duplicated) classroom carries a topic the target class doesn't list
 * yet, append it so the topic chip / assignment-row dropdown appears without a
 * reload. The server has already committed the same change (a duplicate only
 * succeeds after ensureGroupTopic), so mirroring is always in bounds.
 * @param {object} group - target group
 * @param {string} topic - topic carried by the duplicated classroom (may be null/empty)
 * @returns {object} group with the topic appended when newly introduced (else unchanged)
 */
export const appendReusedTopic = (group, topic) => {
    if (!group || !topic) return group;
    const topics = Array.isArray(group.topics) ? group.topics : [];
    if (topics.includes(topic)) return group;
    return { ...group, topics: [...topics, topic] };
};

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {Function} params.handleTeacher401 - 401 handler (session expiry)
 * @param {Function} params.setClassrooms - classrooms list setter
 * @param {Function} params.setSelectedClassroom - selected classroom setter
 * @param {Function} params.loadClassrooms - reload the assignments list (post-migration counts)
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.setIsLoading - loading state setter
 * @param {Function} params.setPhase - phase setter
 * @param {Function} [params.markClassroomCreated] - remember a new assignment
 *   so its first open shows the description tab
 * @returns {object} groups state and handlers
 */
const useTeacherGroups = ({
    idToken,
    handleTeacher401,
    setClassrooms,
    setSelectedClassroom,
    loadClassrooms,
    clearError,
    showError,
    intl,
    setIsLoading,
    setPhase,
    markClassroomCreated = () => {},
}) => {
    const [groups, setGroups] = useState([]);
    // The class the teacher opened from the class list. Scopes the sidebar
    // (and the assignment views) to a single class, Google Classroom style.
    const [selectedGroup, setSelectedGroup] = useState(null);
    const migratedForToken = useRef(null);
    // The token whose class list request has settled (success or failure).
    // An empty `groups` is ambiguous — "not loaded yet" vs "no classes" — and
    // the menu bar's「いまの課題を開く」waits on the former only (#1199).
    const [groupsLoadedFor, setGroupsLoadedFor] = useState(null);

    const loadGroups = useCallback(async () => {
        if (!idToken) return [];
        try {
            const data = await classroomAPI.listGroups(idToken);
            setGroups(data.groups || []);
            return data.groups || [];
        } catch (err) {
            if (err.status === 401) {
                handleTeacher401();
                return [];
            }
            // Groups are auxiliary — a failed load must not break the
            // dashboard, so log and keep the previous list.
            log.error('Failed to load groups:', err);
            return [];
        } finally {
            setGroupsLoadedFor(idToken);
        }
    }, [idToken, handleTeacher401]);

    // Once per login: run the idempotent v1→v2 migration, but only when the
    // loaded classes still show v1 signals (no classes at all, or a class
    // without the v2 stamp). Fully migrated accounts skip the extra Lambda
    // call entirely (adversarial review: minimize AWS traffic). The server
    // stamps schemaVersion after adopting assignments, so a partially failed
    // migration always leaves an unstamped class behind and re-triggers here.
    useEffect(() => {
        if (!idToken) return;
        (async () => {
            const loaded = await loadGroups();
            const showsV1 = loaded.length === 0 || loaded.some((g) => (g.schemaVersion || 1) < 2);
            if (migratedForToken.current !== idToken && showsV1) {
                migratedForToken.current = idToken;
                try {
                    await classroomAPI.migrateGroups(idToken);
                    // Migration may have created classes / assigned groupIds —
                    // refresh both lists so the cards and counts are correct.
                    await loadGroups();
                    if (loadClassrooms) {
                        await loadClassrooms();
                    }
                } catch (err) {
                    log.error('Group migration failed (continuing):', err);
                }
            }
        })();
    }, [idToken, loadClassrooms, loadGroups]);

    /**
     * Save the class's settings, then reload the classes.
     * @param {string} groupId - the class
     * @param {object} updates - the fields to change
     * @returns {Promise<boolean>} true when saved (the caller moves on only then, #1958)
     */
    const handleUpdateGroup = useCallback(
        async (groupId, updates) => {
            clearError();
            setIsLoading(true);
            try {
                await classroomAPI.updateGroup(idToken, groupId, updates);
                // The server writes a new class size down to the class's assignments, so the
                // assignment list (each row's seats) is read again too (#3584).
                const reloadAssignments =
                    updates && 'studentCount' in updates && loadClassrooms ? loadClassrooms() : null;
                const loaded = await loadGroups();
                if (reloadAssignments) await reloadAssignments;
                // The opened class follows what was saved (its name in the header, the
                // assignment views, the share step), like handleUpdateGroupTopics (#1958).
                const fresh = loaded.find((g) => g.groupId === groupId);
                if (fresh) {
                    setSelectedGroup((prev) => (prev && prev.groupId === groupId ? fresh : prev));
                }
                return true;
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return false;
                }
                showError(translateError(intl, err));
                return false;
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, loadGroups, loadClassrooms, clearError, showError, intl, setIsLoading, handleTeacher401],
    );

    /**
     * ［今日の授業にする］(#3815): make the assignment the class's today's assignment (📌) and set its
     * lesson date to today in one call (`POST /classrooms/{id}/today-lesson`・#3812). The new lesson
     * date goes into the assignment list at once, and the classes are read again for the 📌.
     * @param {object} classroom - the assignment
     * @returns {Promise<?object>} the server's answer (with `previousSortDate`), or null when it failed
     */
    const handleMakeTodayLesson = useCallback(
        async (classroom) => {
            clearError();
            setIsLoading(true);
            try {
                const result = await classroomAPI.makeTodayLesson(idToken, classroom.classroomId);
                const sortDate = (result && result.sortDate) || null;
                setClassrooms((prev) =>
                    prev.map((c) =>
                        c.classroomId === classroom.classroomId
                            ? { ...c, ...(sortDate ? { sortDate } : {}), lessonDateUndecided: false }
                            : c,
                    ),
                );
                const loaded = await loadGroups();
                const fresh = loaded.find((g) => g.groupId === classroom.groupId);
                if (fresh) {
                    setSelectedGroup((prev) => (prev && prev.groupId === fresh.groupId ? fresh : prev));
                }
                return result || {};
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return null;
                }
                showError(translateError(intl, err));
                return null;
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, loadGroups, setClassrooms, clearError, showError, intl, setIsLoading, handleTeacher401],
    );

    /**
     * Where the students of a class are now (［いまの様子］・「いま N 人」・#2989). A failure stays
     * on the tab (null) instead of the screen-wide error: it is a glance, read again every 30 s.
     * @param {string} groupId - the class
     * @returns {Promise<?Array<object>>} the seats (`{seatNumber, classroomId, lastActiveAt}`), or null
     */
    const loadGroupPresence = useCallback(
        async (groupId) => {
            const read = async (token) => {
                const data = await classroomAPI.getGroupPresence(token, groupId);
                return Array.isArray(data && data.seats) ? data.seats : [];
            };
            try {
                return await read(idToken);
            } catch (err) {
                if (err.status !== 401) return null;
                const newToken = await handleTeacher401();
                return newToken ? read(newToken).catch(() => null) : null;
            }
        },
        [idToken, handleTeacher401],
    );

    /**
     * Manage the class's topics. The server cascades rename/remove to the
     * assignments; mirror that deterministically in local state instead of
     * refetching the whole list.
     */
    const handleUpdateGroupTopics = useCallback(
        async (groupId, payload) => {
            clearError();
            setIsLoading(true);
            try {
                const updated = await classroomAPI.updateGroupTopics(idToken, groupId, payload);
                setGroups((prev) => prev.map((g) => (g.groupId === groupId ? { ...g, ...updated } : g)));
                setSelectedGroup((prev) => (prev && prev.groupId === groupId ? { ...prev, ...updated } : prev));
                if (payload.action === 'rename' || payload.action === 'remove') {
                    const to = payload.action === 'rename' ? payload.to : null;
                    setClassrooms((prev) =>
                        prev.map((c) =>
                            c.groupId === groupId && c.topic === payload.name ? { ...c, topic: to } : c,
                        ),
                    );
                }
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return;
                }
                showError(translateError(intl, err));
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, setClassrooms, clearError, showError, intl, setIsLoading, handleTeacher401],
    );

    /** Open a class from the class list — scope the workspace to it. */
    const handleSelectGroup = useCallback(
        (group) => {
            clearError();
            setSelectedGroup(group);
            setSelectedClassroom(null);
            setPhase('teacher-dashboard');
        },
        [clearError, setSelectedClassroom, setPhase],
    );

    /** Back to the class list (the post-login landing view). */
    const handleShowClassList = useCallback(() => {
        clearError();
        setSelectedGroup(null);
        setSelectedClassroom(null);
        setPhase('teacher-class-list');
    }, [clearError, setSelectedClassroom, setPhase]);

    /**
     * Inline assignment creation inside a class (E-3): only the assignment
     * name is asked — className and studentCount come from the class.
     */
    const handleCreateAssignmentInClass = useCallback(
        async (group, assignmentName, options = {}) => {
            clearError();
            setIsLoading(true);
            try {
                const created = await classroomAPI.createClassroom(
                    idToken,
                    group.name,
                    assignmentName,
                    null, // inherit studentCount from the class
                    null,
                    group.groupId,
                    // The server stores 6 when omitted (#1255); the create
                    // screen sends the teacher's choice (#1257).
                    { meshGroupLimit: options.meshGroupLimit },
                );
                markClassroomCreated(created && created.classroomId);
                setClassrooms((prev) => [...prev, { ...created, role: 'owner', coTeacherEmails: [] }]);
                // The caller can open it right away (［＋ 作成 ▾］→「レッスン」・#1780).
                return created;
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return null;
                }
                showError(translateError(intl, err));
                return null;
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, setClassrooms, clearError, showError, intl, setIsLoading, handleTeacher401, markClassroomCreated],
    );

    /**
     * Create assignments from the standard assignments (#3036): one by one in the
     * series order (buildStandardCreations), each with its page, lesson and the
     * standard assignment it comes from (`standardSource`), in the series topic
     * when several are made. Stops at the first error; the ones made stay. Each one is
     * put in the list as soon as the server creates it, so one whose content failed is
     * still shown (it exists on the server).
     * @param {object} group - the class
     * @param {Array<object>} creations - buildStandardCreations
     * @returns {Promise<number>} how many assignments were made
     */
    const handleCreateFromStandard = useCallback(
        async (group, creations) => {
            clearError();
            setIsLoading(true);
            let made = 0;
            try {
                for (const creation of creations) {
                    const created = await classroomAPI.createClassroom(
                        idToken,
                        group.name,
                        creation.assignmentName,
                        null, // inherit studentCount from the class
                        null,
                        group.groupId,
                        {
                            meshGroupLimit: DEFAULT_MESH_GROUP_LIMIT,
                            ...(creation.topic ? { topic: creation.topic } : {}),
                            sortDate: creation.sortDate,
                            standardSource: creation.standardSource,
                            // 標準課題から作った課題の授業日は未定（#3470）。授業をする日に課題の画面で決める。
                            ...(creation.lessonDateUndecided ? { lessonDateUndecided: true } : {}),
                        },
                    );
                    // Show it in the list right away: if filling in its content fails below, the
                    // assignment exists on the server anyway, and the teacher must see it (not make it twice).
                    markClassroomCreated(created.classroomId);
                    setClassrooms((prev) => [
                        ...prev,
                        {
                            ...created,
                            hasAssignment: false,
                            hasLesson: false,
                            standardSource: creation.standardSource,
                            role: 'owner',
                            coTeacherEmails: [],
                        },
                    ]);
                    if (created.topic) {
                        setGroups((prev) =>
                            prev.map((g) => (g.groupId === group.groupId ? appendReusedTopic(g, created.topic) : g)),
                        );
                        setSelectedGroup((prev) =>
                            prev && prev.groupId === group.groupId ? appendReusedTopic(prev, created.topic) : prev,
                        );
                    }
                    const result = await classroomAPI.setAssignment(idToken, created.classroomId, {
                        pages: creation.pages,
                        lesson: creation.lesson,
                        standardSource: creation.standardSource,
                        ...(creation.starterUrl ? { newStarter: true } : {}),
                    });
                    setClassrooms((prev) =>
                        prev.map((c) =>
                            c.classroomId === created.classroomId
                                ? { ...c, hasAssignment: true, hasLesson: !!creation.lesson }
                                : c,
                        ),
                    );
                    if (creation.starterUrl && result && result.starterUploadUrl) {
                        const response = await fetch(creation.starterUrl);
                        if (!response.ok) throw new Error(`Failed to load ${creation.starterUrl}`);
                        await classroomAPI.uploadToPresignedUrl(
                            result.starterUploadUrl,
                            await response.arrayBuffer(),
                            'application/octet-stream',
                        );
                    }
                    made++;
                }
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return made;
                }
                showError(translateError(intl, err));
            } finally {
                setIsLoading(false);
            }
            return made;
        },
        [idToken, setClassrooms, clearError, showError, intl, setIsLoading, handleTeacher401, markClassroomCreated],
    );

    /**
     * Reuse an existing assignment (own or another class's) into the target
     * class — server-side duplicate carries pages/starter/topic. Same-class
     * reuse gets the copy suffix so the two are distinguishable.
     */
    const handleReuseAssignment = useCallback(
        async (sourceClassroom, targetGroup) => {
            clearError();
            setIsLoading(true);
            try {
                const copySuffix = intl.formatMessage({
                    defaultMessage: ' (copy)',
                    description: 'Suffix appended to the assignment name of a duplicated lesson',
                    id: 'gui.classroom.groups.duplicateSuffix',
                });
                const sameClass = sourceClassroom.groupId === targetGroup.groupId;
                const assignmentName = sameClass
                    ? `${sourceClassroom.assignmentName || ''}${copySuffix}`.trim().slice(0, 50)
                    : sourceClassroom.assignmentName;
                const created = await classroomAPI.duplicateClassroom(idToken, sourceClassroom.classroomId, {
                    groupId: targetGroup.groupId,
                    className: targetGroup.name,
                    assignmentName,
                });
                setClassrooms((prev) => [...prev, { ...created, role: 'owner', coTeacherEmails: [] }]);
                // The server may have added a new topic to the target class
                // (ensureGroupTopic). Mirror it locally so the topic chip /
                // dropdown reflects it without a reload.
                if (created.topic) {
                    setGroups((prev) =>
                        prev.map((g) =>
                            g.groupId === targetGroup.groupId ? appendReusedTopic(g, created.topic) : g,
                        ),
                    );
                    setSelectedGroup((prev) =>
                        prev && prev.groupId === targetGroup.groupId ? appendReusedTopic(prev, created.topic) : prev,
                    );
                }
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return;
                }
                showError(translateError(intl, err));
            } finally {
                setIsLoading(false);
            }
        },
        [idToken, setClassrooms, clearError, showError, intl, setIsLoading, handleTeacher401],
    );

    /**
     * v2 GC integration: importing a Google Classroom course creates a
     * class (not an assignment) — the course name, student count and the
     * course link land on the class, so every assignment inside it can post
     * coursework without its own link.
     */
    const handleCreateClassFromCourse = useCallback(
        async (course) => {
            if (!course) return;
            clearError();
            setIsLoading(true);
            try {
                const now = new Date();
                const year = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
                const options = { googleClassroomCourseId: course.courseId };
                if (typeof course.studentCount === 'number' && course.studentCount > 0) {
                    options.studentCount = Math.min(course.studentCount, 50);
                }
                const group = await classroomAPI.createGroup(
                    idToken,
                    String(course.name || '').slice(0, 50),
                    year,
                    options,
                );
                await loadGroups();
                setSelectedGroup(group);
                setSelectedClassroom(null);
                setPhase('teacher-dashboard');
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return;
                }
                showError(translateError(intl, err));
            } finally {
                setIsLoading(false);
            }
        },
        [
            idToken,
            loadGroups,
            setSelectedClassroom,
            setPhase,
            clearError,
            showError,
            intl,
            setIsLoading,
            handleTeacher401,
        ],
    );

    /**
     * Combined creation (teacher interview Q2): one form creates the class
     * and its first assignment, then lands inside the new class.
     */
    const handleCreateClassWithAssignment = useCallback(
        async ({ name, year, studentCount, section, assignmentName }) => {
            clearError();
            setIsLoading(true);
            try {
                const group = await classroomAPI.createGroup(idToken, name, year, {
                    studentCount,
                    ...(section ? { section } : {}),
                });
                // The first assignment is optional — a teacher may create
                // just the class and add assignments later.
                if (assignmentName) {
                    const created = await classroomAPI.createClassroom(
                        idToken,
                        name,
                        assignmentName,
                        null, // inherit studentCount from the class
                        null,
                        group.groupId,
                    );
                    markClassroomCreated(created && created.classroomId);
                    setClassrooms((prev) => [...prev, { ...created, role: 'owner', coTeacherEmails: [] }]);
                }
                await loadGroups();
                setSelectedGroup(group);
                setSelectedClassroom(null);
                setPhase('teacher-dashboard');
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return;
                }
                showError(translateError(intl, err));
            } finally {
                setIsLoading(false);
            }
        },
        [
            idToken,
            loadGroups,
            setClassrooms,
            setSelectedClassroom,
            setPhase,
            clearError,
            showError,
            intl,
            setIsLoading,
            handleTeacher401,
            markClassroomCreated,
        ],
    );

    return {
        groups,
        groupsLoaded: !!idToken && groupsLoadedFor === idToken,
        loadGroups,
        selectedGroup,
        handleSelectGroup,
        handleShowClassList,
        handleCreateClassWithAssignment,
        handleUpdateGroupTopics,
        handleCreateAssignmentInClass,
        handleCreateFromStandard,
        handleReuseAssignment,
        handleCreateClassFromCourse,
        handleUpdateGroup,
        handleMakeTodayLesson,
        loadGroupPresence,
    };
};

export default useTeacherGroups;
