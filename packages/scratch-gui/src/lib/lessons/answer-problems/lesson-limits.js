// === Smalruby: This file is Smalruby-specific (answer problems: what can be used during a lesson) ===
// 答えを書く問題のあいだ、エディタのどこを使えるか。問題のデータの `limits` に書く（docs/lessons/README.md の「使えるタブと命令一覧」）。
//   tabs: 使えるタブ（TAB_NAMES）。プログラムと答えの欄は日本語タブに出すので、`japanese` は必ず入れる
//   commandList: 命令一覧を開けるか
// コースに書くと、そのコースの全部の問題に効く。問題に書いた項目は、コースのものに替わる。
import {
    BLOCKS_TAB_INDEX,
    COSTUMES_TAB_INDEX,
    JAPANESE_TAB_INDEX,
    RUBY_TAB_INDEX,
    SOUNDS_TAB_INDEX,
} from '../../../reducers/editor-tab';

const TAB_INDEXES = Object.freeze({
    code: BLOCKS_TAB_INDEX,
    costumes: COSTUMES_TAB_INDEX,
    sounds: SOUNDS_TAB_INDEX,
    ruby: RUBY_TAB_INDEX,
    japanese: JAPANESE_TAB_INDEX,
});

/** データに書くタブの名前。 */
export const TAB_NAMES = Object.freeze(Object.keys(TAB_INDEXES));

/**
 * 問題のあいだ使えるもの。
 * @param {object} course - 問題のコース。
 * @param {object} step - 問題。
 * @returns {{tabs: Array<string>, commandList: boolean}} 使えるタブの名前と、命令一覧を開けるか。
 */
export const limitsOf = (course, step) => ({ ...course.limits, ...step.limits });

/**
 * そのタブを使えるか。
 * @param {{tabs: Array<string>}} limits - `limitsOf` の結果。
 * @param {number} tabIndex - タブ（reducers/editor-tab.js）。
 * @returns {boolean} 使えるなら true。
 */
export const isTabAllowed = ({ tabs }, tabIndex) => tabs.some((name) => TAB_INDEXES[name] === tabIndex);
