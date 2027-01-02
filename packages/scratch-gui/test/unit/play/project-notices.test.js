import { EXTENSION_CHUNKS } from '../../../src/play/extension-chunks.js';
import { noticesOf } from '../../../src/play/project-notices.js';

const work = (...opcodes) => ({
    targets: [{ blocks: Object.fromEntries(opcodes.map((opcode, i) => [i, { opcode, fields: {} }])) }],
});

describe('noticesOf', () => {
    const WORKING = [
        'pen',
        'music',
        'text2speech',
        'translate',
        'makeymakey',
        'meshV2',
        'smalrubyRuby',
        'smalrubyConsole',
    ];

    // 拡張機能を足した人が、スマホで動くかを決め忘れないように、全部を見る
    test.each(Object.keys(EXTENSION_CHUNKS))('knows whether %s works on a phone', (id) => {
        const expected = WORKING.includes(id) ? [] : ['unsupported'];
        expect(noticesOf(work(`${id}_x`))).toEqual(expected);
    });

    test('tells only what does not work for a work with the mesh and the camera', () => {
        expect(noticesOf(work('mesh_x', 'videoSensing_x'))).toEqual(['unsupported']);
    });

    test('tells that the microphone does not work', () => {
        expect(noticesOf(work('sensing_loudness'))).toEqual(['unsupported']);
        expect(noticesOf(work('sensing_loud'))).toEqual(['unsupported']);
        const greaterThan = (menu) => ({
            targets: [
                { blocks: { a: { opcode: 'event_whengreaterthan', fields: { WHENGREATERTHANMENU: [menu, null] } } } },
            ],
        });
        expect(noticesOf(greaterThan('LOUDNESS'))).toEqual(['unsupported']);
        expect(noticesOf(greaterThan('TIMER'))).toEqual([]);
        expect(noticesOf({ targets: [], monitors: [{ opcode: 'sensing_loudness', visible: true }] })).toEqual([
            'unsupported',
        ]);
    });

    test('tells nothing for a usual work', () => {
        expect(noticesOf(work('motion_movesteps', 'sensing_askandwait'))).toEqual([]);
    });
});
