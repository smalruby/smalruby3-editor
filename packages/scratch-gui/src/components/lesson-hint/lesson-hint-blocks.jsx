// ヒントの吹き出しの中に本物のブロックを描く。scratch-blocks の読み取り専用ワークスペースを
// 小さく inject して XML（lib/lessons/hint-blocks.js が Ruby から作る）を読み込む。
// スクリーンショットは使わない（ブロックの見た目・言語・色がエディタと同じになる）。
import PropTypes from 'prop-types';
import React, { useEffect, useRef } from 'react';
import { DEFAULT_MODE, getColorsForMode } from '../../lib/settings/color-mode';
import styles from './lesson-hint.css';

// エディタ（BLOCKS_DEFAULT_SCALE = 0.675）より大きく描く
const HINT_BLOCKS_SCALE = 0.8;
// 字が読める大きさの下限（エディタの 0.675 倍より少し小さい）。ヒントとじゅんびチェックの問いでは、入らなくても
// これより小さくしない（#5304・#5542）
const HINT_BLOCKS_READABLE_SCALE = 0.55;
// Blockly の縮小の下限（既定は 0.3）。keepReadable でないとき、幅の広いかたまりがここで止まって右が切れないように
// 下げておく
const HINT_BLOCKS_MIN_SCALE = 0.1;
// 絵のまわりの余白（px）
export const PADDING = 8;
// ハットブロックの帽子は原点より上に描かれる（lib/backpack/block-to-image.js と同じ補正）
const HAT_PADDING = 16;
// スクリプトとスクリプトのあいだ（ワークスペースの単位）
const SCRIPT_GAP = 24;
// 縮め直したすぐあとに、枠がこれ以下しか広がらないときは描き直さない（px）。縮めて低くなると吹き出しのスクロールバーが消え、その幅だけ
// 広がる。そこで大きく描き直すとまたスクロールバーが出て、くり返しになる
const REFIT_GROWTH = 24;

/**
 * 字が読める大きさより小さくしない絵（keepReadable）の、枠の幅ごとの高さ。枠を広げると、合わせて 0.8 倍まで大きく描き直すので
 * 高くなる（#5564）。
 * @param {object} args - 引数。
 * @param {number} args.readableWidth - 0.55 倍で描いたときの幅（px）。
 * @param {number} args.readableHeight - 0.55 倍で描いたときの高さ（px）。
 * @param {number} args.frameWidth - 枠の幅（px）。
 * @returns {number} 絵の高さ（px）。
 */
export const hintBlocksHeight = ({ readableWidth, readableHeight, frameWidth }) => {
    const padding = PADDING * 2;
    const enlarged = Math.max(1, (frameWidth - padding) / (readableWidth - padding));
    const ratio = Math.min(enlarged, HINT_BLOCKS_SCALE / HINT_BLOCKS_READABLE_SCALE);
    // 描くとき（renderBlocks）と同じく切り上げる
    return Math.ceil((readableHeight - padding) * ratio + padding);
};

const isHatBlock = (block) => {
    const root = block.getSvgRoot && block.getSvgRoot();
    return !!root && root.getAttribute('data-shapes') === 'hat';
};

/**
 * スクリプトを XML の順に、左をそろえて縦に並べる。
 * workspace.cleanUp() は読み取り専用のワークスペースでは使えない（Blockly は isMovable() が
 * false のブロックを動かさないため、x / y の無いスクリプトが全部 (0, 0) に重なったままになる）。
 * @param {object} workspace - ブロックを読み込んだワークスペース。
 */
const stackTopBlocks = (workspace) => {
    let y = 0;
    workspace.getTopBlocks(false).forEach((block, index) => {
        const rect = block.getBoundingRectangle();
        // ハットの帽子は矩形より上に描かれるので、2 つ目からはその分も空ける
        const top = y + (index > 0 && isHatBlock(block) ? HAT_PADDING : 0);
        block.moveBy(-rect.left, top - rect.top);
        y = top + (rect.bottom - rect.top) + SCRIPT_GAP;
    });
};

/**
 * 読み取り専用ワークスペースにブロックを描き、中身の大きさに合わせて div を広げる。吹き出しに入らない幅なら縮める。
 * @param {object} scratchBlocks - Blocks コンテナが作った ScratchBlocks（reducers/block-display）。
 * @param {HTMLElement} div - inject する div。
 * @param {string} xml - ブロックの XML。
 * @param {string} mediaPath - ブロックの画像の置き場所。
 * @param {string} colorMode - 色のモード（lib/settings/color-mode）。
 * @param {boolean} keepReadable - 字が読める大きさより小さくしないか（入らない分は、外の枠を横にスクロールする）。
 * @returns {{workspace: object, readableWidth: number, readableHeight: number, heightsAt: Function, refit: Function}}
 *   ワークスペース（dispose は呼ぶ側）、字が読める大きさで描いたときの幅と高さ（px）、枠の幅（px）を渡すと絵の高さ（px）を返す関数
 *   （`now` はいまの決まり、`shrunk` は下限を付けずに枠の幅まで縮めたとき）、枠の幅が変わったときに大きさを合わせ直す関数（合わせ直したら
 *   true を返す）。
 */
const renderBlocks = (scratchBlocks, div, xml, mediaPath, colorMode, keepReadable) => {
    // inject は main workspace を差し替えるので、エディタのワークスペースを戻す
    // （blocks-gesture-recovery などが getMainWorkspace() でエディタを見るため）
    const mainWorkspace = scratchBlocks.getMainWorkspace();
    const workspace = scratchBlocks.inject(div, {
        readOnly: true,
        media: mediaPath,
        scrollbars: false,
        zoom: {
            controls: false,
            wheel: false,
            pinch: false,
            startScale: HINT_BLOCKS_SCALE,
            minScale: HINT_BLOCKS_MIN_SCALE,
        },
        move: { scrollbars: false, drag: false, wheel: false },
        comments: false,
        collapse: false,
        sounds: false,
        trashcan: false,
        theme: new scratchBlocks.Theme(colorMode, getColorsForMode(colorMode)),
        scratchTheme: 'classic',
    });
    if (mainWorkspace && scratchBlocks.common && scratchBlocks.common.setMainWorkspace) {
        scratchBlocks.common.setMainWorkspace(mainWorkspace);
    }
    try {
        try {
            // VM の blockListener はエディタのワークスペースにしか付いていないが、念のため止める
            scratchBlocks.Events.disable();
            const dom = scratchBlocks.utils.xml.textToDom(xml);
            scratchBlocks.Xml.domToWorkspace(dom, workspace);
            // スクリプトが複数あるときは縦に並べる
            stackTopBlocks(workspace);
        } finally {
            scratchBlocks.Events.enable();
        }
        // 上に帽子がはみ出すのは、いちばん上のスクリプトだけ（2 つ目からは stackTopBlocks が空けた）
        const [firstBlock] = workspace.getTopBlocks(false);
        const hasHat = !!firstBlock && isHatBlock(firstBlock);
        const box = workspace.getBlocksBoundingBox();
        const contentWidth = box.right - box.left;
        const naturalWidth = Math.max(Math.ceil(contentWidth * HINT_BLOCKS_SCALE + PADDING * 2), 1);
        // div の幅は、縮めて描くときも縮める前の幅のままにする（見える幅は .blocks の max-width: 100% が決める）。
        // 縮めた幅を書くと、Ruby と横に並べたとき（.compare は flex）に 2 つの分け方が変わって枠がもう一度狭くなり、
        // 右の端が切れる
        div.style.width = `${naturalWidth}px`;
        const readableWidth = Math.ceil(contentWidth * HINT_BLOCKS_READABLE_SCALE + PADDING * 2);
        // CSS の min-width は max-width: 100% より強いので、枠より広いまま残り、外の枠がスクロールする
        if (keepReadable) div.style.minWidth = `${readableWidth}px`;
        const topAt = (scale) => PADDING + (hasHat ? HAT_PADDING * scale : 0);
        const heightAt = (scale) => Math.max(Math.ceil((box.bottom - box.top) * scale + topAt(scale) + PADDING), 1);
        const shownWidth = () => div.getBoundingClientRect().width;
        // 吹き出しの幅より広いかたまり（「言う」に「と」を入れたものなど）は、右が切れないように縮めて描く
        const scaleAt = (shown, fullWidth = contentWidth) =>
            shown > PADDING * 2 && shown + 1 < naturalWidth ? (shown - PADDING * 2) / fullWidth : HINT_BLOCKS_SCALE;
        const heightsAt = (frameWidth) => {
            const shown = Math.min(naturalWidth, frameWidth);
            return {
                now: heightAt(scaleAt(keepReadable ? Math.max(shown, readableWidth) : shown)),
                // 下限を付ける前（#5304 の前）の倍率は、切り上げた幅で割っていた。1px 高くならないよう、同じ式で求める
                shrunk: heightAt(scaleAt(shown, (naturalWidth - PADDING * 2) / HINT_BLOCKS_SCALE)),
            };
        };
        let fittedWidth = 0;
        const fit = () => {
            fittedWidth = shownWidth();
            const scale = scaleAt(fittedWidth);
            if (workspace.scale !== scale) workspace.setScale(scale);
            div.style.height = `${heightAt(scale)}px`;
            scratchBlocks.svgResize(workspace);
            // 内容の左上が見えるように平行移動する（スクロールバーは無い）
            workspace.translate(-box.left * scale + PADDING, -box.top * scale + topAt(scale));
        };
        fit();
        let shrunk = false;
        const refit = () => {
            const growth = shownWidth() - fittedWidth;
            if (Math.abs(growth) < 1 || (shrunk && growth > 0 && growth <= REFIT_GROWTH)) return false;
            shrunk = growth < 0;
            fit();
            return true;
        };
        return { workspace, readableWidth, readableHeight: heightAt(HINT_BLOCKS_READABLE_SCALE), heightsAt, refit };
    } catch (err) {
        // 描けなかったワークスペースを Blockly の一覧（common.getAllWorkspaces）に残さない
        workspace.dispose();
        throw err;
    }
};

const LessonHintBlocks = ({
    scratchBlocks,
    xml,
    mediaPath,
    colorMode = DEFAULT_MODE,
    keepReadable = false,
    frameStyle = null,
    onRendered,
}) => {
    const ref = useRef(null);

    useEffect(() => {
        const div = ref.current;
        if (!scratchBlocks || !xml || !div) return () => {};
        let rendered = null;
        try {
            rendered = renderBlocks(scratchBlocks, div, xml, mediaPath, colorMode, keepReadable);
        } catch (err) {
            // 描けなくても吹き出しの文言は出す
            // eslint-disable-next-line no-console
            console.warn('[lesson-hint] could not render the hint blocks:', err);
        }
        const notify = () => {
            if (!onRendered) return;
            if (rendered) onRendered(rendered.readableWidth, xml, rendered.readableHeight, rendered.heightsAt);
            else onRendered(0, xml, 0, null);
        };
        notify();
        // 描いたあとに吹き出しの幅が変わる（命令一覧を開いてエディタが狭くなる・画面の大きさを変える）ときも合わせ直す
        // 知らせの中で div の高さを書くと、ブラウザが「ResizeObserver loop …」のエラーを window に上げるので、次の描画に回す
        let observer = null;
        let frame = 0;
        if (rendered && typeof window.ResizeObserver === 'function') {
            observer = new window.ResizeObserver(() => {
                window.cancelAnimationFrame(frame);
                frame = window.requestAnimationFrame(() => {
                    if (rendered.refit()) notify();
                });
            });
            observer.observe(div);
        }
        return () => {
            if (observer) observer.disconnect();
            window.cancelAnimationFrame(frame);
            if (rendered) rendered.workspace.dispose();
            div.style.width = '';
            div.style.height = '';
            div.style.minWidth = '';
        };
    }, [scratchBlocks, xml, mediaPath, colorMode, keepReadable, onRendered]);

    const blocks = <div ref={ref} className={styles.blocks} data-testid="lesson-hint-blocks" />;
    return keepReadable ? (
        <div className={styles.blocksFrame} data-testid="lesson-hint-blocks-frame" style={frameStyle}>
            {blocks}
        </div>
    ) : (
        blocks
    );
};

LessonHintBlocks.propTypes = {
    colorMode: PropTypes.string,
    // 絵の枠の高さの上限（keepReadable のとき。lesson-hint.jsx が、練習用のパネルを隠さないために決める）
    frameStyle: PropTypes.shape({ maxHeight: PropTypes.number, overflowY: PropTypes.string }),
    keepReadable: PropTypes.bool,
    mediaPath: PropTypes.string.isRequired,
    onRendered: PropTypes.func,
    scratchBlocks: PropTypes.object,
    xml: PropTypes.string,
};

export default LessonHintBlocks;
