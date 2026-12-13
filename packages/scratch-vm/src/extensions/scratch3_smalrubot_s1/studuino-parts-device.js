/**
 * 部品のブロックで、つないだ実機（通常モード・ファームウェア smalrubot-s1）を動かす（#2817・M4）。
 *
 * 練習用の基板（studuino-mode-practice.js）と同じ名前のメソッドを持ち、PART_HANDLERS から呼ばれる。
 * 命令はいまのファームウェアのコマンドに変える（ポートの番号は firmware-ports.js）。
 *
 * - ポートは通常モードの決まったポート（getActiveStuduinoSettings）にあるものだけを動かす。割り当てていないポートや、
 *   別の部品を割り当てたポートへの命令は何もしない（練習用の基板と同じ）。
 * - 値は Studuino IR と同じ範囲に収めてから四捨五入する。DC モーターの速さは通常のブロックと同じ % で、
 *   ファームウェアの dc_motor_power（!42）には 0〜255 に変えて送る（speedToPower。docs の「速さの単位」）。
 *   速さは通常のブロック（左右の DC モーター）と共有し、向きを送る前にいまの速さを送る（通常のブロックの dcMotor と同じ）。
 *   速さを決めずに向きだけを送れば、通常のブロックと同じ既定の速さ（50%）で回る（#3173）。通常の練習用の基板
 *   （normal-practice-parts.js）と同じ速さになる。
 * - ファームウェアにコマンドが無いもの（ブザー・温度センサー）は何もしない（値は 0）。
 *   ボタン（基板の十字ボタン）はタッチセンサーと同じコマンド（!61。0 = 押した）で読む。
 */
const { getActiveStuduinoSettings } = require('./studuino-settings');
const {
    SERVO_PIN_BY_PORT,
    DC_MOTOR_PIN_BY_PORT,
    SENSOR_PIN_BY_PORT,
    NORMAL,
    REVERSE,
    BRAKE,
    COAST,
} = require('./firmware-ports');
const { clampRound, SERVO_RANGE, DEFAULT_SERVO_DEGREE } = require('./studuino-mode-practice');
const { DEFAULT_DC_MOTOR_SPEED, DC_MOTOR_SPEED_RANGE, speedToPower } = require('./dc-motor-speed');

const DC_MOTOR_VALUE = Object.freeze({ normal: NORMAL, reverse: REVERSE, brake: BRAKE, coast: COAST });

/** DC モーターのポート → 通常のブロックの左右（M1 = 左・M2 = 右）。 */
const POSITION_BY_MOTOR_PORT = Object.freeze({ M1: 'left', M2: 'right' });

/** センサーの部品 → 読み出しのコマンド（ファームウェアに無い温度センサーは持たない）。 */
const READ_COMMAND_BY_PART = Object.freeze({
    light_sensor: 'get_light_sensor_value',
    sound_sensor: 'get_sound_sensor_value',
    ir_photoreflector: 'get_ir_photoreflector_value',
    touch_sensor: 'get_touch_sensor_value',
    push_switch: 'get_touch_sensor_value',
});

class StuduinoPartsDevice {
    /**
     * @param {object} smalrubot - つないだ実機（index.js の SmalrubotS1）
     * @param {Runtime} runtime - VM の runtime（入出力の設定を読む）
     */
    constructor(smalrubot, runtime) {
        this.smalrubot = smalrubot;
        this.runtime = runtime;
        /** 部品のブロックで送ったサーボモーターの角度（ポート → 角度）。同じ角度は送り直さない。 */
        this.degrees = {};
        /** 予約したサーボモーターの角度（ポート → 角度）。 */
        this.reservations = {};
        /** 覚えている角度がどの接続のものか（実機の connectCount）。 */
        this.connectCount = smalrubot.connectCount;
    }

    /**
     * つなぎ直したら、覚えている角度と予約を忘れる（実機はつなぐたびに初めの状態になる）。
     */
    syncConnection() {
        if (this.connectCount === this.smalrubot.connectCount) return;
        this.connectCount = this.smalrubot.connectCount;
        this.reset();
    }

    /**
     * つなぎ直したときなど、覚えている角度と予約を忘れる。
     */
    reset() {
        this.degrees = {};
        this.reservations = {};
    }

    /**
     * @param {string} port - ポート名
     * @param {string} part - 部品の内部の名前
     * @returns {boolean} そのポートにその部品を割り当てたか
     */
    hasPart(port, part) {
        return getActiveStuduinoSettings(this.runtime).ports[port] === part;
    }

    /**
     * @param {string} commandName - 書きこみのコマンドの名前
     * @param {number} pin - ファームウェアのピンの番号
     * @param {number} value - 値
     * @returns {Promise} 送り終えたら解決
     */
    write(commandName, pin, value) {
        return this.smalrubot.writeCommand(commandName, pin, value);
    }

    /**
     * @param {string} port - ポート名
     * @returns {number} いまの速さ（%）。通常のブロックの左右の速さ（はじめは既定の 50%）
     */
    dcMotorSpeedOf(port) {
        const position = POSITION_BY_MOTOR_PORT[port];
        const ratios = this.smalrubot.dcMotorPowerRatios || {};
        return position && typeof ratios[position] === 'number' ? ratios[position] : DEFAULT_DC_MOTOR_SPEED;
    }

    dcMotorSpeed(port, speed) {
        if (!this.hasPart(port, 'dc_motor')) return Promise.resolve();
        const percent = clampRound(speed, DC_MOTOR_SPEED_RANGE);
        const position = POSITION_BY_MOTOR_PORT[port];
        // 通常のブロックと速さを共有する（通常の練習用の基板の setRunningMotorSpeed と同じ）
        if (position) this.smalrubot.setMotorSpeed(position, percent);
        return this.write('dc_motor_power', DC_MOTOR_PIN_BY_PORT[port], speedToPower(percent));
    }

    dcMotorControl(port, value) {
        if (!this.hasPart(port, 'dc_motor') || typeof value === 'undefined') return Promise.resolve();
        return this.write('dc_motor_control', DC_MOTOR_PIN_BY_PORT[port], value);
    }

    /**
     * @param {string} port - ポート名
     * @param {string} direction - normal / reverse（知らない値は何もしない）
     * @returns {Promise} 送り終えたら解決
     */
    dcMotorDirection(port, direction) {
        if (direction !== 'normal' && direction !== 'reverse') return Promise.resolve();
        if (!this.hasPart(port, 'dc_motor')) return Promise.resolve();
        // 通常のブロックの dcMotor と同じく、向きを送る前にいまの速さを送る。速さを決めていなければ既定の 50%
        // （書きこむプログラムの初めの dc_motor_speed と同じ・#3173）
        return this.write('dc_motor_power', DC_MOTOR_PIN_BY_PORT[port], speedToPower(this.dcMotorSpeedOf(port))).then(
            () => this.dcMotorControl(port, DC_MOTOR_VALUE[direction]),
        );
    }

    /**
     * @param {string} port - ポート名
     * @param {string} mode - brake / coast（知らない値は何もしない）
     * @returns {Promise} 送り終えたら解決
     */
    dcMotorStop(port, mode) {
        if (mode !== 'brake' && mode !== 'coast') return Promise.resolve();
        return this.dcMotorControl(port, DC_MOTOR_VALUE[mode]);
    }

    /**
     * @param {string} port - ポート名
     * @returns {boolean} 通常のブロックのアームと同じサーボモーターか
     */
    isArmPort(port) {
        const layout = this.smalrubot.layout;
        return !!layout && layout.servo === port;
    }

    servo(port, angle) {
        if (!this.hasPart(port, 'servo_motor')) return Promise.resolve();
        const degree = clampRound(angle, SERVO_RANGE);
        // アームは通常のブロック（bendArm）でも動くので、実機の armDegree と比べる
        const sent = this.isArmPort(port) ? this.smalrubot.armDegree : this.degrees[port];
        if (sent === degree) return Promise.resolve();
        this.degrees[port] = degree;
        if (this.isArmPort(port)) {
            // 通常のブロックのアームと同じサーボモーター: アームの角度もそろえる（bendArm が送り直さないように）
            this.smalrubot.armDegree = degree;
        }
        return this.write('servo_motor', SERVO_PIN_BY_PORT[port], degree);
    }

    /**
     * @param {string} port - ポート名
     * @returns {?number} いまの角度（サーボモーターを割り当てていなければ null）
     */
    servoDegree(port) {
        if (!this.hasPart(port, 'servo_motor')) return null;
        // アームは通常のブロック（bendArm）でも動くので、実機の armDegree を正にする
        if (this.isArmPort(port) && typeof this.smalrubot.armDegree === 'number') return this.smalrubot.armDegree;
        if (typeof this.degrees[port] === 'number') return this.degrees[port];
        return DEFAULT_SERVO_DEGREE;
    }

    reserveServo(port, angle) {
        if (!this.hasPart(port, 'servo_motor')) return;
        this.reservations[port] = clampRound(angle, SERVO_RANGE);
    }

    /**
     * 予約を取り出して空にする。
     * @returns {object} ポート → 角度
     */
    takeReservations() {
        const reservations = this.reservations;
        this.reservations = {};
        return reservations;
    }

    led(port, state) {
        if (state !== 'on' && state !== 'off') return Promise.resolve();
        if (!this.hasPart(port, 'led')) return Promise.resolve();
        return this.write('led', SENSOR_PIN_BY_PORT[port], state === 'on' ? 1 : 0);
    }

    // ブザーはファームウェアにコマンドが無いので、つないだ実機では鳴らない（docs の「つないで動かすとき」）
    buzzerOn() {
        return Promise.resolve();
    }

    buzzerOff() {
        return Promise.resolve();
    }

    /**
     * @param {string} port - ポート名
     * @param {string} kind - 部品（light_sensor など）
     * @returns {Promise<number>} センサーの値（割り当てていない・読めないセンサーは 0）
     */
    readSensor(port, kind) {
        const command = READ_COMMAND_BY_PART[kind];
        if (!command || !this.hasPart(port, kind)) return Promise.resolve(0);
        return this.smalrubot.readCommand(command, SENSOR_PIN_BY_PORT[port]).then((value) => Number(value) || 0);
    }

    /**
     * @param {string} port - ポート名
     * @param {string} kind - 部品（touch_sensor / push_switch）
     * @returns {Promise<boolean>} 押したか（割り当てていなければ偽）。ファームウェアは 0 = 押した
     */
    readButton(port, kind) {
        const command = READ_COMMAND_BY_PART[kind];
        if (!command || !this.hasPart(port, kind)) return Promise.resolve(false);
        return this.smalrubot.readCommand(command, SENSOR_PIN_BY_PORT[port]).then((value) => Number(value) === 0);
    }

    /**
     * 止めるボタン: 予約を空にする（LED・DC モーターは実機の stopAll が止める）。
     */
    stopAll() {
        this.reservations = {};
    }
}

module.exports = StuduinoPartsDevice;
