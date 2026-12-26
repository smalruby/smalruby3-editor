import FuriganaRenderer from '../../../../src/containers/ruby-tab/furigana-renderer';

const CHAR_WIDTH = 10;
const LABEL_WIDTH = 100;
const SCROLLBAR_WIDTH = 14;

const monaco = { editor: { EditorOption: { fontInfo: 'fontInfo', lineHeight: 'lineHeight' } } };

const renderZones = (annotations) => {
    const zones = [];
    const editor = {
        getOption: (option) => (option === 'fontInfo' ? { typicalHalfwidthCharacterWidth: CHAR_WIDTH } : 20),
        getLayoutInfo: () => ({ verticalScrollbarWidth: SCROLLBAR_WIDTH }),
        changeViewZones: (change) => change({ addZone: (zone) => zones.push(zone), removeZone: () => {} }),
    };
    const renderer = new FuriganaRenderer();
    renderer._measureTextWidth = () => LABEL_WIDTH;
    renderer.render(editor, monaco, annotations);
    return zones;
};

describe('FuriganaRenderer', () => {
    test('pushes a label to the right of the previous one, so that they do not overlap', () => {
        const [zone] = renderZones(
            new Map([
                [
                    1,
                    [
                        { startColumn: 0, label: 'a' },
                        { startColumn: 2, label: 'b' },
                    ],
                ],
            ]),
        );
        const [first, second] = [...zone.domNode.children].map((span) => parseFloat(span.style.left));
        expect(second).toBeGreaterThanOrEqual(first + LABEL_WIDTH);
    });

    test('asks the editor to scroll as far as the end of the last label', () => {
        // The labels are longer than the code, so the last one can end to the right of the code.
        // The vertical scrollbar covers the right end of the zone, so its width is needed too.
        const [zone] = renderZones(
            new Map([
                [
                    1,
                    [
                        { startColumn: 0, label: 'a' },
                        { startColumn: 2, label: 'b' },
                    ],
                ],
            ]),
        );
        const lastLeft = parseFloat(zone.domNode.lastChild.style.left);
        expect(zone.minWidthInPx).toBeGreaterThanOrEqual(lastLeft + LABEL_WIDTH + SCROLLBAR_WIDTH);
    });
});
