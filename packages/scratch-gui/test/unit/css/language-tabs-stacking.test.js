/**
 * @jest-environment node
 */
// The Japanese tab goes under the Ruby tab (docs/design-system/textbook-layout.md「重なりの順」).
// The tabs overlap by 0.5rem and the later tab in the DOM is painted on top, so the Japanese tab
// (5th) covered the Ruby tab (4th). The Japanese tab is lowered under the tabs without a z-index;
// the Ruby tab keeps no z-index, so the Sounds tab (z-index 1) still covers it as before.
// The tab list is its own stacking context, so the lowered tab stays above the tab list's box
// and can still be pressed.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const SRC = path.resolve(__dirname, '../../../src');

/**
 * Find the declarations of the rules with the selector.
 * @param {string} file The CSS file, from src.
 * @param {string} selector The exact selector.
 * @returns {object} The property → value of the rule (empty when there is no rule).
 */
const declarationsOf = (file, selector) => {
    const root = postcss.parse(fs.readFileSync(path.join(SRC, file), 'utf8'));
    const result = {};
    root.walkRules((rule) => {
        if (rule.selectors.includes(selector)) {
            rule.walkDecls((decl) => {
                result[decl.prop] = decl.value;
            });
        }
    });
    return result;
};

describe('the stacking of the Ruby tab and the Japanese tab', () => {
    test('the Japanese tab is below the tabs without a z-index (the Ruby tab)', () => {
        const zIndex = Number(declarationsOf('components/gui/language-tabs.css', '.japanese-tab')['z-index']);
        expect(zIndex).toBeLessThan(0);
    });

    test('the tab list is its own stacking context, so the lowered tab can still be pressed', () => {
        expect(declarationsOf('components/gui/gui.css', '.tab-list').isolation).toBe('isolate');
    });

    test('the Ruby tab keeps no z-index (raising it would change the look of the Sounds tab)', () => {
        expect(declarationsOf('components/gui/gui.css', '.tab:nth-of-type(4)')['z-index']).toBeUndefined();
        expect(declarationsOf('components/gui/language-tabs.css', '.ruby-tab-selected')['z-index']).toBeUndefined();
    });

    test('the selected tab, the Japanese tab too, is brought above the other tabs', () => {
        // `.tab.is-selected` is more specific than `.japanese-tab`, so it wins when the Japanese tab is selected
        expect(Number(declarationsOf('components/gui/gui.css', '.tab.is-selected')['z-index'])).toBeGreaterThan(3);
        expect(
            declarationsOf('components/gui/language-tabs.css', '.japanese-tab-selected')['z-index'],
        ).toBeUndefined();
    });
});
