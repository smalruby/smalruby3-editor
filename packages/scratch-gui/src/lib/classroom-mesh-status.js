/**
 * How many students of an assignment are on the mesh, and who is not yet (#5763). Pure, except for the mark
 * kept in this tab. Shared by the teacher's screens that show it.
 */
import { parseNodeSeat } from '@smalruby/scratch-vm/src/extensions/scratch3_mesh_v2/seat-naming';
import { isMemberSeated, lessonDayKey } from './classroom-presence.js';
import { CLASSROOM_MESH_SEEN_STORAGE_KEY } from './classroom-teacher-storage-keys.js';

const seatOfMember = (member) => {
    const match = /^seat-(\d+)$/.exec(member.memberId || '');
    return match ? Number(match[1]) : null;
};

/**
 * Count the students, each seat number once. The whole is the students seated now (a rough guess,
 * `isMemberSeated`) and those who are connected; the teacher (no seat number in the node id), seats nobody
 * joined, students who left and students who moved to another assignment (`movedAt`, cleared when they come back)
 * are not counted. Moving does not cut the mesh, so the ones who moved may still be connected here.
 * @param {object} params - inputs
 * @param {?Array<object>} params.members - members of the assignment, null until read
 * @param {?Array<{id: string}>} params.nodes - connected nodes, hosts included, null until read
 * @param {number} params.now - current time in ms epoch
 * @returns {?{connected: number, total: number, missing: Array<number>}} counts and the seat numbers not
 *   connected yet, in order; null until both are read
 */
const summarizeMeshStatus = ({ members, nodes, now }) => {
    if (!members || !nodes) return null;
    const onMesh = new Set(nodes.map((node) => parseNodeSeat(node.id)));
    const connected = new Set();
    const missing = new Set();
    for (const member of members) {
        const seat = seatOfMember(member);
        if (seat === null || member.left || member.movedAt) continue;
        if (onMesh.has(seat)) connected.add(seat);
        else if (isMemberSeated(member, now)) missing.add(seat);
    }
    return {
        connected: connected.size,
        total: connected.size + missing.size,
        missing: [...missing].sort((a, b) => a - b),
    };
};

/**
 * Whether any student (a node with a seat number) is on the mesh: this makes an assignment one that uses the mesh,
 * on every screen. Not "any student counted": the one connected may have moved to another assignment.
 * @param {?Array<{id: string}>} nodes - connected nodes, null until read
 * @returns {boolean} true with one student or more
 */
const hasStudentOnMesh = (nodes) => (nodes || []).some((node) => parseNodeSeat(node.id) !== null);

/**
 * What was read on another day (a tab left open) says nothing about the lesson of today.
 * @param {{nodes: ?Array<object>, readAt: ?number}} snapshot - of the reader (classroom-mesh-reader.js)
 * @param {number} now - current time in ms epoch
 * @returns {?Array<object>} the nodes, null when none were read today
 */
const nodesOfToday = ({ nodes, readAt }, now) => (nodes && lessonDayKey(readAt) === lessonDayKey(now) ? nodes : null);

/**
 * The same count for the seats of the［いまの様子］tab (#5764): each seat by the assignment shown on it.
 * @param {object} params - inputs
 * @param {Array<{seatNumber: number, classroom: ?object}>} params.grid - the seats shown (`presenceGrid`)
 * @param {Map<string, {nodes: ?Array<object>, failed: boolean}>} params.meshById - the assignments that use the
 *   mesh, by `classroomId`; `nodes` is null until read
 * @param {number} params.now - current time in ms epoch
 * @returns {?{counts: ?{connected: number, total: number}, missing: Set<number>, failed: boolean}} null when no
 *   assignment shown uses the mesh. `counts` is null until all of them are read; `missing` has the seat numbers
 *   not connected; `failed`: the last read of one of them failed
 */
const summarizeGridMesh = ({ grid, meshById, now }) => {
    const missing = new Set();
    let connected = 0;
    let total = 0;
    let allRead = true;
    let failed = false;
    for (const [classroomId, mesh] of meshById) {
        // The server chose the seats of the last hour. "Now" keeps the clock of this PC out of it.
        const members = grid
            .filter(({ classroom }) => classroom && classroom.classroomId === classroomId)
            .map(({ seatNumber }) => ({ memberId: `seat-${seatNumber}`, lastActiveAt: new Date(now).toISOString() }));
        const counts = summarizeMeshStatus({ members, nodes: mesh.nodes, now });
        failed = failed || mesh.failed;
        if (counts) {
            connected += counts.connected;
            total += counts.total;
            counts.missing.forEach((seat) => missing.add(seat));
        } else {
            allRead = false;
        }
    }
    return meshById.size > 0 ? { counts: allRead ? { connected, total } : null, missing, failed } : null;
};

const loadSeen = () => {
    try {
        return JSON.parse(window.sessionStorage.getItem(CLASSROOM_MESH_SEEN_STORAGE_KEY)) || {};
    } catch {
        return {};
    }
};

/**
 * Whether somebody was on the mesh of this assignment today. Once shown, the count stays when all of them are
 * cut off (a mesh connection ends after 35 minutes). Only for the day: a later lesson starts with nothing shown.
 * @param {string} classroomId - the assignment
 * @param {number} now - current time in ms epoch
 * @returns {boolean} true when marked today in this tab
 */
const isMeshSeen = (classroomId, now) => loadSeen()[classroomId] === lessonDayKey(now);

/**
 * @param {string} classroomId - the assignment somebody is on the mesh of
 * @param {number} now - current time in ms epoch
 */
const markMeshSeen = (classroomId, now) => {
    if (isMeshSeen(classroomId, now)) return;
    try {
        window.sessionStorage.setItem(
            CLASSROOM_MESH_SEEN_STORAGE_KEY,
            JSON.stringify({ ...loadSeen(), [classroomId]: lessonDayKey(now) }),
        );
    } catch {
        // private mode / quota: the count goes away when all are cut off.
    }
};

export {
    CLASSROOM_MESH_SEEN_STORAGE_KEY,
    hasStudentOnMesh,
    isMeshSeen,
    markMeshSeen,
    nodesOfToday,
    summarizeGridMesh,
    summarizeMeshStatus,
};
