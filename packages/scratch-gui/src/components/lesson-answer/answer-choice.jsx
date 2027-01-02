import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import styles from './lesson-answer.css';

// 選んで答える問い 1 つ。`data-field` は、空いた欄へフォーカスを移すときの目印
const AnswerChoice = ({ fieldKey, isWrong = false, label, onChange, options, prompt, value = '' }) => {
    const handleChange = useCallback((e) => onChange(fieldKey, e.target.value), [fieldKey, onChange]);
    return (
        <select
            aria-invalid={isWrong}
            aria-label={label}
            className={styles.choice}
            data-field={fieldKey}
            data-testid={`lesson-answer-field-${fieldKey}`}
            value={value}
            onChange={handleChange}
        >
            <option value="">{prompt}</option>
            {options.map((option) => (
                <option key={option} value={option}>
                    {option}
                </option>
            ))}
        </select>
    );
};

AnswerChoice.propTypes = {
    fieldKey: PropTypes.string.isRequired,
    isWrong: PropTypes.bool,
    label: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    options: PropTypes.arrayOf(PropTypes.string).isRequired,
    // まだ選んでいないときの文字（空に戻すときも選ぶ）
    prompt: PropTypes.string.isRequired,
    value: PropTypes.string,
};

export default AnswerChoice;
