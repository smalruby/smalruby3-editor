// 書きかえられないプログラム。空欄（`【ア】`）があれば、その場所で選べるようにする。
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { answerMessage, lineLabel } from './answer-messages';
import styles from './lesson-answer.css';
import LineNumber from './line-number.jsx';

const BLANK = /(【.】)/;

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

const ProgramLines = ({
    blanks = null,
    currentLine = null,
    currentRef = null,
    markedLine = null,
    onBlank = null,
    onLine = null,
    program,
    values = {},
}) => {
    const renderPart = (part, index, line) => {
        const name = BLANK.test(part) ? part[1] : null;
        if (!blanks || !name) return part;
        return (
            <BlankSelect
                key={index}
                line={line}
                name={name}
                options={blanks[name]}
                value={values[name]}
                onChange={onBlank}
            />
        );
    };
    return program.split('\n').map((text, index) => {
        const line = index + 1;
        const isCurrent = line === currentLine;
        return (
            <div
                aria-current={isCurrent ? 'step' : null}
                className={styles.line}
                data-marked={line === markedLine}
                data-testid={`lesson-answer-line-${line}`}
                key={line}
                ref={isCurrent ? currentRef : null}
            >
                <LineNumber line={line} onPress={onLine} />
                <span className={styles.lineText}>
                    {text.split(BLANK).map((part, i) => renderPart(part, i, line))}
                </span>
            </div>
        );
    });
};

ProgramLines.propTypes = {
    // 空欄の選択肢（記号 → 選択肢）
    blanks: PropTypes.objectOf(PropTypes.arrayOf(PropTypes.string)),
    // 「1 行ずつ見る」で、次に動く行
    currentLine: PropTypes.number,
    currentRef: PropTypes.object,
    // 問題文で指す行（色を付ける）
    markedLine: PropTypes.number,
    onBlank: PropTypes.func,
    onLine: PropTypes.func,
    program: PropTypes.string.isRequired,
    values: PropTypes.objectOf(PropTypes.string),
};

export default ProgramLines;
