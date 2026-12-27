// === Smalruby: This file is Smalruby-specific (the markers that are still true of the blocks, issue #5315) ===
import { rubyMarkersOf } from '../ruby-markers.js';

/**
 * The menu of a block changes only its field, and leaves the markers that the converter put for the variable it
 * had (`@ruby`:lvar:t:1, `@ruby`:return:foo). The variable of the block is the one in the field: a marker of another
 * variable is not read (issue #5315).
 */

// The fields that have the variable or the list of a block, by name
const VARIABLE_FIELDS = ['VARIABLE', 'LIST', 'LIST_NAME'];
const LOCAL_MARKER_PATTERN = /^@ruby:lvar:([^:,\s]+):(\d+)$/;
const RETURN_MARKER_PATTERN = /^@ruby:return:([^:,\s]+)(?::(\d+|initialize))?$/;
const COMPOUND_MARKER_PATTERN = /^@ruby:syntax:[+\-*/%]=$/;
const HASH_LIST_PATTERN = /^(.*_hash_.+)_(keys|values)_((?:_\d+_)?)$/;

const variableNameOf = (Generator, block) => {
    const field = VARIABLE_FIELDS.find((name) => block.fields && block.fields[name]);
    const name = field ? Generator.getFieldValue(block, field) : null;
    return typeof name === 'string' ? name : null;
};

const inputBlockOf = (Generator, block, name) =>
    block && block.inputs && block.inputs[name] ? Generator.getBlock(block.inputs[name].block) : null;

const isSameField = (a, b, name) =>
    Boolean(a?.fields?.[name] && b?.fields?.[name]) &&
    a.fields[name].id === b.fields[name].id &&
    a.fields[name].value === b.fields[name].value;

/**
 * Whether a marker is about the variable that a block has now.
 * @param {string} marker - The marker.
 * @param {object} block - The block.
 * @param {string} name - The name of its variable or list (`_t_1_`).
 * @returns {boolean} False when it is about another variable. A marker that is not about a variable is true.
 */
const isAboutVariable = (marker, block, name) => {
    const local = marker.match(LOCAL_MARKER_PATTERN);
    if (local) {
        const [, localName, scopeIndex] = local;
        if (name === `_${localName}_${scopeIndex}_`) return true;
        // The two lists of a local hash `h` are `__hash_h_keys__<N>_` and `__hash_h_values__<N>_`
        const hashList = name.match(HASH_LIST_PATTERN);
        return Boolean(hashList) && hashList[1] === `__hash_${localName}`;
    }
    const returned = marker.match(RETURN_MARKER_PATTERN);
    if (returned) {
        const [, method, number] = returned;
        return name === `_return_${method}${/^\d+$/.test(number || '') ? `_${number}` : ''}_`;
    }
    if (/^@ruby:literal:(?:string|integer|float|array)$/.test(marker)) return /^__lit_\d+__\d+_$/.test(name);
    if (marker.startsWith('@ruby:symbol:')) return !block.fields.LIST || name === '_symbols_';
    if (marker.startsWith('@ruby:case_subject_call:') && block.opcode === 'data_setvariableto') {
        return /^_(?:ret\d+|return_.+_)$/.test(name);
    }
    return true;
};

/**
 * Whether a block of `t += 1` ("set t to (t + 1)") still sets the variable that it reads.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The data_setvariableto block.
 * @returns {boolean} True if both are the same variable.
 */
const isCompoundAssignment = (Generator, block) => {
    const operator = inputBlockOf(Generator, block, 'VALUE');
    const read =
        operator && inputBlockOf(Generator, operator, operator.opcode === 'operator_join' ? 'STRING1' : 'NUM1');
    return Boolean(read) && read.opcode === 'data_variable' && isSameField(read, block, 'VARIABLE');
};

const isKeysAndValues = (keysBlock, valuesBlock) => {
    const [keys, values] = [keysBlock, valuesBlock].map(
        (block) => block?.fields?.LIST && String(block.fields.LIST.value).match(HASH_LIST_PATTERN),
    );
    return (
        Boolean(keys && values) &&
        keys[2] === 'keys' &&
        values[2] === 'values' &&
        keys[1] === values[1] &&
        keys[3] === values[3]
    );
};

/**
 * Register the methods that tell which markers of a block are still true.
 * @param {object} Generator - The RubyGenerator.
 * @returns {object} The Generator.
 */
export default function (Generator) {
    // What is known of the target while its code is made: `cache_.comments` is new each time.
    const states = new WeakMap();
    const stateOf = () => {
        const comments = Generator.cache_.comments;
        if (!states.has(comments)) states.set(comments, { writtenBlocks: new Set(), unsetLocals: null });
        return states.get(comments);
    };

    /**
     * The blocks after a block that write one line of Ruby with it (`t = [1, 2]`, `h = {a: 1}`, `h[:a] = 1`).
     * @param {object} head - The first block.
     * @param {number} count - How many blocks follow it.
     * @param {function(object, number): object} listBlockOf - The block whose list each of them must have.
     * @returns {?Array<object>} The blocks, or null when one of them has another list or is not there.
     */
    const followersOf = (head, count, listBlockOf) => {
        const blocks = [head];
        for (let i = 1; i <= count; i++) {
            const block = Generator.getBlock(blocks[i - 1].next);
            if (!block || !block.fields) return null;
            blocks.push(block);
            if (!isSameField(block, listBlockOf(blocks, i), 'LIST')) return null;
        }
        return blocks.slice(1);
    };

    /**
     * The blocks that are written in the line of the first block of a literal of an array or a hash, or of `h[:a] = 1`.
     * @param {object} block - The first block.
     * @param {Array<string>} markers - Its markers.
     * @returns {?Array<object>} The blocks after it, or null when a block of them was changed to another list: each
     *     of the blocks is written by itself then.
     */
    Generator.blocksOfListLiteral = function (block, markers = this.getRubyMarkers(block)) {
        const markerOf = (pattern) => markers.map((marker) => marker.match(pattern)).find(Boolean);
        const array = markerOf(/^@ruby:array:literal:(\d+)$/);
        if (array) return followersOf(block, Number(array[1]), () => block);
        const hash = markerOf(/^@ruby:hash:literal:(\d+)$/);
        if (hash) {
            const values = this.getBlock(block.next);
            if (!isKeysAndValues(block, values)) return null;
            return followersOf(block, 1 + 2 * Number(hash[1]), (blocks, i) => (i % 2 === 0 ? block : values));
        }
        // delete the value, delete the key, push the key, push the value
        const keys = this.getBlock(block.next);
        if (!isKeysAndValues(keys, block)) return null;
        const indexes = [block, keys].map((b) => inputBlockOf(this, b, 'INDEX'));
        if (!indexes.every((index) => isSameField(index, keys, 'LIST'))) return null;
        return followersOf(block, 3, (blocks, i) => (i === 3 ? block : keys));
    };

    /**
     * Whether a "item # of list" block reads the value of a key of one hash (`h[:a]`).
     * @param {object} block - The data_itemoflist block.
     * @returns {boolean} True if the key and the value are of the same hash.
     */
    Generator.isHashValueRead = function (block) {
        return isKeysAndValues(inputBlockOf(this, block, 'INDEX'), block);
    };

    /**
     * Remember blocks that are written in the line of another block.
     * @param {Array<object>} blocks - The blocks.
     */
    Generator.setWrittenInLiteral = function (blocks) {
        blocks.forEach((block) => stateOf().writtenBlocks.add(block.id));
    };

    /**
     * Whether a block is written in the line of another block.
     * @param {object} block - The block.
     * @returns {boolean} True if it is.
     */
    Generator.isWrittenInLiteral = function (block) {
        return stateOf().writtenBlocks.has(block.id);
    };

    // The locals whose assignments were all changed to another variable: `t` is not a local in Ruby without them
    const unsetLocals = () => {
        const state = stateOf();
        if (state.unsetLocals) return state.unsetLocals;
        const changed = new Set();
        const set = new Set();
        Object.entries(Generator.cache_.comments).forEach(([blockId, comment]) => {
            if (!comment.text || !comment.text.includes('@ruby:lvar:')) return;
            const block = Generator.getBlock(blockId);
            if (!block) return;
            const markers = rubyMarkersOf(comment.text);
            const local = markers.find((marker) => LOCAL_MARKER_PATTERN.test(marker));
            const isLiteral = markers.some((marker) => /^@ruby:(?:array|hash):literal:\d+$/.test(marker));
            const isAssignment =
                isLiteral || /^(?:data_setvariableto|smalrubyRuby_setListToReturnValue)$/.test(block.opcode);
            const name = variableNameOf(Generator, block);
            if (!local || !isAssignment || name === null) return;
            const isKept =
                isAboutVariable(local, block, name) &&
                (!isLiteral || Generator.blocksOfListLiteral(block, markers) !== null);
            (isKept ? set : changed).add(local);
            // Another local was chosen: it is set here
            const other = name.match(/^_(.+)_(\d+)_$/);
            if (!isKept && other) set.add(`@ruby:lvar:${other[1]}:${other[2]}`);
        });
        state.unsetLocals = new Set([...changed].filter((marker) => !set.has(marker)));
        return state.unsetLocals;
    };

    /**
     * Whether a local variable is not set by any block of the target any more, as all of them were changed to
     * another variable.
     * @param {string} name - The name in Ruby (`t`).
     * @param {string} scopeIndex - The scope index in the name of the variable.
     * @returns {boolean} True if it is not set.
     */
    Generator.isUnsetLocal = function (name, scopeIndex) {
        return unsetLocals().has(`@ruby:lvar:${name}:${scopeIndex}`);
    };

    /**
     * The markers of a block without those that are not true any more, as its variable was changed on the blocks
     * screen. Another local variable gets the marker of its own.
     * @param {object} block - The block.
     * @param {Array<string>} markers - Its markers.
     * @returns {Array<string>} The markers to read.
     */
    Generator.currentMarkersOf = function (block, markers) {
        const name = markers.length > 0 ? variableNameOf(this, block) : null;
        if (name === null) return markers;
        return markers.flatMap((marker) => {
            if (COMPOUND_MARKER_PATTERN.test(marker)) {
                return block.opcode !== 'data_setvariableto' || isCompoundAssignment(this, block) ? [marker] : [];
            }
            const local = marker.match(LOCAL_MARKER_PATTERN);
            if (isAboutVariable(marker, block, name)) {
                return local && this.isUnsetLocal(local[1], local[2]) ? [] : [marker];
            }
            const otherLocal = local ? this.localVariableNameOf(name) : null;
            return otherLocal === null ? [] : [`@ruby:lvar:${otherLocal}:${name.match(/_(\d+)_$/)[1]}`];
        });
    };

    return Generator;
}
