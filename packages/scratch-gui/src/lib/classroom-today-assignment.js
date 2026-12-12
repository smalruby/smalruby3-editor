/**
 * 先生の画面の「今日の課題」（📌）と［いまの様子］の判断（EPIC #2704・#2989）。
 * 画面の決まりは docs/classroom/ui-ux.md の「クラスの課題を選ぶ」。
 */
import { currentAssignmentFor, lessonDateKey } from './classroom-class-list-summary.js';

/** ［いまの様子］で課題ごとに塗る色の数（`classroom-modal.css` の `.presenceColor0`〜）。 */
const PRESENCE_COLOR_COUNT = 6;

const isActive = (classroom) => !!classroom && (!classroom.status || classroom.status === 'active');

/**
 * 先生が 📌 で決めた今日の課題。クラスのアクティブな課題でなければ（アーカイブした・別のクラスへ
 * 移した・消えた）決めていないものとして扱う（サーバーは書き直さないため、読むときに確かめる）。
 * @param {?object} group - クラス（`todayAssignmentId`）
 * @param {Array<object>} classrooms - 先生の課題の一覧
 * @returns {?object} 課題。無ければ null
 */
const pinnedTodayAssignment = (group, classrooms) => {
    const id = group && group.todayAssignmentId;
    if (!id) return null;
    return (classrooms || []).find((c) => c.classroomId === id && c.groupId === group.groupId && isActive(c)) || null;
};

/**
 * ［ストリーム］の左のカードに出す課題。📌 で決めた課題があればそれ（見出しは「今日の課題」）、
 * 無ければいまの決め方（`currentAssignmentFor`。見出しは「いまの課題」）。
 * @param {?object} group - クラス
 * @param {Array<object>} classrooms - そのクラスの課題の一覧
 * @param {number} now - いまの時刻（ms epoch）
 * @returns {?{classroom: object, date: string, pinned: boolean}} 課題と授業日。無ければ null
 */
const streamTodayAssignment = (group, classrooms, now) => {
    const pinned = pinnedTodayAssignment(group, classrooms);
    if (pinned) return { classroom: pinned, date: lessonDateKey(pinned) || '', pinned: true };
    const current = currentAssignmentFor(classrooms, now);
    return current ? { classroom: current.classroom, date: current.date, pinned: false } : null;
};

/**
 * 課題ごとの「いま N 人」。presence は席ごとにいちばん新しく開いた課題 1 つなので、
 * 1 人を 2 つの課題で数えない。
 * @param {?Array<{seatNumber: number, classroomId: string}>} seats - `GET .../presence` の `seats`
 * @returns {{[classroomId: string]: number}} 課題の id → 人数
 */
const nowCountsByAssignment = (seats) => {
    const counts = {};
    for (const seat of seats || []) {
        if (!seat || !seat.classroomId) continue;
        counts[seat.classroomId] = (counts[seat.classroomId] || 0) + 1;
    }
    return counts;
};

/**
 * ［いまの様子］の格子。クラスの人数までの席を全部並べ、席ごとにいま開いている課題を入れる。
 * 人数より大きい番号でも、開いていれば並べる（人数をあとで減らしたときに見落とさないため）。
 * クラスのアクティブな課題に無い id（アーカイブした直後など）は開いていないものとして扱う。
 * @param {?Array<{seatNumber: number, classroomId: string}>} seats - presence の `seats`
 * @param {Array<object>} classrooms - そのクラスのアクティブな課題
 * @param {?number} studentCount - クラスの人数（出席番号の数）。無ければ読んだ席だけ
 * @returns {Array<{seatNumber: number, classroom: ?object}>} 出席番号の順
 */
const presenceGrid = (seats, classrooms, studentCount) => {
    const byId = new Map((classrooms || []).map((c) => [c.classroomId, c]));
    const bySeat = new Map();
    for (const seat of seats || []) {
        if (!seat || !Number.isInteger(seat.seatNumber)) continue;
        bySeat.set(seat.seatNumber, byId.get(seat.classroomId) || null);
    }
    const numbers = new Set(bySeat.keys());
    const count = Number.isInteger(studentCount) && studentCount > 0 ? studentCount : 0;
    for (let n = 1; n <= count; n++) numbers.add(n);
    return Array.from(numbers)
        .sort((a, b) => a - b)
        .map((seatNumber) => ({ seatNumber, classroom: bySeat.get(seatNumber) || null }));
};

/**
 * ［いまの様子］の凡例。いま開いている課題を［授業］の並び（渡した順）で 1 つずつ、人数と色を付けて返す。
 * 色は課題の並びの位置で決める（読み直しても同じ課題は同じ色）。
 * @param {?Array<{seatNumber: number, classroomId: string}>} seats - presence の `seats`
 * @param {Array<object>} classrooms - そのクラスのアクティブな課題（［授業］の並び）
 * @returns {Array<{classroom: object, count: number, colorIndex: number}>} 凡例
 */
const presenceLegend = (seats, classrooms) => {
    const counts = nowCountsByAssignment(seats);
    return (classrooms || [])
        .map((classroom, index) => ({
            classroom,
            count: counts[classroom.classroomId] || 0,
            colorIndex: index % PRESENCE_COLOR_COUNT,
        }))
        .filter((entry) => entry.count > 0);
};

export {
    PRESENCE_COLOR_COUNT,
    nowCountsByAssignment,
    pinnedTodayAssignment,
    presenceGrid,
    presenceLegend,
    streamTodayAssignment,
};
