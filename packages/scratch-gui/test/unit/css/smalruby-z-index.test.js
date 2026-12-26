/**
 * @jest-environment node
 */
// The order of the layers of the whole page (#3781). The values live in src/css/smalruby-z-index.css
// (Smalruby's layers on top of upstream's src/css/z-index.css); this test keeps the promises between
// the layers, so lifting one layer cannot silently hide another (the Google Picker was hidden under
// the phone's modal overlay in #3779). The table is docs/design-system/tokens.md ("重なり順（z-index）").
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

const SRC = path.resolve(__dirname, '../../../src');
const TOKENS_PATH = path.join(SRC, 'css/smalruby-z-index.css');

/**
 * Compile a CSS file with the plugins of the webpack build.
 * @param {string} file The path of the file.
 * @param {object} [varsOptions] Options for postcss-simple-vars.
 * @returns {Promise<object>} The postcss result.
 */
const compile = (file, varsOptions = {}) =>
    postcss([postcssImport, postcssSimpleVars(varsOptions)]).process(fs.readFileSync(file, 'utf8'), { from: file });

let z;

beforeAll(async () => {
    let variables;
    await compile(TOKENS_PATH, {
        onVariables: (vars) => {
            variables = vars;
        },
    });
    z = (name) => {
        const value = variables[`z-index-${name}`];
        if (value === undefined) throw new Error(`no token $z-index-${name}`);
        return Number(value);
    };
});

/**
 * Expect the layers to go strictly up, from the first (bottom) to the last (top).
 * @param {string[]} names The token names without `$z-index-`, from bottom to top.
 */
const expectBottomToTop = (names) => {
    for (let i = 1; i < names.length; i++) {
        if (!(z(names[i]) > z(names[i - 1]))) {
            throw new Error(
                `$z-index-${names[i]} (${z(names[i])}) must be above $z-index-${names[i - 1]} (${z(names[i - 1])})`,
            );
        }
    }
};

describe('smalruby-z-index.css', () => {
    test('every token is a number', () => {
        const source = fs.readFileSync(TOKENS_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const names = Array.from(source.matchAll(/^\$z-index-([\w-]+)\s*:/gm), (m) => m[1]);
        expect(names.length).toBeGreaterThan(0);
        names.forEach((name) => expect(Number.isInteger(z(name))).toBe(true));
    });

    test('the desktop layers go up in the documented order', () => {
        expectBottomToTop([
            'lesson-quiz-shield',
            'lesson-hint-minimized',
            'lesson-task-bar-pinned',
            'lesson-readiness-check',
            'ruby-toolbar-popup',
            'card',
            'tooltip-overlay',
            'floating-panel',
            'lesson-part-names',
            'tooltip',
            'menu-bar',
            'lesson-readiness-offer',
            'menu-bar-balloon',
            'modal-overlay',
            'modal',
            'alerts',
            'toast',
        ]);
    });

    test('the phone layers go up in the documented order', () => {
        expectBottomToTop([
            'mobile-sprite-panel',
            'mobile-backpack',
            'drag-layer',
            'mobile-bar',
            'mobile-side-rail',
            'mobile-notice',
            'mobile-drawer-backdrop',
            'mobile-drawer',
            'mobile-react-modal-overlay',
            'mobile-modal-overlay',
            'mobile-alerts',
            'mobile-toast',
            'google-picker-backdrop',
            'google-picker',
        ]);
    });

    test('the crash page of class management above the editor covers the editor on a PC and a phone (#3878)', () => {
        expect(z('classroom-crash')).toBeGreaterThan(z('stage-wrapper-overlay'));
        expect(z('classroom-crash')).toBeGreaterThan(z('mobile-drawer'));
    });

    test('the orientation gate is on the layer of the modal overlay', () => {
        expect(z('mobile-orientation-gate')).toBe(z('mobile-modal-overlay'));
    });

    test('the Google Picker is above the default of Google (about 1001) and every phone layer (#3779)', () => {
        expect(z('google-picker-backdrop')).toBeGreaterThan(1001);
        expect(z('google-picker-backdrop')).toBeGreaterThan(z('mobile-orientation-gate'));
        expect(z('google-picker')).toBeGreaterThan(z('google-picker-backdrop'));
    });
});

/**
 * The compiled z-index of the first top-level rule whose selector includes the text.
 * @param {object} root The compiled postcss root.
 * @param {string} text A part of the selector.
 * @returns {?{value: number, important: boolean}} The z-index, or null.
 */
const zIndexOf = (root, text) => {
    let found = null;
    root.walkRules((rule) => {
        if (found !== null || rule.parent.type !== 'root') return;
        if (!rule.selectors.some((s) => s.includes(text))) return;
        rule.walkDecls('z-index', (decl) => {
            found = { value: Number(decl.value), important: decl.important };
        });
    });
    return found;
};

describe('mobile-gui.css: Google Picker above the modal overlay (#3779)', () => {
    let root;

    beforeAll(async () => {
        root = (await compile(path.join(SRC, 'components/mobile-gui/mobile-gui.css'))).root;
    });

    test('the modal overlay is lifted on a phone', () => {
        expect(zIndexOf(root, "body.smalruby-mobile-mode [class*='modal_modal-overlay']")).toEqual({
            value: z('mobile-modal-overlay'),
            important: true,
        });
    });

    test('the Picker and its background use the Picker layers on a phone', () => {
        expect(zIndexOf(root, 'body.smalruby-mobile-mode .picker-dialog-bg')).toEqual({
            value: z('google-picker-backdrop'),
            important: true,
        });
        expect(zIndexOf(root, 'body.smalruby-mobile-mode .picker-dialog)')).toEqual({
            value: z('google-picker'),
            important: true,
        });
    });

    test('the alerts and the toasts are above the modal overlay on a phone (#3120, #4143)', () => {
        expect(zIndexOf(root, "body.smalruby-mobile-mode [class*='gui_alerts-container']")).toEqual({
            value: z('mobile-alerts'),
            important: true,
        });
        expect(zIndexOf(root, "body.smalruby-mobile-mode [class*='classroom-toast_region']")).toEqual({
            value: z('mobile-toast'),
            important: true,
        });
    });

    test('the Picker rules apply only in the mobile mode', () => {
        root.walkRules((rule) => {
            if (rule.selectors.some((s) => s.includes('.picker-dialog'))) {
                rule.selectors.forEach((s) => expect(s).toContain('body.smalruby-mobile-mode'));
            }
        });
    });
});
