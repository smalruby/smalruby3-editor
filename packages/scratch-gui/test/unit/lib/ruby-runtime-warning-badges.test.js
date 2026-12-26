/* eslint-env jest */
// The badge "⚠ count" put on a sprite on the stage and on its item in the sprite list (#2920).
import {
    badgeAnchorOf,
    badgePosition,
    badgeText,
    warningCountsOf,
} from '../../../src/lib/ruby-runtime-warning-badges';

describe('warningCountsOf', () => {
    test('adds the counts of the rows of each target', () => {
        const rows = [
            { key: 'a', targetId: 'cat', count: 3 },
            { key: 'b', targetId: 'stage', count: 1 },
            { key: 'c', targetId: 'cat', count: 12 },
        ];
        expect(warningCountsOf(rows)).toEqual({ cat: 15, stage: 1 });
    });

    test('gives no counts without rows', () => {
        expect(warningCountsOf(null)).toEqual({});
        expect(warningCountsOf([])).toEqual({});
    });

    test('leaves out a row not counted yet', () => {
        expect(warningCountsOf([{ key: 'a', targetId: 'cat', count: 0 }])).toEqual({});
    });
});

describe('badgeText', () => {
    test('shows the count', () => {
        expect(badgeText(1)).toBe('1');
        expect(badgeText(99)).toBe('99');
    });

    test('shows 99+ over 99', () => {
        expect(badgeText(100)).toBe('99+');
        expect(badgeText(12345)).toBe('99+');
    });
});

describe('badgePosition', () => {
    const stage = { nativeSize: [480, 360], stageWidth: 480, stageHeight: 360 };

    test('puts the badge on the top right corner of the sprite', () => {
        const bounds = { left: -20, right: 40, top: 30, bottom: -30 };
        expect(badgePosition(bounds, stage)).toEqual({ left: 280, top: 150 });
    });

    test('scales the stage units to the size the stage is shown at', () => {
        const bounds = { left: -20, right: 40, top: 30, bottom: -30 };
        expect(badgePosition(bounds, { ...stage, stageWidth: 240, stageHeight: 180 })).toEqual({
            left: 140,
            top: 75,
        });
    });

    test('keeps the badge on the stage when the sprite is at its edge', () => {
        const bounds = { left: 200, right: 300, top: 250, bottom: 150 };
        expect(badgePosition(bounds, stage)).toEqual({ left: 480 - 24, top: 10 });
        const low = { left: -300, right: -260, top: -200, bottom: -260 };
        expect(badgePosition(low, stage)).toEqual({ left: 24, top: 360 - 10 });
    });

    // The badge "⚠ 99+" is about 45 x 20 pixels at every size of the stage (it is not scaled).
    test.each([
        ['small', 240, 180],
        ['middle', 360, 270],
        ['large', 480, 360],
        ['full screen', 1200, 900],
    ])('keeps the whole badge "⚠ 99+" on the %s stage at each edge', (_name, stageWidth, stageHeight) => {
        const shown = { ...stage, stageWidth, stageHeight };
        const topRight = badgePosition({ left: 200, right: 300, top: 250, bottom: 150 }, shown);
        const bottomLeft = badgePosition({ left: -300, right: -260, top: -200, bottom: -260 }, shown);
        expect(topRight.left + 45 / 2).toBeLessThanOrEqual(stageWidth);
        expect(topRight.top - 20 / 2).toBeGreaterThanOrEqual(0);
        expect(bottomLeft.left - 45 / 2).toBeGreaterThanOrEqual(0);
        expect(bottomLeft.top + 20 / 2).toBeLessThanOrEqual(stageHeight);
    });
});

describe('badgeAnchorOf', () => {
    const target = (id, { visible = true, isOriginal = true, isStage = false } = {}) => ({
        id,
        visible,
        isOriginal,
        isStage,
        drawableID: id.length,
    });
    const runtimeOf = (original, clones = []) => ({
        getTargetById: (id) => (original && original.id === id ? original : null),
        targets: [original, ...clones].filter(Boolean),
    });

    test('is the sprite when it is shown', () => {
        const cat = target('cat');
        expect(badgeAnchorOf(runtimeOf(cat), 'cat')).toBe(cat);
    });

    test('is the first clone shown when the sprite is hidden', () => {
        const cat = target('cat', { visible: false });
        cat.sprite = {};
        const hiddenClone = { ...target('c1', { visible: false, isOriginal: false }), sprite: cat.sprite };
        const clone = { ...target('c2', { isOriginal: false }), sprite: cat.sprite };
        const other = { ...target('c3', { isOriginal: false }), sprite: {} };
        expect(badgeAnchorOf(runtimeOf(cat, [other, hiddenClone, clone]), 'cat')).toBe(clone);
    });

    test('is none when the sprite and its clones are hidden, for the stage, or for a deleted sprite', () => {
        const cat = target('cat', { visible: false });
        expect(badgeAnchorOf(runtimeOf(cat), 'cat')).toBeNull();
        const stage = target('stage', { isStage: true });
        expect(badgeAnchorOf(runtimeOf(stage), 'stage')).toBeNull();
        expect(badgeAnchorOf(runtimeOf(null), 'gone')).toBeNull();
    });
});
