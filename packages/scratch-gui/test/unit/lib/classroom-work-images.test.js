/* eslint-env jest */
/** まだ出していない作品の画像（ふりかえり）。撮れなかっただけなのか、プログラムが無いのかを見分ける（#5586）。 */
import { renderBlocksToCanvas } from '../../../src/lib/blocks-screenshot.js';
import { captureWorkImages } from '../../../src/lib/classroom-work-images.js';

jest.mock('../../../src/lib/blocks-screenshot.js', () => ({ renderBlocksToCanvas: jest.fn() }));

const target = (name, blocks, over = {}) => ({
    isOriginal: true,
    blocks: { _blocks: blocks },
    currentCostume: 0,
    sprite: { name, costumes: [{}] },
    ...over,
});
const scratchBlocks = { getMainWorkspace: () => ({}) };
const capture = (targets, over = {}) =>
    captureWorkImages({
        vm: { editingTarget: targets[0], runtime: { targets } },
        scratchBlocks,
        rubyModified: false,
        thumbnail: 'stage.png',
        ...over,
    });

describe('captureWorkImages', () => {
    beforeEach(() => {
        renderBlocksToCanvas.mockReset();
        renderBlocksToCanvas.mockResolvedValue(null);
    });

    test('the program of the sprite being edited is captured', async () => {
        renderBlocksToCanvas.mockResolvedValue({ toDataURL: () => 'cat.png' });
        expect(await capture([target('ねこ', { a: {} })])).toEqual({
            thumbnailUrl: 'stage.png',
            screenshotUrls: ['cat.png'],
            screenshotLabels: ['ねこ'],
            programMissed: false,
        });
    });

    test('missed when only another sprite has blocks', async () => {
        const images = await capture([target('ねこ', {}), target('いぬ', { a: {} })]);
        expect(images).toMatchObject({ screenshotUrls: [], programMissed: true });
    });

    test('missed when the text of the Ruby tab is not blocks yet', async () => {
        const images = await capture([target('ねこ', {})], { rubyModified: true });
        expect(images).toMatchObject({ screenshotUrls: [], programMissed: true });
        expect(renderBlocksToCanvas).not.toHaveBeenCalled();
    });

    test('missed when capturing fails', async () => {
        renderBlocksToCanvas.mockRejectedValue(new Error('x'));
        expect(await capture([target('ねこ', { a: {} })])).toMatchObject({ screenshotUrls: [], programMissed: true });
    });

    test('not missed when no sprite has a program (a clone does not count)', async () => {
        const clone = target('ねこ', { a: {} }, { isOriginal: false });
        expect(await capture([target('ねこ', {}), clone])).toMatchObject({
            screenshotUrls: [],
            programMissed: false,
        });
    });
});
