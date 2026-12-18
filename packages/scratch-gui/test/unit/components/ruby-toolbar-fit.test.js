/* eslint-env jest */
// The rules of the problem leave the toolbar of the Japanese tab when the toolbar does not fit
// beside the stage (Issue #3556. 1024×768 の iPad の横持ち).
import { nextRulesInMenu } from '../../../src/components/ruby-toolbar/toolbar-fit.js';

describe('nextRulesInMenu', () => {
    test('keeps the rules in the toolbar while the toolbar fits', () => {
        expect(nextRulesInMenu({ inMenu: false, scrollWidth: 800, clientWidth: 800, fullWidth: 0 })).toEqual({
            inMenu: false,
            fullWidth: 0,
        });
    });

    test('moves the rules out and remembers the whole width when the toolbar overflows', () => {
        expect(nextRulesInMenu({ inMenu: false, scrollWidth: 787, clientWidth: 644, fullWidth: 0 })).toEqual({
            inMenu: true,
            fullWidth: 787,
        });
    });

    test('ignores an overflow of less than a pixel (rounding)', () => {
        expect(nextRulesInMenu({ inMenu: false, scrollWidth: 645, clientWidth: 644, fullWidth: 0 }).inMenu).toBe(
            false,
        );
    });

    test('keeps the rules out while the toolbar is narrower than the whole width', () => {
        expect(nextRulesInMenu({ inMenu: true, scrollWidth: 596, clientWidth: 596, fullWidth: 787 })).toEqual({
            inMenu: true,
            fullWidth: 787,
        });
    });

    test('brings the rules back when the toolbar is as wide as the whole width again', () => {
        expect(nextRulesInMenu({ inMenu: true, scrollWidth: 960, clientWidth: 960, fullWidth: 787 })).toEqual({
            inMenu: false,
            fullWidth: 0,
        });
    });
});
