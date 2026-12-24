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
    test('is limited to the space beside the close button on a phone, so it wraps', () => {
        const [rule] = titleRules();
        expect(rule.declarations['max-width']).toMatch(/^calc\(100vw - [\d.]+rem\)$/);
        // Both sides of the centered title: the close button (28px), its ring (2px), the padding (16px),
        // and the frame around the dialog (20px) when a phone shows the PC screen.
        const rem = Number(rule.declarations['max-width'].match(/([\d.]+)rem/)[1]);
        expect(rem * 16).toBeGreaterThanOrEqual(2 * (28 + 2 + 16 + 20));
    });

    test('is changed only on a phone held upright (the PC and a phone held sideways stay as they were)', () => {
        expect(titleRules().map(({ media }) => media)).toEqual(['(max-width: 743px)']);
    });
});
