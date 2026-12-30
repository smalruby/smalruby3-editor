import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { answerMessage, lineLabel } from './answer-messages';
import styles from './lesson-answer.css';

// 空欄 1 つ。`data-field` は、選んでいない空欄へフォーカスを移すときの目印
const BlankSelect = ({ line, name, onChange, options, value = '' }) => {
    const intl = useIntl();
    const handleChange = useCallback((e) => onChange(name, e.target.value), [name, onChange]);
    return (
        <select
            aria-label={intl.formatMessage(answerMessage('blank'), { name, line: lineLabel(line) })}
            className={styles.blank}
            data-field={name}
            data-testid={`lesson-answer-blank-${name}`}
            value={value}
            onChange={handleChange}
        >
            <option value="">{intl.formatMessage(answerMessage('chooseBlank'), { name })}</option>
            {options.map((option) => (
                <option key={option} value={option}>
                    {option}
                </option>
            ))}
        </select>
    );
};

BlankSelect.propTypes = {
    line: PropTypes.number.isRequired,
    name: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    options: PropTypes.arrayOf(PropTypes.string).isRequired,
    value: PropTypes.string,
};

export default BlankSelect;
