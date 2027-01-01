// 「いまの表示」と「めざす表示」を、行ごとに並べる表。ちがう行に「ちがう」、同じ行に ✓（色だけで伝えない）。
import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import { answerMessage } from './answer-messages';
import styles from './lesson-answer.css';

// めざす表示より多い行は、これだけ見せて、残りは数で知らせる（くり返しの中の表示は、何百行にもなる）
const EXTRA_ROWS = 8;

const CompareTable = ({ goal, rows = null }) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const shown = rows ? rows.slice(0, goal.length + EXTRA_ROWS) : goal.map((text) => ({ now: null, goal: text }));
    const hiddenCount = rows ? rows.length - shown.length : 0;
    const cellOf = (text) => (text === null ? t('noLine') : text);
    return (
        <div className={styles.tableArea}>
            <table className={styles.compare} data-testid="lesson-answer-compare">
                <thead>
                    <tr>
                        <th scope="col">{t('nowShown')}</th>
                        <th scope="col">{t('goalShown')}</th>
                    </tr>
                </thead>
                <tbody>
                    {shown.map((row, index) => (
                        <tr data-same={rows ? row.same : null} key={index}>
                            {rows ? (
                                <td>
                                    {cellOf(row.now)}{' '}
                                    <span className={styles.compareMark}>{t(row.same ? 'same' : 'different')}</span>
                                </td>
                            ) : (
                                <td className={styles.notRun}>{index === 0 ? t('notRun') : ''}</td>
                            )}
                            <td>{cellOf(row.goal)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {hiddenCount > 0 && <p className={styles.moreRows}>{t('moreRows', { count: hiddenCount })}</p>}
        </div>
    );
};

CompareTable.propTypes = {
    // めざす表示の行
    goal: PropTypes.arrayOf(PropTypes.string).isRequired,
    // 表示の比べ（edit-judge.js の compareOutput）。まだ動かしていなければ null
    rows: PropTypes.arrayOf(
        PropTypes.shape({ goal: PropTypes.string, now: PropTypes.string, same: PropTypes.bool.isRequired }),
    ),
};

export default CompareTable;
