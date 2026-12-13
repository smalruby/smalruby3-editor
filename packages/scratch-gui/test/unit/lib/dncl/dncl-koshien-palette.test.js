// === Smalruby: This file is Smalruby-specific (the koshien blocks in the Japanese palette, #2734) ===
//
// The palette of the Japanese mode has the koshien blocks when the project has the koshien
// extension (decision R6 of #2716): every block of the extension is written in the Japanese
// (docs/dncl/policy.md, "誤りの出ない作り").
import KoshienBlocks from '@smalruby/scratch-vm/src/extensions/koshien/index.js';
import { DNCL_EXTENSIONS, isDnclAllowedBlock } from '../../../../src/lib/dncl/dncl-block-filter';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import makeToolboxXML from '../../../../src/lib/make-toolbox-xml';
import { loadPrism } from '../../../../src/lib/prism-parser';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());

// The Japanese that makes each block of the koshien extension (below the connect line, which is
// the connect HAT `koshien_connectGame`).
const KOSHIEN_PALETTE = {
    koshien_connectGame: 'ターンを終了する()',
    koshien_getMapArea: 'マップ情報を取得する("0:0")',
    koshien_map: 'a = マップ情報("0:0")',
    koshien_moveTo: '移動する("0:0")',
    koshien_calcGoalRoute: 'R = ゴールまでの最短経路()',
    koshien_calcRoute: 'R = 最短経路("0:0", "1:1", E)',
    koshien_setItem: 'ダイナマイトを置く("0:0")',
    koshien_mapFrom: 'm = すべてのマップ情報()\na = 保存したマップ情報("0:0", m)',
    koshien_mapAll: 'm = すべてのマップ情報()',
    koshien_locateObjects: 'R = 範囲内の地形・アイテム("0:0", 5, "ABCD")',
    koshien_targetCoordinate: 'a = 自分の座標()',
    koshien_turnOver: 'ターンを終了する()',
    koshien_position: 'a = 座標(0, 0)',
    koshien_positionOf: 'a = X座標("0:0")',
    koshien_object: 'a = 地形・アイテム("壁")',
    koshien_setMessage: 'メッセージを出す("hello")',
};

const KOSHIEN_OPCODES = new KoshienBlocks({}).getInfo().blocks.map((block) => `koshien_${block.opcode}`);

/**
 * The opcodes of the blocks the Japanese lines make (below the connect line).
 * @param {string} japanese - The Japanese lines.
 * @returns {Promise<Array<string>>} The opcodes.
 */
const opcodesOf = async (japanese) => {
    const { ruby, errors } = dnclToRuby(`ゲームに接続する("player1")\n${japanese}`);
    expect(errors).toEqual([]);
    const { target, runtime } = makeSpriteTarget();
    setupRubyGenerator();
    await rubyToBlocksToRuby(makeConverter(target, runtime, { version: 2 }), target, ruby);
    return Object.values(target.blocks._blocks).map((block) => block.opcode);
};

/**
 * The categories of the toolbox of the Japanese mode, with the extension categories given.
 * @param {Array<string>} ids - The ids of the extensions of the project.
 * @returns {string} The XML of the toolbox.
 */
const toolboxWith = (ids) =>
    makeToolboxXML(
        false,
        false,
        'sprite',
        ids.map((id) => ({ id, xml: `<category id="${id}"><block type="${id}_x"/></category>` })),
        'costume1',
        'backdrop1',
        '',
        undefined,
        'operator_',
        true,
        true,
    );

describe('the koshien blocks in the palette of the Japanese mode (#2734)', () => {
    test('the toolbox has the koshien category when the project has the extension', () => {
        expect(DNCL_EXTENSIONS).toContain('koshien');
        expect(toolboxWith(['koshien'])).toContain('<category id="koshien">');
    });

    test('the toolbox has no koshien category without the extension', () => {
        expect(toolboxWith([])).not.toContain('<category id="koshien">');
    });

    test('the other extensions stay hidden', () => {
        const xml = toolboxWith(['koshien', 'pen', 'microbitMore']);
        expect(xml).toContain('<category id="koshien">');
        expect(xml).not.toContain('<category id="pen">');
        expect(xml).not.toContain('<category id="microbitMore">');
    });

    test('every block of the extension is in the table and is allowed', () => {
        expect([...KOSHIEN_OPCODES].sort()).toEqual(Object.keys(KOSHIEN_PALETTE).sort());
        KOSHIEN_OPCODES.forEach((opcode) => expect(isDnclAllowedBlock(opcode)).toBe(true));
    });

    test.each(Object.entries(KOSHIEN_PALETTE))('%s is written in the Japanese', async (opcode, japanese) => {
        expect(await opcodesOf(japanese)).toContain(opcode);
    });
});
