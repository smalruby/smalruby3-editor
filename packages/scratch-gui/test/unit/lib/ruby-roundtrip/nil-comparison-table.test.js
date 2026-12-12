/**
 * Comparing with `nil` (issue #3141). There is no block for `nil`, so `@a == nil` is "(a) = ()"
 * with `@ruby:nil` on the "=" block, and the generator writes `nil` back while the right side is
 * still empty. The Japanese mode writes `nil` as `不定` (a position of the koshien extension not
 * seen yet is nil in the real game).
 */
import { defineBlockRubyTable } from '../../helpers/block-ruby-table';

const target = (name) => `koshien_targetCoordinate(TARGET = "${name}", COORDINATE = "position")`;

defineBlockRubyTable('Comparing with nil ⇔ Ruby (#3141)', [
    {
        blocks: 'data_setvariableto(VARIABLE = @b, VALUE: operator_equals(OPERAND1: @a, OPERAND2: "") #"@ruby:nil")',
        ruby: '@b = @a == nil',
    },
    {
        blocks: 'data_setvariableto(VARIABLE = @b, VALUE: operator_not(OPERAND: operator_equals(OPERAND1: @a, OPERAND2: "") #"@ruby:operator:!=:1,@ruby:nil") #"@ruby:operator:!=:1")',
        ruby: '@b = @a != nil',
    },
    {
        blocks: `control_if(CONDITION: operator_equals(OPERAND1: ${target('other_player')}, OPERAND2: "") #"@ruby:nil") { koshien_turnOver }`,
        ruby: `
            if koshien.other_player == nil
              koshien.turn_over
            end
        `,
    },
    // nil on the left is written on the right.
    {
        blocks: 'data_setvariableto(VARIABLE = @b, VALUE: operator_equals(OPERAND1: @a, OPERAND2: "") #"@ruby:nil")',
        ruby: '@b = nil == @a',
        only: 'toBlocks',
    },
    // The user's comment comes before the marker; the generator still finds it.
    {
        blocks: 'data_setvariableto(VARIABLE = @b, VALUE: operator_equals(OPERAND1: @a, OPERAND2: "") #"メモ\\n@ruby:nil")',
        ruby: '# メモ\n@b = @a == nil',
        only: 'toRuby',
    },
    // The right side changed in the blocks: the marker is not used.
    {
        blocks: 'data_setvariableto(VARIABLE = @b, VALUE: operator_equals(OPERAND1: @a, OPERAND2: "x") #"@ruby:nil")',
        ruby: '@b = @a == "x"',
        only: 'toRuby',
    },
    // An empty text is not nil.
    {
        blocks: 'data_setvariableto(VARIABLE = @b, VALUE: operator_equals(OPERAND1: @a, OPERAND2: ""))',
        ruby: '@b = @a == ""',
    },
]);
