// 通し練習で時間を計って解いたあとの結果（点・時間・まちがえた所・似た形のレッスン）。エディタには、最後の問題を、自分の答えの
// まま出す。点を出すのは、答えを書く問題の中でここだけ（docs/design-system/components/answer-screen.md）。
import PropTypes from 'prop-types';
import React from 'react';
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

const PracticeResult = ({ course, ms, onAgain, result, similarText, step, values }) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(`practice.${key}`), params);
    usePracticeProgram({ course, isLocked: true, reason: 'practice.stopsRunningResult', step, values });
    const { max, parts, total } = result;
    const minutes = minutesOf(ms);
    return (
        <AnswerPanel label={t('resultTask')} testId="lesson-practice-result">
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
    course: PropTypes.object.isRequired,
    ms: PropTypes.number.isRequired,
    onAgain: PropTypes.func.isRequired,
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
