// 通し練習で時間を計って解いたあとの結果（点・時間・まちがえた所・似た形のレッスン）。エディタには、最後の問題を、自分の答えの
// まま出す。点を出すのは、答えを書く問題の中でここだけ（docs/design-system/components/answer-screen.md）。
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { minutesOf } from '../../lib/lessons/answer-problems/practice';
import { answerMessage } from './answer-messages';
import { AnswerPanel } from './answer-parts.jsx';
import styles from './lesson-answer.css';
import { usePracticeProgram } from './use-practice-program';

// 「形は、よく覚えられています」と言う点の割合
const GOOD_RATE = 0.6;

const wordsFor = ({ total, max }) => {
    if (total === max) return 'perfect';
    return total >= max * GOOD_RATE ? 'good' : 'tryAgain';
};

// 前の回との比べ。同じ・下がったときは、並べるだけで何も言わない
const Comparison = ({ gained, isFirst, rounds }) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(`practice.${key}`), params);
    return (
        <div className={styles.practicePart} data-testid="lesson-practice-compare">
            <h2>{t('compare', { number: rounds[0].number })}</h2>
            {rounds.map(({ finishedAt, max, number, total }) => (
                <div className={styles.practiceRound} data-testid={`lesson-practice-compare-${number}`} key={number}>
                    <span>{t('round', { number })}</span>
                    <span aria-hidden="true" className={styles.practiceBarBack}>
                        <span style={{ width: `${(total / max) * 100}%` }} />
                    </span>
                    <span className={styles.practicePoints}>{t('points', { points: total })}</span>
                    <small>
                        {intl.formatDate(finishedAt, { year: 'numeric', month: 'numeric', day: 'numeric' })}
                    </small>
                </div>
            ))}
            <p className={styles.practiceNote}>
                {gained > 0 && <span>{t('gained', { points: gained })}</span>}
                {!isFirst && <small>{t('compareFirst')}</small>}
            </p>
        </div>
    );
};

Comparison.propTypes = {
    gained: PropTypes.number.isRequired,
    isFirst: PropTypes.bool.isRequired,
    rounds: PropTypes.arrayOf(
        PropTypes.shape({
            finishedAt: PropTypes.string.isRequired,
            max: PropTypes.number.isRequired,
            number: PropTypes.number.isRequired,
            total: PropTypes.number.isRequired,
        }),
    ).isRequired,
};

const PracticeResult = ({
    comparison = null,
    course,
    isFirst,
    isKept,
    ms,
    onAgain,
    onReview,
    result,
    similarText,
    step,
    values,
}) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(`practice.${key}`), params);
    usePracticeProgram({ course, isLocked: true, reason: 'practice.stopsRunningResult', step, values });
    const handleReview = useCallback((e) => onReview(Number(e.currentTarget.dataset.number)), [onReview]);
    const { max, parts, total } = result;
    const minutes = minutesOf(ms);
    return (
        <AnswerPanel showsFocus label={t('resultTask')} testId="lesson-practice-result">
            <p className={styles.practiceScore}>
                <span data-testid="lesson-practice-score">
                    {intl.formatMessage(answerMessage('practice.score'), {
                        total: <strong key="total">{total}</strong>,
                        max,
                    })}
                </span>
                <span>{minutes === 0 ? t('takenShort') : t('taken', { minutes })}</span>
            </p>
            <p className={styles.text}>{t(wordsFor(result))}</p>
            {!isKept && (
                <p className={styles.lead} data-testid="lesson-practice-not-kept">
                    {t('notKept')}
                </p>
            )}
            {comparison && <Comparison {...comparison} isFirst={isFirst} />}
            {parts.map(({ number, points, max: most, similar, wrong }) => (
                <div className={styles.practicePart} data-testid={`lesson-practice-part-${number}`} key={number}>
                    <h2>
                        {t('question', { number })}
                        {'\u3000'}
                        {t('score', { total: points, max: most })}
                        {wrong.length === 0 && ' ✓'}
                    </h2>
                    {wrong.length > 0 && (
                        <>
                            <table className={styles.practiceWrong}>
                                <thead>
                                    <tr>
                                        {['name', 'own', 'expected'].map((key) => (
                                            <th key={key} scope="col">
                                                {t(key)}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {wrong.map(({ label, own, expected }) => (
                                        <tr key={label}>
                                            <th scope="row">{label}</th>
                                            <td>{own || t('unanswered')}</td>
                                            <td>{expected}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {similar && <p className={styles.practiceSimilar}>{similarText(similar)}</p>}
                            <button
                                className={styles.secondaryButton}
                                data-number={number}
                                data-testid={`lesson-practice-review-${number}`}
                                type="button"
                                onClick={handleReview}
                            >
                                {t('review', { number })}
                            </button>
                        </>
                    )}
                </div>
            ))}
            <div className={styles.foot}>
                <button
                    className={styles.primaryButton}
                    data-testid="lesson-practice-again"
                    type="button"
                    onClick={onAgain}
                >
                    {t('again')}
                </button>
            </div>
        </AnswerPanel>
    );
};

PracticeResult.propTypes = {
    // 前の回との比べ（practice.js の compareScores）。無ければ null
    comparison: PropTypes.shape({ gained: PropTypes.number.isRequired, rounds: PropTypes.array.isRequired }),
    course: PropTypes.object.isRequired,
    // この回を初めて計って解いた結果か（くらべるのは、いつも初めての点）
    isFirst: PropTypes.bool.isRequired,
    // この回の点が、ブラウザに残っているか
    isKept: PropTypes.bool.isRequired,
    ms: PropTypes.number.isRequired,
    onAgain: PropTypes.func.isRequired,
    // 問の番号（1 から）を受け取り、見直しを始める
    onReview: PropTypes.func.isRequired,
    // 点（practice.js の gradePractice）
    result: PropTypes.shape({
        max: PropTypes.number.isRequired,
        parts: PropTypes.arrayOf(PropTypes.object).isRequired,
        total: PropTypes.number.isRequired,
    }).isRequired,
    // レッスンの id → 似た形のレッスンの文
    similarText: PropTypes.func.isRequired,
    // エディタに出す問題
    step: PropTypes.object.isRequired,
    values: PropTypes.objectOf(PropTypes.string).isRequired,
};

export default PracticeResult;
