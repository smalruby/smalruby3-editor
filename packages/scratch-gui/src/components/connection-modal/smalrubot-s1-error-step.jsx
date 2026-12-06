import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import Box from '../box/box.jsx';
import styles from './connection-modal.css';
import Dots from './dots.jsx';
import backIcon from './icons/back.svg';
import errorStyles from './smalrubot-s1-error-step.css';
import initialStyles from './smalrubot-s1-initial-step.css';

const SmalrubotS1ErrorStep = (props) => (
    <Box className={styles.body}>
        <Box className={styles.activityArea}>
            <Box className={errorStyles.message}>
                <div className={errorStyles.title}>
                    <FormattedMessage
                        defaultMessage="Connection failed"
                        description="Title shown when connection to Smalrubot S1 has failed"
                        id="gui.connection.smalrubotS1Error.title"
                    />
                </div>
                <div className={errorStyles.description}>
                    <FormattedMessage
                        defaultMessage="Could not connect to Studuino. Make sure your device is plugged in and try again."
                        description="Description shown when connection has failed"
                        id="gui.connection.smalrubotS1Error.description"
                    />
                </div>
            </Box>
            {/* 失敗してすぐ書きもどすよう促さない。書きこみは先生の操作なので、初めの画面と同じ控えめなリンクにする（M7） */}
            <div className={initialStyles.teacherRow} data-testid="smalrubot-s1-error-teacher">
                <span className={initialStyles.teacherNote}>
                    <FormattedMessage
                        defaultMessage="If it fails many times, tell your teacher and ask them to write the firmware."
                        description="Hint shown on the Smalrubot S1 connection error step (e.g. after the Studuino mode)"
                        id="gui.connection.smalrubotS1Error.teacherHint"
                    />
                </span>
                {props.onFlashFirmware && (
                    <button
                        className={initialStyles.teacherLink}
                        data-testid="smalrubot-s1-error-flash-firmware"
                        onClick={props.onFlashFirmware}
                    >
                        <FormattedMessage
                            defaultMessage="Write firmware (for teachers)"
                            description="Button to flash firmware to a Smalrubot S1 (teacher usage)"
                            id="gui.connection.smalrubotS1Initial.flashFirmware"
                        />
                    </button>
                )}
            </div>
        </Box>
        <Box className={styles.bottomArea}>
            <Dots error className={styles.bottomAreaItem} total={3} />
            <Box className={classNames(styles.bottomAreaItem, styles.buttonRow)}>
                <button
                    className={styles.connectionButton}
                    data-testid="smalrubot-s1-error-back"
                    onClick={props.onBackToInitial}
                >
                    <img className={classNames(styles.buttonIconLeft, styles.buttonIconBack)} src={backIcon} />
                    <FormattedMessage
                        defaultMessage="Back"
                        description="Button to return to the initial step"
                        id="gui.connection.smalrubotS1.backButton"
                    />
                </button>
                <button
                    className={styles.connectionButton}
                    data-testid="smalrubot-s1-error-retry"
                    onClick={props.onRetry}
                >
                    <FormattedMessage
                        defaultMessage="Try again"
                        description="Button to retry the connection after an error"
                        id="gui.connection.smalrubotS1Error.retryButton"
                    />
                </button>
            </Box>
        </Box>
    </Box>
);

SmalrubotS1ErrorStep.propTypes = {
    onBackToInitial: PropTypes.func.isRequired,
    onFlashFirmware: PropTypes.func,
    onRetry: PropTypes.func.isRequired,
};

export default SmalrubotS1ErrorStep;
