/**
 * Redux reducer for the program bug report modal.
 *
 * Tracks whether the modal is open and which view is active: the report form
 * ('report') or the reporter's list of their own reports ('myReports').
 * `prefillDescription` is the description the form opens with (the Japanese tab
 * writes the pasted text it could not read there · #2379), or null.
 */

const SET_MODAL_VISIBLE = 'scratch-gui/bug-report/SET_MODAL_VISIBLE';
const SET_VIEW = 'scratch-gui/bug-report/SET_VIEW';

const VIEW_REPORT = 'report';
const VIEW_MY_REPORTS = 'myReports';

const initialState = {
    modalVisible: false,
    view: VIEW_REPORT,
    prefillDescription: null,
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case SET_MODAL_VISIBLE:
            return Object.assign({}, state, {
                modalVisible: action.visible,
                // Reset to the report form whenever the modal is freshly opened.
                view: action.visible ? action.view || VIEW_REPORT : state.view,
                // Only the opening that gives a description fills it in.
                prefillDescription: action.visible ? action.prefillDescription || null : null,
            });
        case SET_VIEW:
            return Object.assign({}, state, { view: action.view });
        default:
            return state;
    }
};

/**
 * @param {string} [view] - The view to open.
 * @param {object} [options] - Options.
 * @param {string} [options.description] - The description the form opens with.
 * @returns {object} The action.
 */
const openBugReportModal = function (view = VIEW_REPORT, { description = null } = {}) {
    return { type: SET_MODAL_VISIBLE, visible: true, view, prefillDescription: description };
};

const closeBugReportModal = function () {
    return { type: SET_MODAL_VISIBLE, visible: false };
};

const setBugReportView = function (view) {
    return { type: SET_VIEW, view };
};

export {
    reducer as default,
    initialState,
    initialState as bugReportInitialState,
    openBugReportModal,
    closeBugReportModal,
    setBugReportView,
    VIEW_REPORT,
    VIEW_MY_REPORTS,
};
