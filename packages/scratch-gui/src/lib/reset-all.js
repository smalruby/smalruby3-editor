// === Smalruby: This file is Smalruby-specific (reset all settings and records of this device) ===
//
// 「すべての設定と記録をリセット」: 共用の端末で、前に使った人の跡を消し、初めての端末と同じ画面で始める。
// 消すのは、この端末（ブラウザ）に残っているものだけ。保存した作品と、クラスに提出した作品は消えない。
// - `smalruby:` で始まるキーを全部 + それ以外の名前の一覧で消す。あとでキーが増えても消し忘れない。
// - クラスに参加中なら、先にクラスから出る（端末の記録だけを消すと、先生の画面で席が使用中のまま残る）。
// - 消したらすぐに読み込み直す。画面に残っている古い値が書き戻されないようにするため。
// - バックパックに中身があるあいだは始めない（利用者が作ったものを、設定の操作で消さない）。
//   クラスから出るのを待つあいだに別のタブで中身が入ったら、止めずにバックパックだけを残して消す
//   （席は空いたので、参加の記録を端末に残さない）。次の起動で便利な機能が入になり、中身は見える。
// 消すキーと決まりは docs/design-system/textbook-layout.md の「すべての設定と記録をリセット」。
import { BACKPACK_STORAGE_KEY, readBackpackHasContents } from './backpack-local-storage.js';
import { announceClassLeft } from './classroom-leave-signal.js';
import { loadTeacherSession } from './classroom-teacher-session.js';
import { OVERALL_GRADE_STORAGE_PREFIX } from './classroom-teacher-storage-keys.js';
import { loadProgress } from './lessons/lesson-progress.js';

const KEY_PREFIX = 'smalruby:';

/**
 * Keys of localStorage that do not start with `smalruby:`.
 * - mesh_v2_domain: scratch-vm の scratch3_mesh_v2/utils.js
 * - hasIntroducedEditorManualSetThumbnail: components/stage-header/stage-header.jsx（upstream）
 */
const OTHER_LOCAL_KEYS = ['mesh_v2_domain', 'hasIntroducedEditorManualSetThumbnail'];

/** The Microsoft login (MSAL) keeps its cache in sessionStorage (lib/microsoft-auth.js). */
const MSAL_PREFIX = 'msal.';

/** The color mode and the theme (lib/settings/color-mode・theme/persistence.js). */
const COOKIE_NAMES = ['scratchtheme', 'scratchblockstheme'];

/** How long to wait for leaving the class. Without a network the records are removed anyway. */
const LEAVE_TIMEOUT_MS = 5000;

// Reading window.localStorage itself throws in some browser settings.
const storageOf = (win, name) => {
    try {
        return win[name] || null;
    } catch {
        return null;
    }
};

const keysOf = (storage) => {
    const keys = [];
    for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
    return keys;
};

const removeKeys = (storage, shouldRemove) => {
    if (!storage) return;
    try {
        keysOf(storage)
            .filter(shouldRemove)
            .forEach((key) => storage.removeItem(key));
    } catch {
        // A browser that keeps nothing has nothing to remove.
    }
};

/**
 * Remove everything Smalruby keeps in this browser, except a backpack that has
 * something in it (the next load shows it: detectHandyFeatures).
 * @param {Window} [win] - The window (for tests).
 */
const clearDeviceRecords = (win = window) => {
    removeKeys(storageOf(win, 'localStorage'), (key) => {
        if (key === BACKPACK_STORAGE_KEY) return !readBackpackHasContents();
        return key.startsWith(KEY_PREFIX) || OTHER_LOCAL_KEYS.includes(key);
    });
    removeKeys(storageOf(win, 'sessionStorage'), (key) => key.startsWith(KEY_PREFIX) || key.startsWith(MSAL_PREFIX));
    COOKIE_NAMES.forEach((name) => {
        win.document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
    });
};

const hasOverallGrade = (win) => {
    const storage = storageOf(win, 'localStorage');
    if (!storage) return false;
    try {
        return keysOf(storage).some((key) => key.startsWith(OVERALL_GRADE_STORAGE_PREFIX));
    } catch {
        return false;
    }
};

/**
 * What this device has, for the dialog that asks before the reset.
 * @param {object} classroom - state.scratchGui.classroom.
 * @param {Window} [win] - The window (for tests).
 * @returns {{challengeCount: number, joined: ?{name: ?string, seatNumber: ?number}, teacherLogin: boolean,
 *   overallGrade: boolean}} the records worth naming.
 */
const describeDeviceRecords = (classroom, win = window) => ({
    challengeCount: Object.keys(loadProgress().challenges).length,
    joined:
        classroom.role === 'student' && classroom.sessionToken
            ? {
                  name: classroom.className || classroom.assignmentName || null,
                  seatNumber: classroom.seatNumber || null,
              }
            : null,
    teacherLogin: Boolean(classroom.teacherLoggedIn || loadTeacherSession()),
    overallGrade: hasOverallGrade(win),
});

/**
 * The URL of the first screen: this page without the query and the hash (they
 * can open a tab, a class or a project).
 * @param {Location} location - The location of this page.
 * @returns {string} the URL.
 */
const startUrl = (location) => `${location.origin}${location.pathname}`;

const leave = (leaveClassroom, { sessionToken, classroomId }, timeoutMs) =>
    Promise.race([
        // Proceed even if the server call fails: this device must forget the class.
        Promise.resolve(leaveClassroom(sessionToken, classroomId)).catch(() => {}),
        new Promise((resolve) => {
            setTimeout(resolve, timeoutMs);
        }),
    ]);

/**
 * Leave the class, remove every record of this device and load the first screen.
 * @param {object} options - How to reset.
 * @param {object} options.classroom - state.scratchGui.classroom.
 * @param {Function} options.leaveClassroom - (sessionToken, classroomId) frees the seat.
 * @param {Window} [options.win] - The window (for tests).
 * @param {number} [options.leaveTimeoutMs] - How long to wait for leaving the class.
 * @returns {Promise<boolean>} false when nothing was done because of the backpack.
 */
const resetAll = async ({ classroom, leaveClassroom, win = window, leaveTimeoutMs = LEAVE_TIMEOUT_MS }) => {
    if (readBackpackHasContents()) return false;
    if (classroom.sessionToken && classroom.classroomId) {
        await leave(leaveClassroom, classroom, leaveTimeoutMs);
    }
    // The class was left (or could not be reached): never stop here, even if another tab filled the backpack meanwhile.
    clearDeviceRecords(win);
    // The next student must not find this one's work in another tab.
    if (classroom.sessionToken) announceClassLeft();
    // The screen that is closing can still write its old values.
    win.addEventListener('pagehide', () => clearDeviceRecords(win));
    // The dialog already asked; the browser must not ask again.
    win.onbeforeunload = null;
    win.location.replace(startUrl(win.location));
    return true;
};

export { clearDeviceRecords, describeDeviceRecords, resetAll, startUrl };
