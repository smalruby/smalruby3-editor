/**
 * 先生へのお知らせの置き場。ページに 1 つだけ。先生メニューの「!」・ベル・全件のページ・上の帯が、同じ結果を見る
 * （取得を 2 つ持たない）。
 *
 * - 取得は 1 分に 1 回まで。一部でも読めなかったら、1 分以内でも次は取り直す。
 * - 既読・閉じたの印は、押したときに手元へ付けて送る。送れなければ端末に覚え、次に取るときとログアウトの前に送り直す。
 *   取れた返事には手元の印を重ねる（印より前に頼んだ返事が遅れて来ても戻らない）。
 * - 端末の控えは先生の ID（sub）で見分け、ログインが終わると消える（docs/security/data-placement.md）。ID の無い
 *   トークン（dev-bypass）では、端末に何も書かない。共有のパソコンで、ほかの先生の分が混ざるため。
 * - 端末の控えは、同じブラウザのほかのタブも書く。書く前と送る前に読み直し、ほかのタブが付けた印を引き継ぐ。
 */
import classroomAPI from './classroom-api.js';
import { teacherIdFromToken } from './classroom-class-label.js';
import { loadTeacherSession, onTeacherLoginEnded } from './classroom-teacher-session.js';
import { TEACHER_NOTIFICATIONS_STORAGE_KEY as STORAGE_KEY } from './classroom-teacher-storage-keys.js';
import { mergeNotifications, unreadCountOf } from './teacher-notifications.js';

const FRESH_MS = 60 * 1000;
// 1 回に送れる印の数（API の上限）。
const MARK_LIMIT = 50;
const CACHE_VERSION = 2;

const emptyState = (owner = null, teacherId = null) => ({
    owner,
    teacherId,
    // 全部を読めた時刻。一部でも読めていなければ null。
    at: null,
    tried: false,
    personal: null,
    broadcasts: null,
    // まだ送れていない印 {id, broadcast, read, dismissed, sending}。sending は端末に書かない。
    marks: [],
    // このページで付けた印・控えから引き継いだ印（送れたものも）。あとから来た返事に重ねる。
    overlay: new Map(),
    // このタブが送り終えた印。ほかのタブが控えに戻しても、もう引き継がない（送り続けないため）。
    settled: new Set(),
    // 端末に控えがあった・書けた。そのあと消えていたら、ほかのタブでログインが終わっている。
    kept: false,
    // この先生の分を始めたとき、ブラウザにログインの記録があった。控えより先に消えていたときも、同じように見る。
    recorded: false,
    request: null,
});

let state = emptyState();
const EMPTY_SNAPSHOT = { notifications: [], unreadCount: 0, loading: false, failed: false };
let snapshot = EMPTY_SNAPSHOT;
const listeners = new Set();
let endTimer = null;

const markKey = ({ id, broadcast }) => `${broadcast ? 'b' : 'p'}:${id}`;
// 読んだだけの印と閉じた印は、別々に送る。
const sendKey = (mark) => `${markKey(mark)}:${mark.dismissed ? 'dismissed' : 'read'}`;

/**
 * 印を重ねる。前に付いた時刻は変えない（読んだだけの印で、閉じた印を消さない）。
 * @param {object} mark - 印 {id, broadcast, read, dismissed}
 * @returns {boolean} 新しく付いたものがあるか
 */
const addToOverlay = (mark) => {
    const key = markKey(mark);
    const before = state.overlay.get(key) || {};
    const read = before.read || mark.read || null;
    const dismissed = before.dismissed || mark.dismissed || null;
    if (read === (before.read || null) && dismissed === (before.dismissed || null)) return false;
    state.overlay.set(key, { read, dismissed });
    return true;
};

const withMarks = (list, broadcast) =>
    list &&
    list.map((n) => {
        const mark = state.overlay.get(markKey({ id: n.notificationId, broadcast }));
        if (!mark) return n;
        return {
            ...n,
            readAt: n.readAt || mark.read,
            ...(mark.dismissed ? { dismissedAt: n.dismissedAt || mark.dismissed } : {}),
        };
    });

const removeCache = () => {
    try {
        window.localStorage.removeItem(STORAGE_KEY);
    } catch {
        // 使えないブラウザでは、残っているものも無い。
    }
};

const readCache = (teacherId) => {
    try {
        const cache = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
        return cache && cache.version === CACHE_VERSION && cache.teacherId === teacherId ? cache : null;
    } catch {
        return null;
    }
};

/**
 * 端末の控えにある印を引き継ぐ。まだ送れていない印は、このタブからも送る。
 * @param {?object} cache - この先生の控え（readCache）
 */
const takeOverMarks = (cache) => {
    if (!cache) return;
    const known = new Set([...state.settled, ...state.marks.map(sendKey)]);
    const marks = (Array.isArray(cache.marks) ? cache.marks : []).filter((mark) => !known.has(sendKey(mark)));
    state.marks = [...state.marks, ...marks];
    const noticed = [
        [cache.personal, false],
        [cache.broadcasts, true],
    ].flatMap(([list, broadcast]) =>
        (Array.isArray(list) ? list : []).map((n) => ({
            id: n.notificationId,
            broadcast,
            read: n.readAt,
            dismissed: n.dismissedAt,
        })),
    );
    const added = [...marks, ...noticed].filter(addToOverlay);
    if (added.length > 0) update();
};

const writeCache = () => {
    if (!state.teacherId) return;
    const { teacherId, at } = state;
    const cache = readCache(teacherId);
    // ほかのタブでログインが終わった（ほかの先生に替わった）: 消えた控えを作り直さない。
    if (!cache && (state.kept || (state.recorded && !loadTeacherSession()))) return;
    takeOverMarks(cache);
    // 送れた印は marks から消える。重ねて控えないと、次に取り直すまで未読に戻って見える。
    const personal = withMarks(state.personal, false);
    const broadcasts = withMarks(state.broadcasts, true);
    const marks = state.marks.map(({ id, broadcast, read, dismissed }) => ({ id, broadcast, read, dismissed }));
    try {
        window.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ version: CACHE_VERSION, teacherId, at, personal, broadcasts, marks }),
        );
        state.kept = true;
    } catch {
        // 容量・プライベートモード。控えは無くても動く。
    }
};

/** 終わりの日が来たら、取り直さなくても消す。長いタイマーは止まることがあるので、1 分ごとに見直す。 */
const watchEnds = () => {
    clearTimeout(endTimer);
    endTimer = null;
    if (listeners.size === 0) return;
    const now = Date.now();
    const ends = (state.broadcasts || []).map((n) => Date.parse(n.endsAt)).filter((end) => end > now);
    if (ends.length === 0) return;
    endTimer = setTimeout(update, Math.min(FRESH_MS, ...ends.map((end) => end - now)));
};

const update = () => {
    const notifications = mergeNotifications({
        personal: withMarks(state.personal, false),
        broadcasts: withMarks(state.broadcasts, true),
        now: Date.now(),
    });
    const missing = state.personal === null || state.broadcasts === null;
    snapshot = {
        notifications,
        unreadCount: unreadCountOf(notifications),
        // はじめての読み込み中。前の結果があるときの取り直しは、画面に出さない。
        loading: missing && !!state.request,
        failed: missing && !state.request && state.tried,
    };
    for (const listener of [...listeners]) listener();
    watchEnds();
};

/** ログインが終わった: 出しているものも忘れる（端末の控えは clearTeacherSession が消す）。 */
const clear = () => {
    state = emptyState();
    update();
};
onTeacherLoginEnded(clear);

const ownerOf = (idToken) => {
    const teacherId = teacherIdFromToken(idToken);
    return { teacherId, owner: teacherId ? `id:${teacherId}` : `token:${idToken}` };
};

/**
 * この先生の置き場にする。ほかの先生の分と、ほかの先生・前の形の控えは捨てる。
 * @param {string} idToken - 先生の ID トークン
 */
const adopt = (idToken) => {
    const { owner, teacherId } = ownerOf(idToken);
    if (state.owner === owner) return;
    state = emptyState(owner, teacherId);
    state.recorded = !!loadTeacherSession();
    const cache = teacherId && readCache(teacherId);
    if (cache) {
        state.at = typeof cache.at === 'number' ? cache.at : null;
        state.personal = Array.isArray(cache.personal) ? cache.personal : null;
        state.broadcasts = Array.isArray(cache.broadcasts) ? cache.broadcasts : null;
        state.kept = true;
        takeOverMarks(cache);
    } else {
        removeCache();
    }
    update();
};

const sendMarks = async (idToken, marks, send) => {
    const sentFor = state;
    for (const mark of marks) mark.sending = true;
    let done = true;
    try {
        await send(
            idToken,
            marks.map((mark) => mark.id),
        );
    } catch (err) {
        // 受け付けられない印（400）は、送り直しても同じ。ほかは次に送り直す。
        done = err.status === 400;
    }
    if (state !== sentFor) return;
    for (const mark of marks) mark.sending = false;
    if (done) {
        for (const mark of marks) state.settled.add(sendKey(mark));
        state.marks = state.marks.filter((mark) => !marks.includes(mark));
    }
    writeCache();
};

/**
 * 送れていない印を送る。送っている途中のものは重ねない。結果は待たなくてよい。
 * @param {string} idToken - 先生の ID トークン（覚えた先生と違えば何もしない）
 */
const flushNotificationMarks = (idToken) => {
    if (!idToken || state.owner !== ownerOf(idToken).owner) return;
    if (state.teacherId) takeOverMarks(readCache(state.teacherId));
    const waiting = state.marks.filter((mark) => !mark.sending);
    const kinds = [
        [(m) => !m.broadcast, (token, ids) => classroomAPI.markNotificationsRead(token, ids)],
        [(m) => m.broadcast && !m.dismissed, (token, ids) => classroomAPI.markBroadcasts(token, ids, { read: true })],
        [
            (m) => m.broadcast && m.dismissed,
            (token, ids) => classroomAPI.markBroadcasts(token, ids, { read: true, dismissed: true }),
        ],
    ];
    for (const [match, send] of kinds) {
        const marks = waiting.filter(match);
        for (let i = 0; i < marks.length; i += MARK_LIMIT) {
            sendMarks(idToken, marks.slice(i, i + MARK_LIMIT), send);
        }
    }
};

const addMarks = (idToken, ids, dismissed) => {
    adopt(idToken);
    const now = new Date().toISOString();
    const wanted = new Set(ids);
    const marks = snapshot.notifications
        .filter((n) => wanted.has(n.notificationId) && (dismissed ? n.broadcast && !n.dismissedAt : !n.readAt))
        .map((n) => ({
            id: n.notificationId,
            broadcast: n.broadcast,
            read: n.readAt || now,
            ...(dismissed ? { dismissed: now } : {}),
        }));
    if (marks.length === 0) return;
    marks.forEach(addToOverlay);
    state.marks = [...state.marks, ...marks];
    update();
    writeCache();
    flushNotificationMarks(idToken);
};

/**
 * 既読にする。受け取っていないもの・もう既読のものは何もしない。
 * @param {string} idToken - 先生の ID トークン
 * @param {Array<string>} ids - お知らせ
 */
const markNotificationsAsRead = (idToken, ids) => addMarks(idToken, ids, false);

/**
 * 上の帯の × で閉じる。既読にもする。一覧には残る。
 * @param {string} idToken - 先生の ID トークン
 * @param {string} id - 全員へのお知らせ
 */
const dismissNotification = (idToken, id) => addMarks(idToken, [id], true);

const isFresh = () => {
    if (state.at === null) return false;
    const age = Date.now() - state.at;
    return age >= 0 && age <= FRESH_MS;
};

const load = async (idToken) => {
    const loadedFor = state;
    let data = null;
    let error = null;
    const askedAt = Date.now();
    try {
        data = (await classroomAPI.listNotifications(idToken)) || {};
    } catch (err) {
        error = err;
    }
    // ログアウト・ほかの先生への入れ替わりのあとの返事は捨てる。
    if (state !== loadedFor) return null;
    state.request = null;
    state.tried = true;
    if (error) {
        state.at = null;
    } else {
        // null は「読めなかった」: その分だけ前の結果のまま。項目が無いのは、全員へのお知らせを知らない古い API。
        const complete = data.notifications !== null && data.broadcasts !== null;
        state.personal = data.notifications || (data.notifications === null ? state.personal : state.personal || []);
        state.broadcasts = data.broadcasts || (data.broadcasts === null ? state.broadcasts : state.broadcasts || []);
        state.at = complete ? askedAt : null;
    }
    update();
    writeCache();
    return error;
};

/**
 * お知らせを取りに行く。1 分以内に全部を読めていれば、前の結果のまま。同時に頼まれても 1 回だけ取る。
 * @param {string} idToken - 先生の ID トークン
 * @returns {Promise<?Error>} 取れなかったときのエラー（投げない。お知らせが読めなくても、クラス管理は使える）
 */
const refreshTeacherNotifications = (idToken) => {
    adopt(idToken);
    if (state.request) return state.request;
    if (isFresh()) return Promise.resolve(null);
    flushNotificationMarks(idToken);
    const request = load(idToken);
    state.request = request;
    update();
    return request;
};

/** @returns {{notifications: Array<object>, unreadCount: number, loading: boolean, failed: boolean}} いまのお知らせ */
const getTeacherNotifications = () => snapshot;

/**
 * @param {Function} listener - お知らせが変わったら呼ぶ
 * @returns {Function} やめる
 */
const subscribeTeacherNotifications = (listener) => {
    listeners.add(listener);
    watchEnds();
    return () => {
        listeners.delete(listener);
        watchEnds();
    };
};

export {
    dismissNotification,
    flushNotificationMarks,
    getTeacherNotifications,
    markNotificationsAsRead,
    refreshTeacherNotifications,
    subscribeTeacherNotifications,
};
