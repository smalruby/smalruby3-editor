// レッスンモードのヒントの吹き出し。指す場所（lib/lessons/hint-targets.js）のそばに出し、
// 中に本物のブロック（LessonHintBlocks）を描く。spotlight のときは周りを暗くして指す場所を照らす。
// 押す場所のグループが決まっているページ（hint-targets.js の hintGroup）は、決まった角に置き、照らすときは押す場所・
// 見る場所・吹き出しの 3 つを残して暗くする（lesson-hint-dim.jsx・#4975）。
// Ruby のコースでは、ブロックの絵の右に同じプログラムの Ruby（LessonHintRuby）を並べ、ルビータブの場所
// （エディタの行・ツールバー）は周りを暗くせずに黄色の輪で指す（hint-targets.js の hintRing）。
// 最後のページは「うまく動かないときは」と「正解のプログラムを確認する」（最後の手段）。押すと吹き出しの中で
// 「置き換えますか？」を確かめ、「正解のプログラムにする」で正解のプログラムを入れる（onInsertCode）。
// 最初のフォーカスは「やめる」に置き、Esc は「やめる」と同じ。最後のページの「進める」は「おわり」
// （押すと閉じる）。
// 読んで作るチャレンジ（`mode: 'readDiagram'`）は最後の手段のページを持たず、3 ページ目の答えをブロックで描くだけ
// （lib/lessons/read-diagram.js。ページは steps と同じ形なので、この部品は文言の下の一言 `note` を出すだけ）。
// ヘッダー（色の帯）をドラッグすると吹き出しを動かせる（マウス・タッチ。Pointer Events）。動かした位置は
// ページを進めても保ち（じゃまだから動かした場所に、また戻ってこないように）、吹き出しを閉じると元の置き方に戻る。
// 動かしたあとは指す場所から離れるので、しっぽは消す（スポットライトは指す場所を照らし続ける）。
// ヘッダーの「－」は閉じずに小さくする（onClose。課題バーの近くに札が残り、押すと同じページで元にもどる・
// lesson-hint-minimized.jsx）。子どもはヒントを読んで操作するときに閉じてしまい、手順を見失っていたため。
// 枠・しっぽ・ヘッダー・ボタンの見た目は共通の吹き出し（components/balloon）を使う。
// document.body に portal で出す（エディタの列のレイアウトに影響しない）。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defineMessages, useIntl } from 'react-intl';
import {
    HINT_SIDES,
    HINT_TARGETS,
    clampHintPosition,
    coveredPanelArea,
    computeHintCornerPlacement,
    computeHintPlacement,
    findHintAvoidRects,
    findHintClearance,
    findHintCornerArea,
    findHintFocusRect,
    findHintLookRects,
    findHintTargetRect,
    findPracticePanelRects,
    focusSides,
    hintCoversMore,
    hintGroup,
    hintGroupMaxWidth,
    hintRing,
    hintViewport,
    hintWideWidth,
    preferredSides,
    settleDraggedHint,
} from '../../lib/lessons/hint-targets';
import { splitEmphasis } from '../../lib/lessons/hint-text';
import { formatRoleMessage } from '../../lib/lessons/role-swap';
import BalloonButton from '../balloon/balloon-button.jsx';
import BalloonHeader from '../balloon/balloon-header.jsx';
import Balloon, { BALLOON_VARIANTS } from '../balloon/balloon.jsx';
import LessonHintBlocks, { PADDING, hintBlocksHeight } from './lesson-hint-blocks.jsx';
import LessonHintDim from './lesson-hint-dim.jsx';
import LessonHintRuby from './lesson-hint-ruby.jsx';
import styles from './lesson-hint.css';

// 文言の `**…**` を強調して出す（lib/lessons/hint-text.js）。文字として出すので、訳の中の記号は HTML にならない
const EmphasizedText = ({ text }) =>
    splitEmphasis(text).map((part, i) =>
        part.strong ? (
            <strong key={i} className={styles.emphasis} data-testid="lesson-hint-emphasis">
                {part.text}
            </strong>
        ) : (
            <React.Fragment key={i}>{part.text}</React.Fragment>
        ),
    );

EmphasizedText.propTypes = {
    text: PropTypes.string.isRequired,
};

const messages = defineMessages({
    ariaLabel: {
        id: 'gui.lessonHint.ariaLabel',
        description: 'Accessible name of the hint balloon in lesson mode',
        defaultMessage: 'Hint',
    },
    position: {
        id: 'gui.lessonHint.position',
        description: 'Which hint this is out of how many',
        defaultMessage: 'Hint {number} of {count}',
    },
    prev: {
        id: 'gui.lessonHint.prev',
        description: 'Button that goes back to the previous hint',
        defaultMessage: 'Back',
    },
    next: {
        id: 'gui.lessonHint.next',
        description: 'Button that goes on to the next hint',
        defaultMessage: 'Next',
    },
    minimize: {
        id: 'gui.lessonHint.minimize',
        description:
            'Button in the header of the hint balloon that makes the balloon small (a small tag stays near the ' +
            'lesson task bar, and pressing it shows the same hint page again)',
        defaultMessage: 'Make the hint small',
    },
    debugTitle: {
        id: 'gui.lessonHint.debugTitle',
        description: 'Heading of the last hint page with tips for when the program does not work',
        defaultMessage: 'If it does not work',
    },
    checkAnswer: {
        id: 'gui.lessonHint.checkAnswer',
        description: 'Button on the last hint page that asks whether to replace the program with the correct one',
        defaultMessage: 'See the correct program',
    },
    checkAnswerConfirm: {
        id: 'gui.lessonHint.checkAnswerConfirm',
        description: 'Confirmation shown before replacing the program with the correct one',
        defaultMessage: 'Replace your program with the correct program? The program you made will be deleted.',
    },
    checkAnswerReplace: {
        id: 'gui.lessonHint.checkAnswerReplace',
        description: 'Button that replaces the program with the correct one (says what happens)',
        defaultMessage: 'Use the correct program',
    },
    checkAnswerCancel: {
        id: 'gui.lessonHint.checkAnswerCancel',
        description: 'Button that cancels replacing the program',
        defaultMessage: 'Cancel',
    },
    finish: {
        id: 'gui.lessonHint.finish',
        description: 'Button on the last hint page that closes the hint balloon',
        defaultMessage: 'Finish',
    },
    dragLabel: {
        id: 'gui.lessonHint.dragLabel',
        description: 'Tooltip of the header of the hint balloon, which can be dragged to move the balloon',
        defaultMessage: 'Drag to move',
    },
    insertCodeError: {
        id: 'gui.lessonHint.insertCodeError',
        description: 'Shown under the insert button when the program cannot be inserted yet',
        defaultMessage: 'The program cannot be inserted yet. Do the earlier hints first.',
    },
    blocksError: {
        id: 'gui.lessonHint.blocksError',
        description: 'Shown when the blocks of a hint could not be drawn',
        defaultMessage: '(These blocks could not be drawn.)',
    },
});

const SPOTLIGHT_PADDING = 4;

const sameRect = (a, b) =>
    a === b || (a && b && a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom);

/**
 * 指す場所の矩形と吹き出しの置き方を測る。指す場所はタブの切り替えなどで現れたり消えたり
 * するので、resize のほかに短い間隔でも測り直す（変わったときだけ state を更新する）。
 * @param {?string} target - 指す場所。
 * @param {?object} focus - 場所の中の指す 1 つのもの（見つからなければ target を指す）。
 * @param {?string} alsoTarget - 同じページでもう 1 つ押す場所。
 * @param {boolean} noPalette - パレットを使わないページか（スマホで、ステージをふさがないようパレットの上に出してよい）。
 * @param {boolean} reading - 図を読むページか（グループの置き場所を使わない）。
 * @param {?object} vm - VM（ステージのスプライトの位置を求める）。
 * @param {object} balloonRef - 吹き出しの ref。
 * @param {Array} deps - 測り直すきっかけ（ヒントの番号やブロックの描画）。
 * @returns {{targetRect: ?object, alsoRect: ?object, lookRects: ?Array<object>, placement: ?object,
 *   maxWidth: ?number, areaRight: ?number, panels: Array<object>, fitBalloon: Function, remeasure: Function}} 測った結果。`alsoRect` はもう 1 つ押す場所、`lookRects` は押した結果を
 *   見る場所（グループの無い場所は null）、`maxWidth` は吹き出しの幅の上限（決めないときは null）、
 *   `areaRight` はスクリプトエリアの右の端（出ていなければ null）、`panels` は開いている練習用のパネルの矩形、
 *   `fitBalloon` は、広げてよい幅 `width` と、その幅だと絵を縮めていたときに見えていたパネルの所を隠すか `coversMore` を求める関数
 *   （広げないときの幅・広げるときの幅・幅を渡すと絵がいまより高くなる分を返す関数・縮めていたときの高さを測る関数と、生徒が
 *   動かしていれば、その場所 `chosen` を渡す）。
 */
const useHintPlacement = (target, focus, alsoTarget, noPalette, reading, vm, balloonRef, deps) => {
    const [state, setState] = useState({
        targetRect: null,
        alsoRect: null,
        lookRects: null,
        placement: null,
        maxWidth: null,
        areaRight: null,
        panels: [],
    });
    // 指す場所と、吹き出しの置き方（幅を渡すと、その幅で置いたときの置き方）
    const locate = useCallback(() => {
        const el = balloonRef.current;
        if (!el || typeof document === 'undefined') return null;
        // 押すもの 1 つ（focus）が見えていればそれを、無ければ場所（target）を指す
        const focusRect = focus ? findHintFocusRect(focus, document, { vm }) : null;
        const targetRect = focusRect || (target ? findHintTargetRect(target, document) : null);
        const size = el.getBoundingClientRect();
        // しっぽをヘッダーの帯の横・閉じるボタンの上に出さないよう、どちらの位置も吹き出しからの相対で渡す
        const header = el.querySelector('[data-testid="lesson-hint-drag-handle"]');
        const close = el.querySelector('[data-testid="lesson-hint-close"]');
        const balloon = {
            width: size.width,
            height: size.height,
            header: header ? header.getBoundingClientRect().bottom - size.top : 0,
            closeLeft: close ? close.getBoundingClientRect().left - size.left : null,
        };
        const viewport = viewportSize();
        // 置き場所をグループで決めてあれば、いつもそこに置く
        const group = reading ? null : hintGroup(target, document, alsoTarget, focus);
        const lookRects = group ? findHintLookRects(group, document) : null;
        const alsoRect = group && alsoTarget ? findHintTargetRect(alsoTarget, document) : null;
        const maxWidth = hintGroupMaxWidth(group, document);
        const place = (width = balloon.width, height = balloon.height) => {
            const sized = { ...balloon, width, height };
            if (group) {
                return computeHintCornerPlacement({
                    corner: group.corner,
                    balloon: sized,
                    viewport,
                    ...findHintCornerArea(group, document, sized, viewport),
                });
            }
            return computeHintPlacement({
                target: targetRect,
                balloon: sized,
                viewport,
                sides: focusRect ? focusSides(focus) : preferredSides(target),
                avoid: findHintAvoidRects(document, target, focusRect ? focus : null),
                clearance: findHintClearance(document, target, focusRect ? focus : null, noPalette),
            });
        };
        return { targetRect, alsoRect, lookRects, maxWidth, place };
    }, [target, focus, alsoTarget, noPalette, reading, vm, balloonRef]);
    const measure = useCallback(() => {
        const located = locate();
        if (!located) return;
        const { targetRect, alsoRect, lookRects, maxWidth, place } = located;
        const placement = place();
        const area = findHintTargetRect(HINT_TARGETS.CODE_AREA, document);
        const areaRight = area && area.right;
        const panels = findPracticePanelRects(document);
        setState((prev) =>
            sameRect(prev.targetRect, targetRect) &&
            sameRect(prev.alsoRect, alsoRect) &&
            prev.maxWidth === maxWidth &&
            prev.areaRight === areaRight &&
            JSON.stringify(prev.lookRects) === JSON.stringify(lookRects) &&
            JSON.stringify(prev.panels) === JSON.stringify(panels) &&
            prev.placement &&
            prev.placement.left === placement.left &&
            prev.placement.top === placement.top &&
            prev.placement.side === placement.side &&
            JSON.stringify(prev.placement.arrow) === JSON.stringify(placement.arrow)
                ? prev
                : { targetRect, alsoRect, lookRects, placement, maxWidth, areaRight, panels },
        );
    }, [locate]);
    const fitBalloon = useCallback(
        ({ normal, wide, growthAt, measureShrunk, chosen }) => {
            const located = locate();
            if (!located) return { width: wide, coversMore: false };
            let palette = findHintTargetRect(HINT_TARGETS.PALETTE, document);
            const panels = findPracticePanelRects(document);
            let { place } = located;
            const el = balloonRef.current;
            const viewport = viewportSize();
            const maxHeight = maxBalloonHeight(viewport);
            let rightLimit = Infinity;
            if (chosen) {
                // 動かしたあとは、いま描く場所で決める。動かす前の置き場所で決めると、そこでは隠さない幅が、
                // 動かした場所では基板を隠すことがある（#5636）
                const current = el.getBoundingClientRect();
                place = (width = current.width, height = current.height) =>
                    settleDraggedHint(chosen, { width, height }, viewport, panels);
                // 生徒がパレットの上に置いたときは、ふつうの幅で隠している所より左を隠さなければよい
                if (palette) palette = { ...palette, right: Math.min(palette.right, place(normal).left) };
                // 広げた分が右へ伸びて、生徒が隠さずに置いたステージを隠さないようにする
                const stage = findHintTargetRect(HINT_TARGETS.STAGE, document);
                if (stage) rightLimit = Math.max(stage.left, chosen.left + chosen.width);
            }
            // 幅で文の折り返しが変わるので、その幅にして測り、すぐ戻す（画面には出ない）
            const atWidth = (width, measureHeight) => {
                const before = el.style.maxWidth;
                el.style.maxWidth = `${width}px`;
                const height = measureHeight();
                el.style.maxWidth = before;
                return height;
            };
            const heightAt = (width) => {
                const height = atWidth(width, () => el.getBoundingClientRect().height);
                return Math.min(height + growthAt(width), maxHeight);
            };
            const normalHeight =
                panels.length > 0
                    ? atWidth(normal, () => measureShrunk(() => el.getBoundingClientRect().height))
                    : null;
            const width = hintWideWidth({
                place,
                palette,
                panels,
                heightAt,
                normalHeight,
                normal,
                wide,
                rightLimit,
            });
            const coversMore =
                panels.length > 0 &&
                hintCoversMore({ place, panels, width, height: heightAt(width), normal, normalHeight });
            return { width, coversMore };
        },
        [locate, balloonRef],
    );

    // 幅の上限が決まると吹き出しの大きさが変わるので、測り直す
    useLayoutEffect(measure, [measure, state.maxWidth, ...deps]);
    useEffect(() => {
        window.addEventListener('resize', measure);
        const timer = window.setInterval(measure, 300);
        return () => {
            window.removeEventListener('resize', measure);
            window.clearInterval(timer);
        };
    }, [measure]);

    return { ...state, fitBalloon, remeasure: measure };
};

const viewportSize = () => hintViewport(document, window);

// 画面の端から空ける幅（px。hint-targets.js の置き方の margin と同じ）
const VIEWPORT_MARGIN = 8;

// 吹き出しの高さの上限（px）。課題バーの下から画面の下まで
const maxBalloonHeight = (viewport) => viewport.height - viewport.top - 2 * VIEWPORT_MARGIN;

// ブロックの絵と Ruby を横に並べる吹き出しの幅（px。lesson-hint.css の .balloon-compare と同じ 31.25rem）
const COMPARE_WIDTH = 500;
// ふつうの吹き出しと、図のある吹き出しの幅（px。lesson-hint.css の .balloon の 22rem・.balloon-wide の 30rem と同じ）
const BALLOON_WIDTH = 352;
const BALLOON_WIDE_WIDTH = 480;

// ドラッグとみなすまでに動かす距離（px）。ヘッダーを押しただけの手ぶれで吹き出しを動かさない
const DRAG_THRESHOLD = 4;

/**
 * ヘッダーをドラッグして吹き出しを動かす（Pointer Events なのでマウスとタッチの両方）。
 * 動かした位置は画面の内側に収め、吹き出しの大きさ（ページで変わる）や画面の大きさが変わったときも収め直す。
 * 生徒が動かした場所（`chosen`）と、収めて描く場所（`shown`）を分けて覚え、いつも `chosen` から収め直す。大きさが
 * 元に戻れば、動かした場所に戻る（収めた場所で上書きすると、広がったときにずれた場所が残って基板を隠す・#5616）。
 * 基板をたたんで広がっているあいだに動かしたときは、開いて狭くなった吹き出しが基板を隠さないよう、右の端を保つ
 * （`settleDraggedHint`）。
 * @param {object} balloonRef - 吹き出しの ref。
 * @param {Function} onMoved - 生徒が動かした場所（`chosen`）を、動かすたびに知らせる関数。
 * @param {Array} deps - 収め直すきっかけ（ページの番号など）。
 * @returns {{position: ?{left: number, top: number}, onPointerDown: Function}} 描く位置（動かしていなければ null）と取っ手の handler。
 */
const useHintDrag = (balloonRef, onMoved, deps) => {
    const [place, setPlace] = useState(null);
    const cleanupRef = useRef(null);

    const onPointerDown = useCallback(
        (e) => {
            // 閉じるボタンなど、ヘッダーの中のボタンはふつうに押せるようにする
            if (e.button > 0 || (e.target && e.target.closest && e.target.closest('button'))) return;
            const el = balloonRef.current;
            if (!el) return;
            e.preventDefault();
            const start = el.getBoundingClientRect();
            const offset = { x: e.clientX - start.left, y: e.clientY - start.top };
            const origin = { x: e.clientX, y: e.clientY };
            const pointerId = e.pointerId;
            let moving = false;
            let onMove = null;
            const stop = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', stop);
                window.removeEventListener('pointercancel', stop);
                cleanupRef.current = null;
            };
            onMove = (ev) => {
                if (
                    typeof pointerId !== 'undefined' &&
                    typeof ev.pointerId !== 'undefined' &&
                    ev.pointerId !== pointerId
                ) {
                    return;
                }
                // ボタンを離したのに pointerup が来なかったとき（窓の外で離した等）は、ここで終える
                // （押していないのに吹き出しがポインタについてくる、を残さない）
                if (ev.pointerType === 'mouse' && ev.buttons === 0) {
                    stop();
                    return;
                }
                // 押しただけ（手ぶれの数 px）では動かさない（動かすとしっぽが消えてしまう）
                if (!moving && Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) < DRAG_THRESHOLD) return;
                moving = true;
                // 画面の外まで引いたときは、見えている（収めた）場所を、生徒が動かした場所として覚える
                const { width, height } = el.getBoundingClientRect();
                const pulled = { left: ev.clientX - offset.x, top: ev.clientY - offset.y };
                const shown = clampHintPosition(pulled, { width, height }, viewportSize());
                const clear = coveredPanelArea(shown, { width, height }, findPracticePanelRects(document)) === 0;
                const chosen = { ...shown, width, clear };
                setPlace({ chosen, shown });
                onMoved(chosen);
            };
            if (cleanupRef.current) cleanupRef.current();
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', stop);
            window.addEventListener('pointercancel', stop);
            cleanupRef.current = stop;
        },
        [balloonRef, onMoved],
    );

    // ドラッグの途中で閉じたとき（unmount）に window の listener を残さない
    useEffect(
        () => () => {
            if (cleanupRef.current) cleanupRef.current();
        },
        [],
    );

    // ページが変わって大きさが変わったとき・画面の大きさが変わったときも、
    // 生徒が動かした場所から画面の内側に収め直す
    const reclamp = useCallback(() => {
        setPlace((prev) => {
            const el = balloonRef.current;
            if (!prev || !el) return prev;
            const { width, height } = el.getBoundingClientRect();
            const panels = findPracticePanelRects(document);
            const shown = settleDraggedHint(prev.chosen, { width, height }, viewportSize(), panels);
            return shown.left === prev.shown.left && shown.top === prev.shown.top ? prev : { ...prev, shown };
        });
    }, [balloonRef]);
    useLayoutEffect(reclamp, [reclamp, ...deps]);
    useEffect(() => {
        window.addEventListener('resize', reclamp);
        const timer = window.setInterval(reclamp, 300);
        return () => {
            window.removeEventListener('resize', reclamp);
            window.clearInterval(timer);
        };
    }, [reclamp]);

    return { position: place && place.shown, onPointerDown };
};

// 絵のために吹き出しの大きさをまだ決めていない（LessonHint の fit）
const NO_FIT = Object.freeze({ key: null, roomy: false, width: null, frameStyle: null });

const LessonHint = ({
    activityDiagram = null,
    alsoTarget = null,
    blocksError = false,
    blocksXml,
    colorMode,
    count,
    debug = [],
    focus = null,
    hasCode = false,
    index,
    insertErrors = [],
    label = null,
    lastResort = false,
    mediaPath = './static/blocks-media/default/',
    onClose,
    onFinish,
    onInsertCode,
    onNext,
    noPalette = false,
    note = null,
    onPrev,
    page = index,
    reading = false,
    ruby = null,
    scratchBlocks,
    spotlight = false,
    target,
    tip: wrongPlaceTip = null,
    title,
    vm = null,
}) => {
    const intl = useIntl();
    const balloonRef = useRef(null);
    const [renderedTick, setRenderedTick] = useState(0);
    // ブロックの絵の字が読める幅（px）。Ruby と横に並べるとき、絵をこれより狭めない
    const [blocksMinWidth, setBlocksMinWidth] = useState(0);
    // blocksMinWidth がどの絵のものか（ページをめくった直後は、まだ前のページの絵の幅が入っている）
    const [measuredXml, setMeasuredXml] = useState(null);
    // 絵を字の読める大きさで描いたときの高さ（px）
    const [readableHeight, setReadableHeight] = useState(0);
    // 枠の幅を渡すと、絵の高さ（いま・縮めていたとき）を返す関数（lesson-hint-blocks.jsx の heightsAt）
    const heightsAtRef = useRef(null);
    const handleRendered = useCallback((readableWidth, xml, height, heightsAt) => {
        heightsAtRef.current = heightsAt;
        setBlocksMinWidth(readableWidth);
        setReadableHeight(height);
        setMeasuredXml(xml);
        setRenderedTick((t) => t + 1);
    }, []);
    // 絵のために吹き出しの大きさを決めたページの印（下の pageKey）と、決めたこと。`roomy` は、ふつうの並べ方と幅では絵が字の
    // 読める大きさで入らなかったか、`width` は広げる幅の上限（#5304）、`frameStyle` は絵の枠の高さの上限（#5600）
    const [fit, setFit] = useState(NO_FIT);
    // アクティビティ図は 1 ページ目だけ（毎ページ描くと情報が多すぎる・docs/lessons/design.md の「アクティビティ図」）
    const diagram = index === 0 && !lastResort ? activityDiagram : null;
    // 置き方の測り直しは、図が出た・消えたときだけ（図の要素は描くたびに作り直されるので、要素では見ない）
    const hasDiagram = Boolean(diagram);
    const { targetRect, alsoRect, lookRects, placement, maxWidth, areaRight, panels, fitBalloon } = useHintPlacement(
        target,
        focus,
        alsoTarget,
        noPalette,
        reading,
        vm,
        balloonRef,
        [page, blocksXml, renderedTick, hasDiagram, wrongPlaceTip, ruby, fit.key],
    );
    // 絵が字の読める大きさ（0.55 倍）で入らないページは、場所を広げる（Ruby と並べるページは縦に重ね、絵だけのページは
    // 吹き出しを広げる）。広げたあとの幅で判断し直すと行ったり来たりするので、ページと使える幅ごとに 1 回だけ、ふつうの
    // 並べ方で測って決める。ステージの大きさを変えたとき（areaRight）・練習用のパネルを開いた、たたんだとき（panels）・
    // 窓の高さを変えたとき（吹き出しは下、パネルは上にそろうので、低くすると近づく）も決め直す。生徒が動かしたあとは、
    // 動かした場所で決める（draggedRef）
    const pageKey = JSON.stringify([
        page,
        blocksXml,
        ruby,
        hasDiagram,
        maxWidth,
        areaRight,
        panels,
        window.innerWidth,
        window.innerHeight,
    ]);
    // 生徒が動かした場所と、そのとき決めてあった大きさ（動かしていなければ null）。幅を決めるときだけ見るので ref で持つ
    // （state にすると、ドラッグの途中で大きさを決め直してしまう）
    const draggedRef = useRef(null);
    const currentFitRef = useRef(null);
    useLayoutEffect(() => {
        currentFitRef.current = fit.key === pageKey ? fit : null;
    }, [fit, pageKey]);
    const handleMoved = useCallback((chosen) => {
        draggedRef.current = { chosen, fit: currentFitRef.current };
        // 前に見たページで決めた大きさは、動かす前の場所のもの。そのページに戻ったら、動かした場所で決め直す
        if (!currentFitRef.current) setFit(NO_FIT);
    }, []);
    // pageKey が変わると、幅を決め直すあいだ吹き出しがふつうの幅に戻るので、そのときも収め直す
    const { position: dragged, onPointerDown } = useHintDrag(balloonRef, handleMoved, [
        renderedTick,
        lastResort,
        pageKey,
        fit.key,
    ]);
    const hasPanels = panels.length > 0;
    const decided = fit.key === pageKey;
    const roomy = decided && fit.roomy;
    useLayoutEffect(() => {
        if (decided || !blocksXml || measuredXml !== blocksXml || !balloonRef.current) return;
        const frame = balloonRef.current.querySelector('[data-testid="lesson-hint-blocks-frame"]');
        const heightsAt = heightsAtRef.current;
        if (!frame || !heightsAt || frame.clientWidth <= 0) return;
        const { chosen, fit: draggedFit } = draggedRef.current || {};
        // 動かしたときと同じ画面に戻ったら、そのときの大きさに戻す
        if (draggedFit && draggedFit.key === pageKey) {
            setFit(draggedFit);
            return;
        }
        // readableWidth は切り上げた値なので、1px までの不足は入ったとみなす
        const fits = frame.clientWidth + 1 >= blocksMinWidth;
        if (fits && (ruby || !hasPanels)) return;
        // Ruby と並べるページは、もう広い（COMPARE_WIDTH）ので重ねるだけ。絵だけのページは、パレットと練習用のパネルを隠さない幅まで広げる
        const normal = hasDiagram ? BALLOON_WIDE_WIDTH : BALLOON_WIDTH;
        // 広げたあとで決め直すときは、まだ大きく描いたままのことがあるので、いまの絵の高さとの差で求める
        const { height } = frame.firstElementChild.getBoundingClientRect();
        const growthAt = (w) => {
            if (fits) return heightsAt(frame.clientWidth).now - height;
            const next = hintBlocksHeight({
                readableWidth: blocksMinWidth,
                readableHeight,
                frameWidth: frame.clientWidth + w - normal,
            });
            return next - height;
        };
        let shrunk = 0;
        // 絵を縮めていたとき（#5304 の前）の高さに枠をして測り、すぐ戻す。そのときの描き方と同じく、縮めない絵を入れた枠の幅
        // （吹き出しにスクロールバーが出れば、その分狭い）に合わせて縮めた高さにする
        const measureShrunk = (measureHeight) => {
            const { height: heightBefore, overflowY } = frame.style;
            frame.style.overflowY = 'hidden';
            frame.style.height = `${heightsAt(Infinity).shrunk}px`;
            shrunk = heightsAt(frame.clientWidth).shrunk;
            frame.style.height = `${shrunk}px`;
            const measured = measureHeight();
            frame.style.height = heightBefore;
            frame.style.overflowY = overflowY;
            return measured;
        };
        const { width, coversMore } = ruby
            ? { width: null, coversMore: false }
            : fitBalloon({ normal, wide: fits ? normal : COMPARE_WIDTH, growthAt, measureShrunk, chosen });
        if (fits && !coversMore) return;
        // 練習用のパネルの、縮めていたときに見えていた所を隠すなら、枠をそのときの高さまでにして、入らない分は枠の中を動かして読む。
        // 足りないのが絵の下の余白だけなら、動かすものが無いのでスクロールバーを出さない
        const scrollBar = frame.offsetHeight - frame.clientHeight;
        const missing = heightsAt(frame.clientWidth).now + scrollBar - shrunk;
        const frameStyle = coversMore
            ? { maxHeight: shrunk, overflowY: missing > PADDING ? 'auto' : 'hidden' }
            : null;
        setFit({ key: pageKey, roomy: !fits, width, frameStyle });
    }, [
        decided,
        blocksXml,
        measuredXml,
        blocksMinWidth,
        readableHeight,
        pageKey,
        renderedTick,
        ruby,
        hasDiagram,
        hasPanels,
        fitBalloon,
    ]);
    // 「正解のプログラムを確認する」を押して、置き換えてよいかを確かめているところか（ページが変わったらやめる）
    const [confirming, setConfirming] = useState(false);
    useEffect(() => setConfirming(false), [page, lastResort]);
    // 確認を開いたら、やめる方にフォーカスを置く（Enter を続けて押して、取り消せない置き換えをしないように）。
    // やめたら、押したボタンにフォーカスを戻す（デザインシステムの「警告と確認の使い分け」）
    const cancelInsertRef = useRef(null);
    const insertButtonRef = useRef(null);
    const refocusInsertRef = useRef(false);
    useEffect(() => {
        if (confirming) {
            if (cancelInsertRef.current) cancelInsertRef.current.focus();
        } else if (refocusInsertRef.current) {
            refocusInsertRef.current = false;
            if (insertButtonRef.current) insertButtonRef.current.focus();
        }
    }, [confirming]);
    const handleAskInsert = useCallback(() => setConfirming(true), []);
    const handleCancelInsert = useCallback(() => {
        refocusInsertRef.current = true;
        setConfirming(false);
    }, []);
    // Esc はやめる方と同じ（吹き出しそのものは閉じない）
    const handleConfirmKeyDown = useCallback(
        (event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            handleCancelInsert();
        },
        [handleCancelInsert],
    );
    const handleConfirmInsert = useCallback(() => {
        setConfirming(false);
        if (onInsertCode) onInsertCode();
    }, [onInsertCode]);

    if (typeof document === 'undefined') return null;

    const blocksPart = (
        <>
            {blocksXml ? (
                <LessonHintBlocks
                    scratchBlocks={scratchBlocks}
                    xml={blocksXml}
                    mediaPath={mediaPath}
                    colorMode={colorMode}
                    keepReadable
                    frameStyle={decided ? fit.frameStyle : null}
                    onRendered={handleRendered}
                />
            ) : null}
            {blocksError ? (
                <p className={styles.blocksError} data-testid="lesson-hint-blocks-error">
                    {intl.formatMessage(messages.blocksError)}
                </p>
            ) : null}
        </>
    );

    const side = placement ? placement.side : HINT_SIDES.CENTER;
    // 動かしたあとは指す場所から離れるので、しっぽは出さない
    const arrow = placement && !dragged ? placement.arrow : null;
    const isLastPage = index >= count - 1;
    let balloonStyle = { visibility: 'hidden' };
    if (dragged) balloonStyle = { left: dragged.left, top: dragged.top };
    else if (placement) balloonStyle = { left: placement.left, top: placement.top };
    // 課題バーの下から画面の下までに収める（CSS の max-height は画面の高さだけを見るので、高い吹き出しの
    // 下の端が画面の外に出る。上の端は hintViewport の top でバーの下にそろえる）
    const viewport = viewportSize();
    if (viewport.top > 0) balloonStyle.maxHeight = maxBalloonHeight(viewport);
    // 吹き出しの種類ごとの幅（css の max-width）より狭いときだけ効く
    const widthLimits = [maxWidth, roomy && fit.width].filter(Boolean);
    if (widthLimits.length > 0) balloonStyle['--hint-max-width'] = `${Math.min(...widthLimits)}px`;
    // ルビータブの場所は、周りを暗くせずに輪で指す（スポットライトの代わり）
    const ring = hintRing(target) && targetRect;
    const showRuby = Boolean(ruby) && !lastResort;
    // ブロックの絵と Ruby を横に並べるときは、吹き出しを広げる
    const compare = showRuby && Boolean(blocksXml || blocksError);
    // 幅を狭めたときと、横に並べると絵の字が読めないほど縮むページでは、縦に重ねる（スマホの幅と同じ）
    const stacked = roomy || (Boolean(maxWidth) && maxWidth < COMPARE_WIDTH);
    let balloonClassName = styles.balloon;
    if (hasDiagram) balloonClassName = styles.balloonWide;
    if (compare || roomy) balloonClassName = styles.balloonCompare;
    const arrowStyle = arrow
        ? side === HINT_SIDES.RIGHT || side === HINT_SIDES.LEFT
            ? { top: arrow.y }
            : { left: arrow.x }
        : null;

    return createPortal(
        <>
            {ring ? (
                <div
                    className={styles.ring}
                    data-testid="lesson-hint-ring"
                    style={{
                        left: targetRect.left - SPOTLIGHT_PADDING,
                        top: targetRect.top - SPOTLIGHT_PADDING,
                        width: targetRect.right - targetRect.left + SPOTLIGHT_PADDING * 2,
                        height: targetRect.bottom - targetRect.top + SPOTLIGHT_PADDING * 2,
                    }}
                />
            ) : null}
            {spotlight && lookRects && !hintRing(target) ? (
                <LessonHintDim
                    look={lookRects}
                    padding={SPOTLIGHT_PADDING}
                    press={[targetRect, alsoRect].filter(Boolean)}
                    top={viewport.top}
                />
            ) : null}
            {spotlight && targetRect && !ring && !lookRects ? (
                <div
                    className={styles.spotlight}
                    data-testid="lesson-hint-spotlight"
                    style={{
                        // 影が課題バーを暗くしないよう、バーの下の端より上を切る。箱の外に出る影を残すため、
                        // ほかの 3 辺は影の広がり（css の 200vmax）まで広げる
                        clipPath:
                            viewport.top > 0
                                ? `inset(${viewport.top - (targetRect.top - SPOTLIGHT_PADDING)}px -200vmax -200vmax -200vmax)`
                                : null,
                        left: targetRect.left - SPOTLIGHT_PADDING,
                        top: targetRect.top - SPOTLIGHT_PADDING,
                        width: targetRect.right - targetRect.left + SPOTLIGHT_PADDING * 2,
                        height: targetRect.bottom - targetRect.top + SPOTLIGHT_PADDING * 2,
                    }}
                />
            ) : null}
            <Balloon
                ref={balloonRef}
                variant={BALLOON_VARIANTS.PANEL}
                arrowSide={arrow ? side : null}
                arrowStyle={arrowStyle}
                // 図のあるページは、図が字の読める大きさのまま収まるよう吹き出しを少し広げる。ブロックの絵と
                // Ruby を並べるページと、絵が字の読める大きさで入らないページはもう少し広げる
                className={balloonClassName}
                data-testid="lesson-hint"
                data-side={side}
                data-target={target || ''}
                data-dragged={dragged ? 'true' : 'false'}
                data-compare={compare ? 'true' : 'false'}
                data-roomy={roomy ? 'true' : 'false'}
                role="dialog"
                aria-label={intl.formatMessage(messages.ariaLabel)}
                style={balloonStyle}
            >
                <BalloonHeader
                    className={styles.dragHandle}
                    data-testid="lesson-hint-drag-handle"
                    title={intl.formatMessage(messages.dragLabel)}
                    onPointerDown={onPointerDown}
                    // 閉じずに小さくする（data-testid は前の「閉じる」のまま。押すと札が残る）
                    closeIcon="－"
                    closeLabel={intl.formatMessage(messages.minimize)}
                    closeTestId="lesson-hint-close"
                    onClose={onClose}
                >
                    <span data-testid="lesson-hint-position">
                        {intl.formatMessage(messages.position, { number: index + 1, count })}
                    </span>
                </BalloonHeader>
                <div className={styles.body}>
                    {lastResort ? (
                        <>
                            <div className={styles.debugTitle} data-testid="lesson-hint-debug-title">
                                {intl.formatMessage(messages.debugTitle)}
                            </div>
                            {debug.length > 0 ? (
                                <ul className={styles.debugList} data-testid="lesson-hint-debug">
                                    {debug.map((tip) => (
                                        <li key={tip.id}>
                                            <EmphasizedText text={formatRoleMessage(intl, tip)} />
                                        </li>
                                    ))}
                                </ul>
                            ) : null}
                            {hasCode && !confirming ? (
                                <button
                                    type="button"
                                    ref={insertButtonRef}
                                    className={styles.insertButton}
                                    data-testid="lesson-hint-insert-code"
                                    onClick={handleAskInsert}
                                >
                                    {intl.formatMessage(messages.checkAnswer)}
                                </button>
                            ) : null}
                            {hasCode && confirming ? (
                                <div
                                    className={styles.confirm}
                                    data-testid="lesson-hint-insert-code-confirm"
                                    role="alertdialog"
                                    aria-label={intl.formatMessage(messages.checkAnswer)}
                                    onKeyDown={handleConfirmKeyDown}
                                >
                                    <p className={styles.confirmText}>
                                        {intl.formatMessage(messages.checkAnswerConfirm)}
                                    </p>
                                    <div className={styles.confirmButtons}>
                                        <BalloonButton
                                            ref={cancelInsertRef}
                                            data-testid="lesson-hint-insert-code-no"
                                            onClick={handleCancelInsert}
                                        >
                                            {intl.formatMessage(messages.checkAnswerCancel)}
                                        </BalloonButton>
                                        <BalloonButton
                                            primary
                                            data-testid="lesson-hint-insert-code-yes"
                                            onClick={handleConfirmInsert}
                                        >
                                            {intl.formatMessage(messages.checkAnswerReplace)}
                                        </BalloonButton>
                                    </div>
                                </div>
                            ) : null}
                            {hasCode && insertErrors.length > 0 ? (
                                <div
                                    className={styles.insertError}
                                    data-testid="lesson-hint-insert-code-error"
                                    role="alert"
                                >
                                    <div className={styles.insertErrorTitle}>
                                        {intl.formatMessage(messages.insertCodeError)}
                                    </div>
                                    {insertErrors.map((text, i) => (
                                        <div key={i}>{text}</div>
                                    ))}
                                </div>
                            ) : null}
                        </>
                    ) : (
                        <>
                            {diagram ? (
                                <div className={styles.activityDiagram} data-testid="lesson-hint-activity-diagram">
                                    {diagram}
                                </div>
                            ) : null}
                            {wrongPlaceTip ? (
                                <p className={styles.tip} data-testid="lesson-hint-tip" role="alert">
                                    {intl.formatMessage(wrongPlaceTip)}
                                </p>
                            ) : null}
                            {title ? (
                                <p className={styles.title} data-testid="lesson-hint-title">
                                    <EmphasizedText text={formatRoleMessage(intl, title)} />
                                </p>
                            ) : null}
                            {note ? (
                                <p className={styles.note} data-testid="lesson-hint-note">
                                    {formatRoleMessage(intl, note)}
                                </p>
                            ) : null}
                            {label && (blocksXml || blocksError) ? (
                                <p className={styles.blocksLabel} data-testid="lesson-hint-blocks-label">
                                    {intl.formatMessage(label.message, {
                                        name:
                                            typeof label.name === 'string'
                                                ? label.name
                                                : intl.formatMessage(label.name),
                                    })}
                                </p>
                            ) : null}
                            {compare ? (
                                <div
                                    className={classNames(styles.compare, { [styles.compareStacked]: stacked })}
                                    data-testid="lesson-hint-compare"
                                    data-stacked={stacked ? 'true' : 'false'}
                                >
                                    <div
                                        className={styles.compareBlocks}
                                        style={{ '--hint-blocks-min-width': `${blocksMinWidth}px` }}
                                    >
                                        {blocksPart}
                                    </div>
                                    <div className={styles.compareRuby}>
                                        <LessonHintRuby ruby={ruby} />
                                    </div>
                                </div>
                            ) : (
                                <>
                                    {blocksPart}
                                    {showRuby ? <LessonHintRuby ruby={ruby} /> : null}
                                </>
                            )}
                        </>
                    )}
                </div>
                <div className={styles.footer}>
                    <BalloonButton data-testid="lesson-hint-prev" disabled={index <= 0} onClick={onPrev}>
                        {intl.formatMessage(messages.prev)}
                    </BalloonButton>
                    {isLastPage ? (
                        // 最後のページのあとは無いので、「進める」の代わりに「おわり」で閉じる。
                        // ×（onClose）とちがい、次に開くときは 1 ページ目から（onFinish・#1528）
                        <BalloonButton primary data-testid="lesson-hint-finish" onClick={onFinish || onClose}>
                            {intl.formatMessage(messages.finish)}
                        </BalloonButton>
                    ) : (
                        <BalloonButton primary data-testid="lesson-hint-next" onClick={onNext}>
                            {intl.formatMessage(messages.next)}
                        </BalloonButton>
                    )}
                </div>
            </Balloon>
        </>,
        document.body,
    );
};

LessonHint.propTypes = {
    // 答えのプログラムから描いたアクティビティ図（components/lesson-activity-diagram）。1 ページ目の文の上に出す
    activityDiagram: PropTypes.node,
    // 同じページでもう 1 つ押す場所（`steps[].alsoTarget`。スプライトをえらんでから、パレットのブロックを置くページ）
    alsoTarget: PropTypes.string,
    blocksError: PropTypes.bool,
    blocksXml: PropTypes.string,
    colorMode: PropTypes.string,
    count: PropTypes.number.isRequired,
    // うまく動かないときは（message descriptor の配列）
    debug: PropTypes.arrayOf(PropTypes.object),
    // 場所（target）の中の指す 1 つのもの（lib/lessons/hint-targets.js の HINT_FOCUS）。見つからなければ target を指す
    focus: PropTypes.shape({ kind: PropTypes.string.isRequired }),
    hasCode: PropTypes.bool,
    // 画面に出す番号（0 から）。前のページが飛ばされると、同じページでも変わる
    index: PropTypes.number.isRequired,
    // 「プログラムを入れる」を試して失敗したときのわけ（変換のエラーの文言）
    insertErrors: PropTypes.arrayOf(PropTypes.string),
    // 描いたブロックの見出し（読んで作るチャレンジの答えのページで、プログラムが 2 つ以上あるとき「ネコのプログラム」）。
    // `message` は `{name}` を持つ message descriptor、`name` はスプライトの名前か message descriptor
    label: PropTypes.shape({
        message: PropTypes.object.isRequired,
        name: PropTypes.oneOfType([PropTypes.string, PropTypes.object]).isRequired,
    }),
    lastResort: PropTypes.bool,
    mediaPath: PropTypes.string,
    // パレットを使わないページか（`steps[].noPalette`。スマホで、ステージをふさがないようパレットの上に出してよい）
    noPalette: PropTypes.bool,
    // 文言の下に添える一言（message descriptor）。読んで作るチャレンジの 1 ページ目の「答えは最後のページ」など
    note: PropTypes.object,
    // ヘッダーの「－」で小さくする（reducers/lesson-mode.js の hideHint）
    onClose: PropTypes.func.isRequired,
    // 「おわり」で閉じる（無ければ onClose）
    onFinish: PropTypes.func,
    onInsertCode: PropTypes.func,
    onNext: PropTypes.func.isRequired,
    onPrev: PropTypes.func.isRequired,
    // ページを見分ける番号（同じページなら変わらない。getCurrentHint の stepIndex）。無ければ index
    page: PropTypes.number,
    // 図を読むページか。パレットを隠さないためにステージを指して右に寄せているだけで、ステージを押すページではないので、
    // グループの置き場所（左下 = パレットの上）を使わない（#4975）
    reading: PropTypes.bool,
    // ブロックの絵と並べる Ruby（チャレンジの `steps[].ruby`。Ruby のコース）
    ruby: PropTypes.string,
    scratchBlocks: PropTypes.object,
    spotlight: PropTypes.bool,
    target: PropTypes.string,
    // まちがった場所での操作にすぐ出す一言（message descriptor。チャレンジの wrongPlaceTip）
    tip: PropTypes.object,
    // 吹き出しの文言（message descriptor）
    title: PropTypes.oneOfType([PropTypes.object, PropTypes.string]),
    // VM（ステージのスプライトを指すときに位置を求める）
    vm: PropTypes.object,
};

export { messages as lessonHintMessages };
export default LessonHint;
