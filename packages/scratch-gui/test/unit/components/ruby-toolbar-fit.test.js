/* eslint-env jest */
// The parts of the toolbar leave it one by one when the toolbar does not fit in its column: first the middle
// part (the rules of the problem of the Japanese tab, Issue #3556; the sprite selector of the Ruby tab,
// Issue #4326), then the switches: the line numbers and the rules (Issue #4345), the run counts and the trace, and
// the auto-correct (Issue #4651) of the Japanese tab, the auto-correct of the Ruby tab (Issue #4881). Before the
// auto-correct of the Japanese tab leaves, the spaces get narrow (Issue #4888).
import { maxFitLevel, nextFitLevel } from '../../../src/components/ruby-toolbar/toolbar-fit.js';

describe('maxFitLevel', () => {
    // On a phone as well (Issue #4671): 667x375 is too narrow for the switches
    test('the toolbar of the Japanese tab can take five steps: four parts and the narrow spaces', () => {
        expect(maxFitLevel(true)).toBe(5);
    });

    test('the toolbar of the Ruby tab can take three steps: two parts and the narrow spaces', () => {
        expect(maxFitLevel(false)).toBe(3);
    });
});

describe('nextFitLevel', () => {
    test('keeps every part in the toolbar while the toolbar fits', () => {
        expect(nextFitLevel({ level: 0, max: 2, scrollWidth: 800, clientWidth: 800, fullWidths: [] })).toEqual({
            level: 0,
            fullWidths: [],
        });
    });

    test('moves the first part out and remembers the whole width when the toolbar overflows', () => {
        expect(nextFitLevel({ level: 0, max: 2, scrollWidth: 787, clientWidth: 644, fullWidths: [] })).toEqual({
            level: 1,
            fullWidths: [787],
        });
    });

    test('ignores an overflow of less than a pixel (rounding)', () => {
        expect(nextFitLevel({ level: 0, max: 2, scrollWidth: 645, clientWidth: 644, fullWidths: [] }).level).toBe(0);
    });

    test('keeps the first part out while the toolbar is narrower than the whole width', () => {
        expect(nextFitLevel({ level: 1, max: 2, scrollWidth: 596, clientWidth: 596, fullWidths: [787] })).toEqual({
            level: 1,
            fullWidths: [787],
        });
    });

    test('brings the first part back when the toolbar is as wide as the whole width again', () => {
        expect(nextFitLevel({ level: 1, max: 2, scrollWidth: 960, clientWidth: 960, fullWidths: [787] })).toEqual({
            level: 0,
            fullWidths: [],
        });
    });

    // The Japanese tab on a 768px iPad held upright: without the rules of the problem the toolbar is still
    // 563px in a column of 508px
    test('moves the next part out when the toolbar still overflows without the first part', () => {
        expect(nextFitLevel({ level: 1, max: 2, scrollWidth: 563, clientWidth: 508, fullWidths: [700] })).toEqual({
            level: 2,
            fullWidths: [700, 563],
        });
    });

    test('moves no more parts out than there are', () => {
        expect(nextFitLevel({ level: 1, max: 1, scrollWidth: 563, clientWidth: 508, fullWidths: [700] })).toEqual({
            level: 1,
            fullWidths: [700],
        });
        expect(
            nextFitLevel({ level: 2, max: 2, scrollWidth: 520, clientWidth: 508, fullWidths: [700, 563] }),
        ).toEqual({
            level: 2,
            fullWidths: [700, 563],
        });
    });

    // The Japanese tab on a 768px iPad held upright with the run counts and the trace on (Issue #4651)
    test('takes four steps one by one until the toolbar fits', () => {
        // The width of the contents after 0, 1, 2, 3 and 4 steps
        const widths = [963, 823, 688, 526, 420];
        let state = { level: 0, fullWidths: [] };
        for (let i = 0; i < 10; i++) {
            state = nextFitLevel({ ...state, max: 4, scrollWidth: widths[state.level], clientWidth: 508 });
        }
        expect(state).toEqual({ level: 4, fullWidths: [963, 823, 688, 526] });
    });

    test('brings the parts back one by one, the last one first', () => {
        expect(
            nextFitLevel({ level: 2, max: 2, scrollWidth: 600, clientWidth: 600, fullWidths: [700, 563] }),
        ).toEqual({
            level: 1,
            fullWidths: [700],
        });
        expect(nextFitLevel({ level: 1, max: 2, scrollWidth: 650, clientWidth: 650, fullWidths: [700] })).toEqual({
            level: 1,
            fullWidths: [700],
        });
    });

    // Issue #4888: the Japanese tab in ja-Hira on a 744px iPad mini is still 500px in a column of 484px with the
    // narrow spaces, so it takes one more step
    test('only the Japanese tab takes a step after the narrow spaces, and undoes it first', () => {
        const max = maxFitLevel(true);
        const narrow = { level: 4, scrollWidth: 500, clientWidth: 484, fullWidths: [920, 780, 670, 540] };
        const narrowRuby = { ...narrow, level: 3, fullWidths: [760, 640, 520] };
        expect(nextFitLevel({ ...narrowRuby, max: maxFitLevel(false) }).level).toBe(3);
        const out = nextFitLevel({ ...narrow, max });
        expect(out).toEqual({ level: 5, fullWidths: [920, 780, 670, 540, 500] });
        expect(nextFitLevel({ ...out, max, scrollWidth: 499, clientWidth: 499 }).level).toBe(5);
        expect(nextFitLevel({ ...out, max, scrollWidth: 500, clientWidth: 500 })).toEqual({
            level: 4,
            fullWidths: [920, 780, 670, 540],
        });
    });
});
