/**
 * 公開してよい原本かを確かめる（標準課題は CC0 で公開する）。
 *
 * assignments/src/ の原本には、公開しない資料（見本プログラム・テスト・教科書の出版社など）への
 * 参照を書かない。このファイルにだけ、その目印の語を並べる（ほかのファイルには書かない）。
 * 描画のスクリプトは PDF を作る前に assertPublic() で原本を検査し、語が残っていたら止まる。
 *
 * 単独でも動く: node assignments/src/check-public.mjs   … assignments/src/ の全部を検査する
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);

// 公開する原本に残ってはいけない語
//   - 教科書の出版社名（教科書の本文・名前は使わない）
//   - 非公開の資料: 期末のテストの案・見本プログラムの置き場
//   - Scratch のキャラクター（CC0 にできない）。スモウルビーのシマラビ・シマネコを使う
export const FORBIDDEN = ['開隆堂', '東京書籍', '教育図書', 'exam.md', '期末試験', 'programs/', 'Abby', 'abby', 'Dee', 'dee-'];

// 単元ごとに足す語。d3 は見本の作品のファイル名も書かない（d2 のルーブリックは作品の形式として .sb3 を書く）
const UNIT_EXTRA = {
    'd3-keisoku-seigyo-10h': ['.sb3'],
};

const TEXT_EXT = new Set(['.html', '.md', '.mjs', '.js', '.py', '.rb', '.json', '.txt', '.css', '.svg']);

const listTextFiles = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
        const p = path.join(dir, d.name);
        if (d.isDirectory()) return d.name === 'out' ? [] : listTextFiles(p);
        return TEXT_EXT.has(path.extname(d.name)) && p !== SELF ? [p] : [];
    });

/**
 * dir の下の文字のファイル（out/ を除く）に、公開してはいけない語が無いかを確かめる。
 * @param {string} dir 検査するディレクトリ（assignments/src/ か、その下の単元）
 * @returns {void} 語が残っていたら例外を投げる
 */
export const assertPublic = (dir) => {
    const found = [];
    for (const file of listTextFiles(dir)) {
        const unit = path.relative(HERE, file).split(path.sep)[0];
        const words = [...FORBIDDEN, ...(UNIT_EXTRA[unit] || [])];
        const text = fs.readFileSync(file, 'utf8');
        const left = words.filter((w) => text.includes(w));
        if (left.length) found.push(`${path.relative(HERE, file)}: ${left.join(', ')}`);
    }
    if (found.length) throw new Error(`not public yet:\n  ${found.join('\n  ')}`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
    assertPublic(HERE);
    console.log('ok: no forbidden words in assignments/src/');
}
