// チャレンジを開いたときに 1 回だけ、`startScript` のスクリプトの頭が見える位置へスクリプトエリアを動かす hook（#4898）。
// 位置は start-script.js が決める。upstream の containers/blocks.jsx は変えず、エディタの workspace をここから動かす
// （blocks.jsx は動いた位置をスプライトごとに覚えるので、タブを切りかえてもどってもその位置のまま）。
// 開いた直後はパレット（チャレンジのブロックだけにしぼる）と吹き出し（ブロックの絵が描かれると広がる）の大きさが変わるので、
// 落ち着くのを待ってから動かす。
import { useEffect, useRef, useState } from 'react';
import { HINT_TARGETS, findHintTargetRect } from './hint-targets';
import { findStartScriptId, isStartScriptShown, startScriptPositions } from './start-script';

const POLL_MS = 100;
// これだけ待っても落ち着かなければ、そのときの配置で動かす（コードタブが出ていないなど、動かせなければやめる）
const MAX_POLLS = 50;
// 吹き出しが、動いたスクリプトをよける・ステージの側へ移るのを待つ回数（吹き出しは 300ms ごとに置き直す）
const REPLACE_POLLS = 6;
const CODE_AREA = '[class*="blocks_blocks_"] .blocklySvg';
const PALETTE_BLOCKS = '[class*="blocks_blocks_"] .blocklyFlyout';
const BALLOON = '[data-testid="lesson-hint"]';
// 吹き出しの中のブロックの絵（読み取り専用のワークスペースに描かれたブロック）か、描けなかったときの文言
const BALLOON_BLOCKS = `${BALLOON} [data-testid="lesson-hint-blocks"] [data-id], [data-testid="lesson-hint-blocks-error"]`;

const visibleRect = (el) => {
    const r = el ? el.getBoundingClientRect() : null;
    return r && r.width > 0 && r.height > 0 ? r : null;
};

/**
 * @param {object} args - 引数。
 * @param {?object} args.current - いま開いているチャレンジ（getCurrentChallenge）。
 * @param {number} args.session - チャレンジを開いた回数（getCurrentHint の `session`）。変わったら動かす。
 * @param {?object} args.scratchBlocks - ScratchBlocks。
 * @param {?object} args.vm - VM。
 * @returns {boolean} ヒント 1 の吹き出しをステージの側に出すか。パレットを指す吹き出しが、スクリプトをどこへ動かしても
 *   頭を隠すときに true（授業のパソコンの 1300×600・#4942）。チャレンジを開き直すと false にもどる。
 */
export const useStartScript = ({ current, session, scratchBlocks, vm }) => {
    // 動かしたか（いま開いているチャレンジで動かすものが無いか）を、開いた回数で覚える。画面の組みかえでこの部品が
    // 作り直されたときは、開いているチャレンジを済んだものとして、生徒が動かした位置を変えない
    const doneRef = useRef(current ? session : null);
    // 吹き出しをステージの側に出すと決めたときの、開いた回数
    const [asideSession, setAsideSession] = useState(null);
    const challenge = current ? current.challenge : null;
    const mark = challenge ? challenge.startScript : null;
    const step = challenge ? challenge.steps[0] : null;
    const target = step ? step.target : null;
    const hasBlocks = Boolean(step && step.blocks);

    useEffect(() => {
        if (!mark || !vm || !scratchBlocks || doneRef.current === session) return () => {};
        // スクリプトエリアを指す吹き出しは、自分でスクリプトをよける（hint-targets.js）。ほかの吹き出しをこちらがよける。
        // 自分でよける吹き出しも、狭い画面ではよける所が無くて頭に重なることがある。動かしたあとに確かめ、重なっていたら
        // こちらがよける
        const avoidsBalloon = target !== HINT_TARGETS.CODE_AREA;
        let timer = null;
        let polls = 0;
        let previous = null;
        let checkAt = null;
        let opened = false;
        const stop = () => {
            window.clearInterval(timer);
            document.removeEventListener('pointerdown', onPress, true);
            document.removeEventListener('wheel', onWheel, true);
        };
        const finish = () => {
            doneRef.current = session;
            stop();
        };
        // 動かす前に生徒がスクリプトエリアを触ったら、もう動かさない。パレットのブロックを押したときも同じ（つかんで
        // 運んでいるあいだに、置く先が動かないように）。パレットをホイールで動かすのは数えない
        const touched = (e, selector) => Boolean(e.target && e.target.closest && e.target.closest(selector));
        const onPress = (e) => {
            if (touched(e, `${CODE_AREA}, ${PALETTE_BLOCKS}`)) finish();
        };
        const onWheel = (e) => {
            if (touched(e, CODE_AREA)) finish();
        };
        // いちばん上のブロックだけの形（下につながるブロックは、同じ g の中の別の g にある）
        const headOf = (block) =>
            block
                ? visibleRect(
                      Array.from(block.getSvgRoot().children).find((el) => el.classList.contains('blocklyPath')),
                  )
                : null;
        const move = (area, balloon) => {
            const workspace = scratchBlocks.getMainWorkspace();
            const id = findStartScriptId(vm.editingTarget, mark);
            const block = workspace && id ? workspace.getBlockById(id) : null;
            let head = headOf(block);
            if (!area || !head) return false;
            if (checkAt !== null) {
                if (isStartScriptShown({ area, head, balloon })) return true;
                // 吹き出しが移れなかった（ステージの側が狭い）。頼むのをやめて、下の決め方で置き直す
                setAsideSession(null);
            }
            const scrollTo = (to) => {
                workspace.scroll(workspace.scrollX + to.left - head.left, workspace.scrollY + to.top - head.top);
                head = headOf(block);
            };
            const positions = startScriptPositions({ area, head, balloon });
            for (const to of positions) {
                scrollTo(to);
                if (!head || isStartScriptShown({ area, head, balloon })) return true;
            }
            // どこへ動かしても頭が吹き出しに隠れる。1 回だけ、吹き出しにステージの側へ移ってもらい、移れたかを少しあとに
            // 確かめる。スクリプトは、はじめの候補（パレットのそばの吹き出しの右の上）に置く。スクリプトエリアの左上に置くと、
            // 2 ページ目の吹き出しがパレットのそばにもどったときに、スクリプトが丸ごと隠れる
            if (balloon && checkAt === null && polls < MAX_POLLS) {
                setAsideSession(session);
                scrollTo(positions[0]);
                checkAt = polls + REPLACE_POLLS;
            }
            return true;
        };
        const poll = () => {
            polls += 1;
            const last = polls >= MAX_POLLS;
            const area = findHintTargetRect(HINT_TARGETS.CODE_AREA, document);
            const balloon = visibleRect(document.querySelector(BALLOON));
            const layout = JSON.stringify([area, balloon]);
            const settled = layout === previous;
            previous = layout;
            if (balloon) opened = true;
            // 出ていた吹き出しを生徒が小さくしたら、よけるものが無いので待たない
            const drawn = balloon ? !hasBlocks || document.querySelector(BALLOON_BLOCKS) : opened;
            const ready =
                checkAt === null ? settled && (drawn || !avoidsBalloon) : settled && drawn && polls >= checkAt;
            const checking = checkAt !== null;
            const moved = (ready || last) && move(area, avoidsBalloon || checkAt !== null ? balloon : null);
            if (moved && !avoidsBalloon && !checking && !last) checkAt = polls + REPLACE_POLLS;
            // ステージの側へ移るよう頼んだ（move が checkAt を入れた）ときは、移れたかを確かめるまで続ける
            else if (last || (moved && (checking || checkAt === null))) finish();
        };
        timer = window.setInterval(poll, POLL_MS);
        document.addEventListener('pointerdown', onPress, true);
        document.addEventListener('wheel', onWheel, true);
        return stop;
    }, [hasBlocks, mark, scratchBlocks, session, target, vm]);

    return Boolean(current) && asideSession === session;
};
