// 名前の札（「ガイド」）（#2133）。画面の部分（タブ・ブロックパレット・スクリプトエリア・ステージ・緑の旗と停止ボタン・
// スプライトペイン・背景・課題バー・ヒント）に名前の札を重ねて出す。部分の DOM の探し方はヒントの吹き出しと同じ
// （hint-targets.js の findHintTargetRect）。札の置き方は純粋関数にして unit テストで確かめる。
import { HINT_TARGETS, findHintTargetElement, findHintTargetRect } from './hint-targets';

/** 課題バーの「ガイド」を押したときに札を出しておく時間（ms）。 */
export const PART_NAMES_DURATION_MS = 6000;

// 札を出す部分（先に書いたものから置く）。小さな部分（ボタン・タブ）は、札で隠すと押す場所が
// わからなくなるので、外側に置き、ほかの札でも隠さない（small）。外側の札は部分を指すしっぽの付いた吹き出しにし、
// 押すと部分を押したことにする（札だけを見て押しても、何も起きないことが無いように）。広い部分は中の左上に置く。
// label は locale の `gui.lessonPartNames.<label>`。名前は Scratch Wiki「Scratchユーザーインターフェース (3.0)」に
// 合わせる（Wiki に無い課題バー・ヒント・ルビータブ・背景はスモウルビー独自。docs/lessons/design.md）。
// inBar は課題バーの中のボタン（スマホではバーを横に動かすと、画面の外やサイドレールの下に出ることがある）。
// mustPoint は、しっぽが自分の部分を指せないなら札を出さない部分。タブはとなり合うので、ずれた札は、となりのタブの名前に見える（#5538）
export const PART_NAMES = Object.freeze([
    { target: HINT_TARGETS.TASK_BAR, label: 'taskBar', sides: ['below-center'] },
    { target: HINT_TARGETS.HINT_BUTTON, label: 'hint', sides: ['below', 'left'], small: true, inBar: true },
    { target: HINT_TARGETS.CODE_TAB, label: 'codeTab', sides: ['below', 'right'], small: true, mustPoint: true },
    {
        target: HINT_TARGETS.COSTUMES_TAB,
        label: 'costumesTab',
        sides: ['below', 'right'],
        small: true,
        mustPoint: true,
    },
    { target: HINT_TARGETS.SOUNDS_TAB, label: 'soundsTab', sides: ['below', 'right'], small: true, mustPoint: true },
    { target: HINT_TARGETS.RUBY_TAB, label: 'rubyTab', sides: ['below', 'right'], small: true, mustPoint: true },
    { target: HINT_TARGETS.GREEN_FLAG, label: 'greenFlag', sides: ['below', 'left'], small: true },
    { target: HINT_TARGETS.STOP_BUTTON, label: 'stop', sides: ['below', 'right'], small: true },
    { target: HINT_TARGETS.PALETTE, label: 'palette', sides: ['inside'] },
    { target: HINT_TARGETS.CODE_AREA, label: 'codeArea', sides: ['inside'] },
    { target: HINT_TARGETS.STAGE, label: 'stage', sides: ['inside'] },
    { target: HINT_TARGETS.SPRITE_LIST, label: 'spriteList', sides: ['inside'] },
    { target: HINT_TARGETS.BACKDROP, label: 'backdrop', sides: ['inside'] },
]);

/**
 * いま画面にある部分の矩形を探す（見つからない部分は出さない）。
 * @param {Document} doc - 探す document。
 * @returns {Array<{label: string, rect: object, sides: Array<string>, small: boolean}>} 見つかった部分（PART_NAMES の順）。
 */
export const findPartNameRects = (doc) =>
    PART_NAMES.map((part) => ({ ...part, rect: findHintTargetRect(part.target, doc), small: Boolean(part.small) }))
        .filter((part) => part.rect !== null)
        .map(({ target, ...part }) => part);

/**
 * 小さな部分の札を押したときに押す部品を探す（探し方はヒントの吹き出しと同じ・hint-targets.js）。
 * @param {string} label - 札の名前（`PART_NAMES` の label）。
 * @param {Document} doc - 探す document。
 * @returns {?Element} 押す部品。広い部分・画面に無い部分は null。
 */
export const findPartNameClickTarget = (label, doc) => {
    const part = PART_NAMES.find((p) => p.label === label);
    return part && part.small ? findHintTargetElement(part.target, doc) : null;
};

/**
 * 小さな部分の札を押したとき、その部分を押す（ボタンの中の絵が見つかったときは、包むボタンを押す）。
 * @param {string} label - 札の名前。
 * @param {Document} doc - document。
 * @returns {boolean} 押す部品があったか。
 */
export const clickPartNameTarget = (label, doc) => {
    const found = findPartNameClickTarget(label, doc);
    if (!found) return false;
    const control = (found.closest && found.closest('button, [role="tab"]')) || found;
    control.click();
    return true;
};

const overlapArea = (a, b) =>
    Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

// スマホで、いま見えていない小さな部分か（真ん中がサイドレールの下か画面の外）。横に動かした課題バーの中のボタンと、
// 画面の外に描かれている停止ボタン（スマホの画面には無い）
const isOutOfSight = (part, viewport) => {
    if (!part.small) return false;
    const center = (part.rect.left + part.rect.right) / 2;
    return center < viewport.left || center >= viewport.width;
};

// 札を置いた側から、しっぽを出す札の辺（`top` なら札の上の辺から上の部分を指す）
const ARROW_ORDER = {
    below: ['top', 'left', 'right', 'bottom'],
    right: ['left', 'top', 'bottom', 'right'],
    left: ['right', 'top', 'bottom', 'left'],
};

/**
 * 小さな部分の札（吹き出し）のしっぽ。札が部分のどちら側にあるかで辺を決め、辺の上では部分の真ん中に向ける
 * （札の角からは出さない）。札が部分に重なっているときは、しっぽを出さない。
 * @param {object} box - 札の矩形。
 * @param {object} rect - 部分の矩形。
 * @param {string} side - 札を置いた側（`below` / `right` / `left`）。
 * @param {number} edge - しっぽを札の角から離す幅。
 * @returns {?{side: string, offset: number}} しっぽを出す辺と、辺の始め（上・下の辺は左、左・右の辺は上）からの位置。
 */
const arrowFor = (box, rect, side, edge) => {
    const along = (center, start, len) =>
        clamp(center - start, Math.min(edge, len / 2), Math.max(len - edge, len / 2));
    const cx = (rect.left + rect.right) / 2;
    const cy = (rect.top + rect.bottom) / 2;
    const w = box.right - box.left;
    const h = box.bottom - box.top;
    const fits = {
        top: box.top >= rect.bottom,
        bottom: box.bottom <= rect.top,
        left: box.left >= rect.right,
        right: box.right <= rect.left,
    };
    const arrowSide = (ARROW_ORDER[side] || ARROW_ORDER.below).find((s) => fits[s]);
    if (!arrowSide) return null;
    const offset = arrowSide === 'top' || arrowSide === 'bottom' ? along(cx, box.left, w) : along(cy, box.top, h);
    return { side: arrowSide, offset };
};

// しっぽの先が、部分の幅（横の辺から出るときは高さ）の外にあるか
const arrowMisses = (box, rect, arrow) => {
    if (!arrow) return false;
    const vertical = arrow.side === 'top' || arrow.side === 'bottom';
    const tip = (vertical ? box.left : box.top) + arrow.offset;
    return vertical ? tip < rect.left || tip > rect.right : tip < rect.top || tip > rect.bottom;
};

// 置く側ごとの、札の左上の候補（最初のものほど部分に近い）。札どうしが重なるときのために、
// 部分の外に置くものは横に、中に置くものは下にずらした候補も作る
const candidatesFor = (side, rect, size, gap) => {
    const { width: w, height: h } = size;
    const step = (n, len) =>
        Array.from({ length: 2 * n + 1 }, (_, i) => (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * len);
    const centerX = (rect.left + rect.right) / 2 - w / 2;
    const centerY = (rect.top + rect.bottom) / 2 - h / 2;
    switch (side) {
        case 'below':
            return step(3, w / 2 + gap).map((dx) => ({ left: rect.left + dx, top: rect.bottom + gap }));
        case 'below-center':
            return step(6, w / 2 + gap).map((dx) => ({ left: centerX + dx, top: rect.bottom + gap }));
        case 'right':
            return step(2, h + gap).map((dy) => ({ left: rect.right + gap, top: centerY + dy }));
        case 'left':
            return step(2, h + gap).map((dy) => ({ left: rect.left - gap - w, top: centerY + dy }));
        case 'inside':
        default: {
            // 左の端を上から下へ、次に札 1 つぶん右の列を上から下へ（ヒントの吹き出しが上にかぶっていても、
            // 部分の中のどこかに置ける）。部分の外へは出さない（画面の端で切れたときは最後に画面の内側へ寄せる）
            const rows = Math.max(1, Math.min(24, Math.floor((rect.bottom - rect.top - gap) / (h + gap))));
            const cols = Math.max(1, Math.min(8, Math.floor((rect.right - rect.left - gap) / (w + gap))));
            return Array.from({ length: rows * cols }, (_, i) => ({
                left: rect.left + gap + Math.floor(i / rows) * (w + gap),
                top: rect.top + gap + (i % rows) * (h + gap),
            }));
        }
    }
};

/**
 * 札の置き方を決める。どの札も画面（margin の内側）からはみ出さず、ほかの札・小さな部分（ボタン・タブ）・
 * かぶせない矩形（ヒントの吹き出しなど）に重ならない候補を、部分に近いものから選ぶ。重ならない候補が
 * 無いときは、重なりがいちばん小さいものに置く。小さな部分の札は、しっぽの入るすき間（arrowGap）を空けて外に置き、
 * 部分を指すしっぽ（`arrow`）を返す。
 * スマホ（左にサイドレールがある画面）では、札をレールの右に置く（レールは札より上の層なので、下に隠れる）。レールの中の
 * 部分の札は先に、真横にだけ置いてしっぽで指す（縦にずらすと、しっぽが隣のボタンを指す）。せまくて重ならない置き場所が無い札は出さない（#4936）。
 * `keepClear`（課題バーの文・メニューバー）には、どの画面でも札をかけない。かかる札は、ほかの重ならない場所に置き、
 * 場所が無ければ出さない（課題の文が読めない・文を押すとタブが開くため・#5305）。かからない札の置き場所は変えない。
 * `mustPoint` の部分（タブ）の札は、よけた先でしっぽが自分の部分を指せなければ出さない（#5538）。
 * @param {object} args - 引数。
 * @param {Array<{label: string, rect: object, sides: Array<string>, small: ?boolean, mustPoint: ?boolean}>} args.parts - 部分
 *   （`findPartNameRects`）。先に書いたものから置く。
 * @param {{[label: string]: {width: number, height: number}}} args.sizes - 札の大きさ（label ごと。無い札は置かない）。
 * @param {{left: ?number, width: number, height: number}} args.viewport - 画面の大きさ（`left` はサイドレールの幅。
 *   hint-targets.js の hintViewport）。
 * @param {Array<object>} [args.avoid] - かぶせない矩形。
 * @param {Array<object>} [args.keepClear] - 札をかけるくらいなら、札を出さない矩形。
 * @param {number} [args.gap] - 部分と札のすき間。
 * @param {number} [args.margin] - 画面の端から空ける幅。
 * @param {number} [args.arrowGap] - 小さな部分と札のすき間（しっぽが入る）。
 * @param {number} [args.arrowEdge] - しっぽを札の角から離す幅。
 * @returns {Array<{label: string, left: number, top: number, width: number, height: number, small: boolean,
 *   arrow: ?{side: string, offset: number}}>} 札の置き場所（`arrow` は小さな部分とレールの中の部分の札のしっぽ。ほかは null）。
 */
export const computePartNameLayout = ({
    parts,
    sizes,
    viewport,
    avoid = [],
    keepClear = [],
    gap = 4,
    margin = 4,
    arrowGap = 10,
    arrowEdge = 10,
}) => {
    const viewportLeft = viewport.left || 0;
    const onPhone = viewportLeft > 0;
    const minLeft = viewportLeft + margin;
    const placed = [];
    const isOnRail = (part) => onPhone && !part.inBar && part.rect.right <= viewportLeft;
    const ordered = [...parts.filter(isOnRail), ...parts.filter((part) => !isOnRail(part))];
    const smallRects = parts.filter((part) => part.small).map((part) => part.rect);
    ordered.forEach((part) => {
        const size = sizes[part.label];
        if (!size || !(size.width > 0) || !(size.height > 0)) return;
        const onRail = isOnRail(part);
        if (onPhone && !onRail && isOutOfSight(part, viewport)) return;
        let sides = part.sides;
        if (onRail) sides = ['right'];
        // バーの中のボタンの札を横に置くと、となりのボタン（「ガイド」）を隠す
        else if (onPhone && part.inBar) sides = ['below'];
        // レールの中の部分の札は、レールの端からしっぽの分だけ空ける
        const rect = onRail ? { ...part.rect, right: viewportLeft } : part.rect;
        const maxLeft = Math.max(minLeft, viewport.width - size.width - margin);
        const maxTop = Math.max(margin, viewport.height - size.height - margin);
        const blockers = [
            ...placed,
            ...avoid,
            // 小さな部分は自分の部分にもかぶせない（札が部分を隠すと押す場所がわからない。どこにも置けないときだけ、
            // 重なりのいちばん小さい所に置く）。広い部分の札は自分の部分の中に置く
            ...(part.small ? smallRects : smallRects.filter((r) => r !== part.rect)),
        ];
        const pick = (rects) => {
            let best = null;
            for (const side of sides) {
                const candidates = candidatesFor(side, rect, size, part.small || onRail ? arrowGap : gap);
                for (const c of onRail ? candidates.slice(0, 1) : candidates) {
                    const left = clamp(c.left, minLeft, maxLeft);
                    const top = clamp(c.top, margin, maxTop);
                    const box = { left, top, right: left + size.width, bottom: top + size.height };
                    const score = rects.reduce((sum, b) => sum + overlapArea(box, b), 0);
                    if (best === null || score < best.score) best = { box, score, side };
                    if (score === 0) return best;
                }
            }
            return best;
        };
        let best = pick(blockers);
        const covers = keepClear.some((r) => overlapArea(best.box, r) > 0);
        if (covers) best = pick([...blockers, ...keepClear]);
        if ((onPhone || covers) && best.score > 0) return;
        const small = Boolean(part.small);
        const arrow = small || onRail ? arrowFor(best.box, part.rect, best.side, arrowEdge) : null;
        if (part.mustPoint && arrowMisses(best.box, part.rect, arrow)) return;
        placed.push({ ...best.box, label: part.label, small, arrow });
    });
    return placed.map((box) => ({
        label: box.label,
        left: box.left,
        top: box.top,
        width: box.right - box.left,
        height: box.bottom - box.top,
        small: box.small,
        arrow: box.arrow,
    }));
};
