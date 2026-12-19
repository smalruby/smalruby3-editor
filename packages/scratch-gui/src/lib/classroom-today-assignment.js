/**
 * 先生の画面の「今日の課題」（📌）と［いまの様子］の判断（EPIC #2704・#2989）。
 * 画面の決まりは docs/classroom/ui-ux.md の「クラスの課題を選ぶ」。
 */
import { currentAssignmentFor, isAssignmentExpired, lessonDateKey } from './classroom-class-list-summary.js';

/** ［いまの様子］で課題ごとに塗る色の数（`classroom-modal.css` の `.presenceColor0`〜）。 */
const PRESENCE_COLOR_COUNT = 6;

const isActive = (classroom) => !!classroom && (!classroom.status || classroom.status === 'active');

/**
 * 先生が 📌 で決めた今日の課題。クラスのアクティブな課題でなければ（アーカイブした・別のクラスへ
 * 移した・消えた）決めていないものとして扱う（サーバーは書き直さないため、読むときに確かめる）。
 * 📌 が付いたまま保存期限が切れた課題も、決めていないものとして扱う（生徒の一覧に出ないため・#3875）。
 * @param {?object} group - クラス（`todayAssignmentId`）
 * @param {Array<object>} classrooms - 先生の課題の一覧
 * @param {number} [now] - いまの時刻（ms epoch）。既定はいま
 * @returns {?object} 課題。無ければ null
 */
const pinnedTodayAssignment = (group, classrooms, now = Date.now()) => {
    const id = group && group.todayAssignmentId;
    if (!id) return null;
    return (
        (classrooms || []).find(
            (c) => c.classroomId === id && c.groupId === group.groupId && isActive(c) && !isAssignmentExpired(c, now),
        ) || null
    );
};

/**
 * ［ストリーム］の左のカードに出す課題。📌 で決めた課題があればそれ（見出しは「今日の課題」）、
 * 無ければいまの決め方（`currentAssignmentFor`。見出しは「いまの課題」）。同じ日の課題が 2 つ以上あれば
 * 第何時の小さいもの（#3920。生徒の帯 `todayAssignmentOf` と同じ `numberOf` を渡してそろえる）。
 * @param {?object} group - クラス
 * @param {Array<object>} classrooms - そのクラスの課題の一覧
 * @param {number} now - いまの時刻（ms epoch）
 * @param {object} [options] - options
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`）
 * @returns {?{classroom: object, date: string, pinned: boolean}} 課題と授業日。無ければ null
 */
const streamTodayAssignment = (group, classrooms, now, { numberOf = {} } = {}) => {
    const pinned = pinnedTodayAssignment(group, classrooms, now);
    if (pinned) return { classroom: pinned, date: lessonDateKey(pinned) || '', pinned: true };
    const current = currentAssignmentFor(classrooms, now, { numberOf });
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

/**
 * ［授業］を開いたとき、行を開かなくても数（参加・提出・クリア）を読む課題の数の上限（#3849）。
 * 1 件ごとに名簿・提出・課題の 3 つを読むので、多くても 9 回の問い合わせで止める。
 */
const BOARD_SUMMARY_MAX = 3;

/**
 * ［授業］を開いたとき（presence を読んだとき）に、数を読む課題（#3849）。
 * 生徒がいる課題の行に「参加 N/32」を出すため、今日の課題（📌 か、授業日で決めたいまの課題。
 * 生徒は参加コードで参加するか、ここへ移ってくる）と、いま開いている生徒がいる課題（人数の多い順、
 * 同じなら一覧の順）を、合わせて `max` 件まで返す。アクティブな課題の一覧に無いものは返さない。
 * @param {Array<object>} classrooms - そのクラスのアクティブな課題（［授業］の並び）
 * @param {?Array<{seatNumber: number, classroomId: string}>} seats - presence の `seats`
 * @param {?object} today - 今日の課題（`streamTodayAssignment` の `classroom`）。無ければ null
 * @param {number} [max] - 上限
 * @returns {Array<object>} 数を読む課題
 */
const boardSummaryTargets = (classrooms, seats, today, max = BOARD_SUMMARY_MAX) => {
    const list = (classrooms || []).filter(isActive);
    const byId = new Map(list.map((classroom) => [classroom.classroomId, classroom]));
    const targets = [];
    const add = (id) => {
        const classroom = byId.get(id);
        if (classroom && !targets.includes(classroom)) targets.push(classroom);
    };
    if (today) add(today.classroomId);
    const counts = nowCountsByAssignment(seats);
    list.filter((classroom) => counts[classroom.classroomId] > 0)
        .map((classroom, index) => ({ classroom, index, count: counts[classroom.classroomId] }))
        .sort((a, b) => b.count - a.count || a.index - b.index)
        .forEach((entry) => add(entry.classroom.classroomId));
    return targets.slice(0, max);
};

export {
    BOARD_SUMMARY_MAX,
    PRESENCE_COLOR_COUNT,
    boardSummaryTargets,
    nowCountsByAssignment,
    pinnedTodayAssignment,
    presenceGrid,
    presenceLegend,
    streamTodayAssignment,
};
