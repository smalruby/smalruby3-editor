// レッスンの使われ方の GA 計測（docs/lessons/README.md の「GA の計測」）。
// 目的は、人気のないコンテンツと滞在の長いヒントを見つけて見直すこと。
//
// - 送る判断は純粋関数 stepLessonAnalytics（前の状態・今の状態・時刻 → 送るイベント）。
//   レッスンモードの state の変わり目から、チャレンジを開いた・できた・ヒントの 1 ページを見おわった
//   （滞在時間）・レッスン表を開いた、を決める。containers/lesson-analytics.jsx が state を渡して送る。
// - ボタンで決まるもの（正解のプログラムを確認した・ほかのチャレンジへ・レッスンをおえる）は、
//   押したところから sendLessonEvent で送る。
// - 個人を特定するもの（席・ニックネーム・クラス・課題の ID・参加コード・入力した文字）は送らない。
//   送るのはコース・レッスン・チャレンジの id・ページの番号・秒・課題からか（真偽）だけ。
// - 先生（クラス管理にログイン中）のときは送らない（授業の準備で開くと数がゆがむため）。
// - 秒は、タブが裏にあった時間（document.hidden）を引いた「見えていた時間」で測る（activeNow）。
import analytics from '../analytics';
import { findCourse } from './courses';
import { courseProgress } from './lesson-progress';
import { claimOnce } from './sent-once';

const LESSON_ANALYTICS_CATEGORY = 'lessons';

const LESSON_EVENTS = {
    LIBRARY_OPEN: 'library_open',
    CHALLENGE_OPEN: 'challenge_open',
    CHALLENGE_COMPLETE: 'challenge_complete',
    HINT_VIEW: 'hint_view',
    ANSWER_VIEW: 'answer_view',
    OTHER_CHALLENGE: 'other_challenge',
    LESSON_END: 'lesson_end',
    // 課題バーの［どこがまだ？］を開いた（#5858）。page は「まだ」の印を付けた言葉の番号（taskParts の順・1 から）
    NOT_YET_VIEW: 'not_yet_view',
    // レッスン 0 の「どこでしょう？」を 1 回もまちがえずに答え、「できた！」の「レッスン n へ進む」を押した
    // （lesson-progress.js の lessonSkipOffer）。label・challenge_id は押したときのチャレンジ（「どこでしょう？」）
    LESSON_SKIP: 'lesson_skip',
    // ブロックを右クリック →「アクティビティ図」でパネルを開いた（#1647）。レッスンの外でも送る
    ACTIVITY_DIAGRAM_OPEN: 'activity_diagram_open',
    // レッスン表・「できた！」の関連する教材のリンクを押した（#2795）。label は教材の id、course_id はそのコース
    MATERIAL_OPEN: 'material_open',
    // `?lesson=<コース>/<レッスン>/<チャレンジ>` の URL で開いた（#2059）。label は URL の解け方
    // （lesson-url.js の LESSON_URL_STATUS）、course_id などは開いたもの（見つからなければ undefined）
    URL_OPEN: 'url_open',
    // 答えを書く問題（answer-problems/）の、初めの答えが合った・ちがった。1 つのチャレンジで 1 回だけ（sendFirstAnswerEvent）
    FIRST_ANSWER_OK: 'first_answer_ok',
    FIRST_ANSWER_NG: 'first_answer_ng',
    // コースの数えるチャレンジの 7 割を終えた。この端末で 1 つのコースに 1 回だけ（lessonEventToSend）。label はコースの id
    COURSE_MOSTLY_DONE: 'course_mostly_done',
};

// activity_diagram_open の label: 図にしたスクリプトがスプライトのものかステージのものか（決めた値だけ）
const ACTIVITY_DIAGRAM_TARGETS = ['sprite', 'stage'];

const CLOSED_SNAPSHOT = {
    courseId: null,
    lessonId: null,
    challengeId: null,
    fromAssignment: false,
    hintSession: 0,
    hintVisible: false,
    hintIndex: 0,
    justCompletedId: null,
    mostlyDoneCourseId: null,
    libraryVisible: false,
    libraryFocus: false,
    teacherLoggedIn: false,
};

// lessons のイベントはいつも 6 つの項目を全部入れる。GTM の data layer は前の push の値を覚えているので、
// 使わない項目を undefined で消さないと、前のイベントの page / seconds などが次のイベントに残る
const EMPTY_PARAMS = {
    course_id: undefined, // eslint-disable-line no-undefined
    lesson_id: undefined, // eslint-disable-line no-undefined
    challenge_id: undefined, // eslint-disable-line no-undefined
    from_assignment: undefined, // eslint-disable-line no-undefined
    page: undefined, // eslint-disable-line no-undefined
    seconds: undefined, // eslint-disable-line no-undefined
};

// コースのチャレンジの 7 割（切り上げ）。かけ算の誤差が出ないよう、整数で計算する
const mostlyDoneCount = (total) => Math.ceil((total * 7) / 10);

/**
 * いまの「できた」で、コースの 7 割にちょうど届いたか。数えるのは、レッスン表のバーと同じ数（courseProgress）。
 * 一度にいくつもできたとき（通し練習）は、その全部ができる前と比べる。
 * @param {object} lessonMode - reducers/lesson-mode.js の state。
 * @returns {?string} 届いたコースの id。届いていない・前から届いていたときは null。
 */
const mostlyDoneCourseIdOf = (lessonMode) => {
    const { courseId, challengeId, justCompletedId, justCompletedNew, justCompletedWith = [], progress } = lessonMode;
    const course = justCompletedId === challengeId ? findCourse(courseId) : null;
    if (!course) return null;
    const newIds = [...justCompletedWith, { id: challengeId, isNew: justCompletedNew }]
        .filter(({ isNew }) => isNew)
        .map(({ id }) => id);
    const before = Object.fromEntries(Object.entries(progress.challenges).filter(([id]) => !newIds.includes(id)));
    const after = courseProgress(course, progress);
    const goal = mostlyDoneCount(after.total);
    const countBefore = courseProgress(course, { ...progress, challenges: before }).completedCount;
    return countBefore < goal && after.completedCount >= goal ? course.id : null;
};

/**
 * 計測に使う state の写し（比べやすいように平らにする）。
 * @param {object} state - Redux の state。
 * @returns {object} スナップショット。
 */
const lessonAnalyticsSnapshot = (state) => {
    const lessonMode = state.scratchGui.lessonMode;
    const { justCompletedWith = [] } = lessonMode;
    return {
        // 一度にできたほかのチャレンジがあるときだけ入れる。描き直しが増えないように、1 つの文字列にする
        ...(justCompletedWith.length > 0 && { completedWith: justCompletedWith.map(({ id }) => id).join(' ') }),
        courseId: lessonMode.courseId,
        lessonId: lessonMode.lessonId,
        challengeId: lessonMode.challengeId,
        fromAssignment: Boolean(lessonMode.fromAssignment),
        hintSession: lessonMode.hintSession || 0,
        hintVisible: Boolean(lessonMode.hintVisible),
        hintIndex: lessonMode.hintIndex || 0,
        justCompletedId: lessonMode.justCompletedId,
        mostlyDoneCourseId: mostlyDoneCourseIdOf(lessonMode),
        libraryVisible: Boolean(state.scratchGui.modals.lessonsLibrary),
        libraryFocus: Boolean(lessonMode.libraryFocusChallengeId),
        teacherLoggedIn: Boolean(state.scratchGui.classroom && state.scratchGui.classroom.teacherLoggedIn),
    };
};

/**
 * @returns {{snapshot: object, openedAt: ?number, page: ?object}} はじめの覚え（レッスンモードの外）。
 */
const createLessonAnalyticsMemo = () => ({ snapshot: CLOSED_SNAPSHOT, openedAt: null, page: null });

/**
 * チャレンジのイベントに付ける id（GA の項目名は snake_case）。
 * @param {?{course: object, lesson: object, challenge: object}} current - いまのチャレンジ。
 * @param {boolean} fromAssignment - クラスの課題から開いたか。
 * @returns {?object} 項目。チャレンジが無ければ null。
 */
const lessonEventIds = (current, fromAssignment) =>
    current
        ? {
              course_id: current.course.id,
              lesson_id: current.lesson.id,
              challenge_id: current.challenge.id,
              from_assignment: Boolean(fromAssignment),
          }
        : null;

const snapshotIds = (snapshot) => ({
    course_id: snapshot.courseId,
    lesson_id: snapshot.lessonId,
    challenge_id: snapshot.challengeId,
    from_assignment: Boolean(snapshot.fromAssignment),
});

/**
 * GA に送るチャレンジのイベント（analytics.event に渡す形）。label はチャレンジ id。
 * @param {string} action - LESSON_EVENTS の値。
 * @param {object} ids - lessonEventIds の結果。
 * @param {object} [params] - 足す項目（page・seconds）。
 * @returns {object} イベント。
 */
const buildLessonEvent = (action, ids, params = {}) => ({
    category: LESSON_ANALYTICS_CATEGORY,
    action,
    label: ids.challenge_id,
    ...EMPTY_PARAMS,
    ...ids,
    ...params,
});

const secondsBetween = (from, to) => Math.max(0, Math.round((to - from) / 1000));

/**
 * 状態の変わり目から送るイベントを決める（純粋関数）。
 * ヒントの滞在時間は、そのページを出してから、次・前のページ・閉じる・「できた！」・チャレンジを閉じる／
 * 別のチャレンジを開くまで。見おわったときに 1 回送る。
 * @param {object} memo - 前の覚え（createLessonAnalyticsMemo / 前回の結果の memo）。
 * @param {object} next - 今のスナップショット（lessonAnalyticsSnapshot）。
 * 先生（`teacherLoggedIn`）のときは覚えだけ進めて、何も送らない。
 * @param {number} now - 今の時刻（ms）。タブが裏にあった時間を引いた時計（activeNow）を渡す。
 * @returns {{memo: object, events: Array<object>}} 次の覚えと送るイベント。
 */
const stepLessonAnalytics = (memo, next, now) => {
    const prev = memo.snapshot;
    const events = [];
    let { openedAt, page } = memo;

    if (next.libraryVisible && !prev.libraryVisible) {
        events.push({
            category: LESSON_ANALYTICS_CATEGORY,
            action: LESSON_EVENTS.LIBRARY_OPEN,
            label: next.libraryFocus ? 'next' : 'menu',
            ...EMPTY_PARAMS,
        });
    }

    const opened =
        next.challengeId !== null && (next.challengeId !== prev.challengeId || next.hintSession !== prev.hintSession);
    const pageKey =
        next.challengeId !== null && next.hintVisible
            ? `${next.challengeId}|${next.hintSession}|${next.hintIndex}`
            : null;

    // 見ていたページが変わった・閉じた → そのページの滞在時間を送る（できた！より先に）
    if (page && (page.key !== pageKey || opened)) {
        events.push(
            buildLessonEvent(LESSON_EVENTS.HINT_VIEW, page.ids, {
                page: page.index + 1,
                seconds: secondsBetween(page.at, now),
            }),
        );
        page = null;
    }

    if (opened) {
        openedAt = now;
        events.push(buildLessonEvent(LESSON_EVENTS.CHALLENGE_OPEN, snapshotIds(next)));
    } else if (next.challengeId === null) {
        openedAt = null;
    }

    const completedNow = next.challengeId !== null && next.justCompletedId === next.challengeId;
    const completedBefore = !opened && prev.justCompletedId === next.challengeId;
    if (completedNow && !completedBefore) {
        // 一度にできたほかのチャレンジは、開いてからの時間が分からないので、秒を送らない
        (next.completedWith || '')
            .split(' ')
            .filter(Boolean)
            .forEach((id) =>
                events.push(
                    buildLessonEvent(LESSON_EVENTS.CHALLENGE_COMPLETE, { ...snapshotIds(next), challenge_id: id }),
                ),
            );
        events.push(
            buildLessonEvent(LESSON_EVENTS.CHALLENGE_COMPLETE, snapshotIds(next), {
                seconds: secondsBetween(openedAt === null ? now : openedAt, now),
            }),
        );
        if (next.mostlyDoneCourseId) {
            events.push({
                category: LESSON_ANALYTICS_CATEGORY,
                action: LESSON_EVENTS.COURSE_MOSTLY_DONE,
                label: next.mostlyDoneCourseId,
                ...EMPTY_PARAMS,
                course_id: next.mostlyDoneCourseId,
            });
        }
    }

    if (pageKey !== null && !page) {
        page = { key: pageKey, index: next.hintIndex, at: now, ids: snapshotIds(next) };
    }

    return { memo: { snapshot: next, openedAt, page }, events: next.teacherLoggedIn ? [] : events };
};

/**
 * 送ってよいイベントか。`course_mostly_done` は、この端末で 1 つのコースに 1 回だけ（記録を消してやり直しても送らない）。
 * @param {object} event - stepLessonAnalytics のイベント。
 * @returns {boolean} 送ってよければ true（送ったことにして覚える）。
 */
const lessonEventToSend = (event) =>
    event.action !== LESSON_EVENTS.COURSE_MOSTLY_DONE || claimOnce(`${event.action} ${event.course_id}`);

/**
 * ボタンで決まるイベントを送る。計測の失敗でレッスンを止めない。
 * @param {string} action - LESSON_EVENTS の値。
 * @param {?{course: object, lesson: object, challenge: object}} current - いまのチャレンジ（無ければ送らない）。
 * @param {object} [options] - オプション。
 * @param {boolean} [options.fromAssignment] - クラスの課題から開いたか。
 * @param {number} [options.page] - 番号（1 から。`page` の項目を使うイベントだけ）。
 * @param {boolean} [options.teacherLoggedIn] - 先生がログイン中か（そのときは送らない）。
 * @param {Function} [send] - 送る関数（テスト用。既定は analytics.event）。
 */
const sendLessonEvent = (
    action,
    current,
    { fromAssignment = false, page, teacherLoggedIn = false } = {},
    send = analytics.event,
) => {
    const ids = lessonEventIds(current, fromAssignment);
    if (!ids || teacherLoggedIn) return;
    try {
        send(buildLessonEvent(action, ids, { page }));
    } catch (_e) {
        // 計測に失敗してもレッスンは止めない
    }
};

/**
 * 答えを書く問題の、初めの答えを数える。1 つのチャレンジで 1 回だけ（ページを開き直しても）。答えを見たあとは送らない。
 * 書いた答えは受け取らない。先生がログイン中のときは、数えたことにもしない。
 * @param {?{course: object, lesson: object, challenge: object}} current - いまのチャレンジ。
 * @param {?boolean} isRight - 合ったか。答えを見たときは null（送らずに、数え終わったことにする）。
 * @param {object} [options] - オプション。
 * @param {?string} [options.clearedAt] - 記録を消した日時。消したあとは別の人なので、あらためて数える。
 * @param {boolean} [options.fromAssignment] - クラスの課題から開いたか。
 * @param {boolean} [options.teacherLoggedIn] - 先生がログイン中か。
 */
const sendFirstAnswerEvent = (
    current,
    isRight,
    { clearedAt = null, fromAssignment = false, teacherLoggedIn = false } = {},
) => {
    if (!current || teacherLoggedIn) return;
    if (!claimOnce(['first_answer', current.challenge.id, clearedAt].filter(Boolean).join(' '))) return;
    if (isRight === null) return;
    sendLessonEvent(isRight ? LESSON_EVENTS.FIRST_ANSWER_OK : LESSON_EVENTS.FIRST_ANSWER_NG, current, {
        fromAssignment,
    });
};

/**
 * 右クリックでアクティビティ図を開いたときのイベント（純粋関数）。label はスプライトかステージか。
 * レッスンモードの中なら、いまのチャレンジの id（コース・レッスン・チャレンジ・課題からか）を入れる（レッスン中か
 * どうかは challenge_id があるかで分かる）。外ではそれらを undefined にする。ブロックの文字・スプライトの名前・
 * 個人を特定する値は入れない。先生がログイン中のとき・label が決めた値でないときは null（送らない）。
 * @param {object} snapshot - lessonAnalyticsSnapshot の結果（レッスンモードの外なら challengeId が null）。
 * @param {string} targetKind - 'sprite' / 'stage'。
 * @returns {?object} イベント（analytics.event に渡す形）。
 */
const activityDiagramEvent = (snapshot, targetKind) => {
    if (!snapshot || snapshot.teacherLoggedIn || !ACTIVITY_DIAGRAM_TARGETS.includes(targetKind)) return null;
    const ids = snapshot.challengeId ? snapshotIds(snapshot) : {};
    return {
        ...buildLessonEvent(LESSON_EVENTS.ACTIVITY_DIAGRAM_OPEN, { ...EMPTY_PARAMS, ...ids }),
        label: targetKind,
    };
};

/**
 * 右クリックでアクティビティ図を開いたことを送る。計測の失敗でエディタを止めない。
 * @param {object} snapshot - lessonAnalyticsSnapshot の結果。
 * @param {string} targetKind - 'sprite' / 'stage'。
 * @param {Function} [send] - 送る関数（テスト用。既定は analytics.event）。
 */
const sendActivityDiagramEvent = (snapshot, targetKind, send = analytics.event) => {
    try {
        const event = activityDiagramEvent(snapshot, targetKind);
        if (event) send(event);
    } catch (_e) {
        // 計測に失敗しても図は開く
    }
};

/**
 * 関連する教材のリンクを押したときのイベント（純粋関数・#2795）。label は教材の id（コースのデータにあるものだけ）、
 * course_id はそのコース。ほかの項目は undefined。先生がログイン中のときと、コースに無い教材は null（送らない）。
 * @param {?object} course - コース（`materials` を持つ）。
 * @param {string} materialId - 押した教材の id。
 * @param {object} [options] - オプション。
 * @param {boolean} [options.teacherLoggedIn] - 先生がログイン中か。
 * @returns {?object} イベント（analytics.event に渡す形）。
 */
const materialOpenEvent = (course, materialId, { teacherLoggedIn = false } = {}) => {
    if (!course || teacherLoggedIn) return null;
    if (!(course.materials || []).some((m) => m.id === materialId)) return null;
    return {
        category: LESSON_ANALYTICS_CATEGORY,
        action: LESSON_EVENTS.MATERIAL_OPEN,
        label: materialId,
        ...EMPTY_PARAMS,
        course_id: course.id,
    };
};

/**
 * 関連する教材のリンクを押したことを送る。計測の失敗でリンクを止めない。
 * @param {?object} course - コース。
 * @param {string} materialId - 押した教材の id。
 * @param {object} [options] - materialOpenEvent のオプション。
 * @param {Function} [send] - 送る関数（テスト用。既定は analytics.event）。
 */
const sendMaterialOpenEvent = (course, materialId, options = {}, send = analytics.event) => {
    try {
        const event = materialOpenEvent(course, materialId, options);
        if (event) send(event);
    } catch (_e) {
        // 計測に失敗してもリンクは開く
    }
};

/**
 * タブが裏にあった時間を引いた時計（ms）。hiddenSince は裏になった時刻（いま見えていれば null）。
 * @param {number} now - 今の時刻（ms）。
 * @param {number} hiddenTotal - これまでに裏にあった時間の合計（ms。いまの裏の分はふくまない）。
 * @param {?number} hiddenSince - いま裏にあるなら、裏になった時刻（ms）。
 * @returns {number} 見えていた時間だけ進む時計（ms）。
 */
const activeTime = (now, hiddenTotal, hiddenSince) =>
    now - hiddenTotal - (hiddenSince === null ? 0 : Math.max(0, now - hiddenSince));

// 画面に GUI は 1 つだけなので、覚えと見えていた時間はモジュールに 1 つ持つ。コンテナに持つと、
// PC 表示とスマホ表示の切りかえ（<GUI> と <MobileGui> の入れかえ）でマウントし直したときに最初に戻り、
// challenge_open が二重に送られ、見ていたヒントのページの滞在時間が消える
let sharedMemo = createLessonAnalyticsMemo();
const visibility = { installed: false, hiddenTotal: 0, hiddenSince: null };

const getSharedLessonAnalyticsMemo = () => sharedMemo;

const setSharedLessonAnalyticsMemo = (memo) => {
    sharedMemo = memo;
};

/**
 * タブの表示・非表示を見張り始める（1 回だけ）。document が無い環境では何もしない。
 * @param {?object} [doc] - document（テスト用）。
 * @param {Function} [now] - 時計（テスト用）。
 */
const installVisibilityTracking = (doc = typeof document === 'undefined' ? null : document, now = Date.now) => {
    if (visibility.installed || !doc || typeof doc.addEventListener !== 'function') return;
    visibility.installed = true;
    if (doc.hidden) visibility.hiddenSince = now();
    doc.addEventListener('visibilitychange', () => {
        const t = now();
        if (doc.hidden) {
            if (visibility.hiddenSince === null) visibility.hiddenSince = t;
        } else if (visibility.hiddenSince !== null) {
            visibility.hiddenTotal += Math.max(0, t - visibility.hiddenSince);
            visibility.hiddenSince = null;
        }
    });
};

/**
 * @param {number} [now] - 今の時刻（ms）。
 * @returns {number} タブが裏にあった時間を引いた時計（ms）。
 */
const activeNow = (now = Date.now()) => activeTime(now, visibility.hiddenTotal, visibility.hiddenSince);

/** テスト用: 覚えと見えていた時間を最初に戻す（見張りは外さない）。 */
const resetSharedLessonAnalytics = () => {
    sharedMemo = createLessonAnalyticsMemo();
    visibility.hiddenTotal = 0;
    visibility.hiddenSince = null;
};

export {
    EMPTY_PARAMS as LESSON_EVENT_EMPTY_PARAMS,
    ACTIVITY_DIAGRAM_TARGETS,
    activityDiagramEvent,
    sendActivityDiagramEvent,
    LESSON_ANALYTICS_CATEGORY,
    LESSON_EVENTS,
    materialOpenEvent,
    sendMaterialOpenEvent,
    activeNow,
    activeTime,
    buildLessonEvent,
    createLessonAnalyticsMemo,
    getSharedLessonAnalyticsMemo,
    installVisibilityTracking,
    resetSharedLessonAnalytics,
    setSharedLessonAnalyticsMemo,
    lessonAnalyticsSnapshot,
    lessonEventIds,
    lessonEventToSend,
    sendFirstAnswerEvent,
    sendLessonEvent,
    stepLessonAnalytics,
};
