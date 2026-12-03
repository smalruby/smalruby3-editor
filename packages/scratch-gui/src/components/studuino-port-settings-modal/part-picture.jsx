// 入出力の設定のタイルの部品の絵（#2867）。写真（parts/<部品のキー>.jpg）があれば写真、無ければ形の分かる絵を出す。
// 写真が届いたら、parts/ に置いて PART_PHOTOS に 1 行足すだけで差しかわる。
import PropTypes from 'prop-types';
import React from 'react';
import dcMotorPhoto from './parts/dc_motor.jpg';
import irPhotoreflectorPhoto from './parts/ir_photoreflector.jpg';
import ledPhoto from './parts/led.jpg';
import servoMotorPhoto from './parts/servo_motor.jpg';
import styles from './studuino-port-settings-modal.css';

const PART_PHOTOS = Object.freeze({
    dc_motor: dcMotorPhoto,
    servo_motor: servoMotorPhoto,
    led: ledPhoto,
    ir_photoreflector: irPhotoreflectorPhoto,
});

// 写真の無い部品の絵（線だけの簡単な形。色は currentColor）
const ICON_PATHS = Object.freeze({
    buzzer: (
        <>
            <circle cx="20" cy="18" r="10" />
            <circle cx="20" cy="18" r="3" />
            <path d="M34 10c3 4 3 12 0 16M38 6c5 7 5 17 0 24" />
        </>
    ),
    light_sensor: (
        <>
            <circle cx="20" cy="18" r="6" />
            <path d="M20 4v5M20 27v5M6 18h5M29 18h5M10 8l3.5 3.5M26.5 24.5L30 28M30 8l-3.5 3.5M13.5 24.5L10 28" />
        </>
    ),
    sound_sensor: (
        <>
            <rect height="16" rx="5" width="10" x="9" y="6" />
            <path d="M6 18c0 5 4 9 8 9s8-4 8-9M14 27v5M28 12c2 3 2 9 0 12M33 8c4 5 4 15 0 20" />
        </>
    ),
    temperature_sensor: (
        <>
            <path d="M17 6a3 3 0 0 1 6 0v15a6 6 0 1 1-6 0z" />
            <path d="M20 12v13M27 9h4M27 14h4M27 19h4" />
        </>
    ),
    touch_sensor: (
        <>
            <rect height="20" rx="3" width="24" x="8" y="10" />
            <rect height="8" rx="2" width="12" x="14" y="4" />
        </>
    ),
    push_switch: (
        <>
            <rect height="24" rx="4" width="24" x="8" y="6" />
            <circle cx="20" cy="18" r="6" />
        </>
    ),
});

/**
 * 部品の写真があるか。
 * @param {string} kind - 部品のキー。
 * @returns {boolean} 写真があれば true。
 */
const hasPartPhoto = (kind) => Boolean(PART_PHOTOS[kind]);

const PartPicture = ({ kind, size = 'large' }) => {
    const className = size === 'small' ? styles.pictureSmall : styles.pictureLarge;
    if (!kind) return <span aria-hidden="true" className={`${className} ${styles.pictureNone}`} />;
    if (hasPartPhoto(kind)) {
        return <img alt="" className={className} draggable={false} src={PART_PHOTOS[kind]} />;
    }
    return (
        <span aria-hidden="true" className={`${className} ${styles.pictureIcon}`}>
            <svg
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 40 36"
            >
                {ICON_PATHS[kind] || <circle cx="20" cy="18" r="10" />}
            </svg>
        </span>
    );
};

PartPicture.propTypes = {
    kind: PropTypes.string,
    size: PropTypes.oneOf(['small', 'large']),
};

export { hasPartPhoto };
export default PartPicture;
