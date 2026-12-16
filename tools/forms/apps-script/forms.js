// Apply the Google Form definitions kept in the repository (tools/forms/definitions/*.json) to the
// forms, and read the forms back (#3597). Docs: docs/forms/README.md.
//
// This runs inside Google Apps Script (V8), under the human's Google account. It never runs in the
// devcontainer: the account can read the responses (users' email addresses), so the right to edit
// forms stays on the host and in Google.
//
// The form ids come from config.js (not committed). DEFINITIONS comes from definitions.gen.js
// (made by tools/forms/bin/forms-build).
//
// Order: applyToTest_<name> → look at the test copy → applyToProd_<name>. applyToProd refuses to
// run unless the same definition was applied to the test copy without problems.

/* global FormApp, DriveApp, PropertiesService, Utilities, CONFIG, DEFINITIONS */
/* exported exportForms, makeTestCopy, applyToTest_feedback, applyToProd_feedback */

var TYPED = {
    MULTIPLE_CHOICE: 'asMultipleChoiceItem',
    CHECKBOX: 'asCheckboxItem',
    LIST: 'asListItem',
    TEXT: 'asTextItem',
    PARAGRAPH_TEXT: 'asParagraphTextItem',
    PAGE_BREAK: 'asPageBreakItem',
    SECTION_HEADER: 'asSectionHeaderItem',
};
var ADD = {
    MULTIPLE_CHOICE: 'addMultipleChoiceItem',
    CHECKBOX: 'addCheckboxItem',
    LIST: 'addListItem',
    TEXT: 'addTextItem',
    PARAGRAPH_TEXT: 'addParagraphTextItem',
    PAGE_BREAK: 'addPageBreakItem',
    SECTION_HEADER: 'addSectionHeaderItem',
};
var QUESTIONS = ['MULTIPLE_CHOICE', 'CHECKBOX', 'LIST', 'TEXT', 'PARAGRAPH_TEXT'];
var CHOICES = ['MULTIPLE_CHOICE', 'CHECKBOX', 'LIST'];

/**
 * The form ids of a definition, from config.js.
 * @param {string} name - The definition name.
 * @returns {{prod: string, test: string}} The ids.
 */
function idsOf_(name) {
    var ids = CONFIG.forms && CONFIG.forms[name];
    if (!ids || !ids.prod || !ids.test) throw new Error('config.js has no forms.' + name + '.prod / .test');
    return ids;
}

/**
 * The prefilled-URL entry number of a question (the `entry.<n>` of `?usp=pp_url`).
 * @param {GoogleAppsScript.Forms.Form} form - The form.
 * @param {GoogleAppsScript.Forms.Item} item - A question item.
 * @returns {string|null} The entry number, or null when it cannot be found.
 */
function entryOf_(form, item) {
    var type = String(item.getType());
    var typed = item[TYPED[type]]();
    var value = 'x';
    if (CHOICES.indexOf(type) >= 0) {
        var first = typed.getChoices()[0];
        if (!first) return null;
        value = type === 'CHECKBOX' ? [first.getValue()] : first.getValue();
    }
    var url = form.createResponse().withItemResponse(typed.createResponse(value)).toPrefilledUrl();
    var m = url.match(/entry\.(\d+)=/);
    return m ? m[1] : null;
}

/**
 * Where a choice or a section end goes, as written in a definition (page items by their item id).
 * @param {GoogleAppsScript.Forms.PageNavigationType} type - The navigation type.
 * @param {GoogleAppsScript.Forms.PageBreakItem|null} page - The page, for GO_TO_PAGE.
 * @returns {string|number|null} CONTINUE, SUBMIT, RESTART, the page item id, or null.
 */
function navigationOf_(type, page) {
    if (type === null || type === undefined) return null;
    var name = String(type);
    if (name === 'GO_TO_PAGE') return page ? page.getId() : null;
    return name;
}

/**
 * Read a form into the shape of a definition (without name and about).
 * @param {GoogleAppsScript.Forms.Form} form - The form.
 * @returns {object} The form as data.
 */
function readForm_(form) {
    var items = form.getItems().map(function (item) {
        var type = String(item.getType());
        var out = { id: item.getId(), type: type, title: item.getTitle(), helpText: item.getHelpText() };
        if (!TYPED[type]) return out;
        var typed = item[TYPED[type]]();
        if (QUESTIONS.indexOf(type) >= 0) {
            out.entry = entryOf_(form, item);
            out.required = typed.isRequired();
        }
        if (CHOICES.indexOf(type) >= 0) {
            var goTo = {};
            out.choices = typed.getChoices().map(function (c) {
                if (type !== 'CHECKBOX') {
                    var to = navigationOf_(c.getPageNavigationType(), c.getGotoPage());
                    if (to !== null && to !== 'CONTINUE') goTo[c.getValue()] = to;
                }
                return c.getValue();
            });
            if (Object.keys(goTo).length > 0) out.goTo = goTo;
            if (typed.hasOtherOption) out.other = typed.hasOtherOption();
        }
        if (type === 'PAGE_BREAK') {
            var after = navigationOf_(typed.getPageNavigationType(), typed.getGoToPage());
            if (after !== null && after !== 'CONTINUE') out.goTo = after;
        }
        return out;
    });
    return {
        title: form.getTitle(),
        description: form.getDescription(),
        confirmationMessage: form.getConfirmationMessage(),
        emailCollectionType: String(form.getEmailCollectionType()),
        items: items,
    };
}

/**
 * Write a JSON file next to the form, so that the AI can read it through Google Drive.
 * @param {string} formId - The form whose folder receives the file.
 * @param {string} name - The file name.
 * @param {object} data - The data.
 */
function writeJson_(formId, name, data) {
    var folder = DriveApp.getFileById(formId).getParents().next();
    var old = folder.getFilesByName(name);
    while (old.hasNext()) old.next().setTrashed(true);
    folder.createFile(name, JSON.stringify(data, null, 2), 'application/json');
}

/**
 * A digest of a definition, to tie the production run to a test run of the same content.
 * @param {object} def - The definition.
 * @returns {string} The digest (hex).
 */
function digestOf_(def) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(def), Utilities.Charset.UTF_8);
    return bytes
        .map(function (b) {
            return ('0' + (b & 0xff).toString(16)).slice(-2);
        })
        .join('');
}

/**
 * The form item of each definition item: by id, or, for an item without an id, the item of the
 * same type and title that no other definition item uses. An item made by an earlier run (on the
 * test copy, or a run that stopped halfway) is then found again instead of being made twice.
 * @param {GoogleAppsScript.Forms.Form} form - The form.
 * @param {object} def - The definition.
 * @returns {object} The items by key (a key without a match is left out).
 */
function match_(form, def) {
    var found = {};
    var used = {};
    def.items.forEach(function (d) {
        if (d.id === undefined) return;
        var item = form.getItemById(d.id);
        if (item) {
            found[d.key] = item;
            used[d.id] = true;
        }
    });
    var items = form.getItems();
    def.items.forEach(function (d) {
        if (d.id !== undefined) return;
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            if (!used[item.getId()] && String(item.getType()) === d.type && item.getTitle() === d.title) {
                found[d.key] = item;
                used[item.getId()] = true;
                return;
            }
        }
    });
    return found;
}

/**
 * Find what would stop the definition from being applied, before changing anything.
 * @param {GoogleAppsScript.Forms.Form} form - The form.
 * @param {object} def - The definition.
 * @returns {string[]} The problems.
 */
function plan_(form, def) {
    var problems = [];
    var wanted = {};
    var found = match_(form, def);
    def.items.forEach(function (d) {
        var item = found[d.key];
        if (item) wanted[item.getId()] = true;
        if (d.id === undefined) return;
        if (!item) problems.push(d.key + ': no item with id ' + d.id);
        else if (String(item.getType()) !== d.type) problems.push(d.key + ': the form has ' + item.getType() + ', not ' + d.type);
    });
    form.getItems().forEach(function (item) {
        // Removing an item drops its answers from the form, so it is never done automatically.
        if (!wanted[item.getId()]) problems.push('the form has an item not in the definition: ' + item.getId() + ' ' + item.getTitle());
    });
    if (!FormApp.EmailCollectionType[def.emailCollectionType]) problems.push('unknown emailCollectionType ' + def.emailCollectionType);
    return problems;
}

/**
 * Set where a section end goes: CONTINUE / SUBMIT, or the PAGE_BREAK with that key.
 * @param {string} target - The target in the definition.
 * @param {object} byKey - The applied items by key (already typed: a PAGE_BREAK is a PageBreakItem).
 * @param {function(*): void} set - Receives the navigation type or the page item.
 */
function setGoTo_(target, byKey, set) {
    set(FormApp.PageNavigationType[target] || byKey[target]);
}

/**
 * Apply a definition to a form. Checks first and changes nothing when there is a problem.
 * @param {GoogleAppsScript.Forms.Form} form - The form.
 * @param {object} def - The definition.
 * @returns {object} The report: problems, created items, entry numbers that changed, and the form after.
 */
function apply_(form, def) {
    var problems = plan_(form, def);
    if (problems.length > 0) return { ok: false, problems: problems };
    var found = match_(form, def);

    form.setTitle(def.title);
    form.setDescription(def.description);
    form.setConfirmationMessage(def.confirmationMessage);
    form.setEmailCollectionType(FormApp.EmailCollectionType[def.emailCollectionType]);

    var created = [];
    var byKey = {};
    def.items.forEach(function (d, index) {
        // form.add*Item() already returns the typed item; an existing item has to be cast.
        var item = found[d.key];
        var typed = item ? item[TYPED[d.type]]() : form[ADD[d.type]]();
        typed.setTitle(d.title);
        typed.setHelpText(d.helpText || '');
        if (QUESTIONS.indexOf(d.type) >= 0) typed.setRequired(d.required);
        if (CHOICES.indexOf(d.type) >= 0) {
            // Turn the free-text other option off before setting the choices: with it on, choices
            // that branch fail with "Invalid data updating form.".
            if (typed.showOtherOption) typed.showOtherOption(false);
            typed.setChoiceValues(d.choices);
            if (d.other && typed.showOtherOption) typed.showOtherOption(true);
        }
        if (d.validation === 'EMAIL') typed.setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
        if (typed.getIndex() !== index) form.moveItem(typed.getIndex(), index);
        byKey[d.key] = typed;
        if (d.id === undefined) created.push({ key: d.key, id: typed.getId(), madeNow: !item });
    });

    // Branches are set after every item exists, because they may point to a later section.
    def.items.forEach(function (d) {
        if (d.goTo === undefined) return;
        var typed = byKey[d.key];
        if (d.type === 'PAGE_BREAK') {
            setGoTo_(d.goTo, byKey, function (to) {
                typed.setGoToPage(to);
            });
            return;
        }
        // Every choice gets a navigation: a choice not named in goTo goes on to the next section.
        typed.setChoices(
            d.choices.map(function (value) {
                var to = d.goTo[value] || 'CONTINUE';
                return FormApp.PageNavigationType[to] ? typed.createChoice(value, FormApp.PageNavigationType[to]) : typed.createChoice(value, byKey[to]);
            }),
        );
    });

    var after = readForm_(form);
    var changedEntries = [];
    def.items.forEach(function (d, index) {
        var now = after.items[index];
        if (d.entry && now.entry !== d.entry) changedEntries.push({ key: d.key, was: d.entry, now: now.entry });
    });
    return { ok: changedEntries.length === 0, created: created, changedEntries: changedEntries, after: after };
}

/**
 * apply_, with an error that stops it halfway recorded in the report instead of lost.
 * @param {GoogleAppsScript.Forms.Form} form - The form.
 * @param {object} def - The definition.
 * @returns {object} The report.
 */
function applySafely_(form, def) {
    try {
        return apply_(form, def);
    } catch (e) {
        return { ok: false, error: String(e && e.stack ? e.stack : e) };
    }
}

/**
 * Apply a definition to the test copy, record the result next to it, and remember that this
 * content passed on the test copy.
 * @param {string} name - The definition name.
 */
function applyToTest_(name) {
    var def = DEFINITIONS[name];
    var formId = idsOf_(name).test;
    var report = applySafely_(FormApp.openById(formId), def);
    report.at = new Date().toISOString();
    report.target = 'test';
    report.digest = digestOf_(def);
    writeJson_(formId, 'forms-apply-' + name + '-test.json', report);
    var props = PropertiesService.getScriptProperties();
    if (report.ok) props.setProperty('tested:' + name, report.digest);
    else props.deleteProperty('tested:' + name);
    if (!report.ok) throw new Error('Not applied cleanly. See forms-apply-' + name + '-test.json');
}

/**
 * Apply a definition to the production form, only after the same content passed on the test copy.
 * @param {string} name - The definition name.
 */
function applyToProd_(name) {
    var def = DEFINITIONS[name];
    var digest = digestOf_(def);
    if (PropertiesService.getScriptProperties().getProperty('tested:' + name) !== digest) {
        throw new Error('Apply this definition to the test copy first (applyToTest_' + name + ').');
    }
    var ids = idsOf_(name);
    var report = applySafely_(FormApp.openById(ids.prod), def);
    report.at = new Date().toISOString();
    report.target = 'prod';
    report.digest = digest;
    writeJson_(ids.test, 'forms-apply-' + name + '-prod.json', report);
    if (!report.ok) throw new Error('Not applied cleanly. See forms-apply-' + name + '-prod.json');
}

/** Read every configured form (production and test copy) into forms-export-<name>.json, next to the test copy. */
function exportForms() {
    Object.keys(CONFIG.forms).forEach(function (name) {
        var ids = idsOf_(name);
        writeJson_(ids.test, 'forms-export-' + name + '.json', {
            at: new Date().toISOString(),
            prod: readForm_(FormApp.openById(ids.prod)),
            test: readForm_(FormApp.openById(ids.test)),
        });
    });
}

/**
 * Make a fresh test copy of each production form in the folder of the current test copy. A copy
 * keeps the item ids, so the same definition applies to it. Put the new id in config.js.
 */
function makeTestCopy() {
    Object.keys(CONFIG.forms).forEach(function (name) {
        var ids = idsOf_(name);
        var folder = DriveApp.getFileById(ids.test).getParents().next();
        var copy = DriveApp.getFileById(ids.prod).makeCopy('【試し】' + name + ' ' + new Date().toISOString().slice(0, 10), folder);
        console.log(name + ': new test copy ' + copy.getId());
    });
}

// One entry point per definition, so that they can be chosen in the Apps Script editor.
function applyToTest_feedback() {
    applyToTest_('feedback');
}
function applyToProd_feedback() {
    applyToProd_('feedback');
}
