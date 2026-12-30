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
    const keys = new Set(fields.map(({ key }) => key));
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
                                return (
                                    <td key={col}>
                                        {keys.has(key) ? (
                                            <AnswerInput
                                                fieldKey={key}
                                                isNumeric={isNumeric}
                                                isWrong={wrongKey === key}
                                                label={intl.formatMessage(answerMessage('cell'), {
                                                    row: row + 1,
                                                    name: names[col],
                                                })}
                                                value={values[key]}
                                                onChange={onChange}
                                            />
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
    fields: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string.isRequired })),
    names: PropTypes.arrayOf(PropTypes.string).isRequired,
    onChange: PropTypes.func,
    rows: PropTypes.arrayOf(PropTypes.array).isRequired,
    values: PropTypes.objectOf(PropTypes.string),
    wrongKey: PropTypes.string,
};

export default AnswerTable;
