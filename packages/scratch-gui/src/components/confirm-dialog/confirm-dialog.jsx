// 共通の確認のモーダル（#3118）。画面全体にかかわることを確かめる（docs/design-system/components/confirm.md の「共通の確認のモーダル」）。
// 共有の Modal + 右下に［やめる］（副ボタン）と決める方（主ボタン）。最初のフォーカスは［やめる］・Esc と閉じるボタンは［やめる］と同じ。
// 出すときは、この部品を直接置かずに lib/confirm-dialog.js の askConfirm を呼ぶ。
import PropTypes from 'prop-types';
import React, { useEffect, useRef } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import Box from '../box/box.jsx';
import styles from './confirm-dialog.css';

const messages = defineMessages({
    cancel: {
        id: 'gui.confirmDialog.cancel',
        defaultMessage: 'Cancel',
        description: 'Button of the confirm dialog that closes it and changes nothing',
    },
});

const ConfirmDialog = ({ body, cancel = messages.cancel, confirm, onCancel, onConfirm, title }) => {
    const intl = useIntl();
    // 共有 Modal（react-modal）は開いたあとに枠へフォーカスを移すので、そのあとに［やめる］へ置く
    const cancelRef = useRef(null);
    useEffect(() => {
        const timer = setTimeout(() => {
            if (cancelRef.current) cancelRef.current.focus();
        }, 0);
        return () => clearTimeout(timer);
    }, []);
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(title)}
            id="confirmDialog"
            onRequestClose={onCancel}
        >
            <Box className={styles.body} data-testid="confirm-dialog">
                <p className={styles.text}>
                    <FormattedMessage {...body} />
                </p>
                <div className={styles.buttons}>
                    <button
                        className={styles.secondaryButton}
                        data-testid="confirm-dialog-cancel"
                        ref={cancelRef}
                        type="button"
                        onClick={onCancel}
                    >
                        <FormattedMessage {...cancel} />
                    </button>
                    <button
                        className={styles.primaryButton}
                        data-testid="confirm-dialog-confirm"
                        type="button"
                        onClick={onConfirm}
                    >
                        <FormattedMessage {...confirm} />
                    </button>
                </div>
            </Box>
        </Modal>
    );
};

const messageShape = PropTypes.shape({ id: PropTypes.string.isRequired, defaultMessage: PropTypes.string });

ConfirmDialog.propTypes = {
    body: messageShape.isRequired,
    cancel: messageShape,
    confirm: messageShape.isRequired,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
    title: messageShape.isRequired,
};

export default ConfirmDialog;
