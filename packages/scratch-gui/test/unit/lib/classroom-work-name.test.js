/* eslint-env jest */
/**
 * 提出する作品の名前と「自分で書いた」印を決める関数（EPIC #5545 の A2〜A4）。
 */
import { rejoinedWorkName, workNameOf } from '../../../src/lib/classroom-work-name.js';
import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

const messagesByLocale = { en, ja, 'ja-Hira': jaHira, fr: {} };
const nameOf = (written, over = {}) =>
    workNameOf({
        written,
        assignmentName: '05 チャット',
        defaultName: 'Smalruby Project',
        messagesByLocale,
        ...over,
    });
const ASSIGNMENT = { name: '05 チャット', written: false };

describe('workNameOf', () => {
    test('自分で書いた名前は、前後の空白を取って、そのまま使う', () => {
        expect(nameOf(' だまされたくない人のためのチャット ')).toEqual({
            name: 'だまされたくない人のためのチャット',
            written: true,
        });
    });

    test.each([
        ['書いていない（開いたファイルの名前など）', null],
        ['空', ''],
        ['空白だけ', ' 　\t'],
        ['その提出の課題名', '05 チャット'],
        ['前後に空白のある課題名', ' 05 チャット '],
        ['英語の既定の題名', 'Smalruby Project'],
        ['日本語の既定の題名', ja['gui.smalruby3.gui.defaultProjectTitle']],
        ['ひらがなの既定の題名', jaHira['gui.smalruby3.gui.defaultProjectTitle']],
    ])('「書いていない」とみなして課題名にする: %s', (_label, written) => {
        expect(nameOf(written)).toEqual(ASSIGNMENT);
    });

    test('前後に空白のある課題名とも見くらべる', () => {
        expect(nameOf('チャット', { assignmentName: ' チャット ' })).toEqual({ name: 'チャット', written: false });
    });

    test('100 字まで。絵文字を途中で切らない', () => {
        expect(nameOf('あ'.repeat(101)).name).toBe('あ'.repeat(100));
        expect(nameOf(`${'あ'.repeat(99)}😀`).name).toBe('あ'.repeat(99));
        expect(nameOf(null, { assignmentName: 'い'.repeat(120) }).name).toBe('い'.repeat(100));
    });

    test('課題名の無い課題では、既定の題名を送る（サーバーは空の名前を受け取らない）', () => {
        expect(nameOf(null, { assignmentName: null })).toEqual({ name: 'Smalruby Project', written: false });
        expect(nameOf('ねこの絵本', { assignmentName: null })).toEqual({ name: 'ねこの絵本', written: true });
    });
});

describe('rejoinedWorkName', () => {
    const kept = { name: 'ねこの絵本', seat: { classroomId: 'c1', seatNumber: 3 } };

    test('提出の途中で席を失い、同じ課題の同じ席に戻ったときだけ残す', () => {
        expect(rejoinedWorkName(kept, { classroomId: 'c1', seatNumber: 3 })).toBe('ねこの絵本');
        expect(rejoinedWorkName(kept, { classroomId: 'c1', seatNumber: 4 })).toBeNull();
        expect(rejoinedWorkName(kept, { classroomId: 'c2', seatNumber: 3 })).toBeNull();
    });

    test('席を失っていないとき（参加する前に書いた名前）は残さない', () => {
        expect(rejoinedWorkName({ name: 'ねこの絵本', seat: null }, { classroomId: 'c1', seatNumber: 3 })).toBeNull();
        expect(rejoinedWorkName(null, { classroomId: 'c1', seatNumber: 3 })).toBeNull();
    });
});
