import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { answerMessage, lineLabel } from './answer-messages';
import styles from './lesson-answer.css';

// 押すと onPress(value) を呼ぶボタン（並べて描くときに使う）。
// 押せないあいだ（isLocked）もフォーカスが残るように、disabled ではなく aria-disabled にする
export const ValueButton = ({ children, isLocked = false, onPress, value, ...props }) => {
    const handleClick = useCallback(() => onPress(value), [onPress, value]);
    return (
        <button aria-disabled={isLocked} type="button" {...props} onClick={isLocked ? null : handleClick}>
            {children}
        </button>
    );
};

ValueButton.propTypes = {
    children: PropTypes.node.isRequired,
    isLocked: PropTypes.bool,
    onPress: PropTypes.func.isRequired,
    value: PropTypes.number.isRequired,
};

// 行番号。「1 行ずつ見る」のあいだ（onPress があるとき）は、押すと次にその行が動く所まで進むボタン
const LineNumber = ({ line, onPress = null }) => {
    const intl = useIntl();
    if (!onPress) return <span className={styles.lineNumber}>{lineLabel(line)}</span>;
    return (
        <ValueButton
            aria-label={intl.formatMessage(answerMessage('goToLine'), { line: lineLabel(line) })}
            className={styles.lineNumber}
            data-testid={`lesson-answer-line-number-${line}`}
            value={line}
            onPress={onPress}
        >
            {lineLabel(line)}
        </ValueButton>
    );
};

LineNumber.propTypes = {
    line: PropTypes.number.isRequired,
    onPress: PropTypes.func,
};

export default LineNumber;
