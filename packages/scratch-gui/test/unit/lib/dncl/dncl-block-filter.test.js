import { isDnclAllowedBlock, isDnclHiddenCategory } from '../../../../src/lib/dncl/dncl-block-filter';

describe('isDnclAllowedBlock', () => {
    test('rejects all event blocks (no DNCL equivalent)', () => {
        expect(isDnclAllowedBlock('event_whenflagclicked')).toBe(false);
        expect(isDnclAllowedBlock('event_whenkeypressed')).toBe(false);
    });

    test('allows the console blocks (表示する / 入力する, #1758)', () => {
        expect(isDnclAllowedBlock('smalrubyConsole_print')).toBe(true);
        expect(isDnclAllowedBlock('smalrubyConsole_input')).toBe(true);
    });

    test('allows all operator blocks via prefix', () => {
        expect(isDnclAllowedBlock('operator_add')).toBe(true);
        expect(isDnclAllowedBlock('operator_equals')).toBe(true);
        expect(isDnclAllowedBlock('operator_random')).toBe(true);
    });

    test('allows the loops, also control_forever (#4982), and control_if but not control_wait', () => {
        expect(isDnclAllowedBlock('control_if')).toBe(true);
        expect(isDnclAllowedBlock('control_if_else')).toBe(true);
        expect(isDnclAllowedBlock('control_repeat')).toBe(true);
        expect(isDnclAllowedBlock('control_repeat_until')).toBe(true);
        expect(isDnclAllowedBlock('control_forever')).toBe(true);
        expect(isDnclAllowedBlock('control_wait')).toBe(false);
        expect(isDnclAllowedBlock('control_wait_until')).toBe(false);
        expect(isDnclAllowedBlock('control_stop')).toBe(false);
    });

    test('rejects the looks blocks, also the say block (#2623)', () => {
        expect(isDnclAllowedBlock('looks_sayforsecs')).toBe(false);
        expect(isDnclAllowedBlock('looks_say')).toBe(false);
        expect(isDnclAllowedBlock('looks_show')).toBe(false);
    });

    test('rejects the sensing blocks, also ask and answer (#2623)', () => {
        expect(isDnclAllowedBlock('sensing_askandwait')).toBe(false);
        expect(isDnclAllowedBlock('sensing_answer')).toBe(false);
        expect(isDnclAllowedBlock('sensing_touchingobject')).toBe(false);
    });

    test('allows the data blocks the Japanese writes', () => {
        expect(isDnclAllowedBlock('data_setvariableto')).toBe(true);
        expect(isDnclAllowedBlock('data_addtolist')).toBe(true);
        expect(isDnclAllowedBlock('data_lengthoflist')).toBe(true);
    });

    test('rejects the data blocks the Japanese cannot write (#2629)', () => {
        [
            'data_showvariable',
            'data_hidevariable',
            'data_showlist',
            'data_hidelist',
            'data_deleteoflist',
            'data_deletealloflist',
            'data_insertatlist',
            'data_itemnumoflist',
        ].forEach((opcode) => expect(isDnclAllowedBlock(opcode)).toBe(false));
    });

    test('rejects all motion blocks', () => {
        expect(isDnclAllowedBlock('motion_movesteps')).toBe(false);
        expect(isDnclAllowedBlock('motion_turnright')).toBe(false);
    });

    test('rejects all sound blocks', () => {
        expect(isDnclAllowedBlock('sound_play')).toBe(false);
    });

    test('allows procedure blocks', () => {
        expect(isDnclAllowedBlock('procedures_definition')).toBe(true);
        expect(isDnclAllowedBlock('procedures_call')).toBe(true);
    });
});

describe('isDnclHiddenCategory', () => {
    test('hides motion category', () => {
        expect(isDnclHiddenCategory('motion')).toBe(true);
    });

    test('hides sound category', () => {
        expect(isDnclHiddenCategory('sound')).toBe(true);
    });

    test('hides events category', () => {
        expect(isDnclHiddenCategory('events')).toBe(true);
    });

    test('hides looks and sensing categories (#2623)', () => {
        expect(isDnclHiddenCategory('looks')).toBe(true);
        expect(isDnclHiddenCategory('sensing')).toBe(true);
    });

    test('does not hide control', () => {
        expect(isDnclHiddenCategory('control')).toBe(false);
    });

    test('does not hide operators', () => {
        expect(isDnclHiddenCategory('operators')).toBe(false);
    });
});
