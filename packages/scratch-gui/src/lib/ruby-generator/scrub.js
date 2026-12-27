// === Smalruby: This file is Smalruby-specific (comment/block-chain scrub handler for RubyGenerator) ===
import { registerRubyMarkers, rubyMarkersOf } from '../ruby-markers.js';

const INLINE_MARKER = '@ruby:comment_position:inline';
const INLINE_LAST_MARKER = '@ruby:comment_position:inline:last';
const START_MARKER = '@ruby:comment_position:start';

// The end of the numbered names `_rv_<number>_` / `_rv_truthy_<number>_`: a character of the private use area,
// so that a text of the program (`say("_rv_1_")`) is not taken for one. It never comes out in the Ruby.
export const RETURN_NAME_END = '\uE000';

// Before the trailing comment of a method block, until `inlineReturnValues` (smalruby-ruby.js) has moved the call and
// the comment into the line that reads the value: a character of the private use area, which a program does not have.
export const CALL_COMMENT_MARK = '\uE002';

/**
 * Whether a comment marks a block that calls a method of the condition of a loop again
 * (`@ruby`:loop_condition_call, put by the converter's `_conditionCallsAgain`).
 * @param {?string} comment - The comment text of the block.
 * @returns {boolean} True if it is the marker.
 */
export const isLoopConditionCall = (comment) => rubyMarkersOf(comment).includes('@ruby:loop_condition_call');

const MODIFIER_MARKERS = ['@ruby:syntax:if_modifier', '@ruby:syntax:unless_modifier'];
const METHOD_OPCODE_PATTERN = /^smalrubyRuby_(?:string|array|hash)Method$/;
// The variables that the converter keeps a return value in
export const KEPT_NAME_PATTERN = /^_ret\d+$/;

const hasMarker = (comment, marker) => rubyMarkersOf(comment).includes(marker);

/**
 * Whether a comment marks a block of the body of `begin ... end while cond` put once before the
 * loop (`@ruby`:begin_loop_body, put by the converter's `_beginLoopBodyCopy`, issue #1610).
 * @param {?string} comment - The comment text of the block.
 * @returns {boolean} True if it is the marker.
 */
export const isBeginLoopBody = (comment) => hasMarker(comment, '@ruby:begin_loop_body');

/**
 * The comment text of a block as it is kept, with the `@ruby`:begin_loop_body marker.
 * @param {object} Generator - The RubyGenerator.
 * @param {?object} block - The block.
 * @returns {?string} The comment text, or null.
 */
export const rawCommentText = (Generator, block) => {
    const comment = block && Generator.cache_ && Generator.cache_.comments[block.id];
    return comment ? comment.text : null;
};

/**
 * A comment text without the `@ruby`:begin_loop_body marker. The marker is added after the markers
 * the block has (e.g. `@ruby`:lvar:a:1), and the generators of the blocks read those markers as
 * the whole comment, so they must not see it when the body before the loop is written (issue #1610).
 * @param {?string} text - The comment text.
 * @returns {?string} The text without the marker, or null if nothing is left.
 */
const withoutBeginLoopBody = (text) => {
    if (!isBeginLoopBody(text)) {
        return text;
    }
    const stripped = text
        .replace(/,@ruby:begin_loop_body(?=$|[,\s])/g, '')
        .replace(/(^|\s)@ruby:begin_loop_body(?:,|(?=$|\s))/g, '$1');
    return stripped.trim() === '' ? null : stripped;
};

/**
 * Whether a comment marks the loop of `begin ... end while cond` (`@ruby`:syntax:begin_end).
 * @param {?string} comment - The comment text of the loop block.
 * @returns {boolean} True if it is the marker.
 */
export const isBeginLoop = (comment) => hasMarker(comment, '@ruby:syntax:begin_end');

/**
 * A text that is the same for two blocks that make the same code: the opcode, the fields, the
 * mutation and the blocks in the inputs (and the blocks after them in a substack), without the ids
 * of the blocks and comments. The ids of the variables / lists in the fields are kept: two variables
 * can have the same name (e.g. a local variable of another method).
 * @param {object} Generator - The RubyGenerator.
 * @param {?object} block - The first block.
 * @returns {string} The text of the block and the blocks after it.
 */
const chainSignature = (Generator, block) => {
    const parts = [];
    for (let b = block; b; b = Generator.getBlock(b.next)) {
        const fields = Object.keys(b.fields || {})
            .sort()
            .map((name) => `${name}=${JSON.stringify([b.fields[name].id, b.fields[name].value])}`);
        const mutation = b.mutation ? JSON.stringify(b.mutation, Object.keys(b.mutation).sort()) : '';
        const inputs = Object.keys(b.inputs || {})
            .sort()
            .map((name) => {
                const input = b.inputs[name];
                const shadow =
                    input.shadow && input.shadow !== input.block
                        ? chainSignature(Generator, Generator.getBlock(input.shadow))
                        : '';
                return `${name}:(${chainSignature(Generator, Generator.getBlock(input.block))}|${shadow})`;
            });
        parts.push(`${b.opcode}{${fields.join(',')}}[${mutation}](${inputs.join(',')})`);
    }
    return parts.join(';');
};

/**
 * Whether a block calls a method of the condition of a loop again, and is not written as the call is in the line
 * of the condition. The marked blocks that save a value in `@_ret<number>`, in the projects saved before the
 * converter stopped marking them, are written: the condition reads the variable (issue #5351). So is the call of a
 * method of the program that is kept in one (kept-call-values.js, issue #5353).
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block.
 * @returns {boolean} True if it is not written.
 */
export const isUnwrittenConditionCall = (Generator, block) => {
    if (!isLoopConditionCall(Generator.getCommentText(block))) return false;
    if (Generator.keptReturnNameOf(block)) return false;
    // The value of `@x.reverse.upcase` is saved after a chain of method blocks
    let b = block;
    while (b && METHOD_OPCODE_PATTERN.test(b.opcode)) b = Generator.getBlock(b.next);
    return !(
        b &&
        b.opcode === 'data_setvariableto' &&
        isLoopConditionCall(Generator.getCommentText(b)) &&
        KEPT_NAME_PATTERN.test(Generator.getFieldValue(b, 'VARIABLE') || '')
    );
};

/**
 * The previous block in a stack (the block whose `next` is the block), or null.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block.
 * @returns {?object} The previous block.
 */
const previousBlock = (Generator, block) => {
    const parent = Generator.getBlock(block.parent);
    return parent && parent.next === block.id ? parent : null;
};

/**
 * Whether a block can be one of the body of `begin ... end while cond` put before the loop: it has the marker, or it
 * is a call of the condition that is a line of the body too (`@_ret3 = foo(0)`, issue #5353).
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block.
 * @returns {boolean} True if it can be.
 */
const isInBodyCopy = (Generator, block) =>
    isBeginLoopBody(rawCommentText(Generator, block)) || Generator.isKeptConditionCall(block);

/**
 * The blocks of the body of `begin ... end while cond` put once before the loop (issue #1610),
 * when they are still the same as the body of the loop. The blocks that call the methods of the
 * condition before the loop (as many as the `@ruby`:loop_condition_call blocks at the end of the
 * body, issue #1606) are between them and the loop, or among the last ones of them, which save the values
 * of the condition (issue #5351). When they are not the same (changed on the
 * blocks screen), null: they are written as they are, and the loop is written as a plain loop.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} loop - The control_repeat_until block.
 * @returns {?{copy: Array, calls: Array, body: Array}} The blocks of the body and those of the calls before the
 *     loop, and the blocks of the body in the loop, in order, or null.
 */
export const beginLoopBodyOf = (Generator, loop) => {
    if (!loop || !isBeginLoop(Generator.getCommentText(loop))) {
        return null;
    }
    const substack = loop.inputs && loop.inputs.SUBSTACK;
    const body = [];
    const calls = [];
    for (let b = substack ? Generator.getBlock(substack.block) : null; b; b = Generator.getBlock(b.next)) {
        (isUnwrittenConditionCall(Generator, b) ? calls : body).push(b);
    }
    if (body.length === 0) {
        return null;
    }
    const callsBefore = [];
    const copy = [];
    let b = previousBlock(Generator, loop);
    while (b && callsBefore.length + copy.length < calls.length + body.length) {
        (isInBodyCopy(Generator, b) ? copy : callsBefore).unshift(b);
        b = previousBlock(Generator, b);
    }
    // One block of the copy more (left by a change) makes it not the same.
    if (
        callsBefore.length !== calls.length ||
        copy.length !== body.length ||
        (b && isBeginLoopBody(rawCommentText(Generator, b)))
    ) {
        return null;
    }
    const same = (xs, ys) =>
        xs.every((x, i) => {
            const y = ys[i];
            const sigX = chainSignature(Generator, { ...x, next: null });
            const sigY = chainSignature(Generator, { ...y, next: null });
            return sigX === sigY;
        });
    return same(copy, body) && same(callsBefore, calls) ? { copy, calls: callsBefore, body } : null;
};

/**
 * The blocks before the loop of `begin ... end while cond` (see `beginLoopBodyOf`), when a block is before one.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block.
 * @returns {?{copy: Array, calls: Array}} The blocks, or null.
 */
const beginLoopBodyAfter = (Generator, block) => {
    let b = block;
    // A loop in the body before the loop is a part of it
    while (b && (b.opcode !== 'control_repeat_until' || isBeginLoopBody(rawCommentText(Generator, b)))) {
        b = Generator.getBlock(b.next);
    }
    return beginLoopBodyOf(Generator, b);
};

/**
 * Whether a block is one of the blocks of the body of `begin ... end while cond` put before the
 * loop, and they are the same as the body of the loop (see `beginLoopBodyOf`): it is not written.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block with the `@ruby`:begin_loop_body marker.
 * @returns {boolean} True if it is not written.
 */
const isSkippedBeginLoopBody = (Generator, block) => {
    const before = beginLoopBodyAfter(Generator, block);
    return !!before && before.copy.some((c) => c.id === block.id);
};

/**
 * Whether a block calls a method of a string and so on in the condition of `begin ... end while cond`, before the
 * loop. Its call is written in the condition, not in a line before `begin` (issue #5351).
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block.
 * @returns {boolean} True if its line is not written.
 */
const isCallInBeginLoopCondition = (Generator, block) => {
    if (!METHOD_OPCODE_PATTERN.test(block.opcode)) return false;
    // `reverse!` changes the variable, so its line stays
    if ((Generator.getFieldValue(block, 'METHOD') || '').endsWith('!')) return false;
    const before = beginLoopBodyAfter(Generator, block);
    return !!before && before.calls.some((c) => c.id === block.id);
};

/**
 * The user lines of a comment of a block: the lines written before the line of the block, and the
 * trailing comment written at the end of the line (`@ruby`:comment_position:inline / inline:last).
 * @param {?string} comment - The comment text of the block.
 * @returns {{before: Array<string>, inline: string}} The lines before and the trailing comment.
 */
export const userCommentParts = (comment) => {
    if (!comment) {
        return { before: [], inline: '' };
    }
    const markers = rubyMarkersOf(comment);
    const userLines = comment.split('\n').filter((line) => !line.startsWith('@ruby:'));
    if (markers.includes(INLINE_LAST_MARKER)) {
        // The last user line is the trailing comment, the others are before (issue #1838).
        return {
            before: userLines.slice(0, -1),
            inline: userLines.length > 0 ? userLines[userLines.length - 1] : '',
        };
    }
    if (markers.includes(INLINE_MARKER)) {
        return { before: [], inline: userLines.join(' ') };
    }
    return { before: userLines, inline: '' };
};

/**
 * Whether the trailing comment of a block goes on the first line of its code: the definition of a method
 * (`def foo # c`), and a block whose comment has `@ruby`:comment_position:start (`loop do # c`). Else it
 * goes on the last line (`end # c`): a block with commands in it saved before the marker was added has
 * its trailing comment on `end`. An if written after its command (`move(10) if x # c`) has its
 * condition on the last line, after the line of the method block.
 * @param {object} block - The block.
 * @param {?string} comment - The comment text of the block.
 * @param {string} code - The code of the block.
 * @returns {boolean} True for the first line.
 */
const trailingCommentOnFirstLine = (block, comment, code) => {
    if (block.opcode === 'procedures_definition') return true;
    const markers = rubyMarkersOf(comment);
    const isModifier = markers.some((marker) => MODIFIER_MARKERS.includes(marker)) && !/(?:^|\n)end\n$/.test(code);
    return markers.includes(START_MARKER) && !isModifier;
};

/**
 * The code with the trailing comment at the end of its first line or of its last line.
 * @param {string} code - The code of the block, ending with a line break.
 * @param {string} inlineComment - The trailing comment.
 * @param {boolean} onFirstLine - Whether to put it on the first line.
 * @param {string} mark - A text to put before the comment (`CALL_COMMENT_MARK`).
 * @returns {string} The code with the comment.
 */
export const withTrailingComment = (code, inlineComment, onFirstLine = false, mark = '') => {
    const index = onFirstLine ? code.indexOf('\n') : code.length - 1;
    return `${code.slice(0, index)}${mark} # ${inlineComment.trim()}${code.slice(index)}`;
};

/**
 * The `case` that an if block is written as (`@ruby`:syntax:case:<subject>:<number>), or null when it is
 * written as an if: it has no marker, or its condition is not a `==` block (changed on the blocks screen).
 * The generator of the if (control.js) and the comments of its condition (scrub_) both use it.
 * @param {object} Generator - The RubyGenerator.
 * @param {?object} block - The if block.
 * @returns {?{subject: string, id: string, condBlock: object}} The subject, the number and the `==` block.
 */
export const caseInfoOf = (Generator, block) => {
    if (!block) return null;
    const marker = Generator.findRubyMarker(block, '@ruby:syntax:case:');
    const match = marker ? marker.match(/^@ruby:syntax:case:(.+):(\d+)$/) : null;
    if (!match) return null;
    const condId = block.inputs && block.inputs.CONDITION ? block.inputs.CONDITION.block : null;
    const condBlock = condId ? Generator.getBlock(condId) : null;
    if (!condBlock || condBlock.opcode !== 'operator_equals') return null;
    return { subject: match[1], id: match[2], condBlock };
};

/**
 * The next `when` of a `case`: the if block in the else of an if block, with the marker of the same `case`.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The if block of a `when`.
 * @param {object} caseInfo - Its `case` (see `caseInfoOf`).
 * @returns {?{block: object, info: object}} The if block and its `case`, or null when there is none.
 */
export const nextWhenOf = (Generator, block, caseInfo) => {
    const substack2 = block.opcode === 'control_if_else' ? block.inputs.SUBSTACK2 : null;
    const next = substack2 && substack2.block ? Generator.getBlock(substack2.block) : null;
    // A block after the if would be lost in a `when`: the if is written in the `else`.
    const info = next && !next.next ? caseInfoOf(Generator, next) : null;
    return info && info.subject === caseInfo.subject && info.id === caseInfo.id ? { block: next, info } : null;
};

/**
 * Whether a block calls a method of the subject of a `case` after it, or saves its value
 * (`@ruby`:case_subject_call:<number>, issue #5115): it is not written, as the subject is written in the
 * line of the `case`. When the `case` is not there (changed on the blocks screen), it is written, and so it is
 * when a line that can change its value is written between them (kept-call-values.js, issue #5353), or when its value
 * is kept for a block that reads it later (kept-return-values.js, issue #5358).
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block.
 * @returns {boolean} True if it is not written.
 */
export const isCaseSubjectCall = (Generator, block) => {
    const id = Generator.rubyMarkerValue(block, '@ruby:case_subject_call:');
    if (id === null || Generator.isSubjectCallInLine(block)) return false;
    // Changed to `reverse!` on the blocks screen: its line is written, as `case @x.reverse!` cannot be converted
    if (METHOD_OPCODE_PATTERN.test(block.opcode) && Generator.getFieldValue(block, 'METHOD')?.endsWith('!')) {
        return false;
    }
    for (let b = Generator.getBlock(block.next); b; b = Generator.getBlock(b.next)) {
        const caseInfo = caseInfoOf(Generator, b);
        if (caseInfo && caseInfo.id === id) return true;
    }
    return false;
};

/**
 * The statements that run before a block, the nearest first: those before the statement that holds it,
 * and those before each C block that holds that.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block.
 * @yields {object} The statement.
 */
export const statementsBefore = function* (Generator, block) {
    for (let child = block; child; ) {
        const parent = child.parent ? Generator.getBlock(child.parent) : null;
        if (parent && parent.next === child.id) yield parent;
        child = parent;
    }
};

/**
 * The code of the value of a block that calls a method of the subject of a `case`, or that saves its value.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} statement - The block that calls the method, or a data_setvariableto block.
 * @returns {Array} The code and its order.
 */
export const caseSubjectStatementCode = (Generator, statement) => {
    // The calls in the code are written in it: they are not read by the condition itself
    const reads = Generator.caseSubjectReads_;
    Generator.caseSubjectReads_ = null;
    try {
        if (statement.opcode === 'data_setvariableto') {
            return Generator.blockToCode(Generator.getBlock(statement.inputs.VALUE.block));
        }
        const order =
            Generator.getFieldValue(statement, 'METHOD') === '*'
                ? Generator.ORDER_MULTIPLICATIVE
                : Generator.ORDER_FUNCTION_CALL;
        return [Generator[statement.opcode](statement).trim(), order];
    } finally {
        Generator.caseSubjectReads_ = reads;
    }
};

/**
 * The variable that has the value of a method of the subject of a `case`, when the call is in the line before
 * an `if` (control.js, issue #5219). Only the lines that run before the block are looked at: a line in the
 * body of another `when` does not run.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block that reads the value, or the `if` itself.
 * @param {object} statement - The block that calls the method, or that saves its value.
 * @returns {?string} The name in Ruby, or null when there is no such line.
 */
export const savedCaseCallName = (Generator, block, statement) => {
    for (let b = block; b; b = b.parent ? Generator.getBlock(b.parent) : null) {
        const names = Generator.savedCaseCalls_?.get(b.id);
        if (names && names.has(statement.id)) return names.get(statement.id);
    }
    return null;
};

/**
 * The block of the subject of a `case` that is not written (see `isCaseSubjectCall`), whose value a block reads.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - A smalrubyRuby_returnValue block, or a data_variable block of a saved value.
 * @returns {?object} The block that calls the method, or that saves its value. Null when it is another block.
 */
export const caseSubjectStatementOf = (Generator, block) => {
    const isVariable = block.opcode === 'data_variable';
    if (isVariable && !KEPT_NAME_PATTERN.test(Generator.getFieldValue(block, 'VARIABLE') || '')) return null;
    const isSource = (statement) =>
        isVariable
            ? statement.opcode === 'data_setvariableto' &&
              Generator.getFieldId(statement, 'VARIABLE') === Generator.getFieldId(block, 'VARIABLE')
            : METHOD_OPCODE_PATTERN.test(statement.opcode);
    for (const statement of statementsBefore(Generator, block)) {
        if (isSource(statement)) return isCaseSubjectCall(Generator, statement) ? statement : null;
    }
    return null;
};

/**
 * The code of the subject of a `case` that a block reads the value of: the block that calls a method of the
 * subject, or that saves its value, is not written (see `isCaseSubjectCall`), so the call is written
 * where its value is read (issue #5133), or the variable that has its value when the `case` was written as an
 * `if` with the call in the line before (issue #5219).
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - A smalrubyRuby_returnValue block, or a data_variable block of a saved value.
 * @returns {?Array} The code and its order, or null when the value is not of such a block.
 */
export const caseSubjectCallCode = (Generator, block) => {
    const statement = caseSubjectStatementOf(Generator, block);
    if (!statement) return null;
    if (Generator.caseSubjectReads_) Generator.caseSubjectReads_.add(statement);
    const saved = savedCaseCallName(Generator, block, statement);
    return saved ? [saved, Generator.ORDER_ATOMIC] : caseSubjectStatementCode(Generator, statement);
};

/**
 * The names that the generator writes in another way than the text of the subject of a `case` has them:
 * the instance variables of `attr_accessor` and `attr_reader`.
 * @param {object} Generator - The RubyGenerator.
 * @returns {object} The names, for `isSameExpression`.
 */
export const namesInCaseSubject = (Generator) =>
    Object.fromEntries([...(Generator._attrReaderNames || [])].map((name) => [`@${name}`, name]));

/**
 * The comments of the blocks in the inputs of a block, without the comment of the block itself.
 * @param {object} Generator - The RubyGenerator.
 * @param {object} block - The block.
 * @returns {string} The comments, as `allNestedComments`.
 */
const nestedCommentsBelow = (Generator, block) =>
    Object.values(Generator.getInputs(block))
        .map((input) => Generator.getBlock(input.block))
        .filter(Boolean)
        .map((child) => Generator.allNestedComments(child))
        .join('');

/**
 * Register the scrub_ method on the RubyGenerator.
 * Handles comment output, block chaining (next), isStatement end, and inline comments.
 * @param {object} Generator - The RubyGenerator instance.
 * @returns {object} The Generator instance.
 */
export default function (Generator) {
    Generator.getCommentText = function (block) {
        return withoutBeginLoopBody(rawCommentText(this, block));
    };
    registerRubyMarkers(Generator);

    // A block that calls a method of the subject of a `case` is not written. Its code is made in the line of the
    // `case`: made here too, it would take the call in it (`case @x.delete(foo("q"))`) out of `returnCallCache_`.
    const { blockToCode } = Generator;
    Generator.blockToCode = function (block) {
        let written = block;
        while (written && !this.isConnectedValue(written) && isCaseSubjectCall(this, written)) {
            written = this.getBlock(written.next);
        }
        return blockToCode.call(this, written);
    };

    Generator.scrub_ = function (block, code) {
        if (code === null) {
            return '';
        }
        // A block that calls a method of the condition of a loop again at the end of its body is not
        // written: the condition is written once, as in Ruby (issue #1606).
        if (!this.isConnectedValue(block) && isUnwrittenConditionCall(this, block)) {
            return this.blockToCode(this.getBlock(block.next));
        }
        if (!this.isConnectedValue(block) && isCallInBeginLoopCondition(this, block)) {
            code = '';
        }
        // The body of `begin ... end while cond` before the loop is written once, in the loop (issue #1610).
        if (!this.isConnectedValue(block) && isInBodyCopy(this, block) && isSkippedBeginLoopBody(this, block)) {
            // A comment before `end while` is on the first block of the condition, which is among them (issue #5351)
            const { before, inline } = userCommentParts(this.getCommentText(block));
            const lines = [...before, inline].filter((line) => line.trim().length > 0);
            const comment = lines.length > 0 ? `${this.prefixLines(lines.join('\n'), '# ')}\n` : '';
            return comment + this.blockToCode(this.getBlock(block.next));
        }

        let commentCode = '';
        let inlineComment = '';
        if (!this.isConnectedValue(block)) {
            let comment = this.getCommentText(block);
            if (comment) {
                const parts = userCommentParts(comment);
                inlineComment = parts.inline;
                const filteredComment = parts.before.join('\n');
                if (filteredComment.trim().length > 0) {
                    commentCode += `${this.prefixLines(filteredComment, '# ')}\n`;
                }
            }
            if (inlineComment.trim().length === 0) {
                const call = this.callReturnedBy(block);
                if (call) inlineComment = userCommentParts(this.getCommentText(call) || '').inline;
            }
            const inputs = this.getInputs(block);
            for (const name in inputs) {
                const input = inputs[name];
                const childBlock = this.getBlock(input.block);
                if (childBlock) {
                    // The comment of the `==` block of the first `when` of a `case` is written on the line
                    // of the `when` (control.js), not before the `case`.
                    comment =
                        name === 'CONDITION' && caseInfoOf(this, block)
                            ? nestedCommentsBelow(this, childBlock)
                            : this.allNestedComments(childBlock);
                    if (comment) {
                        const filteredComment = comment
                            .split('\n')
                            .filter((line) => !line.startsWith('@ruby:'))
                            .join('\n');
                        if (filteredComment.trim().length > 0) {
                            commentCode += this.prefixLines(filteredComment, '# ');
                        }
                    }
                }
            }
        }

        // Check if this block has explicitly marked that its next chain should not be processed
        // (e.g., procedures_definition manually processes its body blocks)
        let nextCode = '';
        if (block._skipNextInScrub) {
            // Clean up the flag
            delete block._skipNextInScrub;
        } else {
            const nextBlock = this.getBlock(block.next);
            nextCode = this.blockToCode(nextBlock);
        }
        let endCode = '';
        if (block.isStatement) {
            if (nextCode !== '') {
                nextCode = this.prefixLines(nextCode, this.INDENT);
            }
            endCode = 'end\n';
            delete block.isStatement;
        }
        if (inlineComment.trim().length > 0 && code.endsWith('\n')) {
            const onFirstLine = trailingCommentOnFirstLine(block, this.getCommentText(block), code);
            const mark = METHOD_OPCODE_PATTERN.test(block.opcode) ? CALL_COMMENT_MARK : '';
            code = withTrailingComment(code, inlineComment, onFirstLine, mark);
        } else if (inlineComment.trim().length > 0 && code.trim() !== '' && !this.isConnectedValue(block)) {
            // A value-only line (`@a # c`) is a value block by itself: its code has no line break.
            code = `${code} # ${inlineComment.trim()}`;
        }
        // The calls of a `case` written as an `if` (control.js) are before the comments of the `if` (issue #5219)
        const codeBefore = this.codeBeforeBlock_?.get(block.id) || '';
        const written = codeBefore + commentCode + code + nextCode + endCode;
        // A method of a module goes to the code of the module with its comments (issue #5114)
        if (block._moduleNameInScrub) {
            const moduleName = block._moduleNameInScrub;
            delete block._moduleNameInScrub;
            if (!this._moduleMethodCodes[moduleName]) {
                this._moduleMethodCodes[moduleName] = [];
            }
            this._moduleMethodCodes[moduleName].push(written);
            return '';
        }
        return written;
    };

    return Generator;
}
