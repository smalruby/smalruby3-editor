import {
    paletteCategoryToKeep,
    paletteScrollYOf,
    paletteSnapshotOf,
    scrollsToAddedExtension,
} from '../../../../src/lib/dncl/dncl-palette-restore';

describe('the category the place of the palette is kept against (Issue #4501)', () => {
    test('is the selected category', () => {
        expect(paletteCategoryToKeep({ selectedName: '見た目', firstName: '動き' })).toBe('見た目');
    });

    test('is the first category when none is selected yet (just opened, reloaded or the display reset)', () => {
        expect(paletteCategoryToKeep({ selectedName: null, firstName: '動き' })).toBe('動き');
    });

    test('is none when the palette has no category', () => {
        expect(paletteCategoryToKeep({ selectedName: null, firstName: null })).toBeNull();
    });
});

describe('scrolling the palette to an added extension (Issue #4501)', () => {
    test('the console the Japanese mode adds by itself does not move the palette', () => {
        expect(scrollsToAddedExtension({ extensionId: 'smalrubyConsole', dnclMode: true })).toBe(false);
    });

    test('the console chosen in the usual mode scrolls to it', () => {
        expect(scrollsToAddedExtension({ extensionId: 'smalrubyConsole', dnclMode: false })).toBe(true);
    });

    test('another extension scrolls to it, in the Japanese mode too', () => {
        expect(scrollsToAddedExtension({ extensionId: 'koshien', dnclMode: true })).toBe(true);
        expect(scrollsToAddedExtension({ extensionId: 'pen', dnclMode: false })).toBe(true);
    });
});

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
