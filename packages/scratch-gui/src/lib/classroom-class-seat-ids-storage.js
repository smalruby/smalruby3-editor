/**
 * クラスごとの classSeatId（EPIC #2704）を localStorage に残す。同じクラスの課題に同じ出席番号で
 * 参加し直したとき、前に入った課題へ戻れるようにするため。判断は classroom-class-assignments.js。
 */
import {
    forgetClassSeatIdIn,
    parseClassSeatIds,
    recallClassSeatIdFrom,
    rememberClassSeatIdIn,
} from './classroom-class-assignments.js';

const STORAGE_KEY = 'smalruby:classroom:classSeatIds';

const readIds = () => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return {};
        return parseClassSeatIds(window.localStorage.getItem(STORAGE_KEY));
    } catch {
        return {};
    }
};

const writeIds = (ids) => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    } catch {
        // ignore quota errors and blocked storage
    }
};

/**
 * @param {?string} groupId - クラス
 * @param {number} seatNumber - 参加する出席番号
 * @returns {?string} 同じ番号のときだけ印
 */
const loadClassSeatId = (groupId, seatNumber) => recallClassSeatIdFrom(readIds(), groupId, seatNumber);

/**
 * @param {?string} groupId - クラス
 * @param {number} seatNumber - 出席番号
 * @param {?string} classSeatId - 参加・移ったときの応答の印
 */
const saveClassSeatId = (groupId, seatNumber, classSeatId) => {
    if (!groupId || !classSeatId) return;
    writeIds(rememberClassSeatIdIn(readIds(), groupId, seatNumber, classSeatId));
};

/**
 * @param {?string} groupId - クラス
 * @param {number} seatNumber - 空けた番号
 */
const clearClassSeatId = (groupId, seatNumber) => {
    if (!groupId) return;
    writeIds(forgetClassSeatIdIn(readIds(), groupId, seatNumber));
};

export { STORAGE_KEY as CLASS_SEAT_IDS_STORAGE_KEY, clearClassSeatId, loadClassSeatId, saveClassSeatId };
