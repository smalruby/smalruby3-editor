/**
 * The Japanese mode has no stage (Issue #1706): it is written for a program
 * that runs alone, as on a terminal. Ruby → Japanese does not write a variable
 * or a list of the stage (`$a`) and tells it where it is, so the student is
 * not given Japanese that cannot be turned back into Ruby.
 */
import { STAGE_VARIABLE_ERROR_ID } from '../../../../src/lib/dncl/dncl-validator';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';

beforeAll(() => loadPrism());

const lines = (...ls) => ls.join('\n');

const told = (line, column, name) => ({
    line,
    column,
    id: STAGE_VARIABLE_ERROR_ID,
    name,
    message: `ステージの変数（${name}）は日本語タブでは書けません。ルビータブでは書けます。`,
});

describe('Ruby → DNCL: the variables of the stage (issue #1706)', () => {
    test('a variable of the stage is told where it is written and read', () => {
        expect(rubyToDncl(lines('$a = 1', 'console.puts($a)')).errors).toEqual([told(1, 1, '$a'), told(2, 14, '$a')]);
    });

    test('a list of the stage is told, not the command it calls', () => {
        expect(rubyToDncl(lines('$a = []', '$a.push(1)')).errors).toEqual([told(1, 1, '$a'), told(2, 1, '$a')]);
    });

    test('a variable of the stage changed by an operator is told at its name', () => {
        expect(rubyToDncl('$score += 1').errors).toEqual([told(1, 1, '$score')]);
    });

    test('a variable of the sprite is still written in the Japanese', () => {
        expect(rubyToDncl(lines('@a = 1', 'console.puts(@a)'))).toEqual({
            dncl: lines('a = 1', '表示する(a)'),
            errors: [],
        });
    });

    // Issue #5019: the Japanese has these commands, so the list of the stage is the reason.
    test.each([
        ['koshien.calc_route(result: $最短経路)', [told(1, 28, '$最短経路')]],
        [
            'koshien.calc_route(result: $a, src: $b, dst: "1:1", except_cells: nil)',
            [told(1, 28, '$a'), told(1, 37, '$b')],
        ],
        ['koshien.locate_objects(result: $a, cent: "1:1", sq_size: 3, objects: "ABCD")', [told(1, 32, '$a')]],
    ])('a koshien command that puts its result into a list of the stage: %s', (ruby, errors) => {
        expect(rubyToDncl(ruby)).toEqual({ dncl: ruby, errors });
    });

    test('another reason in the arguments is told too', () => {
        const ruby = 'koshien.calc_route(result: $a, src: x_position, dst: "1:1", except_cells: nil)';
        expect(rubyToDncl(ruby).errors.map((e) => e.name)).toEqual(['$a', 'x_position']);
    });

    test('a koshien command used as a value is told too: the Japanese has it only as a statement', () => {
        const names = (ruby) => rubyToDncl(ruby).errors.map((e) => e.name);
        expect(names('@b = koshien.calc_route(result: @a)')).toEqual(['koshien', 'calc_route']);
        expect(names('@b = koshien.calc_route(result: $a)')).toEqual(['koshien', 'calc_route', '$a']);
    });

    test('a command the Japanese does not have is told before the variable of the stage', () => {
        expect(rubyToDncl('move($a)').errors.map((e) => e.name)).toEqual(['move', '$a']);
        expect(rubyToDncl('koshien.calc_route(result: $a, other: 1)').errors.map((e) => e.name)).toEqual([
            'koshien',
            'calc_route',
            '$a',
        ]);
    });
});
