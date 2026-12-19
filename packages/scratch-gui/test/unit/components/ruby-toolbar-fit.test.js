/* eslint-env jest */
// The middle part of the toolbar (the rules of the problem of the Japanese tab, Issue #3556; the sprite
// selector of the Ruby tab, Issue #4326) leaves the toolbar when the toolbar does not fit in its column.
import { nextMiddleOut } from '../../../src/components/ruby-toolbar/toolbar-fit.js';

describe('nextMiddleOut', () => {
    test('keeps the middle part in the toolbar while the toolbar fits', () => {
        expect(nextMiddleOut({ out: false, scrollWidth: 800, clientWidth: 800, fullWidth: 0 })).toEqual({
            out: false,
            fullWidth: 0,
        });
    });

    test('moves the middle part out and remembers the whole width when the toolbar overflows', () => {
        expect(nextMiddleOut({ out: false, scrollWidth: 787, clientWidth: 644, fullWidth: 0 })).toEqual({
            out: true,
            fullWidth: 787,
        });
    });

    test('ignores an overflow of less than a pixel (rounding)', () => {
        expect(nextMiddleOut({ out: false, scrollWidth: 645, clientWidth: 644, fullWidth: 0 }).out).toBe(false);
    });

    test('keeps the middle part out while the toolbar is narrower than the whole width', () => {
        expect(nextMiddleOut({ out: true, scrollWidth: 596, clientWidth: 596, fullWidth: 787 })).toEqual({
            out: true,
            fullWidth: 787,
        });
    });

    test('brings the middle part back when the toolbar is as wide as the whole width again', () => {
        expect(nextMiddleOut({ out: true, scrollWidth: 960, clientWidth: 960, fullWidth: 787 })).toEqual({
            out: false,
            fullWidth: 0,
        });
    });
});
