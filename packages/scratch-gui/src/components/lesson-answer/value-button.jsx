import PropTypes from 'prop-types';
import React, { useCallback } from 'react';

// 押すと onPress(value) を呼ぶボタン（並べて描くときに使う）。
// 押せないあいだ（isLocked）もフォーカスが残るように、disabled ではなく aria-disabled にする
const ValueButton = ({ children, isLocked = false, onPress, value, ...props }) => {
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

export default ValueButton;
