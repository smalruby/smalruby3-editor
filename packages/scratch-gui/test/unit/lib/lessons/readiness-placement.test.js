/* eslint-env jest */
import { readinessCheckPlace, readinessOfferPlace } from '../../../../src/lib/lessons/readiness-placement';

// じゅんびチェックの問いの札と「先にじゅんびチェックをする？」を置く場所（#4946）
const RAIL = 56;

// 札は left を真ん中にして描く（translateX(-50%)）
const edges = ({ left, width }) => ({ left: left - width / 2, right: left + width / 2 });

describe('readinessCheckPlace', () => {
    // スマホのコードエリアは、パレットの右から画面の外まで続く
    test.each([
        [320, 568],
        [375, 667],
        [414, 896],
        [568, 320],
        [667, 375],
        [844, 390],
    ])('keeps the panel between the side rail and the right edge (%dx%d)', (width, height) => {
        const place = readinessCheckPlace({
            codeArea: { left: 306, top: 88, right: 306 + width, bottom: height },
            viewport: { left: RAIL, top: 80, width, height },
        });
        const { left, right } = edges(place);
        expect(left).toBeGreaterThanOrEqual(RAIL + 8);
        expect(right).toBeLessThanOrEqual(width - 8);
        expect(place.top).toBe(100);
        expect(place.maxHeight).toBe(height - 88 - 24);
    });

    test('stays in the center of the code area when it fits there', () => {
        const place = readinessCheckPlace({
            codeArea: { left: 100, top: 88, right: 900, bottom: 390 },
            viewport: { left: RAIL, top: 80, width: 932, height: 430 },
        });
        expect(place).toEqual({ left: 500, width: 576, top: 100, maxHeight: 278 });
    });

    test('without the code area it still stays right of the rail', () => {
        const place = readinessCheckPlace({
            codeArea: null,
            viewport: { left: RAIL, top: 80, width: 375, height: 667 },
        });
        expect(place).toEqual({ left: 215.5, width: 303 });
    });

    test('does not move without the side rail', () => {
        const viewport = { left: 0, top: 80, width: 1300, height: 600 };
        expect(readinessCheckPlace({ codeArea: { left: 310, top: 92, right: 810, bottom: 550 }, viewport })).toEqual({
            left: 560,
            top: 104,
            maxHeight: 434,
        });
        expect(readinessCheckPlace({ codeArea: null, viewport })).toBeNull();
    });
});

describe('readinessOfferPlace', () => {
    test('is right of the side rail, just below the lesson task bar, and ends above the bottom of the screen', () => {
        const below = { top: 48, transform: 'translateX(-50%)' };
        expect(readinessOfferPlace({ left: RAIL, top: 40, width: 320, height: 568 })).toEqual({
            left: 188,
            width: 248,
            maxHeight: 512,
            ...below,
        });
        expect(readinessOfferPlace({ left: RAIL, top: 40, width: 844, height: 390 })).toEqual({
            left: 450,
            width: 416,
            maxHeight: 334,
            ...below,
        });
    });

    test('does not move without the side rail', () => {
        expect(readinessOfferPlace({ left: 0, top: 80, width: 1300, height: 600 })).toBeNull();
    });
});
