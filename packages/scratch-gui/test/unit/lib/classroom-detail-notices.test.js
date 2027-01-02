/* eslint-env jest */
import { countFittingNotices } from '../../../src/lib/classroom-detail-notices.js';

describe('countFittingNotices — 課題の画面の下の 1 段に入る知らせの数 (#6320)', () => {
    const fit = (widths, available) => countFittingNotices({ widths, available, gap: 10, moreWidth: 90 });

    test('全部入れば、全部出す（「ほか N 件」の場所は要らない）', () => {
        expect(fit([300, 200, 100], 620)).toBe(3);
    });

    test('1px でも足りなければ、「ほか N 件」の場所を取って、入る所まで出す', () => {
        expect(fit([300, 200, 100], 619)).toBe(2);
        expect(fit([300, 200, 100], 609)).toBe(1);
    });

    test('1 つめが入らなくても、1 つめは出す（文は「…」で切れる）', () => {
        expect(fit([900, 200], 400)).toBe(1);
    });

    test('順番を飛ばして、後ろの短いものを先に出さない', () => {
        expect(fit([300, 900, 50], 600)).toBe(1);
    });

    test('幅がまだ分からない（描かれていない）ときと、0 件', () => {
        expect(fit([0, 0, 0], 0)).toBe(3);
        expect(fit([], 500)).toBe(0);
    });
});
