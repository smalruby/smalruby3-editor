import { useCallback, useEffect, useReducer, useSyncExternalStore } from 'react';
import meshReader from '../lib/classroom-mesh-reader.js';
import {
    hasStudentOnMesh,
    isMeshSeen,
    markMeshSeen,
    nodesOfToday,
    summarizeMeshStatus,
} from '../lib/classroom-mesh-status.js';

// The mesh domain of a class is its join code in lower case (mesh-v2-classroom-binding.jsx).
const meshDomainOf = (classroom) =>
    classroom && classroom.joinCode ? String(classroom.joinCode).toLowerCase() : null;

/**
 * Who is on the mesh of an assignment, for a teacher's screen (#5763). All screens share one reader for each
 * assignment (classroom-mesh-reader.js).
 * @param {object} args - arguments
 * @param {boolean} args.active - the screen is shown to a logged-in teacher: read. When false the last status stays.
 * @param {?object} args.classroom - the assignment (`classroomId`, `joinCode`), null until known
 * @param {?Array<object>} args.members - its members, null until read
 * @returns {{status: ?object, refresh: Function}} `status` is null while there is nothing to show (nobody has
 *   been on the mesh today); otherwise `{counts, failed}`: `counts` of summarizeMeshStatus (null until read) and
 *   whether the last read failed. `refresh()` reads now.
 */
const useClassroomMeshStatus = ({ active, classroom, members }) => {
    const classroomId = (classroom && classroom.classroomId) || null;
    const domain = meshDomainOf(classroom);
    const subscribe = useCallback(
        (listener) => (active && domain ? meshReader.subscribe(domain, listener) : () => {}),
        [active, domain],
    );
    const snapshot = useSyncExternalStore(subscribe, () => meshReader.getSnapshot(domain));
    const refresh = useCallback(() => meshReader.refresh(domain), [domain]);

    const now = Date.now();
    const nodes = nodesOfToday(snapshot, now);
    const counts = summarizeMeshStatus({ members, nodes, now });
    const inUse = hasStudentOnMesh(nodes);
    // After every drawing, not only when `inUse` changes: the mark is for one day, and the day may change while
    // they stay connected. It writes only when there is no mark of today.
    useEffect(() => {
        if (active && inUse) markMeshSeen(classroomId, Date.now());
    });

    const shown = !!domain && (inUse || isMeshSeen(classroomId, now));
    return { status: shown ? { counts, failed: snapshot.failed } : null, refresh };
};

/**
 * The same for several assignments at once (#5764): they are read while the calling component is mounted.
 * @param {Array<object>} classrooms - the assignments to read (`classroomId`, `joinCode`)
 * @returns {Map<string, {nodes: ?Array<object>, failed: boolean}>} those whose mesh a student is on, or was today,
 *   by `classroomId`: the connected nodes (null until read) and whether the last read failed
 */
const useClassroomsMesh = (classrooms) => {
    const [, redraw] = useReducer((n) => n + 1, 0);
    // A string, so that the same assignments in a new array are not subscribed to again.
    const domains = classrooms.map(meshDomainOf).filter(Boolean).sort().join(' ');
    useEffect(() => {
        if (!domains) return () => {};
        const ends = domains.split(' ').map((domain) => meshReader.subscribe(domain, redraw));
        // Another screen may have read them after this one was drawn.
        redraw();
        return () => ends.forEach((end) => end());
    }, [domains]);

    const now = Date.now();
    const meshById = new Map();
    const inUse = [];
    for (const classroom of classrooms) {
        const domain = meshDomainOf(classroom);
        if (!domain) continue;
        const { classroomId } = classroom;
        const snapshot = meshReader.getSnapshot(domain);
        const nodes = nodesOfToday(snapshot, now);
        // Not "one of the seats shown": a student may stay connected after the seat has gone back to "—".
        if (hasStudentOnMesh(nodes)) inUse.push(classroomId);
        else if (!isMeshSeen(classroomId, now)) continue;
        meshById.set(classroomId, { nodes, failed: snapshot.failed });
    }
    // After every drawing, as above.
    useEffect(() => inUse.forEach((classroomId) => markMeshSeen(classroomId, Date.now())));
    return meshById;
};

export { useClassroomsMesh };
export default useClassroomMeshStatus;
