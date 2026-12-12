import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

describe('RubyToBlocksConverter/missing end hint', () => {
    let converter;

    beforeEach(() => {
        converter = new RubyToBlocksConverter(null, { version: '2' });
    });

    test('puts one error on the line of the if whose end is missing', async () => {
        const code = 'when_flag_clicked do\n  if touching?("_edge_")\n    bounce_if_on_edge\nend\n';
        await converter.targetCodeToBlocks(null, code);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(1);
        expect(converter.errors[0].column).toBe(2);
        expect(converter.errors[0].text).toMatch(/line 2/);
        expect(converter.errors[0].text).toMatch(/`if`/);
    });

    test('puts one error on the line of the do whose end is missing', async () => {
        await converter.targetCodeToBlocks(null, 'when_flag_clicked do\n  move(10)\n');
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(0);
        expect(converter.errors[0].text).toMatch(/line 1/);
        expect(converter.errors[0].text).toMatch(/`do`/);
    });

    test('keeps the error of prism when no opener is found', async () => {
        await converter.targetCodeToBlocks(null, 'move(10');
        expect(converter.errors.length).toBeGreaterThan(0);
        expect(converter.errors[0].text).not.toMatch(/line \d+/);
    });
});
