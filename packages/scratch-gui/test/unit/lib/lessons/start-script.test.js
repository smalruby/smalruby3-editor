/**
 * 始めの画面に写すスクリプト（startScript）を探し、スクリプトエリアのどこに頭を置くかを決める純粋関数（#4898）。
 */
import { findChallenge, findCourse } from '../../../../src/lib/lessons/courses';
import {
    findStartScriptId,
    isStartScriptShown,
    startScriptPositions,
} from '../../../../src/lib/lessons/start-script';

const target = (blocks, scripts) => ({
    blocks: { getBlock: (id) => blocks[id], getScripts: () => scripts },
});
const definition = (id, proccode) => ({
    [id]: { id, opcode: 'procedures_definition', fields: {}, inputs: { custom_block: { block: `${id}-p` } } },
    [`${id}-p`]: { id: `${id}-p`, opcode: 'procedures_prototype', mutation: { proccode } },
});
const key = (id, value) => ({
    [id]: { id, opcode: 'event_whenkeypressed', fields: { KEY_OPTION: { value } }, inputs: {} },
});
const sprite = target(
    {
        ...definition('learn', '学習する'),
        ...definition('make', '文をつくる %s'),
        flag: { id: 'flag', opcode: 'event_whenflagclicked', fields: {}, inputs: {} },
        click: { id: 'click', opcode: 'event_whenthisspriteclicked', fields: {}, inputs: {} },
        ...key('a', 'a'),
        ...key('t', 't'),
    },
    ['learn', 'make', 'flag', 'click', 'a', 't'],
);

describe('findStartScriptId', () => {
    test('finds a script by its hat', () => {
        expect(findStartScriptId(sprite, { hat: 'event_whenthisspriteclicked' })).toBe('click');
    });

    test('finds the script of the key, not the first key script', () => {
        expect(findStartScriptId(sprite, { hat: 'event_whenkeypressed', key: 't' })).toBe('t');
    });

    test('finds a definition by any of its names (without the arguments)', () => {
        expect(findStartScriptId(sprite, { procedure: ['learn', '学習する'] })).toBe('learn');
        expect(findStartScriptId(sprite, { procedure: ['文をつくる'] })).toBe('make');
    });

    test('is null when there is no such script, no mark or no sprite', () => {
        expect(findStartScriptId(sprite, { hat: 'event_whenkeypressed', key: 'c' })).toBeNull();
        expect(findStartScriptId(sprite, { procedure: ['文字をえらぶ'] })).toBeNull();
        expect(findStartScriptId(sprite, null)).toBeNull();
        expect(findStartScriptId(null, { hat: 'event_whenflagclicked' })).toBeNull();
    });
});

describe('startScriptPositions', () => {
    const area = { left: 313, top: 117, right: 923, bottom: 801 };
    const head = { width: 162, height: 49 };

    test('puts the head at the top left of the code area when no balloon is over it', () => {
        expect(startScriptPositions({ area, head })).toEqual([{ left: 337, top: 129 }]);
    });

    test('puts the head to the right of the balloon, or under it when the scroll does not reach there', () => {
        const balloon = { left: 325, top: 250, right: 677, bottom: 669 };
        expect(startScriptPositions({ area, head, balloon })).toEqual([
            { left: 689, top: 129 },
            { left: 337, top: 681 },
        ]);
    });

    test('goes under the edge of the balloon by 40px at most to fit a wide head', () => {
        const balloon = { left: 325, top: 250, right: 677, bottom: 669 };
        const [p] = startScriptPositions({ area, head: { width: 270, height: 49 }, balloon });
        expect(p.left).toBe(923 - 270);
        expect(677 - p.left).toBeLessThanOrEqual(40);
    });

    test('without room beside the balloon, tries the top left and then under the balloon (1024x768)', () => {
        const narrow = { ...area, right: 647, bottom: 769 };
        const balloon = { left: 325, top: 234, right: 677, bottom: 653 };
        expect(startScriptPositions({ area: narrow, head, balloon })).toEqual([
            { left: 337, top: 129 },
            { left: 337, top: 665 },
        ]);
        // 吹き出しの下に頭が入らないときは、左上だけ
        expect(startScriptPositions({ area: narrow, head, balloon: { ...balloon, bottom: 740 } })).toEqual([
            { left: 337, top: 129 },
        ]);
    });

    test('ignores a balloon that is not over the code area', () => {
        const balloon = { left: 930, top: 129, right: 1282, bottom: 483 };
        expect(startScriptPositions({ area, head, balloon })).toEqual([{ left: 337, top: 129 }]);
        const beforeArea = { left: 8, top: 129, right: 330, bottom: 483 };
        expect(startScriptPositions({ area, head, balloon: beforeArea })).toEqual([{ left: 337, top: 129 }]);
    });
});

describe('isStartScriptShown', () => {
    const area = { left: 313, top: 117, right: 923, bottom: 801 };
    const balloon = { left: 325, top: 250, right: 677, bottom: 669 };
    const headAt = (left, top) => ({ left, top, right: left + 162, bottom: top + 49 });

    test.each([
        ['at the top left, above the balloon', headAt(337, 141), true],
        ['behind the balloon', headAt(337, 346), false],
        ['under the edge of the balloon by 40px', headAt(637, 346), true],
        ['under the edge of the balloon by 41px', headAt(636, 346), false],
        ['below the balloon', headAt(337, 681), true],
        ['above the code area', headAt(337, -348), false],
        ['below the code area', headAt(337, 1192), false],
        ['under the palette', headAt(227, 141), false],
    ])('%s', (_, head, shown) => {
        expect(isStartScriptShown({ area, head, balloon })).toBe(shown);
    });
});

describe('the challenges with a startScript', () => {
    const marks = () =>
        findCourse('kotoba-yosou-ai')
            .lessons.flatMap((l) => l.challenges)
            .filter((c) => c.startScript)
            .map((c) => {
                const { hat, key: k, procedure } = c.startScript;
                return [c.id, procedure ? procedure[0] : [hat, k].filter(Boolean).join(' ')];
            });

    test('are the ones whose first hint is about a script that is already there', () => {
        expect(marks()).toEqual([
            ['lm-l1-random', 'event_whenthisspriteclicked'],
            ['lm-l2-letters', 'event_whenthisspriteclicked'],
            ['lm-l2-pairs', '学習する'],
            ['lm-l2-learn', '学習する'],
            ['lm-l3-collect', 'こうほを集める'],
            ['lm-l3-pick', 'event_whenkeypressed c'],
            ['lm-l3-make', '文をつくる'],
            ['lm-l4-two', '文脈を作る'],
            ['lm-l4-span', '文脈を作る'],
            ['lm-l4-continue', 'event_whenthisspriteclicked'],
            ['lm-l5-measure', 'event_whenkeypressed t'],
            ['lm-l5-reply', 'event_whenkeypressed b'],
        ]);
    });

    test('a challenge of another course has no mark', () => {
        expect(findChallenge('blocks-l1-click-say').challenge.startScript).toBeNull();
    });
});
