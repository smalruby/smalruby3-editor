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
 * 「いまの課題」と同じ決め方（授業日が今日・いちばん近い。授業日が未定の課題は選ばない）で決めた課題。
 * @param {?object} data - class-assignments の応答
 * @param {number} now - いまの時刻（ms epoch）
 * @returns {?{assignment: object, pinned: boolean}} 今日の課題。課題が無ければ null
 */
const todayAssignmentOf = (data, now) => {
    const assignments = (data && Array.isArray(data.assignments) && data.assignments) || [];
    if (assignments.length === 0) return null;
    if (data.todayAssignmentId) {
        const pinned = assignments.find((a) => a.classroomId === data.todayAssignmentId);
        if (pinned) return { assignment: pinned, pinned: true };
    }
    const current = currentAssignmentFor(
        // 一覧の `status` は自分の状態（アーカイブの印ではない）。一覧の課題はどれも active。
        // 授業日が未定の課題（`lessonDateUndecided`）は、先生の「いまの課題」と同じく選ばない（#3604）。
        assignments.map((a) => ({
            classroomId: a.classroomId,
            sortDate: a.sortDate,
            lessonDateUndecided: isClassAssignmentDateUndecided(a),
            assignmentName: a.name || '',
        })),
        now,
    );
    if (!current) return null;
    const assignment = assignments.find((a) => a.classroomId === current.classroom.classroomId);
    return { assignment, pinned: false };
};

/**
 * 生徒の「課題の一覧」の並び（#3808）。生徒は「いちばん上が今日の授業」と思って押すので、
 * 1. 今日の課題（`todayAssignmentOf`。📌 か、授業日が今日）は一覧の上の帯にだけ出す（一覧の行から外す）。
 * 2. 授業日が今日かそれより前の課題（過ぎた課題）を**新しい順**に並べる。
 * 3. 授業日が先の課題と未定の課題は「これからの課題」にまとめる（画面では閉じておく）。先の課題は
 *    授業日の近い順、未定の課題はその後ろにサーバーの順（作った順）で並べる。
 * どちらもトピックの節に分け、トピックはクラスの順（`classAssignmentSections` と同じ）。
 * 「授業をした課題か」は授業日で決める（生徒の参加の記録で決める形は、あとの EPIC）。
 * @param {?object} data - class-assignments の応答
 * @param {number} now - いまの時刻（ms epoch）
 * @param {string} [timeZone] - 時間帯（テスト用。既定は利用者の時間帯）
 * @returns {{today: ?{assignment: object, pinned: boolean}, past: Array<{topic: ?string, assignments: Array<object>}>,
 *   later: Array<{topic: ?string, assignments: Array<object>}>, laterCount: number}} 帯・過ぎた課題・これからの課題
 */
const classAssignmentGroups = (data, now, timeZone) => {
    const assignments = (data && Array.isArray(data.assignments) && data.assignments) || [];
    const topics = (data && Array.isArray(data.topics) && data.topics) || [];
    const today = todayAssignmentOf(data, now);
    const todayKey = localDateKey(now, timeZone);
    const todayId = today ? today.assignment.classroomId : null;
    const past = [];
    const upcoming = [];
    const undecided = [];
    assignments.forEach((item, order) => {
        if (!item || item.classroomId === todayId) return;
        const key = isClassAssignmentDateUndecided(item) ? null : lessonDateKey(item, timeZone);
        if (!key) undecided.push(item);
        else if (key <= todayKey) past.push({ item, key, order });
        else upcoming.push({ item, key, order });
    });
    // 同じ授業日ならサーバーの順の後ろ（あとから作った課題）を新しいほうにする。
    past.sort((a, b) => (a.key === b.key ? b.order - a.order : a.key < b.key ? 1 : -1));
    upcoming.sort((a, b) => (a.key === b.key ? a.order - b.order : a.key < b.key ? -1 : 1));
    const later = [...upcoming.map((e) => e.item), ...undecided];
    return {
        today,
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
 * 課題を移る前に確かめるか。作品を開いたあとに変えていれば確かめる（提出済みでも、提出のあとに
 * 変えていれば出していない変更がある）。変えていなければ確かめずに移る。
 * @param {object} input - いまの状態
 * @param {boolean} input.projectChanged - 作品を開いたあとに変更がある
 * @returns {boolean} 確かめるなら true
 */
const switchConfirmNeeded = ({ projectChanged }) => !!projectChanged;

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
    evaluateSwitchKickPoll,
    forgetClassSeatIdIn,
    isClassAssignmentDateUndecided,
    isClassAssignmentsAvailable,
    lessonDateLabel,
    parseClassSeatIds,
    recallClassSeatIdFrom,
    rememberClassSeatIdIn,
    switchConfirmNeeded,
    todayAssignmentOf,
};
