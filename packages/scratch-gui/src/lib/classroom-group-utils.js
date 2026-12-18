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
 * 同じまとまりの中で 2 つの課題を比べる（先生の［授業］と生徒の課題の一覧で同じ決まりにする・#3874）。
 * - `past`（過ぎた課題）: 授業日の新しい順、同じ日は第何時の大きい順、その次は作った順の新しい順。
 * - `upcoming`（今日・先の課題）: 授業日の近い順、同じ日は第何時の小さい順、その次は作った順。
 * - `undecided`（授業日が未定）: 第何時の順、その次は作った順。
 * 第何時が分からない課題（標準課題でない・目録が読めない）は `number` を `Infinity` にする（番号のある課題の後ろ。
 * 過ぎた課題は向きが逆なので前）。`made` は作った順を表す値（先生は sortDate、生徒はサーバーの順）。
 * @param {string} kind - past / upcoming / undecided
 * @param {{date: string, number: number, made: (string|number)}} a - 比べる課題の鍵
 * @param {{date: string, number: number, made: (string|number)}} b - 比べる課題の鍵
 * @returns {number} a が先なら負
 */
const compareLessonOrder = (kind, a, b) => {
    const cmp = (x, y) => (x === y ? 0 : x < y ? -1 : 1);
    if (kind === 'past') return cmp(b.date, a.date) || cmp(b.number, a.number) || cmp(b.made, a.made);
    if (kind === 'upcoming') return cmp(a.date, b.date) || cmp(a.number, b.number) || cmp(a.made, b.made);
    return cmp(a.number, b.number) || cmp(a.made, b.made);
};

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
 * Sessions on the same day go by the unit's session number (`numberOf`), except the
 * past ones, which read newest first like the rest of the past; undecided ones go by
 * the session number, then sortDate (= the time they were made, oldest first).
 * @param {Array<object>} classrooms - assignments of the class
 * @param {Array<string>} topics - the class's topic list (order preserved)
 * @param {object} [options] - options
 * @param {object} [options.numberOf] - classroomId → session number of the standard assignment
 * @param {number} [options.now] - the current time (ms epoch; defaults to now)
 * @param {?string} [options.todayId] - the assignment the teacher pinned as today's (📌)
 * @returns {Array<{topic: ?string, classrooms: Array<object>, current: Array<object>, later: Array<object>}>}
 *     sections. `classrooms` is `current` followed by `later`.
 */
const buildAssignmentSections = (classrooms, topics, { numberOf = {}, now = Date.now(), todayId = null } = {}) => {
    const today = localDateKey(now);
    const keyOf = (c) => String(c.sortDate || c.createdAt || '');
    const dateOf = (c) => String(lessonDateKey(c) || '');
    const number = (c) => (Number.isInteger(numberOf[c.classroomId]) ? numberOf[c.classroomId] : Infinity);
    const keysOf = (c) => ({ date: dateOf(c), number: number(c), made: keyOf(c) });
    // 0 = 今日（📌 か授業日が今日）、1 = 過ぎた課題、2 = 先の日付、3 = 未定。
    // 保存期限の切れた課題は授業日が今日でも今日にしない（生徒の一覧に出ないため・#3875）。行には残す。
    const groupOf = (c) => {
        if (todayId && c.classroomId === todayId) return 0;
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
            const pa = todayId && a.classroomId === todayId ? 0 : 1;
            const pb = todayId && b.classroomId === todayId ? 0 : 1;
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

export { buildSidebarSections, buildAssignmentSections, compareLessonOrder };
