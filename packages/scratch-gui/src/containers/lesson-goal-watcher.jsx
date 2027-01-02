import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { connect } from 'react-redux';
import LessonCompletedToast from '../components/lesson-completed-toast/lesson-completed-toast.jsx';
import {
    assignmentProgress,
    isAssignmentChallenge,
    isAssignmentJustCleared,
} from '../lib/lessons/assignment-progress.js';
import { findChallenge, lessonNumberOf } from '../lib/lessons/courses.js';
import { attachGoalMonitor } from '../lib/lessons/goal-monitor.js';
import { EDITOR_TABS, evaluateGoal, validateGoal } from '../lib/lessons/goal.js';
import { LESSON_EVENTS, sendLessonEvent, sendMaterialOpenEvent } from '../lib/lessons/lesson-analytics.js';
import {
    completedAction,
    courseProgress,
    isChallengeCompleted,
    lessonSkipOffer,
} from '../lib/lessons/lesson-progress.js';
import { openAssignmentLessonsLibrary, openLessonsLibraryAt } from '../lib/lessons/open-lessons-library.js';
import { challengeOpenContext, readinessResult, recommendedChallenges } from '../lib/lessons/readiness.js';
import { challengeForRole } from '../lib/lessons/role-swap.js';
import { measureToastPlacement } from '../lib/lessons/toast-placement.js';
import { useMeasuredPlace } from '../lib/lessons/use-measured-place.js';
import { requestStudentSubmit, selectStudentLesson } from '../reducers/classroom.js';
import {
    closeLesson,
    dismissCompleted,
    markChallengeCompleted,
    offerNotYet,
    openChallenge,
    setTaskPartsDone,
    startChallenge,
} from '../reducers/lesson-mode.js';

// Always-mounted container. While a challenge is open (lesson mode) it watches the VM
// for the challenge's goal; when the goal is met it records the challenge as completed
// and shows the "You did it!" toast. Outside lesson mode it renders nothing.
// goal の `tab` が見るタブの名前（reducers/editor-tab.js の index の順。goal.js の EDITOR_TABS）
const tabName = (index) => EDITOR_TABS[index] || null;

const LessonGoalWatcher = ({
    vm,
    activeTabIndex = 0,
    assignmentName = null,
    challengeId,
    completedHidden = false,
    fromAssignment = false,
    fromReview = false,
    hintSession = 0,
    lastAssignmentChallengeId = null,
    justCompletedId,
    justCompletedNew = false,
    justCompletedWith = [],
    lesson = null,
    onCompleted,
    onDismiss,
    onNextChallenge,
    onNotYet,
    onOpenChallenge,
    onCloseLesson,
    onSkipLesson,
    onStartChallenge = null,
    onSubmitAssignment,
    onTaskPartsDone,
    partQuizMissed = false,
    partQuizSolved = 0,
    progress,
    readiness = null,
    readinessAnswered = 0,
    role = null,
    teacherLoggedIn = false,
}) => {
    const found = useMemo(() => (challengeId === null ? null : findChallenge(challengeId)), [challengeId]);
    const challenge = found ? found.challenge : null;
    const goal = challenge ? challenge.goal : null;
    // 言葉の条件は、役で入れかわる（送る名前を見分ける goalAsShimacat・#5947）。goal は役で変わらない
    const taskParts = challenge ? challengeForRole(challenge, role).taskParts || null : null;

    const onCompletedRef = useRef(onCompleted);
    onCompletedRef.current = onCompleted;
    // 課題バーの［どこがまだ？］のために、言葉ごとの「できた」と、動かしたのに「できた！」が出ないことを知らせる（#5858）
    const notYetRef = useRef({});
    notYetRef.current = { onNotYet, onTaskPartsDone };
    const notYetSeconds = challenge ? challenge.notYetSeconds || null : null;

    // エディタの画面の状態（goal の `tab` / `partQuiz` が見る・#2134。ルビータブは `ruby`・#3042）。見張りは ref から読み、変わったら判定を予約する
    const uiRef = useRef({});
    uiRef.current = { activeTab: tabName(activeTabIndex), partQuizSolved, readinessAnswered };
    const monitorRef = useRef(null);
    // 課題の文の言葉ごとの「できた」（taskParts の順。組の無いチャレンジ・始める前は null・#5856）
    const partsDoneRef = useRef(null);
    // 同じチャレンジを始めなおしたとき（hintSession が変わる）と、役を変えたときも、前の記録を捨てて付け直す
    useEffect(() => {
        if (!vm || !goal || challengeId === null) return () => {};
        const detach = attachGoalMonitor(vm, goal, () => onCompletedRef.current(challengeId), {
            getUi: () => uiRef.current,
            parts: taskParts,
            onPartsChange: (done) => {
                partsDoneRef.current = done;
                if (notYetRef.current.onTaskPartsDone) notYetRef.current.onTaskPartsDone(challengeId, done);
            },
            onNotYet: () => {
                if (notYetRef.current.onNotYet) notYetRef.current.onNotYet(challengeId);
            },
            notYetSeconds,
        });
        monitorRef.current = detach;
        return () => {
            monitorRef.current = null;
            partsDoneRef.current = null;
            detach();
        };
    }, [vm, goal, taskParts, notYetSeconds, challengeId, hintSession, role]);
    useEffect(() => {
        if (monitorRef.current && monitorRef.current.refresh) monitorRef.current.refresh();
    }, [activeTabIndex, partQuizSolved, readinessAnswered]);

    // 「できた！」を練習用の基板のパネル（#2672）と、スマホのサイドレール（#4943）にかぶせない。出すとき・窓の大きさが変わったとき・
    // パネル・レールが出る/消える/ひらく/たたむとき（document.body の直下に portal で描かれ、要素が入れ替わる）に測る
    const toastShown = challengeId !== null && justCompletedId === challengeId;
    const toastPlace = useMeasuredPlace(toastShown ? measureToastPlacement : null);

    // Debug / test hook (like window.smalruby.vm): attach a goal to the live VM without
    // opening a challenge, or open / complete a challenge without the lesson UI. Used by
    // the integration tests (and pw-check) until the lesson UI exists.
    useEffect(() => {
        if (!vm || typeof window === 'undefined') return () => {};
        window.smalruby = window.smalruby || {};
        window.smalruby.lessonGoal = {
            attach: (testGoal, onSatisfied) => attachGoalMonitor(vm, testGoal, onSatisfied),
            evaluateGoal,
            validateGoal,
            taskPartsDone: () => partsDoneRef.current,
            openChallenge: (id) => onOpenChallenge && onOpenChallenge(id),
            closeLesson: () => onCloseLesson && onCloseLesson(),
            markCompleted: (id) => onCompletedRef.current(id),
        };
        return () => {
            if (window.smalruby) delete window.smalruby.lessonGoal;
        };
    }, [vm, onOpenChallenge, onCloseLesson]);

    // 「次のチャレンジ」: 「できた！」を閉じて、レッスン表をいまのレッスンで開く（#1520）。
    // レッスンモードは抜けない（レッスン表を閉じたら、いまのチャレンジにもどる）
    // 課題のチャレンジからは、レッスン表を課題のチャレンジだけで開く（#1599）
    // 課題の「おさらい」のチャレンジからも、課題のチャレンジだけで開く（おさらいの前にやっていた課題のチャレンジの次から・#2300）
    const handleNextChallenge = useCallback(() => {
        onDismiss();
        if (fromReview && !fromAssignment) onNextChallenge(lastAssignmentChallengeId, true);
        else onNextChallenge(challengeId, fromAssignment);
    }, [challengeId, fromAssignment, fromReview, lastAssignmentChallengeId, onDismiss, onNextChallenge]);

    // 「どこでしょう？」を 1 回もまちがえずに答えたときに出す、次のレッスンへの道（lesson-progress.js の
    // lessonSkipOffer）。飛ばしたチャレンジは「できた」にしない。課題から開いていて、進む先も課題のチャレンジなら、
    // 課題から開いたままにする
    const skipOffer = useMemo(
        () =>
            challengeId !== null && justCompletedId === challengeId
                ? lessonSkipOffer({
                      challengeId,
                      progress,
                      isNew: justCompletedNew,
                      missed: partQuizMissed,
                      assignmentLesson: lesson,
                  })
                : null,
        [challengeId, justCompletedId, justCompletedNew, lesson, partQuizMissed, progress],
    );
    const handleSkipLesson = useCallback(() => {
        if (!skipOffer || !onSkipLesson) return;
        sendLessonEvent(LESSON_EVENTS.LESSON_SKIP, found, { fromAssignment, teacherLoggedIn });
        onDismiss();
        onSkipLesson(skipOffer.challengeId, fromAssignment && isAssignmentChallenge(lesson, skipOffer.challengeId));
    }, [found, fromAssignment, lesson, onDismiss, onSkipLesson, skipOffer, teacherLoggedIn]);

    // じゅんびチェックの「おすすめ」のチャレンジを開く（#2299）。課題の流れの中（課題・おさらいのチャレンジ）なら、課題に
    // 入っているものは課題から、課題の外のものは「おさらい」として開く（課題の数に入らない・#2300）
    const handleOpenRecommended = useCallback(
        (id) => {
            onDismiss();
            if (onStartChallenge)
                onStartChallenge(id, challengeOpenContext(lesson, id, fromAssignment || fromReview));
        },
        [fromAssignment, fromReview, lesson, onDismiss, onStartChallenge],
    );

    // 関連する教材のリンクを押した（#2795）。リンクは新しいタブで開くので、「できた！」は閉じない
    const handleOpenMaterial = useCallback(
        (materialId) => sendMaterialOpenEvent(found && found.course, materialId, { teacherLoggedIn }),
        [found, teacherLoggedIn],
    );

    const handleSubmitAssignment = useCallback(() => {
        onDismiss();
        onSubmitAssignment();
    }, [onDismiss, onSubmitAssignment]);

    // この「できた」ではじめて課題クリアになったときだけ「課題クリア！」（段 1 の「レッスン n ぜんぶできた！」
    // より優先・1 回だけ）。課題クリアのあとにできたものはふつうの「できた！」に戻る
    const assignmentCleared =
        toastShown &&
        Boolean(challenge) &&
        [...justCompletedWith, { id: challenge.id, isNew: justCompletedNew }].some(({ id, isNew }) =>
            isAssignmentJustCleared(lesson, progress, id, isNew),
        );
    // 答えを書く問題は、画面の中で結果と次の行き先を見せる（components/lesson-answer/）。「できた！」は重ねず、
    // 課題クリアだけを知らせる
    const toldByScreen = toastShown && Boolean(challenge && challenge.answerProblem) && !assignmentCleared;
    useEffect(() => {
        if (toldByScreen) onDismiss();
    }, [toldByScreen, onDismiss]);

    if (!challenge || !toastShown || toldByScreen) return null;
    const { course } = found;
    // じゅんびチェックの結果（#2299）: 全部 1 回で正解なら「じゅんび OK！」、ほかは「おすすめ」のチャレンジ
    let readinessSummary = null;
    if (challenge.readinessCheck && readiness) {
        const result = readinessResult(course, readiness);
        readinessSummary = {
            allCorrect: result.allCorrect,
            correctCount: result.correctIds.length,
            total: result.total,
            recommended: recommendedChallenges(course, readiness).map((r) => ({
                id: r.challenge.id,
                name: r.challenge.name,
                courseName: r.course.name,
                lessonNumber: lessonNumberOf(r.course, r.lesson),
                number: r.challenge.number,
            })),
        };
    }
    return (
        <LessonCompletedToast
            action={completedAction(challenge.id, progress)}
            {...(assignmentCleared
                ? {
                      assignmentCleared: true,
                      assignmentName,
                      assignmentChallenges: assignmentProgress(lesson, progress).challenges,
                      onSubmitAssignment: lesson.submitWork ? handleSubmitAssignment : null,
                  }
                : {})}
            challengeId={challenge.id}
            challenges={found.lesson.challenges.map((c) => ({
                id: c.id,
                completed: isChallengeCompleted(progress, c.id),
                advanced: c.advanced,
            }))}
            courseCompleted={courseProgress(course, progress).allCompleted}
            courseName={course.name}
            hidden={completedHidden}
            lessonName={found.lesson.name}
            lessonNumber={lessonNumberOf(course, found.lesson)}
            onClose={onDismiss}
            onNextChallenge={handleNextChallenge}
            quiz={challenge.quiz || null}
            readiness={readinessSummary}
            onOpenRecommended={readinessSummary ? handleOpenRecommended : null}
            placement={toastPlace}
            materials={course.materials}
            onOpenMaterial={handleOpenMaterial}
            skipLesson={skipOffer}
            onSkipLesson={skipOffer && onSkipLesson ? handleSkipLesson : null}
        />
    );
};

LessonGoalWatcher.propTypes = {
    // いま開いているタブ（reducers/editor-tab.js の activeTabIndex）
    activeTabIndex: PropTypes.number,
    // 「どこでしょう？」のクイズで正しく答えた数（reducers/lesson-mode.js の partQuizSolved）
    partQuizSolved: PropTypes.number,
    // 「どこでしょう？」のクイズで 1 回でもまちがえたか（reducers/lesson-mode.js の partQuizMissed）
    partQuizMissed: PropTypes.bool,
    // じゅんびチェックの記録（lib/lessons/readiness.js）と、答えて進んだ問いの数（goal の `readinessCheck` が見る）
    readiness: PropTypes.shape({ courses: PropTypes.object }),
    readinessAnswered: PropTypes.number,
    // ペアの役（lib/lessons/role-swap.js の ROLES）。役の無いチャレンジは null
    role: PropTypes.string,
    // 参加している課題の名前（「課題クリア！」の 2 行目）
    assignmentName: PropTypes.string,
    challengeId: PropTypes.string,
    // 「できた！」をいっとき隠しているか（課題バーの全文を開いているあいだ・#1639）。描いたまま隠すので、
    // クイズで選んだものは残る
    completedHidden: PropTypes.bool,
    // いまのチャレンジをクラスの課題から開いたか
    fromAssignment: PropTypes.bool,
    // いまのチャレンジを課題の「おさらい（課題の外）」として開いたか（#2300）
    fromReview: PropTypes.bool,
    // チャレンジを開いた回数（reducers/lesson-mode.js の hintSession）。同じチャレンジを始めなおしたことが分かる
    hintSession: PropTypes.number,
    // 最後に課題から開いた課題のチャレンジ id（おさらいの「次のチャレンジ」の起点）
    lastAssignmentChallengeId: PropTypes.string,
    justCompletedId: PropTypes.string,
    // 「できた！」のチャレンジが、この「できた」ではじめて記録に入ったか
    justCompletedNew: PropTypes.bool,
    // 一度にできた、ほかのチャレンジ（reducers/lesson-mode.js の justCompletedWith）
    justCompletedWith: PropTypes.arrayOf(
        PropTypes.shape({ id: PropTypes.string.isRequired, isNew: PropTypes.bool.isRequired }),
    ),
    // 参加している課題のレッスンの設定（assignment-progress.js）。無ければ null
    lesson: PropTypes.shape({
        challengeIds: PropTypes.arrayOf(PropTypes.string).isRequired,
        submitWork: PropTypes.bool.isRequired,
    }),
    onCloseLesson: PropTypes.func,
    onCompleted: PropTypes.func.isRequired,
    onDismiss: PropTypes.func.isRequired,
    onNextChallenge: PropTypes.func.isRequired,
    // 動かしたのに「できた！」が出なかった（(challengeId)。課題バーに［どこがまだ？］を出す）
    onNotYet: PropTypes.func,
    onOpenChallenge: PropTypes.func,
    // 「レッスン n へ進む」: そのチャレンジを始める（(challengeId, fromAssignment)）
    onSkipLesson: PropTypes.func,
    // チャレンジを始める（(challengeId, {fromAssignment, fromReview})。じゅんびチェックの「おすすめ」）
    onStartChallenge: PropTypes.func,
    onSubmitAssignment: PropTypes.func.isRequired,
    // 課題の文の言葉ごとの「できた」が変わった（(challengeId, done)）
    onTaskPartsDone: PropTypes.func,
    // lesson-progress.js の記録（「できた！」のボタンを決める）
    progress: PropTypes.shape({ challenges: PropTypes.object.isRequired }).isRequired,
    teacherLoggedIn: PropTypes.bool,
    vm: PropTypes.object,
};

const mapStateToProps = (state) => ({
    vm: state.scratchGui.vm,
    activeTabIndex: state.scratchGui.editorTab ? state.scratchGui.editorTab.activeTabIndex : 0,
    partQuizSolved: state.scratchGui.lessonMode.partQuizSolved || 0,
    partQuizMissed: Boolean(state.scratchGui.lessonMode.partQuizMissed),
    readiness: state.scratchGui.lessonMode.readiness || null,
    readinessAnswered: state.scratchGui.lessonMode.readinessAnswered || 0,
    assignmentName: state.scratchGui.classroom ? state.scratchGui.classroom.assignmentName : null,
    challengeId: state.scratchGui.lessonMode.challengeId,
    completedHidden: Boolean(state.scratchGui.lessonMode.completedHidden),
    fromAssignment: Boolean(state.scratchGui.lessonMode.fromAssignment),
    fromReview: Boolean(state.scratchGui.lessonMode.fromReview),
    hintSession: state.scratchGui.lessonMode.hintSession || 0,
    lastAssignmentChallengeId: state.scratchGui.lessonMode.lastAssignmentChallengeId || null,
    justCompletedId: state.scratchGui.lessonMode.justCompletedId,
    justCompletedNew: Boolean(state.scratchGui.lessonMode.justCompletedNew),
    justCompletedWith: state.scratchGui.lessonMode.justCompletedWith,
    lesson: selectStudentLesson(state),
    progress: state.scratchGui.lessonMode.progress,
    role: state.scratchGui.lessonMode.role || null,
    teacherLoggedIn: Boolean(state.scratchGui.classroom && state.scratchGui.classroom.teacherLoggedIn),
});

const mapDispatchToProps = (dispatch) => ({
    onCompleted: (challengeId) => dispatch(markChallengeCompleted(challengeId)),
    onDismiss: () => dispatch(dismissCompleted()),
    onNextChallenge: (challengeId, fromAssignment) =>
        fromAssignment
            ? openAssignmentLessonsLibrary(dispatch, challengeId)
            : openLessonsLibraryAt(dispatch, challengeId),
    onNotYet: (challengeId) => dispatch(offerNotYet(challengeId)),
    onTaskPartsDone: (challengeId, done) => dispatch(setTaskPartsDone(challengeId, done)),
    onOpenChallenge: (challengeId) => dispatch(openChallenge(challengeId)),
    onCloseLesson: () => dispatch(closeLesson()),
    onSkipLesson: (challengeId, fromAssignment) => dispatch(startChallenge(challengeId, { fromAssignment })),
    onStartChallenge: (challengeId, options) => dispatch(startChallenge(challengeId, options)),
    onSubmitAssignment: () => dispatch(requestStudentSubmit('lesson_clear')),
});

export { LessonGoalWatcher };
export default connect(mapStateToProps, mapDispatchToProps)(LessonGoalWatcher);
