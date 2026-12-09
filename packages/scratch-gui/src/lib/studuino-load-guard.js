// 計測と制御のコース（通常モード専用・#3094）の途中に、Studuino モードの作品をファイル（コンピューター・Google ドライブ・#3111）・
// URL・クラスの課題（#3123）から読みこむ入口をふさぐ。設計は docs/studuino-mode/README.md の「計測と制御のコースとは重ねない」。
//
// 作品を VM に読みこむ前に、作品の project.json の extensionStorage（Studuino の設定）を読んで動かし方を調べる。
// Studuino モードの作品なら、#3094 の確かめのダイアログ（種類 load）で聞き、答えが出るまで読みこみを待つ。
//   - ［レッスンをおえて開く］: レッスンを閉じてから、ふだんどおり読みこむ（containers/studuino-lesson-guard.jsx）
//   - ［やめる］: 読みこまない（いまの作品とレッスンはそのまま）
// ダイアログの答えは redux に置けない（約束の resolve は関数）ので、このモジュールが 1 つだけ持つ。
import { normalizeSettings } from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import JSZip from 'jszip';
import { openStuduinoLessonGuard } from '../reducers/studuino-mode';
import { loadProjectGuard } from './studuino-lesson-guard';
import { STUDUINO_EXTENSION_ID, isStuduinoModeSettings } from './studuino-mode';

/**
 * 作品の JSON の Studuino の設定が Studuino モードか（VM が読みこむときと同じ正規化を通す。知らない版は通常モード）。
 * @param {?object} json - 作品の JSON。
 * @returns {boolean} Studuino モードなら true。
 */
const isStuduinoModeJson = (json) => {
    const storage = json && typeof json === 'object' ? json.extensionStorage : null;
    const raw = storage && typeof storage === 'object' ? storage[STUDUINO_EXTENSION_ID] : null;
    return isStuduinoModeSettings(normalizeSettings(raw));
};

/**
 * バイト列を作品の JSON にする（sb3 の zip なら中の project.json、そうでなければ JSON の文字列として読む）。
 * @param {Uint8Array} bytes - 作品のバイト列。
 * @returns {Promise<object>} 作品の JSON。
 */
const jsonFromBytes = (bytes) => {
    // zip は PK で始まる
    if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
        return JSZip.loadAsync(bytes).then((zip) => {
            // VM（scratch-parser の unzip）と同じく、直下か 1 段のフォルダの中の project.json を読む
            const file = zip.file(/^([^/]*\/)?project\.json$/)[0];
            if (!file) return null;
            return file.async('string').then(JSON.parse);
        });
    }
    return Promise.resolve().then(() => JSON.parse(new TextDecoder().decode(bytes)));
};

/**
 * 読みこもうとしている作品が Studuino モードか。読めないもの（sb2・こわれたファイル）は false にして、
 * 読みこみはふだんどおり進める（失敗はそちらで知らせる）。
 * @param {ArrayBuffer|Uint8Array|string|object} projectData - 作品（VM の loadProject に渡すもの）。
 * @returns {Promise<boolean>} Studuino モードなら true。
 */
const isStuduinoModeProject = (projectData) =>
    Promise.resolve()
        .then(() => {
            if (projectData instanceof ArrayBuffer) return jsonFromBytes(new Uint8Array(projectData));
            if (ArrayBuffer.isView(projectData)) {
                return jsonFromBytes(
                    new Uint8Array(projectData.buffer, projectData.byteOffset, projectData.byteLength),
                );
            }
            if (typeof projectData === 'string') return JSON.parse(projectData);
            return projectData;
        })
        .then(isStuduinoModeJson)
        .catch(() => false);

// 答えを待っている約束の resolve（無ければ null）
let pendingAnswer = null;

/**
 * 作品を読みこむ前の確かめのダイアログを開き、答えを待つ。答えるまえにもう一度聞いたら、前のものは読みこまない。
 * @param {Function} dispatch - redux の dispatch。
 * @param {{kind: string, courseId: string}} guard - loadProjectGuard の戻り値。
 * @returns {Promise<boolean>} 読みこむ（レッスンをおえて開く）なら true。
 */
const askStuduinoLoad = (dispatch, guard) => {
    if (pendingAnswer) pendingAnswer(false);
    return new Promise((resolve) => {
        pendingAnswer = resolve;
        dispatch(openStuduinoLessonGuard(guard));
    });
};

/**
 * 確かめのダイアログの答え（containers/studuino-lesson-guard.jsx が呼ぶ）。
 * @param {boolean} load - 読みこむなら true。
 */
const answerStuduinoLoad = (load) => {
    const resolve = pendingAnswer;
    pendingAnswer = null;
    if (resolve) resolve(Boolean(load));
};

/**
 * 作品を読みこんでよいか。通常モード専用のコースの途中に Studuino モードの作品を読みこもうとしたときだけ聞く。
 * コースの外なら作品を読まずにすぐ進める。
 * @param {object} input - いまの状態。
 * @param {?string} input.courseId - 開いている通常モード専用のコースの id（無ければ null）。
 * @param {Function} input.readProjectData - 作品を返す関数（値か約束）。コースの途中のときだけ呼ぶ。
 * @param {Function} input.ask - 聞く関数（guard を受けて、読みこむなら true の約束を返す）。
 * @returns {Promise<boolean>} 読みこむなら true。
 */
const confirmStuduinoProjectLoad = ({ courseId, readProjectData, ask }) => {
    if (!courseId) return Promise.resolve(true);
    return Promise.resolve()
        .then(readProjectData)
        .then(isStuduinoModeProject, () => false)
        .then((studuinoProject) => {
            const guard = loadProjectGuard({ courseId, studuinoProject });
            return guard ? ask(guard) : true;
        });
};

/**
 * File を ArrayBuffer にして読む（コンピューターから読みこむとき）。
 * @param {Blob} file - 選んだファイル。
 * @returns {Promise<ArrayBuffer>} 中身。
 */
const readFileAsArrayBuffer = (file) =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(file);
    });

export {
    answerStuduinoLoad,
    askStuduinoLoad,
    confirmStuduinoProjectLoad,
    isStuduinoModeProject,
    readFileAsArrayBuffer,
};
