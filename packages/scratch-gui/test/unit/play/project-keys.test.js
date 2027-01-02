import { keyPadOf, usedKeysOf } from '../../../src/play/project-keys.js';

const field = (name, value) => ({ fields: { [name]: [value, null] }, inputs: {} });
const hat = (key) => ({ opcode: 'event_whenkeypressed', ...field('KEY_OPTION', key) });
const flag = { opcode: 'event_whenflagclicked', fields: {}, inputs: {} };
const project = (...targets) => ({ targets: targets.map((blocks) => ({ blocks: { flag, ...blocks } })) });
const pressed = (input, parent = 'flag') => ({
    opcode: 'sensing_keypressed',
    parent,
    fields: {},
    inputs: { KEY_OPTION: input },
});

describe('usedKeysOf', () => {
    test('finds the keys of every sprite and the stage, once each', () => {
        const work = project(
            { a: hat('space') },
            { a: pressed([1, 'b']), b: { opcode: 'sensing_keyoptions', ...field('KEY_OPTION', 'left arrow') } },
            { a: hat('a'), b: hat('space'), c: hat('5'), d: hat('enter') },
        );
        expect(usedKeysOf(work)).toEqual({ keys: ['space', 'left arrow', 'A', '5', 'enter'], unknown: false });
    });

    test('reads a key typed in the block as the VM does (the first letter)', () => {
        const work = project({
            a: pressed([1, [10, 'up arrow']]),
            b: pressed([1, [10, 'xyz']]),
            c: pressed([1, [10, ' ']]),
        });
        expect(usedKeysOf(work).keys).toEqual(['up arrow', 'X', 'space']);
    });

    test('does not know the key given by a variable or another block', () => {
        const shadow = { opcode: 'sensing_keyoptions', ...field('KEY_OPTION', 'space') };
        expect(usedKeysOf(project({ a: pressed([3, [12, 'key', 'id'], 's']), s: shadow }))).toEqual({
            keys: [],
            unknown: true,
        });
        const join = { opcode: 'operator_join', fields: {}, inputs: {} };
        expect(usedKeysOf(project({ a: pressed([3, 'j', 's']), j: join, s: shadow })).unknown).toBe(true);
    });

    test('gives the space key to a work that takes any key only', () => {
        expect(usedKeysOf(project({ a: hat('any') })).keys).toEqual(['space']);
        expect(usedKeysOf(project({ a: hat('any'), b: hat('w') })).keys).toEqual(['W']);
    });

    test('leaves out the blocks that are not under a hat, as they never run', () => {
        const work = project({
            a: pressed([1, [10, 'x']], null),
            b: { opcode: 'control_if', parent: null },
            c: pressed([3, [12, 'key', 'id']], 'b'),
            d: pressed([1, [10, 'y']], 'e'),
            e: { opcode: 'control_if', parent: 'f' },
            f: { opcode: 'control_start_as_clone', parent: null },
            // 拡張機能のブロックは、「〜とき」かどうかが分からないので、動くとみなす
            g: { opcode: 'meshV2_whenConnected', parent: null },
            h: pressed([1, [10, 'z']], 'g'),
        });
        expect(usedKeysOf(work)).toEqual({ keys: ['Y', 'Z'], unknown: false });
    });

    test('finds the keys of makey makey', () => {
        const work = project({
            a: { opcode: 'makeymakey_whenMakeyKeyPressed', fields: {}, inputs: { KEY: [1, 'b'] } },
            b: { opcode: 'makeymakey_menu_KEY', ...field('KEY', 'w') },
            c: { opcode: 'makeymakey_whenCodePressed', fields: {}, inputs: { SEQUENCE: [1, 'd'] } },
            d: { opcode: 'makeymakey_menu_SEQUENCE', ...field('SEQUENCE', 'LEFT UP RIGHT') },
        });
        expect(usedKeysOf(work).keys).toEqual(['W', 'left arrow', 'up arrow', 'right arrow']);
    });

    test('finds no key in a work without keys, with variables at the top level', () => {
        expect(usedKeysOf(project({ a: [12, 'x', 'id', 0, 0], b: { opcode: 'motion_ifonedgebounce' } }))).toEqual({
            keys: [],
            unknown: false,
        });
    });
});

describe('keyPadOf', () => {
    test('puts the arrows on the left and the others on the right', () => {
        expect(keyPadOf({ keys: ['space', 'left arrow', 'A', 'enter'], unknown: false })).toEqual({
            arrows: ['left arrow'],
            left: [],
            right: ['space', 'enter', 'A'],
            keyboard: false,
        });
    });

    test('gives the arrows, the space and the keyboard when the keys are unknown', () => {
        expect(keyPadOf({ keys: [], unknown: true })).toEqual({
            arrows: ['up arrow', 'left arrow', 'right arrow', 'down arrow'],
            left: [],
            right: ['space'],
            keyboard: true,
        });
    });

    test('uses the left too when the right is full and there are no arrows', () => {
        const letters = [...'ABCDEFGHIJKL'];
        const pad = keyPadOf({ keys: letters, unknown: false });
        expect(pad.keyboard).toBe(false);
        expect([...pad.left, ...pad.right].sort()).toEqual(letters);
        expect(pad.right).toHaveLength(10);
    });

    test('keeps the left free for the mesh, and gives the keyboard instead', () => {
        const letters = [...'ABCDEFGHIJKL'];
        const pad = keyPadOf({ keys: letters, unknown: false }, { keepsLeft: true });
        expect(pad).toEqual({ arrows: [], left: [], right: [], keyboard: true });
        const few = { keys: ['A', 'left arrow'], unknown: false };
        expect(keyPadOf(few, { keepsLeft: true })).toEqual(keyPadOf(few));
    });

    test('gives the keyboard when the letters do not fit', () => {
        const pad = keyPadOf({ keys: ['up arrow', 'space', ...'ABCDEFGHI'], unknown: false });
        expect(pad).toEqual({ arrows: ['up arrow'], left: [], right: ['space'], keyboard: true });
    });

    test('keeps the keys that the keyboard does not have', () => {
        const pad = keyPadOf({ keys: ['up arrow', 'あ', ...'ABCDEFGHIJKL'], unknown: false });
        expect(pad).toMatchObject({ right: ['あ'], keyboard: true });
    });

    test('shows nothing for a work without keys', () => {
        expect(keyPadOf({ keys: [], unknown: false })).toEqual({ arrows: [], left: [], right: [], keyboard: false });
    });
});
