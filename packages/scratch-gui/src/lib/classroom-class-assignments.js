/**
 * 生徒の「課題の一覧」（クラスの課題を選ぶ・EPIC #2704）の判断。
 *
 * 生徒は参加した課題と同じクラス（学級）のほかの課題を一覧から選んで移る。サーバー
 * （`GET /classrooms/{id}/class-assignments`）はトピックはクラスの順・トピックの中は授業日の古い順で返す。
 * 画面では「今日の課題」の帯 → 過ぎた課題の新しい順 → 閉じた「これからの課題」に並べかえる
 * （`classAssignmentGroups`）。画面の決まりは docs/classroom/ui-ux.md の「クラスの課題を選ぶ」。
 */
import {
    currentAssignmentFor,
    isLessonDateUndecided,
    lessonDateKey,
    localDateKey,
} from './classroom-class-list-summary.js';
import { compareLessonOrder } from './classroom-group-utils.js';

/** 一覧の状態（自分の席番号での状態）。 */
const CLASS_ASSIGNMENT_STATUSES = ['todo', 'inProgress', 'submitted', 'returned'];

/**
 * クラスの課題の一覧をトピックごとの節に分ける。トピックなしは先頭、トピックはクラスの `topics` の順、
 * クラスの一覧に無いトピック（消された・名前が変わった）はその後ろ。節の中はサーバーの順のまま。
 * @param {?object} data - class-assignments の応答
 * @returns {Array<{topic: ?string, assignments: Array<object>}>} 節（課題が無ければ空）
 */
const classAssignmentSections = (data) =>
    sectionsByTopic(
        (data && Array.isArray(data.assignments) && data.assignments) || [],
        (data && Array.isArray(data.topics) && data.topics) || [],
    );

/**
 * 課題をトピックごとの節に分ける（`classAssignmentSections` の中身）。節の中は渡した順のまま。
 * @param {Array<object>} assignments - 課題
 * @param {Array<string>} topics - クラスのトピックの順
 * @returns {Array<{topic: ?string, assignments: Array<object>}>} 節
 */
const sectionsByTopic = (assignments, topics) => {
    const byTopic = new Map();
    for (const item of assignments) {
        const topic = item && item.topic ? item.topic : null;
        if (!byTopic.has(topic)) byTopic.set(topic, []);
        byTopic.get(topic).push(item);
    }
    const rank = (topic) => {
        if (topic === null) return -1;
        const index = topics.indexOf(topic);
        return index < 0 ? topics.length : index;
    };
    return [...byTopic.keys()]
        .map((topic, order) => ({ topic, order }))
        .sort((a, b) => rank(a.topic) - rank(b.topic) || a.order - b.order)
        .map(({ topic }) => ({ topic, assignments: byTopic.get(topic) }));
};

/**
 * 一覧の課題の授業日が未定か（標準課題から作った課題など。`sortDate` には作った時刻が入っている）。
 * @param {?object} item - 一覧の課題
 * @returns {boolean} 未定なら true
 */
const isClassAssignmentDateUndecided = (item) => isLessonDateUndecided(item);

/**
 * 「今日の課題」。先生が 📌 で決めた課題（一覧にあるとき）。決めていなければ、先生の［ストリーム］の
 * 「今日の課題」（`streamTodayAssignment`）と同じ決め方（授業日が今日・いちばん近い。授業日が未定の課題は選ばない。同じ日なら
 * 第何時の小さいもの・#3920）で決めた課題。
 * @param {?object} data - class-assignments の応答
 * @param {number} now - いまの時刻（ms epoch）
 * @param {object} [options] - options
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`。目録が読めなければ空）
 * @returns {?{assignment: object, pinned: boolean}} 今日の課題。課題が無ければ null
 */
const todayAssignmentOf = (data, now, { numberOf = {} } = {}) => {
    const assignments = (data && Array.isArray(data.assignments) && data.assignments) || [];
    if (assignments.length === 0) return null;
    if (data.todayAssignmentId) {
        const pinned = assignments.find((a) => a.classroomId === data.todayAssignmentId);
        if (pinned) return { assignment: pinned, pinned: true };
    }
    const current = currentAssignmentFor(
        // 一覧の `status` は自分の状態（アーカイブの印ではない）。一覧の課題はどれも active。
        // 授業日が未定の課題（`lessonDateUndecided`）は、先生の「今日の課題」と同じく選ばない（#3604）。
        assignments.map((a) => ({
            classroomId: a.classroomId,
            sortDate: a.sortDate,
            lessonDateUndecided: isClassAssignmentDateUndecided(a),
            assignmentName: a.name || '',
        })),
        now,
        { numberOf },
    );
    if (!current) return null;
    const assignment = assignments.find((a) => a.classroomId === current.classroom.classroomId);
    return { assignment, pinned: false };
};

/**
 * 生徒の「課題の一覧」の並び（#3808）。生徒は「いちばん上が今日の授業」と思って押すので、
 * 1. 今日の課題（`todayAssignmentOf`。📌 か、授業日が今日）は一覧の上の帯にだけ出す（一覧の行から外す）。
 * 2. 授業日が今日かそれより前の課題（過ぎた課題）を**新しい順**に並べる。授業日が今日の課題（帯に出なかったもの）は
 *    いちばん上で、先生の［授業］の今日のまとまりと同じく第何時の小さい順（#3908）。
 * 3. 授業日が先の課題と未定の課題は「これからの課題」にまとめる（画面では閉じておく）。先の課題は
 *    授業日の近い順、未定の課題はその後ろに第何時の順で並べる。
 * 同じ授業日の課題は、先生の［授業］（`buildAssignmentSections`）と同じ `compareLessonOrder` で第何時の順に並べる
 * （今日の課題と先の課題は小さい順、今日より前の課題は大きい順・#3874・#3908）。第何時が同じ・分からない課題は、
 * 名前の順（今日の課題の決め方と同じ。今日より前は逆の順）、最後は classroomId で決める（#4140）。
 * どちらもトピックの節に分け、トピックはクラスの順（`classAssignmentSections` と同じ）。
 * 「授業をした課題か」は授業日で決める（生徒の参加の記録で決める形は、あとの EPIC）。
 * @param {?object} data - class-assignments の応答
 * @param {number} now - いまの時刻（ms epoch）
 * @param {?string} [timeZone] - 時間帯（テスト用。null / 省略で利用者の時間帯）
 * @param {object} [options] - options
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`。目録が読めなければ空）
 * 帯の課題の授業日が今日でないとき（今日の授業日の課題が無い日・📌 で別の日の課題を今日にしたとき）は、
 * 帯に授業日を添えるため `today.dateLabel` に「月/日」を入れる（今日なら null・#4364）。
 * @returns {{today: ?{assignment: object, pinned: boolean, dateLabel: ?string},
 *   past: Array<{topic: ?string, assignments: Array<object>}>,
 *   later: Array<{topic: ?string, assignments: Array<object>}>, laterCount: number}} 帯・過ぎた課題・これからの課題
 */
const classAssignmentGroups = (data, now, timeZone, { numberOf = {} } = {}) => {
    const assignments = (data && Array.isArray(data.assignments) && data.assignments) || [];
    const topics = (data && Array.isArray(data.topics) && data.topics) || [];
    const today = todayAssignmentOf(data, now, { numberOf });
    const todayKey = localDateKey(now, timeZone);
    const todayId = today ? today.assignment.classroomId : null;
    const past = [];
    const upcoming = [];
    const undecided = [];
    const numberOfItem = (item) =>
        numberOf && Number.isInteger(numberOf[item.classroomId]) ? numberOf[item.classroomId] : Infinity;
    assignments.forEach((item, order) => {
        if (!item || item.classroomId === todayId) return;
        const key = isClassAssignmentDateUndecided(item) ? null : lessonDateKey(item, timeZone);
        // 作った順は、サーバーの順（トピックの中は授業日の古い順・同じ日は作った順）で表す。
        const entry = {
            item,
            date: key || '',
            number: numberOfItem(item),
            name: item.name || '',
            made: order,
            id: String(item.classroomId || ''),
        };
        if (!key) undecided.push(entry);
        else if (key <= todayKey) past.push(entry);
        else upcoming.push(entry);
    });
    // 授業日が今日の課題（📌 で別の課題を今日にしたときや、授業日が今日の課題が 2 つ以上あるときに帯に出なかったもの）は、
    // 先生の［授業］の今日のまとまりと同じく第何時の小さい順でいちばん上に置く（#3908）。
    // 今日より前の課題は新しい順（同じ日は第何時の大きい順）。
    past.sort((a, b) => {
        const ta = a.date === todayKey ? 0 : 1;
        const tb = b.date === todayKey ? 0 : 1;
        if (ta !== tb) return ta - tb;
        return compareLessonOrder(ta === 0 ? 'upcoming' : 'past', a, b);
    });
    upcoming.sort((a, b) => compareLessonOrder('upcoming', a, b));
    undecided.sort((a, b) => compareLessonOrder('undecided', a, b));
    const later = [...upcoming, ...undecided].map((e) => e.item);
    const todayItemKey =
        today && !isClassAssignmentDateUndecided(today.assignment) ? lessonDateKey(today.assignment, timeZone) : null;
    return {
        today: today && {
            ...today,
            dateLabel:
                todayItemKey && todayItemKey !== todayKey
                    ? lessonDateLabel(today.assignment.sortDate, timeZone)
                    : null,
        },
        past: sectionsByTopic(
            past.map((e) => e.item),
            topics,
        ),
        later: sectionsByTopic(later, topics),
        laterCount: later.length,
    };
};

/**
 * 一覧を出せるか（クラスに属する課題で、クラスに課題がある）。v1 の課題では出さない。
 * @param {?object} data - class-assignments の応答
 * @returns {boolean} 出せるなら true
 */
const isClassAssignmentsAvailable = (data) =>
    !!(data && data.groupId && Array.isArray(data.assignments) && data.assignments.length > 0);

/**
 * 2 つの課題の授業の前後を比べる（生徒のストリームの「前回」・#3901）。授業日 → 第何時 → 名前 → サーバーの順。
 * 第何時と名前の順は、今日の課題の選び方（`currentAssignmentFor`）と同じ（第何時が分からない課題は番号のある課題の後ろ）。
 * @param {{key: string, number: number, name: string, made: number}} a - 比べる課題の鍵
 * @param {{key: string, number: number, name: string, made: number}} b - 比べる課題の鍵
 * @returns {number} a が先の授業なら負、後なら正
 */
const compareLessonRank = (a, b) => {
    const cmp = (x, y) => (x === y ? 0 : x < y ? -1 : 1);
    return cmp(a.key, b.key) || cmp(a.number, b.number) || cmp(a.name, b.name) || cmp(a.made, b.made);
};

/**
 * 授業の前後を比べる鍵（`compareLessonRank` に渡す）。
 * @param {object} item - 一覧の課題
 * @param {number} made - サーバーの順
 * @param {object} options - options
 * @param {string} [options.timeZone] - 時間帯
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時
 * @returns {{item: object, key: ?string, number: number, name: string, made: number}} 鍵
 */
const lessonRankOf = (item, made, { timeZone, numberOf }) => ({
    item,
    key: lessonDateKey(item, timeZone),
    number: numberOf && Number.isInteger(numberOf[item.classroomId]) ? numberOf[item.classroomId] : Infinity,
    name: item.name || '',
    made,
});

/**
 * いま開いている課題とは別の「今日の課題」（#6019）。提出の確認で「今日の課題は『…』です」と言うときに使う。
 * 開いている課題のほうが後の授業だと分かるとき（先生が前の課題を 📌 にした・同じ日の次の時間を開いている）は、
 * 「前の時間の課題」と言えないので無しにする。授業の無い日に選ばれる、授業日がこれからの課題も、今日の課題とは言わない
 * （先生が 📌 で決めたものは別）。
 * @param {?object} data - class-assignments の応答
 * @param {object} options - いまの状態
 * @param {?string} options.currentClassroomId - いま開いている課題
 * @param {number} options.now - いまの時刻（ms epoch）
 * @param {string} [options.timeZone] - 時間帯（テスト用。既定は利用者の時間帯）
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時
 * @returns {?object} 今日の課題。開いている課題がそれか、分からなければ null
 */
const laterTodayOf = (data, { currentClassroomId, now, timeZone, numberOf = {} }) => {
    if (!isClassAssignmentsAvailable(data)) return null;
    const { assignment: today, pinned } = todayAssignmentOf(data, now, { numberOf }) || {};
    if (!today || today.classroomId === currentClassroomId) return null;
    if (!pinned && lessonDateKey(today, timeZone) > localDateKey(now, timeZone)) return null;
    const open = data.assignments.find((a) => a && a.classroomId === currentClassroomId);
    if (!open || [open, today].some(isClassAssignmentDateUndecided)) return today;
    const [openRank, todayRank] = [open, today].map((item) =>
        lessonRankOf(item, data.assignments.indexOf(item), { timeZone, numberOf }),
    );
    return openRank.key && todayRank.key && compareLessonRank(openRank, todayRank) > 0 ? null : today;
};

/**
 * 授業日の「月/日」（利用者の時間帯）。
 * @param {?string} sortDate - 課題の並び順キー（授業日）
 * @param {string} [timeZone] - 時間帯（テスト用。既定は利用者の時間帯）
 * @returns {?string} 「10/27」。日付でなければ null（授業日が未定の課題は呼ぶ側が
 *   `isClassAssignmentDateUndecided` で分けて、この関数を呼ばない）
 */
const lessonDateLabel = (sortDate, timeZone) => {
    const key = lessonDateKey({ sortDate }, timeZone);
    if (!key) return null;
    const [, m, d] = key.split('-').map(Number);
    return `${m}/${d}`;
};

/**
 * 生徒のホーム「クラスのストリーム」（#3810）。どの課題の参加コードで入っても、参加の完了とおかえりなさいで
 * いちばん上に今日の課題（`todayAssignmentOf`）を出し、その下に「前回」の課題を出す。
 * 生徒は「いちばん上が今日の授業」と思って押し、題名を読まないため。
 * - 今日の課題の札: 自分がまだ取り組んでいなければ「新しい課題」（`new`）、取り組み中・提出済みなら
 *   「前回のつづき」（`continue`）。いま開いている課題に今日参加したばかり（`joinedToday`）なら、
 *   参加の記録があっても「新しい課題」とする（参加したことで状態が取り組み中になるため）。
 * - 前回: 今日の課題を除いた、授業日が今日かそれより前の課題のうち、いちばん新しいもの（同じ日なら第何時の大きいもの。
 *   第何時が分からなければ名前順の後ろ。今日の課題の選び方と同じ順・#3901）。
 *   授業日が未定の課題は前回にしない。無ければ null（1 回目の授業）。その席で前回に取り組んだ記録が無い（状態が
 *   「まだ」。休んだ生徒・新しく座った席）ときも null（#3864）。いま開いている課題が、📌 で今日の課題にした課題より
 *   後の授業日のときも、その課題を前回にしない（「いまの課題」で出す・#3897）。今日の課題と同じ授業日で後の時間
 *   （第何時）の課題は、開いていても取り組んでいても前回にしない（#3901・#4195。開いていれば「いまの課題」で出す）。
 *   今日の課題より後の授業でその席がまだ取り組んでいない課題も前回にしない。これらは先に候補から外し、残りでいちばん新しいものを前回にする
 *   （今日より前に取り組んだ課題を前回に出す・#4141）。
 * - いまの課題（`current`・#3854）: いま開いている課題が今日の課題でも前回でもないときだけ、その課題。
 *   ほかのときは null（今日の課題・前回のカードが、いまの課題を出している）。いまの課題の保存期限が切れた
 *   （応答の `currentExpired`・#3877）ときも null。
 * @param {?object} data - class-assignments の応答
 * @param {object} options - いまの状態
 * @param {?string} options.currentClassroomId - いま開いている課題
 * @param {boolean} [options.joinedToday] - いま開いている課題に今日参加した
 * @param {number} options.now - いまの時刻（ms epoch）
 * @param {string} [options.timeZone] - 時間帯（テスト用。既定は利用者の時間帯）
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（今日の課題を決めるため・#3920）
 * @returns {?{today: {assignment: object, pinned: boolean, kind: string, isCurrent: boolean, dateLabel: ?string},
 *   previous: ?{assignment: object, isCurrent: boolean, dateLabel: ?string, needsSubmit: boolean},
 *   current: ?{assignment: object, isCurrent: boolean, dateLabel: ?string}}}
 *   ストリーム。クラスの課題でない・今日の課題が決まらないときは null（いまの画面のまま）
 */
const classStreamOf = (data, { currentClassroomId, joinedToday = false, now, timeZone, numberOf = {} }) => {
    if (!isClassAssignmentsAvailable(data)) return null;
    const today = todayAssignmentOf(data, now, { numberOf });
    if (!today) return null;
    const todayItem = today.assignment;
    const todayIsCurrent = todayItem.classroomId === currentClassroomId;
    const started =
        todayItem.status === 'submitted' ||
        todayItem.status === 'returned' ||
        (todayItem.status === 'inProgress' && !(todayIsCurrent && joinedToday));
    const dateLabelOf = (item) =>
        isClassAssignmentDateUndecided(item) ? null : lessonDateLabel(item.sortDate, timeZone);
    const todayKey = localDateKey(now, timeZone);
    // 授業の前後の鍵（#3901）。授業日 → 第何時 → 名前 → サーバーの順。同じ日の課題の前後を、今日の課題の選び方
    // （`currentAssignmentFor`: 第何時の小さいもの、分からなければ名前順）と同じ順で決める。
    const orderOf = (item, made) => lessonRankOf(item, made, { timeZone, numberOf });
    const isAfter = (a, b) => compareLessonRank(a, b) > 0;
    const isTodo = (item) => !item.status || item.status === 'todo';
    const todayEntry = orderOf(todayItem, data.assignments.indexOf(todayItem));
    let previous = null;
    data.assignments.forEach((item, order) => {
        if (!item || item.classroomId === todayItem.classroomId || isClassAssignmentDateUndecided(item)) return;
        const entry = orderOf(item, order);
        if (!entry.key || entry.key > todayKey) return;
        // 今日の課題より後の授業の課題（#3897・#3901・#4141）: 先生が前の授業日の課題を 📌 で今日の課題にした、
        // または同じ授業日の前の時間の課題が今日の課題になった（📌 でも、📌 が無く第何時の小さいほうを選んだときも）。
        // - いま開いている課題なら「前回」ではないので候補から外し、下の「いまの課題」で出す。
        // - その席でまだ取り組んでいない課題（同じ日の後の時間でまだ授業をしていないなど）も候補から外す。
        // - 今日の課題と同じ授業日の後の時間の課題は、取り組んでいても外す（#4195）: 第 2 時に取り組んでから第 1 時
        //   （今日の課題）へ移った席に「前回 {今日}」の第 2 時を出すと、前回が今日の授業より後になり、今日より前に
        //   取り組んだ課題がストリームから消えるため。第 2 時へは課題の一覧から戻る。
        // どれも先に外してから、残りでいちばん新しいものを前回にする（外したあとに、今日より前に取り組んだ課題を
        // 前回に出すため・#4141）。今日の課題の授業日が未定・読めない（鍵が null）ときは、後とは言えないので外さない。
        if (
            todayEntry.key &&
            isAfter(entry, todayEntry) &&
            (entry.key === todayEntry.key || item.classroomId === currentClassroomId || isTodo(item))
        ) {
            return;
        }
        if (!previous || isAfter(entry, previous)) previous = entry;
    });
    // その席で前回の課題に取り組んだ記録が無い（休んだ・新しく座った席。状態が「まだ」）なら、前回を出さない（#3864）。
    // 出すと、今日の課題の前に、取り組んでいない前回を出さないといけないように見えるため（さらに前の課題へもさかのぼらない）。
    if (previous && isTodo(previous.item)) previous = null;
    const needsSubmitOf = (item) => item.status !== 'submitted' && item.status !== 'returned';
    // いま開いている課題が今日の課題でも前回でもないとき（#3854）: その課題も出さないと、続ける・出すができない。
    // 一覧に無い（アーカイブされた・読み違い）ときも、名前はセッションのもので出せるので classroomId だけで返す。
    // いまの課題の保存期限が切れた（`currentExpired`・#3877）ときは出さない: もう続けることも出すこともできず、
    // 生徒は今日の課題のカードか一覧から、期限内の課題へ移る。
    let current = null;
    if (
        currentClassroomId &&
        !data.currentExpired &&
        !todayIsCurrent &&
        !(previous && previous.item.classroomId === currentClassroomId)
    ) {
        const item = data.assignments.find((a) => a && a.classroomId === currentClassroomId);
        // 「前回」と違い needsSubmit を持たない（#3916）: いまの課題を出せるかは、モーダルがセッションの提出の状態と
        // レッスンから決める。一覧は開いたときに読んだものなので、その場で出したあとに古くなるため。
        current = item
            ? { assignment: item, isCurrent: true, dateLabel: dateLabelOf(item) }
            : { assignment: { classroomId: currentClassroomId }, isCurrent: true, dateLabel: null };
    }
    return {
        today: {
            assignment: todayItem,
            pinned: today.pinned,
            kind: started ? 'continue' : 'new',
            isCurrent: todayIsCurrent,
            dateLabel: dateLabelOf(todayItem),
        },
        previous: previous
            ? {
                  assignment: previous.item,
                  isCurrent: previous.item.classroomId === currentClassroomId,
                  dateLabel: dateLabelOf(previous.item),
                  needsSubmit: needsSubmitOf(previous.item),
              }
            : null,
        current,
    };
};

/**
 * クラスのストリームと「課題の一覧」のリンクを出す生徒の画面か: 参加完了・おかえりなさいと、参加した直後・
 * 移った直後の課題パネル（課題のページがある課題・#3846）。「課題を見る」から開き直した課題パネルは作業の途中なので除く。
 * @param {string} phase - クラスの画面の phase
 * @param {boolean} assignmentReopened - 課題パネルを「課題を見る」から開き直した
 * @returns {boolean} ストリームの画面なら true
 */
const isClassStreamPhase = (phase, assignmentReopened) =>
    phase === 'student-joined' ||
    phase === 'student-status' ||
    (phase === 'student-assignment' && !assignmentReopened);

/**
 * 課題の一覧の「もどる」の行き先: 開いた元のストリームの画面。ほかの画面から開いたときはおかえりなさい。
 * @param {string} phase - 一覧を開いたときの phase
 * @param {boolean} assignmentReopened - 課題パネルを「課題を見る」から開き直した
 * @returns {string} もどる先の phase
 */
const classAssignmentsBackPhaseOf = (phase, assignmentReopened) =>
    isClassStreamPhase(phase, assignmentReopened) ? phase : 'student-status';

/**
 * 参加した時刻が、今日（利用者の時間帯）か。
 * @param {?string} joinedAt - 参加した時刻（ISO）
 * @param {number} now - いまの時刻（ms epoch）
 * @param {string} [timeZone] - 時間帯（テスト用）
 * @returns {boolean} 今日なら true
 */
const isJoinedOn = (joinedAt, now, timeZone) => {
    const ms = typeof joinedAt === 'string' ? Date.parse(joinedAt) : NaN;
    if (Number.isNaN(ms)) return false;
    return localDateKey(ms, timeZone) === localDateKey(now, timeZone);
};

/**
 * 課題を移る前に確かめるか。作品を開いたあとに変えていれば確かめる（提出済みでも、提出のあとに
 * 変えていれば出していない変更がある）。変えていない・提出してから変えていなければ、確かめずに移る。
 * @param {object} input - いまの状態
 * @param {boolean} input.projectChanged - 作品を開いたあとに変更がある（提出しても消えない）
 * @param {boolean} [input.unchangedSinceSubmit] - 提出してから変えていない（isUnchangedSinceSubmit）
 * @returns {boolean} 確かめるなら true
 */
const switchConfirmNeeded = ({ projectChanged, unchangedSinceSubmit = false }) =>
    !!projectChanged && !unchangedSinceSubmit;

/**
 * 移る前の確認の本文を「提出したあとの変更」の文にするか。いまの課題が提出済み・返却済みなら true。
 * 提出の状態（サーバーから読んだもの）がまだ無いあいだ（課題を移った直後など）は、一覧のその課題の状態で決める。
 * @param {object} input - いまの状態
 * @param {?string} input.submissionStatus - いまの課題の提出の状態（submitted / returned / null）
 * @param {?object} input.classAssignments - クラスの課題の一覧
 * @param {?string} input.classroomId - いまの課題
 * @returns {boolean} 提出済み・返却済みなら true
 */
const switchFromSubmitted = ({ submissionStatus, classAssignments, classroomId } = {}) => {
    const submitted = (status) => status === 'submitted' || status === 'returned';
    if (submitted(submissionStatus)) return true;
    if (submissionStatus || !classroomId) return false;
    const assignments = (classAssignments && classAssignments.assignments) || [];
    const current = assignments.find((item) => item && item.classroomId === classroomId);
    return !!current && submitted(current.status);
};

// --- クラスごとの classSeatId（smalruby:classroom:classSeatIds）---

const groupKey = (groupId) => `group:${groupId}`;

/**
 * localStorage の値を読む。形のちがうものは捨てる。
 * @param {?string} raw - localStorage の文字列
 * @returns {object} キー → {seatNumber, classSeatId}
 */
const parseClassSeatIds = (raw) => {
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return {};
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result = {};
    for (const [key, value] of Object.entries(parsed)) {
        if (
            key.startsWith('group:') &&
            value &&
            Number.isInteger(value.seatNumber) &&
            typeof value.classSeatId === 'string' &&
            value.classSeatId
        ) {
            result[key] = { seatNumber: value.seatNumber, classSeatId: value.classSeatId };
        }
    }
    return result;
};

/**
 * クラスの印を残す。
 * @param {object} ids - いまの値
 * @param {?string} groupId - クラス
 * @param {number} seatNumber - 出席番号
 * @param {?string} classSeatId - 印
 * @returns {object} 新しい値
 */
const rememberClassSeatIdIn = (ids, groupId, seatNumber, classSeatId) => {
    if (!groupId || !Number.isInteger(seatNumber) || typeof classSeatId !== 'string' || !classSeatId) return ids;
    return { ...ids, [groupKey(groupId)]: { seatNumber, classSeatId } };
};

/**
 * 同じクラスに**同じ出席番号**で参加するときだけ印を返す（共用の PC で別の生徒の印を渡さないため）。
 * @param {object} ids - いまの値
 * @param {?string} groupId - クラス
 * @param {number} seatNumber - 参加する出席番号
 * @returns {?string} 印。無ければ null
 */
const recallClassSeatIdFrom = (ids, groupId, seatNumber) => {
    const entry = groupId && ids && ids[groupKey(groupId)];
    return entry && entry.seatNumber === seatNumber ? entry.classSeatId : null;
};

/**
 * 「出席番号がちがう」で空けた番号・先生に退室させられた番号の印を消す（自分の番号ではなかったため）。
 * @param {object} ids - いまの値
 * @param {?string} groupId - クラス
 * @param {number} seatNumber - 空けた番号
 * @returns {object} 新しい値
 */
const forgetClassSeatIdIn = (ids, groupId, seatNumber) => {
    const key = groupId && groupKey(groupId);
    if (!key || !ids[key] || ids[key].seatNumber !== seatNumber) return ids;
    const next = { ...ids };
    delete next[key];
    return next;
};

/**
 * 移る先への退室依頼の見張りの答え（`GET /classrooms/{id}/switch/kick-request/{requestId}`）。
 * @param {?{seatFree: boolean, requestActive: boolean}} result - 応答
 * @returns {?string} approved（席が空いた）/ rejected（依頼が消えて席はふさがったまま）/ waiting
 */
const evaluateSwitchKickPoll = (result) => {
    if (!result) return null;
    if (result.seatFree) return 'approved';
    if (!result.requestActive) return 'rejected';
    return 'waiting';
};

export {
    CLASS_ASSIGNMENT_STATUSES,
    classAssignmentGroups,
    classAssignmentSections,
    classAssignmentsBackPhaseOf,
    classStreamOf,
    evaluateSwitchKickPoll,
    forgetClassSeatIdIn,
    isClassAssignmentDateUndecided,
    isClassAssignmentsAvailable,
    isClassStreamPhase,
    isJoinedOn,
    laterTodayOf,
    lessonDateLabel,
    parseClassSeatIds,
    recallClassSeatIdFrom,
    rememberClassSeatIdIn,
    switchConfirmNeeded,
    switchFromSubmitted,
    todayAssignmentOf,
};
