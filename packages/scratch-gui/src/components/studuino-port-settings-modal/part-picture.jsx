// 入出力の設定のタイルの部品の絵（#2867・#3083）。10 種類とも線の絵（写真は使わない）。
// 絵は viewBox 0 0 40 36・線の太さ 2・色は currentColor。淡い塗り（soft）は currentColor の 15%。
// DC モーターとサーボモーターは動き方で描き分ける（モックアップの案 A）:
//   DC モーター = 箱と軸のまわりを回り続ける矢印、サーボモーター = 箱と角度の弧と腕（ここまで回って止まる）。
// 練習用の基板のパネルも、同じ絵（PartIcon）を使う。
import PropTypes from 'prop-types';
import React from 'react';
import styles from './studuino-port-settings-modal.css';

const SOFT = { fill: 'currentColor', fillOpacity: 0.15 };
const FILL = { fill: 'currentColor', stroke: 'none' };

const ICON_PATHS = Object.freeze({
    servo_motor: (
        <>
            <rect height="15" rx="2" style={SOFT} width="30" x="5" y="17" />
            <path d="M2 21h3M35 21h3" />
            <circle cx="14" cy="17" r="2.4" />
            <path d="M14 17L24 8" />
            <path d="M4 13a10 10 0 0 1 20 0" strokeDasharray="2 3" />
            <path d="M24 4.5l.2 3.5-3.3 1" />
        </>
    ),
    dc_motor: (
        <>
            <rect height="14" rx="3" style={SOFT} width="20" x="4" y="11" />
            <path d="M24 18h6" />
            <circle cx="30" cy="18" r="1.6" style={FILL} />
            <path d="M30 9a9 9 0 1 1-7 3.4" />
            <path d="M22.6 8.6l.4 3.8 3.6-1.2" />
        </>
    ),
    led: (
        <>
            <path d="M14 21v-7a6 6 0 0 1 12 0v7z" style={SOFT} />
            <path d="M11 21h18v4H11z" />
            <path d="M17 25v8M23 25v6" />
            <path d="M8 9l-3-2M32 9l3-2M20 3V1" />
        </>
    ),
    buzzer: (
        <>
            <circle cx="17" cy="18" r="10" style={SOFT} />
            <circle cx="17" cy="18" r="3" />
            <path d="M31 11c3 4 3 10 0 14M35 7c5 6 5 16 0 22" />
        </>
    ),
    light_sensor: (
        <>
            <circle cx="20" cy="18" r="6" style={SOFT} />
            <path d="M20 4v5M20 27v5M6 18h5M29 18h5M10 8l3.5 3.5M26.5 24.5L30 28M30 8l-3.5 3.5M13.5 24.5L10 28" />
        </>
    ),
    sound_sensor: (
        <>
            <rect height="16" rx="5" style={SOFT} width="10" x="9" y="5" />
            <path d="M5 17c0 5 4 9 9 9s9-4 9-9M14 26v6M10 32h8M28 11c2 3 2 9 0 12M33 7c4 5 4 15 0 20" />
        </>
    ),
    ir_photoreflector: (
        <>
            <rect height="16" rx="2" width="26" x="7" y="13" />
            <circle cx="15" cy="21" r="3.5" style={SOFT} />
            <circle cx="25" cy="21" r="3.5" />
            <path d="M15 12c0-6 10-6 10 0" />
            <path d="M22.5 9.5L25 12l2.5-2.5" />
            <path d="M12 29v4M28 29v4" />
        </>
    ),
    temperature_sensor: (
        <>
            <path d="M17 6a3 3 0 0 1 6 0v15a6 6 0 1 1-6 0z" />
            <circle cx="20" cy="26" r="2.6" style={FILL} />
            <path d="M20 12v12M28 9h4M28 14h4M28 19h4" />
        </>
    ),
    touch_sensor: (
        <>
            <rect height="18" rx="3" width="26" x="7" y="13" />
            <rect height="7" rx="2" style={SOFT} width="12" x="14" y="6" />
            <path d="M14 6v7M26 6v7M17 22h6" />
        </>
    ),
    push_switch: (
        <>
            <rect height="24" rx="4" width="24" x="8" y="6" />
            <circle cx="20" cy="18" r="6" style={SOFT} />
            <circle cx="20" cy="18" r="2" />
        </>
    ),
});

// 絵のある部品のキー（入出力の設定で選べる 10 種類）
const PART_KINDS = Object.freeze(Object.keys(ICON_PATHS));

/**
 * 部品の線の絵（svg だけ）。大きさと色は呼ぶ側の className で決める。
 * @param {object} props - props.
 * @param {string} props.kind - 部品のキー。
 * @param {string} [props.className] - svg に付けるクラス。
 * @param {string} [props.testId] - data-testid。
 * @param {number} [props.width] - 幅（px）。
 * @param {number} [props.height] - 高さ（px）。
 * @param {boolean} [props.lit] - 点いている・鳴っているか（練習用の基板の LED・ブザー。data-lit に出す）。
 * @returns {React.ReactElement} 絵。
 */
const PartIcon = ({ className, height, kind, lit, testId, width }) => (
    <svg
        aria-hidden="true"
        className={className}
        data-lit={typeof lit === 'boolean' ? String(lit) : null}
        data-part={kind}
        data-testid={testId}
        fill="none"
        height={height}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 40 36"
        width={width}
    >
        {ICON_PATHS[kind] || <circle cx="20" cy="18" r="10" />}
    </svg>
);

PartIcon.propTypes = {
    className: PropTypes.string,
    height: PropTypes.number,
    kind: PropTypes.string.isRequired,
    lit: PropTypes.bool,
    testId: PropTypes.string,
    width: PropTypes.number,
};

const PartPicture = ({ kind, size = 'large' }) => {
    const className = size === 'small' ? styles.pictureSmall : styles.pictureLarge;
    if (!kind) return <span aria-hidden="true" className={`${className} ${styles.pictureNone}`} />;
    return (
        <span aria-hidden="true" className={`${className} ${styles.pictureIcon}`}>
            <PartIcon kind={kind} />
        </span>
    );
};

PartPicture.propTypes = {
    kind: PropTypes.string,
    size: PropTypes.oneOf(['small', 'large']),
};

export { PART_KINDS, PartIcon };
export default PartPicture;
