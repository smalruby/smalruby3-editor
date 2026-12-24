// === Smalruby: This file is Smalruby-specific (arithmetic operators and math function handlers) ===
import _ from 'lodash';
import { messages } from './converter-errors';
import { RubyToBlocksConverterError } from './errors';
import Primitive from './primitive';
import { numberArg, registerSendTable } from './send-table';

const Math = '::Math';
const MathE = '::Math::E';

/**
 * The error of `rand(n)` with a number n that is not an integer of 1 or more (`rand(0)`, `rand(-5)`,
 * `rand(1.5)`). It is right in Ruby, so "the wrong instruction" would not tell what is wrong (issue
 * #4105): tell what n Smalruby takes and what Ruby gives. Kernel#rand takes `max.to_i.abs`, and gives a
 * float when that is 0, as the runtime warning of C7 says (`rubyRandom` of ruby-runtime-warnings.js).
 * @param {object} converter - The converter.
 * @param {object} node - The node of the call of rand.
 * @param {Primitive} arg - The number n.
 * @returns {RubyToBlocksConverterError} The error.
 */
const randomLiteralError = (converter, node, arg) => {
    const max = globalThis.Math.abs(globalThis.Math.trunc(Number(arg.value)));
    const source = arg.node ? converter._getSource(arg.node) : String(arg.value);
    if (max === 0)
        return new RubyToBlocksConverterError(
            node,
            converter._translator(messages.randomLiteralDecimal, { N: source }),
        );
    // `rand(1.5)` is always 0: say the value, not "an integer from 0 to 0" (#4131).
    if (max === 1)
        return new RubyToBlocksConverterError(node, converter._translator(messages.randomLiteralZero, { N: source }));
    // `rand(2.5)` is 0 or 1: the words of the runtime warning and the spec, not "from 0 to 1" (#4176).
    if (max === 2)
        return new RubyToBlocksConverterError(node, converter._translator(messages.randomLiteralPair, { N: source }));
    return new RubyToBlocksConverterError(
        node,
        converter._translator(messages.randomLiteralInteger, { N: source, TO: String(max - 1) }),
    );
};

/** Marker on "(0) - (X)" that came from `-X` (the generator reads it to write `-X` back). */
const UNARY_MINUS_COMMENT = '@ruby:unary_minus';

/** Marker on "pick random (0) to (n - 1)" that came from `rand(n)` (the generator writes `rand(n)` back). */
const RAND_N_COMMENT = '@ruby:rand:n';

/** Marker on "pick random (0) to (1.0)" that came from `rand` (the generator writes `rand` back). */
const RAND_FLOAT_COMMENT = '@ruby:rand:float';

// `@a.index(x)` is "(item # of x in a) - 1" with this mark (`variable-list-ops.js`).
const ARRAY_INDEX_COMMENT = '@ruby:array:index';
// `@a.index(x) || -1`: the same block, -1 when the item is not in the list (issue #2125).
const ARRAY_INDEX_OR_COMMENT = '@ruby:array:index:or';

/**
 * Whether a converted value is the integer literal `n` (not `1.0`).
 * @param {object} converter - The converter instance.
 * @param {*} value - The converted value.
 * @param {number} n - The integer.
 * @returns {boolean} True if the value is the integer n.
 */
const isIntegerLiteral = function (converter, value, n) {
    if (_.isNumber(value)) return value === n;
    return converter._isPrimitive(value) && value.type === 'int' && Number(value.value) === n;
};

/**
 * Whether a block is "(item # of x in list) - 1" made from `@a.index(x)` with the mark `comment`.
 * @param {object} converter - The converter instance.
 * @param {*} block - The converted value.
 * @param {string} comment - The whole comment of the block.
 * @returns {boolean} True if it is.
 */
const isListIndexBlock = function (converter, block, comment) {
    if (!converter._isBlock(block) || block.opcode !== 'operator_subtract' || !block.comment) return false;
    const text = converter._context.comments[block.comment];
    if (!text || text.text !== comment) return false;
    const inner = block.inputs.NUM1 && converter._context.blocks[block.inputs.NUM1.block];
    return Boolean(inner && inner.opcode === 'data_itemnumoflist');
};

/**
 * `x.round`, `x.abs`, `x.floor` and `x.ceil` map one to one onto a block (see `send-table.js`):
 * the receiver goes into the input.
 */
const OPERATORS_MATH_SENDS = [
    {
        receiver: ['variable', 'number', 'block'],
        name: 'round',
        opcode: 'operator_round',
        type: 'value',
        receiverArg: numberArg('NUM', ''),
    },
    ...[
        ['abs', 'abs'],
        ['floor', 'floor'],
        ['ceil', 'ceiling'],
    ].map(([name, operator]) => ({
        receiver: ['variable', 'number', 'block'],
        name,
        opcode: 'operator_mathop',
        type: 'value',
        fields: { OPERATOR: operator },
        receiverArg: numberArg('NUM', ''),
    })),
];

/**
 * Math and arithmetic operator handlers for OperatorsConverter.
 */
const OperatorsMath = {
    sends: OPERATORS_MATH_SENDS,

    registerMath: function (converter) {
        // String-typed variable + any: use operator_join (must be registered before the numeric + handler)
        converter.registerOnSend('variable', '+', 1, (params) => {
            const { receiver, args } = params;
            const variable = converter.lookupVariableFromVariableBlock(receiver);

            let rh = args[0];
            if (_.isArray(rh)) {
                if (rh.length !== 1) return null;
                rh = rh[0];
            }
            if (!converter._isStringVariable(variable) && !converter._isJoinedWithStringLiteral(variable, rh)) {
                return null;
            }

            // Boolean values are not valid operands for string concatenation
            if (converter._isTrue(rh) || converter._isFalse(rh)) return null;

            if (!converter._isStringOrBlock(rh)) return null;
            // A String only by the code's other assignments (issue #1659): join only a String.
            if (variable.dataType !== 'string' && !converter._isStringOperand(rh)) return null;

            const block = converter._createBlock('operator_join', 'value');
            converter._addTextInput(block, 'STRING1', receiver, 'apple');
            converter._addTextInput(block, 'STRING2', converter._isNumber(rh) ? rh.toString() : rh, 'banana');
            return block;
        });

        converter.registerOnSend('self', 'rand', 1, (params) => {
            const { args } = params;
            // `rand(n)` with a positive integer picks an integer from 0 to n - 1 (issue #2042).
            // Kernel#rand takes `max.to_i.abs` when it is 1 or more (`rand(1.5)` is 0, `rand(10.0)`
            // is 0 to 9, `rand(-5)` is 0 to 4) and gives a float only for `rand(0)` or when the
            // absolute value is below 1. Only an integer literal of 1 or more becomes a block here:
            // the other forms would not come back as the same Ruby.
            if (converter._isPrimitive(args[0]) && (args[0].type === 'int' || args[0].type === 'float')) {
                const n = Number(args[0].value);
                if (args[0].type === 'float' || n < 1) throw randomLiteralError(converter, params.node, args[0]);
                if (!Number.isSafeInteger(n)) return null;
                const block = converter._createBlock('operator_random', 'value');
                converter._addNumberInput(block, 'FROM', 'math_number', 0, 1);
                converter._addNumberInput(block, 'TO', 'math_number', n - 1, 10);
                block.comment = converter._createComment(RAND_N_COMMENT, block.id);
                return block;
            }
            if (converter._isBlock(args[0]) && args[0].opcode === 'ruby_range') {
                if (converter._context.rangesWithWrongEnd.has(args[0].id)) return null;
                return converter._changeBlock(args[0], 'operator_random', 'value');
            }
            // `rand(n)` with a value (`rand(@n)`, `rand(@a.length)`) is "pick random (0) to
            // ((n) - (1))" (issue #2049). n is known only when the code runs, so for an n of 0, a
            // float or a negative number the block picks something else than Kernel#rand does
            // (`rand(0)` is a float from 0 to 1, the block -1 or 0). The Ruby stays as it was.
            if (!converter._isValueBlock(args[0]) || converter._getBlockType(args[0]) === 'value_boolean') {
                return null;
            }
            const block = converter._createBlock('operator_random', 'value');
            converter._addNumberInput(block, 'FROM', 'math_number', 0, 1);
            const to = converter._createBlock('operator_subtract', 'value');
            converter._addNumberInput(to, 'NUM1', 'math_number', args[0], '');
            converter._addNumberInput(to, 'NUM2', 'math_number', 1, '');
            converter._addNumberInput(block, 'TO', 'math_number', to, 10);
            block.comment = converter._createComment(RAND_N_COMMENT, block.id);
            return block;
        });

        converter.registerOnSend('self', 'rand', 0, () => {
            // `rand` picks a float from 0 up to (not including) 1 (issue #2049). "pick random (0)
            // to (1.0)" picks the same: the decimal point of "1.0" makes the VM pick a float, and
            // it multiplies `Math.random()`, which is below 1.
            const block = converter._createBlock('operator_random', 'value');
            converter._addNumberInput(block, 'FROM', 'math_number', 0, 1);
            converter._addNumberInput(block, 'TO', 'math_number', new Primitive('float', 1, null), 10);
            block.comment = converter._createComment(RAND_FLOAT_COMMENT, block.id);
            return block;
        });

        // `@a.index(x) || -1` is "(item # of x in a) - 1": both are -1 when x is not in the list.
        converter.registerOnOr((operands) => {
            if (!isListIndexBlock(converter, operands[0], ARRAY_INDEX_COMMENT)) return null;
            if (!isIntegerLiteral(converter, operands[1], -1)) return null;
            const block = operands[0];
            block.comment = converter._createComment(ARRAY_INDEX_OR_COMMENT, block.id);
            return block;
        });

        ['+', '-', '*', '/', '%'].forEach((operator) => {
            converter.registerOnSend(['variable', 'number', 'block'], operator, 1, (params) => {
                const { receiver, args } = params;
                let rh = args[0];
                if (_.isArray(rh)) {
                    if (rh.length !== 1) return null;
                    rh = rh[0];
                }

                // Skip string-typed variables for + (handled by the dedicated string handler)
                if (operator === '+' && converter.isVariableBlock(receiver)) {
                    const variable = converter.lookupVariableFromVariableBlock(receiver);
                    if (variable && variable.dataType === 'string') return null;
                }

                // Skip when receiver is itself a string-result block (operator_join):
                // a chained `+` like `(a.to_s + " ") + b.to_s` is string concatenation,
                // not arithmetic. Defer to the dedicated string `+` handler.
                if (operator === '+' && converter._isBlock(receiver) && receiver.opcode === 'operator_join') {
                    return null;
                }

                // Boolean values are not valid operands for numeric arithmetic
                if (converter._isTrue(rh) || converter._isFalse(rh)) return null;

                if (!converter._isNumberOrBlock(rh)) return null;

                // `(@a.index(x) || -1) + 1` is the value of "item # of x in a" itself: the block
                // made in the block editor is written so (issue #2125).
                if (
                    operator === '+' &&
                    isListIndexBlock(converter, receiver, ARRAY_INDEX_OR_COMMENT) &&
                    isIntegerLiteral(converter, rh, 1)
                ) {
                    const itemNum = converter._context.blocks[receiver.inputs.NUM1.block];
                    delete receiver.inputs.NUM1;
                    converter._discardBlock(receiver);
                    itemNum.parent = null;
                    return itemNum;
                }

                let opcode;
                if (operator === '+') {
                    opcode = 'operator_add';
                } else if (operator === '-') {
                    opcode = 'operator_subtract';
                } else if (operator === '*') {
                    opcode = 'operator_multiply';
                } else if (operator === '/') {
                    opcode = 'operator_divide';
                } else {
                    opcode = 'operator_mod';
                }

                const block = converter._createBlock(opcode, 'value');
                converter._addNumberInput(block, 'NUM1', 'math_number', receiver, '');
                converter._addNumberInput(block, 'NUM2', 'math_number', rh, '');
                return block;
            });
        });

        // Unary minus on a non-literal (`-@x`, `-(1 + 2)`, `-@a.length`): Scratch has no block for
        // it, so make "(0) - (X)" and mark it so the generator writes `-X` again (issue #1676).
        // A number literal like `-1` is already a number and never reaches here, but `- -1` and
        // `-(1)` do (the generator writes `- -1` when the right side of a marked block is a
        // negative number).
        converter.registerOnSend(['variable', 'number', 'block'], '-@', 0, (params) => {
            const { receiver, node } = params;

            // `-Float::INFINITY` is a number, as `-1` is (issue #4718)
            if (converter._isNumber(receiver) && globalThis.Math.abs(Number(receiver)) === Infinity) {
                return new Primitive('float', -Number(receiver), node);
            }

            const block = converter._createBlock('operator_subtract', 'value');
            converter._addNumberInput(block, 'NUM1', 'math_number', 0, '');
            converter._addNumberInput(block, 'NUM2', 'math_number', receiver, '');
            block.comment = converter._createComment(UNARY_MINUS_COMMENT, block.id);
            return block;
        });

        registerSendTable(converter, OPERATORS_MATH_SENDS);

        ['sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'log10'].forEach((methodName) => {
            converter.registerOnSend(Math, methodName, 1, (params) => {
                const { args } = params;
                let rh = args[0];
                if (_.isArray(rh)) {
                    if (rh.length !== 1) return null;
                    rh = rh[0];
                }

                if (!converter._isNumberOrBlock(rh)) return null;

                let operator;
                switch (methodName) {
                    case 'log':
                        operator = 'ln';
                        break;
                    case 'log10':
                        operator = 'log';
                        break;
                    default:
                        operator = methodName;
                }
                const block = converter._createBlock('operator_mathop', 'value');
                converter._addField(block, 'OPERATOR', operator);
                converter._addNumberInput(block, 'NUM', 'math_number', rh, '');
                return block;
            });
        });

        converter.registerOnSend(MathE, '**', 1, (params) => {
            const { args } = params;
            let rh = args[0];
            if (_.isArray(rh)) {
                if (rh.length !== 1) return null;
                rh = rh[0];
            }

            if (!converter._isNumberOrBlock(rh)) return null;

            const block = converter._createBlock('operator_mathop', 'value');
            converter._addField(block, 'OPERATOR', 'e ^');
            converter._addNumberInput(block, 'NUM', 'math_number', rh, '');
            return block;
        });

        converter.registerOnSend('number', '**', 1, (params) => {
            const { receiver, args } = params;
            let rh = args[0];
            if (_.isArray(rh)) {
                if (rh.length !== 1) return null;
                rh = rh[0];
            }

            if (receiver.value !== 10) return null;
            if (!converter._isNumberOrBlock(rh)) return null;

            const block = converter._createBlock('operator_mathop', 'value');
            converter._addField(block, 'OPERATOR', '10 ^');
            converter._addNumberInput(block, 'NUM', 'math_number', rh, '');
            return block;
        });
    },
};

export default OperatorsMath;
