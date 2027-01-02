// === Smalruby: This file is Smalruby-specific (return values saved in instance variables, issue #1725) ===
import _ from 'lodash';
import { rubyMethodNameOfProccode } from '../ruby-method-name';
import { RubyToBlocksConverterError } from './errors';
import { LIST_ARGUMENT_MARKER, myBlocksMessages } from './my-blocks';

/**
 * The marker of a block that calls a method of the subject of a `case` (`@ruby`:case_subject_call:<number>,
 * the number of the `case`), or saves its value: the subject is written in the line of the `case` (issue #5115).
 */
export const CASE_SUBJECT_CALL_MARKER = '@ruby:case_subject_call';

/**
 * Whether a block calls a method of a string, an array or a hash (`"ab".reverse`).
 * @param {*} block - The block.
 * @returns {boolean} True if it does.
 */
export const isMethodBlock = (block) => !!block && /^smalrubyRuby_\w+Method$/.test(block.opcode);

const RETURN_VALUE_OPCODE = 'smalrubyRuby_returnValue';
const RETURN_VALUE_TRUTHY_OPCODE = 'smalrubyRuby_returnValueTruthy';
const TEMP_PREFIX = '@_ret';
const RETURN_VALUE_TEMP_TYPE = '';
const RETURN_CALL_PATTERN = /@ruby:return:\S+$/;
// The name of the method and the number of the call (`@ruby:return:foo:1`)
const RETURN_CALL_PARTS_PATTERN = /^@ruby:return:(.+?)(?::(\d+))?$/;
// The first block of a statement made of a chain of blocks, which read the values one after another
const CHAIN_STATEMENT_PATTERN = /@ruby:(?:array:literal:\d|hash:literal:\d|hash:set:(?:sym|str))/;
const TEMP_NAME_PATTERN = /[@$]_ret(\d+)(?![\w?!])/g;

/**
 * A call of a method block (`"cd".reverse`) used as a value becomes the method block before the statement
 * and a "return value" reporter in its place (`smalrubyRuby_returnValue`). The reporter gives the value of
 * the method block that ran last, so it is right only when its method block is the statement just before
 * the one that holds it, and that statement holds no other return value.
 *
 * `say(("ab" * 3).length + "cd".reverse.length)` breaks both: the two reporters gave the value of
 * `"cd".reverse`. Each of those calls now saves its return value in an instance variable of its own
 * (`@_ret1 = "ab" * 3`), and the statement reads the variables (issue #1725). A return value used once,
 * just after its call (`say("ab".reverse.upcase)`), stays a reporter.
 *
 * The call of a method of the program is written where its value is read, not where its block is. When a
 * line is written between them (`foo("ab".reverse.length) + "cd".reverse.length`), the return value in its
 * argument is saved too, or the generator could not write `"ab".reverse` there (issue #5239).
 *
 * `a >= b` has a copy of `a` and `b` in its second block. The copy of a return value reads the same variable
 * as the return value (issue #5355).
 * @mixes RubyToBlocksConverter
 */
const ReturnValueTemps = {
    /**
     * Remember which method block a return value reporter gives the value of.
     * @param {object} returnValueBlock - The smalrubyRuby_returnValue block.
     * @param {object} methodBlock - The method block that is put before the statement.
     */
    _recordReturnValueSource(returnValueBlock, methodBlock) {
        if (!this._context.returnValueSources) this._context.returnValueSources = Object.create(null);
        this._context.returnValueSources[returnValueBlock.id] = methodBlock.id;
    },

    /**
     * Remember that the copy of a return value reporter gives the value of the same method block (issue #5355).
     * @param {object} block - A block of any kind.
     * @param {object} copy - The copy of the block.
     */
    _copyReturnValueSource(block, copy) {
        const sourceId = (this._context.returnValueSources || {})[block.id];
        if (!sourceId) return;
        this._context.returnValueSources[copy.id] = sourceId;
        this._context.returnValueCopies.add(copy.id);
    },

    /**
     * Make the return value reporters of a value read the calls of an earlier visit of the same node.
     * @param {*} value - The value of the later visit.
     * @param {Array} calls - The blocks put before the statement by the later visit.
     * @param {Array} earlierCalls - Those of the earlier visit, in the same order.
     */
    _moveReturnValueSources(value, calls, earlierCalls) {
        const sources = this._context.returnValueSources || {};
        this._returnValueBlocksIn(value).forEach((reporter) => {
            const index = calls.findIndex((b) => this._isBlock(b) && b.id === sources[reporter.id]);
            if (index >= 0) this._recordReturnValueSource(reporter, earlierCalls[index]);
        });
    },

    /**
     * Have the return values in a value saved in variables, even one that is used once just after its
     * call: the generator can write the call only in the first line of a statement, not in its `when`.
     * @param {*} value - The value.
     */
    _keepReturnValuesInVariables(value) {
        if (!this._context.returnValuesToSave) this._context.returnValuesToSave = new Set();
        this._returnValueBlocksIn(value).forEach((b) => this._context.returnValuesToSave.add(b.id));
    },

    /**
     * The return value reporters in the inputs of a block, not those in the statements of a C block.
     * The `when`s of a `case` are compared before a statement runs, so those of all of them are included.
     * @param {object} block - A block of the statement.
     * @returns {Array<object>} The reporters, in the order of the inputs.
     */
    _returnValueBlocksIn(block) {
        return this._valueBlocksIn(block, (b) => b.opcode === RETURN_VALUE_OPCODE);
    },

    /**
     * The blocks in the inputs of a block (or the block itself) that match, not those in the statements of
     * a C block (see `_returnValueBlocksIn`). A literal (`@a = [foo(1), foo(2)]`) and `@h[:a] = ...` are a
     * chain of blocks: those of all of them are included (issue #5275).
     * @param {object|Primitive} block - A block of the statement, or an array on a line alone.
     * @param {Function} matches - Whether a block is one to find.
     * @returns {Array<object>} The blocks, in the order of the inputs.
     */
    _valueBlocksIn(block, matches) {
        const found = [];
        const walk = (b) => {
            if (!b) return;
            const comment = this._context.comments[b.comment];
            if (comment && CHAIN_STATEMENT_PATTERN.test(comment.text)) {
                for (let n = this._context.blocks[b.next]; n; n = this._context.blocks[n.next]) walk(n);
            }
            if (matches(b)) {
                found.push(b);
                return;
            }
            Object.keys(b.inputs || {}).forEach((name) => {
                if (name.startsWith('SUBSTACK')) return;
                const input = b.inputs[name];
                if (input && input.block) walk(this._context.blocks[input.block]);
            });
            const caseMarker = b.inputs && b.inputs.SUBSTACK2 ? this._caseMarkerOf(b) : null;
            const next = caseMarker ? this._context.blocks[b.inputs.SUBSTACK2.block] : null;
            if (next && this._caseMarkerOf(next) === caseMarker) walk(next);
        };
        const items = this._isPrimitive(block) && block.type === 'array' ? block.value : [block];
        items.filter((item) => this._isBlock(item)).forEach(walk);
        return found;
    },

    /**
     * Whether a number of a saved return value must not be used. A name the code already uses is
     * skipped, so the value of a variable written by the user is not overwritten. On a sprite, the name
     * of a variable of the stage is skipped too, and on the stage the name of a variable of a sprite:
     * `@_ret1` of the stage is a variable for all sprites, so `@_ret1` of a sprite would be an error.
     * @param {number} n - The number.
     * @returns {boolean} Whether `@_retN` is taken.
     */
    _returnValueTempTaken(n) {
        const context = this._context;
        if (!context.returnValueTempsInSource) {
            const source = [
                context.rootNode ? this._getSource(context.rootNode) : '',
                ...(context.importedModules || []).map(({ code }) => code),
            ].join('\n');
            const numbers = new Set();
            let match;
            TEMP_NAME_PATTERN.lastIndex = 0;
            while ((match = TEMP_NAME_PATTERN.exec(source)) !== null) {
                numbers.add(Number(match[1]));
            }
            context.returnValueTempsInSource = numbers;
        }
        if (context.returnValueTempsInSource.has(n) || this._returnValueTemps().reserved.has(n)) return true;
        const name = `${TEMP_PREFIX.slice(1)}${n}`;
        const known = context.variables && context.variables[name];
        if (known && known.scope !== (this._isStage() ? 'global' : 'instance')) return true;
        if (this._isStage() && this.vm && this.vm.runtime && this.vm.runtime.targets) {
            return this.vm.runtime.targets.some(
                (t) =>
                    !t.isStage &&
                    Object.values(t.variables || {}).some(
                        (v) => v.name === name && v.type === RETURN_VALUE_TEMP_TYPE,
                    ),
            );
        }
        return false;
    },

    /**
     * The numbers given so far in the code, and the numbers no other statement may use.
     * @returns {{given: Set<number>, reserved: Set<number>}} The two sets of the context.
     */
    _returnValueTemps() {
        const context = this._context;
        if (!context.returnValueTempsGiven) context.returnValueTempsGiven = new Set();
        if (!context.returnValueTempsReserved) context.returnValueTempsReserved = new Set();
        return { given: context.returnValueTempsGiven, reserved: context.returnValueTempsReserved };
    },

    /**
     * The next name for a saved return value.
     * @param {Set<number>} usedInStatement - The numbers already given in this statement.
     * @param {boolean} exclusive - Whether the statement calls a method of its own between saving a value
     *     and reading it: the method may run a statement that saves values too, so the numbers of this
     *     statement are used by no other statement.
     * @returns {string} The Ruby name (`@_ret1`).
     */
    _nextReturnValueTempName(usedInStatement, exclusive) {
        const { given, reserved } = this._returnValueTemps();
        let n = 1;
        const skipped = exclusive ? given : new Set();
        while (usedInStatement.has(n) || skipped.has(n) || this._returnValueTempTaken(n)) n++;
        usedInStatement.add(n);
        given.add(n);
        if (exclusive) reserved.add(n);
        return `${TEMP_PREFIX}${n}`;
    },

    /**
     * The marker of a block that calls a method of the program for its value, that keeps the value aside or
     * that reads it (`@ruby`:return:foo:1).
     * @param {object} block - The block.
     * @returns {?string} The marker, or null.
     */
    _returnCallMarkerOf(block) {
        const comment = this._context.comments[block.comment];
        const match = comment && comment.text.match(RETURN_CALL_PATTERN);
        return match ? match[0] : null;
    },

    /**
     * The name of the method that a block marked by `_returnCallMarkerOf` calls.
     * @param {object} block - The block.
     * @returns {string} The name (`foo` of `@ruby:return:foo:1`).
     */
    _returnCallNameOf(block) {
        return this._returnCallMarkerOf(block).match(RETURN_CALL_PARTS_PATTERN)[1];
    },

    /**
     * Whether the generator writes a line for a block put before a statement. The call of a method of the
     * program is written where its value is read, the calls of the subject of a `case` in the line of the
     * `case`, and the copy of an array into a parameter is not written.
     * @param {*} block - The block.
     * @returns {boolean} True if it does.
     */
    _isWrittenAsLine(block) {
        if (!this._isBlock(block)) return false;
        const comment = this._context.comments[block.comment];
        if (!comment) return true;
        return (
            this._returnCallMarkerOf(block) === null &&
            !comment.text.startsWith(CASE_SUBJECT_CALL_MARKER) &&
            !comment.text.startsWith(LIST_ARGUMENT_MARKER)
        );
    },

    /**
     * Whether a line is written between the call of a method of the program and the line the call is
     * written in, which is the one that reads its value (issue #5239).
     * @param {Array} blocks - The blocks put before the statement, then the statement.
     * @param {number} callIndex - The index of a block.
     * @returns {boolean} True if so. False for a block that is not such a call.
     */
    _isCallWrittenAfterAnotherLine(blocks, callIndex) {
        const call = blocks[callIndex];
        const marker = call.opcode === 'procedures_call' ? this._returnCallMarkerOf(call) : null;
        if (!marker) return false;
        const readsValue = (b) => b.opcode === 'data_variable' && this._returnCallMarkerOf(b) === marker;
        for (let i = callIndex + 1; i < blocks.length - 1; i++) {
            // The value is an argument of another call, which is written where its own value is read.
            const isRead = this._valueBlocksIn(blocks[i], readsValue).length > 0;
            if (isRead && blocks[i].opcode === 'procedures_call' && !this._isWrittenAsLine(blocks[i])) {
                return this._isCallWrittenAfterAnotherLine(blocks, i);
            }
            if (isRead) return false;
            if (this._isWrittenAsLine(blocks[i])) return true;
        }
        return false;
    },

    /**
     * The blocks put before a loop whose calls the generator writes in the line of its condition
     * (`while foo("ab".reverse) < 3`). The others are written as lines before the loop: the values saved
     * in variables (`@_ret1 = ...`) and the lines in `(...)` (issue #5351).
     * @param {Array} blocks - The blocks put before the loop, after the return values are saved.
     * @param {object} reader - The condition, or the loop.
     * @returns {Set<object>} The blocks.
     */
    _blocksWrittenInCondition(blocks, reader) {
        const found = new Set();
        const sources = this._context.returnValueSources || {};
        const isRead = (b) =>
            b.opcode === RETURN_VALUE_OPCODE ||
            b.opcode === RETURN_VALUE_TRUTHY_OPCODE ||
            (b.opcode === 'data_variable' && this._returnCallMarkerOf(b) !== null);
        const lastIndexBefore = (end, matches) =>
            _.findLastIndex(blocks.slice(0, end), (b) => this._isBlock(b) && matches(b));
        const add = (index) => {
            if (index < 0 || found.has(blocks[index])) return;
            found.add(blocks[index]);
            visit(blocks[index], index);
        };
        const visit = (block, end) => {
            this._valueBlocksIn(block, isRead).forEach((value) => {
                if (value.opcode !== 'data_variable') {
                    const sourceId = sources[value.id];
                    add(lastIndexBefore(end, (b) => (sourceId ? b.id === sourceId : isMethodBlock(b))));
                    return;
                }
                const marker = this._returnCallMarkerOf(value);
                const hasMarker = (b) => this._returnCallMarkerOf(b) === marker;
                const callIndex = lastIndexBefore(end, (b) => b.opcode === 'procedures_call' && hasMarker(b));
                if (callIndex < 0) return;
                add(callIndex);
                // The block after the call that keeps its value (`@_return_foo_1_`)
                const next = blocks[callIndex + 1];
                if (callIndex + 1 < end && next.opcode === 'data_setvariableto' && hasMarker(next)) found.add(next);
                // The copy of an array into a parameter, before the call
                for (let i = callIndex - 1; i >= 0 && this._isListArgumentCopy(blocks[i]); i--) found.add(blocks[i]);
            });
        };
        visit(reader, blocks.length);
        return found;
    },

    /**
     * Whether a block copies an array into a parameter of the method called after it.
     * @param {*} block - The block.
     * @returns {boolean} True if it does.
     */
    _isListArgumentCopy(block) {
        const comment = this._isBlock(block) && this._context.comments[block.comment];
        return !!comment && comment.text.startsWith(LIST_ARGUMENT_MARKER);
    },

    /**
     * The first call, in the blocks that run between a call and the block that reads its value, that runs the
     * method being converted: a call of the method itself, or of a method that calls it (issue #5278). It
     * runs the same statement again, which overwrites the value. A call that reads the value in its own
     * argument has read it before it runs (issue #5239).
     * @param {Array} blocks - The blocks put before the statement, then the statement.
     * @param {number} callIndex - The index of the block that gives the value.
     * @param {number} readIndex - The index of the block that reads it.
     * @returns {?object} The procedures_call block, or null.
     */
    _selfCallBetween(blocks, callIndex, readIndex) {
        const procedureName = this._context.currentProcedureName;
        if (!procedureName) return null;
        const runsItself = (b) => {
            if (b.opcode !== 'procedures_call') return false;
            const name = this._procedureNameOfCall(b);
            return name === procedureName || this._methodsRunInBodiesOf([name]).has(procedureName);
        };
        return this._blocksRunBy(blocks.slice(callIndex + 1, readIndex)).find(runsItself) || null;
    },

    /**
     * The error of a method that calls itself between another call and the line that reads its value.
     * @param {object} node - The node to show.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _recursiveCallAfterSavedValueError(node) {
        return new RubyToBlocksConverterError(
            node,
            this._translator(myBlocksMessages.recursiveCallAfterSavedValue, {
                SOURCE: this._getSource(node),
                NAME: this._context.currentProcedureName,
            }),
        );
    },

    /**
     * Keep the return values of the methods of the program that a statement reads after they are overwritten.
     * The value of `g(1)` is kept in a variable of the sprite until the line reads it (`@_return_g_`, or
     * `@_return_g_1_`). When a method that runs in between calls `g` (`g(1) + h(2)`), or a line in `(...)`
     * does, the variable is set again: the value is kept in one that no other statement uses (issue #5278).
     * When the method being converted runs in between (`return g(n) + f(n - 1)` in `f`), the same line sets
     * that one again too, so it is an error (issue #5270).
     * @param {Array} blocks - The blocks put before the statement, then the statement.
     * @returns {Array} The blocks, with a "set variable" block after each call whose value was not kept yet.
     */
    _keepReturnValuesNotOverwritten(blocks) {
        const markerOf = (b) => (this._isBlock(b) ? this._returnCallMarkerOf(b) : null);
        const readsValue = (b) => b.opcode === 'data_variable' && markerOf(b) !== null;
        // The call -> the blocks that read its value, and the calls whose value is overwritten before a read
        const readersOf = new Map();
        const overwritten = new Set();
        blocks.forEach((reader, readIndex) => {
            this._valueBlocksIn(reader, readsValue).forEach((value) => {
                const callIndex = _.findLastIndex(
                    blocks.slice(0, readIndex),
                    (b) => this._isBlock(b) && b.opcode === 'procedures_call' && markerOf(b) === markerOf(value),
                );
                if (callIndex < 0) return;
                const selfCall = this._selfCallBetween(blocks, callIndex, readIndex);
                if (selfCall) {
                    throw this._recursiveCallAfterSavedValueError(
                        this._context.procedureCallNodes[selfCall.id] || this._context.currentNode,
                    );
                }
                const call = blocks[callIndex];
                readersOf.set(call, [...(readersOf.get(call) || []), value]);
                if (this._isReturnValueSetBetween(blocks, callIndex, readIndex, value)) overwritten.add(call);
            });
        });
        if (overwritten.size === 0) return blocks;
        return blocks.flatMap((block, i) => {
            if (!overwritten.has(block)) return [block];
            const isKept =
                markerOf(blocks[i + 1]) === markerOf(block) && blocks[i + 1].opcode === 'data_setvariableto';
            const setBlock = this._keepReturnValueApart(block, isKept ? blocks[i + 1] : null, readersOf.get(block));
            return isKept ? [block] : [block, setBlock];
        });
    },

    /**
     * Whether the variable that keeps the return value of a call is set again before a block reads it.
     * @param {Array} blocks - The blocks put before the statement, then the statement.
     * @param {number} callIndex - The index of the call.
     * @param {number} readIndex - The index of the block that has the read.
     * @param {object} value - The block that reads the variable.
     * @returns {boolean} True if it is, or can be.
     */
    _isReturnValueSetBetween(blocks, callIndex, readIndex, value) {
        const procedureName = this._procedureNameOfCall(blocks[callIndex]);
        const between = this._blocksRunBy(blocks.slice(callIndex + 1, readIndex));
        const called = between.filter((b) => b.opcode === 'procedures_call').map((b) => this._procedureNameOfCall(b));
        if (this._methodsRunInBodiesOf(called).has(procedureName)) return true;
        const [, , number] = this._returnCallMarkerOf(value).match(RETURN_CALL_PARTS_PATTERN);
        // `@_return_g_` is set by every call of `g`, and `@_return_g_1_` by the block after a call.
        if (!number) return called.includes(procedureName);
        const setsVariable = (b) =>
            b.opcode === 'data_setvariableto' && b.fields.VARIABLE.id === value.fields.VARIABLE.id;
        return this._blocksRunBy(blocks.slice(callIndex + 2, readIndex)).some(setsVariable);
    },

    /**
     * Keep the return value of a call in a variable that no other statement uses (`@_return_g_<number>_`).
     * @param {object} call - The procedures_call block.
     * @param {?object} keptBlock - The block after the call that keeps the value, or null if there is none.
     * @param {Array<object>} readers - The blocks that read the value.
     * @returns {object} The block that keeps the value.
     */
    _keepReturnValueApart(call, keptBlock, readers) {
        const marker = this._returnCallMarkerOf(call);
        const [, name] = marker.match(RETURN_CALL_PARTS_PATTERN);
        const apartMarker = `@ruby:return:${name}:${this._returnValueNumberApart(name, call)}`;
        if (apartMarker === marker) return keptBlock;

        const variableFieldOf = (rubyName) => {
            const variable = this._lookupOrCreateVariable(rubyName);
            return { name: 'VARIABLE', id: variable.id, value: variable.name, variableType: variable.type };
        };
        const field = variableFieldOf(`@_return_${name}_${apartMarker.match(RETURN_CALL_PARTS_PATTERN)[2]}_`);
        let setBlock = keptBlock;
        if (setBlock) {
            // Another statement may use the variable: it is dropped only when none does.
            this._context.variables[setBlock.fields.VARIABLE.value].droppedIfUnused = true;
        } else {
            const source = this._createBlock('data_variable', 'value_variable', {
                fields: { VARIABLE: variableFieldOf(`@_return_${name}_`) },
            });
            setBlock = this._createBlock('data_setvariableto', 'statement', {
                inputs: { VALUE: { name: 'VALUE', block: source.id } },
            });
            source.parent = setBlock.id;
            setBlock.comment = this._createComment(marker, setBlock.id);
        }
        [setBlock, ...readers].forEach((b) => {
            b.fields = { VARIABLE: { ...field } };
        });
        [call, setBlock, ...readers].forEach((b) => {
            const comment = this._context.comments[b.comment];
            comment.text = comment.text.replace(RETURN_CALL_PATTERN, apartMarker);
        });
        return setBlock;
    },

    /**
     * The number of the variable that keeps the return value of a call (`@_return_g_<number>_`). A number that
     * makes the name of the return value of another method (`@_return_g_2_` of a method `g_2`) is skipped.
     * @param {string} name - The name of the method.
     * @param {number} index - Which of the numbers that can be used, from 1.
     * @returns {number} The number.
     */
    _returnValueNumber(name, index) {
        const isMethod = (n) =>
            this._analyses().some(({ procedures }) =>
                procedures.definitions.some((definition) => definition.name === `${name}_${n}`),
            );
        let number = 0;
        for (let left = index; left > 0; left--) {
            do number++;
            while (isMethod(number));
        }
        return number;
    },

    /**
     * The number of the variable that keeps the return value of a call apart. The numbers that count the
     * calls of a statement (`my-blocks.js`) are those before the count of the calls in the code. The same call
     * converted again (the condition of a loop) gets the same number.
     * @param {string} name - The name of the method in the marker.
     * @param {object} call - The procedures_call block.
     * @returns {number} The number.
     */
    _returnValueNumberApart(name, call) {
        const context = this._context;
        if (!context.returnValueNumbersApart) context.returnValueNumbersApart = new Map();
        const numbers = context.returnValueNumbersApart;
        const node = context.procedureCallNodes[call.id];
        if (!numbers.has(node)) {
            const given = [...numbers.values()].filter((entry) => entry.name === name).length;
            const index = Math.max(1, this._valueCallCountOf(name)) + given;
            numbers.set(node, { name, number: this._returnValueNumber(name, index) });
        }
        return numbers.get(node).number;
    },

    /**
     * Save the return values of a statement in instance variables where a reporter would give the value
     * of another call (see `ReturnValueTemps`).
     * @param {Array|object} visited - What visiting one statement returned: the blocks put before it, then
     *     the statement (or the value of the last line of a method).
     * @param {object} node - The node of the statement, for an error.
     * @returns {Array|object} The blocks, with a "set variable" block after each call whose value is saved.
     */
    _saveReturnValuesUsedTwice(visited, node) {
        if (!_.isArray(visited) || visited.length < 2) return visited;
        const result = this._keepReturnValuesNotOverwritten(visited);
        const sources = this._context.returnValueSources || {};
        const toSave = this._context.returnValuesToSave || new Set();
        const copies = this._context.returnValueCopies || new Set();
        const indexIn = (list, id) => list.findIndex((b) => this._isBlock(b) && b.id === id);
        const saved = [];
        result.forEach((consumer, i) => {
            const reporters = this._returnValueBlocksIn(consumer);
            reporters.forEach((reporter) => {
                const sourceId = sources[reporter.id];
                const sourceIndex = sourceId ? indexIn(result, sourceId) : -1;
                if (sourceIndex < 0) return;
                // The subject of a `case` is written in the line of the `case` with the methods in it.
                const isWrittenApart =
                    this._isWrittenAsLine(result[sourceIndex]) && this._isCallWrittenAfterAnotherLine(result, i);
                // `"ab".reverse.length >= 2`: a return value is written in one place of the Ruby, but it is read
                // two times. The copy is right as it is: its method block is just before the statement.
                const hasCopy = !copies.has(reporter.id) && reporters.some((other) => copies.has(other.id));
                if (
                    hasCopy ||
                    reporters.some((other) => sources[other.id] !== sourceId) ||
                    sourceIndex !== i - 1 ||
                    toSave.has(reporter.id) ||
                    isWrittenApart
                ) {
                    saved.push({ reporter, sourceId, sourceIndex, readIndex: i });
                }
            });
        });
        if (saved.length === 0) return result;

        // What runs after a saved value, before the statement reads it: a call of a method of the program
        // (`foo`), and the lines before the last one in `(...)`, which have saved values of their own.
        const firstSaved = Math.min(...saved.map(({ sourceId }) => indexIn(result, sourceId)));
        const afterSaved = this._blocksRunBy(result.slice(firstSaved + 1, -1));
        const callsAfterSaved = afterSaved.filter((b) => b.opcode === 'procedures_call');
        if (saved.some(({ sourceIndex, readIndex }) => this._selfCallBetween(result, sourceIndex, readIndex))) {
            // The call of the method itself would run this statement again and overwrite the values.
            throw this._recursiveCallAfterSavedValueError(node || this._context.currentNode);
        }
        const exclusive = callsAfterSaved.length > 0;

        const blocks = result.slice();
        const usedInStatement = this._returnValueTempsSetBy(afterSaved);
        // The variable of each call: the subject of a `case` is read by every `when`, and is saved once.
        const fieldOfSource = new Map();
        const saveValueOf = (sourceId) => {
            const variable = this._lookupOrCreateVariable(this._nextReturnValueTempName(usedInStatement, exclusive));
            const variableField = {
                name: 'VARIABLE',
                id: variable.id,
                value: variable.name,
                variableType: variable.type,
            };
            const value = this._createBlock(RETURN_VALUE_OPCODE, 'value');
            const setBlock = this._createBlock('data_setvariableto', 'statement', {
                fields: { VARIABLE: { ...variableField } },
                inputs: { VALUE: { name: 'VALUE', block: value.id } },
            });
            value.parent = setBlock.id;
            const sourceIndex = indexIn(blocks, sourceId);
            const sourceComment = this._context.comments[blocks[sourceIndex].comment];
            if (sourceComment && sourceComment.text.startsWith(CASE_SUBJECT_CALL_MARKER)) {
                setBlock.comment = this._createComment(sourceComment.text, setBlock.id);
            }
            blocks.splice(sourceIndex + 1, 0, setBlock);
            fieldOfSource.set(sourceId, variableField);
        };
        saved.forEach(({ reporter, sourceId }) => {
            if (!fieldOfSource.has(sourceId)) saveValueOf(sourceId);
            // The reporter keeps its place in the statement and reads the variable instead.
            reporter.opcode = 'data_variable';
            reporter.fields = { VARIABLE: { ...fieldOfSource.get(sourceId) } };
            reporter.inputs = {};
            this._context.store.setBlockType(reporter.id, 'value_variable');
            delete sources[reporter.id];
        });
        return blocks;
    },

    /**
     * The blocks that run with some statements: those linked after them and those in their bodies.
     * @param {Array} statements - The statements (a value among them is skipped).
     * @returns {Array<object>} The statement blocks.
     */
    _blocksRunBy(statements) {
        const found = new Set();
        const rest = statements.filter((b) => this._isBlock(b));
        while (rest.length > 0) {
            const b = rest.pop();
            if (!b || found.has(b)) continue;
            found.add(b);
            if (b.next) rest.push(this._context.blocks[b.next]);
            Object.keys(b.inputs || {}).forEach((name) => {
                if (name.startsWith('SUBSTACK')) rest.push(this._context.blocks[b.inputs[name].block]);
            });
        }
        return [...found];
    },

    /**
     * The numbers of the saved return values (`@_retN`) that some blocks set.
     * @param {Array<object>} blocks - The blocks.
     * @returns {Set<number>} The numbers.
     */
    _returnValueTempsSetBy(blocks) {
        const numbers = new Set();
        blocks.forEach((b) => {
            const match = b.opcode === 'data_setvariableto' && /^_ret(\d+)$/.exec(b.fields.VARIABLE.value);
            if (match) numbers.add(Number(match[1]));
        });
        return numbers;
    },

    /**
     * The name of the method a `procedures_call` block calls.
     * @param {object} block - The procedures_call block.
     * @returns {string} The name (the first word of its proccode).
     */
    _procedureNameOfCall(block) {
        const proccode = (block.mutation && block.mutation.proccode) || '';
        return rubyMethodNameOfProccode(proccode);
    },

    /**
     * Run a function and forget the numbers of saved return values it gave. The calls of the condition
     * of a loop made again at the end of its body save the values in the same variables as the
     * statement of the loop, which gives its numbers after them.
     * @param {Function} fn - The function.
     * @param {{given: Set<number>, reserved: Set<number>}} [state] - The numbers to run the function with
     *     (see `_copyOfReturnValueTemps`), instead of those given until now.
     * @returns {*} What the function returned.
     */
    _withReturnValueTempsKept(fn, state = this._returnValueTemps()) {
        const kept = this._copyOfReturnValueTemps();
        this._context.returnValueTempsGiven = new Set(state.given);
        this._context.returnValueTempsReserved = new Set(state.reserved);
        try {
            return fn();
        } finally {
            this._context.returnValueTempsGiven = kept.given;
            this._context.returnValueTempsReserved = kept.reserved;
        }
    },

    /**
     * A copy of the numbers of saved return values given so far, to run a function with them later
     * (see `_withReturnValueTempsKept`).
     * @returns {{given: Set<number>, reserved: Set<number>}} The two sets.
     */
    _copyOfReturnValueTemps() {
        const { given, reserved } = this._returnValueTemps();
        return { given: new Set(given), reserved: new Set(reserved) };
    },
};

export default ReturnValueTemps;
