// 動かし方を切り替えられないときのダイアログ（#2214・S11・#2869）。
// 「使えないブロックが n 個あるので切り替えられません」＋主ボタン［使えないブロックを見る］と［やめる］。
// 「すべて消して切り替える」は目立たないリンクにし、押したらこのダイアログの中で確かめる。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import Box from '../box/box.jsx';
import StuduinoWarningIcon from '../studuino-warning-icon/studuino-warning-icon.jsx';
import styles from './studuino-mode-switch-dialog.css';

const messages = defineMessages({
    toStuduino: {
        defaultMessage: 'Switch to the Studuino mode',
        description: 'Title of the dialog shown when the project can not be switched to the Studuino mode',
        id: 'gui.studuinoMode.switchDialog.toStuduinoTitle',
    },
    toNormal: {
        defaultMessage: 'Switch to the normal mode',
        description: 'Title of the dialog shown when the project can not be switched to the normal mode',
        id: 'gui.studuinoMode.switchDialog.toNormalTitle',
    },
});

// 消す前の確認。ボタンの段を紫の地の確認に置きかえる（docs/design-system/components/confirm.md・入出力の設定と同じ形）
const ConfirmClear = ({ onBack, onClear }) => {
    // 押したリンクが消えるので、フォーカスを消さない方の［やめる］へ移す（キーボードで続けて操作できるように）
    const backRef = useRef(null);
    useEffect(() => {
        if (backRef.current) backRef.current.focus();
    }, []);
    return (
        <div className={styles.confirm} data-testid="studuino-mode-switch-dialog-confirm">
            <p className={styles.confirmLabel}>
                <FormattedMessage
                    defaultMessage="All the blocks are deleted and a new project starts. Changes that are not saved are lost. This can not be undone."
                    description="Confirm in the Studuino mode switch dialog before deleting all the blocks"
                    id="gui.studuinoMode.switchDialog.confirmClear"
                />
            </p>
            <div className={styles.confirmButtons}>
                <button
                    className={styles.confirmCancelButton}
                    data-testid="studuino-mode-switch-dialog-confirm-back"
                    ref={backRef}
                    onClick={onBack}
                >
                    <FormattedMessage
                        defaultMessage="Cancel"
                        description="Button to close the dialog without switching the mode"
                        id="gui.studuinoMode.switchDialog.cancel"
                    />
                </button>
                <button
                    className={styles.confirmButton}
                    data-testid="studuino-mode-switch-dialog-confirm-clear"
                    onClick={onClear}
                >
                    <FormattedMessage
                        defaultMessage="Delete and switch"
                        description="Button in the confirm to delete all the blocks and switch the mode"
                        id="gui.studuinoMode.switchDialog.confirmClearButton"
                    />
                </button>
            </div>
        </div>
    );
};

ConfirmClear.propTypes = {
    onBack: PropTypes.func.isRequired,
    onClear: PropTypes.func.isRequired,
};

const StuduinoModeSwitchDialog = ({ count, toStuduino, onCancel, onClearAndSwitch, onShowBlocks }) => {
    const intl = useIntl();
    const [confirming, setConfirming] = useState(false);
    const handleAskClear = useCallback(() => setConfirming(true), []);
    const handleBack = useCallback(() => setConfirming(false), []);
    // ［やめる］で確認を閉じたら、押したリンクへフォーカスを戻す（［やめる］が消えてフォーカスが行き場を失わないように）
    const clearRef = useRef(null);
    const wasConfirming = useRef(false);
    useEffect(() => {
        if (wasConfirming.current && !confirming && clearRef.current) clearRef.current.focus();
        wasConfirming.current = confirming;
    }, [confirming]);
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(toStuduino ? messages.toStuduino : messages.toNormal)}
            id="studuinoModeSwitchDialog"
            onRequestClose={onCancel}
        >
            <Box className={styles.body} data-testid="studuino-mode-switch-dialog">
                {/* 止める理由は注意の色の組の囲み（docs/design-system/components/alerts.md・#3085） */}
                <p className={styles.warning} data-testid="studuino-mode-switch-dialog-warning">
                    <StuduinoWarningIcon className={styles.warningIcon} />
                    <FormattedMessage
                        defaultMessage="{count, plural, one {# block can} other {# blocks can}} not be used, so the mode can not be switched."
                        description="Message of the dialog shown when the mode can not be switched"
                        id="gui.studuinoMode.switchDialog.message"
                        values={{ count }}
                    />
                </p>
                {confirming ? (
                    <ConfirmClear onBack={handleBack} onClear={onClearAndSwitch} />
                ) : (
                    <div className={styles.buttons}>
                        <button
                            className={styles.link}
                            data-testid="studuino-mode-switch-dialog-clear"
                            ref={clearRef}
                            onClick={handleAskClear}
                        >
                            <FormattedMessage
                                defaultMessage="Delete all and switch…"
                                description="Link to delete all the blocks (same as a new project) and switch the mode. It asks first."
                                id="gui.studuinoMode.switchDialog.clearAndSwitch"
                            />
                        </button>
                        <button
                            className={styles.button}
                            data-testid="studuino-mode-switch-dialog-cancel"
                            onClick={onCancel}
                        >
                            <FormattedMessage
                                defaultMessage="Cancel"
                                description="Button to close the dialog without switching the mode"
                                id="gui.studuinoMode.switchDialog.cancel"
                            />
                        </button>
                        <button
                            className={classNames(styles.button, styles.primary)}
                            data-testid="studuino-mode-switch-dialog-show-blocks"
                            onClick={onShowBlocks}
                        >
                            <FormattedMessage
                                defaultMessage="Show the unusable blocks"
                                description="Primary button to show the blocks that can not be used in the mode"
                                id="gui.studuinoMode.switchDialog.showUnusableBlocks"
                            />
                        </button>
                    </div>
                )}
            </Box>
        </Modal>
    );
};

StuduinoModeSwitchDialog.propTypes = {
    count: PropTypes.number.isRequired,
    toStuduino: PropTypes.bool.isRequired,
    onCancel: PropTypes.func.isRequired,
    onClearAndSwitch: PropTypes.func.isRequired,
    onShowBlocks: PropTypes.func.isRequired,
};

export default StuduinoModeSwitchDialog;
