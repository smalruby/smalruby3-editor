// ヒントのページのうち、いま出すものを決める（純粋関数）。
//
// - メッシュにつながっているときは「メッシュにつなごう」を、つながっていない（ひとりの）ときは「役を決めよう」を
//   飛ばす。飛ばしたページは、ページの数（n/N）にも「もどる」にも入れない。
// - いま読んでいるページは、つながった・切れた瞬間に消えないように、飛ばすページになっても残す。ほかのページへ
//   移ったあとで飛ばす。
//
// ページは、チャレンジの `steps` の番号（0 から。`steps` の後ろは最後の手段のページ）で覚える（reducers/lesson-mode.js の
// hintIndex）。飛ばすページが変わっても、同じページは同じ番号のまま。GA の `page` もこの番号で送る。
import { ROLE_STEP_KIND } from './lesson-role';

/** ヒントの「メッシュにつなごう」のページの `kind`（共通の文のページも、チャレンジごとの文のページも）。 */
export const CONNECT_STEP_KIND = 'connect';

const isSkipped = (step, meshConnected) =>
    Boolean(step) && step.kind === (meshConnected ? CONNECT_STEP_KIND : ROLE_STEP_KIND);

/**
 * いま出すページの番号を、順に並べたもの。
 * @param {object} args - 引数。
 * @param {Array<object>} args.steps - チャレンジの手順のページ。
 * @param {number} args.pageCount - 飛ばす前のページの数（最後の手段のページをふくむ）。
 * @param {boolean} args.meshConnected - メッシュにつながっているか。
 * @param {number} args.current - いま読んでいるページの番号（飛ばすページでも残す）。
 * @returns {Array<number>} ページの番号。
 */
export const visibleHintPages = ({ steps, pageCount, meshConnected, current }) =>
    Array.from({ length: pageCount }, (_, page) => page).filter(
        (page) => page === current || !isSkipped(steps[page], meshConnected),
    );

/**
 * 「進める」で移るページの番号。
 * @param {object} args - visibleHintPages と同じ。
 * @returns {number} 次のページ。最後のページなら、いまのページ。
 */
export const nextHintPage = (args) => visibleHintPages(args).find((page) => page > args.current) ?? args.current;

/**
 * 「もどる」で移るページの番号。
 * @param {object} args - visibleHintPages と同じ。
 * @returns {number} 前のページ。最初のページなら、いまのページ。
 */
export const prevHintPage = (args) =>
    visibleHintPages(args)
        .reverse()
        .find((page) => page < args.current) ?? args.current;
