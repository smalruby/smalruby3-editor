// Studuino モードの注意のアイコン（#3085）。注意の色の組（docs/design-system/components/alerts.md）の三角。
// バナーと切り替えのダイアログの囲みで使う。文が意味を持つので、読み上げでは飛ばす（aria-hidden）。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import styles from './studuino-warning-icon.css';

const StuduinoWarningIcon = ({ className }) => (
    <svg aria-hidden="true" className={classNames(styles.icon, className)} focusable="false" viewBox="0 0 20 20">
        <path className={styles.triangle} d="M10 2 19 18H1Z" />
        <rect className={styles.mark} height="6" rx="1" width="2" x="9" y="7" />
        <circle className={styles.mark} cx="10" cy="15.2" r="1.1" />
    </svg>
);

StuduinoWarningIcon.propTypes = {
    className: PropTypes.string,
};

export default StuduinoWarningIcon;
