/**
 * @jest-environment node
 */
// ［いまの様子］の課題の色（#3581）。席を押すと課題詳細のメンバータブへ移るので、そこで座席の状態を表す色
// （参加済み=青・提出済み=緑・返却=だいだい・始めていない=灰）と同じ色・近い色を使うと、同じ色が別の意味になる。
// 色の組の決まりは docs/design-system/tokens.md と docs/classroom/ui-ux.md の「［いまの様子］のタブ」。
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

const TOKENS_PATH = path.resolve(__dirname, '../../../src/css/smalruby-tokens.css');
const MODAL_CSS_PATH = path.resolve(__dirname, '../../../src/components/classroom-modal/classroom-modal.css');

const PRESENCE_COUNT = 6;
const SEAT_STATES = ['joined', 'submitted', 'returned', 'not-started'];
/** 座席の状態の色から、色相をこれだけ離す（淡い地どうしでも見分けられる幅）。 */
const MIN_HUE_GAP = 20;

const readTokens = async () => {
    const names = [];
    for (let i = 1; i <= PRESENCE_COUNT; i++) names.push(`color-presence-${i}`, `color-presence-${i}-text`);
    SEAT_STATES.forEach((state) => names.push(`color-seat-${state}`));
    const probe = names.map((name) => `.${name} { value: $${name}; }`).join('\n');
    const result = await postcss([postcssImport, postcssSimpleVars]).process(
        `@import './smalruby-tokens.css';\n${probe}`,
        { from: TOKENS_PATH },
    );
    const values = {};
    result.root.walkDecls('value', (decl) => {
        values[decl.parent.selector.slice(1)] = decl.value.toLowerCase();
    });
    return values;
};

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const hslOf = (hex) => {
    const [r, g, b] = rgbOf(hex);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
        if (h < 0) h += 360;
    }
    const l = (max + min) / 2;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    return { h, s, l };
};

const luminance = (hex) =>
    rgbOf(hex)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

const hueGap = (a, b) => {
    const d = Math.abs(a - b) % 360;
    return Math.min(d, 360 - d);
};

describe('［いまの様子］の課題の色 (#3581)', () => {
    let tokens;
    beforeAll(async () => {
        tokens = await readTokens();
    });

    const presence = () =>
        Array.from({ length: PRESENCE_COUNT }, (_, i) => ({
            bg: tokens[`color-presence-${i + 1}`],
            text: tokens[`color-presence-${i + 1}-text`],
        }));

    test('6 色とも値がある', () => {
        presence().forEach(({ bg, text }) => {
            expect(bg).toMatch(/^#[0-9a-f]{6}$/);
            expect(text).toMatch(/^#[0-9a-f]{6}$/);
        });
    });

    test('座席の状態の色と同じ色を使わない', () => {
        const seatColors = SEAT_STATES.map((state) => tokens[`color-seat-${state}`]);
        presence().forEach(({ bg }) => expect(seatColors).not.toContain(bg));
    });

    test('座席の状態の色（参加済み・提出済み・返却）から色相を離す', () => {
        const seatHues = ['joined', 'submitted', 'returned'].map((state) => hslOf(tokens[`color-seat-${state}`]).h);
        presence().forEach(({ bg }) => {
            const { h } = hslOf(bg);
            seatHues.forEach((seatHue) => expect(hueGap(h, seatHue)).toBeGreaterThanOrEqual(MIN_HUE_GAP));
        });
    });

    test('灰色（始めていない）に見えないよう、はっきり色を付ける', () => {
        presence().forEach(({ bg }) => expect(hslOf(bg).s).toBeGreaterThanOrEqual(0.4));
    });

    test('6 色は互いに見分けられる（色相が重ならない）', () => {
        const hues = presence().map(({ bg }) => hslOf(bg).h);
        hues.forEach((a, i) =>
            hues.slice(i + 1).forEach((b) => expect(hueGap(a, b)).toBeGreaterThanOrEqual(MIN_HUE_GAP)),
        );
    });

    test('文字は地に 4.5:1 以上', () => {
        presence().forEach(({ bg, text }) => expect(contrast(bg, text)).toBeGreaterThanOrEqual(4.5));
    });

    test('classroom-modal.css の課題の色はトークンだけを使う', () => {
        const css = fs.readFileSync(MODAL_CSS_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        for (let i = 0; i < PRESENCE_COUNT; i++) {
            const rule = css.match(new RegExp(`\\.presence-color-${i}\\s*\\{([^}]*)\\}`));
            expect(rule).not.toBeNull();
            expect(rule[1]).toMatch(new RegExp(`background:\\s*\\$color-presence-${i + 1};`));
            expect(rule[1]).toMatch(new RegExp(`color:\\s*\\$color-presence-${i + 1}-text;`));
        }
    });
});
