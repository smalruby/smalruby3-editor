// === Smalruby: This file is Smalruby-specific (the values of a runtime warning of the Ruby tab) ===
//
// When a row of the runtime warnings is opened, it shows the values the block read when it broke the
// check and the methods (`def`) it was called from (Issue #2919,
// docs/design-system/components/runtime-warnings.md). The VM takes them as a snapshot
// (scratch-vm/src/smalruby/runtime-checks/snapshot.js); this turns it into what the Ruby tab writes.
import { rubyArgumentName, rubyValue, rubyVariableName } from './ruby-runtime-warnings';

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
 * @returns {string} The array to show.
 */
const shownList = ({ items, length, truncated }) => {
    const shownItems = items.map((item) => rubyValue(item));
    if (length > items.length) shownItems.push('…');
    return `[${shownItems.join(', ')}]${truncated ? '…' : ''}`;
};

const valueRow = (value, targets) => {
    if (value.kind === 'argument') {
        return { name: rubyArgumentName(value.name), value: shown(value.value, value.truncated), length: null };
    }
    const isList = value.kind === 'list';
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
 *     `length` of a list) and the callers (`code`, `line`), or null when there is nothing to show.
 */
const runtimeWarningDetails = (snapshot, { lineOf, runLines, targets }) => {
    if (!snapshot) return null;
    const values = (snapshot.values || []).map((value) => valueRow(value, targets));
    const callers = callersOf(snapshot, lineOf, runLines);
    if (values.length === 0 && callers.length === 0) return null;
    return { values, callers };
};

export { runtimeWarningDetails };
