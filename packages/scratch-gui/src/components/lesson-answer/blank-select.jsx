import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { answerMessage, lineLabel } from './answer-messages';
import styles from './lesson-answer.css';

/**
 * 空欄に出す、選択肢の文字。
 * @param {string} name - 空欄の記号。
 * @param {string} option - 選択肢。
 * @param {boolean} showsName - 選んだあとも記号が見えるように、選択肢の前に付けるか。
 * @returns {string} 文字。
 */
export const blankOptionText = (name, option, showsName) => (showsName ? `${name} ${option}` : option);

// 空欄 1 つ。`data-field` は、選んでいない空欄へフォーカスを移すときの目印
const BlankSelect = ({ isLocked = false, line, name, onChange, options, showsName = false, value = '' }) => {
    const intl = useIntl();
    const handleChange = useCallback((e) => onChange(name, e.target.value), [name, onChange]);
    return (
        <select
            aria-label={intl.formatMessage(answerMessage('blank'), { name, line: lineLabel(line) })}
            className={styles.blank}
            data-field={name}
            data-testid={`lesson-answer-blank-${name}`}
            disabled={isLocked}
            value={value}
            onChange={handleChange}
        >
            <option value="">{intl.formatMessage(answerMessage('chooseBlank'), { name })}</option>
            {options.map((option) => (
                <option key={option} value={option}>
                    {blankOptionText(name, option, showsName)}
                </option>
            ))}
        </select>
    );
};

BlankSelect.propTypes = {
    // 見るだけで、選べないか（通し練習の結果）
    isLocked: PropTypes.bool,
    line: PropTypes.number.isRequired,
    name: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    options: PropTypes.arrayOf(PropTypes.string).isRequired,
    showsName: PropTypes.bool,
    value: PropTypes.string,
};

export default BlankSelect;
