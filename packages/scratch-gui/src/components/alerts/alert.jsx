import React from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import {FormattedMessage} from 'react-intl';

import Box from '../box/box.jsx';
import CloseButton from '../close-button/close-button.jsx';
import Spinner from '../spinner/spinner.jsx';
import {AlertLevels} from '../../lib/alerts/index.jsx';

import styles from './alert.css';

const closeButtonColors = {
    [AlertLevels.SUCCESS]: CloseButton.COLOR_GREEN,
    [AlertLevels.WARN]: CloseButton.COLOR_ORANGE
};

const AlertComponent = ({
    content,
    closeButton,
    extensionName,
    iconSpinner,
    iconURL,
    level,
    showDownload,
    showSaveNow,
    onCloseAlert,
    onDownload,
    onSaveNow,
    onReconnect,
    onRejoin, // === Smalruby: classroom session expired ===
    showReconnect,
    showRejoin, // === Smalruby: classroom session expired ===
    // === Smalruby: Start of Japanese tab lock ===
    onSwitchToJapanese,
    showSwitchToJapanese
    // === Smalruby: End of Japanese tab lock ===
}) => (
    <Box
        className={classNames(styles.alert, styles[level])}
    >
        {/* TODO: implement Rtl handling */}
        {(iconSpinner || iconURL) && (
            <div className={styles.iconSection}>
                {iconSpinner && (
                    <Spinner
                        className={styles.alertSpinner}
                        level={level}
                    />
                )}
                {iconURL && (
                    <img
                        className={styles.alertIcon}
                        src={iconURL}
                    />
                )}
            </div>
        )}
        <div className={styles.alertMessage}>
            {extensionName ? (
                <FormattedMessage
                    defaultMessage="Scratch lost connection to {extensionName}."
                    description="Message indicating that an extension peripheral has been disconnected"
                    id="gui.alerts.lostPeripheralConnection"
                    values={{
                        extensionName: (
                            extensionName
                        )
                    }}
                />
            ) : content}
        </div>
        <div className={styles.alertButtons}>
            {showSaveNow && (
                <button
                    className={styles.alertConnectionButton}
                    onClick={onSaveNow}
                >
                    <FormattedMessage
                        defaultMessage="Try Again"
                        description="Button to try saving again"
                        id="gui.alerts.tryAgain"
                    />
                </button>
            )}
            {showDownload && (
                <button
                    className={styles.alertConnectionButton}
                    onClick={onDownload}
                >
                    <FormattedMessage
                        defaultMessage="Download"
                        description="Button to download project locally"
                        id="gui.alerts.download"
                    />
                </button>
            )}
            {showReconnect && (
                <button
                    className={styles.alertConnectionButton}
                    onClick={onReconnect}
                >
                    <FormattedMessage
                        defaultMessage="Reconnect"
                        description="Button to reconnect the device"
                        id="gui.connection.reconnect"
                    />
                </button>
            )}
            {/* === Smalruby: Start of classroom session expired === */}
            {showRejoin && (
                <button
                    className={classNames(styles.alertConnectionButton, styles.alertRejoinButton)}
                    onClick={onRejoin}
                >
                    {showRejoin === 'teacher' ? (
                        <FormattedMessage
                            defaultMessage="Log in again"
                            description="Button to log in again after the teacher's classroom login expires"
                            id="gui.classroom.alert.relogin"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Rejoin"
                            description="Button to rejoin classroom after session expiry"
                            id="gui.classroom.alert.rejoin"
                        />
                    )}
                </button>
            )}
            {/* === Smalruby: End of classroom session expired === */}
            {/* === Smalruby: Start of Japanese tab lock === */}
            {showSwitchToJapanese && (
                <button
                    className={styles.alertConnectionButton}
                    data-testid="japanese-tab-locked-switch-button"
                    onClick={onSwitchToJapanese}
                >
                    <FormattedMessage
                        defaultMessage="Use it anyway"
                        description="Button to switch to the Japanese mode while the Japanese tab cannot be pressed"
                        id="gui.japaneseTabLock.switchAnyway"
                    />
                </button>
            )}
            {/* === Smalruby: End of Japanese tab lock === */}
            {closeButton && (
                <Box
                    className={styles.alertCloseButtonContainer}
                >
                    <CloseButton
                        className={classNames(styles.alertCloseButton)}
                        color={closeButtonColors[level]}
                        size={CloseButton.SIZE_LARGE}
                        onClick={onCloseAlert}
                    />
                </Box>
            )}
        </div>
    </Box>
);

AlertComponent.propTypes = {
    closeButton: PropTypes.bool,
    content: PropTypes.oneOfType([PropTypes.element, PropTypes.string]),
    extensionName: PropTypes.oneOfType([PropTypes.string, PropTypes.element]),
    iconSpinner: PropTypes.bool,
    iconURL: PropTypes.string,
    level: PropTypes.string,
    onCloseAlert: PropTypes.func.isRequired,
    onDownload: PropTypes.func,
    onReconnect: PropTypes.func,
    onRejoin: PropTypes.func, // === Smalruby: classroom session expired ===
    onSaveNow: PropTypes.func,
    showDownload: PropTypes.func,
    showReconnect: PropTypes.bool,
    showRejoin: PropTypes.string, // === Smalruby: classroom session expired === ('student' | 'teacher')
    showSaveNow: PropTypes.bool,
    // === Smalruby: Start of Japanese tab lock ===
    onSwitchToJapanese: PropTypes.func,
    showSwitchToJapanese: PropTypes.bool
    // === Smalruby: End of Japanese tab lock ===
};

AlertComponent.defaultProps = {
    level: AlertLevels.WARN
};

export default AlertComponent;
