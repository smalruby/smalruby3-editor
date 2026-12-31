/**
 * ヒントのページのうち、いま出すもの（つながっているときの「メッシュにつなごう」と、つながっていないときの
 * 「役を決めよう」を飛ばす）。
 */
import {
    CONNECT_STEP_KIND,
    nextHintPage,
    prevHintPage,
    visibleHintPages,
} from '../../../../src/lib/lessons/hint-pages';
import { ROLE_STEP_KIND } from '../../../../src/lib/lessons/lesson-role';

// 図 → つなごう → 役 → 作る → 試す、のあとに最後の手段のページ（5）
const steps = [{ kind: 'understand' }, { kind: CONNECT_STEP_KIND }, { kind: ROLE_STEP_KIND }, {}, {}];
const pages = (meshConnected, current) => ({ steps, pageCount: 6, meshConnected, current });

test('on your own (not connected) the page to choose a role is left out', () => {
    expect(visibleHintPages(pages(false, 0))).toEqual([0, 1, 3, 4, 5]);
});

test('once connected the page to connect is left out, and the page to choose a role is there', () => {
    expect(visibleHintPages(pages(true, 0))).toEqual([0, 2, 3, 4, 5]);
});

test('the page being read stays, whichever way the connection changes', () => {
    expect(visibleHintPages(pages(true, 1))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(visibleHintPages(pages(false, 2))).toEqual([0, 1, 2, 3, 4, 5]);
});

test('next and back pass over the pages left out, and stop at the ends', () => {
    expect(nextHintPage(pages(false, 1))).toBe(3);
    expect(prevHintPage(pages(false, 3))).toBe(1);
    expect(nextHintPage(pages(true, 0))).toBe(2);
    expect(prevHintPage(pages(true, 2))).toBe(0);
    expect(nextHintPage(pages(true, 5))).toBe(5);
    expect(prevHintPage(pages(true, 0))).toBe(0);
});

test('a challenge without these pages is the same connected or not', () => {
    const plain = { steps: [{}, {}], pageCount: 3, current: 0 };
    expect(visibleHintPages({ ...plain, meshConnected: true })).toEqual([0, 1, 2]);
    expect(visibleHintPages({ ...plain, meshConnected: false })).toEqual([0, 1, 2]);
});
