'use strict';
// 手順書を、worker が読む形（本体 + 要るときに読む parts/）でテストに渡す。
const fs = require('fs');
const path = require('path');

const PROMPTS = path.join(__dirname, '..', '..', 'prompts');

/** 手順書が指す `parts/<名前>.md` の名前 */
function partsOf(file) {
    const s = fs.readFileSync(path.join(PROMPTS, file), 'utf8');
    return [...new Set([...s.matchAll(/`parts\/([\w-]+\.md)`/g)].map((m) => m[1]))];
}

/** 手順書の本体に、指している parts をつないだ全文 */
function readPromptWithParts(file) {
    return [file, ...partsOf(file).map((p) => path.join('parts', p))]
        .map((f) => fs.readFileSync(path.join(PROMPTS, f), 'utf8')).join('\n');
}

/** prompts/ の下の全部の .md（parts/ を含む・PROMPTS からの相対パス） */
function allPromptFiles() {
    return fs.readdirSync(PROMPTS, { recursive: true }).map(String).filter((f) => f.endsWith('.md'));
}

module.exports = { PROMPTS, partsOf, readPromptWithParts, allPromptFiles };
