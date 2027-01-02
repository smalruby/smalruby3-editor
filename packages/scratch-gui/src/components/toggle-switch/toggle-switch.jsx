import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useRef } from 'react';
import styles from './toggle-switch.css';

/**
 * The track and the thumb of the switch, without the button: for an item of a menu that is a switch. They show ON
 * when the element that holds them has `aria-checked="true"`.
 * @returns {React.ReactElement} The track.
 */
const SwitchTrack = () => (
    <span aria-hidden="true" className={styles.track}>
        <span className={styles.thumb} />
    </span>
);

/**
 * The switch of docs/design-system/components/buttons.md 「スイッチ」: turns one thing on or off, each time it is
 * pressed. The other props (`title`, `data-testid`, `onClick`, `onMouseDown`, ...) go to the button.
 * @param {object} props - The props.
 * @param {boolean} props.checked - Whether it is on.
 * @param {string} props.className - A class of the caller, for its place only (not for the look).
 * @param {string} props.label - The name of what it turns on or off.
 * @param {Function} props.onBlur - Called when it loses the focus.
 * @param {Function} props.onKeyDown - Called when a key is pressed on it.
 * @param {Function} props.onKeyUp - Called when a key is released on it.
 * @param {string} props.size - `medium` (32px high, a toolbar), `small` (24px high, a row of texts) or `form`
 *   (a setting of a form, in the action blue).
 * @returns {React.ReactElement} The switch.
 */
const ToggleSwitch = ({
    checked = false,
    className = null,
    label,
    onBlur = null,
    onKeyDown = null,
    onKeyUp = null,
    size = 'medium',
    ...buttonProps
}) => {
    // The editor cancels the keyup whose target is an element other than the body and the checkboxes
    // (lib/vm-listener-hoc.jsx), so a browser never presses a <button> by Space there. The switch presses itself
    // instead, and cancels the press of the browser so that it is one press everywhere. The event still goes up: the
    // VM has to hear of every release.
    const isSpaceDown = useRef(false);

    const handleKeyDown = useCallback(
        (e) => {
            // a repeat is of a key that may have been pressed elsewhere, before the switch had the focus
            if (e.key === ' ' && !e.repeat) isSpaceDown.current = true;
            if (onKeyDown) onKeyDown(e);
        },
        [onKeyDown],
    );
    const handleKeyUp = useCallback(
        (e) => {
            if (e.key === ' ') {
                e.preventDefault();
                if (isSpaceDown.current) e.currentTarget.click();
                isSpaceDown.current = false;
            }
            if (onKeyUp) onKeyUp(e);
        },
        [onKeyUp],
    );
    const handleBlur = useCallback(
        (e) => {
            isSpaceDown.current = false;
            if (onBlur) onBlur(e);
        },
        [onBlur],
    );

    return (
        <button
            {...buttonProps}
            aria-checked={Boolean(checked)}
            className={classNames(
                styles.switch,
                { [styles.small]: size === 'small', [styles.form]: size === 'form' },
                className,
            )}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            role="switch"
            type="button"
        >
            <SwitchTrack />
            <span className={styles.label}>{label}</span>
        </button>
    );
};

ToggleSwitch.propTypes = {
    checked: PropTypes.bool,
    className: PropTypes.string,
    label: PropTypes.string.isRequired,
    onBlur: PropTypes.func,
    onKeyDown: PropTypes.func,
    onKeyUp: PropTypes.func,
    size: PropTypes.oneOf(['medium', 'small', 'form']),
};

export { SwitchTrack, ToggleSwitch as default };
