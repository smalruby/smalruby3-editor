// チャレンジを始めた画面に写すスクリプト（チャレンジの `startScript`・#4898）。
// 始めからスクリプトがいくつも入っているチャレンジでは、作品を開くと全部のスクリプトの真ん中が写り（containers/blocks.jsx の
// scrollCenter）、ヒント 1 が直すように言うスクリプトが画面の外になる。印のあるチャレンジだけ、そのスクリプトの頭が
// 見える位置へスクリプトエリアを動かす（動かすのは use-start-script.js）。ここは、探すのと位置を決めるのを純粋関数で持つ。
import { procedureName } from './challenge-start';

// パレット（スクリプトエリアの左の端）と、上の端から空ける幅
const AREA_MARGIN_LEFT = 24;
const AREA_MARGIN_TOP = 12;
// 吹き出しの右に置くときに空ける幅
const BALLOON_GAP = 12;
// 右に入りきらないときに、吹き出しがスクリプトの左の端にかかってよい幅（hint-targets.js の SCRIPT_EDGE と同じ考え）
const BALLOON_EDGE = 40;

const definitionName = (blocks, block) => {
    const input = block.inputs && block.inputs.custom_block;
    const prototype = input ? blocks.getBlock(input.block) : null;
    return prototype && prototype.mutation ? procedureName(prototype.mutation.proccode) : null;
};

/**
 * `startScript` の印に合うスクリプトの、いちばん上のブロックの id。
 * @param {?object} target - スプライト（VM の target）。
 * @param {?{hat: ?string, key: ?string, procedure: ?Array<string>}} mark - 印。`hat` はハットの opcode、`key` は
 *   「〜キーが押されたとき」のキー、`procedure` は定義ブロックの名前（locale ごとの名前を全部並べる）。
 * @returns {?string} ブロックの id。無ければ null。
 */
export const findStartScriptId = (target, mark) => {
    const blocks = target && target.blocks;
    if (!blocks || !mark) return null;
    const matches = (block) => {
        if (!block) return false;
        if (mark.procedure) {
            return block.opcode === 'procedures_definition' && mark.procedure.includes(definitionName(blocks, block));
        }
        if (block.opcode !== mark.hat) return false;
        const key = block.fields && block.fields.KEY_OPTION;
        return !mark.key || Boolean(key && key.value === mark.key);
    };
    return blocks.getScripts().find((id) => matches(blocks.getBlock(id))) || null;
};

/**
 * スクリプトの頭が見えるか（スクリプトエリアの中にあり、吹き出しに隠れない）。吹き出しは左の端に 40px までかかってよい。
 * @param {object} args - 引数。
 * @param {{left: number, top: number, right: number, bottom: number}} args.area - パレットを除いたスクリプトエリア。
 * @param {{left: number, top: number, right: number, bottom: number}} args.head - いちばん上のブロックの矩形。
 * @param {?{left: number, top: number, right: number, bottom: number}} [args.balloon] - よける吹き出し。
 * @returns {boolean} 見えれば true。
 */
export const isStartScriptShown = ({ area, head, balloon = null }) => {
    if (head.left < area.left || head.top < area.top || head.top >= area.bottom || head.left >= area.right) {
        return false;
    }
    return (
        !balloon ||
        balloon.right - head.left <= BALLOON_EDGE ||
        balloon.left >= head.right ||
        balloon.top >= head.bottom ||
        balloon.bottom <= head.top
    );
};

/**
 * スクリプトの頭を置く位置の候補（viewport 座標の左上。先に書いたものから試し、頭が見えたら決める）。
 * - ふつうはスクリプトエリアの左上。吹き出しがそこにかぶるときは吹き出しの右の上。右に頭の幅が入らなければ、吹き出しが
 *   左の端に 40px までかかってよい。それも入らない狭い画面（1024×768）では左上（パレットを指す吹き出しは縦の真ん中に
 *   出るので、頭はその上に見える）。
 * - 吹き出しの下に頭が入るなら、そこも候補にする。スクロールには限りがあり（いちばん左のスクリプトはスクリプトエリアの
 *   横の真ん中まで、いちばん下のスクリプトは縦の真ん中まで）、いちばん下の短いスクリプトは上の候補に届かずに
 *   吹き出しに隠れることがある。
 * @param {object} args - 引数。
 * @param {{left: number, top: number, right: number, bottom: number}} args.area - パレットを除いたスクリプトエリア。
 * @param {{width: number, height: number}} args.head - いちばん上のブロックの大きさ。
 * @param {?{left: number, top: number, right: number, bottom: number}} [args.balloon] - よける吹き出し。
 * @returns {Array<{left: number, top: number}>} 頭の左上の候補。
 */
export const startScriptPositions = ({ area, head, balloon = null }) => {
    const left = area.left + AREA_MARGIN_LEFT;
    const top = area.top + AREA_MARGIN_TOP;
    const covers = balloon && balloon.left < area.right && balloon.right - left > BALLOON_EDGE;
    if (!covers) return [{ left, top }];
    const beside = Math.min(balloon.right + BALLOON_GAP, area.right - head.width);
    const positions = [{ left: beside >= balloon.right - BALLOON_EDGE ? beside : left, top }];
    const under = balloon.bottom + BALLOON_GAP;
    if (under + head.height <= area.bottom) positions.push({ left, top: under });
    return positions;
};
