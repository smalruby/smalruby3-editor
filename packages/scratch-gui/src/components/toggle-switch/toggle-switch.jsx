import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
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
 * @param {string} props.size - `medium` (32px high, a toolbar) or `small` (24px high, a row of texts).
 * @returns {React.ReactElement} The switch.
 */
const ToggleSwitch = ({ checked = false, className = null, label, size = 'medium', ...buttonProps }) => (
    <button
        {...buttonProps}
        aria-checked={Boolean(checked)}
        className={classNames(styles.switch, { [styles.small]: size === 'small' }, className)}
        role="switch"
        type="button"
    >
        <SwitchTrack />
        <span className={styles.label}>{label}</span>
    </button>
);

ToggleSwitch.propTypes = {
    checked: PropTypes.bool,
    className: PropTypes.string,
    label: PropTypes.string.isRequired,
    size: PropTypes.oneOf(['medium', 'small']),
};

export { SwitchTrack, ToggleSwitch as default };
