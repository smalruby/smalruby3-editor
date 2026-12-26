// `@lst += [1]` cannot be a block (Smalruby has no block that adds a list to a list). The error tells
// to add the items with push, which the blocks have, instead of only "the wrong instruction" (issue #4107).
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

const convert = async (code, version = '2') => {
    const converter = new RubyToBlocksConverter(null, { version });
    const ok = await converter.targetCodeToBlocks(null, code);
    return { ok, errors: converter.errors };
};

describe('RubyToBlocksConverter/+= of an array', () => {
    test.each([
        ['@lst += [1]', '@lst.push(1)'],
        ['$lst += ["a", 2]', '$lst.push("a")'],
        ['@lst = []\n@lst += [@x + 1]', '@lst.push(@x + 1)'],
        // A list cannot be an item of a list: the example is an item in it (issue #4907).
        ['@lst += [[3]]', '@lst.push(3)'],
        ['@lst += [[[3, 4]], 5]', '@lst.push(3)'],
        ['@lst += [([3])]', '@lst.push(3)'],
        ['@lst += [[], 5]', '@lst.push(5)'],
        ['@lst += [[@x + 1]]', '@lst.push(@x + 1)'],
        // Neither can these, so the example is the next item.
        ['@lst += [{ a: 1 }, 5]', '@lst.push(5)'],
        ['@lst += [nil, 1..3, 5]', '@lst.push(5)'],
        ['@lst += [[1] + [2], 5]', '@lst.push(5)'],
        // The items of %w have no quotes.
        ['@lst += %w[a b]', '@lst.push("a")'],
        ['@lst += %w[a"b c]', `@lst.push('a"b')`],
        // A symbol needs .to_s to be an item, and the symbols of %i have no colon.
        ['@lst += [:a]', '@lst.push(:a.to_s)'],
        ['@lst += %i[a b]', '@lst.push(:a.to_s)'],
    ])('%j tells to add the items with push', async (code, suggestion) => {
        const { ok, errors } = await convert(code);
        expect(ok).toBe(false);
        expect(errors).toHaveLength(1);
        expect(errors[0].text).toContain('cannot add a list to a list');
        expect(errors[0].text).toContain(`(e.g. ${suggestion})`);
        // What the words say to write becomes blocks.
        const name = suggestion.split('.')[0];
        expect(await convert(`${name} = []\n${suggestion}`)).toEqual({ ok: true, errors: [] });
    });

    test('the error is on the line of +=', async () => {
        const { errors } = await convert('@lst = []\n@lst += [1]');
        expect(errors[0].row).toBe(1);
    });

    test.each([['@lst += []'], ['@lst -= [1]'], ['@lst += [*@a]'], ['@lst += [[]]'], ['@lst += [{ a: 1 }]']])(
        '%j stays the wrong instruction',
        async (code) => {
            const { errors } = await convert(code);
            expect(errors).toHaveLength(1);
            expect(errors[0].text).toMatch(/is the wrong instruction/);
        },
    );

    // Ruby version 1 has no `@lst.push(1)`, so the error does not tell it.
    test('Ruby version 1 stays the wrong instruction', async () => {
        const { errors } = await convert('@lst += [1]', '1');
        expect(errors).toHaveLength(1);
        expect(errors[0].text).toMatch(/is the wrong instruction/);
    });

    test('+= of a number stays a block', async () => {
        const { ok } = await convert('@n += 1');
        expect(ok).toBe(true);
    });
});
