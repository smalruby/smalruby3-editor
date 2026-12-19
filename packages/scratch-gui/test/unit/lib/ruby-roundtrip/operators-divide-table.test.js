// === Smalruby: This file is Smalruby-specific (divide blocks ⇔ Ruby table) ===
/**
 * "( ) / ( )" blocks ⇔ Ruby, as a table (block notation: test/unit/helpers/block-notation.js).
 * The divisor is written as it is: `7 / 0` stays `7 / 0` (not `7 / 0.0`), so that the runtime warning
 * of the Ruby tab can tell that Ruby stops with ZeroDivisionError there (Issue #4048).
 */
import { defineBlockRubyTable } from '../../helpers/block-ruby-table';

defineBlockRubyTable('Divide blocks ⇔ Ruby', [
    { blocks: 'data_setvariableto(VARIABLE = @x, VALUE: operator_divide(NUM1: 7, NUM2: 2))', ruby: '@x = 7 / 2' },
    { blocks: 'data_setvariableto(VARIABLE = @x, VALUE: operator_divide(NUM1: 7, NUM2: 0))', ruby: '@x = 7 / 0' },
    { blocks: 'data_setvariableto(VARIABLE = @x, VALUE: operator_divide(NUM1: 7, NUM2: 0.0))', ruby: '@x = 7 / 0.0' },
    { blocks: 'data_setvariableto(VARIABLE = @x, VALUE: operator_divide(NUM1: 7.5, NUM2: 0))', ruby: '@x = 7.5 / 0' },
]);
