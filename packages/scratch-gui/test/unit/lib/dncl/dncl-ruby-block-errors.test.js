// Issue #5078: Ruby that cannot be made into blocks keeps the Japanese tab from opening. The reason the
// converter gives (the words of the Code tab) is told on the line of the student's Ruby, instead of
// "not supported in the Japanese tab", which names nothing to fix.
import { createIntl } from 'react-intl';
import { firstErrorText, rubyTabBlockErrors } from '../../../../src/lib/dncl/dncl-ruby-block-errors';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';
import jaMessages from '../../../../src/locales/ja';
import { makeConverter, makeSpriteTarget } from '../../helpers/ruby-roundtrip-helper';

const FALLBACK = '決まった文';
const scopeWords = (name) =>
    `「${name}」、変数のスコープは変更できません。\n変数をいったん削除してから、正しいスコープで作り直してください。`;

const intl = createIntl({ locale: 'ja', messages: jaMessages, onError: () => {} });

beforeAll(() => loadPrism());

/**
 * The check of the Ruby tab on opening the Japanese tab: Ruby → Japanese → Ruby → blocks.
 * @param {object} project - The project (`target`, `runtime`).
 * @param {string} ruby - The Ruby in the editor.
 * @returns {Promise<Array<object>>} The errors shown on the Ruby ([] when the Japanese tab opens).
 */
const openJapaneseTab = async ({ target, runtime }, ruby) => {
    const convert = async (code) => {
        const converter = makeConverter(target, runtime, { version: '2' });
        converter.setTranslatorFunction(intl.formatMessage);
        const result = await converter.targetCodeToBlocks(target, code);
        return { result, errors: converter.errors };
    };
    const japanese = rubyToDncl(ruby, target);
    expect(japanese.errors).toEqual([]);
    const back = dnclToRuby(japanese.dncl);
    expect(back.errors || []).toEqual([]);
    const { result, errors } = await convert(back.ruby);
    if (result) return [];
    return rubyTabBlockErrors({ ruby, backErrors: errors, convert, fallback: FALLBACK });
};

describe('Ruby with a variable that is already on the stage', () => {
    test.each([
        ['a variable', '', '@点 = 1', 2, '@点'],
        ['a list', 'list', '@点 = [1]', 2, '@点'],
        [
            'a list of koshien',
            'list',
            'koshien.calc_route(result: @最短経路)\nkoshien.move_to(@最短経路[1])',
            2,
            '@最短経路',
        ],
    ])('%s: the scope is told on its line, until it is deleted', async (_name, type, code, row, name) => {
        const project = makeSpriteTarget();
        project.stage.createVariable('v1', name.slice(1), type);
        const ruby = `# メモ\n@a = 1\n${code}\n`;

        const errors = await openJapaneseTab(project, ruby);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ row, text: scopeWords(name) });

        delete project.stage.variables.v1;
        expect(await openJapaneseTab(project, ruby)).toEqual([]);
    });
});

describe('rubyTabBlockErrors', () => {
    const backErrors = [{ row: 5, column: 0, type: 'error', text: '戻した Ruby の理由' }];

    test('the errors of the Ruby in the editor come first: their lines are the ones the student sees', async () => {
        const own = [{ row: 2, column: 4, type: 'error', text: '理由', source: '@点' }];
        const convert = jest.fn(() => Promise.resolve({ result: false, errors: own }));
        expect(await rubyTabBlockErrors({ ruby: 'R', backErrors, convert, fallback: FALLBACK })).toEqual(own);
        expect(convert).toHaveBeenCalledWith('R');
    });

    test('when only the Ruby made from the Japanese has no blocks, its reason is told', async () => {
        const convert = () => Promise.resolve({ result: true, errors: [] });
        expect(await rubyTabBlockErrors({ ruby: 'R', backErrors, convert, fallback: FALLBACK })).toEqual(backErrors);
    });

    test('an error without words gets the fixed words', async () => {
        const convert = () => Promise.resolve({ result: false, errors: [{ row: 0, column: 0, text: '' }] });
        const errors = await rubyTabBlockErrors({ ruby: 'R', backErrors, convert, fallback: FALLBACK });
        expect(errors).toEqual([{ row: 0, column: 0, text: FALLBACK }]);
    });

    test('there is always an error to show', async () => {
        const convert = () => Promise.resolve({ result: false, errors: [] });
        const errors = await rubyTabBlockErrors({ ruby: 'R', backErrors: [], convert, fallback: FALLBACK });
        expect(errors).toEqual([{ row: 0, column: 0, type: 'error', text: FALLBACK }]);
    });
});

describe('firstErrorText (the row of the Code tab)', () => {
    test('the first words, or the fixed words when there are none', () => {
        expect(firstErrorText([{ text: '' }, { text: '理由' }, { text: '次' }], FALLBACK)).toBe('理由');
        expect(firstErrorText([], FALLBACK)).toBe(FALLBACK);
    });
});
