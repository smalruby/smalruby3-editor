/**
 * Form values that live through a hide of class management (#3235).
 *
 * Hiding class management (Esc,「← エディタに戻る」) keeps its container mounted but
 * unmounts the screen, so a form's own useState starts over when the teacher comes
 * back with「クラス管理に戻る」. The container keeps a draft store (a Map) for the
 * form instead: the form reads its values from it when it mounts again and writes
 * every change to it.
 */
import { useEffect, useRef, useState } from 'react';

const resolve = (initial) => (typeof initial === 'function' ? initial() : initial);

/**
 * Like useState, but kept in `store` under `key`: a remount with the same store
 * starts from the value set before. Without a store it is plain useState.
 * @param {Map|null} store - the draft store kept by the container, or null
 * @param {string} key - the name of the value in the store
 * @param {*} initial - the first value (or a function returning it) when the store has none
 * @returns {Array} [value, setValue]
 */
const useKeptState = (store, key, initial) => {
    const [value, setValue] = useState(() => (store && store.has(key) ? store.get(key) : resolve(initial)));
    useEffect(() => {
        if (store) store.set(key, value);
    }, [store, key, value]);
    return [value, setValue];
};

/**
 * A draft store for one form opened for `owner` (the assignment to share, the post
 * to broaden). The same owner keeps the same store; another owner, or closing
 * (no owner) and opening again, starts a new, empty one. Call it in the container
 * that stays mounted while class management is hidden.
 * @param {object|null} owner - what the form is open for, or null when it is closed
 * @returns {Map|null} the store, or null without an owner
 */
const useDraftStore = (owner) => {
    const ref = useRef({ owner: null, store: null });
    if (ref.current.owner !== owner) {
        ref.current = { owner, store: owner ? new Map() : null };
    }
    return ref.current.store;
};

export { useDraftStore, useKeptState };
