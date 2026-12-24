/**
 * @jest-environment node
 */
// The titles of the shared modal stay clear of the buttons beside them. The shared modal (an upstream
// file) does not wrap its title, so each screen limits its own title; jsdom has no layout, so this
// reads the rules of the CSS.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const COMPONENTS = path.resolve(__dirname, '../../../src/components');

const rulesOf = (file, matches) => {
    const rules = [];
    postcss.parse(fs.readFileSync(path.join(COMPONENTS, file), 'utf8')).walkRules((rule) => {
        if (!matches(rule.selector)) return;
        const declarations = {};
        rule.walkDecls((decl) => {
            declarations[decl.prop] = decl.value;
        });
        rules.push({
            declarations,
            media: rule.parent.type === 'atrule' ? rule.parent.params : null,
            selector: rule.selector,
        });
    });
    return rules;
};

describe('the title of the screen that tries the Koshien AI', () => {
    const CSS = 'koshien-test-modal/koshien-test-modal.css';

    test('wraps between the two buttons, only on a narrow screen', () => {
        const rules = rulesOf(CSS, (selector) => selector === '.title');
        expect(rules.map(({ media }) => media)).toEqual(['(max-width: 743px)']);
        // Both sides of the centered title: the wider button in hiragana (もどる: 87px from the edge)
        const [, rem] = rules[0].declarations['max-width'].match(/^calc\(100vw - ([\d.]+)rem\)$/);
        expect(Number(rem) * 16).toBeGreaterThanOrEqual(2 * 87);
        expect(rules[0].declarations['word-break']).toBe('keep-all');
    });

    test('keeps the words of the reload button and drops its icon on a narrow screen', () => {
        const rules = rulesOf(CSS, (selector) => selector === '.reload-button img');
        expect(rules).toEqual([
            { declarations: { display: 'none' }, media: '(max-width: 743px)', selector: '.reload-button img' },
        ]);
    });
});

describe('the title of the screen that changes the range of a slider', () => {
    test('is limited to the space beside the close button at every width', () => {
        const [rule] = rulesOf('slider-prompt/slider-prompt.css', (selector) => selector === '.title');
        expect(rule.media).toBeNull();
        const [, rem] = rule.declarations['max-width'].match(/^calc\(min\(360px, 100vw\) - ([\d.]+)rem\)$/);
        // The close button (28px), its ring (2px), the padding (16px) and the border (4px), on both sides
        expect(Number(rem) * 16).toBeGreaterThanOrEqual(2 * (28 + 2 + 16 + 4));
    });
});

describe('the header of a modal on a phone', () => {
    test('is sticky as a whole, and its title does not cover the back button', () => {
        const [rule] = rulesOf(
            'mobile-gui/mobile-gui.css',
            (selector) => selector.includes("[class*='modal_header']") && selector.includes('modal_modal-content'),
        );
        expect(rule.declarations.position).toBe('sticky');
        // The items in the header (.header-item-title and so on) match modal_header too
        expect(rule.selector).toContain(":not([class*='modal_header-item'])");
    });

    test('leaves the order of the items in the header as it is, and only stops them from shrinking', () => {
        const [rule] = rulesOf('mobile-gui/mobile-gui.css', (selector) =>
            selector.includes(" [class*='modal_header-item']"),
        );
        expect(rule.declarations).toEqual({ 'flex-shrink': '0' });
    });

    test('lets the help button be pressed under the transparent box of the close button, only on a narrow screen', () => {
        const rules = rulesOf('mobile-gui/mobile-gui.css', (selector) =>
            selector.includes('modal_header-item-close'),
        );
        expect(rules.map(({ declarations, media }) => [declarations, media])).toEqual([
            [{ 'pointer-events': 'none' }, '(max-width: 743px)'],
            [{ 'pointer-events': 'auto' }, '(max-width: 743px)'],
        ]);
        expect(rules[0].selector).toContain(":not([class*='modal_full-screen'])");
        // The close button itself is still pressed
        expect(rules[1].selector).toMatch(/\[class\*='modal_header-item-close'\]\s*> \*\s*\)$/);
    });
});

describe('the header of the screen that chooses an extension', () => {
    const CSS = '../containers/extension-library.css';

    test('wraps the title between the back button and the check box, only on a narrow screen', () => {
        const rules = rulesOf(CSS, (selector) => selector === '.title');
        expect(rules.map(({ media }) => media)).toEqual(['(max-width: 743px)']);
        const [, rem] = rules[0].declarations['max-width'].match(/^calc\(100vw - ([\d.]+)rem\)$/);
        // The back button (87px in hiragana) and the check box with its words (145px in hiragana)
        expect(Number(rem) * 16).toBeGreaterThanOrEqual(87 + 145);
        expect(rules[0].declarations['word-break']).toBe('keep-all');
    });

    test('wraps the words of the check box at the phrases, only on a narrow screen', () => {
        const rules = rulesOf(CSS, (selector) => selector === '.show-all-extensions-text');
        expect(rules.map(({ media }) => media)).toEqual(['(max-width: 743px)']);
        expect(rules[0].declarations).toMatchObject({
            'white-space': 'normal',
            width: 'min-content',
            'word-break': 'keep-all',
        });
    });

    test('keeps the place to press the check box in the header, above the cards', () => {
        const [rule] = rulesOf(CSS, (selector) => selector === '.show-all-extensions-label').filter(
            ({ media }) => media === '(max-width: 743px)',
        );
        expect(rule.declarations).toMatchObject({ height: '$library-header-height', 'padding-block': '0' });
    });
});
