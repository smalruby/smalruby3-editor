// 通し練習で、時間を計っているあいだの 1 問。答え合わせ・答えを見る・1 行ずつ見る・ヒントは無い（answer-kinds.jsx の check を呼ばない）。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { isOverTime, minutesOf } from '../../lib/lessons/answer-problems/practice';
import KINDS from './answer-kinds.jsx';
import { answerMessage } from './answer-messages';
import { AnswerPanels, PANEL_PLACES } from './answer-panels.jsx';
import { AnswerPanel, EarlierTable, ProblemText, moveToNextField, prepareModel } from './answer-parts.jsx';
import styles from './lesson-answer.css';
import { usePracticeProgram } from './use-practice-program';

const NO_KEYS = [];
const focusField = (key) => {
    const input = document.querySelector(`[data-field="${key}"]`);
    if (input) input.focus();
};

const PracticeQuestion = ({
    canFinish,
    course,
    empty = null,
    lesson,
    ms,
    onAnswer,
    onFinish,
    onMove,
    step,
    tableValues = null,
    values,
}) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const practice = (key, params) => t(`practice.${key}`, params);
    usePracticeProgram({ course, onBlank: onAnswer, reason: 'practice.stopsRunning', step, values });

    const [model, setModel] = useState(null);
    const [isFailed, setIsFailed] = useState(false);
    useEffect(() => {
        let isOpen = true;
        prepareModel(course, step).then(
            (prepared) => isOpen && setModel(prepared),
            (error) => {
                // eslint-disable-next-line no-console
                console.error('[lesson-practice] the program could not be run:', error);
                if (isOpen) setIsFailed(true);
            },
        );
        return () => {
            isOpen = false;
        };
    }, [course, step]);

    // 答えていない所の知らせ。出たときに見える所まで送り、読み上げる
    const noticeRef = useRef(null);
    const footRef = useRef(null);
    const hasNotice = Boolean(empty);
    useEffect(() => {
        if (!hasNotice) return;
        noticeRef.current.focus({ preventScroll: true });
        if (footRef.current.scrollIntoView) footRef.current.scrollIntoView({ block: 'nearest' });
    }, [hasNotice]);

    const handleMove = useCallback((e) => onMove(e.currentTarget.dataset.step), [onMove]);
    const { Fields = null } = KINDS[step.kind];
    const index = lesson.steps.indexOf(step);
    const next = lesson.steps[index + 1] || null;
    const minutes = minutesOf(ms);
    const pointsOf = ({ points }) => Object.values(points).reduce((sum, point) => sum + point, 0);
    const panelProps = { model, panels: step.panels, values, wrongKeys: NO_KEYS, onGoToField: focusField };
    return (
        <AnswerPanel isScored showsFocus label={step.title} testId="lesson-practice-panel">
            <div className={styles.practiceBar}>
                <div aria-label={practice('questions')} className={styles.practiceQuestions} role="group">
                    {lesson.steps.map((question, i) => (
                        <button
                            aria-current={question === step ? 'step' : null}
                            className={styles.smallButton}
                            data-step={question.id}
                            data-testid={`lesson-practice-question-${i + 1}`}
                            key={question.id}
                            type="button"
                            onClick={handleMove}
                        >
                            {practice('questionPoints', { number: i + 1, points: pointsOf(question) })}
                        </button>
                    ))}
                </div>
                <strong className={styles.practiceTime} data-testid="lesson-practice-time">
                    {minutes === 0 ? practice('short') : practice('time', { minutes })}
                    {isOverTime(ms, course.practice.minutes) && <small>{practice('over')}</small>}
                </strong>
            </div>
            <ProblemText step={step} />
            {!model && !isFailed && <p className={styles.lead}>{t('preparing')}</p>}
            {isFailed && <p className={styles.message}>{t('runFailed')}</p>}
            {model && <AnswerPanels {...panelProps} place={PANEL_PLACES.TOP} />}
            {model && model.filledTable && (
                <EarlierTable table={model.filledTable} tableValues={tableValues} title={step.tableTitle} />
            )}
            <div onKeyDown={moveToNextField}>
                {model && Fields && <Fields model={model} values={values} wrongKeys={NO_KEYS} onChange={onAnswer} />}
                {model && <AnswerPanels {...panelProps} place={PANEL_PLACES.FIELDS} />}
                {empty && (
                    <div
                        className={classNames(styles.message, styles.practiceNotice)}
                        data-testid="lesson-practice-notice"
                        ref={noticeRef}
                        tabIndex={-1}
                    >
                        <strong>{practice('emptyTitle')}</strong>
                        {empty.map(({ number, labels }) => (
                            <p key={number}>
                                {practice('emptyPart', { number, names: labels.join(t('blankSeparator')) })}
                            </p>
                        ))}
                        <p>{practice('emptyNote')}</p>
                    </div>
                )}
                <div className={styles.foot} ref={footRef}>
                    {next && (
                        <button
                            className={styles.primaryButton}
                            data-check
                            data-step={next.id}
                            data-testid="lesson-practice-next"
                            type="button"
                            onClick={handleMove}
                        >
                            {practice('next', { number: index + 2 })}
                        </button>
                    )}
                    {!next && canFinish && (
                        <button
                            className={styles.primaryButton}
                            data-check
                            data-testid="lesson-practice-finish"
                            type="button"
                            onClick={onFinish}
                        >
                            {practice('finish')}
                        </button>
                    )}
                </div>
            </div>
        </AnswerPanel>
    );
};

PracticeQuestion.propTypes = {
    // 点を付ける用意ができたか
    canFinish: PropTypes.bool.isRequired,
    course: PropTypes.shape({ practice: PropTypes.shape({ minutes: PropTypes.number.isRequired }).isRequired })
        .isRequired,
    // 知らせる、答えていない欄（practice.js の emptyParts）。知らせないときは null
    empty: PropTypes.arrayOf(
        PropTypes.shape({
            labels: PropTypes.arrayOf(PropTypes.string).isRequired,
            number: PropTypes.number.isRequired,
        }),
    ),
    lesson: PropTypes.shape({ steps: PropTypes.arrayOf(PropTypes.object).isRequired }).isRequired,
    // かかった時間
    ms: PropTypes.number.isRequired,
    onAnswer: PropTypes.func.isRequired,
    onFinish: PropTypes.func.isRequired,
    // 問題の id を受け取り、その問題へ移る
    onMove: PropTypes.func.isRequired,
    step: PropTypes.shape({
        kind: PropTypes.string.isRequired,
        panels: PropTypes.arrayOf(PropTypes.object),
        tableTitle: PropTypes.string,
        title: PropTypes.string.isRequired,
    }).isRequired,
    // いっしょに見せる表に出す、生徒が書いた値（earlier-answers.js）
    tableValues: PropTypes.objectOf(PropTypes.string),
    values: PropTypes.objectOf(PropTypes.string).isRequired,
};

export default PracticeQuestion;
