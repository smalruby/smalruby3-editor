/**
 * 先生の［ストリーム］の「今日の授業」のカード（EPIC #3811・#3815）に出す課題を決める純粋関数。
 * 決まりの正は EPIC #3811 の「決まったこと」2（C1〜C6）。画面の決まりは docs/classroom/ui-ux.md の
 * 「今日の授業にする」。
 *
 * - 「授業をした」= その課題に生徒が 1 人でも入った（サーバーの `taught`・#3812）。
 * - 「いちばん前の時間」= 単元の中の順（第 n 時。`standardTimeNumbers` で引いた番号）。
 *   番号が分からない課題は、番号のある課題の後ろにし、授業日の順で決める。
 * - 同じ日で第何時が同じ・分からない課題は、名前の順 → 作った順 → `classroomId` の順（未定の課題は名前を使わない）。
 *   先生の［授業］と同じ `compareLessonOrder` で比べ、応答の順に左右されないようにする。授業日が今日の課題では、
 *   生徒の「今日の課題」も名前の順なので、カードで映す参加コードと同じ課題になる（#4917）。
 *   最後に授業をした課題（C6・「前回」）は逆の順（名前の順で後のもの）なので、生徒の「今日の課題」（いちばん近い
 *   授業日の、名前の順で先のもの）と違うことがある。［⛶ 全画面で映す］は、違うあいだは先に今日の授業に
 *   するか確かめるので（`projectsStudentToday`）、映す参加コードと生徒のいちばん上は食い違わない。
 * - 日付は先生の時間帯で数える（`lessonDateKey`）。サーバーの［今日の授業にする］は日本時間の今日に
 *   するので、日本の先生では同じ日になる。
 */
import {
    isAssignmentExpired,
    isLessonDateUndecided,
    lessonDateKey,
    localDateKey,
} from './classroom-class-list-summary.js';
import { compareLessonOrder } from './classroom-group-utils.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 選んだ理由（カードの 1 行の文を決める）。C1〜C6 と、先生が［ほかの課題にする］で選んだもの。 */
const TODAY_LESSON_REASON = {
    /** C1: 授業日が今日で、Google Classroom に投稿済み。 */
    TODAY_POSTED: 'todayPosted',
    /** C2: 授業日が今日（まだ投稿していない・Microsoft の先生）。 */
    TODAY: 'today',
    /** C3 / C4（昨日は授業をした）: まだ授業をしていない時間のうち、いちばん前の時間。 */
    NEXT_UNTAUGHT: 'nextUntaught',
    /** C4: 昨日の課題に、まだ生徒が 1 人も入っていない（休みなどで授業をしていない）。 */
    YESTERDAY_UNTAUGHT: 'yesterdayUntaught',
    /** C5: 授業日が未定の課題のうち、いちばん前の時間。 */
    UNDECIDED_FIRST: 'undecidedFirst',
    /** C6: 過ぎた課題だけ。最後に授業をした課題を「前回のつづき」として。 */
    CONTINUE_LAST: 'continueLast',
    /** 先生が［ほかの課題にする］で選んだ課題。 */
    CHOSEN: 'chosen',
    /**
     * 先生が 📌 で決めた今日の課題（授業日が今日でないもの。#4099）。「いまの課題」カードも 📌 を出すので、
     * 2 つのカードが別の課題を出さないように、C1〜C6 より先にする。
     */
    PINNED: 'pinned',
};

const isActive = (classroom) => !!classroom && (!classroom.status || classroom.status === 'active');

/**
 * Google Classroom に投稿済みか（#3813）。`googlePostedAt` より前に投稿した課題は時刻を持たないので、
 * courseWork の id とリンクでも投稿済みとみなす。
 * @param {?object} classroom - 課題
 * @returns {boolean} 投稿済みなら true
 */
const isPostedToGoogle = (classroom) =>
    !!classroom &&
    !!(classroom.googlePostedAt || classroom.googleClassroomCourseWorkId || classroom.googleClassroomAlternateLink);

/**
 * 今日の授業の候補にできる課題（アクティブで、保存期限の切れていないもの。生徒の一覧に出るもの・#3875）。
 * @param {Array<object>} classrooms - そのクラスの課題
 * @param {number} now - いまの時刻（ms epoch）
 * @returns {Array<object>} 課題
 */
const todayLessonCandidates = (classrooms, now) =>
    (classrooms || []).filter((c) => isActive(c) && !isAssignmentExpired(c, now));

/**
 * 今日の授業のカードに出す課題を決める（📌・C1〜C6）。
 * @param {Array<object>} classrooms - そのクラスの課題（`sortDate`・`lessonDateUndecided`・`taught`・`googlePostedAt`）
 * @param {object} [options] - options
 * @param {number} [options.now] - いまの時刻（ms epoch）
 * @param {object} [options.numberOf] - classroomId → 単元の第何時（`standardTimeNumbers`）
 * @param {?string} [options.todayId] - 先生が 📌 で決めた今日の課題。候補にあれば、いつもそれを出す
 *   （授業日が今日なら C1・C2 の理由、今日でなければ `PINNED`。#4099）
 * @returns {?{classroom: object, reason: string, date: ?string, previous: ?object}}
 *   出す課題・理由・その授業日（未定なら null）。C3・C4・C5 では `previous` に最後に授業をした課題を入れる
 *   （「前回 12/7 第1時」と出すため）。候補が無ければ null
 */
const suggestTodayLesson = (classrooms, { now = Date.now(), numberOf = {}, todayId = null } = {}) => {
    const list = todayLessonCandidates(classrooms, now);
    if (list.length === 0) return null;
    const today = localDateKey(now);
    const yesterday = localDateKey(now - DAY_MS);
    const number = (c) => (Number.isInteger(numberOf[c.classroomId]) ? numberOf[c.classroomId] : Infinity);
    const dateOf = (c) => lessonDateKey(c);
    const cmp = (x, y) => (x === y ? 0 : x < y ? -1 : 1);
    // 比べる鍵は、先生の［授業］（`buildAssignmentSections`）と同じ値。
    const keysOf = (c) => ({
        date: dateOf(c) || '',
        number: number(c),
        name: c.assignmentName || c.className || '',
        made: String(c.sortDate || c.createdAt || ''),
        id: String(c.classroomId || ''),
    });
    // 単元の中の前の時間から: 第何時 → 授業日 → 名前 → 作った順 → classroomId。
    const byLessonOrder = (a, b) => cmp(number(a), number(b)) || compareLessonOrder('upcoming', keysOf(a), keysOf(b));
    // 過ぎた課題の新しい順（同じ日は第何時の大きい順）。［授業］の過ぎた課題の並びと同じ。
    const byNewest = (a, b) => compareLessonOrder('past', keysOf(a), keysOf(b));
    const result = (classroom, reason, previous = null) => ({ classroom, reason, date: dateOf(classroom), previous });

    const decided = list.filter((c) => !isLessonDateUndecided(c));
    const past = decided.filter((c) => dateOf(c) < today);
    // 最後に授業をした課題（授業日の新しい順、同じ日は第何時の大きい順）。
    const lastTaught = past.filter((c) => c.taught).sort(byNewest)[0] || null;

    const todayResult = (c) =>
        result(c, isPostedToGoogle(c) ? TODAY_LESSON_REASON.TODAY_POSTED : TODAY_LESSON_REASON.TODAY);

    // 📌: 先生が決めた今日の課題は、授業日によらずそれ（「いまの課題」カードと同じ課題にする・#4099）。
    const pinned = todayId ? list.find((c) => c.classroomId === todayId) : null;
    if (pinned) {
        return dateOf(pinned) === today ? todayResult(pinned) : result(pinned, TODAY_LESSON_REASON.PINNED);
    }

    // C1・C2: 授業日が今日。単元の順。
    const todays = decided.filter((c) => dateOf(c) === today).sort(byLessonOrder);
    if (todays.length > 0) return todayResult(todays[0]);

    // C4: 昨日の課題に、まだ生徒が 1 人も入っていない（授業をしていない）なら、それ。
    const yesterdayUntaught = decided.filter((c) => dateOf(c) === yesterday && !c.taught).sort(byLessonOrder);
    if (yesterdayUntaught.length > 0) {
        return result(yesterdayUntaught[0], TODAY_LESSON_REASON.YESTERDAY_UNTAUGHT, lastTaught);
    }

    // C3（と、昨日は授業をした C4）: 先の日付の、まだ授業をしていない時間のうち、いちばん前の時間。
    const upcoming = decided.filter((c) => dateOf(c) > today && !c.taught).sort(byLessonOrder);
    if (upcoming.length > 0) {
        return result(upcoming[0], TODAY_LESSON_REASON.NEXT_UNTAUGHT, lastTaught);
    }

    // C5: 授業日が未定の課題のうち、いちばん前の時間（まだ授業をしていないものを先に）。
    const undecided = list
        .filter(isLessonDateUndecided)
        .sort(
            (a, b) =>
                cmp(a.taught ? 1 : 0, b.taught ? 1 : 0) || compareLessonOrder('undecided', keysOf(a), keysOf(b)),
        );
    if (undecided.length > 0) {
        return result(undecided[0], TODAY_LESSON_REASON.UNDECIDED_FIRST, lastTaught);
    }

    // C6: 過ぎた課題だけ。最後に授業をした課題（無ければ授業日のいちばん新しい課題）を「前回のつづき」。
    // 過ぎた課題も無い（先の日付の課題に、もう生徒が入っている）ときは、単元のいちばん前の時間
    // （サーバーの返した順に左右されないように）。
    const latest = lastTaught || past.sort(byNewest)[0] || [...decided].sort(byLessonOrder)[0];
    return latest ? result(latest, TODAY_LESSON_REASON.CONTINUE_LAST) : null;
};

/**
 * 「いまの課題」カードに参加コードと［⛶ 全画面で映す］を出すか（#4099）。今日の授業のカードがあるあいだは、
 * 2 つのカードが同じ課題を出すときだけ出す。別の課題を出すあいだに出すと、今日の授業でない課題の
 * 参加コードを、先生が映したり読み上げたりしてしまうため。
 * @param {?{classroom: object}} suggestion - 今日の授業のカードの課題（`suggestTodayLesson`）。カードが無ければ null
 * @param {?{classroom: object}} current - 「いまの課題」カードの課題（`streamTodayAssignment`）
 * @returns {boolean} 出すなら true
 */
const showsCurrentFullscreen = (suggestion, current) => {
    if (!current || !current.classroom) return false;
    if (!suggestion || !suggestion.classroom) return true;
    return suggestion.classroom.classroomId === current.classroom.classroomId;
};

/**
 * 今日の授業のカードの課題が、いま生徒の課題の一覧のいちばん上（「今日の課題」の帯）に出ている課題か。
 * 生徒は題名を読まずにいちばん上を押すので、違うあいだに映すと、映した参加コードの課題と、生徒が開く課題が
 * 別になる。そのときは、先に今日の授業にするかを確かめてから映す。
 * @param {?object} classroom - 今日の授業のカードの課題
 * @param {?object} studentToday - 生徒の「今日の課題」（`streamTodayAssignment` の課題）。無ければ null
 * @returns {boolean} 同じなら true
 */
const projectsStudentToday = (classroom, studentToday) =>
    !!classroom && !!studentToday && classroom.classroomId === studentToday.classroomId;

/**
 * ［今日の授業にする］で変わる授業日（確かめのダイアログの「12/15 → 今日 12/14」）。
 * @param {?object} classroom - 課題
 * @param {number} [now] - いまの時刻（ms epoch）
 * @returns {{from: ?string, to: string, changes: boolean}} 変える前（未定なら null）・今日・変わるか
 */
const todayLessonDateChange = (classroom, now = Date.now()) => {
    const to = localDateKey(now);
    const from = classroom ? lessonDateKey(classroom) : null;
    return { from, to, changes: from !== to };
};

/**
 * もう今日の授業になっているか（📌 が付いていて、授業日が今日）。なっていれば［今日の授業にする］は要らない。
 * @param {?object} classroom - 課題
 * @param {?string} todayId - クラスの 📌（`todayAssignmentId`）
 * @param {number} [now] - いまの時刻（ms epoch）
 * @returns {boolean} なっていれば true
 */
const isTodayLessonApplied = (classroom, todayId, now = Date.now()) =>
    !!classroom && !!todayId && classroom.classroomId === todayId && !todayLessonDateChange(classroom, now).changes;

/**
 * 今日の授業を Google Classroom に投稿するときのトピックの名前（課題の単元。#3824）。
 * @param {?object} classroom - 課題
 * @returns {?string} 単元の名前。単元の無い課題は null（トピックを送らない）
 */
const todayLessonTopicName = (classroom) => {
    const topic = classroom && typeof classroom.topic === 'string' ? classroom.topic.trim() : '';
    return topic || null;
};

/**
 * 投稿がトピックの中に入ったか（#3824）。サーバーは入れられなかったときに `topicApplied: false` を返す
 * （`classroom.topics` の権限が無いなど）。`topicApplied` を返さない古いサーバーは、入ったものとして扱う。
 * @param {?string} topicName - 頼んだトピックの名前（`todayLessonTopicName`）
 * @param {?object} answer - `postGoogleAssignment` の応答
 * @returns {?boolean} トピックを頼まなかったときは null。頼んで入らなかったときだけ false
 */
const todayLessonTopicApplied = (topicName, answer) => {
    if (!topicName) return null;
    return !(answer && answer.topicApplied === false);
};

export {
    TODAY_LESSON_REASON,
    isPostedToGoogle,
    isTodayLessonApplied,
    projectsStudentToday,
    showsCurrentFullscreen,
    suggestTodayLesson,
    todayLessonCandidates,
    todayLessonDateChange,
    todayLessonTopicApplied,
    todayLessonTopicName,
};
