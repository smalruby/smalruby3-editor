// The purple header of class management on a phone (#5595): the path is cut with「…」, so the bell and the
// avatar stay on the screen. jsdom has no layout, so this reads the rules of the CSS and matches the selectors.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const COMPONENTS = path.resolve(__dirname, '../../../src/components');
const parse = (file) => postcss.parse(fs.readFileSync(path.join(COMPONENTS, file), 'utf8'));

describe('the rules for the header of a modal on a phone', () => {
    // Every rule of mobile-gui.css that stops something in a modal from shrinking
    const selectors = [];
    parse('mobile-gui/mobile-gui.css').walkDecls('flex-shrink', (decl) => {
        if (decl.value !== '0' || !decl.parent.selector.includes('modal_modal-content')) return;
        selectors.push(decl.parent.selector.replace(/:global\(([\s\S]*?\])\s*(\))?\s*\)(?=,|$)/g, '$1$2'));
    });
    const isHeld = (className) => {
        document.body.className = 'smalruby-mobile-mode';
        document.body.innerHTML = `<div class="modal_modal-content_x"><div class="${className}"></div></div>`;
        const element = document.body.firstChild.firstChild;
        return selectors.some((selector) => element.matches(selector));
    };

    test('hold the header of the shared modal and of a modal with its own header', () => {
        expect(isHeld('modal_header_x')).toBe(true);
        expect(isHeld('modal_header-item_x modal_header-item-title_x')).toBe(true);
        expect(isHeld('url-loader-modal_header_x')).toBe(true);
        expect(isHeld('classroom-teacher-modal_header_x')).toBe(true);
    });

    test('do not hold what is inside the header of class management', () => {
        const inside = new Set();
        parse('classroom-teacher-modal/classroom-teacher-modal.css').walkRules((rule) => {
            for (const [, name] of rule.selector.matchAll(/\.(header-[a-z-]+)/g)) inside.add(name);
        });
        expect([...inside]).toContain('header-path');
        expect([...inside].filter((name) => isHeld(`classroom-teacher-modal_${name}_x`))).toEqual([]);
    });
});

describe('the path in the header under 1024px', () => {
    const narrow = {};
    parse('classroom-modal/classroom-modal.css').walkAtRules('media', (media) => {
        if (media.params !== '(max-width: 1023px)') return;
        media.walkRules(/\.breadcrumb/, (rule) => {
            rule.walkDecls((decl) => {
                narrow[rule.selector] = { ...narrow[rule.selector], [decl.prop]: decl.value };
            });
        });
    });
    const shrink = (selector) => Number(narrow[selector]['flex-shrink']);

    test('cuts the current place first, then the places above it, and the class last', () => {
        expect(shrink('.breadcrumb-current')).toBeGreaterThan(shrink('.breadcrumb-link'));
        expect(shrink('.breadcrumb-link')).toBeGreaterThan(shrink('.breadcrumb-link.breadcrumb-class'));
        // Some of the current place is always left
        expect(parseFloat(narrow['.breadcrumb-current']['min-width'])).toBeGreaterThan(0);
    });

    test('cuts the name of the class before its section, and the section with「…」', () => {
        expect(shrink('.breadcrumb-class-name')).toBeGreaterThan(shrink('.breadcrumb-class-detail'));
        expect(shrink('.breadcrumb-class-detail')).toBeGreaterThan(0);
    });

    test('leaves room for a character and「…」of the name of the class', () => {
        // With 1em「技術」looks like「技」: the browser drops the「…」that does not fit
        expect(narrow['.breadcrumb-class-name']['min-width']).toBe('2em');
    });
});

describe('the class before the tabs, from 1024px', () => {
    const css = parse('classroom-modal/classroom-modal.css');
    const styleOf = (selector) => {
        const style = {};
        css.walkRules((rule) => {
            if (rule.selector !== selector || rule.parent.type === 'atrule') return;
            rule.walkDecls((decl) => {
                style[decl.prop] = decl.value;
            });
        });
        return style;
    };

    test('keeps a character and「…」of the name, and is wider only for a long section', () => {
        const place = styleOf('.breadcrumbs-before-tabs .breadcrumb-class');
        // The name gives way down to 2em; the section never does, up to its own max-width
        expect(place['grid-template-columns']).toBe('minmax(2em, max-content) max-content');
        expect(place['min-width']).toBe('min-content');
        expect(styleOf('.breadcrumbs-before-tabs .breadcrumb-class-detail')['max-width']).toContain('- 2em');
    });

    test('lets the words of the settings button go before anything lies over the bell', () => {
        const button = styleOf('.class-settings-on-primary');
        expect(button.flex).toBe('0 1 auto');
        // The words go to a second line, which is not seen
        expect(button['flex-wrap']).toBe('wrap');
        expect(button.overflow).toBe('hidden');
        expect(button.height).toBe(button['line-height']);
    });
});

describe('the layers of the notification panel on a phone (#5981)', () => {
    // The panel is inside the header, so on a phone it is as high as the header among the parts of the screen.
    const layerOf = (file, selector, prop) => {
        let value = null;
        parse(file).walkRules((rule) => {
            if (rule.selector === selector) rule.walkDecls(prop, (decl) => (value = Number(decl.value)));
        });
        return value;
    };
    const header = layerOf('classroom-teacher-modal/classroom-teacher-modal.css', '.header', '--modal-header-layer');
    const stuck = [];
    parse('classroom-modal/classroom-modal.css').walkDecls('position', (decl) => {
        if (decl.value !== 'sticky') return;
        decl.parent.walkDecls('z-index', ({ value }) => stuck.push([decl.parent.selector, Number(value)]));
    });

    test('the header is above the rows that stick inside a screen', () => {
        expect(stuck.map(([selector]) => selector)).toContain(
            '.teacher-view.evaluation-screen > .eval-workspace ~ .button-row',
        );
        expect(stuck.filter(([, layer]) => layer >= header)).toEqual([]);
    });

    test('the header on a phone takes that layer', () => {
        const layers = [];
        parse('mobile-gui/mobile-gui.css').walkDecls('z-index', (decl) => {
            if (decl.parent.selector.includes('modal_header')) layers.push(decl.value);
        });
        expect(layers).toEqual(['var(--modal-header-layer, 1)']);
    });

    test('the question before leaving the grading is above the panel, which stays open', () => {
        const question = layerOf(
            'classroom-modal/classroom-modal.css',
            '.teacher-view.evaluation-screen.evaluation-leaving > .eval-workspace ~ .button-row',
            'z-index',
        );
        expect(question).toBeGreaterThan(header);
    });
});
