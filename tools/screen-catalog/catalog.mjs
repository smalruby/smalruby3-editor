/**
 * クラス管理の画面カタログ（docs/classroom/screens/）を保つ道具の、判断だけの純粋関数。
 * ファイルの読み書き・プログラムの起動は main.mjs が行う。
 */

/** data-testid を渡す属性・引数の名前（コードの中の書き方） */
const ATTR = /(?:data-testid|dataTestId|testId)\s*(?:=|:)\s*(?:\{\s*)?(?:[\w.!&|() ]+\?\s*)?(["'`])((?:(?!\1).)+)\1/g;

/**
 * コードから、data-testid の名前を取り出す。式で作る名前は、`${` の手前までを頭（prefix）とする。
 * @param {string} source JSX の中身
 * @returns {{names: string[], prefixes: string[]}}
 */
export const testIdsInSource = source => {
    const names = new Set();
    const prefixes = new Set();
    for (const [, , raw] of source.matchAll(ATTR)) {
        const cut = raw.indexOf('${');
        const head = cut < 0 ? raw : raw.slice(0, cut);
        if (!/^[a-z][a-z0-9-]*$/i.test(head) || !head.includes('-')) continue;
        (cut < 0 ? names : prefixes).add(head);
    }
    return {names: [...names].sort(), prefixes: [...prefixes].sort()};
};

/**
 * カタログの 1 ファイルから、部品のファイル名・撮り直しのスクリプト・画像・data-testid を取り出す。
 * data-testid は、見出しが「data-testid」の列と、`data-testid は` で始まる文の中のバッククォートの名前。
 * @param {string} markdown
 * mentioned は、文の中もふくめてバッククォートで書いた全部（足し忘れを見るときは、どこに書いてあってもよい）。
 * @returns {{parts: string[], scripts: string[], images: string[], testIds: string[], mentioned: string[]}}
 */
export const parseCatalog = markdown => {
    const lines = markdown.split('\n');
    const quoted = text => [...text.matchAll(/`([^`]+)`/g)].map(m => m[1]);
    // 頭の箇条書きは、続きの行（字下げ）もふくめて 1 つの項目として読む
    const item = title => {
        const i = lines.findIndex(l => l.startsWith(`- **${title}`));
        if (i < 0) return '';
        let j = i + 1;
        while (j < lines.length && /^ {2}\S/.test(lines[j])) j++;
        return lines.slice(i, j).join('\n');
    };
    const ids = new Set();
    let column = -1;
    for (const line of lines) {
        if (line.startsWith('|')) {
            const cells = line.replace(/\\\|/g, '\u0000').split('|').slice(1, -1);
            const head = cells.findIndex(c => c.trim() === 'data-testid');
            if (head >= 0) column = head;
            else if (column >= 0 && cells[column]) quoted(cells[column].replace(/\u0000/g, '|')).forEach(id => ids.add(id));
        } else {
            column = -1;
            const at = line.indexOf('data-testid は');
            if (at >= 0) quoted(line.slice(at)).forEach(id => ids.add(id));
        }
    }
    const isId = id => /^[a-z][a-z0-9]*(-[A-Za-z0-9{}<>|._]+)+-?$/.test(id) && !/^(data|aria)-/.test(id);
    return {
        parts: [...new Set(quoted(item('部品')).flatMap(q => q.match(/[\w-]+\.jsx\b/g) || []))],
        scripts: [...new Set(item('画像の撮り直し').match(/[\w-]+\.mjs/g) || [])],
        images: [...new Set([...markdown.matchAll(/\(\.\.\/screenshots\/([\w-]+\.png)\)/g)].map(m => m[1]))],
        testIds: [...ids].filter(isId),
        mentioned: [...new Set(quoted(markdown.replace(/^```[\s\S]*?^```/gm, '').replace(/\\\|/g, '|')))],
    };
};

/** `{n}`・`<席>` のような変わる部分の手前まで。無ければ名前そのまま */
const fixedPart = id => id.split(/[{<]/)[0];

/**
 * コードにあって、カタログに無い名前。
 * @param {{names: string[], prefixes: string[]}} source {@link testIdsInSource}
 * @param {string[]} documented docs にある全部の名前（どの画面のものでもよい）
 * @returns {string[]} 式で作る名前は `頭…` の形
 */
export const missingInCatalog = (source, documented) => {
    const heads = documented.map(fixedPart);
    // `point-{S|A|none}` のような書き方は、1 つずつの名前に広げる
    const all = new Set(documented.flatMap(id => {
        const m = /^([^{]*)\{([^{}]*\|[^{}]*)\}$/.exec(id);
        return m ? m[2].split('|').map(v => m[1] + v) : [id];
    }));
    return [
        ...source.names.filter(n => !all.has(n)),
        ...source.prefixes.filter(p => !heads.some(h => h.startsWith(p) || (h.length > 0 && h === p.replace(/-$/, '')))).map(p => `${p}…`),
    ];
};

/**
 * カタログにあって、コードのどこにも見つからない名前。
 * 名前は、部品が `${testId}-prev` のように足して作ることがある。頭と、残りの `-…` の両方がコードにあれば、あるものとみなす
 * （見逃すことはあるが、正しい名前を「無い」と言わない側に倒す）。
 * @param {string[]} testIds
 * @param {string} allSource 画面のコードを全部つないだもの
 * @returns {string[]}
 */
export const unknownInSource = (testIds, allSource) => {
    // `頭-${id}-尾` のように、途中が式の名前
    const middles = [...allSource.matchAll(/`([a-z][a-z0-9-]*-)\$\{[^`]*\}(-[a-z][a-z0-9-]*)`/g)].map(m => [m[1], m[2]]);
    return testIds.filter(id => {
        const name = fixedPart(id).replace(/-$/, '');
        if (allSource.includes(name)) return false;
        if (middles.some(([head, tail]) => id.startsWith(head) && id.endsWith(tail))) return false;
        for (let i = name.lastIndexOf('-'); i > 0; i = name.lastIndexOf('-', i - 1)) {
            const tail = name.slice(i + 1);
            const known = allSource.includes(`}-${tail}`) || allSource.includes(`'${tail}'`) || allSource.includes(`${tail}:`);
            if (known && allSource.includes(name.slice(0, i))) return false;
        }
        return true;
    });
};

/**
 * 撮り直した画像を、前の画像のままにするか。描画のわずかなゆれだけなら前のままにして、差分を増やさない。
 * @param {{width: number, height: number}} before
 * @param {{width: number, height: number}} after
 * @param {number} changedPixels 違う点の数（大きさが同じときだけ意味がある）
 * @param {number} [threshold] 変わったとみなす割合
 * @returns {boolean}
 */
export const keepOldImage = (before, after, changedPixels, threshold = 0.0005) =>
    before.width === after.width &&
    before.height === after.height &&
    changedPixels / (before.width * before.height) < threshold;
