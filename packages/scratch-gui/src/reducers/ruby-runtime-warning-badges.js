// === Smalruby: This file is Smalruby-specific (badges of the runtime warnings of the Ruby tab) ===
//
// The count of the runtime warnings of each target, for the badges on the stage and in the sprite
// list (Issue #2920), and a request from a badge to go to the warnings of its target (the Ruby tab
// takes it).
const SET_COUNTS = 'scratch-gui/ruby-runtime-warning-badges/SET_COUNTS';
const FOCUS = 'scratch-gui/ruby-runtime-warning-badges/FOCUS';

const initialState = {
    counts: {},
    focus: null,
};

const sameCounts = (a, b) => {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case SET_COUNTS:
            if (sameCounts(state.counts, action.counts)) return state;
            return Object.assign({}, state, { counts: action.counts });
        case FOCUS:
            return Object.assign({}, state, {
                focus: { targetId: action.targetId, seq: state.focus ? state.focus.seq + 1 : 1 },
            });
        default:
            return state;
    }
};

/**
 * Set the count of the warnings of each target.
 * @param {object} counts - The count of each target id.
 * @returns {object} The action.
 */
const setRubyRuntimeWarningCounts = (counts) => ({ type: SET_COUNTS, counts });

/**
 * Ask the Ruby tab to go to the warnings of a target (a badge is pressed).
 * @param {string} targetId - The id of the target.
 * @returns {object} The action.
 */
const focusRubyRuntimeWarning = (targetId) => ({ type: FOCUS, targetId });

export {
    reducer as default,
    initialState as rubyRuntimeWarningBadgesInitialState,
    focusRubyRuntimeWarning,
    setRubyRuntimeWarningCounts,
};
