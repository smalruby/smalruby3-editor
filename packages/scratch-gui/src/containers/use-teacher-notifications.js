/**
 * ベルのお知らせ（お知らせセンター）の画面の状態。パネルの開け閉め・説明・全件のページ。
 *
 * 取得と既読は、先生メニューの「!」と同じ置き場（lib/teacher-notifications-store.js）を使う。取りに行くのは、
 * ログインしたとき・クラス管理を出したとき・ベルを開いたとき・全件のページを開いたとき（1 分以内は前の結果）。
 * 一覧を開くだけでは既読にしない。説明を開いた 1 件だけが既読になる。
 * 大事なお知らせの帯（teacher-important-band.jsx）も、同じパネルを開く。
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
    dismissNotification,
    getTeacherNotifications,
    markNotificationsAsRead,
    refreshTeacherNotifications,
    subscribeTeacherNotifications,
} from '../lib/teacher-notifications-store.js';

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token (null before login)
 * @param {Function} params.handleTeacher401 - 401 handler from auth hook
 * @param {boolean} [params.visible] - whether class management is shown
 * @param {string} [params.place] - which screen is shown; it changes when the teacher goes to another one
 * @returns {object} notification state and handlers
 */
const useTeacherNotifications = ({ idToken, handleTeacher401, visible = true, place = '' }) => {
    const { notifications, unreadCount, loading, failed } = useSyncExternalStore(
        subscribeTeacherNotifications,
        getTeacherNotifications,
    );
    const [isOpen, setIsOpen] = useState(false);
    // 説明を開いたお知らせの写し。読んでいるあいだに取り消されても、本文が消えないように id では持たない。
    const [opened, setOpened] = useState(null);
    const [pageOpened, setPageOpened] = useState(null);
    const [page, setPage] = useState(0);
    // 「変更を破棄しますか？」のために閉じた説明。次にベルを押したとき、1 回だけここから開く。
    const resumeRef = useRef(null);
    // パネルを開いた帯のボタン。閉じたあとのフォーカスを戻す。ベルから開いたときは null。
    const openerRef = useRef(null);

    const refresh = useCallback(async () => {
        if (!idToken) return;
        const err = await refreshTeacherNotifications(idToken);
        // お知らせは補助機能: 読めなくてもクラス管理には影響させない。401 だけログインし直しにつなぐ。
        if (err && err.status === 401) await handleTeacher401();
    }, [idToken, handleTeacher401]);

    useEffect(() => {
        if (visible) refresh();
    }, [visible, refresh]);

    useEffect(() => {
        resumeRef.current = null;
    }, [place]);

    /** `resume`: 確認を出すために閉じる。次にベルを押すと、同じ説明から開く。 */
    const handleCloseNotifications = useCallback(
        (options) => {
            if (options && options.resume) resumeRef.current = opened;
            setIsOpen(false);
            setOpened(null);
        },
        [opened],
    );

    const handleToggleNotifications = useCallback(() => {
        if (isOpen) {
            handleCloseNotifications();
            return;
        }
        openerRef.current = null;
        setOpened(resumeRef.current);
        resumeRef.current = null;
        setIsOpen(true);
        refresh();
    }, [isOpen, handleCloseNotifications, refresh]);

    const handleOpenNotification = useCallback(
        (notification) => {
            setOpened(notification);
            markNotificationsAsRead(idToken, [notification.notificationId]);
        },
        [idToken],
    );
    const handleBackToList = useCallback(() => setOpened(null), []);

    /** 帯から開く: ［くわしく］は出ている 1 件の説明、「ほか N 件」は一覧。開いていても閉じない。 */
    const handleOpenFromBand = useCallback(
        (opener, notification = null) => {
            openerRef.current = opener;
            resumeRef.current = null;
            setIsOpen(true);
            if (notification) {
                handleOpenNotification(notification);
            } else {
                setOpened(null);
                refresh();
            }
        },
        [handleOpenNotification, refresh],
    );
    const handleDismiss = useCallback((notificationId) => dismissNotification(idToken, notificationId), [idToken]);

    const handleOpenPage = useCallback(() => {
        setPage(0);
        setPageOpened(null);
        refresh();
    }, [refresh]);
    const handleOpenOnPage = useCallback(
        (notification) => {
            setPageOpened(notification);
            markNotificationsAsRead(idToken, [notification.notificationId]);
        },
        [idToken],
    );
    const handleBackToPage = useCallback(() => setPageOpened(null), []);

    // 受け取っている分だけを送る。まだ見ていないものは既読にしない。
    const handleMarkAllRead = useCallback(
        () =>
            markNotificationsAsRead(
                idToken,
                notifications.map((n) => n.notificationId),
            ),
        [idToken, notifications],
    );

    /** 前の先生が開いていたものを忘れる。お知らせそのものは、ログインの終わりに置き場が消す。 */
    const resetNotifications = useCallback(() => {
        resumeRef.current = null;
        setIsOpen(false);
        setOpened(null);
        setPageOpened(null);
        setPage(0);
    }, []);

    return {
        notifications,
        unreadCount,
        loading,
        failed,
        isOpen,
        opened,
        page,
        pageOpened,
        openerRef,
        handleToggleNotifications,
        handleCloseNotifications,
        handleOpenNotification,
        handleBackToList,
        handleOpenFromBand,
        handleDismiss,
        handleOpenPage,
        handlePageChange: setPage,
        handleOpenOnPage,
        handleBackToPage,
        handleMarkAllRead,
        resetNotifications,
    };
};

export default useTeacherNotifications;
