/**
 * 「クラスから出る」の文字リンクと、その場の確認（#1794・#3866）。
 * おかえりなさいと、今日の課題のカードが出る画面（クラスのストリーム）で同じものを使う。
 * 確認は主ボタンと導線の行を置きかえて出す（docs/classroom/ui-ux.md の「生徒の画面の決まり」）。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import StudentMainButton from './student-main-button.jsx';
import partStyles from './student-screen-parts.css';
import StudentTextLink from './student-text-link.jsx';

const messages = defineMessages({
    leaveQuestion: {
        defaultMessage: 'Leave the class? The projects you submitted stay.',
        description: 'Welcome back screen and class stream: confirm before leaving the class',
        id: 'gui.classroom.studentStatus.leaveQuestion',
    },
    leaveConfirm: {
        defaultMessage: 'Leave',
        description: 'Welcome back screen and class stream: confirm button that leaves the class',
        id: 'gui.classroom.studentStatus.leaveConfirm',
    },
    leaveCancel: {
        defaultMessage: 'Cancel',
        description: 'Welcome back screen and class stream: small link that keeps the student in the class',
        id: 'gui.classroom.studentStatus.leaveCancel',
    },
});

/**
 * 「クラスから出る」の確認の状態。確認を閉じたあと（［やめる］・Esc）は、フォーカスを「クラスから出る」へ戻す
 * （確認のあいだはリンクが消えているため）。`leaveRef` は「クラスから出る」を囲む要素に付ける。
 * @returns {{confirmingLeave: boolean, leaveRef: object, askLeave: Function, cancelLeave: Function,
 *   closeLeave: Function}} the state and the handlers
 */
const useLeaveConfirm = () => {
    const [confirmingLeave, setConfirmingLeave] = useState(false);
    const [refocusLeave, setRefocusLeave] = useState(false);
    const leaveRef = useRef(null);
    const askLeave = useCallback(() => setConfirmingLeave(true), []);
    const cancelLeave = useCallback(() => {
        setConfirmingLeave(false);
        setRefocusLeave(true);
    }, []);
    // Closes without moving the focus (the screen changed).
    const closeLeave = useCallback(() => setConfirmingLeave(false), []);
    useEffect(() => {
        if (!refocusLeave || confirmingLeave) return;
        setRefocusLeave(false);
        leaveRef.current?.querySelector('[data-testid="classroom-leave"]')?.focus();
    }, [refocusLeave, confirmingLeave]);
    return { confirmingLeave, leaveRef, askLeave, cancelLeave, closeLeave };
};

/**
 * 文字リンク「クラスから出る」。導線の行の右端に置く（押しまちがえないよう、ほかのリンクから離す）。
 * @param {object} props - component props
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {Function} props.onClick - 確認を開く
 * @returns {React.ReactElement} the link
 */
const StudentLeaveLink = ({ isLoading = false, onClick }) => (
    <StudentTextLink dataTestId="classroom-leave" disabled={isLoading} onClick={onClick}>
        <FormattedMessage
            defaultMessage="Leave the class"
            description="Small link on the welcome back screen and the class stream; asks before leaving"
            id="gui.classroom.studentStatus.leave"
        />
    </StudentTextLink>
);

StudentLeaveLink.propTypes = {
    isLoading: PropTypes.bool,
    onClick: PropTypes.func.isRequired,
};

/**
 * 「クラスから出る」の確認。確認の間は「出る」がこの画面のただ 1 つの主ボタン。
 * 開いたら「出る」にフォーカスを移す（押したリンクが消えてフォーカスが迷子にならないように）。
 * Esc は確認だけを閉じる（モーダルごと閉じない）。
 * @param {object} props - component props
 * @param {boolean} props.isLoading - 読み込み中
 * @param {Function} props.onCancel - 「やめる」・Esc
 * @param {Function} props.onConfirm - 「出る」
 * @returns {React.ReactElement} the confirm
 */
const StudentLeaveConfirm = ({ isLoading = false, onCancel, onConfirm }) => {
    const intl = useIntl();
    const questionId = useId();
    const ref = useRef(null);
    useEffect(() => {
        ref.current?.querySelector('[data-testid="classroom-leave-confirm"]')?.focus();
    }, []);
    const handleKeyDown = useCallback(
        (e) => {
            if (e.key !== 'Escape') return;
            // react-modal closes the whole modal on Esc from its content's onKeyDown.
            e.stopPropagation();
            onCancel();
        },
        [onCancel],
    );
    return (
        <div
            aria-labelledby={questionId}
            className={partStyles.welcomeLeaveDialog}
            data-testid="classroom-leave-dialog"
            ref={ref}
            role="alertdialog"
            onKeyDown={handleKeyDown}
        >
            <div className={partStyles.welcomeLeaveQuestion} id={questionId}>
                {intl.formatMessage(messages.leaveQuestion)}
            </div>
            <StudentMainButton dataTestId="classroom-leave-confirm" disabled={isLoading} onClick={onConfirm}>
                {intl.formatMessage(messages.leaveConfirm)}
            </StudentMainButton>
            <div className={partStyles.welcomeLinks}>
                <StudentTextLink onTint dataTestId="classroom-leave-cancel" disabled={isLoading} onClick={onCancel}>
                    {intl.formatMessage(messages.leaveCancel)}
                </StudentTextLink>
            </div>
        </div>
    );
};

StudentLeaveConfirm.propTypes = {
    isLoading: PropTypes.bool,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
};

export { StudentLeaveConfirm, StudentLeaveLink, useLeaveConfirm };
