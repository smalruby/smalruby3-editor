// 計測と制御のコース（通常モード専用）と Studuino モードが重なりそうなときの確かめ（#3094）。
//   - enter: コースの途中で「書きこんで動かす」を選んだ → 理由と［レッスンをおえて切り替える］
//   - start: 「書きこんで動かす」のままコースを始めようとした → ［「つないで動かす」にもどして始める］
//   - load: コースの途中に「書きこんで動かす」の作品をファイル・URL・クラスの課題から読みこもうとした → ［レッスンをおえて開く］（#3111）
// 見た目は、動かし方を切り替えられないときのダイアログ（studuino-mode-switch-dialog）と同じ、ふつうのモーダル +
// 主ボタン・副ボタン（docs/design-system/components/confirm.md の「独自の画面で使うとき」）。取り消せない操作ではない
// ので、紫の地の確かめは使わない。赤も使わない。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { STUDUINO_LESSON_GUARD_KINDS } from '../../lib/studuino-lesson-guard';
import Box from '../box/box.jsx';
// 切り替えられないときのダイアログと同じ形にそろえる（幅・余白・ボタン）
import styles from '../studuino-mode-switch-dialog/studuino-mode-switch-dialog.css';

const messages = defineMessages({
    enterTitle: {
        defaultMessage: 'Write and run',
        description: 'Title of the dialog shown when the Studuino mode is chosen during a course for the normal mode',
        id: 'gui.studuinoMode.lessonGuard.enterTitle',
    },
    startTitle: {
        defaultMessage: 'Start the lesson',
        description: 'Title of the dialog shown when a course for the normal mode is started in the Studuino mode',
        id: 'gui.studuinoMode.lessonGuard.startTitle',
    },
    loadTitle: {
        defaultMessage: 'Open the project',
        description:
            'Title of the dialog shown when a Studuino mode project is loaded during a course for the normal mode',
        id: 'gui.studuinoMode.lessonGuard.loadTitle',
    },
});

const TITLES = {
    [STUDUINO_LESSON_GUARD_KINDS.ENTER]: messages.enterTitle,
    [STUDUINO_LESSON_GUARD_KINDS.START]: messages.startTitle,
    [STUDUINO_LESSON_GUARD_KINDS.LOAD]: messages.loadTitle,
};

const Message = ({ courseName, kind }) => {
    const values = { course: courseName };
    if (kind === STUDUINO_LESSON_GUARD_KINDS.ENTER) {
        return (
            <FormattedMessage
                defaultMessage={
                    'The course "{course}" uses "Run while connected". ' +
                    'To use "Write and run", end the lesson first.'
                }
                description="Why the Studuino mode can not be chosen during a course for the normal mode"
                id="gui.studuinoMode.lessonGuard.enterMessage"
                values={values}
            />
        );
    }
    if (kind === STUDUINO_LESSON_GUARD_KINDS.LOAD) {
        return (
            <FormattedMessage
                defaultMessage={
                    'This project uses "Write and run". The course "{course}" uses "Run while connected". ' +
                    'To open it, end the lesson first.'
                }
                description="Why a Studuino mode project is not loaded as is during a course for the normal mode"
                id="gui.studuinoMode.lessonGuard.loadMessage"
                values={values}
            />
        );
    }
    return (
        <FormattedMessage
            defaultMessage={
                'The course "{course}" uses "Run while connected". ' +
                'Switch back to "Run while connected" to start it.'
            }
            description="Asks to go back to the normal mode before starting a course for the normal mode"
            id="gui.studuinoMode.lessonGuard.startMessage"
            values={values}
        />
    );
};

Message.propTypes = {
    courseName: PropTypes.string.isRequired,
    kind: PropTypes.string.isRequired,
};

const ConfirmLabel = ({ kind }) => {
    if (kind === STUDUINO_LESSON_GUARD_KINDS.ENTER) {
        return (
            <FormattedMessage
                defaultMessage="End the lesson and switch"
                description="Button to end the lesson and switch to the Studuino mode"
                id="gui.studuinoMode.lessonGuard.endAndSwitch"
            />
        );
    }
    if (kind === STUDUINO_LESSON_GUARD_KINDS.LOAD) {
        return (
            <FormattedMessage
                defaultMessage="End the lesson and open"
                description="Button to end the lesson and open the Studuino mode project"
                id="gui.studuinoMode.lessonGuard.endAndOpen"
            />
        );
    }
    return (
        <FormattedMessage
            defaultMessage={'Switch back to "Run while connected" and start'}
            description="Button to go back to the normal mode and start the lesson"
            id="gui.studuinoMode.lessonGuard.switchAndStart"
        />
    );
};

ConfirmLabel.propTypes = {
    kind: PropTypes.string.isRequired,
};

const StuduinoLessonGuardDialog = ({ courseName, kind, onCancel, onConfirm }) => {
    const intl = useIntl();
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(TITLES[kind])}
            id="studuinoLessonGuardDialog"
            onRequestClose={onCancel}
        >
            <Box className={styles.body} data-testid="studuino-lesson-guard-dialog" data-kind={kind}>
                <p className={styles.message}>
                    <Message courseName={courseName} kind={kind} />
                </p>
                <div className={styles.buttons}>
                    <button className={styles.button} data-testid="studuino-lesson-guard-cancel" onClick={onCancel}>
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Button to close the dialog without switching the mode"
                            id="gui.studuinoMode.switchDialog.cancel"
                        />
                    </button>
                    <button
                        className={classNames(styles.button, styles.primary)}
                        data-testid="studuino-lesson-guard-confirm"
                        onClick={onConfirm}
                    >
                        <ConfirmLabel kind={kind} />
                    </button>
                </div>
            </Box>
        </Modal>
    );
};

StuduinoLessonGuardDialog.propTypes = {
    courseName: PropTypes.string.isRequired,
    kind: PropTypes.oneOf(Object.values(STUDUINO_LESSON_GUARD_KINDS)).isRequired,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
};

export default StuduinoLessonGuardDialog;
