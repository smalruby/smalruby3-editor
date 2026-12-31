/**
 * まだ出していない、いま作っている作品の画像（ふりかえりの［ここまでを提出する］の回・EPIC #5514）。
 */
import { renderBlocksToCanvas } from './blocks-screenshot.js';
import log from './log.js';
import { getProjectThumbnail } from './store-project-thumbnail.js';

/**
 * いまのステージの画像。
 * @param {object} vm - VM
 * @returns {Promise<?string>} data URL。撮れなければ null
 */
const captureStage = (vm) =>
    new Promise((resolve) => {
        if (!vm || !vm.renderer) {
            resolve(null);
            return;
        }
        try {
            getProjectThumbnail(vm, resolve);
        } catch (err) {
            log.warn('[classroom] the stage could not be captured', err);
            resolve(null);
        }
    });

/**
 * いま編集しているスプライトのプログラムの画像。ほかのスプライトは撮らない: 撮るにはスプライトを切りかえることになり、
 * 見るだけで「元に戻す」の記録が消えるため（提出するときは全部撮る）。
 * @param {object} vm - VM
 * @param {?object} scratchBlocks - scratchBlocks
 * @returns {Promise<?{name: string, image: string}>} スプライトの名前と data URL。ブロックが無ければ null
 */
const captureProgram = async (vm, scratchBlocks) => {
    const target = vm && vm.editingTarget;
    const workspace = scratchBlocks && scratchBlocks.getMainWorkspace();
    if (!target || !target.sprite || !workspace) return null;
    try {
        const costume = target.sprite.costumes[target.currentCostume];
        const canvas = await renderBlocksToCanvas(workspace, costume?.asset?.encodeDataURI());
        return canvas ? { name: target.sprite.name, image: canvas.toDataURL('image/png') } : null;
    } catch (err) {
        log.warn('[classroom] the program could not be captured', err);
        return null;
    }
};

/**
 * どれかのスプライト（ステージも）にブロックがあるか。
 * @param {object} vm - VM
 * @returns {boolean} プログラムがある
 */
const hasProgram = (vm) =>
    !!vm &&
    !!vm.runtime &&
    vm.runtime.targets.some((t) => t.isOriginal && Object.keys((t.blocks && t.blocks._blocks) || {}).length > 0);

/**
 * いま作っている作品の画像を、提出と同じ形で返す。`programMissed` は、プログラムがあるのに撮れなかったとき true
 * （別のスプライトにある・まだブロックにしていない・撮るのに失敗した）。
 * @param {object} params - いまの作品
 * @param {object} params.vm - VM
 * @param {?object} params.scratchBlocks - scratchBlocks
 * @param {boolean} params.rubyModified - Ruby タブに、まだブロックにしていない文字がある（ブロックの画像は古いので撮らない）
 * @param {?string} params.thumbnail - 生徒が選んだ提出のサムネイル
 * @returns {Promise<{thumbnailUrl: ?string, screenshotUrls: Array<string>, screenshotLabels: Array<string>,
 *   programMissed: boolean}>} 画像
 */
const captureWorkImages = async ({ vm, scratchBlocks, rubyModified, thumbnail }) => {
    const [stage, program] = await Promise.all([
        thumbnail || captureStage(vm),
        rubyModified ? null : captureProgram(vm, scratchBlocks),
    ]);
    return {
        thumbnailUrl: stage,
        screenshotUrls: program ? [program.image] : [],
        screenshotLabels: program ? [program.name] : [],
        programMissed: !program && (rubyModified || hasProgram(vm)),
    };
};

export { captureStage, captureWorkImages };
