/**
 * @jest-environment node
 */
// 先生のメンバーの詳細のチャレンジの一覧（#5613）。作品も提出したレッスンの課題では、欄が見出しと一覧の最低の高さより縮むと、
// はみ出した一覧に作品の画像が重なる。画面での重なりは tools/playwright-verify/verify-classroom-return.mjs が測る。
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const CSS = path.resolve(__dirname, '../../../src/components/classroom-modal/classroom-modal.css');
const root = postcss.parse(fs.readFileSync(CSS, 'utf8'));
const rem = (selector, prop) => {
    let value = NaN;
    root.walkRules((rule) => {
        if (rule.parent.type !== 'root' || rule.selector !== selector) return;
        rule.walkDecls(prop, (decl) => {
            value = /^[\d.]+rem$/.test(decl.value) ? parseFloat(decl.value) : NaN;
        });
    });
    return value;
};

test('the lesson part never gets lower than its header and the minimum list', () => {
    const header = rem('.lesson-detail-header', 'line-height') + rem('.lesson-detail-header', 'margin-bottom');
    expect(rem('.lesson-detail', 'min-height')).toBeGreaterThanOrEqual(
        header + rem('.lesson-detail-list', 'min-height'),
    );
});
