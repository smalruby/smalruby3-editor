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
 * joined and students who left are not counted.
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
        if (seat === null || member.left) continue;
        if (onMesh.has(seat)) connected.add(seat);
        else if (isMemberSeated(member, now)) missing.add(seat);
    }
    return {
        connected: connected.size,
        total: connected.size + missing.size,
        missing: [...missing].sort((a, b) => a - b),
    };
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

export { CLASSROOM_MESH_SEEN_STORAGE_KEY, isMeshSeen, markMeshSeen, summarizeMeshStatus };
