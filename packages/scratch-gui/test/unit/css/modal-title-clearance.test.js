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

    test('does not put the picture of the title over the help button', () => {
        const [rule] = rulesOf(
            'mobile-gui/mobile-gui.css',
            (selector) => selector.includes("[class*='modal_header']") && selector.includes('modal_modal-content'),
        );
        // The picture (.header-image) matches modal_header too, and a z-index puts it over the help button
        expect(rule.selector).toContain(":not([class*='modal_header-image'])");
    });

    test('wraps a long title between the help button and the close button, only on a narrow screen', () => {
        const rules = rulesOf('mobile-gui/mobile-gui.css', (selector) =>
            /modal_header-item-help'\]\s*\+\s*\[class\*='modal_header-item-title'\]/.test(selector),
        );
        expect(rules.map(({ media }) => media)).toEqual(['(max-width: 743px)', '(max-width: 359px)']);
        const { declarations } = rules[0];
        // Fills the header and wraps, instead of growing to the length of the title
        expect(declarations).toMatchObject({ 'flex-basis': '0', 'min-width': '0' });
        const [start, end] = declarations['padding-inline'].split(' ').map((value) => parseFloat(value) * 16);
        // The help button (80px in Japanese) overlaps the box of the title by 76px (-4.75rem in modal.css)
        expect(start + (80 - 76)).toBeGreaterThanOrEqual(80);
        // The close button (28px), its ring (2px) and the padding (16px)
        expect(end).toBeGreaterThanOrEqual(28 + 2 + 16);
    });

    test('keeps three lines of a long device name inside the header on the narrowest screens', () => {
        const [wide, narrow] = rulesOf('mobile-gui/mobile-gui.css', (selector) =>
            /modal_header-item-help'\]\s*\+\s*\[class\*='modal_header-item-title'\]/.test(selector),
        );
        const fontSize = parseFloat(narrow.declarations['font-size']) * 16;
        // The header is 50px high ($library-header-height)
        expect(3 * fontSize * parseFloat(wide.declarations['line-height'])).toBeLessThanOrEqual(50);
        // Still larger than the words of the help button (12px)
        expect(fontSize).toBeGreaterThan(12);
    });

    describe('that fills the screen and has only the back button (the libraries)', () => {
        const titleRules = (end) =>
            rulesOf(
                'mobile-gui/mobile-gui.css',
                (selector) =>
                    selector.includes(" [class*='modal_full-screen']") &&
                    selector.replace(/\s*\)$/, '').endsWith(end),
            );
        // Without the help button before it and the actions after it, such as the extension library
        const TITLE = "[class*='modal_header-item-title']:first-child:nth-last-child(2)";

        test('starts the title after the back button and wraps it, only on a narrow screen', () => {
            const rules = titleRules(TITLE);
            expect(rules.map(({ media }) => media)).toEqual(['(max-width: 743px)']);
            const { declarations } = rules[0];
            expect(declarations).toMatchObject({ 'flex-basis': '0', 'min-width': '0' });
            // The back button in hiragana (もどる) ends at 87px
            expect(parseFloat(declarations['padding-inline'].split(' ')[0]) * 16).toBeGreaterThan(87);
        });

        test('keeps the title in the center while it fits, and gives up the space on the right first', () => {
            const [title] = titleRules(TITLE);
            const [space] = titleRules(`${TITLE}::after`);
            const [start, end] = title.declarations['padding-inline'].split(' ');
            expect(parseFloat(end)).toBe(0);
            // The space takes only what the title leaves, up to the same width as on the left. A space that
            // shrinks instead takes a little of the title too, and wraps its last character.
            expect(space.declarations.flex).toBe('1 0 0');
            expect(space.declarations['max-width']).toBe(start);
        });
    });
});

describe('the header of the screen that chooses an extension', () => {
    const CSS = '../containers/extension-library.css';

    test('wraps the title between the back button and the check box, only on a narrow screen', () => {
        const rules = rulesOf(CSS, (selector) => selector === '.title');
        expect(rules.map(({ media }) => media)).toEqual(['(max-width: 743px)']);
        const [, rem, least] = rules[0].declarations['max-width'].match(/^max\(100vw - ([\d.]+)rem, ([\d.]+)rem\)$/);
        // The back button (87px in hiragana) and the check box with its words (145px in hiragana)
        expect(Number(rem) * 16).toBeGreaterThanOrEqual(87 + 145);
        // On a 320px screen, the longest phrase in hiragana (かくちょう: 72px) still fits in one line
        expect(Number(least) * 16).toBeGreaterThanOrEqual(72);
        expect(Number(least) * 16).toBeLessThanOrEqual(320 - 87 - 145);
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
