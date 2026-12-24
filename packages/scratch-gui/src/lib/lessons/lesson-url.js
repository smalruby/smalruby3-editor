// レッスンを変わらない URL で開く（#2059。docs/lessons/README.md の「レッスンを URL で開く」）。
//
//   https://smalruby.app/?lesson=<コース id>/<レッスン id>/<チャレンジ id>
//
// - 後ろを省いてよい: `<コース>/<レッスン>` はレッスン表をそのレッスンで、`<コース>` はそのコースで開く。
// - 表示名ではなく、変えない id を使う。公開した id と、無くなった id のつなぎ先は lesson-ids.js。
// - チャレンジの id はコース全体で 1 つに決まるので、チャレンジはその id だけで探す（コースやレッスンを
//   移しても、古い URL の前の部分が合わなくても開く）。見つからなければレッスン → コースの順に戻り、
//   どれも無ければコースの一覧（レッスン表）を開く。
// - チャレンジを始めるのは、メニューから選んだときと同じ startChallenge。作品に変更があれば先に確かめ、
//   クラスの課題としてではなく、ふつうのチャレンジとして開く（from_assignment は付けない）。
// - 開いた結果は GA（lessons の url_open）で数える。URL の値そのものは送らない（入力した文字かもしれない）。
import { focusLessonsLibrary, startChallenge } from '../../reducers/lesson-mode';
import { openLessonsLibrary } from '../../reducers/modals';
import { markTutorialSeen } from '../../reducers/tutorial-onboarding';
import analytics from '../analytics';
import { COURSES, courseLessons, findChallenge, findCourse } from './courses';
import { LESSON_ANALYTICS_CATEGORY, LESSON_EVENT_EMPTY_PARAMS, LESSON_EVENTS } from './lesson-analytics';
import { LESSON_ID_ALIASES } from './lesson-ids';

const LESSON_URL_PARAM = 'lesson';
const LESSON_URL_BASE = 'https://smalruby.app/';

// id に使える形（courses.js の id はみな小文字の英数字と `-`）。これに合わない値は id として扱わない
const LESSON_URL_ID_PATTERN = /^[a-z0-9-]{1,64}$/;
const MAX_SEGMENTS = 3;
// 対応表をたどる回数の上限（まちがえて輪になっていても止まるように）
const MAX_ALIAS_STEPS = 10;

const LESSON_URL_TARGET = Object.freeze({
    CHALLENGE: 'challenge',
    LESSON: 'lesson',
    COURSE: 'course',
    LIBRARY: 'library',
});

// GA の label に送る、URL の解け方（決めた値だけ）
const LESSON_URL_STATUS = Object.freeze({
    // 書いてあった id のまま見つかった
    EXACT: 'exact',
    // 対応表で今の id につないで見つかった
    ALIAS: 'alias',
    // チャレンジ（またはレッスン）が見つからず、その上のレッスン・コースを開いた
    FALLBACK: 'fallback',
    // どれも見つからず、コースの一覧を開いた
    NOT_FOUND: 'not_found',
});

/**
 * `?lesson=` の値を id に分ける。
 * @param {*} value - `?lesson=` の値。
 * @returns {?string[]} 1〜3 個の id（コース・レッスン・チャレンジの順）。id の形でなければ null。
 */
const splitLessonParam = (value) => {
    if (typeof value !== 'string') return null;
    const trimmed = value
        .trim()
        .toLowerCase()
        .replace(/^\/+|\/+$/g, '');
    if (!trimmed) return null;
    const segments = trimmed.split('/');
    if (segments.length > MAX_SEGMENTS) return null;
    if (!segments.every((s) => LESSON_URL_ID_PATTERN.test(s))) return null;
    return segments;
};

/**
 * 対応表をたどって、今の id にする。
 * @param {string} id - URL の id。
 * @param {object} [aliases] - 無くなった id → 今の id。
 * @returns {string} 今の id（表に無ければそのまま）。
 */
const resolveLessonId = (id, aliases = {}) => {
    let current = id;
    for (let i = 0; i < MAX_ALIAS_STEPS; i++) {
        if (!Object.prototype.hasOwnProperty.call(aliases, current)) break;
        current = aliases[current];
    }
    return current;
};

const notFound = () => ({
    target: LESSON_URL_TARGET.LIBRARY,
    status: LESSON_URL_STATUS.NOT_FOUND,
    course: null,
    lesson: null,
    challenge: null,
});

/**
 * レッスンと、それが入っているコースを探す。
 * @param {string} lessonId - レッスン id。
 * @param {Array} courses - 探すコース。
 * @returns {?{course: object, lesson: object}} 無ければ null。
 */
const findLessonWithCourse = (lessonId, courses) => {
    for (const course of courses) {
        const lesson = courseLessons(course).find((l) => l.id === lessonId);
        if (lesson) return { course, lesson };
    }
    return null;
};

/**
 * `?lesson=` の値から、開くものを決める。
 * @param {*} value - `?lesson=` の値。
 * @param {object} [options] - オプション（テスト用）。
 * @param {Array} [options.courses] - 探すコース。
 * @param {object} [options.aliases] - 対応表（lesson-ids.js の LESSON_ID_ALIASES の形）。
 * @returns {{target: string, status: string, course: ?object, lesson: ?object, challenge: ?object}} 開くもの。
 */
const resolveLessonUrl = (value, { courses = COURSES, aliases = LESSON_ID_ALIASES } = {}) => {
    const segments = splitLessonParam(value);
    if (!segments) return notFound();
    const [courseId, lessonId, challengeId] = segments;
    let fellBack = false;
    const statusOf = (id, resolved) => {
        if (fellBack) return LESSON_URL_STATUS.FALLBACK;
        return id === resolved ? LESSON_URL_STATUS.EXACT : LESSON_URL_STATUS.ALIAS;
    };

    if (challengeId) {
        const id = resolveLessonId(challengeId, aliases.challenges);
        const found = findChallenge(id, courses);
        if (found) {
            return { target: LESSON_URL_TARGET.CHALLENGE, status: statusOf(challengeId, id), ...found };
        }
        fellBack = true;
    }
    if (lessonId) {
        const id = resolveLessonId(lessonId, aliases.lessons);
        const found = findLessonWithCourse(id, courses);
        if (found) {
            return { target: LESSON_URL_TARGET.LESSON, status: statusOf(lessonId, id), ...found, challenge: null };
        }
        fellBack = true;
    }
    const id = resolveLessonId(courseId, aliases.courses);
    const course = findCourse(id, courses);
    if (course) {
        return {
            target: LESSON_URL_TARGET.COURSE,
            status: statusOf(courseId, id),
            course,
            lesson: null,
            challenge: null,
        };
    }
    return notFound();
};

/**
 * レッスン表を開くときに目立たせるチャレンジ（レッスンならその最初、コースならその最初のレッスンの最初）。
 * @param {object} result - resolveLessonUrl の結果。
 * @returns {?string} チャレンジ id。目立たせないなら null。
 */
const lessonUrlFocusChallengeId = (result) => {
    let lesson = null;
    if (result.target === LESSON_URL_TARGET.LESSON) lesson = result.lesson;
    else if (result.target === LESSON_URL_TARGET.COURSE) lesson = courseLessons(result.course)[0] || null;
    const first = lesson && lesson.challenges[0];
    return first ? first.id : null;
};

/**
 * レッスンを開く URL を作る（ワークシートのリンクや QR に使う）。`/` はそのまま書く（読みやすいように）。
 * @param {object} ids - id。
 * @param {string} ids.courseId - コース id。
 * @param {string} [ids.lessonId] - レッスン id。
 * @param {string} [ids.challengeId] - チャレンジ id（書くならレッスン id も書く）。
 * @param {string} [base] - サイトの URL（既定は本番）。
 * @returns {string} URL。
 */
const lessonUrlFor = ({ courseId, lessonId = null, challengeId = null }, base = LESSON_URL_BASE) => {
    const segments = [courseId, lessonId, lessonId ? challengeId : null].filter(Boolean);
    return `${base}?${LESSON_URL_PARAM}=${segments.join('/')}`;
};

/**
 * チャレンジを開く URL を、チャレンジの id から作る。
 * @param {string} challengeId - チャレンジ id。
 * @param {object} [options] - オプション。
 * @param {Array} [options.courses] - 探すコース（テスト用）。
 * @param {string} [options.base] - サイトの URL。
 * @returns {?string} URL。チャレンジが無ければ null。
 */
const lessonUrlForChallenge = (challengeId, { courses = COURSES, base = LESSON_URL_BASE } = {}) => {
    const found = findChallenge(challengeId, courses);
    if (!found) return null;
    return lessonUrlFor(
        { courseId: found.course.id, lessonId: found.lesson.id, challengeId: found.challenge.id },
        base,
    );
};

/**
 * URL で開いたことの GA のイベント。先生がログイン中なら null（送らない）。
 * @param {object} result - resolveLessonUrl の結果。
 * @param {object} [options] - オプション。
 * @param {boolean} [options.teacherLoggedIn] - 先生がログイン中か。
 * @returns {?object} イベント（analytics.event に渡す形）。
 */
const lessonUrlOpenEvent = (result, { teacherLoggedIn = false } = {}) => {
    if (teacherLoggedIn) return null;
    const event = {
        category: LESSON_ANALYTICS_CATEGORY,
        action: LESSON_EVENTS.URL_OPEN,
        label: result.status,
        ...LESSON_EVENT_EMPTY_PARAMS,
    };
    if (result.course) event.course_id = result.course.id;
    if (result.lesson) event.lesson_id = result.lesson.id;
    if (result.challenge) event.challenge_id = result.challenge.id;
    return event;
};

/**
 * `?lesson=` の値でレッスンを開く（起動のときに 1 回だけ呼ぶ）。チャレンジは startChallenge で始め
 * （作品の表示を待ち、変更があれば確かめる・containers/lesson-mode.jsx）、それ以外はレッスン表を開く。
 * @param {Function} dispatch - Redux の dispatch。
 * @param {*} value - `?lesson=` の値。
 * @param {object} [options] - オプション。
 * @param {boolean} [options.teacherLoggedIn] - 先生がログイン中か（GA に送らない）。
 * @param {Function} [options.send] - GA に送る関数（テスト用）。
 * @param {Array} [options.courses] - 探すコース（テスト用）。
 * @param {object} [options.aliases] - 対応表（テスト用）。
 * @returns {?object} resolveLessonUrl の結果。値が無ければ null（何もしない）。
 */
const openLessonUrl = (
    dispatch,
    value,
    { teacherLoggedIn = false, send = analytics.event, ...resolveOptions } = {},
) => {
    if (value === null || typeof value === 'undefined') return null;
    const result = resolveLessonUrl(value, resolveOptions);
    // レッスンに入ったので、「レッスン」ボタンのはじめての人向けの吹き出しは出さない
    dispatch(markTutorialSeen());
    if (result.target === LESSON_URL_TARGET.CHALLENGE) {
        dispatch(startChallenge(result.challenge.id));
    } else {
        const focusId = lessonUrlFocusChallengeId(result);
        // URL が指したもの（コース・レッスン）も渡す。そのチャレンジ自身を目立たせ、コースならコースの見出しへスクロールする（#4613）
        if (focusId) dispatch(focusLessonsLibrary(focusId, result.target));
        dispatch(openLessonsLibrary());
    }
    try {
        const event = lessonUrlOpenEvent(result, { teacherLoggedIn });
        if (event) send(event);
    } catch (_e) {
        // 計測に失敗してもレッスンは開く
    }
    return result;
};

export {
    LESSON_URL_BASE,
    LESSON_URL_PARAM,
    LESSON_URL_STATUS,
    LESSON_URL_TARGET,
    lessonUrlFocusChallengeId,
    lessonUrlFor,
    lessonUrlForChallenge,
    lessonUrlOpenEvent,
    openLessonUrl,
    resolveLessonId,
    resolveLessonUrl,
    splitLessonParam,
};
