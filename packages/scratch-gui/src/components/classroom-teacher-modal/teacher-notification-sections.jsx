/**
 * お知らせの一覧を見出し（大事なお知らせ・新しいこと・あなたへ）ごとに出す。ベルのパネルと全件のページで使う。
 */
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { sectionMessages } from './teacher-notification-messages.js';
import styles from './teacher-notifications.css';

const validDate = (iso) => {
    const date = new Date(iso);
    return !iso || isNaN(date.getTime()) ? null : date;
};

// ローカルタイムで表示する（ISO の slice だと UTC のまま出て日本では 9 時間ずれる）。
const formatDay = (iso) => {
    const date = validDate(iso);
    return date ? date.toLocaleDateString() : '';
};

// 全員へのお知らせは、出す期間を日で決めるので、日だけを出す。
const formatPosted = (notification) => {
    if (notification.broadcast) return formatDay(notification.postedAt);
    const date = validDate(notification.postedAt);
    return date ? date.toLocaleString() : '';
};

/**
 * 一覧の中の、あるお知らせのボタン。説明から戻ったときのフォーカスに使う。
 * @param {?Element} root - 一覧を含む要素
 * @param {string} notificationId - お知らせ
 * @returns {?Element} ボタン（一覧に無ければ null）
 */
const findNotificationItem = (root, notificationId) =>
    (root &&
        Array.from(root.querySelectorAll('[data-notification-id]')).find(
            (item) => item.getAttribute('data-notification-id') === notificationId,
        )) ||
    null;

const NotificationItem = ({ className, notification, testIdPrefix, onOpenNotification }) => {
    const handleClick = useCallback(() => onOpenNotification(notification), [onOpenNotification, notification]);
    return (
        <li>
            <button
                className={className}
                data-notification-id={notification.notificationId}
                data-testid={`${testIdPrefix}${notification.notificationId}`}
                type="button"
                onClick={handleClick}
            >
                <span className={styles.notificationTitle}>
                    {!notification.readAt && (
                        <span
                            className={styles.notificationUnreadDot}
                            data-testid="classroom-notification-unread-dot"
                        />
                    )}
                    {notification.title}
                </span>
                {notification.body ? <span className={styles.notificationBody}>{notification.body}</span> : null}
                <span className={styles.notificationDate}>{formatPosted(notification)}</span>
            </button>
        </li>
    );
};

const notificationShape = PropTypes.shape({
    notificationId: PropTypes.string.isRequired,
    category: PropTypes.string,
    broadcast: PropTypes.bool,
    type: PropTypes.string,
    title: PropTypes.string,
    body: PropTypes.string,
    readAt: PropTypes.string,
    postedAt: PropTypes.string,
});

NotificationItem.propTypes = {
    className: PropTypes.string,
    notification: notificationShape.isRequired,
    testIdPrefix: PropTypes.string.isRequired,
    onOpenNotification: PropTypes.func.isRequired,
};

const TeacherNotificationSections = ({ itemClassName, sections, testIdPrefix, onOpenNotification }) =>
    sections.map(({ category, items }) => (
        <section key={category}>
            <h3 className={styles.sectionHeading} data-testid={`classroom-notifications-section-${category}`}>
                <FormattedMessage {...sectionMessages[category]} />
            </h3>
            <ul className={styles.notificationsList}>
                {items.map((notification) => (
                    <NotificationItem
                        key={notification.notificationId}
                        className={itemClassName}
                        notification={notification}
                        testIdPrefix={testIdPrefix}
                        onOpenNotification={onOpenNotification}
                    />
                ))}
            </ul>
        </section>
    ));

TeacherNotificationSections.propTypes = {
    itemClassName: PropTypes.string,
    sections: PropTypes.arrayOf(
        PropTypes.shape({
            category: PropTypes.string.isRequired,
            items: PropTypes.arrayOf(notificationShape).isRequired,
        }),
    ).isRequired,
    testIdPrefix: PropTypes.string.isRequired,
    onOpenNotification: PropTypes.func.isRequired,
};

/** 一度も読めていない分があるとき。読めた分の上に出す。 */
const NotificationsFailed = () => (
    <p className={styles.notificationsFailed} data-testid="classroom-notifications-failed" role="status">
        <FormattedMessage
            defaultMessage="The notifications could not be read"
            description="Shown in the notification center when the notifications (or a part of them) could not be read"
            id="gui.classroom.notifications.failed"
        />
    </p>
);

/** はじめての読み込み中。「ありません」と言わないため。 */
const NotificationsLoading = () => (
    <p className={styles.notificationsEmpty} data-testid="classroom-notifications-loading" role="status">
        <FormattedMessage
            defaultMessage="Loading..."
            description="Loading indicator in classroom modal"
            id="gui.classroom.loading"
        />
    </p>
);

export { findNotificationItem, formatDay, notificationShape, NotificationsFailed, NotificationsLoading };
export default TeacherNotificationSections;
