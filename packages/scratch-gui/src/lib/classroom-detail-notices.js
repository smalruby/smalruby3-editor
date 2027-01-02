/**
 * 課題の画面の下の 1 段（#6320）に、知らせをいくつ出すか。2 段にはしない。
 * 先に並ぶものほど大事なので、後ろの短いものを先に出すことはしない。1 つめは、入らなくても出す（文が「…」で切れる）。
 * @param {object} params - params
 * @param {Array<number>} params.widths - 知らせを切らずに並べたときの幅（px・出す順）
 * @param {number} params.available - 段の幅（px）。0 は、まだ描かれていない
 * @param {number} params.gap - 知らせのあいだ（px）
 * @param {number} params.moreWidth - 「ほか N 件」のボタンの幅（px）
 * @returns {number} 段に出す数
 */
const countFittingNotices = ({ widths, available, gap, moreWidth }) => {
    const total = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
    if (!available || total <= available) return widths.length;
    const room = available - moreWidth;
    let used = 0;
    let count = 0;
    for (const width of widths) {
        used += width + gap;
        if (used > room) break;
        count += 1;
    }
    return Math.max(1, count);
};

export { countFittingNotices };
