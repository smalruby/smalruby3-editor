// 通し練習のはじめに、解き方（時間を計って解く・答えを見ながら解く）を選ぶ所。エディタには、題材の文だけを出す。
import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import { answerMessage } from './answer-messages';
import { AnswerPanel } from './answer-parts.jsx';
import styles from './lesson-answer.css';
import { usePracticeProgram } from './use-practice-program';

const PracticeStart = ({ canKeep, course, lesson, onOpen, onTimed }) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(`practice.${key}`), params);
    usePracticeProgram({ course, reason: 'practice.stopsRunningStart', step: lesson.steps[0] });
    const points = lesson.steps.flatMap((step) => Object.values(step.points)).reduce((sum, point) => sum + point, 0);
    const { about, minutes } = course.practice;
    const note = intl.formatMessage({ id: `gui.lessons.course.${course.id}.practiceAbout`, defaultMessage: about });
    return (
        <AnswerPanel showsFocus label={t('startTask')} testId="lesson-practice-start">
            <p className={styles.text}>{t('about', { count: lesson.steps.length, minutes, note, points })}</p>
            {!canKeep && (
                <p className={styles.lead} data-testid="lesson-practice-cannot-keep">
                    {t('cannotKeep')}
                </p>
            )}
            <div className={styles.practiceChoice}>
                <h2>{t('timed')}</h2>
                <p className={styles.text}>{t('timedNote')}</p>
                <button
                    className={styles.primaryButton}
                    data-testid="lesson-practice-timed"
                    type="button"
                    onClick={onTimed}
                >
                    {t('timedStart')}
                </button>
            </div>
            <div className={styles.practiceChoice}>
                <h2>{t('open')}</h2>
                <p className={styles.text}>{t('openNote')}</p>
                <button
                    className={styles.secondaryButton}
                    data-testid="lesson-practice-open"
                    type="button"
                    onClick={onOpen}
                >
                    {t('openStart')}
                </button>
            </div>
        </AnswerPanel>
    );
};

PracticeStart.propTypes = {
    // 途中の答えと点を、このブラウザに残せるか
    canKeep: PropTypes.bool.isRequired,
    course: PropTypes.shape({
        id: PropTypes.string.isRequired,
        practice: PropTypes.shape({ about: PropTypes.string.isRequired, minutes: PropTypes.number.isRequired })
            .isRequired,
    }).isRequired,
    // 1 回分（問題のコースのレッスン）
    lesson: PropTypes.shape({ steps: PropTypes.arrayOf(PropTypes.object).isRequired }).isRequired,
    onOpen: PropTypes.func.isRequired,
    onTimed: PropTypes.func.isRequired,
};

export default PracticeStart;
