/** The Ruby method of each chart of the chart menu (`console.line_chart(@a)`). */
const CHART_METHODS = { line: 'line_chart', bar: 'bar_chart' };

/**
 * Define Ruby code generator for the console blocks. The Japanese mode writes
 * `表示する` / `【外部からの入力】` with them (docs/dncl/design.md, chapter 5).
 * They are `puts` / `gets` in a work with the console extension, and `console.puts` /
 * `console.gets`, which mean the console in any work, otherwise (issue #2378).
 * @param {RubyGenerator} Generator The RubyGenerator
 * @returns {RubyGenerator} same as param.
 */
export default function (Generator) {
    const method = (name) => (Generator.explicitConsole_ === false ? name : `console.${name}`);

    Generator.smalrubyConsole_print = function (block) {
        let text = Generator.valueToCode(block, 'TEXT', Generator.ORDER_NONE) || Generator.quote_('');
        const argumentType = Generator.rubyMarkerValue(block, '@ruby:argument:1:type:');
        const quoted = /^(["']).*\1$/.test(text);
        if ((argumentType === 'Integer' || argumentType === 'Float') && quoted) {
            const value = text.slice(1, -1);
            if (value !== '' && !isNaN(Number(value))) text = value;
        }
        return `${method('puts')}(${text})\n`;
    };

    Generator.smalrubyConsole_input = function () {
        return [method('gets'), Generator.ORDER_FUNCTION_CALL];
    };

    Generator.smalrubyConsole_inputInteger = function () {
        return [`${method('gets')}.to_i`, Generator.ORDER_FUNCTION_CALL];
    };

    // The table blocks (#3675): one list read as rows of the same number of columns. Ruby writes the
    // list as an array of arrays, and counts the rows and the columns from 0 as an array does.

    // "make a table" of up to this many columns writes the row of 0 as it is (`[[0, 0, 0]]`); more
    // columns write `[Array.new(n, 0)]`.
    const LITERAL_ROW_MAX_COLUMNS = 10;

    Generator.smalrubyConsole_menu_lists = function (block) {
        return [Generator.getFieldValue(block, 'lists') || '', Generator.ORDER_ATOMIC];
    };

    /**
     * The Ruby name of the list of a table block (`@点数` / `$点数`).
     * @param {object} block - The table block.
     * @returns {string} The Ruby name.
     */
    const tableList = function (block) {
        const input = block.inputs && block.inputs.LIST;
        const menu = input && Generator.getBlock(input.block);
        const name = (menu && Generator.getFieldValue(menu, 'lists')) || '';
        return Generator.listNameByName(name) || `@${name}`;
    };

    /**
     * The Ruby index (from 0) of an input that counts from 1 (`2` -> `1`, `@i` -> `@i - 1`).
     * @param {object} block - The table block.
     * @param {string} name - The input (`ROW` / `COLUMN`).
     * @returns {string} The Ruby index.
     */
    const tableIndex = function (block, name) {
        const input = block.inputs && block.inputs[name];
        const indexBlock = input && Generator.getBlock(input.block);
        if (indexBlock && indexBlock.opcode === 'operator_add') {
            const comment = Generator.getRubyMarkerText(indexBlock);
            if (comment && comment.includes('@ruby:array:index')) {
                return Generator.valueToCode(indexBlock, 'NUM1', Generator.ORDER_NONE) || 0;
            }
        }
        const index = Generator.valueToCode(block, name, Generator.ORDER_ADDITIVE) || 1;
        const n = Number(index);
        if (!isNaN(n) && String(n) === String(index)) return Math.max(0, n - 1);
        return `${index} - 1`;
    };

    Generator.smalrubyConsole_makeTable = function (block) {
        const code = Generator.valueToCode(block, 'COLUMNS', Generator.ORDER_NONE);
        const number = Number(code);
        if (code !== '' && !isNaN(number) && String(number) === String(code)) {
            const columns = Math.max(1, Math.min(200000, Math.floor(number) || 1));
            if (columns <= LITERAL_ROW_MAX_COLUMNS) {
                return `${tableList(block)} = [[${new Array(columns).fill('0').join(', ')}]]\n`;
            }
            // Many columns: one `0` for each would make a line as long as the table is wide.
            return `${tableList(block)} = [Array.new(${columns}, 0)]\n`;
        }
        // A block (`@n`) in the number of columns: the row of 0 of its length, as the extension makes it.
        return `${tableList(block)} = [Array.new(${code || 1}, 0)]\n`;
    };

    Generator.smalrubyConsole_tableItem = function (block) {
        const code = `${tableList(block)}[${tableIndex(block, 'ROW')}][${tableIndex(block, 'COLUMN')}]`;
        return [code, Generator.ORDER_FUNCTION_CALL];
    };

    Generator.smalrubyConsole_setTableItem = function (block) {
        const value = Generator.valueToCode(block, 'VALUE', Generator.ORDER_NONE) || '0';
        const row = tableIndex(block, 'ROW');
        const column = tableIndex(block, 'COLUMN');
        return `${tableList(block)}[${row}][${column}] = ${Generator.nosToCode(value)}\n`;
    };

    Generator.smalrubyConsole_tableColumns = function (block) {
        return [`${tableList(block)}[0].length`, Generator.ORDER_FUNCTION_CALL];
    };

    /**
     * The list a chart block names, as Ruby: the list itself (`@a` / `$a`), or `list("@a")` in
     * version 1 (as the lists of the koshien blocks). `[]` when the list is not there.
     * @param {object} block - The block.
     * @returns {string} The Ruby.
     */
    const chartList = (block) => {
        const name = Generator.listNameByName(Generator.getFieldValue(block, 'LIST_NAME'));
        if (!name) return '[]';
        return String(Generator.version) === '2' ? name : `list(${Generator.quote_(name)})`;
    };

    Generator.smalrubyConsole_histogram = function (block) {
        const width = Generator.valueToCode(block, 'WIDTH', Generator.ORDER_NONE) || 1;
        return `console.histogram(${chartList(block)}, ${width})\n`;
    };

    Generator.smalrubyConsole_chart = function (block) {
        const chartMethod = CHART_METHODS[Generator.getFieldValue(block, 'CHART')] || CHART_METHODS.line;
        return `console.${chartMethod}(${chartList(block)})\n`;
    };

    return Generator;
}
