// 保存先（save target）: いま画面にある作品を、どこへ保存するか（#3388・#3510）。
//   - kind は none（つながっていない）・computer（パソコンのファイル）・googleDrive（Google ドライブのファイル）のどれか 1 つ。
//   - ファイルのつながり（FileSystemFileHandle）は直列化できないので、ここには置かない（lib/save-target.js が持つ）。
//   - problem は自動保存を止めた理由（#3512）。つなぎなおす・作品が差しかわる・書けたら外れる。
//   - Google ドライブのつながりの正は googleDriveFile。ここはその写しを持ち、2 つに同時につながらないようにする。
//   - 決まりの正は docs/computer-file/README.md の「保存先（save target）の決まり」。
import { CLEAR_GOOGLE_DRIVE_FILE, SET_GOOGLE_DRIVE_FILE } from './google-drive-file';

const PROJECT_LOADED = 'scratch-gui/saveTarget/PROJECT_LOADED';
const CONNECT_COMPUTER = 'scratch-gui/saveTarget/CONNECT_COMPUTER';
const DISCONNECT = 'scratch-gui/saveTarget/DISCONNECT';
const SET_STATUS = 'scratch-gui/saveTarget/SET_STATUS';
const SET_DIRTY_COUNT = 'scratch-gui/saveTarget/SET_DIRTY_COUNT';
const SET_PROBLEM = 'scratch-gui/saveTarget/SET_PROBLEM';

const SAVE_TARGET_NONE = 'none';
const SAVE_TARGET_COMPUTER = 'computer';
const SAVE_TARGET_GOOGLE_DRIVE = 'googleDrive';

const SAVE_STATUS_IDLE = 'idle';
const SAVE_STATUS_SAVING = 'saving';
const SAVE_STATUS_ERROR = 'error';

// 自動保存を止めた理由（#3512）。止めているあいだは「直ちに保存」を出し、押して書けたら外す
const SAVE_PROBLEM_PERMISSION = 'permission'; // 書きこみの許可が無い（聞けなかった・断った・取り消した・C1〜C3）
const SAVE_PROBLEM_CONFLICT = 'conflict'; // ほかのタブ・アプリがファイルを変えた（B5・B6）
const SAVE_PROBLEM_MISSING = 'missing'; // ファイルが見つからない（消した・名前を変えた・B6）
const SAVE_PROBLEM_FAILED = 'failed'; // 書きこみに失敗した（読み取り専用・容量の不足・C7・B9）

const initialState = {
    kind: SAVE_TARGET_NONE,
    name: null,
    generation: 0,
    status: SAVE_STATUS_IDLE,
    dirtyCount: 0,
    problem: null,
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case PROJECT_LOADED:
            // 作品が差しかわったら、既定で外す（つなぐのは、読み込みを名乗った側だけ）
            return {
                ...initialState,
                generation: action.generation,
            };
        case CONNECT_COMPUTER:
            return {
                ...state,
                kind: SAVE_TARGET_COMPUTER,
                name: action.name || null,
                status: SAVE_STATUS_IDLE,
                dirtyCount: typeof action.dirtyCount === 'number' ? action.dirtyCount : state.dirtyCount,
                problem: null,
            };
        case DISCONNECT:
            return {
                ...state,
                kind: SAVE_TARGET_NONE,
                name: null,
                status: SAVE_STATUS_IDLE,
                problem: null,
            };
        case SET_STATUS:
            return { ...state, status: action.status };
        case SET_DIRTY_COUNT:
            return { ...state, dirtyCount: action.dirtyCount };
        case SET_PROBLEM:
            return { ...state, problem: action.problem || null };
        case SET_GOOGLE_DRIVE_FILE:
            return {
                ...state,
                kind: SAVE_TARGET_GOOGLE_DRIVE,
                name: action.fileName || null,
                status: SAVE_STATUS_IDLE,
                problem: null,
            };
        case CLEAR_GOOGLE_DRIVE_FILE:
            if (state.kind !== SAVE_TARGET_GOOGLE_DRIVE) return state;
            return { ...state, kind: SAVE_TARGET_NONE, name: null, status: SAVE_STATUS_IDLE, problem: null };
        default:
            return state;
    }
};

/**
 * 作品が差しかわった（VM の PROJECT_LOADED）。
 * @param {number} generation - 新しい世代。
 * @param {object} [options] - options
 * @param {boolean} [options.restored] - 読み込みに失敗して、前の作品を読み直した（開いている作品は同じ）。
 * @returns {object} action
 */
const saveTargetProjectLoaded = (generation, { restored = false } = {}) => ({
    type: PROJECT_LOADED,
    generation,
    ...(restored ? { restored } : {}),
});

/**
 * パソコンのファイルにつながった。
 * @param {string} name - ファイルの名前。
 * @param {number} [dirtyCount] - まだ書いていない変更の数（省くと、いまのまま）。
 * @returns {object} action
 */
const connectComputerSaveTarget = (name, dirtyCount) => ({ type: CONNECT_COMPUTER, name, dirtyCount });

/**
 * パソコンのファイルとのつながりを外した。
 * @returns {object} action
 */
const disconnectSaveTarget = () => ({ type: DISCONNECT });

/**
 * 保存の状態。
 * @param {string} status - idle / saving / error。
 * @returns {object} action
 */
const setSaveTargetStatus = (status) => ({ type: SET_STATUS, status });

/**
 * まだ書いていない変更の数。
 * @param {number} dirtyCount - 変更の数。
 * @returns {object} action
 */
const setSaveTargetDirtyCount = (dirtyCount) => ({ type: SET_DIRTY_COUNT, dirtyCount });

/**
 * 自動保存を止めた理由（止めていなければ null）。
 * @param {?string} problem - permission / conflict / missing / failed。
 * @returns {object} action
 */
const setSaveTargetProblem = (problem) => ({ type: SET_PROBLEM, problem });

/**
 * redux の state から保存先を取り出す。
 * @param {object} state - redux の state。
 * @returns {object} 保存先。
 */
const getSaveTarget = (state) => (state && state.scratchGui && state.scratchGui.saveTarget) || initialState;

export {
    reducer as default,
    initialState as saveTargetInitialState,
    SAVE_TARGET_NONE,
    SAVE_TARGET_COMPUTER,
    SAVE_TARGET_GOOGLE_DRIVE,
    SAVE_STATUS_IDLE,
    SAVE_STATUS_SAVING,
    SAVE_STATUS_ERROR,
    SAVE_PROBLEM_PERMISSION,
    SAVE_PROBLEM_CONFLICT,
    SAVE_PROBLEM_MISSING,
    SAVE_PROBLEM_FAILED,
    saveTargetProjectLoaded,
    connectComputerSaveTarget,
    disconnectSaveTarget,
    setSaveTargetStatus,
    setSaveTargetDirtyCount,
    setSaveTargetProblem,
    getSaveTarget,
};
