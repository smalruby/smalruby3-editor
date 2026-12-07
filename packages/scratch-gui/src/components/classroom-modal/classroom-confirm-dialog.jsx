/**
 * クラス管理の確認のダイアログ（#3000）。画面を離れる・取り消せない・外のサイトへ出るときに使う
 * （フォームの中で押したボタンのすぐ近くで聞くときは、オレンジの枠 `.confirm-note`）。
 * 使い分けは docs/design-system/components/confirm.md の「クラス管理の確認」。
 *
 * Google Classroom の確認と同じ組み立て:
 * - 画面の中央に出し、後ろを灰色でおおう（`$color-dialog-backdrop`）。
 * - 上に問い（「〜しますか？」）、下に何が起きるかの説明（children）、右下に［キャンセル］と決める方。
 * - 決める方は主ボタン。取り消せない削除は赤（`confirmVariant="danger"`・R4）。
 * - 決める方にはじめからフォーカス。Esc と［キャンセル］で閉じる（Esc は後ろのモーダルへ届けない）。
 *   閉じたら、開いたボタンへフォーカスを戻す。
 * - `confirmHref` を渡すと、決める方は新しいタブで開くリンクになり、外部リンクのアイコンが付く。
 * - 説明のかわりに入力欄を置いてよい（通報の理由・#3009）。そのときは `focusConfirm={false}` にして
 *   入力欄に `autoFocus` を付け、入力が足りないあいだは `confirmDisabled` で決める方を押せなくする。
 *   IME の変換中の Esc は変換を終えるだけで、ダイアログを閉じない。
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useEffect, useId, useRef, useState } from 'react';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import { BUTTON_VARIANT_STYLE_KEYS } from './classroom-button.jsx';
import styles from './classroom-modal.css';

/**
 * The confirmation dialog of the classroom screens.
 * @param {object} props - component props
 * @param {React.ReactNode} props.cancelLabel - label of［キャンセル］
 * @param {string} props.cancelTestId - data-testid of［キャンセル］
 * @param {React.ReactNode} props.children - what will happen (under the question)
 * @param {boolean} props.confirmDisabled - whether the deciding button cannot be pressed yet (e.g. a required field is empty)
 * @param {?string} props.confirmHref - when set, the deciding button opens this URL in a new tab
 * @param {React.ReactNode} props.confirmLabel - label of the deciding button
 * @param {string} props.confirmTestId - data-testid of the deciding button
 * @param {string} props.confirmVariant - primary, or danger for a removal that cannot be undone
 * @param {boolean} props.focusConfirm - whether the deciding button takes the focus at first (false: a field in children does)
 * @param {boolean} props.isLoading - whether a request is in flight (both buttons wait)
 * @param {string} props.testId - data-testid of the dialog
 * @param {React.ReactNode} props.title - the question
 * @param {Function} props.onCancel - closes the dialog
 * @param {Function} props.onConfirm - runs the action (with confirmHref: after the tab opened)
 * @returns {React.ReactElement} the dialog
 */
const ClassroomConfirmDialog = ({
    cancelLabel,
    cancelTestId,
    children,
    confirmDisabled = false,
    confirmHref,
    confirmLabel,
    confirmTestId,
    confirmVariant = 'primary',
    focusConfirm = true,
    isLoading = false,
    testId,
    title,
    onCancel,
    onConfirm,
}) => {
    const titleId = useId();
    // React's autoFocus skips links, so the deciding button (a link with confirmHref) is focused here.
    // When the dialog closes, the focus goes back to what opened it (when that is still on the page).
    // The opener is read while rendering, before a field in children takes the focus with autoFocus.
    const confirmRef = useRef(null);
    const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
    useEffect(() => {
        if (focusConfirm && confirmRef.current) confirmRef.current.focus();
        return () => {
            if (opener && opener !== document.body && opener.isConnected && typeof opener.focus === 'function') {
                opener.focus();
            }
        };
        // Only on open and close: the focus is not moved again while the dialog is shown.
    }, []);
    // Escape closes only this dialog, wherever the focus is (also after a click on the backdrop):
    // caught on document in the capture phase and stopped, so the classroom modal behind never
    // sees it (the same way as teacher-projection-view.jsx).
    useEffect(() => {
        const handleKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopImmediatePropagation();
            e.stopPropagation();
            // Escape during an IME conversion only ends the conversion (the reason field of the report):
            // still stopped above so it never reaches the modal behind, but it does not close the dialog.
            if (e.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            if (!isLoading) onCancel();
        };
        document.addEventListener('keydown', handleKey, true);
        return () => document.removeEventListener('keydown', handleKey, true);
    }, [isLoading, onCancel]);
    const confirmClassName = styles[BUTTON_VARIANT_STYLE_KEYS[confirmVariant]];
    return (
        <div className={styles.confirmDialogBackdrop}>
            <div
                aria-labelledby={titleId}
                aria-modal="true"
                className={styles.confirmDialog}
                data-testid={testId}
                role="dialog"
            >
                <h3 className={styles.confirmDialogTitle} id={titleId}>
                    {title}
                </h3>
                <div className={styles.confirmDialogBody}>{children}</div>
                <div className={styles.confirmDialogButtons}>
                    <button
                        className={styles.secondaryButton}
                        data-testid={cancelTestId}
                        disabled={isLoading}
                        type="button"
                        onClick={onCancel}
                    >
                        {cancelLabel}
                    </button>
                    {confirmHref ? (
                        <a
                            ref={confirmRef}
                            className={classNames(confirmClassName, styles.confirmDialogLink)}
                            data-testid={confirmTestId}
                            href={confirmHref}
                            rel="noopener noreferrer"
                            target="_blank"
                            onClick={onConfirm}
                        >
                            {confirmLabel}
                            <ExternalLinkIcon />
                        </a>
                    ) : (
                        <button
                            ref={confirmRef}
                            className={confirmClassName}
                            data-testid={confirmTestId}
                            disabled={isLoading || confirmDisabled}
                            type="button"
                            onClick={onConfirm}
                        >
                            {confirmLabel}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

ClassroomConfirmDialog.propTypes = {
    cancelLabel: PropTypes.node.isRequired,
    cancelTestId: PropTypes.string,
    children: PropTypes.node,
    confirmDisabled: PropTypes.bool,
    confirmHref: PropTypes.string,
    confirmLabel: PropTypes.node.isRequired,
    confirmTestId: PropTypes.string,
    confirmVariant: PropTypes.oneOf(['primary', 'danger']),
    focusConfirm: PropTypes.bool,
    isLoading: PropTypes.bool,
    testId: PropTypes.string,
    title: PropTypes.node.isRequired,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
};

export default ClassroomConfirmDialog;
