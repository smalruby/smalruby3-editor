/**
 * What is left of giving the classes standard assignments, for the class list (EPIC #5413 P7・P9・P11): the classes
 * stopped in the middle, and the imported ones without any assignment.
 *
 * 「途中」 is decided from the mark on this browser (classroom-standard-plan-storage.js) and the assignments of the
 * server together: the assignments alone cannot tell a class stopped in the middle from one given only some
 * sessions on purpose, and the mark alone does not know what was made or archived on another screen.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { currentSchoolYear } from '../lib/classroom-school-year.js';
import { findStandardTime } from '../lib/classroom-standard-assignments.js';
import { loadStandardNotes } from '../lib/classroom-standard-note-storage.js';
import { loadStandardPlans, saveStandardPlan } from '../lib/classroom-standard-plan-storage.js';
import { planLeft } from '../lib/classroom-standard-plan.js';
import { loadStandardIndex } from './use-standard-source.js';

const dropUnits = (idToken, groupId, names) => {
    const plan = loadStandardPlans(idToken)[groupId];
    if (plan) saveStandardPlan(idToken, groupId, { ...plan, units: plan.units.filter((n) => !names.includes(n)) });
};

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {string} params.phase - the screen shown now
 * @param {Array<object>} params.classrooms - the assignments of the teacher
 * @param {Array<object>} params.archivedClassrooms - the archived ones
 * @param {boolean} params.classroomsListed - the assignments were read (a failure is not 「no assignment」)
 * @param {Array<object>} params.groups - the classes of the teacher
 * @param {boolean} params.groupsKnown - the classes were read
 * @returns {{standardLeft: object, standardLeftIndex: ?object, unassignedGroups: Array<object>,
 *   forgetArchived: Function}} `standardLeft`: `{[groupId]: {units, left}}`, the classes stopped in the middle
 */
const useStandardLeft = ({
    idToken,
    phase,
    classrooms,
    archivedClassrooms,
    classroomsListed,
    groups,
    groupsKnown,
}) => {
    const ready = phase === 'teacher-class-list' && classroomsListed && groupsKnown;
    // The mark changes on other screens: read it when the list is shown, and when the assignments change.
    const plans = useMemo(() => (ready ? loadStandardPlans(idToken) : {}), [ready, idToken, classrooms]);
    const notes = useMemo(() => (ready ? loadStandardNotes(idToken) : {}), [ready, idToken, classrooms]);

    const [index, setIndex] = useState(null);
    useEffect(() => {
        if (index || Object.keys(plans).length === 0) return;
        let alive = true;
        loadStandardIndex().then((json) => alive && json && setIndex(json));
        return () => {
            alive = false;
        };
    }, [index, plans]);

    const { standardLeft, unassignedGroups, finished } = useMemo(() => {
        const result = { standardLeft: {}, unassignedGroups: [], finished: [] };
        if (!ready) return result;
        const year = currentSchoolYear();
        const used = new Set([...classrooms, ...archivedClassrooms].map((c) => c.groupId));
        for (const group of groups) {
            const { groupId } = group;
            // The assignments of earlier years expire: they would all look not made. A class moved to the next year
            // already is one to go on with, as it is for the import (findImportedGroup).
            if (group.status === 'archived' || group.year < year) continue;
            const plan = plans[groupId];
            if (plan && index) {
                const mine = classrooms.filter((c) => c.groupId === groupId);
                const { finished: names, ...rest } = planLeft({ index, plan, classrooms: mine });
                if (names.length > 0) result.finished.push([groupId, names]);
                if (rest.left > 0) result.standardLeft[groupId] = rest;
            }
            const waiting = result.standardLeft[groupId] || (plan && !index);
            // 「なにもしない」 is an answer too: do not ask about the class again (#5429).
            const decided = !!notes[groupId] && notes[groupId].nothing;
            if (group.googleClassroomCourseId && !used.has(groupId) && !waiting && !decided) {
                result.unassignedGroups.push(group);
            }
        }
        return result;
    }, [ready, plans, notes, index, classrooms, archivedClassrooms, groups]);

    // Finished on another screen: without this, archiving one of them later would look like a stop in the middle.
    useEffect(() => {
        for (const [groupId, names] of finished) dropUnits(idToken, groupId, names);
    }, [finished, idToken]);

    /** The teacher archived an assignment. With the last one of a unit gone, the teacher gave the unit up. */
    const forgetArchived = useCallback(
        (classroomId) => {
            const unitOf = (c) => {
                const found = c && c.standardSource && findStandardTime(index, c.standardSource.id);
                return found ? found.unit.name : null;
            };
            const row = classrooms.find((c) => c.classroomId === classroomId);
            const name = unitOf(row);
            const others = classrooms.filter((c) => c !== row && row && c.groupId === row.groupId);
            if (name && !others.some((c) => unitOf(c) === name)) dropUnits(idToken, row.groupId, [name]);
        },
        [classrooms, idToken, index],
    );

    return { standardLeft, standardLeftIndex: index, unassignedGroups, forgetArchived };
};

export default useStandardLeft;
