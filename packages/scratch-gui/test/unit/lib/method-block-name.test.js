import SmalrubyRubyBlocks from '@smalruby/scratch-vm/src/extensions/smalruby_ruby';
import formatMessage from 'format-message';
import defineDynamicBlock from '../../../src/lib/define-dynamic-block';
import {
    arrayMethodArgs,
    arrayMethodMenuItems,
    buildMutation,
    hashMethodArgs,
    hashMethodMenuItems,
    stringMethodArgs,
    stringMethodMenuItems,
} from '../../../src/lib/ruby-to-blocks-converter/smalruby-ruby-definitions';

// The name of the String, Array and Hash blocks on the workspace is the one in the palette (issue #5359).

const ScratchBlocks = {
    FieldDropdown: class {
        setValue() {}
    },
    FieldImage: class {},
};

const makeInput = (name) => {
    const input = {
        name,
        fields: [],
        connection: name ? { targetBlock: () => null, getShadowDom: () => null } : null,
    };
    input.appendField = (field) => input.fields.push(field);
    input.dispose = () => {};
    return input;
};

const makeBlock = (categoryInfo, type) => {
    const block = {
        type,
        inputList: [],
        jsonInit() {},
        setOutputShape() {},
        setPreviousStatement() {},
        setNextStatement() {},
        getField: () => null,
        isInsertionMarker: () => false,
        appendValueInput(name) {
            this.inputList.push(makeInput(name));
            return this.inputList[this.inputList.length - 1];
        },
        appendDummyInput() {
            return this.appendValueInput(null);
        },
        ...defineDynamicBlock(ScratchBlocks, categoryInfo, {}, type),
    };
    block.init();
    return block;
};

const load = (block, blockInfo) => {
    const mutation = document.createElement('mutation');
    mutation.setAttribute('blockinfo', JSON.stringify(blockInfo));
    block.domToMutation(mutation);
};

// The words of the block, without its inputs and menus
const wordsOf = (block) =>
    block.inputList
        .flatMap((input) => input.fields)
        .filter((field) => typeof field === 'string')
        .map((word) => word.trim());

const setCategory = (categoryInfo, locale) => {
    formatMessage.setup({ locale, translations: { [locale]: {} }, missingTranslation: 'ignore' });
    const info = new SmalrubyRubyBlocks({}).getInfo();
    categoryInfo.id = info.id;
    categoryInfo.name = info.name;
    categoryInfo.blocks = info.blocks.map((one) => ({ info: one, json: { type: `${info.id}_${one.opcode}` } }));
    return categoryInfo;
};

const paletteInfo = (categoryInfo, type) => categoryInfo.blocks.find((one) => one.json.type === type).info;

const BLOCKS = [
    ['smalrubyRuby_stringMethod', stringMethodArgs, stringMethodMenuItems],
    ['smalrubyRuby_arrayMethod', arrayMethodArgs, arrayMethodMenuItems],
    ['smalrubyRuby_hashMethod', hashMethodArgs, hashMethodMenuItems],
];
const NAMES = {
    en: ['String', 'Array', 'Hash'],
    ja: ['文字列', '配列', 'ハッシュ'],
    'ja-Hira': ['もじれつ', 'はいれつ', 'はっしゅ'],
};

describe('The name of the String, Array and Hash blocks (issue #5359)', () => {
    const original = { ...formatMessage.setup() };
    afterAll(() => formatMessage.setup(original));

    describe.each(Object.keys(NAMES))('in %s', (locale) => {
        test.each(BLOCKS)('%s has the name of the palette for every method of the Ruby', (type, args, menuItems) => {
            const name = NAMES[locale][BLOCKS.findIndex((one) => one[0] === type)];
            const categoryInfo = setCategory({}, locale);

            const inPalette = makeBlock(categoryInfo, type);
            load(inPalette, paletteInfo(categoryInfo, type));
            expect(wordsOf(inPalette)[0]).toBe(name);

            for (const method of Object.keys(args)) {
                const { blockInfo } = buildMutation(method, null, args, menuItems);
                const block = makeBlock(categoryInfo, type);
                load(block, blockInfo);
                const rest = blockInfo.text
                    .split(/\[.+?\]/)
                    .slice(1)
                    .map((word) => word.trim())
                    .filter((word) => word !== '');
                expect(wordsOf(block)).toEqual([name, ...rest]);
                // What is saved does not change
                expect(JSON.parse(block.blockInfoText)).toEqual(blockInfo);
            }
        });
    });

    test('a block that was saved in one language has the name of the language now', () => {
        const type = 'smalrubyRuby_stringMethod';
        const categoryInfo = setCategory({}, 'ja');
        const saved = paletteInfo(categoryInfo, type);
        const block = makeBlock(categoryInfo, type);

        setCategory(categoryInfo, 'en');
        load(block, saved);
        expect(wordsOf(block)).toEqual(['String', '.']);
        setCategory(categoryInfo, 'ja-Hira');
        load(block, saved);
        expect(wordsOf(block)).toEqual(['もじれつ', '.']);
    });
});
