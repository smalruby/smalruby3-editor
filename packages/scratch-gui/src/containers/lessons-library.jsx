// レッスン表のコンテナ。gui.jsx に常時マウントし、modals.lessonsLibrary が true の間だけ
// レッスン表（components/lessons-library）を出す。
//   - 開くたびに reloadProgress()（別のタブが書いた記録を写しに取り込む）
//   - チャレンジを押すと startChallenge(id)（containers/lesson-mode.jsx が開く流れを進める）
//     → レッスン表を閉じる
//   - 「できた！」の「次のチャレンジ」で開いたとき（lessonMode.libraryFocusChallengeId・#1520）は、
//     そのレッスンへスクロールし、次のまだできていないチャレンジを目立たせる。閉じるときに消す
//   - URL（?lesson=<コース>・<コース>/<レッスン>）で開いたとき（lessonMode.libraryFocusTarget・#4613）は、そのレッスンの
//     まだできていない最初のチャレンジ（URL が指したチャレンジ自身を含む）を目立たせ、コースならコースの見出しへスクロールする
//   - ウェルカムの「レッスンを始める」で開いたとき（lessonMode.libraryStartFocus・#1888）は、記録から次にやる
//     チャレンジを決めて同じように目立たせる（全部できていればメニューから開いたときと同じ）
//   - クラスのレッスンの課題に参加しているとき（classroom.studentLesson・#1599）は、上に課題の帯を出し、
//     先生が必須にしたチャレンジに ★ を付ける。「はじめる」「レッスンを続ける」で開いたとき
//     （lessonMode.libraryAssignmentOnly）は、課題のコースの課題のチャレンジだけを出し、次にやる課題の
//     チャレンジに「次はこれ！」。メニューの「レッスン」から開いたときはコース全体＋課題の帯
//   - チャレンジの途中でメニューの「レッスン」から開き直したとき（lessonMode.challengeId・#3386）は、そのチャレンジの
//     言語で開き、そのコースとレッスンを開いて「いまやっている」の印を付ける（ほかの開き方があればそちらが先。印はいつも付ける）
//   - 課題だけで開いたときは、課題のチャレンジのあとに「おさらい（課題の外）」（課題のコースのじゅんびチェックと、そのおすすめ
//     だけ・#2300）。そこから開いたチャレンジは「おさらい」（課題の数に入らない）
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo } from 'react';
import { useIntl } from 'react-intl';
import { connect } from 'react-redux';
import LessonAssignmentBand from '../components/lesson-assignment-band/lesson-assignment-band.jsx';
import LessonsLibraryComponent from '../components/lessons-library/lessons-library.jsx';
import {
    assignmentLibraryFocus,
    assignmentProgress,
    canSubmitAssignment,
    isAssignmentChallenge,
} from '../lib/lessons/assignment-progress';
import { COURSES, findCourse } from '../lib/lessons/courses';
import { sendMaterialOpenEvent } from '../lib/lessons/lesson-analytics';
import {
    currentChallengeFocus,
    lessonsLibraryFocus,
    lessonsLibraryFocusAt,
    startLessonsFocus,
} from '../lib/lessons/lesson-progress';
import { coursesForLocale } from '../lib/lessons/library-filter';
import { assignmentReviewChallenges, challengeOpenContext, recommendedChallengeIds } from '../lib/lessons/readiness';
import { requestStudentSubmit, selectIsStudentInClass, selectStudentLesson } from '../reducers/classroom';
import { clearLessonsLibraryFocus, reloadProgress, startChallenge } from '../reducers/lesson-mode';
import { closeLessonsLibrary } from '../reducers/modals';

const LessonsLibrary = ({
    assignmentName = null,
    assignmentOnly = false,
    colorMode,
    currentChallengeId = null,
    focusChallengeId = null,
    focusTarget = null,
    inClass = false,
    lesson = null,
    onReloadProgress,
    onRequestClose,
    onStartChallenge,
    onSubmitAssignment,
    openedJapaneseCourseId = null,
    progress,
    readiness = null,
    startFocus = false,
    submitted = false,
    teacherLoggedIn = false,
    visible,
}) => {
    const { locale } = useIntl();
    useEffect(() => {
        if (visible) onReloadProgress();
    }, [visible, onReloadProgress]);

    // 課題のコースがこの版に無いとき（版のずれ）は、課題だけの表示をあきらめてコース全体を出す
    const assignmentCourse = lesson ? findCourse(lesson.courseId) : null;
    const restricted = assignmentOnly && Boolean(assignmentCourse);
    const focus = useMemo(() => {
        if (restricted) return assignmentLibraryFocus(lesson, progress, focusChallengeId);
        if (focusChallengeId !== null) {
            // URL（?lesson=）で開いたときは、そのチャレンジ自身を目立たせる（#4613）
            return focusTarget
                ? lessonsLibraryFocusAt(focusChallengeId, progress)
                : lessonsLibraryFocus(focusChallengeId, progress);
        }
        return startFocus ? startLessonsFocus(progress) : null;
    }, [restricted, lesson, focusChallengeId, focusTarget, startFocus, progress]);
    // URL でコースを開いたときは、コースの見出しへスクロールする（#4613）
    const focusCourseId = !restricted && focusTarget === 'course' && focus ? focus.courseId : null;
    // いまやっているチャレンジ（#3386）。ほかの開き方（focus）が無いときは、その言語で開く
    const current = useMemo(() => currentChallengeFocus(currentChallengeId), [currentChallengeId]);
    const initialLanguage = (focus && focus.language) || (current && current.language) || null;
    const status = useMemo(() => assignmentProgress(lesson, progress), [lesson, progress]);
    const courses = useMemo(
        () =>
            restricted
                ? [assignmentCourse]
                : coursesForLocale(COURSES, locale, [
                      assignmentCourse && assignmentCourse.id,
                      focus && focus.courseId,
                      current && current.courseId,
                      openedJapaneseCourseId,
                  ]),
        [assignmentCourse, current, focus, locale, openedJapaneseCourseId, restricted],
    );
    // じゅんびチェックで「おすすめ」になったチャレンジ（カードに「おすすめ」の印・#2299）
    const recommendedIds = useMemo(() => (readiness ? recommendedChallengeIds(readiness) : []), [readiness]);
    // 課題だけのときは、課題のチャレンジのあとに「おさらい（課題の外）」（じゅんびチェックとそのおすすめだけ・#2300）
    const reviewChallenges = useMemo(
        () => (restricted ? assignmentReviewChallenges(lesson, readiness) : []),
        [restricted, lesson, readiness],
    );

    const handleSelectChallenge = useCallback(
        (challengeId) => {
            // 課題のチャレンジを開いたときだけ「課題から」（GA の計測・クラスへ送る分 #1600）。課題だけのレッスン表の
            // 「おさらい」から開いたときは「おさらい」（課題の数に入らない・#2300）
            onStartChallenge(
                challengeId,
                restricted
                    ? challengeOpenContext(lesson, challengeId, true)
                    : { fromAssignment: isAssignmentChallenge(lesson, challengeId) },
            );
            onRequestClose();
        },
        [lesson, onRequestClose, onStartChallenge, restricted],
    );

    // 関連する教材のリンクを押した（#2795）。リンクは新しいタブで開くので、レッスン表は閉じない
    const handleOpenMaterial = useCallback(
        (courseId, materialId) => sendMaterialOpenEvent(findCourse(courseId), materialId, { teacherLoggedIn }),
        [teacherLoggedIn],
    );

    const handleSubmitAssignment = useCallback(() => {
        onRequestClose();
        onSubmitAssignment();
    }, [onRequestClose, onSubmitAssignment]);

    if (!visible) return null;
    return (
        <LessonsLibraryComponent
            assignmentBand={
                status ? (
                    <LessonAssignmentBand
                        assignmentName={assignmentName}
                        completionAll={lesson.completion.type !== 'count'}
                        canSubmit={canSubmitAssignment(lesson, status)}
                        status={status}
                        submitted={submitted}
                        onSubmit={handleSubmitAssignment}
                    />
                ) : null
            }
            assignmentChallengeIds={restricted ? lesson.challengeIds : null}
            colorMode={colorMode}
            courses={courses}
            currentChallengeId={current ? current.challengeId : null}
            inClass={inClass}
            progress={progress}
            recommendedChallengeIds={recommendedIds}
            requiredChallengeIds={lesson ? lesson.requiredChallengeIds : []}
            reviewChallenges={reviewChallenges}
            {...(initialLanguage ? { initialLanguage } : {})}
            focusCourseId={focusCourseId}
            focusLessonId={focus ? focus.lessonId : null}
            nextChallengeId={focus ? focus.nextChallengeId : null}
            onOpenMaterial={handleOpenMaterial}
            onRequestClose={onRequestClose}
            onSelectChallenge={handleSelectChallenge}
        />
    );
};

LessonsLibrary.propTypes = {
    // 参加している課題の名前（課題の帯に出す）
    assignmentName: PropTypes.string,
    // 課題のチャレンジだけで開くか（「はじめる」「レッスンを続ける」）
    assignmentOnly: PropTypes.bool,
    // 色のモード。カードの帯をブロックと同じ色にする
    colorMode: PropTypes.string.isRequired,
    // いまやっているチャレンジ id（レッスンの外では null・#3386）
    currentChallengeId: PropTypes.string,
    // 「次のチャレンジ」で開いたときの、いまのチャレンジ id（null ならふつうに開く）
    focusChallengeId: PropTypes.string,
    // focusChallengeId を URL（?lesson=）で入れたとき、URL が指したもの（'course' / 'lesson'・#4613）。「次のチャレンジ」では null
    focusTarget: PropTypes.oneOf(['course', 'lesson']),
    // 生徒としてクラスに参加中か（お知らせの出す相手を絞る・#5150）
    inClass: PropTypes.bool,
    // 参加している課題のレッスンの設定（assignment-progress.js の normalizeAssignmentLesson）。無ければ null
    lesson: PropTypes.shape({
        courseId: PropTypes.string.isRequired,
        challengeIds: PropTypes.arrayOf(PropTypes.string).isRequired,
        requiredChallengeIds: PropTypes.arrayOf(PropTypes.string).isRequired,
        completion: PropTypes.shape({ type: PropTypes.string.isRequired }).isRequired,
        submitWork: PropTypes.bool.isRequired,
    }),
    onReloadProgress: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired,
    onStartChallenge: PropTypes.func.isRequired,
    onSubmitAssignment: PropTypes.func.isRequired,
    // このページで最後に開いた日本語のコース。日本語でない表示でも一覧に残す
    openedJapaneseCourseId: PropTypes.string,
    progress: PropTypes.shape({ challenges: PropTypes.object.isRequired }).isRequired,
    // じゅんびチェックの記録（lib/lessons/readiness.js）
    readiness: PropTypes.shape({ courses: PropTypes.object }),
    // ウェルカムの「レッスンを始める」で開いたか（記録から次にやるチャレンジを目立たせる）
    startFocus: PropTypes.bool,
    // 作品をもう提出したか（帯の提出の案内はクラスの画面と同じく、はじめて提出するまで）
    submitted: PropTypes.bool,
    // 先生がクラス管理にログイン中か（そのときは GA に送らない）
    teacherLoggedIn: PropTypes.bool,
    visible: PropTypes.bool.isRequired,
};

const mapStateToProps = (state) => ({
    assignmentName: state.scratchGui.classroom ? state.scratchGui.classroom.assignmentName : null,
    assignmentOnly: Boolean(state.scratchGui.lessonMode.libraryAssignmentOnly),
    inClass: selectIsStudentInClass(state),
    lesson: selectStudentLesson(state),
    submitted: Boolean(state.scratchGui.classroom && state.scratchGui.classroom.submissionStatus),
    colorMode: state.scratchGui.settings.colorMode,
    currentChallengeId: state.scratchGui.lessonMode.challengeId || null,
    focusChallengeId: state.scratchGui.lessonMode.libraryFocusChallengeId,
    focusTarget: state.scratchGui.lessonMode.libraryFocusTarget || null,
    openedJapaneseCourseId: state.scratchGui.lessonMode.openedJapaneseCourseId || null,
    progress: state.scratchGui.lessonMode.progress,
    readiness: state.scratchGui.lessonMode.readiness || null,
    startFocus: Boolean(state.scratchGui.lessonMode.libraryStartFocus),
    teacherLoggedIn: Boolean(state.scratchGui.classroom && state.scratchGui.classroom.teacherLoggedIn),
    visible: state.scratchGui.modals.lessonsLibrary,
});

const mapDispatchToProps = (dispatch) => ({
    onReloadProgress: () => dispatch(reloadProgress()),
    onRequestClose: () => {
        dispatch(closeLessonsLibrary());
        dispatch(clearLessonsLibraryFocus());
    },
    onStartChallenge: (challengeId, options) => dispatch(startChallenge(challengeId, options)),
    onSubmitAssignment: () => dispatch(requestStudentSubmit('lessons_library')),
});

export { LessonsLibrary, mapStateToProps };
export default connect(mapStateToProps, mapDispatchToProps)(LessonsLibrary);
