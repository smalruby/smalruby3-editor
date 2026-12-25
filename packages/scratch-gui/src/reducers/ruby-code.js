import PropTypes from 'prop-types';
import RubyGenerator from '../lib/ruby-generator';

const UPDATE_RUBYCODE = 'smalruby3-gui/ruby-code/UPDATE_RUBYCODE';
const UPDATE_RUBYCODE_TARGET = 'smalruby3-gui/ruby-code/UPDATE_RUBYCODE_TARGET';
const UPDATE_RUBYCODE_ERRORS = 'smalruby3-gui/ruby-code/UPDATE_RUBYCODE_ERRORS';
const CONVERTED_RUBYCODE = 'smalruby3-gui/ruby-code/CONVERTED_RUBYCODE';
const UPDATE_RUBY_FONT_SIZE = 'smalruby3-gui/ruby-code/UPDATE_RUBY_FONT_SIZE';

const RUBY_FONT_SIZE_KEY = 'smalruby:rubyFontSize';
const savedFontSize =
    typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(RUBY_FONT_SIZE_KEY) : null;

const initialState = {
    target: null,
    code: '',
    modified: false,
    errors: [],
    markers: [],
    fontSize: savedFontSize ? parseInt(savedFontSize, 10) : 16,
    // Whether the user zoomed to the default size beside the trace (dncl-editor-beside-trace.js).
    // Not remembered by the browser.
    defaultFontSizeChosen: false,
};

const rubyCodeShape = PropTypes.shape({
    target: PropTypes.shape({
        id: PropTypes.string,
    }),
    code: PropTypes.string,
    modified: PropTypes.bool,
    errors: PropTypes.arrayOf(
        PropTypes.shape({
            row: PropTypes.number,
            column: PropTypes.number,
            type: PropTypes.oneOf(['error']),
            text: PropTypes.string,
            source: PropTypes.string,
        }),
    ),
    markers: PropTypes.arrayOf(
        PropTypes.shape({
            startRow: PropTypes.number,
            startCol: PropTypes.number,
            endRow: PropTypes.number,
            endCol: PropTypes.number,
            type: PropTypes.string,
            className: PropTypes.string,
            source: PropTypes.string,
        }),
    ),
    fontSize: PropTypes.number,
    defaultFontSizeChosen: PropTypes.bool,
});

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case UPDATE_RUBYCODE:
            return Object.assign({}, state, {
                modified: true,
                code: action.code,
                errors: [],
                markers: [],
            });
        case UPDATE_RUBYCODE_TARGET:
            return Object.assign({}, state, {
                modified: false,
                target: action.target,
                // The caller may give the Ruby it has just generated for the target (issue #1731, D59).
                code:
                    typeof action.code === 'string'
                        ? action.code
                        : RubyGenerator.targetToCode(action.target, { version: action.version }),
                errors: [],
                markers: [],
            });
        case UPDATE_RUBYCODE_ERRORS:
            return Object.assign({}, state, {
                errors: action.errors,
                markers: action.markers,
            });
        case CONVERTED_RUBYCODE:
            return Object.assign({}, state, {
                modified: false,
                errors: [],
                markers: [],
            });
        case UPDATE_RUBY_FONT_SIZE:
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(RUBY_FONT_SIZE_KEY, action.fontSize);
            }
            return Object.assign({}, state, {
                fontSize: action.fontSize,
                defaultFontSizeChosen: action.defaultChosen,
            });
        default:
            return state;
    }
};

const updateRubyCode = function (code) {
    return {
        type: UPDATE_RUBYCODE,
        code: code,
    };
};

const updateRubyCodeTarget = function (target, version, code) {
    return {
        type: UPDATE_RUBYCODE_TARGET,
        target: target,
        version: version,
        code: code,
    };
};

const updateRubyCodeErrors = function (errors) {
    const markers = (errors || []).map((x) => ({
        startRow: x.row,
        startCol: x.column,
        endRow: x.row,
        endCol: x.source ? x.column + x.source.length : 9999,
        type: 'text',
        className: 'ruby-error',
    }));
    return {
        type: UPDATE_RUBYCODE_ERRORS,
        errors: errors,
        markers: markers,
    };
};

const convertedRubyCode = function () {
    return {
        type: CONVERTED_RUBYCODE,
    };
};

/**
 * Set the size of the letters in the Ruby tab.
 * @param {number} fontSize - The size.
 * @param {object} [options] - How the size was set.
 * @param {boolean} [options.defaultChosen] - Whether the user zoomed to the default size beside the trace.
 * @returns {object} The action.
 */
const updateRubyFontSize = function (fontSize, { defaultChosen = false } = {}) {
    return {
        type: UPDATE_RUBY_FONT_SIZE,
        fontSize: fontSize,
        defaultChosen: defaultChosen,
    };
};

export {
    reducer as default,
    initialState as rubyCodeInitialState,
    rubyCodeShape,
    updateRubyCode,
    updateRubyCodeTarget,
    updateRubyCodeErrors,
    convertedRubyCode,
    updateRubyFontSize,
};
