// 小さくしたヒントの札（components/lesson-hint/lesson-hint-minimized.jsx）の純粋関数。
// ヒントの吹き出しは閉じずに小さくでき、課題バーの近くに「いまのページの番号と短い見出し」の札として残る。
// 子どもはヒントを読んで操作するときに閉じてしまい、手順を見失っていた（#2129 の F2）ので、
// 小さくしても消えず、押せば同じページで元の大きさにもどる。
import { splitEmphasis } from './hint-text';

/** 札に出す見出しの長さ（字）。これより長いときは … で切る（札を小さく保つ。全文は戻して読む）。 */
export const MINIMIZED_HEADING_MAX = 24;

/**
 * 札に出す短い見出し。ヒントの文言の最初の文（改行・「。」・「. 」まで）から、強調の記号（`**`）を外して作る。
 * @param {?string} text - ヒントの文言（formatMessage したもの）。無ければ空。
 * @param {number} [max] - いちばん長い字数。
 * @returns {string} 見出し（無ければ空文字）。
 */
export const shortHintHeading = (text, max = MINIMIZED_HEADING_MAX) => {
    if (!text) return '';
    const plain = splitEmphasis(String(text))
        .map((part) => part.text)
        .join('')
        .trim();
    const firstLine = plain.split(/\r?\n/)[0];
    const sentence = firstLine.match(/^(.+?[。！？!?]|.+?\.(?=\s))/u);
    const head = (sentence ? sentence[1] : firstLine).trim();
    const chars = Array.from(head);
    return chars.length > max ? `${chars.slice(0, max).join('')}…` : head;
};

/**
 * 札を置く場所（viewport 座標の左上）。課題バーのすぐ下で、バーの「ヒント」ボタンの下に右をそろえる。
 * ステージの列（旗・止める・ステージの大きさのボタン）が下にあるときは、その左（コードエリアの右上）へずらし、
 * ステージの操作をじゃましない。そこがパレットにかかるとき（SP の狭い画面）は、パレットの右へずらす。
 * 札がツールバーのボタン・スイッチ（`obstacles`）を覆うときは、そのすぐ下へ下げる。SP の横向きでは課題バーの
 * すぐ下にルビータブのツールバーがあり、札がヒントの指す「命令一覧」のスイッチを覆って押せなかった（#3376）。
 * 下げた札がパネル（`panels`。開いている命令一覧）にかかるときは、パネルの右（エディタの上の端）へ横にずらす。
 * 下へ下げるだけでは、命令一覧の「◀」の次に検索の欄にかかった（#3384）。右に入らないとき・ずらすと
 * ステージの列にかかるときは下げたまま（パネルの中の押す部品は `obstacles` に入れておく）。画面の外には出さない。
 * @param {object} args - 引数。
 * @param {?{left: number, top: number, right: number, bottom: number}} args.bar - 課題バーの矩形（無ければ null）。
 * @param {?{left: number, top: number, right: number, bottom: number}} args.hintButton - バーの「ヒント」ボタンの矩形。
 * @param {?{left: number, top: number, right: number, bottom: number}} args.stage - ステージの列の矩形（見えなければ null）。
 * @param {?{left: number, top: number, right: number, bottom: number}} [args.palette] - パレットの矩形（見えなければ null）。
 * @param {Array<{left: number, top: number, right: number, bottom: number}>} [args.obstacles] - 札で覆わない
 *   部品の矩形（ツールバーのボタン・スイッチ、命令一覧の「◀」・検索の欄）。
 * @param {Array<{left: number, top: number, right: number, bottom: number}>} [args.panels] - 札がかかるなら
 *   右へよけるパネルの矩形（開いている命令一覧）。
 * @param {{width: number, height: number}} args.chip - 札の大きさ。
 * @param {{left: number, top: number, width: number, height: number}} args.viewport - 使える画面（hintViewport）。
 * @param {number} [args.gap] - バー・ステージの列から空ける幅（px）。
 * @param {number} [args.margin] - 画面の端から空ける幅（px）。
 * @returns {{left: number, top: number}} 札の左上。
 */
export const minimizedHintPosition = ({
    bar,
    hintButton,
    stage,
    palette = null,
    obstacles = [],
    panels = [],
    chip,
    viewport,
    gap = 6,
    margin = 8,
}) => {
    const top = (bar ? bar.bottom : viewport.top) + gap;
    let right = hintButton ? hintButton.right : viewport.width - margin;
    // 札の高さの帯にステージの列がかかっていて、札の右の端がその中に入るなら、ステージの列の左へ出す
    const overlapsStage =
        stage &&
        stage.right - stage.left > 0 &&
        stage.top < top + chip.height &&
        stage.bottom > top &&
        right > stage.left &&
        right - chip.width < stage.right;
    if (overlapsStage) right = stage.left - gap;
    const minLeft = (viewport.left || 0) + margin;
    const maxLeft = viewport.width - margin - chip.width;
    let left = Math.max(minLeft, Math.min(right - chip.width, maxLeft));
    const overlapsPalette =
        palette &&
        palette.right - palette.left > 0 &&
        palette.top < top + chip.height &&
        palette.bottom > top &&
        left < palette.right &&
        left + chip.width > palette.left;
    // パレットの右に入るときだけずらす（入らなければ、ずらしてもステージか画面の外にかかるので、そのまま）
    if (overlapsPalette && palette.right + gap <= (overlapsStage ? right : viewport.width - margin) - chip.width) {
        left = palette.right + gap;
    }
    // 覆うボタンがあれば、その下へ下げる（下げた先で別のボタンを覆えば、また下げる。ボタンの数で止まる）
    const coveredBottom = (chipLeft, chipTop) =>
        obstacles
            .filter(
                (o) =>
                    o &&
                    o.right - o.left > 0 &&
                    o.bottom - o.top > 0 &&
                    o.left < chipLeft + chip.width &&
                    o.right > chipLeft &&
                    o.top < chipTop + chip.height &&
                    o.bottom > chipTop,
            )
            .reduce((bottom, o) => Math.max(bottom, o.bottom), -Infinity);
    const pushDown = (chipLeft, from) => {
        let next = from;
        for (let i = 0; i <= obstacles.length; i++) {
            const bottom = coveredBottom(chipLeft, next);
            if (bottom === -Infinity) break;
            next = bottom + gap;
        }
        return next;
    };
    let chipTop = pushDown(left, top);
    // 札がかかるパネルがあれば、その右へずらす（右に入るときだけ）。ずらした先でも覆うボタンが無いかを見直す
    const coveredPanel = panels.find(
        (p) =>
            p &&
            p.right - p.left > 0 &&
            p.bottom - p.top > 0 &&
            p.left < left + chip.width &&
            p.right > left &&
            p.top < chipTop + chip.height &&
            p.bottom > chipTop,
    );
    if (coveredPanel && coveredPanel.right + gap + chip.width <= viewport.width - margin) {
        const shiftedLeft = coveredPanel.right + gap;
        const shiftedTop = pushDown(shiftedLeft, top);
        // ずらした先がステージの列にかかるなら、ずらさない（ステージの操作をじゃましない）
        const hitsStage =
            stage &&
            stage.right - stage.left > 0 &&
            stage.left < shiftedLeft + chip.width &&
            stage.right > shiftedLeft &&
            stage.top < shiftedTop + chip.height &&
            stage.bottom > shiftedTop;
        if (!hitsStage) {
            left = shiftedLeft;
            chipTop = shiftedTop;
        }
    }
    const maxTop = viewport.height - margin - chip.height;
    return { left, top: Math.max(0, Math.min(chipTop, maxTop)) };
};
