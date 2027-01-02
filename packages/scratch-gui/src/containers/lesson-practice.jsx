// 通し練習の、解き方を選ぶ所・時間を計って解くあいだ・結果。lesson-answer.jsx が、右の列に出す（「答えを見ながら解く」は、ほかの
// コースと同じ components/lesson-answer/lesson-answer.jsx）。時間は、この画面を出しているあいだだけ数える。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { answerMessage } from '../components/lesson-answer/answer-messages';
import { prepareModel } from '../components/lesson-answer/answer-parts.jsx';
import styles from '../components/lesson-answer/lesson-answer.css';
import PracticeQuestion from '../components/lesson-answer/practice-question.jsx';
import PracticeResult from '../components/lesson-answer/practice-result.jsx';
import PracticeStart from '../components/lesson-answer/practice-start.jsx';
import { earlierAnswers } from '../lib/lessons/answer-problems/earlier-answers';
import {
    compareScores,
    emptyParts,
    gradePractice,
    isOverTime,
    practiceLessonOf,
    timePassed,
} from '../lib/lessons/answer-problems/practice';
import { canKeepPractice } from '../lib/lessons/answer-problems/practice-store';
import { COURSES } from '../lib/lessons/courses';
import { setAnswer } from '../reducers/answer-problem';
import { markChallengesCompleted } from '../reducers/lesson-mode';
import {
    PRACTICE_MODES,
    addPracticeTime,
    answerPractice,
    choosePractice,
    finishPractice,
    markPracticeTold,
    practiceTarget,
} from '../reducers/lesson-practice';

// 時間を足す間隔。分で見せるので、細かくなくてよい
const TICK_MS = 5 * 1000;
// 知らせ・結果が出てからこの時間は、次のボタンを受けない（同じ所の 2 度押しで、読む前に先へ進まないように）
const PRESS_GUARD_MS = 1000;

const isAnswerCourse = ({ lessons }) =>
    lessons.some(({ challenges }) => challenges.some(({ answerProblem }) => answerProblem));

/**
 * 通し練習の形を変える。ほかの問題で始まる形なら、その問題を開く。
 * @param {string} mode - PRACTICE_MODES。
 * @param {object} options - いまの様子。
 * @param {?string} [options.challengeId] - 見直す問題。
 * @param {Function} options.dispatch - Redux の dispatch。
 * @param {function(string): void} options.onStart - チャレンジを始める。
 * @param {object} options.practice - 途中の状態（reducers/lesson-practice.js）。
 */
export const enterPractice = (mode, { challengeId = null, dispatch, onStart, practice }) => {
    const target = practiceTarget(practice, mode, challengeId);
    dispatch(choosePractice(mode, { challengeId: target }));
    if (target !== practice.at) onStart(target);
};

const LessonPractice = ({ course, dispatch, onStart, practice, step }) => {
    const intl = useIntl();
    const { mode } = practice;
    const lesson = practiceLessonOf(course, step.id);
    const isTimed = mode === PRACTICE_MODES.TIMED;
    const isResult = mode === PRACTICE_MODES.RESULT;
    const latestRef = useRef(null);
    const pressedAtRef = useRef(0);

    // 計る
    const tickRef = useRef(null);
    useEffect(() => {
        if (!isTimed) return () => {};
        let last = Date.now();
        const tick = () => {
            const now = Date.now();
            const ms = timePassed(last, now);
            last = now;
            if (ms > 0) dispatch(addPracticeTime(ms));
        };
        tickRef.current = tick;
        const timer = setInterval(tick, TICK_MS);
        return () => {
            clearInterval(timer);
            tick();
        };
    }, [dispatch, isTimed]);

    // 点を付けるのに使う欄。3 つの問題のプログラムを動かして求めるので、先に用意しておく
    const [fields, setFields] = useState(null);
    useEffect(() => {
        let isOpen = true;
        Promise.all(lesson.steps.map((each) => prepareModel(course, each))).then(
            (models) =>
                isOpen && setFields(Object.fromEntries(models.map((model, i) => [lesson.steps[i].id, model.fields]))),
            // 画面には、問題の側（practice-question.jsx）が知らせる
            // eslint-disable-next-line no-console
            (error) => console.error('[lesson-practice] the answers could not be made:', error),
        );
        return () => {
            isOpen = false;
        };
    }, [course, lesson]);

    // 結果では、どの問を開いていても、最後の問題をエディタに見せる
    const shownStep = isResult ? lesson.steps[lesson.steps.length - 1] : step;
    const { ownerOf, tableValues, values } = useMemo(
        () => earlierAnswers(shownStep, practice.answers, true),
        [practice.answers, shownStep],
    );
    const handleAnswer = useCallback(
        (key, value) => dispatch(answerPractice(setAnswer(ownerOf(key), key, value))),
        [dispatch, ownerOf],
    );

    // 答えていない所の知らせは、計るあいだに 1 回だけ。出したあとは、うめた欄を外していく
    const [noticeAt, setNoticeAt] = useState(null);
    const empty =
        isTimed && practice.told && noticeAt === step.id && fields
            ? emptyParts(lesson, practice.answers, fields)
            : null;
    latestRef.current = { fields, practice };
    const isGuarded = () => Math.abs(Date.now() - pressedAtRef.current) < PRESS_GUARD_MS;
    const handleFinish = useCallback(() => {
        const { fields: ready, practice: now } = latestRef.current;
        if (isGuarded()) return;
        if (!now.told && emptyParts(lesson, now.answers, ready).length > 0) {
            pressedAtRef.current = Date.now();
            setNoticeAt(step.id);
            dispatch(markPracticeTold());
            return;
        }
        pressedAtRef.current = Date.now();
        tickRef.current();
        dispatch(finishPractice(gradePractice(lesson, now.answers, ready)));
        // 空があっても、全部の問題をできたことにする。最後の問題を開いている（［解き終わる］は、そこだけに出る）
        dispatch(markChallengesCompleted(lesson.steps.map(({ id }) => id)));
    }, [dispatch, lesson, step]);

    const go = useCallback(
        (next, challengeId) => enterPractice(next, { challengeId, dispatch, onStart, practice }),
        [dispatch, onStart, practice],
    );
    const handleTimed = useCallback(() => go(PRACTICE_MODES.TIMED), [go]);
    const handleOpen = useCallback(() => go(PRACTICE_MODES.OPEN), [go]);
    const handleAgain = useCallback(() => {
        if (!isGuarded()) go(PRACTICE_MODES.CHOOSE);
    }, [go]);
    const handleReview = useCallback(
        (number) => {
            if (!isGuarded()) go(PRACTICE_MODES.REVIEW, lesson.steps[number - 1].id);
        },
        [go, lesson],
    );
    const [canKeep] = useState(canKeepPractice);
    const handleMove = useCallback(
        (id) => {
            if (id === step.id) return;
            setNoticeAt(null);
            onStart(id);
        },
        [onStart, step],
    );

    const similarText = useCallback(
        (lessonId) => {
            const courses = COURSES.filter(isAnswerCourse);
            const index = courses.findIndex(({ lessons }) => lessons.some(({ id }) => id === lessonId));
            const found = courses[index];
            return intl.formatMessage(answerMessage('practice.similar'), {
                number: index + 1,
                course: intl.formatMessage(found.name),
                lesson: intl.formatMessage(found.lessons.find(({ id }) => id === lessonId).name),
            });
        },
        [intl],
    );

    if (isResult) {
        const first = practice.scores[lesson.id];
        return (
            <PracticeResult
                comparison={compareScores(course, lesson, practice.scores)}
                course={course}
                isFirst={Boolean(first) && first.finishedAt === practice.finishedAt}
                isKept={practice.isKept}
                ms={practice.ms}
                result={practice.result}
                similarText={similarText}
                step={shownStep}
                values={values}
                onAgain={handleAgain}
                onReview={handleReview}
            />
        );
    }
    if (!isTimed) {
        return (
            <PracticeStart
                canKeep={canKeep}
                course={course}
                lesson={lesson}
                onOpen={handleOpen}
                onTimed={handleTimed}
            />
        );
    }
    const { minutes } = course.practice;
    return (
        <>
            <PracticeQuestion
                canFinish={fields !== null}
                course={course}
                empty={empty && empty.length > 0 ? empty : null}
                // 問題が変わったら、はじめから描く
                key={step.id}
                lesson={lesson}
                ms={practice.ms}
                step={step}
                tableValues={tableValues}
                values={values}
                onAnswer={handleAnswer}
                onFinish={handleFinish}
                onMove={handleMove}
            />
            {/* 問題を移っても作り直さない所に置く。読み上げは、めやすをこえたときの 1 回だけ */}
            <div className={styles.visuallyHidden} data-testid="lesson-practice-live" role="status">
                {isOverTime(practice.ms, minutes) &&
                    intl.formatMessage(answerMessage('practice.overTold'), { minutes })}
            </div>
        </>
    );
};

LessonPractice.propTypes = {
    // 問題のコースと問題（lib/lessons/answer-problems/ のデータ）
    course: PropTypes.shape({ practice: PropTypes.shape({ minutes: PropTypes.number.isRequired }).isRequired })
        .isRequired,
    dispatch: PropTypes.func.isRequired,
    // チャレンジの id を受け取り、そのチャレンジを始める
    onStart: PropTypes.func.isRequired,
    // 途中の状態（reducers/lesson-practice.js）
    practice: PropTypes.shape({
        answers: PropTypes.objectOf(PropTypes.object).isRequired,
        at: PropTypes.string.isRequired,
        finishedAt: PropTypes.string,
        isKept: PropTypes.bool.isRequired,
        mode: PropTypes.oneOf(Object.values(PRACTICE_MODES)).isRequired,
        ms: PropTypes.number.isRequired,
        result: PropTypes.object,
        scores: PropTypes.objectOf(PropTypes.object).isRequired,
        told: PropTypes.bool.isRequired,
    }).isRequired,
    step: PropTypes.shape({ id: PropTypes.string.isRequired }).isRequired,
};

export default LessonPractice;
