/**
 * Import Google Classroom classes together (EPIC #5413): one class (group) is made for each course, one by one.
 *
 * Every run reads the teacher's classes from the server first. A class whose creation reached the server
 * but whose answer was lost is found there by the id of the course, so it is never made twice.
 * Two tabs importing together would make it twice, so only one tab imports at a time (classroom-tab-lock.js).
 * A class the server refuses is left for the next run, and the others are still imported.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages } from 'react-intl';
import classroomAPI from '../lib/classroom-api.js';
import { buildImportRequest, findImportedGroup, seatNoteOf } from '../lib/classroom-google-import.js';
import { currentSchoolYear } from '../lib/classroom-school-year.js';
import { changeStandardNotes } from '../lib/classroom-standard-note-storage.js';
import { isBusyInAnotherTab, tabLockMessages, withTabLock } from '../lib/classroom-tab-lock.js';
import log from '../lib/log.js';
import translateError from './classroom-error-utils.js';
import teacherCaller from './classroom-teacher-caller.js';

const classroomNetworkMessages = defineMessages({
    network: {
        defaultMessage: 'Could not connect. Check your internet connection.',
        description: 'Why the import of Google Classroom classes stopped in the middle: the network',
        id: 'gui.classroom.googleImport.stoppedNetwork',
    },
});

/**
 * `status`: idle / running / stopped / busy (another tab is importing; nothing was started).
 * `items`: `{course, group}`; `group` is null until the class is there.
 */
const IDLE = { status: 'idle', items: [], message: null };

// The list may be read again meanwhile (a renewed login does it): never the same class twice, nor one missing.
const withGroups = (groups, more) => [
    ...groups,
    ...more.filter((group) => !groups.some((g) => g.groupId === group.groupId)),
];

// The classes to assign standard assignments to, next: `{group, seats}`.
const importedClasses = (items) => items.map(({ course, group }) => ({ group, seats: seatNoteOf(course, group) }));

// The imported ones, those whose answer was lost included.
const foundItems = (items, groups) => {
    const year = currentSchoolYear();
    return items
        .map(({ course, group }) => ({ course, group: group || findImportedGroup(groups, course.courseId, year) }))
        .filter((i) => i.group);
};

// Why the seats were changed is told after the assigning, maybe on another day (#5437). Kept as soon as a class is
// there: the teacher may leave before the screen of the assigning opens.
const keepSeatNotes = (idToken, items) => {
    const changed = importedClasses(items).filter(({ seats }) => seats);
    changeStandardNotes(idToken, Object.fromEntries(changed.map(({ group, seats }) => [group.groupId, { seats }])));
};

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {Function} params.handleTeacher401 - 401 handler; resolves to a new token, or null
 * @param {Function} params.clearError - clear error helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.loadGroups - reload the class list
 * @param {Function} params.onImported - opens the next screen with the imported classes (`{group, seats}`)
 * @param {string} params.phase - the screen shown now
 * @param {Function} params.setGroups - class list setter
 * @param {Function} params.setIsLoading - loading state setter
 * @param {Function} params.setPhase - phase setter
 * @returns {object} the state of the import and its handlers
 */
const useGoogleClassImport = ({
    idToken,
    handleTeacher401,
    clearError,
    intl,
    loadGroups,
    onImported,
    phase,
    setGroups,
    setIsLoading,
    setPhase,
}) => {
    const [googleImport, setGoogleImport] = useState(IDLE);
    // The import going on: `{cancelled}`, or null.
    const runRef = useRef(null);
    const phaseRef = useRef(phase);
    phaseRef.current = phase;

    const importItems = useCallback(
        async (startItems, current) => {
            const call = teacherCaller(idToken, handleTeacher401);
            const year = currentSchoolYear();
            const make = async (course) => {
                const { name, options } = buildImportRequest(course, year);
                return { role: 'owner', ...(await call((t) => classroomAPI.createGroup(t, name, year, options))) };
            };
            let items = startItems;
            clearError();
            setIsLoading(true);
            setGoogleImport({ status: 'running', items, message: null });
            try {
                const { groups = [] } = await call((t) => classroomAPI.listGroups(t));
                if (current.cancelled) return;
                setGroups(groups);
                let firstError = null;
                for (const { course, group } of startItems) {
                    if (group) continue;
                    let made;
                    try {
                        made = findImportedGroup(groups, course.courseId, year) || (await make(course));
                    } catch (err) {
                        // Without the network or the login, the other classes cannot be imported either.
                        if (current.cancelled || err.isNetworkError || err.status === 401) throw err;
                        log.error('Import of a Google Classroom class was refused:', err);
                        firstError = firstError || err;
                        continue;
                    }
                    if (current.cancelled) return;
                    keepSeatNotes(idToken, [{ course, group: made }]);
                    setGroups((prev) => withGroups(prev, [made]));
                    items = items.map((i) => (i.course === course ? { course, group: made } : i));
                    setGoogleImport({ status: 'running', items, message: null });
                }
                setGroups((prev) => withGroups(prev, items.map((i) => i.group).filter(Boolean)));
                if (firstError) throw firstError;
                setGoogleImport(IDLE);
                // The teacher may have opened another screen (the notifications) meanwhile.
                if (phaseRef.current === 'teacher-google-courses') onImported(importedClasses(items));
            } catch (err) {
                if (current.cancelled) return;
                log.error('Import of Google Classroom classes stopped:', err);
                let message = null;
                if (err.isNetworkError) message = intl.formatMessage(classroomNetworkMessages.network);
                // A lost login is told by handleTeacher401.
                else if (err.status !== 401) message = translateError(intl, err);
                setGoogleImport({ status: 'stopped', items, message });
            } finally {
                if (!current.cancelled) setIsLoading(false);
            }
        },
        [idToken, handleTeacher401, clearError, intl, onImported, setGroups, setIsLoading],
    );

    const run = useCallback(
        async (items) => {
            if (runRef.current || items.length === 0) return;
            const current = { cancelled: false };
            runRef.current = current;
            await withTabLock(idToken, 'class', () => importItems(items, current))
                .catch((err) => {
                    if (!isBusyInAnotherTab(err)) throw err;
                    if (current.cancelled) return;
                    clearError();
                    setGoogleImport({ status: 'busy', items, message: intl.formatMessage(tabLockMessages.busy) });
                })
                .finally(() => {
                    if (runRef.current === current) runRef.current = null;
                });
        },
        [clearError, idToken, importItems, intl],
    );

    // Logged out (or the login expired) in the middle: make no more classes, and leave the class list of
    // whoever logs in next alone. What is left stays, for the same teacher logging in again.
    useEffect(() => {
        if (idToken || !runRef.current) return;
        runRef.current.cancelled = true;
        runRef.current = null;
        setGoogleImport((prev) => ({ ...prev, status: 'stopped', message: null }));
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

    const handleImportCourses = useCallback(
        (courses) => run(courses.map((course) => ({ course, group: null }))),
        [run],
    );

    const handleRetryImport = useCallback(() => run(googleImport.items), [run, googleImport]);

    /** Forget a stopped import (a new one starts, or another teacher logged in). */
    const clearGoogleImport = useCallback(() => {
        if (!runRef.current) setGoogleImport(IDLE);
    }, []);

    /** Back to the class list. A class whose answer was lost shows up by reading the list again. */
    const handleLeaveImport = useCallback(async () => {
        clearGoogleImport();
        clearError();
        setPhase('teacher-class-list');
        keepSeatNotes(idToken, foundItems(googleImport.items, await loadGroups()));
    }, [clearGoogleImport, clearError, googleImport, idToken, loadGroups, setPhase]);

    /** Go on with the classes imported so far, those whose answer was lost included. */
    const goingOnRef = useRef(false);
    const handleGoOnImport = useCallback(async () => {
        if (goingOnRef.current) return;
        goingOnRef.current = true;
        // Reading may take long: show that it is working.
        setGoogleImport((prev) => ({ ...prev, status: 'running' }));
        const groups = await loadGroups().finally(() => {
            goingOnRef.current = false;
        });
        // Meanwhile the teacher may have left the screen: what is left stays.
        if (runRef.current || phaseRef.current !== 'teacher-google-courses') {
            setGoogleImport((prev) => (prev.status === 'running' && !runRef.current ? googleImport : prev));
            return;
        }
        const items = foundItems(googleImport.items, groups);
        keepSeatNotes(idToken, items);
        clearGoogleImport();
        clearError();
        onImported(importedClasses(items));
    }, [clearGoogleImport, clearError, googleImport, idToken, loadGroups, onImported]);

    return {
        googleImport,
        clearGoogleImport,
        handleGoOnImport,
        handleImportCourses,
        handleLeaveImport,
        handleRetryImport,
    };
};

export { classroomNetworkMessages };
export default useGoogleClassImport;
