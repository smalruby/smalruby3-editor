// Ruby のメソッドのブロック（`"10:3".split(":")` など。smalrubyRuby 拡張機能）と「戻り値」のブロックの組を調べる
// 純粋関数。値を返すメソッドの呼び出しは、変換すると「メソッドのブロック（命令）→ 次のブロックの穴に 戻り値」と
// いくつかのブロックに分かれる。図では 1 つの文にまとめて書くので、どの「戻り値」がどのメソッドの値かと、
// 図に出さないメソッドのブロックを求める（#4726）。
// 「戻り値」は最後に動いたメソッドの値なので、すぐ次のブロックだけが読むときにまとめる。

const METHOD_OPCODES = ['smalrubyRuby_stringMethod', 'smalrubyRuby_arrayMethod', 'smalrubyRuby_hashMethod'];
// 「リスト [a] を戻り値にする」（`$a = "10:3".split(":")`・#5039）。「戻り値」の穴が無く、ブロックそのものが戻り値を読む
export const SET_LIST_OPCODE = 'smalrubyRuby_setListToReturnValue';
const RETURN_VALUE_OPCODES = ['smalrubyRuby_returnValue', 'smalrubyRuby_returnValueTruthy'];

/**
 * メソッドのブロックか。
 * @param {?object} block - ブロック。
 * @returns {boolean} メソッドのブロックか。
 */
export const isMethodBlock = (block) => Boolean(block) && METHOD_OPCODES.includes(block.opcode);

/**
 * 「戻り値」のブロックか。
 * @param {?object} block - ブロック。
 * @returns {boolean} 「戻り値」のブロックか。
 */
export const isReturnValueBlock = (block) => Boolean(block) && RETURN_VALUE_OPCODES.includes(block.opcode);

/**
 * メソッドの名前（▼ の値）。
 * @param {object} block - メソッドのブロック。
 * @returns {string} 名前。
 */
export const methodNameOf = (block) => (block.fields && block.fields.METHOD ? String(block.fields.METHOD.value) : '');

// 値の穴（中に入れるブロックの穴 SUBSTACK は除く）に入っているブロックの id
export const valueInputIds = (block) =>
    Object.keys(block.inputs || {})
        .filter((name) => !name.startsWith('SUBSTACK'))
        .map((name) => block.inputs[name].block || block.inputs[name].shadow);

// 中に入れるブロックの穴（SUBSTACK）の、はじめのブロックの id
const substackIds = (block) =>
    Object.keys(block.inputs || {})
        .filter((name) => name.startsWith('SUBSTACK'))
        .map((name) => block.inputs[name].block);

/**
 * ブロックの値の穴にある「戻り値」（穴の中の穴も見る）。戻り値をリストに入れるブロックは、そのブロック。
 * @param {object} blocks - id → VM 形式のブロック。
 * @param {object} block - 見るブロック。
 * @returns {Array<string>} 「戻り値」の id。
 */
export const returnValueIdsIn = (blocks, block) => {
    if (block.opcode === SET_LIST_OPCODE) return [block.id];
    return valueInputIds(block).flatMap((id) => {
        if (!blocks[id]) return [];
        return isReturnValueBlock(blocks[id]) ? [id] : returnValueIdsIn(blocks, blocks[id]);
    });
};

// 並びの中で、次のメソッドが動く前に「戻り値」を読むブロックがあるか（中に入れたブロックも見る）
const readsReturnValue = (blocks, firstId, seen = new Set()) => {
    for (let id = firstId; id && blocks[id] && !seen.has(id); id = blocks[id].next) {
        seen.add(id);
        if (returnValueIdsIn(blocks, blocks[id]).length > 0) return true;
        if (isMethodBlock(blocks[id])) return false;
        if (substackIds(blocks[id]).some((one) => readsReturnValue(blocks, one, seen))) return true;
    }
    return false;
};

const lastOf = (blocks, firstId) => {
    const seen = new Set();
    let id = firstId;
    while (id && blocks[id] && blocks[id].next && !seen.has(id)) {
        seen.add(id);
        id = blocks[id].next;
    }
    return id && blocks[id] ? id : null;
};

/**
 * メソッドのブロックと「戻り値」の組を求める。
 * @param {object} blocks - id → VM 形式のブロック。
 * @returns {{sources: Map<string, string>, folded: Set<string>}} sources = 「戻り値」の id → その値を返すメソッドの
 *   ブロックの id。folded = 図に出さない（読むブロックの文にまとめた）メソッドのブロックの id。
 */
export const methodCallsOf = (blocks) => {
    const all = blocks || {};
    const sources = new Map();
    const folded = new Set();
    const loops = [];
    Object.keys(all).forEach((id) => {
        const method = all[id];
        const reader = isMethodBlock(method) ? all[method.next] : null;
        if (!reader) return;
        const readers = returnValueIdsIn(all, reader);
        if (readers.length === 0) return;
        // 待つあいだメソッドは動きなおさないので、「〜まで待つ」の条件にはまとめない
        if (reader.opcode === 'control_wait_until') return;
        // あとのブロックも同じ「戻り値」を読むなら、箱を消すと何の値か分からなくなるので、まとめない
        // （読むのがメソッドなら、あとの「戻り値」はそのメソッドの値）
        const later = isMethodBlock(reader) ? [] : [...substackIds(reader), reader.next];
        if (later.some((one) => readsReturnValue(all, one))) return;
        if (reader.opcode === 'control_repeat_until') {
            loops.push({ id, reader, readers });
            return;
        }
        readers.forEach((one) => sources.set(one, id));
        folded.add(id);
    });

    // 同じ呼び出しかを比べるための文字列（id は比べない）
    const signature = (id) => {
        const block = all[id];
        if (!block) return null;
        if (sources.has(id)) return signature(sources.get(id));
        return [
            block.opcode,
            Object.keys(block.fields || {}).map((name) => [name, String(block.fields[name].value)]),
            valueInputIds(block).map(signature),
        ];
    };
    // 「〜までくり返す」の条件は毎回計算しなおす。変換は、同じ呼び出しを本体の終わりにもう一度置くので、
    // 本体の終わりが同じ呼び出しのときだけ、両方を条件の文にまとめる
    loops.forEach(({ id, reader, readers }) => {
        const substack = reader.inputs && reader.inputs.SUBSTACK;
        const last = substack ? lastOf(all, substack.block) : null;
        if (!isMethodBlock(all[last])) return;
        if (JSON.stringify(signature(last)) !== JSON.stringify(signature(id))) return;
        readers.forEach((one) => sources.set(one, id));
        folded.add(id);
        folded.add(last);
    });
    return { sources, folded };
};
