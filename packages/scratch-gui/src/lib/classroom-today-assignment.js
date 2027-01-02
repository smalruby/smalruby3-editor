/**
 * 先生の画面の「今日の課題」と［いまの様子］の判断（EPIC #2704・#2989・EPIC #5480）。
 * 今日の課題は、クラスの一覧・ストリーム・授業・全画面のどこでも `streamTodayAssignment` で決める。
 * 生徒の画面は `todayAssignmentOf`（classroom-class-assignments.js）が同じ決まりで決める。
 * 画面の決まりは docs/classroom/ui-ux.md の「クラスの課題を選ぶ」。
 */
import {
    currentAssignmentFor,
    dayNumber,
    isAssignmentExpired,
    isLessonDateUndecided,
    lessonDateKey,
    localDateKey,
} from './classroom-class-list-summary.js';
import { compareLessonOrder } from './classroom-group-utils.js';

/** ［いまの様子］で課題ごとに塗る色の数（`classroom-modal.css` の `.presenceColor0`〜）。 */
const PRESENCE_COLOR_COUNT = 6;

/** 今日の課題の授業日から、次の時間を提案するまでの日数（毎週の授業の、次の週の前に出る）。 */
const DEFAULT_NEXT_LESSON_DAYS = 5;

/**
 * 次の時間を提案するまでの日数。ビルドの値 `NEXT_LESSON_DAYS`、無い・読めないときは既定。
 * @returns {number} 日数（0 以上の整数）
 */
const nextLessonDays = () => {
    // Read as one expression, so webpack's DefinePlugin replaces it in the browser build.
    const fromBuild = process.env.NEXT_LESSON_DAYS || '';
    return /^\d+$/.test(fromBuild) ? Number(fromBuild) : DEFAULT_NEXT_LESSON_DAYS;
};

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
 * 生徒の一覧と同じ順（サーバーの `sortClassAssignments`: トピックの順 → 未定は後ろ → 授業日 → id）に並べる。
 * 授業日・第何時・名前が全部同じ課題が 2 つあるとき、`currentAssignmentFor` は先にあるほうを選ぶので、
 * 先生の一覧も同じ順にしてから渡し、先生と生徒の今日の課題を食い違わせない。
 * @param {?object} group - クラス（`topics`）
 * @param {Array<object>} classrooms - そのクラスの課題の一覧
 * @returns {Array<object>} 並べた新しい配列
 */
const inStudentOrder = (group, classrooms) => {
    const topics = (group && Array.isArray(group.topics) && group.topics) || [];
    const topicRank = (topic) => {
        if (!topic) return -1;
        const index = topics.indexOf(topic);
        return index < 0 ? topics.length : index;
    };
    const cmp = (x, y) => (x === y ? 0 : x < y ? -1 : 1);
    return (classrooms || [])
        .slice()
        .sort(
            (a, b) =>
                topicRank(a.topic) - topicRank(b.topic) ||
                cmp(isLessonDateUndecided(a), isLessonDateUndecided(b)) ||
                cmp(String(a.sortDate || ''), String(b.sortDate || '')) ||
                cmp(String(a.classroomId || ''), String(b.classroomId || '')),
        );
};

/**
 * 今日の課題。先生の画面はどこでもこれで決める（EPIC #5480）。📌 で決めた課題があればそれ、
 * 無ければ授業日がいちばん近い課題（`currentAssignmentFor`）。同じ日の課題が 2 つ以上あれば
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
    const current = currentAssignmentFor(inStudentOrder(group, classrooms), now, { numberOf });
    return current ? { classroom: current.classroom, date: current.date, pinned: false } : null;
};

/**
 * 使える課題（しまった・保存期限の切れた課題を除く）を、単元の順に並べる: 標準課題を先に、
 * 単元（トピック）の順 → 第何時 → 作った順 → id。
 * @param {?object} group - クラス（`topics`）
 * @param {Array<object>} classrooms - そのクラスの課題の一覧
 * @param {number} now - いまの時刻（ms epoch）
 * @param {object} numberOf - classroomId → 標準課題の第何時（`standardTimeNumbers`）
 * @returns {Array<object>} 並べた新しい配列
 */
const inUnitOrder = (group, classrooms, now, numberOf) => {
    const topics = (group && Array.isArray(group.topics) && group.topics) || [];
    const keysOf = (c) => {
        const topicIndex = topics.indexOf(c.topic);
        const number = Number.isInteger(numberOf[c.classroomId]) ? numberOf[c.classroomId] : Infinity;
        return {
            standard: number === Infinity ? 1 : 0,
            topic: topicIndex < 0 ? topics.length : topicIndex,
            number,
            made: String(c.sortDate || c.createdAt || ''),
            id: String(c.classroomId || ''),
        };
    };
    return (classrooms || [])
        .filter((c) => isActive(c) && !isAssignmentExpired(c, now))
        .map((classroom) => ({ classroom, keys: keysOf(classroom) }))
        .sort(
            ({ keys: a }, { keys: b }) =>
                a.standard - b.standard || a.topic - b.topic || compareLessonOrder('undecided', a, b),
        )
        .map((entry) => entry.classroom);
};

/**
 * 今日の課題が決まっていない（授業日の決まった課題も無い）ときに提案する課題（EPIC #5480 の A1）。
 * 単元のいちばん前の時間: 標準課題を先に、単元（トピック）の順 → 第何時 → 作った順 → id。
 * しまった課題と保存期限の切れた課題は選ばない（その次の時間になる）。
 * @param {?object} group - クラス（`topics`）
 * @param {Array<object>} classrooms - そのクラスの課題の一覧
 * @param {number} now - いまの時刻（ms epoch）
 * @param {object} [options] - options
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`）
 * @returns {?object} 課題。無ければ null
 */
const suggestFirstAssignment = (group, classrooms, now, { numberOf = {} } = {}) =>
    inUnitOrder(group, classrooms, now, numberOf)[0] || null;

/**
 * ［授業］の右に出す課題（EPIC #5786 の B2）: 先生が選んだ課題（まだ一覧にあれば）→ 今日の課題 →
 * 単元のいちばん前の時間 → 一覧のいちばん上。
 * @param {?object} group - クラス
 * @param {Array<object>} rows - そのクラスの課題（［授業］の並び）
 * @param {number} now - いまの時刻（ms epoch）
 * @param {object} [options] - options
 * @param {?string} [options.chosenId] - 先生が選んだ課題
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`）
 * @returns {?object} 課題。1 つも無ければ null
 */
const shownBoardAssignment = (group, rows, now, { chosenId = null, numberOf = {} } = {}) => {
    const chosen = chosenId && rows.find((c) => c.classroomId === chosenId);
    if (chosen) return chosen;
    const today = streamTodayAssignment(group, rows, now, { numberOf });
    return (today && today.classroom) || suggestFirstAssignment(group, rows, now, { numberOf }) || rows[0] || null;
};

/**
 * 今日の課題が前回の授業のものなら、その授業日（「前回 11/14 の課題」の印・EPIC #5480）。
 * 授業日の翌日から出す。授業日が無い・今日・これからなら null。先生の画面だけで使う。
 * @param {?{date: string}} today - 今日の課題（`streamTodayAssignment`）
 * @param {number} now - いまの時刻（ms epoch）
 * @returns {?string} 授業日（`YYYY-MM-DD`）
 */
const previousLessonDate = (today, now) =>
    today && today.date && today.date < localDateKey(now) ? today.date : null;

/**
 * 続きの週に提案する次の時間（EPIC #5480 の A6）。今日の課題の授業日から `nextLessonDays()` 日たつまでは null。
 * 次の時間は、今日の課題と同じ単元（トピック）で、授業日が未定か、今日かこれからの、いちばん前の課題。
 * 授業日が過ぎた課題は飛ばす。単元に残っていなければトピックなしの課題（あとから足したもの）を選び、
 * ほかの単元へは進まない。今日の課題にトピックが無ければ、トピックなし → ほかの単元の順に選ぶ。ただし今日の課題が
 * 標準課題なら、その前に同じ標準課題の単元の中（トピックなし → トピックあり）から選ぶ（時間を 1 つずつ選んで作った
 * クラスに、同じ題材の別の年度版があっても混ざらないように・#5550）。
 * @param {?object} group - クラス（`topics`）
 * @param {Array<object>} classrooms - そのクラスの課題の一覧
 * @param {?{classroom: object, date: string}} today - 今日の課題（`streamTodayAssignment`）
 * @param {number} now - いまの時刻（ms epoch）
 * @param {object} [options] - options
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`）
 * @param {object} [options.unitOf] - classroomId → 標準課題の単元の名前（`standardUnitNames`）
 * @returns {?{classroom: ?object, hasOthers: boolean}} 提案する課題。単元の最後なら `classroom` が null で、
 *   `hasOthers` は、ほかの単元にこれからの課題があるか。何も出さないときは null
 */
const nextLessonFrom = (group, classrooms, today, now, { numberOf = {}, unitOf = {} } = {}) => {
    if (!today || !today.date) return null;
    const todayKey = localDateKey(now);
    if (dayNumber(todayKey) - dayNumber(today.date) < nextLessonDays()) return null;
    const { classroomId, topic } = today.classroom;
    const coming = inUnitOrder(group, classrooms, now, numberOf).filter((c) => {
        const date = lessonDateKey(c);
        return c.classroomId !== classroomId && (!date || date >= todayKey);
    });
    const unit = !topic && unitOf[classroomId];
    const ofUnit = unit ? coming.filter((c) => unitOf[c.classroomId] === unit) : [];
    const sameUnit =
        ofUnit.find((c) => !c.topic) || ofUnit[0] || coming.find((c) => (c.topic || null) === (topic || null));
    const next = sameUnit || coming.find((c) => !topic || !c.topic) || null;
    if (!next && !topic) return null;
    return { classroom: next, hasOthers: !next && coming.length > 0 };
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
 * 生徒がいる課題の行に「参加 N/32」を出すため、今日の課題（📌 か、授業日がいちばん近い課題。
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
    DEFAULT_NEXT_LESSON_DAYS,
    PRESENCE_COLOR_COUNT,
    boardSummaryTargets,
    nextLessonDays,
    nextLessonFrom,
    nowCountsByAssignment,
    pinnedTodayAssignment,
    presenceGrid,
    presenceLegend,
    previousLessonDate,
    shownBoardAssignment,
    streamTodayAssignment,
    suggestFirstAssignment,
};
