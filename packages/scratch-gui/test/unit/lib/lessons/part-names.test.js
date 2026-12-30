/**
 * 名前の札（「ガイド」）（#2133）: 部分の探し方と札の置き方（純粋関数）。
 */
import { HINT_TARGETS, findHintTargetRect } from '../../../../src/lib/lessons/hint-targets';
import {
    PART_NAMES,
    clickPartNameTarget,
    computePartNameLayout,
    findPartNameClickTarget,
    findPartNameRects,
} from '../../../../src/lib/lessons/part-names';

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const overlaps = (a, b) =>
    Math.min(a.left + a.width, b.left + b.width) > Math.max(a.left, b.left) &&
    Math.min(a.top + a.height, b.top + b.height) > Math.max(a.top, b.top);
const overlapsRect = (a, r) =>
    Math.min(a.left + a.width, r.right) > Math.max(a.left, r.left) &&
    Math.min(a.top + a.height, r.bottom) > Math.max(a.top, r.top);

// 1300×600 の授業のパソコンでの、部分のおおよその場所（中くらいのステージ）
const VIEWPORT = { width: 1300, height: 600 };
const PARTS_1300 = [
    { label: 'taskBar', rect: rect(0, 48, 1300, 88), sides: ['below-center'] },
    { label: 'hint', rect: rect(1040, 56, 1092, 80), sides: ['below', 'left'], small: true },
    { label: 'codeTab', rect: rect(0, 88, 92, 120), sides: ['below', 'right'], small: true },
    { label: 'costumesTab', rect: rect(92, 88, 214, 120), sides: ['below', 'right'], small: true },
    { label: 'soundsTab', rect: rect(214, 88, 290, 120), sides: ['below', 'right'], small: true },
    { label: 'rubyTab', rect: rect(290, 88, 372, 120), sides: ['below', 'right'], small: true },
    { label: 'greenFlag', rect: rect(830, 92, 862, 124), sides: ['below', 'left'], small: true },
    { label: 'stop', rect: rect(866, 92, 898, 124), sides: ['below', 'right'], small: true },
    { label: 'palette', rect: rect(0, 120, 310, 600), sides: ['inside'] },
    { label: 'codeArea', rect: rect(310, 120, 820, 600), sides: ['inside'] },
    { label: 'stage', rect: rect(826, 128, 1306, 488), sides: ['inside'] },
    { label: 'spriteList', rect: rect(826, 492, 1200, 600), sides: ['inside'] },
    { label: 'backdrop', rect: rect(1200, 492, 1300, 600), sides: ['inside'] },
];
const SIZES = Object.fromEntries(PARTS_1300.map((p) => [p.label, { width: 12 + 14 * p.label.length, height: 22 }]));

describe('part names: data', () => {
    test('there are names for the 9 parts of the editor (the 4 tabs with Ruby, flag and stop count as one part each)', () => {
        expect(PART_NAMES.map((p) => p.target)).toEqual([
            HINT_TARGETS.TASK_BAR,
            HINT_TARGETS.HINT_BUTTON,
            HINT_TARGETS.CODE_TAB,
            HINT_TARGETS.COSTUMES_TAB,
            HINT_TARGETS.SOUNDS_TAB,
            HINT_TARGETS.RUBY_TAB,
            HINT_TARGETS.GREEN_FLAG,
            HINT_TARGETS.STOP_BUTTON,
            HINT_TARGETS.PALETTE,
            HINT_TARGETS.CODE_AREA,
            HINT_TARGETS.STAGE,
            HINT_TARGETS.SPRITE_LIST,
            HINT_TARGETS.BACKDROP,
        ]);
        expect(new Set(PART_NAMES.map((p) => p.label)).size).toBe(PART_NAMES.length);
    });
});

describe('findPartNameRects', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
    });

    test('parts that are not on the screen are left out', () => {
        expect(findPartNameRects(document)).toEqual([]);
        const bar = document.createElement('div');
        bar.setAttribute('data-testid', 'lesson-task-bar');
        bar.getBoundingClientRect = () => ({ ...rect(0, 48, 1300, 88), width: 1300, height: 40 });
        document.body.appendChild(bar);
        expect(findPartNameRects(document)).toEqual([
            { label: 'taskBar', rect: rect(0, 48, 1300, 88), sides: ['below-center'], small: false },
        ]);
    });
});

describe('computePartNameLayout', () => {
    const layout = computePartNameLayout({ parts: PARTS_1300, sizes: SIZES, viewport: VIEWPORT });

    test('places every label at 1300×600', () => {
        expect(layout.map((l) => l.label)).toEqual(PARTS_1300.map((p) => p.label));
    });

    test('labels stay on the screen', () => {
        layout.forEach((l) => {
            expect(l.left).toBeGreaterThanOrEqual(4);
            expect(l.top).toBeGreaterThanOrEqual(4);
            expect(l.left + l.width).toBeLessThanOrEqual(VIEWPORT.width - 4);
            expect(l.top + l.height).toBeLessThanOrEqual(VIEWPORT.height - 4);
        });
    });

    test('labels do not overlap each other', () => {
        layout.forEach((a, i) =>
            layout.slice(i + 1).forEach((b) =>
                expect({ a: a.label, b: b.label, hit: overlaps(a, b) }).toEqual({
                    a: a.label,
                    b: b.label,
                    hit: false,
                }),
            ),
        );
    });

    test('labels do not cover the small parts (buttons and tabs) of other labels', () => {
        const small = PARTS_1300.filter((p) => p.small);
        layout.forEach((l) =>
            small
                .filter((p) => p.label !== l.label)
                .forEach((p) =>
                    expect({ label: l.label, on: p.label, hit: overlapsRect(l, p.rect) }).toEqual({
                        label: l.label,
                        on: p.label,
                        hit: false,
                    }),
                ),
        );
    });

    test('a small part gets its label right below it, a wide part inside its top left corner', () => {
        const at = Object.fromEntries(layout.map((l) => [l.label, l]));
        // 小さな部分の札は、しっぽの入るすき間（10）を空ける
        expect(at.codeTab).toMatchObject({ left: 4, top: 130 });
        expect(at.codeArea).toMatchObject({ left: 314 });
        expect(at.codeArea.top).toBeGreaterThanOrEqual(124);
    });

    test('labels move away from the rects to avoid (the hint balloon)', () => {
        const balloon = rect(310, 120, 700, 400);
        const avoided = computePartNameLayout({
            parts: PARTS_1300,
            sizes: SIZES,
            viewport: VIEWPORT,
            avoid: [balloon],
        });
        const codeArea = avoided.find((l) => l.label === 'codeArea');
        expect(overlapsRect(codeArea, balloon)).toBe(false);
    });

    test('a label is clamped into the screen even when its part sticks out', () => {
        const [placed] = computePartNameLayout({
            parts: [{ label: 'stage', rect: rect(1200, -50, 1400, 100), sides: ['inside'] }],
            sizes: { stage: { width: 80, height: 22 } },
            viewport: VIEWPORT,
        });
        expect(placed.left + placed.width).toBeLessThanOrEqual(1296);
        expect(placed.top).toBeGreaterThanOrEqual(4);
    });

    test('labels whose size is unknown are not placed', () => {
        expect(computePartNameLayout({ parts: PARTS_1300, sizes: {}, viewport: VIEWPORT })).toEqual([]);
    });

    test('small labels are speech bubbles whose tail points at the middle of their part', () => {
        const at = Object.fromEntries(layout.map((l) => [l.label, l]));
        PARTS_1300.forEach((p) => {
            const l = at[p.label];
            if (!p.small) {
                expect({ label: p.label, small: l.small, arrow: l.arrow }).toEqual({
                    label: p.label,
                    small: false,
                    arrow: null,
                });
                return;
            }
            expect({ label: p.label, small: l.small, hasArrow: l.arrow !== null }).toEqual({
                label: p.label,
                small: true,
                hasArrow: true,
            });
            const box = { left: l.left, top: l.top, right: l.left + l.width, bottom: l.top + l.height };
            // しっぽの辺は札が部分のどちら側にあるかで決まる
            const side = l.arrow.side;
            if (side === 'top') expect(box.top).toBeGreaterThanOrEqual(p.rect.bottom);
            if (side === 'bottom') expect(box.bottom).toBeLessThanOrEqual(p.rect.top);
            if (side === 'left') expect(box.left).toBeGreaterThanOrEqual(p.rect.right);
            if (side === 'right') expect(box.right).toBeLessThanOrEqual(p.rect.left);
            // しっぽは札の辺の上（角から 10 離す）
            const len = side === 'top' || side === 'bottom' ? l.width : l.height;
            expect(l.arrow.offset).toBeGreaterThanOrEqual(10);
            expect(l.arrow.offset).toBeLessThanOrEqual(len - 10);
        });
        // コードタブ（0〜92）の札は下に置き、しっぽはタブの真ん中（x = 46）を指す
        expect(at.codeTab.arrow).toEqual({ side: 'top', offset: 46 - at.codeTab.left });
    });

    test('a tail follows the side the label was put on', () => {
        const place = (sides) =>
            computePartNameLayout({
                parts: [{ label: 'greenFlag', rect: rect(600, 300, 632, 332), sides, small: true }],
                sizes: { greenFlag: { width: 60, height: 22 } },
                viewport: VIEWPORT,
            })[0];
        // 左に置くと、しっぽは札の右の辺から出て旗の真ん中（y = 316）を指す
        const left = place(['left']);
        expect(left.left + left.width).toBe(590);
        expect(left.arrow).toEqual({ side: 'right', offset: 316 - left.top });
        const right = place(['right']);
        expect(right.left).toBe(642);
        expect(right.arrow).toEqual({ side: 'left', offset: 316 - right.top });
        const below = place(['below']);
        expect(below.top).toBe(342);
        expect(below.arrow).toEqual({ side: 'top', offset: 616 - below.left });
    });

    test('a small label does not cover its own part when there is room beside it', () => {
        // 下は画面の外。札は旗にかぶせず、横に置いてしっぽで指す
        const [placed] = computePartNameLayout({
            parts: [{ label: 'greenFlag', rect: rect(1200, 560, 1232, 592), sides: ['below', 'left'], small: true }],
            sizes: { greenFlag: { width: 60, height: 22 } },
            viewport: VIEWPORT,
        });
        expect(overlapsRect(placed, rect(1200, 560, 1232, 592))).toBe(false);
        expect(placed.arrow).not.toBeNull();
    });

    test('a small label that has to sit on its own part has no tail', () => {
        const [placed] = computePartNameLayout({
            parts: [{ label: 'stop', rect: rect(0, 0, 1300, 600), sides: ['below', 'right'], small: true }],
            sizes: { stop: { width: 60, height: 22 } },
            viewport: VIEWPORT,
        });
        expect(placed.arrow).toBeNull();
    });
});

// 課題バーの文とメニューバーには札をかけない（#5305）。1300×600 の「タブをめぐろう」のヒント 1 で測った場所
describe('computePartNameLayout with rects to keep clear (#5305)', () => {
    const TASK_TEXT = rect(63, 52, 858, 68);
    const MENU_BAR = rect(0, 0, 1300, 40);
    // タブのすぐ下に出るヒントの吹き出し。下にも横にも、重ならない置き場所が無い
    const BALLOON = rect(4, 122, 500, 400);
    const TABS = PARTS_1300.filter((p) => ['codeTab', 'costumesTab', 'soundsTab', 'rubyTab'].includes(p.label));
    const args = { parts: PARTS_1300, sizes: SIZES, viewport: VIEWPORT };
    const keepClear = [TASK_TEXT, MENU_BAR];
    const hits = (labels, r) => labels.filter((l) => overlapsRect(l, r)).map((l) => l.label);

    test('a label that can only sit on the challenge text or the menu bar is left out', () => {
        const before = computePartNameLayout({ ...args, avoid: [BALLOON] });
        expect(hits(before, TASK_TEXT).length).toBeGreaterThan(0);
        const after = computePartNameLayout({ ...args, avoid: [BALLOON], keepClear });
        expect(hits(after, TASK_TEXT)).toEqual([]);
        expect(hits(after, MENU_BAR)).toEqual([]);
        expect(after.length).toBeLessThan(before.length);
        // 残った札は、吹き出しにもタブにもかからない所にある
        after
            .filter((l) => TABS.some((t) => t.label === l.label))
            .forEach((l) => expect(overlapsRect(l, BALLOON)).toBe(false));
    });

    test('a label moves to a free place when there is one', () => {
        // 旗の下は文でふさがり、左が空いている
        const [placed] = computePartNameLayout({
            parts: [{ label: 'greenFlag', rect: rect(600, 300, 632, 332), sides: ['below', 'left'], small: true }],
            sizes: { greenFlag: { width: 60, height: 22 } },
            viewport: VIEWPORT,
            keepClear: [rect(0, 336, 1300, 380)],
        });
        expect(placed.left + placed.width).toBe(590);
        expect(placed.arrow.side).toBe('right');
    });

    test('labels away from the text stay where they were, even one that overlaps something else', () => {
        // 吹き出しがスプライトペインをふさぐ（ほかのチャレンジのヒント）。札は今までどおり重なりのいちばん小さい所に出す
        const avoid = [rect(700, 480, 1300, 600)];
        const before = computePartNameLayout({ ...args, avoid });
        expect(hits(before, avoid[0])).toEqual(['spriteList', 'backdrop']);
        expect(computePartNameLayout({ ...args, avoid, keepClear })).toEqual(before);
    });
});

// タブはとなり合うので、横へずれた札のしっぽは、となりのタブを指してしまう。指せない札は出さない（#5538）。
// 1300×600 の「タブをめぐろう」で測った場所（日本語）
describe('computePartNameLayout: tab labels that cannot point at their tab (#5538)', () => {
    const RECTS = {
        hint: rect(954, 47, 1016, 74),
        codeTab: rect(0, 85, 102, 117),
        costumesTab: rect(94, 88, 232, 117),
        soundsTab: rect(224, 88, 302, 117),
        rubyTab: rect(294, 88, 396, 117),
        greenFlag: rect(930, 82, 962, 114),
        stop: rect(962, 82, 994, 114),
    };
    const WIDTHS = { hint: 58, codeTab: 86, costumesTab: 128, soundsTab: 58, rubyTab: 86, greenFlag: 58, stop: 86 };
    const TABS = ['codeTab', 'costumesTab', 'soundsTab', 'rubyTab'];
    const parts = PART_NAMES.filter((p) => RECTS[p.label]).map(({ target, ...p }) => ({
        ...p,
        rect: RECTS[p.label],
    }));
    const sizes = Object.fromEntries(Object.entries(WIDTHS).map(([k, width]) => [k, { width, height: 22 }]));
    const keepClear = [rect(63, 52, 858, 68), rect(0, 0, 1300, 40)];
    const layoutWith = (avoid) => computePartNameLayout({ parts, sizes, viewport: VIEWPORT, avoid, keepClear });
    const tabsIn = (layout) => layout.map((l) => l.label).filter((label) => TABS.includes(label));
    const missing = (layout) =>
        layout
            .filter((l) => TABS.includes(l.label) && l.arrow)
            .filter(({ label, left, top, arrow }) => {
                const r = RECTS[label];
                return arrow.side === 'top' || arrow.side === 'bottom'
                    ? left + arrow.offset < r.left || left + arrow.offset > r.right
                    : top + arrow.offset < r.top || top + arrow.offset > r.bottom;
            })
            .map((l) => l.label);

    test('without a hint balloon in the way, every tab has a label that points at it', () => {
        const layout = layoutWith([rect(474, 242, 826, 439)]);
        expect(tabsIn(layout)).toEqual(TABS);
        expect(missing(layout)).toEqual([]);
    });

    test.each([
        ['hints 1, 2 and 5', rect(8, 129, 360, 295), []],
        ['hints 3 and 4', rect(87, 129, 439, 295), []],
        ['hint 6', rect(169, 129, 521, 415), ['codeTab', 'rubyTab']],
    ])('%s: a tab label pushed off its tab is left out', (name, balloon, shown) => {
        const layout = layoutWith([balloon]);
        expect(missing(layout)).toEqual([]);
        expect(tabsIn(layout)).toEqual(shown);
    });

    test('the labels of the other small parts stay, wherever they are', () => {
        const others = layoutWith([rect(8, 129, 360, 295)]).filter((l) => !TABS.includes(l.label));
        expect(others.map((l) => l.label)).toEqual(['hint', 'greenFlag', 'stop']);
    });
});

describe('computePartNameLayout on a phone (#4936)', () => {
    // 375×667 の縦向き。左の 56px はサイドレール（札より上の層）で、タブと旗はその中のボタン
    const RAIL = 56;
    const button = (i) => rect(4, 40 + i * 48, 52, 84 + i * 48);
    const SMALL = ['greenFlag', 'codeTab', 'costumesTab', 'soundsTab', 'rubyTab'];
    const parts = [
        { label: 'taskBar', rect: rect(56, 0, 375, 40), sides: ['below-center'] },
        { label: 'hint', rect: rect(280, 8, 330, 32), sides: ['below', 'left'], small: true },
        ...SMALL.map((label, i) => ({ label, rect: button(i), sides: ['below', 'right'], small: true })),
        { label: 'palette', rect: rect(56, 40, 300, 667), sides: ['inside'] },
        { label: 'codeArea', rect: rect(300, 40, 600, 667), sides: ['inside'] },
    ];
    const sizes = Object.fromEntries(parts.map((p) => [p.label, { width: 12 + 12 * p.label.length, height: 22 }]));
    const viewport = { left: RAIL, width: 375, height: 667 };
    const layout = computePartNameLayout({ parts, sizes, viewport });

    test('labels stay to the right of the side rail and inside the screen', () => {
        expect(layout.length).toBeGreaterThan(0);
        expect(layout.filter((l) => l.left < RAIL + 4 || l.left + l.width > 371).map((l) => l.label)).toEqual([]);
    });

    test('labels of the rail buttons sit beside their button and point at it', () => {
        SMALL.forEach((label, i) => {
            const l = layout.find((x) => x.label === label);
            const { top, bottom } = button(i);
            expect({ label, side: l.arrow.side, points: l.top + l.arrow.offset }).toEqual({
                label,
                side: 'left',
                points: (top + bottom) / 2,
            });
        });
    });

    test('labels do not overlap each other', () => {
        const hits = layout.flatMap((a, i) =>
            layout
                .slice(i + 1)
                .filter((b) => overlaps(a, b))
                .map((b) => [a.label, b.label]),
        );
        expect(hits).toEqual([]);
    });

    test('a label with no free place is left out instead of covering another label', () => {
        const crowded = ['codeTab', 'costumesTab'].map((label) => ({
            label,
            rect: rect(4, 0, 52, 24),
            sides: ['right'],
            small: true,
        }));
        const placed = computePartNameLayout({
            parts: crowded,
            sizes: { codeTab: { width: 100, height: 22 }, costumesTab: { width: 100, height: 22 } },
            viewport: { left: RAIL, width: 200, height: 30 },
        });
        expect(placed.map((l) => l.label)).toEqual(['codeTab']);
    });

    test('the label of a button in the task bar is not put beside it, over the next button', () => {
        const hint = {
            label: 'hint',
            rect: rect(200, 8, 250, 32),
            sides: ['below', 'left'],
            small: true,
            inBar: true,
        };
        const args = { parts: [hint], sizes: { hint: { width: 60, height: 22 } }, viewport };
        expect(computePartNameLayout(args)[0].top).toBeGreaterThan(32);
        // すぐ下がふさがっていれば（小さくしたヒントの札）、出さない
        expect(computePartNameLayout({ ...args, avoid: [rect(56, 40, 375, 80)] })).toEqual([]);
    });

    test('a small part that is drawn out of the screen (the stop button) gets no label', () => {
        const placed = computePartNameLayout({
            parts: [{ label: 'stop', rect: rect(500, 40, 532, 72), sides: ['below', 'right'], small: true }],
            sizes: { stop: { width: 60, height: 22 } },
            viewport,
        });
        expect(placed).toEqual([]);
    });

    test('a button that is scrolled out of the task bar gets no label', () => {
        [rect(400, 8, 450, 32), rect(0, 8, 50, 32)].forEach((hintRect) => {
            const placed = computePartNameLayout({
                parts: [{ label: 'hint', rect: hintRect, sides: ['below', 'left'], small: true, inBar: true }],
                sizes: { hint: { width: 60, height: 22 } },
                viewport,
            });
            expect(placed).toEqual([]);
        });
    });
});

describe('clicking a small label', () => {
    const addEl = (tag, attrs, r) => {
        const el = document.createElement(tag);
        Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
        el.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top });
        return el;
    };
    beforeEach(() => {
        document.body.innerHTML = '';
    });

    test('finds the same element the hint balloon and the frame point at', () => {
        const list = addEl('ul', { role: 'tablist' }, rect(0, 88, 372, 120));
        ['code', 'costumes', 'sounds', 'ruby'].forEach((name, i) =>
            list.appendChild(
                addEl('li', { role: 'tab', class: `gui_tab_abc12 ${name}` }, rect(i * 92, 88, i * 92 + 90, 120)),
            ),
        );
        document.body.appendChild(list);
        const flagButton = addEl('button', {}, rect(830, 92, 862, 124));
        flagButton.appendChild(addEl('img', { class: 'green-flag_green-flag_x1y2z' }, rect(830, 92, 862, 124)));
        document.body.appendChild(flagButton);
        const stopButton = addEl('button', {}, rect(866, 92, 898, 124));
        stopButton.appendChild(addEl('img', { class: 'stop-all_stop-all_x1y2z' }, rect(866, 92, 898, 124)));
        document.body.appendChild(stopButton);
        document.body.appendChild(
            addEl('button', { 'data-testid': 'lesson-task-bar-hint' }, rect(1040, 56, 1092, 80)),
        );
        const targets = Object.fromEntries(PART_NAMES.map((p) => [p.label, p.target]));
        PART_NAMES.filter((p) => p.small).forEach(({ label }) => {
            const el = findPartNameClickTarget(label, document);
            expect({ label, found: el !== null }).toEqual({ label, found: true });
            const r = el.getBoundingClientRect();
            expect(findHintTargetRect(targets[label], document)).toEqual(rect(r.left, r.top, r.right, r.bottom));
        });
    });

    test('the SP side rail buttons come first', () => {
        const tab = addEl('li', { role: 'tab', class: 'gui_tab_abc12' }, rect(0, 88, 92, 120));
        document.body.appendChild(tab);
        const rail = addEl('button', { 'data-testid': 'mobile-side-rail-code' }, rect(0, 60, 48, 108));
        document.body.appendChild(rail);
        expect(findPartNameClickTarget('codeTab', document)).toBe(rail);
    });

    test('presses the button that holds the green flag picture, and the tab itself', () => {
        const button = addEl('button', {}, rect(830, 92, 862, 124));
        const img = addEl('img', { class: 'green-flag_green-flag_x1y2z' }, rect(830, 92, 862, 124));
        button.appendChild(img);
        document.body.appendChild(button);
        const onFlag = jest.fn();
        button.addEventListener('click', onFlag);
        expect(clickPartNameTarget('greenFlag', document)).toBe(true);
        expect(onFlag).toHaveBeenCalledTimes(1);

        const list = addEl('ul', { role: 'tablist' }, rect(0, 88, 372, 120));
        const tab = addEl('li', { role: 'tab', class: 'gui_tab_abc12' }, rect(0, 88, 92, 120));
        list.appendChild(tab);
        document.body.appendChild(list);
        const onTab = jest.fn();
        tab.addEventListener('click', onTab);
        expect(clickPartNameTarget('codeTab', document)).toBe(true);
        expect(onTab).toHaveBeenCalledTimes(1);
    });

    test('wide parts and parts that are not on the screen are not pressed', () => {
        expect(findPartNameClickTarget('palette', document)).toBeNull();
        expect(clickPartNameTarget('stop', document)).toBe(false);
        // 見えない（大きさが 0 の）部品は押さない
        document.body.appendChild(addEl('button', { 'data-testid': 'lesson-task-bar-hint' }, rect(0, 0, 0, 0)));
        expect(clickPartNameTarget('hint', document)).toBe(false);
    });
});
