// じゅんびチェックの問いの札と「先にじゅんびチェックをする？」を置く場所。
// スマホのサイドレールは札より上の層にあり、コードエリアはパレットの右から画面の外まで続く。CSS の既定（画面の真ん中）や
// コードエリアの真ん中に置くと、レールの下に隠れるか、画面の右へ切れて「次の問いへ」を押せない（#4946）。レールがある
// ときは、使える範囲（hint-targets.js の hintViewport。問いの札・「できた！」と同じ）の中に左右を収める。
// レールの無い画面では場所も幅も変えない（幅は CSS のまま）。
// どちらの札も left を真ん中にして描く（CSS の translateX(-50%)）。

// 画面の端・サイドレールとのあいだ（px）
const GAP = 8;
// 問いの札の最大の幅（px。lesson-readiness-check.css の .panel の 36rem と同じ）
const CHECK_MAX_WIDTH = 576;
// 「先にじゅんびチェックをする？」の最大の幅（px。lesson-readiness-offer.css の .dialog の 26rem と同じ）
const OFFER_MAX_WIDTH = 416;
// コードエリアの上下の端とのあいだ（px）
const CODE_AREA_GAP = 12;

/**
 * 使える範囲（サイドレールの右）に収まる真ん中の x と幅。
 * @param {{left: number, width: number}} viewport - 使える画面（hintViewport）。
 * @param {number} maxWidth - 最大の幅（px）。
 * @param {?number} center - 置きたい真ん中の x。null なら使える範囲の真ん中。
 * @returns {{left: number, width: number}} 真ん中の x と幅。
 */
const fitRightOfRail = (viewport, maxWidth, center) => {
    const min = viewport.left + GAP;
    const max = viewport.width - GAP;
    const width = Math.min(maxWidth, max - min);
    const wanted = center === null ? (min + max) / 2 : center;
    return { left: Math.min(Math.max(wanted, min + width / 2), max - width / 2), width };
};

/**
 * 問いの札を置く場所: コードエリアの上のほうの真ん中。スマホでは、使える範囲に左右を収める。
 * @param {object} args - 引数。
 * @param {?{left: number, top: number, right: number, bottom: number}} args.codeArea - コードエリアの矩形。
 * @param {{left: number, width: number}} args.viewport - 使える画面（hintViewport）。
 * @returns {?{left: number, width: ?number, top: ?number, maxHeight: ?number}} 札の style。CSS の既定でよければ null。
 */
export const readinessCheckPlace = ({ codeArea, viewport }) => {
    const center = codeArea ? (codeArea.left + codeArea.right) / 2 : null;
    const vertical = codeArea
        ? {
              top: codeArea.top + CODE_AREA_GAP,
              maxHeight: codeArea.bottom - codeArea.top - 2 * CODE_AREA_GAP,
          }
        : null;
    if (viewport.left > 0) return { ...fitRightOfRail(viewport, CHECK_MAX_WIDTH, center), ...vertical };
    return vertical ? { left: center, ...vertical } : null;
};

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
              ...fitRightOfRail(viewport, OFFER_MAX_WIDTH, null),
              top: viewport.top + GAP,
              maxHeight: viewport.height - viewport.top - 2 * GAP,
              transform: 'translateX(-50%)',
          }
        : null;
