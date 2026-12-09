/**
 * @jest-environment node
 */
// 使えないブロックの印（#3261）は、メニューバーのメニュー（「アーテックロボ」の「つないで動かす」など）の下に出す。
// 印は position: fixed で、メニューバー（.menu-bar-position）は z-index で重なりを決めている。
// 印の z-index がメニューバーより上だと、開いたメニューの項目の上に印が重なって押せなくなる。
// jsdom は CSS を当てないので、webpack と同じ plugin で CSS を組み立てて値を比べる。
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

const SRC = path.resolve(__dirname, '../../../src');
const BANNER_CSS = path.join(SRC, 'containers/studuino-unusable-blocks.css');
const GUI_CSS = path.join(SRC, 'components/gui/gui.css');

const zIndexOf = async (file, selector) => {
    const result = await postcss([postcssImport, postcssSimpleVars]).process(fs.readFileSync(file, 'utf8'), {
        from: file,
    });
    let value = null;
    result.root.walkRules((rule) => {
        if (rule.selector !== selector) return;
        rule.walkDecls('z-index', (decl) => {
            value = Number(decl.value);
        });
    });
    return value;
};

describe('studuino-unusable-blocks.css', () => {
    test('the banner sits below the menu bar so its menus can be clicked', async () => {
        const banner = await zIndexOf(BANNER_CSS, '.banner');
        const menuBar = await zIndexOf(GUI_CSS, '.menu-bar-position');
        expect(Number.isFinite(banner)).toBe(true);
        expect(Number.isFinite(menuBar)).toBe(true);
        expect(banner).toBeLessThan(menuBar);
    });
});
