/** The Ruby method of each chart of the chart menu (`console.line_chart(@a)`). */
const CHART_METHODS = { line: 'line_chart', bar: 'bar_chart' };

/**
 * Define Ruby code generator for the console blocks. The Japanese mode writes
 * `表示する` / `【外部からの入力】` with them (docs/dncl/design.md, chapter 5).
 * @param {RubyGenerator} Generator The RubyGenerator
 * @returns {RubyGenerator} same as param.
 */
export default function (Generator) {
    Generator.smalrubyConsole_print = function (block) {
        let text = Generator.valueToCode(block, 'TEXT', Generator.ORDER_NONE) || Generator.quote_('');
        const argumentType = Generator.rubyMarkerValue(block, '@ruby:argument:1:type:');
        const quoted = /^(["']).*\1$/.test(text);
        if ((argumentType === 'Integer' || argumentType === 'Float') && quoted) {
            const value = text.slice(1, -1);
            if (value !== '' && !isNaN(Number(value))) text = value;
        }
        return `console.puts(${text})\n`;
    };

    Generator.smalrubyConsole_input = function () {
        return ['console.gets', Generator.ORDER_FUNCTION_CALL];
    };

    Generator.smalrubyConsole_inputInteger = function () {
        return ['console.gets.to_i', Generator.ORDER_FUNCTION_CALL];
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
        const method = CHART_METHODS[Generator.getFieldValue(block, 'CHART')] || CHART_METHODS.line;
        return `console.${method}(${chartList(block)})\n`;
    };

    return Generator;
}
