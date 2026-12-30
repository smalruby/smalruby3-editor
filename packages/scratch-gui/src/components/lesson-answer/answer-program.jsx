// 書きかえの答えのプログラム（まねて書く手本）。はじめのプログラムから変わる行に、色と印を付ける。
import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import { answerMessage, lineLabel } from './answer-messages';
import styles from './lesson-answer.css';

const AnswerProgram = React.forwardRef(({ answer, program }, ref) => {
    const intl = useIntl();
    const t = (key) => intl.formatMessage(answerMessage(key));
    const before = program.split('\n');
    const rows = answer.split('\n');
    const isChanged = (row, index) => (rows.length === before.length ? row !== before[index] : !before.includes(row));
    return (
        <div
            aria-label={t('answerProgram')}
            className={styles.answerProgram}
            data-testid="lesson-answer-answer-program"
            ref={ref}
            role="group"
            tabIndex={-1}
        >
            <strong>{t('answerProgram')}</strong>
            <p>{t('answerProgramNote')}</p>
            <div className={styles.answerCode}>
                {rows.map((row, index) => (
                    <div data-changed={isChanged(row, index)} data-testid="lesson-answer-answer-line" key={index}>
                        <span className={styles.answerMark}>{isChanged(row, index) ? t('changedLine') : ''}</span>
                        {`${lineLabel(index + 1)} ${row}`}
                    </div>
                ))}
            </div>
        </div>
    );
});

AnswerProgram.displayName = 'AnswerProgram';
AnswerProgram.propTypes = {
    answer: PropTypes.string.isRequired,
    // はじめのプログラム
    program: PropTypes.string.isRequired,
};

export default AnswerProgram;
