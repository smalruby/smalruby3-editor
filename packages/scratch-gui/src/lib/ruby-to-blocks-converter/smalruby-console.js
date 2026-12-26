// The Ruby of the console blocks (docs/extension-smalruby-console/README.md).
//
// `console.puts(x)` and `console.gets` are the form the Japanese mode writes for
// `表示する` and `【外部からの入力】` (src/lib/dncl/ja-notation-table.js), and are the
// console in any work. Ruby's own `puts` / `gets` are the console only in a work with
// the console extension (issue #2378); in the others they are "say" (looks.js) and
// "ask and wait" (sensing.js), which give way here.
import { isSmalrubyConsoleLoaded } from '../smalruby-console-loaded.js';

const CONSOLE = 'console';

/**
 * Whether Ruby's own `puts` / `gets` are the console in the work being converted.
 * @param {object} converter - The converter.
 * @returns {boolean} True if they are.
 */
const usesConsole = (converter) => isSmalrubyConsoleLoaded(converter.vm && converter.vm.runtime);

/**
 * Put the value to show into a print block.
 * @param {object} converter - The converter.
 * @param {object} block - The print block.
 * @param {*} arg - The value: a number, a string or a block.
 * @returns {object} The block.
 */
const setText = (converter, block, arg) => {
    if (!converter._isNumber(arg)) {
        converter.addTextInput(block, 'TEXT', arg, 'こんにちは!');
        return block;
    }
    // A number is kept a number in the Ruby (`puts(3)`, not `"3"`).
    converter.addTextInput(block, 'TEXT', arg.toString(), 'こんにちは!');
    const isInteger = arg.type === 'int' || (arg.type !== 'float' && Number.isInteger(Number(arg)));
    block.comment = converter.createComment(`@ruby:argument:1:type:${isInteger ? 'Integer' : 'Float'}`, block.id);
    return block;
};

/**
 * The value `puts` shows, with a symbol (or a variable that holds one) made its name.
 * @param {object} converter - The converter.
 * @param {*} arg - The argument.
 * @returns {*} The value.
 */
const putsValue = (converter, arg) => {
    if (converter._isPrimitive(arg) && arg.type === 'sym') {
        converter._collectSymbol(arg.value);
        return arg.value;
    }
    return converter._resolveSymbolVariable(arg) || arg;
};

const SmalrubyConsoleConverter = {
    register: function (converter) {
        converter.registerOnSend('self', CONSOLE, 0, (params) => {
            const { node } = params;
            return converter.createRubyExpressionBlock(CONSOLE, node);
        });

        // console.puts(x)
        converter.registerOnSend(CONSOLE, 'puts', 1, (params) => {
            const { receiver, args } = params;
            if (!converter._isNumberOrStringOrBlock(args[0])) return null;
            const block = converter.changeRubyExpressionBlock(receiver, 'smalrubyConsole_print', 'statement');
            return setText(converter, block, args[0]);
        });

        // puts(x, ...) in a work with the console extension: a line for each value
        converter.registerOnSend('self', 'puts', -1, (params) => {
            const { args } = params;
            if (!usesConsole(converter) || args.length === 0) return null;
            const isSymbol = (arg) => converter._isPrimitive(arg) && arg.type === 'sym';
            if (!args.every((arg) => converter._isNumberOrStringOrBlock(arg) || isSymbol(arg))) return null;
            const blocks = args.map((arg) =>
                setText(
                    converter,
                    converter.createBlock('smalrubyConsole_print', 'statement'),
                    putsValue(converter, arg),
                ),
            );
            blocks.slice(1).forEach((block, i) => {
                blocks[i].next = block.id;
                block.parent = blocks[i].id;
            });
            return blocks[0];
        });

        // console.gets
        converter.registerOnSend(CONSOLE, 'gets', 0, (params) => {
            const { receiver } = params;
            return converter.changeRubyExpressionBlock(receiver, 'smalrubyConsole_input', 'value');
        });

        // gets in a work with the console extension
        converter.registerOnSend('self', 'gets', 0, () =>
            usesConsole(converter) ? converter.createBlock('smalrubyConsole_input', 'value') : null,
        );

        // console.gets.to_i (`【整数を入力】`) is one block, which reads full-width digits too
        // (issue #2612). It is tried before the `to_i` of the operators (the floor).
        converter.registerOnSend('block', 'to_i', 0, (params) => {
            const { receiver } = params;
            if (receiver.opcode !== 'smalrubyConsole_input') return null;
            return converter.changeBlock(receiver, 'smalrubyConsole_inputInteger', 'value');
        });
    },
};

export { usesConsole };
export default SmalrubyConsoleConverter;
