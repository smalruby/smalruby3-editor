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

/** open と close にはさまれた 1 つめの所の、タグの外の文。無い・閉じていなければ落とす */
function textBetween(html, open, close) {
    const m = findBetween(html, open, close);
    if (!m) throw new Error(`${open} が無い`);
    const [head, ...rest] = html.slice(m.start, m.end).split('<');
    return rest.reduce((out, part) => {
        const end = part.indexOf('>');
        if (end < 0) throw new Error(`<${part} が閉じていない`);
        return out + part.slice(end + 1);
    }, head);
}

/**
 * テストのソースから、<script> の中身を取り出す正規表現・タグを消す置きかえ・コメントを探す正規表現の行番号を返す（#6068）。
 * 同じ指摘で PR が 2 回続けて止まったので、CodeQL より先に手元のテストで気づくため。
 * 「<script が無いこと」や、決まった目印のコメントがあることを確かめるだけの正規表現は、CodeQL も止めないので数えない。
 */
function htmlRegexpLines(source) {
    return source.split('\n').flatMap((line, i) => {
        const low = line.toLowerCase();
        const open = low.indexOf('<script');
        const takesScript = open >= 0 && low.indexOf('<\\/script', open) > 0; // 正規表現の中だけ、/ の前に \ が付く
        const dropsTags = /\.replace(?:All)?\(\/<(?:\\\/\??)?\[\^<?>\]/.test(line);
        const findsComments = /\/(?:-->\/|<!--\[)/.test(line); // --> だけを見る形と、コメントを丸ごと取る形
        return takesScript || dropsTags || findsComments ? [i + 1] : [];
    });
}

module.exports = { scriptsOf, scriptOf, withoutComments, textBetween, htmlRegexpLines };
