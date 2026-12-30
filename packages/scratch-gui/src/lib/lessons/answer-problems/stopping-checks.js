// 画面の VM と判定の記録（run-program.js）の両方で、その行で止めるまちがい。
import { japaneseName, shownIndex } from '../../dncl/dncl-runtime-warnings';

// 見張り（scratch-vm の runtime-checks）の id → 記録に残す理由。止める種類は、ここだけで決める
const STOP_REASONS = {
    C1: ({ kind, index, length, name }, indexBase) => {
        const what = kind === 'string' ? { kind: 'string', name: null } : { kind: 'list', name: japaneseName(name) };
        if (length === 0) return { key: 'reason.empty', values: what };
        return {
            key: 'reason.indexOutOfRange',
            values: {
                ...what,
                index: shownIndex(index, indexBase),
                first: String(indexBase),
                last: String(length - 1 + indexBase),
            },
        };
    },
    C3: () => ({ key: 'reason.divisionByZero', values: {} }),
};

/** 止めるまちがいの id。レッスンのプログラムを画面で動かすときに、見張りへ渡す。 */
export const STOPPING_CHECKS = Object.freeze(Object.keys(STOP_REASONS));

/**
 * 止まった理由。文は、画面の言葉で作る（answer.locale.js）。
 * @param {string} checkId - 見張りの id。
 * @param {object} values - 見張りの知らせの値。
 * @param {number} indexBase - 番号の始まり（0 か 1）。
 * @returns {?{key: string, values: object}} 文言のキー（`gui.lessons.answer.` の後ろ）と値。止めないまちがいなら null。
 */
export const stopReasonOf = (checkId, values, indexBase) =>
    STOPPING_CHECKS.includes(checkId) ? STOP_REASONS[checkId](values, indexBase) : null;
