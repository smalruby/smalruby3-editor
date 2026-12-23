// === Smalruby: This file is Smalruby-specific (the values of a runtime warning of the Ruby tab) ===
//
// When a row of the runtime warnings is opened, it shows the values the block read when it broke the
// check and the methods (`def`) it was called from (Issue #2919,
// docs/design-system/components/runtime-warnings.md). The VM takes them as a snapshot
// (scratch-vm/src/smalruby/runtime-checks/snapshot.js); this turns it into what the Ruby tab writes.
import {
    rubyArgumentName,
    rubyHashKeyText,
    rubyHashOfList,
    rubyValue,
    rubyVariableName,
} from './ruby-runtime-warnings';

/**
 * A value of the snapshot as Ruby writes it. A text cut by the VM ends with `…`.
 * @param {*} value - The value.
 * @param {boolean} truncated - Whether the VM cut it.
 * @returns {string} The value to show.
 */
const shown = (value, truncated) => `${rubyValue(value)}${truncated ? '…' : ''}`;

/**
 * A list as Ruby writes an array: its first items, and `…` when there are more.
 * @param {object} list - The list of the snapshot.
 * @param {Array<*>} list.items - Its first items.
 * @param {number} list.length - How many items it has.
 * @param {boolean} list.truncated - Whether the VM cut a text of its items.
 * @param {function(*): string} [write] - How an item is written.
 * @returns {string} The array to show.
 */
const shownList = ({ items, length, truncated }, write = rubyValue) => {
    const shownItems = items.map((item) => write(item));
    if (length > items.length) shownItems.push('…');
    return `[${shownItems.join(', ')}]${truncated ? '…' : ''}`;
};

// The keys list keeps a symbol as the text `:a` and a string as it is.
const hashKey = (key) => rubyHashKeyText(String(key), String(key).startsWith(':'));

/**
 * A hash as Ruby writes it (`{a: 1, "b" => "two"}`): its first keys, and `…` when there are more.
 * @param {object} keys - The keys list of the snapshot.
 * @param {object} values - The values list of the snapshot.
 * @returns {string} The hash to show.
 */
const shownHash = (keys, values) => {
    const entries = keys.items.map((item, index) => {
        const key = hashKey(item);
        const value = index < values.items.length ? rubyValue(values.items[index]) : '…';
        return key.startsWith(':') ? `${key.slice(1)}: ${value}` : `${key} => ${value}`;
    });
    if (keys.length > keys.items.length) entries.push('…');
    return `{${entries.join(', ')}}${keys.truncated || values.truncated ? '…' : ''}`;
};

/**
 * The row of a list of a hash. A hash is kept in two lists the student did not write (`_hash_h_keys_` and
 * `_hash_h_values_`): they are told once, as the hash. When the block read only one of them (`@h.length`
 * reads the keys), it is told as `@h.keys` or `@h.values`.
 * @param {object} hash - The hash (`rubyHashOfList`).
 * @param {object} value - The list of the snapshot.
 * @param {Array<object>} values - All the values of the snapshot.
 * @returns {?object} The row, or null when the hash has its row already or no hash is put in it.
 */
const hashRow = (hash, value, values) => {
    if (!hash.made) return null;
    const keys = values.find(({ kind, id }) => kind === 'list' && id === hash.keysId);
    const hashValues = values.find(({ kind, id }) => kind === 'list' && id === hash.valuesId);
    if (!keys || !hashValues) {
        const shownPart = shownList(value, hash.part === 'keys' ? hashKey : rubyValue);
        return { name: `${hash.name}.${hash.part}`, value: shownPart, length: value.length };
    }
    if (values.indexOf(value) > Math.min(values.indexOf(keys), values.indexOf(hashValues))) return null;
    return { name: hash.name, value: shownHash(keys, hashValues), length: keys.length };
};

const valueRow = (value, targets, values) => {
    if (value.kind === 'argument') {
        return { name: rubyArgumentName(value.name), value: shown(value.value, value.truncated), length: null };
    }
    const isList = value.kind === 'list';
    const hash = isList ? rubyHashOfList(targets, value) : null;
    if (hash) return hashRow(hash, value, values);
    const name =
        rubyVariableName(targets, { id: value.id, name: value.name, type: isList ? 'list' : '' }) || value.name;
    if (isList) return { name, value: shownList(value), length: value.length };
    return { name, value: shown(value.value, value.truncated), length: null };
};

/**
 * The lines the block was called from, the innermost first: the `def` of each method and the line
 * that called it, then the script (its hat). A frame without a line is left out, and the same line
 * twice in a row is told once. When the VM kept only the innermost calls (a method that calls itself
 * deeply), a row `{omitted: <count>}` stands between them and the script.
 * @param {object} snapshot - The snapshot.
 * @param {function(?string): ?number} lineOf - The line of a block in the Ruby as it was run.
 * @param {Array<string>} runLines - The lines of the Ruby as it was run.
 * @returns {Array<{code: string, line: number}|{omitted: number}>} The callers.
 */
const callersOf = (snapshot, lineOf, runLines) => {
    const frames = [snapshot.topBlockId];
    if (snapshot.callsOmitted > 0) frames.push({ omitted: snapshot.callsOmitted });
    for (const call of snapshot.calls || []) frames.push(call.blockId, call.definitionId);
    const callers = [];
    for (const frame of frames) {
        if (frame && typeof frame === 'object') {
            callers.push(frame);
            continue;
        }
        const line = frame ? lineOf(frame) : null;
        const code = line && line <= runLines.length ? runLines[line - 1].trim() : '';
        if (!code) continue;
        const last = callers[callers.length - 1];
        if (last && last.line === line) continue;
        callers.push({ code, line });
    }
    return callers.reverse();
};

/**
 * What a row of the runtime warnings shows when it is opened.
 * @param {?object} snapshot - What `event.snapshot()` of the VM gave (`values`, `calls`, `topBlockId`).
 * @param {object} options - The options.
 * @param {function(?string): ?number} options.lineOf - The line of a block in the Ruby as it was run.
 * @param {Array<string>} options.runLines - The lines of the Ruby as it was run.
 * @param {object} options.targets - The target the block ran on (`target`) and the stage (`stage`).
 * @returns {?{values: Array<object>, callers: Array<object>}} The values (`name`, `value`, and
 *     `length` of a list or a hash) and the callers (`code`, `line`), or null when there is nothing to show.
 */
const runtimeWarningDetails = (snapshot, { lineOf, runLines, targets }) => {
    if (!snapshot) return null;
    const values = (snapshot.values || []).map((value, index, all) => valueRow(value, targets, all)).filter(Boolean);
    const callers = callersOf(snapshot, lineOf, runLines);
    if (values.length === 0 && callers.length === 0) return null;
    return { values, callers };
};

export { runtimeWarningDetails };
