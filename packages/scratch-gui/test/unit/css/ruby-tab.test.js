/**
 * @jest-environment node
 */
// ruby-tab.css は、webpack と同じ plugin（postcss-import と postcss-simple-vars）で組み立てる。
// postcss-simple-vars は、定義より前で使った変数を「未定義」としてビルドを落とす。
// 読めなかった貼り付けの帯（#2379）で $language-band-height を定義より前の .editorContainer で使い、
// CI のビルドだけが落ちた（jest は CSS を組み立てないので unit テストでは気付けない）。
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

const RUBY_TAB_CSS = path.resolve(__dirname, '../../../src/containers/ruby-tab/ruby-tab.css');

const compile = () =>
    postcss([postcssImport, postcssSimpleVars]).process(fs.readFileSync(RUBY_TAB_CSS, 'utf8'), {
        from: RUBY_TAB_CSS,
    });

const declOf = (root, selector, prop) => {
    let value = null;
    root.walkRules((rule) => {
        if (rule.selector !== selector) return;
        rule.walkDecls(prop, (decl) => {
            value = decl.value;
        });
    });
    return value;
};

describe('ruby-tab.css', () => {
    test('compiles with the plugins of the webpack build', async () => {
        await expect(compile()).resolves.toBeDefined();
    });

    test('puts the band of a paste to report under the language band', async () => {
        const { root } = await compile();
        expect(declOf(root, '.editorContainer', '--dncl-paste-report-top')).toBe('calc(3rem + 1.75rem)');
        expect(declOf(root, '.editorWrapperWithBand', 'top')).toBe(
            'calc(3rem + 1.75rem + var(--dncl-paste-report-height, 0px))',
        );
    });
});
