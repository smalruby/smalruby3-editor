/**
 * お知らせセンター hook — EPIC #1111.
 *
 * Admin → teacher notices shown behind the bell in the class management title
 * bar. 運営からの連絡は多くても週 1 回程度なので、**取得は 1 日 1 回**に絞る
 * （コスト削減・レビュー指摘）: その日はじめてクラス管理を開いたときだけ
 * `GET /notifications` を 1 回呼び、結果を localStorage に日付つきで保存する。
 * 同じ日の再オープンはキャッシュを読むだけで API を叩かない（旧実装の 60 秒
 * ポーリングは廃止）。
 *
 * パネルを開くだけでは既読にしない（バッジは残る）。既読はパネルの ⋯ メニュー
 * 「すべて既読にする」で明示的に行う（handleMarkAllRead）。
 */
import { useCallback, useEffect, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { teacherEmailFromToken } from '../lib/classroom-class-label.js';
// localStorage: 日次取得ガード + キャッシュ（smalruby: プレフィックス規約）。
import { TEACHER_NOTIFICATIONS_STORAGE_KEY as STORAGE_KEY } from '../lib/classroom-teacher-storage-keys.js';

/** ローカル日付 YYYY-MM-DD（日次ガードのキー）。 */
const todayStr = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const readCache = () => {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
        return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    } catch (e) {
        return null;
    }
};

const writeCache = (value) => {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch (e) {
        // quota / private mode — キャッシュは best-effort。
    }
};

/**
 * その日のお知らせを返す。共有 PC 対策として、同じ日でも先生が違えば
 * キャッシュを使わず取り直す。今日すでに同じ先生で取得済みならキャッシュを読むだけで
 * API を叩かず、はじめてなら 1 回だけ取得してキャッシュする。クラス管理モーダルと
 * メニューバーの先生メニュー（未読バッジ・#1199）の両方から使う。
 *
 * teacherKey が空（dev-bypass 等の非 JWT トークンで email を取れない）ときは
 * キャッシュを使わず毎回取得する。空キー同士だと共有 PC で別の先生の通知が
 * 混ざるため（レビュー指摘）。本番の Google/Microsoft ID トークンは email を
 * 持つのでキャッシュが効く。
 * @param {string} idToken - teacher ID token
 * @returns {Promise<{notifications: Array<object>, unreadCount: number}>} the day's notices
 * @throws {Error} API errors (err.status === 401 on an expired session)
 */
const loadDailyNotifications = async (idToken) => {
    const teacherKey = teacherEmailFromToken(idToken) || '';
    const today = todayStr();
    const cache = teacherKey ? readCache() : null;
    if (cache && cache.date === today && cache.teacher === teacherKey) {
        return { notifications: cache.notifications || [], unreadCount: cache.unreadCount || 0 };
    }
    const data = await classroomAPI.listNotifications(idToken);
    const list = data.notifications || [];
    const unread = data.unreadCount || 0;
    // 空キー（識別不能）はキャッシュしない（共有 PC での取り違え防止）。
    if (teacherKey) {
        writeCache({ date: today, teacher: teacherKey, notifications: list, unreadCount: unread });
    }
    return { notifications: list, unreadCount: unread };
};

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token (null before login)
 * @param {Function} params.handleTeacher401 - 401 handler from auth hook
 * @returns {object} notification state and handlers
 */
const useTeacherNotifications = ({ idToken, handleTeacher401 }) => {
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        if (!idToken) return () => {};
        let cancelled = false;
        (async () => {
            try {
                const { notifications: list, unreadCount: unread } = await loadDailyNotifications(idToken);
                if (cancelled) return;
                setNotifications(list);
                setUnreadCount(unread);
            } catch (err) {
                // お知らせは補助機能 — 取得失敗はクラス管理本体に影響させない。
                // 401（セッション切れ）のときだけサイレント再認証。
                if (err.status === 401) {
                    await handleTeacher401();
                }
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [idToken, handleTeacher401]);

    // パネルは開くだけ（自動既読はしない）。既読はパネルの ⋯ メニュー
    // 「すべて既読にする」で明示的に行う（#1111 レビュー: 参考 UI 準拠）。
    const handleToggleNotifications = useCallback(() => setIsOpen((o) => !o), []);

    const handleCloseNotifications = useCallback(() => setIsOpen(false), []);

    // ⋯ メニュー「すべて既読にする」: バッジを消し、サーバーへ既読を永続化し、
    // in-memory の readAt とキャッシュも既読に揃える（同日再オープンと整合）。
    const handleMarkAllRead = useCallback(() => {
        if (unreadCount === 0) return;
        const now = new Date().toISOString();
        setUnreadCount(0);
        setNotifications((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
        classroomAPI.markNotificationsRead(idToken).catch(() => {});
        const cache = readCache();
        if (cache) {
            writeCache({
                ...cache,
                unreadCount: 0,
                notifications: (cache.notifications || []).map((n) => (n.readAt ? n : { ...n, readAt: now })),
            });
        }
    }, [idToken, unreadCount]);

    // Reset in-memory state (logout / go-to-login). 日次キャッシュは残す
    // （同じ先生が同じ日に入り直しても取得は 1 回に保つ）。
    const resetNotifications = useCallback(() => {
        setNotifications([]);
        setUnreadCount(0);
        setIsOpen(false);
    }, []);

    return {
        notifications,
        unreadCount,
        isOpen,
        handleToggleNotifications,
        handleCloseNotifications,
        handleMarkAllRead,
        resetNotifications,
    };
};

export { loadDailyNotifications, STORAGE_KEY as TEACHER_NOTIFICATIONS_STORAGE_KEY };
export default useTeacherNotifications;
