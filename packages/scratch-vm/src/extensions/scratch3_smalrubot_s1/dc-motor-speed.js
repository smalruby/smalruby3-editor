/**
 * DC モーターの速さの決まり（通常モードと Studuino モードで共有する・#3173）。
 *
 * - 速さはアーテックロボの通常のブロックと同じ %（0〜100）。
 * - 速さを決めずに向きだけを決めたときの速さ（既定の速さ）は、スモウルビーが 50% に決める。
 *   速すぎると困るため（通常モードのはじめから 50%）。Studuino モードの練習用の基板・部品のブロックの既定の値・
 *   Ruby の既定・書きこむプログラム（構文木のはじめの dc_motor_speed）も、この値を使う。
 * - ライブラリの DCMotorPower・ファームウェアの dc_motor_power は 0〜255 なので、送るときに speedToPower で変える。
 */

/** 既定の速さ（%）。 */
const DEFAULT_DC_MOTOR_SPEED = 50;

/** DC モーターの速さ（%）の範囲。通常のブロック（左のDCモーターの速度を 50 (%) にする）と同じ単位。 */
const DC_MOTOR_SPEED_RANGE = Object.freeze({ min: 0, max: 100 });
/** ライブラリの DCMotorPower・ファームウェアの dc_motor_power の範囲（Lambda の C++ の sr_clamp と同じ数）。 */
const DC_MOTOR_POWER_RANGE = Object.freeze({ min: 0, max: 255 });

/**
 * 速さ（%）を、ライブラリの DCMotorPower の値（0〜255）に変える。通常のブロック（index.js の applyDcMotorPower）と
 * 同じ計算（255 × % ÷ 100 を四捨五入）。数でない値は 0 とみなす。
 * @param {*} speed - 速さ（%）
 * @returns {number} 0〜255 の整数
 */
const speedToPower = (speed) => {
    const n = Number(speed);
    const percent = Math.min(
        DC_MOTOR_SPEED_RANGE.max,
        Math.max(DC_MOTOR_SPEED_RANGE.min, Number.isFinite(n) ? n : 0),
    );
    return Math.round((DC_MOTOR_POWER_RANGE.max * percent) / DC_MOTOR_SPEED_RANGE.max);
};

/** 既定の速さの DCMotorPower の値（50% → 128）。 */
const DEFAULT_DC_MOTOR_POWER = speedToPower(DEFAULT_DC_MOTOR_SPEED);

module.exports = {
    DEFAULT_DC_MOTOR_SPEED,
    DEFAULT_DC_MOTOR_POWER,
    DC_MOTOR_SPEED_RANGE,
    DC_MOTOR_POWER_RANGE,
    speedToPower,
};
