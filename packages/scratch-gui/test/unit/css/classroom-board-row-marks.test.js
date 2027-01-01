/**
 * @jest-environment node
 */
// 先生の［授業］の行（#4627）。札が並んでも課題の名前を読めること、「今日の課題」の札が 📘 の札と別のクラスで
// 見た目は同じであること、期限の切れた行で薄くする一覧に入っていることを、CSS の規則で確かめる。
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const MODAL_CSS_PATH = path.resolve(__dirname, '../../../src/components/classroom-modal/classroom-modal.css');

const root = postcss.parse(fs.readFileSync(MODAL_CSS_PATH, 'utf8'));

/** セレクタ（カンマで分けた 1 つ）に当たる規則の宣言を、後に書いたものを勝たせて集める。 */
const declsOf = (selector) => {
    const decls = {};
    root.walkRules((rule) => {
        if (rule.parent.type !== 'root') return;
        if (!rule.selectors.includes(selector)) return;
        rule.walkDecls((decl) => {
            decls[decl.prop] = decl.value;
        });
    });
    return decls;
};

const hasSelector = (selector) => {
    let found = false;
    root.walkRules((rule) => {
        if (rule.selectors.includes(selector)) found = true;
    });
    return found;
};

describe('classroom-modal.css — the row of the classwork list (#4627)', () => {
    test('the「今日の課題」mark has its own rule with today’s look', () => {
        // 📘 の札と比べない（📘 の札を直したら、このテストも落ちて「今日の課題」の札を直させてしまう）。
        // 見た目はクラスを分ける前と同じ値（地 $color-background・文字 $color-action）。
        expect(declsOf('.board-row-current-mark')).toEqual({
            flex: 'none',
            'margin-left': '0.4rem',
            padding: '0.05rem 0.4rem',
            'border-radius': '0.25rem',
            background: '$color-background',
            color: '$color-action',
            'font-size': '0.7rem',
            'font-weight': 'bold',
        });
    });

    test('the「今日の課題」mark is dimmed on an expired row like the other marks', () => {
        expect(hasSelector('.board-row-expired .board-row-main .board-row-standard-mark')).toBe(true);
        expect(hasSelector('.board-row-expired .board-row-main .board-row-current-mark')).toBe(true);
    });

    test('the count tags give way first, so the name keeps its room', () => {
        // 数の札は基準の幅を 0 にして、名前・印・右端が取ったあとの空きだけを使う（0 まで縮める）。
        // flex-shrink を大きくするだけだと、札が縮むあいだも名前がわずかに縮んで「…」になる。
        // 空きの中では右端のすぐ前へ寄せる。右端（保存期限の札・授業日）は縮まない。
        const tags = declsOf('.board-row-tags');
        const [grow, , basis] = tags.flex.split(' ');
        expect(Number(grow)).toBeGreaterThan(0);
        expect(['0', '0px', '0%']).toContain(basis);
        expect(tags['justify-content']).toBe('flex-end');
        expect(tags['min-width']).toBe('0');
        expect(declsOf('.board-row-trailing').flex).toBe('none');
        // 入りきらない札は次の行へ回り、1 行の高さで切って見せない（札の途中で切らない）。
        expect(tags['flex-wrap']).toBe('wrap');
        expect(tags.overflow).toBe('hidden');
        expect(tags['max-height']).toBeDefined();
        expect(declsOf('.board-row-tags::before').width).toBe('0');
        // 幅 0 の先頭の項目は、札の並びと同じ高さを持つ。高さが無いと、最初の札から折り返したときに
        // 1 行目の高さが 0 になり、隠すはずの 2 行目の札が途中で切れて見える（#5245）。
        expect(declsOf('.board-row-tags::before').height).toBe(tags['max-height']);
        // 数の札があるときは、数の札の側で右へ寄せる（右端との間を空けない）。
        expect(declsOf('.board-row-tags + .board-row-trailing')['margin-left']).toBe('0');
        // 名前は縮むが、右端より縮みにくい。
        const name = declsOf('.board-row-name');
        expect(name['flex-shrink'] === undefined || Number(name['flex-shrink']) === 1).toBe(true);
        expect(name['min-width']).toBe('0');
    });

    test('beside the chosen assignment, a near deadline gives way before the name and shows「…」(#6046)', () => {
        const mark = declsOf('.board-row-in-list .board-row-main > .board-row-expiry-mark');
        const [grow, shrink, basis] = mark.flex.split(' ');
        // 札は、⚠ と「…」だけの幅から始めて空きを使う。名前より先に広がり、行を折り返させない。
        expect(Number(grow)).toBeGreaterThan(
            Number(declsOf('.board-row-in-list .board-row-name').flex.split(' ')[0]),
        );
        expect(Number(shrink)).toBeGreaterThan(0);
        expect(basis).toBe(mark['min-width']);
        // 文字は途中で切らない: 入らなければ次の行へ回って隠れ、「…」が残る。
        const text = declsOf('.board-row-expiry-text');
        expect(text['flex-wrap']).toBe('wrap');
        expect(text.overflow).toBe('hidden');
        expect(declsOf('.board-row-expiry-text::before').content).toBe("'…'");
        // 入ったときは、札と同じ地の色で「…」を隠す。
        expect(declsOf('.board-row-expiry-text > span').background).toBe(
            declsOf('.board-row-expiry-mark').background,
        );
    });
});
