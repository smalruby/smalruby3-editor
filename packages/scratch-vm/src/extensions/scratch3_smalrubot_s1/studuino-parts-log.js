/**
 * 部品のブロックの命令を、命令の記録（command-log.js）に残す（#3063）。
 *
 * 部品のブロックは PART_HANDLERS（studuino-mode-practice.js）から部品の基板（つないだ実機・通常の練習用の
 * 基板・Studuino モードの練習用の基板）のメソッドを呼ぶ。ここでは、その基板を包んで、呼ばれた命令を
 * 通常のブロックと同じ形（`{kind, port, value, speed?, sensor?}`）で記録に渡す。レッスンの「できた」の判定は
 * 通常のブロックと部品のブロックを分けずに、同じ記録で見る。
 *
 * - 記録するのは、そのポートにその部品を割り当てているときだけ（割り当てていないポートへの命令は、どの基板も
 *   何もしないので、残すとレッスンが誤って通る）。メニューに無い値（向き・止め方・LED の状態）も残さない。
 * - LED: `{kind: 'led', value: 'on' | 'off'}`。
 * - DC モーター: 向きは `{kind: 'motor', value: 'normal' | 'reverse', speed}`（速さは %。部品のブロックの速さは
 *   通常のブロックと同じ %）、止めるはブレーキ・惰性のどちらも `{value: 'stop', speed: 0}`。速さを変えるだけの
 *   ブロックは、通常のブロック（「DC モーターの速度を (%) にする」）と同じく残さない。
 * - サーボモーター: `{kind: 'servo', value: 角度}`（0〜180 の整数）。M 秒で動かすあいだの角度は、通常のブロックの
 *   「M 秒でアームを曲げる」と同じく、角度が変わったときだけ残す（最後の角度はいつも残す）。
 * - センサー: `{kind: 'sensorRead', sensor, value}`。タッチセンサーとボタンは、通常のブロックと同じく
 *   0 = 押した・1 = 押していない。
 * - ブザーは残さない（記録の種類に無い）。
 * - ポートは通常のブロックのポートに限らず、割り当てたポート（D9・A3 など）をそのまま残す。
 */
const { clampRound, SERVO_RANGE } = require('./studuino-mode-practice');

/** 部品 → 記録の `sensor`（通常のブロックと同じ名前。通常のブロックに無いものは部品から作る）。 */
const LOG_SENSOR_BY_PART = Object.freeze({
    light_sensor: 'light',
    sound_sensor: 'sound',
    ir_photoreflector: 'irPhotoreflector',
    temperature_sensor: 'temperature',
    touch_sensor: 'touch',
    push_switch: 'button',
});

/**
 * 値が出たら（Promise なら解決したら）`fn` を呼び、元の値を返す。
 * @param {*} result - 基板のメソッドの戻り値
 * @param {Function} fn - 値を受けとる関数
 * @returns {*} 元の値（Promise なら同じ値で解決する Promise）
 */
const afterResult = (result, fn) => {
    if (result && typeof result.then === 'function') {
        return result.then((value) => {
            fn(value);
            return value;
        });
    }
    fn(result);
    return result;
};

/**
 * 部品の基板を包み、命令を記録に渡す。包まないメソッド・値は、元の基板のものをそのまま使う。
 * @param {object} board - 部品の基板
 * @param {object} options - 設定
 * @param {function(string, string): boolean} options.hasPart - そのポートにその部品を割り当てているか
 * @param {function(object): void} options.record - 記録に渡す関数（`{kind, port, value, ...}`）
 * @param {boolean|function(): boolean} [options.onTheWay] - M 秒で動かすあいだか（サーボモーターは角度が変わった
 *   ときだけ残す）。関数なら、サーボモーターを動かすときに呼んで決める（最後のフレームは偽を返す）
 * @returns {object} 包んだ基板
 */
const recordingPartsBoard = (board, { hasPart, record, onTheWay = false }) => {
    const speedOf = (port) => {
        const speed = typeof board.dcMotorSpeedOf === 'function' ? Number(board.dcMotorSpeedOf(port)) : NaN;
        return Number.isFinite(speed) ? speed : null;
    };
    const overrides = {
        led(port, state) {
            const result = board.led(port, state);
            if ((state === 'on' || state === 'off') && hasPart(port, 'led')) {
                record({ kind: 'led', port, value: state });
            }
            return result;
        },
        dcMotorDirection(port, direction) {
            const result = board.dcMotorDirection(port, direction);
            if ((direction === 'normal' || direction === 'reverse') && hasPart(port, 'dc_motor')) {
                const fact = { kind: 'motor', port, value: direction };
                const speed = speedOf(port);
                if (speed !== null) fact.speed = speed;
                record(fact);
            }
            return result;
        },
        dcMotorStop(port, mode) {
            const result = board.dcMotorStop(port, mode);
            if ((mode === 'brake' || mode === 'coast') && hasPart(port, 'dc_motor')) {
                record({ kind: 'motor', port, value: 'stop', speed: 0 });
            }
            return result;
        },
        servo(port, angle) {
            const assigned = hasPart(port, 'servo_motor');
            const before = assigned && typeof board.servoDegree === 'function' ? board.servoDegree(port) : null;
            const result = board.servo(port, angle);
            if (assigned) {
                const value = clampRound(angle, SERVO_RANGE);
                const isOnTheWay = typeof onTheWay === 'function' ? onTheWay() : onTheWay;
                if (!isOnTheWay || before !== value) record({ kind: 'servo', port, value });
            }
            return result;
        },
        readSensor(port, kind) {
            return afterResult(board.readSensor(port, kind), (value) => {
                if (LOG_SENSOR_BY_PART[kind] && hasPart(port, kind)) {
                    record({ kind: 'sensorRead', port, sensor: LOG_SENSOR_BY_PART[kind], value: Number(value) || 0 });
                }
            });
        },
        readButton(port, kind) {
            return afterResult(board.readButton(port, kind), (pressed) => {
                if (LOG_SENSOR_BY_PART[kind] && hasPart(port, kind)) {
                    record({ kind: 'sensorRead', port, sensor: LOG_SENSOR_BY_PART[kind], value: pressed ? 0 : 1 });
                }
            });
        },
    };
    return new Proxy(board, {
        get(target, name) {
            if (Object.prototype.hasOwnProperty.call(overrides, name)) return overrides[name];
            const value = target[name];
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
};

module.exports = { recordingPartsBoard, LOG_SENSOR_BY_PART };
