// 標準課題の年度版（#5551）を、ページを作るスクリプト（pages/build.mjs）とビルド（packages/scratch-gui/webpack.config.js）
// から使うためのもの。決まりの正は packages/scratch-gui/src/lib/standard-assignment-editions.js の 1 か所だけで、
// ここには決まりを書かない（そのファイルを文字として読み、ページに埋めこむ・ここで動かす）。
// CommonJS なのは webpack.config.js が require するため。
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RULES = path.resolve(ROOT, '../packages/scratch-gui/src/lib/standard-assignment-editions.js');

// 決まりのファイルを、行の頭の const ごとに分ける（名前 → 文）。コメントと export は外す
const declarations = () => {
    const code = fs
        .readFileSync(RULES, 'utf8')
        .replace(/\/\*\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*\n/gm, '')
        .replace(/^export /gm, '');
    return new Map(
        code
            .split(/^(?=const )/m)
            .filter((text) => text.startsWith('const '))
            .map((text) => [text.match(/^const (\w+)/)[1], text.trim()]),
    );
};

/**
 * 決まりの関数を、そのまま動く JavaScript の文字にする。使わないもの（CI だけが使う検査など）は入れない。
 * @param {Array<string>} names - 使う関数の名前。
 * @returns {string} 関数と、それが使うものの宣言。
 */
const editionsSource = (names) => {
    const all = declarations();
    const used = new Set();
    const add = (name) => {
        if (used.has(name)) return;
        used.add(name);
        (all.get(name).match(/\w+/g) || []).filter((word) => all.has(word)).forEach(add);
    };
    names.forEach((name) => {
        if (!all.has(name)) throw new Error(`${name} is not in ${RULES}`);
        add(name);
    });
    return [...all.keys()]
        .filter((name) => used.has(name))
        .map((name) => all.get(name))
        .join('\n');
};

/**
 * 決まりの関数を、node で動かせる形で返す。
 * @param {Array<string>} names - 使う関数の名前。
 * @returns {object} 名前 → 関数。
 */
const loadEditions = (names) => new Function(`${editionsSource(names)}\nreturn {${names.join(',')}};`)();

/**
 * 年度を付けた別名（`chat` → `chat-2026`）で、もう 1 か所に置く単元のフォルダ。
 * @returns {Array<{unit: string, alias: string}>} 目録の順。名前がもう年度で終わる単元は入らない。
 */
const aliasFolders = () => {
    const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'index.json'), 'utf8'));
    const { unitAlias } = loadEditions(['unitAlias']);
    return index.units.map((u) => ({ unit: u.name, alias: unitAlias(u) })).filter(({ alias }) => alias);
};

module.exports = { editionsSource, loadEditions, aliasFolders };
