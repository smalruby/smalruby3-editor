/**
 * Assign standard assignments to several classes together (EPIC #5413 S2): choose for each class, then make every
 * session of what was chosen, one by one.
 *
 * Every run reads the assignments from the server first and makes only what is not there (classroom-standard-plan.js).
 * So pressing again after a cut, or choosing the same one on another day, never makes the same assignment twice.
 * Two tabs making together would, so only one tab makes at a time (classroom-tab-lock.js).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { seatNoteNow } from '../lib/classroom-google-import.js';
import {
    fetchStandardAssignment,
    standardAssignmentContent,
    standardTimesOf,
} from '../lib/classroom-standard-assignments.js';
import {
    createdStandardRow,
    createStandardClassroom,
    fillStandardClassroom,
    resendStandardStarter,
} from '../lib/classroom-standard-create.js';
import { standardMessages, standardTextMessages } from '../lib/classroom-standard-messages.js';
import { changeStandardNotes, loadStandardNotes } from '../lib/classroom-standard-note-storage.js';
import { loadStandardPlans, saveStandardPlan } from '../lib/classroom-standard-plan-storage.js';
import { planUnit } from '../lib/classroom-standard-plan.js';
import { isBusyInAnotherTab, tabLockMessages, withTabLock } from '../lib/classroom-tab-lock.js';
import { COURSES } from '../lib/lessons/courses.js';
import log from '../lib/log.js';
import translateError from './classroom-error-utils.js';
import teacherCaller from './classroom-teacher-caller.js';
import { classroomNetworkMessages } from './use-google-class-import.js';
import { defaultStandardBaseUrl, loadStandardIndex } from './use-standard-source.js';
import { appendReusedTopic } from './use-teacher-groups.js';

/**
 * `status`: idle / choosing / running / stopped / busy (another tab is making; nothing was started) / done.
 * `imported`: the classes were just imported.
 * `asked`: the teacher tried to go on with an added second one not chosen.
 * `items`: `{group, seats, units, done, total}`. `units`: names of the chosen units, at most two; a second one that
 * was added and not chosen yet is null. `done` / `total`: the sessions of the chosen units.
 */
const IDLE = { status: 'idle', imported: false, asked: false, message: null, items: [] };
const NO_INDEX = { status: 'loading', index: null };

// What to change in the notes of the classes: `{[groupId]: change(item)}`.
const notesOf = (items, change) => Object.fromEntries(items.map((item) => [item.group.groupId, change(item)]));

const unitOf = (index, name) => index.units.find((u) => u.name === name);
const keptSeatNote = (idToken, group) => {
    const { seats = null } = loadStandardNotes(idToken)[group.groupId] || {};
    return seatNoteNow(seats, group);
};
const sessionCount = (index, units) =>
    units.reduce((sum, name) => sum + standardTimesOf(unitOf(index, name)).length, 0);

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {Function} params.handleTeacher401 - 401 handler; resolves to a new token, or null
 * @param {Function} params.clearError - clear error helper
 * @param {object} params.intl - react-intl intl object (also the language of the assignment pages)
 * @param {Function} params.markClassroomCreated - remember a new assignment, so its first open shows the description
 * @param {Function} params.setClassrooms - assignment list setter
 * @param {Function} params.setGroups - class list setter
 * @param {Function} params.setIsLoading - loading state setter
 * @param {Function} params.setPhase - phase setter
 * @returns {object} the state of the assigning and its handlers
 */
const useStandardAssign = ({
    idToken,
    handleTeacher401,
    clearError,
    intl,
    markClassroomCreated,
    setClassrooms,
    setGroups,
    setIsLoading,
    setPhase,
}) => {
    const [standardAssign, setStandardAssign] = useState(IDLE);
    const [standardIndex, setStandardIndex] = useState(NO_INDEX);
    // The making going on: `{cancelled}`, or null.
    const runRef = useRef(null);

    const handleLoadStandardIndex = useCallback(async () => {
        setStandardIndex(NO_INDEX);
        const index = await loadStandardIndex();
        setStandardIndex(index ? { status: 'ready', index } : { status: 'failed', index: null });
    }, []);

    /**
     * Open the screen for the classes.
     * @param {Array<{group: object, seats: ?string}>} classes - the classes; `seats` is from seatNoteOf
     * @param {{imported: boolean}} options - whether they were just imported
     */
    const handleOpenStandardAssign = useCallback(
        (classes, { imported = false } = {}) => {
            clearError();
            // They may be assigned on another day: keep why the seats were changed until it is told (#5437).
            changeStandardNotes(
                idToken,
                notesOf(
                    classes.filter(({ seats }) => seats),
                    ({ seats }) => ({ seats }),
                ),
            );
            // Still making for other classes (the teacher left the screen meanwhile): do not mix them. From the
            // class list, show how far it is.
            if (runRef.current || classes.length === 0) {
                setPhase(runRef.current && !imported ? 'teacher-standard-assign' : 'teacher-class-list');
                return;
            }
            const items = classes.map(({ group, seats }) => ({
                group,
                seats: seats || keptSeatNote(idToken, group),
                units: [],
                done: 0,
                total: 0,
            }));
            setStandardAssign({ ...IDLE, status: 'choosing', imported, items });
            setPhase('teacher-standard-assign');
            handleLoadStandardIndex();
        },
        [clearError, handleLoadStandardIndex, idToken, setPhase],
    );

    const changeUnits = useCallback(
        (groupId, change) =>
            setStandardAssign((prev) => ({
                ...prev,
                asked: false,
                items: prev.items.map((i) => (i.group.groupId === groupId ? { ...i, units: change(i.units) } : i)),
            })),
        [],
    );
    /** Choose for a class. An empty name is 「なにもしない」: taking the first one back takes the second one too. */
    const handleChooseUnit = useCallback(
        (groupId, slot, name) =>
            changeUnits(groupId, (units) => {
                const kept = units.slice(0, slot);
                return name ? [...kept, name, ...units.slice(slot + 1)] : kept;
            }),
        [changeUnits],
    );
    const handleAddUnit = useCallback((groupId) => changeUnits(groupId, ([first]) => [first, null]), [changeUnits]);

    const makeAll = useCallback(
        async (chosen, index, current) => {
            const call = teacherCaller(idToken, handleTeacher401);
            const base = defaultStandardBaseUrl();
            const contents = new Map();
            const contentOf = async (unit, time) => {
                if (!contents.has(time.id)) {
                    const ref = { unit: unit.name, name: time.name, version: unit.version };
                    const assignment = await fetchStandardAssignment(base, ref);
                    const options = { baseUrl: base, messages: standardTextMessages(intl), courses: COURSES };
                    contents.set(time.id, standardAssignmentContent(assignment, options));
                }
                return contents.get(time.id);
            };
            const setDone = (groupId, change) =>
                setStandardAssign((prev) => ({
                    ...prev,
                    items: prev.items.map((i) => (i.group.groupId === groupId ? { ...i, done: change(i.done) } : i)),
                }));
            const changePlan = (groupId, change) => {
                const plan = loadStandardPlans(idToken)[groupId] || { units: [], unsent: [] };
                saveStandardPlan(idToken, groupId, { ...plan, ...change(plan) });
            };

            // Make the assignment of a session, still without its content. Null: logged out meanwhile.
            const createRow = async (group, creation) => {
                const created = await call((token) => createStandardClassroom(token, group, creation));
                if (current.cancelled) return null;
                markClassroomCreated(created.classroomId);
                // The list read again meanwhile (a renewed login does it) may have it already.
                setClassrooms((prev) => [
                    ...prev.filter((c) => c.classroomId !== created.classroomId),
                    createdStandardRow(created, creation),
                ]);
                setGroups((prev) =>
                    prev.map((g) => (g.groupId === group.groupId ? appendReusedTopic(g, created.topic) : g)),
                );
                return created.classroomId;
            };
            // Make one session, or fill in the one that is there without its content. False: logged out meanwhile.
            const makeOne = async (group, unit, step) => {
                const creation = {
                    ...(await contentOf(unit, step.time)),
                    topic: step.topic,
                    sortDate: step.sortDate,
                    lessonDateUndecided: true,
                };
                if (current.cancelled) return false;
                const classroomId = step.classroomId || (await createRow(group, creation));
                if (!classroomId) return false;
                const without = ({ unsent }) => unsent.filter((id) => id !== classroomId);
                // With its content there, the list of the server does not tell that the starter is missing.
                if (creation.starterUrl) {
                    changePlan(group.groupId, (plan) => ({ unsent: [...without(plan), classroomId] }));
                }
                const onFilled = () => {
                    if (current.cancelled) return;
                    setClassrooms((prev) =>
                        prev.map((c) =>
                            c.classroomId === classroomId
                                ? { ...c, hasAssignment: true, hasLesson: !!creation.lesson }
                                : c,
                        ),
                    );
                };
                await call((token) =>
                    step.filled
                        ? resendStandardStarter(token, classroomId, creation)
                        : fillStandardClassroom(token, classroomId, creation, onFilled),
                );
                if (creation.starterUrl) changePlan(group.groupId, (plan) => ({ unsent: without(plan) }));
                return !current.cancelled;
            };

            for (const { group, units } of chosen) {
                changePlan(group.groupId, (plan) => ({ units: [...new Set([...plan.units, ...units])] }));
            }
            const { classrooms = [] } = await call((token) => classroomAPI.listClassrooms(token));
            if (current.cancelled) return null;
            setClassrooms(classrooms);
            const now = Date.now();
            const work = chosen.map(({ group, units }) => {
                const { unsent = [] } = loadStandardPlans(idToken)[group.groupId] || {};
                const rows = classrooms.filter((c) => c.groupId === group.groupId);
                const plans = units.map((name) => {
                    const unit = unitOf(index, name);
                    return { unit, ...planUnit({ index, unit, classrooms: rows, now, unsent }) };
                });
                setDone(group.groupId, () => plans.reduce((sum, plan) => sum + plan.done, 0));
                return { group, plans };
            });

            let firstError = null;
            for (const { group, plans } of work) {
                try {
                    for (const { unit, steps } of plans) {
                        for (const step of steps) {
                            if (!(await makeOne(group, unit, step))) return null;
                            setDone(group.groupId, (done) => done + 1);
                        }
                        changePlan(group.groupId, (plan) => ({
                            units: plan.units.filter((name) => name !== unit.name),
                        }));
                    }
                } catch (err) {
                    // Without the network or the login, the other classes cannot be made either.
                    if (err.isNetworkError || err.status === 401) throw err;
                    log.error('Making the standard assignments of a class stopped:', err);
                    firstError = firstError || err;
                }
            }
            return firstError;
        },
        [idToken, handleTeacher401, intl, markClassroomCreated, setClassrooms, setGroups],
    );

    // Make what is chosen in `start` (a state of the assigning), showing how far it is.
    const runAssign = useCallback(
        async (start, index) => {
            const current = { cancelled: false };
            runRef.current = current;
            clearError();
            setIsLoading(true);
            setStandardAssign({
                ...start,
                status: 'running',
                message: null,
                items: start.items.map((i) => ({ ...i, total: sessionCount(index, i.units) })),
            });
            const chosen = start.items.filter((i) => i.units.length > 0);
            const error = await withTabLock(idToken, 'assignment', () => makeAll(chosen, index, current))
                .catch((err) => err)
                .finally(() => {
                    if (runRef.current === current) runRef.current = null;
                });
            if (current.cancelled) return;
            setIsLoading(false);
            if (isBusyInAnotherTab(error)) {
                const busy = intl.formatMessage(tabLockMessages.busy);
                setStandardAssign((prev) => ({ ...prev, status: 'busy', message: busy }));
                return;
            }
            let message = null;
            if (error) {
                log.error('Making the standard assignments stopped:', error);
                if (error.isNetworkError) message = intl.formatMessage(classroomNetworkMessages.network);
                // Not an answer of the server or the storage: a file of the standard assignments could not be read.
                else if (!error.status && !error.isUploadError) {
                    message = intl.formatMessage(standardMessages.loadFailed);
                }
                // A lost login is told by handleTeacher401.
                else if (error.status !== 401) message = translateError(intl, error);
            }
            // The classes left at 「なにもしない」 are decided only now that all is made (#5429).
            if (!error) {
                changeStandardNotes(
                    idToken,
                    notesOf(start.items, ({ units }) => ({ nothing: units.length === 0 })),
                );
            }
            setStandardAssign((prev) => ({ ...prev, status: error ? 'stopped' : 'done', message }));
        },
        [clearError, idToken, intl, makeAll, setIsLoading],
    );

    /** Make what was chosen; pressed again after a stop, only what is left. */
    const handleAssign = useCallback(async () => {
        const { index } = standardIndex;
        const chosen = standardAssign.items.filter((i) => i.units.length > 0);
        if (runRef.current || !index || chosen.length === 0) return;
        if (chosen.some((i) => i.units.includes(null))) {
            setStandardAssign((prev) => ({ ...prev, asked: true }));
            return;
        }
        await runAssign(standardAssign, index);
    }, [runAssign, standardAssign, standardIndex]);

    /**
     * Go on with a class stopped in the middle: make only what is left, without asking again.
     * @param {object} group - the class
     * @param {Array<string>} units - the names of its units that are not finished
     * @param {object} index - index.json
     */
    const handleContinueStandardAssign = useCallback(
        async (group, units, index) => {
            setPhase('teacher-standard-assign');
            if (runRef.current) return;
            setStandardIndex({ status: 'ready', index });
            const seats = keptSeatNote(idToken, group);
            await runAssign({ ...IDLE, items: [{ group, seats, units, done: 0, total: 0 }] }, index);
        },
        [idToken, runAssign, setPhase],
    );

    // Logged out (or the login expired) in the middle: make no more, and leave the list of whoever logs in next
    // alone. What is left stays, for the same teacher logging in again.
    useEffect(() => {
        if (idToken || !runRef.current) return;
        runRef.current.cancelled = true;
        runRef.current = null;
        setStandardAssign((prev) => ({ ...prev, status: 'stopped', message: null }));
        setIsLoading(false);
    }, [idToken, setIsLoading]);
    // The logout of the menu bar throws the whole teacher screen away, so the effect above does not run (#5446).
    // Going back to the editor only hides the screen: the making goes on.
    useEffect(
        () => () => {
            if (runRef.current) runRef.current.cancelled = true;
        },
        [],
    );

    /** Forget what was chosen (another teacher logged in). */
    const clearStandardAssign = useCallback(() => {
        if (!runRef.current) setStandardAssign(IDLE);
    }, []);

    const handleLeaveStandardAssign = useCallback(() => {
        // The seats were told on the screen of the end.
        if (standardAssign.status === 'done') {
            changeStandardNotes(
                idToken,
                notesOf(standardAssign.items, () => ({ seats: null })),
            );
        }
        clearStandardAssign();
        clearError();
        setPhase('teacher-class-list');
    }, [clearError, clearStandardAssign, idToken, setPhase, standardAssign]);

    return {
        standardAssign,
        standardIndex,
        clearStandardAssign,
        handleAddUnit,
        handleAssign,
        handleChooseUnit,
        handleContinueStandardAssign,
        handleLeaveStandardAssign,
        handleLoadStandardIndex,
        handleOpenStandardAssign,
    };
};

export default useStandardAssign;
