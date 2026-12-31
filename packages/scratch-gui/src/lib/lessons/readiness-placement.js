// 「先にじゅんびチェックをする？」を置く場所（問いの札は lesson-readiness-check.jsx の placeOf が決める）。
// スマホのサイドレールは札より上の層にある。CSS の既定（画面の真ん中）に置くと、レールの下に隠れる（#4946）。レールがある
// ときは、使える範囲（hint-targets.js の hintViewport。「できた！」と同じ）の中に左右を収める。
// レールの無い画面では場所も幅も変えない（幅は CSS のまま）。
// 札は left を真ん中にして描く（CSS の translateX(-50%)）。

// 画面の端・サイドレールとのあいだ（px）
const GAP = 8;
// 最大の幅（px。lesson-readiness-offer.css の .dialog の 26rem と同じ）
const OFFER_MAX_WIDTH = 416;

/**
 * 「先にじゅんびチェックをする？」を置く場所: スマホでは、使える範囲の真ん中で、課題バーのすぐ下。CSS の既定は縦の
 * 真ん中を画面の 30% にそろえるので、横向きの低い画面では上の端が画面の外に出る。下の端も画面の中に収め、入りきらない
 * 分は中を縦にスクロールする（アドレスバーが出た横向きの iPhone SE は、高さが 230px ほどしかない）。
 * @param {{left: number, top: number, width: number, height: number}} viewport - 使える画面（hintViewport）。
 * @returns {?{left: number, width: number, top: number, maxHeight: number, transform: string}} style。CSS の既定でよければ
 *   null。
 */
export const readinessOfferPlace = (viewport) =>
    viewport.left > 0
        ? {
              left: (viewport.left + viewport.width) / 2,
              width: Math.min(OFFER_MAX_WIDTH, viewport.width - viewport.left - 2 * GAP),
              top: viewport.top + GAP,
              maxHeight: viewport.height - viewport.top - 2 * GAP,
              transform: 'translateX(-50%)',
          }
        : null;
