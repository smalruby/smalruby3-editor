// 照らすとき（はじめて開いたチャレンジ）に、押す場所・見る場所・ヒントの吹き出しの 3 つを残して、ほかを暗くする（#4975）。
// 課題バーは、いつも暗くしない（top より上は描かない・#5294）。
// 1 つだけを照らすスポットライト（.spotlight の box-shadow）は穴を 1 つしか開けられないので、SVG の mask で穴を開ける。
// 押す場所には黄色の輪も付ける。どちらも pointer-events: none（暗い所の下も操作できる）。吹き出しはこの上の層に出る。
import PropTypes from 'prop-types';
import React from 'react';
import styles from './lesson-hint.css';

const MASK_ID = 'lesson-hint-dim-mask';
// 穴の角の丸み（px。輪の `$radius-hint-press` と同じ）
const HOLE_RADIUS = 6;

const LessonHintDim = ({ look, padding, press = [], top = 0 }) => {
    const boxes = [...press, ...look].map((r) => ({
        x: r.left - padding,
        y: r.top - padding,
        width: r.right - r.left + padding * 2,
        height: r.bottom - r.top + padding * 2,
    }));
    // 押す場所も見る場所も画面に無いときは、暗くしない（ヒントのほかの全部が暗くなるだけなので）
    if (boxes.length === 0) return null;
    return (
        <>
            <svg
                className={styles.dim}
                data-testid="lesson-hint-dim"
                aria-hidden="true"
                style={top > 0 ? { clipPath: `inset(${top}px 0 0 0)` } : null}
            >
                <mask id={MASK_ID}>
                    <rect width="100%" height="100%" fill="white" />
                    {boxes.map((box, i) => (
                        <rect key={i} data-hole="" {...box} rx={HOLE_RADIUS} fill="black" />
                    ))}
                </mask>
                <rect className={styles.dimFill} width="100%" height="100%" mask={`url(#${MASK_ID})`} />
            </svg>
            {boxes.slice(0, press.length).map(({ x, y, width, height }, i) => (
                <div
                    key={i}
                    className={styles.pressRing}
                    data-testid="lesson-hint-press-ring"
                    style={{ left: x, top: y, width, height }}
                />
            ))}
        </>
    );
};

const rectShape = PropTypes.shape({
    left: PropTypes.number.isRequired,
    top: PropTypes.number.isRequired,
    right: PropTypes.number.isRequired,
    bottom: PropTypes.number.isRequired,
});

LessonHintDim.propTypes = {
    // 押した結果を見る場所
    look: PropTypes.arrayOf(rectShape).isRequired,
    // 場所のまわりに空ける幅（px）
    padding: PropTypes.number.isRequired,
    // 押す場所（キーボードのように画面に無いものは入れない）
    press: PropTypes.arrayOf(rectShape),
    // 幕を描きはじめる高さ（px。課題バーの下の端。バーが無ければ 0）
    top: PropTypes.number,
};

export default LessonHintDim;
