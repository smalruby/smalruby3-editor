import { isSameExpression } from './same-expression.js';
import {
    CALL_COMMENT_MARK,
    beginLoopBodyOf,
    caseInfoOf,
    caseSubjectStatementCode,
    isUnwrittenConditionCall,
    namesInCaseSubject,
    savedCaseCallName,
    statementsBefore,
    userCommentParts,
    withTrailingComment,
} from './scrub.js';

/**
 * Define Ruby code generator for Control Blocks
 * @param {RubyGenerator} Generator The RubyGenerator
 * @returns {RubyGenerator} same as param.
 */
export default function (Generator) {
    Generator.control_wait = function (block) {
        const secs = Generator.valueToCode(block, 'DURATION', Generator.ORDER_NONE) || 0;
        return `sleep(${secs})\n`;
    };

    const hasWaitComment = function (block) {
        return Generator.hasRubyMarker(block, '@ruby:method:wait');
    };

    const hasWithScreenRefreshComment = function (block) {
        return Generator.hasRubyMarker(block, '@ruby:method:with_screen_refresh');
    };

    const forSave = function () {
        return Generator._options && Generator._options.forSave && String(Generator.version) !== '1';
    };

    const needsWithScreenRefresh = function (block) {
        // Comment takes priority (round-trip preservation)
        if (hasWithScreenRefreshComment(block)) return true;
        // Otherwise, forSave auto-adds it
        return forSave();
    };

    Generator.control_repeat = function (block) {
        // === Smalruby: Start of list argument copy ===
        // The copy of an array into the list of a parameter before a call (issue #2665) is the argument of the call
        if (Generator.findRubyMarker(block, '@ruby:list_arg:')) return '';
        // === Smalruby: End of list argument copy ===
        const times = Generator.valueToCode(block, 'TIMES', Generator.ORDER_RECEIVER) || 0;
        const branch = Generator.statementToCode(block, 'SUBSTACK') || '';
        const wait = hasWaitComment(block) ? `${Generator.INDENT}wait\n` : '';
        const suffix = needsWithScreenRefresh(block) ? '.with_screen_refresh' : '';
        return `${times}.times${suffix} do\n${branch}${wait}end\n`;
    };

    Generator.control_forever = function (block) {
        const branch = Generator.statementToCode(block, 'SUBSTACK') || '';
        const wait = hasWaitComment(block) ? `${Generator.INDENT}wait\n` : '';
        const suffix = needsWithScreenRefresh(block) ? '.with_screen_refresh' : '';
        return `loop${suffix} do\n${branch}${wait}end\n`;
    };

    /**
     * The user lines of comments, without the `@ruby:` lines.
     * @param {?string} text - The comments.
     * @returns {Array<string>} The lines.
     */
    const userLinesOf = (text) =>
        (text || '').split('\n').filter((line) => line.trim() && !line.startsWith('@ruby:'));

    /**
     * A line of a part of a block that is not written by the generic scrub (`when`, `elsif`) with the
     * comment of the block: the lines before it, and the trailing comment at its end.
     * @param {?object} block - The block whose comment is the comment of the line.
     * @param {string} line - The line, ending with a line break.
     * @param {Array<string>} moreBefore - More lines to write before it (the comments in the condition).
     * @returns {string} The code.
     */
    const lineWithComment = function (block, line, moreBefore = []) {
        const { before, inline } = userCommentParts(block ? Generator.getCommentText(block) : null);
        const beforeLines = [...moreBefore, ...before];
        const beforeCode = beforeLines.length > 0 ? `${Generator.prefixLines(beforeLines.join('\n'), '# ')}\n` : '';
        return `${beforeCode}${inline.trim() ? withTrailingComment(line, inline) : line}`;
    };

    const getCaseInfo = (block) => caseInfoOf(Generator, block);

    /**
     * Read code from blocks with the calls of the methods that wait in the cache (`returnCallCache_`), and
     * leave the calls there: every `when` reads the subject of its `case`.
     * @param {object} calls - The calls.
     * @param {function(): string} read - Reads the code.
     * @returns {{code: string, used: Array<string>}} What it returned, and the names of the calls that were read.
     */
    const readWithCalls = function (calls, read) {
        Generator.returnCallCache_ = { ...calls };
        const code = read();
        const used = Object.keys(calls).filter((name) => !Object.hasOwn(Generator.returnCallCache_, name));
        return { code, used };
    };

    /**
     * The `when`s of a `case`, in order: the if block and the next ones in its else with the same marker.
     * The values are read before the bodies are written: the blocks call the methods of all of them before
     * the `case`, and a call of the same method in a body would take the place of theirs (issue #5115).
     * @param {object} firstBlock - The if block of the `case`.
     * @param {object} caseInfo - Its `case` (see `caseInfoOf`).
     * @returns {{whens: Array<object>, calls: object}} The if blocks (`block`), the `==` blocks (`condBlock`), the
     *     values (`value`), the subjects that the blocks have now (`subject`) and the names of the calls that
     *     each of them reads (`valueCalls`, `subjectCalls`); and the calls that waited in the cache.
     */
    const whensOfCase = function (firstBlock, caseInfo) {
        const whens = [];
        const calls = Generator.returnCallCache_ || {};
        const used = new Set();
        const read = (block, name) => {
            const result = readWithCalls(calls, () => Generator.valueToCode(block, name, Generator.ORDER_NONE));
            result.used.forEach((call) => used.add(call));
            return result;
        };
        for (let block = firstBlock, info = caseInfo; block; ) {
            const condBlock = info.condBlock;
            const subject = read(condBlock, 'OPERAND1');
            const value = read(condBlock, 'OPERAND2');
            whens.push({
                block,
                condBlock,
                subject: String(Generator.nosToCode(subject.code)),
                subjectCalls: subject.used,
                value: value.code,
                valueCalls: value.used,
            });
            const substack2 = block.opcode === 'control_if_else' ? block.inputs.SUBSTACK2 : null;
            block = substack2 && substack2.block ? Generator.getBlock(substack2.block) : null;
            // A block after the if would be lost in a `when`: the if is written in the `else`.
            info = block && !block.next ? getCaseInfo(block) : null;
            if (!info || info.subject !== caseInfo.subject || info.id !== caseInfo.id) break;
        }
        Generator.returnCallCache_ = Object.fromEntries(Object.entries(calls).filter(([name]) => !used.has(name)));
        return { whens, calls };
    };

    /**
     * The subject to write in the line of a `case` (issue #5133): the text of the marker, as it was written in
     * Ruby, while the blocks are still the same expression; the expression of the blocks when they
     * were changed on the blocks screen.
     * @param {Array<object>} whens - The `when`s (see `whensOfCase`).
     * @param {object} caseInfo - The `case` (see `caseInfoOf`).
     * @returns {?string} The subject, or null when the `when`s do not have the same one: it is not a `case`.
     */
    const subjectOfCase = function (whens, caseInfo) {
        const names = namesInCaseSubject(Generator);
        const [{ subject }] = whens;
        if (whens.some((when) => !isSameExpression(when.subject, subject, names))) return null;
        return !subject || isSameExpression(subject, caseInfo.subject, names) ? caseInfo.subject : subject;
    };

    /**
     * A name for the value of a method, as the converter gives (`@_ret1`), that no variable has: the names of
     * the other sprites are skipped too, as `$_ret1` of the stage is a variable for all sprites.
     * @returns {string} The name in Ruby.
     */
    const nextSavedCallName = function () {
        const target = Generator.currentTarget;
        const runtime = target.runtime;
        const targets = [target, runtime && runtime.getTargetForStage(), ...((runtime && runtime.targets) || [])];
        const taken = new Set(
            targets.filter(Boolean).flatMap((t) => Object.values(t.variables || {}).map((v) => v.name)),
        );
        const given = new Set([
            ...[...Generator.savedCaseCalls_.values()].flatMap((names) => [...names.values()]),
            ...Generator.keptReturnNames_.values(),
        ]);
        for (let n = 1; ; n++) {
            const name = Generator.makeVariableName(target.isStage, `_ret${n}`);
            if (!taken.has(`_ret${n}`) && !given.has(name)) return name;
        }
    };

    /**
     * The conditions of a `case` that is written as `if` / `elsif`. The methods whose values they read are
     * called once in the lines before the `if`, as the blocks do, and the conditions read variables (issue
     * #5219). A method that only the value of one `when` calls is still called in its condition.
     * @param {object} firstBlock - The if block of the `case`.
     * @param {Array<object>} whens - Its `when`s (see `whensOfCase`).
     * @param {object} calls - The calls that waited in the cache before the `case`.
     * @returns {{conditions: Array<string>, names: object}} The conditions, and the variables of the calls that
     *     waited in the cache.
     */
    const conditionsWithSavedCalls = function (firstBlock, whens, calls) {
        const readCondition = ({ block }, cache) =>
            readWithCalls(cache, () => Generator.valueToCode(block, 'CONDITION', Generator.ORDER_NONE)).code;
        const rest = Generator.returnCallCache_;

        const methodReads = new Set();
        Generator.caseSubjectReads_ = methodReads;
        whens.forEach((when) => readCondition(when, calls));
        Generator.caseSubjectReads_ = null;
        const valueCalls = whens.flatMap((when) => when.valueCalls);
        const savedCalls = new Set([
            ...whens.flatMap((when) => when.subjectCalls),
            ...valueCalls.filter((name, i) => valueCalls.indexOf(name) !== i),
        ]);

        // The lines are in the order of the blocks
        const saved = [];
        for (const statement of statementsBefore(Generator, firstBlock)) {
            if (methodReads.has(statement)) saved.unshift({ statement });
            if (statement.opcode === 'procedures_call') {
                const marker = (Generator.getRubyMarkerText(statement) || '').match(/@ruby:return:([^,\s]+)/);
                if (marker && savedCalls.delete(marker[1])) saved.unshift({ statement, call: marker[1] });
            }
        }
        const names = {};
        const lines = [];
        const savedHere = Generator.savedCaseCalls_.get(firstBlock.id) || new Map();
        Generator.savedCaseCalls_.set(firstBlock.id, savedHere);
        saved.forEach(({ statement, call }) => {
            let name = savedCaseCallName(Generator, firstBlock, statement);
            if (!name || savedHere.has(statement.id)) {
                const code = call ? calls[call] : caseSubjectStatementCode(Generator, statement)[0];
                const variable =
                    statement.opcode === 'data_setvariableto' &&
                    Generator.variableName(Generator.getFieldId(statement, 'VARIABLE'));
                name = name || variable || nextSavedCallName();
                savedHere.set(statement.id, name);
                lines.push(`${name} = ${code}\n`);
            }
            if (call) names[call] = name;
        });
        // The lines of the block parameters (block-params.js) can be there already
        const before = Generator.codeBeforeBlock_.get(firstBlock.id) || '';
        Generator.codeBeforeBlock_.set(firstBlock.id, before + lines.join(''));

        const conditions = whens.map((when) => readCondition(when, { ...calls, ...names }));
        Generator.returnCallCache_ = rest;
        return { conditions, names };
    };

    /**
     * A function that writes the bodies of a `case`. Only one of the bodies runs, so each of them has the calls
     * that wait in the cache, and reads the variables of those that were saved before the `if`.
     * @param {object} names - The variables of the saved calls (see `conditionsWithSavedCalls`).
     * @returns {{write: function(object, string): string, finish: function(): void}} `write` writes a body, and
     *     `finish` takes the calls that the bodies read out of the cache.
     */
    const bodyWriterOf = function (names) {
        const waiting = Generator.returnCallCache_ || {};
        const read = new Set(Object.keys(names));
        const write = (block, name) => {
            const { code, used } = readWithCalls(
                { ...waiting, ...names },
                () => Generator.statementToCode(block, name) || '',
            );
            used.forEach((call) => read.add(call));
            return code;
        };
        const finish = () => {
            Generator.returnCallCache_ = Object.fromEntries(
                Object.entries(waiting).filter(([call]) => !read.has(call)),
            );
        };
        return { write, finish };
    };

    /**
     * Whether a statement in the body of a block is a `case` written as an `if` with lines before it: the body is
     * more than one statement, so the block cannot be a modifier (`... if x`).
     * @param {object} block - The block.
     * @returns {boolean} True if there is one. The body must be written already.
     */
    const hasCodeBeforeInBody = function (block) {
        const substack = block.inputs.SUBSTACK;
        for (let b = substack && Generator.getBlock(substack.block); b; b = Generator.getBlock(b.next)) {
            if (Generator.codeBeforeBlock_.get(b.id)) return true;
        }
        return false;
    };

    /**
     * The code of an if block with the marker of a `case`: `case` / `when`, or `if` / `elsif` when the `when`s do
     * not have the same subject any more.
     * @param {object} firstBlock - The if block.
     * @param {object} caseInfo - Its `case` (see `caseInfoOf`).
     * @returns {string} The code.
     */
    const controlCase = function (firstBlock, caseInfo) {
        const { whens, calls } = whensOfCase(firstBlock, caseInfo);
        const subject = subjectOfCase(whens, caseInfo);
        const { conditions, names } =
            subject === null ? conditionsWithSavedCalls(firstBlock, whens, calls) : { conditions: null, names: {} };
        const bodies = bodyWriterOf(names);
        const last = whens[whens.length - 1].block;
        const parts = whens.map(({ block, condBlock, value }, i) => {
            const branch = bodies.write(block, 'SUBSTACK');
            const line = conditions
                ? `${i === 0 ? 'if' : 'elsif'} ${conditions[i]}\n`
                : `when ${Generator.nosToCode(value)}\n`;
            // The comment of the `==` block is the comment of the line of the `when`.
            return `${lineWithComment(condBlock, line)}${branch}`;
        });
        const elseBranch = last.opcode === 'control_if_else' ? bodies.write(last, 'SUBSTACK2') : '';
        bodies.finish();
        if (elseBranch) parts.push(`else\n${elseBranch}`);
        return `${subject === null ? '' : `case ${subject}\n`}${parts.join('')}end\n`;
    };

    const getUnlessInfo = function (block) {
        if (Generator.hasRubyMarker(block, '@ruby:syntax:unless_else')) {
            return { hasElse: true };
        }
        if (Generator.hasRubyMarker(block, '@ruby:syntax:unless_modifier')) {
            return { isModifier: true };
        }
        if (Generator.hasRubyMarker(block, '@ruby:syntax:unless')) {
            return { hasElse: false };
        }
        return null;
    };

    // Extract condition from inside operator_not wrapper.
    // unless blocks store condition as operator_not(original_cond),
    // so we need to unwrap it to get the original condition for "unless" keyword output.
    const getUnlessCondition = function (block) {
        const condBlockId = block.inputs.CONDITION ? block.inputs.CONDITION.block : null;
        const condBlock = condBlockId ? Generator.getBlock(condBlockId) : null;
        if (condBlock && condBlock.opcode === 'operator_not') {
            return Generator.valueToCode(condBlock, 'OPERAND', Generator.ORDER_NONE) || false;
        }
        // Fallback: use the full condition as-is
        return Generator.valueToCode(block, 'CONDITION', Generator.ORDER_NONE) || false;
    };

    const getModifierInfo = function (block) {
        if (Generator.hasRubyMarker(block, '@ruby:syntax:if_modifier')) {
            return 'if';
        }
        return null;
    };

    /**
     * The trailing comment in the body of a modifier: that of its last command, or that of the command before the
     * modifier when the last command is `... if x` too. A command can be more blocks than one (`@a = [1, 2]`), and
     * its comment is on the first of them.
     * @param {object} block - The if block.
     * @returns {string} The comment, or an empty text.
     */
    const trailingCommentOfBody = (block) => {
        let comment = '';
        const substack = block.inputs.SUBSTACK;
        for (let b = substack && Generator.getBlock(substack.block); b; b = Generator.getBlock(b.next)) {
            const { inline } = userCommentParts(Generator.getCommentText(b));
            const isModifier = getModifierInfo(b) || getUnlessInfo(b)?.isModifier;
            comment = inline.trim() || (isModifier && trailingCommentOfBody(b)) || comment;
        }
        return comment;
    };

    /**
     * The line of a command with a modifier (`... if x`). The line of a method block is before the command until the
     * call is moved into it (`inlineReturnValues`), so the indent of the body is removed from every line. The
     * trailing comment of the command (`end if x # c`) goes after the condition, which would be in the comment.
     * @param {object} block - The if block.
     * @param {string} branch - The code of the body.
     * @param {string} modifier - The keyword and the condition.
     * @returns {string} The code.
     */
    const codeWithModifier = (block, branch, modifier) => {
        const body = branch.replace(new RegExp(`^${Generator.INDENT}`, 'gm'), '').trim();
        const comment = ` # ${trailingCommentOfBody(block)}`;
        if (comment === ' # ' || !body.endsWith(comment)) return `${body} ${modifier}\n`;
        const command = body.slice(0, -comment.length).replace(new RegExp(`${CALL_COMMENT_MARK}$`), '');
        return `${command} ${modifier}${comment}\n`;
    };

    Generator.control_if = function (block) {
        const caseInfo = getCaseInfo(block);
        if (caseInfo) return controlCase(block, caseInfo);
        const unlessInfo = getUnlessInfo(block);
        if (unlessInfo) {
            const operator = getUnlessCondition(block);
            const branch = Generator.statementToCode(block, 'SUBSTACK') || '';
            if (unlessInfo.isModifier && !hasCodeBeforeInBody(block)) {
                return codeWithModifier(block, branch, `unless ${operator}`);
            }
            return `unless ${operator}\n${branch}end\n`;
        }
        const modifierKeyword = getModifierInfo(block);
        if (modifierKeyword) {
            const operator = Generator.valueToCode(block, 'CONDITION', Generator.ORDER_NONE) || false;
            const branch = Generator.statementToCode(block, 'SUBSTACK') || '';
            if (hasCodeBeforeInBody(block)) return `${modifierKeyword} ${operator}\n${branch}end\n`;
            return codeWithModifier(block, branch, `${modifierKeyword} ${operator}`);
        }
        const operator = Generator.valueToCode(block, 'CONDITION', Generator.ORDER_NONE) || false;
        const branch = Generator.statementToCode(block, 'SUBSTACK') || '';
        return `if ${operator}\n${branch}end\n`;
    };

    /**
     * The number of the `@ruby`:syntax:elsif marker of a block.
     * @param {object} block - The block.
     * @returns {?string} The number, or null.
     */
    const elsifGroupOf = function (block) {
        const value = Generator.rubyMarkerValue(block, '@ruby:syntax:elsif:');
        return value !== null && /^\d+$/.test(value) ? value : null;
    };

    // A block in `else` before the `if` of `elsif` that calls a method of its condition: the call
    // and the block that keeps its value for a later call of the same method (issue #1615).
    const isElsifConditionCall = function (block) {
        // The copy of an array into the list of a parameter before the call (issue #2665)
        if (Generator.findRubyMarker(block, '@ruby:list_arg:')) return true;
        const comment = Generator.getRubyMarkerText(block);
        if (block.opcode === 'procedures_call') {
            return /^(?:@ruby:super(?::forwarding)?,)?@ruby:return:\S+$/.test(comment);
        }
        if (block.opcode === 'data_setvariableto') return /^@ruby:return:[^:,\s]+:\d+$/.test(comment);
        return false;
    };

    /**
     * Find the `if` of `elsif` in `else` of a block, after the blocks that call the methods of its
     * condition (issue #1615), and write those blocks: they write nothing and put the calls in the
     * cache that the condition takes them from.
     * @param {object} block - The control_if_else block of `if` / `elsif`.
     * @param {string} elsifGroup - The number of the `elsif` marker of the block.
     * @returns {?object} The block of `elsif`, or null when `else` is not only one `elsif`.
     */
    const elsifBlockOf = function (block, elsifGroup) {
        const substack2 = block.inputs.SUBSTACK2;
        const calls = [];
        let nextBlock = substack2 && substack2.block ? Generator.getBlock(substack2.block) : null;
        while (nextBlock && isElsifConditionCall(nextBlock)) {
            calls.push(nextBlock);
            nextBlock = Generator.getBlock(nextBlock.next);
        }
        if (!nextBlock || (nextBlock.opcode !== 'control_if' && nextBlock.opcode !== 'control_if_else')) {
            return null;
        }
        if (elsifGroupOf(nextBlock) !== elsifGroup) return null;
        // Blocks after the `if` would be lost in `elsif`.
        if (nextBlock.next) return null;
        if (calls.length === 0) return nextBlock;
        const written = calls.every((call) => {
            call._skipNextInScrub = true;
            const code = Generator.blockToCode(call);
            delete call._skipNextInScrub;
            return code === '';
        });
        return written ? nextBlock : null;
    };

    const controlIfElseInternal = function (block, isTopLevel) {
        const elsifGroup = elsifGroupOf(block);

        const nextBlock = elsifGroup ? elsifBlockOf(block, elsifGroup) : null;
        if (nextBlock) {
            const nextOperator = Generator.valueToCode(nextBlock, 'CONDITION', Generator.ORDER_NONE) || false;
            const nextBranch = Generator.statementToCode(nextBlock, 'SUBSTACK') || '';
            let nextBranch2 = '';
            if (nextBlock.opcode === 'control_if_else') {
                nextBranch2 = controlIfElseInternal(nextBlock, false);
            }
            // The block of `elsif` is not written by itself: its comment is the comment of the line.
            const condition = nextBlock.inputs.CONDITION && Generator.getBlock(nextBlock.inputs.CONDITION.block);
            const conditionComments = condition ? userLinesOf(Generator.allNestedComments(condition)) : [];
            const elsifLine = lineWithComment(nextBlock, `elsif ${nextOperator}\n`, conditionComments);
            return `${elsifLine}${nextBranch}${nextBranch2}`;
        }

        const branch2 = Generator.statementToCode(block, 'SUBSTACK2') || '';
        if (branch2 || isTopLevel) {
            return `else\n${branch2}`;
        }
        return '';
    };

    Generator.control_if_else = function (block) {
        const caseInfo = getCaseInfo(block);
        if (caseInfo) return controlCase(block, caseInfo);
        const unlessInfo = getUnlessInfo(block);
        if (unlessInfo && unlessInfo.hasElse) {
            const operator = getUnlessCondition(block);
            // Branches are in natural order: SUBSTACK = unless-then, SUBSTACK2 = unless-else
            const unlessThen = Generator.statementToCode(block, 'SUBSTACK') || '';
            const unlessElse = Generator.statementToCode(block, 'SUBSTACK2') || '';
            return `unless ${operator}\n${unlessThen}else\n${unlessElse}end\n`;
        }
        const operator = Generator.valueToCode(block, 'CONDITION', Generator.ORDER_NONE) || false;
        const branch = Generator.statementToCode(block, 'SUBSTACK') || '';
        const branch2 = controlIfElseInternal(block, true);
        return `if ${operator}\n${branch}${branch2}end\n`;
    };

    Generator.control_wait_until = function (block) {
        const operator = Generator.valueToCode(block, 'CONDITION', Generator.ORDER_NONE) || false;
        return `wait until ${operator}\n`;
    };

    const getWhileCondition = function (block) {
        const condBlockId = block.inputs.CONDITION ? block.inputs.CONDITION.block : null;
        const condBlock = condBlockId ? Generator.getBlock(condBlockId) : null;
        if (condBlock && condBlock.opcode === 'operator_not') {
            return Generator.valueToCode(condBlock, 'OPERAND', Generator.ORDER_NONE) || false;
        }
        // Fallback: use the full condition as-is
        return Generator.valueToCode(block, 'CONDITION', Generator.ORDER_NONE) || false;
    };

    const wrapWithScreenRefresh = function (branch) {
        // Indent the branch body one extra level inside with_screen_refresh.
        // branch is already indented one level (e.g. "  move(10)\n").
        const indented = branch.replace(/^(?=.)/gm, Generator.INDENT);
        return `${Generator.INDENT}with_screen_refresh do\n${indented}${Generator.INDENT}end\n`;
    };

    // Whether the body of a loop has only the blocks that call the methods of its condition again
    // (`@ruby`:loop_condition_call, issue #1606).
    const hasOnlyConditionCalls = function (block) {
        const substack = block.inputs.SUBSTACK;
        let child = substack ? Generator.getBlock(substack.block) : null;
        while (child) {
            if (!isUnwrittenConditionCall(Generator, child)) {
                return false;
            }
            child = Generator.getBlock(child.next);
        }
        return true;
    };

    Generator.control_repeat_until = function (block) {
        // `wait until bar(a) == 0`: a loop whose body only calls the methods of the condition again (issue #1606).
        // A block put in the body on the blocks screen is written, as `until ... end`.
        if (Generator.hasRubyMarker(block, '@ruby:syntax:wait_until') && hasOnlyConditionCalls(block)) {
            return Generator.control_wait_until(block);
        }
        const useScreenRefresh = needsWithScreenRefresh(block);
        const wait = hasWaitComment(block) ? `${Generator.INDENT}wait\n` : '';
        const isWhile = Generator.hasRubyMarker(block, '@ruby:syntax:while');
        let operator;
        if (isWhile) {
            operator = getWhileCondition(block);
        } else {
            operator = Generator.valueToCode(block, 'CONDITION', Generator.ORDER_NONE) || false;
        }
        const keyword = isWhile ? 'while' : 'until';
        const branch = Generator.statementToCode(block, 'SUBSTACK') || '';
        // `wait` goes in `with_screen_refresh do ... end`, the only statement the loop can have (issue #1656).
        const body = useScreenRefresh ? wrapWithScreenRefresh(`${branch}${wait}`) : `${branch}${wait}`;
        // `begin ... end while cond` (issue #1610): the body before the loop is not written (see scrub.js).
        if (beginLoopBodyOf(Generator, block)) {
            return `begin\n${body}end ${keyword} ${operator}\n`;
        }
        // An empty "repeat until" is `until x do` / `end`: `until x` / `end` is "wait until" (issue #1655).
        // A body of only the calls of the condition (not written, issue #1606) comes back from
        // `until x` / `end` as it is, so it does not get `do`.
        const substack = block.inputs && block.inputs.SUBSTACK;
        const emptyLoop = body === '' && !(substack && Generator.getBlock(substack.block));
        const doKeyword = emptyLoop ? ' do' : '';
        return `${keyword} ${operator}${doKeyword}\n${body}end\n`;
    };

    Generator.control_stop = function (block) {
        if (Generator.hasRubyMarker(block, '@ruby:syntax:return')) {
            // The block before it wrote `return`, unless its variable was changed (issue #5315)
            const assignment = Generator.getBlock(block.parent);
            const isChanged =
                Generator.hasRubyMarker(assignment, '@ruby:syntax:return') &&
                assignment.opcode === 'data_setvariableto' &&
                !Generator.findRubyMarker(assignment, '@ruby:return:');
            if (!isChanged) return '';
        }
        const target = Generator.quote_(Generator.getFieldValue(block, 'STOP_OPTION') || 'all');
        return `stop(${target})\n`;
    };

    Generator.control_start_as_clone = function (block) {
        block.isStatement = true;
        if (String(Generator.version) === '1') {
            return `self.when(:start_as_a_clone) do\n`;
        }
        return `when_start_as_a_clone do\n`;
    };

    Generator.control_create_clone_of = function (block) {
        if (Generator.hasRubyMarker(block, '@ruby:method:clone')) {
            return `clone\n`;
        }
        const target = Generator.valueToCode(block, 'CLONE_OPTION', Generator.ORDER_NONE);
        return `create_clone(${target})\n`;
    };

    Generator.control_create_clone_of_menu = function (block) {
        const target = Generator.quote_(Generator.getFieldValue(block, 'CLONE_OPTION') || '_myself_');
        return [target, Generator.ORDER_ATOMIC];
    };

    Generator.control_delete_this_clone = function () {
        return 'delete_this_clone\n';
    };

    return Generator;
}
