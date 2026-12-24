// チャレンジを開くときの準備（apply-setup.js に渡す setup を作る）。
// コースの言語からタブと Ruby モードの既定を決め、コースの setup、チャレンジの setup の順に上書きする。
import { LANGUAGES } from './courses';

// 言語ごとの既定。ブロックのコースはコードタブ、Ruby のコースはルビータブ、DNCL のコースは日本語タブで始める。
// Ruby のコースは version 2 の命令（`when_flag_clicked do` など）で書くので、Ruby の版も 2 にする（#3045）
const DEFAULT_SETUP_BY_LANGUAGE = {
    [LANGUAGES.BLOCKS]: { tab: 'code' },
    [LANGUAGES.RUBY]: { tab: 'ruby', rubyMode: 'ruby', rubyVersion: 2 },
    [LANGUAGES.DNCL]: { tab: 'japanese', rubyMode: 'dncl' },
};

/**
 * チャレンジに適用する setup（`lib/lessons/apply-setup.js` の applySetup に渡す形）。
 * @param {object} course - チャレンジが入っているコース（`language` と `setup` を見る）。
 * @param {object} challenge - チャレンジ（`setup` は null でもよい）。
 * @returns {object} タブ・Ruby モード・拡張機能などの setup。
 */
export const setupForChallenge = (course, challenge) => ({
    ...(DEFAULT_SETUP_BY_LANGUAGE[course.language] || {}),
    // コースの setup（小学生向けの Ruby のコースのふりがなモードなど・#3045）
    ...(course.setup || {}),
    ...(challenge.setup || {}),
});

/**
 * 「プログラムを入れる」でプログラムを見せる言語（どのタブを開くか）。ふつうはコースの言語。日本語のコースでも、
 * 日本語モードで始めないチャレンジ（日本語で書けない TM2Scratch のブロックを使う H8 のレッスン 1）は、
 * 日本語タブを使えないので、ブロック（コードタブ）にする。
 * @param {object} course - チャレンジが入っているコース。
 * @param {object} challenge - チャレンジ。
 * @returns {string} `LANGUAGES` の値。
 */
export const insertLanguageFor = (course, challenge) =>
    course.language === LANGUAGES.DNCL && setupForChallenge(course, challenge).rubyMode !== 'dncl'
        ? LANGUAGES.BLOCKS
        : course.language;
