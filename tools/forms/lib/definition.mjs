// Check a Google Form definition (tools/forms/definitions/*.json) and turn the definitions into
// the Apps Script file that applies them. Pure functions: tested with node --test.

export const ITEM_TYPES = ['MULTIPLE_CHOICE', 'CHECKBOX', 'LIST', 'TEXT', 'PARAGRAPH_TEXT', 'PAGE_BREAK', 'SECTION_HEADER'];
const CHOICE_TYPES = new Set(['MULTIPLE_CHOICE', 'CHECKBOX', 'LIST']);
const QUESTION_TYPES = new Set(['MULTIPLE_CHOICE', 'CHECKBOX', 'LIST', 'TEXT', 'PARAGRAPH_TEXT']);
export const EMAIL_COLLECTION_TYPES = ['DO_NOT_COLLECT', 'VERIFIED', 'RESPONDER_INPUT'];
// Where a branch goes: the key of a PAGE_BREAK item, or one of these.
export const NAVIGATION_TYPES = ['CONTINUE', 'SUBMIT'];
const BRANCH_TYPES = new Set(['MULTIPLE_CHOICE', 'LIST']);
export const VALIDATIONS = ['EMAIL'];

// Form ids (the edit id above all) stay in config.js on the host, not in a definition.
const FORM_ID_PATTERN = /docs\.google\.com\/forms\/|[A-Za-z0-9_-]{40,}/;

const isText = v => typeof v === 'string';

/**
 * Check the shape of a goTo. A choice question branches by choice ({choice: target}); a PAGE_BREAK
 * names where the section before it goes when it ends (a target). The targets are checked later.
 * @param {object} item - The item.
 * @param {string} where - The item, for the messages.
 * @param {function(string): void} err - Records a problem.
 */
const checkGoTo = (item, where, err) => {
    if (item.type === 'PAGE_BREAK') {
        if (!isText(item.goTo)) err(`${where}: the goTo of a PAGE_BREAK is one target`);
        return;
    }
    if (!BRANCH_TYPES.has(item.type)) return err(`${where}: only MULTIPLE_CHOICE, LIST and PAGE_BREAK have goTo`);
    if (!item.goTo || typeof item.goTo !== 'object' || Array.isArray(item.goTo)) return err(`${where}: goTo must map choices to targets`);
    // Branching fails on a question with the free-text other option ("Invalid data updating form.").
    if (item.other === true) err(`${where}: a question that branches cannot have the other option`);
    Object.keys(item.goTo).forEach(choice => {
        if (!Array.isArray(item.choices) || !item.choices.includes(choice)) err(`${where}: goTo names ${JSON.stringify(choice)}, which is not a choice`);
    });
};

/**
 * Check a definition and return the problems found (empty when it is fine).
 * @param {object} def - The parsed definition.
 * @param {string} [file] - The file name, for the messages.
 * @returns {string[]} The problems.
 */
export const checkDefinition = (def, file = 'definition') => {
    const errors = [];
    const err = m => errors.push(`${file}: ${m}`);
    if (!def || typeof def !== 'object') return [`${file}: not an object`];
    if (!/^[a-z][a-z0-9-]*$/.test(def.name || '')) err('name must be lower-case letters, digits and hyphens');
    if (!isText(def.title) || def.title === '') err('title is required');
    if (!isText(def.description)) err('description must be a string');
    if (!isText(def.confirmationMessage)) err('confirmationMessage must be a string');
    if (!EMAIL_COLLECTION_TYPES.includes(def.emailCollectionType)) {
        err(`emailCollectionType must be one of ${EMAIL_COLLECTION_TYPES.join(', ')}`);
    }
    if (!Array.isArray(def.items) || def.items.length === 0) {
        err('items must be a non-empty array');
        return errors;
    }
    const keys = new Set();
    const ids = new Set();
    def.items.forEach((item, i) => {
        const where = `items[${i}]${item && item.key ? ` (${item.key})` : ''}`;
        if (!item || typeof item !== 'object') return err(`${where}: not an object`);
        if (!/^[a-z][a-zA-Z0-9]*$/.test(item.key || '')) err(`${where}: key must be camelCase letters and digits`);
        else if (keys.has(item.key)) err(`${where}: key is used twice`);
        keys.add(item.key);
        if (item.id !== undefined) {
            if (!Number.isInteger(item.id)) err(`${where}: id must be an integer (the item id of the form)`);
            else if (ids.has(item.id)) err(`${where}: id is used twice`);
            ids.add(item.id);
        }
        if (!ITEM_TYPES.includes(item.type)) return err(`${where}: type must be one of ${ITEM_TYPES.join(', ')}`);
        if (!isText(item.title) || item.title === '') err(`${where}: title is required`);
        if (item.helpText !== undefined && !isText(item.helpText)) err(`${where}: helpText must be a string`);
        if (item.entry !== undefined && !/^\d+$/.test(item.entry)) err(`${where}: entry must be digits`);
        if (QUESTION_TYPES.has(item.type)) {
            if (typeof item.required !== 'boolean') err(`${where}: required must be true or false`);
        } else if (item.required !== undefined || item.entry !== undefined) {
            err(`${where}: ${item.type} is not a question (no required, no entry)`);
        }
        if (CHOICE_TYPES.has(item.type)) {
            if (!Array.isArray(item.choices) || item.choices.length === 0 || !item.choices.every(isText)) {
                err(`${where}: choices must be a non-empty array of strings`);
            } else if (new Set(item.choices).size !== item.choices.length) {
                err(`${where}: the same choice is written twice`);
            }
            if (item.other !== undefined && typeof item.other !== 'boolean') err(`${where}: other must be true or false`);
            if (item.other === true && item.type === 'LIST') err(`${where}: a LIST cannot have the other option`);
        } else if (item.choices !== undefined || item.other !== undefined) {
            err(`${where}: ${item.type} has no choices`);
        }
        if (item.validation !== undefined) {
            if (item.type !== 'TEXT') err(`${where}: only a TEXT item has a validation`);
            else if (!VALIDATIONS.includes(item.validation)) err(`${where}: validation must be one of ${VALIDATIONS.join(', ')}`);
        }
        if (item.goTo !== undefined) checkGoTo(item, where, err);
    });
    // Branch targets are checked after every key is known: a branch may go to a later section.
    const pages = new Set(def.items.filter(i => i && i.type === 'PAGE_BREAK').map(i => i.key));
    const isTarget = t => NAVIGATION_TYPES.includes(t) || pages.has(t);
    def.items.forEach((item, i) => {
        if (!item || item.goTo === undefined) return;
        const where = `items[${i}] (${item.key})`;
        const targets = typeof item.goTo === 'string' ? [item.goTo] : Object.values(item.goTo || {});
        targets.forEach(t => {
            if (!isTarget(t)) err(`${where}: goTo ${JSON.stringify(t)} is not a PAGE_BREAK key, ${NAVIGATION_TYPES.join(' or ')}`);
        });
    });
    const text = JSON.stringify(def);
    if (FORM_ID_PATTERN.test(text)) err('looks like it contains a form id; keep form ids in config.js only');
    return errors;
};

/**
 * The Apps Script file that holds the definitions (definitions.gen.js).
 * @param {object[]} defs - The checked definitions.
 * @returns {string} The file content.
 */
export const toAppsScript = defs => {
    const byName = {};
    defs.forEach(def => {
        byName[def.name] = def;
    });
    return [
        '// Generated by tools/forms/bin/forms-build from tools/forms/definitions/*.json. Do not edit.',
        '/* exported DEFINITIONS */',
        `var DEFINITIONS = ${JSON.stringify(byName, null, 2)};`,
        '',
    ].join('\n');
};
