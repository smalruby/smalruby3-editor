/**
 * 教科書の画面にそろえるための、画面の出し入れの状態。
 *
 * - `handyFeatures`: 設定の「便利な機能を使ってみる」。オンのときだけ、パレットをたたむ ◀・
 *   コードの場所のカメラ・バックパックを出す。端末ごとに localStorage に覚える（入は 'true'、切は 'false'）。
 *   覚えた値が無く、バックパックに中身がある端末（すでに使っている人）は、入で始めて 'true' を覚える。
 *   人間が切にしたとき・「表示を最初に戻す」では 'false' を覚え、バックパックの跡より優先する。
 *   URL の `?features=handy` で開いたときは、覚えた値より優先して入で始め、localStorage には書かない
 *   （テスト・確かめの道具・先生が配る URL を一度開いただけで、端末の既定が変わらないように）。
 * - `classroomUsed`: この端末でクラスを一度でも使ったか。使ったら、メニューバーに「クラス」を出す。
 *   クラスの跡（下の CLASSROOM_TRACES）が 1 つでもあれば使ったとみなし、`smalruby:classroomUsed` に記録して
 *   消さない（クラスから抜けても・「表示を最初に戻す」でも消さない）。
 *
 * - `mobileGui`: いまスマホの画面（MobileGui）か。端末に覚えず、MobileGui が出ているあいだだけ true。
 *   スマホの画面は教科書に無く、設定の切りかえも無いので、便利な機能をいつも出す（`selectHandyFeaturesShown`）。
 *
 * 既定（はじめて開いた端末）はどれも false で、教科書と同じ画面になる。
 * 跡の一覧と理由は docs/design-system/textbook-layout.md の「状態の読み書き」。
 */
import { STORAGE_PREFIX as OVERALL_GRADE_STORAGE_PREFIX } from '../containers/use-overall-grade-settings.js';
import { TEACHER_NOTIFICATIONS_STORAGE_KEY } from '../containers/use-teacher-notifications.js';
import { BACKPACK_STORAGE_KEY, hasBackpackContents } from '../lib/backpack-local-storage.js';
import { CLASS_SEAT_IDS_STORAGE_KEY } from '../lib/classroom-class-seat-ids-storage.js';
import { LAST_SEATS_STORAGE_KEY } from '../lib/classroom-last-seats-storage.js';
import { STANDARD_SCHOOL_STORAGE_KEY } from '../lib/classroom-standard-school-storage.js';
import { POSITION_STORAGE_KEY as TEACHER_PANEL_POSITION_STORAGE_KEY } from '../lib/classroom-teacher-panel.js';
import {
    STORAGE_KEY as TEACHER_SESSION_STORAGE_KEY,
    TOKEN_STORAGE_KEY as TEACHER_TOKEN_STORAGE_KEY,
} from '../lib/classroom-teacher-session.js';
import { LESSON_PROGRESS_CONSENT_STORAGE_KEY } from '../lib/lessons/lesson-progress-sync.js';
import { SHARED_AUTHOR_PROFILE_STORAGE_KEY } from '../lib/shared-author-profile.js';
import { RECOMMEND_LATER_STORAGE_KEY } from '../lib/shared-recommend-later-storage.js';
import { parseUrlParams } from '../lib/url-params.js';
import {
    CLASSROOM_SESSION_STORAGE_KEY,
    CLASSROOM_SET_SESSION,
    CLASSROOM_SET_TEACHER_LOGGED_IN,
} from './classroom.js';
import { showPalette } from './palette-visibility.js';

const SET_HANDY_FEATURES = 'scratch-gui/textbook-layout/SET_HANDY_FEATURES';
const SET_MOBILE_GUI = 'scratch-gui/textbook-layout/SET_MOBILE_GUI';
// クラスの参加（CLASSROOM_SET_SESSION）と先生のログイン（CLASSROOM_SET_TEACHER_LOGGED_IN）も、ここで聞く。

const HANDY_FEATURES_KEY = 'smalruby:handyFeatures';
const CLASSROOM_USED_KEY = 'smalruby:classroomUsed';

/**
 * クラスを使ったことがある跡。どれかがあれば、この端末の人はクラスを使っている
 * （生徒はクラスから抜けると参加の記録が消えるが、出席番号などは残る。先生はログアウトで記録が消えるが、
 * パネルの位置などは残る）。置き場ごとに、キーそのもの（key）か、キーの頭（prefix）で見る。
 */
const CLASSROOM_TRACES = [
    { storage: 'local', key: CLASSROOM_USED_KEY },
    // 生徒
    { storage: 'local', key: CLASSROOM_SESSION_STORAGE_KEY },
    // 古い版は参加の記録を sessionStorage に置いていた（reducers/classroom.js が localStorage へ移す）
    { storage: 'session', key: CLASSROOM_SESSION_STORAGE_KEY },
    { storage: 'local', key: CLASS_SEAT_IDS_STORAGE_KEY },
    { storage: 'local', key: LAST_SEATS_STORAGE_KEY },
    { storage: 'local', key: LESSON_PROGRESS_CONSENT_STORAGE_KEY },
    // 先生
    { storage: 'local', key: TEACHER_SESSION_STORAGE_KEY },
    { storage: 'session', key: TEACHER_TOKEN_STORAGE_KEY },
    { storage: 'local', key: TEACHER_PANEL_POSITION_STORAGE_KEY },
    { storage: 'local', key: TEACHER_NOTIFICATIONS_STORAGE_KEY },
    { storage: 'local', key: SHARED_AUTHOR_PROFILE_STORAGE_KEY },
    { storage: 'local', key: STANDARD_SCHOOL_STORAGE_KEY },
    { storage: 'local', key: RECOMMEND_LATER_STORAGE_KEY },
    { storage: 'local', prefix: OVERALL_GRADE_STORAGE_PREFIX },
];

const storageOf = (kind) => {
    if (typeof window === 'undefined') return null;
    try {
        return (kind === 'session' ? window.sessionStorage : window.localStorage) || null;
    } catch {
        return null;
    }
};

const safeGet = (key, kind = 'local') => {
    const s = storageOf(kind);
    if (!s) return null;
    try {
        return s.getItem(key);
    } catch {
        return null;
    }
};

const safeSet = (key, value) => {
    const s = storageOf('local');
    if (!s) return;
    try {
        if (value === null) s.removeItem(key);
        else s.setItem(key, value);
    } catch {
        // 保存できなくても、この画面の中では効かせる
    }
};

const hasKeyWithPrefix = (prefix, kind) => {
    const s = storageOf(kind);
    if (!s) return false;
    try {
        for (let i = 0; i < s.length; i++) {
            const key = s.key(i);
            if (key && key.startsWith(prefix)) return true;
        }
    } catch {
        // 読めない置き場は跡なしとみなす
    }
    return false;
};

const hasTrace = (trace) =>
    trace.prefix ? hasKeyWithPrefix(trace.prefix, trace.storage) : !!safeGet(trace.key, trace.storage);

// 招待のリンク（?classcode=）から開いた生徒。url-params.js の getUrlParams() はここでは呼ばない
// （呼ぶと devlogin を URL から外す時が早まり、その時の値をキャッシュする）。副作用の無い parseUrlParams() で読む。
// 参加でリンクの値が消えても、上の記録が残る。
const hasClasscodeInUrl = () => !!parseUrlParams().classcode;

/**
 * 便利な機能の入・切を覚える。切も 'false' として覚え、バックパックの跡より優先させる。
 * @param {boolean} on - 入なら true。
 */
const persistHandyFeatures = (on) => safeSet(HANDY_FEATURES_KEY, on ? 'true' : 'false');

const detectHandyFeatures = () => {
    // URL で入にしたときは、その画面のあいだだけ入にする。覚えた値もバックパックの跡も書かない
    // （配った URL を一度開いただけで、端末の既定が変わらないように）
    if (parseUrlParams().handyFeatures) return true;
    const stored = safeGet(HANDY_FEATURES_KEY);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
    if (hasBackpackContents(safeGet(BACKPACK_STORAGE_KEY))) {
        persistHandyFeatures(true);
        return true;
    }
    return false;
};

const detectClassroomUsed = () => {
    if (safeGet(CLASSROOM_USED_KEY) === 'true') return true;
    if (!CLASSROOM_TRACES.some(hasTrace) && !hasClasscodeInUrl()) return false;
    safeSet(CLASSROOM_USED_KEY, 'true');
    return true;
};

/**
 * 端末に覚えた値と跡から、はじめの状態を作る。跡から入にしたものは、端末に記録する。
 * @returns {{handyFeatures: boolean, classroomUsed: boolean}} はじめの状態。
 */
const detectTextbookLayout = () => ({
    handyFeatures: detectHandyFeatures(),
    classroomUsed: detectClassroomUsed(),
});

const initialState = { ...detectTextbookLayout(), mobileGui: false };

const markClassroomUsed = (state) => {
    if (state.classroomUsed) return state;
    safeSet(CLASSROOM_USED_KEY, 'true');
    return { ...state, classroomUsed: true };
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case SET_HANDY_FEATURES: {
            const on = !!action.on;
            persistHandyFeatures(on);
            return { ...state, handyFeatures: on };
        }
        case SET_MOBILE_GUI:
            return { ...state, mobileGui: !!action.on };
        case CLASSROOM_SET_SESSION:
            return markClassroomUsed(state);
        case CLASSROOM_SET_TEACHER_LOGGED_IN:
            return action.loggedIn ? markClassroomUsed(state) : state;
        default:
            return state;
    }
};

const setHandyFeatures = (on) => ({ type: SET_HANDY_FEATURES, on });
const setMobileGui = (on) => ({ type: SET_MOBILE_GUI, on });

/**
 * スマホの画面を抜けるとき（PC モードに切りかえた・画面を広げた）に出す action。
 * スマホの画面ではパレットをたたむ ◀ がいつも出るが、便利な機能が切の PC の画面には ◀ も ▶ も無い。
 * たたんだまま抜けると開けなくなるので、そのときはパレットを開く。
 * @param {boolean} handyFeatures - 「便利な機能を使ってみる」が入か。
 * @returns {Array<object>} 順に dispatch する action。
 */
const leaveMobileGuiActions = (handyFeatures) =>
    handyFeatures ? [setMobileGui(false)] : [setMobileGui(false), showPalette()];

/**
 * パレットをたたむ ◀・カメラ・バックパックを出すか。PC の画面では「便利な機能を使ってみる」が入のときだけ、
 * スマホの画面ではいつも出す（教科書に無く、パレットをたたんでコードの場所を空けるため）。
 * @param {object} state - Redux の state。
 * @returns {boolean} 出すなら true。
 */
const selectHandyFeaturesShown = (state) => {
    const layout = state.scratchGui.textbookLayout;
    return !!(layout && (layout.handyFeatures || layout.mobileGui));
};

export {
    reducer as default,
    initialState as textbookLayoutInitialState,
    detectTextbookLayout,
    leaveMobileGuiActions,
    selectHandyFeaturesShown,
    setHandyFeatures,
    setMobileGui,
    persistHandyFeatures,
    HANDY_FEATURES_KEY,
    CLASSROOM_USED_KEY,
};
