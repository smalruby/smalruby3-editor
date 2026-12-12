/**
 * 通常モードで実機をつないでいないとき、部品のブロックの命令を通常の練習用の基板（practice-board.js）に写す
 * （リリース確認の R9 の (b)・#3033）。
 *
 * 練習用の基板（studuino-mode-practice.js）・つないだ実機（studuino-parts-device.js）と同じ名前のメソッドを持ち、
 * PART_HANDLERS から呼ばれる。通常モードのポートは決まっている（DEFAULT_PORTS）ので、通常の練習用の基板に
 * ある部品（LED A0・A1、DC モーター M1・M2、アームのサーボ D10、センサー）だけを動かす。
 *
 * - DC モーターの速さは %（通常のブロックと同じ）。通常の基板の速さ（左 = M1・右 = M2）を変え、回っていれば
 *   表示の速さもすぐ変える（ライブラリの DCMotorPower と同じ）。ブレーキと惰性は、どちらも「止める」。
 * - サーボはアーム（通常の基板のサーボ）のポートだけを動かす。通常のブロックのアームと同じ角度を使う。
 * - センサーは通常の基板の値（0〜1023）を読む。タッチセンサーは 0 = 押した（実機と同じ）。
 * - 通常の基板に無い部品（ブザー・温度センサー・ボタン）は何もしない（値は 0 / 偽）。
 */
const { getActiveStuduinoSettings } = require('./studuino-settings');
const { clampRound, DC_MOTOR_SPEED_RANGE, SERVO_RANGE } = require('./studuino-mode-practice');

const POSITION_BY_MOTOR_PORT = Object.freeze({ M1: 'left', M2: 'right' });

class NormalPracticeParts {
    /**
     * @param {object} board - 通常の練習用の基板（practice-board.js）
     * @param {Runtime} runtime - VM の runtime（ポートの設定を読む）
     */
    constructor(board, runtime) {
        this.board = board;
        this.runtime = runtime;
        /** 予約したサーボモーターの角度（ポート → 角度）。 */
        this.reservations = {};
        if (runtime && typeof runtime.on === 'function') {
            // 旗のスクリプトを動かしはじめたら予約は空（電源を入れたときと同じ）
            runtime.on('PROJECT_START', () => {
                this.reservations = {};
            });
        }
    }

    /**
     * @param {string} port - ポート名
     * @param {string} part - 部品の内部の名前
     * @returns {boolean} 通常モードでそのポートにその部品があるか
     */
    hasPart(port, part) {
        return getActiveStuduinoSettings(this.runtime).ports[port] === part;
    }

    /**
     * @param {string} port - ポート名
     * @returns {?number} いまの速さ（%。通常の基板の左右の速さ）。DC モーターのポートでなければ null
     */
    dcMotorSpeedOf(port) {
        const position = POSITION_BY_MOTOR_PORT[port];
        if (!position || !this.hasPart(port, 'dc_motor')) return null;
        return this.board.getMotorSpeed(position);
    }

    dcMotorSpeed(port, speed) {
        const position = POSITION_BY_MOTOR_PORT[port];
        if (!position || !this.hasPart(port, 'dc_motor')) return;
        this.board.setRunningMotorSpeed(position, clampRound(speed, DC_MOTOR_SPEED_RANGE));
    }

    /**
     * @param {string} port - ポート名
     * @param {string} direction - normal / reverse（知らない値は何もしない）
     * @returns {Promise|undefined} 動かし終えたら解決
     */
    dcMotorDirection(port, direction) {
        if (direction !== 'normal' && direction !== 'reverse') return;
        if (!this.hasPart(port, 'dc_motor')) return;
        return this.board.dcMotor(port, direction);
    }

    /**
     * @param {string} port - ポート名
     * @param {string} mode - brake / coast（知らない値は何もしない）
     * @returns {Promise|undefined} 止め終えたら解決
     */
    dcMotorStop(port, mode) {
        if (mode !== 'brake' && mode !== 'coast') return;
        if (!this.hasPart(port, 'dc_motor')) return;
        return this.board.dcMotor(port, 'stop');
    }

    /**
     * @param {string} port - ポート名
     * @returns {boolean} 通常の基板のアームのサーボか
     */
    isArmPort(port) {
        return this.hasPart(port, 'servo_motor') && this.board.layout.servo === port;
    }

    servo(port, angle) {
        if (!this.isArmPort(port)) return;
        return this.board.bendArm(clampRound(angle, SERVO_RANGE));
    }

    /**
     * @param {string} port - ポート名
     * @returns {?number} いまの角度（アームのサーボでなければ null）
     */
    servoDegree(port) {
        return this.isArmPort(port) ? this.board.armDegree : null;
    }

    reserveServo(port, angle) {
        if (!this.isArmPort(port)) return;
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
        if (state !== 'on' && state !== 'off') return;
        if (!this.hasPart(port, 'led')) return;
        this.board.setLedAt(port, state === 'on');
    }

    // ブザーは通常の練習用の基板に無い
    buzzerOn() {}

    buzzerOff() {}

    /**
     * @param {string} port - ポート名
     * @param {string} kind - 部品（light_sensor など）
     * @returns {number} センサーの値（通常の基板に無いセンサーは 0）
     */
    readSensor(port, kind) {
        if (!this.hasPart(port, kind)) return 0;
        return this.board.sensorAt(port);
    }

    /**
     * @param {string} port - ポート名
     * @param {string} kind - 部品（touch_sensor / push_switch）
     * @returns {boolean} 押したか（通常の基板に無ければ偽）。実機と同じく 0 = 押した
     */
    readButton(port, kind) {
        if (!this.hasPart(port, kind)) return false;
        return this.board.sensorAt(port) === 0;
    }

    /**
     * 止めるボタン: 予約を空にする（LED・DC モーターは通常の基板の stopAll が止める）。
     */
    stopAll() {
        this.reservations = {};
    }
}

module.exports = NormalPracticeParts;
