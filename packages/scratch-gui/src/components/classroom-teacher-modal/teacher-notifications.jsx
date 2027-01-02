/**
 * お知らせセンター (notification center, EPIC #1111).
 *
 * クラス管理タイトルバー右上、アバターの左に置く**白一色のベル**ボタン
 * （+ 未読バッジ）。クリックでドロップダウンパネルを開き、見出しごとに**合わせて 5 件**の
 * お知らせを表示。ヘッダーの ⋮ メニューから「すべて既読にする」「お知らせを
 * 開く（全件一覧ページ）」を選べる（件数に関係なく一覧へ行ける・レビュー指摘）。
 * 1 件を押すと、パネルの中で説明が開く。説明の青いボタンで行き先へ移る。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, useIntl, FormattedMessage } from 'react-intl';
import { panelSections } from '../../lib/teacher-notifications.js';
import useDismissMenu from '../classroom-modal/use-dismiss-menu.js';
import TeacherNotificationDetail, { targetShape } from './teacher-notification-detail.jsx';
import TeacherNotificationSections, {
    findNotificationItem,
    notificationShape,
    NotificationsFailed,
    NotificationsLoading,
} from './teacher-notification-sections.jsx';
import styles from './teacher-notifications.css';

const messages = defineMessages({
    buttonLabel: {
        defaultMessage: 'Notifications',
        description: 'Aria label for the notification bell button in the class management title bar',
        id: 'gui.classroom.notifications.buttonLabel',
    },
    menuLabel: {
        defaultMessage: 'Notification menu',
        description: 'Aria label for the three-dot menu in the notification panel',
        id: 'gui.classroom.notifications.menuLabel',
    },
});

// 白一色のベル SVG（絵文字 🔔 は主張が強いのでやめる — レビュー指摘）。
const BellIcon = () => (
    <svg aria-hidden="true" className={styles.bellIcon} viewBox="0 0 24 24" width="20" height="20">
        <path
            d="M12 2.5a5.5 5.5 0 0 0-5.5 5.5v3.2l-1.4 2.8A1 1 0 0 0 6 15.5h12a1 1 0 0 0 .9-1.5L17.5 11.2V8A5.5 5.5 0 0 0 12 2.5Zm0 19a2.6 2.6 0 0 0 2.5-2h-5a2.6 2.6 0 0 0 2.5 2Z"
            fill="currentColor"
        />
    </svg>
);

// パネルヘッダーの ⋮ メニュー（すべて既読にする / お知らせを開く）。
const PanelMenu = ({ disabled, unreadCount, onMarkAllRead, onShowAll }) => {
    const intl = useIntl();
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    const buttonRef = useRef(null);

    // 外側クリックで閉じる。Esc でも閉じ、フォーカスを ⋮ へ戻す（#3484・use-dismiss-menu.js）。
    useDismissMenu(open, setOpen, ref);

    const toggle = useCallback(() => setOpen((o) => !o), []);
    // 項目のボタンは一覧と一緒に消えるので、フォーカスを ⋮ へ移す（BoardMenu と同じ。#3018）。
    const close = useCallback(() => {
        setOpen(false);
        if (buttonRef.current) buttonRef.current.focus();
    }, []);
    const handleMark = useCallback(() => {
        close();
        onMarkAllRead();
    }, [close, onMarkAllRead]);
    const handleOpen = useCallback(() => {
        close();
        onShowAll();
    }, [close, onShowAll]);

    return (
        <div className={styles.notificationsMenu} ref={ref}>
            <button
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label={intl.formatMessage(messages.menuLabel)}
                className={styles.notificationsMenuButton}
                data-testid="classroom-notifications-menu-button"
                ref={buttonRef}
                type="button"
                onClick={toggle}
            >
                {'⋮'}
            </button>
            {open && (
                <div className={styles.notificationsMenuPopup} data-testid="classroom-notifications-menu" role="menu">
                    <button
                        className={styles.notificationsMenuItem}
                        data-testid="classroom-notifications-mark-all-read"
                        disabled={unreadCount === 0}
                        role="menuitem"
                        type="button"
                        onClick={handleMark}
                    >
                        <FormattedMessage
                            defaultMessage="Mark all as read"
                            description="Menu item to mark all notifications read"
                            id="gui.classroom.notifications.markAllRead"
                        />
                    </button>
                    <button
                        className={styles.notificationsMenuItem}
                        data-testid="classroom-notifications-open-all"
                        disabled={disabled}
                        role="menuitem"
                        type="button"
                        onClick={handleOpen}
                    >
                        <FormattedMessage
                            defaultMessage="Open notifications"
                            description="Menu item to open the full notification list page"
                            id="gui.classroom.notifications.openAll"
                        />
                    </button>
                </div>
            )}
        </div>
    );
};

PanelMenu.propTypes = {
    disabled: PropTypes.bool,
    unreadCount: PropTypes.number.isRequired,
    onMarkAllRead: PropTypes.func.isRequired,
    onShowAll: PropTypes.func.isRequired,
};

const TeacherNotifications = ({
    disabled = false,
    failed = false,
    going = false,
    isOpen,
    loading = false,
    notifications,
    opened = null,
    openerRef = null,
    target = null,
    unreadCount,
    onBackToList,
    onClose,
    onGo,
    onMarkAllRead,
    onOpenNotification,
    onShowAll,
    onToggle,
}) => {
    const intl = useIntl();
    // 外側を押すと閉じる（開いたままだと、名前のメニューがパネルの下に隠れる）。Esc はパネルを閉じ、
    // フォーカスをベルへ戻す（#3484）。⋮ のメニューか説明が開いていれば、先にそちらを閉じる。
    // 帯のボタンから開いたときは、そのボタンへ戻す（もう無ければベル）。
    const wrapperRef = useRef(null);
    const bellRef = useRef(null);
    const findPanelOpener = useCallback(() => {
        const opener = openerRef && openerRef.current;
        return opener && opener.isConnected ? opener : bellRef.current;
    }, [openerRef]);
    useDismissMenu(isOpen, onClose, wrapperRef, { opener: findPanelOpener });
    const handleCloseDetail = useCallback(() => {
        onClose();
        const opener = findPanelOpener();
        if (opener) opener.focus();
    }, [onClose, findPanelOpener]);
    // 帯から一覧を開くと、帯のボタンはパネルの下に隠れる。フォーカスを残さず、一覧の見出しへ移す（説明は自分で題へ移す）。
    const headingRef = useRef(null);
    const isListOpen = isOpen && !opened;
    useEffect(() => {
        const opener = openerRef && openerRef.current;
        if (isListOpen && opener && document.activeElement === opener)
            headingRef.current.focus({ preventScroll: true });
    }, [isListOpen, openerRef]);
    const openedId = opened && opened.notificationId;
    // 5 件の外へ出ていれば（取り直して並びが変わった）、⋮ へ戻す。
    const findOpener = useCallback(
        () =>
            findNotificationItem(wrapperRef.current, openedId) ||
            (wrapperRef.current && wrapperRef.current.querySelector('[aria-haspopup]')),
        [openedId],
    );

    return (
        <div className={styles.notificationsWrapper} ref={wrapperRef}>
            <button
                aria-label={intl.formatMessage(messages.buttonLabel)}
                className={styles.titleBarNotifications}
                data-testid="classroom-notifications-button"
                ref={bellRef}
                type="button"
                onClick={onToggle}
            >
                <BellIcon />
                {unreadCount > 0 && (
                    <span className={styles.notificationsBadge} data-testid="classroom-notifications-badge">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>
            {isOpen && (
                <div className={styles.notificationsPanel} data-testid="classroom-notifications-panel">
                    {opened ? (
                        <TeacherNotificationDetail
                            key={opened.notificationId}
                            disabled={disabled}
                            findOpener={findOpener}
                            going={going}
                            notification={opened}
                            target={target}
                            onBack={onBackToList}
                            onClose={handleCloseDetail}
                            onGo={onGo}
                        />
                    ) : (
                        <React.Fragment>
                            <div className={styles.notificationsHeader}>
                                <span
                                    className={styles.notificationsHeading}
                                    data-testid="classroom-notifications-heading"
                                    ref={headingRef}
                                    tabIndex={-1}
                                >
                                    <FormattedMessage
                                        defaultMessage="Notifications"
                                        description="Heading of the notification center panel"
                                        id="gui.classroom.notifications.title"
                                    />
                                </span>
                                <PanelMenu
                                    disabled={disabled}
                                    unreadCount={unreadCount}
                                    onMarkAllRead={onMarkAllRead}
                                    onShowAll={onShowAll}
                                />
                            </div>
                            <div className={styles.notificationsScroll} data-testid="classroom-notifications-scroll">
                                {failed && <NotificationsFailed />}
                                {loading && notifications.length === 0 && <NotificationsLoading />}
                                {!failed && !loading && notifications.length === 0 && (
                                    <div
                                        className={styles.notificationsEmpty}
                                        data-testid="classroom-notifications-empty"
                                    >
                                        <FormattedMessage
                                            defaultMessage="No notifications yet"
                                            description="Shown when the teacher has no notifications"
                                            id="gui.classroom.notifications.empty"
                                        />
                                    </div>
                                )}
                                <TeacherNotificationSections
                                    itemClassName={styles.notificationItem}
                                    sections={panelSections(notifications)}
                                    testIdPrefix="classroom-notification-item-"
                                    onOpenNotification={onOpenNotification}
                                />
                            </div>
                        </React.Fragment>
                    )}
                </div>
            )}
        </div>
    );
};

TeacherNotifications.propTypes = {
    /** What moves to another screen (the blue button, the whole list) cannot be pressed now (#5912). */
    disabled: PropTypes.bool,
    /** お知らせ（の一部）を一度も読めていない。 */
    failed: PropTypes.bool,
    /** 青いボタンを押して、行き先を確かめているあいだ。 */
    going: PropTypes.bool,
    isOpen: PropTypes.bool.isRequired,
    loading: PropTypes.bool,
    notifications: PropTypes.arrayOf(notificationShape).isRequired,
    /** 説明を開いているお知らせ。一覧のときは null。 */
    opened: notificationShape,
    /** パネルを開いた帯のボタン。ベルから開いたときは、中が null。 */
    openerRef: PropTypes.shape({ current: PropTypes.object }),
    target: targetShape,
    unreadCount: PropTypes.number.isRequired,
    onBackToList: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    onGo: PropTypes.func.isRequired,
    onMarkAllRead: PropTypes.func.isRequired,
    onOpenNotification: PropTypes.func.isRequired,
    onShowAll: PropTypes.func.isRequired,
    onToggle: PropTypes.func.isRequired,
};

export default TeacherNotifications;
