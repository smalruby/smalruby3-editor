/**
 * お知らせ全件一覧ページ（#1111 レビュー）。
 *
 * ベルのパネルは 5 件だけを見せ、⋮ の「お知らせを開く」でこのページへ。
 * 取得済みのお知らせを、見出しの順に並べてから **10 件ずつページに分けて**表示する。
 * 1 件を押すと、このページの中で説明が開き、戻ると同じページに戻る。
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useRef } from 'react';
import { FormattedMessage } from 'react-intl';
import { notificationPage } from '../../lib/teacher-notifications.js';
import TeacherNotificationDetail, { targetShape } from './teacher-notification-detail.jsx';
import TeacherNotificationSections, {
    findNotificationItem,
    notificationShape,
    NotificationsFailed,
    NotificationsLoading,
} from './teacher-notification-sections.jsx';
import styles from './teacher-notifications.css';

const TeacherNotificationsList = ({
    disabled = false,
    failed = false,
    going = false,
    loading = false,
    notifications,
    opened = null,
    page,
    target = null,
    onBack,
    onBackToList,
    onGo,
    onOpenNotification,
    onPageChange,
}) => {
    const rootRef = useRef(null);
    const { page: shownPage, totalPages, sections } = notificationPage(notifications, page);
    const handlePrev = useCallback(() => onPageChange(shownPage - 1), [onPageChange, shownPage]);
    const handleNext = useCallback(() => onPageChange(shownPage + 1), [onPageChange, shownPage]);
    const openedId = opened && opened.notificationId;
    const findOpener = useCallback(() => findNotificationItem(rootRef.current, openedId), [openedId]);

    if (opened) {
        return (
            <div
                className={classNames(styles.notificationsPage, styles.notificationsPageDetail)}
                data-testid="classroom-notifications-page"
                ref={rootRef}
            >
                <TeacherNotificationDetail
                    key={opened.notificationId}
                    disabled={disabled}
                    findOpener={findOpener}
                    going={going}
                    notification={opened}
                    target={target}
                    onBack={onBackToList}
                    onGo={onGo}
                />
            </div>
        );
    }

    return (
        <div className={styles.notificationsPage} data-testid="classroom-notifications-page" ref={rootRef}>
            <h2 className={styles.notificationsPageTitle}>
                <FormattedMessage
                    defaultMessage="Notifications"
                    description="Heading of the full notification list page"
                    id="gui.classroom.notifications.title"
                />
            </h2>
            {failed && <NotificationsFailed />}
            {loading && notifications.length === 0 && <NotificationsLoading />}
            {!failed && !loading && notifications.length === 0 && (
                <p className={styles.notificationsEmpty} data-testid="classroom-notifications-page-empty">
                    <FormattedMessage
                        defaultMessage="No notifications yet"
                        description="Shown when the teacher has no notifications"
                        id="gui.classroom.notifications.empty"
                    />
                </p>
            )}
            {notifications.length > 0 && (
                <React.Fragment>
                    <div className={styles.notificationsPageList} data-testid="classroom-notifications-page-list">
                        <TeacherNotificationSections
                            itemClassName={styles.notificationPageItem}
                            sections={sections}
                            testIdPrefix="classroom-notification-page-item-"
                            onOpenNotification={onOpenNotification}
                        />
                    </div>
                    <div className={styles.notificationsPager} data-testid="classroom-notifications-pager">
                        <button
                            data-testid="classroom-notifications-prev"
                            disabled={shownPage === 0}
                            type="button"
                            onClick={handlePrev}
                        >
                            {'←'}
                        </button>
                        <span className={styles.notificationsPagerLabel}>
                            <FormattedMessage
                                defaultMessage="{current} / {total}"
                                description="Notification list page indicator"
                                id="gui.classroom.notifications.pageIndicator"
                                values={{ current: shownPage + 1, total: totalPages }}
                            />
                        </span>
                        <button
                            data-testid="classroom-notifications-next"
                            disabled={shownPage >= totalPages - 1}
                            type="button"
                            onClick={handleNext}
                        >
                            {'→'}
                        </button>
                    </div>
                </React.Fragment>
            )}
            {/* キャンセルが不適切な画面なので、左下に戻るボタンを置く（ポリシー・
                #1111 レビュー）。パンくずの「クラス管理」と同じくトップへ戻る。 */}
            {onBack ? (
                <div className={styles.notificationsPageFooter}>
                    <button
                        className={styles.notificationsBackButton}
                        data-testid="classroom-notifications-back"
                        type="button"
                        onClick={onBack}
                    >
                        <FormattedMessage
                            defaultMessage="Back"
                            description="Bottom-left back button on the notification list page"
                            id="gui.classroom.notifications.back"
                        />
                    </button>
                </div>
            ) : null}
        </div>
    );
};

TeacherNotificationsList.propTypes = {
    /** ほかの画面へ移るボタンを、いまは押せない (#5912)。 */
    disabled: PropTypes.bool,
    failed: PropTypes.bool,
    going: PropTypes.bool,
    loading: PropTypes.bool,
    notifications: PropTypes.arrayOf(notificationShape).isRequired,
    /** 説明を開いているお知らせ。一覧のときは null。 */
    opened: notificationShape,
    /** 見ているページ（0 から）。説明から戻っても同じページになるよう、外で持つ。 */
    page: PropTypes.number.isRequired,
    target: targetShape,
    onBack: PropTypes.func,
    onBackToList: PropTypes.func.isRequired,
    onGo: PropTypes.func.isRequired,
    onOpenNotification: PropTypes.func.isRequired,
    onPageChange: PropTypes.func.isRequired,
};

export default TeacherNotificationsList;
