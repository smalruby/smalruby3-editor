// === Smalruby: This file is Smalruby-specific (answer problems: the bands of time under a table) ===
// 時間の帯の図の計算（純粋関数）。書いた値（書く欄でない所は、表に見えている値）だけで描く。
// 正しい値を使うのは、目盛りの右端を決めるときだけで、切りのよい数に丸める（図から答えが分からないように）。
import { formatValue, readNumber } from './read-answer';

/** 図に出す目盛りの間の数の上限。 */
const MAX_STEPS = 8;
/** いちばん細い帯の幅（%）。長さが 0 でも、図の外の時刻でも、あることが分かるように。 */
const MIN_WIDTH = 0.5;
/** 帯の中の時刻の、1 文字の幅と左右の余り（%。右の列の幅は決まっている）。 */
const LETTER_WIDTH = 2;
const LABEL_SPACE = 2;

/**
 * 目盛りの間。5・10・20・50・100 …のうち、多くなりすぎない、いちばん細かいもの。
 * @param {number} last - いちばん遅い終わり。
 * @returns {{step: number, end: number}} 間と、右端（`last` より大きい、間の 2 倍の倍数）。
 */
const scaleOf = (last) => {
    for (let unit = 1; ; unit *= 10) {
        for (const step of [5 * unit, 10 * unit, 20 * unit]) {
            const end = Math.ceil((last + 1) / (2 * step)) * 2 * step;
            if (end / step <= MAX_STEPS) return { step, end };
        }
    }
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// 帯の外に書く時刻の場所。右に入らないときは、左に書く
const besideOf = ({ left, width, label }) => {
    const need = label.length * LETTER_WIDTH + LABEL_SPACE;
    if (width >= need) return null;
    const right = left + width;
    return right + need <= 100 ? { left: right } : { right: 100 - left };
};

/**
 * 帯の図に描くもの。場所と幅は、図の幅の %。
 * @param {object} panel - 問題のデータに書いたもの。
 * @param {number} panel.name - 行の名前の列の番号（0 から）。
 * @param {string} [panel.nameSuffix] - 名前の後ろに付ける言葉。
 * @param {number} panel.mark - 来た時刻の列の番号。
 * @param {number} panel.from - 始まりの列の番号。
 * @param {number} panel.to - 終わりの列の番号。
 * @param {object} model - 答え合わせと描くのに使うもの（`fields` と、`table` か `filledTable`）。
 * @param {object} values - 書いた答え（欄の key → 文字）。
 * @returns {{ticks: Array<object>, rows: Array<object>}} 目盛り `{value, left}` と、行 `{name, band}`。`band` は、時刻
 *   （`mark` `from` `to`）・帯の場所（`left` `width`）・帯に書く時刻（`label`）・帯の外に書くときの場所（`beside`）・
 *   待ち（`wait`）。3 つの時刻がそろわない行と、終わりが始まりより前の行は null。
 */
export const bandsOf = (panel, model, values) => {
    const { rows } = model.table || model.filledTable;
    const written = new Set(model.fields.map(({ key }) => key));
    const { step, end } = scaleOf(Math.max(0, ...rows.map((cells) => cells[panel.to]).filter(Number.isFinite)));
    const placeOf = (time) => clamp((time / end) * 100, 0, 100);
    const bandOf = (cellAt) => {
        const [mark, from, to] = [panel.mark, panel.from, panel.to].map(cellAt);
        if (![mark, from, to].every(Number.isFinite) || to < from) return null;
        const left = Math.min(placeOf(from), 100 - MIN_WIDTH);
        const width = Math.max(placeOf(to) - left, MIN_WIDTH);
        const label = `${formatValue(from)}〜${formatValue(to)}`;
        const waitLeft = placeOf(mark);
        return {
            mark: formatValue(mark),
            from: formatValue(from),
            to: formatValue(to),
            left,
            width,
            label,
            beside: besideOf({ left, width, label }),
            wait: from > mark && left > waitLeft ? { left: waitLeft, width: left - waitLeft } : null,
        };
    };
    return {
        ticks: Array.from({ length: end / step + 1 }, (_, i) => ({ value: i * step, left: placeOf(i * step) })),
        rows: rows.map((cells, row) => {
            const cellAt = (col) => {
                const key = `${row}-${col}`;
                return written.has(key) ? readNumber(values[key] || '') : cells[col];
            };
            const name = cellAt(panel.name);
            return {
                name: name === null ? '' : `${formatValue(name)}${panel.nameSuffix || ''}`,
                band: bandOf(cellAt),
            };
        }),
    };
};
