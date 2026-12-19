/**
 * 教科書の画面にそろえるための、画面の出し入れの状態。
 *
 * - `handyFeatures`: 設定の「便利な機能を使ってみる」。オンのときだけ、パレットをたたむ ◀・
 *   コードの場所のカメラ・バックパックを出す。端末ごとに localStorage に覚える。
 * - `classroomUsed`: この端末でクラスを一度でも使ったか。使ったら、メニューバーに「クラス」を出す。
 *   クラスに参加できたとき・先生がログインしたときに記録し、消さない（「表示を最初に戻す」でも消さない）。
 *
 * - `mobileGui`: いまスマホの画面（MobileGui）か。端末に覚えず、MobileGui が出ているあいだだけ true。
 *   スマホの画面は教科書に無く、設定の切りかえも無いので、便利な機能をいつも出す（`selectHandyFeaturesShown`）。
 *
 * 既定（はじめて開いた端末）はどれも false で、教科書と同じ画面になる。
 */
import { showPalette } from './palette-visibility.js';

const SET_HANDY_FEATURES = 'scratch-gui/textbook-layout/SET_HANDY_FEATURES';
const SET_MOBILE_GUI = 'scratch-gui/textbook-layout/SET_MOBILE_GUI';

// クラスの reducer（reducers/classroom.js）の action。参加と先生のログインを、ここでも聞く。
const CLASSROOM_SET_SESSION = 'scratch-gui/classroom/SET_SESSION';
const CLASSROOM_SET_TEACHER_LOGGED_IN = 'scratch-gui/classroom/SET_TEACHER_LOGGED_IN';

const HANDY_FEATURES_KEY = 'smalruby:handyFeatures';
const CLASSROOM_USED_KEY = 'smalruby:classroomUsed';
// 前からある記録。どれかがあれば、この端末でクラスを使ったことがある。
const CLASSROOM_SESSION_KEY = 'smalruby:classroom';
const CLASSROOM_TEACHER_TOKEN_KEY = 'smalruby:classroomTeacherToken';

const storage = () => (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);

const safeGet = (key) => {
    const s = storage();
    if (!s) return null;
    try {
        return s.getItem(key);
    } catch {
        return null;
    }
};

const safeSet = (key, value) => {
    const s = storage();
    if (!s) return;
    try {
        if (value === null) s.removeItem(key);
        else s.setItem(key, value);
    } catch {
        // 保存できなくても、この画面の中では効かせる
    }
};

const detectHandyFeatures = () => safeGet(HANDY_FEATURES_KEY) === 'true';

const detectClassroomUsed = () =>
    safeGet(CLASSROOM_USED_KEY) === 'true' ||
    !!safeGet(CLASSROOM_SESSION_KEY) ||
    !!safeGet(CLASSROOM_TEACHER_TOKEN_KEY);

/**
 * 端末に覚えた値から、はじめの状態を作る。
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
            safeSet(HANDY_FEATURES_KEY, on ? 'true' : null);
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
    HANDY_FEATURES_KEY,
    CLASSROOM_USED_KEY,
};
