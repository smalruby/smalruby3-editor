// レッスン表を「いまのレッスン」を見せて開く（#1520）。「できた！」の「次のチャレンジ」と、
// 課題バーの「ほかのチャレンジへ」が同じ動きをするので、ここにまとめる。
import { selectStudentLesson } from '../../reducers/classroom';
import { focusLessonsLibrary, focusLessonsLibraryStart, setLibraryAssignmentOnly } from '../../reducers/lesson-mode';
import { openLessonsLibrary } from '../../reducers/modals';
import { markTutorialSeen } from '../../reducers/tutorial-onboarding';
import { courseLessons, findCourse } from './courses';

/**
 * レッスン表を開き、`challengeId` のレッスンへスクロールして、次のまだできていない
 * チャレンジを目立たせる（見せ方は lesson-progress.js の lessonsLibraryFocus）。
 * @param {Function} dispatch - Redux の dispatch。
 * @param {?string} challengeId - いまのチャレンジ id。null ならふつうに開く。
 */
export const openLessonsLibraryAt = (dispatch, challengeId) => {
    if (challengeId) dispatch(focusLessonsLibrary(challengeId));
    dispatch(openLessonsLibrary());
};

/**
 * レッスン表を、コースの見出しの所で開く（「できた！」の、高校の「情報」の「見てみる」）。URL の `?lesson=<コース>` と
 * 同じ見せ方で、日本語のコースなら言語のボタンも日本語になる。
 * @param {Function} dispatch - Redux の dispatch。
 * @param {string} courseId - コース id。無いコースならふつうに開く。
 */
export const openLessonsLibraryAtCourse = (dispatch, courseId) => {
    const course = findCourse(courseId);
    if (course) dispatch(focusLessonsLibrary(courseLessons(course)[0].challenges[0].id, 'course'));
    dispatch(openLessonsLibrary());
};

/**
 * レッスン表を開き、記録から次にやるチャレンジ（まだ何もしていなければレッスン 1 の最初のチャレンジ）を
 * 目立たせる（ウェルカムの「レッスンを始める」・#1888。決め方は lesson-progress.js の startLessonsFocus）。
 * メニュー・ドロワーの「レッスン」と同じく、レッスン表を見たことを記録する（markTutorialSeen）。
 * @param {Function} dispatch - Redux の dispatch。
 */
export const openLessonsLibraryToStart = (dispatch) => {
    dispatch(markTutorialSeen());
    dispatch(focusLessonsLibraryStart());
    dispatch(openLessonsLibrary());
};

/**
 * レッスン表を、クラスの課題のチャレンジだけで開く（「はじめる」「レッスンを続ける」・#1599）。
 * 次にやる課題のチャレンジに「次はこれ！」を付ける（決め方は assignment-progress.js の
 * assignmentLibraryFocus）。
 * @param {Function} dispatch - Redux の dispatch。
 * @param {?string} [challengeId] - いまのチャレンジ id（この次からさがす）。null なら先頭から。
 */
export const openAssignmentLessonsLibrary = (dispatch, challengeId = null) => {
    dispatch(setLibraryAssignmentOnly(true));
    openLessonsLibraryAt(dispatch, challengeId);
};

/**
 * メニュー（PC のメニューバー・SP のドロワー）の「レッスン」の開き方を決める値（#3311）。
 * 生徒がクラスに参加していて、課題にレッスンが付いているあいだは、課題だけの表で開く
 * （リロードでレッスンモードが終わっても、課題へ戻る道になるように）。
 * connect の mapStateToProps に入れるので、再描画を増やさないよう値は真偽値と文字列だけにする。
 * @param {object} state - Redux の state。
 * @returns {{lessonsAssignmentOnly: boolean, lessonsChallengeId: ?string}} 開き方。
 */
export const menuLessonsProps = (state) => ({
    lessonsAssignmentOnly: Boolean(selectStudentLesson(state)),
    lessonsChallengeId: state.scratchGui.lessonMode.challengeId || null,
});

/**
 * メニュー・ドロワーの「レッスン」でレッスン表を開く（#3311）。レッスン表を見たことを記録し、
 * 課題（レッスン付き）に参加中なら課題だけの表、そうでなければいままでどおりコース全体の表で開く。
 * @param {Function} dispatch - Redux の dispatch。
 * @param {object} target - 開き方。
 * @param {boolean} target.assignmentOnly - 課題だけの表で開くか。
 * @param {?string} target.challengeId - いまのチャレンジ id（課題の表で、この次を「次はこれ！」にする）。
 */
export const openMenuLessonsLibrary = (dispatch, { assignmentOnly = false, challengeId = null } = {}) => {
    dispatch(markTutorialSeen());
    if (assignmentOnly) openAssignmentLessonsLibrary(dispatch, challengeId);
    else dispatch(openLessonsLibrary());
};

/**
 * connect の mergeProps（#3311）。menuLessonsProps の値を onOpenLessonsLibrary に結びつけ、
 * その値は子の props に渡さない。ownProps は最後に重ねる（テストで差しかえられるように）。
 * @param {object} stateProps - mapStateToProps の結果（menuLessonsProps を含む）。
 * @param {object} dispatchProps - mapDispatchToProps の結果。onOpenLessonsLibrary(target) を含む。
 * @param {object} ownProps - 親からの props。
 * @returns {object} 子に渡す props。
 */
export const mergeMenuLessonsProps = (stateProps, dispatchProps, ownProps) => {
    const { lessonsAssignmentOnly, lessonsChallengeId, ...rest } = stateProps;
    const target = { assignmentOnly: lessonsAssignmentOnly, challengeId: lessonsChallengeId };
    return {
        ...rest,
        ...dispatchProps,
        onOpenLessonsLibrary: () => dispatchProps.onOpenLessonsLibrary(target),
        ...ownProps,
    };
};
