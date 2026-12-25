// === Smalruby: This file is Smalruby-specific (the symbols in the values of a runtime warning) ===
//
// Scratch has no symbol: `@s = :ok` puts the place of `ok` in the list `_symbols_` of the stage
// (docs/ruby-editor/bridging-patterns.md, P7), so a variable that has `:ok` has the number 1. Which one it
// is, is told by the blocks that put the value: when one of them puts the symbol and no other one can have
// put the same value, it is the symbol. Otherwise it stays a number (Issue #4906).
import { markersOfBlock, rubyHashKeyText } from './ruby-runtime-warnings';

/** The list of the names of the symbols. The conversion makes it: the student did not write it. */
const SYMBOLS_LIST = '_symbols_';
const SYMBOL_MARKER = '@ruby:symbol:';

/** The blocks that only read a variable or a list, show it, or take items away: they put no value. */
const PUTS_NOTHING = new Set([
    'data_variable',
    'data_showvariable',
    'data_hidevariable',
    'data_listcontents',
    'data_showlist',
    'data_hidelist',
    'data_itemoflist',
    'data_itemnumoflist',
    'data_lengthoflist',
    'data_listcontainsitem',
    'data_deleteoflist',
    'data_deletealloflist',
]);

/** The input of the value that a block puts in a variable or a list. */
const PUT_INPUTS = {
    data_setvariableto: 'VALUE',
    data_addtolist: 'ITEM',
    data_insertatlist: 'ITEM',
    data_replaceitemoflist: 'ITEM',
};

// What a block can have given, when it is not the name of a symbol.
/** It gives other values, not this one. */
const NOT_THIS = Symbol('not this value');
/** It can give this value, and it is not a symbol (or it is not known). */
const NOT_SYMBOL = Symbol('not a symbol');
/** It is being looked at, or it has been. */
const SEEN = Symbol('seen');

const isNumeric = (value) => String(value).trim() !== '' && !Number.isNaN(Number(value));
const isSameValue = (a, b) => String(a) === String(b) || (isNumeric(a) && isNumeric(b) && Number(a) === Number(b));

const parsed = (json) => {
    try {
        return JSON.parse(json) || [];
    } catch {
        return [];
    }
};

const symbolNameOfMarker = (markers) => {
    const marker = markers.find((m) => m.startsWith(SYMBOL_MARKER));
    return marker ? marker.slice(SYMBOL_MARKER.length) : null;
};

/**
 * Whether a list of the snapshot is the list of the names of the symbols.
 * @param {object} targets - The targets.
 * @param {?object} targets.stage - The stage.
 * @param {object} list - The list.
 * @param {string} list.id - Its id.
 * @param {string} list.name - Its name.
 * @returns {boolean} true for `$_symbols_`.
 */
const isSymbolsList = ({ stage }, { id, name }) =>
    name === SYMBOLS_LIST && Boolean(stage && stage.variables && stage.variables[id]);

/**
 * Make the function that tells the symbol in a value of the snapshot.
 * @param {object} targets - The targets.
 * @param {?object} targets.target - The target the block ran on.
 * @param {?object} targets.stage - The stage.
 * @param {Array<object>} [targets.all] - All the targets of the project: a variable of the stage can be set by
 *     any of them.
 * @param {object} [snapshot] - The snapshot.
 * @param {Array<object>} [snapshot.calls] - The calls: the innermost one tells whose arguments the snapshot has.
 * @returns {function(object, *): ?string} Gives the symbol as Ruby writes it (`:ok`) for a variable, a list or
 *     an argument of the snapshot and its value (an item, for a list), or null when it is not a symbol.
 */
const symbolReader = ({ target, stage, all }, { calls } = {}) => {
    const symbolsList = Object.values((stage && stage.variables) || {}).find(
        (v) => v.type === 'list' && v.name === SYMBOLS_LIST,
    );
    const names = ((symbolsList && symbolsList.value) || []).map((name) => String(name).toLowerCase());

    // The blocks that put a value in each variable and list, made when it is needed. The clones share the
    // blocks of their sprite.
    let putsById = null;
    const putsOf = (id) => {
        if (!putsById) {
            putsById = new Map();
            const containers = new Set();
            for (const owner of [target, stage, ...(all || [])]) {
                if (!owner || !owner.blocks || !owner.blocks._blocks || containers.has(owner.blocks)) continue;
                containers.add(owner.blocks);
                for (const block of Object.values(owner.blocks._blocks)) {
                    const field = block && block.fields && (block.fields.VARIABLE || block.fields.LIST);
                    if (!field || !field.id || PUTS_NOTHING.has(block.opcode)) continue;
                    if (!putsById.has(field.id)) putsById.set(field.id, []);
                    putsById.get(field.id).push({ owner, block, input: PUT_INPUTS[block.opcode] });
                }
            }
        }
        return putsById.get(id) || [];
    };

    const prototypeOf = (owner, proccode) =>
        Object.values(owner.blocks._blocks).find(
            (block) =>
                block &&
                block.opcode === 'procedures_prototype' &&
                block.mutation &&
                block.mutation.proccode === proccode,
        );

    // The values the calls of a method give to one of its arguments.
    const putsOfArgument = (owner, proccode, name) => {
        const prototype = prototypeOf(owner, proccode);
        if (!prototype) return [];
        const input = parsed(prototype.mutation.argumentids)[parsed(prototype.mutation.argumentnames).indexOf(name)];
        if (!input) return [];
        return Object.values(owner.blocks._blocks)
            .filter(
                (block) =>
                    block &&
                    block.opcode === 'procedures_call' &&
                    block.mutation &&
                    block.mutation.proccode === proccode,
            )
            .map((block) => ({ owner, block, input }));
    };

    // Two sprites can have methods of the same name, so the sprite is a part of the key.
    const argumentKey = (owner, proccode, name) => `${owner.id} ${proccode} ${name}`;

    // The method a block is in.
    const proccodeAround = (owner, block) => {
        let top = block;
        while (top && top.parent) top = owner.blocks.getBlock(top.parent);
        const custom = top && top.opcode === 'procedures_definition' && top.inputs && top.inputs.custom_block;
        const prototype = custom && owner.blocks.getBlock(custom.block);
        return prototype && prototype.mutation ? prototype.mutation.proccode : null;
    };

    const find = (value) => {
        const seen = new Set();
        let givenBy = null;

        const together = (key, puts) => {
            if (seen.has(key)) return SEEN;
            seen.add(key);
            const given = puts.map(givenBy);
            if (given.includes(NOT_SYMBOL)) return NOT_SYMBOL;
            const name = given.find((g) => typeof g === 'string');
            if (typeof name === 'string') return name;
            // No block puts this value: it had it from the start, and that is a number for all we know.
            return given.length > 0 && given.every((g) => g === SEEN) ? SEEN : NOT_SYMBOL;
        };

        givenBy = ({ owner, block: putter, input: inputName }) => {
            const input = inputName && putter.inputs && putter.inputs[inputName];
            const block = input && input.block ? owner.blocks.getBlock(input.block) : null;
            if (!block) return NOT_SYMBOL;
            const fields = block.fields || {};
            const name = symbolNameOfMarker(markersOfBlock(owner, block));
            if (block.opcode === 'data_itemnumoflist' && name !== null) {
                const place = names.indexOf(name.toLowerCase()) + 1;
                return place > 0 && isSameValue(place, value) ? name : NOT_THIS;
            }
            if (block.shadow) {
                const [field] = Object.values(fields);
                if (!field || !isSameValue(field.value, value)) return NOT_THIS;
                // `return :ok` puts the text `ok`, and the block that puts it has the marker.
                const returned = symbolNameOfMarker(markersOfBlock(owner, putter));
                return returned !== null && returned === String(value) ? returned : NOT_SYMBOL;
            }
            const read =
                (block.opcode === 'data_variable' && fields.VARIABLE) ||
                (block.opcode === 'data_itemoflist' && fields.LIST);
            if (read) return together(read.id, putsOf(read.id));
            if (block.opcode === 'argument_reporter_string_number' && fields.VALUE) {
                const proccode = proccodeAround(owner, block);
                const argument = fields.VALUE.value;
                return together(argumentKey(owner, proccode, argument), putsOfArgument(owner, proccode, argument));
            }
            return NOT_SYMBOL;
        };
        return together;
    };

    return (held, value) => {
        if (!target || !target.blocks || !target.blocks._blocks) return null;
        let given;
        if (held.kind === 'argument') {
            const call = calls && calls[calls.length - 1];
            if (!call) return null;
            given = find(value)(
                argumentKey(target, call.proccode, held.name),
                putsOfArgument(target, call.proccode, held.name),
            );
        } else {
            given = find(value)(held.id, putsOf(held.id));
        }
        return typeof given === 'string' ? rubyHashKeyText(`:${given}`, true) : null;
    };
};

export { isSymbolsList, symbolReader };
