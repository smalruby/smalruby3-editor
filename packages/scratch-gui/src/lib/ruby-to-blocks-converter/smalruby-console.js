// The Ruby of the console blocks (docs/extension-smalruby-console/README.md).
//
// `console.puts(x)` and `console.gets` are the form the Japanese mode writes for
// `表示する` and `【外部からの入力】` (src/lib/dncl/ja-notation-table.js), so the
// blocks also stay the same through the Ruby tab. Ruby's own `puts` / `gets`
// are not the console (docs/dncl/design.md, chapter 5).
import { convertToListBlock } from './variable-hash-ops';

const CONSOLE = 'console';

// The chart of the chart menu that each method draws (`console.line_chart(@a)`, issue #3694).
const CHART_METHODS = { line_chart: 'line', bar_chart: 'bar' };

// The blank item of the list menu (getListNamesMenuItems of scratch-vm): no list is chosen.
const NO_LIST = ' ';

// convertToListBlock refers to it only in version 1, where a variable is not an array.
const LIST_ARG_MESSAGES = {
    arraySyntaxNotAvailableInV1: {
        id: 'gui.smalruby3.rubyToBlocksConverter.koshien.arraySyntaxNotAvailableInV1',
        defaultMessage: 'Array syntax is only available in Ruby version 2.',
        description: 'Error when array syntax is used for a list argument in Ruby version 1',
    },
};

const SmalrubyConsoleConverter = {
    register: function (converter) {
        // The name of the list a chart block draws: `@a` / `$a` (an array of version 2) or
        // `list("$a")` (version 1). `[]` is the block with no list chosen (the blank item of the
        // menu, as the generator writes it). null when the argument is not a list.
        const listNameOf = (arg) => {
            if (converter._isArray(arg) && arg.length === 0) return NO_LIST;
            if (converter.isListBlock(arg)) return converter.lookupListFromListBlock(arg)?.name || null;
            if (String(converter.version) !== '2' || !converter.isVariableBlock(arg)) return null;
            const { block } = convertToListBlock(converter, LIST_ARG_MESSAGES, arg);
            return block ? converter.lookupListFromListBlock(block)?.name || null : null;
        };

        // console.histogram(@a, 1)
        converter.registerOnSend(CONSOLE, 'histogram', 2, (params) => {
            const { receiver, args } = params;
            if (!converter.isNumberOrBlock(args[1])) return null;
            const name = listNameOf(args[0]);
            if (!name) return null;
            const block = converter.changeRubyExpressionBlock(receiver, 'smalrubyConsole_histogram', 'statement');
            converter.addField(block, 'LIST_NAME', name);
            converter.discardValue(args[0]);
            converter.addNumberInput(block, 'WIDTH', 'math_number', args[1], 1);
            return block;
        });

        // console.line_chart(@a) / console.bar_chart(@a)
        Object.entries(CHART_METHODS).forEach(([method, chart]) => {
            converter.registerOnSend(CONSOLE, method, 1, (params) => {
                const { receiver, args } = params;
                const name = listNameOf(args[0]);
                if (!name) return null;
                const block = converter.changeRubyExpressionBlock(receiver, 'smalrubyConsole_chart', 'statement');
                converter.addField(block, 'LIST_NAME', name);
                converter.addField(block, 'CHART', chart);
                converter.discardValue(args[0]);
                return block;
            });
        });

        converter.registerOnSend('self', CONSOLE, 0, (params) => {
            const { node } = params;
            return converter.createRubyExpressionBlock(CONSOLE, node);
        });

        // console.puts(x)
        converter.registerOnSend(CONSOLE, 'puts', 1, (params) => {
            const { receiver, args } = params;
            if (!converter._isNumberOrStringOrBlock(args[0])) return null;
            const block = converter.changeRubyExpressionBlock(receiver, 'smalrubyConsole_print', 'statement');
            const arg = args[0];
            if (!converter._isNumber(arg)) {
                converter.addTextInput(block, 'TEXT', arg, 'こんにちは!');
                return block;
            }
            // A number is kept a number in the Ruby (`console.puts(3)`, not `"3"`).
            converter.addTextInput(block, 'TEXT', arg.toString(), 'こんにちは!');
            const isInteger = arg.type === 'int' || (arg.type !== 'float' && Number.isInteger(Number(arg)));
            block.comment = converter.createComment(
                `@ruby:argument:1:type:${isInteger ? 'Integer' : 'Float'}`,
                block.id,
            );
            return block;
        });

        // console.gets
        converter.registerOnSend(CONSOLE, 'gets', 0, (params) => {
            const { receiver } = params;
            return converter.changeRubyExpressionBlock(receiver, 'smalrubyConsole_input', 'value');
        });

        // console.gets.to_i (`【整数を入力】`) is one block, which reads full-width digits too
        // (issue #2612). It is tried before the `to_i` of the operators (the floor).
        converter.registerOnSend('block', 'to_i', 0, (params) => {
            const { receiver } = params;
            if (receiver.opcode !== 'smalrubyConsole_input') return null;
            return converter.changeBlock(receiver, 'smalrubyConsole_inputInteger', 'value');
        });
    },
};

export default SmalrubyConsoleConverter;
