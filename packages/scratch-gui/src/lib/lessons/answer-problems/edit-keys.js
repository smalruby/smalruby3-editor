// === Smalruby: This file is Smalruby-specific (answer problems: the keys of the field to write a program) ===
// プログラムを書く欄で、Tab・Enter・Backspace を押したときの直し方（純粋関数）。
const INDENT = '    ';

const lineStart = (text, at) => text.lastIndexOf('\n', at - 1) + 1;

/**
 * キーを押したときの直し方。
 * @param {string} key - `KeyboardEvent.key`。
 * @param {{text: string, start: number, end: number}} field - 欄の文と、選んでいる所（カーソルなら同じ位置）。
 * @returns {?{from: number, to: number, insert: string, start: number, end: number}} `from` から `to` までを `insert` に
 *   替え、`start` から `end` までを選ぶ。ふつうの動きに任せるキーは null。
 */
export const editForKey = (key, { text, start, end }) => {
    const replace = (from, to, insert) => ({
        from,
        to,
        insert,
        start: from + insert.length,
        end: from + insert.length,
    });
    if (key === 'Tab') {
        if (start === end) return replace(start, end, INDENT);
        // 選んだ行を、まとめて 1 段下げる
        const from = lineStart(text, start);
        const lineEnd = text.indexOf('\n', end - 1);
        const to = lineEnd < 0 ? text.length : lineEnd;
        const insert = text.slice(from, to).replace(/^(?=.)/gm, INDENT);
        return { from, to, insert, start: from, end: from + insert.length };
    }
    const before = text.slice(lineStart(text, start), start);
    if (key === 'Enter') {
        // 前の行と同じ字下げ。「:」で終わる行のあとは、もう 1 段
        const deeper = /[:：]\s*$/.test(before) ? INDENT : '';
        return replace(start, end, `\n${before.match(/^\s*/)[0]}${deeper}`);
    }
    if (key === 'Backspace' && start === end && /^ {2,}$/.test(before)) {
        const extra = before.length % INDENT.length || INDENT.length;
        return replace(start - extra, end, '');
    }
    return null;
};
