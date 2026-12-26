// 色の明暗比（WCAG 2.x の contrast ratio）を測る。色は sRGB の 0〜1 の値の組 [r, g, b] で渡す。

/**
 * `#rrggbb` を sRGB の 0〜1 の値にする。
 * @param {string} hex - 色（`#rrggbb`）。
 * @returns {number[]} [r, g, b]。
 */
export const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * 相対輝度（0 = 黒、1 = 白）。
 * @param {number[]} rgb - [r, g, b]（0〜1）。
 * @returns {number} 相対輝度。
 */
export const relativeLuminance = (rgb) =>
    rgb
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

/**
 * 2 つの色の明暗比（1〜21）。順番は問わない。
 * @param {number[]} a - [r, g, b]（0〜1）。
 * @param {number[]} b - [r, g, b]（0〜1）。
 * @returns {number} 明暗比。
 */
export const contrastRatio = (a, b) => {
    const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};
