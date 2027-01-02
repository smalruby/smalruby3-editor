/**
 * 大事なお知らせの帯。クラス管理のどの画面でも、紫のヘッダーのすぐ下（classroom-teacher-band）に出す。
 * 出すのは、まだ閉じていないものの新しい 1 件と、残りの数。× はその 1 件だけを閉じる。くわしくを読んでも帯は残る。
 */
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { bannerNotifications } from '../../lib/teacher-notifications.js';
import { sectionMessages } from './teacher-notification-messages.js';
import { notificationShape } from './teacher-notification-sections.jsx';
import styles from './teacher-notifications.css';

const messages = defineMessages({
    close: {
        defaultMessage: 'Close “{title}”',
        description: 'Aria label of the ✕ of the band with an important notice in class management',
        id: 'gui.classroom.notifications.band.close',
    },
});

const TeacherImportantBand = ({ notifications, onDismiss, onOpenDetail, onOpenList }) => {
    const intl = useIntl();
    const { notification, others } = bannerNotifications(notifications);
    const handleDetail = useCallback(
        (event) => onOpenDetail(notification, event.currentTarget),
        [notification, onOpenDetail],
    );
    const handleMore = useCallback((event) => onOpenList(event.currentTarget), [onOpenList]);
    const handleClose = useCallback(
        (event) => {
            // ダブルクリックの 2 回目は、入れかわって出た次の 1 件に当たる。読まずに閉じないように受けない。
            if (event.detail > 1) return;
            onDismiss(notification.notificationId);
        },
        [notification, onDismiss],
    );
    if (!notification) return null;
    const label = intl.formatMessage(sectionMessages.important);
    return (
        <section aria-label={label} className={styles.importantBand} data-testid="classroom-important-band">
            <span className={styles.importantBandLabel}>{label}</span>
            <span
                className={styles.importantBandTitle}
                data-testid="classroom-important-band-title"
                title={notification.title}
            >
                {notification.title}
            </span>
            {others > 0 && (
                <button
                    className={styles.importantBandLink}
                    data-testid="classroom-important-band-more"
                    type="button"
                    onClick={handleMore}
                >
                    <FormattedMessage
                        defaultMessage="{count} more"
                        description="Button in the band with an important notice: opens the list; {count} is how many more there are"
                        id="gui.classroom.notifications.band.more"
                        values={{ count: others }}
                    />
                </button>
            )}
            <button
                className={styles.importantBandLink}
                data-testid="classroom-important-band-detail"
                type="button"
                onClick={handleDetail}
            >
                <FormattedMessage
                    defaultMessage="Details"
                    description="Button in the band with an important notice: shows its text"
                    id="gui.classroom.notifications.band.detail"
                />
            </button>
            <button
                aria-label={intl.formatMessage(messages.close, { title: notification.title })}
                className={styles.importantBandClose}
                data-testid="classroom-important-band-close"
                type="button"
                onClick={handleClose}
            >
                <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
                    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.2" />
                </svg>
            </button>
        </section>
    );
};

TeacherImportantBand.propTypes = {
    notifications: PropTypes.arrayOf(notificationShape).isRequired,
    onDismiss: PropTypes.func.isRequired,
    /** 出ている 1 件と、押したボタン（閉じたあとのフォーカスを戻す）。 */
    onOpenDetail: PropTypes.func.isRequired,
    onOpenList: PropTypes.func.isRequired,
};

export default TeacherImportantBand;
