'use strict';
/**
 * monitor-design-queue.js — 「次に設計する EPIC」の並びと言葉の純粋関数（#6124・EPIC #6012 の G1・G2）。
 *
 * 並びはここの {@link designQueue} の 1 か所で決める。作業机の欄も、右の「EPIC の流れ」の「設計の順番 N 番め」も、
 * `flowModel` がこれで並べたものを使う（左と右で順番が食い違わない）。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （一緒に埋め込む関数は呼んでよい）。I/O・`Date.now()` は持ち込まない。
 */

/**
 * 設計を待つ EPIC を、ビューの順に並べる。ビューに無いものは、黙って消さずに、終わりに番号の順で足す（D30）。
 * @param {object[]} cards 設計を待つ EPIC（issue を持つ）
 * @param {number[]|null} numbers ビューの並び。1 度も読めていなければ null（番号の順に並べ、順番は言わない）
 * @returns {object[]} cards の写しに { rank: 設計を待つものの中で上から何番めか（分からない・ビューに無いなら null）, place: 画面の言葉 } を足したもの
 */
function designQueue(cards, numbers) {
    const known = Array.isArray(numbers);
    const at = (c) => (known ? numbers.indexOf(c.issue) : -1);
    const inView = cards.filter((c) => at(c) >= 0).sort((a, b) => at(a) - at(b));
    const rest = cards.filter((c) => at(c) < 0).sort((a, b) => a.issue - b.issue);
    return inView.map((c, i) => Object.assign({}, c, { rank: i + 1, place: i ? '上から ' + (i + 1) + ' 番め' : 'ビューのいちばん上' }))
        .concat(rest.map((c) => Object.assign({}, c, { rank: null, place: known ? 'ビューに無い' : '' })));
}

/**
 * 欄の頭に出す文: いつ読んだ順番か・読めなかったこと・並びが空なこと（D28・D30）。
 * @param {object|null} order GET /board の designOrder { numbers, at, error, failedAt }。設定 designView が無ければ null
 * @param {{rows:object[], now:number}} o rows は designQueue の結果（探す欄で絞る前）
 * @returns {{read:string, problem:string, empty:string}} 出さないものは空の文字
 */
function designOrderNotes(order, o) {
    const now = new Date(o.now);
    const clock = (ms) => {
        const t = new Date(ms);
        const day = t.toDateString() === now.toDateString() ? '' : (t.getMonth() + 1) + '/' + t.getDate() + ' ';
        return day + t.getHours() + ':' + String(t.getMinutes()).padStart(2, '0');
    };
    const known = Boolean(order && Array.isArray(order.numbers));
    const failed = order && order.error ? (order.failedAt ? clock(order.failedAt) + ' に、' : '') + 'GitHub のビューを読めませんでした。' : '';
    const problem = !order ? 'どのビューの順に並べるかが決まっていません（設定 designView）。番号の順に出しています'
        : !known ? failed + 'ビューの順番は、まだ 1 度も読めていません。番号の順に出しています'
            : failed ? failed + '前に読めた順番で出しています' : '';
    const empty = !o.rows.length ? 'いま、設計を待っている EPIC はありません'
        : known && o.rows.every((r) => r.rank == null) ? 'ビューの並びに、設計前の EPIC はありません。番号の順に出しています' : '';
    return { read: known && order.at ? clock(order.at) + ' に読んだ順番' : '', problem, empty };
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const DESIGN_QUEUE_CLIENT_FNS = [designQueue, designOrderNotes];

module.exports = { designQueue, designOrderNotes, DESIGN_QUEUE_CLIENT_FNS };
