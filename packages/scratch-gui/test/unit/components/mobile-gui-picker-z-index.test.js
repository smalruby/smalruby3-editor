/**
 * @jest-environment node
 */
// On a phone, the overlay of a modal is lifted to z-index 10000 (above the side rail). The Google Picker
// (the folder chooser opened from the "save a copy" dialog) is drawn by Google at about 1001, so it was
// hidden behind the dialog (#3779). The mobile CSS lifts the Picker above the modal overlay.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const CSS = path.resolve(__dirname, '../../../src/components/mobile-gui/mobile-gui.css');

const root = postcss.parse(fs.readFileSync(CSS, 'utf8'));

/**
 * The z-index of the first top-level rule whose selector includes the text.
 * @param {string} text - A part of the selector.
 * @returns {?number} The z-index, or null.
 */
const zIndexOf = (text) => {
    let value = null;
    root.walkRules((rule) => {
        if (value !== null || rule.parent.type !== 'root') return;
        if (!rule.selectors.some((s) => s.includes(text))) return;
        rule.walkDecls('z-index', (decl) => {
            value = parseInt(decl.value, 10);
        });
    });
    return value;
};

describe('mobile-gui.css: Google Picker above the modal overlay (#3779)', () => {
    const overlay = zIndexOf("body.smalruby-mobile-mode [class*='modal_modal-overlay']");

    test('the modal overlay is lifted on a phone', () => {
        expect(overlay).toBe(10000);
    });

    test('the background of the Picker is above the modal overlay on a phone', () => {
        expect(zIndexOf('body.smalruby-mobile-mode .picker-dialog-bg')).toBeGreaterThan(overlay);
    });

    test('the Picker is above its background on a phone', () => {
        const bg = zIndexOf('body.smalruby-mobile-mode .picker-dialog-bg');
        expect(zIndexOf('body.smalruby-mobile-mode .picker-dialog)')).toBeGreaterThan(bg);
    });

    test('the Picker rules apply only in the mobile mode', () => {
        root.walkRules((rule) => {
            if (rule.selectors.some((s) => s.includes('.picker-dialog'))) {
                rule.selectors.forEach((s) => expect(s).toContain('body.smalruby-mobile-mode'));
            }
        });
    });
});
