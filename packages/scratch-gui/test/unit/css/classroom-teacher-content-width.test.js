/**
 * @jest-environment node
 */
// The screens of the teacher's class management have one width (#5833 / EPIC #5785 A7): at most 1600px, in the
// middle, decided in one place (.teacher-content on <main>). The fields to type in keep the width they had.
import path from 'path';
import { compileCssFile } from '../../helpers/compile-css.js';

const SRC = path.resolve(__dirname, '../../../src/components');
const SCREENS = [
    '.class-list',
    '.class-list-landing',
    '.board-screen',
    '.class-settings-screen',
    '.teacher-view',
    '.teacher-view.evaluation-screen',
    '.detail-layout',
    '.google-import-screen',
    '.post-assignment-container',
    '.panel-inner-view',
    '.standard-view',
    '.shared-catalog',
];

/**
 * The value of a property in the rules with exactly this selector (outside of media queries), the last one.
 * @param {object} root The postcss root.
 * @param {string} selector The selector.
 * @param {string} prop The property.
 * @returns {string|undefined} The value.
 */
const valueOf = (root, selector, prop) => {
    let value;
    root.walkRules((rule) => {
        if (rule.parent.type !== 'root' || !rule.selectors.includes(selector)) return;
        rule.walkDecls(prop, (decl) => {
            value = decl.value;
        });
    });
    return value;
};

/**
 * The value of a property in the rules with exactly this selector in one media query, the last one.
 * @param {object} root The postcss root.
 * @param {string} params The media query.
 * @param {string} selector The selector.
 * @param {string} prop The property.
 * @returns {string|undefined} The value.
 */
const valueInMedia = (root, params, selector, prop) => {
    let value;
    root.walkAtRules('media', (media) => {
        if (media.params !== params) return;
        media.walkRules((rule) => {
            if (!rule.selectors.includes(selector)) return;
            rule.walkDecls(prop, (decl) => {
                value = decl.value;
            });
        });
    });
    return value;
};
// 75em is 1200px at the usual text size. With larger text in the browser, 10 columns wait until the seats are wide enough.
const WIDE = '(min-width: 1200px) and (min-width: 75em)';
const SHORT_NUMBER = `${WIDE} and (max-width: 87.4375em)`;

describe('the width of the teacher screens (#5833)', () => {
    let modal;
    let teacherModal;

    beforeAll(async () => {
        modal = (await compileCssFile(path.join(SRC, 'classroom-modal/classroom-modal.css'))).root;
        teacherModal = (await compileCssFile(path.join(SRC, 'classroom-teacher-modal/classroom-teacher-modal.css')))
            .root;
    });

    test('<main> keeps 1600px in the middle for the screens', () => {
        expect(valueOf(modal, '.teacher-content', 'padding-right')).toBe('max(1rem, calc((100% - 100rem) / 2))');
        expect(valueOf(modal, '.teacher-content', 'padding-left')).toBe('max(1rem, calc((100% - 100rem) / 2))');
        // .main is in the other file: a padding of its own on the sides wins or loses by the order of the files.
        ['padding', 'padding-right', 'padding-left'].forEach((prop) => {
            expect(valueOf(teacherModal, '.main', prop)).toBeUndefined();
        });
    });

    test.each(SCREENS)('%s has no width of its own', (selector) => {
        expect([undefined, 'none', '100%']).toContain(valueOf(modal, selector, 'max-width'));
    });

    test('the list of the notifications has no width of its own', () => {
        expect(valueOf(teacherModal, '.notifications-page', 'max-width')).toBeUndefined();
    });

    test('the forms keep the width they had', () => {
        expect(valueOf(modal, '.form-view > :not(.close-row)', 'max-width')).toBe('56rem');
        expect(valueOf(modal, '.board-screen .form-group', 'max-width')).toBe('56rem');
        expect(valueOf(modal, '.class-settings-form', 'max-width')).toBe('56rem');
        expect(valueOf(modal, '.class-settings-layout', 'max-width')).toBe('74rem');
        expect(valueOf(modal, '.shared-catalog-filters', 'max-width')).toBe('56rem');
    });

    test('the seats of［いまの様子］are 10 in a row over the whole width from 1200px (#6003)', () => {
        expect(valueInMedia(modal, WIDE, '.presence-grid', 'grid-template-columns')).toBe(
            'repeat(10, minmax(0, 1fr))',
        );
        expect(valueInMedia(modal, WIDE, '.presence-grid-frame', 'max-width')).toBe('none');
    });

    test('the seats show only the number where the words and the tag do not fit in a line (#6003)', () => {
        expect(valueOf(modal, '.presence-seat-short', 'display')).toBe('none');
        expect(valueInMedia(modal, SHORT_NUMBER, '.presence-seat-short', 'display')).toBe('inline');
        expect(valueInMedia(modal, SHORT_NUMBER, '.presence-seat-label', 'position')).toBe('absolute');
    });

    test('under 1200px the seats of［いまの様子］keep the rows they had (#6003)', () => {
        expect(valueOf(modal, '.presence-grid', 'grid-template-columns')).toBe(
            'repeat(auto-fill, minmax(7.5rem, 1fr))',
        );
        expect(valueOf(modal, '.presence-grid-frame', 'max-width')).toBe('56rem');
    });

    test('the mesh count of［いまの様子］stays over the right end of the seats (#5706 A11)', () => {
        expect(valueOf(modal, '.presence-head', 'max-width')).toBe(
            valueOf(modal, '.presence-grid-frame', 'max-width'),
        );
        expect(valueInMedia(modal, WIDE, '.presence-head', 'max-width')).toBe(
            valueInMedia(modal, WIDE, '.presence-grid-frame', 'max-width'),
        );
    });
});
