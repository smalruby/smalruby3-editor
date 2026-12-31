import { useCallback, useEffect, useSyncExternalStore } from 'react';
import meshReader from '../lib/classroom-mesh-reader.js';
import { isMeshSeen, markMeshSeen, summarizeMeshStatus } from '../lib/classroom-mesh-status.js';
import { lessonDayKey } from '../lib/classroom-presence.js';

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
    // The mesh domain of a class is its join code in lower case (mesh-v2-classroom-binding.jsx).
    const domain = classroom && classroom.joinCode ? String(classroom.joinCode).toLowerCase() : null;
    const subscribe = useCallback(
        (listener) => (active && domain ? meshReader.subscribe(domain, listener) : () => {}),
        [active, domain],
    );
    const { nodes, readAt, failed } = useSyncExternalStore(subscribe, () => meshReader.getSnapshot(domain));
    const refresh = useCallback(() => meshReader.refresh(domain), [domain]);

    const now = Date.now();
    // What was read on another day (a tab left open) says nothing about the lesson of today.
    const nodesOfToday = nodes && lessonDayKey(readAt) === lessonDayKey(now) ? nodes : null;
    const counts = summarizeMeshStatus({ members, nodes: nodesOfToday, now });
    const inUse = !!counts && counts.connected > 0;
    useEffect(() => {
        if (active && inUse) markMeshSeen(classroomId, Date.now());
    }, [active, inUse, classroomId]);

    const shown = !!domain && (inUse || isMeshSeen(classroomId, now));
    return { status: shown ? { counts, failed } : null, refresh };
};

export default useClassroomMeshStatus;
