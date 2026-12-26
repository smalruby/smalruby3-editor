/**
 * @jest-environment node
 */
// The title of the reset dialog stays clear of the close button on a narrow screen
// (docs/design-system/textbook-layout.md「確かめの画面」). The shared modal does not wrap its title,
// so the dialog wraps it here; jsdom has no layout, so this reads the rules of the CSS.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const CSS = path.resolve(__dirname, '../../../src/components/reset-all-dialog/reset-all-dialog.css');

const titleRules = () => {
    const rules = [];
    postcss.parse(fs.readFileSync(CSS, 'utf8')).walkRules('.title', (rule) => {
        const { parent } = rule;
        const declarations = {};
        rule.walkDecls((decl) => {
            declarations[decl.prop] = decl.value;
        });
        rules.push({ media: parent.type === 'atrule' ? parent.params : null, declarations });
    });
    return rules;
};

describe('the title of the reset dialog', () => {
    test('is limited to the space beside the close button of the dialog', () => {
        const [rule] = titleRules();
        expect(rule.media).toBeNull();
        const [, rem] = rule.declarations['max-width'].match(/^calc\(\$size-dialog-width - ([\d.]+)rem\)$/);
        // Both sides of the centered title: the close button (28px), its ring (2px), the padding (16px)
        // and the border of the dialog (4px).
        expect(Number(rem) * 16).toBeGreaterThanOrEqual(2 * (28 + 2 + 16 + 4));
        expect(rule.declarations['word-break']).toBe('keep-all');
    });

    test('is limited to the width of the screen on a phone held upright', () => {
        const rule = titleRules()[1];
        expect(rule.media).toBe('(max-width: 743px)');
        expect(rule.declarations['max-width']).toMatch(/^calc\(100vw - [\d.]+rem\)$/);
        // The frame around the dialog (20px) is added when a phone shows the PC screen.
        const rem = Number(rule.declarations['max-width'].match(/([\d.]+)rem/)[1]);
        expect(rem * 16).toBeGreaterThanOrEqual(2 * (28 + 2 + 16 + 20));
    });
});
