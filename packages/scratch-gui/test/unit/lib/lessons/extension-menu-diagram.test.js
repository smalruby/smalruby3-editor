/**
 * アクティビティ図で、値の穴に入る拡張機能の ▼ の値（メニューの項目の文）を、組みこみのブロックの ▼ と同じく
 * 「」で囲む（#5195）。文は VM が読みこんだ拡張機能の情報から、いまの言語で引く。
 */
import VM from '@smalruby/scratch-vm';
import { en, ja, jaHira } from '../../../../src/lib/lessons/activity-diagram/activity-diagram.locale';
import { extensionBlocksOf } from '../../../../src/lib/lessons/activity-diagram/extension-blocks';
import { createBlockLabeler, formatFromTable } from '../../../../src/lib/lessons/activity-diagram/labels';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

const TABLES = { ja, 'ja-Hira': jaHira, en };

const toBlocks = async (code) => {
    const converter = new RubyToBlocksConverter(null, { version: '2', validateAssets: false });
    const ok = await converter.targetCodeToBlocks(null, code);
    expect({ ok, errors: converter.errors }).toEqual({ ok: true, errors: [] });
    return converter.blocks;
};

describe('the ▼ values of the extensions in the activity diagram (#5195)', () => {
    let vm;
    // locale ごとに読みこみ直した拡張機能の情報
    const lookups = {};

    beforeAll(async () => {
        vm = new VM();
        for (const id of ['pen', 'microbitMore', 'koshien']) await vm.extensionManager.loadExtensionURL(id);
        for (const locale of Object.keys(TABLES)) {
            await vm.setLocale(locale, {});
            lookups[locale] = extensionBlocksOf(vm.runtime._blockInfo);
        }
    });

    afterAll(async () => {
        await vm.setLocale('en', {});
    });

    // opcode のブロックの文
    const labelOf = (blocks, opcode, locale) => {
        const labeler = createBlockLabeler({
            format: formatFromTable(TABLES[locale]),
            extensionBlock: lookups[locale],
        });
        return labeler.value(
            blocks,
            Object.keys(blocks).find((id) => blocks[id].opcode === opcode),
        );
    };

    // メニューの項目の文（いまの言語）
    const itemOf = (menu, value, locale) =>
        lookups[locale](menu).json.args0[0].options.find((option) => option[1] === value)[0];

    test.each([
        ['pen', 'pen.saturation = 50', 'pen_setPenColorParamTo', 'pen_menu_colorParam', 'saturation'],
        [
            'micro:bit',
            'microbit_more.set_digital("P0", "High")',
            'microbitMore_setDigitalOut',
            'microbitMore_menu_digitalValueMenu',
            'true',
        ],
    ])('%s: the item of a menu is quoted once, in ja / ja-Hira / en', async (name, code, opcode, menu, value) => {
        const blocks = await toBlocks(code);
        for (const locale of Object.keys(TABLES)) {
            const item = itemOf(menu, value, locale);
            const [open, close] = locale === 'en' ? ['"', '"'] : ['「', '」'];
            const label = labelOf(blocks, opcode, locale);
            expect(label).toContain(`${open}${item}${close}`);
            expect(label).not.toContain(`${open}${open}`);
        }
    });

    test('a ▼ that is a field of the block itself is not quoted, like the effects of the usual blocks', async () => {
        const blocks = await toBlocks('koshien.goal');
        expect(labelOf(blocks, 'koshien_targetCoordinate', 'ja')).toBe('ゴール の 座標');
    });
});
