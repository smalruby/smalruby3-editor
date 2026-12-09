// The Japanese mode keeps the console extension in the palette and hides the other
// extensions (#1758, docs/dncl/design.md, chapter 5).
import { DNCL_ALLOWED_BLOCKS } from '../../../src/lib/dncl/dncl-block-filter';
import makeToolboxXML, { HIDE_ALL_EXTENSIONS } from '../../../src/lib/make-toolbox-xml';

const category = (id) => ({
    id,
    xml: `<category name="${id}" id="${id}"><block type="${id}_block"/></category>`,
});

const toolbox = (dnclMode) =>
    makeToolboxXML(
        false,
        false,
        'sprite',
        [category('smalrubyConsole'), category('pen')],
        'costume1',
        'backdrop1',
        '',
        undefined,
        dnclMode ? DNCL_ALLOWED_BLOCKS.join(',') : null,
        dnclMode,
        dnclMode,
    );

describe('makeToolboxXML: extensions in the Japanese mode', () => {
    test('keeps the console and hides the other extensions', () => {
        const xml = toolbox(true);
        expect(xml).toContain('id="smalrubyConsole"');
        expect(xml).not.toContain('id="pen"');
    });

    test('shows every extension out of the Japanese mode', () => {
        const xml = toolbox(false);
        expect(xml).toContain('id="smalrubyConsole"');
        expect(xml).toContain('id="pen"');
    });

    test('hides the looks and sensing categories (say, ask and answer; #2623)', () => {
        const xml = toolbox(true);
        expect(xml).not.toContain('id="looks"');
        expect(xml).not.toContain('id="sensing"');
        expect(xml).not.toContain('looks_sayforsecs');
        expect(xml).not.toContain('sensing_askandwait');
        expect(xml).toContain('id="operators"');
    });

    test('shows the looks and sensing categories out of the Japanese mode', () => {
        const xml = toolbox(false);
        expect(xml).toContain('id="looks"');
        expect(xml).toContain('id="sensing"');
    });
});

// The Studuino mode hides every extension, the console too: the board has no screen (#3084).
describe('makeToolboxXML: extensions in the Studuino mode', () => {
    test('hides the console and koshien too', () => {
        const xml = makeToolboxXML(
            false,
            false,
            'sprite',
            [category('smalrubyConsole'), category('koshien'), category('pen')],
            'costume1',
            'backdrop1',
            '',
            undefined,
            null,
            false,
            HIDE_ALL_EXTENSIONS,
        );
        expect(xml).not.toContain('id="smalrubyConsole"');
        expect(xml).not.toContain('id="koshien"');
        expect(xml).not.toContain('id="pen"');
    });
});
