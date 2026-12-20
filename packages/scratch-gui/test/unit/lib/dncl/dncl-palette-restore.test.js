import { paletteScrollYOf, paletteSnapshotOf } from '../../../../src/lib/dncl/dncl-palette-restore';

describe('the palette of before the Japanese tab', () => {
    test('keeps the category and how far into it the palette was scrolled', () => {
        expect(paletteSnapshotOf({ categoryName: 'Looks', categoryTop: 100, viewTop: 260, scale: 2 })).toEqual({
            categoryName: 'Looks',
            offsetWithinCategory: 60,
        });
    });

    test('with no category selected there is nothing to keep', () => {
        expect(paletteSnapshotOf({ categoryName: null, categoryTop: 0, viewTop: 10, scale: 1 })).toBeNull();
    });

    test('scrolls back to the same place in the category, where the category is now', () => {
        const snapshot = { categoryName: 'Looks', offsetWithinCategory: 60 };
        expect(paletteScrollYOf(snapshot, { categoryTop: 120, scale: 2 })).toBe(300);
    });

    test('a category that is gone is not scrolled to', () => {
        const snapshot = { categoryName: 'Looks', offsetWithinCategory: 60 };
        expect(paletteScrollYOf(snapshot, { categoryTop: null, scale: 2 })).toBeNull();
        expect(paletteScrollYOf(null, { categoryTop: 10, scale: 1 })).toBeNull();
    });
});
