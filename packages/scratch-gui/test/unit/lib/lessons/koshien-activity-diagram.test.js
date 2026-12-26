/**
 * 甲子園のコース（ブロック・Ruby）のアクティビティ図で、拡張機能のブロックを opcode でなく、パレットに出ている
 * 表示名（いまの言語）で書く（#3610）。文は VM が読みこんだ拡張機能の情報（`runtime._blockInfo`）から引く。
 */
import VM from '@smalruby/scratch-vm';
import { en, ja, jaHira } from '../../../../src/lib/lessons/activity-diagram/activity-diagram.locale';
import {
    challengeActivityDiagram,
    showsActivityDiagram,
} from '../../../../src/lib/lessons/activity-diagram/challenge-diagram';
import {
    extensionBlocksOf,
    extensionBlocksSignature,
} from '../../../../src/lib/lessons/activity-diagram/extension-blocks';
import { formatFromTable } from '../../../../src/lib/lessons/activity-diagram/labels';
import { courseLessons, findChallenge, findCourse } from '../../../../src/lib/lessons/courses';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

const LOCALES = [
    { locale: 'ja', format: formatFromTable(ja) },
    { locale: 'ja-Hira', format: formatFromTable(jaHira) },
    { locale: 'en', format: formatFromTable(en) },
];

const toBlocks = async (source) => {
    const converter = new RubyToBlocksConverter(null, { version: '2', validateAssets: false });
    const ok = await converter.targetCodeToBlocks(null, source.code);
    expect({ ok, errors: converter.errors }).toEqual({ ok: true, errors: [] });
    return converter.blocks;
};

const koshienChallenges = () =>
    ['koshien-ni-chousen', 'koshien-ni-chousen-ruby']
        .flatMap((id) => courseLessons(findCourse(id)))
        .flatMap((lesson) => lesson.challenges)
        .map((one) => one.challenge || one)
        .filter(showsActivityDiagram);

// 図の文（箱・開始・代わりの文）をまとめた文字列
const textsOf = (diagram) =>
    [
        ...diagram.layout.shapes.map((shape) => shape.label).filter((label) => typeof label === 'string'),
        diagram.layout.description,
    ].join('\n');

describe('the activity diagram of the koshien courses (#3610)', () => {
    let vm;
    // locale ごとに読みこみ直した拡張機能の情報
    const extensionBlocks = {};

    beforeAll(async () => {
        vm = new VM();
        await vm.extensionManager.loadExtensionURL('koshien');
        for (const { locale } of LOCALES) {
            await vm.setLocale(locale, {});
            extensionBlocks[locale] = {
                lookup: extensionBlocksOf(vm.runtime._blockInfo),
                signature: extensionBlocksSignature(vm.runtime._blockInfo),
            };
        }
    });

    afterAll(async () => {
        await vm.setLocale('en', {});
    });

    const diagramOf = (challenge, { locale, format }) =>
        challengeActivityDiagram(challenge, {
            locale,
            format,
            toBlocks,
            extensionBlock: extensionBlocks[locale].lookup,
        });

    test('the signature of the extension blocks changes with the locale', () => {
        expect(extensionBlocksSignature(null)).toBe('');
        expect(extensionBlocks.ja.signature).not.toBe('');
        expect(extensionBlocks.ja.signature).not.toBe(extensionBlocks.en.signature);
    });

    test('lesson 1-2 reads with the names on the palette, in ja / ja-Hira / en', async () => {
        const { challenge } = findChallenge('koshien-l1-walk');
        const expected = {
            ja: [
                'プレイヤー名を 「player1」 にして、ゲームサーバへ接続する',
                '座標 「4:2」 に移動する',
                'ターンを終了する',
            ],
            'ja-Hira': [
                'プレイヤーめいを 「player1」 にして、ゲームサーバへせつぞくする',
                'ざひょう 「4:2」 にいどうする',
                'ターンをしゅうりょうする',
            ],
            en: ['connect game server with the player name "player1"', 'move to "4:2"', 'turn over'],
        };
        for (const one of LOCALES) {
            const texts = textsOf(await diagramOf(challenge, one));
            expected[one.locale].forEach((text) => expect(texts).toContain(text));
            expect(texts).not.toMatch(/koshien_/);
        }
    });

    test('lesson 10 writes the value blocks of the extension with their names, too', async () => {
        const { challenge } = findChallenge('koshien-l10-alternate');
        const texts = textsOf(await diagramOf(challenge, LOCALES[0]));
        expect(texts).toContain('目指す座標をゴール の 座標にする');
        expect(texts).not.toMatch(/koshien_/);
    });

    test('no diagram of the 2 koshien courses has an opcode of the extension, in any locale', async () => {
        const challenges = koshienChallenges();
        expect(challenges.length).toBeGreaterThan(10);
        for (const one of LOCALES) {
            for (const challenge of challenges) {
                const diagram = await diagramOf(challenge, one);
                expect(diagram).not.toBeNull();
                expect({ id: challenge.id, locale: one.locale, texts: textsOf(diagram) }).toEqual({
                    id: challenge.id,
                    locale: one.locale,
                    texts: expect.not.stringMatching(/koshien_/),
                });
            }
        }
    });

    test('lesson 7 writes operator_mathop with the names on the palette (#3620)', async () => {
        const { challenge } = findChallenge('koshien-l7-nearest');
        const expected = { ja: 'の絶対値', 'ja-Hira': 'のぜったいち', en: 'abs of ' };
        for (const one of LOCALES) {
            const texts = textsOf(await diagramOf(challenge, one));
            expect(texts).toContain(expected[one.locale]);
            expect(texts).not.toMatch(/operator_/);
        }
    });

    test('lesson 3-2 writes operator_letter_of with the names on the palette (#3620)', async () => {
        const { challenge } = findChallenge('koshien-l3-split');
        const expected = { ja: /の1番目の文字/, 'ja-Hira': /の1ばんめのもじ/, en: /letter 1 of / };
        for (const one of LOCALES) {
            const texts = textsOf(await diagramOf(challenge, one));
            expect(texts).toMatch(expected[one.locale]);
            expect(texts).not.toMatch(/operator_/);
        }
    });

    // eslint-disable-next-line global-require
    const ScratchBlocks = require('scratch-blocks');

    test('no diagram of the 2 koshien courses has an opcode of a usual block, in any locale (#3620)', async () => {
        for (const one of LOCALES) {
            // GUI と同じく、対応していないブロックは scratch-blocks の Msg（opcode を大文字にした名前）で引く
            ScratchBlocks.ScratchMsgs.setLocale(one.locale);
            const msg = ScratchBlocks.Msg;
            const blockName = (opcode) => msg[opcode.toUpperCase()] || null;
            for (const challenge of koshienChallenges()) {
                const diagram = await challengeActivityDiagram(challenge, {
                    locale: one.locale,
                    format: one.format,
                    toBlocks,
                    blockName,
                    extensionBlock: extensionBlocks[one.locale].lookup,
                });
                expect({ id: challenge.id, locale: one.locale, texts: textsOf(diagram) }).toEqual({
                    id: challenge.id,
                    locale: one.locale,
                    texts: expect.not.stringMatching(/\b(operator|data|sensing|looks|motion|control|event)_[a-z]/),
                });
            }
        }
        ScratchBlocks.ScratchMsgs.setLocale('en');
    });

    test('Ruby lesson 3-2 writes split and to_i in one condition, in ja / ja-Hira / en (#4726)', async () => {
        const { challenge } = findChallenge('koshien-ruby-l3-split');
        const expected = {
            ja: [
                '[プレイヤー の x座標 = ゴール の 座標を「:」で分けた0番目を数にした値]',
                '[プレイヤー の y座標 = ゴール の 座標を「:」で分けた1番目を数にした値]',
            ],
            'ja-Hira': [
                '[プレイヤー の xざひょう = ゴール の ざひょうを「:」でわけた0ばんめをかずにしたあたい]',
                '[プレイヤー の yざひょう = ゴール の ざひょうを「:」でわけた1ばんめをかずにしたあたい]',
            ],
            en: [
                '[player of x = item 0 of goal of position split by ":" as a number]',
                '[player of y = item 1 of goal of position split by ":" as a number]',
            ],
        };
        for (const one of LOCALES) {
            const { model } = await diagramOf(challenge, one);
            const { body } = model.lanes[0].targets[0].scripts[0];
            // メソッドのブロックだけの行は出ない（くり返しの前にも、本体の終わりにも）
            expect(body.map((node) => node.kind)).toEqual(['loop', 'loop']);
            expect(body.map((node) => node.body.length)).toEqual([2, 2]);
            expect(body.map((node) => node.exitGuard)).toEqual(expected[one.locale]);
        }
    });

    test('no diagram of the 2 koshien courses has any opcode of its answer, in any locale (#4726)', async () => {
        for (const one of LOCALES) {
            ScratchBlocks.ScratchMsgs.setLocale(one.locale);
            const msg = ScratchBlocks.Msg;
            const found = [];
            for (const challenge of koshienChallenges()) {
                const opcodes = new Set();
                const diagram = await challengeActivityDiagram(challenge, {
                    locale: one.locale,
                    format: one.format,
                    toBlocks: async (source) => {
                        const blocks = await toBlocks(source);
                        Object.values(blocks).forEach((block) => opcodes.add(block.opcode));
                        return blocks;
                    },
                    blockName: (opcode) => msg[opcode.toUpperCase()] || null,
                    extensionBlock: extensionBlocks[one.locale].lookup,
                });
                const texts = textsOf(diagram);
                // 「text」のような 1 語の opcode は、ふつうの文にも出るので見ない
                [...opcodes]
                    .filter((opcode) => opcode.includes('_') && texts.includes(opcode))
                    .forEach((opcode) => found.push(`${challenge.id}: ${opcode}`));
            }
            expect({ locale: one.locale, found }).toEqual({ locale: one.locale, found: [] });
        }
        ScratchBlocks.ScratchMsgs.setLocale('en');
    });

    test('without the extension blocks, the diagram falls back to the opcode as before', async () => {
        const { challenge } = findChallenge('koshien-l1-walk');
        const diagram = await challengeActivityDiagram(challenge, {
            locale: 'ja',
            format: formatFromTable(ja),
            toBlocks,
        });
        expect(textsOf(diagram)).toMatch(/koshien_moveTo/);
    });
});
