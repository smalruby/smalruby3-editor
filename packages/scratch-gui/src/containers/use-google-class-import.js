/**
 * Import Google Classroom classes together (EPIC #5413): one class (group) is made for each course, one by one.
 *
 * Every run reads the teacher's classes from the server first. A class whose creation reached the server
 * but whose answer was lost is found there by the id of the course, so it is never made twice.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages } from 'react-intl';
import classroomAPI from '../lib/classroom-api.js';
import { buildImportRequest, findImportedGroup } from '../lib/classroom-google-import.js';
import { currentSchoolYear } from '../lib/classroom-school-year.js';
import log from '../lib/log.js';
import translateError from './classroom-error-utils.js';

const messages = defineMessages({
    network: {
        defaultMessage: 'Could not connect. Check your internet connection.',
        description: 'Why the import of Google Classroom classes stopped in the middle: the network',
        id: 'gui.classroom.googleImport.stoppedNetwork',
    },
});

/** `status`: idle / running / stopped. `items`: `{course, group}`; `group` is null until the class is there. */
const IDLE = { status: 'idle', items: [], message: null };

// The list may be read again meanwhile (a renewed login does it): never the same class twice, nor one missing.
const withGroups = (groups, more) => [
    ...groups,
    ...more.filter((group) => !groups.some((g) => g.groupId === group.groupId)),
];

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {Function} params.handleTeacher401 - 401 handler; resolves to a new token, or null
 * @param {Function} params.clearError - clear error helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.loadGroups - reload the class list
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
            let token = idToken;
            const call = async (request) => {
                try {
                    return await request(token);
                } catch (err) {
                    const newToken = err.status === 401 ? await handleTeacher401() : null;
                    if (!newToken) throw err;
                    token = newToken;
                    return request(token);
                }
            };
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
                for (const { course, group } of startItems) {
                    if (group) continue;
                    const made = findImportedGroup(groups, course.courseId, year) || (await make(course));
                    if (current.cancelled) return;
                    setGroups((prev) => withGroups(prev, [made]));
                    items = items.map((i) => (i.course === course ? { course, group: made } : i));
                    setGoogleImport({ status: 'running', items, message: null });
                }
                setGroups((prev) =>
                    withGroups(
                        prev,
                        items.map((i) => i.group),
                    ),
                );
                setGoogleImport(IDLE);
                // The teacher may have opened another screen (the notifications) meanwhile.
                if (phaseRef.current === 'teacher-google-courses') setPhase('teacher-class-list');
            } catch (err) {
                if (current.cancelled) return;
                log.error('Import of Google Classroom classes stopped:', err);
                let message = null;
                if (err.isNetworkError) message = intl.formatMessage(messages.network);
                // A lost login is told by handleTeacher401.
                else if (err.status !== 401) message = translateError(intl, err);
                setGoogleImport({ status: 'stopped', items, message });
            } finally {
                if (!current.cancelled) setIsLoading(false);
            }
        },
        [idToken, handleTeacher401, clearError, intl, setGroups, setIsLoading, setPhase],
    );

    const run = useCallback(
        async (items) => {
            if (runRef.current || items.length === 0) return;
            const current = { cancelled: false };
            runRef.current = current;
            await importItems(items, current).finally(() => {
                if (runRef.current === current) runRef.current = null;
            });
        },
        [importItems],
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

    const handleImportCourses = useCallback(
        (courses) => run(courses.map((course) => ({ course, group: null }))),
        [run],
    );

    const handleRetryImport = useCallback(() => run(googleImport.items), [run, googleImport]);

    /** Forget a stopped import (a new one starts, or another teacher logged in). */
    const clearGoogleImport = useCallback(() => {
        if (!runRef.current) setGoogleImport(IDLE);
    }, []);

    /** Go on with the classes imported so far. One whose answer was lost shows up by reading the list again. */
    const handleLeaveImport = useCallback(async () => {
        clearGoogleImport();
        clearError();
        setPhase('teacher-class-list');
        await loadGroups();
    }, [clearGoogleImport, clearError, loadGroups, setPhase]);

    return { googleImport, clearGoogleImport, handleImportCourses, handleLeaveImport, handleRetryImport };
};

export default useGoogleClassImport;
