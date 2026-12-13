// Studuino モードの GUI の状態（#2213）。設定の正は VM（runtime.extensionStorage・#2212）で、
// ここはその写し（containers/studuino-mode-sync.jsx が VM のイベントで更新する）と、画面だけの状態を持つ。
import { defaultSettings } from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import { isStuduinoModeSettings } from '../lib/studuino-mode';
import { JAPANESE_TAB_INDEX } from './editor-tab';

const SET_SETTINGS = 'scratch-gui/studuino-mode/SET_SETTINGS';
const OPEN_PORT_SETTINGS = 'scratch-gui/studuino-mode/OPEN_PORT_SETTINGS';
const CLOSE_PORT_SETTINGS = 'scratch-gui/studuino-mode/CLOSE_PORT_SETTINGS';
const SET_PENDING_SETTINGS = 'scratch-gui/studuino-mode/SET_PENDING_SETTINGS';
const OPEN_WRITE = 'scratch-gui/studuino-mode/OPEN_WRITE';
const CLOSE_WRITE = 'scratch-gui/studuino-mode/CLOSE_WRITE';
const OPEN_SWITCH_DIALOG = 'scratch-gui/studuino-mode/OPEN_SWITCH_DIALOG';
const CLOSE_SWITCH_DIALOG = 'scratch-gui/studuino-mode/CLOSE_SWITCH_DIALOG';
const OPEN_LESSON_GUARD = 'scratch-gui/studuino-mode/OPEN_LESSON_GUARD';
const CLOSE_LESSON_GUARD = 'scratch-gui/studuino-mode/CLOSE_LESSON_GUARD';
const SHOW_NORMAL_MODE_MARKS = 'scratch-gui/studuino-mode/SHOW_NORMAL_MODE_MARKS';
const HIDE_NORMAL_MODE_MARKS = 'scratch-gui/studuino-mode/HIDE_NORMAL_MODE_MARKS';
const SET_STAGE_SHOWN = 'scratch-gui/studuino-mode/SET_STAGE_SHOWN';

const initialState = {
    // VM の getStuduinoSettings の写し（mode・ports・calibration・unknownVersion）
    settings: defaultSettings(),
    // 入出力の設定のモーダル（#2215）を開いているか
    portSettingsVisible: false,
    // 「すべて消して切り替える」（#2214・S11）で新規の作品を読みこんだあとに入れる設定（無ければ null）
    pendingSettings: null,
    // 切り替えられないときのダイアログ（#2214・S11）: { toStuduino, blocks } か null
    switchDialog: null,
    // 通常モード専用のコースと重なったときの確かめ（#3094・lib/studuino-lesson-guard.js）: { kind, courseId } か null
    lessonGuard: null,
    // 通常モードで［使えないブロックを見る］から移ったときの印とバナー（#3085・containers/studuino-unusable-blocks.jsx）
    normalModeMarks: false,
    // 書きこみのモーダル（#2219）を開いているか。旗の右の「Studuino に書きこむ」で開く（#3097）
    writeVisible: false,
    // 右の列で、練習用の基板の代わりにステージとスプライトの一覧を見せているか（#3103）。
    // 下の札「スプライトと背景を見る」で true、「練習用の基板にもどす」で false
    stageShown: false,
};

const reducer = (state, action) => {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case SET_SETTINGS: {
            const settings = action.settings || defaultSettings();
            // Studuino モードに切り替えたら、通常モードの印は外す（Studuino モードの印に替わる）
            const studuino = isStuduinoModeSettings(settings);
            const normalModeMarks = studuino ? false : state.normalModeMarks;
            // 通常モードにもどしたら、次に Studuino モードにしたときは練習用の基板から出す
            const stageShown = studuino ? state.stageShown : false;
            return { ...state, settings, normalModeMarks, stageShown };
        }
        case OPEN_PORT_SETTINGS:
            return { ...state, portSettingsVisible: true };
        case CLOSE_PORT_SETTINGS:
            return { ...state, portSettingsVisible: false };
        case OPEN_WRITE:
            return { ...state, writeVisible: true };
        case CLOSE_WRITE:
            return { ...state, writeVisible: false };
        case OPEN_SWITCH_DIALOG:
            // ダイアログを開き直したら、通常モードの印は外す（#3085）
            return {
                ...state,
                switchDialog: { toStuduino: action.toStuduino, blocks: action.blocks },
                normalModeMarks: false,
            };
        case CLOSE_SWITCH_DIALOG:
            return { ...state, switchDialog: null };
        case OPEN_LESSON_GUARD:
            return { ...state, lessonGuard: { kind: action.guard.kind, courseId: action.guard.courseId } };
        case CLOSE_LESSON_GUARD:
            return { ...state, lessonGuard: null };
        case SHOW_NORMAL_MODE_MARKS:
            return { ...state, normalModeMarks: true };
        case HIDE_NORMAL_MODE_MARKS:
            return { ...state, normalModeMarks: false };
        case SET_STAGE_SHOWN:
            return { ...state, stageShown: Boolean(action.shown) };
        case SET_PENDING_SETTINGS:
            return { ...state, pendingSettings: action.settings || null };
        default:
            return state;
    }
};

/**
 * VM の設定の写しを入れる。
 * @param {object} settings - getStuduinoSettings の戻り値。
 * @returns {object} action
 */
const setStuduinoModeSettings = (settings) => ({ type: SET_SETTINGS, settings });

/**
 * Studuino の設定（ポート・補正値を含む）。
 * @param {object} state - redux の state。
 * @returns {object} 設定。
 */
// state を部分だけ持つ（テストのにせものの store など）ときも落ちないように、無ければ既定の設定
const getStuduinoModeSettings = (state) =>
    (state.scratchGui.studuinoMode && state.scratchGui.studuinoMode.settings) || initialState.settings;

/**
 * Studuino モードか（GUI のどこからでもこれで判定する。旗の右の書きこみのボタン（#3097）もこれを見る）。
 * @param {object} state - redux の state。
 * @returns {boolean} Studuino モードなら true。
 */
const isStuduinoMode = (state) => isStuduinoModeSettings(getStuduinoModeSettings(state));

/**
 * 入出力の設定のモーダルを開く。
 * @returns {object} action
 */
const openStuduinoPortSettings = () => ({ type: OPEN_PORT_SETTINGS });

/**
 * 入出力の設定のモーダルを閉じる。
 * @returns {object} action
 */
const closeStuduinoPortSettings = () => ({ type: CLOSE_PORT_SETTINGS });

/**
 * 入出力の設定のモーダルを開いているか。
 * @param {object} state - redux の state。
 * @returns {boolean} 開いていれば true。
 */
const isStuduinoPortSettingsVisible = (state) =>
    Boolean(state.scratchGui.studuinoMode && state.scratchGui.studuinoMode.portSettingsVisible);

/**
 * 新規の作品を読みこんだあとに入れる設定を覚える（null で消す）。
 * @param {?object} settings - 入れる設定。
 * @returns {object} action
 */
const setStuduinoPendingSettings = (settings) => ({ type: SET_PENDING_SETTINGS, settings });

/**
 * 新規の作品を読みこんだあとに入れる設定。
 * @param {object} state - redux の state。
 * @returns {?object} 設定（無ければ null）。
 */
const getStuduinoPendingSettings = (state) =>
    (state.scratchGui.studuinoMode && state.scratchGui.studuinoMode.pendingSettings) || null;

/**
 * 切り替えられないときのダイアログを開く。
 * @param {boolean} toStuduino - Studuino モードに入ろうとしたなら true。
 * @param {Array<object>} blocks - 止める理由のブロック（lib/studuino-mode-check.js の checkModeSwitch）。
 * @returns {object} action
 */
const openStuduinoSwitchDialog = (toStuduino, blocks) => ({ type: OPEN_SWITCH_DIALOG, toStuduino, blocks });

/**
 * 切り替えられないときのダイアログを閉じる。
 * @returns {object} action
 */
const closeStuduinoSwitchDialog = () => ({ type: CLOSE_SWITCH_DIALOG });

/**
 * 切り替えられないときのダイアログの中身。
 * @param {object} state - redux の state。
 * @returns {?{toStuduino: boolean, blocks: Array<object>}} 開いていなければ null。
 */
const getStuduinoSwitchDialog = (state) =>
    (state.scratchGui.studuinoMode && state.scratchGui.studuinoMode.switchDialog) || null;

/**
 * 通常モード専用のコースと重なったときの確かめを開く（#3094）。
 * @param {{kind: string, courseId: string}} guard - lib/studuino-lesson-guard.js の判断の戻り値。
 * @returns {object} action
 */
const openStuduinoLessonGuard = (guard) => ({ type: OPEN_LESSON_GUARD, guard });

/**
 * 通常モード専用のコースと重なったときの確かめを閉じる。
 * @returns {object} action
 */
const closeStuduinoLessonGuard = () => ({ type: CLOSE_LESSON_GUARD });

/**
 * 通常モード専用のコースと重なったときの確かめの中身。
 * @param {object} state - redux の state。
 * @returns {?{kind: string, courseId: string}} 開いていなければ null。
 */
const getStuduinoLessonGuard = (state) =>
    (state.scratchGui.studuinoMode && state.scratchGui.studuinoMode.lessonGuard) || null;

/**
 * 通常モードで、Studuino モードで使えないブロックに印を付け、バナーを出す（#3085）。
 * @returns {object} action
 */
const showStuduinoNormalModeMarks = () => ({ type: SHOW_NORMAL_MODE_MARKS });

/**
 * 通常モードの印とバナーを外す（#3085）。
 * @returns {object} action
 */
const hideStuduinoNormalModeMarks = () => ({ type: HIDE_NORMAL_MODE_MARKS });

/**
 * 通常モードの印とバナーを出しているか（#3085）。
 * @param {object} state - redux の state。
 * @returns {boolean} 出していれば true。
 */
const isStuduinoNormalModeMarksVisible = (state) =>
    Boolean(state.scratchGui.studuinoMode && state.scratchGui.studuinoMode.normalModeMarks);

/**
 * 書きこみのモーダルを開く（Studuino モードの旗の右の「Studuino に書きこむ」・#3097）。
 * @returns {object} action
 */
const openStuduinoWrite = () => ({ type: OPEN_WRITE });

/**
 * 書きこみのモーダルを閉じる。
 * @returns {object} action
 */
const closeStuduinoWrite = () => ({ type: CLOSE_WRITE });

/**
 * 書きこみのモーダルの状態。
 * @param {object} state - redux の state。
 * @returns {{visible: boolean}} 状態。
 */
const getStuduinoWriteState = (state) => {
    const s = state.scratchGui.studuinoMode || initialState;
    return { visible: Boolean(s.writeVisible) };
};

/**
 * 右の列で、練習用の基板の代わりにステージとスプライトの一覧を見せる / 練習用の基板にもどす（#3103）。
 * @param {boolean} shown - ステージと一覧を見せるなら true。
 * @returns {object} action
 */
const setStuduinoStageShown = (shown) => ({ type: SET_STAGE_SHOWN, shown });

/**
 * 右の列で、練習用の基板の代わりにステージとスプライトの一覧を見せているか（#3103）。
 * @param {object} state - redux の state。
 * @returns {boolean} 見せていれば true。
 */
const isStuduinoStageShown = (state) =>
    Boolean(state.scratchGui.studuinoMode && state.scratchGui.studuinoMode.stageShown);

/**
 * 右の列を Studuino モードの形（基板、または札で見せたステージと一覧）にするか（#3103）。
 * Studuino モードで、コンソールを出していない（コンソールを出せばコンソールだけ）、日本語タブでない、
 * 全画面・プレーヤーでもないとき。
 * 日本語タブは Studuino モードと重ねない（containers/studuino-japanese-guard.jsx がコードタブへ移す）。日本語の誤りで
 * 移れずに残ったときは、日本語タブの右の列のまま（日本語タブの右の列は子を札の後ろに隠すので、基板を出すと
 * ステージも基板も見えない空の列になる）。
 * @param {object} state - redux の state。
 * @returns {boolean} Studuino モードの形にするなら true。
 */
const isStuduinoColumnActive = (state) => {
    const gui = state.scratchGui;
    if (!gui || !gui.studuinoMode || !isStuduinoMode(state)) return false;
    if (gui.smalrubyConsole && gui.smalrubyConsole.visible) return false;
    if (gui.editorTab && gui.editorTab.activeTabIndex === JAPANESE_TAB_INDEX) return false;
    const mode = gui.mode || {};
    return !mode.isFullScreen && !mode.isPlayerOnly;
};

/**
 * 練習用の基板を右の列に出すか（#3103・docs/design-system/code-tab.md「Studuino モードの右の列」）。
 * 右の列が Studuino モードの形で（`isStuduinoColumnActive`）、ステージと一覧を見せていないとき。
 * ステージ（containers/stage.jsx）はこれで隠れ、右の列は基板になる。
 * @param {object} state - redux の state。
 * @returns {boolean} 右の列に出すなら true。
 */
const isStuduinoBoardInColumn = (state) => isStuduinoColumnActive(state) && !isStuduinoStageShown(state);

/**
 * 右の列で、基板の代わりにステージと一覧を見せていて、下に「練習用の基板にもどす」の札を出すか（#3103）。
 * @param {object} state - redux の state。
 * @returns {boolean} 札を出すなら true。
 */
const isStuduinoBackStripVisible = (state) => isStuduinoColumnActive(state) && isStuduinoStageShown(state);

export {
    reducer as default,
    isStuduinoBackStripVisible,
    isStuduinoBoardInColumn,
    isStuduinoStageShown,
    setStuduinoStageShown,
    closeStuduinoWrite,
    getStuduinoWriteState,
    openStuduinoWrite,
    closeStuduinoSwitchDialog,
    getStuduinoSwitchDialog,
    openStuduinoSwitchDialog,
    closeStuduinoLessonGuard,
    getStuduinoLessonGuard,
    openStuduinoLessonGuard,
    getStuduinoPendingSettings,
    setStuduinoPendingSettings,
    hideStuduinoNormalModeMarks,
    isStuduinoNormalModeMarksVisible,
    showStuduinoNormalModeMarks,
    initialState as studuinoModeInitialState,
    SET_SETTINGS,
    closeStuduinoPortSettings,
    isStuduinoPortSettingsVisible,
    openStuduinoPortSettings,
    getStuduinoModeSettings,
    isStuduinoMode,
    setStuduinoModeSettings,
};
