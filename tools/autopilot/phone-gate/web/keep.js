/*
 * iPhone に残す書きかけの置き場（#6129・J7）。質問の答え・確認の画面・設計の相談（#6297）は Issue ごとに、話したこと（#6298）は話ごとに 1 つずつ。
 * まだ渡していない新しいアイデアは、話の id の代わりに `new` で 1 つ。
 * 残すのは、選んだものの記号・人間の言葉・時刻・番号だけ。質問の文・題・絵など、画面の中身は残さない（D30）。
 * 消すのは、届いたと分かったとき・人間が消したとき・Mac で忘れさせたとき（D29）。期限が切れただけでは消さない（D31）。MIT License
 */
'use strict';
const KEEP = 'autopilot:';
const unkept = new Map(); // localStorage に書けなかった分（この画面を開いているあいだだけ）
const newId = () => crypto.randomUUID();
const isMapped = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** 話は文字の id、ほかは Issue の番号 */
const keepName = (kind, name) => (kind === 'talk' ? String(name) : Number(name));
/** 残っているもの。形が違えば無いのと同じにする */
function keepGet(kind, issue) {
    const key = `${KEEP}${kind}:${issue}`;
    let v = null;
    try {
        v = JSON.parse(unkept.has(key) ? unkept.get(key) : localStorage.getItem(key));
    } catch { /* 壊れている・読めない */ }
    return isMapped(v) && v.issue === keepName(kind, issue) && Number.isInteger(v.round) && (kind !== 'answer' || (isMapped(v.items) && Object.values(v.items).every(isMapped))) ? v : null;
}
/** 残す。@returns {boolean} 閉じても残るか */
function keepPut(kind, issue, v) {
    const key = `${KEEP}${kind}:${issue}`;
    const text = JSON.stringify({ ...v, issue: keepName(kind, issue) });
    try {
        localStorage.setItem(key, text);
        unkept.delete(key);
        return true;
    } catch {
        unkept.set(key, text);
        return false;
    }
}
const keepsSafely = (kind, issue) => !unkept.has(`${KEEP}${kind}:${issue}`);
function keepDrop(kind, issue) {
    const key = `${KEEP}${kind}:${issue}`;
    unkept.delete(key);
    try { localStorage.removeItem(key); } catch { /* 使えない */ }
}
function keepKeys() {
    const out = [...unkept.keys()];
    try {
        for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i));
    } catch { /* 使えない */ }
    return [...new Set(out)].filter((k) => /^autopilot:((answer|look|design):\d+|talk:(new|t-[A-Za-z0-9-]{1,40}))$/.test(k));
}
function keepAll(kind) {
    return keepKeys().filter((k) => k.startsWith(`${KEEP}${kind}:`)).map((k) => keepGet(kind, k.split(':')[2])).filter(Boolean);
}
/** Mac で忘れさせた（D29） */
function keepWipe() {
    for (const k of keepKeys()) keepDrop(...k.split(':').slice(1));
}
/** 開けないときに添える、残っている数 */
function unsentWords() {
    const n = keepKeys().length;
    return n ? `書きかけの答えが ${n} 件、このスマホに残っています。つながると出ます。` : '';
}
