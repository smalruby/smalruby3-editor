/**
 * @jest-environment node
 */
// The strip under the practice game of the Smalruby Koshien (#4038): "〈name〉・the stage is hidden." was
// cut with "…" with the middle and small stage. It wraps now, and only a very long name is cut. The strip
// of the console in the Japanese tab keeps one line. The text is laid out by CSS alone, so the rules are
// checked on the compiled CSS.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

const COMPONENTS = path.resolve(__dirname, '../../../src/components');

const compile = async (file) => {
    const from = path.join(COMPONENTS, file);
    const result = await postcss([postcssImport, postcssSimpleVars]).process(fs.readFileSync(from, 'utf8'), { from });
    return result.root;
};

/**
 * The declarations of a class, out of any at-rule (the last value wins).
 * @param {object} root - The compiled CSS.
 * @param {string} className - The class (without the dot).
 * @returns {object} The values by property.
 */
const declsOf = (root, className) => {
    const decls = {};
    root.walkRules((rule) => {
        if (rule.parent.type === 'atrule') return;
        if (!rule.selectors.includes(`.${className}`)) return;
        rule.walkDecls((decl) => {
            decls[decl.prop] = decl.value;
        });
    });
    return decls;
};

describe('the strip under the practice game (#4038)', () => {
    let koshien;
    let japanese;
    beforeAll(async () => {
        koshien = await compile('koshien-right-column/koshien-right-column.css');
        japanese = await compile('japanese-right-column/japanese-right-column.css');
    });

    test('the words wrap and are not cut with "…"', () => {
        const program = declsOf(koshien, 'program');
        expect(program['white-space']).toBe('normal');
        expect(program['text-overflow']).toBeUndefined();
        expect(program.overflow).not.toBe('hidden');
        expect(program['min-width']).toBe('0');
    });

    test('a long name does not widen the column', () => {
        // the box of the words takes the room the link leaves, and its own width does not count
        const program = declsOf(koshien, 'program');
        expect(program.contain).toBe('inline-size');
        expect(program.flex).toBe('1 1 0');
    });

    test('only a very long name is cut, so the strip stays in the column', () => {
        const name = declsOf(koshien, 'name');
        expect(name['max-width']).toBe('100%');
        expect(name.display).toBe('inline-block');
        expect(name.overflow).toBe('hidden');
        expect(name['text-overflow']).toBe('ellipsis');
        expect(name['white-space']).toBe('nowrap');
        // bold, as the name in the strip of the console
        expect(name['font-weight']).toBe(declsOf(japanese, 'name')['font-weight']);
    });

    test('the strip of the console in the Japanese tab keeps one line', () => {
        const program = declsOf(japanese, 'program');
        expect(program['white-space']).toBe('nowrap');
        expect(program['text-overflow']).toBe('ellipsis');
        expect(program.overflow).toBe('hidden');
    });
});
