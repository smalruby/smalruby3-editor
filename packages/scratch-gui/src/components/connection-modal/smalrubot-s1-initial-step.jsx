import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import Box from '../box/box.jsx';
import styles from './connection-modal.css';
import helpIcon from './icons/help.svg';
import initialStyles from './smalrubot-s1-initial-step.css';

const SmalrubotS1InitialStep = (props) => (
    <Box className={styles.body}>
        <Box className={initialStyles.activityArea}>
            <div className={initialStyles.intro}>
                <FormattedMessage
                    defaultMessage={'Connect the Studuino with a USB cable and press "Connect".'}
                    description="Introduction text on the Smalrubot S1 initial step"
                    id="gui.connection.smalrubotS1Initial.intro"
                />
            </div>
            <div className={initialStyles.buttonContainer}>
                <button
                    className={initialStyles.actionButton}
                    data-testid="smalrubot-s1-initial-connect"
                    onClick={props.onChooseConnect}
                >
                    <div className={initialStyles.buttonTitle}>
                        <FormattedMessage
                            defaultMessage="Connect (for students)"
                            description="Button to connect to a Smalrubot S1 (student usage)"
                            id="gui.connection.smalrubotS1Initial.connect"
                        />
                    </div>
                    <div className={initialStyles.buttonDescription}>
                        <FormattedMessage
                            defaultMessage="Connect to a Studuino with firmware already written."
                            description="Description for the connect option"
                            id="gui.connection.smalrubotS1Initial.connectDescription"
                        />
                    </div>
                </button>
                {/* Studuino が無い生徒は、接続の画面を閉じて練習用の基板で進める（#2672） */}
                {props.onChoosePractice && (
                    <button
                        className={initialStyles.practiceButton}
                        data-testid="smalrubot-s1-initial-practice"
                        onClick={props.onChoosePractice}
                    >
                        <div className={initialStyles.practiceTitle}>
                            <FormattedMessage
                                defaultMessage="No ArtecRobo (Studuino)? Click here"
                                description="Button for students without a Studuino: close the dialog and use the practice board"
                                id="gui.connection.smalrubotS1Initial.practice"
                            />
                        </div>
                        <div className={initialStyles.buttonDescription}>
                            <FormattedMessage
                                defaultMessage="Close this window and go on with the practice board shown at the upper right of the code area."
                                description="Description of the button for students without a Studuino"
                                id="gui.connection.smalrubotS1Initial.practiceDescription"
                            />
                        </div>
                    </button>
                )}
            </div>
            {/* ファームウェアの書き込みは、先生が新しい Studuino を準備するときと、Studuino モードで書きこんだあと（設計の M7）。生徒用と同列にしない */}
            <div className={initialStyles.teacherRow} data-testid="smalrubot-s1-initial-teacher">
                <button
                    className={initialStyles.teacherLink}
                    data-testid="smalrubot-s1-initial-flash-firmware"
                    onClick={props.onChooseFlashFirmware}
                >
                    <FormattedMessage
                        defaultMessage="Write firmware (for teachers)"
                        description="Button to flash firmware to a Smalrubot S1 (teacher usage)"
                        id="gui.connection.smalrubotS1Initial.flashFirmware"
                    />
                </button>
                <span className={initialStyles.teacherNote}>
                    <FormattedMessage
                        defaultMessage="For a new Studuino, and after writing a program in the Studuino mode."
                        description="Description for the flash firmware option"
                        id="gui.connection.smalrubotS1Initial.flashFirmwareDescription"
                    />
                </span>
            </div>
        </Box>
        <Box className={styles.bottomArea}>
            {props.onHelp && (
                <Box className={classNames(styles.bottomAreaItem, styles.buttonRow)}>
                    <button
                        className={styles.connectionButton}
                        data-testid="smalrubot-s1-initial-help"
                        onClick={props.onHelp}
                    >
                        <img className={styles.buttonIconLeft} src={helpIcon} />
                        <FormattedMessage
                            defaultMessage="Help"
                            description="Button to view help content"
                            id="gui.connection.smalrubotS1Initial.helpButton"
                        />
                    </button>
                </Box>
            )}
        </Box>
    </Box>
);

SmalrubotS1InitialStep.propTypes = {
    onChooseConnect: PropTypes.func.isRequired,
    onChooseFlashFirmware: PropTypes.func.isRequired,
    onChoosePractice: PropTypes.func,
    onHelp: PropTypes.func,
};

export default SmalrubotS1InitialStep;
