// === Smalruby: This file is Smalruby-specific (Ruby extension generator) ===
import { METHODS_RETURNING_ARRAY } from '../ruby-to-blocks-converter/smalruby-ruby-definitions';
import { caseSubjectCallCode, statementsBefore } from './scrub.js';

// The end of the numbered names `_rv_<number>_` / `_rv_truthy_<number>_`: a character of the private use area,
// so that a text of the program (`say("_rv_1_")`) is not taken for one. It never comes out in the Ruby.
const RETURN_NAME_END = '\uE000';

// Between two lines that a block writes, of which the second reads the value of the line before the block: they
// are one line until `inlineReturnValues` has moved that line into it.
const LINE_BREAK_AFTER_INLINE = '\uE001';

/**
 * Define Ruby code generator for Smalruby Ruby Extension Blocks
 * @param {object} Generator - The RubyGenerator
 * @returns {object} same as param.
 */
export default function (Generator) {
    /**
     * The hash of `@h.keys` / `@h.values`. Their receiver is the keys (or values) list of the
     * hash, whose name must not come back into the Ruby code (`@_hash_h_keys_.keys`, issue #1652).
     * @param {object} block - A smalrubyRuby_hashMethod block.
     * @returns {?string} The Ruby name of the hash, or null for any other block.
     */
    const hashReceiver = function (block) {
        if (block.opcode !== 'smalrubyRuby_hashMethod') return null;
        const input = block.inputs && block.inputs.RECEIVER;
        const receiverBlock = input && Generator.getBlock(input.block);
        if (!receiverBlock || receiverBlock.opcode !== 'data_listcontents') return null;
        return Generator.hashVariableOfListBlock(receiverBlock);
    };

    const METHOD_OPCODES = ['smalrubyRuby_stringMethod', 'smalrubyRuby_arrayMethod', 'smalrubyRuby_hashMethod'];

    /**
     * The method block whose value a block reads: the nearest one of the statements that run before it. A
     * method block in a C block before it, or after it in a loop, is not looked at.
     * @param {object} block - A block that reads the return value.
     * @returns {?object} The method block, or null when there is none: there is no value yet.
     */
    const methodBlockBefore = function (block) {
        for (const statement of statementsBefore(Generator, block)) {
            if (METHOD_OPCODES.includes(statement.opcode)) return statement;
        }
        return null;
    };

    /**
     * The block in the receiver of a method block.
     * @param {object} methodBlock - The method block.
     * @returns {?object} The block, or null.
     */
    const receiverBlockOf = function (methodBlock) {
        const input = methodBlock.inputs && methodBlock.inputs.RECEIVER;
        return (input && Generator.getBlock(input.block)) || null;
    };

    /**
     * Whether a method block changes its receiver (`reverse!`).
     * @param {object} methodBlock - The method block.
     * @returns {boolean} true if it does.
     */
    const isBangMethod = (methodBlock) => (Generator.getFieldValue(methodBlock, 'METHOD') || '').endsWith('!');

    /**
     * The name of the variable or the list that `reverse!` and others change. The converter puts it in a field.
     * A block put from the palette has it in a text, as it had the receiver of `reverse` (issue #5343).
     * @param {object} methodBlock - The method block.
     * @returns {?string} The name, or null when a block is in the receiver: the VM takes its value as the name.
     */
    const changedNameOf = function (methodBlock) {
        if (!methodBlock.inputs || !methodBlock.inputs.RECEIVER) {
            return Generator.getFieldValue(methodBlock, 'RECEIVER') || '';
        }
        const receiver = receiverBlockOf(methodBlock);
        if (!receiver) return '';
        if (!receiver.shadow && receiver.opcode !== 'text') return null;
        const [field] = Object.values(receiver.fields || {});
        return field ? String(field.value) : '';
    };

    /**
     * What `reverse!` and others change, as the VM looks for it: a variable for a String, a list for an Array.
     * @param {object} methodBlock - The method block.
     * @returns {?{code: string, isList: boolean}} The receiver in Ruby, or null when there is nothing with the
     *     name: the block does nothing.
     */
    const changedReceiverOf = function (methodBlock) {
        const name = changedNameOf(methodBlock);
        if (name === null) {
            // Ruby cannot say it. `@r.reverse!` would change `@r`, which the block does not do. The converter
            // tells what to do for `@r.to_s.reverse!`.
            const code = Generator.valueToCode(methodBlock, 'RECEIVER', Generator.ORDER_RECEIVER);
            return { code: `${code || Generator.quote_('')}.to_s`, isList: false };
        }
        const isArray = methodBlock.opcode === 'smalrubyRuby_arrayMethod';
        const variable = () => Generator.variableNameByName(name);
        const list = () => Generator.listNameByName(name);
        let code = isArray ? list() : variable();
        if (code) return { code, isList: isArray };
        // `@a.reverse!` in Ruby comes back as written, also when the project has only the other one
        if (methodBlock.inputs && methodBlock.inputs.RECEIVER) return null;
        code = isArray ? variable() : list();
        return code ? { code, isList: !isArray } : null;
    };

    /**
     * The value of `reverse!` and others: the variable after it is changed, as calling the method again would
     * change it again. `say(@x.reverse!)` cannot be converted either.
     * @param {object} methodBlock - The method block.
     * @returns {?Array} The code and its order, or null when the block does nothing: its value is empty.
     */
    const changedValueOf = function (methodBlock) {
        const changed = changedReceiverOf(methodBlock);
        if (!changed) return null;
        // The VM returns the items of a list joined with a space
        if (methodBlock.opcode === 'smalrubyRuby_arrayMethod' && changed.isList) {
            const list = String(Generator.version) === '1' ? `list(${Generator.quote_(changed.code)})` : changed.code;
            return [`${list}.join(" ")`, Generator.ORDER_FUNCTION_CALL];
        }
        return [changed.code, Generator.ORDER_ATOMIC];
    };

    /**
     * Whether the value of a method block is an array in the Ruby of the block (issue #5339).
     * @param {object} methodBlock - The method block.
     * @returns {boolean} true if it is.
     */
    const returnsArray = function (methodBlock) {
        const method = Generator.getFieldValue(methodBlock, 'METHOD');
        if ((METHODS_RETURNING_ARRAY[methodBlock.opcode] || []).includes(method)) return true;
        // `reverse` of a String put after `split`: Ruby takes it for the one of the array
        if (method !== 'reverse') return false;
        const receiver = receiverBlockOf(methodBlock);
        if (!receiver) return false;
        if (receiver.opcode === 'data_listcontents') return true;
        const source = receiver.opcode === 'smalrubyRuby_returnValue' ? methodBlockBefore(receiver) : null;
        return Boolean(source) && returnsArray(source);
    };

    /**
     * Whether the value of a method block is made from a list, also through the method blocks before it.
     * @param {object} methodBlock - The method block.
     * @param {string} listName - The name of the list, as in the fields of the blocks.
     * @returns {boolean} true if it is.
     */
    const isMadeFromList = function (methodBlock, listName) {
        if (isBangMethod(methodBlock) && changedNameOf(methodBlock) === listName) return true;
        const reads = (block) => {
            if (!block) return false;
            if (block.fields && block.fields.LIST && block.fields.LIST.value === listName) return true;
            if (block.opcode === 'smalrubyRuby_returnValue') {
                const source = methodBlockBefore(block);
                return Boolean(source) && isMadeFromList(source, listName);
            }
            return Object.values(block.inputs || {}).some((input) => reads(Generator.getBlock(input.block)));
        };
        return Object.values(methodBlock.inputs || {}).some((input) => reads(Generator.getBlock(input.block)));
    };

    /**
     * A name `@_ret<number>` that no variable has, as the converter makes for a value to keep.
     * @returns {string} The name in Ruby.
     */
    const unusedValueName = function () {
        const target = Generator.currentTarget;
        const stage = target && target.runtime && target.runtime.getTargetForStage();
        const names = new Set(
            [target, stage].filter(Boolean).flatMap((one) => Object.values(one.variables).map((v) => v.name)),
        );
        let number = 1;
        while (names.has(`_ret${number}`)) number++;
        return `@_ret${number}`;
    };

    /**
     * The order of the expression that replaces `_rv_<number>_`: the call of the method block before it.
     * `"ab" * 3` is a multiplication, so the outer block puts parentheses around it where they are
     * needed: `-("ab" * 3)`, `("ab" * 3).length`, but not `"y" + "ab" * 3` (issue #1690). Any other
     * method makes a call.
     * @param {object} methodBlock - The method block.
     * @returns {number} The order of the expression.
     */
    const returnValueOrder = function (methodBlock) {
        return Generator.getFieldValue(methodBlock, 'METHOD') === '*'
            ? Generator.ORDER_MULTIPLICATIVE
            : Generator.ORDER_FUNCTION_CALL;
    };

    /**
     * The number of a method block in `_rv_<number>_`, and the code of its value. `inlineReturnValues` writes
     * the code where the line of the method block is not just before the line that reads the value.
     * @param {object} methodBlock - The method block.
     * @returns {{number: number, code: ?string}} They are kept until the code of all targets is made.
     */
    const returnSourceOf = function (methodBlock) {
        Generator.returnSources_ = Generator.returnSources_ || new Map();
        const sources = Generator.returnSources_;
        const key = `${Generator.currentTarget ? Generator.currentTarget.id : ''}:${methodBlock.id}`;
        if (!sources.has(key)) sources.set(key, { number: sources.size + 1, code: null });
        return sources.get(key);
    };

    /**
     * The name that a block writes for the value of a method block. `inlineReturnValues` replaces it.
     * @param {string} prefix - `_rv_` or `_rv_truthy_`.
     * @param {object} methodBlock - The method block.
     * @returns {string} The name.
     */
    const returnNameOf = (prefix, methodBlock) => `${prefix}${returnSourceOf(methodBlock).number}_${RETURN_NAME_END}`;

    /**
     * The code of the value that is not there yet. The VM gives an empty text, which Scratch reads as 0 where a
     * number or a note goes, and as black where a color goes. An empty text there (`move("")`) cannot be
     * converted back into blocks.
     * @param {object} block - A smalrubyRuby_returnValue block in an input.
     * @returns {string} The code, by the block under it.
     */
    const noValueCode = function (block) {
        const parent = Generator.getBlock(block.parent);
        const input = Object.values((parent && parent.inputs) || {}).find((one) => one.block === block.id);
        const shadow = input && input.shadow ? Generator.getBlock(input.shadow) : null;
        const opcode = shadow ? shadow.opcode : '';
        if (opcode.startsWith('math_') || opcode === 'note') return '0';
        return Generator.quote_(opcode === 'colour_picker' ? '#000000' : '');
    };

    /**
     * What to write after the receiver of `reverse` and `[]` of an array. The VM takes a text as the items
     * between the spaces, but in Ruby `"ab cd".reverse` and `"ab cd"[0]` are the ones of a String. `[]` is the
     * one of an array only just after `split`, also when the converter reads it.
     * @param {object} block - The method block.
     * @param {string} method - `reverse` or `[]`.
     * @returns {string} The code, or an empty text when the receiver is an array already.
     */
    const splitForItems = function (block, method) {
        const receiver = receiverBlockOf(block);
        if (receiver && receiver.opcode === 'data_listcontents') return '';
        const source =
            receiver && receiver.opcode === 'smalrubyRuby_returnValue' ? methodBlockBefore(receiver) : null;
        if (!source || !returnsArray(source)) return '.split(" ")';
        if (method === 'reverse' || Generator.getFieldValue(source, 'METHOD') === 'split') return '';
        return '.join(" ").split(" ")';
    };

    // --- Method call expression builder ---
    const buildMethodCallExpr = function (block) {
        const method = Generator.getFieldValue(block, 'METHOD') || 'reverse';

        let receiver;
        if (isBangMethod(block)) {
            const changed = changedReceiverOf(block);
            if (!changed) return null;
            receiver = changed.code;
        } else {
            receiver =
                hashReceiver(block) ||
                Generator.valueToCode(block, 'RECEIVER', Generator.ORDER_RECEIVER) ||
                Generator.quote_('');
            if (block.opcode === 'smalrubyRuby_arrayMethod' && ['reverse', '[]'].includes(method)) {
                receiver += splitForItems(block, method);
            }
        }

        const hasArg1 = block.inputs && block.inputs.ARG1;
        if (!hasArg1) {
            return `${receiver}.${method}`;
        }

        // `[n]` of what `split` gives (issue #4461): `"8:9".split(":")[0]`.
        if (method === '[]') {
            const index = Generator.valueToCode(block, 'ARG1', Generator.ORDER_NONE) || '0';
            return `${receiver}[${index}]`;
        }

        // Operator methods: generate infix notation (e.g. receiver * arg). The right side of `*`
        // needs parentheses only for an operator as loose as `*` or looser: `"ab" * a.length`,
        // `"ab" * (1 + 2)`.
        if (method === '*') {
            const operand =
                Generator.valueToCode(block, 'ARG1', Generator.ORDER_MULTIPLICATIVE) || Generator.quote_('');
            return `${receiver} ${method} ${operand}`;
        }

        // Arguments need no parentheses: `"ab".delete(a.reverse)`, not `"ab".delete((a.reverse))`.
        const arg1 = Generator.valueToCode(block, 'ARG1', Generator.ORDER_NONE) || Generator.quote_('');
        const arg2 = Generator.valueToCode(block, 'ARG2', Generator.ORDER_NONE);

        const args = [arg1];
        if (arg2) args.push(arg2);

        return `${receiver}.${method}(${args.join(', ')})`;
    };

    // --- Class method COMMAND blocks ---
    // Always generate as statement. Post-processing inlines _rv_ references.
    const generateMethodCall = function (block) {
        const expr = buildMethodCallExpr(block);
        // `reverse!` of a name that is not there does nothing
        if (expr === null) return '';
        returnSourceOf(block).code = expr;
        return `${expr}\n`;
    };

    Generator.smalrubyRuby_stringMethod = generateMethodCall;
    Generator.smalrubyRuby_arrayMethod = generateMethodCall;
    Generator.smalrubyRuby_hashMethod = generateMethodCall;

    // --- Helpers: the names of block parameters, from the comment of the loop ---
    /**
     * @param {object} loop - A block of a method with a block (`times`, `each`).
     * @returns {Map<string, string>} The names of its parameters by their numbers, in order.
     */
    const blockParamNames = function (loop) {
        return new Map(
            Generator.getRubyMarkers(loop)
                .map((marker) => marker.match(/^@ruby:block_param:(\d+):(\S+)$/))
                .filter(Boolean)
                .map(([, idx, name]) => [idx, name]),
        );
    };

    /**
     * The name of the parameter that a value block is of. The parameters of a loop in a loop have the same
     * number, so it is of the nearest loop whose parameter has the name in the marker of the block
     * (issue #5164), or else of the nearest loop that has a parameter with the number (moved there on the blocks
     * screen, or without a marker). The VM reads its value in the same way (block-params.js).
     * @param {object} block - A smalrubyRuby_blockParam block.
     * @param {string} idx - Its number.
     * @returns {?string} The name, or null when it is in no such loop.
     */
    const nameOfBlockParam = function (block, idx) {
        const lvar = Generator.getRubyMarkers(block)
            .map((marker) => marker.match(/^@ruby:lvar:([^:,]+)/))
            .find(Boolean);
        let nearest = null;
        let child = block;
        while (child && child.parent) {
            const parent = Generator.getBlock(child.parent);
            const substack = parent && parent.inputs && parent.inputs.SUBSTACK;
            // The receiver of a loop (`i.times do |j|`) is outside of it
            if (substack && substack.block === child.id) {
                const name = blockParamNames(parent).get(idx);
                if (name && lvar && name === lvar[1]) return name;
                nearest = nearest || name || null;
            }
            child = parent;
        }
        return nearest;
    };

    // The body is the SUBSTACK, so `end` closes it here. The next block is the statement after the
    // loop: `isStatement` (for hat blocks, whose next block is the body) would put it inside (#1628).
    const blockMethodCode = function (block, call) {
        const names = [...blockParamNames(block).values()];
        const params = names.length > 0 ? ` |${names.join(', ')}|` : '';
        const branch = Generator.statementToCode(block, 'SUBSTACK') || '';
        return `${call} do${params}\n${branch}end\n`;
    };

    // --- Array method with block (CONDITIONAL, C-shape) ---
    Generator.smalrubyRuby_arrayMethodWithBlock = function (block) {
        const receiver = Generator.valueToCode(block, 'RECEIVER', Generator.ORDER_RECEIVER) || Generator.quote_('');
        const method = Generator.getFieldValue(block, 'METHOD') || 'each';

        return blockMethodCode(block, `${receiver}.${method}`);
    };

    // --- Hash method with block (CONDITIONAL, C-shape) ---
    Generator.smalrubyRuby_hashMethodWithBlock = function (block) {
        const receiver = Generator.valueToCode(block, 'RECEIVER', Generator.ORDER_RECEIVER) || Generator.quote_('');
        const method = Generator.getFieldValue(block, 'METHOD') || 'each';

        return blockMethodCode(block, `${receiver}.${method}`);
    };

    // --- Number method with block (CONDITIONAL, C-shape) ---
    Generator.smalrubyRuby_numberMethodWithBlock = function (block) {
        const receiver = Generator.valueToCode(block, 'RECEIVER', Generator.ORDER_RECEIVER) || '0';
        const method = Generator.getFieldValue(block, 'METHOD') || 'times';

        return blockMethodCode(block, `${receiver}.${method}`);
    };

    // --- Block parameter (REPORTER) ---
    Generator.smalrubyRuby_blockParam = function (block) {
        const param = Generator.getFieldValue(block, 'PARAM') || '_1';
        const idx = param.replace('_', '');
        // In no loop that has it (put there on the blocks screen), it has no name
        return [nameOfBlockParam(block, idx) || `_bp_${idx}_`, Generator.ORDER_ATOMIC];
    };

    // --- Return value (REPORTER) ---
    Generator.smalrubyRuby_returnValue = function (block) {
        const callCode = caseSubjectCallCode(Generator, block);
        if (callCode) return callCode;
        const methodBlock = methodBlockBefore(block);
        if (!methodBlock) {
            // By itself it does nothing, so nothing is written. The converter leaves one for a line of only
            // `"ab".reverse` at the top level, and a line of `""` must not be added to that Ruby.
            if (!block.parent) return ['', Generator.ORDER_ATOMIC];
            return [noValueCode(block), Generator.ORDER_ATOMIC];
        }
        if (isBangMethod(methodBlock)) {
            return changedValueOf(methodBlock) || [noValueCode(block), Generator.ORDER_ATOMIC];
        }
        return [returnNameOf('_rv_', methodBlock), returnValueOrder(methodBlock)];
    };

    // --- Return value truthy? (BOOLEAN) ---
    Generator.smalrubyRuby_returnValueTruthy = function (block) {
        const methodBlock = methodBlockBefore(block);
        if (!methodBlock) {
            // By itself nothing is written, as for the return value above: a line of `false` becomes "0 < 0"
            // when it is converted back (issue #5337)
            return [block.parent ? 'false' : '', Generator.ORDER_ATOMIC];
        }
        if (isBangMethod(methodBlock)) {
            const changed = changedValueOf(methodBlock);
            // Not `if @x`: an empty text is false for this block, but true in the blocks of `if @x`
            return changed
                ? [`${changed[0]} != ${Generator.quote_('')}`, Generator.ORDER_EQUALS]
                : ['false', Generator.ORDER_ATOMIC];
        }
        return [returnNameOf('_rv_truthy_', methodBlock), returnValueOrder(methodBlock)];
    };

    // --- Set a list to the return value (COMMAND) ---
    // `$a = "10:3".split(":")` (issue #5039). Version 1 has no array. A value that is not an array is one item:
    // `$a = ["ab".upcase]`, as `$a = "ab".upcase` would be a variable (issue #5339).
    Generator.smalrubyRuby_setListToReturnValue = function (block) {
        const lvar = Generator.getRubyMarkers(block)
            .map((marker) => marker.match(/^@ruby:lvar:([^:]+):\d+$/))
            .find(Boolean);
        const name = lvar ? lvar[1] : Generator.listNameByName(Generator.getFieldValue(block, 'LIST_NAME'));
        const methodBlock = methodBlockBefore(block);
        const isBang = Boolean(methodBlock) && isBangMethod(methodBlock);
        const value = methodBlock && !isBang ? returnNameOf('_rv_', methodBlock) : null;
        // The list is not chosen yet, or it is not there: the block does nothing, so only the method is left.
        if (!name) return value && methodBlock.next === block.id ? `${value}\n` : '';
        const isVersion1 = String(Generator.version) === '1';
        const list = `list(${Generator.quote_(name)})`;
        if (!methodBlock) return isVersion1 ? `${list}.clear\n` : `${name} = []\n`;
        if (returnsArray(methodBlock)) {
            return isVersion1 ? `${list}.replace(${value})\n` : `${name} = ${value}\n`;
        }
        // The value of `reverse!` of a name that is not there is an empty text, one item too
        const method = Generator.getFieldValue(methodBlock, 'METHOD') || '';
        const [item] = isBang ? changedValueOf(methodBlock) || [Generator.quote_('')] : [value];
        const setOneItem = (code) =>
            isVersion1 ? `${list}.clear${LINE_BREAK_AFTER_INLINE}${list}.push(${code})\n` : `${name} = [${code}]\n`;
        // The list is emptied before the item is put in it, so a value made from the same list is kept in a
        // variable first. In version 2 a method block runs before that, but `empty?` and `[]` become other
        // blocks, in the input of the item.
        const isReadAfterClear = isVersion1 || ['empty?', '[]'].includes(method);
        if (isReadAfterClear && isMadeFromList(methodBlock, Generator.getFieldValue(block, 'LIST_NAME'))) {
            const kept = unusedValueName();
            return `${kept} = ${item}\n${setOneItem(kept)}`;
        }
        return setOneItem(item);
    };

    // --- Post-processing: inline _rv_ references ---
    // Override finishTargets to replace patterns like:
    //   receiver.method
    //   say(_rv_, 2)
    // with:
    //   say(receiver.method, 2)
    // The generators write `_rv_<number>_`, with the number of the method block (`returnSourceOf`).
    // Code made without `finishTargets` (module-sync.js) calls `inlineReturnValues` itself.
    const originalFinishTargets = Generator.finishTargets.bind(Generator);
    Generator.finishTargets = function (code, options) {
        return this.inlineReturnValues(originalFinishTargets(code, options));
    };

    /**
     * Whether a line has a `*` outside of parentheses, as the line of a method block has: `"ab" * 3`. The line
     * of a block that has read the value has it in them: `say("ab" * 3)`, `list("@a").push("ab" * 3)`.
     * @param {string} line - The line.
     * @returns {boolean} true if it has.
     */
    const hasStarOutsideCall = function (line) {
        let outside = line.replace(/"(?:[^"\\]|\\.)*"/g, '');
        let previous;
        do {
            previous = outside;
            outside = outside.replace(/\([^()]*\)|\[[^[\]]*\]/g, '');
        } while (outside !== previous);
        return outside.includes(' * ');
    };

    Generator.inlineReturnValues = function (code) {
        // Replace: "  expr.method\n  ...(_rv_)..." → inline expr.method into _rv_
        // Pattern: a line ending with .method_call (optionally with args, and `[n]` after `split`),
        // followed by a line that references _rv_ or _rv_truthy_. The line of a C block
        // (`if a * 2 > 3`, `(a * 2).times do`) is not a method block and must stay: moving it
        // into `_rv_` would leave its `end` alone.
        const statementPattern =
            '(?!(?:if|unless|while|until|elsif|case|when|for|return|break|next)\\b)' +
            '(?![^\\n]*\\bdo(?: \\|[^|\\n]*\\|)?$)' +
            // Not a line that has already read the value: `@a = "ab".reverse`, `@h["a b"] = "ab".reverse`. A
            // ` = ` in a text is not an assignment: `"a = b".reverse`
            '(?!(?:"(?:[^"\\\\\\n]|\\\\.)*"|[^\\s"])+ [-+*/]?= )' +
            '\\S[^\\n]*';
        const callPattern =
            '\\.(?:reverse|upcase|downcase|empty\\?|lines|delete|gsub|split|max|min|sort|join|first|last|keys|values)(?:\\((?:[^()\\n]|\\([^()\\n]*\\))*\\))?(?:\\[[^\\]\\n]*\\])?';
        const call = new RegExp(`^[ \\t]*(${statementPattern}${callPattern})$`);
        const star = new RegExp(`^[ \\t]*(${statementPattern} \\* [^\\n]+)$`);
        const methodLineOf = (line) => line.match(call) || (hasStarOutsideCall(line) ? line.match(star) : null);
        // Process _rv_truthy_ BEFORE _rv_ to avoid partial match
        const consumers = ['_rv_truthy_', '_rv_'].map(
            (prefix) => new RegExp(`^([ \\t]*)(.*?)${prefix}(?:\\d+_${RETURN_NAME_END})?`),
        );
        // The lines are read from the top, so a line made by inlining is the method line of the next
        // one: a chain (`"ab".reverse.upcase` in `say(...)`) is inlined all the way (issue #1725).
        // A line gets only the method line just before it, once: `_rv_` is the value of the method that
        // ran last, so a second `_rv_` in the line must not take the method line before that one (it
        // would write `say("b".reverse + "a".reverse)` for blocks that give "b" twice). The second one,
        // and one away from its method line, are written as the call of their method block below.
        // The comment of the line (`# memo`) is between the method line and it, and stays above it.
        const isComment = (line) => /^[ \t]*#/.test(line);
        const lines = [];
        code.split('\n').forEach((line) => {
            let at = lines.length - 1;
            while (at >= 0 && isComment(lines[at])) at--;
            const previous = at >= 0 && !isComment(line) ? methodLineOf(lines[at]) : null;
            const consumer = previous && consumers.find((re) => re.test(line));
            if (consumer) {
                // The parentheses that the expression needs are already around `_rv_`: it told the
                // outer block the order of the expression (`returnValueOrder`).
                lines.splice(at, 1);
                lines.push(line.replace(consumer, (match, indent, before) => `${indent}${before}${previous[1]}`));
                return;
            }
            lines.push(line);
        });
        const codes = new Map(
            [...(this.returnSources_ || new Map()).values()].map((s) => [String(s.number), s.code]),
        );
        const returnName = new RegExp(`_rv_(?:truthy_)?(\\d+)_${RETURN_NAME_END}`, 'g');
        const withCalls = (text) =>
            text.replace(returnName, (match, number) =>
                // The method block may read the value of the one before it: `"ab".reverse.upcase`
                typeof codes.get(number) === 'string' ? withCalls(codes.get(number)) : match,
            );
        return withCalls(lines.join('\n')).replace(
            new RegExp(`^([ \\t]*)(.*)${LINE_BREAK_AFTER_INLINE}`, 'gm'),
            '$1$2\n$1',
        );
    };

    return Generator;
}
