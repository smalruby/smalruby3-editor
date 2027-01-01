/**
 * Teacher groups (組) hook.
 *
 * Manages the year-long organizing concept: listing/creating/renaming/
 * archiving groups, assigning classrooms to a group, and duplicating a
 * lesson (classroom) with its assignment content.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import {
    createdStandardRow,
    createStandardClassroom,
    fillStandardClassroom,
} from '../lib/classroom-standard-create.js';
import { loadStandardPlans, saveStandardPlan } from '../lib/classroom-standard-plan-storage.js';
import { planCreations } from '../lib/classroom-standard-plan.js';
import { isBusyInAnotherTab, withTabLock } from '../lib/classroom-tab-lock.js';
import log from '../lib/log.js';
import translateError from './classroom-error-utils.js';
import useTeacherLogin from './use-teacher-login.js';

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

const noop = () => {};
const noRenewal = () => Promise.resolve(null);

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {Function} params.handleTeacher401 - 401 handler (session expiry)
 * @param {Function} [params.waitForRenewal] - waits for the renewal of the login that goes on: resolves to the
 *   token it brought, or null
 * @param {Function} params.setClassrooms - classrooms list setter
 * @param {Function} [params.setAssignedClassrooms] - the same setter, for changes that a list asked for earlier
 *   must not take back
 * @param {Function} params.setSelectedClassroom - selected classroom setter
 * @param {Function} params.loadClassrooms - reload the assignments list (post-migration counts)
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.setIsLoading - loading state setter
 * @param {Function} params.setPhase - phase setter
 * @param {Function} [params.markClassroomCreated] - remember a new assignment
 *   so its first open shows the description tab
 * @param {Function} [params.onLeaveClass] - close what was left open over the screen of the class (#5447).
 *   Called when a class opens too: not every way out of a class goes through the class list
 * @returns {object} groups state and handlers
 */
const useTeacherGroups = ({
    idToken,
    handleTeacher401,
    waitForRenewal = noRenewal,
    setClassrooms,
    setAssignedClassrooms = setClassrooms,
    setSelectedClassroom,
    loadClassrooms,
    clearError,
    showError,
    intl,
    setIsLoading,
    setPhase,
    markClassroomCreated = () => {},
    onLeaveClass = noop,
}) => {
    const { login, isCurrentLogin, isCurrentToken } = useTeacherLogin(idToken);
    const [groups, setGroups] = useState([]);
    // The class the teacher opened from the class list. Scopes the sidebar
    // (and the assignment views) to a single class, Google Classroom style.
    const [selectedGroup, setSelectedGroup] = useState(null);
    const migratedForToken = useRef(null);
    // The login and the token whose class list request has settled (success or failure). The token: when it has
    // expired, the list is read again with the renewed one. The login: the teacher may come back with the same token.
    // An empty `groups` is ambiguous — "not loaded yet" vs "no classes" — and
    // the menu bar's「前に開いた課題を開く」waits on the former only (#1199).
    // One string, not an object: the same mark must not draw the screen again.
    const loginAndToken = `${login} ${idToken}`;
    const [groupsLoadedFor, setGroupsLoadedFor] = useState(null);
    // The login whose class list was read. Without it, no classes in `groups` may only mean a failure (#5414).
    const [groupsKnownFor, setGroupsKnownFor] = useState(null);

    // Counts the changes made from outside (the import of Google Classroom classes). An answer that was
    // asked for before such a change is older than the list on the screen: it would take the new classes
    // away again (#5414).
    const changesRef = useRef(0);
    const changeGroups = useCallback((next) => {
        changesRef.current += 1;
        setGroups(next);
    }, []);

    /** Show what the server answered about one class (today's assignment), in the list and the opened class. */
    const patchGroup = useCallback(
        (groupId, changes) => {
            const patch = (group) => (group && group.groupId === groupId ? { ...group, ...changes } : group);
            changeGroups((prev) => prev.map(patch));
            setSelectedGroup(patch);
        },
        [changeGroups],
    );

    /** Read the class list. Resolves to null when it could not be read, or when its teacher is not logged in any more. */
    const readGroups = useCallback(async () => {
        if (!idToken) return null;
        const changes = changesRef.current;
        try {
            const data = await classroomAPI.listGroups(idToken);
            if (!isCurrentLogin(login)) return null;
            if (changes === changesRef.current) setGroups(data.groups || []);
            setGroupsKnownFor(login);
            return data.groups || [];
        } catch (err) {
            if (err.status === 401) {
                handleTeacher401();
                return null;
            }
            // Groups are auxiliary — a failed load must not break the
            // dashboard, so log and keep the previous list.
            log.error('Failed to load groups:', err);
            return null;
        }
    }, [idToken, login, isCurrentLogin, handleTeacher401]);

    const markGroupsLoaded = useCallback(() => {
        if (isCurrentLogin(login) && isCurrentToken(idToken)) setGroupsLoadedFor(loginAndToken);
    }, [idToken, login, loginAndToken, isCurrentLogin, isCurrentToken]);

    /** Read the class list, and say that the reading ended. Resolves to [] when there is nothing to show. */
    const loadGroups = useCallback(async () => {
        const loaded = await readGroups();
        if (idToken) markGroupsLoaded();
        return loaded || [];
    }, [idToken, readGroups, markGroupsLoaded]);

    /** Forget the classes: the next teacher must not see them, even when the list cannot be read. */
    const resetGroups = useCallback(() => {
        setGroups([]);
        setGroupsLoadedFor(null);
        setSelectedGroup(null);
    }, []);

    // Once per login: run the idempotent v1→v2 migration, but only when the
    // loaded classes still show v1 signals (no classes at all, or a class
    // without the v2 stamp). Fully migrated accounts skip the extra Lambda
    // call entirely (adversarial review: minimize AWS traffic). The server
    // stamps schemaVersion after adopting assignments, so a partially failed
    // migration always leaves an unstamped class behind and re-triggers here.
    const openGroups = useCallback(async () => {
        if (!idToken) return;
        // After a failure the list is read once more below, so it still counts as loading until then:
        // the screen must not say "could not load" and show the classes a moment later (#5483).
        const loaded = await readGroups();
        // The login is being renewed: a new token reads the list again by itself, so this is not a failure either.
        // The provider may give the same token back: then nothing reads it again, and it goes on here.
        const renewed = loaded ? null : await waitForRenewal();
        if (renewed && renewed !== idToken) return;
        if (!isCurrentLogin(login)) return;
        const showsV1 = !loaded || loaded.length === 0 || loaded.some((g) => (g.schemaVersion || 1) < 2);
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
        markGroupsLoaded();
    }, [idToken, login, isCurrentLogin, loadClassrooms, loadGroups, markGroupsLoaded, readGroups, waitForRenewal]);
    useEffect(() => {
        openGroups();
    }, [openGroups]);

    /** Read the class list again after a failure, the same way as when class management opens (#5483). */
    const retryGroups = useCallback(() => {
        migratedForToken.current = null;
        setGroupsLoadedFor(null);
        return openGroups();
    }, [openGroups]);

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
            onLeaveClass();
            setSelectedGroup(group);
            setSelectedClassroom(null);
            setPhase('teacher-dashboard');
        },
        [clearError, onLeaveClass, setSelectedClassroom, setPhase],
    );

    /** Back to the class list (the post-login landing view). */
    const handleShowClassList = useCallback(() => {
        clearError();
        onLeaveClass();
        setSelectedGroup(null);
        setSelectedClassroom(null);
        setPhase('teacher-class-list');
    }, [clearError, onLeaveClass, setSelectedClassroom, setPhase]);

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
     * The assignments of the server are read first (#5416): one that is there without the teacher knowing it (its
     * answer was lost) is not made again, and one left without its content is filled in.
     * While another tab is making assignments, nothing is made (classroom-tab-lock.js).
     * After a logout in the middle, no more are made (#5446); making them again later makes only what is left.
     * @param {object} group - the class
     * @param {Array<object>} creations - buildStandardCreations
     * @param {object} [options] - options
     * @param {Array<string>} [options.again] - the sessions the teacher asked to make again
     * @param {?object} [options.index] - index.json
     * @returns {Promise<{made: number, found: number, firstId: (string|undefined), busy: (boolean|undefined)}>}
     *   `made`: how many assignments were made or filled in. `firstId`: the first of them, in the order of the
     *   unit. `found`: how many were there already, so not made (0 when it stopped at an error).
     *   `busy`: nothing was done, because another tab is making them (not an error; the screen tells it)
     */
    const handleCreateFromStandard = useCallback(
        async (group, creations, { again = [], index = null } = {}) => {
            const { groupId } = group;
            clearError();
            setIsLoading(true);
            let made = 0;
            let found = 0;
            let firstId;
            const createRow = async (creation) => {
                const created = await createStandardClassroom(idToken, group, creation);
                if (!isCurrentLogin(login)) return null;
                // Show it in the list right away: if filling in its content fails afterwards, the
                // assignment exists on the server anyway, and the teacher must see it (not make it twice).
                markClassroomCreated(created.classroomId);
                setAssignedClassrooms((prev) => [...prev, createdStandardRow(created, creation)]);
                if (created.topic) {
                    setGroups((prev) =>
                        prev.map((g) => (g.groupId === groupId ? appendReusedTopic(g, created.topic) : g)),
                    );
                    setSelectedGroup((prev) =>
                        prev && prev.groupId === groupId ? appendReusedTopic(prev, created.topic) : prev,
                    );
                }
                return created.classroomId;
            };
            try {
                await withTabLock(idToken, 'assignment', async () => {
                    const { classrooms = [] } = await classroomAPI.listClassrooms(idToken);
                    if (!isCurrentLogin(login)) return;
                    setAssignedClassrooms(classrooms);
                    const plan = loadStandardPlans(idToken)[groupId] || { units: [], unsent: [] };
                    const planned = planCreations({
                        ...plan,
                        index,
                        creations,
                        again,
                        classrooms: classrooms.filter((c) => c.groupId === groupId),
                        now: Date.now(),
                    });
                    for (const { creation, classroomId: emptyId } of planned.work) {
                        const classroomId = emptyId || (await createRow(creation));
                        if (!classroomId) return;
                        await fillStandardClassroom(idToken, classroomId, creation, () =>
                            setAssignedClassrooms((prev) =>
                                prev.map((c) =>
                                    c.classroomId === classroomId
                                        ? { ...c, hasAssignment: true, hasLesson: !!creation.lesson }
                                        : c,
                                ),
                            ),
                        );
                        if (!isCurrentLogin(login)) return;
                        made++;
                        firstId = firstId || classroomId;
                    }
                    found = planned.found;
                    if (planned.finished.length > 0) {
                        const units = plan.units.filter((name) => !planned.finished.includes(name));
                        saveStandardPlan(idToken, groupId, { ...plan, units });
                    }
                });
            } catch (err) {
                if (err.status === 401) {
                    handleTeacher401();
                    return { made, found, firstId };
                }
                if (isBusyInAnotherTab(err)) return { made, found, firstId, busy: true };
                showError(translateError(intl, err));
            } finally {
                setIsLoading(false);
            }
            return { made, found, firstId };
        },
        [
            idToken,
            login,
            isCurrentLogin,
            setAssignedClassrooms,
            clearError,
            showError,
            intl,
            setIsLoading,
            handleTeacher401,
            markClassroomCreated,
        ],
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
                const loaded = await loadGroups();
                if (!isCurrentLogin(login)) return;
                // The class exists even when the list could not be read: without its card, the teacher
                // would make it again (#5483).
                if (!loaded.some((g) => g.groupId === group.groupId)) {
                    changeGroups((prev) => [
                        ...prev.filter((g) => g.groupId !== group.groupId),
                        { ...group, role: 'owner' },
                    ]);
                }
                onLeaveClass();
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
            login,
            isCurrentLogin,
            loadGroups,
            changeGroups,
            onLeaveClass,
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
        groupsLoaded: !!idToken && (groupsLoadedFor === loginAndToken || groupsKnownFor === login),
        groupsKnown: !!idToken && groupsKnownFor === login,
        loadGroups,
        retryGroups,
        resetGroups,
        setGroups: changeGroups,
        patchGroup,
        selectedGroup,
        handleSelectGroup,
        handleShowClassList,
        handleCreateClassWithAssignment,
        handleUpdateGroupTopics,
        handleCreateAssignmentInClass,
        handleCreateFromStandard,
        handleReuseAssignment,
        handleUpdateGroup,
        loadGroupPresence,
    };
};

export default useTeacherGroups;
