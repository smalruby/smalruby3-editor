// 答えを書く問題（チャレンジの `answerProblem`）を開いているあいだだけ、右の列をレッスンの欄に差しかえる。
// gui.jsx の右の列の、ステージの下に置く。`children`（コンソール・スプライトの一覧）は、隠すだけで描いたままにする。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo } from 'react';
import { useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { answerMessage } from '../components/lesson-answer/answer-messages';
import LessonAnswerScreen from '../components/lesson-answer/lesson-answer.jsx';
import { discardLessonProgram } from '../lib/lessons/answer-problems/lesson-program';
import { nextAnswerChallenge } from '../lib/lessons/answer-problems/next-challenge';
import { findChallenge } from '../lib/lessons/courses';
import { sendFirstAnswerEvent } from '../lib/lessons/lesson-analytics';
import { isChallengeCompleted } from '../lib/lessons/lesson-progress';
import { openAssignmentLessonsLibrary, openLessonsLibraryAt } from '../lib/lessons/open-lessons-library';
import { EMPTY_ANSWER, markAnswered, setAnswer, setAnswers } from '../reducers/answer-problem';
import { selectStudentLesson } from '../reducers/classroom';
import { JAPANESE_TAB_INDEX, activateTab } from '../reducers/editor-tab';
import { closeLesson, getCurrentChallenge, markChallengeCompleted, startChallenge } from '../reducers/lesson-mode';

const LessonAnswer = ({
    activeTabIndex,
    answers,
    assignmentLesson = null,
    challenge = null,
    children = null,
    dispatch,
    fromAssignment = false,
    fromReview = false,
    isStarting = false,
    lastAssignmentChallengeId = null,
    progress,
    teacherLoggedIn = false,
    vm = null,
}) => {
    const intl = useIntl();
    const id = challenge ? challenge.id : null;
    const handleAnswer = useCallback((key, value) => dispatch(setAnswer(id, key, value)), [dispatch, id]);
    const handleAnswered = useCallback(() => dispatch(markAnswered(id)), [dispatch, id]);
    const handleCompleted = useCallback(() => dispatch(markChallengeCompleted(id)), [dispatch, id]);
    const { clearedAt = null } = progress;
    const handleJudged = useCallback(
        (isRight) => sendFirstAnswerEvent(findChallenge(id), isRight, { clearedAt, fromAssignment, teacherLoggedIn }),
        [clearedAt, fromAssignment, id, teacherLoggedIn],
    );
    const handleSetAnswers = useCallback((values) => dispatch(setAnswers(id, values)), [dispatch, id]);
    // 課題の「おさらい」からは、続きを始めずに課題だけのレッスン表へもどる（「できた！」の「次のチャレンジ」と同じ）
    const next = useMemo(
        () => (id && !fromReview ? nextAnswerChallenge(id, fromAssignment ? assignmentLesson : null) : null),
        [assignmentLesson, fromAssignment, fromReview, id],
    );
    const handleNext = useCallback(() => {
        if (next) dispatch(startChallenge(next.challengeId, { fromAssignment }));
        else if (fromReview) openAssignmentLessonsLibrary(dispatch, lastAssignmentChallengeId);
        else if (fromAssignment) openAssignmentLessonsLibrary(dispatch, id);
        else openLessonsLibraryAt(dispatch, id);
    }, [dispatch, fromAssignment, fromReview, id, lastAssignmentChallengeId, next]);
    // ほかの作品を開いたら（ファイルから読みこむ・新しい作品・課題の作品など）、レッスンをおえる。レッスンの
    // プログラムは、開いた作品に残さない。チャレンジを始めるときの新しい作品では閉じない
    const isShown = Boolean(challenge && challenge.answerProblem);
    useEffect(() => {
        if (!isShown || isStarting || !vm || !vm.runtime) return () => {};
        const handleLoaded = () => {
            discardLessonProgram();
            dispatch(closeLesson());
        };
        vm.runtime.on('PROJECT_LOADED', handleLoaded);
        return () => vm.runtime.removeListener('PROJECT_LOADED', handleLoaded);
    }, [dispatch, isShown, isStarting, vm]);
    // レッスンのあいだは、いつも日本語タブに置く。始める前の作品を片づける途中の「コードタブへもどる」（ruby-tab.jsx の、
    // 書きかけのプログラムをブロックに変えてから移る動き）や URL の `tab=` が、始めたあとに届くことがある
    useEffect(() => {
        if (isShown && !isStarting && activeTabIndex !== JAPANESE_TAB_INDEX)
            dispatch(activateTab(JAPANESE_TAB_INDEX));
    }, [activeTabIndex, dispatch, isShown, isStarting]);
    let nextLabel = 'library';
    if (next) nextLabel = next.isNewLesson ? 'nextLesson' : 'next';
    const screen = isShown && (
        <LessonAnswerScreen
            // チャレンジが変わったら、結果と「1 行ずつ見る」をはじめからにする。記録を消したとき（「自分の記録ではない」）も、
            // 前の人の結果を残さず、もう一度「できた」にできるようにする
            key={`${id} ${progress.clearedAt || ''}`}
            answer={answers[id] || EMPTY_ANSWER}
            completed={isChallengeCompleted(progress, id)}
            course={challenge.answerProblem.course}
            isFirst={challenge.number === 1}
            nextLabel={intl.formatMessage(answerMessage(nextLabel))}
            step={challenge.answerProblem.step}
            onAnswer={handleAnswer}
            onAnswered={handleAnswered}
            onCompleted={handleCompleted}
            onJudged={handleJudged}
            onNext={handleNext}
            onSetAnswers={handleSetAnswers}
        />
    );
    return (
        <>
            {screen}
            {/* 描き直さないように、いつも同じ所に置く。ふだんは、この箱が無いのと同じ並びになる（contents） */}
            <div style={{ display: isShown ? 'none' : 'contents' }}>{children}</div>
        </>
    );
};

LessonAnswer.propTypes = {
    activeTabIndex: PropTypes.number.isRequired,
    // reducers/answer-problem.js（チャレンジ id → 書いた答え）
    answers: PropTypes.objectOf(PropTypes.object).isRequired,
    // 参加している課題のレッスンの設定（assignment-progress.js）。無ければ null
    assignmentLesson: PropTypes.shape({ challengeIds: PropTypes.arrayOf(PropTypes.string).isRequired }),
    // いま開いているチャレンジ。無ければ null
    challenge: PropTypes.shape({
        answerProblem: PropTypes.shape({ course: PropTypes.object.isRequired, step: PropTypes.object.isRequired }),
        id: PropTypes.string.isRequired,
        number: PropTypes.number.isRequired,
    }),
    // 右の列の、ふだんの中身
    children: PropTypes.node,
    dispatch: PropTypes.func.isRequired,
    fromAssignment: PropTypes.bool,
    fromReview: PropTypes.bool,
    // チャレンジを始めているところか（新しい作品を作っている）
    isStarting: PropTypes.bool,
    lastAssignmentChallengeId: PropTypes.string,
    progress: PropTypes.shape({ challenges: PropTypes.object.isRequired, clearedAt: PropTypes.string }).isRequired,
    // 先生がクラス管理にログイン中か（そのときは GA に送らない）
    teacherLoggedIn: PropTypes.bool,
    vm: PropTypes.shape({ runtime: PropTypes.object }),
};

const mapStateToProps = (state) => {
    const { answerProblem, classroom, editorTab, lessonMode, vm } = state.scratchGui;
    const current = getCurrentChallenge(state);
    return {
        activeTabIndex: editorTab.activeTabIndex,
        answers: answerProblem,
        assignmentLesson: selectStudentLesson(state),
        challenge: current ? current.challenge : null,
        fromAssignment: Boolean(lessonMode.fromAssignment),
        fromReview: Boolean(lessonMode.fromReview),
        isStarting: lessonMode.pendingChallengeId !== null,
        lastAssignmentChallengeId: lessonMode.lastAssignmentChallengeId || null,
        progress: lessonMode.progress,
        teacherLoggedIn: Boolean(classroom && classroom.teacherLoggedIn),
        vm,
    };
};

export default connect(mapStateToProps)(LessonAnswer);
