/**
 * 通常のブロック（ポートを選ばないもの）と通常の練習用の基板が使うポート（#2816・M3）。
 *
 * 通常のブロックは「左の LED」「右のモーター」「アーム」「光センサー」のように、役割で部品を指す。
 * どのポートを使うかは、いまの動かし方の設定（`getActiveStuduinoSettings` の `ports`）から決める。
 * 通常モードはいつも決まったポート（教科書のロボットカーの配線）なので、通常モードではいつも同じ結果になる（#3033 R2）。
 *
 * 対応の決まり（docs/studuino-mode/README.md の「通常のブロックのポート」）:
 * - LED: LED を割り当てたポートを並び（PORT_NAMES）の順に見て、1 つ目が左・2 つ目が右
 * - 赤外線（フォトリフレクタ）: 同じく 1 つ目が左（`left` / `ir_a4`）・2 つ目が右（`right` / `ir_a5`）
 * - タッチ・光・音のセンサー、サーボモーター（アーム）: その部品を割り当てた 1 つ目のポート
 * - DC モーター: 左 = M1・右 = M2。DC モーターを割り当てていなければ無い
 * - 割り当てが無い役割は null（ブロックは何もしない。センサーは 0 を返す）
 */

const { PORT_NAMES } = require('./studuino-settings');

/**
 * @typedef {object} NormalLayout
 * @property {{left: ?string, right: ?string}} leds - LED のポート
 * @property {{left: ?string, right: ?string}} motors - DC モーターのポート（M1 / M2）
 * @property {?string} servo - アーム（サーボモーター）のポート
 * @property {{touch: ?string, irLeft: ?string, irRight: ?string, light: ?string, sound: ?string}} sensors
 *   センサーのポート
 */

const portsOf = (ports, kind) => PORT_NAMES.filter((port) => ports[port] === kind);

/**
 * 入出力の設定から、通常のブロックが使うポートを決める。
 * @param {{ports: Object<string, string>}} settings - 入出力の設定（getStuduinoSettings の値）
 * @returns {NormalLayout} 役割ごとのポート
 */
const resolveNormalLayout = (settings) => {
    const ports = (settings && settings.ports) || {};
    const first = (kind) => portsOf(ports, kind)[0] || null;
    const second = (kind) => portsOf(ports, kind)[1] || null;
    return {
        leds: { left: first('led'), right: second('led') },
        motors: {
            left: ports.M1 === 'dc_motor' ? 'M1' : null,
            right: ports.M2 === 'dc_motor' ? 'M2' : null,
        },
        servo: first('servo_motor'),
        sensors: {
            touch: first('touch_sensor'),
            irLeft: first('ir_photoreflector'),
            irRight: second('ir_photoreflector'),
            light: first('light_sensor'),
            sound: first('sound_sensor'),
        },
    };
};

/** センサーのメニューの値 → layout.sensors のキー（`ir_a4` / `ir_a5` は `left` / `right` と同じ・#2189）。 */
const SENSOR_ROLE_BY_POSITION = Object.freeze({
    touch: 'touch',
    left: 'irLeft',
    ir_a4: 'irLeft',
    right: 'irRight',
    ir_a5: 'irRight',
    light: 'light',
    sound: 'sound',
});

/**
 * センサーのメニューの値のポート。
 * @param {NormalLayout} layout - 役割ごとのポート
 * @param {string} position - メニューの値（`light` / `ir_a4` / `touch` など）
 * @returns {?string} ポート（割り当てが無ければ null）
 */
const sensorPort = (layout, position) => {
    const role = SENSOR_ROLE_BY_POSITION[position];
    return role ? layout.sensors[role] : null;
};

/**
 * LED のメニューの値のポート（左以外は右。いままでの動きと同じ）。
 * @param {NormalLayout} layout - 役割ごとのポート
 * @param {string} position - `left` / `right`
 * @returns {?string} ポート（割り当てが無ければ null）
 */
const ledPort = (layout, position) => (position === 'left' ? layout.leds.left : layout.leds.right);

/**
 * メニューの文言の最後のポート（`光センサー (A6)` の `A6`）を、割り当てたポートに置きかえる。
 * 割り当てが無いときは `-` にする。
 * @param {string} text - 翻訳された文言
 * @param {?string} port - 割り当てたポート
 * @returns {string} 置きかえた文言
 */
const withPort = (text, port) => String(text).replace(/\((?:A\d|D\d+|M\d)\)\s*$/, `(${port || '-'})`);

module.exports = {
    SENSOR_ROLE_BY_POSITION,
    resolveNormalLayout,
    sensorPort,
    ledPort,
    withPort,
};
