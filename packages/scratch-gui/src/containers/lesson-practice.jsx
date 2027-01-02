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
    emptyParts,
    gradePractice,
    isOverTime,
    practiceLessonOf,
    timePassed,
} from '../lib/lessons/answer-problems/practice';
import { COURSES } from '../lib/lessons/courses';
import { setAnswer } from '../reducers/answer-problem';
import { markChallengeCompleted } from '../reducers/lesson-mode';
import {
    PRACTICE_MODES,
    addPracticeTime,
    answerPractice,
    choosePractice,
    finishPractice,
    markPracticeTold,
} from '../reducers/lesson-practice';

// 時間を足す間隔。分で見せるので、細かくなくてよい
const TICK_MS = 5 * 1000;
// 知らせ・結果が出てからこの時間は、次のボタンを受けない（同じ所の 2 度押しで、読む前に先へ進まないように）
const PRESS_GUARD_MS = 1000;

const isAnswerCourse = ({ lessons }) =>
    lessons.some(({ challenges }) => challenges.some(({ answerProblem }) => answerProblem));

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

    const { ownerOf, tableValues, values } = useMemo(
        () => earlierAnswers(step, practice.answers, true),
        [practice.answers, step],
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
        // 空があっても、3 つともできたことにする。開いている最後の問題を最後に付ける（「できた！」は、最後に付けたものに出る）
        lesson.steps.forEach(({ id }) => dispatch(markChallengeCompleted(id)));
    }, [dispatch, lesson, step]);

    const [firstStep] = lesson.steps;
    const handleTimed = useCallback(() => {
        dispatch(choosePractice(PRACTICE_MODES.TIMED));
        if (step !== firstStep) onStart(firstStep.id);
    }, [dispatch, firstStep, onStart, step]);
    const handleOpen = useCallback(() => dispatch(choosePractice(PRACTICE_MODES.OPEN)), [dispatch]);
    // はじめの問題を開くと、選ぶ所に戻る（reducers/lesson-practice.js）
    const handleAgain = useCallback(() => {
        if (!isGuarded()) onStart(firstStep.id);
    }, [firstStep, onStart]);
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
        return (
            <PracticeResult
                course={course}
                ms={practice.ms}
                result={practice.result}
                similarText={similarText}
                step={step}
                values={values}
                onAgain={handleAgain}
            />
        );
    }
    if (!isTimed) {
        return <PracticeStart course={course} lesson={lesson} onOpen={handleOpen} onTimed={handleTimed} />;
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
        mode: PropTypes.oneOf(Object.values(PRACTICE_MODES)).isRequired,
        ms: PropTypes.number.isRequired,
        result: PropTypes.object,
        told: PropTypes.bool.isRequired,
    }).isRequired,
    step: PropTypes.shape({ id: PropTypes.string.isRequired }).isRequired,
};

export default LessonPractice;
