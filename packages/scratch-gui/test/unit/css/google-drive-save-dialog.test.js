/**
 * @jest-environment node
 */
// The dialog that saves a copy to Google Drive fits a phone held upright, so that its save button and
// close button can be pressed. jsdom has no layout, so this reads the rules of the CSS.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const CSS = path.resolve(__dirname, '../../../src/components/google-drive-save-dialog/google-drive-save-dialog.css');

const declarationsOf = (selector) => {
    const declarations = {};
    postcss.parse(fs.readFileSync(CSS, 'utf8')).walkRules(selector, (rule) => {
        rule.walkDecls((decl) => {
            declarations[decl.prop] = decl.value;
        });
    });
    return declarations;
};

describe('the dialog that saves a copy to Google Drive', () => {
    test('is at least 500px wide, but never wider than the screen', () => {
        const [, px] = declarationsOf('.modalContent')['min-width'].match(/^min\(500px, calc\(100% - (\d+)px\)\)$/);
        // The border of the shared modal (4px) on both sides is outside of min-width
        expect(Number(px)).toBeGreaterThanOrEqual(2 * 4);
    });

    test('wraps the buttons that do not fit in one line', () => {
        expect(declarationsOf('.footer')['flex-wrap']).toBe('wrap');
    });

    test('wraps the title before the close button, only on a narrow screen', () => {
        const rules = [];
        postcss.parse(fs.readFileSync(CSS, 'utf8')).walkRules('.title', (rule) => {
            rules.push(rule.parent.type === 'atrule' ? rule.parent.params : null);
        });
        expect(rules).toEqual(['(max-width: 743px)']);
        const [, rem] = declarationsOf('.title')['max-width'].match(/^calc\(100vw - ([\d.]+)rem\)$/);
        // Both sides of the centered title: the close button (28px), its ring (2px), the padding (16px)
        // and the border of the dialog (4px)
        expect(Number(rem) * 16).toBeGreaterThanOrEqual(2 * (28 + 2 + 16 + 4));
        // At the marks (U+200B) in the Japanese title, not inside a word
        expect(declarationsOf('.title')['word-break']).toBe('keep-all');
    });
});
