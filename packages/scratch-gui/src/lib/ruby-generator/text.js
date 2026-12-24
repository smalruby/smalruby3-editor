/**
 * Define Ruby code generator for Text Blocks
 * @param {RubyGenerator} Generator The RubyGenerator
 * @returns {RubyGenerator} same as param.
 */
export default function (Generator) {
    Generator.text = function (block) {
        // `@q = 1e400`: the text "Infinity" that was a number, not a string (issue #4718)
        const infinity = Generator.infinityToCode(Generator.getFieldValue(block, 'TEXT'));
        if (infinity && Generator.isInfinityNumber(block)) {
            return [infinity, infinity.startsWith('-') ? Generator.ORDER_UNARY_SIGN : Generator.ORDER_ATOMIC];
        }
        const text = Generator.quote_(Generator.getFieldValue(block, 'TEXT'));
        return [text, Generator.ORDER_ATOMIC];
    };

    return Generator;
}
