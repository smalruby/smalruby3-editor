/**
 * @jest-environment node
 */
// The notice of the Code tab (docs/design-system/code-tab.md「日本語にできないブロックの段」) is on the
// top right of the workspace. The category list on the left of the workspace is above it, so on an
// iPad held upright a notice as wide as the workspace lost its first letters under the list.
// jsdom has no layout: the max-width of the CSS is worked out for the widths of the workspace.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const NOTICE_CSS = path.resolve(__dirname, '../../../src/components/dncl-mode-notice/dncl-mode-notice.css');

// The right edge of the category list, measured in the browser: 60px and the borders.
const CATEGORY_LIST_RIGHT = 62;

/**
 * Work out the widest the notice can be.
 * @param {number} workspaceWidth The width of the workspace in px.
 * @returns {number} The max-width of the notice in px.
 */
const maxWidthIn = (workspaceWidth) => {
    let value = null;
    postcss.parse(fs.readFileSync(NOTICE_CSS, 'utf8')).walkRules('.stack', (rule) => {
        rule.walkDecls('max-width', (decl) => {
            value = decl.value;
        });
    });
    const [, rem, gap] = value.match(/^min\((\d+)rem, calc\(100% - (\d+)px\)\)$/);
    return Math.min(Number(rem) * 16, workspaceWidth - Number(gap));
};

describe('the place of the notice of the Code tab', () => {
    test.each([
        ['768x1024', 510],
        ['744x1133', 486],
    ])('stays on the right of the category list on an iPad held upright (%s)', (_, workspaceWidth) => {
        expect(workspaceWidth - maxWidthIn(workspaceWidth)).toBeGreaterThanOrEqual(CATEGORY_LIST_RIGHT);
    });

    test('is as wide as before (32rem) on a wide screen (1280x800)', () => {
        expect(maxWidthIn(902)).toBe(512);
    });
});
