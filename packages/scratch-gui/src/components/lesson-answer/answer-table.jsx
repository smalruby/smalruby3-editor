// 変数の表。生徒が書く欄（fields）があれば入力欄、無ければ値だけを見せる。列の数・行の数・値の種類は問わない。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import AnswerInput from './answer-input.jsx';
import { answerMessage } from './answer-messages';
import styles from './lesson-answer.css';

// これより列が多い表は、幅を詰める
const WIDE_COLUMNS = 5;

const AnswerTable = ({ fields = [], names, onChange = null, rows, values = {}, wrongKey = null }) => {
    const intl = useIntl();
    const labels = new Map(fields.map(({ key, label = '' }) => [key, label]));
    const isNumeric = fields.every(({ expected }) => Number.isInteger(expected) && expected >= 0);
    return (
        <div className={styles.tableArea}>
            <table
                className={classNames(styles.table, { [styles.wideTable]: names.length > WIDE_COLUMNS })}
                data-testid="lesson-answer-table"
            >
                <thead>
                    <tr>
                        {names.map((name, col) => (
                            <th key={col} scope="col">
                                {name}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((cells, row) => (
                        <tr key={row}>
                            {cells.map((value, col) => {
                                const key = `${row}-${col}`;
                                const label = labels.get(key);
                                const place = { row: row + 1, name: names[col] };
                                return (
                                    <td key={col}>
                                        {labels.has(key) ? (
                                            <>
                                                {label && <span className={styles.cellLabel}>{label}</span>}
                                                <AnswerInput
                                                    fieldKey={key}
                                                    isNumeric={isNumeric}
                                                    isWrong={wrongKey === key}
                                                    label={`${label} ${intl.formatMessage(
                                                        answerMessage('cell'),
                                                        place,
                                                    )}`.trim()}
                                                    value={values[key]}
                                                    onChange={onChange}
                                                />
                                            </>
                                        ) : (
                                            formatValue(value)
                                        )}
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

AnswerTable.propTypes = {
    // 書く欄。`label` は、欄の左に出す記号（ア）
    fields: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string.isRequired, label: PropTypes.string })),
    names: PropTypes.arrayOf(PropTypes.string).isRequired,
    onChange: PropTypes.func,
    rows: PropTypes.arrayOf(PropTypes.array).isRequired,
    values: PropTypes.objectOf(PropTypes.string),
    wrongKey: PropTypes.string,
};

export default AnswerTable;
