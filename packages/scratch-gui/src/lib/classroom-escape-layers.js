/**
 * What is open over the teacher's class management, for Escape (#3484).
 *
 * Each part that opens over the screen (a ⋮ menu, a confirmation, a small
 * dialog, a floating panel, the projector screen) adds itself here while it is
 * open. Escape closes only the innermost one: the one opened last. Nothing open
 * means Escape does nothing (class management stays shown).
 */

/**
 * A new, empty list of open layers.
 * @returns {{add: Function, top: Function, size: Function}} the list
 *   - add(layer): adds a layer `{order: number, close: Function}`; returns a function that removes it
 *   - top(): the layer opened last (the largest order), or null
 *   - size(): how many layers are open
 */
const createEscapeLayers = () => {
    const layers = [];
    return {
        add(layer) {
            layers.push(layer);
            return () => {
                const i = layers.indexOf(layer);
                if (i >= 0) layers.splice(i, 1);
            };
        },
        top() {
            return layers.reduce((found, layer) => (!found || layer.order > found.order ? layer : found), null);
        },
        size() {
            return layers.length;
        },
    };
};

let lastOrder = 0;

/**
 * The order of a layer that opens now: larger than every layer opened before.
 * A layer takes it while rendering (parents before children), so a part opened
 * inside another one, in the same render or later, is the inner one.
 * @returns {number} the order
 */
const nextEscapeOrder = () => {
    lastOrder += 1;
    return lastOrder;
};

export { createEscapeLayers, nextEscapeOrder };
