/* eslint-env jest */
import { readinessOfferPlace } from '../../../../src/lib/lessons/readiness-placement';

// 「先にじゅんびチェックをする？」を置く場所（#4946）
const RAIL = 56;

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
