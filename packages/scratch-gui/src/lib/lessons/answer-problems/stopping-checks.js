// 画面の VM と判定の記録（run-program.js）の両方で、その行で止めるまちがい。
import { japaneseName, shownIndex } from '../../dncl/dncl-runtime-warnings';

// 見張り（scratch-vm の runtime-checks）の id → 記録に残す文。止める種類は、ここだけで決める
const STOP_MESSAGES = {
    C1: ({ kind, index, length, name }, indexBase) => {
        const what = kind === 'string' ? '文字列' : `配列「${japaneseName(name)}」`;
        if (length === 0) return `${what}は空なので、値を取り出せません。`;
        const last = length - 1 + indexBase;
        const shown = shownIndex(index, indexBase);
        return `${what}の番号が ${shown} になりました。使える番号は ${indexBase} から ${last} までです。`;
    },
    C3: () => '0 で割ることはできません。',
};

/** 止めるまちがいの id。レッスンのプログラムを画面で動かすときに、見張りへ渡す。 */
export const STOPPING_CHECKS = Object.freeze(Object.keys(STOP_MESSAGES));

/**
 * 止まった理由の文。
 * @param {string} checkId - 見張りの id。
 * @param {object} values - 見張りの知らせの値。
 * @param {number} indexBase - 番号の始まり（0 か 1）。
 * @returns {?string} 文。止めないまちがいなら null。
 */
export const stopMessageOf = (checkId, values, indexBase) =>
    STOPPING_CHECKS.includes(checkId) ? STOP_MESSAGES[checkId](values, indexBase) : null;
