// === Smalruby: This file is Smalruby-specific (answer problems: the program shown in the Japanese tab) ===
// 答えを書く問題のあいだ、右の列のレッスンの欄（components/lesson-answer/）が、日本語タブのエディタ（containers/ruby-tab.jsx）
// に見せるプログラム。関数を含むので Redux には入れない。開いている問題は 1 つなので、置き場も 1 つ。
import { useEffect, useRef, useSyncExternalStore } from 'react';
import log from '../../log';

let shown = null;
let isDiscarded = false;
const listeners = new Set();

const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** @returns {?object} いま見せているプログラム（形は components/lesson-answer/lesson-answer.jsx の `shown`）。無ければ null。 */
export const getLessonProgram = () => shown;

/**
 * 日本語タブが見えたときに、フォーカスをエディタへ移さず、右の列に残すか。次の問題を始めると、新しい作品を作るあいだに
 * コードタブをいちど通るので、そのたびにエディタがフォーカスを取ると、右の列の問題文・時計・答えの欄の外に出てしまう。
 * @returns {boolean} 右の列に残すか。
 */
export const isFocusKeptByLesson = () => Boolean(shown && shown.keepsFocus);

/**
 * 見せるプログラムを替える。null でおわる。
 * @param {?object} program - プログラム。
 */
export const publishLessonProgram = (program) => {
    if (program) isDiscarded = false;
    if (program === shown) return;
    shown = program;
    listeners.forEach((listener) => listener());
};

// 見せているプログラムを画面の VM で動かす関数（containers/ruby-tab.jsx が入れる）
let runner = null;

/**
 * 動かす関数を入れる。
 * @param {function(): void} run - いま見せているプログラムを、日本語タブの ▶ と同じ道で動かす。
 * @returns {function(): void} 外す関数。
 */
export const setLessonRunner = (run) => {
    runner = run;
    return () => {
        if (runner === run) runner = null;
    };
};

/** いま見せているプログラムを、画面の VM で動かす（日本語タブの ▶ と同じ道）。動いていれば、はじめから動かし直す。 */
export const runLessonProgram = () => {
    if (runner) runner();
};

// 見せているプログラムを作品に入れる関数（containers/ruby-tab.jsx が入れる）
let putter = null;

/**
 * 作品に入れる関数を入れる。
 * @param {function(): Promise<boolean>} put - ふだんの日本語タブと同じ変換で、作品に入れる。
 * @returns {function(): void} 外す関数。
 */
export const setLessonPutter = (put) => {
    putter = put;
    return () => {
        if (putter === put) putter = null;
    };
};

/**
 * 答えを書く問題のあいだなら、いまおえたら残るプログラムを作品に入れる。ふだんは変換しないで保存する所（不具合の報告・
 * 先生のひな形）で、保存の前に呼ぶ。ほかの保存と提出は、自分で変換する（lib/ruby-to-blocks-converter-hoc.jsx）ので要らない。
 * @returns {Promise<boolean>} 保存してよいか。書いたものを作品に入れられなかったときだけ false（例外は投げない）。
 */
export const putLessonProgramInProject = async () => {
    if (!shown || !putter) return true;
    try {
        return await putter();
    } catch (error) {
        log.warn('[lesson-program] the program could not be put in the project:', error);
        return false;
    }
};

/** おわっても、日本語タブにプログラムを残さない（ほかの作品を開いたとき）。 */
export const discardLessonProgram = () => {
    isDiscarded = true;
};

/** @returns {?object} 見せているプログラム。 */
export const useLessonProgram = () => useSyncExternalStore(subscribe, getLessonProgram);

const isShown = () => shown !== null;

/** @returns {boolean} 答えを書く問題を開いているか（書くたびに描き直さなくてよい部品で使う）。 */
export const useIsLessonProgramShown = () => useSyncExternalStore(subscribe, isShown);

/**
 * レッスンがおわったときに、残すプログラムを 1 回だけ渡す。
 * @param {?object} program - 見せているプログラム。
 * @param {function(string, object): void} onKeep - 残す本文と、おわる前に見せていたプログラムを受け取る。
 * @param {function(): void} onDiscard - 残さずにおわった（ほかの作品を開いたとき）。
 */
export const useKeptLessonProgram = (program, onKeep, onDiscard) => {
    const lastRef = useRef(null);
    useEffect(() => {
        const last = lastRef.current;
        lastRef.current = program;
        if (program || !last) return;
        if (isDiscarded) onDiscard();
        else onKeep(last.finalSource, last);
    });
};
