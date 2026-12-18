/**
 * 教科書の画面にそろえるための、画面の出し入れの状態。
 *
 * - `handyFeatures`: 設定の「便利な機能を使ってみる」。オンのときだけ、パレットをたたむ ◀・
 *   コードの場所のカメラ・バックパックを出す。端末ごとに localStorage に覚える。
 * - `classroomUsed`: この端末でクラスを一度でも使ったか。使ったら、メニューバーに「クラス」を出す。
 *   クラスに参加できたとき・先生がログインしたときに記録し、消さない（「表示を最初に戻す」でも消さない）。
 *
 * 既定（はじめて開いた端末）は両方 false で、教科書と同じ画面になる。
 */

const SET_HANDY_FEATURES = 'scratch-gui/textbook-layout/SET_HANDY_FEATURES';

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

const initialState = detectTextbookLayout();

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
        case CLASSROOM_SET_SESSION:
            return markClassroomUsed(state);
        case CLASSROOM_SET_TEACHER_LOGGED_IN:
            return action.loggedIn ? markClassroomUsed(state) : state;
        default:
            return state;
    }
};

const setHandyFeatures = (on) => ({ type: SET_HANDY_FEATURES, on });

export {
    reducer as default,
    initialState as textbookLayoutInitialState,
    detectTextbookLayout,
    setHandyFeatures,
    HANDY_FEATURES_KEY,
    CLASSROOM_USED_KEY,
};
