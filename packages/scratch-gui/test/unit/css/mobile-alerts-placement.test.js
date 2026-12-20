/**
 * @jest-environment node
 */
// On a phone, the alerts (the computer-file notices, the Google Drive save notices) are drawn at the
// top of the page across the whole width. The side rail (left 56px, above the alerts) hid the head of
// the wide notices in portrait (Issue #4388). mobile-gui.css starts the alerts container right of the
// rail, only in the mobile mode.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

const SRC = path.resolve(__dirname, '../../../src');

/**
 * Compile a CSS file with the plugins of the webpack build.
 * @param {string} file The path of the file.
 * @returns {Promise<object>} The postcss result.
 */
const compile = (file) =>
    postcss([postcssImport, postcssSimpleVars()]).process(fs.readFileSync(file, 'utf8'), { from: file });

/**
 * Collect the declarations of the rules whose selector contains the given text.
 * @param {object} root The postcss root.
 * @param {string} text A part of the selector.
 * @returns {{selectors: string[], decls: Object<string, string>}} The selectors and the declarations.
 */
const rulesFor = (root, text) => {
    const selectors = [];
    const decls = {};
    root.walkRules((rule) => {
        if (!rule.selectors.some((s) => s.includes(text))) return;
        selectors.push(...rule.selectors);
        rule.walkDecls((decl) => {
            decls[decl.prop] = decl.value;
        });
    });
    return { selectors, decls };
};

/**
 * Read the width of the side rail (`.rail { width }`) from its own CSS.
 * @returns {Promise<string>} The width, such as `56px`.
 */
const railWidth = async () => {
    const { root } = await compile(path.join(SRC, 'components/mobile-side-rail/mobile-side-rail.css'));
    let width;
    root.walkRules('.rail', (rule) => {
        rule.walkDecls('width', (decl) => {
            width = decl.value;
        });
    });
    return width;
};

describe('mobile-gui.css: the alerts start right of the side rail (Issue #4388)', () => {
    let alerts;
    let rail;

    beforeAll(async () => {
        const { root } = await compile(path.join(SRC, 'components/mobile-gui/mobile-gui.css'));
        alerts = rulesFor(root, "[class*='gui_alerts-container']");
        rail = await railWidth();
    });

    test('the rail width is known', () => {
        expect(rail).toBe('56px');
    });

    test('the alerts container leaves the width of the rail on the left', () => {
        // The same 8px gap as the mobile-mode notice (`left: calc(56px + 8px)`), right of the rail.
        expect(alerts.decls['padding-left']).toBe(`calc(${rail} + 8px)`);
        expect(alerts.decls['padding-right']).toBe('8px');
        // The upstream container is `width: 100%`; the padding must not make it wider than the screen.
        expect(alerts.decls['box-sizing']).toBe('border-box');
    });

    test('the rules apply only in the mobile mode', () => {
        expect(alerts.selectors.length).toBeGreaterThan(0);
        alerts.selectors.forEach((s) => expect(s).toContain('body.smalruby-mobile-mode'));
    });
});
