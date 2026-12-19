import {
    blockLineFinder,
    originalTargetOf,
    pairBlocks,
    relocateRubyLine,
} from '../../../src/lib/ruby-runtime-warning-lines';
import RubyToBlocksConverter from '../../../src/lib/ruby-to-blocks-converter';

const convert = async (code) => {
    const converter = new RubyToBlocksConverter(null, { version: '2' });
    const result = await converter.targetCodeToBlocks(null, code);
    expect(converter.errors).toEqual([]);
    expect(result).toBe(true);
    return converter;
};

const blocksOf = (converter) => ({
    topIds: Object.keys(converter.blocks).filter((id) => converter.blocks[id].topLevel),
    getBlock: (id) => converter.blocks[id],
});

const idOf = (converter, opcode) =>
    Object.keys(converter.blocks).find((id) => converter.blocks[id].opcode === opcode);

describe('ruby-runtime-warning-lines', () => {
    describe('pairBlocks', () => {
        test('pairs the blocks of a sprite with the blocks of its Ruby converted again', async () => {
            const code = [
                'when_flag_clicked do',
                '  say(7 / 0)',
                'end',
                '',
                'when_flag_clicked do',
                '  forever do',
                '    think(rand(1..0))',
                '  end',
                'end',
            ].join('\n');
            const sprite = await convert(code);
            const again = await convert(code);
            const pairs = pairBlocks(blocksOf(sprite), blocksOf(again));
            const random = idOf(sprite, 'operator_random');
            expect(pairs.get(random)).toBe(idOf(again, 'operator_random'));
            expect(pairs.get(idOf(sprite, 'operator_divide'))).toBe(idOf(again, 'operator_divide'));
            const lineOf = blockLineFinder({
                lineOf: (id) => (pairs.has(id) ? again.getLineForBlockId(pairs.get(id)) : null),
                getBlock: (id) => sprite.blocks[id],
            });
            expect(lineOf(idOf(sprite, 'operator_divide'))).toBe(2);
            expect(lineOf(random)).toBe(7);
        });

        test('pairs the blocks when the Ruby written again from them writes a number in another way', async () => {
            // A number written in another way (`0` and `0.0`) is still the same block (Issue #2915).
            const sprite = await convert(['when_flag_clicked do', '  say(7 / 0)', 'end'].join('\n'));
            const again = await convert(['when_flag_clicked do', '  say(7 / 0.0)', 'end'].join('\n'));
            const pairs = pairBlocks(blocksOf(sprite), blocksOf(again));
            expect(pairs.get(idOf(sprite, 'operator_divide'))).toBe(idOf(again, 'operator_divide'));
        });

        // The ids of the arguments of a method are new each time the Ruby is converted, and the
        // inputs of its definition and its calls are named by them (Issue #4053).
        test.each([
            [
                'the method first',
                ['def hit(count)', '  @x = 10 / count', 'end', '', 'when_flag_clicked do', '  hit(0)', 'end'],
                { divide: 2, call: 6, hat: 5, definition: 1 },
            ],
            [
                'the script first',
                ['when_flag_clicked do', '  hit(0)', 'end', '', 'def hit(count)', '  @x = 10 / count', 'end'],
                { divide: 6, call: 2, hat: 1, definition: 5 },
            ],
        ])('pairs the blocks of a method and its calls (%s)', async (_name, lines, expected) => {
            const code = lines.join('\n');
            const sprite = await convert(code);
            const again = await convert(code);
            const pairs = pairBlocks(blocksOf(sprite), blocksOf(again));
            const lineOf = blockLineFinder({
                lineOf: (id) => (pairs.has(id) ? again.getLineForBlockId(pairs.get(id)) : null),
                getBlock: (id) => sprite.blocks[id],
            });
            expect(lineOf(idOf(sprite, 'operator_divide'))).toBe(expected.divide);
            const divide = idOf(sprite, 'operator_divide');
            const count = Object.keys(sprite.blocks).find(
                (id) =>
                    sprite.blocks[id].opcode === 'argument_reporter_string_number' &&
                    sprite.blocks[id].parent === divide,
            );
            expect(pairs.has(count)).toBe(true);
            expect(lineOf(count)).toBe(expected.divide);
            expect(lineOf(idOf(sprite, 'procedures_call'))).toBe(expected.call);
            expect(lineOf(idOf(sprite, 'event_whenflagclicked'))).toBe(expected.hat);
            expect(lineOf(idOf(sprite, 'procedures_definition'))).toBe(expected.definition);
        });

        test('pairs two scripts of the same shape in order', () => {
            const make = (prefix) => {
                const blocks = {
                    [`${prefix}1`]: { opcode: 'event_whenflagclicked', next: `${prefix}2`, inputs: {}, fields: {} },
                    [`${prefix}2`]: { opcode: 'looks_say', next: null, inputs: {}, fields: {} },
                    [`${prefix}3`]: { opcode: 'event_whenflagclicked', next: `${prefix}4`, inputs: {}, fields: {} },
                    [`${prefix}4`]: { opcode: 'looks_say', next: null, inputs: {}, fields: {} },
                };
                return { topIds: [`${prefix}1`, `${prefix}3`], getBlock: (id) => blocks[id] };
            };
            const pairs = pairBlocks(make('a'), make('b'));
            expect(pairs.get('a2')).toBe('b2');
            expect(pairs.get('a4')).toBe('b4');
        });

        test('leaves a script out when no script has its shape', () => {
            const sprite = {
                topIds: ['a'],
                getBlock: (id) => ({ a: { opcode: 'looks_say', inputs: {}, fields: {} } })[id],
            };
            const converted = {
                topIds: ['b'],
                getBlock: (id) => ({ b: { opcode: 'looks_think', inputs: {}, fields: {} } })[id],
            };
            expect(pairBlocks(sprite, converted).size).toBe(0);
        });
    });

    describe('blockLineFinder', () => {
        test('takes the line of the nearest parent that has one', () => {
            const blocks = { a: { parent: 'b' }, b: { parent: 'c' }, c: { parent: null } };
            const find = blockLineFinder({
                lineOf: (id) => (id === 'c' ? 4 : null),
                getBlock: (id) => blocks[id],
            });
            expect(find('a')).toBe(4);
            expect(find('x')).toBeNull();
            expect(find(null)).toBeNull();
        });
    });

    describe('relocateRubyLine', () => {
        test('finds the nearest line with the same code', () => {
            const run = ['when_flag_clicked do', '  say(7 / 0)', 'end'];
            const now = ['# hi', 'when_flag_clicked do', '    say(7 / 0)', 'end'];
            expect(relocateRubyLine(2, run, now)).toBe(3);
        });

        test('gives null when the line is gone or empty', () => {
            expect(relocateRubyLine(2, ['a', 'b'], ['a', 'c'])).toBeNull();
            expect(relocateRubyLine(1, [''], [''])).toBeNull();
            expect(relocateRubyLine(null, ['a'], ['a'])).toBeNull();
            expect(relocateRubyLine(3, ['a'], ['a'])).toBeNull();
        });
    });

    describe('originalTargetOf', () => {
        test('gives the sprite of a clone', () => {
            const original = { isOriginal: true };
            const clone = { isOriginal: false, sprite: { clones: [original] } };
            original.sprite = clone.sprite;
            clone.sprite.clones.push(clone);
            expect(originalTargetOf(clone)).toBe(original);
            expect(originalTargetOf(original)).toBe(original);
            expect(originalTargetOf(null)).toBeNull();
        });
    });
});
