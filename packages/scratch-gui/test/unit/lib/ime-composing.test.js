/* eslint-env jest */
import isImeComposing from '../../../src/lib/ime-composing.js';

describe('isImeComposing', () => {
    test('a DOM event during a conversion', () => {
        expect(isImeComposing({ key: 'Escape', isComposing: true, keyCode: 27 })).toBe(true);
    });

    test('a React event reads the native event', () => {
        expect(isImeComposing({ key: 'Enter', keyCode: 13, nativeEvent: { isComposing: true } })).toBe(true);
    });

    test('keyCode 229 for browsers without isComposing', () => {
        expect(isImeComposing({ key: 'Escape', keyCode: 229 })).toBe(true);
    });

    test('a plain key', () => {
        expect(isImeComposing({ key: 'Escape', keyCode: 27, nativeEvent: { isComposing: false } })).toBe(false);
        expect(isImeComposing(null)).toBe(false);
    });
});
