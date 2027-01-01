import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import styles from './lesson-answer.css';

const MAX_LENGTH = 40;

// 答えを 1 つ書く欄。`data-field` は、空いた欄・数でない欄へフォーカスを移すときの目印
const AnswerInput = ({ fieldKey, isNumeric = false, isWrong = false, label, onChange, value = '' }) => {
    const handleChange = useCallback((e) => onChange(fieldKey, e.target.value), [fieldKey, onChange]);
    return (
        <input
            aria-invalid={isWrong}
            aria-label={label}
            autoComplete="off"
            className={styles.input}
            data-field={fieldKey}
            data-testid={`lesson-answer-field-${fieldKey}`}
            // マイナスや文字を書く欄では、数字だけのキーボードを出さない
            inputMode={isNumeric ? 'numeric' : 'text'}
            maxLength={MAX_LENGTH}
            type="text"
            value={value}
            onChange={handleChange}
        />
    );
};

AnswerInput.propTypes = {
    fieldKey: PropTypes.string.isRequired,
    isNumeric: PropTypes.bool,
    isWrong: PropTypes.bool,
    label: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    value: PropTypes.string,
};

export default AnswerInput;
