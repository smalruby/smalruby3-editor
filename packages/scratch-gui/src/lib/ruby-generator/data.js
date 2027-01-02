import { STRING_VALUE_MARKER, rubyMarkersOf } from '../ruby-markers';
import DataListBlocks from './data-list.js';
import { caseSubjectCallCode } from './scrub.js';

// === Smalruby: Start of return variable read without its marker ===
const RETURN_VARIABLE_PATTERN = /^_return_(.+)_$/;

/**
 * The key of the cached call (`returnCallCache_`) that a read of a return variable stands for:
 * `_return_<name>_` is the call `<name>`, and `_return_<name>_<N>_` is the call `<name>:<N>` kept
 * aside before the method is called again. A method whose name ends in `_<N>` is the whole name.
 * The name is the variable's own name, not its Ruby name: the Ruby name has `$` on the stage and
 * `_` for the `?` / `!` of the method's name (`@_return_even__`).
 * @param {?object} cache - The cached calls (`returnCallCache_`).
 * @param {?string} name - The variable's own name (`_return_twice_`).
 * @returns {?string} The key of a cached call, or null when none is waiting.
 */
const returnCallKeyOfVariable = (cache, name) => {
    const match = cache && typeof name === 'string' && name.match(RETURN_VARIABLE_PATTERN);
    if (!match) {
        return null;
    }
    const keptAside = match[1].match(/^(.+)_(\d+)$/);
    const keys = keptAside ? [`${keptAside[1]}:${keptAside[2]}`, match[1]] : [match[1]];
    return keys.find((key) => Object.prototype.hasOwnProperty.call(cache, key) && cache[key]) || null;
};
// === Smalruby: End of return variable read without its marker ===

/**
 * Define Ruby code generator for Variables Blocks
 * @param {RubyGenerator} Generator The RubyGenerator
 * @returns {RubyGenerator} same as param.
 */
export default function (Generator) {
    Generator.data_variable = function (block) {
        const subjectCall = caseSubjectCallCode(Generator, block);
        if (subjectCall) return subjectCall;

        let variable = Generator.variableName(Generator.getFieldId(block, 'VARIABLE'));
        const comment = Generator.getRubyMarkerText(block);

        // Check for local variable metadata (may be mixed with user comments)
        if (comment) {
            const lvarMatch = comment.match(/@ruby:lvar:([^:,\s]+):\d+/);
            if (lvarMatch && !comment.includes('@ruby:return:')) {
                return [lvarMatch[1], Generator.ORDER_ATOMIC];
            }
        }

        // === Smalruby: Start of local variable read without its marker ===
        // A saved project keeps a variable read inside an input as a primitive, so the read loses
        // its `@ruby:lvar:<name>:<N>` comment when the project is opened again. The assignment is a
        // statement and keeps its comment: take the local by the variable's name `_<name>_<N>_`
        // when a block of the target keeps `@ruby:lvar:<name>:<N>` (issue #2592).
        if (!comment) {
            const localName = Generator.localVariableNameOf(Generator.getFieldValue(block, 'VARIABLE'));
            if (localName !== null) {
                return [localName, Generator.ORDER_ATOMIC];
            }
        }
        // === Smalruby: End of local variable read without its marker ===

        // === Smalruby: Start of return variable read without its marker ===
        // A saved project keeps a variable read inside an input as a primitive, so the read loses
        // its `@ruby:return:<name>` comment when the project is opened again. The call before the
        // statement still keeps its comment and caches the call: take it by the variable's name
        // (`_return_<name>_`, or `_return_<name>_<N>_` for a call kept aside), so the call comes back
        // inside the expression (issue #2588).
        if (!comment || !comment.includes('@ruby:return:')) {
            const cachedKey = returnCallKeyOfVariable(
                Generator.returnCallCache_,
                Generator.getFieldValue(block, 'VARIABLE'),
            );
            if (cachedKey !== null) {
                const methodCall = Generator.returnCallCache_[cachedKey];
                delete Generator.returnCallCache_[cachedKey];
                return [methodCall, Generator.ORDER_FUNCTION_CALL];
            }
        }
        // === Smalruby: End of return variable read without its marker ===

        if (comment && comment.startsWith('@ruby:return:')) {
            const methodName = comment.replace('@ruby:return:', '');

            // Check if we have a cached method call for this method
            if (Generator.returnCallCache_ && Generator.returnCallCache_[methodName]) {
                const methodCall = Generator.returnCallCache_[methodName];
                // Clear the cache entry after use
                delete Generator.returnCallCache_[methodName];
                return [methodCall, Generator.ORDER_FUNCTION_CALL];
            }

            // Fallback: if no cached call found, use the variable with @ prefix
            if (variable[0] !== '@') {
                variable = `@${variable}`;
            }
        }
        // === Smalruby: Start of attr_accessor getter ===
        // If the variable is an instance variable with a known accessor, output without @
        if (variable.startsWith('@') && Generator._attrReaderNames) {
            const baseName = variable.slice(1);
            if (Generator._attrReaderNames.has(baseName)) {
                return [baseName, Generator.ORDER_ATOMIC];
            }
        }
        // === Smalruby: End of attr_accessor getter ===
        return [variable, Generator.ORDER_ATOMIC];
    };

    // === Smalruby: Start of attr_accessor operator assignment ===
    // `@w += 1` of `attr_accessor :w` is `self.w += 1`. It reads and sets the attribute, so an attribute of
    // attr_reader or attr_writer alone stays `@w` (issue #5368).
    const operatorTargetOf = (variable) => {
        if (!variable.startsWith('@') || !Generator._attrReaderNames || !Generator._attrWriterNames) return variable;
        const baseName = variable.slice(1);
        const isAccessor = Generator._attrReaderNames.has(baseName) && Generator._attrWriterNames.has(baseName);
        return isAccessor ? `self.${baseName}` : variable;
    };
    // === Smalruby: End of attr_accessor operator assignment ===

    Generator.data_setvariableto = function (block) {
        // `@a = "12"` keeps a marker, as the input does not tell the text 12 from the number 12 (issue #5229).
        // It is about the value only: the other markers are read without it.
        const markers = Generator.getRubyMarkers(block);
        const comment = markers.filter((marker) => marker !== STRING_VALUE_MARKER).join(',');
        const assignedCode = (value) => (markers.includes(STRING_VALUE_MARKER) ? value : Generator.nosToCode(value));
        const hasValueInput = block.inputs && block.inputs.VALUE && block.inputs.VALUE.block;

        // === Smalruby: Start of bare literal generation ===
        if (comment && comment.startsWith('@ruby:literal:')) {
            const value = Generator.valueToCode(block, 'VALUE', Generator.ORDER_NONE) || '""';
            const litType = comment.replace('@ruby:literal:', '');
            if (litType === 'string') {
                return `${value}\n`;
            }
            if (litType === 'integer' || litType === 'float') {
                return `${Generator.nosToCode(value)}\n`;
            }
            return `${value}\n`;
        }
        // === Smalruby: End of bare literal generation ===

        // === Smalruby: Start of regex literal variable generation ===
        if (comment && comment.includes('@ruby:regexp:literal') && hasValueInput) {
            const lvarMatch = comment.match(/@ruby:lvar:([^:,\s]+):\d+/);
            const variable = lvarMatch
                ? lvarMatch[1]
                : Generator.variableName(Generator.getFieldId(block, 'VARIABLE'));
            const value = Generator.valueToCode(block, 'VALUE', Generator.ORDER_NONE) || '""';
            const regexLiteral = Generator.unquoteRegex_(value) || Generator.nosToCode(value);
            return `${variable} = ${regexLiteral}\n`;
        }
        // === Smalruby: End of regex literal variable generation ===

        // Check for local variable metadata (skip if compound assignment syntax is also present)
        if (comment && comment.startsWith('@ruby:lvar:') && !comment.includes('@ruby:syntax:')) {
            const parts = comment.split(':');
            if (parts.length === 4) {
                const originalName = parts[2];
                if (!hasValueInput) {
                    return '';
                }
                const value = Generator.valueToCode(block, 'VALUE', Generator.ORDER_NONE) || '0';
                return `${originalName} = ${assignedCode(value)}\n`;
            }
        }

        // === Smalruby: Start of another variable that keeps a return value ===
        // The block after a call that keeps its value (`_return_foo_1_`) was changed to another variable
        // (issue #5315): the call that waits is the value of this one, as the block runs just after it.
        const kept = rubyMarkersOf(Generator.getCommentText(block))
            .map((marker) => marker.match(/^@ruby:return:([^:,\s]+):(\d+)$/))
            .find(Boolean);
        const keptKey = kept && `${kept[1]}:${kept[2]}`;
        if (kept && !markers.includes(kept[0]) && Generator.returnCallCache_?.[keptKey]) {
            Generator.returnCallCache_[kept[1]] = Generator.returnCallCache_[keptKey];
            delete Generator.returnCallCache_[keptKey];
        }
        // === Smalruby: End of another variable that keeps a return value ===

        // Check if this is a return value assignment
        if (comment && comment.includes('@ruby:return:')) {
            // Check if it is an evacuation block (has a number at the end) or initialize block
            if (/@ruby:return:[^:,\s]+:\d+/.test(comment) || /@ruby:return:[^:,\s]+:initialize/.test(comment)) {
                return '';
            }

            if (!hasValueInput) {
                // Marker block with no value, suppress output
                return '';
            }

            let value = Generator.valueToCode(block, 'VALUE', Generator.ORDER_NONE) || '0';
            // === Smalruby: Start of nil / symbol return value ===
            // A method ending in `nil` / `:a` keeps the text block "" / "a" and a comment marker
            // (issue #1548). Restore the literal only while the text is still what it was.
            const symbolName = Generator.rubyMarkerValue(block, '@ruby:symbol:');
            if (comment.includes(',@ruby:nil') && value === Generator.quote_('')) {
                value = 'nil';
            } else if (symbolName !== null && value === Generator.quote_(symbolName)) {
                const name = symbolName;
                value = /^[\p{L}_][\p{L}\p{N}_]*[?!=]?$/u.test(name) ? `:${name}` : `:${value}`;
            }
            // === Smalruby: End of nil / symbol return value ===
            if (comment.includes('@ruby:syntax:return')) {
                // === Smalruby: Start of bare return ===
                // `return` without a value keeps the text "" and a comment marker (issue #1553).
                if (comment.includes(',@ruby:return-bare') && value === Generator.quote_('')) {
                    return 'return\n';
                }
                // === Smalruby: End of bare return ===
                // === Smalruby: Start of parenthesized return value ===
                // `return (x + 1)` keeps a comment marker to bring the parentheses back (issue #1557).
                if (comment.includes(',@ruby:return-paren')) {
                    return `return (${Generator.nosToCode(value)})\n`;
                }
                // === Smalruby: End of parenthesized return value ===
                return `return ${Generator.nosToCode(value)}\n`;
            }

            // Check if this is the last block in procedure definition
            if (block._isLastReturnInProcedure) {
                // Check if there's a cached super call for this method. Another call can wait there: one that a
                // changed `case` does not read any more (issue #5219), which is not the value of the method.
                const returnMethodMatch = comment.match(/@ruby:return:([^:,\s]+)/);
                const cachedCall =
                    returnMethodMatch &&
                    Generator.returnCallCache_ &&
                    Generator.returnCallCache_[returnMethodMatch[1]];
                if (cachedCall && /^super\b/.test(cachedCall)) {
                    delete Generator.returnCallCache_[returnMethodMatch[1]];
                    return `${cachedCall}\n`;
                }
                // Output just the value (implicit return)
                return `${Generator.nosToCode(value)}\n`;
            }
            // Not the last block, output normal variable assignment
        }

        // Check for compound assignment syntax comments (@ruby:syntax:+=, -=, *=, /=, %=)
        // Supports both standalone (@ruby:syntax:+=) and combined with lvar (@ruby:lvar:name:idx,@ruby:syntax:+=)
        const compoundMatch = comment ? comment.match(/@ruby:syntax:([+\-*/%])=/) : null;
        if (compoundMatch && hasValueInput) {
            const op = compoundMatch[1];
            // Extract original variable name from @ruby:lvar comment if present
            const lvarMatch = comment.match(/@ruby:lvar:([^:,\s]+):\d+/);
            const variable = lvarMatch
                ? lvarMatch[1]
                : operatorTargetOf(Generator.variableName(Generator.getFieldId(block, 'VARIABLE')));
            const operatorBlock = Generator.getBlock(block.inputs.VALUE.block);
            if (operatorBlock) {
                // For operator_join (string +=), use STRING2 input; for numeric operators, use NUM2
                const isJoin = operatorBlock.opcode === 'operator_join';
                const rhInput = isJoin ? 'STRING2' : 'NUM2';
                const rh = Generator.valueToCode(operatorBlock, rhInput, Generator.ORDER_NONE) || '0';
                // `@a += "12"` keeps the marker of a text too (issue #5251). An addition always takes a number.
                return `${variable} ${op}= ${isJoin ? assignedCode(rh) : Generator.nosToCode(rh)}\n`;
            }
        }

        const variable = Generator.variableName(Generator.getFieldId(block, 'VARIABLE'));

        // Check if this is a return value marker block (return variable with no VALUE input)
        if (!hasValueInput) {
            // Check if variable name matches return variable pattern
            let varName = variable;
            if (varName && varName[0] === '@') {
                varName = varName.substring(1);
            }
            if (varName && varName.startsWith('_return_')) {
                // This is a marker block for return value, suppress output
                return '';
            }
        }

        const value = Generator.valueToCode(block, 'VALUE', Generator.ORDER_NONE) || '0';
        // === Smalruby: Start of attr_accessor setter ===
        if (variable.startsWith('@') && Generator._attrWriterNames) {
            const baseName = variable.slice(1);
            if (Generator._attrWriterNames.has(baseName)) {
                return `self.${baseName} = ${assignedCode(value)}\n`;
            }
        }
        // === Smalruby: End of attr_accessor setter ===
        return `${variable} = ${assignedCode(value)}\n`;
    };

    Generator.data_changevariableby = function (block) {
        // A local when the block was changed to it (issue #5315): the converter makes another block for `t += 1`
        const local = Generator.rubyMarkerValue(block, '@ruby:lvar:');
        const variable = local
            ? local.split(':')[0]
            : operatorTargetOf(Generator.variableName(Generator.getFieldId(block, 'VARIABLE')));
        const value = Generator.valueToCode(block, 'VALUE', Generator.ORDER_NONE) || 0;
        return `${variable} += ${Generator.nosToCode(value)}\n`;
    };

    Generator.data_showvariable = function (block) {
        const variable = Generator.variableName(Generator.getFieldId(block, 'VARIABLE'));
        return `show_variable(${Generator.quote_(variable)})\n`;
    };

    Generator.data_hidevariable = function (block) {
        const variable = Generator.variableName(Generator.getFieldId(block, 'VARIABLE'));
        return `hide_variable(${Generator.quote_(variable)})\n`;
    };

    Generator.data_listcontents = function (block) {
        const comment = Generator.getRubyMarkerText(block);
        if (comment) {
            const lvarMatch = comment.match(/@ruby:lvar:([^:,\s]+)/);
            if (lvarMatch) {
                return [lvarMatch[1], Generator.ORDER_ATOMIC];
            }
        }
        // === Smalruby: Start of local list read without its marker ===
        // A saved project keeps a list read inside an input as a primitive too (`say(a)`, `a.sort`),
        // so the read loses its `@ruby:lvar` comment like a variable read (issue #2592).
        if (!comment) {
            const localName = Generator.localVariableNameOf(Generator.getFieldValue(block, 'LIST'));
            if (localName !== null) {
                return [localName, Generator.ORDER_ATOMIC];
            }
        }
        // === Smalruby: End of local list read without its marker ===
        const list = Generator.listName(Generator.getFieldId(block, 'LIST'));
        // v1 uses the `list("$name")` wrapper (Smalruby3::List); v2 uses the
        // plain global/instance array variable `$name`, which is atomic like a
        // scalar variable read (`@a.times`, not `(@a).times`).
        if (String(Generator.version) === '2') {
            return [list, Generator.ORDER_ATOMIC];
        }
        return [`list(${Generator.quote_(list)})`, Generator.ORDER_COLLECTION];
    };

    // Register list operation generators
    DataListBlocks(Generator);

    return Generator;
}
