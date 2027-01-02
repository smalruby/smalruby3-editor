/**
 * Teacher login persistence across page reloads (#1199).
 *
 * Two records survive a reload:
 *
 * - localStorage `smalruby:classroomTeacher`: the fact that a teacher *was*
 *   logged in, with which provider, and which class / assignment they last had
 *   open. No token. Used to try the provider's silent re-authentication.
 * - sessionStorage `smalruby:classroomTeacherToken`: the ID token itself,
 *   restored only while it has not expired. Silent re-authentication alone
 *   proved unreliable on reload (Google's FedCM auto re-authentication is
 *   rate-limited and needs a single returning account), so the teacher was
 *   logged out after a plain reload. sessionStorage is per tab and is gone when
 *   the tab closes, which keeps the token off a shared PC once the teacher
 *   leaves; the token's own `exp` (about an hour) bounds it otherwise. An XSS
 *   could read it, but the same XSS could already use the in-memory token.
 *
 * When neither works the records are dropped and the teacher is simply logged
 * out.
 *
 * Whatever ends the login ends here (`clearTeacherSession`), and what tells who the teacher is
 * goes with it from a shared PC (#5461): docs/security/data-placement.md.
 */
import {
    CLASSROOM_MESH_SEEN_STORAGE_KEY,
    TEACHER_NOTIFICATIONS_STORAGE_KEY,
} from './classroom-teacher-storage-keys.js';
import { SHARED_AUTHOR_PROFILE_STORAGE_KEY } from './shared-author-profile.js';

const STORAGE_KEY = 'smalruby:classroomTeacher';
const TOKEN_STORAGE_KEY = 'smalruby:classroomTeacherToken';

// A token this close to its expiry is not worth restoring: the first API call
// would 401 and fall back to the silent re-authentication anyway.
const TOKEN_EXPIRY_MARGIN_MS = 60 * 1000;

// Providers that have a silent re-authentication path. The dev bypass token
// (?devlogin=) is never persisted: it is read once from the URL (and then
// removed from it), so a reload needs `?devlogin=` again.
const RESTORABLE_PROVIDERS = ['google', 'microsoft'];

const hasLocalStorage = () => typeof window !== 'undefined' && !!window.localStorage;

/**
 * Validate and normalise a stored record.
 * @param {string|null} raw - JSON from localStorage
 * @returns {{provider: string, classroomId: (string|null), groupId: (string|null)}|null} record
 */
const parseTeacherSession = (raw) => {
    if (!raw) return null;
    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!data || !RESTORABLE_PROVIDERS.includes(data.provider)) return null;
    return {
        provider: data.provider,
        classroomId: typeof data.classroomId === 'string' ? data.classroomId : null,
        groupId: typeof data.groupId === 'string' ? data.groupId : null,
    };
};

/**
 * @returns {{provider: string, classroomId: (string|null), groupId: (string|null)}|null} the
 *   persisted teacher login, or null when none is stored
 */
const loadTeacherSession = () => {
    if (!hasLocalStorage()) return null;
    try {
        return parseTeacherSession(window.localStorage.getItem(STORAGE_KEY));
    } catch {
        return null;
    }
};

const writeTeacherSession = (session) => {
    if (!hasLocalStorage()) return;
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
        // quota / private mode — restoring the login is best-effort.
    }
};

/**
 * Remember that a teacher logged in with `provider`. The last selection is
 * kept only when the provider is unchanged (a different provider is most
 * likely a different teacher on a shared PC).
 * @param {string|null} provider - 'google' | 'microsoft' (others are ignored)
 */
const saveTeacherLogin = (provider) => {
    if (!RESTORABLE_PROVIDERS.includes(provider)) return;
    const current = loadTeacherSession();
    if (current && current.provider === provider) return;
    writeTeacherSession({ provider, classroomId: null, groupId: null });
};

/**
 * Remember the class / assignment the teacher last opened ("前に開いた課題を開く").
 * No-op when no login is persisted.
 * @param {object} selection - last selection
 * @param {string|null} selection.classroomId - assignment id
 * @param {string|null} selection.groupId - owning class id
 */
const saveTeacherLastSelection = ({ classroomId, groupId }) => {
    const current = loadTeacherSession();
    if (!current) return;
    writeTeacherSession({ ...current, classroomId: classroomId || null, groupId: groupId || null });
};

const hasSessionStorage = () => typeof window !== 'undefined' && !!window.sessionStorage;

/**
 * Expiry of an OIDC ID token (Google / Microsoft JWT).
 * @param {string} idToken - raw ID token
 * @returns {number|null} expiry in ms epoch, or null for opaque / malformed tokens
 */
const idTokenExpiresAt = (idToken) => {
    if (typeof idToken !== 'string') return null;
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    try {
        const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
        return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
    } catch {
        return null;
    }
};

/**
 * The stored token, if it belongs to `provider` and is still usable at `now`.
 * @param {object} params - inputs
 * @param {string|null} params.raw - JSON from sessionStorage
 * @param {string} params.provider - provider of the persisted login
 * @param {number} params.now - current time in ms epoch
 * @returns {string|null} the ID token, or null when it cannot be restored
 */
const usableTeacherToken = ({ raw, provider, now }) => {
    if (!raw) return null;
    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!data || data.provider !== provider || !RESTORABLE_PROVIDERS.includes(provider)) return null;
    const expiresAt = idTokenExpiresAt(data.idToken);
    if (!expiresAt || expiresAt - TOKEN_EXPIRY_MARGIN_MS <= now) return null;
    return data.idToken;
};

/**
 * Keep the teacher's ID token for the next reload of this tab. Opaque tokens
 * (the `?devlogin=` bypass) have no expiry and are never stored.
 * @param {string|null} provider - 'google' | 'microsoft' (others are ignored)
 * @param {string|null} idToken - raw ID token
 */
const saveTeacherToken = (provider, idToken) => {
    if (!RESTORABLE_PROVIDERS.includes(provider) || !idTokenExpiresAt(idToken)) return;
    if (!hasSessionStorage()) return;
    try {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify({ provider, idToken }));
    } catch {
        // quota / private mode — the silent re-authentication remains.
    }
};

/**
 * @param {string} provider - provider of the persisted login
 * @param {number} now - current time in ms epoch
 * @returns {string|null} the stored ID token while it is still valid
 */
const loadTeacherToken = (provider, now) => {
    if (!hasSessionStorage()) return null;
    try {
        return usableTeacherToken({ raw: window.sessionStorage.getItem(TOKEN_STORAGE_KEY), provider, now });
    } catch {
        return null;
    }
};

// Names, mail addresses, notices: not for the next one who uses this PC.
const PERSONAL_KEYS = [TEACHER_NOTIFICATIONS_STORAGE_KEY, SHARED_AUTHOR_PROFILE_STORAGE_KEY];

let loginsEnded = 0;

/**
 * How many times a login has ended on this page. An answer asked for before the number changed is of a teacher
 * who has left: it must not be written to this PC. Known at once, before the screen is drawn again.
 * @returns {number} the number
 */
const teacherLoginsEnded = () => loginsEnded;

const loginEndedListeners = new Set();

/**
 * Be told at once when a login ends, to forget what is kept in memory of the teacher who leaves.
 * @param {Function} listener - called with nothing
 * @returns {Function} stop being told
 */
const onTeacherLoginEnded = (listener) => {
    loginEndedListeners.add(listener);
    return () => loginEndedListeners.delete(listener);
};

/** The login has ended (logout, or expired): forget it, and what tells who the teacher is. */
const clearTeacherSession = () => {
    loginsEnded += 1;
    try {
        if (hasLocalStorage()) {
            for (const key of [STORAGE_KEY, ...PERSONAL_KEYS]) window.localStorage.removeItem(key);
        }
        if (hasSessionStorage()) {
            for (const key of [TOKEN_STORAGE_KEY, CLASSROOM_MESH_SEEN_STORAGE_KEY]) {
                window.sessionStorage.removeItem(key);
            }
        }
    } catch {
        // ignore
    }
    for (const listener of [...loginEndedListeners]) listener();
};

/**
 * How to bring the teacher back after a reload.
 * @param {object} params - inputs
 * @param {object|null} params.session - persisted record (loadTeacherSession)
 * @param {string|null} params.cachedToken - in-memory token, if any
 * @param {string|null} params.devlogin - `?devlogin=` value, if any
 * @returns {'none'|'devlogin'|'silent'} restore strategy
 */
const decideTeacherRestore = ({ session, cachedToken, devlogin }) => {
    if (cachedToken) return 'none';
    if (devlogin) return 'devlogin';
    if (session && RESTORABLE_PROVIDERS.includes(session.provider)) return 'silent';
    return 'none';
};

/**
 * Items of the teacher menu, in display order.
 * @param {object} params - inputs
 * @param {string|null} params.lastClassroomId - last opened assignment
 * @param {number} params.unreadCount - unread お知らせ
 * @param {number} [params.kickRequestCount] - pending kick requests (#1200)
 * @param {boolean} [params.canResume] - class management is hidden and can be shown again (#3220)
 * @returns {Array<{id: string, badge: boolean, count?: number}>} menu items
 */
const teacherMenuItems = ({ lastClassroomId, unreadCount, kickRequestCount = 0, canResume = false }) => {
    const items = [];
    // 「← エディタに戻る」hides class management (#3220): the way back to the hidden screen comes first.
    if (canResume) items.push({ id: 'resume', badge: false });
    // Kick requests stop the class until handled, so they come first and only
    // while there is something to handle.
    if (kickRequestCount > 0) items.push({ id: 'kick-requests', badge: true, count: kickRequestCount });
    if (lastClassroomId) items.push({ id: 'current-assignment', badge: false });
    // Floating status panel (#1203); it lets the teacher pick an assignment
    // itself, so it is offered even before one was opened.
    items.push({ id: 'status-panel', badge: false });
    items.push({ id: 'class-list', badge: false });
    items.push({ id: 'notifications', badge: unreadCount > 0 });
    items.push({ id: 'logout', badge: false });
    return items;
};

/**
 * Resolve a navigation request from the teacher menu once the modal is open.
 * @param {object} params - inputs
 * @param {string|null} params.target - 'current-assignment' | 'class-list' | 'notifications' | 'logout'
 * @param {{classroomId: (string|null), groupId: (string|null)}|null} params.lastSelection - last selection
 * @param {Array<object>} params.groups - loaded classes ([] until loaded)
 * @param {boolean} params.groupsLoaded - whether the class list has arrived
 * @returns {{action: string, group?: (object|null), classroomId?: string}} what to do:
 *   'none' (no request), 'wait' (data not ready), 'assignment', 'class-list', 'notifications', 'logout'
 */
const resolveTeacherNavigation = ({ target, lastSelection, groups, groupsLoaded }) => {
    if (!target) return { action: 'none' };
    if (target === 'notifications') return { action: 'notifications' };
    // The menu bar's logout while class management holds work not saved (#1990).
    if (target === 'logout') return { action: 'logout' };
    if (target === 'current-assignment' && lastSelection && lastSelection.classroomId) {
        if (lastSelection.groupId && !groupsLoaded) return { action: 'wait' };
        const group = (groups || []).find((g) => g.groupId === lastSelection.groupId) || null;
        return { action: 'assignment', group, classroomId: lastSelection.classroomId };
    }
    return { action: 'class-list' };
};

export {
    STORAGE_KEY,
    TOKEN_STORAGE_KEY,
    parseTeacherSession,
    loadTeacherSession,
    saveTeacherLogin,
    saveTeacherLastSelection,
    idTokenExpiresAt,
    usableTeacherToken,
    saveTeacherToken,
    loadTeacherToken,
    clearTeacherSession,
    onTeacherLoginEnded,
    teacherLoginsEnded,
    decideTeacherRestore,
    teacherMenuItems,
    resolveTeacherNavigation,
};
