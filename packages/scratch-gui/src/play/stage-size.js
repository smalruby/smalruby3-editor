import layout, { STAGE_DISPLAY_SCALES, STAGE_DISPLAY_SIZES } from '../lib/layout-constants';

/** ステージの左右に、いつも空けておく幅（px）。右は［最初から］、キーのボタンもここに入る。 */
const SIDE_COLUMN_WIDTH = 120;

/**
 * ステージの倍率。高さいっぱいにし、左右のボタンの列にかからない大きさにする。
 * @param {number} width - 画面の幅。
 * @param {number} height - 画面の高さ。
 * @returns {number} 480 x 360 に対する倍率。
 */
const fitStageScale = (width, height) =>
    Math.max(
        0.1,
        Math.min(height / layout.standardStageHeight, (width - SIDE_COLUMN_WIDTH * 2) / layout.standardStageWidth),
    );

/**
 * ステージの大きさを変え、`stageSize` に渡す名前を返す。
 *
 * containers/stage.jsx は `stageSize` が変わったときだけ大きさを測り直すので、2 つの名前を交互に使う。
 * このページは別のビルドで、この表を読むのはステージだけなので、表を書きかえてもエディタに関わらない
 * （upstream のファイルを変えずに済ませるため）。
 * @param {number} scale - 倍率（`fitStageScale`）。
 * @param {?string} current - いまの名前。
 * @returns {string} 次の名前。
 */
const applyStageScale = (scale, current) => {
    const next =
        current === STAGE_DISPLAY_SIZES.large ? STAGE_DISPLAY_SIZES.largeConstrained : STAGE_DISPLAY_SIZES.large;
    STAGE_DISPLAY_SCALES[next] = scale;
    return next;
};

export { SIDE_COLUMN_WIDTH, applyStageScale, fitStageScale };
