// パソコンのファイルを上書きするかを聞く確認のダイアログ（#3665）。
// ほかのタブ・アプリがファイルを変えたあとに「直ちに保存」・Ctrl+S を押したときに出す（docs/computer-file/README.md の B5）。
// 形は docs/design-system/components/confirm.md の「独自の画面で使うとき」: 共有の Modal + 右下に［キャンセル］（副ボタン）と
// ［上書きする］（主ボタン）。開いたら主ボタンにフォーカス・Esc と閉じるボタンは［キャンセル］と同じ。
import PropTypes from 'prop-types';
import React, { useEffect, useRef } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { computerFileMessages } from '../../lib/computer-file';
import Box from '../box/box.jsx';
import styles from './computer-file-overwrite-dialog.css';

const messages = defineMessages({
    title: {
        id: 'gui.computerFile.overwriteTitle',
        defaultMessage: 'Overwrite the file',
        description: 'Title of the dialog that asks before saving over a file that was changed somewhere else',
    },
});

const ComputerFileOverwriteDialog = ({ onCancel, onOverwrite }) => {
    const intl = useIntl();
    // 共有 Modal（react-modal）は開いたあとに本文の枠へフォーカスを移すので、そのあとに主ボタンへ置く
    const overwriteRef = useRef(null);
    useEffect(() => {
        const timer = setTimeout(() => {
            if (overwriteRef.current) overwriteRef.current.focus();
        }, 0);
        return () => clearTimeout(timer);
    }, []);
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(messages.title)}
            id="computerFileOverwriteDialog"
            onRequestClose={onCancel}
        >
            <Box className={styles.body} data-testid="computer-file-overwrite-dialog">
                <p className={styles.question}>
                    <FormattedMessage {...computerFileMessages.overwriteConflict} />
                </p>
                <div className={styles.buttons}>
                    <button
                        className={styles.secondaryButton}
                        data-testid="computer-file-overwrite-dialog-cancel"
                        type="button"
                        onClick={onCancel}
                    >
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Button to close the dialog without saving over the file"
                            id="gui.computerFile.overwriteCancel"
                        />
                    </button>
                    <button
                        className={styles.primaryButton}
                        data-testid="computer-file-overwrite-dialog-overwrite"
                        ref={overwriteRef}
                        type="button"
                        onClick={onOverwrite}
                    >
                        <FormattedMessage
                            defaultMessage="Overwrite"
                            description="Button to save the project over the file that was changed somewhere else"
                            id="gui.computerFile.overwriteButton"
                        />
                    </button>
                </div>
            </Box>
        </Modal>
    );
};

ComputerFileOverwriteDialog.propTypes = {
    onCancel: PropTypes.func.isRequired,
    onOverwrite: PropTypes.func.isRequired,
};

export default ComputerFileOverwriteDialog;
