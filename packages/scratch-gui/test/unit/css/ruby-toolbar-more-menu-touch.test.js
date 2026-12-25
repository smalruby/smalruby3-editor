/**
 * @jest-environment node
 */
// The items of the ⋯ menu of the toolbar are pressed with a finger on a phone (Issue #4991,
// docs/design-system/components/menus.md の「ツールバーの ⋯ メニュー」): 44px high or more there, and as
// before on a PC. jsdom has no layout, so the CSS is compiled as in the webpack build and read.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

const TOOLBAR_CSS = path.resolve(__dirname, '../../../src/components/ruby-toolbar/ruby-toolbar.css');

// The condition of the phones, the same as the other 44px parts of the toolbar
const PHONE = '(max-width: 743px), (max-width: 950px) and (max-height: 500px)';

/**
 * Read the declarations of a selector.
 * @param {object} root The compiled CSS.
 * @param {string} selector The selector.
 * @param {?string} media The media query the rule is in, or null for the rules out of any.
 * @returns {object} The values by the name of the property.
 */
const declsOf = (root, selector, media) => {
    const decls = {};
    root.walkRules(selector, (rule) => {
        const ruleMedia = rule.parent.type === 'atrule' ? rule.parent.params : null;
        if (ruleMedia !== media) return;
        rule.walkDecls((decl) => {
            decls[decl.prop] = decl.value;
        });
    });
    return decls;
};

describe('the height of the items of the ⋯ menu of the toolbar', () => {
    let root;
    beforeAll(async () => {
        ({ root } = await postcss([postcssImport, postcssSimpleVars]).process(fs.readFileSync(TOOLBAR_CSS, 'utf8'), {
            from: TOOLBAR_CSS,
        }));
    });

    test('is 44px or more on a phone, with the padding in it', () => {
        const decls = declsOf(root, '.moreMenuItem', PHONE);
        expect(decls['min-height']).toBe('2.75rem');
        expect(decls['box-sizing']).toBe('border-box');
    });

    test('is not set out of the phones, so that a PC keeps its height', () => {
        const decls = declsOf(root, '.moreMenuItem', null);
        expect(decls.padding).toBe('0.5rem 0.75rem');
        expect(decls['min-height']).toBeUndefined();
    });

    test('leaves the menu scrolling within the screen of a phone', () => {
        const decls = declsOf(root, '.moreMenu', PHONE);
        expect(decls['max-height']).toBe('calc(100dvh - 48px)');
        expect(decls['overflow-y']).toBe('auto');
    });
});
