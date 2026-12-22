/**
 * @jest-environment node
 */
// 関連する教材のカルーセルの点の色（#3289）。見せていない点が薄い青の地に溶けると、教材が 2 つ以上あることに気づけない。
// 値の決まりは docs/design-system/components/carousel.md の「1 行の小さなカルーセル」。
import fs from 'fs';
import path from 'path';
import { contrastRatio, relativeLuminance } from '../helpers/color-contrast.js';

const css = fs.readFileSync(
    path.resolve(__dirname, '../../../src/components/lesson-materials/lesson-materials.css'),
    'utf8',
);

/** CSS の `$name: hsla(h, s%, l%, 1);` を読み、sRGB の 0〜1 の値にする。 */
const rgbOf = (name) => {
    const m = css.match(new RegExp(`\\$${name}:\\s*hsla\\((\\d+), (\\d+)%, (\\d+)%, 1\\)`));
    if (!m) throw new Error(`$${name} is not found`);
    const [h, s, l] = [Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100];
    const a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map((n) => {
        const k = (n + h / 30) % 12;
        return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    });
};

const luminance = (name) => relativeLuminance(rgbOf(name));

const contrast = (a, b) => contrastRatio(rgbOf(a), rgbOf(b));

describe('the dots of the related materials (#3289)', () => {
    // WCAG 2.2 の 1.4.11（文字でない部品の明暗比）
    test('a dot that is not shown stands out from the background (3:1)', () => {
        expect(contrast('materials-dot', 'materials-bg')).toBeGreaterThanOrEqual(3);
    });

    test('the current dot is darker than the others', () => {
        expect(luminance('materials-ink')).toBeLessThan(luminance('materials-dot'));
        expect(contrast('materials-ink', 'materials-dot')).toBeGreaterThanOrEqual(1.5);
    });
});
