// === Smalruby: This file is Smalruby-specific (calls of the methods of the program kept in lines, issue #5353) ===
import { rubyMarkersOf } from '../ruby-markers.js';
import { rubyMethodNameOfProccode } from '../ruby-method-name';
import { METHOD_OPCODES } from './kept-return-values.js';
import {
    caseInfoOf,
    isBeginLoopBody,
    isCaseSubjectCall,
    isLoopConditionCall,
    isUnwrittenConditionCall,
    KEPT_NAME_PATTERN,
    rawCommentText,
} from './scrub.js';

/*
 * The call of a method of the program (`foo(0)`) is written where its value is read, not where its block is. When a
 * line is written between them (`@_ret2 = @x.upcase`), the Ruby would call the method after that line: the
 * value is kept in a variable in the place of the call (`@_ret3 = foo(0)`), and read from it. Which ones are kept is
 * decided before the code of a target is made, after the values of the method blocks (`keepReturnValues`).
 *
 * The method blocks of the subject of a `case` are written in the line of the `case` too. When such a line is
 * between them, they are written in the place of the blocks (`@_ret1 = @x.reverse`, then `case @_ret1`).
 */

const RETURN_PREFIX = '@ruby:return:';
const SUBJECT_PREFIX = '@ruby:case_subject_call:';
const LOOP_PATTERN = /^control_(?:repeat_until|while)$/;
const isSubstack = (name) => name.startsWith('SUBSTACK');

/**
 * Register the methods about the kept calls on the RubyGenerator.
 * @param {object} Generator - The RubyGenerator.
 * @returns {object} same as param.
 */
export default function (Generator) {
    const chainFrom = (id) => {
        const blocks = [];
        for (let b = Generator.getBlock(id); b; b = Generator.getBlock(b.next)) blocks.push(b);
        return blocks;
    };
    const bodyOf = (block) => chainFrom(block.inputs?.SUBSTACK?.block);

    /**
     * The key of the call that a block makes for its value (`foo`, or `foo:1` when it is kept aside).
     * @param {object} block - The block.
     * @returns {?string} The key, or null when it is not such a call.
     */
    const callKeyOf = (block) =>
        block.opcode === 'procedures_call' ? Generator.rubyMarkerValue(block, RETURN_PREFIX) : null;

    /**
     * Whether a statement reads the value of a call, not in its bodies. The `when`s of a `case` are compared before a
     * body runs, so those of all of them are included.
     * @param {object} statement - The statement.
     * @param {string} key - The key of the call.
     * @returns {boolean} True if it does.
     */
    const readsCall = (statement, key) => {
        const marker = `${RETURN_PREFIX}${key}`;
        // A saved project loses the marker of a read in an input: the name of the variable tells it
        const variableName = `_return_${key.replace(/:(\d+)$/, '_$1')}_`;
        const reads = (block) => {
            if (!block) return false;
            if (block.opcode === 'data_variable') {
                return (
                    Generator.hasRubyMarker(block, marker) ||
                    Generator.getFieldValue(block, 'VARIABLE') === variableName
                );
            }
            return Object.entries(block.inputs || {}).some(
                ([name, input]) => !isSubstack(name) && reads(Generator.getBlock(input.block)),
            );
        };
        if (reads(statement)) return true;
        // The block that keeps the value aside was changed to another variable: it is written with the call (data.js)
        if (
            statement.opcode === 'data_setvariableto' &&
            rubyMarkersOf(Generator.getCommentText(statement)).includes(marker) &&
            !Generator.hasRubyMarker(statement, marker)
        ) {
            return true;
        }
        const caseInfo = caseInfoOf(Generator, statement);
        const next = caseInfo && Generator.getBlock(statement.inputs.SUBSTACK2?.block);
        return Boolean(next) && caseInfoOf(Generator, next)?.id === caseInfo.id && readsCall(next, key);
    };

    Generator.readsCall = readsCall;

    /**
     * The call just before a block that returns its value from a method (`foo(n)` as the last line of a method). The
     * call has no line of its own, so its trailing comment is written on the line of the block (issue #5363).
     * @param {object} block - The block.
     * @returns {?object} The procedures_call block, or null.
     */
    Generator.callReturnedBy = function (block) {
        if (!this.isRubyReturnAssignment(block)) return null;
        const call = this.getBlock(block.parent);
        if (call?.opcode !== 'procedures_call' || call.next !== block.id) return null;
        if (this.keptReturnNameOf(call) !== null) return null;
        const key = callKeyOf(call) ?? rubyMethodNameOfProccode(call.mutation.proccode);
        return readsCall(block, key) ? call : null;
    };

    const isBang = (block) => String(Generator.getFieldValue(block, 'METHOD') || '').endsWith('!');

    /**
     * Whether a line is written for a statement between a call and the statement that reads its value.
     * @param {object} statement - The statement.
     * @param {Set<object>} kept - The calls kept until now.
     * @returns {boolean} True if one is, and it can change something or be changed by the call.
     */
    const isLine = (statement, kept) => {
        if (callKeyOf(statement) !== null) return kept.has(statement);
        // The call of a method block goes into the line that reads its value, unless it is kept
        if (METHOD_OPCODES.includes(statement.opcode)) {
            return isBang(statement) || Generator.keptReturnNameOf(statement) !== null;
        }
        if (isUnwrittenConditionCall(Generator, statement) || isCaseSubjectCall(Generator, statement)) return false;
        if (Generator.findRubyMarker(statement, '@ruby:list_arg:') !== null) return false;
        const value = Generator.rubyMarkerValue(statement, RETURN_PREFIX);
        return value === null || !/:(?:\d+|initialize)$/.test(value);
    };

    /**
     * The calls in the statements, with the statement whose line they are written in.
     * @param {Array<object>} statements - The statements linked to each other.
     * @returns {{kept: Set<object>, lineOf: Map}} The calls to keep, and the statement of each call.
     */
    const callsIn = (statements) => {
        const kept = new Set();
        const lineOf = new Map();
        // From the last one, as a call that is kept is a line, and a call can be in the argument of a later one
        for (let i = statements.length - 1; i >= 0; i--) {
            const key = callKeyOf(statements[i]);
            if (key === null) continue;
            const lines = [];
            // The number of the `case` whose subject has the method block that reads the value
            let caseId = null;
            for (let j = i + 1; j < statements.length; j++) {
                const statement = statements[j];
                const isRead = readsCall(statement, key);
                if (isRead && caseId === null && isCaseSubjectCall(Generator, statement)) {
                    caseId = Generator.rubyMarkerValue(statement, SUBJECT_PREFIX);
                } else if (isRead || (caseId !== null && caseInfoOf(Generator, statement)?.id === caseId)) {
                    lineOf.set(statements[i], lineOf.get(statement) || statement);
                    // `@a = [foo(0), 1]` is one line made of some statements
                    if (lines.some((line) => !Generator.isInLineOf(line, statement))) kept.add(statements[i]);
                    break;
                }
                // The value is overwritten: nothing reads it
                if (caseId === null && callKeyOf(statement) === key) break;
                if (isLine(statement, kept)) lines.push(statement);
            }
        }
        return { kept, lineOf };
    };

    const readsBlock = (block, isReader) =>
        Boolean(block) &&
        (isReader(block) ||
            Object.entries(block.inputs || {}).some(
                ([name, input]) => !isSubstack(name) && readsBlock(Generator.getBlock(input.block), isReader),
            ));

    /**
     * The statement that reads the value of a block of the subject of a `case`.
     * @param {Array<object>} statements - The statements linked to each other.
     * @param {number} index - The index of the method block, or of the block that saves its value.
     * @returns {number} The index of the statement, or -1.
     */
    const readerIndexOf = (statements, index) => {
        const source = statements[index];
        const isMethod = METHOD_OPCODES.includes(source.opcode);
        const id = isMethod ? null : Generator.getFieldId(source, 'VARIABLE');
        const isReader = (block) =>
            isMethod
                ? /^smalrubyRuby_returnValue(?:Truthy)?$/.test(block.opcode)
                : block.opcode === 'data_variable' && Generator.getFieldId(block, 'VARIABLE') === id;
        for (let i = index + 1; i < statements.length; i++) {
            if (readsBlock(statements[i], isReader)) return i;
            // The return value is that of the nearest method block
            if (isMethod && METHOD_OPCODES.includes(statements[i].opcode)) return -1;
        }
        return -1;
    };

    /**
     * The blocks of the subjects of the `case`s to write in lines of their own: a line that can change their values
     * is written before the line that they are in.
     * @param {Array<object>} statements - The statements linked to each other.
     * @param {{kept: Set<object>, lineOf: Map}} calls - The calls in them (see `callsIn`).
     * @returns {Array<object>} The method blocks and the blocks that save their values.
     */
    const subjectCallsInLines = (statements, { kept, lineOf }) => {
        const changes = (statement) => {
            if (!isLine(statement, kept)) return false;
            if (METHOD_OPCODES.includes(statement.opcode)) return isBang(statement);
            const isSave = statement.opcode === 'data_setvariableto';
            return !isSave || !KEPT_NAME_PATTERN.test(Generator.getFieldValue(statement, 'VARIABLE') || '');
        };
        const found = [];
        // The index of the line that each of them is written in
        const lineIndexes = new Map();
        for (let i = statements.length - 1; i >= 0; i--) {
            if (!isCaseSubjectCall(Generator, statements[i])) continue;
            const readerIndex = readerIndexOf(statements, i);
            if (readerIndex < 0) continue;
            const reader = statements[readerIndex];
            const holder = kept.has(reader) ? reader : lineOf.get(reader) || reader;
            const lineIndex = lineIndexes.get(holder) ?? statements.indexOf(holder);
            const isInLine = statements.slice(i + 1, lineIndex).some(changes);
            lineIndexes.set(statements[i], isInLine ? i : lineIndex);
            if (isInLine) found.push(statements[i]);
        }
        return found;
    };

    /**
     * The calls of the condition of a loop at the end of its body, which are the same as those before the loop. They
     * have no marker of their method, only `@ruby`:loop_condition_call.
     * @param {object} loop - The loop.
     * @param {Array<object>} calls - The calls before the loop.
     * @returns {?Array<object>} The calls in the body in the same order (none when the body has no calls), or null
     *     when they are not the same (changed on the blocks screen).
     */
    const callsAgainIn = (loop, calls) => {
        const again = bodyOf(loop).filter(
            (b) => b.opcode === 'procedures_call' && isLoopConditionCall(Generator.getCommentText(b)),
        );
        if (again.length === 0) return again;
        const isSame = (b, i) => b.mutation?.proccode === calls[i].mutation?.proccode;
        return again.length === calls.length && again.every(isSame) ? again : null;
    };

    /**
     * Decide which calls of the current target are kept, before its code is made.
     */
    Generator.keepCallValues = function () {
        // The calls at the end of the body of a loop: the call before the loop, by the id of the block
        this.conditionCallsBefore_ = new Map();
        // The ids of the calls before a loop that are lines of its body too
        this.keptConditionCalls_ = new Set();
        this.subjectCallsInLines_ = new Set();
        const comments = Object.values(this.cache_?.comments || {});
        const isNeeded = ({ text }) => text?.includes(RETURN_PREFIX) || text?.includes(SUBJECT_PREFIX);
        if (!this.currentTarget || !comments.some(isNeeded)) return;

        const groups = [];
        const visit = (id) => {
            const statements = chainFrom(id);
            const { kept, lineOf } = callsIn(statements);
            subjectCallsInLines(statements, { kept, lineOf }).forEach((block) => {
                this.subjectCallsInLines_.add(block.id);
                if (METHOD_OPCODES.includes(block.opcode)) groups.push([block]);
            });
            statements.forEach((statement) => {
                if (LOOP_PATTERN.test(statement.opcode)) {
                    const calls = statements.filter((one) => lineOf.get(one) === statement);
                    const again = calls.some((call) => kept.has(call)) ? callsAgainIn(statement, calls) : [];
                    if (again === null) calls.forEach((call) => kept.delete(call));
                    (again || []).forEach((block, i) => {
                        // The condition itself reads the call before the loop
                        const isArgument = !readsCall(statement, callKeyOf(calls[i]));
                        this.conditionCallsBefore_.set(block.id, { call: calls[i], isArgument });
                        if (kept.has(calls[i])) this.keptConditionCalls_.add(calls[i].id);
                    });
                    calls
                        .filter((call) => kept.has(call))
                        .forEach((call) => {
                            groups.push([call, ...(again || []).filter((_one, i) => calls[i] === call)]);
                        });
                }
            });
            statements.forEach((statement) => {
                if (kept.has(statement) && !LOOP_PATTERN.test(lineOf.get(statement).opcode)) groups.push([statement]);
                Object.entries(statement.inputs || {})
                    .filter(([name]) => isSubstack(name))
                    .forEach(([, input]) => visit(input.block));
            });
        };
        this.currentTarget.blocks.getScripts().forEach(visit);

        // The body before `begin ... end while` is not written, so it does not take the first names
        const isCopy = ([call]) => isBeginLoopBody(rawCommentText(this, call));
        [...groups.filter((group) => !isCopy(group)), ...groups.filter(isCopy)].forEach((group) => {
            const name = this.unusedReturnName();
            group.forEach((call) => this.keptReturnNames_.set(call.id, name));
        });
    };

    /**
     * The markers of a block that calls a method of the program. A call at the end of the body of a loop has those of
     * the call before the loop, when one of them is kept.
     * @param {object} block - The procedures_call block.
     * @returns {string} The markers joined with `,`.
     */
    Generator.callMarkerTextOf = function (block) {
        const before = this.conditionCallsBefore_?.get(block.id);
        return this.getRubyMarkerText(before ? before.call : block);
    };

    /**
     * Put the code of a call where the block that reads its value takes it from.
     * @param {object} block - The procedures_call block.
     * @param {string} key - The key of the call (`foo`, `foo:1`).
     * @param {string} code - The code of the call.
     * @returns {string} The line that keeps the value, or an empty text when the call is written where it is read.
     */
    Generator.keepOrCacheCall = function (block, key, code) {
        const name = this.keptReturnNameOf(block);
        // The condition of the loop is written before the body: nothing takes the calls that it reads
        if (this.conditionCallsBefore_?.get(block.id)?.isArgument !== false) {
            if (!this.returnCallCache_) this.returnCallCache_ = {};
            this.returnCallCache_[key] = name || code;
        }
        return name ? `${name} = ${code}\n` : '';
    };

    /**
     * Whether a block of the subject of a `case` is written in a line of its own, not in the line of the `case`.
     * @param {object} block - The method block, or the block that saves its value.
     * @returns {boolean} True if it is.
     */
    Generator.isSubjectCallInLine = function (block) {
        return Boolean(this.subjectCallsInLines_?.has(block.id));
    };

    /**
     * Whether a call before a loop is a line of the body of the loop too (see `beginLoopBodyOf`).
     * @param {object} block - The block.
     * @returns {boolean} True if it is.
     */
    Generator.isKeptConditionCall = function (block) {
        return Boolean(this.keptConditionCalls_?.has(block.id));
    };

    return Generator;
}
