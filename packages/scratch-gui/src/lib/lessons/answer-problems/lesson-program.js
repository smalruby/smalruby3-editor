// === Smalruby: This file is Smalruby-specific (answer problems: the program shown in the Japanese tab) ===
// 答えを書く問題のあいだ、右の列のレッスンの欄（components/lesson-answer/）が、日本語タブのエディタ（containers/ruby-tab.jsx）
// に見せるプログラム。関数を含むので Redux には入れない。開いている問題は 1 つなので、置き場も 1 つ。
import { useEffect, useRef, useSyncExternalStore } from 'react';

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
 * 見せるプログラムを替える。null でおわる。
 * @param {?object} program - プログラム。
 */
export const publishLessonProgram = (program) => {
    if (program) isDiscarded = false;
    if (program === shown) return;
    shown = program;
    listeners.forEach((listener) => listener());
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
 * @param {function(string): void} onKeep - 残す本文を受け取る。
 */
export const useKeptLessonProgram = (program, onKeep) => {
    const lastRef = useRef(null);
    useEffect(() => {
        const last = lastRef.current;
        lastRef.current = program;
        if (!program && last && !isDiscarded) onKeep(last.finalSource);
    });
};
