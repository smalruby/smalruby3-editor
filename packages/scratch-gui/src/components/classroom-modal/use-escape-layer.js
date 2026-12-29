import React, { useCallback, useContext, useEffect, useRef } from 'react';
import { nextEscapeOrder } from '../../lib/classroom-escape-layers.js';

/**
 * The list of open layers of the teacher's class management (#3484). Only the
 * teacher's screen provides it; elsewhere (the student's class screen) the
 * parts do not take Escape.
 */
const EscapeLayersContext = React.createContext(null);

/**
 * The element an option names: a ref, a function that returns it, or nothing.
 * @param {?(object|Function)} opener - the option
 * @returns {?Element} the element
 */
const resolveOpener = (opener) => {
    if (!opener) return null;
    if (typeof opener === 'function') return opener();
    return opener.current || null;
};

/**
 * Lets Escape close this part while it is open, in the teacher's class
 * management (#3484). Escape closes only the part opened last, then puts the
 * focus back on what opened it: `options.opener` (a ref or a function that
 * returns the element), or else the element focused when the part opened.
 * Outside the teacher's screen the key does nothing.
 * The returned function is for the part's［キャンセル］: it closes the part the same way as
 * Escape, with the focus going back (the pressed button goes away with the part; #5482).
 * @param {boolean} open - whether the part is open
 * @param {Function} onClose - closes it (the same as its［キャンセル］or ✕)
 * @param {object} [options] - options
 * @param {?(object|Function)} [options.opener] - what opened it, for the focus
 * @returns {Function} closes the part and gives the focus back
 */
const useEscapeLayer = (open, onClose, options = {}) => {
    const layers = useContext(EscapeLayersContext);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const openerRef = useRef(options.opener);
    openerRef.current = options.opener;
    // Taken while rendering, when the part opens: before a field in it takes the
    // focus (autoFocus), and parents before children (see nextEscapeOrder).
    const openedRef = useRef(null);
    if (open && !openedRef.current) {
        openedRef.current = {
            order: nextEscapeOrder(),
            focused: typeof document === 'undefined' ? null : document.activeElement,
        };
    } else if (!open && openedRef.current) {
        openedRef.current = null;
    }
    const layerRef = useRef(null);
    useEffect(() => {
        if (!open || !openedRef.current) return () => {};
        const opened = openedRef.current;
        const layer = {
            order: opened.order,
            escaped: false,
            close: () => {
                layer.escaped = true;
                onCloseRef.current();
            },
        };
        layerRef.current = layer;
        const remove = layers ? layers.add(layer) : null;
        return () => {
            layerRef.current = null;
            if (remove) remove();
            if (!layer.escaped) return;
            const target = resolveOpener(openerRef.current) || opened.focused;
            if (!target || target === document.body || !target.isConnected) return;
            if (typeof target.focus === 'function') target.focus();
        };
    }, [layers, open]);
    return useCallback(() => {
        if (layerRef.current) layerRef.current.close();
    }, []);
};

export { EscapeLayersContext };
export default useEscapeLayer;
