/**
 * お知らせ 1 件の説明。中身を読んでから、青いボタンで行き先へ移る。行き先が無ければ、ボタンの代わりに理由を出す。
 * ベルのパネルの中と、全件のページの中で使う。スクロールするのは本文だけで、戻る・青いボタンはいつも見える。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import classroomStyles from '../classroom-modal/classroom-modal.css';
import useEscapeLayer from '../classroom-modal/use-escape-layer.js';
import { goMessages, reasonMessages, sectionMessages } from './teacher-notification-messages.js';
import { formatDay, notificationShape } from './teacher-notification-sections.jsx';
import styles from './teacher-notifications.css';

const messages = defineMessages({
    close: {
        defaultMessage: 'Close notifications',
        description: 'Aria label of the ✕ of the notification panel, while one notification is shown',
        id: 'gui.classroom.notifications.close',
    },
});

const ShareSteps = () => (
    <div className={styles.detailSteps} data-testid="classroom-notification-share-steps">
        <p className={styles.detailStepsTitle}>
            <FormattedMessage
                defaultMessage="What you do to share"
                description="Heading of the steps to share an assignment, in the notification that suggests it"
                id="gui.classroom.notifications.shareSteps.title"
            />
        </p>
        <ol>
            <li>
                <FormattedMessage
                    defaultMessage="Check that no student names or the like are in it"
                    description="Step 1 to share an assignment in みんなの課題"
                    id="gui.classroom.notifications.shareSteps.check"
                />
            </li>
            <li>
                <FormattedMessage
                    defaultMessage="Agree that other teachers may use it freely (CC BY 4.0)"
                    description="Step 2 to share an assignment in みんなの課題"
                    id="gui.classroom.notifications.shareSteps.agree"
                />
            </li>
            <li>
                <FormattedMessage
                    defaultMessage="Press “{button}”"
                    description="Step 3 to share an assignment in みんなの課題. {button} is the label of its button"
                    id="gui.classroom.notifications.shareSteps.press"
                    values={{
                        button: (
                            <FormattedMessage
                                defaultMessage="Share"
                                description="Submit button that creates the share"
                                id="gui.classroom.shared.submit"
                            />
                        ),
                    }}
                />
            </li>
        </ol>
    </div>
);

const DetailFooter = ({ disabled, going, target, onGo }) => {
    if (target.state === 'checking') {
        return (
            <p className={styles.detailChecking} data-testid="classroom-notification-checking" role="status">
                <FormattedMessage
                    defaultMessage="Loading..."
                    description="Loading indicator in classroom modal"
                    id="gui.classroom.loading"
                />
            </p>
        );
    }
    if (reasonMessages[target.state]) {
        return (
            <p className={styles.detailReason} data-testid="classroom-notification-reason" role="status">
                <FormattedMessage {...reasonMessages[target.state]} />
            </p>
        );
    }
    const label = <FormattedMessage {...goMessages[target.kind]} />;
    if (target.kind === 'guide') {
        return (
            <a
                className={classroomStyles.primaryButton}
                data-testid="classroom-notification-go"
                href={target.href}
                rel="noopener noreferrer"
                target="_blank"
            >
                {label}
            </a>
        );
    }
    // 確かめているあいだは disabled にしない: フォーカスが外れ、［キャンセル］のあとに戻す所が無くなる。
    return (
        <button
            aria-busy={going}
            className={classroomStyles.primaryButton}
            data-testid="classroom-notification-go"
            disabled={disabled}
            type="button"
            onClick={onGo}
        >
            {label}
        </button>
    );
};

const targetShape = PropTypes.shape({
    kind: PropTypes.oneOf(Object.keys(goMessages)).isRequired,
    state: PropTypes.string.isRequired,
    href: PropTypes.string,
});

DetailFooter.propTypes = {
    disabled: PropTypes.bool,
    going: PropTypes.bool,
    target: targetShape.isRequired,
    onGo: PropTypes.func.isRequired,
};

const TeacherNotificationDetail = ({
    disabled = false,
    findOpener,
    going = false,
    notification,
    target,
    onBack,
    onClose,
    onGo,
}) => {
    const intl = useIntl();
    const titleRef = useRef(null);
    const { notificationId } = notification;
    useEffect(() => {
        if (titleRef.current) titleRef.current.focus({ preventScroll: true });
    }, [notificationId]);
    // 押したボタンが理由に変わると、フォーカスの行き場が無くなる。パネルの後ろへ落とさず、題へ戻す。
    const isGone = !!target && !!reasonMessages[target.state];
    useEffect(() => {
        if (isGone && titleRef.current && document.activeElement === document.body) {
            titleRef.current.focus({ preventScroll: true });
        }
    }, [isGone]);
    // Esc も「← お知らせの一覧」も、押した項目へフォーカスを戻す。
    const handleBack = useEscapeLayer(true, onBack, { opener: findOpener });
    const handleGo = useCallback(() => onGo(notification), [onGo, notification]);
    const canShare = target && target.kind === 'share' && !isGone;

    return (
        <div className={styles.detail} data-testid="classroom-notification-detail">
            <div className={styles.detailHeader}>
                <button
                    className={styles.detailBack}
                    data-testid="classroom-notification-back"
                    type="button"
                    onClick={handleBack}
                >
                    <FormattedMessage
                        defaultMessage="← All notifications"
                        description="Button from one notification back to the list of notifications"
                        id="gui.classroom.notifications.backToList"
                    />
                </button>
                {onClose && (
                    <button
                        aria-label={intl.formatMessage(messages.close)}
                        className={styles.detailClose}
                        data-testid="classroom-notification-close"
                        type="button"
                        onClick={onClose}
                    >
                        <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
                            <path
                                d="M6 6l12 12M18 6L6 18"
                                stroke="currentColor"
                                strokeLinecap="round"
                                strokeWidth="2.2"
                            />
                        </svg>
                    </button>
                )}
            </div>
            {/* 長い本文は、キーボードでもスクロールできるように、ここで止まる。 */}
            <div className={styles.detailScroll} data-testid="classroom-notification-detail-body" tabIndex={0}>
                <div className={styles.detailMeta}>
                    <span className={styles.detailCategory}>
                        <FormattedMessage {...sectionMessages[notification.category]} />
                    </span>
                    <span>{formatDay(notification.postedAt)}</span>
                </div>
                <h2 className={styles.detailTitle} ref={titleRef} tabIndex={-1}>
                    {notification.title}
                </h2>
                {notification.body ? <p className={styles.detailBody}>{notification.body}</p> : null}
                {canShare && <ShareSteps />}
            </div>
            {target && (
                <div className={styles.detailFooter}>
                    <DetailFooter disabled={disabled} going={going} target={target} onGo={handleGo} />
                </div>
            )}
        </div>
    );
};

TeacherNotificationDetail.propTypes = {
    /** ほかの画面へ移るボタンを、いまは押せない (#5912)。 */
    disabled: PropTypes.bool,
    /** 一覧に戻ったときに、フォーカスを戻す項目を探す。 */
    findOpener: PropTypes.func,
    going: PropTypes.bool,
    notification: notificationShape.isRequired,
    /** 行き先と、移れるか（use-notification-target.js）。行き先の無いお知らせは null。 */
    target: targetShape,
    onBack: PropTypes.func.isRequired,
    /** パネルの ✕。全件のページでは出さない。 */
    onClose: PropTypes.func,
    onGo: PropTypes.func.isRequired,
};

export { targetShape };
export default TeacherNotificationDetail;
