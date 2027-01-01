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
});
