/**
 * @jest-environment node
 */
// The「✕ ＋ 課題名」row of the assignment screen keeps its height on every tab (EPIC #5785). The row is an item of
// the column (.detail-layout): when the description tab is long, a row that shrinks gets lower than on the other
// tabs, and the name and the tabs under it jump when the teacher changes the tab.
import path from 'path';
import { compileCssFile } from '../../helpers/compile-css.js';

const CSS = path.resolve(__dirname, '../../../src/components/classroom-modal/classroom-modal.css');

describe('the ✕ row of the assignment screen', () => {
    test('should not shrink in the column of the assignment screen', async () => {
        const { root } = await compileCssFile(CSS);
        const values = [];
        root.walkRules('.detail-layout > .close-row', (rule) => {
            rule.walkDecls('flex-shrink', (decl) => values.push(decl.value));
        });
        expect(values).toEqual(['0']);
    });

    test('should keep the end of the row in place, not seen, under the question', async () => {
        const { root } = await compileCssFile(CSS);
        const declsOf = (selector) => {
            const decls = {};
            root.walkRules((rule) => {
                if (rule.parent.type !== 'root' || !rule.selectors.includes(selector)) return;
                rule.walkDecls((decl) => {
                    decls[decl.prop] = decl.value;
                });
            });
            return decls;
        };
        // Both are in one cell of the grid, so the row is as high as the higher one.
        expect(declsOf('.close-row-end-asking')).toMatchObject({ display: 'grid' });
        expect(declsOf('.close-row-end-asking > *')).toMatchObject({ 'grid-area': '1 / 1' });
        // Hidden with its size kept; it cannot be pressed or focused either.
        expect(declsOf('.close-row-end-asking > .close-row-end-content')).toMatchObject({
            display: 'flex',
            visibility: 'hidden',
        });
    });
});
