/**
 * @jest-environment node
 */
// The notice of a new version is after the last tab (docs/menu-bar/README.md「新しい版の知らせ」).
// The tab list was 250px wide while the tabs overflowed it, so what comes after the tab list went
// under the tabs. The tab list is as wide as its tabs, so the notice starts after the last one.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const SRC = path.resolve(__dirname, '../../../src');
const read = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');

/**
 * Find the declarations outside a media query of the rules with the selector.
 * @param {string} file The CSS file, from src.
 * @param {string} selector The exact selector.
 * @returns {object} The property → value of the rule (empty when there is no rule).
 */
const declarationsOf = (file, selector) => {
    const result = {};
    postcss.parse(read(file)).walkRules((rule) => {
        if (rule.parent.type === 'atrule' || !rule.selectors.includes(selector)) return;
        rule.walkDecls((decl) => {
            result[decl.prop] = decl.value;
        });
    });
    return result;
};

describe('the place of the notice of a new version', () => {
    test('the slot comes right after the tab list', () => {
        const gui = read('components/gui/gui.jsx');
        const slot = gui.indexOf('<UpdateNotificationSlot />');
        expect(slot).toBeGreaterThan(gui.indexOf('</TabList>'));
        expect(slot).toBeLessThan(gui.indexOf('className={styles.legalLinks}'));
    });

    test('the tab list is as wide as its tabs', () => {
        expect(declarationsOf('components/gui/gui.css', '.tab-list-container .tab-list').width).toBe('max-content');
    });

    test('the notice stays under the opened menus of the menu bar', () => {
        const zIndex = declarationsOf('components/update-notification/update-notification.css', '.slot')['z-index'];
        expect(Number(zIndex)).toBe(1);
    });
});
