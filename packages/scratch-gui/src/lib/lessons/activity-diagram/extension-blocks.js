// 拡張機能のブロック（甲子園・micro:bit・メッシュなど）の文を、VM が読みこんだ拡張機能の情報から引く。
// 拡張機能のブロックの文は scratch-blocks の Msg に無いので、Msg だけでは opcode のまま図に出てしまう（#3610）。
// VM の `runtime._blockInfo` は、拡張機能ごとに scratch-blocks へ渡すブロックの JSON（パレットに出ているのと
// 同じ、いまの言語の文 `message0` と穴 `args0`）と ▼ のメニューの JSON を持つので、それを opcode で引けるようにする。

/**
 * 拡張機能の情報（`runtime._blockInfo`）から、opcode → ブロックの JSON の表を作る。
 * ▼ のメニューのシャドウ（`<拡張機能>_menu_<名前>`）も同じ表に入れる。
 * @param {?Array<object>} categoryInfos - VM の `runtime._blockInfo`。
 * @returns {function(string): ?{json: object, hat: boolean}} opcode → ブロックの情報（知らない opcode は null）。
 */
export const extensionBlocksOf = (categoryInfos) => {
    const table = new Map();
    (categoryInfos || []).forEach((category) => {
        (category.blocks || []).forEach((block) => {
            const json = block && block.json;
            if (!json || typeof json.type !== 'string') return;
            const blockType = block.info && block.info.blockType;
            table.set(json.type, { json, hat: blockType === 'hat' || blockType === 'event' });
        });
        (category.menus || []).forEach((menu) => {
            const json = menu && menu.json;
            if (!json || typeof json.type !== 'string') return;
            table.set(json.type, { json, hat: false });
        });
    });
    return (opcode) => table.get(opcode) || null;
};

/**
 * 拡張機能の情報が変わったか（読みこんだ・言語が変わった）を見分ける短い名前。図を覚えておくキーに使う。
 * @param {?Array<object>} categoryInfos - VM の `runtime._blockInfo`。
 * @returns {string} 名前（拡張機能が無ければ空）。
 */
export const extensionBlocksSignature = (categoryInfos) => {
    const text = (categoryInfos || [])
        .map((category) =>
            [
                category.id,
                ...(category.blocks || []).map((block) => {
                    const json = (block && block.json) || {};
                    return `${json.type}:${json.message0 || ''}`;
                }),
            ].join('\n'),
        )
        .join('\n\n');
    if (text === '') return '';
    // 文そのものは長いので、短い数（djb2）にする
    let hash = 5381;
    for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    return `${(categoryInfos || []).map((category) => category.id).join(',')}#${(hash >>> 0).toString(36)}`;
};

/**
 * ▼ の値を、メニューの項目の文（いまの言語）にする。項目に無い値は null。
 * @param {object} arg - 穴の JSON（`field_dropdown`）。
 * @param {string} raw - ▼ の値。
 * @returns {?string} 項目の文。
 */
export const dropdownText = (arg, raw) => {
    if (!arg || !Array.isArray(arg.options)) return null;
    const option = arg.options.find((one) => Array.isArray(one) && String(one[1]) === String(raw));
    return option ? String(option[0]) : null;
};

/**
 * ブロックの JSON の文（`message0`、`message1`、…）の穴 `%n` に、`fill(arg)` の文を入れてつなげる。
 * アイコン・区切り線・中に入れるブロックの穴（`input_statement`）は書かない。
 * @param {object} json - ブロックの JSON。
 * @param {function(object): string} fill - 穴の JSON → 文。
 * @returns {string} 文。
 */
export const extensionBlockText = (json, fill) => {
    const lines = [];
    for (let n = 0; typeof json[`message${n}`] === 'string'; n++) {
        const args = json[`args${n}`] || [];
        lines.push(
            json[`message${n}`].replace(/%(\d+)/g, (match, i) => {
                const arg = args[Number(i) - 1];
                if (!arg) return '';
                if (arg.type === 'field_image' || arg.type === 'field_vertical_separator') return '';
                if (arg.type === 'input_statement') return '';
                return fill(arg);
            }),
        );
    }
    return lines.join(' ').replace(/\s+/g, ' ').trim();
};
