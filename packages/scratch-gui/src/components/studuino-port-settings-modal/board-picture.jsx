// 入出力の設定のまん中の、Studuino の本体の絵（#3083）。写真のように細かくはせず、ポートの差しこむ場所が
// 分かることだけを目指した線の絵。示すポートの場所を紫の枠と淡い塗りで光らせる（点滅しない）。
// A0〜A3 にボタンを割り当てたときは、本体の十字のボタンも光らせる（ボタンは本体に付いている部品のため）。
// ポートの場所は、本体に刷られた並び（左の上から D9〜D12・D2〜D8、下の左に A4〜A7・右に A0〜A3、右に M1・M2）に
// 合わせた目安。絵は独自に描いたもの（本家の画面や写真は写さない）。
import PropTypes from 'prop-types';
import React from 'react';
import styles from './studuino-port-settings-modal.css';

// ポートの場所（viewBox 0 0 200 200 の中の [x, y, 幅, 高さ]）
const PORT_SPOTS = Object.freeze({
    D9: [16, 30, 36, 8],
    D10: [16, 39, 36, 8],
    D11: [16, 48, 36, 8],
    D12: [16, 57, 36, 8],
    D2: [16, 72, 36, 8],
    D4: [16, 81, 36, 8],
    D7: [16, 90, 36, 8],
    D8: [16, 99, 36, 8],
    A4: [36, 140, 8, 34],
    A5: [45, 140, 8, 34],
    A6: [54, 140, 8, 34],
    A7: [63, 140, 8, 34],
    A0: [136, 140, 8, 34],
    A1: [145, 140, 8, 34],
    A2: [154, 140, 8, 34],
    A3: [163, 140, 8, 34],
    M1: [176, 44, 16, 20],
    M2: [176, 72, 16, 20],
});

const D_PORTS = ['D9', 'D10', 'D11', 'D12', 'D2', 'D4', 'D7', 'D8'];
const A_PORTS = ['A4', 'A5', 'A6', 'A7', 'A0', 'A1', 'A2', 'A3'];
const M_PORTS = ['M1', 'M2'];

// 十字のボタン（中心）。A0 = 右・A1 = 上・A2 = 下・A3 = 左
const BUTTONS = Object.freeze({
    A0: [134, 58],
    A1: [122, 46],
    A2: [122, 70],
    A3: [110, 58],
});

const PINS = 3;

const Header = ({ spot, vertical }) => {
    const [x, y, w, h] = spot;
    const pins = [];
    for (let i = 0; i < PINS; i++) {
        pins.push(
            vertical ? (
                <circle
                    className={styles.boardPin}
                    cx={x + w / 2}
                    cy={y + 6 + (i * (h - 12)) / (PINS - 1)}
                    key={i}
                    r="1.4"
                />
            ) : (
                <circle
                    className={styles.boardPin}
                    cx={x + 6 + (i * (w - 12)) / (PINS - 1)}
                    cy={y + h / 2}
                    key={i}
                    r="1.4"
                />
            ),
        );
    }
    return (
        <>
            <rect className={styles.boardHeader} height={h} rx="1" width={w} x={x} y={y} />
            {pins}
        </>
    );
};

Header.propTypes = {
    spot: PropTypes.arrayOf(PropTypes.number).isRequired,
    vertical: PropTypes.bool,
};

const BoardPicture = ({ buttonLit, port }) => {
    const spot = port && PORT_SPOTS[port];
    const button = buttonLit && port && BUTTONS[port];
    return (
        <div aria-hidden="true" className={styles.board}>
            <svg className={styles.boardSvg} data-testid="studuino-port-settings-board" viewBox="0 0 200 200">
                <rect className={styles.boardBody} height="184" rx="10" width="188" x="6" y="8" />
                <path className={styles.boardZoneOutput} d="M10 22h70v92H10z" />
                <path className={styles.boardZoneInput} d="M10 116h180v72H10z" />
                <rect className={styles.boardHeader} height="7" rx="1.5" width="110" x="48" y="12" />
                {D_PORTS.map((p) => (
                    <React.Fragment key={p}>
                        <Header spot={PORT_SPOTS[p]} />
                        <text className={styles.boardLabel} x="57" y={PORT_SPOTS[p][1] + 6.3}>
                            {p}
                        </text>
                    </React.Fragment>
                ))}
                {A_PORTS.map((p) => (
                    <React.Fragment key={p}>
                        <Header vertical spot={PORT_SPOTS[p]} />
                        <text
                            className={`${styles.boardLabel} ${styles.boardLabelSmall}`}
                            textAnchor="middle"
                            x={PORT_SPOTS[p][0] + 4}
                            y={PORT_SPOTS[p][1] - 3}
                        >
                            {p}
                        </text>
                    </React.Fragment>
                ))}
                {M_PORTS.map((p) => {
                    const [x, y, w, h] = PORT_SPOTS[p];
                    return (
                        <React.Fragment key={p}>
                            <rect className={styles.boardHeader} height={h} rx="2" width={w} x={x} y={y} />
                            <path className={styles.boardHeader} d={`M${x + 4} ${y + 6}h8M${x + 4} ${y + h - 6}h8`} />
                            <text className={styles.boardLabel} textAnchor="end" x={x - 3} y={y + h / 2 + 2.3}>
                                {p}
                            </text>
                        </React.Fragment>
                    );
                })}
                <rect
                    className={`${styles.boardBody} ${styles.boardChip}`}
                    height="84"
                    rx="4"
                    width="76"
                    x="88"
                    y="26"
                />
                {Object.keys(BUTTONS).map((p) => {
                    const [cx, cy] = BUTTONS[p];
                    return (
                        <rect
                            className={styles.boardButton}
                            height="12"
                            key={p}
                            rx="2"
                            transform={`rotate(45 ${cx} ${cy})`}
                            width="12"
                            x={cx - 6}
                            y={cy - 6}
                        />
                    );
                })}
                <circle className={styles.boardButton} cx="104" cy="92" r="6" />
                <text className={`${styles.boardLabel} ${styles.boardLabelTiny}`} textAnchor="middle" x="104" y="105">
                    {'Reset'}
                </text>
                <rect className={styles.boardPower} height="10" rx="1.5" width="18" x="10" y="118" />
                {spot ? (
                    <rect
                        className={styles.boardSpot}
                        data-port={port}
                        data-testid="studuino-port-settings-board-spot"
                        height={spot[3] + 4}
                        rx="2.5"
                        width={spot[2] + 4}
                        x={spot[0] - 2}
                        y={spot[1] - 2}
                    />
                ) : null}
                {button ? (
                    <rect
                        className={styles.boardSpot}
                        data-port={port}
                        data-testid="studuino-port-settings-board-button-spot"
                        height="14"
                        rx="2"
                        transform={`rotate(45 ${button[0]} ${button[1]})`}
                        width="14"
                        x={button[0] - 7}
                        y={button[1] - 7}
                    />
                ) : null}
            </svg>
        </div>
    );
};

BoardPicture.propTypes = {
    // 示すポートにボタン（push_switch）が割り当てられているか
    buttonLit: PropTypes.bool,
    port: PropTypes.string,
};

export { PORT_SPOTS };
export default BoardPicture;
