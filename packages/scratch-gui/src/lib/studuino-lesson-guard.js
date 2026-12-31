// レッスンのコースと Studuino モード（書きこんで動かす）を重ねない判断（#3094）。判断は純粋関数で、ここに集める。
//
// 計測と制御のコース（自動でセンサーとモーターでうごかそう）は、文とヒントが通常モード（つないで動かす）のブロックを
// 前提にしている。Studuino モードのブロックではヒントどおりに組めないので、このコースは通常モード専用にし、
// 次の 2 つの入口をふさぐ。
//   - コースの途中で Studuino モードへ切り替えようとしたとき（メニュー）: 切り替えず、理由とレッスンをおえる道を出す
//   - Studuino モードのときに、このコースを始めようとしたとき: 通常モードへもどすよう促す（やめれば始めない）
//   - コースの途中に Studuino モードの作品をファイル・URL・クラスの課題から読みこもうとしたとき（#3111・#3123）: 読みこむ前に知らせ、
//     レッスンをおえて開くか、読みこまないかを選ぶ（lib/studuino-load-guard.js）
// 答えを書く問題のコース（日本語タブで解く）は、途中で切り替えようとしたときだけ、同じダイアログで止める。
// ほかのコースは対象外（Studuino モードで始めてよいかは、いまのまま）。設計は docs/studuino-mode/README.md。
import { courseLessons, findChallenge, findCourse } from './lessons/courses';

/** 通常モード専用のコースの id。 */
const NORMAL_MODE_ONLY_COURSE_IDS = Object.freeze(['jidou-sensor-motor']);

/** 確かめのダイアログの種類。 */
const STUDUINO_LESSON_GUARD_KINDS = Object.freeze({
    // コースの途中で Studuino モードへ切り替えようとした
    ENTER: 'enter',
    // Studuino モードのときに、このコースを始めようとした
    START: 'start',
    // コースの途中に Studuino モードの作品をファイル・URL・クラスの課題から読みこもうとした（#3111・#3123）
    LOAD: 'load',
});

/**
 * 通常モード専用のコースか。
 * @param {?string} courseId - コース id。
 * @returns {boolean} 通常モード専用なら true。
 */
const isNormalModeOnlyCourse = (courseId) => NORMAL_MODE_ONLY_COURSE_IDS.includes(courseId);

/**
 * チャレンジの入っているコースの id。
 * @param {?string} challengeId - チャレンジ id。
 * @returns {?string} コース id。無ければ null。
 */
const courseIdOfChallenge = (challengeId) => {
    if (!challengeId) return null;
    const found = findChallenge(challengeId);
    return found ? found.course.id : null;
};

/**
 * 答えを書く問題（日本語タブで解く）のコースか。Studuino モードでは日本語タブを使えない（#3084）ので、途中では切り替えさせない。
 * 始めるときは作品が新しくなって通常モードにもどり、作品を開くとレッスンがおわるので、その 2 つでは止めない。
 * @param {?string} courseId - コース id。
 * @returns {boolean} 答えを書く問題のコースなら true。
 */
const isAnswerCourse = (courseId) => {
    const course = courseId ? findCourse(courseId) : null;
    return Boolean(course && courseLessons(course).some(({ challenges }) => challenges.some((c) => c.answerProblem)));
};

/**
 * Studuino モードへ切り替えようとしたときに止めるか。開いているコースか、始めようとしているチャレンジの
 * コースが、通常モード専用か、答えを書く問題のコースなら止める。
 * @param {?object} lessonMode - redux の lessonMode（courseId・pendingChallengeId を見る）。
 * @returns {?{kind: string, courseId: string}} 止めるならダイアログの中身、止めないなら null。
 */
const enterStuduinoGuard = (lessonMode) => {
    if (!lessonMode) return null;
    const courseId = [lessonMode.courseId, courseIdOfChallenge(lessonMode.pendingChallengeId)].find(
        (id) => isNormalModeOnlyCourse(id) || isAnswerCourse(id),
    );
    return courseId ? { kind: STUDUINO_LESSON_GUARD_KINDS.ENTER, courseId } : null;
};

/**
 * チャレンジを始める前に、通常モードへもどすよう促すか。
 * @param {object} input - いまの状態。
 * @param {boolean} input.studuinoMode - Studuino モードか。
 * @param {?string} input.challengeId - 始めようとしているチャレンジ id。
 * @returns {?{kind: string, courseId: string}} 促すならダイアログの中身、促さないなら null。
 */
const startChallengeGuard = ({ studuinoMode, challengeId }) => {
    if (!studuinoMode) return null;
    const courseId = courseIdOfChallenge(challengeId);
    return isNormalModeOnlyCourse(courseId) ? { kind: STUDUINO_LESSON_GUARD_KINDS.START, courseId } : null;
};

/**
 * 作品を読みこむ前に、レッスンをおえるか聞くか（#3111）。
 * @param {object} input - いまの状態。
 * @param {?string} input.courseId - 開いている（始めようとしている）通常モード専用のコースの id
 *   （enterStuduinoGuard の courseId）。
 * @param {boolean} input.studuinoProject - 読みこもうとしている作品が Studuino モードか。
 * @returns {?{kind: string, courseId: string}} 聞くならダイアログの中身、聞かないなら null。
 */
const loadProjectGuard = ({ courseId, studuinoProject }) =>
    studuinoProject && isNormalModeOnlyCourse(courseId) ? { kind: STUDUINO_LESSON_GUARD_KINDS.LOAD, courseId } : null;

export {
    NORMAL_MODE_ONLY_COURSE_IDS,
    STUDUINO_LESSON_GUARD_KINDS,
    enterStuduinoGuard,
    isNormalModeOnlyCourse,
    loadProjectGuard,
    startChallengeGuard,
};
