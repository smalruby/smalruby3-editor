// Studuino モードの Ruby（#2218・S3）の約束を 1 か所にまとめる（純粋な値と関数だけ）。
//
// ブロック → Ruby（ruby-generator/smalrubot_s1.js）と Ruby → ブロック
// （ruby-to-blocks-converter/studuino-mode.js）の両方がここを使う。形の正は
// docs/studuino-mode/README.md の「Ruby（S3）」と「第 1 弾のブロック」。
//
// - 宣言: ステージの `studuino do ... end` の中に `<部品の内部の名前> :<ポート>`（補正値は `calibration: n`）。
// - 呼び出し: `studuino.<部品の内部の名前>`。その部品がポートの設定に 1 つだけならポートを書かず
//   （`studuino.light_sensor`）、2 つ以上ならポートをシンボルの引数で書く（`studuino.led(:A0)`）。
//   メソッドの名前にポートを入れない: gem で、ポートの数だけメソッドを作らずに済むようにする（#3155）。
import { DEFAULT_DC_MOTOR_SPEED } from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/dc-motor-speed';
import {
    DC_MOTOR_CALIBRATION,
    PARTS_BY_PORT,
    PORT_NAMES,
    SERVO_CALIBRATION,
} from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';

/** ポートの設定を書くメソッドの名前（ステージの `studuino do ... end`）。 */
const STUDUINO_DECLARATION_METHOD = 'studuino';

/** 部品を呼ぶレシーバー（通常モードと同じ `studuino.`）。 */
const STUDUINO_RECEIVER = 'studuino';

/** 部品の内部の名前（docs の「部品の内部の名前」の表の順）。 */
const PART_KINDS = Object.freeze([
    'servo_motor',
    'dc_motor',
    'led',
    'buzzer',
    'light_sensor',
    'sound_sensor',
    'ir_photoreflector',
    'temperature_sensor',
    'touch_sensor',
    'push_switch',
]);

/**
 * 補正値を持つ部品: Ruby の `calibration:` ↔ 設定の `calibration.<key>` と、はじめの値・範囲。
 * @type {{[kind: string]: {key: string, range: {default: number, min: number, max: number}}}}
 */
const PART_CALIBRATIONS = Object.freeze({
    dc_motor: { key: 'dcMotor', range: DC_MOTOR_CALIBRATION },
    servo_motor: { key: 'servoMotor', range: SERVO_CALIBRATION },
});

/**
 * メニューの引数（`PORT` / `DIRECTION` など）をブロックのどこに持つか。
 * 部品のブロック（`getInfo`）は #2216 で作る。いまの smalrubot_s1 のブロックと同じく、
 * メニューはブロックのフィールド（`form: 'field'`）として読み書きする。#2216 でメニューが
 * 影のメニューのブロックになったら、ここを `{form: 'shadow', opcodes: {PORT: '<opcode>', ...}}`
 * に変える（生成器・変換器はこの値だけを見る）。
 */
const MENU_FORM = Object.freeze({ form: 'field', opcodes: Object.freeze({}) });

const EXT = 'smalrubotS1_';

/** 部品のブロックの opcode（docs の「部品のブロック」の表）。 */
const STUDUINO_OPCODES = Object.freeze({
    dcMotorSpeed: `${EXT}studuinoDcMotorSpeed`,
    dcMotorDirection: `${EXT}studuinoDcMotorDirection`,
    dcMotorStop: `${EXT}studuinoDcMotorStop`,
    servo: `${EXT}studuinoServo`,
    servoReserve: `${EXT}studuinoServoReserve`,
    servoMoveReserved: `${EXT}studuinoServoMoveReserved`,
    servoMoveReservedIn: `${EXT}studuinoServoMoveReservedIn`,
    led: `${EXT}studuinoLed`,
    buzzerOn: `${EXT}studuinoBuzzerOn`,
    buzzerOff: `${EXT}studuinoBuzzerOff`,
    lightSensor: `${EXT}studuinoLightSensor`,
    soundSensor: `${EXT}studuinoSoundSensor`,
    irPhotoreflector: `${EXT}studuinoIrPhotoreflector`,
    temperatureSensor: `${EXT}studuinoTemperatureSensor`,
    touchSensorPressed: `${EXT}studuinoTouchSensorPressed`,
    buttonPressed: `${EXT}studuinoButtonPressed`,
});

const O = STUDUINO_OPCODES;

/**
 * 部品の呼び出しの表（予約したサーボモーターを動かす呼び出し以外）。1 行が `studuino.<部品>[.<method>]` の 1 つの形。
 * - `method`: 部品に続けて呼ぶメソッド（null なら部品そのものが値）。`=` で終わるものは代入
 *   （`studuino.dc_motor(:M1).speed = 80`）
 * - `arg`: 数の引数（`{name, default}`）
 * - `fields`: そのメソッドで決まるメニューの値（`forward` → `DIRECTION: normal`）
 * - `type`: 変換器のブロックの種類
 * @type {Array<object>}
 */
const PART_CALLS = Object.freeze([
    {
        opcode: O.dcMotorSpeed,
        kind: 'dc_motor',
        method: 'speed=',
        arg: { name: 'SPEED', default: DEFAULT_DC_MOTOR_SPEED },
    },
    { opcode: O.dcMotorDirection, kind: 'dc_motor', method: 'forward', fields: { DIRECTION: 'normal' } },
    { opcode: O.dcMotorDirection, kind: 'dc_motor', method: 'backward', fields: { DIRECTION: 'reverse' } },
    { opcode: O.dcMotorStop, kind: 'dc_motor', method: 'brake', fields: { MODE: 'brake' } },
    { opcode: O.dcMotorStop, kind: 'dc_motor', method: 'coast', fields: { MODE: 'coast' } },
    { opcode: O.servo, kind: 'servo_motor', method: 'angle=', arg: { name: 'ANGLE', default: 90 } },
    { opcode: O.servoReserve, kind: 'servo_motor', method: 'reserve', arg: { name: 'ANGLE', default: 90 } },
    { opcode: O.led, kind: 'led', method: 'on', fields: { STATE: 'on' } },
    { opcode: O.led, kind: 'led', method: 'off', fields: { STATE: 'off' } },
    { opcode: O.buzzerOn, kind: 'buzzer', method: 'on', arg: { name: 'PITCH', default: 440 } },
    { opcode: O.buzzerOff, kind: 'buzzer', method: 'off' },
    { opcode: O.lightSensor, kind: 'light_sensor', method: null, type: 'value' },
    { opcode: O.soundSensor, kind: 'sound_sensor', method: null, type: 'value' },
    { opcode: O.irPhotoreflector, kind: 'ir_photoreflector', method: null, type: 'value' },
    { opcode: O.temperatureSensor, kind: 'temperature_sensor', method: null, type: 'value' },
    { opcode: O.touchSensorPressed, kind: 'touch_sensor', method: 'pressed?', type: 'value_boolean' },
    { opcode: O.buttonPressed, kind: 'push_switch', method: 'pressed?', type: 'value_boolean' },
]);

/**
 * 予約したサーボモーターをまとめて動かす呼び出し（#2352）。部品ではなく `studuino.` のメソッド:
 * `studuino.move_reserved_servo_motors`（すぐ）/ `studuino.move_reserved_servo_motors(1)`（1 秒で）。
 * 秒の書き方は通常モードの `studuino.bend_arm(90, 1)` と同じく、うしろの数。
 */
const MOVE_RESERVED_SERVO_MOTORS_METHOD = 'move_reserved_servo_motors';

/** ポートが空のブロックを書き出すときのポート（教科書のロボットカーの配線。ほかはその種類の最初のポート）。 */
const FALLBACK_PORTS = Object.freeze({
    servo_motor: 'D10',
    dc_motor: 'M1',
    led: 'A0',
    buzzer: 'A3',
    light_sensor: 'A6',
    sound_sensor: 'A7',
    ir_photoreflector: 'A4',
    temperature_sensor: 'A3',
    touch_sensor: 'A2',
    push_switch: 'A0',
});

/**
 * その種類の部品がつながっているポート（ポートの表の順）。
 * @param {object} ports - ポート名 → 部品の内部の名前
 * @param {string} kind - 部品の内部の名前
 * @returns {Array<string>} ポート名
 */
const portsOfPart = (ports, kind) => PORT_NAMES.filter((port) => ports && ports[port] === kind);

/**
 * 部品の呼び出しの Ruby（`studuino.light_sensor` / `studuino.led(:A0)`）。その種類の部品がポートの設定に
 * 1 つだけで、それが `port` なら、ポートを書かない。それ以外（2 つ以上・つないでいないポート）は書く。
 * @param {string} kind - 部品の内部の名前
 * @param {string} port - ポート名
 * @param {?object} ports - ポートの設定（ポート名 → 部品）。分からなければ null（いつもポートを書く）
 * @returns {string} Ruby
 */
const partCallCode = (kind, port, ports) => {
    const connected = ports ? portsOfPart(ports, kind) : [];
    const omit = connected.length === 1 && connected[0] === port;
    return omit ? `${STUDUINO_RECEIVER}.${kind}` : `${STUDUINO_RECEIVER}.${kind}(:${port})`;
};

/**
 * ポートにその部品をつなげるか（docs の「ポートごとに選べる部品」）。
 * @param {string} kind - 部品の内部の名前
 * @param {string} port - ポート名
 * @returns {boolean} つなげるなら true
 */
const isPartAllowedAtPort = (kind, port) =>
    Object.prototype.hasOwnProperty.call(PARTS_BY_PORT, port) && PARTS_BY_PORT[port].includes(kind);

/**
 * ポートの設定から `studuino do ... end` を作る。ポートの表の順に 1 行ずつ書き、
 * はじめの値の補正値は書かない。部品が 1 つも無ければ中が空のブロック。
 * @param {object} settings - ポートの設定（normalizeSettings したもの）
 * @param {string} indent - 字下げ
 * @returns {string} 宣言の Ruby（最後に改行）
 */
const studuinoDeclarationCode = (settings, indent = '  ') => {
    const lines = [`${STUDUINO_DECLARATION_METHOD} do`];
    const ports = (settings && settings.ports) || {};
    const calibration = (settings && settings.calibration) || {};
    PORT_NAMES.forEach((port) => {
        const kind = ports[port];
        if (!kind) return;
        let line = `${indent}${kind} :${port}`;
        const cal = PART_CALIBRATIONS[kind];
        const values = cal && calibration[cal.key];
        if (values && Object.prototype.hasOwnProperty.call(values, port) && values[port] !== cal.range.default) {
            line += `, calibration: ${values[port]}`;
        }
        lines.push(line);
    });
    lines.push('end');
    return `${lines.join('\n')}\n`;
};

export {
    STUDUINO_DECLARATION_METHOD,
    STUDUINO_RECEIVER,
    PART_KINDS,
    PART_CALIBRATIONS,
    MENU_FORM,
    STUDUINO_OPCODES,
    PART_CALLS,
    MOVE_RESERVED_SERVO_MOTORS_METHOD,
    FALLBACK_PORTS,
    portsOfPart,
    partCallCode,
    isPartAllowedAtPort,
    studuinoDeclarationCode,
};
