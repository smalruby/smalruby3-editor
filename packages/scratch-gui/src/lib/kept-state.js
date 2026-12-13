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

/**
 * A store for a screen's own state (which screen is open, what was typed) that lives only
 * through a hide of class management (#3243). The container keeps `memory`
 * (`{hidden, stores}`) and sets `hidden` before the screen unmounts for a hide; the screen
 * gets the same store back under `name` when it is shown again. When the screen unmounts
 * while shown (the teacher moved to another screen, logged out), its store is forgotten,
 * so the next time it starts from the beginning.
 * @param {{hidden: boolean, stores: Map}|null} memory - kept by the container, or null
 * @param {string} name - the screen (and what it is for, e.g. `board:<groupId>`)
 * @returns {Map|null} the store for useKeptState, or null without a memory
 */
const useHideStore = (memory, name) => {
    // Another name (another class) while mounted takes its own store.
    const ref = useRef({ memory: null, name: null, store: null });
    if (ref.current.memory !== memory || ref.current.name !== name) {
        // Only read here: the effect below puts a new store in `memory` once it is mounted,
        // so a render that React throws away leaves nothing behind in the container.
        const store = memory ? memory.stores.get(name) || new Map() : null;
        ref.current = { memory, name, store };
    }
    const store = ref.current.store;
    useEffect(() => {
        if (!memory || !store) return;
        memory.stores.set(name, store);
        return () => {
            if (!memory.hidden) memory.stores.delete(name);
        };
    }, [memory, name, store]);
    return store;
};

/**
 * Forget what was kept through a hide when the screen changed while hidden (#3258).
 *
 * `useHideStore` forgets a screen's store when the screen unmounts while shown. A screen
 * that was hidden, and then left while hidden (logged out, another class chosen), never
 * unmounts while shown, so its store would stay and come back the next time that screen
 * opens, much later. The container remembers where it was (`where`: the phase and the
 * class) when it was hidden, and when it is shown again somewhere else, `forget` runs
 * before the screens render. This is decided at the show itself, so a screen that mounts
 * a little later (a class list still loading) never loses what it should keep.
 * A `where` of null is a place where nothing is decided yet (the login expired: the same
 * teacher logging in again comes back to the screen with everything kept, #1990): the
 * decision waits for the next place shown. A move while shown is left to the screens:
 * they forget their own stores.
 * @param {boolean} visible - the screen is shown
 * @param {?string} where - which screen is open (the phase and what it is for), or null
 *     while it is not decided yet
 * @param {Function} forget - drops every store kept for a hide
 */
const useForgetIfMovedWhileHidden = (visible, where, forget) => {
    // Set and read during render, like the `hidden` flags: the screens read their stores
    // while rendering, so the forgetting must come first.
    const hideRef = useRef({ pending: false, at: null });
    const hide = hideRef.current;
    if (!visible) {
        if (!hide.pending) {
            hide.pending = true;
            hide.at = where;
        }
    } else if (hide.pending && where !== null) {
        hide.pending = false;
        if (hide.at !== where) forget();
    }
};

export { useDraftStore, useForgetIfMovedWhileHidden, useHideStore, useKeptState };
