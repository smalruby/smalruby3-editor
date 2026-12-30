/**
 * Pure helpers for the teacher sidebar's group (組) hierarchy.
 *
 * Sections come in two kinds:
 *   {kind: 'group', groupId, name, year, classrooms}   — a real group (組)
 *   {kind: 'className', className, classrooms}         — legacy grouping by
 *       class-name string for classrooms not assigned to any group
 */
import {
    isAssignmentExpired,
    isLessonDateUndecided,
    lessonDateKey,
    localDateKey,
} from './classroom-class-list-summary.js';

/**
 * Sort lessons within a section: assignment name, then newest first.
 * @param {Array<object>} classrooms - Classrooms of one section
 * @returns {Array<object>} Sorted copy
 */
const sortClassrooms = (classrooms) =>
    classrooms.slice().sort((a, b) => {
        const nameComp = (a.assignmentName || '').localeCompare(b.assignmentName || '', 'ja');
        if (nameComp !== 0) return nameComp;
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

/**
 * Build the sidebar sections from classrooms and groups.
 * Active groups are always shown (even when empty, so a freshly created
 * group is visible); archived groups are hidden along with their classes
 * only if the classes are archived too — classes of an archived group fall
 * back to the className sections so nothing silently disappears.
 * @param {Array<object>} classrooms - Teacher's classrooms (non-expired)
 * @param {Array<object>} groups - Teacher's groups
 * @returns {Array<object>} Ordered sections
 */
const buildSidebarSections = (classrooms, groups) => {
    const activeGroups = (groups || [])
        .filter((g) => g.status === 'active')
        .sort((a, b) => {
            if ((b.year || 0) !== (a.year || 0)) return (b.year || 0) - (a.year || 0);
            return (a.name || '').localeCompare(b.name || '', 'ja');
        });
    const activeGroupIds = new Set(activeGroups.map((g) => g.groupId));

    const byGroup = new Map();
    const ungrouped = [];
    for (const c of classrooms || []) {
        if (c.groupId && activeGroupIds.has(c.groupId)) {
            if (!byGroup.has(c.groupId)) byGroup.set(c.groupId, []);
            byGroup.get(c.groupId).push(c);
        } else {
            ungrouped.push(c);
        }
    }

    const sections = activeGroups.map((g) => ({
        kind: 'group',
        groupId: g.groupId,
        name: g.name,
        year: g.year,
        classrooms: sortClassrooms(byGroup.get(g.groupId) || []),
    }));

    const byClassName = new Map();
    for (const c of ungrouped) {
        const name = c.className || '';
        if (!byClassName.has(name)) byClassName.set(name, []);
        byClassName.get(name).push(c);
    }
    const classNames = Array.from(byClassName.keys()).sort((a, b) => a.localeCompare(b, 'ja'));
    for (const name of classNames) {
        sections.push({
            kind: 'className',
            className: name,
            classrooms: sortClassrooms(byClassName.get(name)),
        });
    }
    return sections;
};

/**
 * 同じまとまりの中で 2 つの課題を比べる（先生の［授業］と生徒の課題の一覧で同じ決まりにする・#3874・#4140）。
 * - `upcoming`（今日・先の課題）: 授業日の近い順、同じ日は第何時の小さい順、名前の順、作った順、`classroomId` の順。
 *   第何時と名前の順は、今日の課題の決め方（`currentAssignmentFor`）と同じなので、今日のまとまりの先頭は今日の課題になる。
 * - `past`（過ぎた課題）: `upcoming` と同じ鍵をすべて逆の向きで（新しい順、同じ日は第何時の大きい順・名前の逆の順）。
 * - `undecided`（授業日が未定）: 第何時の順、作った順、`classroomId` の順（名前は使わない）。
 * 第何時が分からない課題（標準課題でない・目録が読めない）は `number` を `Infinity` にする（番号のある課題の後ろ。
 * 過ぎた課題は向きが逆なので前）。`made` は作った順を表す値（先生は sortDate、生徒はサーバーの順）。
 * 最後の `id`（`classroomId`）の段で、先生（/classrooms の応答の順）と生徒（サーバーの順）の違いに左右されずに決まる。
 * @param {string} kind - past / upcoming / undecided
 * @param {{date: string, number: number, name: string, made: (string|number), id: string}} a - 比べる課題の鍵
 * @param {{date: string, number: number, name: string, made: (string|number), id: string}} b - 比べる課題の鍵
 * @returns {number} a が先なら負
 */
const compareLessonOrder = (kind, a, b) => {
    const cmp = (x, y) => (x === y ? 0 : x < y ? -1 : 1);
    const lesson = (x, y) =>
        cmp(x.date, y.date) ||
        cmp(x.number, y.number) ||
        cmp(x.name, y.name) ||
        cmp(x.made, y.made) ||
        cmp(x.id, y.id);
    if (kind === 'past') return lesson(b, a);
    if (kind === 'upcoming') return lesson(a, b);
    return cmp(a.number, b.number) || cmp(a.made, b.made) || cmp(a.id, b.id);
};

/**
 * 先生の課題を `compareLessonOrder` で比べるための鍵（［授業］と採点簿の列で同じものを使う・#5329）。
 * 名前は、今日の課題の決め方（`currentAssignmentFor`）と同じ値（#4140）。
 * @param {object} classroom - 課題（`{classroomId, assignmentName, className, sortDate, createdAt, lessonDateUndecided}`）
 * @param {object} [numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`）
 * @returns {{date: string, number: number, name: string, made: string, id: string}} 比べる鍵
 */
const lessonOrderKeys = (classroom, numberOf = {}) => ({
    date: String(lessonDateKey(classroom) || ''),
    number: Number.isInteger(numberOf[classroom.classroomId]) ? numberOf[classroom.classroomId] : Infinity,
    name: classroom.assignmentName || classroom.className || '',
    made: String(classroom.sortDate || classroom.createdAt || ''),
    id: String(classroom.classroomId || ''),
});

/**
 * Build the assignment board sections for one class (Google Classroom
 * style): assignments without a topic come first with no heading (topics
 * are opt-in — interview Q5), then one section per class topic. Topics that
 * only exist on assignments (stale after a class-list edit) are appended so
 * nothing disappears from the board.
 *
 * Inside a section the order is the same as the student's list of the class's
 * assignments (#3808・#3809), so the teacher sees what the students see:
 * 1. `current`: today's assignment (📌 `todayId`, or the lesson date is today), then the
 *    assignments whose lesson date is before today, newest first.
 * 2. `later`: 「これからの課題」 — lesson dates after today (nearest first), then the
 *    undecided ones (`lessonDateUndecided`, #3470).
 * Sessions on the same day go by the unit's session number (`numberOf`), then the name
 * (like `currentAssignmentFor`), sortDate and the classroomId, except the past ones,
 * which use the same keys the other way round (newest first like the rest of the past);
 * undecided ones go by the session number, then sortDate (= the time they were made,
 * oldest first), then the classroomId (`compareLessonOrder`・#4140).
 * Without 📌, the current assignment (`currentId`: today's lesson, or the nearest lesson date,
 * `streamTodayAssignment`) comes first in the same way, because the student list shows it in the band
 * at the top. Otherwise, on a day without a lesson today, the sessions of its day would be the other way
 * round on the two screens: the teacher's past ones newest first (第 2 時 → 第 1 時), the student's band
 * 第 1 時 above the row 第 2 時 (#4364).
 * @param {Array<object>} classrooms - assignments of the class
 * @param {Array<string>} topics - the class's topic list (order preserved)
 * @param {object} [options] - options
 * @param {object} [options.numberOf] - classroomId → session number of the standard assignment
 * @param {number} [options.now] - the current time (ms epoch; defaults to now)
 * @param {?string} [options.todayId] - the assignment the teacher pinned as today's (📌)
 * @param {?string} [options.currentId] - the current assignment when nothing is pinned (used only without `todayId`)
 * @returns {Array<{topic: ?string, classrooms: Array<object>, current: Array<object>, later: Array<object>}>}
 *     sections. `classrooms` is `current` followed by `later`.
 */
const buildAssignmentSections = (
    classrooms,
    topics,
    { numberOf = {}, now = Date.now(), todayId = null, currentId = null } = {},
) => {
    const today = localDateKey(now);
    // いちばん上に置く課題: 今日の課題（生徒の一覧の帯に出る課題・#4364）。
    const topId = todayId || currentId;
    const dateOf = (c) => String(lessonDateKey(c) || '');
    const keysOf = (c) => lessonOrderKeys(c, numberOf);
    // 0 = 今日（📌 か授業日が今日）、1 = 過ぎた課題、2 = 先の日付、3 = 未定。
    // 保存期限の切れた課題は授業日が今日でも今日にしない（生徒の一覧に出ないため・#3875）。行には残す。
    const groupOf = (c) => {
        if (topId && c.classroomId === topId) return 0;
        if (isLessonDateUndecided(c)) return 3;
        const date = dateOf(c);
        if (date === today) return isAssignmentExpired(c, now) ? 1 : 0;
        return date < today ? 1 : 2;
    };
    const compare = (a, b) => {
        const ga = groupOf(a);
        const gb = groupOf(b);
        if (ga !== gb) return ga - gb;
        if (ga === 0) {
            const pa = topId && a.classroomId === topId ? 0 : 1;
            const pb = topId && b.classroomId === topId ? 0 : 1;
            return pa - pb || compareLessonOrder('upcoming', keysOf(a), keysOf(b));
        }
        return compareLessonOrder(ga === 1 ? 'past' : ga === 2 ? 'upcoming' : 'undecided', keysOf(a), keysOf(b));
    };
    const sectionOf = (topic, list) => {
        const sorted = list.slice().sort(compare);
        const current = sorted.filter((c) => groupOf(c) <= 1);
        const later = sorted.filter((c) => groupOf(c) >= 2);
        return { topic, classrooms: [...current, ...later], current, later };
    };
    const sections = [];
    const untopiced = classrooms.filter((c) => !c.topic);
    if (untopiced.length > 0) {
        sections.push(sectionOf(null, untopiced));
    }
    for (const topic of topics || []) {
        sections.push(
            sectionOf(
                topic,
                classrooms.filter((c) => c.topic === topic),
            ),
        );
    }
    const known = new Set(topics || []);
    const strayTopics = [...new Set(classrooms.filter((c) => c.topic && !known.has(c.topic)).map((c) => c.topic))];
    for (const topic of strayTopics) {
        sections.push(
            sectionOf(
                topic,
                classrooms.filter((c) => c.topic === topic),
            ),
        );
    }
    return sections;
};

export { buildSidebarSections, buildAssignmentSections, compareLessonOrder, lessonOrderKeys };
