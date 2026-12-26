/**
 * @jest-environment node
 */
// The right column of the Studuino mode (#3197): the top of the practice board (and of the console
// that takes its place) is at the top of the script area on the left, and the strip under it has the
// look of the header of the backpack, with its bottom at the bottom of the window. The column and the
// editor are laid out by CSS alone, so the rules are checked on the compiled CSS.
import path from 'path';
import { compileCssFile } from '../../helpers/compile-css.js';

const COMPONENTS = path.resolve(__dirname, '../../../src/components');
const SHORT_WINDOW = '(max-height: 800px)';

/**
 * Compile a CSS file of the components and return its root.
 * @param {string} file The path under src/components.
 * @returns {Promise<object>} The compiled postcss root.
 */
const compiledRoot = async (file) => {
    const result = await compileCssFile(path.join(COMPONENTS, file));
    return result.root;
};

/**
 * The last value of a property for a class, in the rules out of any at-rule or in one media query.
 * @param {object} root - The compiled CSS.
 * @param {string} className - The class (without the dot).
 * @param {string} prop - The property.
 * @param {?string} media - The params of the media query, or null for the rules out of any at-rule.
 * @returns {?string} The value, or null.
 */
const valueOf = (root, className, prop, media = null) => {
    let value = null;
    const pattern = new RegExp(`(^|[\\s,])\\.${className}(?![\\w-])(?![^,]*[\\s.:\\[])`);
    root.walkRules((rule) => {
        const parent = rule.parent;
        const inMedia = parent.type === 'atrule' && parent.name === 'media' ? parent.params : null;
        if (inMedia !== media) return;
        // `:not(:empty)`: the console keeps no room while it is hidden (the stage is shown above it)
        if (!rule.selectors.some((s) => pattern.test(s.trim().replace(/:not\(:empty\)$/, '')))) return;
        rule.walkDecls(prop, (decl) => {
            value = decl.value;
        });
    });
    return value;
};

// a length in rem: 0, `<n>rem`, or `calc(<n>rem - <n>rem)` (what the rules below use)
const toRem = (value) => {
    if (value === null || value === '0') return 0;
    const calc = /^calc\(\s*([\d.]+)rem\s*([-+])\s*([\d.]+)rem\s*\)$/.exec(value);
    if (calc) return Number(calc[1]) + (calc[2] === '-' ? -1 : 1) * Number(calc[3]);
    const rem = /^(-?[\d.]+)rem$/.exec(value);
    if (rem) return Number(rem[1]);
    throw new Error(`not a length in rem: ${value}`);
};

describe('the top of the right column of the Studuino mode (#3197)', () => {
    let gui;
    let stageHeader;
    beforeAll(async () => {
        gui = await compiledRoot('gui/gui.css');
        stageHeader = await compiledRoot('stage-header/stage-header.css');
    });

    // the tabs are lower in a short window; so is the stage header of the editor, whatever the column shows
    // (`.as-high-as-tabs`: containers/stage-header.jsx, #4040)
    const tabListHeight = (media) =>
        toRem(valueOf(gui, 'tab-list', 'height', media) || valueOf(gui, 'tab-list', 'height'));
    const asHighAsTabs = (prop, media) => {
        let value = null;
        stageHeader.walkRules((rule) => {
            const parent = rule.parent;
            const inMedia = parent.type === 'atrule' && parent.name === 'media' ? parent.params : null;
            if (inMedia !== media || !rule.selectors.some((s) => /\.stage-menu-wrapper\.as-high-as-tabs$/.test(s))) {
                return;
            }
            rule.walkDecls(prop, (decl) => {
                value = decl.value;
            });
        });
        return value || valueOf(stageHeader, 'stage-menu-wrapper', prop);
    };

    test.each([
        ['practice board', 'studuino-right-column/studuino-right-column.css', 'board'],
        ['console', 'smalruby-console/smalruby-console.css', 'slot'],
    ])('the %s starts at the top of the script area', async (_name, file, className) => {
        const root = await compiledRoot(file);
        [null, SHORT_WINDOW].forEach((media) => {
            const marginTop = toRem(
                valueOf(root, className, 'margin-top', media) || valueOf(root, className, 'margin-top'),
            );
            const paddingTop = toRem(
                valueOf(root, className, 'padding-top', media) || valueOf(root, className, 'padding-top'),
            );
            expect({ media, top: toRem(asHighAsTabs('height', media)) + marginTop + paddingTop }).toEqual({
                media,
                top: tabListHeight(media),
            });
        });
    });

    test.each([
        ['a tall window', null],
        ['a short window', SHORT_WINDOW],
    ])('the buttons of the stage header stay in it, above the board, in %s', (_name, media) => {
        const height = toRem(asHighAsTabs('height', media));
        const paddingTop = toRem(asHighAsTabs('padding-top', media));
        const inside = height - paddingTop - toRem(asHighAsTabs('padding-bottom', media));
        // the stage size buttons are the highest (2rem + 2px, stage-header.css), centered in the header
        const button = 2 + 2 / 16;
        expect(paddingTop + (inside - button) / 2).toBeGreaterThanOrEqual(0);
        expect(paddingTop + (inside + button) / 2).toBeLessThanOrEqual(height);
    });
});

describe('the strip under the practice board and the console (#3197)', () => {
    let strip;
    let backpack;
    beforeAll(async () => {
        strip = await compiledRoot('japanese-right-column/japanese-right-column.css');
        backpack = await compiledRoot('backpack/backpack.css');
    });

    test('its text does not widen the column (#4040)', () => {
        expect(valueOf(strip, 'strip', 'contain')).toBe('inline-size');
    });

    test('its bottom is at the bottom of the window', () => {
        expect(toRem(valueOf(strip, 'strip', 'margin-bottom'))).toBe(0);
    });

    test.each(['margin-top', 'border', 'background', 'font-size'])(
        'it has the %s of the header of the backpack',
        (prop) => {
            const own =
                valueOf(strip, 'strip', prop) ||
                valueOf(strip, 'strip', prop === 'background' ? 'background-color' : prop);
            expect(own).toBe(valueOf(backpack, 'backpack-header', prop));
        },
    );

    test('it is as high as the header of the backpack', () => {
        const padding = valueOf(strip, 'strip', 'padding').split(/\s+/);
        expect(padding[0]).toBe(valueOf(backpack, 'backpack-header', 'padding'));
        expect(padding.length === 1 || padding.length === 2 || padding[2] === padding[0]).toBe(true);
        // the link and the text keep the line of the header (no box of their own makes it higher)
        expect(valueOf(strip, 'link', 'padding')).toBe('0');
    });
});
