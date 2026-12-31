// The Ruby of the console blocks (docs/extension-smalruby-console/README.md).
//
// `console.puts(x)` and `console.gets` are the form the Japanese mode writes for
// `表示する` and `【外部からの入力】` (src/lib/dncl/ja-notation-table.js), and are the
// console in any work. Ruby's own `puts` / `gets` are the console only in a work with
// the console extension (issue #2378); in the others they are "say" (looks.js) and
// "ask and wait" (sensing.js), which give way here.
import { isSmalrubyConsoleLoaded } from '../smalruby-console-loaded.js';
import { nodeTypeName } from './node-walk';
import { adjustIndex, convertToListBlock } from './variable-hash-ops';

const CONSOLE = 'console';
const LIST_MENU = 'smalrubyConsole_menu_lists';

/**
 * The list of an item block (`@a[i]` -> data_itemoflist) when the code uses the list as a table:
 * `@a = [[0, 0]]` or `@a[i][j] = v` is somewhere in it (`table` of the analysis, #3675). Without
 * them `@a[i][j]` stays "letter j of item i".
 * @param {object} converter - The converter.
 * @param {*} block - The receiver of `[j]`.
 * @returns {?object} The LIST field of the block, or null.
 */
const tableListOf = (converter, block) => {
    if (!converter._isBlock(block) || block.opcode !== 'data_itemoflist') return null;
    const field = block.fields && block.fields.LIST;
    const analysis = converter._context.analysis;
    if (!field || !analysis) return null;
    const uses = analysis.variables.uses;
    const name = field.value;
    // The Ruby of the list is `@a` / `$a`, or `@_a_list_` when a variable `a` is beside it.
    const isTable = Object.keys(uses).some(
        (rubyName) =>
            uses[rubyName].table &&
            (rubyName === `@${name}` || rubyName === `$${name}` || converter._listNameOfAlias(rubyName) === name),
    );
    return isTable ? field : null;
};

/**
 * The number of a list index of a literal (`@a[1]` -> "item (1 + 1)" with `@ruby:array:index`): 2.
 * @param {object} converter - The converter.
 * @param {?object} input - The INDEX input of the item block.
 * @returns {?number} The index from 1, or null when it is not a literal.
 */
const literalIndexOf = (converter, input) => {
    const blocks = converter._context.blocks;
    const add = input && blocks[input.block];
    if (!add || add.opcode !== 'operator_add' || !add.comment) return null;
    const comment = converter._context.comments[add.comment];
    if (!comment || comment.text !== '@ruby:array:index') return null;
    const num1 = add.inputs.NUM1;
    const number = num1 && blocks[num1.block];
    if (!number || num1.block !== num1.shadow || !number.fields.NUM) return null;
    const value = Number(number.fields.NUM.value);
    return Number.isInteger(value) ? value + 1 : null;
};

/**
 * Make an item block (`@a[i]`) a table block: its index becomes the row, and its list the menu.
 * @param {object} converter - The converter.
 * @param {object} block - The data_itemoflist block.
 * @param {object} field - Its LIST field.
 * @param {string} opcode - The table block.
 * @param {string} blockType - The type of the table block.
 * @returns {object} The block.
 */
const changeToTableBlock = (converter, block, field, opcode, blockType) => {
    converter._changeBlock(block, opcode, blockType);
    delete block.fields.LIST;
    const input = block.inputs.INDEX;
    if (input) {
        delete block.inputs.INDEX;
        const row = literalIndexOf(converter, input);
        if (row === null) {
            // The row is a number input of the extension (math_number), not the integer of a list.
            block.inputs.ROW = { ...input, name: 'ROW' };
            [input.block, input.shadow].forEach((id) => {
                const number = id && converter._context.blocks[id];
                if (number && number.opcode === 'math_integer') number.opcode = 'math_number';
            });
        } else {
            converter._discardBlock(converter._context.blocks[input.block]);
            if (input.shadow && input.shadow !== input.block) {
                converter._discardBlock(converter._context.blocks[input.shadow]);
            }
            converter._addNumberInput(block, 'ROW', 'math_number', row, 1);
        }
    }
    converter._addFieldInput(block, 'LIST', LIST_MENU, 'lists', field.value, field.value);
    return block;
};

/**
 * The number of columns of `Array.new(n, 0)` in `@a = [Array.new(n, 0)]`: the Ruby of "make a table"
 * whose number of columns is a block (`@n`). No converter takes `Array.new`, so the element is a
 * `ruby_statement` of that call; its number is read again from the node.
 * @param {*} element - The converted element of the array.
 * @returns {?object} The prism node of the number of columns, or null.
 */
const arrayNewColumnsNode = (element) => {
    const node = element && element.opcode === 'ruby_statement' ? element.node : null;
    if (!node || nodeTypeName(node) !== 'CallNode' || String(node.name) !== 'new' || node.block) return null;
    if (nodeTypeName(node.receiver) !== 'ConstantReadNode' || String(node.receiver.name) !== 'Array') return null;
    const args = node.arguments_ ? node.arguments_.arguments_ : [];
    if (args.length !== 2 || nodeTypeName(args[1]) !== 'IntegerNode' || Number(args[1].value) !== 0) return null;
    return args[0];
};

/**
 * The items of an array literal that was converted (a Primitive of the type `array`). An element that is
 * not a value (`[(@a = 1)]`) is converted to a JavaScript array of statements, which `_isArray` also
 * takes: it has no items, and the conversion tells it as the wrong instruction.
 * @param {object} converter - The converter.
 * @param {*} value - The converted value.
 * @returns {?Array} The items, or null when the value is not an array literal.
 */
const arrayItemsOf = (converter, value) =>
    converter._isPrimitive(value) && value.type === 'array' && Array.isArray(value.value) ? value.value : null;

/**
 * The column (from 1) of a Ruby index (from 0): `2` -> 3, `@j` -> `@j + 1` (marked to come back).
 * @param {object} converter - The converter.
 * @param {*} index - The converted index.
 * @returns {*} The column.
 */
const columnOf = (converter, index) => {
    if (converter._isNumber(index) && typeof index === 'object' && index.type === 'int') return index.value + 1;
    if (converter._isBlock(index)) return adjustIndex(converter, index, true);
    return index;
};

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

        // The table blocks (#3675): one list read as rows. Ruby writes it as an array of arrays.

        // @a = [[0, 0, 0]]: "make a a table of 3 columns" (an array of one row of 0 only).
        converter.registerOnVasgn((scope, variable, rh) => {
            if (scope !== 'instance' && scope !== 'global') return null;
            const items = arrayItemsOf(converter, rh);
            if (!items || items.length !== 1) return null;
            // @a = [Array.new(@n, 0)]: "make a a table of (n) columns" (the number of columns is a block).
            const columnsNode = arrayNewColumnsNode(items[0]);
            if (columnsNode) {
                const savedIsValue = converter._context.isValue;
                converter._context.isValue = true;
                const columns = converter.visit(columnsNode);
                converter._context.isValue = savedIsValue;
                if (!converter._isNumberOrBlock(columns)) return null;
                converter._discardBlock(items[0]);
                const list = converter._lookupOrCreateList(`${scope === 'global' ? '$' : '@'}${variable.name}`);
                const block = converter._createBlock('smalrubyConsole_makeTable', 'statement');
                converter._addFieldInput(block, 'LIST', LIST_MENU, 'lists', list.name, list.name);
                converter._addNumberInput(block, 'COLUMNS', 'math_number', columns, 3);
                return block;
            }
            const row = arrayItemsOf(converter, items[0]);
            if (!row) return null;
            const isZero = (item) => converter._isNumber(item) && Number(item.toString()) === 0;
            if (row.length === 0 || !row.every(isZero)) return null;
            const list = converter._lookupOrCreateList(`${scope === 'global' ? '$' : '@'}${variable.name}`);
            const block = converter._createBlock('smalrubyConsole_makeTable', 'statement');
            converter._addFieldInput(block, 'LIST', LIST_MENU, 'lists', list.name, list.name);
            converter._addNumberInput(block, 'COLUMNS', 'math_number', row.length, 3);
            return block;
        });

        // @a[i][j]: "row (i + 1) column (j + 1) of a". It is tried before the letter of the operators.
        converter.registerOnSend('block', '[]', 1, (params) => {
            const { receiver, args } = params;
            const field = tableListOf(converter, receiver);
            if (!field || !converter._isNumberOrBlock(args[0])) return null;
            const block = changeToTableBlock(converter, receiver, field, 'smalrubyConsole_tableItem', 'value');
            converter._addNumberInput(block, 'COLUMN', 'math_number', columnOf(converter, args[0]), 1);
            return block;
        });

        // @a[i][j] = v
        converter.registerOnSend('block', '[]=', 2, (params) => {
            const { receiver, args } = params;
            const field = tableListOf(converter, receiver);
            if (!field || !converter._isNumberOrBlock(args[0])) return null;
            if (!converter._isNumberOrStringOrBlock(args[1])) return null;
            const block = changeToTableBlock(converter, receiver, field, 'smalrubyConsole_setTableItem', 'statement');
            converter._addNumberInput(block, 'COLUMN', 'math_number', columnOf(converter, args[0]), 1);
            const value = args[1];
            converter._addTextInput(block, 'VALUE', converter._isNumber(value) ? value.toString() : value, '0');
            return block;
        });

        // @a[0].length: "number of columns of a" (the length of the first row).
        converter.registerOnSend('block', 'length', 0, (params) => {
            const { receiver } = params;
            const field = tableListOf(converter, receiver);
            if (!field) return null;
            if (literalIndexOf(converter, receiver.inputs.INDEX) !== 1) return null;
            const block = changeToTableBlock(converter, receiver, field, 'smalrubyConsole_tableColumns', 'value');
            const row = block.inputs.ROW;
            converter._discardBlock(converter._context.blocks[row.block]);
            delete block.inputs.ROW;
            return block;
        });
    },
};

export { usesConsole };
export default SmalrubyConsoleConverter;
