'use strict';
// AI が作ったページ（自分たちの HTML）から、テストで見る所を文字の位置で取り出す。
// 正規表現で <script> や <!-- --> を探すと、CodeQL が「HTML の取りのぞきに使うには甘い」と止めるので使わない。

/** open と close にはさまれた所の、始まりと終わりの位置。無ければ null */
function findBetween(text, open, close, from = 0) {
    const at = text.indexOf(open, from);
    if (at < 0) return null;
    const start = at + open.length;
    const end = text.indexOf(close, start);
    if (end < 0) throw new Error(`${open} が閉じていない`);
    return { start, end, next: end + close.length };
}

/** 始めのタグが open とぴったり同じ script の中身を、前から順に全部 */
function scriptsOf(html, open = '<script>') {
    const out = [];
    for (let m = findBetween(html, open, '</script>'); m; m = findBetween(html, open, '</script>', m.next)) out.push(html.slice(m.start, m.end));
    return out;
}

/** 始めのタグが open とぴったり同じ、1 つめの script の中身。無ければ落とす */
function scriptOf(html, open = '<script>') {
    const [first] = scriptsOf(html, open);
    if (first === undefined) throw new Error(`${open} が無い`);
    return first;
}

/** コメントを改行に替えた文。閉じていないコメントは、そのまま残す */
function withoutComments(text) {
    const [head, ...rest] = text.split('<!--');
    return rest.reduce((out, part) => {
        const end = part.indexOf('-->');
        return out + (end < 0 ? `<!--${part}` : `\n${part.slice(end + 3)}`);
    }, head);
}

module.exports = { scriptsOf, scriptOf, withoutComments };
