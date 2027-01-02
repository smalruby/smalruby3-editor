// 答えを書く問題（チャレンジの `answerProblem`）を開いているあいだだけ、右の列をレッスンの欄に差しかえる。
// gui.jsx の右の列の、ステージの下に置く。`children`（コンソール・スプライトの一覧）は、隠すだけで描いたままにする。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo } from 'react';
import { useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { answerMessage } from '../components/lesson-answer/answer-messages';
import LessonAnswerScreen from '../components/lesson-answer/lesson-answer.jsx';
import { earlierAnswers } from '../lib/lessons/answer-problems/earlier-answers';
import { isTabAllowed, limitsOf } from '../lib/lessons/answer-problems/lesson-limits';
import { discardLessonProgram } from '../lib/lessons/answer-problems/lesson-program';
import { LESSON_TAB_LOCKED_ALERT_ID } from '../lib/lessons/answer-problems/lesson-tab-lock';
import { nextAnswerChallenge } from '../lib/lessons/answer-problems/next-challenge';
import { findChallenge } from '../lib/lessons/courses';
import { sendFirstAnswerEvent } from '../lib/lessons/lesson-analytics';
import { isChallengeCompleted } from '../lib/lessons/lesson-progress';
import { openAssignmentLessonsLibrary, openLessonsLibraryAt } from '../lib/lessons/open-lessons-library';
import { challengeOpenContext } from '../lib/lessons/readiness';
import { closeAlertsWithId } from '../reducers/alerts';
import { EMPTY_ANSWER, markAnswered, setAnswer, setAnswers } from '../reducers/answer-problem';
import { selectStudentLesson } from '../reducers/classroom';
import { JAPANESE_TAB_INDEX, activateTab } from '../reducers/editor-tab';
import { closeLesson, getCurrentChallenge, markChallengeCompleted, startChallenge } from '../reducers/lesson-mode';
import { PRACTICE_MODES, answerPractice, getPractice } from '../reducers/lesson-practice';
import { clearSmalrubyConsole } from '../reducers/smalruby-console';
import { isStuduinoMode } from '../reducers/studuino-mode';
import LessonPractice, { enterPractice } from './lesson-practice.jsx';

const nothing = () => {};

const LessonAnswer = ({
    activeTabIndex,
    answers: writtenAnswers,
    assignmentLesson = null,
    challenge = null,
    children = null,
    dispatch,
    fromAssignment = false,
    fromReview = false,
    isStarting = false,
    japaneseUnavailable = false,
    lastAssignmentChallengeId = null,
    practice = null,
    progress,
    teacherLoggedIn = false,
    vm = null,
}) => {
    const intl = useIntl();
    const id = challenge ? challenge.id : null;
    const step = challenge && challenge.answerProblem ? challenge.answerProblem.step : null;
    // 通し練習の答えは、途中の状態といっしょに持つ
    const isReview = practice !== null && practice.mode === PRACTICE_MODES.REVIEW;
    const practiceAnswers = practice && (isReview ? practice.review : practice.answers);
    const answers = practiceAnswers || writtenAnswers;
    const hasPractice = practice !== null;
    const write = useCallback(
        (action) => dispatch(hasPractice ? answerPractice(action) : action),
        [dispatch, hasPractice],
    );
    // 前の問から持ってきた値も入れた、この問の答え
    const { answer, ownerOf, tableValues } = useMemo(() => {
        if (!step) return { answer: EMPTY_ANSWER };
        const { values, ...earlier } = earlierAnswers(step, answers, isReview);
        return { ...earlier, answer: { ...(answers[step.id] || EMPTY_ANSWER), values } };
    }, [answers, isReview, step]);
    const handleAnswer = useCallback((key, value) => write(setAnswer(ownerOf(key), key, value)), [ownerOf, write]);
    const handleAnswered = useCallback(() => write(markAnswered(id)), [id, write]);
    const handleCompleted = useCallback(() => dispatch(markChallengeCompleted(id)), [dispatch, id]);
    // 初めの答えが合ったかを数える（書いた答えは渡さない）
    const { clearedAt = null } = progress;
    const handleJudged = useCallback(
        (isRight) => sendFirstAnswerEvent(findChallenge(id), isRight, { clearedAt, fromAssignment, teacherLoggedIn }),
        [clearedAt, fromAssignment, id, teacherLoggedIn],
    );
    const handleSetAnswers = useCallback(
        (values) => {
            const isHere = ([key]) => ownerOf(key) === id;
            const entries = Object.entries(values);
            write(setAnswers(id, Object.fromEntries(entries.filter(isHere))));
            entries
                .filter((entry) => !isHere(entry))
                .forEach(([key, value]) => write(setAnswer(ownerOf(key), key, value)));
        },
        [id, ownerOf, write],
    );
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
    const handleStart = useCallback(
        (challengeId) =>
            dispatch(
                startChallenge(
                    challengeId,
                    challengeOpenContext(assignmentLesson, challengeId, fromAssignment || fromReview),
                ),
            ),
        [assignmentLesson, dispatch, fromAssignment, fromReview],
    );
    const handleBackToResult = useCallback(
        () => enterPractice(PRACTICE_MODES.RESULT, { dispatch, onStart: handleStart, practice }),
        [dispatch, handleStart, practice],
    );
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
    // 前の作品・前のチャレンジの表示を、コンソールに残さない。動いているものも止める（終わらないくり返しなど）
    useEffect(() => {
        if (!isShown) return () => {};
        dispatch(clearSmalrubyConsole());
        return () => {
            if (vm && vm.stopAll) vm.stopAll();
            dispatch(clearSmalrubyConsole());
        };
    }, [dispatch, id, isShown, vm]);
    // おわったら、「いまは日本語タブだけ使えます」のお知らせも消す
    useEffect(() => {
        if (!isShown) return () => {};
        return () => dispatch(closeAlertsWithId(LESSON_TAB_LOCKED_ALERT_ID));
    }, [dispatch, isShown]);
    // レッスンのあいだは、使えるタブ（問題のデータの `limits`）に置く。ほかのタブからは、日本語タブにもどす。始める前の作品を片づける途中の「コードタブへもどる」（ruby-tab.jsx の、
    // 書きかけのプログラムをブロックに変えてから移る動き）や URL の `tab=` が、始めたあとに届くことがある。日本語タブを使えない
    // Studuino モード（途中でその作品を開いたとき）では、もどさない。ruby-tab.jsx が日本語タブから出すので、取り合いが止まらなくなる
    useEffect(() => {
        if (!isShown || isStarting || japaneseUnavailable) return;
        const limits = limitsOf(challenge.answerProblem.course, step);
        if (!isTabAllowed(limits, activeTabIndex)) dispatch(activateTab(JAPANESE_TAB_INDEX));
    }, [activeTabIndex, challenge, dispatch, isShown, isStarting, japaneseUnavailable, step]);
    let nextLabel = 'library';
    if (next) nextLabel = next.isNewLesson ? 'nextLesson' : 'next';
    const isPractice = practice !== null && !isReview && practice.mode !== PRACTICE_MODES.OPEN;
    const practiceScreen = isShown && isPractice && (
        <LessonPractice
            course={challenge.answerProblem.course}
            dispatch={dispatch}
            practice={practice}
            step={step}
            onStart={handleStart}
        />
    );
    // 通し練習の見直し: できた印はもう付いていて、次は結果に戻るだけ。点も計測も変えない
    const reviewProps = {
        completed: true,
        nextLabel: intl.formatMessage(answerMessage('practice.backToResult')),
        onCompleted: nothing,
        onJudged: null,
        onNext: handleBackToResult,
    };
    const screen = isShown && !isPractice && (
        <LessonAnswerScreen
            // チャレンジが変わったら、結果と「1 行ずつ見る」をはじめからにする。記録を消したとき（「自分の記録ではない」）も、
            // 前の人の結果を残さず、もう一度「できた」にできるようにする
            key={`${id} ${progress.clearedAt || ''}`}
            answer={answer}
            completed={isChallengeCompleted(progress, id)}
            course={challenge.answerProblem.course}
            // 初めての人への長い励まし。点の付く問題は、ほかのコースを終えた人のまとめなので出さない
            isFirst={challenge.number === 1 && !step.points}
            nextLabel={intl.formatMessage(answerMessage(nextLabel))}
            step={step}
            tableValues={tableValues}
            onAnswer={handleAnswer}
            onAnswered={handleAnswered}
            onCompleted={handleCompleted}
            // 送らないコースがある（問題のデータに書く）
            onJudged={challenge.answerProblem.course.sendsFirstAnswer === false ? null : handleJudged}
            onNext={handleNext}
            onSetAnswers={handleSetAnswers}
            {...(isReview && reviewProps)}
        />
    );
    return (
        <>
            {practiceScreen}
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
    // 日本語タブを使えないか（Studuino モード）
    japaneseUnavailable: PropTypes.bool,
    lastAssignmentChallengeId: PropTypes.string,
    // 通し練習の途中の状態（reducers/lesson-practice.js）。ほかのコースでは null
    practice: PropTypes.shape({
        answers: PropTypes.objectOf(PropTypes.object).isRequired,
        mode: PropTypes.string,
        review: PropTypes.objectOf(PropTypes.object),
    }),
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
        japaneseUnavailable: isStuduinoMode(state),
        lastAssignmentChallengeId: lessonMode.lastAssignmentChallengeId || null,
        practice: getPractice(state),
        progress: lessonMode.progress,
        teacherLoggedIn: Boolean(classroom && classroom.teacherLoggedIn),
        vm,
    };
};

export default connect(mapStateToProps)(LessonAnswer);
