// Copy to config.js (not committed) and fill in the form ids: the id in the edit URL
// https://docs.google.com/forms/d/<id>/edit, not the published /d/e/<id>/viewform one.
// One entry per definition in tools/forms/definitions/ (the key is the definition name).
/* exported CONFIG */
var CONFIG = {
    forms: {
        feedback: {
            prod: '<production form id>',
            test: '<test copy form id>',
        },
    },
};
