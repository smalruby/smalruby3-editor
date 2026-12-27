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
// The blocks that set a variable, whose marker of a local the converter always puts
const SET_OPCODE_PATTERN = /^data_(?:setvariableto|changevariableby)$/;
const HASH_LIST_PATTERN = /^(.*_hash_.+)_(keys|values)_((?:_\d+_)?)$/;
// `_t_1_`, and the two lists of a local hash `h`: `__hash_h_keys__1_` and `__hash_h_values__1_`
const LOCAL_NAME_PATTERN = /^_(.+)_(\d+)_$/;
const LOCAL_HASH_NAME_PATTERN = /^__hash_(.+)_(?:keys|values)__(\d+)_$/;
// The C blocks that are not `do ... end` in Ruby: a local that is set in them is there after them
const OPEN_BODY_PATTERN = /^control_(?:if|if_else|repeat_until|while)$/;

const isMethod = (script) => script.opcode === 'procedures_definition';

const variableNameOf = (Generator, block) => {
    const field = VARIABLE_FIELDS.find((name) => block.fields && block.fields[name]);
    const name = field ? Generator.getFieldValue(block, field) : null;
    return typeof name === 'string' ? name : null;
};

const inputBlockOf = (Generator, block, name) =>
    block && block.inputs && block.inputs[name] ? Generator.getBlock(block.inputs[name].block) : null;

/**
 * The marker of the local variable that a name of a variable or a list is of.
 * @param {?string} name - The name (`_t_1_`).
 * @returns {?string} The marker (`@ruby`:lvar:t:1), or null when it is not a name of a local.
 */
const localMarkerOfName = (name) => {
    const match = typeof name === 'string' && (name.match(LOCAL_HASH_NAME_PATTERN) || name.match(LOCAL_NAME_PATTERN));
    return match ? `@ruby:lvar:${match[1]}:${match[2]}` : null;
};

const isSameField = (a, b, name) =>
    Boolean(a?.fields?.[name] && b?.fields?.[name]) &&
    a.fields[name].id === b.fields[name].id &&
    a.fields[name].value === b.fields[name].value;

/**
 * Whether a marker is about the variable that a block has now.
 * @param {object} Generator - The RubyGenerator.
 * @param {string} marker - The marker.
 * @param {object} block - The block.
 * @param {string} name - The name of its variable or list (`_t_1_`).
 * @returns {boolean} False when it is about another variable. A marker that is not about a variable is true.
 */
const isAboutVariable = (Generator, marker, block, name) => {
    const local = marker.match(LOCAL_MARKER_PATTERN);
    if (local) {
        if (localMarkerOfName(name) === marker) return true;
        // The lists of a local hash can have another number than its marker: when scripts use `h` as different
        // things, the marker has the number of the script. The hash of another method has a marker of its own.
        const hash = name.match(LOCAL_HASH_NAME_PATTERN);
        return Boolean(hash) && hash[1] === local[1] && !Generator.hasLocalVariableComment(hash[1], hash[2]);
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
 * Whether the hash that a list is of has a name in Ruby: the lists of a local hash that is not a local any more
 * (`isUnsetLocal`) are only lists.
 * @param {object} block - A block with one of the lists.
 * @param {Array<string>} markers - Its markers.
 * @returns {boolean} True if it has a name.
 */
const hasHashName = (block, markers) =>
    !LOCAL_HASH_NAME_PATTERN.test(block.fields.LIST.value) ||
    markers.some((marker) => LOCAL_MARKER_PATTERN.test(marker));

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
        if (!states.has(comments)) states.set(comments, { writtenBlocks: new Set(), brokenLocals: null });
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
            if (!isKeysAndValues(block, values) || !hasHashName(block, markers)) return null;
            return followersOf(block, 1 + 2 * Number(hash[1]), (blocks, i) => (i % 2 === 0 ? block : values));
        }
        // delete the value, delete the key, push the key, push the value
        const keys = this.getBlock(block.next);
        if (!isKeysAndValues(keys, block) || !hasHashName(block, markers)) return null;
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
        return (
            isKeysAndValues(inputBlockOf(this, block, 'INDEX'), block) &&
            hasHashName(block, this.getRubyMarkers(block))
        );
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

    const isAssignment = (block, markers) =>
        /^(?:data_setvariableto|smalrubyRuby_setListToReturnValue)$/.test(block.opcode) ||
        (markers.some((marker) => /^@ruby:(?:array|hash):literal:\d+$/.test(marker)) &&
            Generator.blocksOfListLiteral(block, markers) !== null);

    // Whether the locals that a script sets are not read in the other scripts: only those of a script that is not
    // in a method or an event are.
    const hasOwnLocals = (script) =>
        isMethod(script) || Boolean(Generator.currentTarget.runtime?.getIsHat?.(script.opcode));

    /**
     * The local variables that a block was changed from or to on the blocks screen. The converter puts the marker
     * of the local on every block that sets it: a block that sets one without a marker was changed to it. A read
     * can have no marker (a saved project loses that of a read in an input), but the local of a method or an
     * event is not read out of it in Ruby.
     * @returns {Set<string>} The markers of the locals.
     */
    const changedLocals = () => {
        const changed = new Set();
        const blocks = Generator.currentTarget?.blocks?._blocks || {};
        const isMarked = Object.values(Generator.cache_.comments).some((c) => c.text?.includes('@ruby:lvar:'));
        if (!isMarked) return changed;
        const rootOf = (block) => {
            let root = block;
            while (root.parent && Generator.getBlock(root.parent)) root = Generator.getBlock(root.parent);
            return root;
        };
        const settingRoots = new Map();
        const readsWithoutMarker = [];
        Object.values(blocks).forEach((block) => {
            const markers = rubyMarkersOf(Generator.getCommentText(block));
            const local = markers.find((marker) => LOCAL_MARKER_PATTERN.test(marker));
            const name = variableNameOf(Generator, block);
            if (name === null) return;
            const isLiteral = markers.some((marker) => /^@ruby:(?:array|hash):literal:\d+$/.test(marker));
            if (local && isLiteral && !isAssignment(block, markers)) changed.add(local);
            const named = localMarkerOfName(name);
            if (local && local === named && isAssignment(block, markers)) {
                settingRoots.set(local, (settingRoots.get(local) || new Set()).add(rootOf(block)));
            }
            if (!local && named) readsWithoutMarker.push([named, block]);
            const isSet = SET_OPCODE_PATTERN.test(block.opcode) || isAssignment(block, markers);
            if (local ? isAboutVariable(Generator, local, block, name) : !isSet) return;
            [local, named].filter(Boolean).forEach((marker) => changed.add(marker));
        });
        readsWithoutMarker.forEach(([local, block]) => {
            const roots = settingRoots.get(local);
            const root = roots && rootOf(block);
            if (root && !roots.has(root) && (isMethod(root) || [...roots].every(hasOwnLocals))) changed.add(local);
        });
        return changed;
    };

    /**
     * Whether scripts that set a local variable have the same variable in Ruby: the script and its events share
     * the locals. A method has its own, and so does each event when the events use the name as different things
     * (`splitNames` of the converter), which gives them different numbers.
     * @param {string} local - The marker of the local.
     * @param {Array<object>} scripts - The first blocks of the scripts that set it.
     * @param {object} numbersOfEvents - The numbers of the locals of each name in the scripts that are not methods.
     * @returns {boolean} False when Ruby has a variable for each of them.
     */
    const isSharedLocal = (local, scripts, numbersOfEvents) =>
        scripts.length < 2 ||
        !(scripts.some(isMethod) || numbersOfEvents[local.match(LOCAL_MARKER_PATTERN)[1]]?.size > 1);

    /**
     * The local variables that Ruby can't read as locals any more, as a block was changed to another variable: a
     * block reads one before its script sets it, or in a script (a method) that does not set it, or scripts that
     * do not share their locals set it (issue #5338). The converter makes `t` and `@_t_1_` two variables, so every
     * block of such a local is written as `@_t_1_`.
     * @returns {Set<string>} Their markers.
     */
    const brokenLocals = () => {
        const state = stateOf();
        if (state.brokenLocals) return state.brokenLocals;
        const broken = new Set();
        state.brokenLocals = broken;
        const changed = changedLocals();
        if (changed.size === 0) return broken;

        const localOf = (block, markers, name) => {
            const local = markers.find((marker) => LOCAL_MARKER_PATTERN.test(marker));
            return local && isAboutVariable(Generator, local, block, name) ? local : localMarkerOfName(name);
        };
        const settingScripts = new Map([...changed].map((local) => [local, new Set()]));
        const numbersOfEvents = Object.create(null);
        const countNumber = (markers) => {
            const local = markers.map((marker) => marker.match(LOCAL_MARKER_PATTERN)).find(Boolean);
            if (local) (numbersOfEvents[local[1]] ||= new Set()).add(local[2]);
        };
        // In the order of the lines of Ruby. `set` has the locals that are set above.
        const visit = (firstId, set, script) => {
            for (let block = Generator.getBlock(firstId); block; block = Generator.getBlock(block.next)) {
                const inputs = Object.values(block.inputs || {});
                const isBody = (input) => input.name?.startsWith('SUBSTACK');
                inputs.filter((input) => !isBody(input)).forEach((input) => visit(input.block, set, script));
                const markers = rubyMarkersOf(Generator.getCommentText(block));
                if (!isMethod(script)) countNumber(markers);
                Object.values(block.fields || {}).forEach((field) => {
                    const local = localOf(block, markers, String(field.value));
                    if (!changed.has(local) || set.has(local)) return;
                    if (isAssignment(block, markers)) {
                        set.add(local);
                        settingScripts.get(local).add(script);
                    } else {
                        broken.add(local);
                    }
                });
                inputs.filter(isBody).forEach((input) => {
                    visit(input.block, OPEN_BODY_PATTERN.test(block.opcode) ? set : new Set(set), script);
                });
            }
        };
        Generator.currentTarget.blocks.getScripts().forEach((id) => visit(id, new Set(), Generator.getBlock(id)));
        settingScripts.forEach((scripts, local) => {
            if (!isSharedLocal(local, [...scripts], numbersOfEvents)) broken.add(local);
        });
        return broken;
    };

    /**
     * Look at the locals before the code of a target is made: `block.next` of a definition is null while its code
     * is made, so the body of the method would not be seen (issue #5338).
     */
    Generator.findUnsetLocals = function () {
        if (this.currentTarget) brokenLocals();
    };

    /**
     * Whether a local variable is not a local in Ruby any more, as a block was changed to another variable on the
     * blocks screen (see `brokenLocals`). It is written as an instance variable (`@_t_1_`).
     * @param {string} name - The name in Ruby (`t`).
     * @param {string} scopeIndex - The scope index in the name of the variable.
     * @returns {boolean} True if it is not a local.
     */
    Generator.isUnsetLocal = function (name, scopeIndex) {
        return brokenLocals().has(`@ruby:lvar:${name}:${scopeIndex}`);
    };

    // The marker of the local that a block was changed to, or null when it is another variable
    const chosenLocalOf = (name) => {
        const marker = localMarkerOfName(name);
        const match = marker && marker.match(LOCAL_MARKER_PATTERN);
        const isLocal =
            match &&
            Generator.hasLocalVariableComment(match[1], match[2]) &&
            !Generator.isUnsetLocal(match[1], match[2]);
        return isLocal ? marker : null;
    };

    /**
     * The markers of a block without those that are not true any more, as its variable was changed on the blocks
     * screen. Another local variable gets the marker of its own.
     * @param {object} block - The block.
     * @param {Array<string>} markers - Its markers.
     * @returns {Array<string>} The markers to read.
     */
    Generator.currentMarkersOf = function (block, markers) {
        const isSet = SET_OPCODE_PATTERN.test(block.opcode);
        const name = markers.length > 0 || isSet ? variableNameOf(this, block) : null;
        if (name === null) return markers;
        const current = markers.flatMap((marker) => {
            if (COMPOUND_MARKER_PATTERN.test(marker)) {
                return block.opcode !== 'data_setvariableto' || isCompoundAssignment(this, block) ? [marker] : [];
            }
            const local = marker.match(LOCAL_MARKER_PATTERN);
            if (!local) return isAboutVariable(this, marker, block, name) ? [marker] : [];
            if (isAboutVariable(this, marker, block, name))
                return this.isUnsetLocal(local[1], local[2]) ? [] : [marker];
            return [chosenLocalOf(name)].filter(Boolean);
        });
        // `@b = 5` was changed to a local
        const chosen = isSet && !markers.some((m) => LOCAL_MARKER_PATTERN.test(m)) ? chosenLocalOf(name) : null;
        return chosen === null ? current : [chosen, ...current];
    };

    return Generator;
}
