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
        // 札と授業日は 1 つのまとまりで、「⚠ …」の幅から始めて、名前より先に広がる。次の行へは 2 つそろって回る。
        const slot = declsOf('.board-row-expiry-slot');
        const near = declsOf('.board-row-in-list .board-row-trailing-near');
        const nameGrow = Number(declsOf('.board-row-in-list .board-row-name').flex.split(' ')[0]);
        expect(Number(near.flex.split(' ')[0])).toBeGreaterThan(nameGrow);
        // 幅は中身で決める: 「12/31」より長い授業日（Undecided）でも、空きがあれば全文を出す。
        expect(near['min-width']).toBe('min-content');
        expect(near['max-width']).toBe('max-content');
        expect(near['grid-template-columns']).toBe(
            `minmax(${declsOf('.board-row-expiry-short').width}, max-content)`,
        );
        expect(slot['min-width']).toBe('0');
        // 札は途中で切らない: 入らなければ次の行へ回って隠れ、短い札だけが残る。
        expect(slot['flex-wrap']).toBe('wrap');
        expect(slot.overflow).toBe('hidden');
        // 短い札は場所を取らず、入った札がその上に重なる。
        const short = declsOf('.board-row-expiry-short');
        expect(declsOf('.board-row-expiry-slot .board-row-expiry-mark')['margin-left']).toBe(`-${short.width}`);
        // 札が隠れたときは、短い札を授業日のすぐ左へ寄せる。
        expect(short['margin-left']).toBe('auto');
        expect(declsOf('.board-row-expiry-short::after').content).toBe("'…'");
        expect(declsOf('.board-row-expiry-slot .board-row-expiry-mark').position).toBe('relative');
    });

    test('beside the chosen assignment,「共有おすすめ」shrinks to「…」instead of taking a second line (#6058)', () => {
        const growOf = (selector) => {
            const { flex, 'flex-grow': grow } = declsOf(selector);
            return Number(grow ?? flex.split(' ')[0]);
        };
        const share = declsOf('.board-row-in-list .board-row-main > .board-row-share-suggested');
        // 基準の幅は 0（行を折り返すかは最小の幅で決まる）。空きがあれば全文の幅まで広がる。
        const [, , basis] = share.flex.split(' ');
        expect(basis).toBe('0');
        expect(share['min-width']).toMatch(/rem$/);
        expect(share['max-width']).toBe('max-content');
        expect(share.overflow).toBe('hidden');
        expect(share['text-overflow']).toBe('ellipsis');
        expect(share['white-space']).toBe('nowrap');
        // 空きを使う順: 保存期限 → 共有おすすめ → 数の札 → 名前。入らない数の札に空きを取られない。
        const grow = growOf('.board-row-in-list .board-row-main > .board-row-share-suggested');
        expect(growOf('.board-row-tag')).toBeGreaterThan(growOf('.board-row-in-list .board-row-name'));
        expect(grow).toBeGreaterThan(growOf('.board-row-tag'));
        expect(grow).toBeLessThan(growOf('.board-row-in-list .board-row-trailing-near'));
        // 「第 N 時」と「レッスン」も並ぶ行では、保存期限の全文は入らないので、共有おすすめが先。
        const crowded =
            '.board-row-in-list .board-row-main > .board-row-standard-mark ~ .board-row-lesson-mark ~ .board-row-share-suggested';
        expect(Number(declsOf(crowded)['flex-grow'])).toBeGreaterThan(
            growOf('.board-row-in-list .board-row-trailing-near'),
        );
        // 「第 N 時」と「今日の課題」が並ぶ行も同じ。
        const today =
            '.board-row-in-list .board-row-main > .board-row-standard-mark ~ .board-row-current-mark ~ .board-row-share-suggested';
        expect(declsOf(today)['flex-grow']).toBe(declsOf(crowded)['flex-grow']);
        // ほかの印と、1023px 以下の行の印は縮めない。
        expect(declsOf('.board-row-share-suggested').flex).toBe('none');
        ['standard', 'current', 'lesson'].forEach((mark) => {
            expect(declsOf(`.board-row-in-list .board-row-main > .board-row-${mark}-mark`).flex).toBeUndefined();
        });
    });

    test('beside the chosen assignment,「いま N 人」is never cut to「…」(#6157)', () => {
        // 縮まないので、入らなければ次の段へ回る。「…」も、札を隠す折り返しも持たない。
        const now = declsOf('.board-row-in-list .board-row-tag-now-whole');
        expect(now.flex).toBe('none');
        expect(now['flex-wrap']).toBe('nowrap');
        expect(declsOf('.board-row-in-list .board-row-tag-now-whole::before').display).toBe('none');
        // 「返却していない N」は、これまでどおり「…」になる。
        expect(declsOf('.board-row-tag')['flex-wrap']).toBe('wrap');
        expect(declsOf('.board-row-tag::before').content).toBe("'…'");
        // 英語の「Undecided」は、「いま N 人」と並びきらなければ縮む。空きは共有おすすめより先に使う。
        const date = declsOf('.board-row-in-list .board-row-trailing-undecided-now');
        const share = declsOf('.board-row-in-list .board-row-main > .board-row-share-suggested');
        expect(Number(date.flex.split(' ')[0])).toBeGreaterThan(Number(share.flex.split(' ')[0]));
        expect(date['min-width']).toBe('1.75rem');
        expect(date['max-width']).toBe('max-content');
        expect(declsOf('.board-row-in-list .board-row-trailing-undecided-now .board-row-meta')['text-overflow']).toBe(
            'ellipsis',
        );
    });

    test('the marks beside the title on the right go below it instead of squeezing it (#6058)', () => {
        expect(declsOf('.board-pane-heading')['flex-wrap']).toBe('wrap');
        // 下の段へ回っても、題と左端がそろう。
        expect(declsOf('.board-pane-heading > .board-row-share-suggested')['margin-left']).toBe('0');
        expect(declsOf('.board-pane-heading > .board-row-current-mark')['margin-left']).toBe('0');
    });
});

describe('classroom-modal.css — the retention notice (#6047)', () => {
    test('the mark stays beside the first line of the text when the notice is narrow', () => {
        // 折り返すのは外の箱（まとまりとボタン）だけ。印と文のまとまりの中は折り返さず、文が縮む。
        expect(declsOf('.board-row-retention-warning')['flex-wrap']).toBe('wrap');
        // 課題の画面の保存期限は、2 段にしない 1 段の中（#6320）。折り返さず、入らない文は「…」で切る。
        expect(declsOf('.detail-notices-row')['flex-wrap']).toBeUndefined();
        expect(declsOf('.detail-notice-text')['white-space']).toBe('nowrap');
        expect(declsOf('.detail-notice-text')['text-overflow']).toBe('ellipsis');
        const lead = declsOf('.retention-lead');
        expect(lead.display).toBe('flex');
        expect(lead['flex-wrap']).toBeUndefined();
        expect(lead['min-width']).toBe('0');
        // 文が 2 行でも、印は真ん中ではなく 1 行めにそろう。
        expect(lead['align-items']).toBe('baseline');
        expect(declsOf('.retention-lead-text')['min-width']).toBe('0');
    });
});
